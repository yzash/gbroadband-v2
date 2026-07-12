"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/care", label: "Care & Retention" },
  { href: "/acquisition", label: "Acquisition" },
  { href: "/ask", label: "Ask (GE)" },
  { href: "/proposals", label: "Proposals & Audit" },
  { href: "/learn", label: "Learn" },
];

const LOOP = ["Sense", "Decide", "Act", "Learn"];

export function LeftRail() {
  const pathname = usePathname();

  return (
    <nav className="flex w-56 shrink-0 flex-col border-r hairline bg-white">
      <ul className="flex flex-col py-3">
        {NAV.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                className={`flex items-center gap-2 border-l-2 px-5 py-2.5 text-sm transition-colors ${
                  active
                    ? "border-l-accent bg-paper-2 font-medium text-ink"
                    : "border-l-transparent text-muted hover:bg-paper hover:text-ink"
                }`}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>

      <div className="mt-auto border-t hairline p-5">
        <div className="mono mb-3 text-[10px] tracking-[0.16em] text-muted">
          SDAL LOOP
        </div>
        <div className="flex flex-col gap-2">
          {LOOP.map((stage, i) => (
            <div key={stage} className="flex items-center gap-2">
              <span
                className="inline-block h-1.5 w-1.5"
                style={{ background: "var(--accent)" }}
              />
              <span className="mono text-[11px] text-ink">{stage}</span>
              {i < LOOP.length - 1 && (
                <span className="mono text-[10px] text-muted">→</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </nav>
  );
}
