import { cn } from "../utils.ts";

export interface ProgressBarProps {
  value: number;
  max?: number;
  label?: string;
  className?: string;
}

export function ProgressBar({ value, max = 100, label, className }: ProgressBarProps) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-ink/[0.1]", className)}>
      <progress value={Math.round(pct)} max={100} aria-label={label} className="sr-only" />
      <div
        aria-hidden="true"
        className="h-full rounded-full bg-gradient-to-r from-accent-solid via-accent to-accent-hover transition-[width] duration-300 ease-out"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
