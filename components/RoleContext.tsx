"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Role } from "@/lib/types";

interface RoleState {
  role: Role;
  setRole: (r: Role) => void;
}

const RoleContext = createContext<RoleState | null>(null);

const STORAGE_KEY = "sdal-role";

export function RoleProvider({ children }: { children: ReactNode }) {
  const [role, setRoleState] = useState<Role>("cx_ops");

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY) as Role | null;
    if (saved) setRoleState(saved);
  }, []);

  const setRole = (r: Role) => {
    setRoleState(r);
    window.localStorage.setItem(STORAGE_KEY, r);
  };

  return (
    <RoleContext.Provider value={{ role, setRole }}>
      {children}
    </RoleContext.Provider>
  );
}

export function useRole(): RoleState {
  const ctx = useContext(RoleContext);
  if (!ctx) throw new Error("useRole must be used within RoleProvider");
  return ctx;
}

// Which proposal kinds each role may approve (§6 role gating).
export function canApprove(role: Role, kind: string): boolean {
  if (role === "marketing") return false; // read-only
  if (role === "cx_ops") return kind === "dispatch" || kind === "notify_credit";
  if (role === "planner")
    return kind === "build_tranche" || kind === "budget_shift";
  return false;
}
