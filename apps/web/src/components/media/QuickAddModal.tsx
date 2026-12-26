import type { DiscoverItem } from "@oryven/shared";
import { Button, Dialog, Input, Skeleton, Tabs, useToast } from "@oryven/ui";
import { BookmarkPlus, Check, ExternalLink, Film, Search, Tv, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { apiClient } from "../../lib/api.ts";
import { formatReleaseYear, mediaDetailPath } from "../../lib/media.ts";
import { MediaPoster } from "./MediaPoster.tsx";

export interface QuickAddModalProps {
  open: boolean;
  onClose: () => void;
  initialQuery?: string;
  onAdded?: () => void;
}

type QuickAddFilter = "all" | "movie" | "tv_show";

export function QuickAddModal({ open, onClose, initialQuery = "", onAdded }: QuickAddModalProps) {
  const navigate = useNavigate();
  const { notify } = useToast();
  const { t, formatApiError } = useI18n();

  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState<QuickAddFilter>("all");
  const [results, setResults] = useState<DiscoverItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [addedKeys, setAddedKeys] = useState<
    Record<string, { id: string; mediaType: "movie" | "tv_show" }>
  >({});
  const searchSeqRef = useRef(0);

  useEffect(() => {
    if (open) {
      setQuery(initialQuery);
      setSearchError(null);
    }
  }, [open, initialQuery]);

  const runSearch = useCallback(
    async (q: string, type: QuickAddFilter) => {
      const seq = ++searchSeqRef.current;
      const trimmed = q.trim();
      if (trimmed.length < 2) {
        setResults([]);
        setSearchError(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      setSearchError(null);
      try {
        const res = await apiClient.searchDiscover({
          q: trimmed,
          type,
          page: 1,
        });
        if (seq !== searchSeqRef.current) return;
        setResults(res.items.slice(0, 12));
      } catch (err) {
        if (seq !== searchSeqRef.current) return;
        setResults([]);
        setSearchError(formatApiError(err, t("quickAdd.searchFailed")));
      } finally {
        if (seq === searchSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [t, formatApiError],
  );

  useEffect(() => {
    if (!open) return;
    const handle = window.setTimeout(() => {
      void runSearch(query, filter);
    }, 280);
    return () => window.clearTimeout(handle);
  }, [open, query, filter, runSearch]);

  const handleAddToWatchlist = async (item: DiscoverItem) => {
    const key = `${item.mediaType}:${item.tmdbId}`;
    setBusyKey(key);
    try {
      let mediaItemId = item.localMediaItemId;
      if (!mediaItemId) {
        if (item.mediaType === "tv_show") {
          const imported = await apiClient.importTmdbTvShow(item.tmdbId);
          mediaItemId = imported.item.id;
        } else {
          const imported = await apiClient.importTmdbMovie(item.tmdbId);
          mediaItemId = imported.item.id;
        }
      }
      await apiClient.addLibraryEntry({
        mediaItemId,
        status: "planned",
        inWatchlist: true,
      });
      setAddedKeys((prev) => ({
        ...prev,
        [key]: { id: mediaItemId, mediaType: item.mediaType },
      }));
      notify(t("quickAdd.addedToWatchlistTitleToast", { title: item.title }), "success");
      onAdded?.();
    } catch (err) {
      notify(formatApiError(err, t("quickAdd.addTitleFailed")), "error");
    } finally {
      setBusyKey(null);
    }
  };

  const handleOpenDetail = (item: DiscoverItem) => {
    const key = `${item.mediaType}:${item.tmdbId}`;
    const existing = addedKeys[key];
    if (existing) {
      onClose();
      navigate(mediaDetailPath(existing.id, existing.mediaType));
      return;
    }
    if (item.localMediaItemId) {
      onClose();
      navigate(mediaDetailPath(item.localMediaItemId, item.mediaType));
      return;
    }
    const targetPath =
      item.mediaType === "tv_show" ? `/tv/tmdb/${item.tmdbId}` : `/movies/tmdb/${item.tmdbId}`;
    onClose();
    navigate(targetPath);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("quickAdd.title")}
      description={t("quickAdd.subtitle")}
    >
      <div className="space-y-4">
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
          />
          <Input
            data-autofocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("quickAdd.searchPlaceholder")}
            aria-label={t("quickAdd.searchPlaceholder")}
            className="pl-9 pr-11"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={t("common.clearSearch")}
              className="absolute right-1 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-ink/[0.07] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <Tabs
          ariaLabel={t("quickAdd.filterMediaTypeAria")}
          value={filter}
          onChange={setFilter}
          items={[
            { value: "all", label: t("common.all") },
            { value: "movie", label: t("common.movies") },
            { value: "tv_show", label: t("common.tvShows") },
          ]}
        />

        <div aria-live="polite" className="max-h-[52vh] space-y-2 overflow-y-auto pr-1">
          {loading ? (
            <div className="space-y-2">
              {["qa1", "qa2", "qa3", "qa4"].map((sk) => (
                <Skeleton key={sk} className="h-16 w-full rounded-xl" />
              ))}
            </div>
          ) : searchError ? (
            <div
              role="alert"
              className="flex flex-col items-center gap-2 rounded-xl border border-state-crimson/35 bg-state-crimson/10 px-4 py-6 text-center text-xs text-state-crimson-pale"
            >
              <span>{searchError}</span>
              <Button size="sm" variant="secondary" onClick={() => void runSearch(query, filter)}>
                {t("common.retry")}
              </Button>
            </div>
          ) : query.trim().length < 2 ? (
            <div className="rounded-xl border border-dashed border-ink/[0.12] px-4 py-8 text-center text-xs text-ink-muted">
              {t("quickAdd.emptyHint")}
            </div>
          ) : results.length === 0 ? (
            <div className="rounded-xl border border-dashed border-ink/[0.12] px-4 py-8 text-center text-xs text-ink-muted">
              {t("quickAdd.noResults")}
            </div>
          ) : (
            results.map((item) => {
              const key = `${item.mediaType}:${item.tmdbId}`;
              const isAdded = Boolean(addedKeys[key]);
              const isBusy = busyKey === key;
              const year = formatReleaseYear(item.releaseDate);
              return (
                <div
                  key={key}
                  className="flex items-center justify-between gap-3 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-2.5 transition-colors hover:border-ink/[0.16]"
                >
                  <button
                    type="button"
                    onClick={() => handleOpenDetail(item)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <div className="w-10 shrink-0">
                      <MediaPoster
                        src={item.posterUrl}
                        alt={item.title}
                        mediaType={item.mediaType}
                        size="compact"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-ink">{item.title}</div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-muted">
                        {item.mediaType === "tv_show" ? (
                          <Tv aria-hidden="true" className="h-3 w-3 shrink-0" />
                        ) : (
                          <Film aria-hidden="true" className="h-3 w-3 shrink-0" />
                        )}
                        <span>
                          {item.mediaType === "tv_show" ? t("common.tvShow") : t("common.movie")}
                        </span>
                        {year && <span className="tabular-nums">· {year}</span>}
                        {item.localMediaItemId && !isAdded && (
                          <span className="text-[11px] text-ink-secondary">
                            · {t("detail.catalogBadge")}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {isAdded ? (
                      <Button size="sm" variant="subtle" onClick={() => handleOpenDetail(item)}>
                        <Check aria-hidden="true" className="h-3.5 w-3.5 text-state-emerald" />
                        {t("quickAdd.added")}
                      </Button>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={isBusy}
                          onClick={() => void handleAddToWatchlist(item)}
                        >
                          <BookmarkPlus aria-hidden="true" className="h-3.5 w-3.5" />
                          {t("quickAdd.addToWatchlist")}
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          disabled={isBusy}
                          onClick={() => handleOpenDetail(item)}
                          aria-label={t("quickAdd.openDetail")}
                          title={t("quickAdd.openDetail")}
                        >
                          <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </Dialog>
  );
}
