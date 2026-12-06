import { OryvenApiError } from "@oryven/api-client";
import type { ActivityEntry, DiscoverItem, LibraryEntry, NextUpItem } from "@oryven/shared";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  PosterSkeleton,
  ProgressBar,
  Skeleton,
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
  Repeat,
  Search,
  Sparkles,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MediaCard } from "../components/media/MediaCard.tsx";
import { MediaPoster } from "../components/media/MediaPoster.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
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

function SectionHeading({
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
    <div className="flex items-end justify-between gap-4">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-[#f4f4f6] sm:text-xl">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-[#9c9caa]">{subtitle}</p>}
      </div>
      {actionTo && actionLabel && (
        <Link
          to={actionTo}
          className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#9c9caa] transition-colors hover:text-[#f4f4f6]"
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
  const navigate = useNavigate();
  const { notify } = useToast();

  const [quickQuery, setQuickQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [inProgressItems, setInProgressItems] = useState<LibraryEntry[]>([]);
  const [nextUpItems, setNextUpItems] = useState<NextUpItem[]>([]);
  const [loggingNextUpId, setLoggingNextUpId] = useState<string | null>(null);
  const [watchlistItems, setWatchlistItems] = useState<LibraryEntry[]>([]);
  const [recentWatches, setRecentWatches] = useState<ActivityEntry[]>([]);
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
    try {
      const [allLib, inProgressRes, nextUpRes, completedRes, watchlistRes, activityRes] =
        await Promise.all([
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
          apiClient.listActivities({ page: 1, pageSize: 6 }),
        ]);

      setInProgressItems(inProgressRes.items);
      setNextUpItems(nextUpRes.items);
      setWatchlistItems(watchlistRes.items);
      setRecentWatches(activityRes.items);
      setCounts({
        total: allLib.pagination.totalItems,
        completed: completedRes.pagination.totalItems,
        inProgress: inProgressRes.pagination.totalItems,
        watchlist: watchlistRes.pagination.totalItems,
      });
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
      }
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
  const isLibraryCompletelyEmpty = !loading && counts.total === 0 && recentWatches.length === 0;

  return (
    <div className="space-y-10">
      {/* Personal Header + Quick Search */}
      <header className="flex flex-col gap-5 border-b border-white/[0.06] pb-7 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1">
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-[#8c7ae6]">
            {getGreeting()}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-[#f4f4f6] sm:text-3xl">
            {displayName}
          </h1>
          <p className="text-sm text-[#9c9caa]">
            Pick up where you left off or discover something new to watch tonight.
          </p>
        </div>

        <form onSubmit={handleQuickSearch} className="flex w-full gap-2 md:max-w-sm">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b6b7a]" />
            <Input
              type="search"
              aria-label="Search movies and TV shows"
              value={quickQuery}
              onChange={(e) => setQuickQuery(e.target.value)}
              placeholder="Search movies & TV shows…"
              className="pl-10"
            />
          </div>
          <Button type="submit" variant="secondary">
            Search
          </Button>
        </form>
      </header>

      {/* First-time Personal Welcome Empty State */}
      {isLibraryCompletelyEmpty && (
        <EmptyState
          icon={<Film className="h-5 w-5 text-[#a898f2]" />}
          title="Start building your personal cinema shelf"
          description="Search for films you want to watch, organize your watchlist, and log every screening and rewatch."
          action={
            <div className="flex flex-wrap justify-center gap-2.5">
              <Link to="/discover">
                <Button>
                  <Compass className="h-4 w-4" />
                  Explore Discover
                </Button>
              </Link>
            </div>
          }
        />
      )}

      {/* Next Up Episodes (TV Continue Watching) */}
      {(loading || nextUpItems.length > 0) && (
        <section aria-label="Next Up Episodes" className="space-y-4">
          <SectionHeading
            title="Next Up"
            subtitle="Ready-to-watch next episodes from your TV series"
            actionTo="/library?type=tv_show&status=in_progress"
            actionLabel="TV in progress"
          />

          {loading ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {["nu1", "nu2", "nu3"].map((key) => (
                <Skeleton key={key} className="h-28 w-full rounded-2xl" />
              ))}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {nextUpItems.map((item) => {
                const episodeCode = formatEpisodeCode(
                  item.nextEpisode.seasonNumber,
                  item.nextEpisode.episodeNumber,
                );
                return (
                  <div
                    key={item.mediaItemId}
                    className="flex items-center gap-3.5 rounded-2xl border border-white/[0.07] bg-[#12121a] p-3.5"
                  >
                    <Link
                      to={`/tv/${item.mediaItemId}`}
                      className="w-14 shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c7ae6]/70"
                    >
                      <MediaPoster
                        src={item.posterUrl}
                        alt={item.title}
                        mediaType="tv_show"
                        size="compact"
                      />
                    </Link>

                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="space-y-0.5">
                        <Link
                          to={`/tv/${item.mediaItemId}`}
                          className="block truncate text-sm font-semibold text-[#f4f4f6] hover:text-white"
                        >
                          {item.title}
                        </Link>
                        <div className="flex items-center gap-1.5 text-xs text-[#9c9caa]">
                          <Badge variant="info">{episodeCode}</Badge>
                          <span className="truncate">{item.nextEpisode.name}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="flex-1">
                          <ProgressBar
                            value={item.completionPercentage}
                            label={`${item.title} progress`}
                          />
                        </div>
                        <span className="shrink-0 text-[11px] text-[#9c9caa]">
                          {item.watchedRegularEpisodes}/{item.totalRegularEpisodes}
                        </span>
                      </div>

                      <div className="flex items-center justify-end">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={loggingNextUpId === item.nextEpisode.id}
                          onClick={() => void handleQuickLogNextEpisode(item)}
                        >
                          <Check className="h-3.5 w-3.5" />
                          {loggingNextUpId === item.nextEpisode.id ? "Saving…" : "Mark watched"}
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
      {(loading || inProgressItems.length > 0) && (
        <section aria-label="Continue Watching" className="space-y-4">
          <SectionHeading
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
              {inProgressItems.map((entry) => {
                const media = entry.mediaItem;
                const year = formatReleaseYear(media?.releaseDate);
                const subtitle =
                  media?.mediaType === "tv_show" && entry.progress
                    ? `${entry.progress.watchedEpisodes}/${entry.progress.totalEpisodes} eps`
                    : [year, formatRuntime(media?.runtimeMinutes)].filter(Boolean).join(" · ") ||
                      "In Progress";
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
                    progressPercent={entry.progress?.completionPercentage ?? null}
                  />
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Recently Watched */}
      {!isLibraryCompletelyEmpty && (
        <section aria-label="Recently Watched" className="space-y-4">
          <SectionHeading
            title="Recently Watched"
            subtitle="Your latest logged viewings and rewatches"
            actionTo="/history"
            actionLabel="Full history"
          />

          {loading ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {["rw1", "rw2", "rw3"].map((key) => (
                <Skeleton key={key} className="h-24 w-full rounded-2xl" />
              ))}
            </div>
          ) : recentWatches.length === 0 ? (
            <EmptyState
              compact
              icon={<Clock className="h-5 w-5" />}
              title="No watches logged yet"
              description="Open any movie from your library or Discover to record your first screening."
              action={
                <Link to="/library">
                  <Button variant="secondary" size="sm">
                    Open Library
                  </Button>
                </Link>
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {recentWatches.map((entry) => (
                <Link
                  key={entry.id}
                  to={mediaDetailPath(entry.mediaItemId, entry.mediaItem?.mediaType)}
                  className="group flex items-center gap-3.5 rounded-2xl border border-white/[0.06] bg-[#12121a] p-3 transition-all duration-150 hover:border-white/[0.14] hover:bg-[#171722] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c7ae6]/70"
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
                      <h3 className="truncate text-sm font-medium text-[#f4f4f6] group-hover:text-white">
                        {entry.mediaItem?.title ?? "Title"}
                      </h3>
                      {entry.episode && (
                        <span className="inline-flex shrink-0 items-center rounded-md bg-[#6b9bd2]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#a5c6eb]">
                          {formatEpisodeCode(
                            entry.episode.seasonNumber,
                            entry.episode.episodeNumber,
                          )}
                        </span>
                      )}
                      {entry.isRewatch && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#8c7ae6]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#c4b8f8]">
                          <Repeat className="h-2.5 w-2.5" />
                          Rewatch
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#9c9caa]">{formatDisplayDate(entry.watchedAt)}</p>
                    {entry.notes && (
                      <p className="truncate text-xs text-[#6b6b7a]">{entry.notes}</p>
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
          <SectionHeading
            title="From Your Watchlist"
            subtitle="Planned titles waiting for movie night"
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
              description="Bookmark films from Discover to keep a curated queue of what to watch next."
              action={
                <Link to="/discover">
                  <Button variant="secondary" size="sm">
                    Browse Discover
                  </Button>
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
                    progressPercent={entry.progress?.completionPercentage ?? null}
                  />
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Your Library — compact, secondary to posters */}
      <section aria-label="Your Library" className="space-y-4">
        <SectionHeading title="Your Library" actionTo="/library" actionLabel="Open library" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            {
              label: "In Library",
              value: counts.total,
              to: "/library",
              icon: Library,
              tone: "text-[#c4b8f8]",
            },
            {
              label: "Completed",
              value: counts.completed,
              to: "/library?status=completed",
              icon: CheckCircle2,
              tone: "text-[#8ad8d0]",
            },
            {
              label: "In Progress",
              value: counts.inProgress,
              to: "/library?status=in_progress",
              icon: PlayCircle,
              tone: "text-[#a5c6eb]",
            },
            {
              label: "Watchlist",
              value: counts.watchlist,
              to: "/library?watchlist=true",
              icon: Bookmark,
              tone: "text-[#ebc778]",
            },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <Link
                key={stat.label}
                to={stat.to}
                className="group flex items-center justify-between rounded-2xl border border-white/[0.06] bg-[#12121a] px-4 py-3.5 transition-colors hover:border-white/[0.13] hover:bg-[#171722] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c7ae6]/70"
              >
                <div>
                  <div className="text-xs text-[#9c9caa]">{stat.label}</div>
                  <div className="mt-0.5 text-xl font-semibold tracking-tight text-[#f4f4f6]">
                    {loading ? "—" : stat.value}
                  </div>
                </div>
                <Icon className={`h-4 w-4 ${stat.tone} opacity-80 group-hover:opacity-100`} />
              </Link>
            );
          })}
        </div>
      </section>

      {/* Discover — Trending from TMDB when available */}
      <section aria-label="Discover" className="space-y-4">
        <SectionHeading
          title="Discover"
          subtitle="Trending films and series this week on TMDB"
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
            {trendingItems.map((item) => {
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
                <MediaCard
                  key={`${item.mediaType}-${item.tmdbId}`}
                  to={href}
                  title={item.title}
                  subtitle={year ?? (item.mediaType === "tv_show" ? "TV Show" : "Movie")}
                  posterUrl={item.posterUrl}
                  mediaType={item.mediaType}
                  rating={item.voteAverage}
                  isLocal={Boolean(item.localMediaItemId)}
                />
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
              <Link to="/discover">
                <Button variant="secondary" size="sm">
                  <Compass className="h-4 w-4" />
                  Open Discover
                </Button>
              </Link>
            }
          />
        )}
      </section>
    </div>
  );
}
