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
  Textarea,
  useToast,
} from "@oryven/ui";
import { Check, Power, PowerOff, Puzzle, ShieldCheck, Trash2, Upload } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext.tsx";

interface InstalledPluginItem {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  status: string;
  approvedPermissions: string[];
  manifest: { permissions: string[] };
}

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
  const { notify } = useToast();
  const isAdmin = user?.role === "ADMIN";

  const [plugins, setPlugins] = useState<InstalledPluginItem[]>([]);
  const [jobs, setJobs] = useState<ImportJobItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [ryotJsonText, setRyotJsonText] = useState("");
  const [dryRun, setDryRun] = useState(true);
  const [importing, setImporting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const jobsRes = await fetch("/api/v1/imports/jobs", { credentials: "include" });
      if (jobsRes.ok) {
        const data = (await jobsRes.json()) as { items: ImportJobItem[] };
        setJobs(data.items);
      }
      if (isAdmin) {
        const plugRes = await fetch("/api/v1/admin/plugins", { credentials: "include" });
        if (plugRes.ok) {
          const data = (await plugRes.json()) as { items: InstalledPluginItem[] };
          setPlugins(data.items);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleInstallRyotPlugin = async () => {
    const res = await fetch("/api/v1/admin/plugins/install", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ builtinId: "oryven-plugin-ryot-importer" }),
    });
    if (res.ok) {
      notify("Ryot Importer plugin installed. Approve permissions to activate.", "success");
      await loadAll();
    } else {
      notify("Failed to install plugin.", "error");
    }
  };

  const handleActivatePlugin = async (plugin: InstalledPluginItem) => {
    const res = await fetch(`/api/v1/admin/plugins/${encodeURIComponent(plugin.id)}/activate`, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ approvedPermissions: plugin.manifest.permissions }),
    });
    if (res.ok) {
      notify(`Activated "${plugin.name}" with scoped token.`, "success");
      await loadAll();
    } else {
      notify("Failed to activate plugin.", "error");
    }
  };

  const handleDeactivatePlugin = async (pluginId: string) => {
    const res = await fetch(`/api/v1/admin/plugins/${encodeURIComponent(pluginId)}/deactivate`, {
      method: "POST",
      credentials: "include",
    });
    if (res.ok) {
      notify("Plugin deactivated and scoped token revoked.", "info");
      await loadAll();
    }
  };

  const handleUninstallPlugin = async (pluginId: string) => {
    const res = await fetch(`/api/v1/admin/plugins/${encodeURIComponent(pluginId)}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (res.ok) {
      notify("Plugin uninstalled. Your media and watch history were preserved.", "info");
      await loadAll();
    }
  };

  const handleRunRyotImport = async (event: FormEvent) => {
    event.preventDefault();
    let parsed: unknown;
    try {
      parsed = JSON.parse(ryotJsonText);
    } catch {
      notify("Paste valid Ryot export JSON first.", "error");
      return;
    }

    setImporting(true);
    try {
      const res = await fetch("/api/v1/imports/ryot", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ payload: parsed, dryRun }),
      });
      const json = (await res.json()) as {
        importedItems?: number;
        skippedItems?: number;
        failedItems?: number;
        error?: { message?: string };
      };
      if (!res.ok) {
        notify(json.error?.message ?? "Import failed.", "error");
        return;
      }
      notify(
        `${dryRun ? "Dry run" : "Import"} complete: ${json.importedItems ?? 0} imported, ${json.skippedItems ?? 0} skipped, ${json.failedItems ?? 0} failed.`,
        "success",
      );
      await loadAll();
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-7">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-[#f4f4f6] sm:text-3xl">
          Plugins &amp; Importers
        </h1>
        <p className="text-sm text-[#9c9caa]">
          Out-of-process isolated plugins with explicit permission approval and idempotent Ryot
          import (PD-042).
        </p>
      </header>

      {isAdmin && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Puzzle className="h-4 w-4 text-[#c4b8f8]" />
                  Installed Plugins (Admin)
                </CardTitle>
                <CardDescription>
                  Plugins run out-of-process against /api/v1 with revocable scoped tokens and zero
                  direct database access.
                </CardDescription>
              </div>
              {!plugins.some((p) => p.id === "oryven-plugin-ryot-importer") && (
                <Button size="sm" onClick={() => void handleInstallRyotPlugin()}>
                  Install Ryot Importer Plugin
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {loading ? (
              <Skeleton className="h-24 w-full rounded-xl" />
            ) : plugins.length === 0 ? (
              <EmptyState
                compact
                icon={<Puzzle className="h-5 w-5" />}
                title="No plugins installed"
                description="Install the dedicated first-party Ryot Importer plugin above to enable Ryot migrations."
              />
            ) : (
              plugins.map((plugin) => (
                <div
                  key={plugin.id}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-white/[0.07] bg-[#0c0c12] p-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#f4f4f6]">{plugin.name}</span>
                      <Badge variant={plugin.status === "active" ? "success" : "neutral"}>
                        {plugin.status}
                      </Badge>
                      <span className="text-xs text-[#6b6b7a]">v{plugin.version}</span>
                    </div>
                    <p className="text-xs text-[#9c9caa]">{plugin.description}</p>
                    <div className="flex flex-wrap gap-1 pt-1">
                      {plugin.manifest.permissions.map((perm) => (
                        <Badge key={perm} variant="neutral">
                          <ShieldCheck className="h-2.5 w-2.5" />
                          {perm}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {plugin.status !== "active" ? (
                      <Button size="sm" onClick={() => void handleActivatePlugin(plugin)}>
                        <Power className="h-3.5 w-3.5" />
                        Approve &amp; Activate
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleDeactivatePlugin(plugin.id)}
                      >
                        <PowerOff className="h-3.5 w-3.5" />
                        Deactivate
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void handleUninstallPlugin(plugin.id)}
                      className="text-[#eba1a1]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* Ryot Importer Runner */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-[#8ad8d0]" />
            Import from Ryot (JSON)
          </CardTitle>
          <CardDescription>
            Paste your Ryot JSON export below. Run a Dry Run first to preview counts before writing
            idempotently to your personal library.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleRunRyotImport(e)} className="space-y-4">
            <Textarea
              rows={6}
              value={ryotJsonText}
              onChange={(e) => setRyotJsonText(e.target.value)}
              placeholder='{"media": [{"source_id": "27205", "lot": "movie", "title": "Inception", "seen_history": [{"ended_on": "2025-01-10T20:00:00Z"}]}]}'
            />
            <label className="flex cursor-pointer items-center gap-2 text-sm text-[#d4d4dc]">
              <input
                type="checkbox"
                checked={dryRun}
                onChange={(e) => setDryRun(e.target.checked)}
                className="h-4 w-4 rounded accent-[#8c7ae6]"
              />
              Dry run only (preview without saving)
            </label>
            <Button type="submit" disabled={importing || !ryotJsonText.trim()}>
              <Check className="h-4 w-4" />
              {importing ? "Processing…" : dryRun ? "Run dry-run preview" : "Run idempotent import"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Import History */}
      {jobs.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Recent Import Jobs</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {jobs.map((job) => (
              <div
                key={job.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#0c0c12] px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2">
                  <Badge variant={job.dryRun ? "info" : "success"}>
                    {job.dryRun ? "Dry Run" : job.source.toUpperCase()}
                  </Badge>
                  <span className="text-[#f4f4f6]">
                    {job.importedItems} imported · {job.skippedItems} skipped · {job.failedItems}{" "}
                    failed
                  </span>
                </div>
                <span className="text-[#6b6b7a]">{new Date(job.createdAt).toLocaleString()}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
