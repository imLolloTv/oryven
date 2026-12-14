import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { cn } from "../utils.ts";

export type ToastTone = "success" | "error" | "info";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  action?: ToastAction;
  durationMs?: number;
}

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
  action?: ToastAction;
  durationMs: number;
}

interface ToastContextValue {
  notify: (message: string, tone?: ToastTone, options?: ToastOptions) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  const clearTimer = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: string) => {
      clearTimer(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    },
    [clearTimer],
  );

  const startTimer = useCallback(
    (id: string, durationMs: number) => {
      clearTimer(id);
      const timer = window.setTimeout(() => {
        dismiss(id);
      }, durationMs);
      timersRef.current.set(id, timer);
    },
    [clearTimer, dismiss],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const notify = useCallback(
    (message: string, tone: ToastTone = "info", options?: ToastOptions) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const durationMs = options?.durationMs ?? (options?.action ? 6000 : 4000);
      setToasts((prev) => [
        ...prev.slice(-3),
        { id, message, tone, action: options?.action, durationMs },
      ]);
      startTimer(id, durationMs);
    },
    [startTimer],
  );

  const value = useMemo(() => ({ notify }), [notify]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-3 bottom-20 z-50 mx-auto flex max-w-sm flex-col gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:mx-0 sm:w-full">
        {toasts.map((toast) => (
          // biome-ignore lint/a11y/noStaticElementInteractions: Hover/focus pauses toast auto-dismiss timer for WCAG 2.2.1
          <div
            key={toast.id}
            role={toast.tone === "error" ? "alert" : "status"}
            aria-live={toast.tone === "error" ? "assertive" : "polite"}
            aria-atomic="true"
            onMouseEnter={() => clearTimer(toast.id)}
            onMouseLeave={() => startTimer(toast.id, toast.durationMs)}
            onFocus={() => clearTimer(toast.id)}
            onBlur={() => startTimer(toast.id, toast.durationMs)}
            className={cn(
              "animate-toast-in pointer-events-auto flex items-center justify-between gap-3 rounded-2xl border bg-surface/95 px-4 py-3 text-sm backdrop-blur-md shadow-[0_12px_32px_rgba(0,0,0,0.48)]",
              toast.tone === "success" && "border-state-emerald/35 text-state-emerald-pale",
              toast.tone === "error" && "border-state-crimson/40 text-state-crimson-pale",
              toast.tone === "info" && "border-ink/[0.14] text-ink",
            )}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                aria-hidden="true"
                className={cn(
                  "h-2 w-2 shrink-0 rounded-full",
                  toast.tone === "success" && "bg-state-emerald",
                  toast.tone === "error" && "bg-state-crimson",
                  toast.tone === "info" && "bg-ink",
                )}
              />
              <span className="break-words">{toast.message}</span>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {toast.action && (
                <button
                  type="button"
                  onClick={() => {
                    toast.action?.onClick();
                    dismiss(toast.id);
                  }}
                  className="inline-flex min-h-9 cursor-pointer items-center rounded-md px-2.5 text-xs font-semibold text-accent-hover transition-colors hover:bg-accent/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {toast.action.label}
                </button>
              )}
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(toast.id)}
                className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-ink/[0.08] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:h-7 sm:w-7"
              >
                ×
              </button>
            </div>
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
