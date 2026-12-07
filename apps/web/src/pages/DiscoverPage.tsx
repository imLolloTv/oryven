import { OryvenApiError } from "@oryven/api-client";
import {
  type DiscoverMediaTypeFilter,
  type DiscoverSearchResponse,
  TMDB_ATTRIBUTION_TEXT,
} from "@oryven/shared";
import {
  Button,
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
  Compass,
  Copy,
  ExternalLink,
  Film,
  Search,
  Sparkles,
  Tv,
  X,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { MediaCard } from "../components/media/MediaCard.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { apiClient } from "../lib/api.ts";
import { formatReleaseYear } from "../lib/media.ts";

const MEDIA_TYPE_TABS = [
  { value: "all" as const, label: "All", icon: <Sparkles className="h-3.5 w-3.5" /> },
  { value: "movie" as const, label: "Movies", icon: <Film className="h-3.5 w-3.5" /> },
  { value: "tv_show" as const, label: "TV Shows", icon: <Tv className="h-3.5 w-3.5" /> },
];

function parseMediaType(raw: string | null): DiscoverMediaTypeFilter {
  if (raw === "movie" || raw === "tv_show") return raw;
  return "all";
}

export function DiscoverPage() {
  const { markSessionExpired } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const activeQuery = searchParams.get("q")?.trim() ?? "";
  const activeType = parseMediaType(searchParams.get("type"));
  const activeYearRaw = searchParams.get("year")?.trim() ?? "";
  const activePage = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);

  const [queryInput, setQueryInput] = useState(activeQuery);
  const [yearInput, setYearInput] = useState(activeYearRaw);
  const [results, setResults] = useState<DiscoverSearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadResults = useCallback(
    async (q: string, type: DiscoverMediaTypeFilter, page: number, yearStr: string) => {
      setLoading(true);
      setError(null);
      try {
        if (!q) {
          const trending = await apiClient.getTrendingDiscover({ type, page });
          setResults(trending);
        } else {
          const yearNum = yearStr ? Number.parseInt(yearStr, 10) : undefined;
          const data = await apiClient.searchDiscover({
            q,
            type,
            page,
            year: yearNum && Number.isFinite(yearNum) ? yearNum : undefined,
          });
          setResults(data);
        }
      } catch (err) {
        if (err instanceof OryvenApiError && err.status === 401) {
          markSessionExpired();
          return;
        }
        setResults(null);
        setError(
          err instanceof OryvenApiError
            ? err.message
            : "Failed to query TMDB catalog. Please try again.",
        );
      } finally {
        setLoading(false);
      }
    },
    [markSessionExpired],
  );

  useEffect(() => {
    setQueryInput(activeQuery);
    setYearInput(activeYearRaw);
    void loadResults(activeQuery, activeType, activePage, activeYearRaw);
  }, [activeQuery, activeType, activePage, activeYearRaw, loadResults]);

  const updateParams = (next: {
    q?: string;
    type?: DiscoverMediaTypeFilter;
    year?: string;
    page?: number;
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
      {/* Header */}
      <header className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight text-[#f4f4f6] sm:text-3xl">
          Discover
        </h1>
        <p className="text-sm text-[#9c9caa]">
          Search movies and TV shows on TMDB, inspect cast and details, and add films to your
          personal library.
        </p>
      </header>

      {/* Unified Search & Filter Controls */}
      <div className="space-y-4">
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <label htmlFor="discover-query" className="block text-xs font-medium text-[#9c9caa]">
              Search movies and TV shows
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b6b7a]" />
              <Input
                id="discover-query"
                name="q"
                type="search"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder="Search by title (e.g. Inception, Severance, Arrival)…"
                className="pl-10 pr-9"
              />
              {queryInput && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={clearSearch}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-md p-1 text-[#6b6b7a] hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="w-full space-y-1.5 sm:w-28">
            <label htmlFor="discover-year" className="block text-xs font-medium text-[#9c9caa]">
              Year
            </label>
            <Input
              id="discover-year"
              name="year"
              type="number"
              min={1874}
              max={2100}
              value={yearInput}
              onChange={(e) => setYearInput(e.target.value)}
              placeholder="Any"
            />
          </div>

          <Button type="submit" size="lg" disabled={loading} className="h-[42px]">
            <Search className="h-4 w-4" />
            {loading ? "Searching…" : "Search"}
          </Button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            ariaLabel="Filter by media type"
            items={MEDIA_TYPE_TABS}
            value={activeType}
            onChange={(nextType) => updateParams({ type: nextType, page: 1 })}
          />

          {!loading && results && results.items.length > 0 && (
            <p className="text-xs text-[#9c9caa]">
              {isTrendingView ? (
                <span>Trending this week</span>
              ) : (
                <span>
                  {results.pagination.totalItems.toLocaleString()} results for “{activeQuery}”
                </span>
              )}
            </p>
          )}
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-2xl border border-[#d96b6b]/30 bg-[#d96b6b]/10 p-4 text-sm text-[#f7d4d4] sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#eba1a1]" />
            <span>{error}</span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadResults(activeQuery, activeType, activePage, activeYearRaw)}
          >
            Retry
          </Button>
        </div>
      )}

      {/* Loading Skeletons */}
      {loading && (
        <div
          aria-label="Loading search results"
          className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
        >
          {["d1", "d2", "d3", "d4", "d5", "d6", "d7", "d8", "d9", "d10"].map((key) => (
            <PosterSkeleton key={key} />
          ))}
        </div>
      )}

      {/* Empty Results */}
      {!loading && !error && results && results.items.length === 0 && (
        <EmptyState
          icon={<Compass className="h-5 w-5" />}
          title={activeQuery ? `No results found for “${activeQuery}”` : "Search the TMDB catalog"}
          description={
            activeQuery
              ? "Try a different title, switch media type, or clear the release year filter."
              : "Enter a movie or TV show title above to explore the TMDB catalog."
          }
          action={
            activeQuery ? (
              <Button variant="secondary" size="sm" onClick={clearSearch}>
                Clear filters
              </Button>
            ) : undefined
          }
        />
      )}

      {/* Results Grid */}
      {!loading && results && results.items.length > 0 && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {results.items.map((item) => {
              const year = formatReleaseYear(item.releaseDate);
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
                  key={`${item.mediaType}-${item.tmdbId}`}
                  title={item.title}
                  items={[
                    {
                      id: "open",
                      label: "Open details",
                      icon: <ExternalLink className="h-3.5 w-3.5" />,
                      onSelect: () => navigate(targetHref),
                    },
                    {
                      id: "copy",
                      label: "Copy link",
                      icon: <Copy className="h-3.5 w-3.5" />,
                      onSelect: () => {
                        void navigator.clipboard.writeText(
                          `${window.location.origin}${targetHref}`,
                        );
                        notify("Link copied to clipboard.", "success");
                      },
                    },
                  ]}
                >
                  <MediaCard
                    to={targetHref}
                    title={item.title}
                    subtitle={year ?? (item.mediaType === "tv_show" ? "TV Show" : "Release TBA")}
                    posterUrl={item.posterUrl}
                    mediaType={item.mediaType}
                    rating={item.voteAverage}
                    isLocal={Boolean(item.localMediaItemId)}
                  />
                </ContextMenu>
              );
            })}
          </div>

          <Pagination
            page={results.pagination.page}
            totalPages={results.pagination.totalPages}
            totalItems={results.pagination.totalItems}
            itemLabel="results"
            onPageChange={(nextPage) => updateParams({ page: nextPage })}
          />
        </div>
      )}

      <footer className="border-t border-white/[0.06] pt-4 text-xs text-[#6b6b7a]">
        {results?.attribution ?? TMDB_ATTRIBUTION_TEXT}
      </footer>
    </div>
  );
}
