import { OryvenApiError } from "@oryven/api-client";
import type {
  CollectionSummary,
  LibraryEntry,
  LibrarySort,
  LibraryStatus,
  MediaType,
  PaginatedLibraryResponse,
} from "@oryven/shared";
import {
  Badge,
  Button,
  ContextMenu,
  type ContextMenuAction,
  EmptyState,
  Input,
  Pagination,
  PosterSkeleton,
  Select,
  Tabs,
  cn,
  useToast,
} from "@oryven/ui";
import {
  AlertCircle,
  Bookmark,
  Check,
  CheckCircle2,
  CheckSquare,
  Compass,
  Copy,
  ExternalLink,
  Film,
  FolderPlus,
  LayoutGrid,
  Library,
  List,
  PlayCircle,
  Search,
  Sparkles,
  Square,
  Star,
  Table2,
  Trash2,
  Tv,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { MediaCard } from "../components/media/MediaCard.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { apiClient } from "../lib/api.ts";
import {
  LIBRARY_STATUS_OPTIONS,
  formatReleaseYear,
  formatRuntime,
  mediaDetailPath,
  normalizeDisplayMediaType,
} from "../lib/media.ts";

type ViewMode = "grid" | "list" | "table";
type RatingFilter = "any" | "9" | "8" | "7" | "unrated";

const VIEW_STORAGE_KEY = "oryven.library.view";

const STATUS_TABS = [
  { value: "all" as const, label: "All" },
  ...LIBRARY_STATUS_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label })),
];

const MEDIA_TYPE_TABS = [
  { value: "all" as const, label: "All", icon: <Sparkles className="h-3.5 w-3.5" /> },
  { value: "movie" as const, label: "Movies", icon: <Film className="h-3.5 w-3.5" /> },
  { value: "tv_show" as const, label: "TV Shows", icon: <Tv className="h-3.5 w-3.5" /> },
];

function parseMediaTypeFilter(raw: string | null): MediaType | "all" {
  if (raw === "movie" || raw === "tv_show") {
    return raw;
  }
  return "all";
}

function parseStatus(raw: string | null): LibraryStatus | "all" {
  if (
    raw === "planned" ||
    raw === "in_progress" ||
    raw === "completed" ||
    raw === "paused" ||
    raw === "dropped"
  ) {
    return raw;
  }
  return "all";
}

