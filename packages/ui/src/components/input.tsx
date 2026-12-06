import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cn } from "../utils.ts";

const fieldBase =
  "w-full rounded-xl border border-white/[0.09] bg-[#0c0c12] px-3.5 py-2.5 text-sm text-[#f4f4f6] placeholder:text-[#6b6b7a] transition-colors duration-150 hover:border-white/[0.15] focus:border-[#8c7ae6]/70 focus:outline-none focus:ring-2 focus:ring-[#8c7ae6]/25 disabled:cursor-not-allowed disabled:opacity-50";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export function Input({ className, hasError, ...props }: InputProps) {
  return (
    <input
      className={cn(
        fieldBase,
        hasError && "border-[#d96b6b]/60 focus:border-[#d96b6b] focus:ring-[#d96b6b]/25",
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
      className={cn(
        fieldBase,
        "min-h-[88px] resize-y leading-relaxed",
        hasError && "border-[#d96b6b]/60 focus:border-[#d96b6b] focus:ring-[#d96b6b]/25",
        className,
      )}
      {...props}
    />
  );
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
}

export function Select({ className, hasError, ...props }: SelectProps) {
  return (
    <select
      className={cn(
        fieldBase,
        "cursor-pointer appearance-none pr-9",
        hasError && "border-[#d96b6b]/60 focus:border-[#d96b6b] focus:ring-[#d96b6b]/25",
        className,
      )}
      {...props}
    />
  );
}
