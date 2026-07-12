import "server-only";
import { getDb, getNow } from "./db";
import { currentModel } from "./queries";
import type { ProposalKind } from "./types";

// A drafted (not-yet-persisted) proposal the UI renders in the proposal drawer
// and the Gemini `draft_proposal` tool returns as a card.
export interface DraftedProposal {
  kind: ProposalKind;
  target_ref: string;
  title: string;
  payload: Record<string, unknown>;
  rationale: string;
  // Editable fields exposed in the drawer with types for rendering.
  fields: {
    key: string;
    label: string;
    type: "number" | "toggle" | "readonly" | "peso";
    value: string | number | boolean;
  }[];
}

// Vendor covering a district (territory), for dispatch drafts.
function vendorForDistrict(district: string) {
  const db = getDb();
  const vendors = db
    .prepare("SELECT * FROM vendors")
    .all() as { id: number; name: string; region_coverage: string; avg_mttr_hrs: number }[];
  return vendors.find((v) =>
    v.region_coverage
      .split(",")
      .map((s) => s.trim())
      .includes(district),
  );
}

interface LineCtx {
  line_id: number;
  account_no: string;
  plan: string;
  arpu: number;
  vip: number;
  tenure_months: number;
  district: string;
  zone_code: string;
  cabinet_code: string;
  fix_type_pred: "on_site" | "upstream";
  churn_risk: number;
  degraded_since: string | null;
}

function lineCtx(lineId: number): LineCtx | null {
  const db = getDb();
  const model = currentModel();
  const row = db
    .prepare(
      `SELECT s.line_id, sub.account_no, sub.plan, sub.arpu, sub.vip, sub.tenure_months,
              z.district, z.code zone_code, c.code cabinet_code,
              s.fix_type_pred, s.churn_risk, r.degraded_since
       FROM scores s
       JOIN lines l ON l.id = s.line_id
       JOIN subscribers sub ON sub.id = l.subscriber_id
       JOIN cabinets c ON c.id = l.cabinet_id
       JOIN zones z ON z.id = sub.zone_id
       LEFT JOIN line_runtime r ON r.line_id = s.line_id
       WHERE s.line_id = ? AND s.model_version = ?`,
    )
    .get(lineId, model) as LineCtx | undefined;
  return row ?? null;
}

function maskedAccount(acc: string): string {
  return "•••" + acc.slice(-4);
}

// Suggested proactive credit scales with ARPU and churn risk.
function suggestedCredit(arpu: number, churn: number): number {
  const base = Math.round((arpu * 0.1 * (1 + churn)) / 25) * 25;
  return Math.min(500, Math.max(100, base));
}

export function draftProposalForLine(lineId: number): DraftedProposal | null {
  const ctx = lineCtx(lineId);
  if (!ctx) return null;
  const acct = maskedAccount(ctx.account_no);

  if (ctx.fix_type_pred === "upstream") {
    // No dispatch — network escalation + customer notification + optional credit.
    const credit = suggestedCredit(ctx.arpu, ctx.churn_risk);
    return {
      kind: "notify_credit",
      target_ref: `line:${lineId}`,
      title: `Notify + credit · ${acct}`,
      payload: {
        escalate_upstream: true,
        notify_customer: true,
        proactive_credit_php: credit,
        no_dispatch: true,
        zone: ctx.zone_code,
      },
      rationale: `Line ${acct} (${ctx.plan}, ${ctx.vip ? "VIP, " : ""}${ctx.tenure_months}-mo tenure) sits behind a shared upstream fault in zone ${ctx.zone_code}. A field dispatch would not resolve an upstream cut, so the correct action is network escalation plus a proactive customer notification. A ${credit ? "₱" + credit.toLocaleString() + " " : ""}goodwill credit is offered given the churn exposure.`,
      fields: [
        { key: "escalate_upstream", label: "Escalate to network ops", type: "readonly", value: "Yes — upstream fault" },
        { key: "notify_customer", label: "Notify customer", type: "toggle", value: true },
        { key: "proactive_credit_php", label: "Proactive credit", type: "peso", value: credit },
      ],
    };
  }

  // On-site → dispatch to the vendor covering this territory.
  const vendor = vendorForDistrict(ctx.district);
  return {
    kind: "dispatch",
    target_ref: `line:${lineId}`,
    title: `Dispatch · ${acct}`,
    payload: {
      vendor_id: vendor?.id ?? 0,
      vendor_name: vendor?.name ?? "—",
      window_hrs: 6,
      priority: ctx.vip ? "high" : "standard",
      cabinet: ctx.cabinet_code,
    },
    rationale: `Line ${acct} (${ctx.plan}, ${ctx.vip ? "VIP, " : ""}${ctx.tenure_months}-mo tenure) shows an isolated on-site degradation at cabinet ${ctx.cabinet_code}. Dispatch to ${vendor?.name ?? "the territory vendor"} — the accountable field vendor for ${ctx.district} — with a 6-hour repair window${ctx.vip ? ", flagged high priority for VIP" : ""}.`,
    fields: [
      { key: "vendor_name", label: "Assigned vendor", type: "readonly", value: vendor?.name ?? "—" },
      { key: "window_hrs", label: "Repair window (hrs)", type: "number", value: 6 },
      { key: "priority", label: "Priority", type: "readonly", value: ctx.vip ? "High (VIP)" : "Standard" },
    ],
  };
}

