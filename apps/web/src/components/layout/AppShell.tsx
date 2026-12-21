import { isAdminRole, type UserProfile } from "@oryven/shared";
import {
  Avatar,
  cn,
  DropdownItem,
  DropdownMenu,
  DropdownSeparator,
  Tooltip,
  useToast,
} from "@oryven/ui";
import {
  BarChart3,
  Calendar,
  ChevronUp,
  Clock,
  Compass,
  FolderHeart,
  Home,
  LayoutGrid,
  Library,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Puzzle,
  Search,
  Settings,
  Shield,
  User,
  Users,
  X,
} from "lucide-react";
import * as m from "motion/react-m";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { usePluginUiExtensions } from "../../hooks/usePluginUiExtensions.ts";
import type { TranslationKey } from "../../i18n/I18nContext.tsx";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { useRealtimeRefresh } from "../../realtime/RealtimeContext.tsx";
import { QuickAddModal } from "../media/QuickAddModal.tsx";
import { CommandPalette } from "./CommandPalette.tsx";

const SIDEBAR_STORAGE_KEY = "oryven.sidebar.collapsed";

interface NavItem {
  to: string;
  labelKey: TranslationKey;
  icon: typeof Home;
  match: (pathname: string) => boolean;
}

interface NavSection {
  id: string;
  titleKey?: TranslationKey;
  titleFallback?: { en: string; it: string };
  items: readonly NavItem[];
}

const DESKTOP_SECTIONS: readonly NavSection[] = [
  {
    id: "core",
    titleFallback: { en: "Tracking", it: "Principale" },
    items: [
      {
        to: "/",
        labelKey: "nav.home",
        icon: Home,
        match: (p) => p === "/",
      },
      {
        to: "/discover",
        labelKey: "nav.discover",
        icon: Compass,
        match: (p) =>
          p.startsWith("/discover") || p.startsWith("/movies/tmdb") || p.startsWith("/tv/tmdb"),
      },
      {
        to: "/library",
        labelKey: "nav.library",
        icon: Library,
        match: (p) => p.startsWith("/library"),
      },
    ],
  },
  {
    id: "archive",
    titleFallback: { en: "Archive & Insights", it: "Archivio e Dati" },
    items: [
      {
        to: "/collections",
        labelKey: "nav.collections",
        icon: FolderHeart,
        match: (p) => p.startsWith("/collections"),
      },
      {
        to: "/history",
        labelKey: "nav.history",
        icon: Clock,
        match: (p) => p.startsWith("/history"),
      },
      {
        to: "/calendar",
        labelKey: "nav.calendar",
        icon: Calendar,
        match: (p) => p.startsWith("/calendar"),
      },
      {
        to: "/statistics",
        labelKey: "nav.statistics",
        icon: BarChart3,
        match: (p) => p.startsWith("/statistics"),
      },
    ],
  },
  {
    id: "social-ext",
    titleFallback: { en: "Social & Tools", it: "Community e Strumenti" },
    items: [
      {
        to: "/community",
        labelKey: "nav.community",
        icon: Users,
        match: (p) => p.startsWith("/community"),
      },
      {
        to: "/plugins",
        labelKey: "nav.plugins",
        icon: Puzzle,
        match: (p) => p.startsWith("/plugins"),
      },
    ],
  },
];

const MORE_ARCHIVE_ITEMS: readonly NavItem[] = [
  {
    to: "/collections",
    labelKey: "nav.collections",
    icon: FolderHeart,
    match: (p) => p.startsWith("/collections"),
  },
  {
    to: "/history",
    labelKey: "nav.history",
    icon: Clock,
    match: (p) => p.startsWith("/history"),
  },
  {
    to: "/calendar",
    labelKey: "nav.calendar",
    icon: Calendar,
    match: (p) => p.startsWith("/calendar"),
  },
  {
    to: "/statistics",
    labelKey: "nav.statistics",
    icon: BarChart3,
    match: (p) => p.startsWith("/statistics"),
  },
  {
    to: "/community",
    labelKey: "nav.community",
    icon: Users,
    match: (p) => p.startsWith("/community"),
  },
];