export function LibraryPage() {
  const { markSessionExpired } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const statusFilter = parseStatus(searchParams.get("status"));
  const mediaTypeFilter = parseMediaTypeFilter(searchParams.get("type"));
  const watchlistOnly = searchParams.get("watchlist") === "true";

  const [searchText, setSearchText] = useState("");
  const [sort, setSort] = useState<LibrarySort>("updated_desc");
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>("any");
  const [yearFilter, setYearFilter] = useState("");
  const [page, setPage] = useState(1);

  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try {
      const saved = window.localStorage.getItem(VIEW_STORAGE_KEY);
      if (saved === "grid" || saved === "list" || saved === "table") return saved;
    } catch {
      // ignore storage errors
    }
    return "grid";
  });

  // Batch selection state
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchBusy, setBatchBusy] = useState(false);
  const [collections, setCollections] = useState<CollectionSummary[]>([]);
  const [batchCollectionId, setBatchCollectionId] = useState("");

  const [data, setData] = useState<PaginatedLibraryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const setAndPersistView = (mode: ViewMode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, mode);
    } catch {
      // ignore
    }
  };

  const updateQuery = (next: {
    status?: LibraryStatus | "all";
    mediaType?: MediaType | "all";
    watchlist?: boolean;
  }) => {
    const nextStatus = next.status !== undefined ? next.status : statusFilter;
    const nextType = next.mediaType !== undefined ? next.mediaType : mediaTypeFilter;
    const nextWatchlist = next.watchlist !== undefined ? next.watchlist : watchlistOnly;
    const params: Record<string, string> = {};
    if (nextStatus !== "all") params.status = nextStatus;
    if (nextType !== "all") params.type = nextType;
    if (nextWatchlist) params.watchlist = "true";
    setSearchParams(params);
    setPage(1);
  };

  const fetchLibrary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.listLibrary({
        page,
        pageSize: 20,
        mediaType: mediaTypeFilter === "all" ? undefined : mediaTypeFilter,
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
      setError(err instanceof Error ? err.message : "Failed to load your library.");
    } finally {
      setLoading(false);
    }
  }, [page, mediaTypeFilter, statusFilter, watchlistOnly, searchText, sort, markSessionExpired]);

  useEffect(() => {
    void fetchLibrary();
  }, [fetchLibrary]);

  useEffect(() => {
    if (selectMode && collections.length === 0) {
      void apiClient
        .listCollections()
        .then((res) => setCollections(res.items))
        .catch(() => {});
    }
  }, [selectMode, collections.length]);

  const filteredItems = useMemo(() => {
    const items = data?.items ?? [];
    const trimmedYear = yearFilter.trim();
    return items.filter((entry) => {
      if (ratingFilter === "unrated" && entry.rating !== null) return false;
      if (ratingFilter === "9" && (entry.rating === null || entry.rating < 9)) return false;
      if (ratingFilter === "8" && (entry.rating === null || entry.rating < 8)) return false;
      if (ratingFilter === "7" && (entry.rating === null || entry.rating < 7)) return false;
      if (trimmedYear) {
        const yr = entry.mediaItem?.releaseDate?.slice(0, 4) ?? "";
        if (!yr.startsWith(trimmedYear)) return false;
      }
      return true;
    });
  }, [data?.items, ratingFilter, yearFilter]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedIds(new Set(filteredItems.map((i) => i.id)));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const handleQuickUpdate = async (
    entry: LibraryEntry,
    patch: { status?: LibraryStatus; inWatchlist?: boolean },
    msg: string,
  ) => {
    try {
      await apiClient.updateLibraryEntry(entry.id, patch);
      notify(msg, "success");
      await fetchLibrary();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Update failed.", "error");
    }
  };

  const handleQuickRemove = async (entry: LibraryEntry) => {
    try {
      await apiClient.deleteLibraryEntry(entry.id);
      notify(`Removed "${entry.mediaItem?.title ?? "title"}" from library.`, "info");
      await fetchLibrary();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Remove failed.", "error");
    }
  };

  const handleBatchStatus = async (status: LibraryStatus) => {
    if (selectedIds.size === 0) return;
    setBatchBusy(true);
    try {
      await Promise.all(
        Array.from(selectedIds).map((id) => apiClient.updateLibraryEntry(id, { status })),
      );
      notify(`Updated ${selectedIds.size} item(s) to "${status.replace("_", " ")}".`, "success");
      clearSelection();
      await fetchLibrary();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Batch status update failed.", "error");
    } finally {
      setBatchBusy(false);
    }
  };

  const handleBatchAddToCollection = async (collectionId: string) => {
    if (!collectionId || selectedIds.size === 0) return;
    const targets = filteredItems.filter((item) => selectedIds.has(item.id));
    setBatchBusy(true);
    try {
      await Promise.all(
        targets.map((item) =>
          apiClient.addCollectionItem(collectionId, { mediaItemId: item.mediaItemId }),
        ),
      );
      notify(`Added ${targets.length} item(s) to collection.`, "success");
      setBatchCollectionId("");
      clearSelection();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to add to collection.", "error");
    } finally {
      setBatchBusy(false);
    }
  };

  const handleBatchRemove = async () => {
    if (selectedIds.size === 0) return;
    setBatchBusy(true);
    try {
      await Promise.all(Array.from(selectedIds).map((id) => apiClient.deleteLibraryEntry(id)));
      notify(`Removed ${selectedIds.size} item(s) from library.`, "info");
      clearSelection();
      await fetchLibrary();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Batch removal failed.", "error");
    } finally {
      setBatchBusy(false);
    }
  };

  const buildItemContextActions = (entry: LibraryEntry): ContextMenuAction[] => {
    const media = entry.mediaItem;
    const href = mediaDetailPath(entry.mediaItemId, media?.mediaType);
    return [
      {
        id: "open",
        label: "Open details",
        icon: <ExternalLink className="h-3.5 w-3.5" />,
        onSelect: () => navigate(href),
      },
      {
        id: "complete",
        label: "Mark completed",
        icon: <CheckCircle2 className="h-3.5 w-3.5" />,
        disabled: entry.status === "completed",
        onSelect: () =>
          void handleQuickUpdate(entry, { status: "completed" }, "Marked as completed."),
      },
      {
        id: "in_progress",
        label: "Mark in progress",
        icon: <PlayCircle className="h-3.5 w-3.5" />,
        disabled: entry.status === "in_progress",
        onSelect: () =>
          void handleQuickUpdate(entry, { status: "in_progress" }, "Marked as in progress."),
      },
      {
        id: "watchlist",
        label: entry.inWatchlist ? "Remove from watchlist" : "Add to watchlist",
        icon: <Bookmark className="h-3.5 w-3.5" />,
        onSelect: () =>
          void handleQuickUpdate(
            entry,
            { inWatchlist: !entry.inWatchlist },
            entry.inWatchlist ? "Removed from watchlist." : "Added to watchlist.",
          ),
      },
      {
        id: "copy",
        label: "Copy link",
        icon: <Copy className="h-3.5 w-3.5" />,
        separatorBefore: true,
        onSelect: () => {
          void navigator.clipboard.writeText(`${window.location.origin}${href}`);
          notify("Link copied to clipboard.", "success");
        },
      },
      {
        id: "remove",
        label: "Remove from library",
        icon: <Trash2 className="h-3.5 w-3.5" />,
        danger: true,
        separatorBefore: true,
        onSelect: () => void handleQuickRemove(entry),
      },
    ];
  };

  const pageHeading = watchlistOnly
    ? "Watchlist"
    : statusFilter === "in_progress"
      ? "In Progress"
      : statusFilter === "completed"
        ? "Completed"
        : "Library";

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[#f4f4f6] sm:text-3xl">
            {pageHeading}
          </h1>
          <p className="text-sm text-[#9c9caa]">
            {data && !loading
              ? `${filteredItems.length.toLocaleString()} shown (${data.pagination.totalItems.toLocaleString()} total)`
              : "Your private collection of films, TV shows, ratings, and watchlists."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Switcher */}
          <fieldset
            aria-label="Library layout"
            className="inline-flex rounded-xl border border-white/[0.08] bg-[#0c0c12] p-0.5"
          >
            {(
              [
                { mode: "grid", label: "Grid view", icon: LayoutGrid },
                { mode: "list", label: "List view", icon: List },
                { mode: "table", label: "Table view", icon: Table2 },
              ] as const
            ).map(({ mode, label, icon: Icon }) => (
              <button
                key={mode}
                type="button"
                aria-label={label}
                aria-pressed={viewMode === mode}
                onClick={() => setAndPersistView(mode)}
                className={cn(
                  "inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition-colors",
                  viewMode === mode
                    ? "bg-[#8c7ae6] text-white"
                    : "text-[#9c9caa] hover:text-[#f4f4f6]",
                )}
              >
                <Icon className="h-4 w-4" />
              </button>
            ))}
          </fieldset>

          <Button
            variant={selectMode ? "primary" : "secondary"}
            size="sm"
            onClick={() => {
              setSelectMode((prev) => {
                if (prev) clearSelection();
                return !prev;
              });
            }}
          >
            <CheckSquare className="h-4 w-4" />
            {selectMode ? "Done selecting" : "Select"}
          </Button>

          <Link to="/discover">
            <Button variant="secondary" size="sm">
              <Compass className="h-4 w-4" />
              Discover
            </Button>
          </Link>
        </div>
      </header>

      {/* Batch Action Bar */}
      {selectMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#8c7ae6]/35 bg-[#8c7ae6]/10 px-4 py-3">
          <div className="flex items-center gap-3 text-xs font-medium text-[#f4f4f6]">
            <span>{selectedIds.size} selected</span>
            <button
              type="button"
              onClick={selectAllVisible}
              className="cursor-pointer text-[#c4b8f8] hover:underline"
            >
              Select all ({filteredItems.length})
            </button>
            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={clearSelection}
                className="cursor-pointer text-[#9c9caa] hover:text-white"
              >
                Clear
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Batch change status"
              disabled={batchBusy || selectedIds.size === 0}
              value=""
              onChange={(e) => {
                if (e.target.value) void handleBatchStatus(e.target.value as LibraryStatus);
              }}
              className="h-8 w-40 text-xs"
            >
              <option value="">Set status…</option>
              {LIBRARY_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>

            {collections.length > 0 && (
              <div className="flex items-center gap-1.5">
                <FolderPlus className="h-3.5 w-3.5 text-[#c4b8f8]" />
                <Select
                  aria-label="Batch add to collection"
                  disabled={batchBusy || selectedIds.size === 0}
                  value={batchCollectionId}
                  onChange={(e) => {
                    setBatchCollectionId(e.target.value);
                    if (e.target.value) void handleBatchAddToCollection(e.target.value);
                  }}
                  className="h-8 w-44 text-xs"
                >
                  <option value="">Add to collection…</option>
                  {collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <Button
              size="sm"
              variant="ghost"
              disabled={batchBusy || selectedIds.size === 0}
              className="text-[#eba1a1] hover:bg-[#d96b6b]/15 hover:text-white"
              onClick={() => void handleBatchRemove()}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </Button>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Tabs
            ariaLabel="Filter library by status"
            items={STATUS_TABS}
            value={statusFilter}
            onChange={(nextStatus) => updateQuery({ status: nextStatus })}
          />

          <Tabs
            ariaLabel="Filter library by media type"
            items={MEDIA_TYPE_TABS}
            value={mediaTypeFilter}
            onChange={(nextType) => updateQuery({ mediaType: nextType })}
          />
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b6b7a]" />
            <Input
              type="search"
              aria-label="Filter library by title"
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setPage(1);
              }}
              placeholder="Filter by title…"
              className="pl-10"
            />
          </div>

          <Select
            aria-label="Filter by rating"
            value={ratingFilter}
            onChange={(e) => setRatingFilter(e.target.value as RatingFilter)}
            className="sm:w-36"
          >
            <option value="any">Any rating</option>
            <option value="9">Rated 9+</option>
            <option value="8">Rated 8+</option>
            <option value="7">Rated 7+</option>
            <option value="unrated">Unrated</option>
          </Select>

          <Input
            type="text"
            inputMode="numeric"
            maxLength={4}
            aria-label="Filter by release year"
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value.replace(/[^0-9]/g, ""))}
            placeholder="Year (e.g. 2024)"
            className="sm:w-36"
          />

          <button
            type="button"
            aria-pressed={watchlistOnly}
            onClick={() => updateQuery({ watchlist: !watchlistOnly })}
            className={cn(
              "inline-flex h-[42px] cursor-pointer items-center justify-center gap-2 rounded-xl border px-3.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c7ae6]/70",
              watchlistOnly
                ? "border-[#8c7ae6]/40 bg-[#8c7ae6]/15 text-[#f4f4f6]"
                : "border-white/[0.09] bg-[#0c0c12] text-[#9c9caa] hover:border-white/[0.15] hover:text-[#f4f4f6]",
            )}
          >
            <Bookmark
              className={cn("h-3.5 w-3.5", watchlistOnly && "fill-current text-[#c4b8f8]")}
            />
            Watchlist
          </button>

          <Select
            aria-label="Sort library"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as LibrarySort);
              setPage(1);
            }}
            className="sm:w-44"
          >
            <option value="updated_desc">Recently updated</option>
            <option value="created_desc">Recently added</option>
            <option value="rating_desc">Highest rated</option>
            <option value="title_asc">Title (A–Z)</option>
          </Select>

          {(ratingFilter !== "any" || yearFilter.trim() !== "") && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setRatingFilter("any");
                setYearFilter("");
              }}
            >
              <X className="h-3.5 w-3.5" />
              Reset filters
            </Button>
          )}
        </div>
      </div>

      {/* Error */}
      {error && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-2xl border border-[#d96b6b]/30 bg-[#d96b6b]/10 p-4 text-sm text-[#f7d4d4] sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#eba1a1]" />
            <span>{error}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={() => void fetchLibrary()}>
            Retry
          </Button>
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {["l1", "l2", "l3", "l4", "l5", "l6", "l7", "l8", "l9", "l10"].map((key) => (
            <PosterSkeleton key={key} />
          ))}
        </div>
      )}

      {/* Empty */}
      {!loading && !error && data && filteredItems.length === 0 && (
        <EmptyState
          icon={<Library className="h-5 w-5" />}
          title="No titles match this view"
          description={
            searchText ||
            statusFilter !== "all" ||
            mediaTypeFilter !== "all" ||
            watchlistOnly ||
            ratingFilter !== "any" ||
            yearFilter
              ? "Try adjusting your search or clearing active filters."
              : "Start building your library by discovering movies and TV shows."
          }
          action={
            <Link to="/discover">
              <Button size="sm">Discover titles</Button>
            </Link>
          }
        />
      )}

      {/* GRID VIEW */}
      {!loading && !error && filteredItems.length > 0 && viewMode === "grid" && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {filteredItems.map((entry) => {
            const media = entry.mediaItem;
            const title = media?.title ?? "Untitled";
            const year = formatReleaseYear(media?.releaseDate);
            const runtime = formatRuntime(media?.runtimeMinutes);
            const selected = selectedIds.has(entry.id);
            const subtitle =
              media?.mediaType === "tv_show" && entry.progress
                ? `${entry.progress.watchedEpisodes}/${entry.progress.totalEpisodes} eps · ${entry.progress.completionPercentage}%`
                : [year, runtime].filter(Boolean).join(" · ") || undefined;

            return (
              <ContextMenu key={entry.id} title={title} items={buildItemContextActions(entry)}>
                <div className="relative">
                  {selectMode && (
                    <button
                      type="button"
                      aria-label={selected ? `Deselect ${title}` : `Select ${title}`}
                      onClick={() => toggleSelect(entry.id)}
                      className={cn(
                        "absolute left-2 top-2 z-10 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border transition-colors",
                        selected
                          ? "border-[#8c7ae6] bg-[#8c7ae6] text-white"
                          : "border-white/25 bg-black/70 text-white/80 hover:border-white",
                      )}
                    >
                      {selected ? <Check className="h-4 w-4" /> : <Square className="h-4 w-4" />}
                    </button>
                  )}
                  <MediaCard
                    to={mediaDetailPath(entry.mediaItemId, media?.mediaType)}
                    title={title}
                    posterUrl={media?.posterUrl}
                    mediaType={normalizeDisplayMediaType(media?.mediaType)}
                    subtitle={subtitle}
                    rating={entry.rating}
                    status={entry.status}
                    inWatchlist={entry.inWatchlist}
                  />
                </div>
              </ContextMenu>
            );
          })}
        </div>
      )}

      {/* LIST VIEW */}
      {!loading && !error && filteredItems.length > 0 && viewMode === "list" && (
        <ul className="space-y-2.5">
          {filteredItems.map((entry) => {
            const media = entry.mediaItem;
            const title = media?.title ?? "Untitled";
            const selected = selectedIds.has(entry.id);
            const href = mediaDetailPath(entry.mediaItemId, media?.mediaType);

            return (
              <li key={entry.id}>
                <ContextMenu title={title} items={buildItemContextActions(entry)}>
                  <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/[0.07] bg-[#0c0c12] p-3 transition-colors hover:border-white/[0.14]">
                    <div className="flex min-w-0 items-center gap-3.5">
                      {selectMode && (
                        <button
                          type="button"
                          aria-label={selected ? `Deselect ${title}` : `Select ${title}`}
                          onClick={() => toggleSelect(entry.id)}
                          className={cn(
                            "inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md border",
                            selected
                              ? "border-[#8c7ae6] bg-[#8c7ae6] text-white"
                              : "border-white/20 text-[#9c9caa]",
                          )}
                        >
                          {selected ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Square className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                      <Link
                        to={href}
                        className="h-16 w-11 shrink-0 overflow-hidden rounded-lg bg-[#151520]"
                      >
                        {media?.posterUrl && (
                          <img
                            src={media.posterUrl}
                            alt={title}
                            className="h-full w-full object-cover"
                          />
                        )}
                      </Link>
                      <div className="min-w-0 space-y-1">
                        <Link
                          to={href}
                          className="block truncate text-sm font-semibold text-[#f4f4f6] hover:text-[#c4b8f8]"
                        >
                          {title}
                        </Link>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#9c9caa]">
                          <Badge variant="neutral">
                            {media?.mediaType === "tv_show" ? "TV Show" : "Movie"}
                          </Badge>
                          <Badge variant="accent">{entry.status.replace("_", " ")}</Badge>
                          {formatReleaseYear(media?.releaseDate) && (
                            <span>{formatReleaseYear(media?.releaseDate)}</span>
                          )}
                          {entry.inWatchlist && <Badge variant="info">Watchlist</Badge>}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      {entry.rating !== null && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#d9a441]">
                          <Star className="h-3.5 w-3.5 fill-current" />
                          {entry.rating}/10
                        </span>
                      )}
                    </div>
                  </div>
                </ContextMenu>
              </li>
            );
          })}
        </ul>
      )}

      {/* TABLE VIEW */}
      {!loading && !error && filteredItems.length > 0 && viewMode === "table" && (
        <div className="overflow-x-auto rounded-2xl border border-white/[0.07] bg-[#0c0c12]">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.07] text-[11px] uppercase tracking-wider text-[#6b6b7a]">
                {selectMode && <th className="w-10 px-3 py-3" />}
                <th className="px-4 py-3">Title</th>
                <th className="px-3 py-3">Type</th>
                <th className="px-3 py-3">Year</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Rating</th>
                <th className="px-3 py-3">Watchlist</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filteredItems.map((entry) => {
                const media = entry.mediaItem;
                const title = media?.title ?? "Untitled";
                const selected = selectedIds.has(entry.id);
                const href = mediaDetailPath(entry.mediaItemId, media?.mediaType);

                return (
                  <tr key={entry.id} className="transition-colors hover:bg-white/[0.03]">
                    {selectMode && (
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          checked={selected}
                          aria-label={`Select ${title}`}
                          onChange={() => toggleSelect(entry.id)}
                          className="h-4 w-4 rounded accent-[#8c7ae6]"
                        />
                      </td>
                    )}
                    <td className="px-4 py-3 font-medium text-[#f4f4f6]">
                      <ContextMenu title={title} items={buildItemContextActions(entry)}>
                        <Link to={href} className="hover:text-[#c4b8f8]">
                          {title}
                        </Link>
                      </ContextMenu>
                    </td>
                    <td className="px-3 py-3 text-[#9c9caa]">
                      {media?.mediaType === "tv_show" ? "TV Show" : "Movie"}
                    </td>
                    <td className="px-3 py-3 text-[#9c9caa]">
                      {formatReleaseYear(media?.releaseDate) ?? "—"}
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant="neutral">{entry.status.replace("_", " ")}</Badge>
                    </td>
                    <td className="px-3 py-3 text-[#d9a441]">
                      {entry.rating !== null ? `★ ${entry.rating}/10` : "—"}
                    </td>
                    <td className="px-3 py-3 text-[#9c9caa]">{entry.inWatchlist ? "Yes" : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {!loading && data && data.pagination.totalPages > 1 && (
        <Pagination
          page={data.pagination.page}
          totalPages={data.pagination.totalPages}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}
