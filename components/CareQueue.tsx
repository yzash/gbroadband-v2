"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CareData } from "@/lib/queries";
import type { QueueRow } from "@/lib/types";
import { peso, num, maskAccount, pct } from "@/lib/format";
import { StatusPill, Skeleton, EmptyState } from "./ui";
import { WindowBar } from "./WindowBar";
import { FixTypeChip } from "./FixTypeChip";
import { useToast } from "./ToastContext";
import { LineDrawer } from "./LineDrawer";
import { ProposalDrawer } from "./ProposalDrawer";
import { CabinetDrawer } from "./CabinetDrawer";

type SortKey =
  | "rank"
  | "composite"
  | "churn_risk"
  | "degradation_severity"
  | "hours_in_degradation"
  | "arpu";

interface Filters {
  vendorId: number | 0;
  vipOnly: boolean;
  fixType: "all" | "on_site" | "upstream";
  cabinetId: number | 0;
}

const SORT_STORAGE = "sdal-care-sort";

export function CareQueue() {
  const [data, setData] = useState<CareData | null>(null);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<Filters>({
    vendorId: 0,
    vipOnly: false,
    fixType: "all",
    cabinetId: 0,
  });
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({
    key: "rank",
    dir: "asc",
  });
  const [selectedLine, setSelectedLine] = useState<number | null>(null);
  const [selectedCabinet, setSelectedCabinet] = useState<number | null>(null);
  const [proposalFor, setProposalFor] = useState<{
    lineId?: number;
    cabinetId?: number;
  } | null>(null);
  const { push } = useToast();

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/care/queue", { cache: "no-store" });
      const json = (await res.json()) as CareData;
      setData(json);
    } catch {
      push("Failed to load queue", "warn");
    } finally {
      setLoading(false);
    }
  }, [push]);

  useEffect(() => {
    load();
    const saved = window.localStorage.getItem(SORT_STORAGE);
    if (saved) {
      try {
        setSort(JSON.parse(saved));
      } catch {
        /* ignore */
      }
    }
  }, [load]);

  const applySort = (key: SortKey) => {
    setSort((prev) => {
      const next =
        prev.key === key
          ? { key, dir: prev.dir === "asc" ? ("desc" as const) : ("asc" as const) }
          : { key, dir: key === "rank" ? ("asc" as const) : ("desc" as const) };
      window.localStorage.setItem(SORT_STORAGE, JSON.stringify(next));
      return next;
    });
  };

  const rows = useMemo(() => {
    if (!data) return [];
    let out = data.rows.filter((r) => {
      if (filters.vendorId && r.vendor_id !== filters.vendorId) return false;
      if (filters.vipOnly && !r.vip) return false;
      if (filters.fixType !== "all" && r.fix_type_pred !== filters.fixType)
        return false;
      if (filters.cabinetId && r.cabinet_id !== filters.cabinetId) return false;
      return true;
    });
    out = out.slice().sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      const cmp = (av as number) - (bv as number);
      return sort.dir === "asc" ? cmp : -cmp;
    });
    return out;
  }, [data, filters, sort]);

  const onProposed = () => {
    setProposalFor(null);
    setSelectedLine(null);
    load(); // queue re-sorts after an approval
  };

  if (loading || !data) return <QueueSkeleton />;

  return (
    <div className="p-8">
      <FilterBar
        data={data}
        filters={filters}
        setFilters={setFilters}
        threshold={data.threshold}
        onThresholdChange={load}
        resultCount={rows.length}
      />

      {rows.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            title="No lines match these filters"
            hint="Clear filters to see the full intervention queue."
          />
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto border hairline bg-white">
          <table className="w-full min-w-[980px] text-sm">
            <thead>
              <tr className="border-b hairline bg-paper text-left">
                <Th onClick={() => applySort("rank")} active={sort.key === "rank"} dir={sort.dir}>
                  #
                </Th>
                <th className="px-4 py-2.5 mono text-[10px] tracking-wider text-muted">
                  ACCOUNT
                </th>
                <th className="px-4 py-2.5 mono text-[10px] tracking-wider text-muted">
                  CABINET · VENDOR
                </th>
                <Th onClick={() => applySort("composite")} active={sort.key === "composite"} dir={sort.dir}>
                  COMPOSITE
                </Th>
                <Th onClick={() => applySort("churn_risk")} active={sort.key === "churn_risk"} dir={sort.dir}>
                  CHURN
                </Th>
                <Th
                  onClick={() => applySort("hours_in_degradation")}
                  active={sort.key === "hours_in_degradation"}
                  dir={sort.dir}
                >
                  REPAIR WINDOW
                </Th>
                <th className="px-4 py-2.5 mono text-[10px] tracking-wider text-muted">
                  FIX TYPE
                </th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <QueueRowView
                  key={r.line_id}
                  row={r}
                  threshold={data.threshold}
                  zebra={i % 2 === 1}
                  onSelect={() => setSelectedLine(r.line_id)}
                  onSelectCabinet={() => setSelectedCabinet(r.cabinet_id)}
                  onPropose={() => setProposalFor({ lineId: r.line_id })}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedLine !== null && (
        <LineDrawer
          lineId={selectedLine}
          onClose={() => setSelectedLine(null)}
          onPropose={(lineId) => setProposalFor({ lineId })}
        />
      )}
      {selectedCabinet !== null && (
        <CabinetDrawer
          cabinetId={selectedCabinet}
          onClose={() => setSelectedCabinet(null)}
          onSelectLine={(lineId) => {
            setSelectedCabinet(null);
            setSelectedLine(lineId);
          }}
          onPropose={(cabinetId) => {
            setSelectedCabinet(null);
            setProposalFor({ cabinetId });
          }}
        />
      )}
      {proposalFor && (
        <ProposalDrawer
          lineId={proposalFor.lineId}
          cabinetId={proposalFor.cabinetId}
          onClose={() => setProposalFor(null)}
          onDone={onProposed}
        />
      )}
    </div>
  );
}

