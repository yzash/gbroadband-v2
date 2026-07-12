import "server-only";
import { getDb, getReadOnlyDb } from "./db";
import {
  getCareQueue,
  getLineDetail,
  getCabinetDetail,
  getAcquisitionData,
  ensureSeeded,
} from "./queries";
import {
  draftProposalForLine,
  draftProposalForCabinet,
  draftProposalForZone,
  type DraftedProposal,
} from "./proposals";
import { maskAccount } from "./format";

// ---- Fixed tools (§7) — each backed by parameterized SQLite queries ----

export function query_queue(filters: {
  vip_only?: boolean;
  fix_type?: "on_site" | "upstream";
  vendor_name?: string;
  limit?: number;
}) {
  ensureSeeded();
  const data = getCareQueue();
  let rows = data.rows;
  if (filters.vip_only) rows = rows.filter((r) => r.vip === 1);
  if (filters.fix_type) rows = rows.filter((r) => r.fix_type_pred === filters.fix_type);
  if (filters.vendor_name)
    rows = rows.filter((r) =>
      r.vendor_name.toLowerCase().includes(filters.vendor_name!.toLowerCase()),
    );
  const limit = Math.min(filters.limit ?? 15, 50);
  return {
    total_degraded: data.rows.length,
    model: data.model,
    rows: rows.slice(0, limit).map((r) => ({
      rank: r.rank,
      account: maskAccount(r.account_no),
      vip: r.vip === 1,
      cabinet: r.cabinet_code,
      vendor: r.vendor_name,
      composite: Number(r.composite.toFixed(2)),
      churn_risk: Number(r.churn_risk.toFixed(2)),
      hours_in_degradation: Number(r.hours_in_degradation.toFixed(1)),
      fix_type: r.fix_type_pred,
    })),
  };
}

export function get_line(line_id: number) {
  const d = getLineDetail(line_id);
  if (!d) return { error: "line not found" };
  return {
    line_id: d.line_id,
    account: d.account_masked,
    plan: d.plan,
    arpu: d.arpu,
    vip: d.vip === 1,
    tenure_months: d.tenure_months,
    cabinet: d.cabinet_code,
    zone: d.zone_code,
    district: d.district,
    vendor: d.vendor_name,
    churn_risk: Number(d.churn_risk.toFixed(2)),
    degradation_severity: Number(d.degradation_severity.toFixed(2)),
    composite: Number(d.composite.toFixed(2)),
    fix_type: d.fix_type_pred,
    hours_in_degradation: Number(d.hours_in_degradation.toFixed(1)),
    factors: d.factors.map((f) => ({ factor: f.label, value: f.value })),
    ticket_count: d.tickets.length,
  };
}

export function get_cabinet(cabinet_id: number) {
  const d = getCabinetDetail(cabinet_id);
  if (!d) return { error: "cabinet not found" };
  return {
    cabinet: d.code,
    zone: d.zone_code,
    district: d.district,
    active_lines: d.active_lines,
    degraded_count: d.degraded_count,
    top_lines: d.lines
      .filter((l) => l.degraded)
      .slice(0, 10)
      .map((l) => ({
        account: l.account_masked,
        vip: l.vip === 1,
        composite: Number(l.composite.toFixed(2)),
        fix_type: l.fix_type_pred,
      })),
  };
}

export function query_zones(filters: {
  no_competitor?: boolean;
  include_suppressed?: boolean;
  limit?: number;
}) {
  const data = getAcquisitionData();
  let rows = data.ranked;
  if (filters.no_competitor) rows = rows.filter((z) => z.competitor_present === 0);
  if (!filters.include_suppressed) rows = rows.filter((z) => z.suppressed === 0);
  const limit = Math.min(filters.limit ?? 10, 20);
  return {
    model: data.model,
    zones: rows.slice(0, limit).map((z) => ({
      rank: z.rank,
      zone: z.code,
      district: z.district,
      build_propensity: Number((z.build_propensity * 100).toFixed(0)),
      competitor_present: z.competitor_present === 1,
      new_residential_index: Number(z.new_residential_index.toFixed(2)),
      density: Number(z.population_density.toFixed(2)),
      suppressed: z.suppressed === 1,
    })),
  };
}

export function draft_proposal(
  kind: string,
  target_ref: string,
): DraftedProposal | { error: string } {
  const lineMatch = target_ref.match(/^line:(\d+)$/);
  const cabMatch = target_ref.match(/^cabinet:(\d+)$/);
  const zoneMatch = target_ref.match(/^zone:(\d+)$/);
  let draft: DraftedProposal | null = null;
  if (lineMatch) draft = draftProposalForLine(Number(lineMatch[1]));
  else if (cabMatch) draft = draftProposalForCabinet(Number(cabMatch[1]));
  else if (zoneMatch) draft = draftProposalForZone(Number(zoneMatch[1]));
  if (!draft) return { error: "could not draft proposal for " + target_ref };
  return draft;
}

// ---- run_sql: open-ended analytics, read-only, guarded (§7) ----

export interface RunSqlResult {
  ok: boolean;
  sql?: string;
  columns?: string[];
  rows?: Record<string, unknown>[];
  error?: string;
}

const FORBIDDEN =
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|ATTACH|DETACH|PRAGMA|VACUUM|REINDEX|TRIGGER|GRANT)\b/i;

export function run_sql(query: string): RunSqlResult {
  ensureSeeded();
  let q = (query || "").trim();
  if (!q) return { ok: false, error: "empty query" };

  // Single statement only: strip a trailing semicolon, reject any interior one.
  if (q.endsWith(";")) q = q.slice(0, -1).trim();
  if (q.includes(";")) {
    return { ok: false, error: "only a single statement is allowed" };
  }
  // Must begin with SELECT (or a WITH…SELECT CTE).
  if (!/^select\b/i.test(q) && !/^with\b/i.test(q)) {
    return { ok: false, error: "only SELECT queries are permitted" };
  }
  if (FORBIDDEN.test(q)) {
    return { ok: false, error: "query contains a forbidden keyword" };
  }
  // Append LIMIT 200 if none present.
  if (!/\blimit\s+\d+/i.test(q)) q = `${q} LIMIT 200`;

  const db = getReadOnlyDb();
  try {
    db.pragma("busy_timeout = 2000");
    // Enforce a 2s ceiling: interrupt if the statement runs long.
    const timer = setTimeout(() => {
      try {
        db.close();
      } catch {
        /* already closed */
      }
    }, 2000);
    const stmt = db.prepare(q);
    const rows = stmt.all() as Record<string, unknown>[];
    clearTimeout(timer);
    const columns = rows.length ? Object.keys(rows[0]) : stmt.columns().map((c) => c.name);
    return { ok: true, sql: q, columns, rows: rows.slice(0, 200) };
  } catch (e) {
    return { ok: false, sql: q, error: (e as Error).message };
  } finally {
    try {
      db.close();
    } catch {
      /* noop */
    }
  }
}

// Convenience for the chat layer.
export function callTool(name: string, args: Record<string, unknown>): unknown {
  switch (name) {
    case "query_queue":
      return query_queue(args as never);
    case "get_line":
      return get_line(Number(args.line_id));
    case "get_cabinet":
      return get_cabinet(Number(args.cabinet_id));
    case "query_zones":
      return query_zones(args as never);
    case "draft_proposal":
      return draft_proposal(String(args.kind), String(args.target_ref));
    case "run_sql":
      return run_sql(String(args.query));
    default:
      return { error: "unknown tool " + name };
  }
}
