import type Database from "better-sqlite3";

// Scoring constants (§5.3). Transparent, explainable formulas — no ML.
export const N_UPSTREAM = 8; // co-degrading lines (spanning ≥2 cabinets) ⇒ upstream fault
const SEVERITY_SCALE = 2.6; // deviation ratio that maps to full severity
const DEGRADED_THRESHOLD = 0.15; // severity above which a line counts as "degraded now"
const HOUR_MS = 3600 * 1000;

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-z));
}

function clamp(x: number, lo = 0, hi = 1): number {
  return Math.max(lo, Math.min(hi, x));
}

export interface FactorContribution {
  label: string;
  value: string;
  weight: number; // 0..1 relative contribution to churn_risk
}

// Model weights — the learn cycle tunes these from observed outcomes, which
// re-ranks the queue (§6.6). `gen` is the model generation (r3 → r4 …).
export interface Weights {
  degradation: number;
  vip: number;
  arpu: number;
  tenure: number;
  tickets: number;
}

export const BASE_WEIGHTS: Weights = {
  degradation: 2.7,
  vip: 0.55,
  arpu: 0.45,
  tenure: 0.75,
  tickets: 0.6,
};

// Each learn generation nudges weights toward the signals that predicted
// good outcomes (degradation urgency + prior-ticket recurrence + VIP value).
export function weightsForGeneration(gen: number): Weights {
  const steps = Math.max(0, gen - 3); // r3 is the baseline
  return {
    degradation: BASE_WEIGHTS.degradation + steps * 0.28,
    vip: BASE_WEIGHTS.vip + steps * 0.14,
    arpu: BASE_WEIGHTS.arpu - steps * 0.05,
    tenure: BASE_WEIGHTS.tenure + steps * 0.05,
    tickets: BASE_WEIGHTS.tickets + steps * 0.2,
  };
}

// Decompose churn_risk into named factor contributions for the "why" panel.
export function churnFactors(
  input: {
    hoursInDegradation: number;
    vip: number;
    arpu: number;
    tenureMonths: number;
    priorTickets: number;
  },
  weights: Weights = BASE_WEIGHTS,
): { churnRisk: number; factors: FactorContribution[] } {
  const hoursNorm = clamp(input.hoursInDegradation / 8);
  const arpuBand = clamp((input.arpu - 800) / 2000);
  const tenureNorm = clamp(input.tenureMonths / 48);
  const ticketsNorm = clamp(input.priorTickets / 4);

  const terms = {
    base: -1.15,
    degradation: weights.degradation * hoursNorm,
    vip: weights.vip * input.vip,
    arpu: weights.arpu * arpuBand,
    tenure: -weights.tenure * tenureNorm,
    tickets: weights.tickets * ticketsNorm,
  };
  const z =
    terms.base +
    terms.degradation +
    terms.vip +
    terms.arpu +
    terms.tenure +
    terms.tickets;
  const churnRisk = sigmoid(z);

  // Positive-pushing contributions, normalized for display bars.
  const raw: FactorContribution[] = [
    {
      label: "Hours in degradation",
      value: input.hoursInDegradation.toFixed(1) + " hrs",
      weight: Math.max(0, terms.degradation),
    },
    {
      label: "Prior valid tickets",
      value: String(input.priorTickets),
      weight: Math.max(0, terms.tickets),
    },
    {
      label: "ARPU band",
      value: "₱" + Math.round(input.arpu).toLocaleString(),
      weight: Math.max(0, terms.arpu),
    },
    {
      label: "VIP status",
      value: input.vip ? "VIP" : "Standard",
      weight: Math.max(0, terms.vip),
    },
    {
      label: "Tenure (retention pull)",
      value: input.tenureMonths + " mo",
      weight: Math.max(0, -terms.tenure) * 0.001, // stabilizing factor, small display weight
    },
  ];
  const total = raw.reduce((s, f) => s + f.weight, 0) || 1;
  const factors = raw
    .map((f) => ({ ...f, weight: f.weight / total }))
    .sort((a, b) => b.weight - a.weight);

  return { churnRisk, factors };
}

interface LineRow {
  id: number;
  cabinet_id: number;
  zone_id: number;
  baseline_latency_ms: number;
  baseline_loss_pct: number;
  vip: number;
  arpu: number;
  tenure_months: number;
  outage_active: number;
}

export interface ScoreResult {
  line_id: number;
  degradation_severity: number;
  churn_risk: number;
  composite: number;
  fix_type_pred: "on_site" | "upstream";
  degraded: boolean;
  degraded_since: string | null;
  last_latency_ms: number;
  last_loss_pct: number;
}

