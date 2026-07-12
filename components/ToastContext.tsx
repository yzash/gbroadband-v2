"use client";

import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";

type ToastKind = "info" | "ok" | "warn";

interface Toast {
  id: number;
  message: string;
  kind: ToastKind;
}

interface ToastState {
  push: (message: string, kind?: ToastKind) => void;
}

const ToastContext = createContext<ToastState | null>(null);

let counter = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const push = useCallback((message: string, kind: ToastKind = "info") => {
    const id = ++counter;
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => {
      setToasts((t) => t.filter((x) => x.id !== id));
    }, 4200);
  }, []);

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div className="fixed bottom-14 right-6 z-[60] flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="toast-in mono max-w-sm border bg-white px-4 py-3 text-xs shadow-none"
            style={{
              borderColor:
                t.kind === "warn"
                  ? "var(--warn)"
                  : t.kind === "ok"
                    ? "var(--ok)"
                    : "var(--rule)",
              borderLeftWidth: 3,
            }}
          >
            <span
              style={{
                color:
                  t.kind === "warn"
                    ? "var(--warn)"
                    : t.kind === "ok"
                      ? "var(--ok)"
                      : "var(--ink)",
              }}
            >
              {t.message}
            </span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastState {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}
