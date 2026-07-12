"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export type DemoMode = "live" | "canned";

interface DemoModeState {
  mode: DemoMode;
  setMode: (m: DemoMode) => void;
  // Whether a live key is configured server-side (mode can't be "live" without it).
  liveAvailable: boolean;
}

const DemoModeContext = createContext<DemoModeState | null>(null);
const STORAGE_KEY = "sdal-demo-mode";

export function DemoModeProvider({
  serverMode,
  liveAvailable,
  children,
}: {
  serverMode: DemoMode;
  liveAvailable: boolean;
  children: ReactNode;
}) {
  const [mode, setModeState] = useState<DemoMode>(serverMode);

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY) as DemoMode | null;
    if (saved) setModeState(liveAvailable ? saved : "canned");
    else if (!liveAvailable) setModeState("canned");
  }, [liveAvailable]);

  const setMode = (m: DemoMode) => {
    const next = m === "live" && !liveAvailable ? "canned" : m;
    setModeState(next);
    window.localStorage.setItem(STORAGE_KEY, next);
  };

  return (
    <DemoModeContext.Provider value={{ mode, setMode, liveAvailable }}>
      {children}
    </DemoModeContext.Provider>
  );
}

export function useDemoMode(): DemoModeState {
  const ctx = useContext(DemoModeContext);
  if (!ctx) throw new Error("useDemoMode must be used within DemoModeProvider");
  return ctx;
}
