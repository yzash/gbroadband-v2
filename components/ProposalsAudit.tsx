"use client";

import { useEffect, useMemo, useState } from "react";
import type { Proposal, AuditEntry } from "@/lib/types";
import { Card, SectionLabel, Skeleton, StatusPill, EmptyState, RelativeTimestamp } from "./ui";

type ProposalRow = Proposal & { payload: Record<string, unknown> };

export function ProposalsAudit() {
  const [tab, setTab] = useState<"proposals" | "audit">("proposals");
  const [proposals, setProposals] = useState<ProposalRow[] | null>(null);
  const [audit, setAudit] = useState<AuditEntry[] | null>(null);

  useEffect(() => {
    fetch("/api/proposals", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setProposals(d.proposals));
    fetch("/api/audit", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setAudit(d.entries));
  }, []);

  return (
    <div className="p-8">
      <div className="mb-5 flex items-center gap-1 border-b hairline">
        {(["proposals", "audit"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`mono -mb-px border-b-2 px-4 py-2 text-xs tracking-wide ${
              tab === t
                ? "border-b-accent text-ink"
                : "border-b-transparent text-muted hover:text-ink"
            }`}
          >
            {t === "proposals" ? "PROPOSALS" : "AUDIT LOG"}
          </button>
        ))}
      </div>

      {tab === "proposals" ? (
        <ProposalsTab proposals={proposals} />
      ) : (
        <AuditTab audit={audit} />
      )}
    </div>
  );
}

const STATUS_TONE: Record<string, "neutral" | "ok" | "warn" | "accent" | "muted"> = {
  proposed: "muted",
  approved: "accent",
  edited: "accent",
  rejected: "warn",
  executed: "ok",
};

function ProposalsTab({ proposals }: { proposals: ProposalRow[] | null }) {
  if (!proposals) return <Skeleton className="h-64 w-full" />;
  if (proposals.length === 0)
    return <EmptyState title="No proposals yet" hint="Propose an action from Care & Retention or Acquisition." />;

  return (
    <div className="space-y-3">
      {proposals.map((p) => (
        <Card key={p.id} className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="mono text-sm font-medium">#{p.id}</span>
                <StatusPill label={p.kind.replace("_", " ").toUpperCase()} tone="neutral" />
                <StatusPill label={p.status.toUpperCase()} tone={STATUS_TONE[p.status] ?? "neutral"} />
                <span className="mono text-xs text-muted">{p.target_ref}</span>
              </div>
              <p className="mt-2 max-w-3xl text-sm text-ink">{p.rationale}</p>
            </div>
            <Timeline p={p} />
          </div>
          <PayloadLine payload={p.payload} />
        </Card>
      ))}
    </div>
  );
}

function Timeline({ p }: { p: ProposalRow }) {
  const steps: { label: string; iso: string | null; actor?: string | null }[] = [
    { label: "proposed", iso: p.created_at },
    {
      label: p.status === "rejected" ? "rejected" : p.status === "edited" ? "edited" : "approved",
      iso: p.decided_at,
      actor: p.decided_by,
    },
  ];
  if (p.status !== "rejected") steps.push({ label: "executed", iso: p.executed_at });

  return (
    <div className="flex flex-col gap-1.5">
      {steps.map((s, i) => (
        <div key={i} className="flex items-center gap-2 text-[11px]">
          <span
            className="inline-block h-1.5 w-1.5"
            style={{
              background: s.iso
                ? s.label === "rejected"
                  ? "var(--warn)"
                  : "var(--ok)"
                : "var(--rule)",
            }}
          />
          <span className="mono w-16 text-muted">{s.label}</span>
          {s.iso ? (
            <RelativeTimestamp iso={s.iso} className="mono text-muted" />
          ) : (
            <span className="mono text-muted">—</span>
          )}
          {s.actor && <span className="text-muted">· {s.actor}</span>}
        </div>
      ))}
    </div>
  );
}

function PayloadLine({ payload }: { payload: Record<string, unknown> }) {
  const entries = Object.entries(payload).filter(([, v]) => v !== undefined && v !== "");
  if (entries.length === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t hairline pt-3">
      {entries.map(([k, v]) => (
        <span key={k} className="mono text-[11px] text-muted">
          {k}=<span className="text-ink">{String(v)}</span>
        </span>
      ))}
    </div>
  );
}

function AuditTab({ audit }: { audit: AuditEntry[] | null }) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    if (!audit) return [];
    const t = q.toLowerCase();
    if (!t) return audit;
    return audit.filter(
      (e) =>
        e.action.toLowerCase().includes(t) ||
        e.actor.toLowerCase().includes(t) ||
        e.role.toLowerCase().includes(t) ||
        e.entity.toLowerCase().includes(t),
    );
  }, [audit, q]);

  if (!audit) return <Skeleton className="h-64 w-full" />;

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Filter by action, actor, role, entity…"
          className="mono w-72 border hairline bg-white px-3 py-1.5 text-xs focus:border-accent"
        />
        <a
          href="/api/audit/export"
          className="mono border hairline px-3 py-1.5 text-[11px] tracking-wide hover:bg-paper-2"
        >
          EXPORT CSV
        </a>
      </div>
      <div className="overflow-x-auto border hairline bg-white">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b hairline bg-paper text-left">
              {["TIME", "ACTOR", "ROLE", "ACTION", "ENTITY", "DETAIL"].map((h) => (
                <th key={h} className="mono px-4 py-2 text-[10px] tracking-wider text-muted">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((e, i) => (
              <tr key={e.id} className={`border-b hairline ${i % 2 ? "bg-paper" : "bg-white"}`}>
                <td className="px-4 py-2">
                  <RelativeTimestamp iso={e.ts} className="mono text-[11px] text-muted" />
                </td>
                <td className="px-4 py-2 text-xs">{e.actor}</td>
                <td className="px-4 py-2 mono text-[11px] text-muted">{e.role}</td>
                <td className="px-4 py-2 mono text-[11px]">{e.action}</td>
                <td className="px-4 py-2 mono text-[11px] text-muted">{e.entity}</td>
                <td className="px-4 py-2 mono text-[10px] text-muted">{e.detail_json}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filtered.length === 0 && (
        <div className="mt-3">
          <EmptyState title="No matching audit entries" />
        </div>
      )}
    </div>
  );
}
