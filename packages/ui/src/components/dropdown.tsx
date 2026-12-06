import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "../utils.ts";

export interface DropdownMenuProps {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: "left" | "right";
  side?: "top" | "bottom";
  className?: string;
}

export function DropdownMenu({
  trigger,
  children,
  align = "left",
  side = "bottom",
  className,
}: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      {trigger({ open, toggle: () => setOpen((prev) => !prev) })}
      {open && (
        <div
          role="menu"
          className={cn(
            "oryven-glass animate-scale-in absolute z-50 min-w-[200px] rounded-xl p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.55)]",
            side === "top" ? "bottom-full mb-2" : "top-full mt-2",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          {children(() => setOpen(false))}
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
        "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c7ae6]/70",
        danger
          ? "text-[#eba1a1] hover:bg-[#d96b6b]/15 hover:text-white"
          : "text-[#d4d4dc] hover:bg-white/[0.07] hover:text-white",
        className,
      )}
    >
      {icon}
      <span>{children}</span>
    </button>
  );
}

export function DropdownSeparator() {
  return <hr className="my-1.5 border-0 border-t border-white/[0.07]" />;
}
