import { type VariantProps, cva } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "../utils.ts";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-xl text-sm font-medium transition-all duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c7ae6]/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090d] disabled:pointer-events-none disabled:opacity-45 cursor-pointer select-none",
  {
    variants: {
      variant: {
        primary:
          "bg-[#8c7ae6] text-[#09090d] font-semibold hover:bg-[#9d8df1] active:bg-[#7a68d6] shadow-[0_1px_2px_rgba(0,0,0,0.4)]",
        secondary:
          "border border-white/[0.09] bg-[#181822] text-[#f4f4f6] hover:bg-[#222230] hover:border-white/[0.15]",
        subtle: "bg-white/[0.05] text-[#f4f4f6] hover:bg-white/[0.1]",
        ghost: "text-[#9c9caa] hover:bg-white/[0.06] hover:text-[#f4f4f6]",
        danger:
          "border border-[#d96b6b]/25 bg-[#d96b6b]/12 text-[#f0a3a3] hover:bg-[#d96b6b]/20 hover:text-white",
      },
      size: {
        sm: "h-8 px-3 text-xs rounded-lg",
        md: "h-9 px-4 text-sm",
        lg: "h-11 px-5 text-sm",
        icon: "h-9 w-9 p-0",
        "icon-sm": "h-8 w-8 p-0 rounded-lg",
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
    VariantProps<typeof buttonVariants> {}

export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return (
    <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
  );
}
