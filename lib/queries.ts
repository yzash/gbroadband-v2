import "server-only";
import { getDb, getNow } from "./db";
import { seedDatabase } from "./seed";
import { WINDOW_THRESHOLD_DEFAULT_HRS } from "./config";
import { churnFactors, type FactorContribution } from "./scoring";
import type {
  QueueRow,
  Vendor,
  Proposal,
  AuditEntry,
  FixType,
} from "./types";

const HOUR_MS = 3600 * 1000;

// Auto-seed on first access so the app is never staring at an empty DB.
let seedChecked = false;
export function ensureSeeded(): void {
  const db = getDb();
  try {
    const row = db
      .prepare("SELECT value FROM app_meta WHERE key = 'seed_now'")
      .get();
    if (row) {
      seedChecked = true;
      return;
    }
  } catch {
    // app_meta doesn't exist yet
  }
  if (!seedChecked) {
    seedDatabase(db);
    seedChecked = true;
  }
}

export function currentModel(): string {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM app_meta WHERE key = 'current_model'")
    .get() as { value: string } | undefined;
  return row?.value ?? "retention-r3";
}

export function zoneModel(): string {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM app_meta WHERE key = 'zone_model'")
    .get() as { value: string } | undefined;
  return row?.value ?? "acq-r2";
}