// Compute (but do not persist) scores for every line, deterministically from
// telemetry + baselines. Persistence is done by writeScores().
export function computeLineScores(
  db: Database.Database,
  now: Date,
  weights: Weights = BASE_WEIGHTS,
): ScoreResult[] {
  const lines = db
    .prepare(
      `SELECT l.id, l.cabinet_id, s.zone_id, l.baseline_latency_ms, l.baseline_loss_pct,
              s.vip, s.arpu, s.tenure_months, z.outage_active
       FROM lines l
       JOIN subscribers s ON s.id = l.subscriber_id
       JOIN zones z ON z.id = s.zone_id`,
    )
    .all() as LineRow[];

  const cut6 = new Date(now.getTime() - 6 * HOUR_MS).toISOString();
  const cut24 = new Date(now.getTime() - 24 * HOUR_MS).toISOString();

  const agg6 = new Map<
    number,
    { lat: number; loss: number; drops: number }
  >();
  for (const r of db
    .prepare(
      `SELECT line_id, AVG(latency_ms) lat, AVG(packet_loss_pct) loss, SUM(sync_drops) drops
       FROM telemetry WHERE ts >= ? GROUP BY line_id`,
    )
    .all(cut6) as { line_id: number; lat: number; loss: number; drops: number }[]) {
    agg6.set(r.line_id, { lat: r.lat, loss: r.loss, drops: r.drops });
  }

  // Last-24h hourly rows to find the current degradation episode start.
  const recent = db
    .prepare(
      `SELECT line_id, ts, latency_ms, packet_loss_pct FROM telemetry
       WHERE ts >= ? ORDER BY line_id, ts`,
    )
    .all(cut24) as {
    line_id: number;
    ts: string;
    latency_ms: number;
    packet_loss_pct: number;
  }[];
  const recentByLine = new Map<number, typeof recent>();
  for (const row of recent) {
    let arr = recentByLine.get(row.line_id);
    if (!arr) {
      arr = [];
      recentByLine.set(row.line_id, arr);
    }
    arr.push(row);
  }

  const ticketCounts = new Map<number, number>();
  for (const r of db
    .prepare(
      `SELECT line_id, COUNT(*) c FROM tickets WHERE valid = 1 GROUP BY line_id`,
    )
    .all() as { line_id: number; c: number }[]) {
    ticketCounts.set(r.line_id, r.c);
  }

  // First pass: severity + degradation state.
  const prelim = new Map<
    number,
    ScoreResult & { hoursInDeg: number; line: LineRow }
  >();

  for (const line of lines) {
    const a = agg6.get(line.id);
    const lastLat = a ? a.lat : line.baseline_latency_ms;
    const lastLoss = a ? a.loss : line.baseline_loss_pct;

    const latDev = Math.max(
      0,
      (lastLat - line.baseline_latency_ms) / line.baseline_latency_ms,
    );
    const lossDev = Math.max(
      0,
      (lastLoss - line.baseline_loss_pct) / Math.max(line.baseline_loss_pct, 0.2),
    );
    const severity = clamp((0.6 * latDev + 0.4 * lossDev) / SEVERITY_SCALE);

    // Episode start: walk recent hours backward from now while degraded.
    const rows = recentByLine.get(line.id) || [];
    const isHourBad = (r: { latency_ms: number; packet_loss_pct: number }) =>
      r.latency_ms > line.baseline_latency_ms * 1.35 ||
      r.packet_loss_pct > line.baseline_loss_pct + 1.5;

    let degradedSince: string | null = null;
    const mostRecentBad = rows.length > 0 && isHourBad(rows[rows.length - 1]);
    if (mostRecentBad) {
      for (let i = rows.length - 1; i >= 0; i--) {
        if (isHourBad(rows[i])) degradedSince = rows[i].ts;
        else break;
      }
    }

    const degraded = severity >= DEGRADED_THRESHOLD && mostRecentBad;
    const hoursInDeg =
      degraded && degradedSince
        ? (now.getTime() - new Date(degradedSince).getTime()) / HOUR_MS
        : 0;

    const { churnRisk } = churnFactors(
      {
        hoursInDegradation: hoursInDeg,
        vip: line.vip,
        arpu: line.arpu,
        tenureMonths: line.tenure_months,
        priorTickets: ticketCounts.get(line.id) || 0,
      },
      weights,
    );

    prelim.set(line.id, {
      line_id: line.id,
      degradation_severity: severity,
      churn_risk: churnRisk,
      composite: churnRisk * severity,
      fix_type_pred: "on_site",
      degraded,
      degraded_since: degraded ? degradedSince : null,
      last_latency_ms: lastLat,
      last_loss_pct: lastLoss,
      hoursInDeg,
      line,
    });
  }

  // Second pass: fix_type. Upstream if zone outage active OR ≥N degraded lines
  // in the zone spanning ≥2 cabinets (a shared upstream fault), else on_site.
  const zoneDegraded = new Map<number, Set<number>>(); // zone -> set of cabinets with degraded lines
  const zoneDegradedCount = new Map<number, number>();
  for (const p of prelim.values()) {
    if (!p.degraded) continue;
    const z = p.line.zone_id;
    if (!zoneDegraded.has(z)) zoneDegraded.set(z, new Set());
    zoneDegraded.get(z)!.add(p.line.cabinet_id);
    zoneDegradedCount.set(z, (zoneDegradedCount.get(z) || 0) + 1);
  }

  for (const p of prelim.values()) {
    const z = p.line.zone_id;
    const outage = p.line.outage_active === 1;
    const zoneCount = zoneDegradedCount.get(z) || 0;
    const zoneCabinets = zoneDegraded.get(z)?.size || 0;
    const upstream =
      p.degraded &&
      (outage || (zoneCount >= N_UPSTREAM && zoneCabinets >= 2));
    p.fix_type_pred = upstream ? "upstream" : "on_site";
  }

  return Array.from(prelim.values()).map(({ hoursInDeg, line, ...rest }) => rest);
}

