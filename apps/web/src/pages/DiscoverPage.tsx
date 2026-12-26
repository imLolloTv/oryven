import { OryvenApiError } from "@oryven/api-client";
import {
  type DiscoverItem,
  type DiscoverMediaTypeFilter,
  type DiscoverSearchResponse,
  type LibraryStatus,
  TMDB_ATTRIBUTION_TEXT,
} from "@oryven/shared";
import {
  Badge,
  Button,
  buttonVariants,
  ContextMenu,
  EmptyState,
  Input,
  Pagination,
  PosterSkeleton,
  Tabs,
  useToast,
} from "@oryven/ui";
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Compass,
  Copy,
  ExternalLink,
  Film,
  PlayCircle,
  Plus,
  Search,
  Sparkles,
  Star,
  Tv,
  X,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { MediaCard } from "../components/media/MediaCard.tsx";
import { MediaPoster } from "../components/media/MediaPoster.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";
import { formatReleaseYear } from "../lib/media.ts";

type DiscoverTabFilter = DiscoverMediaTypeFilter | "anime";

const STANDARD_DISCOVER_PAGE_SIZE = 20;

function getDiscoverGridColumns(width: number): number {
  if (width >= 1536) return 7;
  if (width >= 1280) return 6;
  if (width >= 1024) return 5;
  if (width >= 768) return 4;
  if (width >= 640) return 3;
  return 2;
}

interface AnimeDiscoverItem {
  anilistId: string;
  mediaType: "anime";
  title: string;
  releaseDate: string | null;
  posterUrl: string | null;
  episodes: number | null;
  averageScore: number | null;
  localMediaItemId: string | null;
}

interface AnimeDiscoverResponse {
  provider: string;
  items: AnimeDiscoverItem[];
  pagination: { page: number; pageSize: number; totalItems: number; totalPages: number };
  attribution: string;
}

function parseMediaType(raw: string | null): DiscoverTabFilter {
  if (raw === "movie" || raw === "tv_show" || raw === "anime") return raw;
  return "all";
}

