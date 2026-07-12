import "server-only";
import { getDb, getNow } from "./db";
import { seedDatabase } from "./seed";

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
