import type Database from "better-sqlite3";
import { RNG } from "./rng";
import { SCHEMA_SQL } from "./schema";
import { getDb } from "./db";
import { writeScores, writeZoneScores } from "./scoring";

export const INITIAL_MODEL = "retention-r3";
export const ZONE_MODEL = "acq-r2";

const VENDORS = [
  { name: "LuzonLink Field Services", districts: ["Quezon City NE", "Quezon City NW", "Caloocan", "Valenzuela"], mttr: 4.7 },
  { name: "MetroFiber Works", districts: ["Marikina", "Pasig", "Mandaluyong", "San Juan"], mttr: 5.0 },
  { name: "ArcNet Services", districts: ["Taguig", "Makati", "Pasay", "Malabon"], mttr: 5.4 },
  { name: "Bayview Field Ops", districts: ["Parañaque", "Las Piñas", "Muntinlupa", "Navotas"], mttr: 5.9 },
];

const ALL_DISTRICTS = VENDORS.flatMap((v) => v.districts);
const DISTRICT_VENDOR = new Map<string, number>();
VENDORS.forEach((v, vi) => v.districts.forEach((d) => DISTRICT_VENDOR.set(d, vi + 1)));

const PLANS = [
  { name: "Fiber 100", min: 800, max: 1300 },
  { name: "Fiber 300", min: 1300, max: 1900 },
  { name: "Fiber 600", min: 1900, max: 2800 },
  { name: "Fiber 1G", min: 2800, max: 5200 },
];

const HOUR_MS = 3600 * 1000;

function planForArpu(arpu: number): string {
  for (const p of PLANS) if (arpu <= p.max) return p.name;
  return PLANS[PLANS.length - 1].name;
}

interface DegradeSpec {
  sinceHoursAgo: number;
  latencyMult: number;
  lossAdd: number;
}

