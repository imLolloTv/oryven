import type { UserProfile } from "@oryven/shared";
import { cn } from "@oryven/ui";
import {
  BarChart3,
  Clock,
  Compass,
  FolderKanban,
  LayoutGrid,
  Library,
  LogOut,
  Menu,
  Settings,
  X,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { NavLink } from "react-router-dom";

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutGrid;
}

const NAV_ITEMS: readonly NavItem[] = [
  { to: "/", label: "Overview", icon: LayoutGrid },
  { to: "/library", label: "Library", icon: Library },
  { to: "/discover", label: "Discover", icon: Compass },
  { to: "/history", label: "History", icon: Clock },
  { to: "/collections", label: "Collections", icon: FolderKanban },
  { to: "/statistics", label: "Statistics", icon: BarChart3 },
  { to: "/settings", label: "Settings", icon: Settings },
];

export interface AppShellProps {
  children: ReactNode;
  apiStatus?: "loading" | "connected" | "degraded" | "offline";
  milestone?: string;
  user?: UserProfile | null;
  onLogout?: () => void;
}

function OryvenLogoMark() {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-violet-400/25 bg-violet-500/15 shadow-[0_0_24px_-6px_rgba(139,92,246,0.65)]">
        <img src="/favicon.svg" alt="" className="h-6 w-6" />
      </div>
      <div>
        <div className="text-base font-semibold tracking-tight text-white">Oryven</div>
        <div className="text-[11px] font-medium tracking-wide text-zinc-400">
          Your media, your universe
        </div>
      </div>
    </div>
  );
}

export function AppShell({
  children,
  apiStatus = "loading",
  milestone = "Milestone 2 — Movies",
  user,
  onLogout,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const statusConfig = {
    loading: { dot: "bg-zinc-400 animate-pulse", text: "Checking backend" },
    connected: { dot: "bg-emerald-400", text: "Core online" },
    degraded: { dot: "bg-amber-400", text: "Database degraded" },
    offline: { dot: "bg-rose-400", text: "API unreachable" },
  }[apiStatus];

  const renderNavLinks = (onNavigate?: () => void) => (
    <nav aria-label="Main navigation" className="flex flex-col gap-1">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/"}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                "group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/70",
                isActive
                  ? "border border-violet-500/30 bg-violet-500/15 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                  : "border border-transparent text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100",
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0 text-violet-300/80 transition-colors group-hover:text-violet-300" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen text-zinc-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-violet-600 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to content
      </a>

      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col justify-between border-r border-white/[0.08] bg-[#0b0b12]/80 px-4 py-6 backdrop-blur-2xl lg:flex">
        <div className="space-y-8">
          <div className="px-1">
            <OryvenLogoMark />
          </div>
          {renderNavLinks()}
        </div>

        <div className="space-y-3">
          {user && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-white">
                  {user.displayName ?? user.username}
                </div>
                <div className="truncate text-[11px] text-zinc-400">
                  @{user.username} · {user.role}
                </div>
              </div>
              {onLogout && (
                <button
                  type="button"
                  aria-label="Sign out"
                  title="Sign out"
                  onClick={onLogout}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-300 transition-colors hover:bg-white/[0.09] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              )}
            </div>
          )}

          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-400">Instance</span>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200">
                <span className={cn("h-2 w-2 rounded-full", statusConfig.dot)} />
                {statusConfig.text}
              </span>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-zinc-500">
              {milestone} — Movies catalog, personal library & watch history.
            </p>
          </div>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/[0.08] bg-[#09090f]/85 px-4 py-3 backdrop-blur-xl lg:hidden">
        <OryvenLogoMark />
        <button
          type="button"
          aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-200 hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
        >
          {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation menu"
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 w-72 border-r border-white/[0.08] bg-[#0c0c14] p-5 shadow-2xl">
            <div className="mb-6 flex items-center justify-between">
              <OryvenLogoMark />
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderNavLinks(() => setMobileMenuOpen(false))}
            {user && (
              <div className="mt-6 flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-white">
                    {user.displayName ?? user.username}
                  </div>
                  <div className="truncate text-[11px] text-zinc-400">@{user.username}</div>
                </div>
                {onLogout && (
                  <button
                    type="button"
                    aria-label="Sign out"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onLogout();
                    }}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.09] hover:text-white"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main id="main-content" className="lg:pl-64">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">{children}</div>
      </main>
    </div>
  );
}
