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
} from "lucide-react";
import * as m from "motion/react-m";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { usePluginUiExtensions } from "../../hooks/usePluginUiExtensions.ts";
import type { TranslationKey } from "../../i18n/I18nContext.tsx";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { useRealtimeRefresh } from "../../realtime/RealtimeContext.tsx";
import { QuickAddModal } from "../media/QuickAddModal.tsx";
import { SeasonalBrandAccent } from "../seasonal/SeasonalBrandAccent.tsx";
import { CommandPalette } from "./CommandPalette.tsx";
import { MobileNavigation } from "./MobileNavigation.tsx";
import { NotificationBell } from "./NotificationBell.tsx";

const SIDEBAR_STORAGE_KEY = "oryven.sidebar.collapsed";

interface NavItem {
  to: string;
  labelKey: TranslationKey;
  icon: typeof Home;
  match: (pathname: string) => boolean;
}

interface NavSection {
  id: string;
  titleKey: TranslationKey;
  items: readonly NavItem[];
}

const DESKTOP_SECTIONS: readonly NavSection[] = [
  {
    id: "core",
    titleKey: "nav.trackingSection",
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
    titleKey: "nav.exploreSection",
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
    titleKey: "nav.socialToolsSection",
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
        match: (p) => p === "/plugins" || p === "/plugins/",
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
    match: (p) => p === "/plugins" || p === "/plugins/",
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
      <span className="relative inline-flex shrink-0">
        <img src="/favicon.svg?v=3" alt="" width={28} height={28} className="h-7 w-7 shrink-0" />
        <SeasonalBrandAccent />
      </span>
      {!collapsed && (
        <span className="text-[15px] font-semibold tracking-tight text-ink">{t("app.name")}</span>
      )}
    </Link>
  );
}

