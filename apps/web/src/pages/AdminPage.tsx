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
  ConfirmDialog,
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
import { AdminEmailAndNotificationsCard } from "../components/admin/AdminEmailAndNotificationsCard.tsx";
import { AdminModerationSection } from "../components/admin/AdminModerationSection.tsx";
import { AdminUsersSection } from "../components/admin/AdminUsersSection.tsx";
import { OidcSetupWizard } from "../components/admin/OidcSetupWizard.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useI18n } from "../i18n/I18nContext.tsx";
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
  const { t } = useI18n();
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
  const [pendingUninstallPlugin, setPendingUninstallPlugin] = useState<InstalledPluginItem | null>(
    null,
  );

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

  // â”€â”€ System & Registration loaders â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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

  // â”€â”€ Users loader â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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

  // â”€â”€ Plugins loader â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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

  // â”€â”€ Moderation loader â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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
    } else if (activeSection === "plugins") {
      void loadPlugins();
    }
  }, [activeSection, loadSystemDiagnostics, loadPlugins]);

  // â”€â”€ Registration & Invite handlers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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

  // â”€â”€ User management handlers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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

  // â”€â”€ Plugin admin handlers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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
    } else {
      notify("Failed to uninstall plugin.", "error");
    }
  };

  // â”€â”€ Moderation handlers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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
              {t("admin.title")}
            </h1>
            <Badge variant={user?.role === "OWNER" ? "warning" : "accent"}>
              <ShieldAlert className="h-3 w-3" />
              {user?.role === "OWNER" ? "OWNER" : "ADMIN"}
            </Badge>
          </div>
          <p className="text-sm text-ink-secondary">{t("admin.subtitle")}</p>
        </div>
      </header>

      <Tabs
        ariaLabel="Admin sections"
        items={tabs}
        value={activeSection}
        onChange={handleSectionChange}
      />

      {/* â”€â”€ SYSTEM TAB â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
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
                  {systemLoading
                    ? "Checking…"
                    : systemInfo
                      ? `v${systemInfo.version}`
                      : "Offline"}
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
                <Badge variant="neutral">Plugin Host Active</Badge>
              </CardContent>
            </Card>
          </div>

          <AdminEmailAndNotificationsCard />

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
                        <div className="text-[11px] text-ink-muted">{mod.description}</div>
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
                  <div className="space-y-2 rounded-lg bg-canvas-subtle px-3 py-2.5 sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-medium text-ink">Anonymous telemetry</span>
                        <p className="mt-0.5 text-[11px] text-ink-muted">
                          Helps maintainers understand version adoption and supported environments.
                          Opt out anytime via <code>TELEMETRY_ENABLED=false</code> or the toggle.
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant={telemetryEnabled ? "secondary" : "ghost"}
                        disabled={savingTelemetry}
                        onClick={() => void handleToggleTelemetry()}
                      >
                        {telemetryEnabled ? "Enabled (opt-out)" : "Disabled"}
                      </Button>
                    </div>
                    <div className="grid gap-2 border-t border-ink/[0.08] pt-2 text-[11px] sm:grid-cols-2">
                      <div>
                        <span className="font-medium text-ink-subtle">May include:</span>{" "}
                        <span className="text-ink-muted">
                          Random instance UUID, Oryven version, enabled media categories, coarse
                          deployment metadata.
                        </span>
                      </div>
                      <div>
                        <span className="font-medium text-ink-subtle">Never collected:</span>{" "}
                        <span className="text-ink-muted">
                          Watched films/shows/episodes, ratings, watch history, personal accounts,
                          IPs, hostnames, or credentials.
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          <OidcSetupWizard oidcCurrentlyEnabled={authProviders?.oidcEnabled} />
        </div>
      )}

      {/* â”€â”€ USERS & APPROVALS TAB â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      {activeSection === "users" && <AdminUsersSection />}

      {/* â”€â”€ PLUGINS TAB â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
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
                        onClick={() => setPendingUninstallPlugin(plugin)}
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

      {/* Moderation Tab */}
      {activeSection === "moderation" && <AdminModerationSection />}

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
          pendingUninstallPlugin ? `Uninstall "${pendingUninstallPlugin.name}"?` : "Uninstall plugin?"
        }
        description="This revokes the plugin's scoped token and removes its installation. All user media and watch history will remain intact."
        confirmLabel="Uninstall"
      />
    </div>
  );
}
