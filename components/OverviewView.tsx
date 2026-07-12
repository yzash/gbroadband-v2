"use client";

import { useEffect, useState } from "react";
import type { OverviewData } from "@/lib/queries";
import { Card, SectionLabel, Skeleton, RelativeTimestamp, StatusPill } from "./ui";
import { num, pct } from "@/lib/format";
import { useToast } from "./ToastContext";

export function OverviewView() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const { push } = useToast();

  useEffect(() => {
    fetch("/api/overview", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch(() => {
        push("Failed to load overview", "warn");
        setLoading(false);
      });
  }, [push]);

  if (loading || !data) return <OverviewSkeleton />;

  const kpis = [
    { label: "Lines monitored", value: num(data.lines_monitored) },
    { label: "Degraded now", value: num(data.degraded_now), tone: data.degraded_now > 0 ? "warn" : undefined },
    { label: "In-window / past-window", value: `${data.in_window} / ${data.past_window}` },
    { label: "Awaiting approval", value: num(data.proposals_awaiting), tone: data.proposals_awaiting > 0 ? "accent" : undefined },
    { label: "Measured lift", value: `+${data.lift_pct.toFixed(1)} pts`, tone: "ok" },
  ];

  return (
    <div className="space-y-8 p-8">
      {/* KPI strip */}
      <Card>
        <div className="grid grid-cols-2 divide-x divide-y divide-[#E5E5E5] sm:grid-cols-3 lg:grid-cols-5 lg:divide-y-0">
          {kpis.map((k) => (
            <div key={k.label} className="p-5">
              <div className="mono text-[10px] tracking-wide text-muted">
                {k.label.toUpperCase()}
              </div>
              <div
                className="mt-1.5 font-display text-2xl font-semibold tnum"
                style={
                  k.tone === "warn"
                    ? { color: "var(--warn)" }
                    : k.tone === "ok"
                      ? { color: "var(--ok)" }
                      : k.tone === "accent"
                        ? { color: "var(--accent)" }
                        : undefined
                }
              >
                {k.value}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Loop status bar */}
      <div>
        <SectionLabel>SDAL LOOP STATUS</SectionLabel>
        <Card>
          <div className="grid grid-cols-2 divide-x divide-[#E5E5E5] md:grid-cols-4">
            {data.loop.map((stage) => (
              <div key={stage.stage} className="flex items-center gap-3 p-4">
                <span className="inline-block h-2 w-2" style={{ background: "var(--accent)" }} />
                <div>
                  <div className="font-display text-sm font-semibold">{stage.stage}</div>
                  <div className="mono text-[11px] text-muted">
                    {stage.last_run ? (
                      <>
                        last run <RelativeTimestamp iso={stage.last_run} />
                      </>
                    ) : (
                      "—"
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="border-t hairline px-4 py-2">
            <span className="mono text-[10px] tracking-wide text-muted">
              MODEL {data.model}
            </span>
          </div>
        </Card>
      </div>

      {/* Activity feed */}
      <div>
        <SectionLabel>RECENT ACTIVITY</SectionLabel>
        <Card>
          {data.activity.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-muted">No recent activity.</div>
          ) : (
            <ul>
              {data.activity.map((a, i) => (
                <li
                  key={a.id}
                  className={`flex items-center justify-between gap-4 px-4 py-2.5 ${i ? "border-t hairline" : ""}`}
                >
                  <div className="flex items-center gap-3">
                    <ActionPill action={a.action} />
                    <span className="text-sm">{describe(a.action, a.entity)}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="mono text-[11px] text-muted">{a.actor}</span>
                    <RelativeTimestamp iso={a.ts} className="mono text-[11px] text-muted" />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function ActionPill({ action }: { action: string }) {
  if (action.endsWith("executed")) return <StatusPill label="EXECUTED" tone="ok" />;
  if (action.endsWith("rejected")) return <StatusPill label="REJECTED" tone="warn" />;
  if (action.startsWith("learn")) return <StatusPill label="LEARN" tone="accent" />;
  if (action.startsWith("sense") || action.startsWith("decide"))
    return <StatusPill label={action.split(".")[0].toUpperCase()} tone="muted" />;
  if (action.endsWith("created")) return <StatusPill label="PROPOSED" tone="neutral" />;
  return <StatusPill label={action.split(".")[0].toUpperCase()} tone="neutral" />;
}

function describe(action: string, entity: string): string {
  const map: Record<string, string> = {
    "sense.run": "Telemetry scan completed",
    "decide.run": "Scoring pass completed",
    "learn.run": "Learn cycle bumped the model",
    "proposal.created": "Proposal drafted",
    "proposal.approved": "Proposal approved",
    "proposal.edited": "Proposal edited",
    "proposal.rejected": "Proposal rejected",
    "proposal.executed": "Action executed",
  };
  return map[action] ?? `${action} · ${entity}`;
}

function OverviewSkeleton() {
  return (
    <div className="space-y-8 p-8">
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
