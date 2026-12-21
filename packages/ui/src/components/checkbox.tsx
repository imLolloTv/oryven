import type { InputHTMLAttributes } from "react";
import { cn } from "../utils.ts";

export interface CheckboxProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  size?: "sm" | "md";
  indeterminate?: boolean;
}

/**
 * Custom accessible checkbox aligned with the Oryven dark/accent design system.
 * Uses a visually hidden native `<input type="checkbox">` so keyboard navigation,
 * form submission, `<label>` association, and screen readers work natively.
 */
export function Checkbox({
  className,
  size = "md",
  checked,
  indeterminate = false,
  disabled,
  ...props
}: CheckboxProps) {
  const isChecked = Boolean(checked);
  const boxSize = size === "sm" ? "h-4 w-4 rounded-[5px]" : "h-[18px] w-[18px] rounded-[6px]";
  const iconSize = size === "sm" ? "h-2.5 w-2.5" : "h-3 w-3";

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center align-middle",
        disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
        className,
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        ref={(el) => {
          if (el) el.indeterminate = indeterminate;
        }}
        className="peer sr-only"
        {...props}
      />
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex items-center justify-center border transition-[background-color,border-color,box-shadow,transform] duration-150",
          boxSize,
          "peer-focus-visible:ring-2 peer-focus-visible:ring-accent/40 peer-focus-visible:ring-offset-1 peer-focus-visible:ring-offset-canvas",
          isChecked || indeterminate
            ? "border-accent-solid bg-accent-solid text-accent-ink shadow-[0_1px_6px_rgba(229,160,13,0.28)]"
            : "border-ink/[0.22] bg-canvas-subtle text-transparent hover:border-ink/[0.38] peer-hover:border-ink/[0.38]",
        )}
      >
        {indeterminate ? (
          <svg
            aria-hidden="true"
            viewBox="0 0 12 12"
            fill="none"
            className={cn(iconSize, "stroke-current")}
            strokeWidth="2.2"
            strokeLinecap="round"
          >
            <line x1="2.5" y1="6" x2="9.5" y2="6" />
          </svg>
        ) : (
          <svg
            aria-hidden="true"
            viewBox="0 0 12 12"
            fill="none"
            className={cn(
              iconSize,
              "stroke-current transition-transform duration-150",
              isChecked ? "scale-100 opacity-100" : "scale-75 opacity-0",
            )}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="2.2 6.4 4.8 9 9.8 3.2" />
          </svg>
        )}
      </span>
    </span>
  );
}
