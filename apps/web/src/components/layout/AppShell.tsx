import type { UserProfile } from "@oryven/shared";
import { Avatar, DropdownItem, DropdownMenu, DropdownSeparator, Tooltip, cn } from "@oryven/ui";
import {
  BarChart3,
  Bookmark,
  Calendar,
  CheckCircle2,
  ChevronUp,
  Clock,
  Compass,
  FolderHeart,
  Home,
  Library,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PlayCircle,
  Puzzle,
  Search,
  Settings,
  Shield,
  User,
  Users,
  X,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

const SIDEBAR_STORAGE_KEY = "oryven.sidebar.collapsed";

interface NavItem {
  to: string;
  label: string;
  icon: typeof Home;
  match: (pathname: string, search: string) => boolean;
}

interface NavSection {
  title: string;
  items: readonly NavItem[];
}

const NAV_SECTIONS: readonly NavSection[] = [
  {
    title: "Main",
    items: [
      {
        to: "/",
        label: "Home",
        icon: Home,
        match: (p) => p === "/",
      },
      {
        to: "/discover",
        label: "Discover",
        icon: Compass,
        match: (p) =>
          p.startsWith("/discover") || p.startsWith("/movies/tmdb") || p.startsWith("/tv/tmdb"),
      },
      {
        to: "/history",
        label: "History",
        icon: Clock,
        match: (p) => p.startsWith("/history"),
      },
      {
        to: "/calendar",
        label: "Calendar",
        icon: Calendar,
        match: (p) => p.startsWith("/calendar"),
      },
      {
        to: "/statistics",
        label: "Statistics",
        icon: BarChart3,
        match: (p) => p.startsWith("/statistics"),
      },
      {
        to: "/community",
        label: "Community",
        icon: Users,
        match: (p) => p.startsWith("/community"),
      },
    ],
  },
  {
    title: "Library",
    items: [
      {
        to: "/library",
        label: "Library",
        icon: Library,
        match: (p, s) => {
          if (p !== "/library") return false;
          const params = new URLSearchParams(s);
          return !params.get("status") && params.get("watchlist") !== "true";
        },
      },
      {
        to: "/library?status=in_progress",
        label: "In Progress",
        icon: PlayCircle,
        match: (p, s) => p === "/library" && new URLSearchParams(s).get("status") === "in_progress",
      },
      {
        to: "/library?watchlist=true",
        label: "Watchlist",
        icon: Bookmark,
        match: (p, s) => p === "/library" && new URLSearchParams(s).get("watchlist") === "true",
      },
      {
        to: "/library?status=completed",
        label: "Completed",
        icon: CheckCircle2,
        match: (p, s) => p === "/library" && new URLSearchParams(s).get("status") === "completed",
      },
      {
        to: "/collections",
        label: "Collections",
        icon: FolderHeart,
        match: (p) => p.startsWith("/collections"),
      },
    ],
  },
  {
    title: "Personal",
    items: [
      {
        to: "/profile",
        label: "Profile",
        icon: User,
        match: (p) => p.startsWith("/profile"),
      },
      {
        to: "/settings",
        label: "Settings",
        icon: Settings,
        match: (p) => p.startsWith("/settings"),
      },
      {
        to: "/plugins",
        label: "Plugins & Import",
        icon: Puzzle,
        match: (p) => p.startsWith("/plugins"),
      },
    ],
  },
];

export interface AppShellProps {
  children: ReactNode;
  user?: UserProfile | null;
  onLogout?: () => void;
}

function OryvenBrand({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <Link
      to="/"
      className={cn(
        "flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c7ae6]/70",
        collapsed && "justify-center",
      )}
    >
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-[#181822]">
        <img src="/favicon.svg" alt="" className="h-5 w-5" />
      </div>
      {!collapsed && (
        <span className="text-[15px] font-semibold tracking-tight text-[#f4f4f6]">Oryven</span>
      )}
    </Link>
  );
}

export function AppShell({ children, user, onLogout }: AppShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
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
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Close mobile drawer on route change
  const routeKey = `${location.pathname}${location.search}`;
  useEffect(() => {
    if (routeKey) {
      setMobileMenuOpen(false);
    }
  }, [routeKey]);

  const renderNavSections = (isCompact: boolean, onNavigate?: () => void) => (
    <nav aria-label="Main navigation" className="flex-1 space-y-5 overflow-y-auto px-2.5 py-2">
      {NAV_SECTIONS.map((section) => (
        <div key={section.title} className="space-y-1">
          {!isCompact ? (
            <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6b6b7a]">
              {section.title}
            </div>
          ) : (
            <div className="mx-auto my-2 h-px w-6 bg-white/[0.06]" aria-hidden="true" />
          )}
          <div className="space-y-0.5">
            {section.items.map((item) => {
              const Icon = item.icon;
              const isActive = item.match(location.pathname, location.search);

              const linkEl = (
                <Link
                  to={item.to}
                  onClick={onNavigate}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "group relative flex items-center gap-3 rounded-xl px-2.5 py-2 text-[13px] font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c7ae6]/70",
                    isCompact && "justify-center px-0",
                    isActive
                      ? "bg-[#1a1a26] text-[#f4f4f6]"
                      : "text-[#9c9caa] hover:bg-white/[0.04] hover:text-[#f4f4f6]",
                  )}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-[#8c7ae6]"
                    />
                  )}
                  <Icon
                    className={cn(
                      "h-[18px] w-[18px] shrink-0 transition-colors",
                      isActive ? "text-[#a898f2]" : "text-[#7a7a8a] group-hover:text-[#c4c4d0]",
                    )}
                  />
                  {!isCompact && <span className="truncate">{item.label}</span>}
                </Link>
              );

              if (isCompact) {
                return (
                  <Tooltip key={item.to} label={item.label} side="right" className="w-full">
                    {linkEl}
                  </Tooltip>
                );
              }

              return <div key={item.to}>{linkEl}</div>;
            })}
          </div>
        </div>
      ))}

      {user?.role === "ADMIN" && (
        <div className="space-y-1 border-t border-white/[0.06] pt-4">
          {!isCompact ? (
            <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8c7ae6]">
              Administration
            </div>
          ) : (
            <div className="mx-auto my-2 h-px w-6 bg-[#8c7ae6]/30" aria-hidden="true" />
          )}
          <div className="space-y-0.5">
            {(() => {
              const isAdminActive = location.pathname.startsWith("/admin");
              const adminLink = (
                <Link
                  to="/admin"
                  onClick={onNavigate}
                  aria-current={isAdminActive ? "page" : undefined}
                  className={cn(
                    "group relative flex items-center gap-3 rounded-xl px-2.5 py-2 text-[13px] font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c7ae6]/70",
                    isCompact && "justify-center px-0",
                    isAdminActive
                      ? "bg-[#1a1a26] text-[#f4f4f6]"
                      : "text-[#9c9caa] hover:bg-white/[0.04] hover:text-[#f4f4f6]",
                  )}
                >
                  {isAdminActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-[#8c7ae6]"
                    />
                  )}
                  <Shield
                    className={cn(
                      "h-[18px] w-[18px] shrink-0 transition-colors",
                      isAdminActive
                        ? "text-[#a898f2]"
                        : "text-[#7a7a8a] group-hover:text-[#c4c4d0]",
                    )}
                  />
                  {!isCompact && <span className="truncate">Admin Console</span>}
                </Link>
              );

              if (isCompact) {
                return (
                  <Tooltip label="Admin Console" side="right" className="w-full">
                    {adminLink}
                  </Tooltip>
                );
              }
              return adminLink;
            })()}
          </div>
        </div>
      )}
    </nav>
  );

  const renderProfileMenu = (isCompact: boolean) => {
    if (!user) return null;
    const displayLabel = user.displayName ?? user.username;

    return (
      <div className="border-t border-white/[0.06] p-2.5">
        <DropdownMenu
          side="top"
          align="left"
          trigger={({ open, toggle }) => (
            <Tooltip label={displayLabel} side="right" disabled={!isCompact} className="w-full">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={open}
                aria-label="Account menu"
                onClick={toggle}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2.5 rounded-xl p-2 text-left transition-colors hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c7ae6]/70",
                  isCompact && "justify-center px-0",
                )}
              >
                <Avatar src={user.avatarUrl} name={displayLabel} size="sm" />
                {!isCompact && (
                  <>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-[#f4f4f6]">
                        {displayLabel}
                      </div>
                      <div className="truncate text-[11px] text-[#6b6b7a]">@{user.username}</div>
                    </div>
                    <ChevronUp
                      className={cn(
                        "h-3.5 w-3.5 shrink-0 text-[#6b6b7a] transition-transform duration-150",
                        open && "rotate-180 text-[#f4f4f6]",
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
                <div className="truncate text-xs font-semibold text-[#f4f4f6]">{displayLabel}</div>
                <div className="truncate text-[11px] text-[#9c9caa]">@{user.username}</div>
              </div>
              <DropdownSeparator />
              <DropdownItem
                icon={<User className="h-3.5 w-3.5" />}
                onClick={() => {
                  close();
                  navigate("/profile");
                }}
              >
                Profile
              </DropdownItem>
              <DropdownItem
                icon={<Settings className="h-3.5 w-3.5" />}
                onClick={() => {
                  close();
                  navigate("/settings");
                }}
              >
                Settings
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
                    Sign out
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
    <div className="min-h-screen bg-[#09090d] text-[#f4f4f6]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#8c7ae6] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#09090d]"
      >
        Skip to content
      </a>

      {/* Desktop Collapsible Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-white/[0.06] bg-[#0c0c12] transition-[width] duration-200 ease-out lg:flex",
          collapsed ? "w-[72px]" : "w-60",
        )}
      >
        <div
          className={cn(
            "flex h-16 items-center border-b border-white/[0.06] px-3.5",
            collapsed ? "justify-center" : "justify-between",
          )}
        >
          <OryvenBrand collapsed={collapsed} />
          {!collapsed && (
            <Tooltip label="Collapse sidebar" side="right">
              <button
                type="button"
                aria-label="Collapse sidebar"
                onClick={toggleCollapsed}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#6b6b7a] transition-colors hover:bg-white/[0.06] hover:text-[#f4f4f6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c7ae6]/70"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </Tooltip>
          )}
        </div>

        {collapsed && (
          <div className="flex justify-center pt-2.5">
            <Tooltip label="Expand sidebar" side="right">
              <button
                type="button"
                aria-label="Expand sidebar"
                onClick={toggleCollapsed}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#6b6b7a] transition-colors hover:bg-white/[0.06] hover:text-[#f4f4f6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c7ae6]/70"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            </Tooltip>
          </div>
        )}

        {renderNavSections(collapsed)}
        {renderProfileMenu(collapsed)}
      </aside>

      {/* Mobile Header */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-white/[0.06] bg-[#09090d]/90 px-4 backdrop-blur-xl lg:hidden">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[#d4d4dc] transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c7ae6]/70"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <OryvenBrand />
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/discover"
            aria-label="Search movies and TV shows"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#9c9caa] transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <Search className="h-4 w-4" />
          </Link>
          {user && (
            <Link
              to="/profile"
              aria-label="Open profile"
              className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c7ae6]/70"
            >
              <Avatar src={user.avatarUrl} name={user.displayName ?? user.username} size="sm" />
            </Link>
          )}
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation menu"
            className="animate-fade-in fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-white/[0.08] bg-[#0c0c12] shadow-2xl">
            <div className="flex h-14 items-center justify-between border-b border-white/[0.06] px-4">
              <OryvenBrand />
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#9c9caa] hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderNavSections(false, () => setMobileMenuOpen(false))}
            {renderProfileMenu(false)}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main
        id="main-content"
        className={cn(
          "min-h-screen transition-[padding-left] duration-200 ease-out",
          collapsed ? "lg:pl-[72px]" : "lg:pl-60",
        )}
      >
        <div
          key={location.pathname}
          className="animate-page-in mx-auto w-full max-w-[1360px] px-4 py-6 sm:px-6 lg:px-10 lg:py-8"
        >
          {children}
        </div>
      </main>
    </div>
  );
}
