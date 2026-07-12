"use client";

import { useEffect, useState } from "react";
import type { LineDetail } from "@/lib/queries";
import { Drawer } from "./Drawer";
import { StatusPill, Skeleton, SectionLabel } from "./ui";
import { FixTypeChip } from "./FixTypeChip";
import { TelemetrySparkline } from "./TelemetrySparkline";
import { RelativeTimestamp } from "./ui";
import { peso, pct, hours as fmtHours, num } from "@/lib/format";

export function LineDrawer({
  lineId,
  onClose,
  onPropose,
}: {
  lineId: number;
  onClose: () => void;
  onPropose: (lineId: number) => void;
}) {
  const [detail, setDetail] = useState<LineDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetch(`/api/line/${lineId}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (alive) {
          setDetail(d);
          setLoading(false);
        }
      })
      .catch(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [lineId]);

  return (
    <Drawer
      title={detail ? `Line ${detail.account_masked}` : "Line detail"}
      subtitle={detail ? `${detail.cabinet_code} · ${detail.zone_code} · ${detail.district}` : undefined}
      onClose={onClose}
      width="max-w-2xl"
    >
      {loading || !detail ? (
        <LoadingBody />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            {detail.vip === 1 && <StatusPill label="VIP" tone="ok" />}
            <FixTypeChip fixType={detail.fix_type_pred} />
            {detail.degraded && (
              <StatusPill label={`${fmtHours(detail.hours_in_degradation)} in degradation`} tone="warn" />
            )}
          </div>

          {/* Subscriber context */}
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 border hairline bg-paper p-4 sm:grid-cols-4">
            <Stat label="Plan" value={detail.plan} />
            <Stat label="ARPU" value={peso(detail.arpu) + "/mo"} />
            <Stat label="Tenure" value={detail.tenure_months + " mo"} />
            <Stat label="Vendor" value={detail.vendor_name} />
          </div>

          {/* Score decomposition */}
          <div>
            <SectionLabel>WHY THIS LINE · SCORE DECOMPOSITION</SectionLabel>
            <div className="border hairline bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="text-sm">
                  <span className="text-muted">Composite </span>
                  <span className="mono tnum font-semibold">{detail.composite.toFixed(2)}</span>
                </div>
                <div className="flex gap-4 text-xs text-muted">
                  <span>churn <span className="mono tnum text-ink">{pct(detail.churn_risk)}</span></span>
                  <span>severity <span className="mono tnum text-ink">{detail.degradation_severity.toFixed(2)}</span></span>
                </div>
              </div>
              <div className="space-y-2.5">
                {detail.factors.map((f) => (
                  <div key={f.label}>
                    <div className="mb-1 flex items-baseline justify-between text-xs">
                      <span>{f.label}</span>
                      <span className="mono tnum text-muted">{f.value}</span>
                    </div>
                    <div className="h-1.5 w-full bg-paper-2">
                      <div
                        className="h-full bg-accent"
                        style={{ width: `${Math.max(2, f.weight * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[11px] text-muted">
                Composite = churn risk × degradation severity. Bars show each
                factor&apos;s share of the churn-risk signal.
              </p>
            </div>
          </div>

          {/* Telemetry */}
          <div>
            <SectionLabel>TELEMETRY</SectionLabel>
            <TelemetrySparkline
              telemetry={detail.telemetry}
              baselineLatency={detail.baseline_latency_ms}
              baselineLoss={detail.baseline_loss_pct}
            />
          </div>

          {/* Ticket history */}
          <div>
            <SectionLabel>TICKET HISTORY · {num(detail.tickets.length)} RECORDS</SectionLabel>
            {detail.tickets.length === 0 ? (
              <div className="border hairline bg-paper px-4 py-6 text-center text-xs text-muted">
                No prior tickets on this line.
              </div>
            ) : (
              <div className="max-h-52 overflow-y-auto border hairline">
                <table className="w-full text-xs">
                  <tbody>
                    {detail.tickets.map((t, i) => (
                      <tr key={t.id} className={`border-b hairline ${i % 2 ? "bg-paper" : "bg-white"}`}>
                        <td className="px-3 py-2">
                          <RelativeTimestamp iso={t.opened_at} className="mono text-muted" />
                        </td>
                        <td className="px-3 py-2 capitalize">{t.type}</td>
                        <td className="px-3 py-2 mono text-[10px] uppercase text-muted">
                          {t.fix_type.replace("_", "-")}
                        </td>
                        <td className="px-3 py-2">
                          {t.valid ? (
                            <span className="mono tnum">{t.mttr_hrs?.toFixed(1)} hrs</span>
                          ) : (
                            <StatusPill label="INVALID" tone="warn" />
                          )}
                        </td>
                        <td className="px-3 py-2 text-right text-muted">{t.vendor_name}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="sticky bottom-0 -mx-6 border-t hairline bg-white px-6 py-3">
            <button
              onClick={() => onPropose(detail.line_id)}
              className="w-full bg-ink py-2.5 text-sm font-medium text-white hover:bg-black"
            >
              Propose action →
            </button>
          </div>
        </div>
      )}
    </Drawer>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="mono text-[10px] tracking-wide text-muted">{label.toUpperCase()}</div>
      <div className="mt-0.5 text-sm">{value}</div>
    </div>
  );
}

function LoadingBody() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}
