import type { LibraryStatus } from "@oryven/shared";
import { ProgressBar, cn } from "@oryven/ui";
import { Bookmark, Check, Star, Tv } from "lucide-react";
import { Link } from "react-router-dom";
import { LIBRARY_STATUS_LABELS } from "../../lib/media.ts";
import { MediaPoster } from "./MediaPoster.tsx";

export interface MediaCardProps {
  to: string;
  title: string;
  subtitle?: string | null;
  posterUrl?: string | null;
  mediaType?: "movie" | "tv_show" | "anime";
  rating?: number | null;
  status?: LibraryStatus | null;
  inWatchlist?: boolean;
  isLocal?: boolean;
  progressPercent?: number | null;
  onClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
  className?: string;
}

const statusDotColor: Record<LibraryStatus, string> = {
  planned: "bg-ink-secondary",
  in_progress: "bg-accent",
  completed: "bg-state-emerald",
  paused: "bg-state-amber",
  dropped: "bg-state-crimson",
};

export function MediaCard({
  to,
  title,
  subtitle,
  posterUrl,
  mediaType = "movie",
  rating,
  status,
  inWatchlist,
  isLocal,
  progressPercent,
  onClick,
  className,
}: MediaCardProps) {
  return (
    <Link
      to={to}
      onClick={onClick}
      className={cn(
        "group flex flex-col rounded-xl transition-transform duration-200 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
        className,
      )}
    >
      <div className="relative overflow-hidden rounded-xl border border-ink/[0.09] bg-surface transition-all duration-200 ease-out group-hover:-translate-y-1 group-hover:border-accent/45 group-hover:shadow-[0_14px_32px_rgba(0,0,0,0.58),0_0_0_1px_rgba(59,130,246,0.2)]">
        <div className="transition-transform duration-300 ease-out group-hover:scale-[1.04]">
          <MediaPoster
            src={posterUrl}
            alt={title}
            mediaType={mediaType === "anime" ? "tv_show" : mediaType}
          />
        </div>

        {/* Edge-riding metadata indicators — poster stays untinted */}
        <div className="absolute top-2 left-2 flex items-center gap-1.5">
          {(mediaType === "tv_show" || mediaType === "anime") && (
            <span className="inline-flex items-center gap-1 rounded-md border border-ink/[0.12] bg-canvas/88 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-ink uppercase">
              <Tv className="h-2.5 w-2.5 text-ink" />
              {mediaType === "anime" ? "ANIME" : "TV"}
            </span>
          )}
          {inWatchlist && (
            <span
              title="In Watchlist"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-accent/45 bg-canvas/90 text-accent-hover"
            >
              <Bookmark className="h-3.5 w-3.5 fill-current" />
            </span>
          )}
          {isLocal && !inWatchlist && (
            <span
              title="In local catalog"
              className="inline-flex items-center gap-1 rounded-md border border-state-emerald/30 bg-canvas/88 px-1.5 py-0.5 text-[10px] font-medium text-state-emerald-soft"
            >
              <Check className="h-2.5 w-2.5" />
              Catalog
            </span>
          )}
        </div>

        {rating !== null && rating !== undefined && rating > 0 && (
          <div className="absolute right-2 bottom-2">
            <span className="inline-flex items-center gap-1 rounded-md border border-ink/[0.12] bg-canvas/90 px-1.5 py-0.5 text-[11px] font-semibold text-ink tabular-nums">
              <Star className="h-3 w-3 fill-state-amber text-state-amber" />
              {rating.toFixed(1)}
            </span>
          </div>
        )}

        {progressPercent !== null && progressPercent !== undefined && (
          <div className="absolute inset-x-2 bottom-2">
            <ProgressBar value={progressPercent} label={`${title} progress`} />
          </div>
        )}
      </div>

      <div className="mt-2.5 space-y-0.5 px-0.5">
        <h3 className="line-clamp-1 text-sm font-medium text-ink transition-colors group-hover:text-accent-hover">
          {title}
        </h3>
        <div className="flex items-center justify-between gap-2 text-xs text-ink-secondary tabular-nums">
          <span className="truncate">
            {subtitle ?? (mediaType === "tv_show" ? "TV Show" : "Movie")}
          </span>
          {status && (
            <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-ink-subtle">
              <span className={cn("h-1.5 w-1.5 rounded-full", statusDotColor[status])} />
              {LIBRARY_STATUS_LABELS[status]}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
