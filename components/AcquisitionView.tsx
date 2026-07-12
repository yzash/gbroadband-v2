"use client";

import { useCallback, useEffect, useState } from "react";
import type { AcquisitionData, ZoneTile } from "@/lib/queries";
import { ZoneGrid } from "./ZoneGrid";
import { ProposalDrawer } from "./ProposalDrawer";
import { StatusPill, Skeleton, SectionLabel, EmptyState } from "./ui";
import { useToast } from "./ToastContext";
import { useRole } from "./RoleContext";
import { ROLE_LABELS } from "@/lib/types";

export function AcquisitionView() {
  const [data, setData] = useState<AcquisitionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [proposeZone, setProposeZone] = useState<number | null>(null);
  const { push } = useToast();
  const { role } = useRole();

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/acquisition", { cache: "no-store" });
      setData(await res.json());
    } catch {
      push("Failed to load acquisition data", "warn");
    } finally {
      setLoading(false);
    }
  }, [push]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading || !data) return <AcquisitionSkeleton />;

  const onTile = (t: ZoneTile) => {
    setSelectedId(t.id);
    if (t.suppressed === 1) {
      push("Zone suppressed from sales targeting — active outage", "info");
    }
  };

  return (
    <div className="space-y-8 p-8">
      <p className="serif-accent text-base text-muted">
        Same loop, different configuration.
      </p>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-5">
        <div className="xl:col-span-3">
          <SectionLabel>BUILD-PROPENSITY MAP · METRO MANILA ZONES</SectionLabel>
          <div className="border hairline bg-white p-4">
            <ZoneGrid tiles={data.tiles} selectedId={selectedId} onSelect={onTile} />
            <div className="mono mt-4 flex flex-wrap items-center gap-4 text-[10px] text-muted">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-6" style={{ background: "#F7F7F5", border: "1px solid var(--rule)" }} />
                served
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-6" style={{ background: "linear-gradient(90deg,#F2F2EF,#1E6FFF)" }} />
                unserved · propensity low → high
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-3" style={{ background: "var(--warn)", borderRadius: 999 }} />
                suppressed (active outage)
              </span>
            </div>
          </div>
        </div>

        <div className="xl:col-span-2">
          <SectionLabel>RANKED UNSERVED ZONES</SectionLabel>
          {data.ranked.length === 0 ? (
            <EmptyState title="No unserved zones scored" />
          ) : (
            <div className="overflow-hidden border hairline bg-white">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b hairline bg-paper text-left">
                    <th className="mono px-3 py-2 text-[10px] tracking-wider text-muted">#</th>
                    <th className="mono px-3 py-2 text-[10px] tracking-wider text-muted">ZONE</th>
                    <th className="mono px-3 py-2 text-[10px] tracking-wider text-muted">PROP.</th>
                    <th className="mono px-3 py-2 text-[10px] tracking-wider text-muted">SIGNAL</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {data.ranked.map((z, i) => {
                    const canPlan = role === "planner";
                    const suppressed = z.suppressed === 1;
                    return (
                      <tr
                        key={z.id}
                        className={`border-b hairline hover:bg-paper ${selectedId === z.id ? "bg-paper" : i % 2 ? "bg-[#fcfcfb]" : "bg-white"}`}
                        onMouseEnter={() => setSelectedId(z.id)}
                      >
                        <td className="px-3 py-2.5 mono tnum text-muted">{z.rank}</td>
                        <td className="px-3 py-2.5">
                          <div className="mono text-xs">{z.code.replace("Z-", "")}</div>
                          <div className="text-[11px] text-muted">{z.district}</div>
                        </td>
                        <td className="px-3 py-2.5 mono tnum">{(z.build_propensity * 100).toFixed(0)}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-col gap-1">
                            {!z.competitor_present && <StatusPill label="NO COMPETITOR" tone="ok" />}
                            {suppressed && <StatusPill label="SUPPRESSED" tone="warn" />}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            onClick={() => setProposeZone(z.id)}
                            disabled={suppressed}
                            title={
                              suppressed
                                ? "Suppressed — active outage"
                                : canPlan
                                  ? "Draft build tranche"
                                  : `${ROLE_LABELS[role]} can view; Planner approves`
                            }
                            className="mono border hairline px-2 py-1 text-[10px] tracking-wide hover:bg-paper-2 disabled:cursor-not-allowed disabled:text-muted"
                          >
                            PROPOSE
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3 text-[11px] text-muted">
            Build tranche + budget shift proposals are approved by the{" "}
            <span className="mono">Planner</span> role.
          </p>
        </div>
      </div>

      {proposeZone !== null && (
        <ProposalDrawer
          zoneId={proposeZone}
          onClose={() => setProposeZone(null)}
          onDone={() => {
            setProposeZone(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function AcquisitionSkeleton() {
  return (
    <div className="space-y-8 p-8">
      <Skeleton className="h-5 w-64" />
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-5">
        <Skeleton className="h-80 w-full xl:col-span-3" />
        <Skeleton className="h-80 w-full xl:col-span-2" />
      </div>
    </div>
  );
}