export function draftProposalForCabinet(cabinetId: number): DraftedProposal | null {
  const db = getDb();
  const cab = db
    .prepare(
      `SELECT c.id, c.code, z.district, z.code zone_code, z.outage_active
       FROM cabinets c JOIN zones z ON z.id = c.zone_id WHERE c.id = ?`,
    )
    .get(cabinetId) as
    | { id: number; code: string; district: string; zone_code: string; outage_active: number }
    | undefined;
  if (!cab) return null;

  const degraded = (
    db
      .prepare(
        `SELECT COUNT(*) c FROM line_runtime r JOIN lines l ON l.id = r.line_id
         WHERE l.cabinet_id = ? AND r.degraded = 1`,
      )
      .get(cabinetId) as { c: number }
  ).c;
  const vendor = vendorForDistrict(cab.district);

  return {
    kind: "dispatch",
    target_ref: `cabinet:${cabinetId}`,
    title: `Dispatch · ${cab.code}`,
    payload: {
      vendor_id: vendor?.id ?? 0,
      vendor_name: vendor?.name ?? "—",
      window_hrs: 6,
      affected_lines: degraded,
      cabinet: cab.code,
    },
    rationale: `Cabinet ${cab.code} has ${degraded} degraded line${degraded === 1 ? "" : "s"} clustered on shared equipment in ${cab.district}. Dispatch ${vendor?.name ?? "the territory vendor"} for an on-site cabinet inspection with a 6-hour window, addressing all affected accounts in one visit.`,
    fields: [
      { key: "vendor_name", label: "Assigned vendor", type: "readonly", value: vendor?.name ?? "—" },
      { key: "affected_lines", label: "Affected lines", type: "readonly", value: degraded },
      { key: "window_hrs", label: "Repair window (hrs)", type: "number", value: 6 },
    ],
  };
}

export function draftProposalForZone(zoneId: number): DraftedProposal | null {
  const db = getDb();
  const z = db
    .prepare(
      `SELECT z.id, z.code, z.district, z.kind, z.competitor_present,
              z.new_residential_index, z.population_density, z.outage_active,
              zs.build_propensity, zs.rank, zs.suppressed
       FROM zones z JOIN zone_scores zs ON zs.zone_id = z.id
       WHERE z.id = ? AND zs.model_version = (SELECT value FROM app_meta WHERE key='zone_model')`,
    )
    .get(zoneId) as
    | {
        id: number;
        code: string;
        district: string;
        competitor_present: number;
        new_residential_index: number;
        population_density: number;
        outage_active: number;
        build_propensity: number;
        rank: number;
        suppressed: number;
      }
    | undefined;
  if (!z) return null;

  // Homes-passed estimate and build tranche capex, scaled by demand signals.
  const homesPassed = Math.round(
    (2000 + z.new_residential_index * z.population_density * 6000) / 50,
  ) * 50;
  const buildBudget = homesPassed * 2400; // capex per home passed (internal planning)
  const budgetShift = Math.round((buildBudget * 0.4) / 100000) * 100000;

  return {
    kind: "build_tranche",
    target_ref: `zone:${zoneId}`,
    title: `Build tranche · ${z.code}`,
    payload: {
      zone: z.code,
      district: z.district,
      homes_passed: homesPassed,
      build_budget_php: buildBudget,
      budget_shift_php: budgetShift,
      budget_shift_from: "under-indexing served maintenance",
      suppressed: z.suppressed === 1,
    },
    rationale: `Zone ${z.code} (${z.district}) ranks #${z.rank} on build propensity — high new-residential index${z.competitor_present ? "" : " with no competitor present"} and strong density. Proposed build tranche of ~${homesPassed.toLocaleString()} homes passed, funded by a ₱${(budgetShift / 1_000_000).toFixed(1)}M budget shift from under-indexing maintenance spend.${z.suppressed ? " NOTE: zone currently suppressed by an active outage — build targeting should hold until the outage clears." : ""}`,
    fields: [
      { key: "homes_passed", label: "Homes passed", type: "number", value: homesPassed },
      { key: "build_budget_php", label: "Build budget", type: "peso", value: buildBudget },
      { key: "budget_shift_php", label: "Budget shift", type: "peso", value: budgetShift },
    ],
  };
}

