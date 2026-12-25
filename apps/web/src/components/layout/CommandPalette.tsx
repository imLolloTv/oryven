import { isAdminRole, type LibraryEntry, type UserProfile } from "@oryven/shared";
import { Badge, cn, Dialog, Input } from "@oryven/ui";
import {
  BarChart3,
  Calendar,
  Clock,
  Compass,
  CornerDownLeft,
  FolderHeart,
  Home,
  Library,
  Plus,
  Puzzle,
  Search,
  Settings,
  Shield,
  User,
  Users,
} from "lucide-react";
import { type KeyboardEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { apiClient } from "../../lib/api.ts";
import { LIBRARY_STATUS_I18N_KEY, mediaDetailPath } from "../../lib/media.ts";
import { MediaPoster } from "../media/MediaPoster.tsx";

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  user?: UserProfile | null;
  onOpenQuickAdd: (initialQuery?: string) => void;
}

interface PaletteOption {
  id: string;
  onSelect: () => void;
}

export function CommandPalette({ open, onClose, user, onOpenQuickAdd }: CommandPaletteProps) {
  const navigate = useNavigate();
  const { t } = useI18n();

  const [query, setQuery] = useState("");
  const [libraryMatches, setLibraryMatches] = useState<LibraryEntry[]>([]);
  const [searchingLibrary, setSearchingLibrary] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setLibraryMatches([]);
      setActiveIndex(0);
    }
  }, [open]);

  const navDestinations = useMemo(() => {
    const base = [
      { to: "/", label: t("nav.home"), icon: Home },
      { to: "/discover", label: t("nav.discover"), icon: Compass },
      { to: "/library", label: t("nav.library"), icon: Library },
      { to: "/collections", label: t("nav.collections"), icon: FolderHeart },
      { to: "/history", label: t("nav.history"), icon: Clock },
      { to: "/calendar", label: t("nav.calendar"), icon: Calendar },
      { to: "/statistics", label: t("nav.statistics"), icon: BarChart3 },
      { to: "/community", label: t("nav.community"), icon: Users },
      { to: "/plugins", label: t("nav.plugins"), icon: Puzzle },
      { to: "/profile", label: t("nav.profile"), icon: User },
      { to: "/settings", label: t("nav.settings"), icon: Settings },
    ];
    if (user && isAdminRole(user.role)) {
      base.push({ to: "/admin", label: t("nav.admin"), icon: Shield });
    }
    return base;
  }, [t, user]);

  const filteredNav = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return navDestinations;
    return navDestinations.filter((item) => item.label.toLowerCase().includes(q));
  }, [navDestinations, query]);

  const searchLibrary = useCallback(async (q: string) => {
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      setLibraryMatches([]);
      setSearchingLibrary(false);
      return;
    }
    setSearchingLibrary(true);
    try {
      const res = await apiClient.listLibrary({ q: trimmed, pageSize: 6 });
      setLibraryMatches(res.items);
    } catch {
      setLibraryMatches([]);
    } finally {
      setSearchingLibrary(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const handle = window.setTimeout(() => {
      void searchLibrary(query);
    }, 200);
    return () => window.clearTimeout(handle);
  }, [open, query, searchLibrary]);

  const jumpTo = useCallback(
    (path: string) => {
      onClose();
      navigate(path);
    },
    [navigate, onClose],
  );

  const flatOptions = useMemo<PaletteOption[]>(() => {
    const opts: PaletteOption[] = [
      {
        id: "quick-add",
        onSelect: () => {
          const q = query.trim();
          onClose();
          onOpenQuickAdd(q);
        },
      },
    ];
    if (query.trim().length >= 2) {
      for (const entry of libraryMatches) {
        opts.push({
          id: `lib-${entry.id}`,
          onSelect: () => jumpTo(mediaDetailPath(entry.mediaItemId, entry.mediaItem?.mediaType)),
        });
      }
    }
    for (const item of filteredNav) {
      opts.push({
        id: `nav-${item.to}`,
        onSelect: () => jumpTo(item.to),
      });
    }
    return opts;
  }, [filteredNav, jumpTo, libraryMatches, onClose, onOpenQuickAdd, query]);

  const safeActiveIndex =
    flatOptions.length > 0 ? Math.min(activeIndex, flatOptions.length - 1) : 0;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (flatOptions.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatOptions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + flatOptions.length) % flatOptions.length);
    } else if (event.key === "Enter") {
      const target = flatOptions[safeActiveIndex];
      if (target) {
        event.preventDefault();
        target.onSelect();
      }
    }
  };

  const activeId = flatOptions[safeActiveIndex]?.id ?? "";

  return (
    <Dialog open={open} onClose={onClose} title={t("commandPalette.title")}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Keyboard navigation container for command palette */}
      <div className="space-y-4" onKeyDown={handleKeyDown}>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <Input
            data-autofocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder={t("commandPalette.placeholder")}
            aria-label={t("commandPalette.placeholder")}
            className="pl-10"
          />
        </div>

        <div className="max-h-[52vh] space-y-4 overflow-y-auto overscroll-contain pr-1">
          {/* Quick Add / Provider Search Action */}
          <div className="space-y-1.5">
            <div className="px-2 text-[11px] font-medium text-ink-muted">
              {t("commandPalette.actions")}
            </div>
            <button
              type="button"
              onMouseEnter={() => setActiveIndex(0)}
              onClick={() => {
                const q = query.trim();
                onClose();
                onOpenQuickAdd(q);
              }}
              className={cn(
                "flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition-colors",
                activeId === "quick-add"
                  ? "border-accent/45 bg-accent/16 text-ink"
                  : "border-accent/20 bg-accent/8 text-ink-subtle hover:bg-accent/14 hover:text-ink",
              )}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Plus className="h-4 w-4 shrink-0 text-accent-hover" />
                <span className="truncate">
                  {query.trim()
                    ? `${t("commandPalette.searchProvidersFor")} “${query.trim()}”`
                    : t("quickAdd.title")}
                </span>
              </span>
              {activeId === "quick-add" && (
                <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-accent-hover" />
              )}
            </button>
          </div>

          {/* Local Library Results */}
          {query.trim().length >= 2 && (
            <div className="space-y-1.5">
              <div className="px-2 text-[11px] font-medium text-ink-muted">
                {t("commandPalette.inYourLibrary")}
              </div>
              {searchingLibrary ? (
                <div className="px-3 py-2 text-xs text-ink-muted">{t("common.loading")}</div>
              ) : libraryMatches.length === 0 ? (
                <div className="px-3 py-2 text-xs text-ink-muted">
                  {t("commandPalette.noLibraryMatches")}
                </div>
              ) : (
                libraryMatches.map((entry, idx) => {
                  const optionId = `lib-${entry.id}`;
                  const optionIndex = 1 + idx;
                  const isSelected = activeId === optionId;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(optionIndex)}
                      onClick={() =>
                        jumpTo(mediaDetailPath(entry.mediaItemId, entry.mediaItem?.mediaType))
                      }
                      className={cn(
                        "flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left transition-colors",
                        isSelected
                          ? "bg-accent/14 text-ink ring-1 ring-inset ring-accent/35"
                          : "hover:bg-surface-hover",
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="w-8 shrink-0">
                          <MediaPoster
                            src={entry.mediaItem?.posterUrl}
                            alt={entry.mediaItem?.title ?? "Poster"}
                            size="compact"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-ink">
                            {entry.mediaItem?.title ?? t("common.untitled")}
                          </div>
                          <div className="text-xs text-ink-muted">
                            {entry.mediaItem?.mediaType === "tv_show"
                              ? t("common.tvShow")
                              : entry.mediaItem?.mediaType === "movie"
                                ? t("common.movie")
                                : ""}
                          </div>
                        </div>
                      </div>
                      <Badge variant="neutral">
                        {LIBRARY_STATUS_I18N_KEY[entry.status]
                          ? t(LIBRARY_STATUS_I18N_KEY[entry.status])
                          : entry.status}
                      </Badge>
                    </button>
                  );
                })
              )}
            </div>
          )}

          {/* Go To Navigation */}
          {filteredNav.length > 0 && (
            <div className="space-y-1.5">
              <div className="px-2 text-[11px] font-medium text-ink-muted">
                {t("commandPalette.goTo")}
              </div>
              <div className="grid gap-1 sm:grid-cols-2">
                {filteredNav.map((item, idx) => {
                  const Icon = item.icon;
                  const optionId = `nav-${item.to}`;
                  const optionIndex =
                    1 + (query.trim().length >= 2 ? libraryMatches.length : 0) + idx;
                  const isSelected = activeId === optionId;
                  return (
                    <button
                      key={item.to}
                      type="button"
                      onMouseEnter={() => setActiveIndex(optionIndex)}
                      onClick={() => jumpTo(item.to)}
                      className={cn(
                        "flex cursor-pointer items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors",
                        isSelected
                          ? "bg-accent/14 text-ink ring-1 ring-inset ring-accent/35"
                          : "text-ink-secondary hover:bg-surface-hover hover:text-ink",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          className={cn(
                            "h-4 w-4 shrink-0",
                            isSelected ? "text-accent-hover" : "text-ink-muted",
                          )}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {isSelected && (
                        <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-accent-hover" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="hidden items-center justify-between border-t border-ink/[0.08] pt-3 text-[11px] text-ink-muted sm:flex">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-ink/[0.12] bg-canvas-subtle px-1.5 py-0.5 font-sans text-[10px] text-ink-secondary">
                ↑↓
              </kbd>
              {t("commandPalette.navigateHint")}
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-ink/[0.12] bg-canvas-subtle px-1.5 py-0.5 font-sans text-[10px] text-ink-secondary">
                ↵
              </kbd>
              {t("commandPalette.openHint")}
            </span>
          </div>
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded border border-ink/[0.12] bg-canvas-subtle px-1.5 py-0.5 font-sans text-[10px] text-ink-secondary">
              Esc
            </kbd>
            {t("commandPalette.closeHint")}
          </span>
        </div>
      </div>
    </Dialog>
  );
}
