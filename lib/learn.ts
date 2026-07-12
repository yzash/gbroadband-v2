import "server-only";
import { getDb, getNow } from "./db";
import { ensureSeeded, currentModel } from "./queries";
import { writeScores, weightsForGeneration } from "./scoring";
import { writeAudit } from "./proposals";
import type { ModelVersion } from "./types";

const GOOD = "('repaired_in_window','saved')";

function rate(db: ReturnType<typeof getDb>, holdout: number, where = ""): number {
  const total = (
    db.prepare(`SELECT COUNT(*) c FROM outcomes WHERE holdout = ? ${where}`).get(holdout) as { c: number }
  ).c;
  if (!total) return 0;
  const good = (
    db.prepare(`SELECT COUNT(*) c FROM outcomes WHERE holdout = ? AND kind IN ${GOOD} ${where}`).get(holdout) as { c: number }
  ).c;
  return good / total;
}

export interface LearnData {
  model: string;
  lift_pct: number;
  acted_rate: number;
  holdout_rate: number;
  series: { week: string; acted: number; holdout: number }[];
  repairs_in_window_pct: number;
  invalid_roll_baseline: number;
  invalid_roll_projected: number;
  versions: ModelVersion[];
}

export function getLearnData(): LearnData {
  ensureSeeded();
  const db = getDb();
  const now = getNow(db);

  const actedRate = rate(db, 0);
  const holdoutRate = rate(db, 1);
  const lift = Number(((actedRate - holdoutRate) * 100).toFixed(1));

  // Weekly buckets over the last 8 weeks; carry forward the last known rate
  // through any empty bucket so the line reads as a trend, not a cliff.
  const series: LearnData["series"] = [];
  const WEEK = 7 * 24 * 3600 * 1000;
  let lastActed = actedRate * 100;
  let lastHoldout = holdoutRate * 100;
  for (let w = 7; w >= 0; w--) {
    const end = new Date(now.getTime() - w * WEEK);
    const start = new Date(end.getTime() - WEEK);
    const clause = `AND recorded_at >= '${start.toISOString()}' AND recorded_at < '${end.toISOString()}'`;
    const actedCount = (
      db.prepare(`SELECT COUNT(*) c FROM outcomes WHERE holdout=0 ${clause}`).get() as { c: number }
    ).c;
    const holdoutCount = (
      db.prepare(`SELECT COUNT(*) c FROM outcomes WHERE holdout=1 ${clause}`).get() as { c: number }
    ).c;
    if (actedCount > 0) lastActed = rate(db, 0, clause) * 100;
    if (holdoutCount > 0) lastHoldout = rate(db, 1, clause) * 100;
    series.push({
      week: end.toLocaleDateString("en-PH", { month: "short", day: "numeric" }),
      acted: Number(lastActed.toFixed(1)),
      holdout: Number(lastHoldout.toFixed(1)),
    });
  }

  const inWindow = (
    db.prepare(`SELECT COUNT(*) c FROM outcomes WHERE holdout=0 AND kind='repaired_in_window'`).get() as { c: number }
  ).c;
  const inWindowDenom = (
    db.prepare(`SELECT COUNT(*) c FROM outcomes WHERE holdout=0 AND kind IN ('repaired_in_window','repaired_late')`).get() as { c: number }
  ).c;
  const repairsInWindowPct = inWindowDenom ? Number(((inWindow / inWindowDenom) * 100).toFixed(0)) : 0;

  // Invalid-roll rate: historical baseline vs projected under fix-type gating
  // (upstream faults are correctly kept off the dispatch board).
  const baselineInvalid =
    ((db.prepare(`SELECT AVG(CASE WHEN valid=0 THEN 1.0 ELSE 0 END) r FROM tickets`).get() as { r: number }).r || 0) * 100;
  const degraded = (db.prepare(`SELECT COUNT(*) c FROM line_runtime WHERE degraded=1`).get() as { c: number }).c || 1;
  const upstream = (
    db.prepare(
      `SELECT COUNT(*) c FROM line_runtime r JOIN scores s ON s.line_id=r.line_id
       WHERE r.degraded=1 AND s.fix_type_pred='upstream' AND s.model_version=(SELECT value FROM app_meta WHERE key='current_model')`,
    ).get() as { c: number }
  ).c;
  const gating = 0.6 * (upstream / degraded); // share of invalid rolls avoided
  const projectedInvalid = baselineInvalid * (1 - gating);

  const versions = db
    .prepare("SELECT * FROM model_versions ORDER BY trained_at DESC")
    .all() as ModelVersion[];

  return {
    model: currentModel(),
    lift_pct: lift,
    acted_rate: Number((actedRate * 100).toFixed(1)),
    holdout_rate: Number((holdoutRate * 100).toFixed(1)),
    series,
    repairs_in_window_pct: repairsInWindowPct,
    invalid_roll_baseline: Number(baselineInvalid.toFixed(1)),
    invalid_roll_projected: Number(projectedInvalid.toFixed(1)),
    versions,
  };
}

