"use client";

import { useRole } from "./RoleContext";
import { ROLE_LABELS, type Role } from "@/lib/types";

const ROLES: Role[] = ["cx_ops", "planner", "marketing"];

export function Masthead() {
  const { role, setRole } = useRole();

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b hairline bg-white px-6">
      <div className="flex items-center gap-2.5">
        <span
          className="inline-block h-2.5 w-2.5"
          style={{ background: "var(--ink)" }}
          aria-hidden
        />
        <span className="font-display text-[15px] font-semibold tracking-tight">
          devx labs
        </span>
      </div>

      <div className="flex items-center gap-5">
        <div className="mono hidden text-[11px] tracking-[0.14em] text-muted sm:block">
          GLOBE · SDAL PLATFORM · PILOT
        </div>
        <div className="flex items-center border hairline">
          {ROLES.map((r) => (
            <button
              key={r}
              onClick={() => setRole(r)}
              className={`mono px-3 py-1.5 text-[11px] tracking-wide transition-colors ${
                role === r
                  ? "bg-ink text-white"
                  : "bg-white text-muted hover:text-ink"
              }`}
              style={{ borderRight: r !== "marketing" ? "1px solid var(--rule)" : undefined }}
            >
              {ROLE_LABELS[r]}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
}
