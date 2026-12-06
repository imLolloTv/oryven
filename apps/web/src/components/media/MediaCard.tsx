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
  mediaType?: "movie" | "tv_show";
  rating?: number | null;
  status?: LibraryStatus | null;
  inWatchlist?: boolean;
  isLocal?: boolean;
  progressPercent?: number | null;
  className?: string;
}

const statusDotColor: Record<LibraryStatus, string> = {
  planned: "bg-[#9c9caa]",
  in_progress: "bg-[#8c7ae6]",
  completed: "bg-[#4db6ac]",
  paused: "bg-[#d9a441]",
  dropped: "bg-[#d96b6b]",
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
  className,
}: MediaCardProps) {
  return (
    <Link
      to={to}
      className={cn(
        "group flex flex-col rounded-2xl transition-transform duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c7ae6]/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090d]",
        className,
      )}
    >
      <div className="relative overflow-hidden rounded-xl border border-white/[0.07] bg-[#12121a] shadow-[0_6px_20px_rgba(0,0,0,0.35)] transition-all duration-200 ease-out group-hover:-translate-y-0.5 group-hover:border-white/[0.16] group-hover:shadow-[0_12px_28px_rgba(0,0,0,0.5)]">
        <div className="transition-transform duration-300 ease-out group-hover:scale-[1.03]">
          <MediaPoster src={posterUrl} alt={title} mediaType={mediaType} />
        </div>

        {/* Subtle hover vignette */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20 opacity-70 transition-opacity duration-200 group-hover:opacity-90" />

        {/* Top-left subtle indicator */}
        <div className="absolute left-2 top-2 flex items-center gap-1.5">
          {mediaType === "tv_show" && (
            <span className="inline-flex items-center gap-1 rounded-md bg-[#09090d]/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#a5c6eb] backdrop-blur-md">
              <Tv className="h-2.5 w-2.5" />
              TV
            </span>
          )}
          {inWatchlist && (
            <span
              title="In Watchlist"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[#09090d]/80 text-[#c4b8f8] backdrop-blur-md"
            >
              <Bookmark className="h-3.5 w-3.5 fill-current" />
            </span>
          )}
          {isLocal && !inWatchlist && (
            <span
              title="In local catalog"
              className="inline-flex items-center gap-1 rounded-md bg-[#09090d]/80 px-1.5 py-0.5 text-[10px] font-medium text-[#8ad8d0] backdrop-blur-md"
            >
              <Check className="h-2.5 w-2.5" />
              Catalog
            </span>
          )}
        </div>

        {/* Bottom-right rating */}
        {rating !== null && rating !== undefined && (
          <div className="absolute bottom-2 right-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-[#09090d]/85 px-1.5 py-0.5 text-[11px] font-semibold text-[#f4f4f6] backdrop-blur-md">
              <Star className="h-3 w-3 fill-[#d9a441] text-[#d9a441]" />
              {rating.toFixed(1)}
            </span>
          </div>
        )}

        {/* Bottom progress bar if available */}
        {progressPercent !== null && progressPercent !== undefined && (
          <div className="absolute inset-x-2 bottom-2">
            <ProgressBar value={progressPercent} label={`${title} progress`} />
          </div>
        )}
      </div>

      {/* Clean caption below poster */}
      <div className="mt-2.5 space-y-0.5 px-0.5">
        <h3 className="line-clamp-1 text-sm font-medium text-[#f4f4f6] transition-colors group-hover:text-white">
          {title}
        </h3>
        <div className="flex items-center justify-between gap-2 text-xs text-[#9c9caa]">
          <span className="truncate">
            {subtitle ?? (mediaType === "tv_show" ? "TV Show" : "Movie")}
          </span>
          {status && (
            <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-[#b4b4c2]">
              <span className={cn("h-1.5 w-1.5 rounded-full", statusDotColor[status])} />
              {LIBRARY_STATUS_LABELS[status]}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
