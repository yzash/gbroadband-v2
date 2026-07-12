"use client";

import { useEffect, type ReactNode } from "react";

export function Drawer({
  title,
  subtitle,
  onClose,
  children,
  width = "max-w-xl",
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  width?: string;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="absolute inset-0 bg-black/20"
        onClick={onClose}
        aria-hidden
      />
      <div
        className={`toast-in relative flex h-full w-full ${width} flex-col border-l hairline bg-white`}
      >
        <div className="flex items-start justify-between border-b hairline px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-semibold tracking-tight">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="mono border hairline px-2 py-1 text-xs text-muted hover:text-ink"
            aria-label="Close"
          >
            ESC ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}
