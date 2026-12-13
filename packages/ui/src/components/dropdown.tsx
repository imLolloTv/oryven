import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "../utils.ts";

export interface DropdownMenuProps {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: "left" | "right";
  side?: "top" | "bottom";
  className?: string;
}

const MENU_ITEM_SELECTOR = '[role="menuitem"]:not([disabled])';

export function DropdownMenu({
  trigger,
  children,
  align = "left",
  side = "bottom",
  className,
}: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerElRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    triggerElRef.current = document.activeElement as HTMLElement | null;
    const menu = menuRef.current;
    const items = menu ? Array.from(menu.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR)) : [];
    items[0]?.focus();

    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerElRef.current?.focus();
        return;
      }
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
    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      {trigger({ open, toggle: () => setOpen((prev) => !prev) })}
      {open && (
        <div
          ref={menuRef}
          role="menu"
          className={cn(
            "animate-scale-in absolute z-50 min-w-[208px] rounded-xl border border-ink/[0.12] bg-surface p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.62)]",
            side === "top" ? "bottom-full mb-2" : "top-full mt-2",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          {children(() => {
            setOpen(false);
            triggerElRef.current?.focus();
          })}
        </div>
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
