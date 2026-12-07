import { OryvenApiError } from "@oryven/api-client";
import {
  type LibraryStatus,
  TMDB_ATTRIBUTION_TEXT,
  type TmdbTvShowPreview,
  type TvEpisode,
  type TvSeasonDetailResponse,
  type TvShowDetailResponse,
} from "@oryven/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  ProgressBar,
  Select,
  Skeleton,
  Textarea,
  cn,
  useToast,
} from "@oryven/ui";
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  Check,
  CheckCheck,
  FolderPlus,
  Layers,
  Play,
  Plus,
  Repeat,
  Star,
  Trash2,
  Tv,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AddToCollectionDialog } from "../components/media/AddToCollectionDialog.tsx";
import { MediaCastSection, MediaDetailHero } from "../components/media/MediaDetailLayout.tsx";
import { MediaExtrasSection } from "../components/media/MediaExtrasSection.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { apiClient } from "../lib/api.ts";
import {
  LIBRARY_STATUS_BADGE,
  LIBRARY_STATUS_LABELS,
  LIBRARY_STATUS_OPTIONS,
  formatDisplayDate,
  formatEpisodeCode,
  formatReleaseYear,
} from "../lib/media.ts";

function pickDefaultSeason(seasons: TvShowDetailResponse["seasons"]): number | null {
  const firstRegular = seasons.find((season) => season.seasonNumber > 0);
  if (firstRegular) return firstRegular.seasonNumber;
  return seasons[0]?.seasonNumber ?? null;
}

