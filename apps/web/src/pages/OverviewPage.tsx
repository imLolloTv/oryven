import { OryvenApiError } from "@oryven/api-client";
import {
  type ActivityEntry,
  type DiscoverItem,
  type LibraryEntry,
  type NextUpItem,
  type StatisticsOverviewResponse,
  isDateInFuture,
} from "@oryven/shared";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  PosterSkeleton,
  ProgressBar,
  Skeleton,
  buttonVariants,
  useToast,
} from "@oryven/ui";
import {
  ArrowRight,
  Bookmark,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Film,
  Library,
  PlayCircle,
  Plus,
  Repeat,
  Search,
  Sparkles,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ActivityHeatmapCard } from "../components/home/ActivityHeatmapCard.tsx";
import { MediaCard } from "../components/media/MediaCard.tsx";
import { MediaPoster } from "../components/media/MediaPoster.tsx";
import { QuickAddModal } from "../components/media/QuickAddModal.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";
import {
  formatDisplayDate,
  formatEpisodeCode,
  formatReleaseYear,
  formatRuntime,
  mediaDetailPath,
  normalizeDisplayMediaType,
} from "../lib/media.ts";

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function ProgrammeSectionHeader({
  title,
  subtitle,
  actionTo,
  actionLabel,
}: {
  title: string;
  subtitle?: string;
  actionTo?: string;
  actionLabel?: string;
}) {
  return (
    <div className="flex items-end justify-between gap-4 border-b border-ink/[0.08] pb-3">
      <div>
        <h2 className="text-base font-semibold tracking-tight text-ink sm:text-lg">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-ink-secondary">{subtitle}</p>}
      </div>
      {actionTo && actionLabel && (
        <Link
          to={actionTo}
          className="inline-flex min-h-9 shrink-0 items-center gap-1 text-xs font-medium text-ink transition-colors hover:text-accent-hover"
        >
          <span>{actionLabel}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      )}
    </div>
  );
}

