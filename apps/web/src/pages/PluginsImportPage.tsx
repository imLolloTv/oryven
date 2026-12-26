import {
  Badge,
  Button,
  buttonVariants,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Skeleton,
} from "@oryven/ui";
import { AlertCircle, ArrowRight, History, Puzzle, Shield } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext.tsx";
import { usePluginUiExtensions } from "../hooks/usePluginUiExtensions.ts";
import { useI18n } from "../i18n/I18nContext.tsx";

interface ImportJobItem {
  id: string;
  source: string;
  status: string;
  dryRun: boolean;
  totalItems: number;
  importedItems: number;
  skippedItems: number;
  failedItems: number;
  createdAt: string;
}

function statusBadgeVariant(status: string): "success" | "danger" | "accent" | "neutral" {
  const s = status.toLowerCase();
  if (s === "completed" || s === "succeeded") return "success";
  if (s === "failed" || s === "error") return "danger";
  if (s === "running" || s === "processing" || s === "pending") return "accent";
  return "neutral";
}

export function PluginsImportPage() {
  const { user } = useAuth();
  const { t, formatDate } = useI18n();
  const { extensions, loading: loadingExtensions } = usePluginUiExtensions();

  const [jobs, setJobs] = useState<ImportJobItem[]>([]);
  const [jobsError, setJobsError] = useState<string | null>(null);

  const loadJobs = useCallback(async () => {
    setJobsError(null);
    try {
      const jobsRes = await fetch("/api/v1/imports/jobs", { credentials: "include" });
      if (jobsRes.ok) {
        const data = (await jobsRes.json()) as { items: ImportJobItem[] };
        setJobs(data.items);
      } else {
        setJobsError(t("plugins.importHistoryLoadError"));
      }
    } catch {
      setJobsError(t("errors.SERVICE_UNAVAILABLE"));
    }
  }, [t]);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  const isAdmin = user?.role === "ADMIN" || (user?.role as string | undefined) === "OWNER";
  // List standalone plugin pages (settings pages and navigation pages with a renderable UI),
  // excluding contextual slots like media.detail.section or dashboard.widget (#165, #188).
  const visibleExtensions = extensions.filter(
    (ext) =>
      (ext.point === "settings.page" || ext.point === "navigation.item") &&
      Boolean(ext.declarativeUi || ext.entryPath || ext.entryUrl),
  );

  return (
    <div className="mx-auto max-w-4xl space-y-7">
      <header className="space-y-1 border-b border-ink/[0.09] pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          {t("plugins.title")}
        </h1>
        <p className="text-sm text-ink-secondary">{t("plugins.subtitle")}</p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Puzzle aria-hidden="true" className="h-4 w-4 text-accent" />
            {t("plugins.activePagesTitle")}
          </CardTitle>
          <CardDescription>{t("plugins.activePagesDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          {loadingExtensions ? (
            <Skeleton className="h-24 w-full rounded-xl" />
          ) : visibleExtensions.length === 0 ? (
            <EmptyState
              compact
              icon={<Puzzle className="h-5 w-5" />}
              title={t("plugins.emptyTitle")}
              description={t("plugins.emptyDesc")}
              action={
                isAdmin ? (
                  <Link
                    to="/admin/plugins"
                    className={buttonVariants({ size: "sm", variant: "secondary" })}
                  >
                    <Shield aria-hidden="true" className="h-3.5 w-3.5" />
                    {t("plugins.manageInAdmin")}
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {visibleExtensions.map((ext) => {
                const targetPath = `/plugins/${encodeURIComponent(ext.pluginId)}/${encodeURIComponent(ext.id)}`;
                return (
                  <Link
                    key={`${ext.pluginId}:${ext.id}`}
                    to={targetPath}
                    className="group flex flex-col justify-between gap-3 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-4 transition-colors hover:border-accent/40 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <div className="space-y-1">
                      <span className="block text-sm font-semibold text-ink">{ext.title}</span>
                      <p className="text-xs text-ink-secondary">
                        {ext.description ?? ext.pluginDescription ?? ext.pluginName}
                      </p>
                    </div>
                    <div className="flex items-center justify-between text-xs text-ink-muted">
                      <span>
                        {ext.pluginName}
                        {ext.pluginVersion ? ` v${ext.pluginVersion}` : ""}
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-accent transition-transform group-hover:translate-x-0.5">
                        {t("plugins.openAction")}
                        <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Import History — hidden if user has never run an import */}
      {(jobsError || jobs.length > 0) && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <History aria-hidden="true" className="h-4 w-4 text-ink-secondary" />
              {t("plugins.importHistoryTitle")}
            </CardTitle>
            <CardDescription>{t("plugins.importHistoryDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            {jobsError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-state-crimson/35 bg-state-crimson/10 p-3.5 text-xs text-state-crimson-pale"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-state-crimson-soft"
                  />
                  <span>{jobsError}</span>
                </div>
                <Button size="sm" variant="secondary" onClick={() => void loadJobs()}>
                  {t("common.retry")}
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                {jobs.map((job) => {
                  const statusLower = job.status.toLowerCase();
                  const statusLabel =
                    statusLower === "completed" || statusLower === "succeeded"
                      ? t("plugins.jobStatusCompleted")
                      : statusLower === "failed" || statusLower === "error"
                        ? t("plugins.jobStatusFailed")
                        : statusLower === "running" || statusLower === "processing"
                          ? t("plugins.jobStatusRunning")
                          : statusLower === "pending"
                            ? t("plugins.jobStatusPending")
                            : job.status;
                  return (
                    <div
                      key={job.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-4 py-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="neutral">{job.source}</Badge>
                        <Badge variant={statusBadgeVariant(job.status)}>{statusLabel}</Badge>
                        {job.dryRun && <Badge variant="warning">{t("plugins.dryRun")}</Badge>}
                        <span className="text-ink-subtle tabular-nums">
                          {t("plugins.importedCount", { count: job.importedItems })} ·{" "}
                          {t("plugins.skippedCount", { count: job.skippedItems })}
                          {job.failedItems > 0 ? (
                            <span className="font-medium text-state-crimson-soft">
                              {" "}
                              · {t("plugins.failedCount", { count: job.failedItems })}
                            </span>
                          ) : (
                            <span> · {t("plugins.failedCount", { count: 0 })}</span>
                          )}
                        </span>
                      </div>
                      <span className="text-ink-muted tabular-nums">
                        {formatDate(job.createdAt, {
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
