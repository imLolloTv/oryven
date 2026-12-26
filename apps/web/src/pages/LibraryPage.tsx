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
  buttonVariants,
  Checkbox,
  ConfirmDialog,
  ContextMenu,
  type ContextMenuAction,
  cn,
  Dialog,
  EmptyState,
  Input,
  Pagination,
  PosterSkeleton,
  Select,
  Skeleton,
  Tabs,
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
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  Table2,
  Trash2,
  Tv,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { MediaCard } from "../components/media/MediaCard.tsx";
import { QuickAddModal } from "../components/media/QuickAddModal.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";
import {
  formatReleaseYear,
  formatRuntime,
  LIBRARY_STATUS_I18N_KEY,
  LIBRARY_STATUS_OPTIONS,
  mediaDetailPath,
  normalizeDisplayMediaType,
} from "../lib/media.ts";
import { type RealtimeBatch, useRealtimeRefresh } from "../realtime/RealtimeContext.tsx";

type ViewMode = "grid" | "list" | "table";
type RatingFilter = "any" | "9" | "8" | "7" | "unrated";

const VIEW_STORAGE_KEY = "oryven.library.view";
const STANDARD_LIBRARY_PAGE_SIZE = 24;

function getLibraryGridColumns(width: number): number {
  if (width >= 1536) return 7;
  if (width >= 1280) return 6;
  if (width >= 1024) return 5;
  if (width >= 768) return 4;
  if (width >= 640) return 3;
  return 2;
}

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
  const { t, formatApiError, formatPlural } = useI18n();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const statusFilter = parseStatus(searchParams.get("status"));
  const mediaTypeFilter = parseMediaTypeFilter(searchParams.get("type"));
  const watchlistOnly = searchParams.get("watchlist") === "true";

  const [searchText, setSearchText] = useState(() => searchParams.get("q") ?? "");
  const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get("q") ?? "");
  const [sort, setSort] = useState<LibrarySort>(() => {
    const raw = searchParams.get("sort");
    if (
      raw === "updated_desc" ||
      raw === "created_desc" ||
      raw === "rating_desc" ||
      raw === "title_asc"
    ) {
      return raw;
    }
    return "updated_desc";
  });
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>(() => {
    const raw = searchParams.get("rating");
    if (raw === "9" || raw === "8" || raw === "7" || raw === "unrated") return raw;
    return "any";
  });
  const [yearFilter, setYearFilter] = useState(() => searchParams.get("year") ?? "");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [page, setPage] = useState(() => {
    const parsed = Number(searchParams.get("page"));
    return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
  });
  const [pendingRemoveEntry, setPendingRemoveEntry] = useState<LibraryEntry | null>(null);
  const [confirmBatchRemoveOpen, setConfirmBatchRemoveOpen] = useState(false);
  const fetchSeqRef = useRef(0);

  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try {
      const saved = window.localStorage.getItem(VIEW_STORAGE_KEY);
      if (saved === "grid" || saved === "list" || saved === "table") return saved;
    } catch {
      // ignore storage errors
    }
    return "grid";
  });
  const [gridColumns, setGridColumns] = useState(() => getLibraryGridColumns(window.innerWidth));
  const pageSize = useMemo(
    () =>
      viewMode === "grid"
        ? Math.ceil(STANDARD_LIBRARY_PAGE_SIZE / gridColumns) * gridColumns
        : STANDARD_LIBRARY_PAGE_SIZE,
    [gridColumns, viewMode],
  );

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchBusy, setBatchBusy] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [collections, setCollections] = useState<CollectionSummary[]>([]);
  const [batchCollectionId, setBatchCollectionId] = useState("");
  const previousPageSizeRef = useRef(pageSize);

  useEffect(() => {
    const updateColumns = () => setGridColumns(getLibraryGridColumns(window.innerWidth));
    window.addEventListener("resize", updateColumns);
    return () => window.removeEventListener("resize", updateColumns);
  }, []);

  useEffect(() => {
    if (previousPageSizeRef.current !== pageSize) {
      previousPageSizeRef.current = pageSize;
      setPage(1);
    }
  }, [pageSize]);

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

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setDebouncedSearch(searchText);
    }, 250);
    return () => window.clearTimeout(handle);
  }, [searchText]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (mediaTypeFilter !== "all") params.set("type", mediaTypeFilter);
    if (watchlistOnly) params.set("watchlist", "true");
    if (debouncedSearch.trim()) params.set("q", debouncedSearch.trim());
    if (sort !== "updated_desc") params.set("sort", sort);
    if (ratingFilter !== "any") params.set("rating", ratingFilter);
    if (yearFilter.trim()) params.set("year", yearFilter.trim());
    if (page > 1) params.set("page", String(page));
    const nextStr = params.toString();
    const currStr = searchParams.toString();
    if (nextStr !== currStr) {
      setSearchParams(params, { replace: true });
    }
  }, [
    statusFilter,
    mediaTypeFilter,
    watchlistOnly,
    debouncedSearch,
    sort,
    ratingFilter,
    yearFilter,
    page,
    searchParams,
    setSearchParams,
  ]);

  const fetchLibrary = useCallback(
    async (silent = false) => {
      const seq = ++fetchSeqRef.current;
      if (!silent) {
        setLoading(true);
      }
      setError(null);
      const trimmedYear = yearFilter.trim();
      const parsedYear = /^\d{4}$/.test(trimmedYear) ? Number(trimmedYear) : undefined;
      try {
        const response = await apiClient.listLibrary({
          page,
          pageSize,
          mediaType: mediaTypeFilter === "all" ? undefined : mediaTypeFilter,
          status: statusFilter === "all" ? undefined : statusFilter,
          inWatchlist: watchlistOnly ? true : undefined,
          q: debouncedSearch.trim() ? debouncedSearch.trim() : undefined,
          minRating:
            ratingFilter === "9" || ratingFilter === "8" || ratingFilter === "7"
              ? Number(ratingFilter)
              : undefined,
          unrated: ratingFilter === "unrated" ? true : undefined,
          releaseYear: parsedYear,
          sort,
        });
        if (seq !== fetchSeqRef.current) return;
        setData(response);
      } catch (err) {
        if (seq !== fetchSeqRef.current) return;
        if (err instanceof OryvenApiError && err.status === 401) {
          markSessionExpired();
          return;
        }
        setError(formatApiError(err, t("errors.INTERNAL_ERROR")));
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [
      page,
      pageSize,
      mediaTypeFilter,
      statusFilter,
      watchlistOnly,
      debouncedSearch,
      ratingFilter,
      yearFilter,
      sort,
      markSessionExpired,
      formatApiError,
      t,
    ],
  );

  useEffect(() => {
    void fetchLibrary();
  }, [fetchLibrary]);

  useRealtimeRefresh(
    ["library", "activity"],
    useCallback(
      (batch: RealtimeBatch) => {
        if (
          !batch.resyncRequired &&
          !batch.resources.has("activity") &&
          batch.events.length > 0 &&
          batch.events.every(
            (ev) =>
              ev.type === "library.item.updated" &&
              typeof ev.payload?.libraryEntryId === "string" &&
              statusFilter === "all" &&
              !watchlistOnly,
          )
        ) {
          setData((prev) => {
            if (!prev) return prev;
            let changed = false;
            const nextItems = prev.items.map((entry) => {
              const matchingEvent = batch.events.find(
                (ev) => ev.payload?.libraryEntryId === entry.id,
              );
              if (!matchingEvent) return entry;
              changed = true;
              const p = matchingEvent.payload;
              return {
                ...entry,
                ...(typeof p.status === "string" ? { status: p.status as LibraryStatus } : {}),
                ...(typeof p.inWatchlist === "boolean" ? { inWatchlist: p.inWatchlist } : {}),
                ...(typeof p.rating === "number" || p.rating === null ? { rating: p.rating } : {}),
              };
            });
            return changed ? { ...prev, items: nextItems } : prev;
          });
          return;
        }
        void fetchLibrary(true);
      },
      [fetchLibrary, statusFilter, watchlistOnly],
    ),
  );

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
    if (!trimmedYear || /^\d{4}$/.test(trimmedYear)) {
      return items;
    }
    return items.filter((entry) => {
      const yr = entry.mediaItem?.releaseDate?.slice(0, 4) ?? "";
      return yr.startsWith(trimmedYear);
    });
  }, [data?.items, yearFilter]);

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
      await fetchLibrary(true);
    } catch (err) {
      notify(formatApiError(err, t("errors.INTERNAL_ERROR")), "error");
    }
  };

  const handleQuickRemove = async (entry: LibraryEntry) => {
    try {
      await apiClient.deleteLibraryEntry(entry.id);
      notify(
        t("library.removedTitleToast", {
          title: entry.mediaItem?.title ?? t("library.thisTitle"),
        }),
        "info",
      );
      await fetchLibrary(true);
    } catch (err) {
      notify(formatApiError(err, t("errors.INTERNAL_ERROR")), "error");
    }
  };

  const handleBatchStatus = async (status: LibraryStatus) => {
    if (selectedIds.size === 0) return;
    setBatchBusy(true);
    try {
      await Promise.all(
        Array.from(selectedIds).map((id) => apiClient.updateLibraryEntry(id, { status })),
      );
      const statusLabel = t(LIBRARY_STATUS_I18N_KEY[status]);
      notify(
        formatPlural(selectedIds.size, {
          one: t("library.batchUpdatedStatusToastOne", {
            count: selectedIds.size,
            status: statusLabel,
          }),
          other: t("library.batchUpdatedStatusToastOther", {
            count: selectedIds.size,
            status: statusLabel,
          }),
        }),
        "success",
      );
      clearSelection();
      await fetchLibrary(true);
    } catch (err) {
      notify(formatApiError(err, t("errors.INTERNAL_ERROR")), "error");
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
      notify(
        formatPlural(targets.length, {
          one: t("library.batchAddedCollectionToastOne", { count: targets.length }),
          other: t("library.batchAddedCollectionToastOther", { count: targets.length }),
        }),
        "success",
      );
      setBatchCollectionId("");
      clearSelection();
    } catch (err) {
      notify(formatApiError(err, t("errors.INTERNAL_ERROR")), "error");
    } finally {
      setBatchBusy(false);
    }
  };

  const handleBatchRemove = async () => {
    if (selectedIds.size === 0) return;
    setBatchBusy(true);
    try {
      await Promise.all(Array.from(selectedIds).map((id) => apiClient.deleteLibraryEntry(id)));
      notify(
        formatPlural(selectedIds.size, {
          one: t("library.batchRemovedLibraryToastOne", { count: selectedIds.size }),
          other: t("library.batchRemovedLibraryToastOther", { count: selectedIds.size }),
        }),
        "info",
      );
      clearSelection();
      await fetchLibrary(true);
    } catch (err) {
      notify(formatApiError(err, t("errors.INTERNAL_ERROR")), "error");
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
        label: t("common.openDetails"),
        icon: <ExternalLink className="h-3.5 w-3.5" />,
        onSelect: () => navigate(href),
      },
      {
        id: "complete",
        label: t("discover.markCompleted"),
        icon: <CheckCircle2 className="h-3.5 w-3.5" />,
        disabled: entry.status === "completed",
        onSelect: () =>
          void handleQuickUpdate(entry, { status: "completed" }, t("discover.markCompleted")),
      },
      {
        id: "in_progress",
        label: t("discover.markInProgress"),
        icon: <PlayCircle className="h-3.5 w-3.5" />,
        disabled: entry.status === "in_progress",
        onSelect: () =>
          void handleQuickUpdate(entry, { status: "in_progress" }, t("discover.markInProgress")),
      },
      {
        id: "dropped",
        label: t("library.markDropped"),
        icon: <X className="h-3.5 w-3.5" />,
        disabled: entry.status === "dropped",
        onSelect: () =>
          void handleQuickUpdate(
            entry,
            { status: "dropped", inWatchlist: false },
            "Marked as dropped. Watch history preserved.",
          ),
      },
      {
        id: "watchlist",
        label: entry.inWatchlist ? t("library.removeFromWatchlist") : t("library.addToWatchlist"),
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
        label: t("discover.copyLink"),
        icon: <Copy className="h-3.5 w-3.5" />,
        separatorBefore: true,
        onSelect: () => {
          void navigator.clipboard.writeText(`${window.location.origin}${href}`);
          notify(t("common.linkCopied"), "success");
        },
      },
      {
        id: "remove",
        label: t("library.removeFromLibrary"),
        icon: <Trash2 className="h-3.5 w-3.5" />,
        danger: true,
        separatorBefore: true,
        onSelect: () => setPendingRemoveEntry(entry),
      },
    ];
  };

  const statusTabs = useMemo(
    () => [
      { value: "all" as const, label: t("common.all") },
      { value: "planned" as const, label: t("common.planned") },
      { value: "in_progress" as const, label: t("common.inProgress") },
      { value: "completed" as const, label: t("common.completed") },
      { value: "paused" as const, label: t("common.onHold") },
      { value: "dropped" as const, label: t("common.dropped") },
    ],
    [t],
  );

  const mediaTypeTabs = useMemo(
    () => [
      { value: "all" as const, label: t("common.all"), icon: <Sparkles className="h-3.5 w-3.5" /> },
      {
        value: "movie" as const,
        label: t("common.movies"),
        icon: <Film className="h-3.5 w-3.5" />,
      },
      {
        value: "tv_show" as const,
        label: t("common.tvShows"),
        icon: <Tv className="h-3.5 w-3.5" />,
      },
    ],
    [t],
  );

  const pageHeading = watchlistOnly
    ? t("common.watchlist")
    : statusFilter === "in_progress"
      ? t("common.inProgress")
      : statusFilter === "completed"
        ? t("common.completed")
        : statusFilter === "dropped"
          ? t("common.dropped")
          : statusFilter === "paused"
            ? t("common.onHold")
            : statusFilter === "planned"
              ? t("common.planned")
              : t("library.title");

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-ink/[0.09] pb-5 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {pageHeading}
          </h1>
          <p className="text-sm text-ink-secondary tabular-nums">
            {data && !loading
              ? t("library.shownOfTotal", {
                  shown: filteredItems.length.toLocaleString(),
                  total: data.pagination.totalItems.toLocaleString(),
                })
              : t("library.subtitle")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" onClick={() => setQuickAddOpen(true)}>
            <Plus className="h-4 w-4" />
            {t("quickAdd.button")}
          </Button>
          <fieldset
            aria-label={t("library.title")}
            className="inline-flex rounded-xl border border-ink/[0.09] bg-canvas-subtle p-0.5"
          >
            {(
              [
                { mode: "grid", label: t("library.gridView"), icon: LayoutGrid },
                { mode: "list", label: t("library.listView"), icon: List },
                { mode: "table", label: t("library.tableView"), icon: Table2 },
              ] as const
            ).map(({ mode, label, icon: Icon }) => (
              <button
                key={mode}
                type="button"
                aria-label={label}
                aria-pressed={viewMode === mode}
                onClick={() => setAndPersistView(mode)}
                className={cn(
                  "inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg transition-[background-color,color,box-shadow,transform] duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:h-8 sm:w-8",
                  viewMode === mode
                    ? "bg-accent-solid text-accent-ink shadow-[0_2px_10px_rgba(229,160,13,0.26)]"
                    : "text-ink-secondary hover:text-ink",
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
            {selectMode ? t("library.doneSelecting") : t("library.selectBtn")}
          </Button>

          <Link to="/discover" className={buttonVariants({ variant: "secondary", size: "sm" })}>
            <Compass className="h-4 w-4" />
            {t("nav.discover")}
          </Link>
        </div>
      </header>

      {selectMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/35 bg-ink/10 px-4 py-3">
          <div className="flex items-center gap-3 text-xs font-medium text-ink tabular-nums">
            <span>{t("library.selectedCount", { count: selectedIds.size })}</span>
            <button
              type="button"
              onClick={selectAllVisible}
              className="cursor-pointer text-ink hover:underline"
            >
              {t("library.selectAllVisible", { count: filteredItems.length })}
            </button>
            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={clearSelection}
                className="cursor-pointer text-ink-secondary hover:text-ink"
              >
                {t("common.clear")}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label={t("library.setStatusPlaceholder")}
              disabled={batchBusy || selectedIds.size === 0}
              value=""
              onChange={(e) => {
                if (e.target.value) void handleBatchStatus(e.target.value as LibraryStatus);
              }}
              className="min-h-9 w-40 text-xs sm:min-h-8"
            >
              <option value="">{t("library.setStatusPlaceholder")}</option>
              {LIBRARY_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {t(LIBRARY_STATUS_I18N_KEY[opt.value])}
                </option>
              ))}
            </Select>

            {collections.length > 0 && (
              <div className="flex items-center gap-1.5">
                <FolderPlus className="h-3.5 w-3.5 text-ink" />
                <Select
                  aria-label={t("library.addToCollectionPlaceholder")}
                  disabled={batchBusy || selectedIds.size === 0}
                  value={batchCollectionId}
                  onChange={(e) => {
                    setBatchCollectionId(e.target.value);
                    if (e.target.value) void handleBatchAddToCollection(e.target.value);
                  }}
                  className="min-h-9 w-44 text-xs sm:min-h-8"
                >
                  <option value="">{t("library.addToCollectionPlaceholder")}</option>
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
              variant="danger"
              disabled={batchBusy || selectedIds.size === 0}
              onClick={() => setConfirmBatchRemoveOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t("library.removeBtn")}
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Tabs
            ariaLabel={t("library.filterStatusAria")}
            items={statusTabs}
            value={statusFilter}
            onChange={(nextStatus) => updateQuery({ status: nextStatus })}
          />

          <Tabs
            ariaLabel={t("library.filterMediaTypeAria")}
            items={mediaTypeTabs}
            value={mediaTypeFilter}
            onChange={(nextType) => updateQuery({ mediaType: nextType })}
          />
        </div>

        <div className="flex items-center gap-2 sm:flex-row sm:flex-wrap">
          <div className="relative min-w-0 flex-1 sm:min-w-[200px]">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <Input
              type="search"
              aria-label={t("library.filterTitleAria")}
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setPage(1);
              }}
              placeholder={t("library.filterPlaceholder")}
              className="pl-10"
            />
          </div>

          {/* Mobile compact filter sheet trigger */}
          <Button
            type="button"
            variant={
              ratingFilter !== "any" || yearFilter.trim() !== "" || watchlistOnly
                ? "primary"
                : "secondary"
            }
            size="md"
            onClick={() => setMobileFiltersOpen(true)}
            className="shrink-0 sm:hidden"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>{t("library.filterSortTitle")}</span>
            {(ratingFilter !== "any" || yearFilter.trim() !== "" || watchlistOnly) && (
              <span className="rounded-full bg-canvas/20 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">
                {
                  [ratingFilter !== "any", yearFilter.trim() !== "", watchlistOnly].filter(Boolean)
                    .length
                }
              </span>
            )}
          </Button>

          {/* Desktop / tablet inline secondary filters */}
          <div className="hidden flex-wrap items-center gap-2.5 sm:flex">
            <Select
              aria-label={t("library.filterRatingAria")}
              value={ratingFilter}
              onChange={(e) => setRatingFilter(e.target.value as RatingFilter)}
              className="w-36"
            >
              <option value="any">{t("library.ratingAny")}</option>
              <option value="9">{t("library.rating9Plus")}</option>
              <option value="8">{t("library.rating8Plus")}</option>
              <option value="7">{t("library.rating7Plus")}</option>
              <option value="unrated">{t("library.ratingUnrated")}</option>
            </Select>

            <Input
              type="text"
              inputMode="numeric"
              maxLength={4}
              aria-label={t("library.filterYearAria")}
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value.replace(/[^0-9]/g, ""))}
              placeholder={t("library.yearPlaceholder")}
              className="w-36"
            />

            <button
              type="button"
              aria-pressed={watchlistOnly}
              onClick={() => updateQuery({ watchlist: !watchlistOnly })}
              className={cn(
                "inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink",
                watchlistOnly
                  ? "border-ink/40 bg-ink/15 text-ink"
                  : "border-ink/[0.11] bg-canvas-subtle text-ink-secondary hover:border-ink/[0.18] hover:text-ink",
              )}
            >
              <Bookmark className={cn("h-3.5 w-3.5", watchlistOnly && "fill-current text-ink")} />
              {t("common.watchlist")}
            </button>

            <Select
              aria-label={t("library.sortAria")}
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as LibrarySort);
                setPage(1);
              }}
              className="w-44"
            >
              <option value="updated_desc">{t("library.sortRecent")}</option>
              <option value="created_desc">{t("library.sortCreated")}</option>
              <option value="rating_desc">{t("library.sortRating")}</option>
              <option value="title_asc">{t("library.sortTitle")}</option>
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
                {t("library.resetFilters")}
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Filters Bottom Sheet */}
      <Dialog
        open={mobileFiltersOpen}
        onClose={() => setMobileFiltersOpen(false)}
        title={t("library.filterSortTitle")}
        description={t("library.filterSortDesc")}
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="mobile-filter-rating"
              className="block text-xs font-medium text-ink-subtle"
            >
              {t("common.rating")}
            </label>
            <Select
              id="mobile-filter-rating"
              value={ratingFilter}
              onChange={(e) => setRatingFilter(e.target.value as RatingFilter)}
            >
              <option value="any">{t("library.ratingAny")}</option>
              <option value="9">{t("library.rating9Plus")}</option>
              <option value="8">{t("library.rating8Plus")}</option>
              <option value="7">{t("library.rating7Plus")}</option>
              <option value="unrated">{t("library.ratingUnrated")}</option>
            </Select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="mobile-filter-year"
              className="block text-xs font-medium text-ink-subtle"
            >
              {t("library.releaseYearLabel")}
            </label>
            <Input
              id="mobile-filter-year"
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value.replace(/[^0-9]/g, ""))}
              placeholder={t("library.yearExamplePlaceholder")}
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="mobile-filter-sort"
              className="block text-xs font-medium text-ink-subtle"
            >
              {t("library.sortByLabel")}
            </label>
            <Select
              id="mobile-filter-sort"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as LibrarySort);
                setPage(1);
              }}
            >
              <option value="updated_desc">{t("library.sortRecent")}</option>
              <option value="created_desc">{t("library.sortCreated")}</option>
              <option value="rating_desc">{t("library.sortRating")}</option>
              <option value="title_asc">{t("library.sortTitle")}</option>
            </Select>
          </div>

          <button
            type="button"
            aria-pressed={watchlistOnly}
            onClick={() => updateQuery({ watchlist: !watchlistOnly })}
            className={cn(
              "flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors",
              watchlistOnly
                ? "border-ink/40 bg-ink/15 text-ink"
                : "border-ink/[0.11] bg-canvas-subtle text-ink-secondary",
            )}
          >
            <Bookmark className={cn("h-4 w-4", watchlistOnly && "fill-current text-ink")} />
            {watchlistOnly ? t("library.showingWatchlistOnly") : t("library.watchlistOnly")}
          </button>

          <div className="flex items-center justify-between gap-2 pt-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setRatingFilter("any");
                setYearFilter("");
                if (watchlistOnly) updateQuery({ watchlist: false });
              }}
            >
              {t("library.resetAllBtn")}
            </Button>
            <Button size="md" onClick={() => setMobileFiltersOpen(false)}>
              {t("library.applyBtn")}
            </Button>
          </div>
        </div>
      </Dialog>

      {error && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-xl border border-state-crimson/35 bg-state-crimson/10 p-4 text-sm text-state-crimson-pale sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-state-crimson-soft" />
            <span>{error}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={() => void fetchLibrary()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {loading &&
        (viewMode === "grid" ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7">
            {["l1", "l2", "l3", "l4", "l5", "l6", "l7", "l8", "l9", "l10", "l11", "l12"].map(
              (key) => (
                <PosterSkeleton key={key} />
              ),
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {["lr1", "lr2", "lr3", "lr4", "lr5", "lr6"].map((key) => (
              <Skeleton key={key} className="h-20 w-full rounded-xl" />
            ))}
          </div>
        ))}

      {!loading && !error && data && filteredItems.length === 0 && (
        <EmptyState
          icon={<Library className="h-5 w-5" />}
          title={t("library.emptyTitle")}
          description={
            searchText ||
            statusFilter !== "all" ||
            mediaTypeFilter !== "all" ||
            watchlistOnly ||
            ratingFilter !== "any" ||
            yearFilter
              ? t("library.emptyFilteredDesc")
              : t("library.emptyDesc")
          }
          action={
            searchText ||
            statusFilter !== "all" ||
            mediaTypeFilter !== "all" ||
            watchlistOnly ||
            ratingFilter !== "any" ||
            yearFilter ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearchText("");
                  setDebouncedSearch("");
                  setRatingFilter("any");
                  setYearFilter("");
                  setSort("updated_desc");
                  setPage(1);
                  setSearchParams({}, { replace: true });
                }}
              >
                {t("common.clearFilters")}
              </Button>
            ) : (
              <Link to="/discover" className={buttonVariants({ size: "sm" })}>
                {t("library.discoverTitlesBtn")}
              </Link>
            )
          }
        />
      )}

      {!loading && !error && filteredItems.length > 0 && viewMode === "grid" && (
        <div className="stagger-grid grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7">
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
              <ContextMenu
                key={entry.id}
                title={title}
                cancelLabel={t("common.cancel")}
                items={buildItemContextActions(entry)}
              >
                <div className="relative">
                  {selectMode && (
                    <button
                      type="button"
                      aria-label={selected ? `Deselect ${title}` : `Select ${title}`}
                      onClick={() => toggleSelect(entry.id)}
                      className={cn(
                        "absolute top-2 left-2 z-10 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border transition-colors sm:h-8 sm:w-8",
                        selected
                          ? "border-accent-active bg-accent-active text-accent-ink"
                          : "border-ink/25 bg-canvas/80 text-ink/85 hover:border-ink",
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
                    ratingSource="personal"
                    status={entry.status}
                    inWatchlist={entry.inWatchlist}
                  />
                </div>
              </ContextMenu>
            );
          })}
        </div>
      )}

      {!loading && !error && filteredItems.length > 0 && viewMode === "list" && (
        <ul className="space-y-2.5">
          {filteredItems.map((entry) => {
            const media = entry.mediaItem;
            const title = media?.title ?? "Untitled";
            const selected = selectedIds.has(entry.id);
            const href = mediaDetailPath(entry.mediaItemId, media?.mediaType);

            return (
              <li key={entry.id}>
                <ContextMenu
                  title={title}
                  cancelLabel={t("common.cancel")}
                  items={buildItemContextActions(entry)}
                >
                  <div className="flex items-center justify-between gap-4 rounded-xl border border-ink/[0.08] bg-surface p-3 transition-colors hover:border-ink/[0.16]">
                    <div className="flex min-w-0 items-center gap-3.5">
                      {selectMode && (
                        <button
                          type="button"
                          aria-label={selected ? `Deselect ${title}` : `Select ${title}`}
                          onClick={() => toggleSelect(entry.id)}
                          className={cn(
                            "inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-md border sm:h-7 sm:w-7",
                            selected
                              ? "border-accent-active bg-accent-active text-accent-ink"
                              : "border-ink/20 text-ink-secondary",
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
                        className="h-16 w-11 shrink-0 overflow-hidden rounded-lg bg-canvas-subtle"
                      >
                        {media?.posterUrl && (
                          <img
                            src={media.posterUrl}
                            alt={title}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        )}
                      </Link>
                      <div className="min-w-0 space-y-1">
                        <Link
                          to={href}
                          className="block truncate text-sm font-semibold text-ink hover:text-accent-hover"
                        >
                          {title}
                        </Link>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary tabular-nums">
                          <Badge variant="neutral">
                            {media?.mediaType === "tv_show"
                              ? t("common.tvShow")
                              : t("common.movie")}
                          </Badge>
                          <Badge variant="accent">{t(LIBRARY_STATUS_I18N_KEY[entry.status])}</Badge>
                          {formatReleaseYear(media?.releaseDate) && (
                            <span>{formatReleaseYear(media?.releaseDate)}</span>
                          )}
                          {entry.inWatchlist && (
                            <Badge variant="info">{t("common.watchlist")}</Badge>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      {entry.rating !== null && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink tabular-nums">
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

      {!loading && !error && filteredItems.length > 0 && viewMode === "table" && (
        <div className="overflow-x-auto rounded-xl border border-ink/[0.09] bg-canvas-subtle">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-ink/[0.09] text-[11px] font-medium tracking-wider text-ink-muted uppercase">
                {selectMode && <th className="w-10 px-3 py-3" />}
                <th className="px-4 py-3">{t("library.colTitle")}</th>
                <th className="px-3 py-3">{t("library.colType")}</th>
                <th className="px-3 py-3">{t("library.colYear")}</th>
                <th className="px-3 py-3">{t("library.colStatus")}</th>
                <th className="px-3 py-3">{t("library.colRating")}</th>
                <th className="px-3 py-3">{t("library.colWatchlist")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink/[0.06] tabular-nums">
              {filteredItems.map((entry) => {
                const media = entry.mediaItem;
                const title = media?.title ?? t("common.untitled");
                const selected = selectedIds.has(entry.id);
                const href = mediaDetailPath(entry.mediaItemId, media?.mediaType);

                return (
                  <tr key={entry.id} className="transition-colors hover:bg-ink/[0.03]">
                    {selectMode && (
                      <td className="px-3 py-3">
                        <Checkbox
                          size="sm"
                          checked={selected}
                          aria-label={t("library.selectTitleAria", { title })}
                          onChange={() => toggleSelect(entry.id)}
                        />
                      </td>
                    )}
                    <td className="px-4 py-3 font-medium text-ink">
                      <ContextMenu
                        title={title}
                        cancelLabel={t("common.cancel")}
                        items={buildItemContextActions(entry)}
                      >
                        <Link to={href} className="hover:text-accent-hover">
                          {title}
                        </Link>
                      </ContextMenu>
                    </td>
                    <td className="px-3 py-3 text-ink-secondary">
                      {media?.mediaType === "tv_show" ? t("common.tvShow") : t("common.movie")}
                    </td>
                    <td className="px-3 py-3 text-ink-secondary">
                      {formatReleaseYear(media?.releaseDate) ?? "—"}
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant="neutral">{t(LIBRARY_STATUS_I18N_KEY[entry.status])}</Badge>
                    </td>
                    <td className="px-3 py-3 font-medium text-ink">
                      {entry.rating !== null ? `★ ${entry.rating}/10` : "—"}
                    </td>
                    <td className="px-3 py-3 text-ink-secondary">
                      {entry.inWatchlist ? t("common.yes") : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!loading && data && data.pagination.totalPages > 1 && (
        <Pagination
          page={data.pagination.page}
          totalPages={data.pagination.totalPages}
          previousLabel={t("common.previous")}
          nextLabel={t("common.next")}
          ariaLabel={t("common.paginationAria")}
          onPageChange={setPage}
        />
      )}

      <QuickAddModal
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        onAdded={() => void fetchLibrary(true)}
      />

      <ConfirmDialog
        open={Boolean(pendingRemoveEntry)}
        onClose={() => setPendingRemoveEntry(null)}
        onConfirm={async () => {
          if (!pendingRemoveEntry) return;
          const target = pendingRemoveEntry;
          setPendingRemoveEntry(null);
          await handleQuickRemove(target);
        }}
        title={t("library.removeConfirmTitle")}
        description={
          pendingRemoveEntry
            ? t("library.removeConfirmDesc", {
                title: pendingRemoveEntry.mediaItem?.title ?? t("library.thisTitle"),
              })
            : undefined
        }
        confirmLabel={t("library.removeBtn")}
        cancelLabel={t("common.cancel")}
      />

      <ConfirmDialog
        open={confirmBatchRemoveOpen}
        onClose={() => setConfirmBatchRemoveOpen(false)}
        onConfirm={async () => {
          setConfirmBatchRemoveOpen(false);
          await handleBatchRemove();
        }}
        title={formatPlural(selectedIds.size, {
          one: t("library.batchRemoveConfirmTitleOne", { count: selectedIds.size }),
          other: t("library.batchRemoveConfirmTitleOther", { count: selectedIds.size }),
        })}
        description={t("library.batchRemoveConfirmDesc")}
        confirmLabel={t("library.removeSelectedBtn")}
        cancelLabel={t("common.cancel")}
        busy={batchBusy}
      />
    </div>
  );
}
