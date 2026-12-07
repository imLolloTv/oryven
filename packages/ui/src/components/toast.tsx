import { type ReactNode, createContext, useCallback, useContext, useMemo, useState } from "react";
import { cn } from "../utils.ts";

export type ToastTone = "success" | "error" | "info";

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  notify: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, tone: ToastTone = "info") => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      window.setTimeout(() => {
        dismiss(id);
      }, 4000);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ notify }), [notify]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed right-4 bottom-24 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2 lg:right-5 lg:bottom-5 lg:w-full"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.tone === "error" ? "alert" : "status"}
            className={cn(
              "animate-toast-in pointer-events-auto flex items-center justify-between gap-3 rounded-xl border bg-surface px-4 py-3 text-sm shadow-[0_14px_36px_rgba(0,0,0,0.62)]",
              toast.tone === "success" && "border-state-emerald/35 text-state-emerald-pale",
              toast.tone === "error" && "border-state-crimson/40 text-state-crimson-pale",
              toast.tone === "info" && "border-ink/[0.14] text-ink",
            )}
          >
            <div className="flex items-center gap-2.5">
              <span
                className={cn(
                  "h-2 w-2 shrink-0 rounded-full",
                  toast.tone === "success" && "bg-state-emerald",
                  toast.tone === "error" && "bg-state-crimson",
                  toast.tone === "info" && "bg-ink",
                )}
              />
              <span>{toast.message}</span>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(toast.id)}
              className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-ink/[0.08] hover:text-ink sm:h-7 sm:w-7"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      notify: () => {},
    };
  }
  return ctx;
}