const MORE_ACCOUNT_ITEMS: readonly NavItem[] = [
  {
    to: "/profile",
    labelKey: "nav.profile",
    icon: User,
    match: (p) => p.startsWith("/profile"),
  },
  {
    to: "/settings",
    labelKey: "nav.settings",
    icon: Settings,
    match: (p) => p.startsWith("/settings"),
  },
  {
    to: "/plugins",
    labelKey: "nav.plugins",
    icon: Puzzle,
    match: (p) => p.startsWith("/plugins"),
  },
];

export interface AppShellProps {
  children: ReactNode;
  user?: UserProfile | null;
  onLogout?: () => void;
}

function OryvenBrand({ collapsed = false }: { collapsed?: boolean }) {
  const { t } = useI18n();
  return (
    <Link
      to="/"
      className={cn(
        "flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
        collapsed && "justify-center",
      )}
    >
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent/25 bg-accent/10 shadow-[inset_0_1px_0_rgba(245,245,247,0.08)]">
        <img src="/favicon.svg" alt="" className="h-5 w-5" />
      </div>
      {!collapsed && (
        <span className="text-[15px] font-semibold tracking-tight text-ink">{t("app.name")}</span>
      )}
    </Link>
  );
}

export function AppShell({ children, user, onLogout }: AppShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { t, locale } = useI18n();
  const { notify } = useToast();
  const { extensions: pluginExtensions } = usePluginUiExtensions(Boolean(user));
  const pluginNavItems = pluginExtensions.filter(
    (ext) =>
      ext.point === "navigation.item" &&
      Boolean(ext.declarativeUi || ext.entryPath || ext.entryUrl),
  );
  const isAdmin = isAdminRole(user?.role);
  const [pluginUpdateCount, setPluginUpdateCount] = useState(0);

  const checkAdminPluginUpdates = useCallback(async () => {
    if (!isAdmin) {
      setPluginUpdateCount(0);
      return;
    }
    try {
      const res = await fetch("/api/v1/admin/plugins", { credentials: "include" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        items?: Array<{
          id: string;
          name: string;
          version: string;
          update?: { available?: boolean; latestVersion?: string | null } | null;
        }>;
      };
      const updatable = (data.items ?? []).filter((p) => Boolean(p.update?.available));
      setPluginUpdateCount(updatable.length);
      if (updatable.length > 0) {
        const storageKey = "oryven.admin.notifiedPluginUpdates";
        let seen: Record<string, string> = {};
        try {
          seen = JSON.parse(window.localStorage.getItem(storageKey) ?? "{}") as Record<
            string,
            string
          >;
        } catch {
          seen = {};
        }
        const newlyDetected = updatable.filter(
          (p) => seen[p.id] !== (p.update?.latestVersion ?? p.version),
        );
        if (newlyDetected.length > 0) {
          for (const p of newlyDetected) {
            seen[p.id] = p.update?.latestVersion ?? p.version;
          }
          try {
            window.localStorage.setItem(storageKey, JSON.stringify(seen));
          } catch {
            // ignore
          }
          const summary = newlyDetected
            .map((p) => `${p.name} (${p.version} → ${p.update?.latestVersion ?? "new"})`)
            .join(", ");
          notify(
            locale === "it"
              ? `Aggiornamenti plugin disponibili: ${summary}. Vai in Admin → Plugin.`
              : `Plugin updates available: ${summary}. Open Admin → Plugins.`,
            "info",
          );
        }
      }
    } catch {
      // non-fatal
    }
  }, [isAdmin, locale, notify]);

  useEffect(() => {
    void checkAdminPluginUpdates();
  }, [checkAdminPluginUpdates]);

  useRealtimeRefresh(["plugins"], checkAdminPluginUpdates, isAdmin);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddInitialQuery, setQuickAddInitialQuery] = useState("");
  const moreSheetRef = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMoreSheetOpen(false);
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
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

  const renderDesktopNav = (isCompact: boolean) => (
    <nav
      aria-label="Main navigation"
      className="flex-1 space-y-5 overflow-x-hidden overflow-y-auto px-2.5 py-3"
    >
      {DESKTOP_SECTIONS.map((section) => (
        <div key={section.id} className="space-y-1">
          {!isCompact ? (
            <div className="px-2.5 pb-1 text-[11px] font-medium text-ink-muted">
              {section.titleKey
                ? t(section.titleKey)
                : locale === "it"
                  ? section.titleFallback?.it
                  : section.titleFallback?.en}
            </div>
          ) : (
            <div className="mx-auto my-2 h-px w-6 bg-ink/[0.08]" aria-hidden="true" />
          )}
          <div className="space-y-0.5">
            {section.items.map((item) => {
              const Icon = item.icon;
              const isActive = item.match(location.pathname);
              const label = t(item.labelKey);

              const linkEl = (
                <Link
                  to={item.to}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "group relative flex min-h-9 items-center gap-3 rounded-lg px-2.5 py-2 text-[13.5px] font-medium transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                    isCompact && "mx-auto h-9 w-9 justify-center p-0",
                    isActive
                      ? "text-accent-hover"
                      : "text-ink-secondary hover:bg-ink/[0.05] hover:text-ink",
                  )}
                >
                  {isActive && (
                    <m.span
                      layoutId="desktop-nav-active"
                      transition={{ type: "spring", stiffness: 520, damping: 38, mass: 0.75 }}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-lg bg-accent/16 ring-1 ring-inset ring-accent/35"
                    />
                  )}
                  <Icon
                    className={cn(
                      "relative z-10 h-[18px] w-[18px] shrink-0 transition-[transform,color] duration-150",
                      isActive
                        ? "scale-105 text-accent-hover"
                        : "text-ink-muted group-hover:text-ink-subtle",
                    )}
                  />
                  {!isCompact && <span className="relative z-10 truncate">{label}</span>}
                </Link>
              );

              if (isCompact) {
                return (
                  <Tooltip
                    key={item.to}
                    label={label}
                    side="right"
                    className="flex w-full justify-center"
                  >
                    {linkEl}
                  </Tooltip>
                );
              }
              return <div key={item.to}>{linkEl}</div>;
            })}
          </div>
        </div>
      ))}

      {pluginNavItems.length > 0 && (
        <div className="space-y-1 border-t border-ink/[0.08] pt-4">
          {!isCompact && (
            <div className="px-2.5 pb-1 text-[11px] font-medium text-ink-muted">
              {t("nav.pluginPages")}
            </div>
          )}
          {pluginNavItems.map((ext) => {
            const targetPath = `/plugins/${encodeURIComponent(ext.pluginId)}/${encodeURIComponent(ext.id)}`;
            const isExtActive = location.pathname === targetPath;
            const extLink = (
              <Link
                to={targetPath}
                aria-current={isExtActive ? "page" : undefined}
                className={cn(
                  "group flex min-h-9 items-center gap-3 rounded-lg px-2.5 py-2 text-[13.5px] font-medium transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  isCompact && "mx-auto h-9 w-9 justify-center p-0",
                  isExtActive
                    ? "bg-accent/16 text-accent-hover ring-1 ring-inset ring-accent/30"
                    : "text-ink-secondary hover:bg-ink/[0.05] hover:text-ink",
                )}
              >
                <Puzzle
                  className={cn(
                    "h-[18px] w-[18px] shrink-0 transition-colors",
                    isExtActive
                      ? "text-accent-hover"
                      : "text-ink-muted group-hover:text-ink-subtle",
                  )}
                />
                {!isCompact && <span className="truncate">{ext.title}</span>}
              </Link>
            );
            if (isCompact) {
              return (
                <Tooltip
                  key={`${ext.pluginId}:${ext.id}`}
                  label={ext.title}
                  side="right"
                  className="flex w-full justify-center"
                >
                  {extLink}
                </Tooltip>
              );
            }
            return <div key={`${ext.pluginId}:${ext.id}`}>{extLink}</div>;
          })}
        </div>
      )}

      {isAdminRole(user?.role) && (
        <div className="space-y-1 border-t border-ink/[0.08] pt-4">
          {(() => {
            const isAdminActive = location.pathname.startsWith("/admin");
            const label = t("nav.admin");
            const updateTooltip =
              locale === "it"
                ? pluginUpdateCount === 1
                  ? "1 aggiornamento plugin disponibile"
                  : `${pluginUpdateCount} aggiornamenti plugin disponibili`
                : pluginUpdateCount === 1
                  ? "1 plugin update available"
                  : `${pluginUpdateCount} plugin updates available`;
            const adminLink = (
              <Link
                to="/admin"
                aria-current={isAdminActive ? "page" : undefined}
                className={cn(
                  "group relative flex min-h-9 items-center gap-3 rounded-lg px-2.5 py-2 text-[13.5px] font-medium transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  isCompact && "mx-auto h-9 w-9 justify-center p-0",
                  isAdminActive
                    ? "bg-accent/16 text-accent-hover ring-1 ring-inset ring-accent/30"
                    : "text-ink-secondary hover:bg-ink/[0.05] hover:text-ink",
                )}
              >
                <Shield
                  className={cn(
                    "h-[18px] w-[18px] shrink-0 transition-colors",
                    isAdminActive
                      ? "text-accent-hover"
                      : "text-ink-muted group-hover:text-ink-subtle",
                  )}
                />
                {isCompact && pluginUpdateCount > 0 && (
                  <span
                    title={updateTooltip}
                    className="absolute -top-0.5 -right-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-solid px-1 text-[10px] font-bold leading-none tabular-nums text-accent-ink ring-2 ring-canvas-subtle"
                  >
                    {pluginUpdateCount > 9 ? "9+" : pluginUpdateCount}
                  </span>
                )}
                {!isCompact && (
                  <span className="flex flex-1 items-center justify-between gap-2 truncate">
                    <span className="truncate">{label}</span>
                    {pluginUpdateCount > 0 && (
                      <span
                        title={updateTooltip}
                        className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-semibold tabular-nums text-accent-ink"
                      >
                        {pluginUpdateCount}
                      </span>
                    )}
                  </span>
                )}
              </Link>
            );

            if (isCompact) {
              return (
                <Tooltip
                  label={pluginUpdateCount > 0 ? `${label} — ${updateTooltip}` : label}
                  side="right"
                  className="flex w-full justify-center"
                >
                  {adminLink}
                </Tooltip>
              );
            }
            return adminLink;
          })()}
        </div>
      )}
    </nav>
  );

  const renderProfileMenu = (isCompact: boolean) => {
    if (!user) return null;
    const displayLabel = user.displayName ?? user.username;

    return (
      <div className="border-t border-ink/[0.08] p-2.5">
        <DropdownMenu
          side="top"
          align="left"
          trigger={({ open, toggle }) => (
            <Tooltip
              label={displayLabel}
              side="right"
              disabled={!isCompact}
              className={isCompact ? "flex w-full justify-center" : "w-full"}
            >
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={open}
                aria-label="Account menu"
                onClick={toggle}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2.5 rounded-lg p-2 text-left transition-colors hover:bg-ink/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  isCompact && "mx-auto h-10 w-10 justify-center p-0",
                )}
              >
                <Avatar src={user.avatarUrl} name={displayLabel} size="sm" />
                {!isCompact && (
                  <>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-ink">{displayLabel}</div>
                      <div className="truncate text-[11px] text-ink-muted">@{user.username}</div>
                    </div>
                    <ChevronUp
                      className={cn(
                        "h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform duration-150",
                        open && "rotate-180 text-ink",
                      )}
                    />
                  </>
                )}
              </button>
            </Tooltip>
          )}
        >
          {(close) => (
            <>
              <div className="px-3 py-2">
                <div className="truncate text-xs font-semibold text-ink">{displayLabel}</div>
                <div className="truncate text-[11px] text-ink-secondary">@{user.username}</div>
              </div>
              <DropdownSeparator />
              <DropdownItem
                icon={<User className="h-3.5 w-3.5" />}
                onClick={() => {
                  close();
                  navigate("/profile");
                }}
              >
                {t("nav.profile")}
              </DropdownItem>
              <DropdownItem
                icon={<Settings className="h-3.5 w-3.5" />}
                onClick={() => {
                  close();
                  navigate("/settings");
                }}
              >
                {t("nav.settings")}
              </DropdownItem>
              {onLogout && (
                <>
                  <DropdownSeparator />
                  <DropdownItem
                    danger
                    icon={<LogOut className="h-3.5 w-3.5" />}
                    onClick={() => {
                      close();
                      onLogout();
                    }}
                  >
                    {t("nav.signOut")}
                  </DropdownItem>
                </>
              )}
            </>
          )}
        </DropdownMenu>
      </div>
    );
  };

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-accent-active focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-accent-ink"
      >
        {t("nav.skipToContent")}
      </a>

      {/* Desktop Collapsible Rail */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-ink/[0.09] bg-canvas-subtle transition-[width] duration-200 ease-out lg:flex",
          collapsed ? "w-[72px]" : "w-60",
        )}
      >
        <div
          className={cn(
            "flex h-16 items-center border-b border-ink/[0.08] px-3.5",
            collapsed ? "justify-center" : "justify-between",
          )}
        >
          <OryvenBrand collapsed={collapsed} />
          {!collapsed && (
            <Tooltip label={t("nav.collapseSidebar")} side="right">
              <button
                type="button"
                aria-label={t("nav.collapseSidebar")}
                onClick={toggleCollapsed}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-ink/[0.06] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </Tooltip>
          )}
        </div>

        {collapsed ? (
          <div className="flex flex-col items-center gap-1.5 pt-2.5">
            <Tooltip label={t("nav.expandSidebar")} side="right">
              <button
                type="button"
                aria-label={t("nav.expandSidebar")}
                onClick={toggleCollapsed}
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-ink/[0.06] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            </Tooltip>
            <Tooltip label={`${t("common.search")} (⌘K)`} side="right">
              <button
                type="button"
                aria-label={t("nav.searchAria")}
                onClick={() => setCommandOpen(true)}
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-ink/[0.08] bg-canvas text-ink-muted transition-colors hover:border-accent/35 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Search className="h-4 w-4" />
              </button>
            </Tooltip>
          </div>
        ) : (
          <div className="px-3 pt-3">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="group flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-ink/[0.09] bg-canvas px-3 py-2 text-xs text-ink-muted transition-colors hover:border-accent/35 hover:text-ink-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="h-3.5 w-3.5 shrink-0 transition-colors group-hover:text-accent-hover" />
                <span className="truncate">{t("common.search")}…</span>
              </span>
              <kbd className="rounded border border-ink/[0.1] bg-surface px-1.5 py-0.5 font-sans text-[10px] text-ink-secondary">
                ⌘K
              </kbd>
            </button>
          </div>
        )}

        {renderDesktopNav(collapsed)}
        {renderProfileMenu(collapsed)}
      </aside>

      {/* Mobile & PWA Top Header */}
      <header className="pt-safe sticky top-0 z-30 border-b border-ink/[0.08] bg-canvas/82 backdrop-blur-lg lg:hidden">
        <div className="flex h-14 items-center justify-between px-4">
          <OryvenBrand />
          <div className="flex items-center gap-1.5">
            <Link
              to="/discover"
              aria-label={t("nav.searchAria")}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-ink-secondary transition-colors hover:bg-ink/[0.07] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Search className="h-5 w-5" />
            </Link>
            {user && (
              <DropdownMenu
                side="bottom"
                align="right"
                trigger={({ open, toggle }) => (
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={open}
                    aria-label="Account menu"
                    onClick={toggle}
                    className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <Avatar
                      src={user.avatarUrl}
                      name={user.displayName ?? user.username}
                      size="sm"
                    />
                  </button>
                )}
              >
                {(close) => (
                  <>
                    <div className="px-3 py-2">
                      <div className="truncate text-xs font-semibold text-ink">
                        {user.displayName ?? user.username}
                      </div>
                      <div className="truncate text-[11px] text-ink-secondary">
                        @{user.username}
                      </div>
                    </div>
                    <DropdownSeparator />
                    <DropdownItem
                      icon={<User className="h-3.5 w-3.5" />}
                      onClick={() => {
                        close();
                        navigate("/profile");
                      }}
                    >
                      {t("nav.profile")}
                    </DropdownItem>
                    <DropdownItem
                      icon={<Settings className="h-3.5 w-3.5" />}
                      onClick={() => {
                        close();
                        navigate("/settings");
                      }}
                    >
                      {t("nav.settings")}
                    </DropdownItem>
                    {onLogout && (
                      <>
                        <DropdownSeparator />
                        <DropdownItem
                          danger
                          icon={<LogOut className="h-3.5 w-3.5" />}
                          onClick={() => {
                            close();
                            onLogout();
                          }}
                        >
                          {t("nav.signOut")}
                        </DropdownItem>
                      </>
                    )}
                  </>
                )}
              </DropdownMenu>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        id="main-content"
        className={cn(
          "min-h-dvh pb-28 transition-[padding-left] duration-200 ease-out lg:pb-10",
          collapsed ? "lg:pl-[72px]" : "lg:pl-60",
        )}
      >
        {/* Sticky Desktop Top Utility Bar */}
        <header className="sticky top-0 z-20 hidden h-14 items-center justify-between gap-4 border-b border-ink/[0.08] bg-canvas/85 px-6 backdrop-blur-md lg:flex lg:px-10">
          <div className="flex min-w-0 items-center gap-2 text-sm font-medium text-ink-secondary">
            {(() => {
              const allItems = DESKTOP_SECTIONS.flatMap((s) => s.items);
              const matched = allItems.find((item) => item.match(location.pathname));
              if (matched) {
                const MatchedIcon = matched.icon;
                return (
                  <>
                    <MatchedIcon className="h-4 w-4 shrink-0 text-accent-hover" />
                    <span className="truncate text-ink">{t(matched.labelKey)}</span>
                  </>
                );
              }
              if (location.pathname.startsWith("/settings")) {
                return (
                  <>
                    <Settings className="h-4 w-4 shrink-0 text-accent-hover" />
                    <span className="truncate text-ink">{t("nav.settings")}</span>
                  </>
                );
              }
              if (location.pathname.startsWith("/profile") || location.pathname.startsWith("/u/")) {
                return (
                  <>
                    <User className="h-4 w-4 shrink-0 text-accent-hover" />
                    <span className="truncate text-ink">{t("nav.profile")}</span>
                  </>
                );
              }
              if (location.pathname.startsWith("/admin")) {
                return (
                  <>
                    <Shield className="h-4 w-4 shrink-0 text-accent-hover" />
                    <span className="truncate text-ink">{t("nav.admin")}</span>
                  </>
                );
              }
              return <span className="truncate text-ink">{t("app.name")}</span>;
            })()}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="group flex w-64 cursor-pointer items-center justify-between gap-3 rounded-lg border border-ink/[0.09] bg-canvas-subtle px-3 py-1.5 text-xs text-ink-muted transition-colors hover:border-accent/40 hover:text-ink-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent xl:w-80"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="h-3.5 w-3.5 shrink-0 transition-colors group-hover:text-accent-hover" />
                <span className="truncate">{t("commandPalette.placeholder")}</span>
              </span>
              <kbd className="rounded border border-ink/[0.1] bg-surface px-1.5 py-0.5 font-sans text-[10px] text-ink-secondary">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => {
                setQuickAddInitialQuery("");
                setQuickAddOpen(true);
              }}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-accent-solid px-3 text-xs font-semibold text-accent-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] transition-[background-color,transform] duration-150 hover:bg-accent active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t("quickAdd.button")}</span>
            </button>
          </div>
        </header>

        <div
          key={location.pathname}
          className="animate-page-enter mx-auto w-full max-w-[1600px] px-4 py-5 sm:px-6 lg:px-10 lg:py-7"
        >
          {children}
        </div>
      </main>

      {/* Mobile & PWA iOS-Style Floating Bottom Navbar (Exactly 4 items) */}
      <nav
        aria-label="Primary mobile navigation"
        className="bottom-dock-offset pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4 lg:hidden"
      >
        <div className="oryven-dock pointer-events-auto grid w-full max-w-[390px] grid-cols-4 items-center gap-1 rounded-[26px] p-1.5">
          <Link
            to="/"
            aria-current={isHomeActive ? "page" : undefined}
            className={cn(
              "relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-[20px] px-2 py-1.5 text-[11px] font-medium transition-[color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              isHomeActive ? "text-accent-hover" : "text-ink-secondary hover:text-ink",
            )}
          >
            {isHomeActive && (
              <m.span
                layoutId="mobile-dock-active"
                transition={{ type: "spring", stiffness: 520, damping: 38, mass: 0.75 }}
                aria-hidden="true"
                className="absolute inset-0 rounded-[20px] bg-accent/18 ring-1 ring-inset ring-accent/35"
              />
            )}
            <Home
              className={cn(
                "relative z-10 h-[20px] w-[20px] transition-transform duration-200 ease-out",
                isHomeActive ? "scale-105 text-accent-hover" : "text-current",
              )}
            />
            <span className="relative z-10 truncate">{t("nav.home")}</span>
          </Link>

          <Link
            to="/discover"
            aria-current={isDiscoverActive ? "page" : undefined}
            className={cn(
              "relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-[20px] px-2 py-1.5 text-[11px] font-medium transition-[color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              isDiscoverActive ? "text-accent-hover" : "text-ink-secondary hover:text-ink",
            )}
          >
            {isDiscoverActive && (
              <m.span
                layoutId="mobile-dock-active"
                transition={{ type: "spring", stiffness: 520, damping: 38, mass: 0.75 }}
                aria-hidden="true"
                className="absolute inset-0 rounded-[20px] bg-accent/18 ring-1 ring-inset ring-accent/35"
              />
            )}
            <Compass
              className={cn(
                "relative z-10 h-[20px] w-[20px] transition-transform duration-200 ease-out",
                isDiscoverActive ? "scale-105 text-accent-hover" : "text-current",
              )}
            />
            <span className="relative z-10 truncate">{t("nav.discover")}</span>
          </Link>

          <Link
            to="/library"
            aria-current={isLibraryActive ? "page" : undefined}
            className={cn(
              "relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-[20px] px-2 py-1.5 text-[11px] font-medium transition-[color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              isLibraryActive ? "text-accent-hover" : "text-ink-secondary hover:text-ink",
            )}
          >
            {isLibraryActive && (
              <m.span
                layoutId="mobile-dock-active"
                transition={{ type: "spring", stiffness: 520, damping: 38, mass: 0.75 }}
                aria-hidden="true"
                className="absolute inset-0 rounded-[20px] bg-accent/18 ring-1 ring-inset ring-accent/35"
              />
            )}
            <Library
              className={cn(
                "relative z-10 h-[20px] w-[20px] transition-transform duration-200 ease-out",
                isLibraryActive ? "scale-105 text-accent-hover" : "text-current",
              )}
            />
            <span className="relative z-10 truncate">{t("nav.library")}</span>
          </Link>

          <button
            type="button"
            aria-expanded={moreSheetOpen}
            aria-haspopup="dialog"
            onClick={() => setMoreSheetOpen((prev) => !prev)}
            className={cn(
              "relative flex min-h-[48px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[20px] px-2 py-1.5 text-[11px] font-medium transition-[color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              moreSheetOpen || isMoreRouteActive
                ? "text-accent-hover"
                : "text-ink-secondary hover:text-ink",
            )}
          >
            {(moreSheetOpen || isMoreRouteActive) && (
              <m.span
                layoutId="mobile-dock-active"
                transition={{ type: "spring", stiffness: 520, damping: 38, mass: 0.75 }}
                aria-hidden="true"
                className="absolute inset-0 rounded-[20px] bg-accent/18 ring-1 ring-inset ring-accent/35"
              />
            )}
            <LayoutGrid
              className={cn(
                "relative z-10 h-[20px] w-[20px] transition-transform duration-200 ease-out",
                moreSheetOpen || isMoreRouteActive ? "scale-105 text-accent-hover" : "text-current",
              )}
            />
            <span className="relative z-10 truncate">{t("nav.more")}</span>
          </button>
        </div>
      </nav>

      {/* Mobile Bottom Sheet for Secondary Sections */}
      {moreSheetOpen && (
        <dialog
          open
          aria-modal="true"
          aria-label={t("nav.moreSheetTitle")}
          className="fixed inset-0 z-50 m-0 flex h-full w-full max-w-none items-end justify-center border-0 bg-transparent p-0 text-inherit lg:hidden"
        >
          <button
            type="button"
            tabIndex={-1}
            aria-label={t("nav.close")}
            onClick={() => setMoreSheetOpen(false)}
            className="animate-fade-in fixed inset-0 bg-black/75 backdrop-blur-[2px]"
          />
          <div
            ref={moreSheetRef}
            className="animate-sheet-up oryven-glass-panel pb-safe relative z-10 max-h-[85dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-3xl border-b-0 px-4 pt-3 pb-6"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-ink/[0.2]" aria-hidden="true" />
            <div className="mb-4 flex items-center justify-between px-1">
              <h2 className="text-base font-semibold tracking-tight text-ink">
                {t("nav.moreSheetTitle")}
              </h2>
              <button
                type="button"
                aria-label={t("nav.close")}
                onClick={() => setMoreSheetOpen(false)}
                className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-ink-secondary hover:bg-ink/[0.08] hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5">
              <div>
                <div className="mb-2 px-1 text-xs font-medium text-ink-muted">
                  {t("nav.exploreSection")}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {MORE_ARCHIVE_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = item.match(location.pathname);
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={() => setMoreSheetOpen(false)}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex min-h-[48px] items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98]",
                          active
                            ? "border-accent/40 bg-accent/15 text-accent-hover"
                            : "border-ink/[0.08] bg-surface text-ink-subtle hover:border-ink/[0.16] hover:bg-surface-hover",
                        )}
                      >
                        <Icon
                          className={cn(
                            "h-[18px] w-[18px] shrink-0",
                            active ? "text-accent-hover" : "text-ink-secondary",
                          )}
                        />
                        <span className="truncate">{t(item.labelKey)}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-2 px-1 text-xs font-medium text-ink-muted">
                  {t("nav.accountSection")}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {MORE_ACCOUNT_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = item.match(location.pathname);
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={() => setMoreSheetOpen(false)}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex min-h-[48px] items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98]",
                          active
                            ? "border-accent/40 bg-accent/15 text-accent-hover"
                            : "border-ink/[0.08] bg-surface text-ink-subtle hover:border-ink/[0.16] hover:bg-surface-hover",
                        )}
                      >
                        <Icon
                          className={cn(
                            "h-[18px] w-[18px] shrink-0",
                            active ? "text-accent-hover" : "text-ink-secondary",
                          )}
                        />
                        <span className="truncate">{t(item.labelKey)}</span>
                      </Link>
                    );
                  })}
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
                          "flex min-h-[48px] items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors",
                          isExtActive
                            ? "border-accent/40 bg-accent/15 text-accent-hover"
                            : "border-ink/[0.08] bg-surface text-ink-subtle hover:bg-surface-hover",
                        )}
                      >
                        <Puzzle className="h-[18px] w-[18px] shrink-0 text-accent" />
                        <span className="truncate">{ext.title}</span>
                      </Link>
                    );
                  })}

                  {isAdminRole(user?.role) && (
                    <Link
                      to="/admin"
                      onClick={() => setMoreSheetOpen(false)}
                      aria-current={location.pathname.startsWith("/admin") ? "page" : undefined}
                      className={cn(
                        "flex min-h-[48px] items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors",
                        location.pathname.startsWith("/admin")
                          ? "border-accent/40 bg-accent/15 text-accent-hover"
                          : "border-ink/[0.08] bg-surface text-ink-subtle hover:bg-surface-hover",
                      )}
                    >
                      <Shield className="h-[18px] w-[18px] shrink-0 text-ink" />
                      <span className="truncate">{t("nav.admin")}</span>
                    </Link>
                  )}
                </div>
              </div>

              {user && onLogout && (
                <div className="flex items-center justify-between gap-3 border-t border-ink/[0.08] pt-4">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar
                      src={user.avatarUrl}
                      name={user.displayName ?? user.username}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-ink">
                        {user.displayName ?? user.username}
                      </div>
                      <div className="truncate text-[11px] text-ink-muted">@{user.username}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreSheetOpen(false);
                      onLogout();
                    }}
                    className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-state-crimson/30 bg-state-crimson/12 px-3.5 py-2 text-xs font-medium text-state-crimson-soft hover:bg-state-crimson/20"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>{t("nav.signOut")}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </dialog>
      )}

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        user={user}
        onOpenQuickAdd={(q) => {
          setQuickAddInitialQuery(q ?? "");
          setQuickAddOpen(true);
        }}
      />

      <QuickAddModal
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        initialQuery={quickAddInitialQuery}
      />
    </div>
  );
}
