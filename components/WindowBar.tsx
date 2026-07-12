"use client";

import { hours as fmtHours } from "@/lib/format";

// Repair-window progress: green → amber → red as it approaches the threshold.
export function WindowBar({
  hoursInDegradation,
  threshold,
}: {
  hoursInDegradation: number;
  threshold: number;
}) {
  const ratio = Math.min(1, hoursInDegradation / threshold);
  const over = hoursInDegradation >= threshold;
  let color = "var(--ok)";
  if (over) color = "var(--warn)";
  else if (ratio >= 0.66) color = "#C77700"; // amber
  else if (ratio >= 0.33) color = "#B58B00";

  return (
    <div className="flex items-center gap-2">
      <div className="relative h-1.5 w-24 bg-paper-2" title={`${fmtHours(hoursInDegradation)} of ${threshold} hr window`}>
        <div
          className="absolute left-0 top-0 h-full"
          style={{ width: `${Math.max(4, ratio * 100)}%`, background: color }}
        />
      </div>
      <span
        className="mono text-[11px] tnum"
        style={{ color: over ? "var(--warn)" : "var(--ink)" }}
      >
        {fmtHours(hoursInDegradation)}
        {over && " · past window"}
      </span>
    </div>
  );
}
