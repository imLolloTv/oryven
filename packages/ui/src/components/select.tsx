import {
  type ChangeEvent,
  Children,
  Fragment,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "../utils.ts";

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
}

interface ParsedOption {
  value: string;
  label: string;
  disabled: boolean;
  group?: string;
}

function extractText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return "";
}

function parseSelectChildren(children: ReactNode, groupLabel?: string): ParsedOption[] {
  const result: ParsedOption[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    if (child.type === Fragment) {
      const frag = child as ReactElement<{ children?: ReactNode }>;
      result.push(...parseSelectChildren(frag.props.children, groupLabel));
      return;
    }
    if (child.type === "optgroup") {
      const optgroup = child as ReactElement<{ label?: string; children?: ReactNode }>;
      result.push(...parseSelectChildren(optgroup.props.children, optgroup.props.label));
      return;
    }
    if (child.type === "option") {
      const option = child as ReactElement<{
        value?: string | number | readonly string[];
        disabled?: boolean;
        children?: ReactNode;
      }>;
      const label = extractText(option.props.children).trim();
      const rawValue = option.props.value;
      const value = rawValue !== undefined ? String(rawValue) : label;
      result.push({
        value,
        label: label || value,
        disabled: Boolean(option.props.disabled),
        group: groupLabel,
      });
    }
  });
  return result;
}

interface MenuCoords {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
}