// Persist a proposed proposal + audit entry.
export function createProposal(
  d: { kind: ProposalKind; target_ref: string; payload: Record<string, unknown>; rationale: string },
  actor: { name: string; role: string },
): number {
  const db = getDb();
  const now = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO proposals (kind, target_ref, payload_json, rationale, status, created_at)
       VALUES (?,?,?,?,'proposed',?)`,
    )
    .run(d.kind, d.target_ref, JSON.stringify(d.payload), d.rationale, now);
  const id = Number(info.lastInsertRowid);
  writeAudit(actor, "proposal.created", `proposal:${id}`, {
    kind: d.kind,
    target_ref: d.target_ref,
  });
  return id;
}

export type Decision = "approve" | "edit" | "reject";

export function decideProposal(
  proposalId: number,
  decision: Decision,
  actor: { name: string; role: string },
  editedPayload?: Record<string, unknown>,
): { ok: boolean; status: string } {
  const db = getDb();
  const now = new Date().toISOString();
  const prop = db
    .prepare("SELECT * FROM proposals WHERE id = ?")
    .get(proposalId) as { id: number; kind: string; status: string; target_ref: string } | undefined;
  if (!prop) return { ok: false, status: "not_found" };

  if (decision === "reject") {
    db.prepare(
      `UPDATE proposals SET status='rejected', decided_at=?, decided_by=? WHERE id=?`,
    ).run(now, actor.name, proposalId);
    writeAudit(actor, "proposal.rejected", `proposal:${proposalId}`, {});
    return { ok: true, status: "rejected" };
  }

  // approve or edit → approved/edited then executed (gated human action).
  const status = decision === "edit" ? "edited" : "approved";
  if (editedPayload) {
    db.prepare(`UPDATE proposals SET payload_json=? WHERE id=?`).run(
      JSON.stringify(editedPayload),
      proposalId,
    );
  }
  db.prepare(
    `UPDATE proposals SET status=?, decided_at=?, decided_by=? WHERE id=?`,
  ).run(status, now, actor.name, proposalId);
  writeAudit(actor, `proposal.${status}`, `proposal:${proposalId}`, editedPayload ? { edited: true } : {});

  // Execute.
  const execAt = new Date(Date.now() + 200).toISOString();
  db.prepare(
    `UPDATE proposals SET status='executed', executed_at=? WHERE id=?`,
  ).run(execAt, proposalId);
  writeAudit(actor, "proposal.executed", `proposal:${proposalId}`, { kind: prop.kind });

  // Learn feedback: record an outcome for the acted line (non-holdout).
  recordActionOutcome(proposalId, prop.target_ref);

  db.prepare(
    "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('act_last_run', ?)",
  ).run(now);

  return { ok: true, status: "executed" };
}

function recordActionOutcome(proposalId: number, targetRef: string) {
  const db = getDb();
  const m = targetRef.match(/^line:(\d+)$/);
  if (!m) return;
  const lineId = Number(m[1]);
  const rt = db
    .prepare("SELECT holdout FROM line_runtime WHERE line_id = ?")
    .get(lineId) as { holdout: number } | undefined;
  const recordedAt = new Date().toISOString();
  // Acted line → good retention outcome (this is the intervention working).
  db.prepare(
    `INSERT INTO outcomes (proposal_id, line_id, kind, holdout, recorded_at)
     VALUES (?,?,?,?,?)`,
  ).run(proposalId, lineId, "repaired_in_window", rt?.holdout ?? 0, recordedAt);
}

export function writeAudit(
  actor: { name: string; role: string },
  action: string,
  entity: string,
  detail: Record<string, unknown>,
) {
  const db = getDb();
  db.prepare(
    `INSERT INTO audit_log (ts, actor, role, action, entity, detail_json) VALUES (?,?,?,?,?,?)`,
  ).run(new Date().toISOString(), actor.name, actor.role, action, entity, JSON.stringify(detail));
}
