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
  DatePicker,
  Dialog,
  EmptyState,
  Skeleton,
  Tabs,
  Textarea,
  useToast,
} from "@oryven/ui";
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  ChevronDown,
  Clock,
  Film,
  FolderPlus,
  Repeat,
  Star,
  Trash2,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AddToCollectionDialog } from "../components/media/AddToCollectionDialog.tsx";
import { LogActivityModal } from "../components/media/LogActivityModal.tsx";
import { MediaActivityTab } from "../components/media/MediaActivityTab.tsx";
import { MediaCastSection, MediaDetailHero } from "../components/media/MediaDetailLayout.tsx";
import { MediaExtrasSection } from "../components/media/MediaExtrasSection.tsx";
import {
  CompactPersonalControls,
  QuickStatusMenu,
} from "../components/media/PersonalTrackingControls.tsx";
import { PlaybackProgressControl } from "../components/media/PlaybackProgressControl.tsx";
import { PluginMediaDetailSections } from "../components/plugins/PluginMediaDetailSections.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useDocumentTitle } from "../hooks/useDocumentTitle.ts";
import { useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";
import {
  formatDisplayDate,
  formatReleaseYear,
  formatRuntime,
  LIBRARY_STATUS_BADGE,
  LIBRARY_STATUS_LABELS,
  localDateInputToIso,
  toLocalDateInputValue,
} from "../lib/media.ts";
import { useRealtimeRefresh } from "../realtime/RealtimeContext.tsx";

export function MovieDetailPage() {
  const { mediaItemId, tmdbId } = useParams<{ mediaItemId?: string; tmdbId?: string }>();
  const navigate = useNavigate();
  const { markSessionExpired } = useAuth();
  const { t, locale } = useI18n();
  const { notify } = useToast();

  const [detail, setDetail] = useState<MovieDetailResponse | null>(null);
  const [preview, setPreview] = useState<TmdbMoviePreview | null>(null);
  useDocumentTitle(detail?.item.title ?? preview?.title);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const skipNextLoadForIdRef = useRef<string | null>(null);

  // Personal library state
  const [status, setStatus] = useState<LibraryStatus>("planned");
  const [inWatchlist, setInWatchlist] = useState(false);
  const [ratingValue, setRatingValue] = useState<number | null>(null);
  const [notesInput, setNotesInput] = useState("");
  const [savingLibrary, setSavingLibrary] = useState(false);

  // Watch logging dialog state
  const [watchDialogOpen, setWatchDialogOpen] = useState(false);
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [detailTab, setDetailTab] = useState<"overview" | "activity">("overview");
  const [collectionDialogOpen, setCollectionDialogOpen] = useState(false);
  const [watchedDate, setWatchedDate] = useState(() => toLocalDateInputValue());
  const [dateUnknown, setDateUnknown] = useState(false);
  const [isRewatch, setIsRewatch] = useState(false);
  const [markCompleted, setMarkCompleted] = useState(true);
  const [watchNotes, setWatchNotes] = useState("");
  const [loggingWatch, setLoggingWatch] = useState(false);
  const [deletingActivityId, setDeletingActivityId] = useState<string | null>(null);

  const syncFormFromDetail = useCallback((loaded: MovieDetailResponse) => {
    if (loaded.libraryEntry) {
      setStatus(loaded.libraryEntry.status);
      setInWatchlist(loaded.libraryEntry.inWatchlist);
      setRatingValue(loaded.libraryEntry.rating);
      setNotesInput(loaded.libraryEntry.notes ?? "");
    } else {
      setStatus("planned");
      setInWatchlist(false);
      setRatingValue(null);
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
        setRatingValue(null);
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

  useRealtimeRefresh(["activity", "library", "media"], loadMovie);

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

  const statusDisplayLabel = (s: LibraryStatus) => {
    switch (s) {
      case "in_progress":
        return t("common.inProgress");
      case "completed":
        return t("common.completed");
      case "paused":
        return t("common.onHold");
      case "dropped":
        return t("common.dropped");
      default:
        return t("common.planned");
    }
  };

  const handleQuickStatusChange = async (nextStatus: LibraryStatus) => {
    setSavingLibrary(true);
    setError(null);
    const prevEntry = detail?.libraryEntry ?? null;
    try {
      const targetId = await ensureImportedLocalId();
      const nextWatchlist = nextStatus === "dropped" ? false : inWatchlist;
      let entryId = prevEntry?.id ?? null;
      if (prevEntry) {
        await apiClient.updateLibraryEntry(prevEntry.id, {
          status: nextStatus,
          inWatchlist: nextWatchlist,
        });
      } else {
        const created = await apiClient.addLibraryEntry({
          mediaItemId: targetId,
          status: nextStatus,
          inWatchlist: nextWatchlist,
        });
        entryId = created.id;
      }

      const refreshed = await apiClient.getMovieDetails(targetId);
      setDetail(refreshed);
      syncFormFromDetail(refreshed);
      notify(
        t("detail.statusUpdatedToast", { status: statusDisplayLabel(nextStatus) }),
        "success",
        {
          action: {
            label: t("detail.undo"),
            onClick: () => {
              void (async () => {
                try {
                  if (prevEntry) {
                    await apiClient.updateLibraryEntry(prevEntry.id, {
                      status: prevEntry.status,
                      inWatchlist: prevEntry.inWatchlist,
                    });
                  } else if (entryId) {
                    await apiClient.deleteLibraryEntry(entryId);
                  }
                  const restored = await apiClient.getMovieDetails(targetId);
                  setDetail(restored);
                  syncFormFromDetail(restored);
                  notify(t("detail.statusRestoredToast"), "info");
                } catch {
                  // ignore undo failure
                }
              })();
            },
          },
        },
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
      const message = err instanceof Error ? err.message : "Failed to update status.";
      setError(message);
      notify(message, "error");
    } finally {
      setSavingLibrary(false);
    }
  };

  const handleInlineRatingSave = async (nextRating: number | null) => {
    setSavingLibrary(true);
    setError(null);
    try {
      const targetId = await ensureImportedLocalId();
      if (detail?.libraryEntry) {
        await apiClient.updateLibraryEntry(detail.libraryEntry.id, { rating: nextRating });
      } else {
        await apiClient.addLibraryEntry({
          mediaItemId: targetId,
          status,
          inWatchlist,
          rating: nextRating,
        });
      }
      const refreshed = await apiClient.getMovieDetails(targetId);
      setDetail(refreshed);
      syncFormFromDetail(refreshed);
      notify(
        nextRating !== null
          ? t("detail.ratingSavedToast", { rating: nextRating })
          : t("detail.ratingClearedToast"),
        "success",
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
      const message = err instanceof Error ? err.message : "Failed to save rating.";
      setError(message);
      notify(message, "error");
    } finally {
      setSavingLibrary(false);
    }
  };

  const handleInlineNotesSave = async (nextNotes: string | null) => {
    setSavingLibrary(true);
    setError(null);
    try {
      const targetId = await ensureImportedLocalId();
      if (detail?.libraryEntry) {
        await apiClient.updateLibraryEntry(detail.libraryEntry.id, { notes: nextNotes });
      } else {
        await apiClient.addLibraryEntry({
          mediaItemId: targetId,
          status,
          inWatchlist,
          notes: nextNotes,
        });
      }
      const refreshed = await apiClient.getMovieDetails(targetId);
      setDetail(refreshed);
      syncFormFromDetail(refreshed);
      if (tmdbId && !mediaItemId) {
        skipNextLoadForIdRef.current = targetId;
        navigate(`/movies/${targetId}`, { replace: true });
      }
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : "Failed to save notes.";
      setError(message);
      notify(message, "error");
    } finally {
      setSavingLibrary(false);
    }
  };

  const handleQuickWatchlist = async () => {
    setSavingLibrary(true);
    setError(null);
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
      const msg = nextWatchlist
        ? t("detail.addedToWatchlistToast")
        : t("detail.removedFromWatchlistToast");
      notify(msg, "success");
      if (tmdbId && !mediaItemId) {
        skipNextLoadForIdRef.current = targetId;
        navigate(`/movies/${targetId}`, { replace: true });
      }
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : "Failed to update watchlist.";
      setError(message);
      notify(message, "error");
    } finally {
      setSavingLibrary(false);
    }
  };

  const handleRemoveFromLibrary = async () => {
    if (!detail?.libraryEntry) return;
    setSavingLibrary(true);
    setError(null);
    try {
      await apiClient.deleteLibraryEntry(detail.libraryEntry.id);
      const refreshed = await apiClient.getMovieDetails(detail.item.id);
      setDetail(refreshed);
      syncFormFromDetail(refreshed);
      notify(t("detail.removedFromLibraryToast"), "info");
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : "Failed to remove library entry.";
      setError(message);
      notify(message, "error");
    } finally {
      setSavingLibrary(false);
    }
  };

  const handleLogWatch = async (event: FormEvent) => {
    event.preventDefault();
    setLoggingWatch(true);
    setError(null);
    try {
      const targetId = await ensureImportedLocalId();
      await apiClient.logActivity({
        mediaItemId: targetId,
        watchedAt: dateUnknown ? null : localDateInputToIso(watchedDate),
        watchedTimeKnown: false,
        isRewatch,
        notes: watchNotes.trim() ? watchNotes.trim() : null,
        idempotencyKey: crypto.randomUUID(),
        markCompleted,
      });

      setWatchNotes("");
      setDateUnknown(false);
      setWatchDialogOpen(false);
      const refreshed = await apiClient.getMovieDetails(targetId);
      setDetail(refreshed);
      syncFormFromDetail(refreshed);
      notify(isRewatch ? "Rewatch logged to history." : "Watch logged to history.", "success");
      if (tmdbId && !mediaItemId) {
        skipNextLoadForIdRef.current = targetId;
        navigate(`/movies/${targetId}`, { replace: true });
      }
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : "Failed to log watch event.";
      setError(message);
      notify(message, "error");
    } finally {
      setLoggingWatch(false);
    }
  };

  const handleDeleteActivity = async (activityId: string) => {
    if (!detail) return;
    setDeletingActivityId(activityId);
    setError(null);
    try {
      await apiClient.deleteActivity(activityId);
      const refreshed = await apiClient.getMovieDetails(detail.item.id);
      setDetail(refreshed);
      syncFormFromDetail(refreshed);
      notify("Watch entry removed.", "info");
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : "Failed to delete watch log.";
      setError(message);
      notify(message, "error");
    } finally {
      setDeletingActivityId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-80 w-full rounded-2xl" />
        <div className="grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-72 rounded-xl lg:col-span-2" />
          <Skeleton className="h-72 rounded-xl" />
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
          className="inline-flex min-h-9 items-center gap-2 text-xs font-medium text-ink-secondary hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Discover
        </Link>
        <Card className="border-state-crimson/35 bg-state-crimson/10">
          <CardHeader>
            <CardTitle className="text-state-crimson-pale">Unable to load movie</CardTitle>
            <CardDescription className="text-state-crimson-pale/80">
              {error ?? "Movie could not be found."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="secondary" size="sm" onClick={() => void loadMovie()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const releaseYear = formatReleaseYear(movie.releaseDate);
  const runtime = formatRuntime(movie.runtimeMinutes);
  const metaItems = [releaseYear, runtime].filter((v): v is string => Boolean(v));
  const watchCount = detail?.watchCount ?? 0;

  return (
    <div className="space-y-8">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-state-crimson/35 bg-state-crimson/10 p-4 text-sm text-state-crimson-pale"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-state-crimson-soft" />
          <span>{error}</span>
        </div>
      )}

      {/* Cinematic Hero */}
      <MediaDetailHero
        breadcrumbs={[
          {
            label: detail?.libraryEntry ? "Library" : "Discover",
            renderLink: (label) => (
              <Link
                to={detail?.libraryEntry ? "/library" : "/discover"}
                className="text-ink-secondary hover:text-ink"
              >
                {label}
              </Link>
            ),
          },
          { label: movie.title },
        ]}
        mediaType="movie"
        title={movie.title}
        originalTitle={movie.originalTitle}
        tagline={movie.tagline}
        overview={movie.overview}
        posterUrl={movie.posterUrl}
        backdropUrl={movie.backdropUrl}
        metaItems={metaItems}
        genres={movie.genres}
        creditsLine={
          movie.directors.length > 0
            ? { label: "Directed by", value: movie.directors.map((d) => d.name).join(", ") }
            : null
        }
        statusSlot={
          <>
            {detail?.libraryEntry && (
              <Badge variant={LIBRARY_STATUS_BADGE[detail.libraryEntry.status]}>
                {LIBRARY_STATUS_LABELS[detail.libraryEntry.status]}
              </Badge>
            )}
            <Badge variant="neutral">
              <Film className="h-3 w-3 text-ink-secondary" />
              {watchCount} {watchCount === 1 ? "watch" : "watches"}
            </Badge>
            {detail?.libraryEntry?.rating !== null &&
              detail?.libraryEntry?.rating !== undefined && (
                <Badge variant="warning">
                  <Star className="h-3 w-3 fill-state-amber text-state-amber" />
                  {detail.libraryEntry.rating.toFixed(1)} / 10
                </Badge>
              )}
          </>
        }
        actionsSlot={
          <>
            <div className="inline-flex items-stretch">
              <Button
                className="rounded-r-none"
                onClick={() => {
                  setWatchedDate(toLocalDateInputValue());
                  setIsRewatch(watchCount > 0);
                  setWatchDialogOpen(true);
                }}
              >
                <Repeat aria-hidden="true" className="h-4 w-4" />
                {watchCount > 0 ? t("detail.logRewatch") : t("detail.markMovieWatched")}
              </Button>
              <Button
                type="button"
                aria-label={t("logModal.button")}
                title={t("logModal.button")}
                className="rounded-l-none border-l border-accent-ink/20 px-2.5"
                onClick={() => setLogModalOpen(true)}
              >
                <ChevronDown aria-hidden="true" className="h-4 w-4" />
              </Button>
            </div>
            <QuickStatusMenu
              currentStatus={detail?.libraryEntry?.status ?? null}
              disabled={savingLibrary}
              onSelectStatus={handleQuickStatusChange}
              onRemoveFromLibrary={detail?.libraryEntry ? handleRemoveFromLibrary : undefined}
            />
            <Button
              variant={inWatchlist ? "subtle" : "secondary"}
              disabled={savingLibrary}
              onClick={() => void handleQuickWatchlist()}
            >
              <Bookmark className={inWatchlist ? "h-4 w-4 fill-current text-ink" : "h-4 w-4"} />
              {inWatchlist ? t("common.watchlist") : t("detail.addToWatchlist")}
            </Button>
            <Button variant="secondary" onClick={() => setCollectionDialogOpen(true)}>
              <FolderPlus className="h-4 w-4" />
              {t("detail.addToCollection")}
            </Button>
          </>
        }
      />

      {/* Detail View Switcher (Overview / Activity) */}
      {detail && (
        <div className="border-b border-ink/[0.08] pb-3">
          <Tabs
            ariaLabel="Movie detail sections"
            value={detailTab}
            onChange={setDetailTab}
            items={[
              { value: "overview", label: t("detail.tabOverview") },
              {
                value: "activity",
                label: t("detail.tabActivity"),
                count: detail.recentActivities.length,
              },
            ]}
          />
        </div>
      )}

      {detailTab === "activity" && detail ? (
        <MediaActivityTab
          mode="movie"
          activities={detail.recentActivities}
          runtimeMinutes={detail.item.movieDetails?.runtimeMinutes ?? null}
          onDeleteActivity={async (activityId) => {
            await handleDeleteActivity(activityId);
          }}
        />
      ) : (
        <>
          {/* Lightweight Personal Controls & Watch History */}
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <CompactPersonalControls
                rating={ratingValue}
                notes={notesInput}
                disabled={savingLibrary}
                onSaveRating={handleInlineRatingSave}
                onSaveNotes={handleInlineNotesSave}
                contextualSlot={
                  detail && (status === "in_progress" || status === "paused") ? (
                    <PlaybackProgressControl
                      compact
                      mediaItemId={detail.item.id}
                      durationMinutes={detail.item.movieDetails?.runtimeMinutes ?? null}
                    />
                  ) : undefined
                }
              />
            </div>

            {/* Watch History for This Film */}
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle>{t("detail.yourWatches")}</CardTitle>
                  <Link
                    to="/history"
                    className="text-xs font-medium text-ink hover:text-accent-hover"
                  >
                    {t("detail.allHistoryLink")}
                  </Link>
                </div>
                <CardDescription>{t("detail.yourWatchesDesc")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {detail && detail.recentActivities.length > 0 ? (
                  <ul className="space-y-2">
                    {detail.recentActivities.map((entry) => (
                      <li
                        key={entry.id}
                        className="flex items-start justify-between gap-3 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-medium text-ink tabular-nums">
                              {formatDisplayDate(entry.watchedAt)}
                            </span>
                            {entry.isRewatch && <Badge variant="accent">Rewatch</Badge>}
                          </div>
                          {entry.notes && (
                            <p className="text-xs leading-relaxed text-ink-secondary">
                              {entry.notes}
                            </p>
                          )}
                        </div>

                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Delete watch entry from ${formatDisplayDate(entry.watchedAt)}`}
                          disabled={deletingActivityId === entry.id}
                          onClick={() => void handleDeleteActivity(entry.id)}
                          className="shrink-0 text-ink-secondary hover:bg-state-crimson/15 hover:text-state-crimson-soft"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState
                    compact
                    icon={<Clock className="h-4 w-4" />}
                    title={t("detail.noWatchesTitle")}
                    description={t("detail.noWatchesDesc")}
                    action={
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setWatchedDate(toLocalDateInputValue());
                          setIsRewatch(false);
                          setWatchDialogOpen(true);
                        }}
                      >
                        {t("detail.markMovieWatched")}
                      </Button>
                    }
                  />
                )}
              </CardContent>
            </Card>
          </div>

          {/* Cast */}
          <MediaCastSection cast={movie.cast} />

          <PluginMediaDetailSections
            mediaType="movie"
            tmdbId={
              tmdbId ??
              detail?.item.externalIds.find((e) => e.provider === "tmdb")?.externalId ??
              null
            }
            mediaId={detail?.item.id ?? mediaItemId ?? null}
            title={movie.title}
          />

          <MediaExtrasSection
            mediaType="movie"
            tmdbId={
              tmdbId ??
              detail?.item.externalIds.find((e) => e.provider === "tmdb")?.externalId ??
              null
            }
          />
        </>
      )}

      <footer className="border-t border-ink/[0.08] pt-4 text-xs text-ink-muted">
        {movie.attribution ?? TMDB_ATTRIBUTION_TEXT}
      </footer>

      {/* Log Watch Dialog */}
      <Dialog
        open={watchDialogOpen}
        onClose={() => setWatchDialogOpen(false)}
        title={isRewatch ? `Log rewatch — ${movie.title}` : `Log watch — ${movie.title}`}
        description="Creates a new entry in your personal watch timeline without overwriting prior watches."
      >
        <form onSubmit={(e) => void handleLogWatch(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="watch-date" className="block text-xs font-medium text-ink-subtle">
              Watch date
            </label>
            <DatePicker
              id="watch-date"
              disabled={dateUnknown}
              value={watchedDate}
              onChange={setWatchedDate}
              locale={locale}
              aria-label="Watch date"
            />
            <label className="flex min-h-8 cursor-pointer items-center gap-2 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={dateUnknown}
                onChange={(e) => setDateUnknown(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-ink/20 bg-canvas-subtle accent-accent"
              />
              Unknown watch date
            </label>
          </div>

          <div className="space-y-2.5">
            <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm text-ink-subtle">
              <input
                type="checkbox"
                checked={isRewatch}
                onChange={(e) => setIsRewatch(e.target.checked)}
                className="h-4 w-4 rounded border-ink/20 bg-canvas-subtle accent-ink"
              />
              Mark as rewatch
            </label>

            <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm text-ink-subtle">
              <input
                type="checkbox"
                checked={markCompleted}
                onChange={(e) => setMarkCompleted(e.target.checked)}
                className="h-4 w-4 rounded border-ink/20 bg-canvas-subtle accent-ink"
              />
              Mark library entry as Completed
            </label>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="watch-notes" className="block text-xs font-medium text-ink-subtle">
              Watch notes (optional)
            </label>
            <Textarea
              id="watch-notes"
              rows={3}
              maxLength={10000}
              value={watchNotes}
              onChange={(e) => setWatchNotes(e.target.value)}
              placeholder={t("logModal.notesPlaceholder")}
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button variant="ghost" onClick={() => setWatchDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={loggingWatch}>
              {loggingWatch ? "Logging…" : isRewatch ? "Save rewatch" : "Save watch"}
            </Button>
          </div>
        </form>
      </Dialog>

      <LogActivityModal
        open={logModalOpen}
        onClose={() => setLogModalOpen(false)}
        mode="movie"
        title={movie.title}
        currentStatus={detail?.libraryEntry?.status ?? null}
        onLogWatch={async (payload) => {
          const targetId = await ensureImportedLocalId();
          await apiClient.logActivity({
            mediaItemId: targetId,
            watchedAt: payload.watchedAt,
            dateUnknown: payload.dateUnknown,
            watchedTimeKnown: payload.watchedTimeKnown,
            source: payload.source,
            notes: payload.notes,
            isRewatch: payload.isRewatch,
          });
          const refreshed = await apiClient.getMovieDetails(targetId);
          setDetail(refreshed);
          syncFormFromDetail(refreshed);
          notify("Activity logged.", "success");
        }}
        onChangeStatus={async (nextStatus) => {
          const targetId = await ensureImportedLocalId();
          if (detail?.libraryEntry) {
            await apiClient.updateLibraryEntry(detail.libraryEntry.id, {
              status: nextStatus,
              inWatchlist: nextStatus === "planned",
            });
          } else {
            await apiClient.addLibraryEntry({
              mediaItemId: targetId,
              status: nextStatus,
              inWatchlist: nextStatus === "planned",
            });
          }
          const refreshed = await apiClient.getMovieDetails(targetId);
          setDetail(refreshed);
          syncFormFromDetail(refreshed);
          notify("Status updated.", "success");
        }}
      />

      <AddToCollectionDialog
        open={collectionDialogOpen}
        onClose={() => setCollectionDialogOpen(false)}
        title={movie.title}
        mediaItemId={detail?.item.id ?? mediaItemId ?? null}
        ensureLocalMediaItemId={async () => {
          const targetId = await ensureImportedLocalId();
          if (tmdbId && !mediaItemId) {
            skipNextLoadForIdRef.current = targetId;
            navigate(`/movies/${targetId}`, { replace: true });
          }
          return targetId;
        }}
        onUnauthorized={markSessionExpired}
      />
    </div>
  );
}
