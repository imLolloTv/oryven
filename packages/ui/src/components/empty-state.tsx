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
        "animate-fade-in flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.09] bg-[#12121a]/60 text-center",
        compact ? "px-5 py-8" : "px-6 py-12",
        className,
      )}
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/[0.04] text-[#9c9caa]">
        {icon}
      </div>
      <h3 className="mt-3.5 text-sm font-semibold text-[#f4f4f6]">{title}</h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-[#9c9caa]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