export function OverviewPage() {
  const { user, markSessionExpired } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const { notify } = useToast();

  const [quickQuery, setQuickQuery] = useState("");
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [homeError, setHomeError] = useState<string | null>(null);
  const [inProgressItems, setInProgressItems] = useState<LibraryEntry[]>([]);
  const [nextUpItems, setNextUpItems] = useState<NextUpItem[]>([]);
  const [upcomingNextUp, setUpcomingNextUp] = useState<NextUpItem[]>([]);
  const [loggingNextUpId, setLoggingNextUpId] = useState<string | null>(null);
  const [watchlistItems, setWatchlistItems] = useState<LibraryEntry[]>([]);
  const [recentWatches, setRecentWatches] = useState<ActivityEntry[]>([]);
  const [allActivities, setAllActivities] = useState<ActivityEntry[]>([]);
  const [yearStats, setYearStats] = useState<StatisticsOverviewResponse | null>(null);
  const [trendingItems, setTrendingItems] = useState<DiscoverItem[]>([]);
  const [trendingLoading, setTrendingLoading] = useState(true);
  const [counts, setCounts] = useState({
    total: 0,
    completed: 0,
    inProgress: 0,
    watchlist: 0,
  });

  const loadHome = useCallback(async () => {
    setLoading(true);
    setHomeError(null);
    try {
      const [
        allLib,
        inProgressRes,
        nextUpRes,
        completedRes,
        watchlistRes,
        activityRes,
        statsRes,
      ] = await Promise.all([
        apiClient.listLibrary({ page: 1, pageSize: 1 }),
        apiClient.listLibrary({
          page: 1,
          pageSize: 6,
          status: "in_progress",
          sort: "updated_desc",
        }),
        apiClient.getNextUp(),
        apiClient.listLibrary({ page: 1, pageSize: 1, status: "completed" }),
        apiClient.listLibrary({ page: 1, pageSize: 6, inWatchlist: true, sort: "updated_desc" }),
        apiClient.listActivities({ page: 1, pageSize: 100 }),
        apiClient.getStatistics({ range: "365d" }).catch(() => null),
      ]);

      setInProgressItems(inProgressRes.items);
      setNextUpItems(nextUpRes.items);
      setUpcomingNextUp(nextUpRes.upcoming ?? []);
      setWatchlistItems(watchlistRes.items.filter((item) => item.status !== "dropped"));
      setAllActivities(activityRes.items);
      setRecentWatches(activityRes.items.slice(0, 6));
      setYearStats(statsRes);
      setCounts({
        total: allLib.pagination.totalItems,
        completed: completedRes.pagination.totalItems,
        inProgress: inProgressRes.pagination.totalItems,
        watchlist: watchlistRes.pagination.totalItems,
      });
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setHomeError(err instanceof Error ? err.message : "Failed to load your dashboard.");
    } finally {
      setLoading(false);
    }
  }, [markSessionExpired]);

  const loadTrending = useCallback(async () => {
    setTrendingLoading(true);
    try {
      const res = await apiClient.getTrendingDiscover({ type: "all", page: 1 });
      setTrendingItems(res.items.slice(0, 10));
    } catch {
      setTrendingItems([]);
    } finally {
      setTrendingLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      void loadHome();
      void loadTrending();
    }
  }, [user, loadHome, loadTrending]);

  const handleQuickSearch = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = quickQuery.trim();
    if (!trimmed) {
      navigate("/discover");
      return;
    }
    navigate(`/discover?q=${encodeURIComponent(trimmed)}`);
  };

  const handleQuickLogNextEpisode = async (item: NextUpItem) => {
    setLoggingNextUpId(item.nextEpisode.id);
    try {
      await apiClient.logActivity({
        mediaItemId: item.mediaItemId,
        tvEpisodeId: item.nextEpisode.id,
      });
      notify(
        `Marked watched: ${item.title} ${formatEpisodeCode(
          item.nextEpisode.seasonNumber,
          item.nextEpisode.episodeNumber,
        )}`,
        "success",
      );
      await loadHome();
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      notify(err instanceof Error ? err.message : "Failed to log episode watch.", "error");
    } finally {
      setLoggingNextUpId(null);
    }
  };

  const displayName = user?.displayName ?? user?.username ?? "there";
  const isLibraryCompletelyEmpty =
    !loading && !homeError && counts.total === 0 && recentWatches.length === 0;

  return (
    <div className="space-y-9">
      {/* Programme Header + Quick Search */}
      <header className="flex flex-col gap-5 border-b border-ink/[0.09] pb-6 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {getGreeting()}, {displayName}
          </h1>
          <p className="text-sm text-ink-secondary">
            {t("app.tagline")} {t("home.subtitle")}
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 md:w-auto md:flex-nowrap">
          <form onSubmit={handleQuickSearch} className="flex flex-1 gap-2 md:w-72">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <Input
                type="search"
                aria-label={t("nav.searchAria")}
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                placeholder={t("nav.searchPlaceholder")}
                className="pl-10"
              />
            </div>
            <Button type="submit" variant="secondary">
              {t("common.search")}
            </Button>
          </form>
          <Button type="button" onClick={() => setQuickAddOpen(true)}>
            <Plus className="h-4 w-4" />
            {t("quickAdd.button")}
          </Button>
        </div>
      </header>

      {/* Error banner with retry */}
      {homeError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-state-crimson/35 bg-state-crimson/10 px-4 py-3 text-sm text-state-crimson-pale"
        >
          <span>{homeError}</span>
          <Button size="sm" variant="secondary" onClick={() => void loadHome()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {/* First-time Personal Welcome Empty State */}
      {isLibraryCompletelyEmpty && (
        <EmptyState
          icon={<Film className="h-5 w-5" />}
          title="Start building your personal cinema archive"
          description="Search for films and series to track, organize your watchlist, and log every screening and rewatch."
          action={
            <Link to="/discover" className={buttonVariants()}>
              <Compass className="h-4 w-4" />
              {t("home.exploreDiscover")}
            </Link>
          }
        />
      )}

      {/* Next Up Episodes — Signature Programme Queue */}
      {(loading || nextUpItems.length > 0) && (
        <section aria-label={t("home.nextUp")} className="space-y-4">
          <ProgrammeSectionHeader
            title={t("home.nextUp")}
            subtitle="Ready-to-watch episodes from your active series"
            actionTo="/library?type=tv_show&status=in_progress"
            actionLabel="All TV in progress"
          />

          {loading ? (
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {["nu1", "nu2", "nu3"].map((key) => (
                <Skeleton key={key} className="h-32 w-full rounded-xl" />
              ))}
            </div>
          ) : (
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {nextUpItems.map((item) => {
                const episodeCode = formatEpisodeCode(
                  item.nextEpisode.seasonNumber,
                  item.nextEpisode.episodeNumber,
                );
                return (
                  <div
                    key={item.mediaItemId}
                    className="flex items-start gap-3.5 rounded-xl border border-ink/[0.09] bg-surface p-3.5 transition-colors hover:border-ink/[0.16]"
                  >
                    <Link
                      to={`/tv/${item.mediaItemId}`}
                      className="w-16 shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
                    >
                      <MediaPoster
                        src={item.posterUrl}
                        alt={item.title}
                        mediaType="tv_show"
                        size="compact"
                      />
                    </Link>

                    <div className="min-w-0 flex-1 space-y-2.5">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="accent">{episodeCode}</Badge>
                          <span className="text-[11px] text-ink-secondary tabular-nums">
                            {item.watchedRegularEpisodes}/{item.totalRegularEpisodes}
                          </span>
                        </div>
                        <Link
                          to={`/tv/${item.mediaItemId}`}
                          className="block truncate text-sm font-semibold text-ink hover:text-accent-hover"
                        >
                          {item.title}
                        </Link>
                        <p className="truncate text-xs text-ink-secondary">
                          {item.nextEpisode.name}
                        </p>
                      </div>

                      <ProgressBar
                        value={item.completionPercentage}
                        label={`${item.title} progress`}
                      />

                      <div className="flex items-center justify-end pt-0.5">
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={loggingNextUpId === item.nextEpisode.id}
                          onClick={() => void handleQuickLogNextEpisode(item)}
                        >
                          <Check className="h-3.5 w-3.5" />
                          {loggingNextUpId === item.nextEpisode.id
                            ? t("home.logging")
                            : t("common.markWatched")}
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Continue Watching */}
      {(() => {
        const upcomingShowIds = new Set(upcomingNextUp.map((u) => u.mediaItemId));
        const continuableInProgress = inProgressItems.filter(
          (entry) =>
            entry.status !== "dropped" &&
            !upcomingShowIds.has(entry.mediaItemId) &&
            !isDateInFuture(entry.mediaItem?.releaseDate),
        );
        const upcomingTrackedMedia = [
          ...inProgressItems.filter((entry) => isDateInFuture(entry.mediaItem?.releaseDate)),
          ...watchlistItems.filter(
            (entry) =>
              entry.status !== "dropped" &&
              isDateInFuture(entry.mediaItem?.releaseDate) &&
              !inProgressItems.some((ip) => ip.mediaItemId === entry.mediaItemId),
          ),
        ];

        return (
          <>
            {(loading || continuableInProgress.length > 0) && (
              <section aria-label="Continue Watching" className="space-y-4">
                <ProgrammeSectionHeader
                  title="Continue Watching"
                  subtitle="Titles currently in progress in your library"
                  actionTo="/library?status=in_progress"
                  actionLabel="All in progress"
                />

                {loading ? (
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                    {["cw1", "cw2", "cw3", "cw4", "cw5", "cw6"].map((key) => (
                      <PosterSkeleton key={key} />
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                    {continuableInProgress.map((entry) => {
                      const media = entry.mediaItem;
                      const year = formatReleaseYear(media?.releaseDate);
                      const subtitle =
                        media?.mediaType === "tv_show" && entry.progress
                          ? `${entry.progress.watchedEpisodes}/${entry.progress.totalEpisodes} eps`
                          : [year, formatRuntime(media?.runtimeMinutes)]
                              .filter(Boolean)
                              .join(" · ") || "In Progress";
                      return (
                        <MediaCard
                          key={entry.id}
                          to={mediaDetailPath(entry.mediaItemId, media?.mediaType)}
                          title={media?.title ?? "Untitled"}
                          subtitle={subtitle}
                          posterUrl={media?.posterUrl}
                          mediaType={normalizeDisplayMediaType(media?.mediaType)}
                          rating={entry.rating}
                          status={entry.status}
                          inWatchlist={entry.inWatchlist}
                        />
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Upcoming Releases & Future Episodes (#70) */}
            {!loading && (upcomingNextUp.length > 0 || upcomingTrackedMedia.length > 0) && (
              <section aria-label="Upcoming" className="space-y-4">
                <ProgrammeSectionHeader
                  title="Upcoming"
                  subtitle="Future episodes and unreleased titles you are tracking"
                  actionTo="/calendar"
                  actionLabel="Release calendar"
                />

                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                  {upcomingNextUp.map((item) => (
                    <MediaCard
                      key={`upcoming-tv-${item.mediaItemId}`}
                      to={`/tv/${item.mediaItemId}`}
                      title={item.title}
                      subtitle={`${formatEpisodeCode(item.nextEpisode.seasonNumber, item.nextEpisode.episodeNumber)}${
                        item.nextEpisode.airDate
                          ? ` · ${formatDisplayDate(item.nextEpisode.airDate)}`
                          : ""
                      }`}
                      posterUrl={item.posterUrl}
                      mediaType="tv_show"
                    />
                  ))}
                  {upcomingTrackedMedia.map((entry) => {
                    const media = entry.mediaItem;
                    return (
                      <MediaCard
                        key={`upcoming-media-${entry.id}`}
                        to={mediaDetailPath(entry.mediaItemId, media?.mediaType)}
                        title={media?.title ?? "Untitled"}
                        subtitle={
                          media?.releaseDate
                            ? `Releases ${formatDisplayDate(media.releaseDate)}`
                            : "Upcoming"
                        }
                        posterUrl={media?.posterUrl}
                        mediaType={normalizeDisplayMediaType(media?.mediaType)}
                        status={entry.status}
                        inWatchlist={entry.inWatchlist}
                      />
                    );
                  })}
                </div>
              </section>
            )}
          </>
        );
      })()}

      {/* Recently Watched */}
      {!isLibraryCompletelyEmpty && (
        <section aria-label="Recently Watched" className="space-y-4">
          <ProgrammeSectionHeader
            title="Recently Watched"
            subtitle="Your latest logged viewings and rewatches"
            actionTo="/history"
            actionLabel="Full history"
          />

          {loading ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {["rw1", "rw2", "rw3"].map((key) => (
                <Skeleton key={key} className="h-24 w-full rounded-xl" />
              ))}
            </div>
          ) : recentWatches.length === 0 ? (
            <EmptyState
              compact
              icon={<Clock className="h-5 w-5" />}
              title="No watches logged yet"
              description="Open any movie or series from your library or Discover to record your first screening."
              action={
                <Link
                  to="/library"
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  Open Library
                </Link>
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {recentWatches.map((entry) => (
                <Link
                  key={entry.id}
                  to={mediaDetailPath(entry.mediaItemId, entry.mediaItem?.mediaType)}
                  className="group flex items-center gap-3.5 rounded-xl border border-ink/[0.08] bg-surface p-3 transition-colors duration-150 hover:border-ink/[0.16] hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
                >
                  <div className="w-12 shrink-0">
                    <MediaPoster
                      src={entry.mediaItem?.posterUrl}
                      alt={entry.mediaItem?.title ?? "Media poster"}
                      mediaType={normalizeDisplayMediaType(entry.mediaItem?.mediaType)}
                      size="compact"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate text-sm font-medium text-ink group-hover:text-accent-hover">
                        {entry.mediaItem?.title ?? "Title"}
                      </h3>
                      {entry.episode && (
                        <Badge variant="info">
                          {formatEpisodeCode(
                            entry.episode.seasonNumber,
                            entry.episode.episodeNumber,
                          )}
                        </Badge>
                      )}
                      {entry.isRewatch && (
                        <Badge variant="accent">
                          <Repeat className="h-2.5 w-2.5" />
                          {t("history.rewatch")}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-ink-secondary tabular-nums">
                      {formatDisplayDate(entry.watchedAt)}
                    </p>
                    {entry.notes && (
                      <p className="truncate text-xs text-ink-muted">{entry.notes}</p>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* From Your Watchlist */}
      {!isLibraryCompletelyEmpty && (
        <section aria-label="From Your Watchlist" className="space-y-4">
          <ProgrammeSectionHeader
            title="From Your Watchlist"
            subtitle="Planned titles waiting for screening"
            actionTo="/library?watchlist=true"
            actionLabel="All watchlist"
          />

          {loading ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {["wl1", "wl2", "wl3", "wl4", "wl5", "wl6"].map((key) => (
                <PosterSkeleton key={key} />
              ))}
            </div>
          ) : watchlistItems.length === 0 ? (
            <EmptyState
              compact
              icon={<Bookmark className="h-5 w-5" />}
              title="Your watchlist is empty"
              description="Bookmark films and series from Discover to keep a curated queue of what to watch next."
              action={
                <Link
                  to="/discover"
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  Browse Discover
                </Link>
              }
            />
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {watchlistItems.map((entry) => {
                const media = entry.mediaItem;
                const year = formatReleaseYear(media?.releaseDate);
                const runtime = formatRuntime(media?.runtimeMinutes);
                return (
                  <MediaCard
                    key={entry.id}
                    to={mediaDetailPath(entry.mediaItemId, media?.mediaType)}
                    title={media?.title ?? "Untitled"}
                    subtitle={[year, runtime].filter(Boolean).join(" · ") || "Watchlist"}
                    posterUrl={media?.posterUrl}
                    mediaType={normalizeDisplayMediaType(media?.mediaType)}
                    rating={entry.rating}
                    inWatchlist
                  />
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Archive Summary Strip */}
      <section aria-label="Archive Summary" className="space-y-4">
        <ProgrammeSectionHeader
          title="Your Archive"
          actionTo="/library"
          actionLabel="Open library"
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            {
              label: "In Library",
              value: counts.total,
              to: "/library",
              icon: Library,
              tone: "text-ink",
            },
            {
              label: "Completed",
              value: counts.completed,
              to: "/library?status=completed",
              icon: CheckCircle2,
              tone: "text-state-emerald",
            },
            {
              label: "In Progress",
              value: counts.inProgress,
              to: "/library?status=in_progress",
              icon: PlayCircle,
              tone: "text-state-sky",
            },
            {
              label: "Watchlist",
              value: counts.watchlist,
              to: "/library?watchlist=true",
              icon: Bookmark,
              tone: "text-ink",
            },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <Link
                key={stat.label}
                to={stat.to}
                className="group flex min-h-[72px] items-center justify-between rounded-xl border border-ink/[0.08] bg-surface px-4 py-3.5 transition-colors hover:border-ink/[0.16] hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <div>
                  <div className="text-xs text-ink-secondary">{stat.label}</div>
                  <div className="mt-0.5 text-xl font-semibold tracking-tight text-ink tabular-nums">
                    {loading ? "—" : stat.value.toLocaleString()}
                  </div>
                </div>
                <Icon className={`h-4 w-4 ${stat.tone} opacity-85 group-hover:opacity-100`} />
              </Link>
            );
          })}
        </div>
      </section>

      {/* Your Activity — 52-Week Heatmap & Streak */}
      {!isLibraryCompletelyEmpty && (
        <section aria-label={t("home.yourActivity")}>
          <ActivityHeatmapCard
            activities={allActivities}
            completedCount={counts.completed}
            serverStats={
              yearStats
                ? {
                    totalMinutes: yearStats.watchTime.totalMinutes,
                    currentStreakDays: yearStats.streaks.currentStreakDays,
                    longestStreakDays: yearStats.streaks.longestStreakDays,
                    activeDays: yearStats.streaks.activeDays,
                  }
                : null
            }
            loading={loading}
          />
        </section>
      )}

      {/* Discover — Trending from TMDB */}
      <section aria-label="Discover" className="space-y-4">
        <ProgrammeSectionHeader
          title="Trending on TMDB"
          subtitle="Notable films and series this week"
          actionTo="/discover"
          actionLabel="Explore all"
        />

        {trendingLoading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {["tr1", "tr2", "tr3", "tr4", "tr5"].map((key) => (
              <PosterSkeleton key={key} />
            ))}
          </div>
        ) : trendingItems.length > 0 ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {trendingItems.map((item, idx) => {
              const year = formatReleaseYear(item.releaseDate);
              const href =
                item.mediaType === "tv_show"
                  ? item.localMediaItemId
                    ? `/tv/${item.localMediaItemId}`
                    : `/tv/tmdb/${item.tmdbId}`
                  : item.localMediaItemId
                    ? `/movies/${item.localMediaItemId}`
                    : `/movies/tmdb/${item.tmdbId}`;
              return (
                <div key={`${item.mediaType}-${item.tmdbId}`} className="relative">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-2 right-2 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-canvas/85 text-[11px] font-bold text-ink ring-1 ring-ink/15 backdrop-blur-sm tabular-nums"
                  >
                    {idx + 1}
                  </span>
                  <MediaCard
                    to={href}
                    title={item.title}
                    subtitle={year ?? (item.mediaType === "tv_show" ? "TV Show" : "Movie")}
                    posterUrl={item.posterUrl}
                    mediaType={item.mediaType}
                    rating={item.voteAverage}
                    ratingSource="catalog"
                    isLocal={Boolean(item.localMediaItemId)}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            compact
            icon={<Sparkles className="h-5 w-5" />}
            title="Search the TMDB catalog"
            description="Find movies and TV shows by title or release year in Discover."
            action={
              <Link to="/discover" className={buttonVariants({ variant: "secondary", size: "sm" })}>
                <Compass className="h-4 w-4" />
                {t("home.exploreDiscover")}
              </Link>
            }
          />
        )}
      </section>

      <QuickAddModal
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        onAdded={() => void loadHome()}
      />
    </div>
  );
}
