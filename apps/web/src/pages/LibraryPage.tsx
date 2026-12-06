import { OryvenApiError } from "@oryven/api-client";
import type { LibrarySort, LibraryStatus, PaginatedLibraryResponse } from "@oryven/shared";
import { Badge, Button, Card, CardContent, cn } from "@oryven/ui";
import { Bookmark, Compass, Library, Search, Star } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MoviePoster } from "../components/media/MoviePoster.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { apiClient } from "../lib/api.ts";
import {
  LIBRARY_STATUS_BADGE,
  LIBRARY_STATUS_LABELS,
  LIBRARY_STATUS_OPTIONS,
  formatReleaseYear,
  formatRuntime,
} from "../lib/media.ts";

export function LibraryPage() {
  const { markSessionExpired } = useAuth();
  const [statusFilter, setStatusFilter] = useState<LibraryStatus | "all">("all");
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [sort, setSort] = useState<LibrarySort>("updated_desc");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<PaginatedLibraryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLibrary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.listLibrary({
        page,
        pageSize: 20,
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
      setError(err instanceof Error ? err.message : "Failed to load your movie library");
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, watchlistOnly, searchText, sort, markSessionExpired]);

  useEffect(() => {
    void fetchLibrary();
  }, [fetchLibrary]);

  return (
    <div className="space-y-7">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-2">
          <Badge variant="violet">
            <Library className="h-3.5 w-3.5" />
            Personal Library
          </Badge>
          <h1 className="text-3xl font-semibold tracking-tight text-white">Your Movies</h1>
          <p className="text-sm text-zinc-400">
            Track watchlists, progress, ratings, and private notes in your isolated library.
          </p>
        </div>

        <Link
          to="/discover"
          className="inline-flex items-center gap-2 rounded-xl border border-violet-400/30 bg-violet-500/15 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-violet-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
        >
          <Compass className="h-4 w-4 text-violet-300" />
          Discover movies
        </Link>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="space-y-4 pt-5">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter by status">
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === "all"}
              onClick={() => {
                setStatusFilter("all");
                setPage(1);
              }}
              className={cn(
                "rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400",
                statusFilter === "all"
                  ? "border border-violet-400/40 bg-violet-500/20 text-white"
                  : "border border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-100",
              )}
            >
              All
            </button>
            {LIBRARY_STATUS_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="tab"
                aria-selected={statusFilter === opt.value}
                onClick={() => {
                  setStatusFilter(opt.value);
                  setPage(1);
                }}
                className={cn(
                  "rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400",
                  statusFilter === opt.value
                    ? "border border-violet-400/40 bg-violet-500/20 text-white"
                    : "border border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-100",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
              <input
                type="search"
                aria-label="Filter library by title"
                value={searchText}
                onChange={(e) => {
                  setSearchText(e.target.value);
                  setPage(1);
                }}
                placeholder="Filter by movie title…"
                className="w-full rounded-xl border border-white/10 bg-[#09090f] py-2 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/40"
              />
            </div>

            <button
              type="button"
              aria-pressed={watchlistOnly}
              onClick={() => {
                setWatchlistOnly((prev) => !prev);
                setPage(1);
              }}
              className={cn(
                "inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400",
                watchlistOnly
                  ? "border-violet-400/40 bg-violet-500/20 text-white"
                  : "border-white/10 bg-[#09090f] text-zinc-300 hover:bg-white/[0.05]",
              )}
            >
              <Bookmark className="h-3.5 w-3.5 text-violet-300" />
              Watchlist only
            </button>

            <select
              aria-label="Sort library"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as LibrarySort);
                setPage(1);
              }}
              className="rounded-xl border border-white/10 bg-[#09090f] px-3.5 py-2 text-xs font-medium text-zinc-200 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/40"
            >
              <option value="updated_desc">Recently updated</option>
              <option value="created_desc">Recently added</option>
              <option value="rating_desc">Highest rated</option>
              <option value="title_asc">Title (A–Z)</option>
            </select>
          </div>
        </CardContent>
      </Card>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/30 bg-rose-950/25 p-4 text-sm text-rose-200"
        >
          <span>{error}</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void fetchLibrary()}>
            Retry
          </Button>
        </div>
      )}

      {loading && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {["l1", "l2", "l3", "l4", "l5", "l6", "l7", "l8"].map((key) => (
            <div
              key={key}
              className="animate-pulse space-y-2.5 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3"
            >
              <div className="aspect-[2/3] w-full rounded-xl bg-white/[0.06]" />
              <div className="h-4 w-3/4 rounded bg-white/[0.06]" />
              <div className="h-3 w-1/2 rounded bg-white/[0.04]" />
            </div>
          ))}
        </div>
      )}

      {!loading && !error && data && data.items.length === 0 && (
        <Card className="border-dashed border-white/15">
          <CardContent className="py-12 text-center">
            <Library className="mx-auto h-10 w-10 text-violet-400/80" />
            <h2 className="mt-3 text-base font-semibold text-white">
              No movies match your filters
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-zinc-400">
              {statusFilter === "all" && !watchlistOnly && !searchText
                ? "Your personal library is currently empty. Search TMDB in Discover to add your first movie."
                : "Try clearing your filters or searching for another title."}
            </p>
            <div className="mt-5">
              <Link
                to="/discover"
                className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-500"
              >
                <Compass className="h-4 w-4" />
                Browse Discover
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {!loading && data && data.items.length > 0 && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {data.items.map((entry) => {
              const media = entry.mediaItem;
              const year = formatReleaseYear(media?.releaseDate);
              const runtime = formatRuntime(media?.runtimeMinutes);

              return (
                <Link
                  key={entry.id}
                  to={`/movies/${entry.mediaItemId}`}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3 transition-all duration-150 hover:border-violet-400/40 hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
                >
                  <div className="relative">
                    <MoviePoster
                      src={media?.posterUrl}
                      alt={media?.title ?? "Movie poster"}
                      className="transition-transform duration-200 group-hover:scale-[1.02]"
                    />
                    {entry.inWatchlist && (
                      <div className="absolute left-2 top-2">
                        <Badge variant="violet" className="bg-[#09090f]/85 backdrop-blur-md">
                          <Bookmark className="h-3 w-3" />
                          Watchlist
                        </Badge>
                      </div>
                    )}
                    {entry.rating !== null && (
                      <div className="absolute bottom-2 right-2">
                        <Badge variant="neutral" className="bg-[#09090f]/85 backdrop-blur-md">
                          <Star className="h-3 w-3 text-amber-300" />
                          {entry.rating.toFixed(1)}
                        </Badge>
                      </div>
                    )}
                  </div>

                  <div className="mt-3 flex flex-1 flex-col justify-between gap-2">
                    <div>
                      <h3 className="line-clamp-2 text-sm font-medium text-white group-hover:text-violet-200">
                        {media?.title ?? "Untitled movie"}
                      </h3>
                      <p className="mt-0.5 text-xs text-zinc-400">
                        {[year, runtime].filter(Boolean).join(" · ") || "Movie"}
                      </p>
                    </div>
                    <Badge variant={LIBRARY_STATUS_BADGE[entry.status]} className="w-fit">
                      {LIBRARY_STATUS_LABELS[entry.status]}
                    </Badge>
                  </div>
                </Link>
              );
            })}
          </div>

          {data.pagination.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-white/[0.08] pt-4">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span className="text-xs text-zinc-400">
                Page {data.pagination.page} of {data.pagination.totalPages} (
                {data.pagination.totalItems} movies)
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={page >= data.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
