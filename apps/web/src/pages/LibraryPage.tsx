import { OryvenApiError } from "@oryven/api-client";
import type {
  LibrarySort,
  LibraryStatus,
  MediaType,
  PaginatedLibraryResponse,
} from "@oryven/shared";
import {
  Button,
  EmptyState,
  Input,
  Pagination,
  PosterSkeleton,
  Select,
  Tabs,
  cn,
} from "@oryven/ui";
import { AlertCircle, Bookmark, Compass, Film, Library, Search, Sparkles, Tv } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MediaCard } from "../components/media/MediaCard.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { apiClient } from "../lib/api.ts";
import {
  LIBRARY_STATUS_OPTIONS,
  formatReleaseYear,
  formatRuntime,
  mediaDetailPath,
  normalizeDisplayMediaType,
} from "../lib/media.ts";

const STATUS_TABS = [
  { value: "all" as const, label: "All" },
  ...LIBRARY_STATUS_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label })),
];

const MEDIA_TYPE_TABS = [
  { value: "all" as const, label: "All", icon: <Sparkles className="h-3.5 w-3.5" /> },
  { value: "movie" as const, label: "Movies", icon: <Film className="h-3.5 w-3.5" /> },
  { value: "tv_show" as const, label: "TV Shows", icon: <Tv className="h-3.5 w-3.5" /> },
];

function parseMediaTypeFilter(raw: string | null): MediaType | "all" {
  if (raw === "movie" || raw === "tv_show") {
    return raw;
  }
  return "all";
}

function parseStatus(raw: string | null): LibraryStatus | "all" {
  if (
    raw === "planned" ||
    raw === "in_progress" ||
    raw === "completed" ||
    raw === "paused" ||
    raw === "dropped"
  ) {
    return raw;
  }
  return "all";
}

