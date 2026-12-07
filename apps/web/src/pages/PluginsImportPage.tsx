import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Skeleton,
} from "@oryven/ui";
import { ArrowRight, History, Puzzle, Shield } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext.tsx";
import { usePluginUiExtensions } from "../hooks/usePluginUiExtensions.ts";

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

export function PluginsImportPage() {
  const { user } = useAuth();
  const { extensions, loading: loadingExtensions } = usePluginUiExtensions();

  const [jobs, setJobs] = useState<ImportJobItem[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(true);

  const loadJobs = useCallback(async () => {
    setLoadingJobs(true);
    try {
      const jobsRes = await fetch("/api/v1/imports/jobs", { credentials: "include" });
      if (jobsRes.ok) {
        const data = (await jobsRes.json()) as { items: ImportJobItem[] };
        setJobs(data.items);
      }
    } finally {
      setLoadingJobs(false);
    }
  }, []);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  const isAdmin = user?.role === "ADMIN" || (user?.role as string | undefined) === "OWNER";

  return (
    <div className="mx-auto max-w-4xl space-y-7">
      <header className="space-y-1 border-b border-ink/[0.09] pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          Plugins &amp; Importers
        </h1>
        <p className="text-sm text-ink-secondary">
          Active plugin pages and your personal import job history. Importers are installed as
          separate out-of-process plugins rather than bundled into Oryven core.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Puzzle className="h-4 w-4 text-accent" />
            Active Plugin Pages
          </CardTitle>
          <CardDescription>
            Plugins with approved <code>ui.register</code> permissions appear here with their own
            dedicated workspace.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loadingExtensions ? (
            <Skeleton className="h-24 w-full rounded-xl" />
          ) : extensions.length === 0 ? (
            <EmptyState
              compact
              icon={<Puzzle className="h-5 w-5" />}
              title="No active plugin pages"
              description="Install and activate external plugins (such as importers or integrations) from a GitHub repository or ZIP archive in Administration."
              action={
                isAdmin ? (
                  <Link to="/admin?section=plugins">
                    <Button size="sm" variant="secondary">
                      <Shield className="h-3.5 w-3.5" />
                      Manage Plugins in Admin
                    </Button>
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {extensions.map((ext) => {
                const targetPath = `/plugins/${encodeURIComponent(ext.pluginId)}/${encodeURIComponent(ext.id)}`;
                return (
                  <Link
                    key={`${ext.pluginId}:${ext.id}`}
                    to={targetPath}
                    className="group flex flex-col justify-between gap-3 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-4 transition-colors hover:border-accent/40 hover:bg-surface-hover"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-ink">{ext.title}</span>
                        <Badge variant="neutral">{ext.point}</Badge>
                      </div>
                      <p className="text-xs text-ink-secondary">
                        {ext.description ?? ext.pluginDescription ?? ext.pluginName}
                      </p>
                    </div>
                    <div className="flex items-center justify-between text-xs text-ink-muted">
                      <span>
                        {ext.pluginName}
                        {ext.pluginVersion ? ` v${ext.pluginVersion}` : ""}
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-accent group-hover:translate-x-0.5 transition-transform">
                        Open
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Import History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-4 w-4 text-ink-secondary" />
            Import History
          </CardTitle>
          <CardDescription>
            Idempotent import runs executed by installed importer plugins for your account.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loadingJobs ? (
            <Skeleton className="h-24 w-full rounded-xl" />
          ) : jobs.length === 0 ? (
            <p className="text-xs text-ink-muted">No import jobs recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {jobs.map((job) => (
                <div
                  key={job.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-4 py-3 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Badge variant="neutral">{job.source}</Badge>
                    {job.dryRun && <Badge variant="warning">Dry run</Badge>}
                    <span className="text-ink-subtle tabular-nums">
                      {job.importedItems} imported · {job.skippedItems} skipped · {job.failedItems}{" "}
                      failed
                    </span>
                  </div>
                  <span className="text-ink-muted tabular-nums">
                    {new Date(job.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