export function metaValue(key: string): string | null {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM app_meta WHERE key = ?")
    .get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function getWindowThreshold(): number {
  const v = metaValue("window_threshold_hrs");
  return v ? Number(v) : WINDOW_THRESHOLD_DEFAULT_HRS;
}

export function setWindowThreshold(hrs: number): void {
  const db = getDb();
  db.prepare(
    "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('window_threshold_hrs', ?)",
  ).run(String(hrs));
}

// District → vendor territory map (vendors cover districts via region_coverage).
function districtVendorMap(): Map<string, Vendor> {
  const db = getDb();
  const vendors = db.prepare("SELECT * FROM vendors").all() as Vendor[];
  const map = new Map<string, Vendor>();
  for (const v of vendors) {
    for (const d of v.region_coverage.split(",").map((s) => s.trim())) {
      map.set(d, v);
    }
  }
  return map;
}

export interface CareData {
  rows: QueueRow[];
  vendors: Vendor[];
  cabinets: { id: number; code: string }[];
  threshold: number;
  model: string;
  now: string;
}

// The ranked intervention queue: degraded lines, ranked, with hours-in-window.
export function getCareQueue(): CareData {
  ensureSeeded();
  const db = getDb();
  const model = currentModel();
  const now = getNow(db);
  const vmap = districtVendorMap();

  const raw = db
    .prepare(
      `SELECT s.line_id, s.rank, s.churn_risk, s.degradation_severity, s.composite,
              s.fix_type_pred, s.model_version,
              sub.account_no, sub.plan, sub.arpu, sub.vip, sub.tenure_months,
              c.id cabinet_id, c.code cabinet_code,
              z.code zone_code, z.district,
              r.degraded_since
       FROM scores s
       JOIN line_runtime r ON r.line_id = s.line_id
       JOIN lines l ON l.id = s.line_id
       JOIN subscribers sub ON sub.id = l.subscriber_id
       JOIN cabinets c ON c.id = l.cabinet_id
       JOIN zones z ON z.id = sub.zone_id
       WHERE s.model_version = ? AND r.degraded = 1
       ORDER BY s.rank`,
    )
    .all(model) as (Omit<QueueRow, "vendor_id" | "vendor_name" | "hours_in_degradation"> & {
    degraded_since: string | null;
  })[];

  const rows: QueueRow[] = raw.map((r) => {
    const vendor = vmap.get(r.district);
    const hours = r.degraded_since
      ? (now.getTime() - new Date(r.degraded_since).getTime()) / HOUR_MS
      : 0;
    return {
      line_id: r.line_id,
      rank: r.rank,
      account_no: r.account_no,
      plan: r.plan,
      arpu: r.arpu,
      vip: r.vip,
      tenure_months: r.tenure_months,
      cabinet_code: r.cabinet_code,
      cabinet_id: r.cabinet_id,
      zone_code: r.zone_code,
      district: r.district,
      vendor_id: vendor?.id ?? 0,
      vendor_name: vendor?.name ?? "—",
      churn_risk: r.churn_risk,
      degradation_severity: r.degradation_severity,
      composite: r.composite,
      fix_type_pred: r.fix_type_pred,
      hours_in_degradation: hours,
      model_version: r.model_version,
    };
  });

  const cabinets = Array.from(
    new Map(rows.map((r) => [r.cabinet_id, r.cabinet_code])).entries(),
  )
    .map(([id, code]) => ({ id, code }))
    .sort((a, b) => a.code.localeCompare(b.code));

  const vendors = db.prepare("SELECT * FROM vendors ORDER BY name").all() as Vendor[];

  return {
    rows,
    vendors,
    cabinets,
    threshold: getWindowThreshold(),
    model,
    now: now.toISOString(),
  };
}

export interface TelemetryPoint {
  ts: string;
  latency_ms: number;
  packet_loss_pct: number;
}

export interface LineDetail {
  line_id: number;
  account_masked: string;
  plan: string;
  arpu: number;
  vip: number;
  tenure_months: number;
  cabinet_code: string;
  cabinet_id: number;
  zone_code: string;
  district: string;
  vendor_name: string;
  status: string;
  baseline_latency_ms: number;
  baseline_loss_pct: number;
  churn_risk: number;
  degradation_severity: number;
  composite: number;
  fix_type_pred: FixType;
  degraded: boolean;
  hours_in_degradation: number;
  factors: FactorContribution[];
  telemetry: TelemetryPoint[];
  tickets: {
    id: number;
    opened_at: string;
    closed_at: string | null;
    type: string;
    valid: number;
    fix_type: string;
    mttr_hrs: number | null;
    vendor_name: string;
  }[];
  model: string;
}

export function getLineDetail(lineId: number): LineDetail | null {
  ensureSeeded();
  const db = getDb();
  const model = currentModel();
  const now = getNow(db);
  const vmap = districtVendorMap();

  const base = db
    .prepare(
      `SELECT s.line_id, sub.account_no, sub.plan, sub.arpu, sub.vip, sub.tenure_months,
              c.id cabinet_id, c.code cabinet_code, z.code zone_code, z.district,
              l.status, l.baseline_latency_ms, l.baseline_loss_pct,
              s.churn_risk, s.degradation_severity, s.composite, s.fix_type_pred,
              r.degraded, r.degraded_since
       FROM scores s
       JOIN lines l ON l.id = s.line_id
       JOIN subscribers sub ON sub.id = l.subscriber_id
       JOIN cabinets c ON c.id = l.cabinet_id
       JOIN zones z ON z.id = sub.zone_id
       LEFT JOIN line_runtime r ON r.line_id = s.line_id
       WHERE s.line_id = ? AND s.model_version = ?`,
    )
    .get(lineId, model) as
    | {
        line_id: number;
        account_no: string;
        plan: string;
        arpu: number;
        vip: number;
        tenure_months: number;
        cabinet_id: number;
        cabinet_code: string;
        zone_code: string;
        district: string;
        status: string;
        baseline_latency_ms: number;
        baseline_loss_pct: number;
        churn_risk: number;
        degradation_severity: number;
        composite: number;
        fix_type_pred: FixType;
        degraded: number | null;
        degraded_since: string | null;
      }
    | undefined;
  if (!base) return null;

  const hours = base.degraded_since
    ? (now.getTime() - new Date(base.degraded_since).getTime()) / HOUR_MS
    : 0;

  const priorTickets = (
    db
      .prepare("SELECT COUNT(*) c FROM tickets WHERE line_id = ? AND valid = 1")
      .get(lineId) as { c: number }
  ).c;

  const { factors } = churnFactors({
    hoursInDegradation: hours,
    vip: base.vip,
    arpu: base.arpu,
    tenureMonths: base.tenure_months,
    priorTickets,
  });

  const telemetry = db
    .prepare(
      `SELECT ts, latency_ms, packet_loss_pct FROM telemetry
       WHERE line_id = ? ORDER BY ts`,
    )
    .all(lineId) as TelemetryPoint[];

  const tickets = (
    db
      .prepare(
        `SELECT t.id, t.opened_at, t.closed_at, t.type, t.valid, t.fix_type, t.mttr_hrs, v.name vendor_name
         FROM tickets t JOIN vendors v ON v.id = t.vendor_id
         WHERE t.line_id = ? ORDER BY t.opened_at DESC`,
      )
      .all(lineId) as LineDetail["tickets"]
  );

  return {
    line_id: base.line_id,
    account_masked: "•••" + base.account_no.slice(-4),
    plan: base.plan,
    arpu: base.arpu,
    vip: base.vip,
    tenure_months: base.tenure_months,
    cabinet_code: base.cabinet_code,
    cabinet_id: base.cabinet_id,
    zone_code: base.zone_code,
    district: base.district,
    vendor_name: vmap.get(base.district)?.name ?? "—",
    status: base.status,
    baseline_latency_ms: base.baseline_latency_ms,
    baseline_loss_pct: base.baseline_loss_pct,
    churn_risk: base.churn_risk,
    degradation_severity: base.degradation_severity,
    composite: base.composite,
    fix_type_pred: base.fix_type_pred,
    degraded: base.degraded === 1,
    hours_in_degradation: hours,
    factors,
    telemetry,
    tickets,
    model,
  };
}

export interface CabinetDetail {
  cabinet_id: number;
  code: string;
  zone_code: string;
  district: string;
  capacity: number;
  active_lines: number;
  degraded_count: number;
  lat_grid: number;
  lng_grid: number;
  lines: {
    line_id: number;
    account_masked: string;
    vip: number;
    composite: number;
    fix_type_pred: FixType;
    degraded: boolean;
  }[];
  // SVG mini-grid of the zone's cabinets.
  zoneCabinets: {
    id: number;
    code: string;
    lat_grid: number;
    lng_grid: number;
    degraded: number;
    isTarget: boolean;
  }[];
}

export function getCabinetDetail(cabinetId: number): CabinetDetail | null {
  ensureSeeded();
  const db = getDb();
  const model = currentModel();
  const cab = db
    .prepare(
      `SELECT c.id, c.code, c.zone_id, c.capacity, c.active_lines, c.lat_grid, c.lng_grid,
              z.code zone_code, z.district
       FROM cabinets c JOIN zones z ON z.id = c.zone_id WHERE c.id = ?`,
    )
    .get(cabinetId) as
    | {
        id: number;
        code: string;
        zone_id: number;
        capacity: number;
        active_lines: number;
        lat_grid: number;
        lng_grid: number;
        zone_code: string;
        district: string;
      }
    | undefined;
  if (!cab) return null;

  const lines = db
    .prepare(
      `SELECT s.line_id, sub.account_no, sub.vip, s.composite, s.fix_type_pred, r.degraded
       FROM scores s
       JOIN lines l ON l.id = s.line_id
       JOIN subscribers sub ON sub.id = l.subscriber_id
       LEFT JOIN line_runtime r ON r.line_id = s.line_id
       WHERE l.cabinet_id = ? AND s.model_version = ?
       ORDER BY r.degraded DESC, s.composite DESC`,
    )
    .all(cabinetId, model) as {
    line_id: number;
    account_no: string;
    vip: number;
    composite: number;
    fix_type_pred: FixType;
    degraded: number | null;
  }[];

  const zoneCabs = db
    .prepare(
      `SELECT c.id, c.code, c.lat_grid, c.lng_grid,
              (SELECT COUNT(*) FROM line_runtime r JOIN lines l ON l.id=r.line_id
               WHERE l.cabinet_id=c.id AND r.degraded=1) degraded
       FROM cabinets c WHERE c.zone_id = ? ORDER BY c.code`,
    )
    .all(cab.zone_id) as {
    id: number;
    code: string;
    lat_grid: number;
    lng_grid: number;
    degraded: number;
  }[];

  return {
    cabinet_id: cab.id,
    code: cab.code,
    zone_code: cab.zone_code,
    district: cab.district,
    capacity: cab.capacity,
    active_lines: cab.active_lines,
    degraded_count: lines.filter((l) => l.degraded === 1).length,
    lat_grid: cab.lat_grid,
    lng_grid: cab.lng_grid,
    lines: lines.map((l) => ({
      line_id: l.line_id,
      account_masked: "•••" + l.account_no.slice(-4),
      vip: l.vip,
      composite: l.composite,
      fix_type_pred: l.fix_type_pred,
      degraded: l.degraded === 1,
    })),
    zoneCabinets: zoneCabs.map((z) => ({
      id: z.id,
      code: z.code,
      lat_grid: z.lat_grid,
      lng_grid: z.lng_grid,
      degraded: z.degraded,
      isTarget: z.id === cabinetId,
    })),
  };
}

export interface OverviewData {
  lines_monitored: number;
  degraded_now: number;
  in_window: number;
  past_window: number;
  proposals_awaiting: number;
  lift_pct: number;
  model: string;
  loop: { stage: string; last_run: string | null }[];
  activity: AuditEntry[];
}

export function getOverview(): OverviewData {
  ensureSeeded();
  const db = getDb();
  const now = getNow(db);
  const threshold = getWindowThreshold();

  const linesMonitored = (db.prepare("SELECT COUNT(*) c FROM lines").get() as { c: number }).c;
  const degradedRows = db
    .prepare("SELECT degraded_since FROM line_runtime WHERE degraded = 1")
    .all() as { degraded_since: string | null }[];
  let inWindow = 0;
  let pastWindow = 0;
  for (const r of degradedRows) {
    const hrs = r.degraded_since
      ? (now.getTime() - new Date(r.degraded_since).getTime()) / HOUR_MS
      : 0;
    if (hrs >= threshold) pastWindow++;
    else inWindow++;
  }
  const awaiting = (
    db.prepare("SELECT COUNT(*) c FROM proposals WHERE status = 'proposed'").get() as { c: number }
  ).c;
  const liftRaw = metaValue("lift_current");
  const lift = liftRaw ? Number(liftRaw) : 0;

  const loop = [
    { stage: "Sense", last_run: metaValue("sense_last_run") },
    { stage: "Decide", last_run: metaValue("decide_last_run") },
    { stage: "Act", last_run: metaValue("act_last_run") },
    { stage: "Learn", last_run: metaValue("learn_last_run") },
  ];

  const activity = db
    .prepare("SELECT * FROM audit_log ORDER BY ts DESC LIMIT 12")
    .all() as AuditEntry[];

  return {
    lines_monitored: linesMonitored,
    degraded_now: degradedRows.length,
    in_window: inWindow,
    past_window: pastWindow,
    proposals_awaiting: awaiting,
    lift_pct: lift,
    model: currentModel(),
    loop,
    activity,
  };
}

export function getProposals(): (Proposal & { payload: unknown })[] {
  ensureSeeded();
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM proposals ORDER BY created_at DESC")
    .all() as Proposal[];
  return rows.map((p) => ({ ...p, payload: safeJson(p.payload_json) }));
}

export function getAudit(limit = 500): AuditEntry[] {
  ensureSeeded();
  const db = getDb();
  return db
    .prepare("SELECT * FROM audit_log ORDER BY ts DESC LIMIT ?")
    .all(limit) as AuditEntry[];
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
}

export interface ZoneTile {
  id: number;
  code: string;
  district: string;
  kind: "served" | "unserved";
  build_propensity: number;
  rank: number;
  suppressed: number;
  competitor_present: number;
  new_residential_index: number;
  population_density: number;
  outage_active: number;
}

export interface AcquisitionData {
  tiles: ZoneTile[]; // all zones for the SVG grid
  ranked: ZoneTile[]; // unserved, ranked by propensity
  model: string;
}

export function getAcquisitionData(): AcquisitionData {
  ensureSeeded();
  const db = getDb();
  const model = zoneModel();
  const tiles = db
    .prepare(
      `SELECT z.id, z.code, z.district, z.kind,
              zs.build_propensity, zs.rank, zs.suppressed,
              z.competitor_present, z.new_residential_index, z.population_density, z.outage_active
       FROM zones z
       JOIN zone_scores zs ON zs.zone_id = z.id AND zs.model_version = ?
       ORDER BY z.district, z.code`,
    )
    .all(model) as ZoneTile[];

  const ranked = tiles
    .filter((t) => t.kind === "unserved")
    .sort((a, b) => a.rank - b.rank);

  return { tiles, ranked, model };
}

export interface DebugData {
  now: string;
  counts: { table: string; count: number }[];
  distributions: {
    label: string;
    rows: { k: string; v: string }[];
  }[];
}

export function getDebugData(): DebugData {
  ensureSeeded();
  const db = getDb();

  const tables = [
    "vendors",
    "zones",
    "cabinets",
    "subscribers",
    "lines",
    "telemetry",
    "tickets",
    "scores",
    "zone_scores",
    "proposals",
    "outcomes",
    "audit_log",
    "model_versions",
  ];
  const counts = tables.map((t) => ({
    table: t,
    count: (db.prepare(`SELECT COUNT(*) c FROM ${t}`).get() as { c: number }).c,
  }));

  const num = (s: string): string => {
    const r = db.prepare(s).get() as { c: number } | undefined;
    return r ? Number(r.c).toLocaleString() : "—";
  };

  const distributions = [
    {
      label: "Subscribers",
      rows: [
        { k: "VIP share", v: num(`SELECT ROUND(100.0*SUM(vip)/COUNT(*),1) c FROM subscribers`) + "%" },
        { k: "Mean ARPU", v: "₱" + num(`SELECT ROUND(AVG(arpu)) c FROM subscribers`) },
        { k: "Median tenure (mo)", v: num(`SELECT tenure_months c FROM subscribers ORDER BY tenure_months LIMIT 1 OFFSET (SELECT COUNT(*)/2 FROM subscribers)`) },
      ],
    },
    {
      label: "Network state",
      rows: [
        { k: "Degraded now", v: num(`SELECT COUNT(*) c FROM line_runtime WHERE degraded=1`) },
        { k: "Predicted upstream", v: num(`SELECT COUNT(*) c FROM line_runtime r JOIN scores s ON s.line_id=r.line_id WHERE r.degraded=1 AND s.fix_type_pred='upstream' AND s.model_version=(SELECT value FROM app_meta WHERE key='current_model')`) },
        { k: "Active outages (zones)", v: num(`SELECT COUNT(*) c FROM zones WHERE outage_active=1`) },
        { k: "Holdout lines", v: num(`SELECT COUNT(*) c FROM line_runtime WHERE holdout=1`) },
      ],
    },
    {
      label: "Tickets (90d history)",
      rows: [
        { k: "Mean MTTR (hrs)", v: num(`SELECT ROUND(AVG(mttr_hrs),1) c FROM tickets WHERE mttr_hrs IS NOT NULL`) },
        { k: "Past-6h tail", v: num(`SELECT ROUND(100.0*SUM(CASE WHEN mttr_hrs>6 THEN 1 ELSE 0 END)/COUNT(*),1) c FROM tickets WHERE mttr_hrs IS NOT NULL`) + "%" },
        { k: "Invalid roll rate", v: num(`SELECT ROUND(100.0*SUM(CASE WHEN valid=0 THEN 1 ELSE 0 END)/COUNT(*),1) c FROM tickets`) + "%" },
      ],
    },
    {
      label: "Zones",
      rows: [
        { k: "Served", v: num(`SELECT COUNT(*) c FROM zones WHERE kind='served'`) },
        { k: "Unserved", v: num(`SELECT COUNT(*) c FROM zones WHERE kind='unserved'`) },
        { k: "Suppressed (acq)", v: num(`SELECT COUNT(*) c FROM zone_scores zs JOIN zones z ON z.id=zs.zone_id WHERE zs.suppressed=1 AND z.kind='unserved'`) },
      ],
    },
  ];

  return {
    now: getNow(db).toISOString(),
    counts,
    distributions,
  };
}
