// SQLite schema (§5.1). The `app_meta` and `line_runtime` tables are internal
// derived caches (seed-time "now", degradation episode state) that keep the
// UI queries simple and stable; all PRD-specified tables are present verbatim.

export const SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = OFF;

DROP TABLE IF EXISTS telemetry;
DROP TABLE IF EXISTS tickets;
DROP TABLE IF EXISTS scores;
DROP TABLE IF EXISTS zone_scores;
DROP TABLE IF EXISTS proposals;
DROP TABLE IF EXISTS audit_log;
DROP TABLE IF EXISTS outcomes;
DROP TABLE IF EXISTS model_versions;
DROP TABLE IF EXISTS lines;
DROP TABLE IF EXISTS subscribers;
DROP TABLE IF EXISTS cabinets;
DROP TABLE IF EXISTS zones;
DROP TABLE IF EXISTS vendors;
DROP TABLE IF EXISTS line_runtime;
DROP TABLE IF EXISTS app_meta;

CREATE TABLE vendors (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  region_coverage TEXT NOT NULL,
  avg_mttr_hrs REAL NOT NULL
);

CREATE TABLE zones (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL,
  district TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('served','unserved')),
  population_density REAL NOT NULL,
  competitor_present INTEGER NOT NULL,
  new_residential_index REAL NOT NULL,
  outage_active INTEGER NOT NULL
);

CREATE TABLE cabinets (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL,
  zone_id INTEGER NOT NULL REFERENCES zones(id),
  lat_grid INTEGER NOT NULL,
  lng_grid INTEGER NOT NULL,
  capacity INTEGER NOT NULL,
  active_lines INTEGER NOT NULL
);

CREATE TABLE subscribers (
  id INTEGER PRIMARY KEY,
  account_no TEXT NOT NULL,
  plan TEXT NOT NULL,
  arpu REAL NOT NULL,
  tenure_months INTEGER NOT NULL,
  vip INTEGER NOT NULL,
  cabinet_id INTEGER NOT NULL REFERENCES cabinets(id),
  zone_id INTEGER NOT NULL REFERENCES zones(id)
);

CREATE TABLE lines (
  id INTEGER PRIMARY KEY,
  subscriber_id INTEGER NOT NULL REFERENCES subscribers(id),
  cabinet_id INTEGER NOT NULL REFERENCES cabinets(id),
  status TEXT NOT NULL,
  baseline_latency_ms REAL NOT NULL,
  baseline_loss_pct REAL NOT NULL
);

CREATE TABLE telemetry (
  line_id INTEGER NOT NULL REFERENCES lines(id),
  ts TEXT NOT NULL,
  latency_ms REAL NOT NULL,
  packet_loss_pct REAL NOT NULL,
  sync_drops INTEGER NOT NULL
);
CREATE INDEX idx_telemetry_line_ts ON telemetry(line_id, ts);

CREATE TABLE tickets (
  id INTEGER PRIMARY KEY,
  line_id INTEGER NOT NULL REFERENCES lines(id),
  vendor_id INTEGER NOT NULL REFERENCES vendors(id),
  opened_at TEXT NOT NULL,
  closed_at TEXT,
  type TEXT NOT NULL CHECK (type IN ('repair','install')),
  valid INTEGER NOT NULL,
  fix_type TEXT NOT NULL CHECK (fix_type IN ('on_site','upstream')),
  mttr_hrs REAL
);
CREATE INDEX idx_tickets_line ON tickets(line_id);
CREATE INDEX idx_tickets_vendor ON tickets(vendor_id);

CREATE TABLE scores (
  line_id INTEGER NOT NULL REFERENCES lines(id),
  model_version TEXT NOT NULL,
  churn_risk REAL NOT NULL,
  degradation_severity REAL NOT NULL,
  composite REAL NOT NULL,
  fix_type_pred TEXT NOT NULL CHECK (fix_type_pred IN ('on_site','upstream')),
  rank INTEGER NOT NULL,
  scored_at TEXT NOT NULL,
  PRIMARY KEY (line_id, model_version)
);

CREATE TABLE zone_scores (
  zone_id INTEGER NOT NULL REFERENCES zones(id),
  model_version TEXT NOT NULL,
  build_propensity REAL NOT NULL,
  rank INTEGER NOT NULL,
  suppressed INTEGER NOT NULL,
  scored_at TEXT NOT NULL,
  PRIMARY KEY (zone_id, model_version)
);

CREATE TABLE proposals (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('dispatch','notify_credit','build_tranche','budget_shift')),
  target_ref TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  rationale TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('proposed','approved','edited','rejected','executed')),
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decided_by TEXT,
  executed_at TEXT
);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL,
  actor TEXT NOT NULL,
  role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  detail_json TEXT NOT NULL
);

CREATE TABLE outcomes (
  id INTEGER PRIMARY KEY,
  proposal_id INTEGER REFERENCES proposals(id),
  line_id INTEGER REFERENCES lines(id),
  kind TEXT NOT NULL CHECK (kind IN ('repaired_in_window','repaired_late','saved','churned','converted')),
  holdout INTEGER NOT NULL,
  recorded_at TEXT NOT NULL
);

CREATE TABLE model_versions (
  version TEXT PRIMARY KEY,
  trained_at TEXT NOT NULL,
  notes TEXT NOT NULL,
  lift_vs_holdout_pct REAL NOT NULL
);

CREATE TABLE line_runtime (
  line_id INTEGER PRIMARY KEY REFERENCES lines(id),
  degraded INTEGER NOT NULL,
  degraded_since TEXT,
  last_latency_ms REAL NOT NULL,
  last_loss_pct REAL NOT NULL,
  holdout INTEGER NOT NULL
);

CREATE TABLE app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;
