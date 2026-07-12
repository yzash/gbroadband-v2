import type { Role } from "./types";
import { ROLE_LABELS } from "./types";

// Which proposal kinds each role may approve (§6). Shared by client gating and
// server-side enforcement (defense in depth — the model can never execute).
export function canApprove(role: Role, kind: string): boolean {
  if (role === "marketing") return false;
  if (role === "cx_ops") return kind === "dispatch" || kind === "notify_credit";
  if (role === "planner")
    return kind === "build_tranche" || kind === "budget_shift";
  return false;
}

export function actorFromRole(role: Role): { name: string; role: string } {
  return { name: ROLE_LABELS[role], role };
}

export function isRole(v: unknown): v is Role {
  return v === "cx_ops" || v === "planner" || v === "marketing";
}
