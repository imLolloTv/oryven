import { type ReactNode, useEffect, useState } from "react";
import { cn } from "../utils.ts";

export interface TooltipProps {
  label: string;
  children: ReactNode;
  side?: "top" | "right" | "bottom";
  disabled?: boolean;
  className?: string;
}

export function Tooltip({
  label,
  children,
  side = "top",
  disabled = false,
  className,
}: TooltipProps) {
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDismissed(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (disabled) {
    return <>{children}</>;
  }

  const positionClasses = {
    top: "bottom-full left-1/2 -translate-x-1/2 mb-2",
    right: "left-full top-1/2 -translate-y-1/2 ml-2.5",
    bottom: "top-full left-1/2 -translate-x-1/2 mt-2",
  }[side];

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Resets Escape-dismissed tooltip state on pointer leave or blur
    <div
      className={cn("group/tooltip relative inline-flex", className)}
      onMouseLeave={() => setDismissed(false)}
      onBlur={() => setDismissed(false)}
    >
      {children}
      <span
        role="tooltip"
        className={cn(
          "pointer-events-none absolute z-50 whitespace-nowrap rounded-lg border border-ink/[0.12] bg-surface-elevated px-2.5 py-1 text-xs font-medium text-ink opacity-0 shadow-lg transition-opacity duration-150",
          !dismissed && "group-hover/tooltip:opacity-100 group-focus-within/tooltip:opacity-100",
          positionClasses,
        )}
      >
        {label}
      </span>
    </div>
  );
}