export function LibraryPage() {
  const { markSessionExpired } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const statusFilter = parseStatus(searchParams.get("status"));
  const mediaTypeFilter = parseMediaTypeFilter(searchParams.get("type"));
  const watchlistOnly = searchParams.get("watchlist") === "true";

  const [searchText, setSearchText] = useState("");
  const [sort, setSort] = useState<LibrarySort>("updated_desc");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<PaginatedLibraryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const updateQuery = (next: {
    status?: LibraryStatus | "all";
    mediaType?: MediaType | "all";
    watchlist?: boolean;
  }) => {
    const nextStatus = next.status !== undefined ? next.status : statusFilter;
    const nextType = next.mediaType !== undefined ? next.mediaType : mediaTypeFilter;
    const nextWatchlist = next.watchlist !== undefined ? next.watchlist : watchlistOnly;
    const params: Record<string, string> = {};
    if (nextStatus !== "all") params.status = nextStatus;
    if (nextType !== "all") params.type = nextType;
    if (nextWatchlist) params.watchlist = "true";
    setSearchParams(params);
    setPage(1);
  };

  const fetchLibrary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.listLibrary({
        page,
        pageSize: 20,
        mediaType: mediaTypeFilter === "all" ? undefined : mediaTypeFilter,
        status: statusFilter === "all" ? undefined : statusFilter,
        inWatchlist: watchlistOnly ? true : undefined,
        q: searchText.trim() ? searchText.trim() : undefined,
        sort,
      });
      setData(response);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load your library.");
    } finally {
      setLoading(false);
    }
  }, [page, mediaTypeFilter, statusFilter, watchlistOnly, searchText, sort, markSessionExpired]);

  useEffect(() => {
    void fetchLibrary();
  }, [fetchLibrary]);

  const pageHeading = watchlistOnly
    ? "Watchlist"
    : statusFilter === "in_progress"
      ? "In Progress"
      : statusFilter === "completed"
        ? "Completed"
        : "Library";

  return (
    <div className="space-y-7">
      {/* Header */}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[#f4f4f6] sm:text-3xl">
            {pageHeading}
          </h1>
          <p className="text-sm text-[#9c9caa]">
            {data && !loading
              ? `${data.pagination.totalItems.toLocaleString()} ${data.pagination.totalItems === 1 ? "title" : "titles"} in this view`
              : "Your private collection of films, ratings, and watchlists."}
          </p>
        </div>

        <Link to="/discover">
          <Button variant="secondary">
            <Compass className="h-4 w-4" />
            Discover titles
          </Button>
        </Link>
      </header>

      {/* Filter Bar */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Tabs
            ariaLabel="Filter library by status"
            items={STATUS_TABS}
            value={statusFilter}
            onChange={(nextStatus) => updateQuery({ status: nextStatus })}
          />

          <Tabs
            ariaLabel="Filter library by media type"
            items={MEDIA_TYPE_TABS}
            value={mediaTypeFilter}
            onChange={(nextType) => updateQuery({ mediaType: nextType })}
          />
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b6b7a]" />
            <Input
              type="search"
              aria-label="Filter library by title"
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setPage(1);
              }}
              placeholder="Filter by title…"
              className="pl-10"
            />
          </div>

          <button
            type="button"
            aria-pressed={watchlistOnly}
            onClick={() => updateQuery({ watchlist: !watchlistOnly })}
            className={cn(
              "inline-flex h-[42px] cursor-pointer items-center justify-center gap-2 rounded-xl border px-3.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c7ae6]/70",
              watchlistOnly
                ? "border-[#8c7ae6]/40 bg-[#8c7ae6]/15 text-[#f4f4f6]"
                : "border-white/[0.09] bg-[#0c0c12] text-[#9c9caa] hover:border-white/[0.15] hover:text-[#f4f4f6]",
            )}
          >
            <Bookmark
              className={cn("h-3.5 w-3.5", watchlistOnly && "fill-current text-[#c4b8f8]")}
            />
            Watchlist only
          </button>

          <Select
            aria-label="Sort library"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as LibrarySort);
              setPage(1);
            }}
            className="sm:w-44"
          >
            <option value="updated_desc">Recently updated</option>
            <option value="created_desc">Recently added</option>
            <option value="rating_desc">Highest rated</option>
            <option value="title_asc">Title (A–Z)</option>
          </Select>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-2xl border border-[#d96b6b]/30 bg-[#d96b6b]/10 p-4 text-sm text-[#f7d4d4] sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#eba1a1]" />
            <span>{error}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={() => void fetchLibrary()}>
            Retry
          </Button>
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {["l1", "l2", "l3", "l4", "l5", "l6", "l7", "l8", "l9", "l10"].map((key) => (
            <PosterSkeleton key={key} />
          ))}
        </div>
      )}

      {/* Empty */}
      {!loading && !error && data && data.items.length === 0 && (
        <EmptyState
          icon={<Library className="h-5 w-5" />}
          title={
            statusFilter === "all" && !watchlistOnly && !searchText
              ? "Your library is empty"
              : "No titles match these filters"
          }
          description={
            statusFilter === "all" && !watchlistOnly && !searchText
              ? "Search TMDB in Discover to add your first movie and start tracking your collection."
              : "Try adjusting your filters or clearing the search query."
          }
          action={
            statusFilter !== "all" || watchlistOnly || searchText ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearchText("");
                  setSearchParams({});
                  setPage(1);
                }}
              >
                Clear filters
              </Button>
            ) : (
              <Link to="/discover">
                <Button size="sm">
                  <Compass className="h-4 w-4" />
                  Browse Discover
                </Button>
              </Link>
            )
          }
        />
      )}

      {/* Poster Grid */}
      {!loading && data && data.items.length > 0 && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {data.items.map((entry) => {
              const media = entry.mediaItem;
              const year = formatReleaseYear(media?.releaseDate);
              const subtitle =
                media?.mediaType === "tv_show" && entry.progress
                  ? `${entry.progress.watchedEpisodes}/${entry.progress.totalEpisodes} eps`
                  : [year, formatRuntime(media?.runtimeMinutes)].filter(Boolean).join(" · ") ||
                    (media?.mediaType === "tv_show" ? "TV Series" : "Movie");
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

          <Pagination
            page={data.pagination.page}
            totalPages={data.pagination.totalPages}
            totalItems={data.pagination.totalItems}
            itemLabel="titles"
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  );
}
