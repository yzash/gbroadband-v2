"use client";

import { useDemoMode } from "./DemoModeContext";

export function Footer() {
  const { mode, setMode, liveAvailable } = useDemoMode();

  return (
    <footer className="flex h-9 shrink-0 items-center justify-between border-t hairline bg-white px-6">
      <div className="mono text-[10px] tracking-[0.14em] text-muted">
        GLOBE · GOOGLE CLOUD × DEVX LABS · DEMONSTRATION ENVIRONMENT · SYNTHETIC
        DATA
      </div>
      <div className="flex items-center gap-2">
        <span className="mono text-[10px] tracking-wide text-muted">MODE</span>
        <button
          onClick={() => setMode(mode === "live" ? "canned" : "live")}
          disabled={!liveAvailable && mode === "canned"}
          title={
            liveAvailable
              ? "Toggle Gemini live / canned response mode"
              : "Live mode requires GEMINI_API_KEY — running canned"
          }
          className="mono border hairline px-2 py-0.5 text-[10px] tracking-wide text-ink hover:bg-paper-2 disabled:cursor-not-allowed disabled:text-muted"
        >
          {mode === "live" ? "LIVE" : "CANNED"}
        </button>
      </div>
    </footer>
  );
}
