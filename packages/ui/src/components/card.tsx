import type { HTMLAttributes } from "react";
import { cn } from "../utils.ts";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  elevated?: boolean;
  interactive?: boolean;
}

export function Card({ className, elevated = false, interactive = false, ...props }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-xl border border-ink/[0.08] transition-[border-color,background-color,box-shadow,transform] duration-200 ease-out",
        elevated
          ? "bg-surface shadow-[inset_0_1px_0_rgba(245,245,247,0.05),0_10px_28px_rgba(0,0,0,0.44)]"
          : "bg-surface",
        interactive &&
          "hover:-translate-y-0.5 hover:border-accent/35 hover:bg-surface-elevated hover:shadow-[0_12px_28px_rgba(0,0,0,0.48)]",
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1.5 p-5 pb-3", className)} {...props} />;
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3 className={cn("text-base font-semibold tracking-tight text-ink", className)} {...props} />
  );
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-sm text-ink-secondary", className)} {...props} />;
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-5 pt-0", className)} {...props} />;
}
