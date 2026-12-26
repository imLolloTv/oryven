import type { LibraryStatus } from "@oryven/shared";
import { cn, ProgressBar } from "@oryven/ui";
import { Bookmark, Database, Star, Tv } from "lucide-react";
import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { MediaPoster } from "./MediaPoster.tsx";

export interface MediaCardProps {
  to: string;
  title: string;
  subtitle?: string | null;
  posterUrl?: string | null;
  mediaType?: "movie" | "tv_show" | "anime";
  rating?: number | null;
  ratingSource?: "personal" | "catalog";
  status?: LibraryStatus | null;
  inWatchlist?: boolean;
  isLocal?: boolean;
  progressPercent?: number | null;
  priority?: boolean;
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
  ratingSource,
  status,
  inWatchlist,
  isLocal,
  progressPercent,
  priority = false,
  onClick,
  className,
}: MediaCardProps) {
  const { t, formatNumber } = useI18n();
  const effectiveRatingSource = ratingSource ?? (status ? "personal" : "catalog");
  const normalizedRating =
    rating !== null && rating !== undefined && rating > 0
      ? rating > 10
        ? rating / 10
        : rating
      : null;
  const hasProgress = progressPercent !== null && progressPercent !== undefined;
  const fallbackSubtitle =
    mediaType === "tv_show"
      ? t("common.tvShow")
      : mediaType === "anime"
        ? "Anime"
        : t("common.movie");
  const statusLabel = status
    ? status === "planned"
      ? t("common.planned")
      : status === "in_progress"
        ? t("common.inProgress")
        : status === "completed"
          ? t("common.completed")
          : status === "paused"
            ? t("common.onHold")
            : t("common.dropped")
    : null;

  return (
    <Link
      to={to}
      onClick={onClick}
      className={cn(
        "group flex flex-col rounded-xl transition-transform duration-200 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
        className,
      )}
    >
      <div className="relative overflow-hidden rounded-xl border border-ink/[0.09] bg-surface transition-[transform,border-color,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-1 group-hover:border-accent/50 group-hover:shadow-[0_16px_36px_rgba(0,0,0,0.62)]">
        <div className="transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.035]">
          <MediaPoster
            src={posterUrl}
            alt={title}
            mediaType={mediaType === "anime" ? "tv_show" : mediaType}
            priority={priority}
          />
        </div>

        {/* Edge-riding metadata indicators — poster stays untinted */}
        <div className="absolute top-2 left-2 flex items-center gap-1.5">
          {(mediaType === "tv_show" || mediaType === "anime") && (
            <span className="inline-flex items-center gap-1 rounded-md border border-ink/[0.14] bg-canvas/88 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-ink uppercase">
              <Tv aria-hidden="true" className="h-2.5 w-2.5 text-ink" />
              {mediaType === "anime" ? "ANIME" : "TV"}
            </span>
          )}
          {inWatchlist && (
            <span
              role="img"
              title={t("common.watchlist")}
              aria-label={t("common.watchlist")}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-accent/45 bg-canvas/90 text-accent-hover"
            >
              <Bookmark aria-hidden="true" className="h-3.5 w-3.5 fill-current" />
            </span>
          )}
          {isLocal && !inWatchlist && !status && (
            <span
              title={t("detail.syncedInCatalogTitle")}
              className="inline-flex items-center gap-1 rounded-md border border-ink/[0.16] bg-canvas/88 px-1.5 py-0.5 text-[10px] font-medium text-ink-subtle"
            >
              <Database aria-hidden="true" className="h-2.5 w-2.5 text-ink-secondary" />
              {t("detail.catalogBadge")}
            </span>
          )}
        </div>

        {normalizedRating !== null && (
          <div className={cn("absolute right-2", hasProgress ? "bottom-6" : "bottom-2")}>
            <span
              title={
                effectiveRatingSource === "personal"
                  ? t("detail.yourPersonalRatingTitle")
                  : t("detail.catalogRatingTitle")
              }
              className={cn(
                "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold tabular-nums",
                effectiveRatingSource === "personal"
                  ? "border-accent/50 bg-canvas/90 text-ink"
                  : "border-ink/[0.14] bg-canvas/88 text-ink-subtle",
              )}
            >
              <Star
                aria-hidden="true"
                className={cn(
                  "h-3 w-3",
                  effectiveRatingSource === "personal"
                    ? "fill-state-amber text-state-amber"
                    : "fill-ink-secondary/70 text-ink-secondary",
                )}
              />
              {formatNumber(normalizedRating, {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              })}
            </span>
          </div>
        )}

        {hasProgress && (
          <div className="absolute inset-x-2 bottom-2">
            <ProgressBar value={progressPercent} label={t("detail.mediaProgressAria", { title })} />
          </div>
        )}
      </div>

      <div className="mt-2.5 space-y-0.5 px-0.5">
        <h3 className="line-clamp-1 text-sm font-medium text-ink transition-colors group-hover:text-accent-hover">
          {title}
        </h3>
        <div className="flex items-center justify-between gap-2 text-xs text-ink-secondary tabular-nums">
          <span className="truncate">{subtitle ?? fallbackSubtitle}</span>
          {status && statusLabel && (
            <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-ink-subtle">
              <span
                aria-hidden="true"
                className={cn("h-1.5 w-1.5 rounded-full", statusDotColor[status])}
              />
              {statusLabel}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
