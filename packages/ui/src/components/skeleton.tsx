import type { HTMLAttributes } from "react";
import { cn } from "../utils.ts";

export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn("skeleton-shimmer rounded-xl bg-white/[0.04]", className)}
      {...props}
    />
  );
}

export function PosterSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("space-y-2.5", className)} aria-hidden="true">
      <Skeleton className="aspect-[2/3] w-full rounded-xl" />
      <Skeleton className="h-4 w-4/5 rounded-md" />
      <Skeleton className="h-3 w-2/5 rounded-md" />
    </div>
  );
}