function Th({
  children,
  onClick,
  active,
  dir,
}: {
  children: React.ReactNode;
  onClick: () => void;
  active: boolean;
  dir: "asc" | "desc";
}) {
  return (
    <th
      onClick={onClick}
      className="cursor-pointer select-none px-4 py-2.5 mono text-[10px] tracking-wider text-muted hover:text-ink"
    >
      <span className="inline-flex items-center gap-1">
        {children}
        {active && <span>{dir === "asc" ? "▲" : "▼"}</span>}
      </span>
    </th>
  );
}

function QueueRowView({
  row,
  threshold,
  zebra,
  onSelect,
  onSelectCabinet,
  onPropose,
}: {
  row: QueueRow;
  threshold: number;
  zebra: boolean;
  onSelect: () => void;
  onSelectCabinet: () => void;
  onPropose: () => void;
}) {
  return (
    <tr
      className={`group border-b hairline hover:bg-paper ${zebra ? "bg-[#fcfcfb]" : "bg-white"}`}
    >
      <td className="cursor-pointer px-4 py-3 mono tnum text-muted" onClick={onSelect}>
        {row.rank}
      </td>
      <td className="cursor-pointer px-4 py-3" onClick={onSelect}>
        <div className="flex items-center gap-2">
          <span className="mono tnum">{maskAccount(row.account_no)}</span>
          {row.vip === 1 && <StatusPill label="VIP" tone="ok" />}
        </div>
        <div className="mt-0.5 text-xs text-muted">
          {row.plan} · {peso(row.arpu)}/mo
        </div>
      </td>
      <td className="px-4 py-3">
        <button
          onClick={onSelectCabinet}
          className="mono text-xs text-accent hover:underline"
        >
          {row.cabinet_code}
        </button>
        <div className="mt-0.5 text-xs text-muted">{row.vendor_name}</div>
      </td>
      <td className="cursor-pointer px-4 py-3 mono tnum" onClick={onSelect}>
        {row.composite.toFixed(2)}
      </td>
      <td className="cursor-pointer px-4 py-3" onClick={onSelect}>
        <span className="mono tnum">{pct(row.churn_risk)}</span>
      </td>
      <td className="cursor-pointer px-4 py-3" onClick={onSelect}>
        <WindowBar hoursInDegradation={row.hours_in_degradation} threshold={threshold} />
      </td>
      <td className="cursor-pointer px-4 py-3" onClick={onSelect}>
        <FixTypeChip fixType={row.fix_type_pred} />
      </td>
      <td className="px-4 py-3 text-right">
        <button
          onClick={onPropose}
          className="mono border hairline px-2.5 py-1 text-[10px] tracking-wide opacity-0 transition-opacity hover:bg-paper-2 group-hover:opacity-100"
        >
          PROPOSE
        </button>
      </td>
    </tr>
  );
}