export function seedDatabase(db: Database.Database = getDb()): {
  now: Date;
  counts: Record<string, number>;
} {
  const rng = new RNG(42);
  db.exec(SCHEMA_SQL);
  db.pragma("foreign_keys = ON"); // restore after schema rebuild

  const now = new Date();
  now.setMinutes(0, 0, 0); // align to the hour so telemetry is tidy

  const setMeta = db.prepare(
    "INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)",
  );

  // ---- Vendors ----
  const insVendor = db.prepare(
    "INSERT INTO vendors (id, name, region_coverage, avg_mttr_hrs) VALUES (?,?,?,?)",
  );
  VENDORS.forEach((v, i) =>
    insVendor.run(i + 1, v.name, v.districts.join(", "), v.mttr),
  );

  // ---- Zones (~40) ----
  const insZone = db.prepare(
    `INSERT INTO zones (id, code, district, kind, population_density, competitor_present, new_residential_index, outage_active)
     VALUES (?,?,?,?,?,?,?,?)`,
  );
  const TOTAL_ZONES = 40;
  const zones: {
    id: number;
    district: string;
    kind: "served" | "unserved";
    outage: number;
  }[] = [];

  // Reserve indices for injected conditions.
  const unservedTarget = 7; // ~7 unserved zones
  const zoneAssignments: ("served" | "unserved")[] = [];
  for (let i = 0; i < TOTAL_ZONES; i++)
    zoneAssignments.push(i < unservedTarget ? "unserved" : "served");
  const shuffledKinds = rng.shuffle(zoneAssignments);

  const districtCounter = new Map<string, number>();
  for (let i = 0; i < TOTAL_ZONES; i++) {
    const district = ALL_DISTRICTS[i % ALL_DISTRICTS.length];
    const n = (districtCounter.get(district) || 0) + 1;
    districtCounter.set(district, n);
    const kind = shuffledKinds[i];
    zones.push({ id: i + 1, district, kind, outage: 0 });
  }

  // Injected: 3-4 unserved high-NRI, no-competitor zones; one overlaps an outage.
  const unservedIds = zones.filter((z) => z.kind === "unserved").map((z) => z.id);
  const highNri = new Set(rng.shuffle(unservedIds).slice(0, 4));
  const acqSuppressedZone = Array.from(highNri)[0]; // this one gets an active outage

  // Injected: one SERVED zone with an active upstream fiber cut.
  const servedIds = zones.filter((z) => z.kind === "served").map((z) => z.id);
  const fiberCutZone = rng.shuffle(servedIds)[0];

  for (const z of zones) {
    const outage =
      z.id === acqSuppressedZone || z.id === fiberCutZone ? 1 : 0;
    z.outage = outage;
    const density = rng.uniform(0.35, 1.0);
    const competitor = z.kind === "unserved" && highNri.has(z.id) ? 0 : rng.bool(0.55) ? 1 : 0;
    const nri =
      z.kind === "unserved"
        ? highNri.has(z.id)
          ? rng.uniform(0.72, 0.95)
          : rng.uniform(0.2, 0.6)
        : rng.uniform(0.05, 0.35);
    const abbr = z.district
      .split(" ")
      .map((w) => w[0])
      .join("")
      .toUpperCase();
    const suffix = String(z.id).padStart(2, "0");
    insZone.run(
      z.id,
      `Z-${abbr}-${suffix}`,
      z.district,
      z.kind,
      Number(density.toFixed(3)),
      competitor,
      Number(nri.toFixed(3)),
      outage,
    );
  }

  // ---- Cabinets (~60) in served zones ----
  const insCabinet = db.prepare(
    `INSERT INTO cabinets (id, code, zone_id, lat_grid, lng_grid, capacity, active_lines)
     VALUES (?,?,?,?,?,?,?)`,
  );
  const cabinets: {
    id: number;
    zone_id: number;
    capacity: number;
    active_lines: number;
    district: string;
  }[] = [];
  let cabId = 0;
  const servedZones = zones.filter((z) => z.kind === "served");
  // Distribute ~60 cabinets across served zones.
  const TARGET_CABINETS = 60;
  for (const z of servedZones) {
    const count = rng.int(1, 2) + (cabId < TARGET_CABINETS - servedZones.length ? 1 : 0);
    for (let c = 0; c < count && cabId < TARGET_CABINETS; c++) {
      cabId++;
      const capacity = rng.int(30, 68);
      const active = Math.round(capacity * rng.uniform(0.68, 0.9));
      cabinets.push({
        id: cabId,
        zone_id: z.id,
        capacity,
        active_lines: active,
        district: z.district,
      });
    }
  }
  // Ensure we hit ~target by topping up on random served zones.
  while (cabId < TARGET_CABINETS) {
    cabId++;
    const z = rng.pick(servedZones);
    const capacity = rng.int(30, 68);
    cabinets.push({
      id: cabId,
      zone_id: z.id,
      capacity,
      active_lines: Math.round(capacity * rng.uniform(0.68, 0.9)),
      district: z.district,
    });
  }
  cabinets.forEach((c, i) => {
    insCabinet.run(
      c.id,
      `CAB-${String(c.id).padStart(3, "0")}`,
      c.zone_id,
      (i % 8) + 1,
      Math.floor(i / 8) + 1,
      c.capacity,
      c.active_lines,
    );
  });

  // ---- Subscribers + lines ----
  const insSub = db.prepare(
    `INSERT INTO subscribers (id, account_no, plan, arpu, tenure_months, vip, cabinet_id, zone_id)
     VALUES (?,?,?,?,?,?,?,?)`,
  );
  const insLine = db.prepare(
    `INSERT INTO lines (id, subscriber_id, cabinet_id, status, baseline_latency_ms, baseline_loss_pct)
     VALUES (?,?,?,?,?,?)`,
  );

  interface LineInfo {
    id: number;
    cabinet_id: number;
    zone_id: number;
    vip: number;
    baseline_latency_ms: number;
    baseline_loss_pct: number;
    vendor_id: number;
  }
  const lines: LineInfo[] = [];
  const cabinetLines = new Map<number, number[]>();

  let subId = 0;
  let lineId = 0;
  const insertPeople = db.transaction(() => {
    for (const cab of cabinets) {
      for (let k = 0; k < cab.active_lines; k++) {
        subId++;
        lineId++;
        const vip = rng.bool(0.08) ? 1 : 0;
        const arpu = Math.round(
          Math.min(6000, Math.max(650, rng.logNormal(1700, 0.42))),
        );
        const tenure = rng.int(1, 60);
        const accountNo = String(rng.int(1000000000, 9999999999));
        insSub.run(
          subId,
          accountNo,
          planForArpu(arpu),
          arpu,
          tenure,
          vip,
          cab.id,
          cab.zone_id,
        );
        const baseLat = Number(
          Math.min(48, Math.max(9, rng.normal(22, 5))).toFixed(1),
        );
        const baseLoss = Number(rng.uniform(0.1, 0.8).toFixed(2));
        insLine.run(lineId, subId, cab.id, "active", baseLat, baseLoss);
        const vendorId = DISTRICT_VENDOR.get(cab.district) || 1;
        const info: LineInfo = {
          id: lineId,
          cabinet_id: cab.id,
          zone_id: cab.zone_id,
          vip,
          baseline_latency_ms: baseLat,
          baseline_loss_pct: baseLoss,
          vendor_id: vendorId,
        };
        lines.push(info);
        if (!cabinetLines.has(cab.id)) cabinetLines.set(cab.id, []);
        cabinetLines.get(cab.id)!.push(lineId);
      }
    }
  });
  insertPeople();

  // ---- Injected degradation specs ----
  const degradeMap = new Map<number, DegradeSpec>();

  // (1) Hero cabinet cluster: sustained degradation ~3h ago, mix VIP+standard.
  const eligibleHeroCabs = cabinets.filter(
    (c) => c.zone_id !== fiberCutZone && (cabinetLines.get(c.id)?.length || 0) >= 12,
  );
  const heroCab = rng.pick(eligibleHeroCabs);
  const heroLineIds = cabinetLines.get(heroCab.id)!;
  const heroVips = heroLineIds.filter((id) => lines[id - 1].vip === 1);
  const heroStd = heroLineIds.filter((id) => lines[id - 1].vip === 0);
  const heroChosen = [
    ...rng.shuffle(heroVips).slice(0, Math.min(2, heroVips.length)),
    ...rng.shuffle(heroStd).slice(0, 5),
  ].slice(0, 6);
  for (const id of heroChosen) {
    degradeMap.set(id, {
      sinceHoursAgo: 3,
      latencyMult: rng.uniform(2.6, 3.6),
      lossAdd: rng.uniform(4, 8),
    });
  }
  setMeta.run("hero_cabinet_id", String(heroCab.id));

  // (2) Fiber-cut zone: upstream fault across ≥2 cabinets, ~15 lines.
  const fiberCabs = cabinets.filter((c) => c.zone_id === fiberCutZone);
  const fiberLineIds: number[] = [];
  for (const c of fiberCabs) fiberLineIds.push(...(cabinetLines.get(c.id) || []));
  const fiberChosen = rng.shuffle(fiberLineIds).slice(0, Math.min(16, fiberLineIds.length));
  for (const id of fiberChosen) {
    degradeMap.set(id, {
      sinceHoursAgo: rng.uniform(2, 5),
      latencyMult: rng.uniform(2.2, 3.2),
      lossAdd: rng.uniform(5, 12),
    });
  }
  setMeta.run("fiber_cut_zone_id", String(fiberCutZone));

  // (3) Scattered single-line degradations across vendors, varying severity.
  const scatterPool = lines
    .filter((l) => !degradeMap.has(l.id) && l.zone_id !== fiberCutZone && l.cabinet_id !== heroCab.id)
    .map((l) => l.id);
  const scattered = rng.shuffle(scatterPool).slice(0, 10);
  for (const id of scattered) {
    degradeMap.set(id, {
      sinceHoursAgo: rng.uniform(1, 8),
      latencyMult: rng.uniform(1.8, 3.4),
      lossAdd: rng.uniform(2, 9),
    });
  }

  // ---- Telemetry (hourly, 14 days) with diurnal noise + injected degradation ----
  const insTel = db.prepare(
    `INSERT INTO telemetry (line_id, ts, latency_ms, packet_loss_pct, sync_drops) VALUES (?,?,?,?,?)`,
  );
  const HOURS = 14 * 24;
  const insertTelemetry = db.transaction(() => {
    for (const l of lines) {
      const spec = degradeMap.get(l.id);
      for (let h = HOURS - 1; h >= 0; h--) {
        const ts = new Date(now.getTime() - h * HOUR_MS);
        const hourOfDay = ts.getHours();
        // Diurnal: evening peak (18-23h) raises latency modestly.
        const diurnal =
          1 + 0.16 * Math.sin(((hourOfDay - 8) / 24) * 2 * Math.PI) +
          (hourOfDay >= 18 && hourOfDay <= 23 ? 0.1 : 0);
        let latency = l.baseline_latency_ms * diurnal * (1 + rng.normal(0, 0.06));
        let loss = Math.max(0, l.baseline_loss_pct + rng.normal(0, 0.15));
        let drops = rng.bool(0.03) ? rng.int(1, 3) : 0;

        if (spec && h < spec.sinceHoursAgo) {
          const ramp = Math.min(1, (spec.sinceHoursAgo - h) / 1.5);
          latency = l.baseline_latency_ms * spec.latencyMult * (1 + rng.normal(0, 0.05)) * (0.7 + 0.3 * ramp);
          loss = l.baseline_loss_pct + spec.lossAdd * (0.6 + 0.4 * ramp) + Math.abs(rng.normal(0, 0.4));
          drops = rng.int(2, 9);
        }
        insTel.run(
          l.id,
          ts.toISOString(),
          Number(latency.toFixed(1)),
          Number(loss.toFixed(2)),
          drops,
        );
      }
    }
  });
  insertTelemetry();

  // ---- Historical tickets (90 days), MTTR mean ~5.1 w/ fat tail, ~12% invalid ----
  const insTicket = db.prepare(
    `INSERT INTO tickets (line_id, vendor_id, opened_at, closed_at, type, valid, fix_type, mttr_hrs)
     VALUES (?,?,?,?,?,?,?,?)`,
  );
  const insertTickets = db.transaction(() => {
    for (const l of lines) {
      const nTickets = rng.weighted([
        [0, 55],
        [1, 28],
        [2, 12],
        [3, 5],
      ]);
      for (let t = 0; t < nTickets; t++) {
        const daysAgo = rng.uniform(1, 90);
        const openedAt = new Date(now.getTime() - daysAgo * 24 * HOUR_MS);
        const isInstall = rng.bool(0.15);
        const valid = rng.bool(0.88) ? 1 : 0;
        // MTTR log-normal, median ~4.3 → mean ~5.1 with a tail past 6h.
        const mttr = Number(Math.min(38, rng.logNormal(4.3, 0.55)).toFixed(1));
        const fixType = rng.bool(0.22) ? "upstream" : "on_site";
        const closedAt =
          valid === 1
            ? new Date(openedAt.getTime() + mttr * HOUR_MS)
            : new Date(openedAt.getTime() + rng.uniform(0.3, 1.5) * HOUR_MS);
        insTicket.run(
          l.id,
          l.vendor_id,
          openedAt.toISOString(),
          closedAt.toISOString(),
          isInstall ? "install" : "repair",
          valid,
          fixType,
          valid === 1 ? mttr : null,
        );
      }
    }
  });
  insertTickets();

  // ---- Holdout flag: 10% of lines ----
  const holdout = new Map<number, number>();
  for (const l of lines) holdout.set(l.id, rng.bool(0.1) ? 1 : 0);

  // ---- Score everything (initial model version) ----
  setMeta.run("seed_now", now.toISOString());
  setMeta.run("current_model", INITIAL_MODEL);
  setMeta.run("zone_model", ZONE_MODEL);
  writeScores(db, INITIAL_MODEL, now, holdout);
  writeZoneScores(db, ZONE_MODEL, now);

  // ---- Historical proposals + outcomes + model version (for Learn on load) ----
  seedHistory(db, rng, now, lines, holdout);

  // ---- Loop status + seed audit entries ----
  const insAudit = db.prepare(
    `INSERT INTO audit_log (ts, actor, role, action, entity, detail_json) VALUES (?,?,?,?,?,?)`,
  );
  const senseTs = new Date(now.getTime() - 6 * 60 * 1000).toISOString();
  const decideTs = new Date(now.getTime() - 4 * 60 * 1000).toISOString();
  const learnTs = new Date(now.getTime() - 26 * 60 * 60 * 1000).toISOString();
  insAudit.run(senseTs, "system", "system", "sense.run", "telemetry", JSON.stringify({ lines_scanned: lines.length }));
  insAudit.run(decideTs, "system", "system", "decide.run", "scores", JSON.stringify({ model_version: INITIAL_MODEL }));
  insAudit.run(learnTs, "system", "system", "learn.run", "model", JSON.stringify({ model_version: INITIAL_MODEL }));
  setMeta.run("sense_last_run", senseTs);
  setMeta.run("decide_last_run", decideTs);
  setMeta.run("act_last_run", new Date(now.getTime() - 52 * 60 * 1000).toISOString());
  setMeta.run("learn_last_run", learnTs);

  const counts: Record<string, number> = {};
  for (const t of [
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
  ]) {
    counts[t] = (db.prepare(`SELECT COUNT(*) c FROM ${t}`).get() as { c: number }).c;
  }

  return { now, counts };
}

