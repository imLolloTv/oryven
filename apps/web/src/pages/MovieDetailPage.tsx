import { OryvenApiError } from "@oryven/api-client";
import {
  type LibraryStatus,
  type MovieDetailResponse,
  TMDB_ATTRIBUTION_TEXT,
  type TmdbMoviePreview,
} from "@oryven/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@oryven/ui";
import {
  ArrowLeft,
  Bookmark,
  Calendar,
  Check,
  Clock,
  Film,
  Plus,
  Repeat,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { MoviePoster } from "../components/media/MoviePoster.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { apiClient } from "../lib/api.ts";
import {
  LIBRARY_STATUS_BADGE,
  LIBRARY_STATUS_LABELS,
  LIBRARY_STATUS_OPTIONS,
  formatDisplayDate,
  formatReleaseYear,
  formatRuntime,
  localDateInputToIso,
  toLocalDateInputValue,
} from "../lib/media.ts";

export function MovieDetailPage() {
  const { mediaItemId, tmdbId } = useParams<{ mediaItemId?: string; tmdbId?: string }>();
  const navigate = useNavigate();
  const { markSessionExpired } = useAuth();

  const [detail, setDetail] = useState<MovieDetailResponse | null>(null);
  const [preview, setPreview] = useState<TmdbMoviePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const skipNextLoadForIdRef = useRef<string | null>(null);

  // Personal library form state
  const [status, setStatus] = useState<LibraryStatus>("planned");
  const [inWatchlist, setInWatchlist] = useState(false);
  const [ratingInput, setRatingInput] = useState("");
  const [notesInput, setNotesInput] = useState("");
  const [savingLibrary, setSavingLibrary] = useState(false);
  const [libraryFeedback, setLibraryFeedback] = useState<string | null>(null);

  // Watch logging form state
  const [watchedDate, setWatchedDate] = useState(() => toLocalDateInputValue());
  const [isRewatch, setIsRewatch] = useState(false);
  const [markCompleted, setMarkCompleted] = useState(true);
  const [watchNotes, setWatchNotes] = useState("");
  const [loggingWatch, setLoggingWatch] = useState(false);
  const [watchFeedback, setWatchFeedback] = useState<string | null>(null);
  const [deletingActivityId, setDeletingActivityId] = useState<string | null>(null);

  const syncFormFromDetail = useCallback((loaded: MovieDetailResponse) => {
    if (loaded.libraryEntry) {
      setStatus(loaded.libraryEntry.status);
      setInWatchlist(loaded.libraryEntry.inWatchlist);
      setRatingInput(loaded.libraryEntry.rating !== null ? String(loaded.libraryEntry.rating) : "");
      setNotesInput(loaded.libraryEntry.notes ?? "");
    } else {
      setStatus("planned");
      setInWatchlist(false);
      setRatingInput("");
      setNotesInput("");
    }
    setIsRewatch(loaded.watchCount > 0);
  }, []);

  const loadMovie = useCallback(async () => {
    if (mediaItemId && skipNextLoadForIdRef.current === mediaItemId) {
      skipNextLoadForIdRef.current = null;
      return;
    }
    setLoading(true);
    setError(null);
    setLibraryFeedback(null);
    setWatchFeedback(null);
    try {
      if (mediaItemId) {
        const loaded = await apiClient.getMovieDetails(mediaItemId);
        setDetail(loaded);
        setPreview(null);
        syncFormFromDetail(loaded);
      } else if (tmdbId) {
        const fetchedPreview = await apiClient.getTmdbMoviePreview(tmdbId);
        if (fetchedPreview.localMediaItemId) {
          navigate(`/movies/${fetchedPreview.localMediaItemId}`, { replace: true });
          return;
        }
        setPreview(fetchedPreview);
        setDetail(null);
        setStatus("planned");
        setInWatchlist(false);
        setRatingInput("");
        setNotesInput("");
        setIsRewatch(false);
      } else {
        setError("Missing movie identifier.");
      }
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setError(err instanceof OryvenApiError ? err.message : "Failed to load movie details.");
    } finally {
      setLoading(false);
    }
  }, [mediaItemId, tmdbId, navigate, markSessionExpired, syncFormFromDetail]);

  useEffect(() => {
    void loadMovie();
  }, [loadMovie]);

  const ensureImportedLocalId = async (): Promise<string> => {
    if (detail) {
      return detail.item.id;
    }
    if (!tmdbId) {
      throw new Error("Movie identifier is missing.");
    }
    const imported = await apiClient.importTmdbMovie(tmdbId);
    setDetail(imported);
    setPreview(null);
    return imported.item.id;
  };

  const parseRatingValue = (): number | null => {
    const trimmed = ratingInput.trim();
    if (!trimmed) {
      return null;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 10) {
      throw new Error("Rating must be between 0 and 10.");
    }
    return Math.round(parsed * 10) / 10;
  };

  const handleSaveLibrary = async (event: FormEvent) => {
    event.preventDefault();
    setSavingLibrary(true);
    setError(null);
    setLibraryFeedback(null);
    try {
      const rating = parseRatingValue();
      const targetId = await ensureImportedLocalId();
      if (detail?.libraryEntry) {
        await apiClient.updateLibraryEntry(detail.libraryEntry.id, {
          status,
          inWatchlist,
          rating,
          notes: notesInput.trim() ? notesInput.trim() : null,
        });
      } else {
        await apiClient.addLibraryEntry({
          mediaItemId: targetId,
          status,
          inWatchlist,
          rating,
          notes: notesInput.trim() ? notesInput.trim() : null,
        });
      }

      const refreshed = await apiClient.getMovieDetails(targetId);
      setDetail(refreshed);
      syncFormFromDetail(refreshed);
      setLibraryFeedback("Saved to your personal library.");
      if (tmdbId && !mediaItemId) {
        skipNextLoadForIdRef.current = targetId;
        navigate(`/movies/${targetId}`, { replace: true });
      }
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to save library entry.");
    } finally {
      setSavingLibrary(false);
    }
  };

  const handleQuickWatchlist = async () => {
    setSavingLibrary(true);
    setError(null);
    setLibraryFeedback(null);
    try {
      const targetId = await ensureImportedLocalId();
      const nextWatchlist = !inWatchlist;
      if (detail?.libraryEntry) {
        await apiClient.updateLibraryEntry(detail.libraryEntry.id, {
          inWatchlist: nextWatchlist,
        });
      } else {
        await apiClient.addLibraryEntry({
          mediaItemId: targetId,
          status: "planned",
          inWatchlist: nextWatchlist,
        });
      }

      const refreshed = await apiClient.getMovieDetails(targetId);
      setDetail(refreshed);
      syncFormFromDetail(refreshed);
      setLibraryFeedback(nextWatchlist ? "Added to watchlist." : "Removed from watchlist.");
      if (tmdbId && !mediaItemId) {
        skipNextLoadForIdRef.current = targetId;
        navigate(`/movies/${targetId}`, { replace: true });
      }
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to update watchlist.");
    } finally {
      setSavingLibrary(false);
    }
  };

  const handleRemoveFromLibrary = async () => {
    if (!detail?.libraryEntry) {
      return;
    }
    setSavingLibrary(true);
    setError(null);
    setLibraryFeedback(null);
    try {
      await apiClient.deleteLibraryEntry(detail.libraryEntry.id);
      const refreshed = await apiClient.getMovieDetails(detail.item.id);
      setDetail(refreshed);
      syncFormFromDetail(refreshed);
      setLibraryFeedback("Removed from library. Watch history preserved.");
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to remove library entry.");
    } finally {
      setSavingLibrary(false);
    }
  };

  const handleLogWatch = async (event: FormEvent) => {
    event.preventDefault();
    setLoggingWatch(true);
    setError(null);
    setWatchFeedback(null);
    try {
      const targetId = await ensureImportedLocalId();
      await apiClient.logActivity({
        mediaItemId: targetId,
        watchedAt: localDateInputToIso(watchedDate),
        isRewatch,
        notes: watchNotes.trim() ? watchNotes.trim() : null,
        idempotencyKey: crypto.randomUUID(),
        markCompleted,
      });

      setWatchNotes("");
      const refreshed = await apiClient.getMovieDetails(targetId);
      setDetail(refreshed);
      syncFormFromDetail(refreshed);
      setWatchFeedback(
        isRewatch ? "Rewatch logged to your history." : "Watch logged to your history.",
      );
      if (tmdbId && !mediaItemId) {
        skipNextLoadForIdRef.current = targetId;
        navigate(`/movies/${targetId}`, { replace: true });
      }
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to log watch event.");
    } finally {
      setLoggingWatch(false);
    }
  };

  const handleDeleteActivity = async (activityId: string) => {
    if (!detail) {
      return;
    }
    setDeletingActivityId(activityId);
    setError(null);
    try {
      await apiClient.deleteActivity(activityId);
      const refreshed = await apiClient.getMovieDetails(detail.item.id);
      setDetail(refreshed);
      syncFormFromDetail(refreshed);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to delete watch log.");
    } finally {
      setDeletingActivityId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-56 animate-pulse rounded-3xl border border-white/[0.06] bg-white/[0.03]" />
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="h-80 animate-pulse rounded-2xl bg-white/[0.03] lg:col-span-2" />
          <div className="h-80 animate-pulse rounded-2xl bg-white/[0.03]" />
        </div>
      </div>
    );
  }

  const movie = detail
    ? {
        title: detail.item.title,
        originalTitle: detail.item.originalTitle,
        overview: detail.item.overview,
        releaseDate: detail.item.releaseDate,
        posterUrl: detail.item.posterUrl,
        backdropUrl: detail.item.backdropUrl,
        runtimeMinutes: detail.item.movieDetails?.runtimeMinutes ?? null,
        tagline: detail.item.movieDetails?.tagline ?? null,
        genres: detail.genres,
        directors: detail.directors,
        cast: detail.cast,
        attribution: detail.attribution,
      }
    : preview
      ? {
          title: preview.title,
          originalTitle: preview.originalTitle,
          overview: preview.overview,
          releaseDate: preview.releaseDate,
          posterUrl: preview.posterUrl,
          backdropUrl: preview.backdropUrl,
          runtimeMinutes: preview.runtimeMinutes,
          tagline: preview.tagline,
          genres: preview.genres,
          directors: preview.directors,
          cast: preview.cast,
          attribution: preview.attribution,
        }
      : null;

  if (!movie) {
    return (
      <div className="space-y-4">
        <Link
          to="/discover"
          className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Discover
        </Link>
        <Card className="border-rose-500/30 bg-rose-950/20">
          <CardHeader>
            <CardTitle className="text-rose-200">Unable to load movie</CardTitle>
            <CardDescription className="text-rose-200/80">
              {error ?? "Movie could not be found."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button type="button" variant="secondary" onClick={() => void loadMovie()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const releaseYear = formatReleaseYear(movie.releaseDate);
  const runtime = formatRuntime(movie.runtimeMinutes);

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <Link
          to={detail?.libraryEntry ? "/library" : "/discover"}
          className="inline-flex items-center gap-2 text-sm text-zinc-400 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          {detail?.libraryEntry ? "Back to Library" : "Back to Discover"}
        </Link>

        <Button
          type="button"
          variant={inWatchlist ? "primary" : "secondary"}
          size="sm"
          disabled={savingLibrary}
          onClick={() => void handleQuickWatchlist()}
        >
          <Bookmark className="h-4 w-4" />
          {inWatchlist ? "In Watchlist" : "Add to Watchlist"}
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/30 bg-rose-950/25 p-4 text-sm text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Hero Backdrop + Core Metadata */}
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.1] bg-[#0e0e18]">
        {movie.backdropUrl && (
          <div className="pointer-events-none absolute inset-0">
            <img
              src={movie.backdropUrl}
              alt=""
              className="h-full w-full object-cover opacity-25 blur-[2px]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#09090f] via-[#09090f]/80 to-[#09090f]/60" />
          </div>
        )}

        <div className="relative flex flex-col gap-6 p-6 sm:flex-row sm:p-8">
          <div className="w-40 shrink-0 sm:w-48">
            <MoviePoster src={movie.posterUrl} alt={movie.title} className="shadow-2xl" />
          </div>

          <div className="flex flex-1 flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {detail?.libraryEntry ? (
                  <Badge variant={LIBRARY_STATUS_BADGE[detail.libraryEntry.status]}>
                    {LIBRARY_STATUS_LABELS[detail.libraryEntry.status]}
                  </Badge>
                ) : (
                  <Badge variant="neutral">Not in library yet</Badge>
                )}
                <Badge variant="violet">
                  <Film className="h-3.5 w-3.5" />
                  {detail ? `${detail.watchCount} watches` : "0 watches"}
                </Badge>
                {releaseYear && (
                  <Badge variant="neutral">
                    <Calendar className="h-3 w-3" />
                    {releaseYear}
                  </Badge>
                )}
                {runtime && (
                  <Badge variant="neutral">
                    <Clock className="h-3 w-3" />
                    {runtime}
                  </Badge>
                )}
              </div>

              <div>
                <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                  {movie.title}
                </h1>
                {movie.originalTitle && movie.originalTitle !== movie.title && (
                  <p className="mt-1 text-sm text-zinc-400">{movie.originalTitle}</p>
                )}
                {movie.tagline && (
                  <p className="mt-2 text-sm italic text-violet-200/85">“{movie.tagline}”</p>
                )}
              </div>

              {movie.genres.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {movie.genres.map((genre) => (
                    <span
                      key={genre.slug}
                      className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-zinc-300"
                    >
                      {genre.name}
                    </span>
                  ))}
                </div>
              )}

              {movie.overview && (
                <p className="max-w-3xl text-sm leading-relaxed text-zinc-200">{movie.overview}</p>
              )}
            </div>

            {movie.directors.length > 0 && (
              <div className="border-t border-white/[0.08] pt-3 text-xs text-zinc-300">
                <span className="text-zinc-400">Directed by </span>
                <span className="font-medium text-white">
                  {movie.directors.map((d) => d.name).join(", ")}
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Personal Controls & Watch Logging */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Library Card */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Personal Library</CardTitle>
              {detail?.libraryEntry && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={savingLibrary}
                  onClick={() => void handleRemoveFromLibrary()}
                >
                  <Trash2 className="h-4 w-4 text-rose-300" />
                  Remove
                </Button>
              )}
            </div>
            <CardDescription>
              Private status, 0–10 rating, watchlist toggle, and personal notes.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={(e) => void handleSaveLibrary(e)} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="library-status"
                    className="block text-xs font-medium text-zinc-300"
                  >
                    Status
                  </label>
                  <select
                    id="library-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as LibraryStatus)}
                    className="w-full rounded-xl border border-white/10 bg-[#09090f] px-3.5 py-2.5 text-sm text-white focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/40"
                  >
                    {LIBRARY_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="library-rating"
                    className="block text-xs font-medium text-zinc-300"
                  >
                    Personal rating (0–10)
                  </label>
                  <div className="relative">
                    <Star className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-amber-300/80" />
                    <input
                      id="library-rating"
                      type="number"
                      min={0}
                      max={10}
                      step={0.5}
                      value={ratingInput}
                      onChange={(e) => setRatingInput(e.target.value)}
                      placeholder="e.g. 8.5"
                      className="w-full rounded-xl border border-white/10 bg-[#09090f] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/40"
                    />
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-zinc-200">
                <input
                  type="checkbox"
                  checked={inWatchlist}
                  onChange={(e) => setInWatchlist(e.target.checked)}
                  className="h-4 w-4 rounded border-white/20 bg-[#09090f] text-violet-500 focus:ring-violet-400"
                />
                Keep on Watchlist
              </label>

              <div className="space-y-1.5">
                <label htmlFor="library-notes" className="block text-xs font-medium text-zinc-300">
                  Private notes
                </label>
                <textarea
                  id="library-notes"
                  rows={3}
                  maxLength={10000}
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="Write private thoughts, reminders, or viewing context…"
                  className="w-full rounded-xl border border-white/10 bg-[#09090f] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/40"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={savingLibrary}>
                  <Plus className="h-4 w-4" />
                  {savingLibrary
                    ? "Saving…"
                    : detail?.libraryEntry
                      ? "Save changes"
                      : "Add to library"}
                </Button>
                {libraryFeedback && (
                  <span className="inline-flex items-center gap-1.5 text-sm text-emerald-300">
                    <Check className="h-4 w-4" />
                    {libraryFeedback}
                  </span>
                )}
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Log Watch / Rewatch Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Repeat className="h-4 w-4 text-violet-400" />
              Log Watch / Rewatch
            </CardTitle>
            <CardDescription>
              Every watch creates a distinct immutable entry in your timeline without overwriting
              earlier viewings.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            <form onSubmit={(e) => void handleLogWatch(e)} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="watch-date" className="block text-xs font-medium text-zinc-300">
                    Watch date
                  </label>
                  <input
                    id="watch-date"
                    type="date"
                    required
                    value={watchedDate}
                    onChange={(e) => setWatchedDate(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#09090f] px-3.5 py-2.5 text-sm text-white focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/40"
                  />
                </div>

                <div className="flex flex-col justify-end gap-2 pb-1">
                  <label className="flex items-center gap-2 text-sm text-zinc-200">
                    <input
                      type="checkbox"
                      checked={isRewatch}
                      onChange={(e) => setIsRewatch(e.target.checked)}
                      className="h-4 w-4 rounded border-white/20 bg-[#09090f] text-violet-500 focus:ring-violet-400"
                    />
                    Mark as rewatch
                  </label>

                  <label className="flex items-center gap-2 text-sm text-zinc-200">
                    <input
                      type="checkbox"
                      checked={markCompleted}
                      onChange={(e) => setMarkCompleted(e.target.checked)}
                      className="h-4 w-4 rounded border-white/20 bg-[#09090f] text-violet-500 focus:ring-violet-400"
                    />
                    Mark library entry Completed
                  </label>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="watch-notes" className="block text-xs font-medium text-zinc-300">
                  Watch notes (optional)
                </label>
                <input
                  id="watch-notes"
                  type="text"
                  maxLength={10000}
                  value={watchNotes}
                  onChange={(e) => setWatchNotes(e.target.value)}
                  placeholder="IMAX screening, director’s cut, watched with friends…"
                  className="w-full rounded-xl border border-white/10 bg-[#09090f] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/40"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={loggingWatch}>
                  {loggingWatch ? "Logging…" : isRewatch ? "Log rewatch" : "Log watch"}
                </Button>
                {watchFeedback && (
                  <span className="inline-flex items-center gap-1.5 text-sm text-emerald-300">
                    <Check className="h-4 w-4" />
                    {watchFeedback}
                  </span>
                )}
              </div>
            </form>

            {detail && detail.recentActivities.length > 0 && (
              <div className="space-y-2.5 border-t border-white/[0.08] pt-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Your watches for this film
                  </h3>
                  <Link to="/history" className="text-xs text-violet-300 hover:text-violet-200">
                    Full history →
                  </Link>
                </div>

                <ul className="space-y-2">
                  {detail.recentActivities.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-sm"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-zinc-100">
                            {formatDisplayDate(entry.watchedAt)}
                          </span>
                          {entry.isRewatch && <Badge variant="violet">Rewatch</Badge>}
                        </div>
                        {entry.notes && (
                          <p className="truncate text-xs text-zinc-400">{entry.notes}</p>
                        )}
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label="Delete watch entry"
                        disabled={deletingActivityId === entry.id}
                        onClick={() => void handleDeleteActivity(entry.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-300" />
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Top Cast */}
      {movie.cast.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-4 w-4 text-violet-400" />
              Cast
            </CardTitle>
            <CardDescription>Principal billed cast synced from TMDB.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
              {movie.cast.map((person) => (
                <div
                  key={`${person.name}-${person.orderIndex}`}
                  className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5"
                >
                  {person.profileUrl ? (
                    <img
                      src={person.profileUrl}
                      alt={person.name}
                      loading="lazy"
                      className="h-11 w-11 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-xs font-semibold text-violet-200">
                      {person.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-white">{person.name}</div>
                    {person.characterName && (
                      <div className="truncate text-[11px] text-zinc-400">
                        {person.characterName}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <footer className="border-t border-white/[0.06] pt-4 text-xs text-zinc-500">
        {movie.attribution || TMDB_ATTRIBUTION_TEXT}
      </footer>
    </div>
  );
}