export function AppShell({ children, user, onLogout }: AppShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useI18n();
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
          notify(t("nav.pluginUpdatesAvailableToast", { summary }), "info");
        }
      }
    } catch {
      // non-fatal
    }
  }, [isAdmin, notify, t]);

  useEffect(() => {
    void checkAdminPluginUpdates();
  }, [checkAdminPluginUpdates]);

  useRealtimeRefresh(["plugins"], checkAdminPluginUpdates, isAdmin);
  const [commandOpen, setCommandOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddInitialQuery, setQuickAddInitialQuery] = useState("");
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
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const desktopNavRef = useRef<HTMLElement | null>(null);
  const [activePillRect, setActivePillRect] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);
  const [pillAnimated, setPillAnimated] = useState(false);

  const measureActiveDesktopNav = useCallback(() => {
    const navEl = desktopNavRef.current;
    if (!navEl) return;
    const activeEl = navEl.querySelector<HTMLElement>('[data-desktop-nav-active="true"]');
    if (!activeEl) {
      setActivePillRect(null);
      setPillAnimated(false);
      return;
    }
    const navRect = navEl.getBoundingClientRect();
    const itemRect = activeEl.getBoundingClientRect();
    if (itemRect.width === 0 || itemRect.height === 0) {
      return;
    }
    const nextRect = {
      top: itemRect.top - navRect.top + navEl.scrollTop,
      left: itemRect.left - navRect.left + navEl.scrollLeft,
      width: itemRect.width,
      height: itemRect.height,
    };
    setActivePillRect((prev) => {
      if (prev) {
        setPillAnimated(true);
      }
      return nextRect;
    });
  }, []);

  const desktopNavLayoutKey = `${location.pathname}|${collapsed ? "1" : "0"}|${pluginNavItems.length}`;

  useLayoutEffect(() => {
    if (!desktopNavLayoutKey) return;
    measureActiveDesktopNav();
  }, [desktopNavLayoutKey, measureActiveDesktopNav]);

  useEffect(() => {
    const navEl = desktopNavRef.current;
    if (!navEl || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      measureActiveDesktopNav();
    });
    observer.observe(navEl);
    return () => observer.disconnect();
  }, [measureActiveDesktopNav]);

  const renderDesktopNav = (isCompact: boolean) => (
    <nav
      ref={desktopNavRef}
      aria-label={t("nav.mainNavAria")}
      className="relative flex-1 overflow-x-hidden overflow-y-auto px-2.5 py-3"
    >
      {activePillRect && (
        <m.span
          aria-hidden="true"
          initial={false}
          animate={{
            x: activePillRect.left,
            y: activePillRect.top,
            width: activePillRect.width,
            height: activePillRect.height,
          }}
          transition={
            pillAnimated
              ? { type: "spring", stiffness: 240, damping: 24, mass: 0.95 }
              : { duration: 0 }
          }
          className="pointer-events-none absolute top-0 left-0 z-0 rounded-lg bg-accent/16 ring-1 ring-inset ring-accent/35"
        />
      )}
      <div className="relative z-10 space-y-5">
        {DESKTOP_SECTIONS.map((section) => (
          <div key={section.id} className="space-y-1">
            {!isCompact ? (
              <div className="px-2.5 pb-1 text-[11px] font-medium text-ink-muted">
                {t(section.titleKey)}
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
                    data-desktop-nav-active={isActive ? "true" : undefined}
                    className={cn(
                      "group relative flex min-h-9 items-center gap-3 rounded-lg px-2.5 py-2 text-[13.5px] font-medium transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                      isCompact && "mx-auto h-9 w-9 justify-center p-0",
                      isActive
                        ? "text-accent-hover"
                        : "text-ink-secondary hover:bg-ink/[0.05] hover:text-ink",
                    )}
                  >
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
                  data-desktop-nav-active={isExtActive ? "true" : undefined}
                  className={cn(
                    "group relative flex min-h-9 items-center gap-3 rounded-lg px-2.5 py-2 text-[13.5px] font-medium transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                    isCompact && "mx-auto h-9 w-9 justify-center p-0",
                    isExtActive
                      ? "text-accent-hover"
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
                pluginUpdateCount === 1
                  ? t("nav.pluginUpdateAvailableOne")
                  : t("nav.pluginUpdatesAvailableMany", { count: pluginUpdateCount });
              const adminLink = (
                <Link
                  to="/admin"
                  aria-current={isAdminActive ? "page" : undefined}
                  data-desktop-nav-active={isAdminActive ? "true" : undefined}
                  className={cn(
                    "group relative flex min-h-9 items-center gap-3 rounded-lg px-2.5 py-2 text-[13.5px] font-medium transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                    isCompact && "mx-auto h-9 w-9 justify-center p-0",
                    isAdminActive
                      ? "text-accent-hover"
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
      </div>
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
                aria-label={t("nav.accountMenuAria")}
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
                  navigate(`/u/${encodeURIComponent(user.username)}`);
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
    <div className="min-h-dvh overflow-x-clip bg-canvas text-ink">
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

      {/* Main Content */}
      <main
        id="main-content"
        className={cn(
          "pt-safe min-h-dvh pb-28 transition-[padding-left] duration-200 ease-out lg:pb-10",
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
            <NotificationBell />
          </div>
        </header>

        <div
          key={location.pathname}
          className="animate-page-enter mx-auto w-full max-w-[1600px] px-4 py-5 sm:px-6 lg:px-10 lg:py-7"
        >
          {children}
        </div>
        <footer className="mx-auto w-full max-w-[1600px] px-4 pb-5 text-xs text-ink-muted sm:px-6 lg:px-10">
          <Link
            to="/legal"
            className="underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {t("legal.title")}
          </Link>
        </footer>
      </main>

      <MobileNavigation
        user={user}
        onLogout={onLogout}
        allDesktopItems={DESKTOP_SECTIONS.flatMap((s) => s.items)}
        moreArchiveItems={MORE_ARCHIVE_ITEMS}
        moreAccountItems={MORE_ACCOUNT_ITEMS}
        pluginNavItems={pluginNavItems}
        onOpenCommand={() => setCommandOpen(true)}
        onOpenQuickAdd={() => {
          setQuickAddInitialQuery("");
          setQuickAddOpen(true);
        }}
      />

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
