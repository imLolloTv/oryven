import { isAdminRole, type UserProfile } from "@oryven/shared";
import { Avatar, cn } from "@oryven/ui";
import {
  BarChart3,
  Calendar,
  ChevronRight,
  Compass,
  Home,
  LayoutGrid,
  Library,
  LogOut,
  Plus,
  Puzzle,
  Search,
  Shield,
  X,
} from "lucide-react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import type { TranslationKey } from "../../i18n/I18nContext.tsx";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { NotificationBell } from "./NotificationBell.tsx";

export interface MobileNavItem {
  to: string;
  labelKey: TranslationKey;
  icon: typeof Home;
  match: (pathname: string) => boolean;
}

export interface MobilePluginNavItem {
  pluginId: string;
  id: string;
  title: string;
}

export interface MobileNavigationProps {
  user?: UserProfile | null;
  onLogout?: () => void;
  allDesktopItems: readonly MobileNavItem[];
  moreArchiveItems: readonly MobileNavItem[];
  moreAccountItems: readonly MobileNavItem[];
  pluginNavItems: readonly MobilePluginNavItem[];
  onOpenCommand: () => void;
  onOpenQuickAdd: () => void;
}

export function MobileNavigation({
  user,
  onLogout,
  allDesktopItems,
  moreArchiveItems,
  moreAccountItems,
  pluginNavItems,
  onOpenCommand,
  onOpenQuickAdd,
}: MobileNavigationProps) {
  const location = useLocation();
  const { t, locale } = useI18n();
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [mobileHeaderCompact, setMobileHeaderCompact] = useState(false);
  const moreSheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => {
      setMobileHeaderCompact(window.scrollY > 40);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMoreSheetOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!moreSheetOpen) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const panel = moreSheetRef.current;
    const selector =
      'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
    panel?.querySelector<HTMLElement>(selector)?.focus();

    const handleTab = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !panel) return;
      const focusables = Array.from(panel.querySelectorAll<HTMLElement>(selector));
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey) {
        if (document.activeElement === first || !panel.contains(document.activeElement)) {
          event.preventDefault();
          last?.focus();
        }
      } else if (document.activeElement === last || !panel.contains(document.activeElement)) {
        event.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener("keydown", handleTab);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleTab);
      previouslyFocused?.focus();
    };
  }, [moreSheetOpen]);

  const routeKey = `${location.pathname}${location.search}`;
  useEffect(() => {
    if (routeKey) {
      setMoreSheetOpen(false);
    }
  }, [routeKey]);

  const isHomeActive = location.pathname === "/";
  const isDiscoverActive =
    location.pathname.startsWith("/discover") ||
    location.pathname.startsWith("/movies/tmdb") ||
    location.pathname.startsWith("/tv/tmdb");
  const isLibraryActive = location.pathname.startsWith("/library");
  const isMoreRouteActive = !isHomeActive && !isDiscoverActive && !isLibraryActive;

  const activePillLabel = (() => {
    if (location.pathname === "/") return t("app.name");
    const matched = allDesktopItems.find((item) => item.match(location.pathname));
    if (matched) return t(matched.labelKey);
    const matchedPlugin = pluginNavItems.find(
      (ext) =>
        location.pathname ===
        `/plugins/${encodeURIComponent(ext.pluginId)}/${encodeURIComponent(ext.id)}`,
    );
    if (matchedPlugin) return matchedPlugin.title;
    if (location.pathname.startsWith("/settings")) return t("nav.settings");
    if (location.pathname.startsWith("/profile") || location.pathname.startsWith("/u/")) {
      return t("nav.profile");
    }
    if (location.pathname.startsWith("/admin")) return t("nav.admin");
    return t("app.name");
  })();

  return (
    <>
      {/* Mobile & PWA Top Bar: Scroll-Triggered Context Pill + Notifications Bell */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-center px-4 lg:hidden"
        style={{ paddingTop: "max(0.65rem, env(safe-area-inset-top, 0.65rem))" }}
      >
        <AnimatePresence>
          {mobileHeaderCompact && (
            <m.button
              type="button"
              aria-label={locale === "it" ? "Torna in cima" : "Back to top"}
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
              initial={{ opacity: 0, y: -18, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -14, scale: 0.94 }}
              transition={{ duration: 0.28, ease: [0.19, 1, 0.22, 1] }}
              className="oryven-dock pointer-events-auto inline-flex h-9 max-w-[min(72vw,260px)] cursor-pointer items-center justify-center gap-2 rounded-full px-3.5 text-xs font-semibold tracking-tight text-ink transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <img
                src="/favicon.svg?v=3"
                alt=""
                width={18}
                height={18}
                className="h-[18px] w-[18px] shrink-0"
              />
              <span className="truncate">{activePillLabel}</span>
            </m.button>
          )}
        </AnimatePresence>
        {user && (
          <div
            className="pointer-events-auto fixed right-4 z-30"
            style={{ top: "max(0.65rem, env(safe-area-inset-top, 0.65rem))" }}
          >
            <NotificationBell />
          </div>
        )}
      </div>

      {/* Mobile & PWA Modern Floating Split Dock (3 core tabs + detached menu orb) */}
      <nav
        aria-label="Primary mobile navigation"
        className="bottom-dock-offset pointer-events-none fixed inset-x-0 z-40 flex items-center justify-center gap-2.5 px-4 lg:hidden"
      >
        <div className="oryven-dock pointer-events-auto grid max-w-[310px] flex-1 grid-cols-3 items-center gap-1 rounded-full p-1.5">
          <Link
            to="/"
            aria-current={isHomeActive ? "page" : undefined}
            className={cn(
              "relative flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition-colors duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              isHomeActive ? "text-accent-ink" : "text-ink-secondary hover:text-ink",
            )}
          >
            {isHomeActive && (
              <m.span
                layoutId="mobile-dock-active"
                transition={{ type: "spring", stiffness: 240, damping: 24, mass: 0.95 }}
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-accent shadow-[0_2px_12px_rgba(229,160,13,0.34)]"
              />
            )}
            <Home className="relative z-10 h-[17px] w-[17px] shrink-0" />
            <span className="relative z-10 truncate">{t("nav.home")}</span>
          </Link>

          <Link
            to="/discover"
            aria-current={isDiscoverActive ? "page" : undefined}
            className={cn(
              "relative flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition-colors duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              isDiscoverActive ? "text-accent-ink" : "text-ink-secondary hover:text-ink",
            )}
          >
            {isDiscoverActive && (
              <m.span
                layoutId="mobile-dock-active"
                transition={{ type: "spring", stiffness: 240, damping: 24, mass: 0.95 }}
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-accent shadow-[0_2px_12px_rgba(229,160,13,0.34)]"
              />
            )}
            <Compass className="relative z-10 h-[17px] w-[17px] shrink-0" />
            <span className="relative z-10 truncate">{t("nav.discover")}</span>
          </Link>

          <Link
            to="/library"
            aria-current={isLibraryActive ? "page" : undefined}
            className={cn(
              "relative flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition-colors duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              isLibraryActive ? "text-accent-ink" : "text-ink-secondary hover:text-ink",
            )}
          >
            {isLibraryActive && (
              <m.span
                layoutId="mobile-dock-active"
                transition={{ type: "spring", stiffness: 240, damping: 24, mass: 0.95 }}
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-accent shadow-[0_2px_12px_rgba(229,160,13,0.34)]"
              />
            )}
            <Library className="relative z-10 h-[17px] w-[17px] shrink-0" />
            <span className="relative z-10 truncate">{t("nav.library")}</span>
          </Link>
        </div>

        <button
          type="button"
          aria-label={t("nav.more")}
          aria-expanded={moreSheetOpen}
          aria-haspopup="dialog"
          onClick={() => setMoreSheetOpen((prev) => !prev)}
          className={cn(
            "oryven-dock pointer-events-auto relative flex h-[56px] w-[56px] shrink-0 cursor-pointer items-center justify-center rounded-full transition-[background-color,border-color,color,transform] duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
            moreSheetOpen || isMoreRouteActive
              ? "border-accent/50 text-accent"
              : "text-ink-secondary hover:text-ink",
          )}
        >
          {moreSheetOpen ? <X className="h-5 w-5" /> : <LayoutGrid className="h-5 w-5" />}
        </button>
      </nav>

      {/* Mobile Bottom Sheet — Modern Asymmetric Command & Bento Sheet */}
      <AnimatePresence>
        {moreSheetOpen && (
          <m.dialog
            key="mobile-more-sheet"
            open
            aria-modal="true"
            aria-label={t("nav.moreSheetTitle")}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.19, 1, 0.22, 1] }}
            className="fixed inset-0 z-50 m-0 flex h-full w-full max-w-none items-end justify-center border-0 bg-transparent p-0 text-inherit lg:hidden"
          >
            <button
              type="button"
              tabIndex={-1}
              aria-label={t("nav.close")}
              onClick={() => setMoreSheetOpen(false)}
              className="fixed inset-0 bg-black/75 backdrop-blur-[3px]"
            />
            <m.div
              ref={moreSheetRef}
              initial={{ y: 48, opacity: 0.4 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 48, opacity: 0 }}
              transition={{ duration: 0.32, ease: [0.19, 1, 0.22, 1] }}
              className="oryven-glass-panel pb-safe relative z-10 max-h-[86dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-[28px] border-b-0 px-4 pt-3 pb-6"
            >
              <div
                className="mx-auto mb-3.5 h-1 w-9 rounded-full bg-ink/[0.18]"
                aria-hidden="true"
              />

              {/* Top Bar: Profile + Quick Actions (Search & Quick Log) */}
              <div className="mb-4 flex items-center justify-between gap-2">
                {user ? (
                  <Link
                    to="/profile"
                    onClick={() => setMoreSheetOpen(false)}
                    aria-current={location.pathname.startsWith("/profile") ? "page" : undefined}
                    className="group flex min-w-0 flex-1 items-center gap-2.5 rounded-full border border-ink/[0.08] bg-surface/80 py-1.5 pr-3 pl-1.5 transition-colors hover:border-ink/[0.18]"
                  >
                    <Avatar
                      src={user.avatarUrl}
                      name={user.displayName ?? user.username}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-ink">
                        {user.displayName ?? user.username}
                      </div>
                      <div className="truncate text-[10px] text-ink-muted">@{user.username}</div>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5" />
                  </Link>
                ) : (
                  <h2 className="px-1 text-base font-semibold tracking-tight text-ink">
                    {t("nav.moreSheetTitle")}
                  </h2>
                )}

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={t("nav.searchAria")}
                    onClick={() => {
                      setMoreSheetOpen(false);
                      onOpenCommand();
                    }}
                    className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-ink/[0.09] bg-surface text-ink-secondary transition-colors hover:border-ink/[0.2] hover:text-ink"
                  >
                    <Search className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={t("quickAdd.title")}
                    onClick={() => {
                      setMoreSheetOpen(false);
                      onOpenQuickAdd();
                    }}
                    className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-accent text-accent-ink shadow-[0_2px_10px_rgba(229,160,13,0.3)] transition-colors hover:bg-accent-hover"
                  >
                    <Plus className="h-4 w-4 stroke-[2.5]" />
                  </button>
                </div>
              </div>

              {/* Asymmetric Bento Section: 2 Featured Tiles + 3 Balanced Archive Tiles */}
              <div className="space-y-2">
                <div className="grid grid-cols-12 gap-2">
                  <Link
                    to="/statistics"
                    onClick={() => setMoreSheetOpen(false)}
                    aria-current={location.pathname.startsWith("/statistics") ? "page" : undefined}
                    className={cn(
                      "col-span-7 flex min-h-[92px] flex-col justify-between rounded-2xl border p-3.5 transition-[background-color,border-color,transform] duration-150 active:scale-[0.98]",
                      location.pathname.startsWith("/statistics")
                        ? "border-accent/45 bg-accent/14 text-ink"
                        : "border-ink/[0.09] bg-surface-elevated/90 text-ink hover:border-ink/[0.18]",
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-accent/15 text-accent">
                        <BarChart3 className="h-4 w-4" />
                      </span>
                      <ChevronRight className="h-4 w-4 text-ink-muted" />
                    </div>
                    <div className="mt-2.5">
                      <div className="text-sm font-semibold text-ink">{t("nav.statistics")}</div>
                      <div className="mt-0.5 text-[11px] text-ink-secondary">
                        {locale === "it" ? "Ore, streak e obiettivi" : "Hours, streaks & goals"}
                      </div>
                    </div>
                  </Link>

                  <Link
                    to="/calendar"
                    onClick={() => setMoreSheetOpen(false)}
                    aria-current={location.pathname.startsWith("/calendar") ? "page" : undefined}
                    className={cn(
                      "col-span-5 flex min-h-[92px] flex-col justify-between rounded-2xl border p-3.5 transition-[background-color,border-color,transform] duration-150 active:scale-[0.98]",
                      location.pathname.startsWith("/calendar")
                        ? "border-accent/45 bg-accent/14 text-ink"
                        : "border-ink/[0.09] bg-surface text-ink hover:border-ink/[0.18]",
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-ink/[0.07] text-ink-subtle">
                        <Calendar className="h-4 w-4" />
                      </span>
                      <ChevronRight className="h-4 w-4 text-ink-muted" />
                    </div>
                    <div className="mt-2.5">
                      <div className="text-sm font-semibold text-ink">{t("nav.calendar")}</div>
                      <div className="mt-0.5 text-[11px] text-ink-secondary">
                        {locale === "it" ? "Prossime uscite" : "Upcoming"}
                      </div>
                    </div>
                  </Link>
                </div>

                {/* Balanced 3-Column Archive Row (zero orphan tile!) */}
                <div className="grid grid-cols-3 gap-2">
                  {moreArchiveItems
                    .filter((item) => item.to !== "/statistics" && item.to !== "/calendar")
                    .map((item) => {
                      const Icon = item.icon;
                      const active = item.match(location.pathname);
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          onClick={() => setMoreSheetOpen(false)}
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "flex min-h-[70px] min-w-0 flex-col justify-between rounded-2xl border p-2.5 transition-[background-color,border-color,transform] duration-150 active:scale-[0.97] min-[380px]:p-3",
                            active
                              ? "border-accent/45 bg-accent/14 text-accent-hover"
                              : "border-ink/[0.08] bg-surface text-ink-subtle hover:border-ink/[0.16] hover:bg-surface-hover",
                          )}
                        >
                          <Icon
                            className={cn(
                              "h-[18px] w-[18px] shrink-0",
                              active ? "text-accent" : "text-ink-secondary",
                            )}
                          />
                          <span className="mt-2 truncate text-[11px] font-semibold text-ink min-[380px]:text-xs">
                            {t(item.labelKey)}
                          </span>
                        </Link>
                      );
                    })}
                </div>
              </div>

              {/* Installed Plugin Extensions (sleek horizontal pills when present) */}
              {pluginNavItems.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {pluginNavItems.map((ext) => {
                    const targetPath = `/plugins/${encodeURIComponent(ext.pluginId)}/${encodeURIComponent(ext.id)}`;
                    const isExtActive = location.pathname === targetPath;
                    return (
                      <Link
                        key={`mobile-${ext.pluginId}:${ext.id}`}
                        to={targetPath}
                        onClick={() => setMoreSheetOpen(false)}
                        aria-current={isExtActive ? "page" : undefined}
                        className={cn(
                          "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                          isExtActive
                            ? "border-accent/45 bg-accent/15 text-accent-hover"
                            : "border-ink/[0.09] bg-surface text-ink-secondary hover:text-ink",
                        )}
                      >
                        <Puzzle className="h-3.5 w-3.5 text-accent" />
                        <span className="truncate">{ext.title}</span>
                      </Link>
                    );
                  })}
                </div>
              )}

              {/* Bottom Segmented Utility Dock: responsive stacked cells on narrow phones, horizontal on wider */}
              <div className="mt-4 flex items-stretch gap-1 rounded-2xl border border-ink/[0.08] bg-canvas-subtle/90 p-1.5">
                {moreAccountItems
                  .filter((item) => item.to !== "/profile")
                  .map((item) => {
                    const Icon = item.icon;
                    const active = item.match(location.pathname);
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={() => setMoreSheetOpen(false)}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex min-h-[48px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-1.5 text-[11px] font-medium transition-colors sm:min-h-10 sm:flex-row sm:gap-1.5 sm:px-2.5 sm:text-xs",
                          active
                            ? "bg-accent/15 text-accent-hover"
                            : "text-ink-secondary hover:bg-surface hover:text-ink",
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" />
                        <span className="max-w-full truncate">{t(item.labelKey)}</span>
                      </Link>
                    );
                  })}

                {isAdminRole(user?.role) && (
                  <Link
                    to="/admin"
                    onClick={() => setMoreSheetOpen(false)}
                    aria-current={location.pathname.startsWith("/admin") ? "page" : undefined}
                    className={cn(
                      "flex min-h-[48px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-1.5 text-[11px] font-medium transition-colors sm:min-h-10 sm:flex-row sm:gap-1.5 sm:px-2.5 sm:text-xs",
                      location.pathname.startsWith("/admin")
                        ? "bg-accent/15 text-accent-hover"
                        : "text-ink-secondary hover:bg-surface hover:text-ink",
                    )}
                  >
                    <Shield className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" />
                    <span className="max-w-full truncate">{t("nav.admin")}</span>
                  </Link>
                )}

                {user && onLogout && (
                  <button
                    type="button"
                    aria-label={t("nav.signOut")}
                    title={t("nav.signOut")}
                    onClick={() => {
                      setMoreSheetOpen(false);
                      onLogout();
                    }}
                    className="flex min-h-[48px] min-w-[52px] shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-medium text-state-crimson-soft transition-colors hover:bg-state-crimson/12 sm:min-h-10 sm:min-w-10 sm:flex-row sm:px-2.5"
                  >
                    <LogOut className="h-4 w-4 shrink-0" />
                    <span className="max-w-full truncate sm:sr-only">{t("nav.signOut")}</span>
                  </button>
                )}
              </div>
            </m.div>
          </m.dialog>
        )}
      </AnimatePresence>
    </>
  );
}
