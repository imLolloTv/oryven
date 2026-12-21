import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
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

function ToastToneIcon({ tone }: { tone: ToastTone }) {
  if (tone === "success") {
    return (
      <span
        aria-hidden="true"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-state-emerald/15 text-state-emerald"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          fill="none"
          className="h-4 w-4"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
        </svg>
      </span>
    );
  }
  if (tone === "error") {
    return (
      <span
        aria-hidden="true"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-state-crimson/15 text-state-crimson-soft"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          fill="none"
          className="h-4 w-4"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="8" cy="8" r="6" />
          <path d="M8 5.2v3.2M8 10.8h.01" />
        </svg>
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        fill="none"
        className="h-4 w-4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="8" cy="8" r="6" />
        <path d="M8 7.5v3.3M8 5.2h.01" />
      </svg>
    </span>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pausedIds, setPausedIds] = useState<Record<string, boolean>>({});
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
      setPausedIds((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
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
      <div className="pointer-events-none fixed inset-x-3 bottom-24 z-50 mx-auto flex max-w-sm flex-col gap-2.5 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:mx-0 sm:w-full">
        <AnimatePresence initial={false}>
          {toasts.map((toast) => {
            const isPaused = Boolean(pausedIds[toast.id]);
            return (
              <m.div
                key={toast.id}
                initial={{ opacity: 0, y: 18, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.95 }}
                transition={{ duration: 0.28, ease: [0.19, 1, 0.22, 1] }}
                role={toast.tone === "error" ? "alert" : "status"}
                aria-live={toast.tone === "error" ? "assertive" : "polite"}
                aria-atomic="true"
                onMouseEnter={() => {
                  clearTimer(toast.id);
                  setPausedIds((prev) => ({ ...prev, [toast.id]: true }));
                }}
                onMouseLeave={() => {
                  setPausedIds((prev) => ({ ...prev, [toast.id]: false }));
                  startTimer(toast.id, toast.durationMs);
                }}
                onFocus={() => {
                  clearTimer(toast.id);
                  setPausedIds((prev) => ({ ...prev, [toast.id]: true }));
                }}
                onBlur={() => {
                  setPausedIds((prev) => ({ ...prev, [toast.id]: false }));
                  startTimer(toast.id, toast.durationMs);
                }}
                className={cn(
                  "pointer-events-auto relative overflow-hidden rounded-2xl border bg-surface/96 px-3.5 py-3 text-sm shadow-[0_18px_44px_rgba(0,0,0,0.62)] backdrop-blur-md",
                  toast.tone === "success" && "border-state-emerald/30 text-ink",
                  toast.tone === "error" && "border-state-crimson/35 text-ink",
                  toast.tone === "info" && "border-ink/[0.14] text-ink",
                )}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <ToastToneIcon tone={toast.tone} />
                    <span className="break-words text-[13.5px] leading-snug font-medium text-ink">
                      {toast.message}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {toast.action && (
                      <button
                        type="button"
                        onClick={() => {
                          toast.action?.onClick();
                          dismiss(toast.id);
                        }}
                        className="inline-flex min-h-8 cursor-pointer items-center rounded-lg bg-accent/14 px-2.5 text-xs font-semibold text-accent-hover transition-colors hover:bg-accent/22 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        {toast.action.label}
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="Dismiss notification"
                      onClick={() => dismiss(toast.id)}
                      className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-ink/[0.08] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 16 16"
                        fill="none"
                        className="h-3.5 w-3.5"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      >
                        <path d="M4 4l8 8M12 4l-8 8" />
                      </svg>
                    </button>
                  </div>
                </div>

                {/* Subtle bottom auto-dismiss progress hairline */}
                <span
                  aria-hidden="true"
                  className={cn(
                    "oryven-toast-progress pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left",
                    toast.tone === "success" && "bg-state-emerald/70",
                    toast.tone === "error" && "bg-state-crimson/75",
                    toast.tone === "info" && "bg-accent/75",
                  )}
                  style={{
                    animationDuration: `${toast.durationMs}ms`,
                    animationPlayState: isPaused ? "paused" : "running",
                  }}
                />
              </m.div>
            );
          })}
        </AnimatePresence>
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
