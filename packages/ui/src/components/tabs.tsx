import type { ReactNode } from "react";
import { cn } from "../utils.ts";

export interface TabItem<T extends string> {
  value: T;
  label: string;
  count?: number;
  icon?: ReactNode;
}

export interface TabsProps<T extends string> {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  className,
}: TabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "shelf-scroll inline-flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-ink/[0.09] bg-canvas-subtle p-1 sm:flex-wrap",
        className,
      )}
    >
      {items.map((item) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.value)}
            className={cn(
              "inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-all duration-150 ease-out active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:min-h-8 sm:min-w-0",
              active
                ? "bg-accent/18 text-accent-hover shadow-[inset_0_0_0_1px_rgba(59,130,246,0.38)]"
                : "text-ink-secondary hover:bg-ink/[0.04] hover:text-ink",
            )}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span
                className={cn(
                  "rounded-md px-1.5 py-0.5 text-[10px] tabular-nums transition-colors",
                  active ? "bg-accent/25 text-accent-hover" : "bg-ink/[0.06] text-ink-muted",
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
