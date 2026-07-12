"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "./ToastContext";

export function ResetButton() {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const { push } = useToast();

  const reset = async () => {
    if (busy) return;
    setBusy(true);
    push("Reseeding demo data…", "info");
    try {
      const res = await fetch("/api/reset", { method: "POST" });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || "reset failed");
      push("Demo data reset", "ok");
      router.refresh();
    } catch (e) {
      push("Reset failed — " + (e as Error).message, "warn");
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      onClick={reset}
      disabled={busy}
      className="mono border hairline px-3 py-1.5 text-[11px] tracking-wide text-ink hover:bg-paper-2 disabled:cursor-not-allowed disabled:text-muted"
    >
      {busy ? "RESETTING…" : "RESET DEMO DATA"}
    </button>
  );
}
