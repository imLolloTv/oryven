import { type LibraryEntry, type UserProfile, isAdminRole } from "@oryven/shared";
import { Badge, Dialog, Input } from "@oryven/ui";
import {
  BarChart3,
  Calendar,
  Clock,
  Compass,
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
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { apiClient } from "../../lib/api.ts";
import { LIBRARY_STATUS_LABELS, mediaDetailPath } from "../../lib/media.ts";
import { MediaPoster } from "../media/MediaPoster.tsx";

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  user?: UserProfile | null;
  onOpenQuickAdd: (initialQuery?: string) => void;
}

export function CommandPalette({ open, onClose, user, onOpenQuickAdd }: CommandPaletteProps) {
  const navigate = useNavigate();
  const { t } = useI18n();

  const [query, setQuery] = useState("");
  const [libraryMatches, setLibraryMatches] = useState<LibraryEntry[]>([]);
  const [searchingLibrary, setSearchingLibrary] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setLibraryMatches([]);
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
    }, 220);
    return () => window.clearTimeout(handle);
  }, [open, query, searchLibrary]);

  const jumpTo = (path: string) => {
    onClose();
    navigate(path);
  };

  return (
    <Dialog open={open} onClose={onClose} title={t("commandPalette.title")}>
      <div className="space-y-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <Input
            data-autofocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("commandPalette.placeholder")}
            aria-label={t("commandPalette.placeholder")}
            className="pl-9"
          />
        </div>

        <div className="max-h-[55vh] space-y-4 overflow-y-auto pr-1">
          {/* Quick Add / Provider Search Action */}
          <div className="space-y-1">
            <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              {t("commandPalette.actions")}
            </div>
            <button
              type="button"
              onClick={() => {
                const q = query.trim();
                onClose();
                onOpenQuickAdd(q);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl border border-accent/25 bg-accent/10 px-3 py-2.5 text-left text-sm font-medium text-ink transition-colors hover:bg-accent/15"
            >
              <Plus className="h-4 w-4 text-accent" />
              <span className="truncate">
                {query.trim()
                  ? `${t("commandPalette.searchProvidersFor")} "${query.trim()}"`
                  : t("quickAdd.title")}
              </span>
            </button>
          </div>

          {/* Local Library Results */}
          {query.trim().length >= 2 && (
            <div className="space-y-1">
              <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                {t("commandPalette.inYourLibrary")}
              </div>
              {searchingLibrary ? (
                <div className="px-3 py-2 text-xs text-ink-muted">{t("common.loading")}</div>
              ) : libraryMatches.length === 0 ? (
                <div className="px-3 py-2 text-xs text-ink-muted">
                  {t("commandPalette.noLibraryMatches")}
                </div>
              ) : (
                libraryMatches.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() =>
                      jumpTo(mediaDetailPath(entry.mediaItemId, entry.mediaItem?.mediaType))
                    }
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-surface-hover"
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
                          {entry.mediaItem?.title ?? "Untitled"}
                        </div>
                        <div className="text-xs text-ink-muted">
                          {entry.mediaItem?.mediaType ?? ""}
                        </div>
                      </div>
                    </div>
                    <Badge variant="neutral">
                      {LIBRARY_STATUS_LABELS[entry.status] ?? entry.status}
                    </Badge>
                  </button>
                ))
              )}
            </div>
          )}

          {/* Go To Navigation */}
          {filteredNav.length > 0 && (
            <div className="space-y-1">
              <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                {t("commandPalette.goTo")}
              </div>
              <div className="grid gap-1 sm:grid-cols-2">
                {filteredNav.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.to}
                      type="button"
                      onClick={() => jumpTo(item.to)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink"
                    >
                      <Icon className="h-4 w-4 shrink-0 text-ink-muted" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