export function Select({
  className,
  hasError,
  children,
  value,
  defaultValue,
  onChange,
  disabled,
  id,
  name,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
}: SelectProps) {
  const options = useMemo(() => parseSelectChildren(children), [children]);
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState<string>(() => {
    if (defaultValue !== undefined) return String(defaultValue);
    return options[0]?.value ?? "";
  });

  const currentValue = isControlled ? String(value) : internalValue;
  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === currentValue) ?? options[0],
    [options, currentValue],
  );

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [coords, setCoords] = useState<MenuCoords | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const gap = 6;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const width = Math.min(Math.max(rect.width, 168), viewportW - 16);
    const left = Math.max(8, Math.min(rect.left, viewportW - width - 8));
    const spaceBelow = viewportH - rect.bottom - gap - 12;
    const spaceAbove = rect.top - gap - 12;
    const openUpward = spaceBelow < 200 && spaceAbove > spaceBelow;

    if (openUpward) {
      setCoords({
        bottom: viewportH - rect.top + gap,
        left,
        width,
        maxHeight: Math.max(120, Math.min(280, spaceAbove)),
      });
    } else {
      setCoords({
        top: rect.bottom + gap,
        left,
        width,
        maxHeight: Math.max(120, Math.min(280, spaceBelow)),
      });
    }
  }, []);

  const closeMenu = useCallback((returnFocus = false) => {
    setOpen(false);
    setActiveIndex(-1);
    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const openMenu = useCallback(() => {
    if (disabled || options.length === 0) return;
    updatePosition();
    const selectedIdx = options.findIndex((o) => o.value === currentValue && !o.disabled);
    const firstEnabledIdx = options.findIndex((o) => !o.disabled);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : firstEnabledIdx);
    setOpen(true);
  }, [disabled, options, currentValue, updatePosition]);

  const commitValue = useCallback(
    (nextValue: string) => {
      if (!isControlled) {
        setInternalValue(nextValue);
      }
      if (onChange) {
        const syntheticEvent = {
          target: { value: nextValue, name: name ?? "" },
          currentTarget: { value: nextValue, name: name ?? "" },
        } as ChangeEvent<HTMLSelectElement>;
        onChange(syntheticEvent);
      }
      closeMenu(true);
    },
    [isControlled, onChange, name, closeMenu],
  );

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && !triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        closeMenu(false);
      }
    };

    const handleScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (target && menuRef.current?.contains(target)) return;
      closeMenu(false);
    };

    const handleResize = () => updatePosition();

    window.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleResize);
    };
  }, [open, closeMenu, updatePosition]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const optionEl = menuRef.current?.querySelector<HTMLElement>(
      `[data-option-index="${activeIndex}"]`,
    );
    optionEl?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex]);

  const moveActive = (delta: 1 | -1) => {
    if (options.length === 0) return;
    let idx = activeIndex;
    for (let step = 0; step < options.length; step++) {
      idx = (idx + delta + options.length) % options.length;
      if (!options[idx]?.disabled) {
        setActiveIndex(idx);
        return;
      }
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (!open) {
      if (
        event.key === "ArrowDown" ||
        event.key === "ArrowUp" ||
        event.key === "Enter" ||
        event.key === " "
      ) {
        event.preventDefault();
        openMenu();
      }
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
    } else if (event.key === "Tab") {
      closeMenu(false);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      moveActive(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveActive(-1);
    } else if (event.key === "Home") {
      event.preventDefault();
      const first = options.findIndex((o) => !o.disabled);
      if (first >= 0) setActiveIndex(first);
    } else if (event.key === "End") {
      event.preventDefault();
      for (let i = options.length - 1; i >= 0; i--) {
        if (!options[i]?.disabled) {
          setActiveIndex(i);
          break;
        }
      }
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const target = options[activeIndex];
      if (target && !target.disabled) {
        commitValue(target.value);
      }
    }
  };

  let lastGroup: string | undefined;

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        // biome-ignore lint/a11y/useSemanticElements: Custom accessible select-only combobox replacing native browser dropdown
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={
          open && activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined
        }
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-invalid={hasError || undefined}
        disabled={disabled}
        onClick={() => (open ? closeMenu(false) : openMenu())}
        onKeyDown={handleKeyDown}
        className={cn(
          "inline-flex w-full min-h-11 sm:min-h-10 cursor-pointer items-center justify-between gap-2 rounded-lg border border-ink/[0.11] bg-canvas-subtle px-3.5 py-2 text-left text-base sm:text-sm text-ink transition-[border-color,background-color,box-shadow] duration-150 hover:border-ink/[0.22] focus:border-accent/80 focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:cursor-not-allowed disabled:opacity-50",
          open && "border-accent/75 ring-2 ring-accent/22",
          hasError &&
            "border-state-crimson/65 focus:border-state-crimson focus:ring-state-crimson/25",
          className,
        )}
      >
        <span className="min-w-0 flex-1 truncate">{selectedOption?.label ?? ""}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          fill="none"
          className={cn(
            "h-4 w-4 shrink-0 text-ink-secondary transition-transform duration-200 ease-out",
            open && "rotate-180 text-accent-hover",
          )}
        >
          <path
            d="M4 6l4 4 4-4"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {name && <input type="hidden" name={name} value={currentValue} />}

      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            // biome-ignore lint/a11y/useSemanticElements: Custom listbox popover for select-only combobox
            role="listbox"
            tabIndex={-1}
            aria-label={ariaLabel}
            style={{
              position: "fixed",
              top: coords.top,
              bottom: coords.bottom,
              left: coords.left,
              width: coords.width,
              maxHeight: coords.maxHeight,
            }}
            className="animate-scale-in z-[80] overflow-y-auto overscroll-contain rounded-xl border border-ink/[0.14] bg-surface p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.72)]"
          >
            {options.map((opt, idx) => {
              const isSelected = opt.value === currentValue;
              const isActive = idx === activeIndex;
              const showGroupHeader = opt.group && opt.group !== lastGroup;
              if (opt.group) lastGroup = opt.group;

              return (
                <Fragment key={`${opt.group ?? ""}-${opt.value}-${idx}`}>
                  {showGroupHeader && (
                    <div className="px-3 pt-2 pb-1 text-[11px] font-medium text-ink-muted">
                      {opt.group}
                    </div>
                  )}
                  <button
                    id={`${listboxId}-option-${idx}`}
                    type="button"
                    tabIndex={-1}
                    // biome-ignore lint/a11y/useSemanticElements: Custom option item inside select listbox
                    role="option"
                    data-option-index={idx}
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    onMouseEnter={() => {
                      if (!opt.disabled) setActiveIndex(idx);
                    }}
                    onClick={() => {
                      if (!opt.disabled) commitValue(opt.value);
                    }}
                    className={cn(
                      "flex w-full min-h-11 sm:min-h-9 cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors duration-150",
                      isSelected
                        ? "bg-accent/16 font-medium text-accent-hover"
                        : isActive
                          ? "bg-ink/[0.07] text-ink"
                          : "text-ink-subtle hover:bg-ink/[0.07] hover:text-ink",
                      opt.disabled && "cursor-not-allowed opacity-45 hover:bg-transparent",
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">{opt.label}</span>
                    {isSelected && (
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 16 16"
                        fill="none"
                        className="h-4 w-4 shrink-0 text-accent-hover"
                      >
                        <path
                          d="M3.5 8.5l3 3 6-7"
                          stroke="currentColor"
                          strokeWidth="1.7"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </button>
                </Fragment>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
