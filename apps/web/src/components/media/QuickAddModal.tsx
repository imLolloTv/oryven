import type { DiscoverItem } from "@oryven/shared";
import { Button, Dialog, Input, Skeleton, useToast } from "@oryven/ui";
import { BookmarkPlus, Check, ExternalLink, Film, Plus, Search, Tv, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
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
  const { t } = useI18n();

  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState<QuickAddFilter>("all");
  const [results, setResults] = useState<DiscoverItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [addedKeys, setAddedKeys] = useState<
    Record<string, { id: string; mediaType: "movie" | "tv_show" }>
  >({});

  useEffect(() => {
    if (open) {
      setQuery(initialQuery);
    }
  }, [open, initialQuery]);

  const runSearch = useCallback(async (q: string, type: QuickAddFilter) => {
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiClient.searchDiscover({
        q: trimmed,
        type,
        page: 1,
      });
      setResults(res.items.slice(0, 12));
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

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
      notify(`"${item.title}" added to your watchlist.`, "success");
      onAdded?.();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to add title.", "error");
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
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("quickAdd.searchPlaceholder")}
            aria-label={t("quickAdd.searchPlaceholder")}
            className="pl-9 pr-9"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-muted hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["all", t("common.all")],
              ["movie", t("common.movies")],
              ["tv_show", t("common.tvShows")],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setFilter(val)}
              className={
                filter === val
                  ? "rounded-lg bg-accent-active px-3 py-1.5 text-xs font-medium text-accent-ink"
                  : "rounded-lg border border-ink/[0.1] bg-canvas-subtle px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink"
              }
            >
              {label}
            </button>
          ))}
        </div>

        <div className="max-h-[52vh] space-y-2 overflow-y-auto pr-1">
          {loading ? (
            <div className="space-y-2">
              {["qa1", "qa2", "qa3", "qa4"].map((sk) => (
                <Skeleton key={sk} className="h-16 w-full rounded-xl" />
              ))}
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
              const isAdded = Boolean(addedKeys[key] || item.localMediaItemId);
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
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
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
                          <Tv className="h-3 w-3 shrink-0" />
                        ) : (
                          <Film className="h-3 w-3 shrink-0" />
                        )}
                        <span>
                          {item.mediaType === "tv_show" ? t("common.tvShow") : t("common.movie")}
                        </span>
                        {year && <span>· {year}</span>}
                      </div>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {isAdded ? (
                      <Button size="sm" variant="subtle" onClick={() => handleOpenDetail(item)}>
                        <Check className="h-3.5 w-3.5 text-state-emerald" />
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
                          <BookmarkPlus className="h-3.5 w-3.5" />
                          {t("quickAdd.addToWatchlist")}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={isBusy}
                          onClick={() => handleOpenDetail(item)}
                          title={t("quickAdd.openDetail")}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <ExternalLink className="h-3 w-3" />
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
