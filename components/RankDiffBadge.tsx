"use client";

import { useEffect, useState } from "react";
import { StatusPill } from "./ui";

interface ModelInfo {
  model: string;
  rankDiff: { changed: number; from: string; to: string } | null;
}

export function RankDiffBadge() {
  const [info, setInfo] = useState<ModelInfo | null>(null);

  useEffect(() => {
    const load = () =>
      fetch("/api/model", { cache: "no-store" })
        .then((r) => r.json())
        .then(setInfo)
        .catch(() => {});
    load();
    // Refresh when a learn cycle elsewhere may have re-ranked.
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, []);

  if (!info) return null;

  return (
    <div className="flex items-center gap-2">
      <StatusPill label={`MODEL ${info.model}`} tone="neutral" />
      {info.rankDiff && info.rankDiff.changed > 0 && (
        <StatusPill
          label={`${info.rankDiff.changed} rank changes since ${info.rankDiff.from} → ${info.rankDiff.to}`}
          tone="accent"
        />
      )}
    </div>
  );
}