export interface LearnCycleResult {
  from: string;
  to: string;
  rank_changes: number;
  lift_pct: number;
}

export function runLearnCycle(actor: { name: string; role: string }): LearnCycleResult {
  ensureSeeded();
  const db = getDb();
  const now = getNow(db);
  const fromVersion = currentModel();
  const gen = Number(fromVersion.match(/r(\d+)$/)?.[1] ?? "3");
  const newGen = gen + 1;
  const toVersion = `retention-r${newGen}`;

  const holdout = new Map<number, number>(
    (db.prepare("SELECT line_id, holdout FROM line_runtime").all() as { line_id: number; holdout: number }[]).map(
      (r) => [r.line_id, r.holdout],
    ),
  );

  // Old ranks for degraded lines (to measure re-ranking).
  const oldRanks = new Map<number, number>(
    (
      db
        .prepare(
          `SELECT s.line_id, s.rank FROM scores s JOIN line_runtime r ON r.line_id=s.line_id
           WHERE s.model_version=? AND r.degraded=1`,
        )
        .all(fromVersion) as { line_id: number; rank: number }[]
    ).map((r) => [r.line_id, r.rank]),
  );

  writeScores(db, toVersion, now, holdout, weightsForGeneration(newGen));

  const newRanks = new Map<number, number>(
    (
      db
        .prepare(
          `SELECT s.line_id, s.rank FROM scores s JOIN line_runtime r ON r.line_id=s.line_id
           WHERE s.model_version=? AND r.degraded=1`,
        )
        .all(toVersion) as { line_id: number; rank: number }[]
    ).map((r) => [r.line_id, r.rank]),
  );

  let changes = 0;
  for (const [lineId, oldRank] of oldRanks) {
    if (newRanks.get(lineId) !== oldRank) changes++;
  }

  // Update current model, recompute lift, log a new model version.
  db.prepare("INSERT OR REPLACE INTO app_meta (key,value) VALUES ('current_model', ?)").run(toVersion);

  const actedRate = rate(db, 0);
  const holdoutRate = rate(db, 1);
  const lift = Number(((actedRate - holdoutRate) * 100).toFixed(1));

  db.prepare(
    `INSERT OR REPLACE INTO model_versions (version, trained_at, notes, lift_vs_holdout_pct) VALUES (?,?,?,?)`,
  ).run(
    toVersion,
    now.toISOString(),
    `Learn cycle from ${fromVersion}: reweighted toward degradation urgency + ticket recurrence; ${changes} queue rank changes.`,
    lift,
  );
  db.prepare("INSERT OR REPLACE INTO app_meta (key,value) VALUES ('lift_current', ?)").run(String(lift));
  db.prepare("INSERT OR REPLACE INTO app_meta (key,value) VALUES ('rank_diff', ?)").run(
    JSON.stringify({ changed: changes, from: fromVersion, to: toVersion }),
  );
  db.prepare("INSERT OR REPLACE INTO app_meta (key,value) VALUES ('learn_last_run', ?)").run(now.toISOString());

  writeAudit(actor, "learn.run", `model:${toVersion}`, {
    from: fromVersion,
    to: toVersion,
    rank_changes: changes,
    lift_pct: lift,
  });

  return { from: fromVersion, to: toVersion, rank_changes: changes, lift_pct: lift };
}
