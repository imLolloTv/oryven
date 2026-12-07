import { OryvenApiError } from "@oryven/api-client";
import type {
  ModerationActionType,
  ReadinessResponse,
  RegistrationInviteSummary,
  RegistrationMode,
  SystemInfoResponse,
  UserProfile,
} from "@oryven/shared";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Select,
  Skeleton,
  Tabs,
  Textarea,
  useToast,
} from "@oryven/ui";
import {
  Activity,
  CheckCircle2,
  Copy,
  Database,
  Flag,
  Layers,
  Link2,
  Plus,
  Power,
  PowerOff,
  Puzzle,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Users,
  XCircle,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { OidcSetupWizard } from "../components/admin/OidcSetupWizard.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { apiClient } from "../lib/api.ts";

type AdminSection = "system" | "users" | "plugins" | "moderation";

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

interface ModerationReportItem {
  id: string;
  reporterId: string;
  targetType: string;
  targetId: string;
  category: string;
  reason: string;
  status: string;
  resolutionNote: string | null;
  createdAt: string;
}

interface ModerationActionItem {
  id: string;
  moderatorId: string;
  reportId: string | null;
  targetType: string;
  targetId: string;
  action: string;
  reason: string;
  createdAt: string;
}

interface ModerationAppealItem {
  id: string;
  userId: string;
  actionId: string;
  reason: string;
  status: string;
  createdAt: string;
}

function parseAdminSection(raw: string | undefined): AdminSection {
  if (raw === "users" || raw === "plugins" || raw === "moderation" || raw === "system") {
    return raw;
  }
  return "system";
}

export function AdminPage() {
  const { user, authProviders, markSessionExpired } = useAuth();
  const { notify } = useToast();
  const { section } = useParams<{ section?: string }>();
  const navigate = useNavigate();

  const activeSection = parseAdminSection(section);

  // System & Registration state
  const [systemInfo, setSystemInfo] = useState<SystemInfoResponse | null>(null);
  const [readiness, setReadiness] = useState<ReadinessResponse | null>(null);
  const [systemLoading, setSystemLoading] = useState(false);
  const [systemError, setSystemError] = useState<string | null>(null);

  const [registrationMode, setRegistrationMode] = useState<RegistrationMode>("invite_only");
  const [savingRegMode, setSavingRegMode] = useState(false);
  const [invites, setInvites] = useState<RegistrationInviteSummary[]>([]);
  const [inviteLabel, setInviteLabel] = useState("");
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [latestInviteUrl, setLatestInviteUrl] = useState<string | null>(null);
  const [telemetryEnabled, setTelemetryEnabled] = useState(true);
  const [savingTelemetry, setSavingTelemetry] = useState(false);

  // Users & Pending Approvals state
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [userFilter, setUserFilter] = useState<"all" | "pending">("all");
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);

  // Plugins state
  const [plugins, setPlugins] = useState<InstalledPluginItem[]>([]);
  const [pluginsLoading, setPluginsLoading] = useState(false);
  const [pluginsError, setPluginsError] = useState<string | null>(null);
  const [pluginGitHubUrl, setPluginGitHubUrl] = useState("");
  const [pluginGitHubRef, setPluginGitHubRef] = useState("");
  const [pluginZipFile, setPluginZipFile] = useState<File | null>(null);
  const [installingPlugin, setInstallingPlugin] = useState(false);

  // Moderation state
  const [reports, setReports] = useState<ModerationReportItem[]>([]);
  const [actions, setActions] = useState<ModerationActionItem[]>([]);
  const [appeals, setAppeals] = useState<ModerationAppealItem[]>([]);
  const [moderationLoading, setModerationLoading] = useState(false);
  const [moderationError, setModerationError] = useState<string | null>(null);
  const [resolvingReportId, setResolvingReportId] = useState<string | null>(null);
  const [resolveAction, setResolveAction] = useState<ModerationActionType>("dismiss");
  const [resolveReason, setResolveReason] = useState("");
  const [submittingResolve, setSubmittingResolve] = useState(false);

  const handleSectionChange = (next: AdminSection) => {
    navigate(`/admin/${next}`);
  };

  // ── System & Registration loaders ──────────────────────────────────────────
  const loadSystemDiagnostics = useCallback(async () => {
    setSystemLoading(true);
    setSystemError(null);
    try {
      const [sys, ready] = await Promise.all([
        apiClient.getSystemInfo(),
        apiClient.getReadiness().catch(() => null),
      ]);
      setSystemInfo(sys);
      setReadiness(ready);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setSystemError(err instanceof Error ? err.message : "Failed to reach Oryven API.");
    } finally {
      setSystemLoading(false);
    }
  }, [markSessionExpired]);

  const loadAdminRegistration = useCallback(async () => {
    try {
      const [reg, invList, telRes] = await Promise.all([
        apiClient.getAdminRegistrationSettings(),
        apiClient.listRegistrationInvites(),
        fetch("/api/v1/admin/telemetry", { credentials: "include" })
          .then((r) => (r.ok ? (r.json() as Promise<{ telemetryEnabled: boolean }>) : null))
          .catch(() => null),
      ]);
      setRegistrationMode(reg.registrationMode);
      setInvites(invList.items);
      if (telRes) setTelemetryEnabled(telRes.telemetryEnabled);
    } catch {
      // Optional in minimal mock environments
    }
  }, []);

  const handleToggleTelemetry = async () => {
    const next = !telemetryEnabled;
    setSavingTelemetry(true);
    try {
      const res = await fetch("/api/v1/admin/telemetry", {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ telemetryEnabled: next }),
      });
      if (!res.ok) {
        notify("Failed to update telemetry preference.", "error");
        return;
      }
      setTelemetryEnabled(next);
      notify(
        next ? "Anonymous telemetry preference enabled." : "Anonymous telemetry disabled.",
        "info",
      );
    } finally {
      setSavingTelemetry(false);
    }
  };

  // ── Users loader ───────────────────────────────────────────────────────────
  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    setUsersError(null);
    try {
      const res = await apiClient.listAdminUsers(1, 100);
      setUsersList(res.items);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setUsersError(err instanceof Error ? err.message : "Failed to load users.");
    } finally {
      setUsersLoading(false);
    }
  }, [markSessionExpired]);

  // ── Plugins loader ─────────────────────────────────────────────────────────
  const loadPlugins = useCallback(async () => {
    setPluginsLoading(true);
    setPluginsError(null);
    try {
      const res = await fetch("/api/v1/admin/plugins", { credentials: "include" });
      if (res.status === 401) {
        markSessionExpired();
        return;
      }
      if (!res.ok) {
        setPluginsError("Failed to load installed plugins.");
        return;
      }
      const data = (await res.json()) as { items: InstalledPluginItem[] };
      setPlugins(data.items);
    } catch (err) {
      setPluginsError(err instanceof Error ? err.message : "Failed to load installed plugins.");
    } finally {
      setPluginsLoading(false);
    }
  }, [markSessionExpired]);

  // ── Moderation loader ──────────────────────────────────────────────────────
  const loadModeration = useCallback(async () => {
    setModerationLoading(true);
    setModerationError(null);
    try {
      const [repRes, actRes, appRes] = await Promise.all([
        fetch("/api/v1/moderation/reports", { credentials: "include" }),
        fetch("/api/v1/moderation/actions", { credentials: "include" }),
        fetch("/api/v1/moderation/appeals", { credentials: "include" }),
      ]);
      if (repRes.status === 401 || actRes.status === 401 || appRes.status === 401) {
        markSessionExpired();
        return;
      }
      if (repRes.ok) {
        const data = (await repRes.json()) as { items: ModerationReportItem[] };
        setReports(data.items);
      }
      if (actRes.ok) {
        const data = (await actRes.json()) as { items: ModerationActionItem[] };
        setActions(data.items);
      }
      if (appRes.ok) {
        const data = (await appRes.json()) as { items: ModerationAppealItem[] };
        setAppeals(data.items);
      }
    } catch (err) {
      setModerationError(err instanceof Error ? err.message : "Failed to load moderation queue.");
    } finally {
      setModerationLoading(false);
    }
  }, [markSessionExpired]);

  useEffect(() => {
    if (activeSection === "system") {
      void loadSystemDiagnostics();
      void loadAdminRegistration();
    } else if (activeSection === "users") {
      void loadUsers();
    } else if (activeSection === "plugins") {
      void loadPlugins();
    } else if (activeSection === "moderation") {
      void loadModeration();
    }
  }, [
    activeSection,
    loadSystemDiagnostics,
    loadAdminRegistration,
    loadUsers,
    loadPlugins,
    loadModeration,
  ]);

  // ── Registration & Invite handlers ─────────────────────────────────────────
  const handleSaveRegistrationMode = async (nextMode: RegistrationMode) => {
    setSavingRegMode(true);
    try {
      const res = await apiClient.updateAdminRegistrationSettings({ registrationMode: nextMode });
      setRegistrationMode(res.registrationMode);
      notify("Registration policy updated.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to update registration policy.", "error");
    } finally {
      setSavingRegMode(false);
    }
  };

  const handleCreateInvite = async (event: FormEvent) => {
    event.preventDefault();
    setCreatingInvite(true);
    try {
      const res = await apiClient.createRegistrationInvite({
        label: inviteLabel.trim() ? inviteLabel.trim() : null,
        maxUses: 1,
        expiresInDays: 7,
      });
      setInviteLabel("");
      setLatestInviteUrl(`${window.location.origin}${res.invitePath}`);
      notify("Registration invite link created.", "success");
      await loadAdminRegistration();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to create invite.", "error");
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    try {
      await apiClient.revokeRegistrationInvite(inviteId);
      notify("Invite revoked.", "info");
      await loadAdminRegistration();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to revoke invite.", "error");
    }
  };

  // ── User management handlers ───────────────────────────────────────────────
  const handleUpdateUser = async (
    target: UserProfile,
    patch: {
      role?: "ADMIN" | "USER";
      isActive?: boolean;
      approvalStatus?: "approved" | "rejected";
    },
    successMessage: string,
  ) => {
    setUpdatingUserId(target.id);
    try {
      const updated = await apiClient.updateAdminUser(target.id, patch);
      setUsersList((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      notify(successMessage, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to update user.", "error");
    } finally {
      setUpdatingUserId(null);
    }
  };

  // ── Plugin admin handlers ──────────────────────────────────────────────────
  const handleInstallPluginFromGitHub = async (event: FormEvent) => {
    event.preventDefault();
    if (!pluginGitHubUrl.trim()) return;
    setInstallingPlugin(true);
    setPluginsError(null);
    try {
      const res = await fetch("/api/v1/admin/plugins/install/github", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          repositoryUrl: pluginGitHubUrl.trim(),
          ref: pluginGitHubRef.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        name?: string;
        error?: { message?: string };
      };
      if (res.ok) {
        notify(
          `Installed "${data.name ?? "plugin"}" from GitHub. Approve permissions to activate.`,
          "success",
        );
        setPluginGitHubUrl("");
        setPluginGitHubRef("");
        await loadPlugins();
      } else {
        const msg = data.error?.message ?? "Failed to install plugin from GitHub.";
        setPluginsError(msg);
        notify(msg, "error");
      }
    } finally {
      setInstallingPlugin(false);
    }
  };

  const handleInstallPluginFromZip = async (event: FormEvent) => {
    event.preventDefault();
    if (!pluginZipFile) return;
    setInstallingPlugin(true);
    setPluginsError(null);
    try {
      const formData = new FormData();
      formData.append("file", pluginZipFile);
      const res = await fetch("/api/v1/admin/plugins/install/zip", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      const data = (await res.json().catch(() => ({}))) as {
        name?: string;
        error?: { message?: string };
      };
      if (res.ok) {
        notify(
          `Installed "${data.name ?? "plugin"}" from ZIP archive. Approve permissions to activate.`,
          "success",
        );
        setPluginZipFile(null);
        await loadPlugins();
      } else {
        const msg = data.error?.message ?? "Failed to install plugin from ZIP.";
        setPluginsError(msg);
        notify(msg, "error");
      }
    } finally {
      setInstallingPlugin(false);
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
      await loadPlugins();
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
      await loadPlugins();
    }
  };

  const handleUninstallPlugin = async (pluginId: string) => {
    const res = await fetch(`/api/v1/admin/plugins/${encodeURIComponent(pluginId)}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (res.ok) {
      notify("Plugin uninstalled. User media and watch history were preserved.", "info");
      await loadPlugins();
    }
  };

  // ── Moderation handlers ────────────────────────────────────────────────────
  const handleResolveReport = async (event: FormEvent, reportId: string) => {
    event.preventDefault();
    if (resolveReason.trim().length < 3) {
      notify("Provide a brief resolution reason (at least 3 characters).", "error");
      return;
    }
    setSubmittingResolve(true);
    try {
      const res = await fetch(
        `/api/v1/moderation/reports/${encodeURIComponent(reportId)}/resolve`,
        {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: resolveAction, reason: resolveReason.trim() }),
        },
      );
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        notify(json.error?.message ?? "Failed to resolve report.", "error");
        return;
      }
      notify("Moderation report resolved and logged.", "success");
      setResolvingReportId(null);
      setResolveReason("");
      setResolveAction("dismiss");
      await loadModeration();
    } finally {
      setSubmittingResolve(false);
    }
  };

  const pendingUsersCount = usersList.filter((u) => u.approvalStatus === "pending").length;
  const visibleUsers =
    userFilter === "pending" ? usersList.filter((u) => u.approvalStatus === "pending") : usersList;

  const dbStatus = readiness?.checks.database.status ?? "down";

  const tabs = [
    {
      value: "system" as const,
      label: "Instance & System",
      icon: <Server className="h-3.5 w-3.5" />,
    },
    {
      value: "users" as const,
      label: "Users & Approvals",
      icon: <Users className="h-3.5 w-3.5" />,
    },
    { value: "plugins" as const, label: "Plugins", icon: <Puzzle className="h-3.5 w-3.5" /> },
    { value: "moderation" as const, label: "Moderation", icon: <Flag className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-7">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              Administration
            </h1>
            <Badge variant={user?.role === "OWNER" ? "warning" : "accent"}>
              <ShieldAlert className="h-3 w-3" />
              {user?.role === "OWNER" ? "OWNER" : "ADMIN"}
            </Badge>
          </div>
          <p className="text-sm text-ink-secondary">
            Dedicated instance console for system diagnostics, registration policies, user
            approvals, plugins, and community moderation.
          </p>
        </div>
      </header>

      <Tabs
        ariaLabel="Admin sections"
        items={tabs}
        value={activeSection}
        onChange={handleSectionChange}
      />

      {/* ── SYSTEM TAB ──────────────────────────────────────────────────────── */}
      {activeSection === "system" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-ink">Instance Diagnostics</h2>
              <p className="text-xs text-ink-secondary">
                Technical status, PostgreSQL readiness, and module health.
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={systemLoading}
              onClick={() => void loadSystemDiagnostics()}
            >
              <RefreshCw className={systemLoading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
              {systemLoading ? "Checking…" : "Refresh status"}
            </Button>
          </div>

          {systemError && (
            <div
              role="alert"
              className="rounded-xl border border-state-crimson/30 bg-state-crimson/10 p-3.5 text-xs text-state-crimson-pale"
            >
              {systemError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
                    API Server
                  </span>
                  <Activity className="h-4 w-4 text-ink-secondary" />
                </div>
                <CardTitle className="text-lg">
                  {systemLoading ? "Checking…" : systemInfo ? `v${systemInfo.version}` : "Offline"}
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
                  <span className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
                    PostgreSQL
                  </span>
                  <Database className="h-4 w-4 text-ink-secondary" />
                </div>
                <CardTitle className="text-lg">
                  {systemLoading ? "Checking…" : dbStatus === "up" ? "Connected" : "Unavailable"}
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
                  <span className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
                    Plugin SDK
                  </span>
                  <Puzzle className="h-4 w-4 text-ink-secondary" />
                </div>
                <CardTitle className="text-lg">
                  v{systemInfo?.pluginSdkVersion ?? "0.1.0"}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Badge variant="neutral">{systemInfo?.milestone ?? "Core"}</Badge>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-ink-secondary" />
                <CardTitle>Registration Policy &amp; Invites</CardTitle>
              </div>
              <CardDescription>
                Control how new users can register on this Oryven instance (PD-029).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-0.5">
                  <div className="text-xs font-medium text-ink">Registration Mode</div>
                  <p className="text-xs text-ink-secondary">
                    Choose open sign-up, invite-only links, or administrator approval.
                  </p>
                </div>
                <Select
                  aria-label="Registration mode"
                  value={registrationMode}
                  disabled={savingRegMode}
                  onChange={(e) =>
                    void handleSaveRegistrationMode(e.target.value as RegistrationMode)
                  }
                  className="sm:w-56"
                >
                  <option value="open">Open registration</option>
                  <option value="invite_only">Invite only</option>
                  <option value="approval_required">Approval required</option>
                </Select>
              </div>

              <form
                onSubmit={(e) => void handleCreateInvite(e)}
                className="flex flex-col gap-2 border-t border-ink/[0.08] pt-4 sm:flex-row"
              >
                <Input
                  value={inviteLabel}
                  onChange={(e) => setInviteLabel(e.target.value)}
                  placeholder="Invite label (e.g. Friend's name)"
                  aria-label="Invite label"
                  maxLength={128}
                />
                <Button type="submit" disabled={creatingInvite} className="shrink-0">
                  <Plus className="h-4 w-4" />
                  {creatingInvite ? "Creating…" : "Create invite link"}
                </Button>
              </form>

              {latestInviteUrl && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-ink/35 bg-ink/10 p-3 text-xs text-ink">
                  <code className="truncate">{latestInviteUrl}</code>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      void navigator.clipboard.writeText(latestInviteUrl);
                      notify("Invite URL copied to clipboard.", "success");
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </Button>
                </div>
              )}

              {invites.length > 0 && (
                <ul className="space-y-2">
                  {invites.map((inv) => (
                    <li
                      key={inv.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-ink">{inv.label ?? "Unnamed invite"}</div>
                        <div className="text-ink-secondary">
                          Uses: {inv.useCount}/{inv.maxUses}
                          {inv.revokedAt ? " · Revoked" : ""}
                        </div>
                      </div>
                      {!inv.revokedAt && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void handleRevokeInvite(inv.id)}
                          className="text-state-crimson-soft hover:bg-state-crimson/15 hover:text-white"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Revoke
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {systemInfo && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-ink-secondary" />
                  <CardTitle>Modules &amp; Instance Policy</CardTitle>
                </div>
                <CardDescription>
                  Live readiness reported by <code>/api/v1/system</code>.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-2 sm:grid-cols-2">
                  {systemInfo.modules.map((mod) => (
                    <div
                      key={mod.name}
                      className="flex items-center justify-between rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5"
                    >
                      <div>
                        <div className="text-xs font-medium capitalize text-ink">{mod.name}</div>
                        <div className="text-[11px] text-ink-muted">{mod.milestone}</div>
                      </div>
                      <Badge variant={mod.status === "implemented" ? "success" : "neutral"}>
                        {mod.status}
                      </Badge>
                    </div>
                  ))}
                </div>

                <div className="grid gap-2 border-t border-ink/[0.08] pt-4 text-xs text-ink-secondary sm:grid-cols-2">
                  <div className="flex items-center justify-between rounded-lg bg-canvas-subtle px-3 py-2">
                    <span>Public registration</span>
                    <span className="font-medium text-ink">
                      {systemInfo.publicRegistrationEnabled ? "Enabled" : "Disabled"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-canvas-subtle px-3 py-2">
                    <span>Anonymous telemetry</span>
                    <Button
                      size="sm"
                      variant={telemetryEnabled ? "secondary" : "ghost"}
                      disabled={savingTelemetry}
                      onClick={() => void handleToggleTelemetry()}
                    >
                      {telemetryEnabled ? "Enabled (opt-out)" : "Disabled"}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          <OidcSetupWizard oidcCurrentlyEnabled={authProviders?.oidcEnabled} />
        </div>
      )}

      {/* ── USERS & APPROVALS TAB ───────────────────────────────────────────── */}
      {activeSection === "users" && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>Users &amp; Registration Approvals</CardTitle>
                <CardDescription>
                  Approve or reject pending accounts, manage roles, or suspend access.
                  Administrators never have access to private user libraries or watch history.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={userFilter === "all" ? "primary" : "secondary"}
                  onClick={() => setUserFilter("all")}
                >
                  All ({usersList.length})
                </Button>
                <Button
                  size="sm"
                  variant={userFilter === "pending" ? "primary" : "secondary"}
                  onClick={() => setUserFilter("pending")}
                >
                  Pending ({pendingUsersCount})
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={usersLoading}
                  onClick={() => void loadUsers()}
                  aria-label="Refresh users"
                >
                  <RefreshCw
                    className={usersLoading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"}
                  />
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {usersError && (
              <div
                role="alert"
                className="rounded-xl border border-state-crimson/30 bg-state-crimson/10 p-3 text-xs text-state-crimson-pale"
              >
                {usersError}
              </div>
            )}

            {usersLoading ? (
              <div className="space-y-2.5">
                <Skeleton className="h-16 w-full rounded-xl" />
                <Skeleton className="h-16 w-full rounded-xl" />
              </div>
            ) : visibleUsers.length === 0 ? (
              <EmptyState
                compact
                icon={<Users className="h-5 w-5" />}
                title={userFilter === "pending" ? "No pending approvals" : "No users found"}
                description={
                  userFilter === "pending"
                    ? "All registered accounts have already been reviewed."
                    : "No accounts returned by /api/v1/admin/users."
                }
              />
            ) : (
              <ul className="space-y-2.5">
                {visibleUsers.map((member) => {
                  const isSelf = member.id === user?.id;
                  const busy = updatingUserId === member.id;
                  return (
                    <li
                      key={member.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-4 sm:flex-row sm:items-center"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar
                          src={member.avatarUrl}
                          name={member.displayName ?? member.username}
                          size="sm"
                        />
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-medium text-ink">
                              {member.displayName ?? member.username}
                            </span>
                            <span className="text-xs text-ink-secondary">@{member.username}</span>
                            <Badge
                              variant={
                                member.role === "OWNER"
                                  ? "warning"
                                  : member.role === "ADMIN"
                                    ? "accent"
                                    : "neutral"
                              }
                            >
                              {member.role}
                            </Badge>
                            {member.approvalStatus === "pending" && (
                              <Badge variant="warning">Pending approval</Badge>
                            )}
                            {member.approvalStatus === "rejected" && (
                              <Badge variant="danger">Rejected</Badge>
                            )}
                            {!member.isActive && member.approvalStatus === "approved" && (
                              <Badge variant="danger">Suspended</Badge>
                            )}
                          </div>
                          <div className="text-xs text-ink-muted">
                            {member.email ? `${member.email} · ` : ""}
                            Joined {new Date(member.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {member.approvalStatus === "pending" && (
                          <>
                            <Button
                              size="sm"
                              disabled={busy}
                              onClick={() =>
                                void handleUpdateUser(
                                  member,
                                  { approvalStatus: "approved", isActive: true },
                                  `Approved @${member.username}.`,
                                )
                              }
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={busy}
                              className="text-state-crimson-soft hover:bg-state-crimson/15 hover:text-white"
                              onClick={() =>
                                void handleUpdateUser(
                                  member,
                                  { approvalStatus: "rejected", isActive: false },
                                  `Rejected @${member.username}.`,
                                )
                              }
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Reject
                            </Button>
                          </>
                        )}

                        {member.role === "OWNER" ? (
                          <Badge variant="neutral">Protected owner</Badge>
                        ) : (
                          member.approvalStatus !== "pending" &&
                          !isSelf && (
                            <>
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busy}
                                onClick={() =>
                                  void handleUpdateUser(
                                    member,
                                    { role: member.role === "ADMIN" ? "USER" : "ADMIN" },
                                    `Updated @${member.username} role.`,
                                  )
                                }
                              >
                                {member.role === "ADMIN" ? "Demote to USER" : "Promote to ADMIN"}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                className={
                                  member.isActive
                                    ? "text-state-crimson-soft hover:bg-state-crimson/15 hover:text-white"
                                    : "text-state-emerald"
                                }
                                onClick={() =>
                                  void handleUpdateUser(
                                    member,
                                    { isActive: !member.isActive },
                                    member.isActive
                                      ? `Suspended @${member.username}.`
                                      : `Reactivated @${member.username}.`,
                                  )
                                }
                              >
                                {member.isActive ? (
                                  <>
                                    <UserX className="h-3.5 w-3.5" />
                                    Suspend
                                  </>
                                ) : (
                                  <>
                                    <UserCheck className="h-3.5 w-3.5" />
                                    Activate
                                  </>
                                )}
                              </Button>
                            </>
                          )
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {/* ── PLUGINS TAB ─────────────────────────────────────────────────────── */}
      {activeSection === "plugins" && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Puzzle className="h-4 w-4 text-accent" />
                Install External Plugin
              </CardTitle>
              <CardDescription>
                Oryven ships with zero built-in plugins. Install or update plugins from a public
                GitHub repository URL or a packaged <code>.zip</code> archive containing{" "}
                <code>oryven-plugin.json</code>.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 md:grid-cols-2">
              <form
                onSubmit={(e) => void handleInstallPluginFromGitHub(e)}
                className="space-y-3 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-4"
              >
                <div className="text-xs font-semibold text-ink">From GitHub Repository</div>
                <Input
                  value={pluginGitHubUrl}
                  onChange={(e) => setPluginGitHubUrl(e.target.value)}
                  placeholder="https://github.com/owner/oryven-plugin-..."
                  aria-label="GitHub repository URL"
                  required
                />
                <Input
                  value={pluginGitHubRef}
                  onChange={(e) => setPluginGitHubRef(e.target.value)}
                  placeholder="Branch or tag (optional, default: main)"
                  aria-label="Git branch or tag"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={installingPlugin || !pluginGitHubUrl.trim()}
                >
                  {installingPlugin ? "Installing…" : "Install from GitHub"}
                </Button>
              </form>

              <form
                onSubmit={(e) => void handleInstallPluginFromZip(e)}
                className="space-y-3 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-4"
              >
                <div className="text-xs font-semibold text-ink">From ZIP Archive</div>
                <input
                  type="file"
                  accept=".zip,application/zip"
                  aria-label="Plugin ZIP archive"
                  onChange={(e) => setPluginZipFile(e.target.files?.[0] ?? null)}
                  className="block w-full cursor-pointer rounded-xl border border-ink/[0.12] bg-surface px-3 py-2 text-xs text-ink file:mr-3 file:rounded-lg file:border-0 file:bg-ink/10 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-ink hover:file:bg-ink/20"
                />
                <p className="text-[11px] text-ink-muted">
                  The archive must contain <code>oryven-plugin.json</code> or{" "}
                  <code>plugin.json</code>.
                </p>
                <Button type="submit" size="sm" disabled={installingPlugin || !pluginZipFile}>
                  {installingPlugin ? "Uploading…" : "Upload & Install ZIP"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Puzzle className="h-4 w-4 text-ink" />
                Installed Plugins
              </CardTitle>
              <CardDescription>
                Plugins run out-of-process against <code>/api/v1</code> with revocable scoped tokens
                and zero direct database access.
              </CardDescription>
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
                  title="No plugins installed"
                  description="Install a plugin from a GitHub repository URL or ZIP archive above to extend Oryven."
                />
              ) : (
                plugins.map((plugin) => (
                  <div
                    key={plugin.id}
                    className="flex flex-col justify-between gap-4 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-4 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-ink">{plugin.name}</span>
                        <Badge variant={plugin.status === "active" ? "success" : "neutral"}>
                          {plugin.status}
                        </Badge>
                        <span className="text-xs text-ink-muted">v{plugin.version}</span>
                      </div>
                      <p className="text-xs text-ink-secondary">{plugin.description}</p>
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
                        className="text-state-crimson-soft"
                        aria-label={`Uninstall ${plugin.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ── MODERATION TAB ──────────────────────────────────────────────────── */}
      {activeSection === "moderation" && (
        <div className="space-y-5">
          {moderationError && (
            <div
              role="alert"
              className="rounded-xl border border-state-crimson/30 bg-state-crimson/10 p-3.5 text-xs text-state-crimson-pale"
            >
              {moderationError}
            </div>
          )}

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Flag className="h-4 w-4 text-ink" />
                    Moderation Queue
                  </CardTitle>
                  <CardDescription>
                    Review community reports and record auditable moderation decisions (PD-038).
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={moderationLoading}
                  onClick={() => void loadModeration()}
                >
                  <RefreshCw
                    className={moderationLoading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"}
                  />
                  Refresh queue
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {moderationLoading ? (
                <Skeleton className="h-24 w-full rounded-xl" />
              ) : reports.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Flag className="h-5 w-5" />}
                  title="Moderation queue is clear"
                  description="No community reports have been submitted yet."
                />
              ) : (
                <ul className="space-y-3">
                  {reports.map((report) => {
                    const isOpen = report.status === "open";
                    const isResolving = resolvingReportId === report.id;
                    return (
                      <li
                        key={report.id}
                        className="space-y-3 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant={isOpen ? "warning" : "neutral"}>
                                {report.status}
                              </Badge>
                              <Badge variant="neutral">{report.targetType}</Badge>
                              <Badge variant="info">{report.category}</Badge>
                              <span className="text-[11px] text-ink-muted">
                                {new Date(report.createdAt).toLocaleString()}
                              </span>
                            </div>
                            <p className="text-sm text-ink">{report.reason}</p>
                            <div className="text-[11px] text-ink-muted">
                              Target ID: <code>{report.targetId}</code>
                            </div>
                            {report.resolutionNote && (
                              <div className="text-xs text-ink-secondary">
                                Resolution note: {report.resolutionNote}
                              </div>
                            )}
                          </div>

                          {isOpen && !isResolving && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setResolvingReportId(report.id);
                                setResolveAction("dismiss");
                                setResolveReason("");
                              }}
                            >
                              Review &amp; Resolve
                            </Button>
                          )}
                        </div>

                        {isResolving && (
                          <form
                            onSubmit={(e) => void handleResolveReport(e, report.id)}
                            className="space-y-3 border-t border-ink/[0.08] pt-3"
                          >
                            <div className="grid gap-3 sm:grid-cols-2">
                              <div className="space-y-1">
                                <label
                                  htmlFor={`mod-action-${report.id}`}
                                  className="block text-xs font-medium text-ink-subtle"
                                >
                                  Action
                                </label>
                                <Select
                                  id={`mod-action-${report.id}`}
                                  value={resolveAction}
                                  onChange={(e) =>
                                    setResolveAction(e.target.value as ModerationActionType)
                                  }
                                >
                                  <option value="dismiss">Dismiss report</option>
                                  <option value="warn_user">Warn user</option>
                                  <option value="hide_content">Hide content</option>
                                  <option value="restore_content">Restore content</option>
                                  <option value="suspend_user">Suspend user</option>
                                  <option value="unsuspend_user">Unsuspend user</option>
                                </Select>
                              </div>
                            </div>
                            <div className="space-y-1">
                              <label
                                htmlFor={`mod-reason-${report.id}`}
                                className="block text-xs font-medium text-ink-subtle"
                              >
                                Resolution reason (recorded in audit log)
                              </label>
                              <Textarea
                                id={`mod-reason-${report.id}`}
                                rows={2}
                                required
                                value={resolveReason}
                                onChange={(e) => setResolveReason(e.target.value)}
                                placeholder="Explain the decision for auditability…"
                              />
                            </div>
                            <div className="flex items-center gap-2">
                              <Button type="submit" size="sm" disabled={submittingResolve}>
                                {submittingResolve ? "Saving…" : "Confirm decision"}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setResolvingReportId(null)}
                              >
                                Cancel
                              </Button>
                            </div>
                          </form>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Appeals */}
          <Card>
            <CardHeader>
              <CardTitle>User Appeals</CardTitle>
              <CardDescription>
                Appeals submitted by members against moderation actions.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {appeals.length === 0 ? (
                <p className="text-xs text-ink-secondary">No moderation appeals recorded.</p>
              ) : (
                <ul className="space-y-2">
                  {appeals.map((appeal) => (
                    <li
                      key={appeal.id}
                      className="rounded-xl border border-ink/[0.08] bg-canvas-subtle p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={appeal.status === "open" ? "warning" : "neutral"}>
                          {appeal.status}
                        </Badge>
                        <span className="text-ink-muted">
                          Action <code>{appeal.actionId}</code>
                        </span>
                        <span className="text-ink-muted">
                          {new Date(appeal.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1.5 text-ink">{appeal.reason}</p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Audit Log */}
          <Card>
            <CardHeader>
              <CardTitle>Moderation Audit Log</CardTitle>
              <CardDescription>
                Immutable record of moderation actions executed on this instance.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {actions.length === 0 ? (
                <p className="text-xs text-ink-secondary">No moderation actions logged yet.</p>
              ) : (
                <ul className="space-y-2">
                  {actions.map((act) => (
                    <li
                      key={act.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="neutral">{act.action}</Badge>
                          <span className="text-ink-secondary">{act.targetType}</span>
                          <span className="text-ink">{act.reason}</span>
                        </div>
                      </div>
                      <span className="text-ink-muted">
                        {new Date(act.createdAt).toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
