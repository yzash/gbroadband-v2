"use client";

import { StatusPill } from "./ui";
import type { FixType } from "@/lib/types";

export function FixTypeChip({ fixType }: { fixType: FixType }) {
  if (fixType === "upstream") {
    return <StatusPill label="UPSTREAM — no dispatch" tone="warn" />;
  }
  return <StatusPill label="ON-SITE" tone="accent" />;
}
