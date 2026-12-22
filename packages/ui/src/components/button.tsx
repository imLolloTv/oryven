import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes, Ref } from "react";
import { cn } from "../utils.ts";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.975] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:pointer-events-none disabled:opacity-45 cursor-pointer select-none",
  {
    variants: {
      variant: {
        primary:
          "bg-accent-solid text-accent-ink font-semibold hover:bg-accent-hover hover:-translate-y-[0.5px] active:bg-accent-active active:translate-y-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_10px_rgba(229,160,13,0.24)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_4px_14px_rgba(229,160,13,0.3)]",
        secondary:
          "border border-ink/[0.11] bg-surface-elevated text-ink hover:bg-surface-hover hover:border-accent/40 shadow-[inset_0_1px_0_rgba(245,245,247,0.04)]",
        subtle: "bg-ink/[0.06] text-ink hover:bg-accent/15 hover:text-accent-hover",
        ghost: "text-ink-secondary hover:bg-ink/[0.06] hover:text-ink",
        danger:
          "border border-state-crimson/30 bg-state-crimson/12 text-state-crimson-soft hover:bg-state-crimson/20 hover:text-ink",
      },
      size: {
        sm: "min-h-11 px-3 text-xs rounded-lg sm:min-h-8",
        md: "min-h-11 px-4 text-sm sm:min-h-9",
        lg: "min-h-11 px-5 text-sm",
        icon: "h-11 w-11 p-0 sm:h-9 sm:w-9",
        "icon-sm": "h-11 w-11 p-0 rounded-lg sm:h-8 sm:w-8",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  ref?: Ref<HTMLButtonElement>;
}

export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return (
    <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
  );
}
