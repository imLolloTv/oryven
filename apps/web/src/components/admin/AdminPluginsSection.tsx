import {
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  Dialog,
  EmptyState,
  Input,
  Select,
  Skeleton,
  useToast,
} from "@oryven/ui";
import {
  AlertTriangle,
  ArrowUpCircle,
  Check,
  Copy,
  ExternalLink,
  FolderGit2,
  GitBranch,
  History,
  KeyRound,
  Lock,
  Power,
  PowerOff,
  Puzzle,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Trash2,
  Unlink,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext.tsx";

interface PluginSourceMeta {
  type: "github" | "zip" | "manifest";
  repositoryUrl?: string;
  owner?: string;
  repo?: string;
  ref?: string;
  commitSha?: string | null;
  isPrivate?: boolean;
}

interface PluginChangelogEntry {
  version: string;
  date?: string;
  notes: string;
}

interface PluginUpdateMeta {
  available: boolean;
  latestVersion: string | null;
  latestCommitSha: string | null;
  checkedAt: string | null;
  error: string | null;
  changelog?: PluginChangelogEntry[];
}

interface InstalledPluginItem {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  status: string;
  approvedPermissions: string[];
  source: PluginSourceMeta | null;
  update: PluginUpdateMeta | null;
  changelog?: PluginChangelogEntry[];
  manifest: {
    permissions: string[];
    repositoryUrl?: string;
    routes?: Array<{ id: string; method: string; path: string; auth?: string }>;
    allowedDomains?: string[];
  };
}

const SENSITIVE_PERMISSIONS = new Set([
  "api.routes",
  "network.fetch",
  "ui.script",
  "media.write",
  "library.write",
  "activity.write",
  "collections.write",
  "events.emit",
  "notifications.write",
]);

interface GitHubStatusResponse {
  connected: boolean;
  authType: "none" | "oauth" | "pat";
  tokenStatus?: "none" | "valid" | "expired" | "refresh_failed";
  tokenError?: string | null;
  accessTokenExpiresAt?: string | null;
  accountLogin: string | null;
  accountAvatarUrl: string | null;
  connectedAt: string | null;
  oauthConfigured: boolean;
  oauthClientIdSource: "env" | "db" | "none";
  oauthClientId: string | null;
  callbackUrl: string;
  updateCheckIntervalHours: number;
  lastUpdateCheckAt: string | null;
}

interface GitHubRepoItem {
  id: number;
  fullName: string;
  name: string;
  owner: string;
  htmlUrl: string;
  private: boolean;
  defaultBranch: string;
  description: string | null;
  updatedAt: string;
}

export function AdminPluginsSection() {
  const { t, formatDate, formatApiError, formatPlural } = useI18n();
  const { notify } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [plugins, setPlugins] = useState<InstalledPluginItem[]>([]);
  const [pluginsLoading, setPluginsLoading] = useState(true);
  const [pluginsError, setPluginsError] = useState<string | null>(null);

  const [ghStatus, setGhStatus] = useState<GitHubStatusResponse | null>(null);
  const [ghLoading, setGhLoading] = useState(true);
  const [showOAuthSetup, setShowOAuthSetup] = useState(false);
  const [showPatForm, setShowPatForm] = useState(false);
  const [oauthClientId, setOauthClientId] = useState("");
  const [oauthClientSecret, setOauthClientSecret] = useState("");
  const [updateIntervalHours, setUpdateIntervalHours] = useState("6");
  const [savingGhConfig, setSavingGhConfig] = useState(false);
  const [copiedCallback, setCopiedCallback] = useState(false);

  const [patInput, setPatInput] = useState("");
  const [connectingPat, setConnectingPat] = useState(false);

  const [showRepos, setShowRepos] = useState(false);
  const [repos, setRepos] = useState<GitHubRepoItem[]>([]);
  const [reposLoading, setReposLoading] = useState(false);
  const [repoQuery, setRepoQuery] = useState("");

  const [pluginGitHubUrl, setPluginGitHubUrl] = useState("");
  const [pluginGitHubRef, setPluginGitHubRef] = useState("");
  const [pluginZipFile, setPluginZipFile] = useState<File | null>(null);
  const [installingPlugin, setInstallingPlugin] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updatingPluginId, setUpdatingPluginId] = useState<string | null>(null);
  const [pendingUninstallPlugin, setPendingUninstallPlugin] = useState<InstalledPluginItem | null>(
    null,
  );
  const [changelogPlugin, setChangelogPlugin] = useState<InstalledPluginItem | null>(null);
  const [pendingUpdatePlugin, setPendingUpdatePlugin] = useState<InstalledPluginItem | null>(null);

  const loadPlugins = useCallback(async () => {
    setPluginsLoading(true);
    setPluginsError(null);
    try {
      const res = await fetch("/api/v1/admin/plugins", { credentials: "include" });
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as {
          items?: InstalledPluginItem[];
        } | null;
        if (data && Array.isArray(data.items)) {
          setPlugins(data.items);
        } else {
          setPlugins([]);
          setPluginsError(t("errors.INTERNAL_ERROR"));
        }
      } else {
        setPluginsError(t("errors.INTERNAL_ERROR"));
      }
    } catch {
      setPluginsError(t("errors.SERVICE_UNAVAILABLE"));
    } finally {
      setPluginsLoading(false);
    }
  }, [t]);

  const loadGitHubStatus = useCallback(async () => {
    setGhLoading(true);
    try {
      const res = await fetch("/api/v1/admin/plugins/github/status", { credentials: "include" });
      if (res.ok) {
        const data = (await res.json()) as GitHubStatusResponse;
        setGhStatus(data);
        setOauthClientId(data.oauthClientId ?? "");
        setUpdateIntervalHours(String(data.updateCheckIntervalHours ?? 6));
      }
    } finally {
      setGhLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.all([loadPlugins(), loadGitHubStatus()]);
  }, [loadPlugins, loadGitHubStatus]);

  // Handle OAuth callback query params
  useEffect(() => {
    const ghResult = searchParams.get("github");
    if (!ghResult) return;
    if (ghResult === "connected") {
      notify(t("admin.githubConnectedToast"), "success");
      void loadGitHubStatus();
    } else if (ghResult === "error") {
      const reason = searchParams.get("reason") ?? "unknown";
      notify(t("admin.githubOAuthFailedToast", { reason }), "error");
    }
    const next = new URLSearchParams(searchParams);
    next.delete("github");
    next.delete("reason");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, notify, t, loadGitHubStatus]);

  const handleSaveGitHubConfig = async (e: FormEvent) => {
    e.preventDefault();
    setSavingGhConfig(true);
    try {
      const res = await fetch("/api/v1/admin/plugins/github/oauth-config", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          oauthClientId:
            ghStatus?.oauthClientIdSource === "env" ? undefined : oauthClientId.trim() || null,
          oauthClientSecret:
            ghStatus?.oauthClientIdSource === "env"
              ? undefined
              : oauthClientSecret.trim() || undefined,
          updateCheckIntervalHours: Number(updateIntervalHours),
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        throw new Error(body.error?.message ?? t("errors.INTERNAL_ERROR"));
      }
      setOauthClientSecret("");
      notify(t("admin.githubConfigSavedToast"), "success");
      await loadGitHubStatus();
    } catch (err) {
      notify(formatApiError(err, t("errors.INTERNAL_ERROR")), "error");
    } finally {
      setSavingGhConfig(false);
    }
  };

  const handleConnectPat = async (e: FormEvent) => {
    e.preventDefault();
    if (!patInput.trim()) return;
    setConnectingPat(true);
    try {
      const res = await fetch("/api/v1/admin/plugins/github/pat", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: patInput.trim() }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        accountLogin?: string;
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(body.error?.message ?? t("errors.VALIDATION_ERROR"));
      }
      setPatInput("");
      setShowPatForm(false);
      notify(
        t("admin.githubPatConnectedToast", { login: body.accountLogin ?? "GitHub" }),
        "success",
      );
      await loadGitHubStatus();
    } catch (err) {
      notify(formatApiError(err, t("errors.INTERNAL_ERROR")), "error");
    } finally {
      setConnectingPat(false);
    }
  };

  const handleDisconnectGitHub = async () => {
    const res = await fetch("/api/v1/admin/plugins/github/connection", {
      method: "DELETE",
      credentials: "include",
    });
    if (res.ok) {
      setShowRepos(false);
      setRepos([]);
      notify(t("admin.githubDisconnectedToast"), "info");
      await loadGitHubStatus();
    }
  };

  const handleToggleRepos = async () => {
    if (showRepos) {
      setShowRepos(false);
      return;
    }
    setShowRepos(true);
    setReposLoading(true);
    try {
      const res = await fetch("/api/v1/admin/plugins/github/repos", { credentials: "include" });
      if (res.ok) {
        const data = (await res.json()) as { items: GitHubRepoItem[] };
        setRepos(data.items);
      }
    } finally {
      setReposLoading(false);
    }
  };

  const filteredRepos = useMemo(() => {
    const q = repoQuery.trim().toLowerCase();
    if (!q) return repos;
    return repos.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) || (r.description?.toLowerCase().includes(q) ?? false),
    );
  }, [repos, repoQuery]);

  const handleInstallPluginFromGitHub = async (e: FormEvent) => {
    e.preventDefault();
    if (!pluginGitHubUrl.trim()) return;
    setInstallingPlugin(true);
    try {
      const res = await fetch("/api/v1/admin/plugins/install/github", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repositoryUrl: pluginGitHubUrl.trim(),
          ref: pluginGitHubRef.trim() || undefined,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        name?: string;
        version?: string;
        warnings?: string[];
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(body.error?.message ?? t("errors.VALIDATION_ERROR"));
      }
      setPluginGitHubUrl("");
      setPluginGitHubRef("");
      setShowRepos(false);
      notify(`${body.name ?? "Plugin"} v${body.version ?? ""}`, "success");
      for (const w of body.warnings ?? []) {
        notify(w, "info");
      }
      await loadPlugins();
    } catch (err) {
      notify(formatApiError(err, t("errors.INTERNAL_ERROR")), "error");
    } finally {
      setInstallingPlugin(false);
    }
  };

  const handleInstallPluginFromZip = async (e: FormEvent) => {
    e.preventDefault();
    if (!pluginZipFile) return;
    setInstallingPlugin(true);
    try {
      const formData = new FormData();
      formData.append("file", pluginZipFile);
      const res = await fetch("/api/v1/admin/plugins/install/zip", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      const body = (await res.json().catch(() => ({}))) as {
        name?: string;
        version?: string;
        warnings?: string[];
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(body.error?.message ?? t("errors.VALIDATION_ERROR"));
      }
      setPluginZipFile(null);
      notify(`${body.name ?? "Plugin"} v${body.version ?? ""}`, "success");
      for (const w of body.warnings ?? []) {
        notify(w, "info");
      }
      await loadPlugins();
    } catch (err) {
      notify(formatApiError(err, t("errors.INTERNAL_ERROR")), "error");
    } finally {
      setInstallingPlugin(false);
    }
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdates(true);
    try {
      const res = await fetch("/api/v1/admin/plugins/check-updates", {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) throw new Error(t("errors.INTERNAL_ERROR"));
      const data = (await res.json()) as { updatesAvailable: number };
      notify(
        data.updatesAvailable > 0
          ? formatPlural(data.updatesAvailable, {
              one: t("admin.pluginsUpdatesFoundToastOne", { count: data.updatesAvailable }),
              other: t("admin.pluginsUpdatesFoundToastOther", { count: data.updatesAvailable }),
            })
          : t("admin.pluginsAllUpToDateToast"),
        data.updatesAvailable > 0 ? "info" : "success",
      );
      await Promise.all([loadPlugins(), loadGitHubStatus()]);
    } catch (err) {
      notify(formatApiError(err, t("errors.INTERNAL_ERROR")), "error");
    } finally {
      setCheckingUpdates(false);
    }
  };

  const handleUpdatePlugin = async (plugin: InstalledPluginItem) => {
    setUpdatingPluginId(plugin.id);
    try {
      const res = await fetch(`/api/v1/admin/plugins/${encodeURIComponent(plugin.id)}/update`, {
        method: "POST",
        credentials: "include",
      });
      const body = (await res.json().catch(() => ({}))) as {
        version?: string;
        requiresReapproval?: boolean;
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(body.error?.message ?? t("errors.INTERNAL_ERROR"));
      }
      notify(
        body.requiresReapproval
          ? t("admin.pluginsUpdatedReapprovalToast", {
              name: plugin.name,
              version: body.version ?? plugin.version,
            })
          : t("admin.pluginsUpdatedToast", {
              name: plugin.name,
              version: body.version ?? plugin.version,
            }),
        body.requiresReapproval ? "info" : "success",
      );
      await loadPlugins();
    } catch (err) {
      notify(formatApiError(err, t("errors.INTERNAL_ERROR")), "error");
    } finally {
      setUpdatingPluginId(null);
    }
  };

  const handleActivatePlugin = async (plugin: InstalledPluginItem) => {
    const res = await fetch(`/api/v1/admin/plugins/${encodeURIComponent(plugin.id)}/activate`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approvedPermissions: plugin.manifest.permissions }),
    });
    if (res.ok) {
      notify(`${plugin.name} · ${t("admin.pluginsApproveActivate")}`, "success");
      await loadPlugins();
    }
  };

  const handleDeactivatePlugin = async (pluginId: string) => {
    const res = await fetch(`/api/v1/admin/plugins/${encodeURIComponent(pluginId)}/deactivate`, {
      method: "POST",
      credentials: "include",
    });
    if (res.ok) {
      notify(t("admin.pluginsDeactivate"), "info");
      await loadPlugins();
    }
  };

  const handleUninstallPlugin = async (pluginId: string) => {
    const res = await fetch(`/api/v1/admin/plugins/${encodeURIComponent(pluginId)}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (res.ok) {
      notify(t("admin.pluginsUninstallBtn"), "info");
      await loadPlugins();
    }
  };

  const copyCallbackUrl = async () => {
    if (!ghStatus?.callbackUrl) return;
    await navigator.clipboard.writeText(ghStatus.callbackUrl).catch(() => {});
    setCopiedCallback(true);
    setTimeout(() => setCopiedCallback(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* GitHub Connection & Auto-Update Settings */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <FolderGit2 className="h-4 w-4 text-accent" />
                {t("admin.githubTitle")}
              </CardTitle>
              <CardDescription className="mt-1">{t("admin.githubDesc")}</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={checkingUpdates}
                onClick={() => void handleCheckUpdates()}
              >
                <RefreshCw
                  aria-hidden="true"
                  className={`h-3.5 w-3.5 ${checkingUpdates ? "animate-spin" : ""}`}
                />
                {checkingUpdates
                  ? t("admin.pluginsCheckingUpdates")
                  : t("admin.pluginsCheckUpdates")}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {ghLoading ? (
            <Skeleton className="h-16 w-full rounded-xl" />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-3.5">
                <div className="flex items-center gap-3">
                  {ghStatus?.connected && ghStatus.accountLogin ? (
                    <>
                      <Avatar
                        src={ghStatus.accountAvatarUrl ?? undefined}
                        name={ghStatus.accountLogin}
                        size="sm"
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-ink">
                          {t("admin.githubConnectedAs", { login: ghStatus.accountLogin })}
                          <Badge variant="success">
                            {ghStatus.authType === "oauth" ? "OAuth" : "PAT"}
                          </Badge>
                          {ghStatus.tokenStatus &&
                            ghStatus.tokenStatus !== "valid" &&
                            ghStatus.tokenStatus !== "none" && (
                              <Badge variant="danger">
                                <AlertTriangle aria-hidden="true" className="h-2.5 w-2.5" />
                                {t("admin.pluginsSessionExpiredReconnect")}
                              </Badge>
                            )}
                        </div>
                        {ghStatus.tokenError && (
                          <p className="text-[11px] text-state-crimson-soft">
                            {ghStatus.tokenError}
                          </p>
                        )}
                        <p className="text-[11px] text-ink-muted">
                          {ghStatus.lastUpdateCheckAt
                            ? t("admin.pluginsLastChecked", {
                                date: formatDate(ghStatus.lastUpdateCheckAt, {
                                  month: "short",
                                  day: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                }),
                              })
                            : t("admin.pluginsNeverChecked")}
                        </p>
                      </div>
                    </>
                  ) : (
                    <div>
                      <div className="text-xs font-medium text-ink">
                        {t("admin.githubNotConnected")}
                      </div>
                      <p className="text-[11px] text-ink-muted">
                        {ghStatus?.lastUpdateCheckAt
                          ? t("admin.pluginsLastChecked", {
                              date: formatDate(ghStatus.lastUpdateCheckAt, {
                                month: "short",
                                day: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              }),
                            })
                          : t("admin.pluginsNeverChecked")}
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {ghStatus?.oauthConfigured && (
                    <Button
                      size="sm"
                      onClick={() => {
                        window.location.href = "/api/v1/admin/plugins/github/oauth/start";
                      }}
                    >
                      {t("admin.githubConnectOAuth")}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setShowOAuthSetup((prev) => !prev)}
                  >
                    <Settings2 aria-hidden="true" className="h-3.5 w-3.5" />
                    {t("admin.githubConfigureOAuth")}
                  </Button>
                  {ghStatus?.connected && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-state-crimson-soft"
                      onClick={() => void handleDisconnectGitHub()}
                    >
                      <Unlink aria-hidden="true" className="h-3.5 w-3.5" />
                      {t("admin.githubDisconnect")}
                    </Button>
                  )}
                </div>
              </div>

              {showOAuthSetup && ghStatus && (
                <form
                  onSubmit={(e) => void handleSaveGitHubConfig(e)}
                  className="space-y-3 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink">
                      {t("admin.githubConfigureOAuth")}
                    </span>
                    {ghStatus.oauthClientIdSource === "env" && (
                      <Badge variant="accent">{t("admin.githubOAuthEnvManaged")}</Badge>
                    )}
                  </div>

                  <div className="space-y-1">
                    <span className="block text-[11px] font-medium text-ink-secondary">
                      {t("admin.githubCallbackUrl")}
                    </span>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 truncate rounded-lg border border-ink/[0.1] bg-surface px-2.5 py-1.5 text-[11px] text-ink-subtle">
                        {ghStatus.callbackUrl}
                      </code>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => void copyCallbackUrl()}
                      >
                        {copiedCallback ? (
                          <Check aria-hidden="true" className="h-3.5 w-3.5" />
                        ) : (
                          <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                        )}
                        {copiedCallback ? t("admin.githubCopied") : t("admin.githubCopyUrl")}
                      </Button>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label
                        className="text-[11px] font-medium text-ink-secondary"
                        htmlFor="gh-client-id"
                      >
                        {t("admin.githubClientId")}
                      </label>
                      <Input
                        id="gh-client-id"
                        value={oauthClientId}
                        onChange={(e) => setOauthClientId(e.target.value)}
                        disabled={ghStatus.oauthClientIdSource === "env"}
                        placeholder="Ov23li..."
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        className="text-[11px] font-medium text-ink-secondary"
                        htmlFor="gh-client-secret"
                      >
                        {t("admin.githubClientSecret")}
                      </label>
                      <Input
                        id="gh-client-secret"
                        type="password"
                        value={oauthClientSecret}
                        onChange={(e) => setOauthClientSecret(e.target.value)}
                        disabled={ghStatus.oauthClientIdSource === "env"}
                        placeholder={t("admin.githubClientSecretPlaceholder")}
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label
                        className="text-[11px] font-medium text-ink-secondary"
                        htmlFor="gh-update-interval"
                      >
                        {t("admin.githubUpdateInterval")}
                      </label>
                      <Select
                        id="gh-update-interval"
                        value={updateIntervalHours}
                        onChange={(e) => setUpdateIntervalHours(e.target.value)}
                      >
                        <option value="0">{t("admin.githubIntervalDisabled")}</option>
                        <option value="1">{t("admin.githubIntervalHours", { hours: 1 })}</option>
                        <option value="6">{t("admin.githubIntervalHours", { hours: 6 })}</option>
                        <option value="12">{t("admin.githubIntervalHours", { hours: 12 })}</option>
                        <option value="24">{t("admin.githubIntervalDaily")}</option>
                        <option value="168">{t("admin.githubIntervalWeekly")}</option>
                      </Select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Button type="submit" size="sm" disabled={savingGhConfig}>
                      {savingGhConfig ? t("common.saving") : t("admin.githubSaveConfig")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setShowPatForm((prev) => !prev)}
                    >
                      <KeyRound aria-hidden="true" className="h-3.5 w-3.5" />
                      {t("admin.githubPatToggle")}
                    </Button>
                  </div>
                </form>
              )}

              {!showOAuthSetup && !ghStatus?.connected && (
                <div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowPatForm((prev) => !prev)}
                  >
                    <KeyRound aria-hidden="true" className="h-3.5 w-3.5" />
                    {t("admin.githubPatToggle")}
                  </Button>
                </div>
              )}

              {showPatForm && (
                <form
                  onSubmit={(e) => void handleConnectPat(e)}
                  className="space-y-2.5 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-4"
                >
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      type="password"
                      value={patInput}
                      onChange={(e) => setPatInput(e.target.value)}
                      placeholder={t("admin.githubPatPlaceholder")}
                      aria-label={t("admin.pluginsGithubPatAria")}
                      required
                    />
                    <Button type="submit" size="sm" disabled={connectingPat || !patInput.trim()}>
                      {connectingPat ? t("common.saving") : t("admin.githubPatConnect")}
                    </Button>
                  </div>
                  <p className="text-[11px] text-ink-muted">{t("admin.githubPatHint")}</p>
                </form>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Install External Plugin */}
      <Card className="min-w-0 overflow-hidden">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Puzzle className="h-4 w-4 text-accent" />
            {t("admin.pluginsInstallTitle")}
          </CardTitle>
          <CardDescription>{t("admin.pluginsInstallDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="grid min-w-0 grid-cols-1 gap-5 md:grid-cols-2">
          <form
            onSubmit={(e) => void handleInstallPluginFromGitHub(e)}
            className="min-w-0 space-y-3 overflow-hidden rounded-xl border border-ink/[0.09] bg-canvas-subtle p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-ink">{t("admin.pluginsFromGithub")}</div>
              {ghStatus?.connected && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => void handleToggleRepos()}
                >
                  <Search aria-hidden="true" className="h-3.5 w-3.5" />
                  {showRepos ? t("admin.githubHideRepos") : t("admin.githubBrowseRepos")}
                </Button>
              )}
            </div>

            {showRepos && (
              <div className="min-w-0 space-y-2 overflow-hidden rounded-lg border border-ink/[0.1] bg-surface p-2.5">
                <Input
                  value={repoQuery}
                  onChange={(e) => setRepoQuery(e.target.value)}
                  placeholder={t("admin.githubSearchReposPlaceholder")}
                  aria-label={t("admin.githubSearchReposPlaceholder")}
                />
                {reposLoading ? (
                  <Skeleton className="h-20 w-full rounded-lg" />
                ) : filteredRepos.length === 0 ? (
                  <p className="py-2 text-center text-[11px] text-ink-muted">
                    {t("admin.githubNoReposFound")}
                  </p>
                ) : (
                  <div className="max-h-48 space-y-1 overflow-x-hidden overflow-y-auto pr-1">
                    {filteredRepos.map((repo) => (
                      <button
                        key={repo.id}
                        type="button"
                        onClick={() => {
                          setPluginGitHubUrl(repo.htmlUrl);
                          setPluginGitHubRef(repo.defaultBranch);
                          setShowRepos(false);
                        }}
                        className="flex w-full min-w-0 items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-surface-hover"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-1.5 font-medium text-ink">
                            <span className="truncate">{repo.fullName}</span>
                            {repo.private && (
                              <Badge variant="warning" className="shrink-0">
                                <Lock aria-hidden="true" className="h-2.5 w-2.5" />
                                {t("admin.pluginsPrivateBadge")}
                              </Badge>
                            )}
                          </div>
                          {repo.description && (
                            <p className="truncate text-[11px] text-ink-muted">
                              {repo.description}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 text-[11px] font-medium text-accent">
                          {t("admin.githubSelectRepo")}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <Input
              value={pluginGitHubUrl}
              onChange={(e) => setPluginGitHubUrl(e.target.value)}
              placeholder={t("admin.pluginsGithubUrlPlaceholder")}
              aria-label={t("admin.pluginsFromGithub")}
              required
            />
            <Input
              value={pluginGitHubRef}
              onChange={(e) => setPluginGitHubRef(e.target.value)}
              placeholder={t("admin.pluginsGithubRefPlaceholder")}
              aria-label={t("admin.pluginsGithubRefPlaceholder")}
            />
            <Button type="submit" size="sm" disabled={installingPlugin || !pluginGitHubUrl.trim()}>
              {installingPlugin ? t("admin.pluginsInstalling") : t("admin.pluginsInstallGithubBtn")}
            </Button>
          </form>

          <form
            onSubmit={(e) => void handleInstallPluginFromZip(e)}
            className="min-w-0 space-y-3 overflow-hidden rounded-xl border border-ink/[0.09] bg-canvas-subtle p-4"
          >
            <div className="text-xs font-semibold text-ink">{t("admin.pluginsFromZip")}</div>
            <input
              type="file"
              accept=".zip,application/zip"
              aria-label={t("admin.pluginsFromZip")}
              onChange={(e) => setPluginZipFile(e.target.files?.[0] ?? null)}
              className="block w-full min-w-0 max-w-full cursor-pointer rounded-xl border border-ink/[0.12] bg-surface px-3 py-2 text-xs text-ink file:mr-3 file:rounded-lg file:border-0 file:bg-ink/10 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-ink hover:file:bg-ink/20"
            />
            <p className="text-[11px] text-ink-muted">{t("admin.pluginsZipHint")}</p>
            <Button type="submit" size="sm" disabled={installingPlugin || !pluginZipFile}>
              {installingPlugin ? t("admin.pluginsUploading") : t("admin.pluginsUploadZipBtn")}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Installed Plugins */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Puzzle className="h-4 w-4 text-ink" />
            {t("admin.pluginsTitle")}
          </CardTitle>
          <CardDescription>{t("admin.pluginsDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {pluginsError && (
            <div
              role="alert"
              className="rounded-xl border border-state-crimson/30 bg-state-crimson/10 p-3 text-xs text-state-crimson-pale"
            >
              {pluginsError}
            </div>
          )}

          {pluginsLoading ? (
            <Skeleton className="h-24 w-full rounded-xl" />
          ) : plugins.length === 0 ? (
            <EmptyState
              compact
              icon={<Puzzle className="h-5 w-5" />}
              title={t("admin.pluginsEmptyTitle")}
              description={t("admin.pluginsEmptyDesc")}
            />
          ) : (
            plugins.map((plugin) => {
              const isGitHub = plugin.source?.type === "github";
              const isZip = plugin.source?.type === "zip";
              const hasUpdate = Boolean(plugin.update?.available);
              const isUpdating = updatingPluginId === plugin.id;
              const repoUrl = plugin.source?.repositoryUrl || plugin.manifest?.repositoryUrl;
              const permissions = Array.isArray(plugin.manifest?.permissions)
                ? plugin.manifest.permissions
                : [];
              const routes = Array.isArray(plugin.manifest?.routes) ? plugin.manifest.routes : [];

              return (
                <div
                  key={plugin.id}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink">{plugin.name}</span>
                      <Badge
                        variant={
                          plugin.status === "active"
                            ? "success"
                            : plugin.status === "error"
                              ? "danger"
                              : "neutral"
                        }
                      >
                        {plugin.status}
                      </Badge>
                      <span className="text-xs text-ink-muted">v{plugin.version}</span>
                      {isZip && <Badge variant="neutral">{t("admin.pluginsSourceZip")}</Badge>}
                      {repoUrl && (
                        <a
                          href={repoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline"
                        >
                          {isGitHub ? "GitHub" : t("admin.pluginsRepositoryLink")}
                          <ExternalLink aria-hidden="true" className="h-2.5 w-2.5" />
                        </a>
                      )}
                      {isGitHub && (
                        <Badge variant="neutral">
                          <GitBranch aria-hidden="true" className="h-2.5 w-2.5" />
                          {plugin.source?.ref ?? "main"}
                          {plugin.source?.commitSha
                            ? ` · ${plugin.source.commitSha.slice(0, 7)}`
                            : ""}
                        </Badge>
                      )}
                      {plugin.source?.isPrivate && (
                        <Badge variant="warning">
                          <Lock aria-hidden="true" className="h-2.5 w-2.5" />
                          {t("admin.pluginsPrivateBadge")}
                        </Badge>
                      )}
                      {hasUpdate && (
                        <Badge variant="accent">
                          <ArrowUpCircle aria-hidden="true" className="h-2.5 w-2.5" />
                          {t("admin.pluginsUpdateAvailable")}
                          {plugin.update?.latestVersion &&
                          plugin.update.latestVersion !== plugin.version
                            ? ` (v${plugin.update.latestVersion})`
                            : ""}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-ink-secondary">{plugin.description}</p>
                    {plugin.update?.error && (
                      <p className="text-[11px] text-state-amber-soft">{plugin.update.error}</p>
                    )}
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {permissions.map((perm) => (
                        <Badge
                          key={perm}
                          variant={SENSITIVE_PERMISSIONS.has(perm) ? "warning" : "neutral"}
                        >
                          <ShieldCheck aria-hidden="true" className="h-2.5 w-2.5" />
                          {perm}
                        </Badge>
                      ))}
                      {routes.length > 0 && (
                        <Badge variant="accent">
                          /api/v1/p/{plugin.id}/* ({routes.length})
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button size="sm" variant="ghost" onClick={() => setChangelogPlugin(plugin)}>
                      <History aria-hidden="true" className="h-3.5 w-3.5" />
                      {t("admin.pluginsChangelogBtn")}
                    </Button>
                    {isGitHub && hasUpdate && (
                      <Button
                        size="sm"
                        disabled={isUpdating}
                        onClick={() => setPendingUpdatePlugin(plugin)}
                      >
                        <ArrowUpCircle aria-hidden="true" className="h-3.5 w-3.5" />
                        {isUpdating ? t("admin.pluginsUpdating") : t("admin.pluginsUpdateNow")}
                      </Button>
                    )}
                    {plugin.status !== "active" ? (
                      <Button size="sm" onClick={() => void handleActivatePlugin(plugin)}>
                        <Power aria-hidden="true" className="h-3.5 w-3.5" />
                        {t("admin.pluginsApproveActivate")}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleDeactivatePlugin(plugin.id)}
                      >
                        <PowerOff aria-hidden="true" className="h-3.5 w-3.5" />
                        {t("admin.pluginsDeactivate")}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setPendingUninstallPlugin(plugin)}
                      className="text-state-crimson-soft"
                      aria-label={`${t("admin.pluginsUninstallBtn")} ${plugin.name}`}
                    >
                      <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(changelogPlugin)}
        onClose={() => setChangelogPlugin(null)}
        title={
          changelogPlugin
            ? t("admin.pluginsChangelogDialogTitle", { name: changelogPlugin.name })
            : t("admin.pluginsChangelogBtn")
        }
        description={
          changelogPlugin
            ? t("admin.pluginsChangelogInstalledVersion", { version: changelogPlugin.version })
            : undefined
        }
      >
        {changelogPlugin && (
          <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
            {(changelogPlugin.changelog?.length ?? 0) === 0 ? (
              <p className="text-xs text-ink-muted">{t("admin.pluginsChangelogEmpty")}</p>
            ) : (
              changelogPlugin.changelog?.map((entry) => (
                <div
                  key={`${entry.version}-${entry.date ?? ""}`}
                  className="space-y-1.5 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-ink">v{entry.version}</span>
                    {entry.version === changelogPlugin.version && (
                      <Badge variant="success">{t("admin.pluginsChangelogCurrentBadge")}</Badge>
                    )}
                    {entry.date && <span className="text-[11px] text-ink-muted">{entry.date}</span>}
                  </div>
                  <p className="whitespace-pre-wrap text-xs text-ink-secondary">
                    {entry.notes || t("admin.pluginsChangelogNoNotes")}
                  </p>
                </div>
              ))
            )}
          </div>
        )}
      </Dialog>

      <Dialog
        open={Boolean(pendingUpdatePlugin)}
        onClose={() => setPendingUpdatePlugin(null)}
        title={
          pendingUpdatePlugin
            ? t("admin.pluginsUpdateDialogTitle", { name: pendingUpdatePlugin.name })
            : t("admin.pluginsUpdateNow")
        }
        description={
          pendingUpdatePlugin
            ? `v${pendingUpdatePlugin.version} → v${pendingUpdatePlugin.update?.latestVersion ?? pendingUpdatePlugin.version}`
            : undefined
        }
      >
        {pendingUpdatePlugin && (
          <div className="space-y-4">
            <div className="max-h-[45vh] space-y-2.5 overflow-y-auto pr-1">
              {(pendingUpdatePlugin.update?.changelog?.length ?? 0) > 0 ? (
                pendingUpdatePlugin.update?.changelog?.slice(0, 5).map((entry) => (
                  <div
                    key={`upd-${entry.version}-${entry.date ?? ""}`}
                    className="space-y-1 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-3"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-ink">v{entry.version}</span>
                      {entry.date && (
                        <span className="text-[11px] text-ink-muted">{entry.date}</span>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap text-xs text-ink-secondary">
                      {entry.notes || t("admin.pluginsChangelogNoNotes")}
                    </p>
                  </div>
                ))
              ) : (
                <p className="text-xs text-ink-muted">{t("admin.pluginsUpdateNoChangelog")}</p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setPendingUpdatePlugin(null)}
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={updatingPluginId === pendingUpdatePlugin.id}
                onClick={() => {
                  const target = pendingUpdatePlugin;
                  setPendingUpdatePlugin(null);
                  void handleUpdatePlugin(target);
                }}
              >
                <ArrowUpCircle aria-hidden="true" className="h-3.5 w-3.5" />
                {t("admin.pluginsUpdateNow")}
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      <ConfirmDialog
        open={Boolean(pendingUninstallPlugin)}
        onClose={() => setPendingUninstallPlugin(null)}
        onConfirm={async () => {
          if (!pendingUninstallPlugin) return;
          const id = pendingUninstallPlugin.id;
          setPendingUninstallPlugin(null);
          await handleUninstallPlugin(id);
        }}
        title={
          pendingUninstallPlugin
            ? t("admin.pluginsUninstallTitle", { name: pendingUninstallPlugin.name })
            : t("admin.pluginsUninstallBtn")
        }
        description={t("admin.pluginsUninstallDesc")}
        confirmLabel={t("admin.pluginsUninstallBtn")}
        cancelLabel={t("common.cancel")}
      />
    </div>
  );
}
