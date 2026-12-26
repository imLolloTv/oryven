import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "../utils.ts";

export interface ContextMenuAction {
  id: string;
  label: string;
  description?: string;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  separatorBefore?: boolean;
  onSelect: () => void;
}

export interface ContextMenuProps {
  children: ReactNode;
  items: readonly ContextMenuAction[];
  title?: string;
  cancelLabel?: string;
  disabled?: boolean;
  className?: string;
}

interface MenuState {
  mode: "desktop" | "sheet";
  x: number;
  y: number;
}

const LONG_PRESS_MS = 480;
const MOVE_THRESHOLD_PX = 10;

export function ContextMenu({
  children,
  items,
  title,
  cancelLabel = "Cancel",
  disabled = false,
  className,
}: ContextMenuProps) {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const longPressTimer = useRef<number | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const close = useCallback(() => setMenu(null), []);

  const clearLongPress = useCallback(() => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    touchStart.current = null;
  }, []);

  useEffect(() => {
    return () => clearLongPress();
  }, [clearLongPress]);

  useEffect(() => {
    if (!menu) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const container = menuRef.current;
    const itemSelector = '[role="menuitem"]:not([disabled]), button:not([disabled])';
    const initialFocusables = container
      ? Array.from(container.querySelectorAll<HTMLElement>(itemSelector))
      : [];
    initialFocusables[0]?.focus();

    const onPointerDown = (event: PointerEvent) => {
      if (menu.mode === "sheet") {
        // Sheet backdrop handles its own click-to-dismiss to prevent mobile ghost-click tap-through
        return;
      }
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (!container) return;
      const focusables = Array.from(container.querySelectorAll<HTMLElement>(itemSelector));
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
      } else if (event.key === "Tab" && menu.mode === "sheet") {
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey) {
          if (document.activeElement === first || !container.contains(document.activeElement)) {
            event.preventDefault();
            last?.focus();
          }
        } else if (document.activeElement === last || !container.contains(document.activeElement)) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    const onScroll = () => {
      if (menu.mode === "desktop") close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll, true);
      previouslyFocused?.focus();
    };
  }, [menu, close]);

  if (disabled || items.length === 0) {
    return <div className={className}>{children}</div>;
  }

  const handleContextMenu = (event: React.MouseEvent) => {
    event.preventDefault();
    const menuWidth = 232;
    const estimatedHeight = Math.min(items.length * 40 + 36, 360);
    const x = Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8));
    const y = Math.max(8, Math.min(event.clientY, window.innerHeight - estimatedHeight - 8));
    setMenu({ mode: "desktop", x, y });
  };

  const handleTouchStart = (event: React.TouchEvent) => {
    const touch = event.touches[0];
    if (!touch) return;
    touchStart.current = { x: touch.clientX, y: touch.clientY };
    longPressTimer.current = window.setTimeout(() => {
      window.getSelection()?.removeAllRanges();
      setMenu({ mode: "sheet", x: 0, y: 0 });
      window.requestAnimationFrame(() => {
        window.getSelection()?.removeAllRanges();
      });
      longPressTimer.current = null;
    }, LONG_PRESS_MS);
  };

  const handleTouchMove = (event: React.TouchEvent) => {
    if (!touchStart.current) return;
    const touch = event.touches[0];
    if (!touch) return;
    const dx = Math.abs(touch.clientX - touchStart.current.x);
    const dy = Math.abs(touch.clientY - touchStart.current.y);
    if (dx > MOVE_THRESHOLD_PX || dy > MOVE_THRESHOLD_PX) {
      clearLongPress();
    }
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Context menu wrapper captures right-click and long-press gestures
    <div
      className={cn(
        "select-none [-webkit-touch-callout:none] [-webkit-user-select:none]",
        className,
      )}
      style={{ WebkitUserSelect: "none", userSelect: "none", WebkitTouchCallout: "none" }}
      onContextMenu={handleContextMenu}
      onTouchStart={handleTouchStart}
      onTouchEnd={clearLongPress}
      onTouchCancel={clearLongPress}
      onTouchMove={handleTouchMove}
    >
      {children}

      {menu?.mode === "desktop" &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={title ?? "Context menu"}
            style={{ left: `${menu.x}px`, top: `${menu.y}px` }}
            className="animate-scale-in oryven-glass-panel fixed z-50 w-58 overflow-hidden rounded-xl p-1.5"
          >
            {title && (
              <div className="truncate border-b border-ink/[0.08] px-2.5 py-1.5 text-[11px] font-medium text-ink-secondary">
                {title}
              </div>
            )}
            <div className="pt-0.5">
              {items.map((item) => (
                <div key={item.id}>
                  {item.separatorBefore && <div className="my-1 h-px bg-ink/[0.08]" />}
                  <button
                    type="button"
                    role="menuitem"
                    disabled={item.disabled}
                    onClick={() => {
                      close();
                      item.onSelect();
                    }}
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-45",
                      item.danger
                        ? "text-state-crimson-soft hover:bg-state-crimson/15 hover:text-ink"
                        : "text-ink-subtle hover:bg-ink/[0.07] hover:text-ink",
                    )}
                  >
                    {item.icon && <span className="shrink-0 opacity-80">{item.icon}</span>}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{item.label}</span>
                      {item.description && (
                        <span className="block truncate text-[11px] font-normal text-ink-muted">
                          {item.description}
                        </span>
                      )}
                    </span>
                  </button>
                </div>
              ))}
            </div>
          </div>,
          document.body,
        )}

      {menu?.mode === "sheet" &&
        typeof document !== "undefined" &&
        createPortal(
          <dialog
            open
            aria-modal="true"
            aria-label={title ?? "Actions"}
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) {
                e.stopPropagation();
              }
            }}
            onTouchStart={(e) => {
              if (e.target === e.currentTarget) {
                e.stopPropagation();
              }
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                e.preventDefault();
                e.stopPropagation();
                close();
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                close();
              }
            }}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              paddingTop: "max(1rem, env(safe-area-inset-top, 1rem))",
              WebkitUserSelect: "none",
              userSelect: "none",
              WebkitTouchCallout: "none",
            }}
            className="fixed inset-0 z-50 m-0 flex h-full max-h-none w-full max-w-none select-none items-end justify-center border-0 bg-black/75 p-0 text-inherit backdrop-blur-[3px] [-webkit-touch-callout:none] [-webkit-user-select:none]"
          >
            <div
              ref={menuRef}
              role="menu"
              aria-label={title ?? "Actions"}
              style={{
                paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom, 0px))",
                WebkitUserSelect: "none",
                userSelect: "none",
                WebkitTouchCallout: "none",
              }}
              className="animate-sheet-up oryven-glass-panel max-h-[85dvh] w-full max-w-lg select-none overflow-y-auto overscroll-contain rounded-t-[28px] border-b-0 px-3 pt-3 [-webkit-touch-callout:none] [-webkit-user-select:none]"
            >
              <div
                className="mx-auto mb-2.5 h-1 w-9 rounded-full bg-ink/[0.18]"
                aria-hidden="true"
              />
              {title && (
                <div className="truncate border-b border-ink/[0.08] px-3 py-2.5 text-xs font-semibold text-ink-secondary">
                  {title}
                </div>
              )}
              <div className="space-y-0.5 py-1">
                {items.map((item) => (
                  <div key={item.id}>
                    {item.separatorBefore && <div className="my-1 h-px bg-ink/[0.08]" />}
                    <button
                      type="button"
                      role="menuitem"
                      disabled={item.disabled}
                      onClick={() => {
                        close();
                        item.onSelect();
                      }}
                      className={cn(
                        "flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3.5 py-3 text-left text-sm font-medium transition-colors disabled:opacity-45",
                        item.danger
                          ? "text-state-crimson-soft hover:bg-state-crimson/15"
                          : "text-ink hover:bg-ink/[0.07]",
                      )}
                    >
                      {item.icon && <span className="shrink-0 opacity-85">{item.icon}</span>}
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={close}
                className="mt-1 min-h-11 w-full cursor-pointer rounded-xl bg-ink/[0.07] py-2.5 text-center text-sm font-medium text-ink-subtle transition-colors hover:bg-ink/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {cancelLabel === "Cancel" &&
                typeof document !== "undefined" &&
                document.documentElement?.lang?.toLowerCase().startsWith("it")
                  ? "Annulla"
                  : cancelLabel}
              </button>
            </div>
          </dialog>,
          document.body,
        )}
    </div>
  );
}