function FilterBar({
  data,
  filters,
  setFilters,
  threshold,
  onThresholdChange,
  resultCount,
}: {
  data: CareData;
  filters: Filters;
  setFilters: (f: Filters) => void;
  threshold: number;
  onThresholdChange: () => void;
  resultCount: number;
}) {
  const { push } = useToast();
  const [localThreshold, setLocalThreshold] = useState(threshold);
  useEffect(() => setLocalThreshold(threshold), [threshold]);

  const saveThreshold = async (hrs: number) => {
    try {
      const res = await fetch("/api/care/threshold", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ threshold: hrs }),
      });
      if (!res.ok) throw new Error();
      push(`Repair-window threshold set to ${hrs} hrs`, "ok");
      onThresholdChange();
    } catch {
      push("Could not update threshold", "warn");
    }
  };

  const selectCls =
    "mono border hairline bg-white px-2 py-1.5 text-xs text-ink focus:border-accent";

  return (
    <div className="flex flex-wrap items-center gap-3">
      <select
        className={selectCls}
        value={filters.vendorId}
        onChange={(e) => setFilters({ ...filters, vendorId: Number(e.target.value) })}
      >
        <option value={0}>All vendors</option>
        {data.vendors.map((v) => (
          <option key={v.id} value={v.id}>
            {v.name}
          </option>
        ))}
      </select>

      <select
        className={selectCls}
        value={filters.fixType}
        onChange={(e) =>
          setFilters({ ...filters, fixType: e.target.value as Filters["fixType"] })
        }
      >
        <option value="all">All fix types</option>
        <option value="on_site">On-site</option>
        <option value="upstream">Upstream</option>
      </select>

      <select
        className={selectCls}
        value={filters.cabinetId}
        onChange={(e) => setFilters({ ...filters, cabinetId: Number(e.target.value) })}
      >
        <option value={0}>All cabinets</option>
        {data.cabinets.map((c) => (
          <option key={c.id} value={c.id}>
            {c.code}
          </option>
        ))}
      </select>

      <label className="flex cursor-pointer items-center gap-1.5 text-xs">
        <input
          type="checkbox"
          checked={filters.vipOnly}
          onChange={(e) => setFilters({ ...filters, vipOnly: e.target.checked })}
          className="accent-[#1E6FFF]"
        />
        VIP only
      </label>

      <div className="ml-auto flex items-center gap-2">
        <span className="mono text-[10px] tracking-wide text-muted">
          REPAIR-WINDOW THRESHOLD
        </span>
        <select
          className={selectCls}
          value={localThreshold}
          onChange={(e) => {
            const hrs = Number(e.target.value);
            setLocalThreshold(hrs);
            saveThreshold(hrs);
          }}
        >
          {[4, 5, 6, 8, 12].map((h) => (
            <option key={h} value={h}>
              {h} hrs
            </option>
          ))}
        </select>
        <span className="mono text-[11px] tnum text-muted">
          · {num(resultCount)} lines
        </span>
      </div>
    </div>
  );
}

function QueueSkeleton() {
  return (
    <div className="p-8">
      <div className="flex gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-8 w-32" />
        ))}
      </div>
      <div className="mt-4 border hairline bg-white">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 border-b hairline px-4 py-3.5">
            <Skeleton className="h-4 w-6" />
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-28" />
          </div>
        ))}
      </div>
    </div>
  );
}
