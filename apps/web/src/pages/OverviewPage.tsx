import { OryvenApiError } from "@oryven/api-client";
import {
  type ActivityEntry,
  type DiscoverItem,
  isDateInFuture,
  type LibraryEntry,
  type NextUpItem,
  type PlaybackProgressEntry,
  type StatisticsOverviewResponse,
} from "@oryven/shared";
import {
  AnimatedNumber,
  Badge,
  Button,
  buttonVariants,
  ContextMenu,
  type ContextMenuAction,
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
  Copy,
  ExternalLink,
  Film,
  Library,
  MonitorPlay,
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
import { formatPlaybackTimestamp } from "../components/media/PlaybackProgressControl.tsx";
import { QuickAddModal } from "../components/media/QuickAddModal.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";
import {
  extractActivitySource,
  formatDisplayDate,
  formatDisplayDateTime,
  formatEpisodeCode,
  formatReleaseYear,
  formatRuntime,
  mediaDetailPath,
  normalizeDisplayMediaType,
} from "../lib/media.ts";
import { type RealtimeBatch, useRealtimeRefresh } from "../realtime/RealtimeContext.tsx";

function getGreetingKey():
  | "home.greetingMorning"
  | "home.greetingAfternoon"
  | "home.greetingEvening" {
  const hour = new Date().getHours();
  if (hour < 12) return "home.greetingMorning";
  if (hour < 18) return "home.greetingAfternoon";
  return "home.greetingEvening";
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
      <div className="min-w-0">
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
  const [playbackProgressItems, setPlaybackProgressItems] = useState<PlaybackProgressEntry[]>([]);
  const [yearStats, setYearStats] = useState<StatisticsOverviewResponse | null>(null);
  const [trendingItems, setTrendingItems] = useState<DiscoverItem[]>([]);
  const [trendingLoading, setTrendingLoading] = useState(true);
  const [counts, setCounts] = useState({
    total: 0,
    completed: 0,
    inProgress: 0,
    watchlist: 0,
  });

  const loadHome = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
      }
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
          progressRes,
        ] = await Promise.all([
          apiClient.listLibrary({ page: 1, pageSize: 1 }),
          apiClient.listLibrary({
            page: 1,
            pageSize: 24,
            status: "in_progress",
            sort: "updated_desc",
          }),
          apiClient.getNextUp(),
          apiClient.listLibrary({ page: 1, pageSize: 1, status: "completed" }),
          apiClient.listLibrary({ page: 1, pageSize: 6, inWatchlist: true, sort: "updated_desc" }),
          apiClient.listActivities({ page: 1, pageSize: 12 }),
          apiClient.getStatistics({ range: "365d" }).catch(() => null),
          apiClient.listPlaybackProgress().catch(() => ({ items: [] })),
        ]);

        setInProgressItems(inProgressRes.items);
        setNextUpItems(nextUpRes.items);
        setUpcomingNextUp(nextUpRes.upcoming ?? []);
        setWatchlistItems(watchlistRes.items.filter((item) => item.status !== "dropped"));
        setAllActivities(activityRes.items);
        setRecentWatches(activityRes.items.slice(0, 6));
        setYearStats(statsRes);
        setPlaybackProgressItems(progressRes.items);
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
        setHomeError(err instanceof Error ? err.message : t("home.dashboardLoadFailed"));
      } finally {
        setLoading(false);
      }
    },
    [markSessionExpired, t],
  );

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

  const refreshHomeTargeted = useCallback(
    async (batch: RealtimeBatch) => {
      if (batch.resyncRequired) {
        await loadHome(true);
        return;
      }

      const hasActivity = batch.resources.has("activity");
      const hasLibrary = batch.resources.has("library");
      const hasUpcoming = batch.resources.has("upcoming");
      const hasStatistics = batch.resources.has("statistics");
      const hasPlayback = batch.resources.has("playback");

      const tasks: Array<Promise<void>> = [];

      if (hasPlayback && !hasActivity && !hasLibrary && !hasStatistics) {
        tasks.push(
          apiClient
            .listPlaybackProgress()
            .then((res) => setPlaybackProgressItems(res.items))
            .catch(() => {}),
          apiClient
            .getNextUp()
            .then((res) => {
              setNextUpItems(res.items);
              setUpcomingNextUp(res.upcoming ?? []);
            })
            .catch(() => {}),
        );
      } else {
        if (hasUpcoming || hasActivity || hasLibrary) {
          tasks.push(
            apiClient
              .getNextUp()
              .then((res) => {
                setNextUpItems(res.items);
                setUpcomingNextUp(res.upcoming ?? []);
              })
              .catch(() => {}),
          );
        }
        if (hasLibrary || hasActivity) {
          tasks.push(
            Promise.all([
              apiClient.listLibrary({ page: 1, pageSize: 1 }),
              apiClient.listLibrary({
                page: 1,
                pageSize: 24,
                status: "in_progress",
                sort: "updated_desc",
              }),
              apiClient.listLibrary({ page: 1, pageSize: 1, status: "completed" }),
              apiClient.listLibrary({
                page: 1,
                pageSize: 6,
                inWatchlist: true,
                sort: "updated_desc",
              }),
            ])
              .then(([allLib, inProgressRes, completedRes, watchlistRes]) => {
                setInProgressItems(inProgressRes.items);
                setWatchlistItems(watchlistRes.items.filter((item) => item.status !== "dropped"));
                setCounts({
                  total: allLib.pagination.totalItems,
                  completed: completedRes.pagination.totalItems,
                  inProgress: inProgressRes.pagination.totalItems,
                  watchlist: watchlistRes.pagination.totalItems,
                });
              })
              .catch(() => {}),
          );
        }
        if (hasActivity) {
          tasks.push(
            apiClient
              .listActivities({ page: 1, pageSize: 12 })
              .then((res) => {
                setAllActivities(res.items);
                setRecentWatches(res.items.slice(0, 6));
              })
              .catch(() => {}),
          );
        }
        if (hasStatistics || hasActivity) {
          tasks.push(
            apiClient
              .getStatistics({ range: "365d" })
              .then((res) => setYearStats(res))
              .catch(() => {}),
          );
        }
        if (hasPlayback || hasActivity) {
          tasks.push(
            apiClient
              .listPlaybackProgress()
              .then((res) => setPlaybackProgressItems(res.items))
              .catch(() => {}),
          );
        }
      }

      await Promise.all(tasks);
    },
    [loadHome],
  );

  useRealtimeRefresh(
    ["activity", "library", "upcoming", "statistics", "playback"],
    refreshHomeTargeted,
    Boolean(user),
  );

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
        t("home.loggedToast", {
          title: item.title,
          season: String(item.nextEpisode.seasonNumber).padStart(2, "0"),
          episode: String(item.nextEpisode.episodeNumber).padStart(2, "0"),
        }),
        "success",
      );
      await loadHome();
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      notify(err instanceof Error ? err.message : t("detail.logEpisodeFailed"), "error");
    } finally {
      setLoggingNextUpId(null);
    }
  };

  const displayName = user?.displayName ?? user?.username ?? "there";
  const isLibraryCompletelyEmpty =
    !loading && !homeError && counts.total === 0 && recentWatches.length === 0;

  const buildCardContextActions = (
    href: string,
    title: string,
    entry?: LibraryEntry | null,
  ): ContextMenuAction[] => {
    const actions: ContextMenuAction[] = [
      {
        id: "open",
        label: t("common.openDetails"),
        icon: <ExternalLink className="h-3.5 w-3.5" />,
        onSelect: () => navigate(href),
      },
    ];
    if (entry) {
      actions.push(
        {
          id: "toggle-watchlist",
          label: entry.inWatchlist ? t("library.removeFromWatchlist") : t("detail.addToWatchlist"),
          icon: <Bookmark className="h-3.5 w-3.5" />,
          onSelect: () => {
            void apiClient
              .updateLibraryEntry(entry.id, { inWatchlist: !entry.inWatchlist })
              .then(() => loadHome(true))
              .then(() => notify(t("home.titleUpdatedToast", { title }), "success"))
              .catch(() => {});
          },
        },
        {
          id: "mark-completed",
          label: t("common.completed"),
          icon: <CheckCircle2 className="h-3.5 w-3.5" />,
          onSelect: () => {
            void apiClient
              .updateLibraryEntry(entry.id, { status: "completed", inWatchlist: false })
              .then(() => loadHome(true))
              .then(() => notify(t("home.titleMarkedCompletedToast", { title }), "success"))
              .catch(() => {});
          },
        },
      );
    }
    actions.push({
      id: "copy-link",
      label: t("common.copyLink"),
      icon: <Copy className="h-3.5 w-3.5" />,
      onSelect: () => {
        const fullUrl = `${window.location.origin}${href}`;
        void navigator.clipboard?.writeText(fullUrl);
        notify(t("common.linkCopied"), "info");
      },
    });
    return actions;
  };

  const nextUpByMediaId = new Map(nextUpItems.map((item) => [item.mediaItemId, item]));
  const movieProgressByMediaId = new Map<string, PlaybackProgressEntry>();
  for (const p of playbackProgressItems) {
    if (!p.tvEpisodeId) {
      movieProgressByMediaId.set(p.mediaItemId, p);
    }
  }
  const continuableInProgress = inProgressItems
    .filter((entry) => {
      if (entry.status === "dropped") return false;
      if (isDateInFuture(entry.mediaItem?.releaseDate)) return false;
      if (entry.mediaItem?.mediaType === "tv_show") {
        return nextUpByMediaId.has(entry.mediaItemId);
      }
      return true;
    })
    .slice(0, 8);
  const upcomingTrackedMedia = [
    ...inProgressItems.filter((entry) => isDateInFuture(entry.mediaItem?.releaseDate)),
    ...watchlistItems.filter(
      (entry) =>
        entry.status !== "dropped" &&
        isDateInFuture(entry.mediaItem?.releaseDate) &&
        !inProgressItems.some((ip) => ip.mediaItemId === entry.mediaItemId),
    ),
  ];

  const archiveStats = [
    {
      label: t("home.inLibraryStat"),
      value: counts.total,
      to: "/library",
      icon: Library,
      tone: "text-ink",
    },
    {
      label: t("common.completed"),
      value: counts.completed,
      to: "/library?status=completed",
      icon: CheckCircle2,
      tone: "text-state-emerald",
    },
    {
      label: t("common.inProgress"),
      value: counts.inProgress,
      to: "/library?status=in_progress",
      icon: PlayCircle,
      tone: "text-state-sky",
    },
    {
      label: t("common.watchlist"),
      value: counts.watchlist,
      to: "/library?watchlist=true",
      icon: Bookmark,
      tone: "text-ink",
    },
  ];

  return (
    <div className="min-w-0 space-y-8">
      {/* Top Personal Command Band + Inline Archive Summary */}
      <header className="space-y-5 border-b border-ink/[0.09] pb-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              {t(getGreetingKey())}, {displayName}
            </h1>
            <p className="text-sm text-ink-secondary">
              {t("app.tagline")} {t("home.subtitle")}
            </p>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 md:w-auto md:flex-nowrap">
            <form onSubmit={handleQuickSearch} className="flex w-full flex-1 gap-2 md:w-80 lg:w-96">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <Input
                  type="search"
                  aria-label={t("nav.searchAria")}
                  value={quickQuery}
                  onChange={(e) => setQuickQuery(e.target.value)}
                  placeholder={t("home.quickSearchPlaceholder")}
                  className="pl-10"
                />
              </div>
              <Button type="submit" variant="secondary" className="shrink-0">
                {t("common.search")}
              </Button>
            </form>
            <Button type="button" onClick={() => setQuickAddOpen(true)} className="lg:hidden">
              <Plus className="h-4 w-4" />
              {t("quickAdd.button")}
            </Button>
          </div>
        </div>

        {/* Inline Archive Summary Strip */}
        <section
          aria-label={t("home.yourArchive")}
          className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
        >
          {archiveStats.map((stat) => {
            const Icon = stat.icon;
            return (
              <Link
                key={stat.label}
                to={stat.to}
                className="group flex items-center justify-between rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5 transition-[border-color,background-color] duration-150 hover:border-accent/35 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-medium text-ink-secondary">
                    {stat.label}
                  </div>
                  <div className="mt-0.5 text-lg font-semibold tracking-tight text-ink tabular-nums">
                    {loading ? "—" : <AnimatedNumber value={stat.value} />}
                  </div>
                </div>
                <Icon
                  className={`h-4 w-4 shrink-0 ${stat.tone} opacity-75 transition-opacity group-hover:opacity-100`}
                />
              </Link>
            );
          })}
        </section>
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
          title={t("home.onboardingTitle")}
          description={t("home.onboardingDesc")}
          action={
            <Link to="/discover" className={buttonVariants()}>
              <Compass className="h-4 w-4" />
              {t("home.exploreDiscover")}
            </Link>
          }
        />
      )}

      {/* Primary Two-Column Personal Media Workspace */}
      {!isLibraryCompletelyEmpty && (
        <div className="grid gap-8 xl:grid-cols-12 xl:items-start">
          {/* Left Primary Stage: Active Queue & Shelves */}
          <div className="min-w-0 space-y-8 xl:col-span-8">
            {/* Next Up Episodes — Compact Horizontal Cinema Queue */}
            {(loading || nextUpItems.length > 0) && (
              <section aria-label={t("home.nextUp")} className="space-y-3.5">
                <ProgrammeSectionHeader
                  title={t("home.nextUp")}
                  subtitle={t("home.nextUpSubtitle")}
                  actionTo="/library?type=tv_show&status=in_progress"
                  actionLabel={t("home.allTvInProgress")}
                />

                {loading ? (
                  <div className="space-y-2.5">
                    {["nu1", "nu2", "nu3"].map((key) => (
                      <Skeleton key={key} className="h-24 w-full rounded-xl" />
                    ))}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {nextUpItems.map((item) => {
                      const episodeCode = formatEpisodeCode(
                        item.nextEpisode.seasonNumber,
                        item.nextEpisode.episodeNumber,
                      );
                      const nextUpActions: ContextMenuAction[] = [
                        {
                          id: "open",
                          label: t("common.openDetails"),
                          icon: <ExternalLink className="h-3.5 w-3.5" />,
                          onSelect: () => navigate(`/tv/${item.mediaItemId}`),
                        },
                        {
                          id: "watch",
                          label: `${t("common.markWatched")} (${episodeCode})`,
                          icon: <Check className="h-3.5 w-3.5" />,
                          disabled: loggingNextUpId === item.nextEpisode.id,
                          onSelect: () => void handleQuickLogNextEpisode(item),
                        },
                        {
                          id: "copy",
                          label: t("common.copyLink"),
                          icon: <Copy className="h-3.5 w-3.5" />,
                          separatorBefore: true,
                          onSelect: () => {
                            const url = `${window.location.origin}/tv/${item.mediaItemId}`;
                            void navigator.clipboard?.writeText(url);
                            notify(t("common.linkCopied"), "success");
                          },
                        },
                      ];
                      return (
                        <ContextMenu
                          key={item.mediaItemId}
                          title={`${item.title} · ${episodeCode}`}
                          cancelLabel={t("common.cancel")}
                          items={nextUpActions}
                        >
                          <div className="group flex flex-col gap-3 rounded-xl border border-ink/[0.09] bg-surface p-3 shadow-[inset_0_1px_0_rgba(244,244,245,0.04)] transition-[border-color,background-color] duration-150 hover:border-accent/35 hover:bg-surface-elevated sm:flex-row sm:items-center sm:gap-4">
                            <div className="flex min-w-0 flex-1 items-center gap-3.5">
                              <Link
                                to={`/tv/${item.mediaItemId}`}
                                className="w-12 shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                              >
                                <MediaPoster
                                  src={item.posterUrl}
                                  alt={item.title}
                                  mediaType="tv_show"
                                  size="compact"
                                  priority
                                />
                              </Link>

                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <Link
                                    to={`/tv/${item.mediaItemId}`}
                                    className="truncate text-sm font-semibold text-ink hover:text-accent-hover"
                                  >
                                    {item.title}
                                  </Link>
                                  <Badge variant="accent">{episodeCode}</Badge>
                                  <span className="text-[11px] text-ink-muted tabular-nums">
                                    {item.watchedRegularEpisodes}/{item.totalRegularEpisodes}
                                  </span>
                                </div>
                                <p className="truncate text-xs text-ink-secondary">
                                  {item.nextEpisode.name}
                                </p>

                                {item.nextEpisode.playbackProgress &&
                                  item.nextEpisode.playbackProgress.positionSeconds > 0 && (
                                    <div className="max-w-xs space-y-1 pt-1">
                                      <div className="flex items-center justify-between text-[11px] text-ink-secondary tabular-nums">
                                        <span>
                                          {t("detail.playbackResumeAt", {
                                            time: formatPlaybackTimestamp(
                                              item.nextEpisode.playbackProgress.positionSeconds,
                                            ),
                                          })}
                                        </span>
                                        {item.nextEpisode.playbackProgress.progressPercent > 0 && (
                                          <span>
                                            {item.nextEpisode.playbackProgress.progressPercent}%
                                          </span>
                                        )}
                                      </div>
                                      {item.nextEpisode.playbackProgress.progressPercent > 0 && (
                                        <ProgressBar
                                          value={item.nextEpisode.playbackProgress.progressPercent}
                                        />
                                      )}
                                    </div>
                                  )}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center justify-end">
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
                        </ContextMenu>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Continue Watching */}
            {(loading || continuableInProgress.length > 0) && (
              <section aria-label={t("home.continueWatching")} className="space-y-4">
                <ProgrammeSectionHeader
                  title={t("home.continueWatching")}
                  subtitle={t("home.continueWatchingSubtitle")}
                  actionTo="/library?status=in_progress"
                  actionLabel={t("home.allInProgress")}
                />

                {loading ? (
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                    {["cw1", "cw2", "cw3", "cw4"].map((key) => (
                      <PosterSkeleton key={key} />
                    ))}
                  </div>
                ) : (
                  <div className="stagger-grid grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                    {continuableInProgress.map((entry) => {
                      const media = entry.mediaItem;
                      const year = formatReleaseYear(media?.releaseDate);
                      const nextUpMatch = nextUpByMediaId.get(entry.mediaItemId);
                      const epProgressPct =
                        nextUpMatch?.nextEpisode.playbackProgress?.progressPercent ?? 0;
                      const movieProgressPct =
                        movieProgressByMediaId.get(entry.mediaItemId)?.progressPercent ?? 0;
                      const cardProgressPercent =
                        media?.mediaType === "tv_show"
                          ? epProgressPct > 0
                            ? epProgressPct
                            : (entry.progress?.completionPercentage ?? undefined)
                          : movieProgressPct > 0
                            ? movieProgressPct
                            : undefined;
                      const subtitle =
                        media?.mediaType === "tv_show" && entry.progress
                          ? epProgressPct > 0
                            ? `${formatEpisodeCode(
                                nextUpMatch?.nextEpisode.seasonNumber ?? 1,
                                nextUpMatch?.nextEpisode.episodeNumber ?? 1,
                              )} · ${epProgressPct}%`
                            : t("home.epsShort", {
                                watched: entry.progress.watchedEpisodes,
                                total: entry.progress.totalEpisodes,
                              })
                          : [year, formatRuntime(media?.runtimeMinutes)]
                              .filter(Boolean)
                              .join(" · ") || t("common.inProgress");
                      const cardHref = mediaDetailPath(entry.mediaItemId, media?.mediaType);
                      const cardTitle = media?.title ?? t("home.untitled");
                      return (
                        <ContextMenu
                          key={entry.id}
                          title={cardTitle}
                          items={buildCardContextActions(cardHref, cardTitle, entry)}
                        >
                          <MediaCard
                            to={cardHref}
                            title={cardTitle}
                            subtitle={subtitle}
                            posterUrl={media?.posterUrl}
                            mediaType={normalizeDisplayMediaType(media?.mediaType)}
                            rating={entry.rating}
                            status={entry.status}
                            inWatchlist={entry.inWatchlist}
                            progressPercent={cardProgressPercent}
                          />
                        </ContextMenu>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Upcoming Releases & Future Episodes (#70) */}
            {!loading && (upcomingNextUp.length > 0 || upcomingTrackedMedia.length > 0) && (
              <section aria-label={t("home.upcomingTitle")} className="space-y-4">
                <ProgrammeSectionHeader
                  title={t("home.upcomingTitle")}
                  subtitle={t("home.upcomingSubtitle")}
                  actionTo="/calendar"
                  actionLabel={t("home.releaseCalendarLink")}
                />

                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                  {upcomingNextUp.map((item) => (
                    <ContextMenu
                      key={`upcoming-tv-${item.mediaItemId}`}
                      title={item.title}
                      items={buildCardContextActions(`/tv/${item.mediaItemId}`, item.title)}
                    >
                      <MediaCard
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
                    </ContextMenu>
                  ))}
                  {upcomingTrackedMedia.map((entry) => {
                    const media = entry.mediaItem;
                    const cardHref = mediaDetailPath(entry.mediaItemId, media?.mediaType);
                    const cardTitle = media?.title ?? t("home.untitled");
                    return (
                      <ContextMenu
                        key={`upcoming-media-${entry.id}`}
                        title={cardTitle}
                        items={buildCardContextActions(cardHref, cardTitle, entry)}
                      >
                        <MediaCard
                          to={cardHref}
                          title={cardTitle}
                          subtitle={
                            media?.releaseDate
                              ? t("home.releasesOn", {
                                  date: formatDisplayDate(media.releaseDate),
                                })
                              : t("home.upcomingTitle")
                          }
                          posterUrl={media?.posterUrl}
                          mediaType={normalizeDisplayMediaType(media?.mediaType)}
                          status={entry.status}
                          inWatchlist={entry.inWatchlist}
                        />
                      </ContextMenu>
                    );
                  })}
                </div>
              </section>
            )}

            {/* From Your Watchlist */}
            <section aria-label={t("home.fromWatchlist")} className="space-y-4">
              <ProgrammeSectionHeader
                title={t("home.fromWatchlist")}
                subtitle={t("home.fromWatchlistSubtitle")}
                actionTo="/library?watchlist=true"
                actionLabel={t("home.allWatchlist")}
              />

              {loading ? (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                  {["wl1", "wl2", "wl3", "wl4"].map((key) => (
                    <PosterSkeleton key={key} />
                  ))}
                </div>
              ) : watchlistItems.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Bookmark className="h-5 w-5" />}
                  title={t("home.watchlistEmptyTitle")}
                  description={t("home.watchlistEmptyDesc")}
                  action={
                    <Link
                      to="/discover"
                      className={buttonVariants({ variant: "secondary", size: "sm" })}
                    >
                      {t("home.browseDiscover")}
                    </Link>
                  }
                />
              ) : (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                  {watchlistItems.map((entry) => {
                    const media = entry.mediaItem;
                    const year = formatReleaseYear(media?.releaseDate);
                    const runtime = formatRuntime(media?.runtimeMinutes);
                    const cardHref = mediaDetailPath(entry.mediaItemId, media?.mediaType);
                    const cardTitle = media?.title ?? t("home.untitled");
                    return (
                      <ContextMenu
                        key={entry.id}
                        title={cardTitle}
                        items={buildCardContextActions(cardHref, cardTitle, entry)}
                      >
                        <MediaCard
                          to={cardHref}
                          title={cardTitle}
                          subtitle={
                            [year, runtime].filter(Boolean).join(" · ") || t("common.watchlist")
                          }
                          posterUrl={media?.posterUrl}
                          mediaType={normalizeDisplayMediaType(media?.mediaType)}
                          rating={entry.rating}
                          inWatchlist
                        />
                      </ContextMenu>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Right Personal Pulse Rail: Recently Watched Diary */}
          <aside
            aria-label={t("home.recentlyWatched")}
            className="min-w-0 xl:sticky xl:top-20 xl:col-span-4"
          >
            <div className="space-y-4 rounded-2xl border border-ink/[0.08] bg-canvas-subtle p-4 sm:p-5">
              <ProgrammeSectionHeader
                title={t("home.recentlyWatched")}
                subtitle={t("home.recentlyWatchedSubtitle")}
                actionTo="/history"
                actionLabel={t("home.fullHistory")}
              />

              {loading ? (
                <div className="space-y-2.5">
                  {["rw1", "rw2", "rw3", "rw4"].map((key) => (
                    <Skeleton key={key} className="h-20 w-full rounded-xl" />
                  ))}
                </div>
              ) : recentWatches.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Clock className="h-5 w-5" />}
                  title={t("home.noWatchesTitle")}
                  description={t("home.noWatchesDesc")}
                  action={
                    <Link
                      to="/library"
                      className={buttonVariants({ variant: "secondary", size: "sm" })}
                    >
                      {t("home.openLibrary")}
                    </Link>
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {recentWatches.map((entry) => {
                    const { source, cleanNotes } = extractActivitySource(entry);
                    return (
                      <Link
                        key={entry.id}
                        to={mediaDetailPath(entry.mediaItemId, entry.mediaItem?.mediaType)}
                        className="group flex items-center gap-3 rounded-xl border border-ink/[0.07] bg-surface p-2.5 transition-[border-color,background-color] duration-150 hover:border-accent/35 hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <div className="w-10 shrink-0">
                          <MediaPoster
                            src={entry.mediaItem?.posterUrl}
                            alt={entry.mediaItem?.title ?? t("home.untitled")}
                            mediaType={normalizeDisplayMediaType(entry.mediaItem?.mediaType)}
                            size="compact"
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="truncate text-sm font-medium text-ink group-hover:text-accent-hover">
                              {entry.mediaItem?.title ?? t("home.untitled")}
                            </h3>
                            {entry.episode && (
                              <Badge variant="info">
                                {formatEpisodeCode(
                                  entry.episode.seasonNumber,
                                  entry.episode.episodeNumber,
                                )}
                              </Badge>
                            )}
                            {source && (
                              <Badge variant="neutral">
                                <MonitorPlay className="h-2.5 w-2.5" />
                                {source}
                              </Badge>
                            )}
                            {entry.isRewatch && (
                              <Badge variant="accent">
                                <Repeat className="h-2.5 w-2.5" />
                                {t("history.rewatch")}
                              </Badge>
                            )}
                          </div>
                          <p className="text-[11px] text-ink-secondary tabular-nums">
                            {formatDisplayDateTime(entry.watchedAt, entry.watchedTimeKnown)}
                          </p>
                          {cleanNotes && (
                            <p className="truncate text-xs text-ink-muted">{cleanNotes}</p>
                          )}
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Your Activity — 52-Week Heatmap & Streak */}
      {!isLibraryCompletelyEmpty && (
        <section aria-label={t("home.yourActivity")} className="min-w-0">
          <ActivityHeatmapCard
            activities={allActivities}
            dailyActivity={yearStats?.dailyActivity ?? null}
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
      <section aria-label={t("discover.title")} className="space-y-4">
        <ProgrammeSectionHeader
          title={t("home.trendingOnTmdb")}
          subtitle={t("home.trendingOnTmdbSubtitle")}
          actionTo="/discover"
          actionLabel={t("home.exploreAll")}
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
                <ContextMenu
                  key={`${item.mediaType}-${item.tmdbId}`}
                  title={item.title}
                  items={buildCardContextActions(href, item.title)}
                >
                  <div className="relative">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-2 right-2 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-canvas/85 text-[11px] font-bold text-ink ring-1 ring-ink/15 backdrop-blur-sm tabular-nums"
                    >
                      {idx + 1}
                    </span>
                    <MediaCard
                      to={href}
                      title={item.title}
                      subtitle={
                        year ??
                        (item.mediaType === "tv_show" ? t("common.tvShow") : t("common.movie"))
                      }
                      posterUrl={item.posterUrl}
                      mediaType={item.mediaType}
                      rating={item.voteAverage}
                      ratingSource="catalog"
                      isLocal={Boolean(item.localMediaItemId)}
                    />
                  </div>
                </ContextMenu>
              );
            })}
          </div>
        ) : (
          <EmptyState
            compact
            icon={<Sparkles className="h-5 w-5" />}
            title={t("home.searchCatalogTitle")}
            description={t("home.searchCatalogDesc")}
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
