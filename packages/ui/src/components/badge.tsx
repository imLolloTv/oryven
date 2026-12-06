import { type VariantProps, cva } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "../utils.ts";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium tracking-wide transition-colors",
  {
    variants: {
      variant: {
        accent: "border-[#8c7ae6]/25 bg-[#8c7ae6]/12 text-[#c4b8f8]",
        violet: "border-[#8c7ae6]/25 bg-[#8c7ae6]/12 text-[#c4b8f8]",
        success: "border-[#4db6ac]/25 bg-[#4db6ac]/12 text-[#8ad8d0]",
        warning: "border-[#d9a441]/25 bg-[#d9a441]/12 text-[#ebc778]",
        danger: "border-[#d96b6b]/25 bg-[#d96b6b]/12 text-[#eba1a1]",
        info: "border-[#6b9bd2]/25 bg-[#6b9bd2]/12 text-[#a5c6eb]",
        neutral: "border-white/[0.08] bg-white/[0.04] text-[#b4b4c2]",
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