export function TvShowDetailPage() {
  const { mediaItemId, tmdbId } = useParams<{ mediaItemId?: string; tmdbId?: string }>();
  const navigate = useNavigate();
  const { markSessionExpired } = useAuth();
  const { notify } = useToast();

  const [detail, setDetail] = useState<TvShowDetailResponse | null>(null);
  const [preview, setPreview] = useState<TmdbTvShowPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const skipNextLoadForIdRef = useRef<string | null>(null);

  // Personal library form state
  const [status, setStatus] = useState<LibraryStatus>("planned");
  const [inWatchlist, setInWatchlist] = useState(false);
  const [ratingInput, setRatingInput] = useState("");
  const [notesInput, setNotesInput] = useState("");
  const [savingLibrary, setSavingLibrary] = useState(false);
  const [libraryFeedback, setLibraryFeedback] = useState<string | null>(null);
  const [collectionDialogOpen, setCollectionDialogOpen] = useState(false);

  // Seasons & episode state
  const [selectedSeasonNumber, setSelectedSeasonNumber] = useState<number | null>(null);
  const [seasonCache, setSeasonCache] = useState<Record<number, TvSeasonDetailResponse>>({});
  const [loadingSeason, setLoadingSeason] = useState(false);
  const [seasonError, setSeasonError] = useState<string | null>(null);
  const [loggingEpisodeId, setLoggingEpisodeId] = useState<string | null>(null);
  const [markingSeason, setMarkingSeason] = useState(false);

  const syncFormFromDetail = useCallback((loaded: TvShowDetailResponse) => {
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
  }, []);

  const loadShow = useCallback(async () => {
    if (mediaItemId && skipNextLoadForIdRef.current === mediaItemId) {
      skipNextLoadForIdRef.current = null;
      return;
    }

    setLoading(true);
    setError(null);
    setSeasonCache({});
    try {
      if (mediaItemId) {
        const loaded = await apiClient.getTvShowDetails(mediaItemId);
        setDetail(loaded);
        setPreview(null);
        syncFormFromDetail(loaded);
        setSelectedSeasonNumber(pickDefaultSeason(loaded.seasons));
      } else if (tmdbId) {
        const previewData = await apiClient.getTmdbTvShowPreview(tmdbId);
        if (previewData.localMediaItemId) {
          const loaded = await apiClient.getTvShowDetails(previewData.localMediaItemId);
          setDetail(loaded);
          setPreview(null);
          syncFormFromDetail(loaded);
          setSelectedSeasonNumber(pickDefaultSeason(loaded.seasons));
        } else {
          setPreview(previewData);
          setDetail(null);
          setSelectedSeasonNumber(null);
        }
      } else {
        setError("Missing TV show identifier.");
      }
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setError(err instanceof OryvenApiError ? err.message : "Failed to load TV show details.");
    } finally {
      setLoading(false);
    }
  }, [mediaItemId, tmdbId, syncFormFromDetail, markSessionExpired]);

  useEffect(() => {
    void loadShow();
  }, [loadShow]);

  const loadSeason = useCallback(
    async (targetMediaId: string, seasonNumber: number, forceRefresh = false) => {
      if (!forceRefresh && seasonCache[seasonNumber]) {
        return;
      }
      setLoadingSeason(true);
      setSeasonError(null);
      try {
        const seasonDetail = await apiClient.getTvSeasonDetails(targetMediaId, seasonNumber);
        setSeasonCache((prev) => ({ ...prev, [seasonNumber]: seasonDetail }));
      } catch (err) {
        if (err instanceof OryvenApiError && err.status === 401) {
          markSessionExpired();
          return;
        }
        setSeasonError(err instanceof Error ? err.message : "Failed to load episodes.");
      } finally {
        setLoadingSeason(false);
      }
    },
    [seasonCache, markSessionExpired],
  );

  useEffect(() => {
    if (detail && selectedSeasonNumber !== null && !seasonCache[selectedSeasonNumber]) {
      void loadSeason(detail.item.id, selectedSeasonNumber);
    }
  }, [detail, selectedSeasonNumber, seasonCache, loadSeason]);

  const ensureImportedLocalId = async (): Promise<string> => {
    if (detail) {
      return detail.item.id;
    }
    if (!tmdbId) {
      throw new Error("TV show identifier is missing.");
    }
    const imported = await apiClient.importTmdbTvShow(tmdbId);
    setDetail(imported);
    setPreview(null);
    syncFormFromDetail(imported);
    setSelectedSeasonNumber((prev) => prev ?? pickDefaultSeason(imported.seasons));
    return imported.item.id;
  };

  const handleImportShow = async () => {
    if (!tmdbId) return;
    setImporting(true);
    setError(null);
    try {
      const imported = await apiClient.importTmdbTvShow(tmdbId);
      setDetail(imported);
      setPreview(null);
      syncFormFromDetail(imported);
      setSelectedSeasonNumber(pickDefaultSeason(imported.seasons));
      notify("Series imported to local catalog.", "success");
      skipNextLoadForIdRef.current = imported.item.id;
      navigate(`/tv/${imported.item.id}`, { replace: true });
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : "Failed to import TV show.";
      setError(message);
      notify(message, "error");
    } finally {
      setImporting(false);
    }
  };

  const parseRatingValue = (): number | null => {
    const trimmed = ratingInput.trim();
    if (!trimmed) return null;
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

      const refreshed = await apiClient.getTvShowDetails(targetId);
      setDetail(refreshed);
      syncFormFromDetail(refreshed);
      setLibraryFeedback("Saved to your personal library.");
      notify("Saved to your personal library.", "success");
      if (tmdbId && !mediaItemId) {
        skipNextLoadForIdRef.current = targetId;
        navigate(`/tv/${targetId}`, { replace: true });
      }
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : "Failed to save library entry.";
      setError(message);
      notify(message, "error");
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

      const refreshed = await apiClient.getTvShowDetails(targetId);
      setDetail(refreshed);
      syncFormFromDetail(refreshed);
      const msg = nextWatchlist ? "Added to watchlist." : "Removed from watchlist.";
      setLibraryFeedback(msg);
      notify(msg, "success");
      if (tmdbId && !mediaItemId) {
        skipNextLoadForIdRef.current = targetId;
        navigate(`/tv/${targetId}`, { replace: true });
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
    setLibraryFeedback(null);
    try {
      await apiClient.deleteLibraryEntry(detail.libraryEntry.id);
      const refreshed = await apiClient.getTvShowDetails(detail.item.id);
      setDetail(refreshed);
      syncFormFromDetail(refreshed);
      notify("Removed from your personal library.", "info");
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

  const handleLogEpisode = async (episode: TvEpisode) => {
    if (!detail) return;
    setLoggingEpisodeId(episode.id);
    setSeasonError(null);
    try {
      const isRewatch = episode.watchCount > 0;
      await apiClient.logActivity({
        mediaItemId: detail.item.id,
        tvEpisodeId: episode.id,
        isRewatch,
      });

      const [refreshedShow, refreshedSeason] = await Promise.all([
        apiClient.getTvShowDetails(detail.item.id),
        apiClient.getTvSeasonDetails(detail.item.id, episode.seasonNumber),
      ]);
      setDetail(refreshedShow);
      syncFormFromDetail(refreshedShow);
      setSeasonCache((prev) => ({
        ...prev,
        [episode.seasonNumber]: refreshedSeason,
      }));
      notify(
        `${isRewatch ? "Rewatch logged" : "Marked watched"}: ${formatEpisodeCode(
          episode.seasonNumber,
          episode.episodeNumber,
        )}`,
        "success",
      );
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : "Failed to log episode watch.";
      setSeasonError(message);
      notify(message, "error");
    } finally {
      setLoggingEpisodeId(null);
    }
  };

  const handleMarkSeasonWatched = async (seasonNumber: number) => {
    if (!detail) return;
    setMarkingSeason(true);
    setSeasonError(null);
    try {
      const updatedSeason = await apiClient.markTvSeasonWatched(detail.item.id, seasonNumber);
      const refreshedShow = await apiClient.getTvShowDetails(detail.item.id);
      setDetail(refreshedShow);
      syncFormFromDetail(refreshedShow);
      setSeasonCache((prev) => ({ ...prev, [seasonNumber]: updatedSeason }));
      notify(
        seasonNumber === 0
          ? "Marked all episodes in Specials watched."
          : `Marked Season ${seasonNumber} watched.`,
        "success",
      );
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : "Failed to mark season watched.";
      setSeasonError(message);
      notify(message, "error");
    } finally {
      setMarkingSeason(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-80 w-full rounded-3xl" />
        <Skeleton className="h-44 w-full rounded-2xl" />
      </div>
    );
  }

  const showTitle = detail?.item.title ?? preview?.title;
  if (!showTitle) {
    return (
      <div className="space-y-4">
        <Link
          to="/discover"
          className="inline-flex items-center gap-2 text-xs font-medium text-[#9c9caa] hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Discover
        </Link>
        <Card className="border-[#d96b6b]/30 bg-[#d96b6b]/10">
          <CardContent className="space-y-3 pt-5">
            <h1 className="text-base font-semibold text-[#f7d4d4]">Unable to load TV show</h1>
            <p className="text-sm text-[#f7d4d4]/80">{error ?? "TV show could not be found."}</p>
            <Button variant="secondary" size="sm" onClick={() => void loadShow()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const firstYear = formatReleaseYear(detail?.tvDetails.firstAirDate ?? preview?.firstAirDate);
  const lastYear = formatReleaseYear(detail?.tvDetails.lastAirDate ?? preview?.lastAirDate);
  const yearRange =
    firstYear && lastYear && lastYear !== firstYear ? `${firstYear}–${lastYear}` : firstYear;
  const numSeasons = detail?.tvDetails.numberOfSeasons ?? preview?.numberOfSeasons ?? null;
  const numEpisodes = detail?.tvDetails.numberOfEpisodes ?? preview?.numberOfEpisodes ?? null;
  const epRuntime =
    detail?.tvDetails.episodeRunTimeMinutes ?? preview?.episodeRunTimeMinutes ?? null;
  const showStatus = detail?.tvDetails.status ?? preview?.status ?? null;
  const creators = detail?.creators ?? preview?.creators ?? [];
  const cast = detail?.cast ?? preview?.cast ?? [];
  const genres = detail?.genres ?? preview?.genres ?? [];

  const metaItems: string[] = [];
  if (yearRange) metaItems.push(yearRange);
  if (numSeasons !== null) {
    metaItems.push(`${numSeasons} ${numSeasons === 1 ? "Season" : "Seasons"}`);
  }
  if (numEpisodes !== null) {
    metaItems.push(`${numEpisodes} ${numEpisodes === 1 ? "Episode" : "Episodes"}`);
  }
  if (epRuntime) metaItems.push(`~${epRuntime}m / ep`);
  if (showStatus) metaItems.push(showStatus);

  const activeSeason =
    detail && selectedSeasonNumber !== null ? seasonCache[selectedSeasonNumber] : undefined;

  return (
    <div className="space-y-8">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-[#d96b6b]/30 bg-[#d96b6b]/10 p-4 text-sm text-[#f7d4d4]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#eba1a1]" />
          <span>{error}</span>
        </div>
      )}

      <MediaDetailHero
        breadcrumbs={[
          {
            label: detail?.libraryEntry ? "Library" : "Discover",
            renderLink: (label) => (
              <Link
                to={detail?.libraryEntry ? "/library?type=tv_show" : "/discover?type=tv_show"}
                className="text-[#9c9caa] hover:text-white"
              >
                {label}
              </Link>
            ),
          },
          { label: showTitle },
        ]}
        mediaType="tv_show"
        title={showTitle}
        originalTitle={detail?.item.originalTitle ?? preview?.originalTitle}
        tagline={detail?.tvDetails.tagline ?? preview?.tagline}
        overview={detail?.item.overview ?? preview?.overview}
        posterUrl={detail?.item.posterUrl ?? preview?.posterUrl}
        backdropUrl={detail?.item.backdropUrl ?? preview?.backdropUrl}
        metaItems={metaItems}
        genres={genres}
        creditsLine={
          creators.length > 0
            ? { label: "Created by", value: creators.map((c) => c.name).join(", ") }
            : null
        }
        statusSlot={
          <>
            <Badge variant="info">
              <Tv className="h-3 w-3" />
              TV Series
            </Badge>
            {detail?.libraryEntry && (
              <Badge variant={LIBRARY_STATUS_BADGE[detail.libraryEntry.status]}>
                {LIBRARY_STATUS_LABELS[detail.libraryEntry.status]}
              </Badge>
            )}
            {detail && (
              <Badge variant="neutral">
                {detail.progress.watchedRegularEpisodes} / {detail.progress.totalRegularEpisodes}{" "}
                eps ({detail.progress.completionPercentage}%)
              </Badge>
            )}
            {detail?.libraryEntry?.rating !== null &&
              detail?.libraryEntry?.rating !== undefined && (
                <Badge variant="warning">
                  <Star className="h-3 w-3 fill-[#d9a441] text-[#d9a441]" />
                  {detail.libraryEntry.rating.toFixed(1)} / 10
                </Badge>
              )}
          </>
        }
        actionsSlot={
          <>
            {!detail && tmdbId && (
              <Button disabled={importing} onClick={() => void handleImportShow()}>
                <Layers className="h-4 w-4" />
                {importing ? "Loading seasons…" : "Track & load seasons"}
              </Button>
            )}
            {detail?.progress.nextEpisode?.id && (
              <Button
                disabled={loggingEpisodeId === detail.progress.nextEpisode.id}
                onClick={() => {
                  const ep = activeSeason?.episodes.find(
                    (e) => e.id === detail.progress.nextEpisode?.id,
                  );
                  if (ep) {
                    void handleLogEpisode(ep);
                  } else if (detail.progress.nextEpisode?.id) {
                    const next = detail.progress.nextEpisode;
                    void apiClient
                      .logActivity({
                        mediaItemId: detail.item.id,
                        tvEpisodeId: next.id ?? undefined,
                      })
                      .then(async () => {
                        const refreshed = await apiClient.getTvShowDetails(detail.item.id);
                        setDetail(refreshed);
                        syncFormFromDetail(refreshed);
                        await loadSeason(detail.item.id, next.seasonNumber, true);
                        notify(
                          `Marked watched: ${formatEpisodeCode(next.seasonNumber, next.episodeNumber)}`,
                          "success",
                        );
                      });
                  }
                }}
              >
                <Play className="h-4 w-4" />
                Watch{" "}
                {formatEpisodeCode(
                  detail.progress.nextEpisode.seasonNumber,
                  detail.progress.nextEpisode.episodeNumber,
                )}
              </Button>
            )}
            <Button
              variant={inWatchlist ? "subtle" : "secondary"}
              disabled={savingLibrary}
              onClick={() => void handleQuickWatchlist()}
            >
              <Bookmark
                className={inWatchlist ? "h-4 w-4 fill-current text-[#c4b8f8]" : "h-4 w-4"}
              />
              {inWatchlist ? "In Watchlist" : "Add to Watchlist"}
            </Button>
            <Button variant="secondary" onClick={() => setCollectionDialogOpen(true)}>
              <FolderPlus className="h-4 w-4" />
              Add to collection
            </Button>
          </>
        }
      />

      {/* Overall Progress & Personal Library */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <div>
                <CardTitle>Personal Library</CardTitle>
                <CardDescription className="mt-0.5">
                  Private series status, rating, and personal notes.
                </CardDescription>
              </div>
              {detail?.libraryEntry && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={savingLibrary}
                  onClick={() => void handleRemoveFromLibrary()}
                  className="text-[#eba1a1] hover:bg-[#d96b6b]/15 hover:text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </Button>
              )}
            </div>
          </CardHeader>

          <CardContent>
            <form onSubmit={(e) => void handleSaveLibrary(e)} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="tv-library-status"
                    className="block text-xs font-medium text-[#d4d4dc]"
                  >
                    Status
                  </label>
                  <Select
                    id="tv-library-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as LibraryStatus)}
                  >
                    {LIBRARY_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="tv-library-rating"
                    className="block text-xs font-medium text-[#d4d4dc]"
                  >
                    Personal rating (0–10)
                  </label>
                  <div className="relative">
                    <Star className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#d9a441]" />
                    <Input
                      id="tv-library-rating"
                      type="number"
                      min={0}
                      max={10}
                      step={0.5}
                      value={ratingInput}
                      onChange={(e) => setRatingInput(e.target.value)}
                      placeholder="e.g. 9.0"
                      className="pl-10"
                    />
                  </div>
                </div>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm text-[#d4d4dc]">
                <input
                  type="checkbox"
                  checked={inWatchlist}
                  onChange={(e) => setInWatchlist(e.target.checked)}
                  className="h-4 w-4 rounded border-white/20 bg-[#0c0c12] accent-[#8c7ae6]"
                />
                Keep on Watchlist
              </label>

              <div className="space-y-1.5">
                <label
                  htmlFor="tv-library-notes"
                  className="block text-xs font-medium text-[#d4d4dc]"
                >
                  Private notes
                </label>
                <Textarea
                  id="tv-library-notes"
                  rows={3}
                  maxLength={10000}
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="Write private notes or favorite episodes…"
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
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8ad8d0]">
                    <Check className="h-3.5 w-3.5" />
                    {libraryFeedback}
                  </span>
                )}
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Series Progress</CardTitle>
            <CardDescription>
              Regular seasons count toward automatic completion. Season 0 Specials are optional.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {detail ? (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#f4f4f6]">
                      {detail.progress.watchedRegularEpisodes} /{" "}
                      {detail.progress.totalRegularEpisodes} episodes
                    </span>
                    <span className="font-semibold text-[#c4b8f8]">
                      {detail.progress.completionPercentage}%
                    </span>
                  </div>
                  <ProgressBar
                    value={detail.progress.completionPercentage}
                    label="Series regular episodes completion"
                  />
                </div>

                {detail.progress.nextEpisode ? (
                  <div className="rounded-xl border border-white/[0.07] bg-[#0c0c12] p-3.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8c7ae6]">
                      Next Up
                    </div>
                    <div className="mt-1 text-sm font-medium text-[#f4f4f6]">
                      {formatEpisodeCode(
                        detail.progress.nextEpisode.seasonNumber,
                        detail.progress.nextEpisode.episodeNumber,
                      )}{" "}
                      · {detail.progress.nextEpisode.name}
                    </div>
                    {detail.progress.nextEpisode.airDate && (
                      <div className="mt-0.5 text-xs text-[#9c9caa]">
                        Aired {formatDisplayDate(detail.progress.nextEpisode.airDate)}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-white/[0.07] bg-[#0c0c12] p-3.5 text-xs text-[#9c9caa]">
                    {detail.progress.totalRegularEpisodes > 0 &&
                    detail.progress.watchedRegularEpisodes >= detail.progress.totalRegularEpisodes
                      ? "All regular episodes watched!"
                      : "Load a season below to start tracking episodes."}
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-[#9c9caa]">
                  Import this series to sync its seasons and track every episode and rewatch.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={importing}
                  onClick={() => void handleImportShow()}
                >
                  <Layers className="h-3.5 w-3.5" />
                  {importing ? "Importing…" : "Load seasons"}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Seasons & Episodes */}
      {detail && (
        <section aria-label="Seasons and Episodes" className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-[#f4f4f6]">
                Seasons &amp; Episodes
              </h2>
              <p className="text-xs text-[#9c9caa]">
                Episodes are synced on demand as you open each season.
              </p>
            </div>
          </div>

          {detail.seasons.length === 0 ? (
            <EmptyState
              compact
              icon={<Tv className="h-5 w-5" />}
              title="No seasons listed on TMDB"
              description="This series currently has no season metadata available from TMDB."
            />
          ) : (
            <>
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="Select season">
                {detail.seasons.map((season) => {
                  const isActive = selectedSeasonNumber === season.seasonNumber;
                  const isSpecials = season.seasonNumber === 0;
                  return (
                    <button
                      key={season.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setSelectedSeasonNumber(season.seasonNumber)}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c7ae6]/70",
                        isActive
                          ? "border-[#8c7ae6]/50 bg-[#8c7ae6]/20 text-white"
                          : "border-white/[0.08] bg-[#12121a] text-[#9c9caa] hover:border-white/[0.15] hover:text-[#f4f4f6]",
                      )}
                    >
                      <span>{isSpecials ? "Specials" : `Season ${season.seasonNumber}`}</span>
                      {isSpecials && <Badge variant="neutral">Season 0</Badge>}
                      <span className="text-[11px] text-[#9c9caa]">
                        {season.watchedEpisodes}/{season.episodeCount}
                      </span>
                    </button>
                  );
                })}
              </div>

              {seasonError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#d96b6b]/30 bg-[#d96b6b]/10 p-3 text-xs text-[#f7d4d4]"
                >
                  {seasonError}
                </div>
              )}

              {loadingSeason && !activeSeason ? (
                <div className="space-y-3">
                  <Skeleton className="h-24 w-full rounded-2xl" />
                  <Skeleton className="h-24 w-full rounded-2xl" />
                  <Skeleton className="h-24 w-full rounded-2xl" />
                </div>
              ) : activeSeason ? (
                <Card>
                  <CardHeader>
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <CardTitle>{activeSeason.season.name}</CardTitle>
                          {activeSeason.season.seasonNumber === 0 && (
                            <Badge variant="neutral">Specials</Badge>
                          )}
                        </div>
                        <CardDescription>
                          {activeSeason.season.watchedEpisodes} of {activeSeason.episodes.length}{" "}
                          episodes watched
                          {activeSeason.season.airDate
                            ? ` · Premiered ${formatDisplayDate(activeSeason.season.airDate)}`
                            : ""}
                        </CardDescription>
                      </div>

                      {activeSeason.episodes.length > 0 && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={markingSeason}
                          onClick={() =>
                            void handleMarkSeasonWatched(activeSeason.season.seasonNumber)
                          }
                        >
                          <CheckCheck className="h-4 w-4" />
                          {markingSeason ? "Marking…" : "Mark season watched"}
                        </Button>
                      )}
                    </div>
                  </CardHeader>

                  <CardContent>
                    {activeSeason.episodes.length === 0 ? (
                      <p className="text-sm text-[#9c9caa]">
                        No episodes are currently listed for this season on TMDB.
                      </p>
                    ) : (
                      <ol className="space-y-3">
                        {activeSeason.episodes.map((episode) => {
                          const watched = episode.watchCount > 0;
                          const code = formatEpisodeCode(
                            episode.seasonNumber,
                            episode.episodeNumber,
                          );
                          return (
                            <li
                              key={episode.id}
                              className="flex flex-col justify-between gap-4 rounded-xl border border-white/[0.06] bg-[#0c0c12] p-3.5 sm:flex-row sm:items-center"
                            >
                              <div className="flex items-start gap-3.5">
                                {episode.stillUrl && (
                                  <img
                                    src={episode.stillUrl}
                                    alt={`${episode.name} still`}
                                    loading="lazy"
                                    className="hidden h-16 w-28 shrink-0 rounded-lg border border-white/[0.06] object-cover sm:block"
                                  />
                                )}
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <Badge variant={watched ? "success" : "neutral"}>{code}</Badge>
                                    <span className="text-sm font-semibold text-[#f4f4f6]">
                                      {episode.name}
                                    </span>
                                    {episode.watchCount > 1 && (
                                      <Badge variant="accent">
                                        <Repeat className="h-3 w-3" />
                                        {episode.watchCount}×
                                      </Badge>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#9c9caa]">
                                    {episode.airDate && (
                                      <span>{formatDisplayDate(episode.airDate)}</span>
                                    )}
                                    {episode.runtimeMinutes && (
                                      <span>· {episode.runtimeMinutes}m</span>
                                    )}
                                  </div>
                                  {episode.overview && (
                                    <p className="line-clamp-2 text-xs leading-relaxed text-[#9c9caa]">
                                      {episode.overview}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <Button
                                variant={watched ? "secondary" : "primary"}
                                size="sm"
                                className="shrink-0 self-end sm:self-center"
                                disabled={loggingEpisodeId === episode.id}
                                onClick={() => void handleLogEpisode(episode)}
                              >
                                {watched ? (
                                  <>
                                    <Repeat className="h-3.5 w-3.5" />
                                    {loggingEpisodeId === episode.id ? "Logging…" : "Log rewatch"}
                                  </>
                                ) : (
                                  <>
                                    <Check className="h-3.5 w-3.5" />
                                    {loggingEpisodeId === episode.id ? "Saving…" : "Mark watched"}
                                  </>
                                )}
                              </Button>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </CardContent>
                </Card>
              ) : null}
            </>
          )}
        </section>
      )}

      <MediaCastSection cast={cast} />

      <MediaExtrasSection
        mediaType="tv_show"
        tmdbId={
          tmdbId ?? detail?.item.externalIds.find((e) => e.provider === "tmdb")?.externalId ?? null
        }
      />

      <footer className="border-t border-white/[0.06] pt-4 text-xs text-[#6b6b7a]">
        {detail?.attribution ?? preview?.attribution ?? TMDB_ATTRIBUTION_TEXT}
      </footer>

      <AddToCollectionDialog
        open={collectionDialogOpen}
        onClose={() => setCollectionDialogOpen(false)}
        title={showTitle}
        ensureLocalMediaItemId={async () => {
          const targetId = await ensureImportedLocalId();
          if (tmdbId && !mediaItemId) {
            skipNextLoadForIdRef.current = targetId;
            navigate(`/tv/${targetId}`, { replace: true });
          }
          return targetId;
        }}
        onUnauthorized={markSessionExpired}
      />
    </div>
  );
}
