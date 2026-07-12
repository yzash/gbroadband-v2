"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import type { LearnData } from "@/lib/learn";
import { Card, SectionLabel, Skeleton, RelativeTimestamp } from "./ui";
import { useToast } from "./ToastContext";
import { useRole } from "./RoleContext";
import { pct } from "@/lib/format";

export function LearnView() {
  const [data, setData] = useState<LearnData | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const { push } = useToast();
  const { role } = useRole();

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/learn", { cache: "no-store" });
      setData(await res.json());
    } catch {
      push("Failed to load Learn data", "warn");
    } finally {
      setLoading(false);
    }
  }, [push]);

  useEffect(() => {
    load();
  }, [load]);

  const runCycle = async () => {
    if (running) return;
    setRunning(true);
    push("Running learn cycle…", "info");
    try {
      const res = await fetch("/api/learn/run", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ role }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      push(
        `Learn cycle complete · ${json.from} → ${json.to} · ${json.rank_changes} rank changes`,
        "ok",
      );
      await load();
    } catch (e) {
      push("Learn cycle failed — " + (e as Error).message, "warn");
    } finally {
      setRunning(false);
    }
  };

  if (loading || !data) return <LearnSkeleton />;

  return (
    <div className="space-y-8 p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-wrap gap-8">
          <BigStat
            label="Measured lift vs holdout"
            value={`+${data.lift_pct.toFixed(1)} pts`}
            tone="ok"
            sub={`acted ${pct(data.acted_rate / 100)} · holdout ${pct(data.holdout_rate / 100)}`}
          />
          <BigStat
            label="Acted repairs in-window"
            value={`${data.repairs_in_window_pct}%`}
            sub="completed inside repair window"
          />
          <BigStat
            label="Invalid-roll rate"
            value={`${data.invalid_roll_projected}%`}
            sub={`vs ${data.invalid_roll_baseline}% historical baseline`}
            tone="ok"
          />
        </div>
        <button
          onClick={runCycle}
          disabled={running}
          className="bg-ink px-4 py-2.5 text-sm font-medium text-white hover:bg-black disabled:cursor-not-allowed disabled:bg-paper-2 disabled:text-muted"
        >
          {running ? "Running…" : "Run learn cycle →"}
        </button>
      </div>

      <div>
        <SectionLabel>RETENTION OUTCOME RATE · ACTED vs HOLDOUT (8 WEEKS)</SectionLabel>
        <Card className="p-5">
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.series} margin={{ top: 8, right: 16, bottom: 0, left: -8 }}>
                <CartesianGrid stroke="#E5E5E5" strokeDasharray="0" vertical={false} />
                <XAxis
                  dataKey="week"
                  tick={{ fontSize: 11, fill: "#5C6066", fontFamily: "var(--font-jetbrains)" }}
                  stroke="#E5E5E5"
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#5C6066", fontFamily: "var(--font-jetbrains)" }}
                  stroke="#E5E5E5"
                  unit="%"
                  domain={[0, 100]}
                />
                <Tooltip
                  contentStyle={{
                    border: "1px solid #E5E5E5",
                    borderRadius: 0,
                    fontFamily: "var(--font-jetbrains)",
                    fontSize: 11,
                  }}
                  formatter={(v: number) => `${v}%`}
                />
                <Legend wrapperStyle={{ fontSize: 11, fontFamily: "var(--font-jetbrains)" }} />
                <Line
                  type="monotone"
                  dataKey="acted"
                  name="Acted"
                  stroke="#0A7C53"
                  strokeWidth={2}
                  dot={{ r: 2 }}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="holdout"
                  name="Holdout"
                  stroke="#5C6066"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                  dot={{ r: 2 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-[11px] text-muted">
            Acted lines vs the 10% holdout, on the retention-relevant outcome
            rate (repaired-in-window or saved). The gap is the measured lift.
          </p>
        </Card>
      </div>

      <div>
        <SectionLabel>MODEL VERSIONS</SectionLabel>
        <Card>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b hairline bg-paper text-left">
                <th className="mono px-4 py-2 text-[10px] tracking-wider text-muted">VERSION</th>
                <th className="mono px-4 py-2 text-[10px] tracking-wider text-muted">TRAINED</th>
                <th className="mono px-4 py-2 text-[10px] tracking-wider text-muted">LIFT</th>
                <th className="mono px-4 py-2 text-[10px] tracking-wider text-muted">NOTES</th>
              </tr>
            </thead>
            <tbody>
              {data.versions.map((v, i) => (
                <tr key={v.version} className={`border-b hairline ${i % 2 ? "bg-paper" : "bg-white"}`}>
                  <td className="px-4 py-2.5 mono">
                    {v.version}
                    {v.version === data.model && (
                      <span className="ml-2 text-[10px] text-accent">current</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <RelativeTimestamp iso={v.trained_at} className="text-muted" />
                  </td>
                  <td className="px-4 py-2.5 mono tnum">+{v.lift_vs_holdout_pct.toFixed(1)} pts</td>
                  <td className="px-4 py-2.5 text-xs text-muted">{v.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}

function BigStat({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "ok";
}) {
  return (
    <div>
      <div className="mono text-[10px] tracking-wide text-muted">{label.toUpperCase()}</div>
      <div
        className="mt-1 font-display text-3xl font-semibold tnum"
        style={tone === "ok" ? { color: "var(--ok)" } : undefined}
      >
        {value}
      </div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}

function LearnSkeleton() {
  return (
    <div className="space-y-8 p-8">
      <div className="flex gap-8">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-16 w-40" />
        ))}
      </div>
      <Skeleton className="h-80 w-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}
