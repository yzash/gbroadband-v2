"use client";

import { useState } from "react";
import type { DraftedProposal } from "@/lib/proposals";
import { useRole, canApprove } from "../RoleContext";
import { useToast } from "../ToastContext";
import { ROLE_LABELS } from "@/lib/types";
import { peso } from "@/lib/format";

// Inline proposal card rendered in the GE chat — behaves identically to the
// Care/Acquisition approvals (§6.4): create + gated human decision.
export function InlineProposalCard({
  draft,
  onExecuted,
}: {
  draft: DraftedProposal;
  onExecuted?: () => void;
}) {
  const { role } = useRole();
  const { push } = useToast();
  const [values, setValues] = useState<Record<string, string | number | boolean>>(
    Object.fromEntries(draft.fields.map((f) => [f.key, f.value])),
  );
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState<"proposed" | "executed" | "rejected">("proposed");
  const [busy, setBusy] = useState(false);
  const allowed = canApprove(role, draft.kind);

  const kindLabel: Record<string, string> = {
    dispatch: "Dispatch",
    notify_credit: "Notify + credit",
    build_tranche: "Build tranche",
    budget_shift: "Budget shift",
  };

  const decide = async (decision: "approve" | "edit" | "reject") => {
    if (!allowed || busy) return;
    setBusy(true);
    try {
      const payload = { ...draft.payload, ...values };
      const created = await fetch("/api/proposals/create", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: draft.kind,
          target_ref: draft.target_ref,
          payload,
          rationale: draft.rationale,
          role,
        }),
      }).then((r) => r.json());
      if (!created.ok) throw new Error(created.error);
      const res = await fetch(`/api/proposals/${created.id}/decide`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          decision,
          role,
          editedPayload: decision === "edit" ? payload : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      if (decision === "reject") {
        setStatus("rejected");
        push("Proposal rejected · audit written", "info");
      } else {
        setStatus("executed");
        push("Proposal executed · audit written", "ok");
        onExecuted?.();
      }
    } catch (e) {
      push("Action failed — " + (e as Error).message, "warn");
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 max-w-md border border-[#dadce0] bg-white" style={{ borderRadius: 12 }}>
      <div className="flex items-center justify-between border-b border-[#e8eaed] px-3 py-2">
        <span className="text-xs font-medium text-[#202124]">{draft.title}</span>
        <span className="text-[10px] uppercase tracking-wide text-[#5f6368]">
          {kindLabel[draft.kind]}
        </span>
      </div>
      <div className="space-y-1.5 px-3 py-2.5">
        {draft.fields.map((f) => (
          <div key={f.key} className="flex items-center justify-between gap-3 text-xs">
            <span className="text-[#5f6368]">{f.label}</span>
            {f.type === "peso" ? (
              editing && f.type === "peso" ? (
                <input
                  type="number"
                  value={Number(values[f.key])}
                  step={25}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: Number(e.target.value) }))}
                  className="w-24 border border-[#dadce0] px-2 py-0.5 text-right text-xs"
                  style={{ borderRadius: 6 }}
                />
              ) : (
                <span className="tnum font-medium text-[#202124]">{peso(Number(values[f.key]))}</span>
              )
            ) : f.type === "number" && editing ? (
              <input
                type="number"
                value={Number(values[f.key])}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: Number(e.target.value) }))}
                className="w-20 border border-[#dadce0] px-2 py-0.5 text-right text-xs"
                style={{ borderRadius: 6 }}
              />
            ) : (
              <span className="font-medium text-[#202124]">{String(values[f.key])}</span>
            )}
          </div>
        ))}
      </div>

      {status === "proposed" ? (
        <div className="border-t border-[#e8eaed] px-3 py-2">
          {!allowed && (
            <div className="mb-2 text-[10px] text-[#c5221f]">
              {ROLE_LABELS[role]} cannot approve this — switch role to act.
            </div>
          )}
          <div className="flex gap-2">
            <button
              onClick={() => decide(editing ? "edit" : "approve")}
              disabled={!allowed || busy}
              className="flex-1 py-1.5 text-xs font-medium text-white disabled:cursor-not-allowed"
              style={{ background: allowed ? "#1a73e8" : "#dadce0", borderRadius: 8 }}
            >
              {busy ? "Executing…" : editing ? "Approve edited" : "Approve & execute"}
            </button>
            <button
              onClick={() => setEditing((e) => !e)}
              disabled={!allowed || busy}
              className="border border-[#dadce0] px-3 py-1.5 text-xs text-[#1a73e8] disabled:text-[#9aa0a6]"
              style={{ borderRadius: 8 }}
            >
              {editing ? "Done" : "Edit"}
            </button>
            <button
              onClick={() => decide("reject")}
              disabled={!allowed || busy}
              className="border border-[#dadce0] px-3 py-1.5 text-xs text-[#5f6368] disabled:text-[#9aa0a6]"
              style={{ borderRadius: 8 }}
            >
              Reject
            </button>
          </div>
        </div>
      ) : (
        <div
          className="border-t border-[#e8eaed] px-3 py-2 text-xs font-medium"
          style={{ color: status === "executed" ? "#0A7C53" : "#5f6368" }}
        >
          {status === "executed" ? "✓ Executed — audit written" : "Rejected"}
        </div>
      )}
    </div>
  );
}
