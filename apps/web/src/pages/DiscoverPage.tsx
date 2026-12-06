import { OryvenApiError } from "@oryven/api-client";
import { TMDB_ATTRIBUTION_TEXT, type TmdbSearchResponse } from "@oryven/shared";
import { Badge, Button, Card, CardContent } from "@oryven/ui";
import { AlertCircle, CheckCircle2, Compass, Search, Star } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MoviePoster } from "../components/media/MoviePoster.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { apiClient } from "../lib/api.ts";
import { formatReleaseYear } from "../lib/media.ts";

export function DiscoverPage() {
  const { markSessionExpired } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialQuery = searchParams.get("q") ?? "";
  const initialYear = searchParams.get("year") ?? "";
  const initialPage = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);

  const [queryInput, setQueryInput] = useState(initialQuery);
  const [yearInput, setYearInput] = useState(initialYear);
  const [results, setResults] = useState<TmdbSearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeQuery = searchParams.get("q")?.trim() ?? "";
  const activeYearRaw = searchParams.get("year")?.trim() ?? "";
  const activePage = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);

  const runSearch = useCallback(
    async (q: string, page: number, yearStr: string) => {
      if (!q) {
        setResults(null);
        setError(null);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const yearNum = yearStr ? Number.parseInt(yearStr, 10) : undefined;
        const data = await apiClient.searchMovies({
          q,
          page,
          year: yearNum && Number.isFinite(yearNum) ? yearNum : undefined,
        });
        setResults(data);
      } catch (err) {
        if (err instanceof OryvenApiError && err.status === 401) {
          markSessionExpired();
          return;
        }
        setResults(null);
        setError(
          err instanceof OryvenApiError
            ? err.message
            : "Failed to query TMDB movie catalog. Please try again.",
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
    void runSearch(activeQuery, activePage, activeYearRaw);
  }, [activeQuery, activePage, activeYearRaw, runSearch]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedQuery = queryInput.trim();
    if (!trimmedQuery) {
      setSearchParams({});
      return;
    }
    const nextParams: Record<string, string> = { q: trimmedQuery, page: "1" };
    if (yearInput.trim()) {
      nextParams.year = yearInput.trim();
    }
    setSearchParams(nextParams);
  };

  const goToPage = (nextPage: number) => {
    const nextParams: Record<string, string> = {
      q: activeQuery,
      page: String(nextPage),
    };
    if (activeYearRaw) {
      nextParams.year = activeYearRaw;
    }
    setSearchParams(nextParams);
  };

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <Badge variant="violet">
          <Compass className="h-3.5 w-3.5" />
          TMDB Movie Discovery
        </Badge>
        <h1 className="text-3xl font-semibold tracking-tight text-white">Discover Movies</h1>
        <p className="text-sm text-zinc-400">
          Search films from TMDB, inspect full cast and crew details, and import titles into your
          personal Oryven catalog.
        </p>
      </div>

      {/* Search Bar */}
      <Card>
        <CardContent className="pt-5">
          <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1.5">
              <label htmlFor="discover-query" className="block text-xs font-medium text-zinc-300">
                Movie title
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
                <input
                  id="discover-query"
                  name="q"
                  type="search"
                  value={queryInput}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder="Search films (e.g. Inception, Arrival, Spirited Away)…"
                  className="w-full rounded-xl border border-white/10 bg-[#09090f] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/40"
                />
              </div>
            </div>

            <div className="w-full space-y-1.5 sm:w-32">
              <label htmlFor="discover-year" className="block text-xs font-medium text-zinc-300">
                Year (optional)
              </label>
              <input
                id="discover-year"
                name="year"
                type="number"
                min={1874}
                max={2100}
                value={yearInput}
                onChange={(e) => setYearInput(e.target.value)}
                placeholder="2010"
                className="w-full rounded-xl border border-white/10 bg-[#09090f] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/40"
              />
            </div>

            <Button type="submit" disabled={loading}>
              <Search className="h-4 w-4" />
              {loading ? "Searching…" : "Search"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Error Banner */}
      {error && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-2xl border border-rose-500/30 bg-rose-950/25 p-4 text-sm text-rose-200 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
            <span>{error}</span>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void runSearch(activeQuery, activePage, activeYearRaw)}
          >
            Retry
          </Button>
        </div>
      )}

      {/* Initial Empty Prompt */}
      {!activeQuery && !loading && !error && (
        <Card className="border-dashed border-white/15 bg-white/[0.015]">
          <CardContent className="py-12 text-center">
            <Compass className="mx-auto h-10 w-10 text-violet-400/80" />
            <h2 className="mt-3 text-base font-semibold text-white">Search the TMDB catalog</h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-zinc-400">
              Enter any movie title above to explore matching films. Titles are persisted locally to
              your instance only when you inspect or add them.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Loading Skeletons */}
      {loading && (
        <div
          aria-label="Loading search results"
          className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
        >
          {["d1", "d2", "d3", "d4", "d5", "d6", "d7", "d8", "d9", "d10"].map((key) => (
            <div
              key={key}
              className="animate-pulse space-y-2.5 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3"
            >
              <div className="aspect-[2/3] w-full rounded-xl bg-white/[0.06]" />
              <div className="h-4 w-3/4 rounded bg-white/[0.06]" />
              <div className="h-3 w-1/3 rounded bg-white/[0.04]" />
            </div>
          ))}
        </div>
      )}

      {/* Empty Search Results */}
      {!loading && !error && results && results.items.length === 0 && (
        <Card className="border-dashed border-white/15">
          <CardContent className="py-10 text-center">
            <h2 className="text-base font-semibold text-white">
              No movies found for "{activeQuery}"
            </h2>
            <p className="mt-1.5 text-sm text-zinc-400">
              Try a broader title or clear the year filter.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Search Results Grid */}
      {!loading && results && results.items.length > 0 && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
            <span>
              Showing page {results.pagination.page} of {Math.max(1, results.pagination.totalPages)}{" "}
              ({results.pagination.totalItems} results)
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {results.items.map((movie) => {
              const year = formatReleaseYear(movie.releaseDate);
              const targetHref = movie.localMediaItemId
                ? `/movies/${movie.localMediaItemId}`
                : `/movies/tmdb/${movie.tmdbId}`;

              return (
                <Link
                  key={movie.tmdbId}
                  to={targetHref}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3 transition-all duration-150 hover:border-violet-400/40 hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
                >
                  <div className="relative">
                    <MoviePoster
                      src={movie.posterUrl}
                      alt={movie.title}
                      className="transition-transform duration-200 group-hover:scale-[1.02]"
                    />
                    {movie.localMediaItemId && (
                      <div className="absolute left-2 top-2">
                        <Badge variant="success" className="bg-[#09090f]/85 backdrop-blur-md">
                          <CheckCircle2 className="h-3 w-3" />
                          Local
                        </Badge>
                      </div>
                    )}
                    {movie.voteAverage !== null && (
                      <div className="absolute bottom-2 right-2">
                        <Badge variant="neutral" className="bg-[#09090f]/85 backdrop-blur-md">
                          <Star className="h-3 w-3 text-amber-300" />
                          {movie.voteAverage.toFixed(1)}
                        </Badge>
                      </div>
                    )}
                  </div>

                  <div className="mt-3 space-y-1">
                    <h3 className="line-clamp-2 text-sm font-medium text-white group-hover:text-violet-200">
                      {movie.title}
                    </h3>
                    <p className="text-xs text-zinc-400">{year ?? "Release TBA"}</p>
                  </div>
                </Link>
              );
            })}
          </div>

          {/* Pagination */}
          {results.pagination.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-white/[0.08] pt-4">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={activePage <= 1}
                onClick={() => goToPage(activePage - 1)}
              >
                Previous
              </Button>
              <span className="text-xs text-zinc-400">
                Page {results.pagination.page} of {results.pagination.totalPages}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={activePage >= results.pagination.totalPages}
                onClick={() => goToPage(activePage + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      )}

      <footer className="border-t border-white/[0.06] pt-4 text-xs text-zinc-500">
        {results?.attribution ?? TMDB_ATTRIBUTION_TEXT}
      </footer>
    </div>
  );
}
