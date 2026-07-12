"use client";

import { useEffect, useState } from "react";
import type { DraftedProposal } from "@/lib/proposals";
import { Drawer } from "./Drawer";
import { StatusPill, Skeleton, SectionLabel } from "./ui";
import { useRole, canApprove } from "./RoleContext";
import { useToast } from "./ToastContext";
import { ROLE_LABELS } from "@/lib/types";
import { peso } from "@/lib/format";

export function ProposalDrawer({
  lineId,
  cabinetId,
  zoneId,
  onClose,
  onDone,
}: {
  lineId?: number;
  cabinetId?: number;
  zoneId?: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState<DraftedProposal | null>(null);
  const [loading, setLoading] = useState(true);
  const [values, setValues] = useState<Record<string, string | number | boolean>>({});
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const { role } = useRole();
  const { push } = useToast();

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetch("/api/proposals/draft", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lineId, cabinetId, zoneId }),
    })
      .then((r) => r.json())
      .then((d: DraftedProposal) => {
        if (!alive) return;
        setDraft(d);
        const v: Record<string, string | number | boolean> = {};
        d.fields.forEach((f) => (v[f.key] = f.value));
        setValues(v);
        setLoading(false);
      })
      .catch(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [lineId, cabinetId, zoneId]);

  const allowed = draft ? canApprove(role, draft.kind) : false;

  const mergedPayload = () => {
    if (!draft) return {};
    return { ...draft.payload, ...values };
  };

  const decide = async (decision: "approve" | "edit" | "reject") => {
    if (!draft || busy) return;
    setBusy(true);
    try {
      const created = await fetch("/api/proposals/create", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: draft.kind,
          target_ref: draft.target_ref,
          payload: mergedPayload(),
          rationale: draft.rationale,
          role,
        }),
      }).then((r) => r.json());
      if (!created.ok) throw new Error(created.error || "create failed");

      const res = await fetch(`/api/proposals/${created.id}/decide`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          decision,
          role,
          editedPayload: decision === "edit" ? mergedPayload() : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "decision failed");

      if (decision === "reject") push("Proposal rejected · audit written", "info");
      else push(`Proposal ${json.status} · action executed`, "ok");
      onDone();
    } catch (e) {
      push("Action failed — " + (e as Error).message, "warn");
      setBusy(false);
    }
  };

  const kindLabel: Record<string, string> = {
    dispatch: "Dispatch",
    notify_credit: "Notify + credit",
    build_tranche: "Build tranche",
    budget_shift: "Budget shift",
  };

  return (
    <Drawer
      title={draft ? draft.title : "Propose action"}
      subtitle={draft ? kindLabel[draft.kind] : undefined}
      onClose={onClose}
      width="max-w-lg"
    >
      {loading || !draft ? (
        <div className="space-y-4">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex items-center gap-2">
            <StatusPill label="PROPOSED" tone="muted" />
            {draft.kind === "notify_credit" &&
              draft.payload.no_dispatch === true && (
                <StatusPill label="NO DISPATCH — UPSTREAM" tone="warn" />
              )}
          </div>

          {/* Editable payload */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <SectionLabel>PROPOSED PAYLOAD</SectionLabel>
              {allowed && (
                <button
                  onClick={() => setEditing((e) => !e)}
                  className="mono text-[10px] tracking-wide text-accent hover:underline"
                >
                  {editing ? "DONE EDITING" : "EDIT"}
                </button>
              )}
            </div>
            <div className="space-y-2 border hairline bg-paper p-4">
              {draft.fields.map((f) => (
                <div key={f.key} className="flex items-center justify-between gap-4">
                  <span className="text-xs text-muted">{f.label}</span>
                  <FieldControl
                    field={f}
                    editing={editing}
                    value={values[f.key]}
                    onChange={(v) => setValues((prev) => ({ ...prev, [f.key]: v }))}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Rationale */}
          <div>
            <SectionLabel>RATIONALE</SectionLabel>
            <p className="border-l-2 border-l-accent bg-paper py-2 pl-3 pr-2 text-sm leading-relaxed">
              {draft.rationale}
            </p>
          </div>

          {/* Actions */}
          <div className="space-y-2">
            {!allowed && (
              <div className="mono border-l-2 border-l-warn bg-paper px-3 py-2 text-[11px] text-warn">
                {ROLE_LABELS[role]} cannot approve {kindLabel[draft.kind].toLowerCase()} proposals.
                Switch role to act.
              </div>
            )}
            <div className="flex gap-2">
              <button
                onClick={() => decide(editing ? "edit" : "approve")}
                disabled={!allowed || busy}
                title={allowed ? "" : "Role not authorized"}
                className="flex-1 bg-ok py-2.5 text-sm font-medium text-white hover:brightness-110 disabled:cursor-not-allowed disabled:bg-paper-2 disabled:text-muted"
              >
                {busy ? "Executing…" : editing ? "Approve edited & execute" : "Approve & execute"}
              </button>
              <button
                onClick={() => decide("reject")}
                disabled={!allowed || busy}
                title={allowed ? "" : "Role not authorized"}
                className="border hairline px-4 py-2.5 text-sm hover:bg-paper-2 disabled:cursor-not-allowed disabled:text-muted"
              >
                Reject
              </button>
            </div>
          </div>
        </div>
      )}
    </Drawer>
  );
}

function FieldControl({
  field,
  editing,
  value,
  onChange,
}: {
  field: DraftedProposal["fields"][number];
  editing: boolean;
  value: string | number | boolean;
  onChange: (v: string | number | boolean) => void;
}) {
  if (field.type === "readonly") {
    return <span className="mono text-sm">{String(value)}</span>;
  }
  if (field.type === "toggle") {
    if (!editing) return <span className="mono text-sm">{value ? "Yes" : "No"}</span>;
    return (
      <input
        type="checkbox"
        checked={Boolean(value)}
        onChange={(e) => onChange(e.target.checked)}
        className="accent-[#0A7C53]"
      />
    );
  }
  if (field.type === "peso") {
    if (!editing) return <span className="mono tnum text-sm">{peso(Number(value))}</span>;
    return (
      <input
        type="number"
        value={Number(value)}
        min={0}
        step={25}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mono w-24 border hairline bg-white px-2 py-1 text-right text-sm"
      />
    );
  }
  // number
  if (!editing) return <span className="mono tnum text-sm">{String(value)}</span>;
  return (
    <input
      type="number"
      value={Number(value)}
      onChange={(e) => onChange(Number(e.target.value))}
      className="mono w-24 border hairline bg-white px-2 py-1 text-right text-sm"
    />
  );
}
