import type { ReactNode } from "react";
import { cn } from "../utils.ts";

export interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "animate-fade-in flex flex-col items-center justify-center rounded-xl border border-dashed border-ink/[0.11] bg-canvas-subtle text-center",
        compact ? "px-5 py-8" : "px-6 py-12",
        className,
      )}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-accent/25 bg-accent/10 text-accent-hover shadow-[inset_0_1px_0_rgba(245,245,247,0.08)]">
        {icon}
      </div>
      <h3 className="mt-3.5 text-sm font-semibold text-ink">{title}</h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-ink-secondary">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
