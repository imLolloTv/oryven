import { OryvenApiError } from "@oryven/api-client";
import { type SessionInfo, normalizeUsername } from "@oryven/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Skeleton,
  Tabs,
  useToast,
} from "@oryven/ui";
import { AlertCircle, Check, Download, Laptop, LogOut, Shield, Trash2, User } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { UsernameField } from "../components/profile/UsernameField.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { apiClient } from "../lib/api.ts";

type SettingsTab = "account" | "sessions";

export function SettingsPage() {
  const { user, setUserProfile, markSessionExpired, logoutAll } = useAuth();
  const { notify } = useToast();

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
  const [exportingData, setExportingData] = useState(false);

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

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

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

  const tabs = [
    { value: "account" as const, label: "Account", icon: <User className="h-3.5 w-3.5" /> },
    {
      value: "sessions" as const,
      label: "Security & Sessions",
      icon: <Shield className="h-3.5 w-3.5" />,
    },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-7">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-[#f4f4f6] sm:text-3xl">
          Settings
        </h1>
        <p className="text-sm text-[#9c9caa]">
          Manage your account identity, active sessions, and personal data exports.
        </p>
      </header>

      <Tabs ariaLabel="Settings sections" items={tabs} value={activeTab} onChange={setActiveTab} />

      {/* Account Tab */}
      {activeTab === "account" && (
        <Card>
          <CardHeader>
            <CardTitle>Profile &amp; Username</CardTitle>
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
    </div>
  );
}
