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
        className="pointer-events-none fixed bottom-5 right-5 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.tone === "error" ? "alert" : "status"}
            className={cn(
              "oryven-glass animate-toast-in pointer-events-auto flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm shadow-[0_12px_32px_rgba(0,0,0,0.5)]",
              toast.tone === "success" && "border-[#4db6ac]/35 text-[#d7f5f2]",
              toast.tone === "error" && "border-[#d96b6b]/40 text-[#f7d4d4]",
              toast.tone === "info" && "border-white/[0.12] text-[#f4f4f6]",
            )}
          >
            <div className="flex items-center gap-2.5">
              <span
                className={cn(
                  "h-2 w-2 shrink-0 rounded-full",
                  toast.tone === "success" && "bg-[#4db6ac]",
                  toast.tone === "error" && "bg-[#d96b6b]",
                  toast.tone === "info" && "bg-[#8c7ae6]",
                )}
              />
              <span>{toast.message}</span>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(toast.id)}
              className="cursor-pointer rounded p-0.5 text-[#9c9caa] transition-colors hover:text-white"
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
