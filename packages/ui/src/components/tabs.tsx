import * as m from "motion/react-m";
import { type KeyboardEvent, type ReactNode, useId, useRef } from "react";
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
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const indicatorId = useId();

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (items.length <= 1) return;
    let nextIndex = index;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % items.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + items.length) % items.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = items.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    const nextItem = items[nextIndex];
    if (nextItem) {
      onChange(nextItem.value);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "shelf-scroll inline-flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-ink/[0.09] bg-canvas-subtle p-1 sm:flex-wrap",
        className,
      )}
    >
      {items.map((item, idx) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(item.value)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={cn(
              "relative inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 ease-out active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:min-h-8 sm:min-w-0",
              active
                ? "text-accent-hover"
                : "text-ink-secondary hover:bg-ink/[0.04] hover:text-ink",
            )}
          >
            {active && (
              <m.span
                layoutId={`tabs-pill-${indicatorId}`}
                transition={{ type: "spring", stiffness: 520, damping: 38, mass: 0.75 }}
                aria-hidden="true"
                className="absolute inset-0 rounded-lg bg-accent/18 ring-1 ring-inset ring-accent/40"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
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
            </span>
          </button>
        );
      })}
    </div>
  );
}
