// Domain types mirroring the SQLite schema (§5.1).

export type Role = "cx_ops" | "planner" | "marketing";

export const ROLE_LABELS: Record<Role, string> = {
  cx_ops: "CX Ops",
  planner: "Planner",
  marketing: "Marketing (read-only)",
};

export type ProposalKind =
  | "dispatch"
  | "notify_credit"
  | "build_tranche"
  | "budget_shift";

export type ProposalStatus =
  | "proposed"
  | "approved"
  | "edited"
  | "rejected"
  | "executed";

export type FixType = "on_site" | "upstream";

export interface Vendor {
  id: number;
  name: string;
  region_coverage: string;
  avg_mttr_hrs: number;
}

export interface Cabinet {
  id: number;
  code: string;
  zone_id: number;
  lat_grid: number;
  lng_grid: number;
  capacity: number;
  active_lines: number;
}

export interface Zone {
  id: number;
  code: string;
  district: string;
  kind: "served" | "unserved";
  population_density: number;
  competitor_present: number;
  new_residential_index: number;
  outage_active: number;
}

export interface Subscriber {
  id: number;
  account_no: string;
  plan: string;
  arpu: number;
  tenure_months: number;
  vip: number;
  cabinet_id: number;
  zone_id: number;
}

export interface Line {
  id: number;
  subscriber_id: number;
  cabinet_id: number;
  status: string;
  baseline_latency_ms: number;
  baseline_loss_pct: number;
}

export interface Telemetry {
  line_id: number;
  ts: string;
  latency_ms: number;
  packet_loss_pct: number;
  sync_drops: number;
}

export interface Ticket {
  id: number;
  line_id: number;
  vendor_id: number;
  opened_at: string;
  closed_at: string | null;
  type: "repair" | "install";
  valid: number;
  fix_type: FixType;
  mttr_hrs: number | null;
}

export interface Score {
  line_id: number;
  model_version: string;
  churn_risk: number;
  degradation_severity: number;
  composite: number;
  fix_type_pred: FixType;
  rank: number;
  scored_at: string;
}

export interface ZoneScore {
  zone_id: number;
  model_version: string;
  build_propensity: number;
  rank: number;
  suppressed: number;
  scored_at: string;
}

export interface Proposal {
  id: number;
  kind: ProposalKind;
  target_ref: string;
  payload_json: string;
  rationale: string;
  status: ProposalStatus;
  created_at: string;
  decided_at: string | null;
  decided_by: string | null;
  executed_at: string | null;
}

export interface AuditEntry {
  id: number;
  ts: string;
  actor: string;
  role: string;
  action: string;
  entity: string;
  detail_json: string;
}

export interface Outcome {
  id: number;
  proposal_id: number | null;
  line_id: number | null;
  kind:
    | "repaired_in_window"
    | "repaired_late"
    | "saved"
    | "churned"
    | "converted";
  holdout: number;
  recorded_at: string;
}

export interface ModelVersion {
  version: string;
  trained_at: string;
  notes: string;
  lift_vs_holdout_pct: number;
}

// Composite row used by the intervention queue.
export interface QueueRow {
  line_id: number;
  rank: number;
  account_no: string;
  plan: string;
  arpu: number;
  vip: number;
  tenure_months: number;
  cabinet_code: string;
  cabinet_id: number;
  zone_code: string;
  district: string;
  vendor_id: number;
  vendor_name: string;
  churn_risk: number;
  degradation_severity: number;
  composite: number;
  fix_type_pred: FixType;
  hours_in_degradation: number;
  model_version: string;
}
