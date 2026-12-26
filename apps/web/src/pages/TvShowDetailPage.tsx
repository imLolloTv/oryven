import { OryvenApiError } from "@oryven/api-client";
import {
  type ActivityEntry,
  type LibraryStatus,
  type ReminderScope,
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
  cn,
  DatePicker,
  Dialog,
  EmptyState,
  ProgressBar,
  Skeleton,
  Tabs,
  useToast,
} from "@oryven/ui";
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  Bookmark,
  Calendar,
  Check,
  CheckCheck,
  ChevronDown,
  Eye,
  EyeOff,
  FolderPlus,
  Layers,
  Play,
  Repeat,
  Star,
  Tv,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { MediaReviewsSection } from "../components/community/MediaReviewsSection.tsx";
import { AddToCollectionDialog } from "../components/media/AddToCollectionDialog.tsx";
import { LogActivityModal } from "../components/media/LogActivityModal.tsx";
import { MediaActivityTab } from "../components/media/MediaActivityTab.tsx";
import { MediaCastSection, MediaDetailHero } from "../components/media/MediaDetailLayout.tsx";
import { MediaExtrasSection } from "../components/media/MediaExtrasSection.tsx";
import {
  CompactPersonalControls,
  QuickStatusMenu,
} from "../components/media/PersonalTrackingControls.tsx";
import {
  formatPlaybackTimestamp,
  PlaybackProgressControl,
} from "../components/media/PlaybackProgressControl.tsx";
import {
  CreateReminderModal,
  type ReminderEpisodeOption,
} from "../components/notifications/CreateReminderModal.tsx";
import {
  PluginMediaDetailActions,
  PluginMediaDetailSections,
} from "../components/plugins/PluginMediaDetailSections.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useDocumentTitle } from "../hooks/useDocumentTitle.ts";
import { useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";
import {
  formatDisplayDate,
  formatDisplayDateTime,
  formatEpisodeCode,
  formatReleaseYear,
  LIBRARY_STATUS_BADGE,
  LIBRARY_STATUS_I18N_KEY,
  TMDB_STATUS_I18N_KEY,
} from "../lib/media.ts";
import {
  batchAffectsMediaItem,
  isTextInputFocused,
  type RealtimeBatch,
  useRealtimeRefresh,
} from "../realtime/RealtimeContext.tsx";

function pickDefaultSeason(seasons: TvShowDetailResponse["seasons"]): number | null {
  const firstRegular = seasons.find((season) => season.seasonNumber > 0);
  if (firstRegular) return firstRegular.seasonNumber;
  return seasons[0]?.seasonNumber ?? null;
}

export function TvShowDetailPage() {
  const { mediaItemId, tmdbId } = useParams<{ mediaItemId?: string; tmdbId?: string }>();
  const navigate = useNavigate();
  const { markSessionExpired } = useAuth();
  const { t, formatNumber, formatApiError } = useI18n();
  const { notify } = useToast();

  const [detail, setDetail] = useState<TvShowDetailResponse | null>(null);
  const [preview, setPreview] = useState<TmdbTvShowPreview | null>(null);
  useDocumentTitle(detail?.item.title ?? preview?.title);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const skipNextLoadForIdRef = useRef<string | null>(null);

  // Personal library state
  const [status, setStatus] = useState<LibraryStatus>("planned");
  const [inWatchlist, setInWatchlist] = useState(false);
  const [ratingValue, setRatingValue] = useState<number | null>(null);
  const [notesInput, setNotesInput] = useState("");
  const [savingLibrary, setSavingLibrary] = useState(false);
  const [collectionDialogOpen, setCollectionDialogOpen] = useState(false);
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [reminderModalState, setReminderModalState] = useState<{
    open: boolean;
    scope: ReminderScope;
    seasonNumber: number | null;
    episode: ReminderEpisodeOption | null;
  }>({ open: false, scope: "media", seasonNumber: null, episode: null });
  const [logModalEpisodeId, setLogModalEpisodeId] = useState<string | null>(null);
  const [inspectedEpisode, setInspectedEpisode] = useState<TvEpisode | null>(null);
  const [detailTab, setDetailTab] = useState<"overview" | "activity">("overview");
  const [showActivities, setShowActivities] = useState<ActivityEntry[]>([]);
  const [loadingActivities, setLoadingActivities] = useState(false);

  // Seasons & episode state
  const [selectedSeasonNumber, setSelectedSeasonNumber] = useState<number | null>(null);
  const [seasonCache, setSeasonCache] = useState<Record<number, TvSeasonDetailResponse>>({});
  const [loadingSeason, setLoadingSeason] = useState(false);
  const [seasonError, setSeasonError] = useState<string | null>(null);
  const [loggingEpisodeId, setLoggingEpisodeId] = useState<string | null>(null);
  const [ignoringEpisodeId, setIgnoringEpisodeId] = useState<string | null>(null);
  const [ignoringSeason, setIgnoringSeason] = useState(false);
  const [markingSeason, setMarkingSeason] = useState(false);
  const [markingSeries, setMarkingSeries] = useState(false);
  const [bulkWatchTarget, setBulkWatchTarget] = useState<
    | { scope: "season"; seasonNumber: number; forceRewatch: boolean }
    | { scope: "series"; forceRewatch: boolean }
    | null
  >(null);
  const [bulkDateMode, setBulkDateMode] = useState<"now" | "date" | "unknown">("now");
  const [bulkDateValue, setBulkDateValue] = useState(() => new Date().toISOString().slice(0, 10));

  const syncFormFromDetail = useCallback((loaded: TvShowDetailResponse) => {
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
  }, []);

  const loadShow = useCallback(
    async (silent = false) => {
      if (mediaItemId && skipNextLoadForIdRef.current === mediaItemId) {
        skipNextLoadForIdRef.current = null;
        return;
      }

      if (!silent) {
        setLoading(true);
        setSeasonCache({});
      }
      setError(null);
      try {
        if (mediaItemId) {
          const loaded = await apiClient.getTvShowDetails(mediaItemId);
          setDetail(loaded);
          setPreview(null);
          if (!silent || !isTextInputFocused()) {
            syncFormFromDetail(loaded);
          }
          if (!silent) {
            setSelectedSeasonNumber(pickDefaultSeason(loaded.seasons));
          }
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
          setError(t("detail.missingTvShowId"));
        }
      } catch (err) {
        if (err instanceof OryvenApiError && err.status === 401) {
          markSessionExpired();
          return;
        }
        setError(formatApiError(err, t("errors.INTERNAL_ERROR")));
      } finally {
        setLoading(false);
      }
    },
    [mediaItemId, tmdbId, syncFormFromDetail, markSessionExpired, t, formatApiError],
  );

  useEffect(() => {
    void loadShow();
  }, [loadShow]);

  const loadSeason = useCallback(
    async (targetMediaId: string, seasonNumber: number, forceRefresh = false, silent = false) => {
      if (!forceRefresh && seasonCache[seasonNumber]) {
        return;
      }
      if (!silent) {
        setLoadingSeason(true);
      }
      setSeasonError(null);
      try {
        const seasonDetail = await apiClient.getTvSeasonDetails(targetMediaId, seasonNumber);
        setSeasonCache((prev) => ({ ...prev, [seasonNumber]: seasonDetail }));
      } catch (err) {
        if (err instanceof OryvenApiError && err.status === 401) {
          markSessionExpired();
          return;
        }
        setSeasonError(err instanceof Error ? err.message : t("detail.loadEpisodesFailed"));
      } finally {
        setLoadingSeason(false);
      }
    },
    [seasonCache, markSessionExpired, t],
  );

  useEffect(() => {
    if (detail && selectedSeasonNumber !== null && !seasonCache[selectedSeasonNumber]) {
      void loadSeason(detail.item.id, selectedSeasonNumber);
    }
  }, [detail, selectedSeasonNumber, seasonCache, loadSeason]);

  useRealtimeRefresh(
    ["activity", "library", "media", "playback"],
    useCallback(
      (batch: RealtimeBatch) => {
        const currentMediaId = detail?.item.id ?? mediaItemId;
        if (!batchAffectsMediaItem(batch, currentMediaId)) return;
        if (
          !batch.resyncRequired &&
          batch.resources.has("playback") &&
          !batch.resources.has("activity") &&
          !batch.resources.has("library")
        ) {
          let patchedAny = false;
          let needsSeasonRefresh = false;

          for (const ev of batch.events) {
            if (ev.type !== "playback.progress") continue;
            const epId =
              typeof ev.payload?.tvEpisodeId === "string" ? ev.payload.tvEpisodeId : null;
            if (!epId) {
              needsSeasonRefresh = true;
              continue;
            }
            const nextProgress =
              ev.payload?.cleared === true
                ? null
                : typeof ev.payload?.positionSeconds === "number"
                  ? {
                      positionSeconds: ev.payload.positionSeconds,
                      durationSeconds:
                        typeof ev.payload?.durationSeconds === "number"
                          ? ev.payload.durationSeconds
                          : null,
                      progressPercent:
                        typeof ev.payload?.progressPercent === "number"
                          ? ev.payload.progressPercent
                          : 0,
                      updatedAt:
                        typeof ev.payload?.updatedAt === "string"
                          ? ev.payload.updatedAt
                          : new Date().toISOString(),
                    }
                  : undefined;

            if (nextProgress === undefined) {
              needsSeasonRefresh = true;
              continue;
            }

            patchedAny = true;
            setSeasonCache((prev) => {
              let changed = false;
              const next: Record<number, TvSeasonDetailResponse> = {};
              for (const [key, season] of Object.entries(prev)) {
                const sn = Number(key);
                const hasEp = season.episodes.some((ep) => ep.id === epId);
                if (!hasEp) {
                  next[sn] = season;
                  continue;
                }
                changed = true;
                next[sn] = {
                  ...season,
                  episodes: season.episodes.map((ep) =>
                    ep.id === epId ? { ...ep, playbackProgress: nextProgress } : ep,
                  ),
                };
              }
              return changed ? next : prev;
            });
            setInspectedEpisode((prev) =>
              prev && prev.id === epId ? { ...prev, playbackProgress: nextProgress } : prev,
            );
          }

          if (
            (needsSeasonRefresh || !patchedAny) &&
            detail?.item.id &&
            selectedSeasonNumber !== null
          ) {
            void loadSeason(detail.item.id, selectedSeasonNumber, true, true);
          }
          return;
        }
        void loadShow(true);
        if (detail?.item.id && selectedSeasonNumber !== null) {
          const targetSeasons = batch.events
            .map((ev) => ev.payload?.seasonNumber)
            .filter((n): n is number => typeof n === "number");
          if (
            batch.resyncRequired ||
            targetSeasons.length === 0 ||
            targetSeasons.includes(selectedSeasonNumber)
          ) {
            void loadSeason(detail.item.id, selectedSeasonNumber, true, true);
          }
        }
      },
      [detail?.item.id, mediaItemId, selectedSeasonNumber, loadShow, loadSeason],
    ),
  );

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
      notify(t("detail.seriesImportedToast"), "success");
      skipNextLoadForIdRef.current = imported.item.id;
      navigate(`/tv/${imported.item.id}`, { replace: true });
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : t("detail.importTvShowFailed");
      setError(message);
      notify(message, "error");
    } finally {
      setImporting(false);
    }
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
      const nextWatchlist =
        nextStatus === "dropped" || nextStatus === "completed" ? false : inWatchlist;
      let entryId = prevEntry?.id ?? null;
      if (nextStatus === "completed") {
        // Sync all regular seasons (excluding Season 0 specials) and log unwatched episodes
        await apiClient.markTvSeriesWatched(targetId, {
          watchedAt: new Date().toISOString(),
          forceRewatch: false,
        });
      }
      if (prevEntry) {
        await apiClient.updateLibraryEntry(prevEntry.id, {
          status: nextStatus,
          inWatchlist: nextWatchlist,
        });
      } else if (nextStatus !== "completed") {
        const created = await apiClient.addLibraryEntry({
          mediaItemId: targetId,
          status: nextStatus,
          inWatchlist: nextWatchlist,
        });
        entryId = created.id;
      }

      const refreshed = await apiClient.getTvShowDetails(targetId);
      entryId = refreshed.libraryEntry?.id ?? entryId;
      setDetail(refreshed);
      syncFormFromDetail(refreshed);
      if (nextStatus === "completed" && selectedSeasonNumber !== null) {
        void loadSeason(targetId, selectedSeasonNumber, true, true);
      }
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
                  const restored = await apiClient.getTvShowDetails(targetId);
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
        navigate(`/tv/${targetId}`, { replace: true });
      }
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : t("detail.updateStatusFailed");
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
      const refreshed = await apiClient.getTvShowDetails(targetId);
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
        navigate(`/tv/${targetId}`, { replace: true });
      }
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : t("detail.saveRatingFailed");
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
      const refreshed = await apiClient.getTvShowDetails(targetId);
      setDetail(refreshed);
      syncFormFromDetail(refreshed);
      if (tmdbId && !mediaItemId) {
        skipNextLoadForIdRef.current = targetId;
        navigate(`/tv/${targetId}`, { replace: true });
      }
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : t("detail.saveNotesFailed");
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

      const refreshed = await apiClient.getTvShowDetails(targetId);
      setDetail(refreshed);
      syncFormFromDetail(refreshed);
      const msg = nextWatchlist
        ? t("detail.addedToWatchlistToast")
        : t("detail.removedFromWatchlistToast");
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
      const message = err instanceof Error ? err.message : t("detail.updateWatchlistFailed");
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
      const refreshed = await apiClient.getTvShowDetails(detail.item.id);
      setDetail(refreshed);
      syncFormFromDetail(refreshed);
      notify(t("detail.removedFromLibraryToast"), "info");
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : t("detail.removeLibraryFailed");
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
      const message = err instanceof Error ? err.message : t("detail.logEpisodeFailed");
      setSeasonError(message);
      notify(message, "error");
    } finally {
      setLoggingEpisodeId(null);
    }
  };

  const openBulkWatchModal = (
    target:
      | { scope: "season"; seasonNumber: number; forceRewatch: boolean }
      | { scope: "series"; forceRewatch: boolean },
  ) => {
    setBulkDateMode("now");
    setBulkDateValue(new Date().toISOString().slice(0, 10));
    setBulkWatchTarget(target);
  };

  const buildBulkWatchDatePayload = () => {
    if (bulkDateMode === "unknown") {
      return { watchedAt: null as null, dateUnknown: true, watchedTimeKnown: false };
    }
    if (bulkDateMode === "date") {
      const iso = new Date(`${bulkDateValue}T12:00:00.000Z`).toISOString();
      return { watchedAt: iso, dateUnknown: false, watchedTimeKnown: false };
    }
    return { watchedAt: new Date().toISOString(), dateUnknown: false, watchedTimeKnown: true };
  };

  const handleMarkSeasonWatched = async (
    seasonNumber: number,
    forceRewatch = false,
    datePayload?: { watchedAt: string | null; dateUnknown: boolean; watchedTimeKnown: boolean },
  ) => {
    if (!detail) return;
    setMarkingSeason(true);
    setSeasonError(null);
    try {
      const updatedSeason = await apiClient.markTvSeasonWatched(detail.item.id, seasonNumber, {
        forceRewatch,
        ...(datePayload ?? {}),
      });
      const refreshedShow = await apiClient.getTvShowDetails(detail.item.id);
      setDetail(refreshedShow);
      syncFormFromDetail(refreshedShow);
      setSeasonCache((prev) => ({ ...prev, [seasonNumber]: updatedSeason }));
      notify(
        forceRewatch
          ? seasonNumber === 0
            ? t("detail.loggedRewatchSpecialsToast")
            : t("detail.loggedRewatchSeasonToast", { season: seasonNumber })
          : seasonNumber === 0
            ? t("detail.markedSpecialsWatchedToast")
            : t("detail.markedSeasonWatchedToast", { season: seasonNumber }),
        "success",
      );
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : t("detail.markSeasonWatchedFailed");
      setSeasonError(message);
      notify(message, "error");
    } finally {
      setMarkingSeason(false);
    }
  };

  const handleMarkSeriesWatched = async (
    forceRewatch = false,
    datePayload?: { watchedAt: string | null; dateUnknown: boolean; watchedTimeKnown: boolean },
  ) => {
    if (!detail) return;
    setMarkingSeries(true);
    setError(null);
    try {
      const refreshedShow = await apiClient.markTvSeriesWatched(detail.item.id, {
        forceRewatch,
        ...(datePayload ?? {}),
      });
      setDetail(refreshedShow);
      syncFormFromDetail(refreshedShow);
      setSeasonCache({});
      if (selectedSeasonNumber !== null) {
        await loadSeason(detail.item.id, selectedSeasonNumber, true);
      }
      notify(
        forceRewatch ? t("detail.loggedSeriesRewatchToast") : t("detail.markedSeriesWatchedToast"),
        "success",
      );
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : t("detail.markSeriesWatchedFailed");
      setError(message);
      notify(message, "error");
    } finally {
      setMarkingSeries(false);
    }
  };

  const handleToggleSeasonIgnored = async (seasonNumber: number, nextIgnored: boolean) => {
    if (!detail) return;
    setIgnoringSeason(true);
    setSeasonError(null);
    try {
      const updatedSeason = await apiClient.setTvSeasonIgnored(
        detail.item.id,
        seasonNumber,
        nextIgnored,
      );
      const refreshedShow = await apiClient.getTvShowDetails(detail.item.id);
      setDetail(refreshedShow);
      syncFormFromDetail(refreshedShow);
      setSeasonCache((prev) => ({ ...prev, [seasonNumber]: updatedSeason }));
      notify(
        nextIgnored ? t("detail.seasonIgnoredToast") : t("detail.seasonUnignoredToast"),
        "info",
      );
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = formatApiError(err, t("detail.updateSeasonIgnoreFailed"));
      setSeasonError(message);
      notify(message, "error");
    } finally {
      setIgnoringSeason(false);
    }
  };

  const handleToggleEpisodeIgnored = async (episode: TvEpisode, nextIgnored: boolean) => {
    if (!detail) return;
    setIgnoringEpisodeId(episode.id);
    setSeasonError(null);
    try {
      await apiClient.setTvEpisodeIgnored(detail.item.id, episode.id, nextIgnored);
      const [refreshedShow, refreshedSeason] = await Promise.all([
        apiClient.getTvShowDetails(detail.item.id),
        apiClient.getTvSeasonDetails(detail.item.id, episode.seasonNumber),
      ]);
      setDetail(refreshedShow);
      syncFormFromDetail(refreshedShow);
      setSeasonCache((prev) => ({ ...prev, [episode.seasonNumber]: refreshedSeason }));
      notify(
        nextIgnored ? t("detail.episodeIgnoredToast") : t("detail.episodeUnignoredToast"),
        "info",
      );
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = formatApiError(err, t("detail.updateEpisodeIgnoreFailed"));
      setSeasonError(message);
      notify(message, "error");
    } finally {
      setIgnoringEpisodeId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-80 w-full rounded-2xl" />
        <Skeleton className="h-44 w-full rounded-xl" />
      </div>
    );
  }

  const showTitle = detail?.item.title ?? preview?.title;
  if (!showTitle) {
    return (
      <div className="space-y-4">
        <Link
          to="/discover"
          className="inline-flex min-h-9 items-center gap-2 text-xs font-medium text-ink-secondary hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t("detail.backToDiscover")}
        </Link>
        <Card className="border-state-crimson/35 bg-state-crimson/10">
          <CardContent className="space-y-3 pt-5">
            <h1 className="text-base font-semibold text-state-crimson-pale">
              {t("detail.unableToLoadTvShow")}
            </h1>
            <p className="text-sm text-state-crimson-pale/80">
              {error ?? t("detail.tvShowNotFound")}
            </p>
            <Button variant="secondary" size="sm" onClick={() => void loadShow()}>
              {t("common.retry")}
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
    metaItems.push(
      numSeasons === 1
        ? t("detail.seasonCountOne", { count: numSeasons })
        : t("detail.seasonCountMany", { count: numSeasons }),
    );
  }
  if (numEpisodes !== null) {
    metaItems.push(
      numEpisodes === 1
        ? t("detail.episodeCountOne", { count: numEpisodes })
        : t("detail.episodeCountMany", { count: numEpisodes }),
    );
  }
  if (epRuntime) metaItems.push(t("detail.epRuntimeMeta", { minutes: epRuntime }));
  if (showStatus) {
    const statusKey = TMDB_STATUS_I18N_KEY[showStatus.trim().toLowerCase()];
    metaItems.push(statusKey ? t(statusKey) : showStatus);
  }

  const activeSeason =
    detail && selectedSeasonNumber !== null ? seasonCache[selectedSeasonNumber] : undefined;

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

      <MediaDetailHero
        breadcrumbs={[
          {
            label: detail?.libraryEntry ? t("nav.library") : t("nav.discover"),
            renderLink: (label) => (
              <Link
                to={detail?.libraryEntry ? "/library?type=tv_show" : "/discover?type=tv_show"}
                className="text-ink-secondary hover:text-ink"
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
            ? { label: t("detail.createdBy"), value: creators.map((c) => c.name).join(", ") }
            : null
        }
        statusSlot={
          <>
            <Badge variant="info">
              <Tv className="h-3 w-3" />
              {t("detail.tvSeriesBadge")}
            </Badge>
            {detail?.libraryEntry && (
              <Badge variant={LIBRARY_STATUS_BADGE[detail.libraryEntry.status]}>
                {t(LIBRARY_STATUS_I18N_KEY[detail.libraryEntry.status])}
              </Badge>
            )}
            {detail && (
              <Badge variant="neutral">
                {t("detail.epsProgressBadge", {
                  watched: detail.progress.watchedRegularEpisodes,
                  total: detail.progress.totalRegularEpisodes,
                  pct: detail.progress.completionPercentage,
                })}
              </Badge>
            )}
            {detail?.libraryEntry?.rating !== null &&
              detail?.libraryEntry?.rating !== undefined && (
                <Badge variant="warning">
                  <Star className="h-3 w-3 fill-ink text-ink" />
                  {formatNumber(detail.libraryEntry.rating, {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                  })}{" "}
                  / 10
                </Badge>
              )}
          </>
        }
        actionsSlot={
          <>
            {!detail && tmdbId && (
              <Button disabled={importing} onClick={() => void handleImportShow()}>
                <Layers className="h-4 w-4" />
                {importing ? t("detail.loadingSeasons") : t("detail.trackAndLoadSeasons")}
              </Button>
            )}
            {detail?.progress.nextEpisode?.id && (
              <div className="inline-flex items-stretch">
                <Button
                  className="rounded-r-none"
                  disabled={loggingEpisodeId === detail.progress.nextEpisode.id}
                  onClick={() => {
                    const ep = activeSeason?.episodes.find(
                      (e) => e.id === detail.progress.nextEpisode?.id,
                    );
                    if (ep) {
                      void handleLogEpisode(ep);
                    } else if (detail.progress.nextEpisode?.id) {
                      const next = detail.progress.nextEpisode;
                      const nextId = next.id;
                      if (!nextId) return;
                      setLoggingEpisodeId(nextId);
                      void (async () => {
                        try {
                          await apiClient.logActivity({
                            mediaItemId: detail.item.id,
                            tvEpisodeId: nextId,
                            idempotencyKey: `hero-ep:${nextId}:${Math.floor(Date.now() / 5000)}`,
                          });
                          const refreshed = await apiClient.getTvShowDetails(detail.item.id);
                          setDetail(refreshed);
                          syncFormFromDetail(refreshed);
                          await loadSeason(detail.item.id, next.seasonNumber, true);
                          notify(
                            t("detail.markedWatchedEpisodeToast", {
                              code: formatEpisodeCode(next.seasonNumber, next.episodeNumber),
                            }),
                            "success",
                          );
                        } catch (err) {
                          if (err instanceof OryvenApiError && err.status === 401) {
                            markSessionExpired();
                            return;
                          }
                          notify(
                            err instanceof Error ? err.message : t("detail.logEpisodeFailed"),
                            "error",
                          );
                        } finally {
                          setLoggingEpisodeId(null);
                        }
                      })();
                    }
                  }}
                >
                  <Play className="h-4 w-4" />
                  {t("detail.watchEpisodeBtn", {
                    code: formatEpisodeCode(
                      detail.progress.nextEpisode.seasonNumber,
                      detail.progress.nextEpisode.episodeNumber,
                    ),
                  })}
                </Button>
                <Button
                  type="button"
                  aria-label={t("detail.moreLoggingOptionsAria")}
                  className="rounded-l-none border-l border-accent-ink/20 px-2.5"
                  onClick={() => {
                    if (detail.progress.nextEpisode) {
                      setSelectedSeasonNumber(detail.progress.nextEpisode.seasonNumber);
                      setLogModalEpisodeId(detail.progress.nextEpisode.id ?? null);
                    } else {
                      setLogModalEpisodeId(null);
                    }
                    setLogModalOpen(true);
                  }}
                >
                  <ChevronDown className="h-4 w-4" />
                </Button>
              </div>
            )}
            {detail && !detail.progress.nextEpisode?.id && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setLogModalEpisodeId(null);
                  setLogModalOpen(true);
                }}
              >
                {t("logModal.button")}
              </Button>
            )}
            {detail && (
              <Button
                variant="secondary"
                disabled={markingSeries}
                onClick={() =>
                  openBulkWatchModal({
                    scope: "series",
                    forceRewatch:
                      detail.progress.totalRegularEpisodes > 0 &&
                      detail.progress.watchedRegularEpisodes >=
                        detail.progress.totalRegularEpisodes,
                  })
                }
              >
                <CheckCheck className="h-4 w-4" />
                {markingSeries
                  ? t("detail.logging")
                  : detail.progress.totalRegularEpisodes > 0 &&
                      detail.progress.watchedRegularEpisodes >= detail.progress.totalRegularEpisodes
                    ? t("detail.rewatchSeries")
                    : t("detail.markSeriesWatched")}
              </Button>
            )}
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
            <Button
              variant="secondary"
              onClick={() =>
                setReminderModalState({
                  open: true,
                  scope: "media",
                  seasonNumber: null,
                  episode: null,
                })
              }
            >
              <Bell className="h-4 w-4" />
              {t("reminders.setReminderBtn")}
            </Button>
            <PluginMediaDetailActions
              mediaType="tv"
              tmdbId={
                tmdbId ??
                detail?.item.externalIds.find((e) => e.provider === "tmdb")?.externalId ??
                null
              }
              mediaId={detail?.item.id ?? mediaItemId ?? null}
              title={showTitle}
            />
          </>
        }
      />

      {/* Detail View Switcher (Overview / Activity) */}
      {detail && (
        <div className="border-b border-ink/[0.08] pb-3">
          <Tabs
            ariaLabel={t("detail.tvDetailSectionsAria")}
            value={detailTab}
            onChange={(tabKey) => {
              setDetailTab(tabKey);
              if (tabKey === "activity" && detail) {
                setLoadingActivities(true);
                void apiClient
                  .listActivities({ mediaItemId: detail.item.id, pageSize: 100 })
                  .then((res) => setShowActivities(res.items))
                  .catch((err) => {
                    if (err instanceof OryvenApiError && err.status === 401) {
                      markSessionExpired();
                      return;
                    }
                    notify(
                      err instanceof Error ? err.message : t("detail.loadActivityFailed"),
                      "error",
                    );
                  })
                  .finally(() => setLoadingActivities(false));
              }
            }}
            items={[
              { value: "overview", label: t("detail.tabOverview") },
              { value: "activity", label: t("detail.tabActivity") },
            ]}
          />
        </div>
      )}

      {detailTab === "activity" && detail ? (
        loadingActivities ? (
          <Skeleton className="h-48 w-full rounded-xl" />
        ) : (
          <MediaActivityTab
            mode="tv"
            activities={showActivities}
            watchedEpisodes={detail.progress.watchedRegularEpisodes}
            totalEpisodes={detail.progress.totalRegularEpisodes}
            seasons={detail.seasons}
            onDeleteActivity={async (activityId) => {
              await apiClient.deleteActivity(activityId);
              setShowActivities((prev) => prev.filter((a) => a.id !== activityId));
              const refreshed = await apiClient.getTvShowDetails(detail.item.id);
              setDetail(refreshed);
              syncFormFromDetail(refreshed);
              notify(t("detail.watchDeletedToast"), "info");
            }}
          />
        )
      ) : (
        <>
          {/* Overall Progress & Lightweight Personal Controls */}
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <CompactPersonalControls
                rating={ratingValue}
                notes={notesInput}
                disabled={savingLibrary}
                onSaveRating={handleInlineRatingSave}
                onSaveNotes={handleInlineNotesSave}
              />
            </div>

            <Card>
              <CardHeader>
                <CardTitle>{t("detail.seriesProgressTitle")}</CardTitle>
                <CardDescription>{t("detail.seriesProgressDesc")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {detail ? (
                  <>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="font-medium text-ink">
                          {t("detail.regularEpisodesProgress", {
                            watched: detail.progress.watchedRegularEpisodes,
                            total: detail.progress.totalRegularEpisodes,
                          })}
                        </span>
                        <span className="font-semibold text-ink">
                          {detail.progress.completionPercentage}%
                        </span>
                      </div>
                      <ProgressBar
                        value={detail.progress.completionPercentage}
                        label={t("detail.seriesRegularCompletionAria")}
                      />
                    </div>

                    {detail.progress.nextEpisode ? (
                      <div className="rounded-xl border border-ink/[0.09] bg-canvas-subtle p-3.5">
                        <div className="text-[11px] font-semibold tracking-wider text-ink uppercase">
                          {t("home.nextUp")}
                        </div>
                        <div className="mt-1 text-sm font-medium text-ink">
                          {formatEpisodeCode(
                            detail.progress.nextEpisode.seasonNumber,
                            detail.progress.nextEpisode.episodeNumber,
                          )}{" "}
                          · {detail.progress.nextEpisode.name}
                        </div>
                        {detail.progress.nextEpisode.airDate && (
                          <div className="mt-0.5 text-xs text-ink-secondary tabular-nums">
                            {t("detail.airedOn", {
                              date: formatDisplayDate(detail.progress.nextEpisode.airDate),
                            })}
                          </div>
                        )}
                        {detail.progress.nextEpisode.id && (
                          <div className="mt-3">
                            <PlaybackProgressControl
                              compact
                              mediaItemId={detail.item.id}
                              tvEpisodeId={detail.progress.nextEpisode.id}
                              durationMinutes={detail.tvDetails.episodeRunTimeMinutes ?? null}
                            />
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="rounded-xl border border-ink/[0.09] bg-canvas-subtle p-3.5 text-xs text-ink-secondary">
                        {detail.progress.totalRegularEpisodes > 0 &&
                        detail.progress.watchedRegularEpisodes >=
                          detail.progress.totalRegularEpisodes
                          ? t("detail.allRegularEpisodesWatched")
                          : t("detail.loadSeasonToStart")}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs leading-relaxed text-ink-secondary">
                      {t("detail.importSeriesHint")}
                    </p>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={importing}
                      onClick={() => void handleImportShow()}
                    >
                      <Layers className="h-3.5 w-3.5" />
                      {importing ? t("detail.importing") : t("detail.loadSeasonsBtn")}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Seasons & Episodes */}
          {detail && (
            <section aria-label={t("detail.seasonsAndEpisodes")} className="space-y-4">
              <div className="flex flex-col justify-between gap-3 border-b border-ink/[0.08] pb-3 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-lg font-semibold tracking-tight text-ink">
                    {t("detail.seasonsAndEpisodes")}
                  </h2>
                  <p className="text-xs text-ink-secondary">{t("detail.seasonsSyncHint")}</p>
                </div>
              </div>

              {detail.seasons.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Tv className="h-5 w-5" />}
                  title={t("detail.noSeasonsTitle")}
                  description={t("detail.noSeasonsDesc")}
                />
              ) : (
                <>
                  <div
                    className="flex flex-wrap gap-2"
                    role="tablist"
                    aria-label={t("detail.selectSeasonAria")}
                  >
                    {detail.seasons.map((season) => {
                      const isActive = selectedSeasonNumber === season.seasonNumber;
                      const isSpecials = season.seasonNumber === 0;
                      const isIgnored = Boolean(season.ignored);
                      return (
                        <button
                          key={season.id}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          onClick={() => setSelectedSeasonNumber(season.seasonNumber)}
                          className={cn(
                            "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink sm:min-h-9",
                            isActive
                              ? "border-ink/45 bg-ink/15 text-ink"
                              : "border-ink/[0.09] bg-surface text-ink-secondary hover:border-ink/[0.18] hover:text-ink",
                            isIgnored && "opacity-60",
                          )}
                        >
                          {isIgnored && <EyeOff className="h-3 w-3 shrink-0" />}
                          <span className={isIgnored ? "line-through" : undefined}>
                            {isSpecials
                              ? t("detail.specials")
                              : t("detail.seasonNumber", { number: season.seasonNumber })}
                          </span>
                          {isSpecials && (
                            <Badge variant="neutral">{t("detail.seasonZeroBadge")}</Badge>
                          )}
                          <span className="text-[11px] text-ink-secondary tabular-nums">
                            {season.watchedEpisodes}/{season.episodeCount}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {seasonError && (
                    <div
                      role="alert"
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-state-crimson/35 bg-state-crimson/10 p-3 text-xs text-state-crimson-pale"
                    >
                      <span>{seasonError}</span>
                      {detail && selectedSeasonNumber !== null && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            void loadSeason(detail.item.id, selectedSeasonNumber, true)
                          }
                        >
                          {t("common.retry")}
                        </Button>
                      )}
                    </div>
                  )}

                  {loadingSeason && !activeSeason ? (
                    <div className="space-y-3">
                      <Skeleton className="h-24 w-full rounded-xl" />
                      <Skeleton className="h-24 w-full rounded-xl" />
                      <Skeleton className="h-24 w-full rounded-xl" />
                    </div>
                  ) : activeSeason ? (
                    <Card>
                      <CardHeader>
                        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <CardTitle>{activeSeason.season.name}</CardTitle>
                              {activeSeason.season.seasonNumber === 0 && (
                                <Badge variant="neutral">{t("detail.specials")}</Badge>
                              )}
                              {activeSeason.season.ignored && (
                                <Badge variant="neutral">
                                  <EyeOff className="h-3 w-3" />
                                  {t("detail.seasonIgnoredBadge")}
                                </Badge>
                              )}
                            </div>
                            <CardDescription>
                              {t("detail.seasonWatchedProgress", {
                                watched: activeSeason.season.watchedEpisodes,
                                total: activeSeason.episodes.length,
                              })}
                              {activeSeason.season.airDate
                                ? ` · ${t("detail.premieredOn", { date: formatDisplayDate(activeSeason.season.airDate) })}`
                                : ""}
                            </CardDescription>
                            {activeSeason.episodes.length > 0 && (
                              <div className="pt-1.5 max-w-sm">
                                <ProgressBar
                                  value={Math.round(
                                    (activeSeason.season.watchedEpisodes /
                                      activeSeason.episodes.length) *
                                      100,
                                  )}
                                  label={t("detail.seasonCompletionAria", {
                                    name: activeSeason.season.name,
                                  })}
                                />
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={ignoringSeason}
                              onClick={() =>
                                void handleToggleSeasonIgnored(
                                  activeSeason.season.seasonNumber,
                                  !activeSeason.season.ignored,
                                )
                              }
                            >
                              {activeSeason.season.ignored ? (
                                <>
                                  <Eye className="h-4 w-4" />
                                  {t("detail.unignoreSeason")}
                                </>
                              ) : (
                                <>
                                  <EyeOff className="h-4 w-4" />
                                  {t("detail.ignoreSeason")}
                                </>
                              )}
                            </Button>

                            {activeSeason.episodes.length > 0 &&
                              (() => {
                                const allSeasonWatched =
                                  activeSeason.season.watchedEpisodes >=
                                  activeSeason.episodes.length;
                                return (
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    disabled={markingSeason}
                                    onClick={() =>
                                      openBulkWatchModal({
                                        scope: "season",
                                        seasonNumber: activeSeason.season.seasonNumber,
                                        forceRewatch: allSeasonWatched,
                                      })
                                    }
                                  >
                                    <CheckCheck className="h-4 w-4" />
                                    {markingSeason
                                      ? t("detail.logging")
                                      : allSeasonWatched
                                        ? t("detail.rewatchSeason")
                                        : t("detail.markSeasonWatched")}
                                  </Button>
                                );
                              })()}
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                setReminderModalState({
                                  open: true,
                                  scope: "season",
                                  seasonNumber: activeSeason.season.seasonNumber,
                                  episode: null,
                                })
                              }
                            >
                              <Bell className="h-4 w-4" />
                              {t("reminders.setSeasonReminderBtn")}
                            </Button>
                          </div>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-4">
                        {/* NEXT UP Spotlight Card for partially watched season */}
                        {(() => {
                          if (activeSeason.season.ignored) return null;
                          let lastWatchedIdx = -1;
                          for (let i = activeSeason.episodes.length - 1; i >= 0; i -= 1) {
                            if ((activeSeason.episodes[i]?.watchCount ?? 0) > 0) {
                              lastWatchedIdx = i;
                              break;
                            }
                          }
                          const nextUnwatched = activeSeason.episodes
                            .slice(lastWatchedIdx + 1)
                            .find((ep) => ep.watchCount === 0 && !ep.ignored);
                          if (!nextUnwatched || activeSeason.season.watchedEpisodes === 0)
                            return null;
                          const nextCode = formatEpisodeCode(
                            nextUnwatched.seasonNumber,
                            nextUnwatched.episodeNumber,
                          );
                          return (
                            <div className="flex flex-col justify-between gap-4 rounded-xl border border-accent/40 bg-accent/10 p-4 sm:flex-row sm:items-center">
                              <div className="flex items-start gap-3.5">
                                {nextUnwatched.stillUrl && (
                                  <img
                                    src={nextUnwatched.stillUrl}
                                    alt={t("detail.episodeStillAlt", { name: nextUnwatched.name })}
                                    loading="lazy"
                                    className="hidden h-20 w-36 shrink-0 rounded-lg border border-ink/[0.1] object-cover sm:block"
                                  />
                                )}
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <Badge variant="accent">
                                      {t("detail.nextUpBadge", { code: nextCode })}
                                    </Badge>
                                    <span className="text-sm font-semibold text-ink">
                                      {nextUnwatched.name}
                                    </span>
                                  </div>
                                  <div className="text-xs text-ink-secondary tabular-nums">
                                    {nextUnwatched.airDate
                                      ? formatDisplayDate(nextUnwatched.airDate)
                                      : ""}
                                    {nextUnwatched.runtimeMinutes
                                      ? ` · ${nextUnwatched.runtimeMinutes}m`
                                      : ""}
                                  </div>
                                  {nextUnwatched.overview && (
                                    <p className="line-clamp-2 text-xs text-ink-secondary">
                                      {nextUnwatched.overview}
                                    </p>
                                  )}
                                  {nextUnwatched.playbackProgress &&
                                    (nextUnwatched.playbackProgress.progressPercent > 0 ||
                                      nextUnwatched.playbackProgress.positionSeconds > 0) && (
                                      <div className="max-w-xs space-y-1 pt-1">
                                        <div className="flex items-center justify-between text-[11px] text-accent-hover tabular-nums">
                                          <span>
                                            {t("detail.playbackResumeAt", {
                                              time: formatPlaybackTimestamp(
                                                nextUnwatched.playbackProgress.positionSeconds,
                                              ),
                                            })}
                                          </span>
                                          {nextUnwatched.playbackProgress.progressPercent > 0 && (
                                            <span>
                                              {nextUnwatched.playbackProgress.progressPercent}%
                                            </span>
                                          )}
                                        </div>
                                        {nextUnwatched.playbackProgress.progressPercent > 0 && (
                                          <ProgressBar
                                            value={nextUnwatched.playbackProgress.progressPercent}
                                            label={t("detail.playbackProgressAria", {
                                              code: nextCode,
                                            })}
                                          />
                                        )}
                                      </div>
                                    )}
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-center">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  aria-label={t("detail.logEpisodeWithDateAria", {
                                    code: nextCode,
                                  })}
                                  title={t("logModal.logWithDetails")}
                                  onClick={() => {
                                    setLogModalEpisodeId(nextUnwatched.id);
                                    setLogModalOpen(true);
                                  }}
                                >
                                  <Calendar className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  size="sm"
                                  disabled={loggingEpisodeId === nextUnwatched.id}
                                  onClick={() => void handleLogEpisode(nextUnwatched)}
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  {loggingEpisodeId === nextUnwatched.id
                                    ? t("common.saving")
                                    : t("common.markWatched")}
                                </Button>
                              </div>
                            </div>
                          );
                        })()}

                        {activeSeason.episodes.length === 0 ? (
                          <p className="text-sm text-ink-secondary">
                            {t("detail.noEpisodesOnTmdb")}
                          </p>
                        ) : (
                          <ol className="space-y-2.5">
                            {activeSeason.episodes.map((episode) => {
                              const watched = episode.watchCount > 0;
                              const ignored = Boolean(episode.ignored);
                              const seasonIgnored = Boolean(activeSeason.season.ignored);
                              const partial =
                                !watched &&
                                !ignored &&
                                episode.playbackProgress &&
                                (episode.playbackProgress.progressPercent > 0 ||
                                  episode.playbackProgress.positionSeconds > 0)
                                  ? episode.playbackProgress
                                  : null;
                              const code = formatEpisodeCode(
                                episode.seasonNumber,
                                episode.episodeNumber,
                              );
                              return (
                                <li
                                  key={episode.id}
                                  className={cn(
                                    "flex flex-col justify-between gap-4 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-3.5 transition-colors hover:border-ink/[0.14] sm:flex-row sm:items-center",
                                    ignored && !watched && "opacity-60",
                                  )}
                                >
                                  <div className="flex items-start gap-3.5">
                                    {episode.stillUrl && (
                                      <div className="relative hidden h-16 w-28 shrink-0 overflow-hidden rounded-lg border border-ink/[0.08] sm:block">
                                        <img
                                          src={episode.stillUrl}
                                          alt={t("detail.episodeStillAlt", { name: episode.name })}
                                          loading="lazy"
                                          className="h-full w-full object-cover"
                                        />
                                        {partial && partial.progressPercent > 0 && (
                                          <div className="absolute inset-x-0 bottom-0 h-1 bg-canvas/80">
                                            <div
                                              className="h-full bg-accent"
                                              style={{ width: `${partial.progressPercent}%` }}
                                            />
                                          </div>
                                        )}
                                      </div>
                                    )}
                                    <div className="min-w-0 space-y-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <Badge
                                          variant={
                                            watched ? "success" : partial ? "accent" : "neutral"
                                          }
                                        >
                                          {code}
                                        </Badge>
                                        <button
                                          type="button"
                                          onClick={() => setInspectedEpisode(episode)}
                                          className="text-left text-sm font-semibold text-ink hover:text-accent-hover"
                                        >
                                          {episode.name}
                                        </button>
                                        {partial && (
                                          <Badge variant="accent">
                                            <Play className="h-2.5 w-2.5" />
                                            {partial.progressPercent > 0
                                              ? `${partial.progressPercent}%`
                                              : formatPlaybackTimestamp(partial.positionSeconds)}
                                          </Badge>
                                        )}
                                        {episode.watchCount > 1 && (
                                          <Badge variant="accent">
                                            <Repeat className="h-3 w-3" />
                                            {episode.watchCount}×
                                          </Badge>
                                        )}
                                        {ignored && (
                                          <Badge variant="neutral">
                                            <EyeOff className="h-2.5 w-2.5" />
                                            {t("detail.episodeIgnoredBadge")}
                                          </Badge>
                                        )}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary tabular-nums">
                                        {episode.airDate && (
                                          <span>{formatDisplayDate(episode.airDate)}</span>
                                        )}
                                        {episode.runtimeMinutes && (
                                          <span>· {episode.runtimeMinutes}m</span>
                                        )}
                                        {watched && episode.lastWatchedAt && (
                                          <span className="text-ink-muted">
                                            · {formatDisplayDateTime(episode.lastWatchedAt)}
                                          </span>
                                        )}
                                      </div>
                                      {partial && partial.progressPercent > 0 && (
                                        <div className="max-w-[220px] pt-0.5">
                                          <ProgressBar
                                            value={partial.progressPercent}
                                            label={t("detail.playbackProgressAria", { code })}
                                          />
                                        </div>
                                      )}
                                      {episode.overview && (
                                        <p className="line-clamp-2 text-xs leading-relaxed text-ink-secondary">
                                          {episode.overview}
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-center">
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      disabled={ignoringEpisodeId === episode.id || seasonIgnored}
                                      aria-label={
                                        ignored
                                          ? `${t("detail.unignoreEpisodeAria")} ${code}`
                                          : `${t("detail.ignoreEpisodeAria")} ${code}`
                                      }
                                      title={
                                        seasonIgnored
                                          ? t("detail.episodeIgnoredBySeasonHint")
                                          : ignored
                                            ? t("detail.unignoreEpisodeAria")
                                            : t("detail.ignoreEpisodeAria")
                                      }
                                      onClick={() =>
                                        void handleToggleEpisodeIgnored(episode, !ignored)
                                      }
                                    >
                                      {ignored ? (
                                        <Eye className="h-3.5 w-3.5" />
                                      ) : (
                                        <EyeOff className="h-3.5 w-3.5" />
                                      )}
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      aria-label={t("reminders.setEpisodeReminderAria", { code })}
                                      title={t("reminders.setReminderBtn")}
                                      onClick={() =>
                                        setReminderModalState({
                                          open: true,
                                          scope: "episode",
                                          seasonNumber: episode.seasonNumber,
                                          episode: {
                                            id: episode.id,
                                            seasonNumber: episode.seasonNumber,
                                            episodeNumber: episode.episodeNumber,
                                            name: episode.name,
                                            airDate: episode.airDate,
                                          },
                                        })
                                      }
                                    >
                                      <Bell className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      aria-label={t("detail.logEpisodeWithDateAria", { code })}
                                      title={t("logModal.logWithDetails")}
                                      onClick={() => {
                                        setLogModalEpisodeId(episode.id);
                                        setLogModalOpen(true);
                                      }}
                                    >
                                      <Calendar className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      variant={watched ? "secondary" : "primary"}
                                      size="sm"
                                      disabled={loggingEpisodeId === episode.id}
                                      onClick={() => void handleLogEpisode(episode)}
                                    >
                                      {watched ? (
                                        <>
                                          <Repeat className="h-3.5 w-3.5" />
                                          {loggingEpisodeId === episode.id
                                            ? t("detail.logging")
                                            : t("detail.logRewatch")}
                                        </>
                                      ) : (
                                        <>
                                          <Check className="h-3.5 w-3.5" />
                                          {loggingEpisodeId === episode.id
                                            ? t("common.saving")
                                            : t("common.markWatched")}
                                        </>
                                      )}
                                    </Button>
                                  </div>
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

          <PluginMediaDetailSections
            mediaType="tv"
            tmdbId={
              tmdbId ??
              detail?.item.externalIds.find((e) => e.provider === "tmdb")?.externalId ??
              null
            }
            mediaId={detail?.item.id ?? mediaItemId ?? null}
            title={detail?.item.title ?? preview?.title}
          />

          {detail && <MediaReviewsSection mediaItemId={detail.item.id} />}

          <MediaExtrasSection
            mediaType="tv_show"
            tmdbId={
              tmdbId ??
              detail?.item.externalIds.find((e) => e.provider === "tmdb")?.externalId ??
              null
            }
          />
        </>
      )}

      <footer className="border-t border-ink/[0.08] pt-4 text-xs text-ink-muted">
        {detail?.attribution ?? preview?.attribution ?? TMDB_ATTRIBUTION_TEXT}
      </footer>

      {/* Episode Detail Modal */}
      <Dialog
        open={Boolean(inspectedEpisode)}
        onClose={() => setInspectedEpisode(null)}
        title={
          inspectedEpisode
            ? `${formatEpisodeCode(inspectedEpisode.seasonNumber, inspectedEpisode.episodeNumber)} · ${inspectedEpisode.name}`
            : ""
        }
      >
        {inspectedEpisode && (
          <div className="space-y-4">
            {inspectedEpisode.stillUrl && (
              <img
                src={inspectedEpisode.stillUrl}
                alt={t("detail.episodeStillAlt", { name: inspectedEpisode.name })}
                className="aspect-video w-full rounded-xl border border-ink/[0.08] object-cover"
              />
            )}
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary tabular-nums">
              {inspectedEpisode.airDate && (
                <span>{formatDisplayDate(inspectedEpisode.airDate)}</span>
              )}
              {inspectedEpisode.runtimeMinutes && <span>· {inspectedEpisode.runtimeMinutes}m</span>}
              <Badge variant={inspectedEpisode.watchCount > 0 ? "success" : "neutral"}>
                {inspectedEpisode.watchCount > 0
                  ? t("detail.watchedTimesCount", { count: inspectedEpisode.watchCount })
                  : t("common.unwatched")}
              </Badge>
              {inspectedEpisode.watchCount > 0 && inspectedEpisode.lastWatchedAt && (
                <span className="text-ink-muted">
                  · {formatDisplayDateTime(inspectedEpisode.lastWatchedAt)}
                </span>
              )}
            </div>
            {inspectedEpisode.watchCount === 0 &&
              inspectedEpisode.playbackProgress &&
              (inspectedEpisode.playbackProgress.progressPercent > 0 ||
                inspectedEpisode.playbackProgress.positionSeconds > 0) && (
                <div className="space-y-1.5 rounded-xl border border-accent/25 bg-accent/10 p-3">
                  <div className="flex items-center justify-between text-xs text-accent-hover tabular-nums">
                    <span>
                      {t("detail.playbackResumeAt", {
                        time: formatPlaybackTimestamp(
                          inspectedEpisode.playbackProgress.positionSeconds,
                        ),
                      })}
                    </span>
                    {inspectedEpisode.playbackProgress.progressPercent > 0 && (
                      <span className="font-medium">
                        {inspectedEpisode.playbackProgress.progressPercent}%
                      </span>
                    )}
                  </div>
                  {inspectedEpisode.playbackProgress.progressPercent > 0 && (
                    <ProgressBar value={inspectedEpisode.playbackProgress.progressPercent} />
                  )}
                </div>
              )}
            {inspectedEpisode.overview && (
              <p className="text-sm leading-relaxed text-ink-secondary">
                {inspectedEpisode.overview}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-ink/[0.08] pt-3">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const epId = inspectedEpisode.id;
                  setInspectedEpisode(null);
                  setLogModalEpisodeId(epId);
                  setLogModalOpen(true);
                }}
              >
                {t("logModal.logWithDetails")}
              </Button>
              <Button
                size="sm"
                disabled={loggingEpisodeId === inspectedEpisode.id}
                onClick={() => {
                  const ep = inspectedEpisode;
                  setInspectedEpisode(null);
                  void handleLogEpisode(ep);
                }}
              >
                <Check className="h-3.5 w-3.5" />
                {inspectedEpisode.watchCount > 0 ? t("detail.logRewatch") : t("common.markWatched")}
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Log Activity Modal */}
      {detail && (
        <LogActivityModal
          open={logModalOpen}
          onClose={() => setLogModalOpen(false)}
          mode="tv"
          title={showTitle}
          currentStatus={detail.libraryEntry?.status ?? null}
          seasons={detail.seasons}
          selectedSeasonNumber={selectedSeasonNumber}
          episodes={activeSeason?.episodes ?? []}
          loadingEpisodes={loadingSeason && !activeSeason}
          defaultEpisodeId={logModalEpisodeId ?? detail.progress.nextEpisode?.id ?? null}
          onSeasonChange={(sn) => {
            setLogModalEpisodeId(null);
            setSelectedSeasonNumber(sn);
          }}
          onLogWatch={async (payload) => {
            await apiClient.logActivity({
              mediaItemId: detail.item.id,
              tvEpisodeId: payload.tvEpisodeId,
              watchedAt: payload.watchedAt,
              dateUnknown: payload.dateUnknown,
              watchedTimeKnown: payload.watchedTimeKnown,
              source: payload.source,
              notes: payload.notes,
              isRewatch: payload.isRewatch,
            });
            const refreshed = await apiClient.getTvShowDetails(detail.item.id);
            setDetail(refreshed);
            syncFormFromDetail(refreshed);
            if (selectedSeasonNumber !== null) {
              await loadSeason(detail.item.id, selectedSeasonNumber, true);
            }
            notify(t("detail.activityLoggedShortToast"), "success");
          }}
          onChangeStatus={async (nextStatus) => {
            if (detail.libraryEntry) {
              await apiClient.updateLibraryEntry(detail.libraryEntry.id, {
                status: nextStatus,
                inWatchlist: nextStatus === "planned",
              });
            } else {
              await apiClient.addLibraryEntry({
                mediaItemId: detail.item.id,
                status: nextStatus,
                inWatchlist: nextStatus === "planned",
              });
            }
            const refreshed = await apiClient.getTvShowDetails(detail.item.id);
            setDetail(refreshed);
            syncFormFromDetail(refreshed);
            notify(t("detail.statusUpdatedShortToast"), "success");
          }}
        />
      )}

      <Dialog
        open={bulkWatchTarget !== null}
        onClose={() => {
          if (!markingSeason && !markingSeries) setBulkWatchTarget(null);
        }}
        title={
          bulkWatchTarget?.scope === "season"
            ? bulkWatchTarget.forceRewatch
              ? `Rewatch Season ${bulkWatchTarget.seasonNumber}`
              : `Mark Season ${bulkWatchTarget.seasonNumber} watched`
            : bulkWatchTarget?.forceRewatch
              ? "Rewatch series"
              : "Mark series watched"
        }
        description={t("logModal.when")}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: "now", label: t("logModal.justNow") },
                { id: "date", label: t("logModal.pickDate") },
                { id: "unknown", label: t("logModal.dontRemember") },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBulkDateMode(opt.id)}
                className={cn(
                  "rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
                  bulkDateMode === opt.id
                    ? "border-accent bg-accent/15 text-ink"
                    : "border-border bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {bulkDateMode === "date" && (
            <DatePicker value={bulkDateValue} onChange={(val) => setBulkDateValue(val)} />
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              disabled={markingSeason || markingSeries}
              onClick={() => setBulkWatchTarget(null)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              disabled={markingSeason || markingSeries}
              onClick={async () => {
                if (!bulkWatchTarget) return;
                const payload = buildBulkWatchDatePayload();
                const target = bulkWatchTarget;
                setBulkWatchTarget(null);
                if (target.scope === "season") {
                  await handleMarkSeasonWatched(target.seasonNumber, target.forceRewatch, payload);
                } else {
                  await handleMarkSeriesWatched(target.forceRewatch, payload);
                }
              }}
            >
              <CheckCheck className="h-4 w-4" />
              {t("common.save")}
            </Button>
          </div>
        </div>
      </Dialog>

      <AddToCollectionDialog
        open={collectionDialogOpen}
        onClose={() => setCollectionDialogOpen(false)}
        title={showTitle}
        mediaItemId={detail?.item.id ?? mediaItemId ?? null}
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

      <CreateReminderModal
        open={reminderModalState.open}
        onClose={() => setReminderModalState((prev) => ({ ...prev, open: false }))}
        mediaType="tv_show"
        title={showTitle}
        mediaItemId={detail?.item.id ?? mediaItemId ?? null}
        defaultScope={reminderModalState.scope}
        defaultSeasonNumber={reminderModalState.seasonNumber}
        defaultEpisode={reminderModalState.episode}
        seasons={(detail?.seasons ?? []).map((s) => ({
          seasonNumber: s.seasonNumber,
          name: s.name,
        }))}
        episodes={(activeSeason?.episodes ?? []).map((ep) => ({
          id: ep.id,
          seasonNumber: ep.seasonNumber,
          episodeNumber: ep.episodeNumber,
          name: ep.name,
          airDate: ep.airDate,
        }))}
        loadSeasonEpisodes={async (seasonNum) => {
          const targetId = detail?.item.id ?? mediaItemId ?? (await ensureImportedLocalId());
          const seasonData = await apiClient.getTvSeasonDetails(targetId, seasonNum);
          return seasonData.episodes.map((ep) => ({
            id: ep.id,
            seasonNumber: ep.seasonNumber,
            episodeNumber: ep.episodeNumber,
            name: ep.name,
            airDate: ep.airDate,
          }));
        }}
        ensureLocalMediaItemId={async () => {
          const targetId = await ensureImportedLocalId();
          if (tmdbId && !mediaItemId) {
            skipNextLoadForIdRef.current = targetId;
            navigate(`/tv/${targetId}`, { replace: true });
          }
          return targetId;
        }}
      />
    </div>
  );
}
