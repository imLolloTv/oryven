import { cn } from "@oryven/ui";
import { Film, Tv } from "lucide-react";
import { useState } from "react";

export interface MediaPosterProps {
  src?: string | null;
  alt: string;
  mediaType?: "movie" | "tv_show";
  size?: "compact" | "default" | "large";
  priority?: boolean;
  className?: string;
}

function optimizeTmdbPosterUrl(
  rawUrl: string | null | undefined,
  size: "compact" | "default" | "large",
): string | null {
  if (!rawUrl) return null;
  if (!rawUrl.includes("image.tmdb.org/t/p/")) return rawUrl;
  if (size === "compact") {
    return rawUrl.replace(/\/t\/p\/(w500|w780|original)\//, "/t/p/w185/");
  }
  if (size === "default") {
    return rawUrl.replace(/\/t\/p\/(w500|w780|original)\//, "/t/p/w342/");
  }
  return rawUrl;
}

export function MediaPoster({
  src,
  alt,
  mediaType = "movie",
  size = "default",
  priority = false,
  className,
}: MediaPosterProps) {
  const optimizedSrc = optimizeTmdbPosterUrl(src, size);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const failed = Boolean(optimizedSrc && failedSrc === optimizedSrc);
  const loaded = priority || Boolean(optimizedSrc && loadedSrc === optimizedSrc);
  const Icon = mediaType === "tv_show" ? Tv : Film;

  if (!optimizedSrc || failed) {
    return (
      <div
        className={cn(
          "relative flex aspect-[2/3] w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border border-ink/[0.08] bg-canvas-subtle p-3 text-center select-none",
          className,
        )}
      >
        <Icon
          aria-hidden="true"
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
        src={optimizedSrc}
        alt={alt}
        width={size === "compact" ? 185 : size === "default" ? 342 : 500}
        height={size === "compact" ? 278 : size === "default" ? 513 : 750}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        decoding="async"
        onLoad={() => setLoadedSrc(optimizedSrc)}
        onError={() => setFailedSrc(optimizedSrc)}
        className={cn(
          "h-full w-full object-cover",
          !priority && "transition-opacity duration-200 ease-out",
          loaded ? "opacity-100" : "opacity-0",
        )}
      />
    </div>
  );
}
