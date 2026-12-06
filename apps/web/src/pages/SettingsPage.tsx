import { OryvenApiError } from "@oryven/api-client";
import {
  type ReadinessResponse,
  type RegistrationInviteSummary,
  type RegistrationMode,
  type SessionInfo,
  type SystemInfoResponse,
  normalizeUsername,
} from "@oryven/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
  Skeleton,
  Tabs,
  useToast,
} from "@oryven/ui";
import {
  Activity,
  AlertCircle,
  Check,
  Copy,
  Database,
  Download,
  Laptop,
  Layers,
  Link2,
  LogOut,
  Plus,
  Puzzle,
  RefreshCw,
  Server,
  Shield,
  Trash2,
  User,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { UsernameField } from "../components/profile/UsernameField.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { apiClient } from "../lib/api.ts";

type SettingsTab = "account" | "sessions" | "system";

export function SettingsPage() {
  const { user, setUserProfile, markSessionExpired, logoutAll } = useAuth();
  const { notify } = useToast();
  const isAdmin = user?.role === "ADMIN";

  const [activeTab, setActiveTab] = useState<SettingsTab>("account");

  // Profile / account form state
  const [username, setUsername] = useState(user?.username ?? "");
  const [usernameValid, setUsernameValid] = useState(true);
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl ?? "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Sessions state
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [loggingOutAll, setLoggingOutAll] = useState(false);

  // Admin-only system diagnostics state
  const [systemInfo, setSystemInfo] = useState<SystemInfoResponse | null>(null);
  const [readiness, setReadiness] = useState<ReadinessResponse | null>(null);
  const [systemLoading, setSystemLoading] = useState(false);
  const [systemError, setSystemError] = useState<string | null>(null);
  const [exportingData, setExportingData] = useState(false);

  // Admin registration & invite controls (PD-029)
  const [registrationMode, setRegistrationMode] = useState<RegistrationMode>("invite_only");
  const [savingRegMode, setSavingRegMode] = useState(false);
  const [invites, setInvites] = useState<RegistrationInviteSummary[]>([]);
  const [inviteLabel, setInviteLabel] = useState("");
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [latestInviteUrl, setLatestInviteUrl] = useState<string | null>(null);

  useEffect(() => {
    setUsername(user?.username ?? "");
    setDisplayName(user?.displayName ?? "");
    setAvatarUrl(user?.avatarUrl ?? "");
  }, [user?.username, user?.displayName, user?.avatarUrl]);

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    setSessionsError(null);
    try {
      const result = await apiClient.listSessions();
      setSessions(result.sessions);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setSessionsError(err instanceof Error ? err.message : "Failed to load active sessions.");
    } finally {
      setLoadingSessions(false);
    }
  }, [markSessionExpired]);

  const loadSystemDiagnostics = useCallback(async () => {
    if (!isAdmin) return;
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
      setSystemError(err instanceof Error ? err.message : "Failed to reach Oryven API.");
    } finally {
      setSystemLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    if (isAdmin && activeTab === "system" && !systemInfo) {
      void loadSystemDiagnostics();
    }
  }, [isAdmin, activeTab, systemInfo, loadSystemDiagnostics]);

  const handleSaveProfile = async (event: FormEvent) => {
    event.preventDefault();
    if (!usernameValid) return;

    setSavingProfile(true);
    setProfileSaved(false);
    setProfileError(null);
    try {
      const normalized = normalizeUsername(username);
      const updated = await apiClient.updateMyProfile({
        ...(normalized !== user?.username ? { username: normalized } : {}),
        displayName: displayName.trim() ? displayName.trim() : null,
        avatarUrl: avatarUrl.trim() ? avatarUrl.trim() : null,
      });
      setUserProfile(updated);
      setProfileSaved(true);
      notify("Profile saved.", "success");
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : "Unable to update profile.";
      setProfileError(message);
      notify(message, "error");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setRevokingId(sessionId);
    setSessionsError(null);
    try {
      await apiClient.revokeSession(sessionId);
      const target = sessions.find((item) => item.id === sessionId);
      if (target?.isCurrent) {
        markSessionExpired();
        return;
      }
      setSessions((prev) => prev.filter((item) => item.id !== sessionId));
      notify("Session revoked.", "info");
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setSessionsError(err instanceof Error ? err.message : "Failed to revoke session.");
    } finally {
      setRevokingId(null);
    }
  };

  const handleLogoutAll = async () => {
    setLoggingOutAll(true);
    try {
      await logoutAll();
    } catch (err) {
      setSessionsError(err instanceof Error ? err.message : "Failed to revoke all sessions.");
      setLoggingOutAll(false);
    }
  };

  const handleExportPersonalData = async () => {
    setExportingData(true);
    try {
      const payload = await apiClient.exportPersonalData();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `oryven-export-${user?.username ?? "personal"}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      notify("Personal data export downloaded.", "success");
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      notify(err instanceof Error ? err.message : "Failed to export personal data.", "error");
    } finally {
      setExportingData(false);
    }
  };

  const loadAdminRegistration = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [reg, invList] = await Promise.all([
        apiClient.getAdminRegistrationSettings(),
        apiClient.listRegistrationInvites(),
      ]);
      setRegistrationMode(reg.registrationMode);
      setInvites(invList.items);
    } catch {
      // Optional diagnostics in mock/dev tests
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin && activeTab === "system") {
      void loadAdminRegistration();
    }
  }, [isAdmin, activeTab, loadAdminRegistration]);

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

  const tabs = [
    { value: "account" as const, label: "Account", icon: <User className="h-3.5 w-3.5" /> },
    {
      value: "sessions" as const,
      label: "Security & Sessions",
      icon: <Shield className="h-3.5 w-3.5" />,
    },
    ...(isAdmin
      ? [
          {
            value: "system" as const,
            label: "Instance & System",
            icon: <Server className="h-3.5 w-3.5" />,
          },
        ]
      : []),
  ];

  const dbStatus = readiness?.checks.database.status ?? "down";

  return (
    <div className="mx-auto max-w-4xl space-y-7">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-[#f4f4f6] sm:text-3xl">
          Settings
        </h1>
        <p className="text-sm text-[#9c9caa]">
          Manage your account identity, active sessions, and preferences.
        </p>
      </header>

      <Tabs ariaLabel="Settings sections" items={tabs} value={activeTab} onChange={setActiveTab} />

      {/* Account Tab */}
      {activeTab === "account" && (
        <Card>
          <CardHeader>
            <CardTitle>Profile & Username</CardTitle>
            <CardDescription>
              Update your unique Oryven username, display name, or avatar URL.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-5">
              <UsernameField
                id="settings-username"
                value={username}
                currentUsername={user?.username}
                onChange={(next) => {
                  setUsername(next);
                  setProfileSaved(false);
                }}
                onValidityChange={setUsernameValid}
                disabled={savingProfile}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-display-name"
                    className="block text-xs font-medium text-[#d4d4dc]"
                  >
                    Display name
                  </label>
                  <Input
                    id="profile-display-name"
                    type="text"
                    maxLength={128}
                    value={displayName}
                    onChange={(e) => {
                      setDisplayName(e.target.value);
                      setProfileSaved(false);
                    }}
                    placeholder="How your name appears in Oryven"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-avatar-url"
                    className="block text-xs font-medium text-[#d4d4dc]"
                  >
                    Avatar URL
                  </label>
                  <Input
                    id="profile-avatar-url"
                    type="url"
                    maxLength={2048}
                    value={avatarUrl}
                    onChange={(e) => {
                      setAvatarUrl(e.target.value);
                      setProfileSaved(false);
                    }}
                    placeholder="https://…"
                  />
                </div>
              </div>

              {profileError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-[#d96b6b]/30 bg-[#d96b6b]/10 p-3 text-xs text-[#f7d4d4]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#eba1a1]" />
                  <span>{profileError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={savingProfile || !usernameValid}>
                  {savingProfile ? "Saving…" : "Save profile"}
                </Button>
                {profileSaved && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8ad8d0]">
                    <Check className="h-3.5 w-3.5" />
                    Saved
                  </span>
                )}
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {activeTab === "account" && (
        <Card>
          <CardHeader>
            <CardTitle>Portable Data Export</CardTitle>
            <CardDescription>
              Download your personal library, watch history, collections, and goals as a portable
              JSON file (separated from shared catalog metadata).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="secondary"
              disabled={exportingData}
              onClick={() => void handleExportPersonalData()}
            >
              <Download className="h-4 w-4" />
              {exportingData ? "Preparing export…" : "Export personal data (JSON)"}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Sessions Tab */}
      {activeTab === "sessions" && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>Active sessions</CardTitle>
                <CardDescription className="mt-1">
                  Every device signed into your Oryven account. Revoking the current session signs
                  you out immediately.
                </CardDescription>
              </div>
              <Button
                variant="secondary"
                size="sm"
                disabled={loggingOutAll || sessions.length === 0}
                onClick={() => void handleLogoutAll()}
              >
                <LogOut className="h-3.5 w-3.5" />
                {loggingOutAll ? "Signing out…" : "Revoke all sessions"}
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-3">
            {sessionsError && (
              <div
                role="alert"
                className="rounded-xl border border-[#d96b6b]/30 bg-[#d96b6b]/10 p-3 text-xs text-[#f7d4d4]"
              >
                {sessionsError}
              </div>
            )}

            {loadingSessions ? (
              <div className="space-y-2.5">
                <Skeleton className="h-16 w-full rounded-xl" />
                <Skeleton className="h-16 w-full rounded-xl" />
              </div>
            ) : sessions.length === 0 ? (
              <p className="text-sm text-[#9c9caa]">No active sessions found.</p>
            ) : (
              <ul className="space-y-2.5">
                {sessions.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#0c0c12] p-4 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Laptop className="h-4 w-4 text-[#9c9caa]" />
                        <span className="text-sm font-medium text-[#f4f4f6]">
                          {item.userAgent || "Unknown browser / client"}
                        </span>
                        {item.isCurrent && <Badge variant="success">Current session</Badge>}
                      </div>
                      <div className="text-xs text-[#9c9caa]">
                        {item.ipAddress ? `IP ${item.ipAddress} · ` : ""}
                        Last active {new Date(item.lastSeenAt).toLocaleString()} · Expires{" "}
                        {new Date(item.expiresAt).toLocaleDateString()}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={revokingId === item.id}
                      onClick={() => void handleRevokeSession(item.id)}
                      className="text-[#eba1a1] hover:bg-[#d96b6b]/15 hover:text-white"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {revokingId === item.id ? "Revoking…" : "Revoke"}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {/* Admin-Only Instance / System Diagnostics Tab */}
      {isAdmin && activeTab === "system" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#f4f4f6]">Instance Diagnostics</h2>
              <p className="text-xs text-[#9c9caa]">
                Visible only to instance administrators. Technical status and module readiness.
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
              className="rounded-xl border border-[#d96b6b]/30 bg-[#d96b6b]/10 p-3.5 text-xs text-[#f7d4d4]"
            >
              {systemError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-[#9c9caa]">
                    API Server
                  </span>
                  <Activity className="h-4 w-4 text-[#9c9caa]" />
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
                  <span className="text-[11px] font-medium uppercase tracking-wider text-[#9c9caa]">
                    PostgreSQL
                  </span>
                  <Database className="h-4 w-4 text-[#9c9caa]" />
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
                  <span className="text-[11px] font-medium uppercase tracking-wider text-[#9c9caa]">
                    Plugin SDK
                  </span>
                  <Puzzle className="h-4 w-4 text-[#9c9caa]" />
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

          {isAdmin && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-[#9c9caa]" />
                  <CardTitle>Registration Policy &amp; Invites</CardTitle>
                </div>
                <CardDescription>
                  Control how new users can register on this Oryven instance (PD-029).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <div className="text-xs font-medium text-[#f4f4f6]">Registration Mode</div>
                    <p className="text-xs text-[#9c9caa]">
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
                  className="flex flex-col gap-2 border-t border-white/[0.06] pt-4 sm:flex-row"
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
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[#8c7ae6]/35 bg-[#8c7ae6]/10 p-3 text-xs text-[#f4f4f6]">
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
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#0c0c12] px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[#f4f4f6]">
                            {inv.label ?? "Unnamed invite"}
                          </div>
                          <div className="text-[#9c9caa]">
                            Uses: {inv.useCount}/{inv.maxUses}
                            {inv.revokedAt ? " · Revoked" : ""}
                          </div>
                        </div>
                        {!inv.revokedAt && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void handleRevokeInvite(inv.id)}
                            className="text-[#eba1a1] hover:bg-[#d96b6b]/15 hover:text-white"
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
          )}

          {systemInfo && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-[#9c9caa]" />
                  <CardTitle>Modules & Instance Policy</CardTitle>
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
                      className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#0c0c12] px-3.5 py-2.5"
                    >
                      <div>
                        <div className="text-xs font-medium capitalize text-[#f4f4f6]">
                          {mod.name}
                        </div>
                        <div className="text-[11px] text-[#6b6b7a]">{mod.milestone}</div>
                      </div>
                      <Badge variant={mod.status === "implemented" ? "success" : "neutral"}>
                        {mod.status}
                      </Badge>
                    </div>
                  ))}
                </div>

                <div className="grid gap-2 border-t border-white/[0.06] pt-4 text-xs text-[#9c9caa] sm:grid-cols-2">
                  <div className="flex items-center justify-between rounded-lg bg-[#0c0c12] px-3 py-2">
                    <span>Public registration</span>
                    <span className="font-medium text-[#f4f4f6]">
                      {systemInfo.publicRegistrationEnabled ? "Enabled" : "Disabled"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-[#0c0c12] px-3 py-2">
                    <span>Anonymous telemetry</span>
                    <span className="font-medium text-[#f4f4f6]">
                      {systemInfo.telemetryEnabled ? "Enabled (opt-out)" : "Disabled"}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
