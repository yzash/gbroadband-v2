"use client";

import type { ReactNode } from "react";
import { Masthead } from "./Masthead";
import { LeftRail } from "./LeftRail";
import { Footer } from "./Footer";

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <Masthead />
      <div className="flex min-h-0 flex-1">
        <LeftRail />
        <main className="min-w-0 flex-1 overflow-y-auto bg-paper">
          {children}
        </main>
      </div>
      <Footer />
    </div>
  );
}