export function DiscoverPage() {
  const { markSessionExpired } = useAuth();
  const { t, formatNumber, formatApiError } = useI18n();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const activeQuery = searchParams.get("q")?.trim() ?? "";
  const activeType = parseMediaType(searchParams.get("type"));
  const activeYearRaw = searchParams.get("year")?.trim() ?? "";
  const activePage = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);
  const activeCursor = searchParams.get("cursor") ?? undefined;

  const [gridColumns, setGridColumns] = useState(() => getDiscoverGridColumns(window.innerWidth));
  const pageSize = useMemo(
    () => Math.ceil(STANDARD_DISCOVER_PAGE_SIZE / gridColumns) * gridColumns,
    [gridColumns],
  );
  const [pageCursors, setPageCursors] = useState<Record<number, string>>({});
  const previousPageSizeRef = useRef(pageSize);

  const [queryInput, setQueryInput] = useState(activeQuery);
  const [yearInput, setYearInput] = useState(activeYearRaw);
  const [results, setResults] = useState<DiscoverSearchResponse | null>(null);
  const [animeResults, setAnimeResults] = useState<AnimeDiscoverResponse | null>(null);
  const [importingAnilistId, setImportingAnilistId] = useState<string | null>(null);
  const [busyTmdbKey, setBusyTmdbKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadResults = useCallback(
    async (q: string, type: DiscoverTabFilter, page: number, yearStr: string, cursor?: string) => {
      setLoading(true);
      setError(null);
      try {
        if (type === "anime") {
          setResults(null);
          const params = new URLSearchParams();
          params.set("page", String(page));
          if (q) params.set("q", q);
          if (yearStr) params.set("year", yearStr);
          const endpoint = q
            ? `/api/v1/anime/search?${params.toString()}`
            : `/api/v1/anime/trending?${params.toString()}`;
          const res = await fetch(endpoint, { credentials: "include" });
          if (res.status === 401) {
            markSessionExpired();
            return;
          }
          if (!res.ok) {
            const errBody = (await res.json().catch(() => ({}))) as {
              error?: { message?: string };
            };
            throw new Error(errBody.error?.message ?? "Failed to query AniList catalog.");
          }
          const data = (await res.json()) as AnimeDiscoverResponse;
          setAnimeResults(data);
        } else {
          setAnimeResults(null);
          if (!q) {
            const trending = await apiClient.getTrendingDiscover({
              type,
              page,
              pageSize,
              cursor,
            });
            setResults(trending);
            const nextCursor = trending.nextCursor;
            if (nextCursor) {
              setPageCursors((previous) => ({ ...previous, [page + 1]: nextCursor }));
            }
          } else {
            const yearNum = yearStr ? Number.parseInt(yearStr, 10) : undefined;
            const data = await apiClient.searchDiscover({
              q,
              type,
              page,
              pageSize,
              cursor,
              year: yearNum && Number.isFinite(yearNum) ? yearNum : undefined,
            });
            setResults(data);
            const nextCursor = data.nextCursor;
            if (nextCursor) {
              setPageCursors((previous) => ({ ...previous, [page + 1]: nextCursor }));
            }
          }
        }
      } catch (err) {
        if (err instanceof OryvenApiError && err.status === 401) {
          markSessionExpired();
          return;
        }
        setResults(null);
        setAnimeResults(null);
        setError(formatApiError(err, t("discover.queryCatalogFailed")));
      } finally {
        setLoading(false);
      }
    },
    [markSessionExpired, pageSize, t, formatApiError],
  );

  const handleQuickAddDiscoverItem = async (
    item: DiscoverItem,
    options: { status: LibraryStatus; inWatchlist: boolean },
  ) => {
    const key = `${item.mediaType}-${item.tmdbId}`;
    setBusyTmdbKey(key);
    try {
      let mediaItemId = item.localMediaItemId;
      if (!mediaItemId) {
        const imported =
          item.mediaType === "tv_show"
            ? await apiClient.importTmdbTvShow(item.tmdbId)
            : await apiClient.importTmdbMovie(item.tmdbId);
        mediaItemId = imported.item.id;
        setResults((prev) =>
          prev
            ? {
                ...prev,
                items: prev.items.map((entry) =>
                  entry.mediaType === item.mediaType && entry.tmdbId === item.tmdbId
                    ? { ...entry, localMediaItemId: mediaItemId }
                    : entry,
                ),
              }
            : prev,
        );
      }
      await apiClient.addLibraryEntry({
        mediaItemId,
        status: options.status,
        inWatchlist: options.inWatchlist,
      });
      notify(
        options.inWatchlist
          ? t("discover.addedToWatchlistToast", { title: item.title })
          : t("discover.addedToLibraryToast", { title: item.title }),
        "success",
      );
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      notify(formatApiError(err, t("discover.quickAddFailedToast")), "error");
    } finally {
      setBusyTmdbKey(null);
    }
  };

  const handleOpenAnime = async (item: AnimeDiscoverItem) => {
    if (item.localMediaItemId) {
      navigate(`/tv/${item.localMediaItemId}`);
      return;
    }
    setImportingAnilistId(item.anilistId);
    try {
      const res = await fetch(
        `/api/v1/anime/import/anilist/${encodeURIComponent(item.anilistId)}`,
        {
          method: "POST",
          credentials: "include",
        },
      );
      if (res.status === 401) {
        markSessionExpired();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        mediaItemId?: string;
        error?: { message?: string };
      };
      if (!res.ok || !data.mediaItemId) {
        notify(data.error?.message ?? t("discover.importAnimeFailed"), "error");
        return;
      }
      navigate(`/tv/${data.mediaItemId}`);
    } finally {
      setImportingAnilistId(null);
    }
  };

  useEffect(() => {
    setQueryInput(activeQuery);
    setYearInput(activeYearRaw);
    void loadResults(activeQuery, activeType, activePage, activeYearRaw, activeCursor);
  }, [activeQuery, activeType, activePage, activeCursor, activeYearRaw, loadResults]);

  useEffect(() => {
    const updateColumns = () => setGridColumns(getDiscoverGridColumns(window.innerWidth));
    window.addEventListener("resize", updateColumns);
    return () => window.removeEventListener("resize", updateColumns);
  }, []);

  useEffect(() => {
    if (previousPageSizeRef.current === pageSize) return;
    previousPageSizeRef.current = pageSize;
    setPageCursors({});
    const params = new URLSearchParams(searchParams);
    params.delete("page");
    params.delete("cursor");
    setSearchParams(params, { replace: true });
  }, [pageSize, searchParams, setSearchParams]);

  const updateParams = (next: {
    q?: string;
    type?: DiscoverTabFilter;
    year?: string;
    page?: number;
    cursor?: string;
  }) => {
    const q = next.q !== undefined ? next.q : activeQuery;
    const type = next.type !== undefined ? next.type : activeType;
    const year = next.year !== undefined ? next.year : activeYearRaw;
    const page = next.page !== undefined ? next.page : 1;

    const params: Record<string, string> = {};
    if (q.trim()) params.q = q.trim();
    if (type !== "all") params.type = type;
    if (year.trim()) params.year = year.trim();
    if (page > 1) params.page = String(page);
    if (page > 1 && next.cursor) params.cursor = next.cursor;
    if (page === 1) setPageCursors({});
    setSearchParams(params);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    updateParams({ q: queryInput, year: yearInput, page: 1 });
  };

  const clearSearch = () => {
    setQueryInput("");
    setYearInput("");
    updateParams({ q: "", year: "", page: 1 });
  };

  const isTrendingView = !activeQuery;

  return (
    <div className="space-y-7">
      <header className="space-y-1.5 border-b border-ink/[0.09] pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          {t("discover.title")}
        </h1>
        <p className="text-sm text-ink-secondary">{t("discover.subtitle")}</p>
      </header>

      <div className="space-y-4 rounded-2xl border border-ink/[0.08] bg-canvas-subtle/80 p-4 shadow-[inset_0_1px_0_rgba(245,245,247,0.04)] sm:p-5">
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <label
              htmlFor="discover-query"
              className="block text-xs font-medium text-ink-secondary"
            >
              {t("discover.searchLabel")}
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <Input
                id="discover-query"
                name="q"
                type="search"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder={t("discover.searchPlaceholder")}
                className="pr-10 pl-10"
              />
              {queryInput && (
                <button
                  type="button"
                  aria-label={t("common.clearSearch")}
                  onClick={clearSearch}
                  className="absolute top-1/2 right-2 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <div className="w-full space-y-1.5 sm:w-28">
            <label htmlFor="discover-year" className="block text-xs font-medium text-ink-secondary">
              {t("discover.yearLabel")}
            </label>
            <Input
              id="discover-year"
              name="year"
              type="number"
              min={1874}
              max={2100}
              value={yearInput}
              onChange={(e) => setYearInput(e.target.value)}
              placeholder={t("discover.yearPlaceholder")}
            />
          </div>

          <Button type="submit" size="lg" disabled={loading}>
            <Search className="h-4 w-4" />
            {loading ? t("discover.searching") : t("common.search")}
          </Button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            ariaLabel={t("discover.title")}
            items={[
              {
                value: "all" as const,
                label: t("common.all"),
                icon: <Sparkles className="h-3.5 w-3.5" />,
              },
              {
                value: "movie" as const,
                label: t("common.movies"),
                icon: <Film className="h-3.5 w-3.5" />,
              },
              {
                value: "tv_show" as const,
                label: t("common.tvShows"),
                icon: <Tv className="h-3.5 w-3.5" />,
              },
              {
                value: "anime" as const,
                label: t("common.anime"),
                icon: <Sparkles className="h-3.5 w-3.5" />,
              },
            ]}
            value={activeType}
            onChange={(nextType) => updateParams({ type: nextType, page: 1 })}
          />

          {!loading && activeType !== "anime" && results && results.items.length > 0 && (
            <p className="text-xs text-ink-secondary tabular-nums">
              {isTrendingView ? (
                <span>{t("discover.trendingThisWeek")}</span>
              ) : (
                <span>
                  {t("discover.resultsFor", {
                    count: results.pagination.totalItems.toLocaleString(),
                    query: activeQuery,
                  })}
                </span>
              )}
            </p>
          )}

          {!loading && activeType === "anime" && animeResults && animeResults.items.length > 0 && (
            <p className="text-xs text-ink-secondary tabular-nums">
              {activeQuery ? (
                <span>
                  {t("discover.resultsFor", {
                    count: animeResults.pagination.totalItems.toLocaleString(),
                    query: activeQuery,
                  })}
                </span>
              ) : (
                <span>{t("discover.trendingAnime")}</span>
              )}
            </p>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-xl border border-state-crimson/35 bg-state-crimson/10 p-4 text-sm text-state-crimson-pale sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-state-crimson-soft" />
            <span>{error}</span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              void loadResults(activeQuery, activeType, activePage, activeYearRaw, activeCursor)
            }
          >
            {t("common.retry")}
          </Button>
        </div>
      )}

      {loading && (
        <div
          role="status"
          aria-label={t("discover.loadingSearchResultsAria")}
          className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7"
        >
          {["d1", "d2", "d3", "d4", "d5", "d6", "d7", "d8", "d9", "d10", "d11", "d12"].map(
            (key) => (
              <PosterSkeleton key={key} />
            ),
          )}
        </div>
      )}

      {!loading && !error && results && results.items.length === 0 && (
        <EmptyState
          icon={<Compass className="h-5 w-5" />}
          title={t("discover.noResultsTitle")}
          description={t("discover.noResultsDesc")}
          action={
            activeQuery ? (
              <Button variant="secondary" size="sm" onClick={clearSearch}>
                {t("discover.clearFilters")}
              </Button>
            ) : undefined
          }
        />
      )}

      {!loading && results && results.items.length > 0 && (
        <div className="space-y-6">
          {/* Featured #1 Trending Spotlight (when browsing page 1 trending without search query) */}
          {isTrendingView &&
            activePage === 1 &&
            results.items.length > 1 &&
            (() => {
              const featured = results.items[0];
              if (!featured) return null;
              const featuredYear = formatReleaseYear(featured.releaseDate);
              const featuredHref =
                featured.mediaType === "tv_show"
                  ? featured.localMediaItemId
                    ? `/tv/${featured.localMediaItemId}`
                    : `/tv/tmdb/${featured.tmdbId}`
                  : featured.localMediaItemId
                    ? `/movies/${featured.localMediaItemId}`
                    : `/movies/tmdb/${featured.tmdbId}`;
              return (
                <section
                  aria-label={t("discover.featuredTrendingAria")}
                  className="relative overflow-hidden rounded-2xl border border-ink/[0.09] bg-surface p-4 sm:p-6"
                >
                  <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                    <Link
                      to={featuredHref}
                      className="w-28 shrink-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:w-32"
                    >
                      <MediaPoster
                        src={featured.posterUrl}
                        alt={featured.title}
                        mediaType={featured.mediaType}
                        size="default"
                        className="shadow-[0_12px_32px_rgba(0,0,0,0.55)] ring-1 ring-ink/[0.12]"
                      />
                    </Link>
                    <div className="min-w-0 flex-1 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="accent">#1 {t("discover.trendingThisWeek")}</Badge>
                        <Badge variant="neutral">
                          {featured.mediaType === "tv_show"
                            ? t("common.tvShow")
                            : t("common.movie")}
                        </Badge>
                        {featuredYear && (
                          <span className="text-xs text-ink-secondary tabular-nums">
                            {featuredYear}
                          </span>
                        )}
                        {featured.voteAverage && featured.voteAverage > 0 && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink tabular-nums">
                            <Star className="h-3.5 w-3.5 fill-state-amber text-state-amber" />
                            {formatNumber(featured.voteAverage, {
                              minimumFractionDigits: 1,
                              maximumFractionDigits: 1,
                            })}
                          </span>
                        )}
                      </div>
                      <h2 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
                        <Link to={featuredHref} className="hover:text-accent-hover">
                          {featured.title}
                        </Link>
                      </h2>
                      {featured.overview && (
                        <p className="line-clamp-2 max-w-2xl text-sm leading-relaxed text-ink-secondary">
                          {featured.overview}
                        </p>
                      )}
                      <div className="pt-1">
                        <Link
                          to={featuredHref}
                          className={buttonVariants({ variant: "primary", size: "sm" })}
                        >
                          <span>{t("discover.openDetails")}</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  </div>
                </section>
              );
            })()}

          <div className="stagger-grid grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7">
            {(isTrendingView && activePage === 1 && results.items.length > 1
              ? results.items.slice(1)
              : results.items
            ).map((item) => {
              const year = formatReleaseYear(item.releaseDate);
              const itemKey = `${item.mediaType}-${item.tmdbId}`;
              const isBusy = busyTmdbKey === itemKey;
              const targetHref =
                item.mediaType === "tv_show"
                  ? item.localMediaItemId
                    ? `/tv/${item.localMediaItemId}`
                    : `/tv/tmdb/${item.tmdbId}`
                  : item.localMediaItemId
                    ? `/movies/${item.localMediaItemId}`
                    : `/movies/tmdb/${item.tmdbId}`;

              return (
                <ContextMenu
                  key={itemKey}
                  title={item.title}
                  items={[
                    {
                      id: "open",
                      label: t("discover.openDetails"),
                      icon: <ExternalLink className="h-3.5 w-3.5" />,
                      onSelect: () => navigate(targetHref),
                    },
                    {
                      id: "watchlist",
                      label: t("discover.addToWatchlist"),
                      icon: <Bookmark className="h-3.5 w-3.5" />,
                      disabled: isBusy,
                      separatorBefore: true,
                      onSelect: () =>
                        void handleQuickAddDiscoverItem(item, {
                          status: "planned",
                          inWatchlist: true,
                        }),
                    },
                    {
                      id: "add-planned",
                      label: t("discover.addToLibrary"),
                      icon: <Plus className="h-3.5 w-3.5" />,
                      disabled: isBusy,
                      onSelect: () =>
                        void handleQuickAddDiscoverItem(item, {
                          status: "planned",
                          inWatchlist: false,
                        }),
                    },
                    {
                      id: "in-progress",
                      label: t("discover.markInProgress"),
                      icon: <PlayCircle className="h-3.5 w-3.5" />,
                      disabled: isBusy,
                      onSelect: () =>
                        void handleQuickAddDiscoverItem(item, {
                          status: "in_progress",
                          inWatchlist: false,
                        }),
                    },
                    {
                      id: "completed",
                      label: t("discover.markCompleted"),
                      icon: <CheckCircle2 className="h-3.5 w-3.5" />,
                      disabled: isBusy,
                      onSelect: () =>
                        void handleQuickAddDiscoverItem(item, {
                          status: "completed",
                          inWatchlist: false,
                        }),
                    },
                    {
                      id: "copy",
                      label: t("discover.copyLink"),
                      icon: <Copy className="h-3.5 w-3.5" />,
                      separatorBefore: true,
                      onSelect: () => {
                        void navigator.clipboard.writeText(
                          `${window.location.origin}${targetHref}`,
                        );
                        notify(t("discover.linkCopiedToast"), "success");
                      },
                    },
                  ]}
                >
                  <MediaCard
                    to={targetHref}
                    title={item.title}
                    subtitle={
                      year ?? (item.mediaType === "tv_show" ? t("common.tvShow") : "Release TBA")
                    }
                    posterUrl={item.posterUrl}
                    mediaType={item.mediaType}
                    rating={item.voteAverage}
                    ratingSource="catalog"
                    isLocal={Boolean(item.localMediaItemId)}
                    className={isBusy ? "opacity-60" : undefined}
                  />
                </ContextMenu>
              );
            })}
          </div>

          <Pagination
            page={results.pagination.page}
            totalPages={results.pagination.totalPages}
            totalItems={results.pagination.totalItems}
            itemLabel={t("discover.resultsItemLabel")}
            previousLabel={t("common.previous")}
            nextLabel={t("common.next")}
            ariaLabel={t("common.paginationAria")}
            onPageChange={(nextPage) =>
              updateParams({
                page: nextPage,
                cursor:
                  nextPage > activePage ? (results.nextCursor ?? undefined) : pageCursors[nextPage],
              })
            }
          />
        </div>
      )}

      {!loading &&
        !error &&
        activeType === "anime" &&
        animeResults &&
        animeResults.items.length === 0 && (
          <EmptyState
            icon={<Compass className="h-5 w-5" />}
            title={
              activeQuery
                ? t("discover.noAnimeFoundFor", { query: activeQuery })
                : t("discover.noResultsTitle")
            }
            description={t("discover.noAnimeFoundDesc")}
            action={
              activeQuery ? (
                <Button variant="secondary" size="sm" onClick={clearSearch}>
                  {t("discover.clearFilters")}
                </Button>
              ) : undefined
            }
          />
        )}

      {!loading && activeType === "anime" && animeResults && animeResults.items.length > 0 && (
        <div className="space-y-6">
          <div className="stagger-grid grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7">
            {animeResults.items.map((item) => {
              const year = formatReleaseYear(item.releaseDate);
              const subtitleParts = [
                year,
                item.episodes ? `${item.episodes} ep` : null,
                importingAnilistId === item.anilistId ? t("detail.importing") : null,
              ].filter(Boolean);
              return (
                <ContextMenu
                  key={`anime-${item.anilistId}`}
                  title={item.title}
                  items={[
                    {
                      id: "open",
                      label: item.localMediaItemId
                        ? t("common.openDetails")
                        : t("discover.openAndImport"),
                      onSelect: () => {
                        if (item.localMediaItemId) {
                          navigate(`/tv/${item.localMediaItemId}`);
                        } else if (importingAnilistId !== item.anilistId) {
                          void handleOpenAnime(item);
                        }
                      },
                    },
                    ...(item.localMediaItemId
                      ? [
                          {
                            id: "copy-link",
                            label: t("common.copyLink"),
                            onSelect: () => {
                              void navigator.clipboard?.writeText(
                                `${window.location.origin}/tv/${item.localMediaItemId}`,
                              );
                              notify(t("common.linkCopied"), "info");
                            },
                          },
                        ]
                      : []),
                  ]}
                >
                  <MediaCard
                    to={item.localMediaItemId ? `/tv/${item.localMediaItemId}` : "#"}
                    onClick={(e) => {
                      if (!item.localMediaItemId) {
                        e.preventDefault();
                        if (importingAnilistId !== item.anilistId) {
                          void handleOpenAnime(item);
                        }
                      }
                    }}
                    title={item.title}
                    subtitle={subtitleParts.join(" · ") || "Anime"}
                    posterUrl={item.posterUrl}
                    mediaType="anime"
                    rating={item.averageScore}
                    ratingSource="catalog"
                    isLocal={Boolean(item.localMediaItemId)}
                    className={importingAnilistId === item.anilistId ? "opacity-60" : undefined}
                  />
                </ContextMenu>
              );
            })}
          </div>

          <Pagination
            page={animeResults.pagination.page}
            totalPages={animeResults.pagination.totalPages}
            totalItems={animeResults.pagination.totalItems}
            itemLabel="anime"
            previousLabel={t("common.previous")}
            nextLabel={t("common.next")}
            ariaLabel={t("common.paginationAria")}
            onPageChange={(nextPage) => updateParams({ page: nextPage })}
          />
        </div>
      )}

      <footer className="border-t border-ink/[0.08] pt-4 text-xs text-ink-muted">
        {activeType === "anime"
          ? (animeResults?.attribution ?? "Anime metadata powered by AniList.")
          : (results?.attribution ?? TMDB_ATTRIBUTION_TEXT)}
      </footer>
    </div>
  );
}
