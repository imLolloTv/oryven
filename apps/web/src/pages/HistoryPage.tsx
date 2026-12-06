import { OryvenApiError } from "@oryven/api-client";
import type { PaginatedActivityResponse } from "@oryven/shared";
import { Badge, Button, Card, CardContent } from "@oryven/ui";
import { Calendar, Clock, Compass, Repeat, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MoviePoster } from "../components/media/MoviePoster.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { apiClient } from "../lib/api.ts";
import { formatDisplayDate, formatReleaseYear } from "../lib/media.ts";

export function HistoryPage() {
  const { markSessionExpired } = useAuth();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PaginatedActivityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.listActivities({ page, pageSize: 20 });
      setData(response);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load watch history.");
    } finally {
      setLoading(false);
    }
  }, [page, markSessionExpired]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleDelete = async (activityId: string) => {
    setDeletingId(activityId);
    setError(null);
    try {
      await apiClient.deleteActivity(activityId);
      await loadHistory();
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to remove watch entry.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-7">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-2">
          <Badge variant="violet">
            <Clock className="h-3.5 w-3.5" />
            Append-Only Timeline
          </Badge>
          <h1 className="text-3xl font-semibold tracking-tight text-white">Watch History</h1>
          <p className="text-sm text-zinc-400">
            Every viewing and rewatch event recorded in chronological order.
          </p>
        </div>

        <Link
          to="/discover"
          className="inline-flex items-center gap-2 rounded-xl border border-violet-400/30 bg-violet-500/15 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-violet-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
        >
          <Compass className="h-4 w-4 text-violet-300" />
          Find a movie to log
        </Link>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/30 bg-rose-950/25 p-4 text-sm text-rose-200"
        >
          <span>{error}</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadHistory()}>
            Retry
          </Button>
        </div>
      )}

      {loading && (
        <div className="space-y-3">
          {["s1", "s2", "s3", "s4", "s5"].map((key) => (
            <div
              key={key}
              className="h-24 animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.02]"
            />
          ))}
        </div>
      )}

      {!loading && !error && data && data.items.length === 0 && (
        <Card className="border-dashed border-white/15">
          <CardContent className="py-12 text-center">
            <Clock className="mx-auto h-10 w-10 text-violet-400/80" />
            <h2 className="mt-3 text-base font-semibold text-white">No watch history yet</h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-zinc-400">
              Open any movie from Discover or your Library to log your first watch or rewatch.
            </p>
          </CardContent>
        </Card>
      )}

      {!loading && data && data.items.length > 0 && (
        <div className="space-y-4">
          <ul className="space-y-3">
            {data.items.map((entry) => {
              const year = formatReleaseYear(entry.mediaItem?.releaseDate);
              return (
                <li
                  key={entry.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 sm:flex-row sm:items-center"
                >
                  <div className="flex items-center gap-4">
                    <Link to={`/movies/${entry.mediaItemId}`} className="w-14 shrink-0">
                      <MoviePoster
                        src={entry.mediaItem?.posterUrl}
                        alt={entry.mediaItem?.title ?? "Movie poster"}
                      />
                    </Link>

                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/movies/${entry.mediaItemId}`}
                          className="text-base font-medium text-white hover:text-violet-200"
                        >
                          {entry.mediaItem?.title ?? "Movie"}
                        </Link>
                        {year && <span className="text-xs text-zinc-400">({year})</span>}
                        {entry.isRewatch && (
                          <Badge variant="violet">
                            <Repeat className="h-3 w-3" />
                            Rewatch
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-xs text-zinc-400">
                        <Calendar className="h-3.5 w-3.5 text-violet-300/80" />
                        <span>Watched {formatDisplayDate(entry.watchedAt)}</span>
                      </div>

                      {entry.notes && <p className="text-sm text-zinc-300">{entry.notes}</p>}
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={deletingId === entry.id}
                    onClick={() => void handleDelete(entry.id)}
                  >
                    <Trash2 className="h-4 w-4 text-rose-300" />
                    {deletingId === entry.id ? "Removing…" : "Delete"}
                  </Button>
                </li>
              );
            })}
          </ul>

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
                {data.pagination.totalItems} watches)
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