// Persist scores + runtime for a model version and assign ranks.
export function writeScores(
  db: Database.Database,
  modelVersion: string,
  now: Date,
  holdout: Map<number, number>,
  weights: Weights = BASE_WEIGHTS,
): ScoreResult[] {
  const results = computeLineScores(db, now, weights);

  // Rank: composite desc, VIP tie-break, ARPU tie-break (§5.3).
  const meta = new Map(
    (
      db
        .prepare(
          `SELECT l.id, s.vip, s.arpu FROM lines l JOIN subscribers s ON s.id = l.subscriber_id`,
        )
        .all() as { id: number; vip: number; arpu: number }[]
    ).map((r) => [r.id, r]),
  );

  const ranked = results
    .slice()
    .sort((a, b) => {
      if (b.composite !== a.composite) return b.composite - a.composite;
      const ma = meta.get(a.line_id)!;
      const mb = meta.get(b.line_id)!;
      if (mb.vip !== ma.vip) return mb.vip - ma.vip;
      return mb.arpu - ma.arpu;
    });

  const scoredAt = now.toISOString();
  const insScore = db.prepare(
    `INSERT OR REPLACE INTO scores
     (line_id, model_version, churn_risk, degradation_severity, composite, fix_type_pred, rank, scored_at)
     VALUES (?,?,?,?,?,?,?,?)`,
  );
  const upRuntime = db.prepare(
    `INSERT OR REPLACE INTO line_runtime
     (line_id, degraded, degraded_since, last_latency_ms, last_loss_pct, holdout)
     VALUES (?,?,?,?,?,?)`,
  );

  const tx = db.transaction(() => {
    ranked.forEach((r, i) => {
      insScore.run(
        r.line_id,
        modelVersion,
        r.churn_risk,
        r.degradation_severity,
        r.composite,
        r.fix_type_pred,
        i + 1,
        scoredAt,
      );
      upRuntime.run(
        r.line_id,
        r.degraded ? 1 : 0,
        r.degraded_since,
        r.last_latency_ms,
        r.last_loss_pct,
        holdout.get(r.line_id) ?? 0,
      );
    });
  });
  tx();

  return ranked;
}

export function writeZoneScores(
  db: Database.Database,
  modelVersion: string,
  now: Date,
): void {
  const zones = db
    .prepare(
      `SELECT id, kind, population_density, competitor_present, new_residential_index, outage_active
       FROM zones`,
    )
    .all() as {
    id: number;
    kind: string;
    population_density: number;
    competitor_present: number;
    new_residential_index: number;
    outage_active: number;
  }[];

  const scored = zones.map((z) => {
    const competitorGap = z.competitor_present ? 0.35 : 1.0;
    const propensity =
      z.kind === "unserved"
        ? clamp(z.new_residential_index * z.population_density * competitorGap)
        : 0;
    return {
      zone_id: z.id,
      build_propensity: propensity,
      suppressed: z.outage_active ? 1 : 0,
      kind: z.kind,
    };
  });

  // Rank unserved zones by propensity desc (suppressed still ranked, flagged).
  const unserved = scored
    .filter((z) => z.kind === "unserved")
    .sort((a, b) => b.build_propensity - a.build_propensity);
  const rankOf = new Map<number, number>();
  unserved.forEach((z, i) => rankOf.set(z.zone_id, i + 1));

  const scoredAt = now.toISOString();
  const ins = db.prepare(
    `INSERT OR REPLACE INTO zone_scores
     (zone_id, model_version, build_propensity, rank, suppressed, scored_at)
     VALUES (?,?,?,?,?,?)`,
  );
  const tx = db.transaction(() => {
    for (const z of scored) {
      ins.run(
        z.zone_id,
        modelVersion,
        z.build_propensity,
        rankOf.get(z.zone_id) ?? 0,
        z.suppressed,
        scoredAt,
      );
    }
  });
  tx();
}
