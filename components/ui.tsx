"use client";

import { useEffect, useState, type ReactNode } from "react";
import { relativeTime, absoluteTime } from "@/lib/format";

export function PageHeader({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between border-b hairline bg-white px-8 py-5">
      <div>
        <h1 className="font-display text-xl font-semibold tracking-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-0.5 text-sm text-muted">{subtitle}</p>
        )}
      </div>
      {right && <div className="flex items-center gap-3">{right}</div>}
    </div>
  );
}

export function StatusPill({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "ok" | "warn" | "accent" | "muted";
}) {
  const styles: Record<string, { bg: string; fg: string; bd: string }> = {
    neutral: { bg: "#fff", fg: "var(--ink)", bd: "var(--rule)" },
    ok: { bg: "rgba(10,124,83,0.08)", fg: "var(--ok)", bd: "rgba(10,124,83,0.35)" },
    warn: { bg: "rgba(192,57,43,0.08)", fg: "var(--warn)", bd: "rgba(192,57,43,0.35)" },
    accent: { bg: "rgba(30,111,255,0.08)", fg: "var(--accent)", bd: "rgba(30,111,255,0.35)" },
    muted: { bg: "var(--paper-2)", fg: "var(--muted)", bd: "var(--rule)" },
  };
  const s = styles[tone];
  return (
    <span
      className="pill mono inline-flex items-center whitespace-nowrap border px-2 py-0.5 text-[10px] font-medium tracking-wide"
      style={{ background: s.bg, color: s.fg, borderColor: s.bd }}
    >
      {label}
    </span>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} />;
}

export function EmptyState({
  title,
  hint,
}: {
  title: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center border hairline bg-white py-16 text-center">
      <div className="mono text-sm text-ink">{title}</div>
      {hint && <div className="mt-1.5 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function RelativeTimestamp({
  iso,
  className = "",
}: {
  iso: string;
  className?: string;
}) {
  // Re-render periodically so "14 min ago" stays fresh.
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, []);
  return (
    <span className={className} title={absoluteTime(iso)}>
      {relativeTime(iso)}
    </span>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`border hairline bg-white ${className}`}>{children}</div>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="mono mb-2 text-[10px] tracking-[0.16em] text-muted">
      {children}
    </div>
  );
}
