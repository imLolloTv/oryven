import type { ReadinessResponse, SystemInfoResponse } from "@oryven/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@oryven/ui";
import {
  Activity,
  CheckCircle2,
  Database,
  Film,
  Layers,
  Puzzle,
  RefreshCw,
  ServerCrash,
  Sparkles,
} from "lucide-react";

export interface OverviewPageProps {
  systemInfo: SystemInfoResponse | null;
  readiness: ReadinessResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export function OverviewPage({
  systemInfo,
  readiness,
  loading,
  error,
  onRefresh,
}: OverviewPageProps) {
  const dbStatus = readiness?.checks.database.status ?? "down";

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-violet-500/20 bg-gradient-to-br from-violet-950/40 via-[#11111b]/90 to-[#0c0c14] p-7 sm:p-9">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-violet-600/20 blur-3xl" />
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl space-y-3">
            <Badge variant="violet">
              <Sparkles className="h-3.5 w-3.5" />
              {systemInfo?.milestone ?? "Milestone 0 — Foundation"}
            </Badge>
            <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Your media, your universe.
            </h1>
            <p className="text-sm leading-relaxed text-zinc-300 sm:text-base">
              Oryven is an open-source, self-hosted, multi-user platform for tracking films and
              future media categories without cloud lock-in or artificial paywalls.
            </p>
          </div>
          <Button variant="secondary" onClick={onRefresh} disabled={loading}>
            <RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
            {loading ? "Checking…" : "Refresh status"}
          </Button>
        </div>
      </section>

      {/* Error State if API is unreachable */}
      {error && (
        <Card className="border-rose-500/30 bg-rose-950/20">
          <CardHeader>
            <div className="flex items-center gap-2.5 text-rose-300">
              <ServerCrash className="h-5 w-5" />
              <CardTitle className="text-rose-200">Backend API unavailable</CardTitle>
            </div>
            <CardDescription className="text-rose-200/75">{error}</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-zinc-400">
              Start the API and PostgreSQL stack (`bun run dev:api`) and click Refresh status.
            </p>
          </CardContent>
        </Card>
      )}

      {/* System Health Grid */}
      <section aria-label="Platform status" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                API Server
              </span>
              <Activity className="h-4 w-4 text-violet-400" />
            </div>
            <CardTitle className="text-xl">
              {loading ? "Checking…" : systemInfo ? `v${systemInfo.version}` : "Offline"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Badge variant={systemInfo ? "success" : "danger"}>
              {systemInfo ? `REST ${systemInfo.apiVersion}` : "Unreachable"}
            </Badge>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                PostgreSQL
              </span>
              <Database className="h-4 w-4 text-violet-400" />
            </div>
            <CardTitle className="text-xl">
              {loading ? "Checking…" : dbStatus === "up" ? "Connected" : "Unavailable"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Badge variant={dbStatus === "up" ? "success" : "warning"}>
              {readiness?.checks.database.latencyMs !== undefined
                ? `${readiness.checks.database.latencyMs} ms`
                : "No connection"}
            </Badge>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Primary Category
              </span>
              <Film className="h-4 w-4 text-violet-400" />
            </div>
            <CardTitle className="text-xl">Movies</CardTitle>
          </CardHeader>
          <CardContent>
            <Badge variant="violet">Milestone 2 target</Badge>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Plugin SDK
              </span>
              <Puzzle className="h-4 w-4 text-violet-400" />
            </div>
            <CardTitle className="text-xl">v{systemInfo?.pluginSdkVersion ?? "0.1.0"}</CardTitle>
          </CardHeader>
          <CardContent>
            <Badge variant="neutral">Contracts defined</Badge>
          </CardContent>
        </Card>
      </section>

      {/* Modular Architecture & Empty Personal State */}
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-violet-400" />
              <CardTitle>Modular Monolith Modules</CardTitle>
            </div>
            <CardDescription>
              Live module readiness reported directly by `/api/v1/system`.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {systemInfo ? (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {systemInfo.modules.map((mod) => (
                  <div
                    key={mod.name}
                    className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5"
                  >
                    <div>
                      <div className="text-sm font-medium capitalize text-zinc-100">{mod.name}</div>
                      <div className="text-xs text-zinc-500">{mod.milestone}</div>
                    </div>
                    <Badge variant={mod.status === "implemented" ? "success" : "neutral"}>
                      {mod.status}
                    </Badge>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-zinc-400">
                Connect to the Oryven API to inspect module registration.
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-violet-400" />
              <CardTitle>Personal Activity Feed</CardTitle>
            </div>
            <CardDescription>Designed empty state for Milestone 0</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-2xl border border-dashed border-violet-500/25 bg-violet-500/[0.04] p-6 text-center">
              <Film className="mx-auto h-8 w-8 text-violet-400/80" />
              <h4 className="mt-3 text-sm font-semibold text-zinc-100">No tracked watches yet</h4>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                OIDC authentication (Milestone 1) and TMDB movie tracking (Milestone 2) will unlock
                personal libraries, watch history, ratings, and rewatches here.
              </p>
            </div>
            <div className="space-y-2 text-xs text-zinc-400">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                <span>Public registration</span>
                <span className="font-medium text-zinc-200">
                  {systemInfo?.publicRegistrationEnabled ? "Enabled" : "Disabled by default"}
                </span>
              </div>
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                <span>Anonymous telemetry</span>
                <span className="font-medium text-zinc-200">
                  {systemInfo
                    ? systemInfo.telemetryEnabled
                      ? "Enabled (opt-out)"
                      : "Disabled"
                    : "Enabled (opt-out)"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Planned categories</span>
                <span className="font-medium text-zinc-200">
                  {systemInfo?.plannedMediaTypes.length ?? 8} categories
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
