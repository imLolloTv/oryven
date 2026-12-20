import type { InputHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cn } from "../utils.ts";

export { Select, type SelectProps } from "./select.tsx";

const fieldBase =
  "w-full min-h-11 sm:min-h-10 rounded-lg border border-ink/[0.11] bg-canvas-subtle px-3.5 py-2 text-base sm:text-sm text-ink placeholder:text-ink-muted transition-[border-color,background-color,box-shadow] duration-150 hover:border-ink/[0.22] focus:border-accent/80 focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:cursor-not-allowed disabled:opacity-50";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export function Input({ className, hasError, ...props }: InputProps) {
  return (
    <input
      aria-invalid={hasError || undefined}
      className={cn(
        fieldBase,
        hasError &&
          "border-state-crimson/65 focus:border-state-crimson focus:ring-state-crimson/25",
        className,
      )}
      {...props}
    />
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export function Textarea({ className, hasError, ...props }: TextareaProps) {
  return (
    <textarea
      aria-invalid={hasError || undefined}
      className={cn(
        fieldBase,
        "min-h-[88px] resize-y leading-relaxed",
        hasError &&
          "border-state-crimson/65 focus:border-state-crimson focus:ring-state-crimson/25",
        className,
      )}
      {...props}
    />
  );
}
