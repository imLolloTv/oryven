import { cn } from "@oryven/ui";
import { Film, Tv } from "lucide-react";
import { useState } from "react";

export interface MediaPosterProps {
  src?: string | null;
  alt: string;
  mediaType?: "movie" | "tv_show";
  size?: "compact" | "default" | "large";
  className?: string;
}

export function MediaPoster({
  src,
  alt,
  mediaType = "movie",
  size = "default",
  className,
}: MediaPosterProps) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const Icon = mediaType === "tv_show" ? Tv : Film;

  if (!src || failed) {
    return (
      <div
        className={cn(
          "relative flex aspect-[2/3] w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border border-ink/[0.08] bg-canvas-subtle p-3 text-center select-none",
          className,
        )}
      >
        <Icon
          className={cn(
            "text-ink-muted",
            size === "compact" ? "h-5 w-5" : size === "large" ? "h-9 w-9" : "h-7 w-7",
          )}
        />
        {size !== "compact" && (
          <span className="line-clamp-2 text-[11px] font-medium leading-snug text-ink-secondary">
            {alt}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-surface",
        className,
      )}
    >
      {!loaded && <div aria-hidden="true" className="skeleton-shimmer absolute inset-0" />}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={cn(
          "h-full w-full object-cover transition-opacity duration-200",
          loaded ? "opacity-100" : "opacity-0",
        )}
      />
    </div>
  );
}
