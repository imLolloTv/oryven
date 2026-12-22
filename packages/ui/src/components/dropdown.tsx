import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "../utils.ts";

export interface DropdownMenuProps {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: "left" | "right";
  side?: "top" | "bottom";
  className?: string;
}

const MENU_ITEM_SELECTOR =
  '[role="menuitem"]:not([disabled]), [role="menuitemradio"]:not([disabled])';

interface MenuPosition {
  top?: number;
  bottom?: number;
  left: number;
  maxHeight: number;
}

export function DropdownMenu({
  trigger,
  children,
  align = "left",
  side = "bottom",
  className,
}: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<MenuPosition | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerElRef = useRef<HTMLElement | null>(null);

  const updatePosition = useCallback(() => {
    const anchor = containerRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const menuWidth = menuRef.current?.offsetWidth ?? 224;
    const gap = 8;
    const margin = 8;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    const preferredLeft = align === "right" ? rect.right - menuWidth : rect.left;
    const left = Math.max(margin, Math.min(preferredLeft, viewportW - menuWidth - margin));

    const spaceBelow = viewportH - rect.bottom - gap - margin;
    const spaceAbove = rect.top - gap - margin;
    const shouldOpenUp =
      side === "top"
        ? spaceAbove >= 160 || spaceAbove > spaceBelow
        : spaceBelow < 220 && spaceAbove > spaceBelow;

    if (shouldOpenUp) {
      setCoords({
        bottom: viewportH - rect.top + gap,
        left,
        maxHeight: Math.max(120, Math.min(360, spaceAbove)),
      });
    } else {
      setCoords({
        top: rect.bottom + gap,
        left,
        maxHeight: Math.max(120, Math.min(360, spaceBelow)),
      });
    }
  }, [align, side]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    triggerElRef.current = document.activeElement as HTMLElement | null;
    const rafId = window.requestAnimationFrame(() => {
      updatePosition();
      const menu = menuRef.current;
      const items = menu ? Array.from(menu.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR)) : [];
      items[0]?.focus();
    });

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && !containerRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const handleScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (target && menuRef.current?.contains(target)) return;
      updatePosition();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerElRef.current?.focus();
        return;
      }
      const menu = menuRef.current;
      if (!menu) return;
      const focusables = Array.from(menu.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR));
      if (focusables.length === 0) return;
      const currentIdx = focusables.indexOf(document.activeElement as HTMLElement);
      if (event.key === "ArrowDown") {
        event.preventDefault();
        focusables[(currentIdx + 1) % focusables.length]?.focus();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        focusables[(currentIdx - 1 + focusables.length) % focusables.length]?.focus();
      } else if (event.key === "Home") {
        event.preventDefault();
        focusables[0]?.focus();
      } else if (event.key === "End") {
        event.preventDefault();
        focusables[focusables.length - 1]?.focus();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [open, updatePosition]);

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      {trigger({ open, toggle: () => setOpen((prev) => !prev) })}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && coords && (
              <m.div
                ref={menuRef}
                role="menu"
                initial={{ opacity: 0, scale: 0.93, y: coords.bottom !== undefined ? 8 : -8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94, y: coords.bottom !== undefined ? 6 : -6 }}
                transition={{ duration: 0.24, ease: [0.19, 1, 0.22, 1] }}
                style={{
                  position: "fixed",
                  top: coords.top,
                  bottom: coords.bottom,
                  left: coords.left,
                  maxHeight: coords.maxHeight,
                  maxWidth: "calc(100vw - 16px)",
                }}
                className="oryven-glass-panel z-[80] min-w-[208px] overflow-y-auto overscroll-contain rounded-xl p-1.5"
              >
                {children(() => {
                  setOpen(false);
                  triggerElRef.current?.focus();
                })}
              </m.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}

export interface DropdownItemProps {
  onClick?: () => void;
  icon?: ReactNode;
  children: ReactNode;
  danger?: boolean;
  className?: string;
}

export function DropdownItem({ onClick, icon, children, danger, className }: DropdownItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        "flex min-h-11 sm:min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
        danger
          ? "text-state-crimson-soft hover:bg-state-crimson/15 hover:text-ink"
          : "text-ink-subtle hover:bg-ink/[0.07] hover:text-ink",
        className,
      )}
    >
      {icon}
      <span>{children}</span>
    </button>
  );
}

export function DropdownSeparator() {
  return <hr className="my-1.5 border-0 border-t border-ink/[0.08]" />;
}
