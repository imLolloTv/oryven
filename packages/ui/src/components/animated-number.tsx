import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { cn } from "../utils.ts";

export interface AnimatedNumberProps {
  value: number;
  durationMs?: number;
  format?: (value: number) => string;
  className?: string;
}

/**
 * Smooth tabular-nums counter inspired by Kokonut UI / React Bits.
 * Snaps immediately when `prefers-reduced-motion` or low-power mode is active.
 */
export function AnimatedNumber({
  value,
  durationMs = 420,
  format = (n) => Math.round(n).toLocaleString(),
  className,
}: AnimatedNumberProps) {
  const prefersReduced = useReducedMotion();
  const [displayValue, setDisplayValue] = useState(value);
  const prevValueRef = useRef(value);

  useEffect(() => {
    const startValue = prevValueRef.current;
    prevValueRef.current = value;

    if (
      prefersReduced ||
      startValue === value ||
      typeof window === "undefined" ||
      document.documentElement.classList.contains("low-power")
    ) {
      setDisplayValue(value);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();
    const delta = value - startValue;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // Exponential ease-out for crisp deceleration
      const eased = t === 1 ? 1 : 1 - 2 ** (-10 * t);
      setDisplayValue(startValue + delta * eased);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [value, durationMs, prefersReduced]);

  return <span className={cn("tabular-nums", className)}>{format(displayValue)}</span>;
}
