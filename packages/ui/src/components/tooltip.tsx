import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "../utils.ts";

export interface TooltipProps {
  label: string;
  children: ReactNode;
  side?: "top" | "right" | "bottom";
  disabled?: boolean;
  className?: string;
}

interface TooltipCoords {
  top: number;
  left: number;
}

export function Tooltip({
  label,
  children,
  side = "top",
  disabled = false,
  className,
}: TooltipProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<TooltipCoords | null>(null);
  const triggerRef = useRef<HTMLDivElement>(null);

  const updateCoords = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (side === "right") {
      setCoords({ top: rect.top + rect.height / 2, left: rect.right + 10 });
    } else if (side === "bottom") {
      setCoords({ top: rect.bottom + 8, left: rect.left + rect.width / 2 });
    } else {
      setCoords({ top: rect.top - 8, left: rect.left + rect.width / 2 });
    }
  }, [side]);

  const handleOpen = useCallback(() => {
    updateCoords();
    setOpen(true);
  }, [updateCoords]);

  const handleClose = useCallback(() => {
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    const onScrollOrResize = () => updateCoords();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [open, updateCoords]);

  if (disabled) {
    return <>{children}</>;
  }

  const transformClass = {
    top: "-translate-x-1/2 -translate-y-full",
    right: "-translate-y-1/2",
    bottom: "-translate-x-1/2",
  }[side];

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Manages hover/focus tooltip visibility
    <div
      ref={triggerRef}
      className={cn("relative inline-flex", className)}
      onMouseEnter={handleOpen}
      onMouseLeave={handleClose}
      onFocus={handleOpen}
      onBlur={handleClose}
    >
      {children}
      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <span
            role="tooltip"
            style={{ top: coords.top, left: coords.left }}
            className={cn(
              "pointer-events-none fixed z-50 whitespace-nowrap rounded-lg border border-ink/[0.12] bg-surface-elevated px-2.5 py-1 text-xs font-medium text-ink shadow-lg",
              transformClass,
            )}
          >
            {label}
          </span>,
          document.body,
        )}
    </div>
  );
}
