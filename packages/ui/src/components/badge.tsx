import { type VariantProps, cva } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "../utils.ts";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium tracking-wide transition-colors tabular-nums",
  {
    variants: {
      variant: {
        accent: "border-accent/35 bg-accent/15 text-accent-hover",
        violet: "border-accent/35 bg-accent/15 text-accent-hover",
        success: "border-state-emerald/30 bg-state-emerald/12 text-state-emerald-soft",
        warning: "border-state-amber/30 bg-state-amber/12 text-state-amber-soft",
        danger: "border-state-crimson/30 bg-state-crimson/12 text-state-crimson-soft",
        info: "border-state-sky/30 bg-state-sky/12 text-state-sky-soft",
        neutral: "border-ink/[0.1] bg-ink/[0.05] text-ink-subtle",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  },
);

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
