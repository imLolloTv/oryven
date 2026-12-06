import { OryvenApiError } from "@oryven/api-client";
import type { SessionInfo } from "@oryven/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@oryven/ui";
import { Check, Laptop, LogOut, Shield, Trash2, User } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext.tsx";
import { apiClient } from "../lib/api.ts";

export function SettingsPage() {
  const { user, setUserProfile, markSessionExpired, logoutAll } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl ?? "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [loggingOutAll, setLoggingOutAll] = useState(false);

  useEffect(() => {
    setDisplayName(user?.displayName ?? "");
    setAvatarUrl(user?.avatarUrl ?? "");
  }, [user?.displayName, user?.avatarUrl]);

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
      setSessionsError(err instanceof Error ? err.message : "Failed to load active sessions");
    } finally {
      setLoadingSessions(false);
    }
  }, [markSessionExpired]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const handleSaveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setSavingProfile(true);
    setProfileSaved(false);
    setProfileError(null);
    try {
      const updated = await apiClient.updateMyProfile({
        displayName: displayName.trim() ? displayName.trim() : null,
        avatarUrl: avatarUrl.trim() ? avatarUrl.trim() : null,
      });
      setUserProfile(updated);
      setProfileSaved(true);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setProfileError(err instanceof Error ? err.message : "Unable to update profile");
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
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setSessionsError(err instanceof Error ? err.message : "Failed to revoke session");
    } finally {
      setRevokingId(null);
    }
  };

  const handleLogoutAll = async () => {
    setLoggingOutAll(true);
    try {
      await logoutAll();
    } catch (err) {
      setSessionsError(err instanceof Error ? err.message : "Failed to revoke all sessions");
      setLoggingOutAll(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <Badge variant="violet">Account & Security</Badge>
        <h1 className="text-3xl font-semibold tracking-tight text-white">Settings</h1>
        <p className="text-sm text-zinc-400">
          Manage your profile identity and inspect or revoke active OIDC sessions.
        </p>
      </div>

      {/* Profile Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <User className="h-5 w-5 text-violet-400" />
              <CardTitle>Profile</CardTitle>
            </div>
            {user && (
              <Badge variant={user.role === "ADMIN" ? "violet" : "neutral"}>{user.role}</Badge>
            )}
          </div>
          <CardDescription>
            Signed in as <span className="font-medium text-zinc-200">@{user?.username}</span>
            {user?.email ? ` (${user.email})` : ""}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="profile-display-name"
                  className="block text-sm font-medium text-zinc-200"
                >
                  Display name
                </label>
                <input
                  id="profile-display-name"
                  type="text"
                  maxLength={128}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="How your name appears in Oryven"
                  className="w-full rounded-xl border border-white/10 bg-[#09090f] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/40"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-avatar-url"
                  className="block text-sm font-medium text-zinc-200"
                >
                  Avatar URL
                </label>
                <input
                  id="profile-avatar-url"
                  type="url"
                  maxLength={2048}
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder="https://…"
                  className="w-full rounded-xl border border-white/10 bg-[#09090f] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/40"
                />
              </div>
            </div>

            {profileError && (
              <p role="alert" className="text-sm text-rose-300">
                {profileError}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={savingProfile}>
                {savingProfile ? "Saving…" : "Save profile"}
              </Button>
              {profileSaved && (
                <span className="inline-flex items-center gap-1.5 text-sm text-emerald-300">
                  <Check className="h-4 w-4" />
                  Saved
                </span>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Sessions Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <Shield className="h-5 w-5 text-violet-400" />
                <CardTitle>Active sessions</CardTitle>
              </div>
              <CardDescription className="mt-1">
                Every device signed into your Oryven account. Revoking the current session signs you
                out immediately.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={loggingOutAll || sessions.length === 0}
              onClick={() => void handleLogoutAll()}
            >
              <LogOut className="h-4 w-4" />
              {loggingOutAll ? "Signing out…" : "Revoke all sessions"}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {sessionsError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-3 text-sm text-rose-200"
            >
              {sessionsError}
            </div>
          )}

          {loadingSessions ? (
            <p className="text-sm text-zinc-400">Loading active sessions…</p>
          ) : sessions.length === 0 ? (
            <p className="text-sm text-zinc-400">No active sessions found.</p>
          ) : (
            <ul className="space-y-2.5">
              {sessions.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Laptop className="h-4 w-4 text-violet-300" />
                      <span className="text-sm font-medium text-white">
                        {item.userAgent || "Unknown browser / client"}
                      </span>
                      {item.isCurrent && <Badge variant="success">Current session</Badge>}
                    </div>
                    <div className="text-xs text-zinc-400">
                      {item.ipAddress ? `IP ${item.ipAddress} · ` : ""}
                      Last active {new Date(item.lastSeenAt).toLocaleString()} · Expires{" "}
                      {new Date(item.expiresAt).toLocaleDateString()}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={revokingId === item.id}
                    onClick={() => void handleRevokeSession(item.id)}
                  >
                    <Trash2 className="h-4 w-4 text-rose-300" />
                    {revokingId === item.id ? "Revoking…" : "Revoke"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