// Historical executed/rejected proposals + outcomes across ~8 weeks so the
// Learn lift chart and Proposals screen have data on first load.
function seedHistory(
  db: Database.Database,
  rng: RNG,
  now: Date,
  lines: { id: number; vendor_id: number }[],
  holdout: Map<number, number>,
) {
  const insProp = db.prepare(
    `INSERT INTO proposals (kind, target_ref, payload_json, rationale, status, created_at, decided_at, decided_by, executed_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
  );
  const insOutcome = db.prepare(
    `INSERT INTO outcomes (proposal_id, line_id, kind, holdout, recorded_at) VALUES (?,?,?,?,?)`,
  );
  const insMv = db.prepare(
    `INSERT INTO model_versions (version, trained_at, notes, lift_vs_holdout_pct) VALUES (?,?,?,?)`,
  );

  const DAY = 24 * HOUR_MS;
  const actedLines = rng.shuffle(lines.filter((l) => holdout.get(l.id) === 0).map((l) => l.id)).slice(0, 120);
  const holdoutLines = lines.filter((l) => holdout.get(l.id) === 1).map((l) => l.id).slice(0, 60);

  const tx = db.transaction(() => {
    // Acted historical proposals (dispatch / notify_credit), executed.
    let idx = 0;
    for (const lineId of actedLines) {
      const weeksAgo = rng.uniform(0.3, 7.8);
      const created = new Date(now.getTime() - weeksAgo * 7 * DAY - rng.uniform(0, 3) * DAY);
      const decided = new Date(created.getTime() + rng.uniform(0.2, 2) * HOUR_MS);
      const executed = new Date(decided.getTime() + rng.uniform(0.1, 1) * HOUR_MS);
      const kind = rng.bool(0.7) ? "dispatch" : "notify_credit";
      const info = insProp.run(
        kind,
        `line:${lineId}`,
        JSON.stringify(kind === "dispatch" ? { vendor: "assigned", window_hrs: 6 } : { credit_php: 200, notify: true }),
        "Historical intervention (seeded).",
        "executed",
        created.toISOString(),
        decided.toISOString(),
        "CX Ops",
        executed.toISOString(),
      );
      const pid = Number(info.lastInsertRowid);
      // Acted retention outcome: ~78% good.
      const good = rng.bool(0.78);
      const outcomeKind = good
        ? rng.bool(0.7)
          ? "repaired_in_window"
          : "saved"
        : rng.bool(0.5)
          ? "repaired_late"
          : "churned";
      insOutcome.run(pid, lineId, outcomeKind, 0, executed.toISOString());
      idx++;
    }

    // Holdout outcomes (no proposal): ~58% good — the counterfactual.
    for (const lineId of holdoutLines) {
      const weeksAgo = rng.uniform(0.3, 7.8);
      const recorded = new Date(now.getTime() - weeksAgo * 7 * DAY - rng.uniform(0, 3) * DAY);
      const good = rng.bool(0.58);
      const outcomeKind = good
        ? rng.bool(0.6)
          ? "repaired_in_window"
          : "saved"
        : rng.bool(0.5)
          ? "repaired_late"
          : "churned";
      insOutcome.run(null, lineId, outcomeKind, 1, recorded.toISOString());
    }

    // A few in-flight 'proposed' proposals (awaiting approval) on current
    // degraded on-site lines, so the Overview KPI + Proposals timeline are live.
    const awaitingLines = db
      .prepare(
        `SELECT s.line_id FROM scores s JOIN line_runtime r ON r.line_id = s.line_id
         WHERE r.degraded = 1 AND s.fix_type_pred = 'on_site'
           AND s.model_version = ? ORDER BY s.rank LIMIT 3`,
      )
      .all(INITIAL_MODEL) as { line_id: number }[];
    for (const { line_id } of awaitingLines) {
      const created = new Date(now.getTime() - rng.uniform(3, 40) * 60 * 1000);
      const info = insProp.run(
        "dispatch",
        `line:${line_id}`,
        JSON.stringify({ window_hrs: 6, priority: "standard", status: "drafted" }),
        "Auto-drafted on-site dispatch awaiting CX Ops approval.",
        "proposed",
        created.toISOString(),
        null,
        null,
        null,
      );
      db.prepare(
        `INSERT INTO audit_log (ts, actor, role, action, entity, detail_json) VALUES (?,?,?,?,?,?)`,
      ).run(
        created.toISOString(),
        "system",
        "system",
        "proposal.created",
        `proposal:${Number(info.lastInsertRowid)}`,
        JSON.stringify({ kind: "dispatch", target_ref: `line:${line_id}` }),
      );
    }

    // A few rejected/edited proposals for the Proposals screen texture.
    for (let i = 0; i < 4; i++) {
      const lineId = rng.pick(actedLines);
      const created = new Date(now.getTime() - rng.uniform(2, 20) * DAY);
      const decided = new Date(created.getTime() + rng.uniform(0.2, 3) * HOUR_MS);
      const status = rng.bool(0.5) ? "rejected" : "edited";
      insProp.run(
        "notify_credit",
        `line:${lineId}`,
        JSON.stringify({ credit_php: 150, notify: true }),
        status === "rejected"
          ? "Reviewed — line self-recovered before window close."
          : "Edited — credit reduced after review of tenure.",
        status === "edited" ? "executed" : "rejected",
        created.toISOString(),
        decided.toISOString(),
        "CX Ops",
        status === "edited" ? decided.toISOString() : null,
      );
    }
  });
  tx();

  // Lift: acted good-rate minus holdout good-rate (computed from seeded outcomes).
  const goodKinds = "('repaired_in_window','saved')";
  const actedRate = rateOf(db, goodKinds, 0);
  const holdoutRate = rateOf(db, goodKinds, 1);
  const lift = Number(((actedRate - holdoutRate) * 100).toFixed(1));

  insMv.run(
    INITIAL_MODEL,
    new Date(now.getTime() - 26 * HOUR_MS).toISOString(),
    "Baseline retention model — churn × degradation composite.",
    lift,
  );
  db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('lift_current', ?)").run(
    String(lift),
  );
}

function rateOf(db: Database.Database, goodKinds: string, holdout: number): number {
  const total = (
    db.prepare(`SELECT COUNT(*) c FROM outcomes WHERE holdout = ?`).get(holdout) as { c: number }
  ).c;
  if (total === 0) return 0;
  const good = (
    db
      .prepare(`SELECT COUNT(*) c FROM outcomes WHERE holdout = ? AND kind IN ${goodKinds}`)
      .get(holdout) as { c: number }
  ).c;
  return good / total;
}
