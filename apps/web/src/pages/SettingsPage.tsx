import { OryvenApiError } from "@oryven/api-client";
import { normalizeUsername, type SessionInfo } from "@oryven/shared";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  ConfirmDialog,
  cn,
  Input,
  Skeleton,
  useToast,
} from "@oryven/ui";
import {
  AlertCircle,
  Bell,
  Check,
  Copy,
  Download,
  Globe,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  Plus,
  Shield,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  User,
} from "lucide-react";
import * as m from "motion/react-m";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { NotificationChannelsPanel } from "../components/notifications/NotificationChannelsPanel.tsx";
import { UsernameField } from "../components/profile/UsernameField.tsx";
import { AvatarCropDialog } from "../components/settings/AvatarCropDialog.tsx";
import { PrivacySettingsPanel } from "../components/settings/PrivacySettingsPanel.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useSeasonal } from "../contexts/SeasonalContext.tsx";
import { type SupportedLocale, useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";
import { detectSessionDevice } from "../lib/device.ts";

type SettingsTab = "account" | "privacy" | "sessions" | "api-keys" | "notifications";

interface PersonalApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

const API_KEY_SCOPES = [
  "library:read",
  "library:write",
  "activity:read",
  "activity:write",
  "collections:read",
  "collections:write",
] as const;

const REVOKED_KEY_AUTO_HIDE_MS = 24 * 60 * 60 * 1000; // 24 hours

function isArchivedRevokedKey(item: PersonalApiKeyItem): boolean {
  if (!item.revokedAt) return false;
  const revokedMs = new Date(item.revokedAt).getTime();
  return Number.isFinite(revokedMs) && Date.now() - revokedMs >= REVOKED_KEY_AUTO_HIDE_MS;
}

export function SettingsPage() {
  const { user, setUserProfile, markSessionExpired, logoutAll } = useAuth();
  const { instanceEnabled } = useSeasonal();
  const { locale, availableLocales, setLocale, t, formatApiError, formatPlural } = useI18n();
  const { notify } = useToast();
  const [savingSeasonal, setSavingSeasonal] = useState(false);

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTabParam = searchParams.get("tab");
  const validInitialTab: SettingsTab =
    initialTabParam === "privacy" ||
    initialTabParam === "sessions" ||
    initialTabParam === "api-keys" ||
    initialTabParam === "notifications"
      ? initialTabParam
      : "account";
  const [activeTab, setActiveTabState] = useState<SettingsTab>(validInitialTab);

  const setActiveTab = (tab: SettingsTab) => {
    setActiveTabState(tab);
    setSearchParams(tab === "account" ? {} : { tab }, { replace: true });
  };

  // Profile / account form state
  const [username, setUsername] = useState(user?.username ?? "");
  const [usernameValid, setUsernameValid] = useState(true);
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [emailCurrentPassword, setEmailCurrentPassword] = useState("");
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [confirmingEmail, setConfirmingEmail] = useState(false);
  const emailConfirmRef = useRef(false);
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl ?? "");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Password change / set form state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);

  // Sessions state
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [loggingOutAll, setLoggingOutAll] = useState(false);
  const [confirmLogoutAllOpen, setConfirmLogoutAllOpen] = useState(false);
  const [pendingRevokeKey, setPendingRevokeKey] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [exportingData, setExportingData] = useState(false);
  const [restoringData, setRestoringData] = useState(false);
  const [restorePreview, setRestorePreview] = useState<{
    filename: string;
    rawBackup: unknown;
    libraryRestored: number;
    libraryUnmatched: number;
    collectionsRestored: number;
    goalsRestored: number;
  } | null>(null);

  // Personal API Keys state (#14)
  const [apiKeys, setApiKeys] = useState<PersonalApiKeyItem[]>([]);
  const [loadingKeys, setLoadingKeys] = useState(false);
  const [showArchivedRevokedKeys, setShowArchivedRevokedKeys] = useState(false);
  const [newKeyName, setNewKeyName] = useState("");
  const [newKeyScopes, setNewKeyScopes] = useState<string[]>(["library:read", "activity:read"]);
  const [creatingKey, setCreatingKey] = useState(false);
  const [latestCreatedToken, setLatestCreatedToken] = useState<string | null>(null);

  const loadApiKeys = useCallback(async () => {
    setLoadingKeys(true);
    try {
      const res = await fetch("/api/v1/api-keys", { credentials: "include" });
      if (res.status === 401) {
        markSessionExpired();
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { items: PersonalApiKeyItem[] };
        setApiKeys(data.items);
      }
    } finally {
      setLoadingKeys(false);
    }
  }, [markSessionExpired]);

  useEffect(() => {
    if (activeTab === "api-keys") {
      void loadApiKeys();
    }
  }, [activeTab, loadApiKeys]);

  const handleCreateApiKey = async (event: FormEvent) => {
    event.preventDefault();
    if (!newKeyName.trim()) return;
    setCreatingKey(true);
    try {
      const res = await fetch("/api/v1/api-keys", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: newKeyName.trim(),
          scopes: newKeyScopes.length > 0 ? newKeyScopes : ["library:read"],
        }),
      });
      if (!res.ok) {
        notify(t("settings.apiKeyCreateFailed"), "error");
        return;
      }
      const data = (await res.json()) as { token: string };
      setLatestCreatedToken(data.token);
      setNewKeyName("");
      notify(t("settings.apiKeyCreatedToast"), "success");
      await loadApiKeys();
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevokeApiKey = async (keyId: string) => {
    const res = await fetch(`/api/v1/api-keys/${encodeURIComponent(keyId)}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (res.ok) {
      notify(t("settings.apiKeyRevokedToast"), "info");
      await loadApiKeys();
    }
  };

  useEffect(() => {
    const token = searchParams.get("confirmEmailToken");
    const targetEmail = searchParams.get("pendingEmail");
    if (!token || !targetEmail || emailConfirmRef.current) return;
    emailConfirmRef.current = true;
    setConfirmingEmail(true);
    setProfileError(null);
    void apiClient
      .confirmEmailChange({ token, email: targetEmail })
      .then((res) => {
        setPendingEmail(null);
        setEmail(res.email);
        if (user) {
          setUserProfile({ ...user, email: res.email });
        }
        notify(t("settings.emailConfirmedToast", { email: res.email }), "success");
      })
      .catch((err) => {
        const message = formatApiError(err, t("settings.emailConfirmFailed"));
        setProfileError(message);
        notify(message, "error");
      })
      .finally(() => {
        setConfirmingEmail(false);
        setSearchParams({}, { replace: true });
      });
  }, [searchParams, setSearchParams, user, setUserProfile, notify, t, formatApiError]);

  useEffect(() => {
    setUsername(user?.username ?? "");
    setDisplayName(user?.displayName ?? "");
    setEmail(user?.email ?? "");
    setAvatarUrl(user?.avatarUrl ?? "");
  }, [user?.username, user?.displayName, user?.email, user?.avatarUrl]);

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
      setSessionsError(err instanceof Error ? err.message : t("settings.sessionsLoadFailed"));
    } finally {
      setLoadingSessions(false);
    }
  }, [markSessionExpired, t]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const isEmailChanged =
    email.trim().toLowerCase() !== (user?.email ?? "").trim().toLowerCase() &&
    email.trim().length > 0;
  const isUploadedAvatar = avatarUrl.startsWith("/api/v1/users/");

  const handleSaveProfile = async (event: FormEvent) => {
    event.preventDefault();
    if (!usernameValid) return;

    setSavingProfile(true);
    setProfileSaved(false);
    setProfileError(null);
    try {
      const normalized = normalizeUsername(username);
      const trimmedEmail = email.trim().toLowerCase();
      const updated = await apiClient.updateMyProfile({
        ...(normalized !== user?.username ? { username: normalized } : {}),
        displayName: displayName.trim() ? displayName.trim() : null,
        email: trimmedEmail ? trimmedEmail : null,
        ...(isEmailChanged && emailCurrentPassword
          ? { currentPassword: emailCurrentPassword }
          : {}),
        ...(isUploadedAvatar ? {} : { avatarUrl: avatarUrl.trim() ? avatarUrl.trim() : null }),
      });
      setUserProfile(updated);
      setProfileSaved(true);
      setEmailCurrentPassword("");
      if (updated.pendingEmail) {
        setPendingEmail(updated.pendingEmail);
        setEmail(updated.email ?? "");
        notify(t("settings.emailPendingToast", { email: updated.pendingEmail }), "info");
      } else {
        setPendingEmail(null);
        notify(t("settings.profileSavedToast"), "success");
      }
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401 && !isEmailChanged) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : t("settings.profileUpdateFailed");
      setProfileError(message);
      notify(message, "error");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordError(null);
    setPasswordSaved(false);

    if (newPassword.length < 10) {
      setPasswordError(t("settings.passwordTooShortError"));
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError(t("settings.passwordMismatchError"));
      return;
    }

    setSavingPassword(true);
    try {
      await apiClient.changeMyPassword({
        ...(user?.hasPassword !== false ? { currentPassword } : {}),
        newPassword,
        revokeOtherSessions,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setRevokeOtherSessions(false);
      setPasswordSaved(true);
      if (user) {
        setUserProfile({ ...user, hasPassword: true });
      }
      notify(t("settings.passwordUpdatedToast"), "success");
      if (revokeOtherSessions) {
        void loadSessions();
      }
    } catch (err) {
      const message = formatApiError(err, t("settings.passwordUpdateFailed"));
      setPasswordError(message);
      notify(message, "error");
    } finally {
      setSavingPassword(false);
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
      notify(t("settings.sessionRevokedToast"), "info");
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setSessionsError(err instanceof Error ? err.message : t("settings.sessionRevokeFailed"));
    } finally {
      setRevokingId(null);
    }
  };

  const handleLogoutAll = async () => {
    setLoggingOutAll(true);
    try {
      await logoutAll();
    } catch (err) {
      setSessionsError(err instanceof Error ? err.message : t("settings.sessionsRevokeAllFailed"));
      setLoggingOutAll(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    setDeleteAccountError(null);
    try {
      const response = await fetch("/api/v1/users/me", {
        method: "DELETE",
        credentials: "include",
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setDeleteAccountError(body?.error?.message ?? t("settings.deleteAccountFailed"));
        return;
      }
      window.location.assign("/login");
    } catch {
      setDeleteAccountError(t("settings.deleteAccountFailed"));
    } finally {
      setDeletingAccount(false);
      setDeleteAccountOpen(false);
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
      notify(t("settings.exportDownloadedToast"), "success");
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      notify(err instanceof Error ? err.message : t("settings.exportFailed"), "error");
    } finally {
      setExportingData(false);
    }
  };

  const handleSelectBackupFile = async (file: File | null) => {
    if (!file) return;
    setRestoringData(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const res = await fetch("/api/v1/export/restore", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dryRun: true, backup: parsed }),
      });
      if (!res.ok) throw new Error(t("settings.backupInvalidFile"));
      const summary = (await res.json()) as {
        libraryRestored: number;
        libraryUnmatched: number;
        collectionsRestored: number;
        goalsRestored: number;
      };
      setRestorePreview({
        filename: file.name,
        rawBackup: parsed,
        ...summary,
      });
    } catch (err) {
      setRestorePreview(null);
      notify(err instanceof Error ? err.message : t("settings.backupInspectFailed"), "error");
    } finally {
      setRestoringData(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview) return;
    setRestoringData(true);
    try {
      const res = await fetch("/api/v1/export/restore", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dryRun: false, backup: restorePreview.rawBackup }),
      });
      if (!res.ok) throw new Error(t("settings.backupRestoreFailed"));
      const summary = (await res.json()) as {
        libraryRestored: number;
        collectionsRestored: number;
        goalsRestored: number;
      };
      notify(
        t("settings.backupRestoredToast", {
          library: summary.libraryRestored,
          collections: summary.collectionsRestored,
          goals: summary.goalsRestored,
        }),
        "success",
      );
      setRestorePreview(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : t("settings.backupRestoreFailed"), "error");
    } finally {
      setRestoringData(false);
    }
  };

  const tabs = [
    {
      value: "account" as const,
      label: t("settings.tabAccount"),
      icon: <User className="h-3.5 w-3.5" />,
    },
    {
      value: "privacy" as const,
      label: t("settings.tabPrivacy"),
      icon: <Lock className="h-3.5 w-3.5" />,
    },
    {
      value: "sessions" as const,
      label: t("settings.tabSessions"),
      icon: <Shield className="h-3.5 w-3.5" />,
    },
    {
      value: "api-keys" as const,
      label: t("settings.tabApiKeys"),
      icon: <KeyRound className="h-3.5 w-3.5" />,
    },
    {
      value: "notifications" as const,
      label: t("settings.tabNotifications"),
      icon: <Bell className="h-3.5 w-3.5" />,
    },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-7">
      <header className="space-y-1 border-b border-ink/[0.09] pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          {t("settings.title")}
        </h1>
        <p className="text-sm text-ink-secondary">{t("settings.subtitle")}</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[230px_1fr] lg:items-start lg:gap-8">
        {/* Responsive Settings Navigation: horizontal scroll on mobile, sticky vertical rail on desktop */}
        <div
          role="tablist"
          aria-label={t("settings.title")}
          className="shelf-scroll flex flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-ink/[0.09] bg-canvas-subtle p-1.5 lg:sticky lg:top-20 lg:flex-col lg:items-stretch lg:overflow-visible"
        >
          {tabs.map((tab) => {
            const active = tab.value === activeTab;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.value)}
                className={cn(
                  "relative inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium whitespace-nowrap transition-[background-color,color,transform] duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:w-full lg:text-[13px]",
                  active
                    ? "text-accent-hover"
                    : "text-ink-secondary hover:bg-ink/[0.05] hover:text-ink",
                )}
              >
                {active && (
                  <m.span
                    layoutId="settings-tab-active"
                    transition={{ type: "spring", stiffness: 520, damping: 38, mass: 0.75 }}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-lg bg-accent/16 ring-1 ring-inset ring-accent/35"
                  />
                )}
                <span
                  className={cn(
                    "relative z-10 shrink-0",
                    active ? "text-accent-hover" : "text-ink-muted",
                  )}
                >
                  {tab.icon}
                </span>
                <span className="relative z-10 truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="min-w-0 space-y-6">
          {/* Account Tab */}
          {activeTab === "account" && (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>{t("settings.profileCardTitle")}</CardTitle>
                    <CardDescription>{t("settings.profileCardDesc")}</CardDescription>
                  </div>
                  {user && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="accent">{user.role}</Badge>
                      {user.createdAt && (
                        <Badge variant="neutral">
                          {t("settings.memberSince", {
                            date: new Date(user.createdAt).toLocaleDateString(locale, {
                              year: "numeric",
                              month: "short",
                            }),
                          })}
                        </Badge>
                      )}
                    </div>
                  )}
                </div>
              </CardHeader>

              <CardContent>
                <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-6">
                  {/* Profile Picture & Identity Summary */}
                  <div className="space-y-3 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-4">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-4">
                        <Avatar
                          src={avatarUrl || undefined}
                          name={displayName || user?.username || "User"}
                          size="xl"
                        />
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-sm font-semibold text-ink">
                            {t("settings.avatarSectionTitle")}
                          </div>
                          <p className="text-xs text-ink-muted">
                            {t("settings.avatarSectionHint")}
                          </p>
                        </div>
                      </div>
                      <input
                        ref={avatarFileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="sr-only"
                        disabled={uploadingAvatar}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (!file) return;
                          setPendingAvatarFile(file);
                        }}
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={uploadingAvatar}
                          onClick={() => avatarFileInputRef.current?.click()}
                        >
                          {uploadingAvatar ? t("common.saving") : t("settings.avatarUploadBtn")}
                        </Button>
                        {avatarUrl && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={uploadingAvatar}
                            onClick={async () => {
                              setUploadingAvatar(true);
                              try {
                                await fetch("/api/v1/users/me/avatar", {
                                  method: "DELETE",
                                  credentials: "include",
                                });
                                setAvatarUrl("");
                                if (user) {
                                  setUserProfile({ ...user, avatarUrl: null });
                                }
                                notify(t("settings.avatarRemovedToast"), "info");
                              } finally {
                                setUploadingAvatar(false);
                              }
                            }}
                          >
                            {t("common.remove")}
                          </Button>
                        )}
                      </div>
                    </div>

                    {!isUploadedAvatar && (
                      <div className="space-y-1.5 border-t border-ink/[0.08] pt-3">
                        <label
                          htmlFor="profile-avatar-url"
                          className="block text-xs font-medium text-ink-subtle"
                        >
                          {t("settings.avatarUrlLabel")}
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
                    )}

                    <AvatarCropDialog
                      open={pendingAvatarFile !== null}
                      file={pendingAvatarFile}
                      uploading={uploadingAvatar}
                      onClose={() => setPendingAvatarFile(null)}
                      onConfirm={async (croppedBlob) => {
                        setUploadingAvatar(true);
                        try {
                          const fd = new FormData();
                          const ext = croppedBlob.type === "image/png" ? "png" : "webp";
                          fd.append("file", croppedBlob, `avatar.${ext}`);
                          const res = await fetch("/api/v1/users/me/avatar", {
                            method: "POST",
                            credentials: "include",
                            body: fd,
                          });
                          if (!res.ok) {
                            const errBody = (await res.json().catch(() => null)) as {
                              error?: { message?: string };
                            } | null;
                            throw new Error(
                              errBody?.error?.message ?? t("settings.avatarUploadFailed"),
                            );
                          }
                          const data = (await res.json()) as { avatarUrl: string };
                          setAvatarUrl(data.avatarUrl);
                          if (user) {
                            setUserProfile({ ...user, avatarUrl: data.avatarUrl });
                          }
                          setPendingAvatarFile(null);
                          notify(t("settings.avatarUpdatedToast"), "success");
                        } catch (err) {
                          notify(
                            err instanceof Error ? err.message : t("settings.avatarUploadFailed"),
                            "error",
                          );
                        } finally {
                          setUploadingAvatar(false);
                        }
                      }}
                    />
                  </div>

                  {/* Public Identity Section */}
                  <div className="space-y-4">
                    <h3 className="text-xs font-semibold tracking-wider text-ink-muted uppercase">
                      {t("settings.identitySectionTitle")}
                    </h3>
                    <div className="grid items-start gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="profile-display-name"
                          className="block text-xs font-medium text-ink-subtle"
                        >
                          {t("settings.displayNameLabel")}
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
                          placeholder={t("onboarding.displayNamePlaceholder")}
                        />
                      </div>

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
                    </div>
                  </div>

                  {/* Email & Recovery Section */}
                  <div className="space-y-3 border-t border-ink/[0.08] pt-5">
                    <h3 className="text-xs font-semibold tracking-wider text-ink-muted uppercase">
                      {t("settings.contactSectionTitle")}
                    </h3>
                    <div className="max-w-lg space-y-1.5">
                      <label
                        htmlFor="profile-email"
                        className="block text-xs font-medium text-ink-subtle"
                      >
                        {t("settings.emailLabel")}
                      </label>
                      <Input
                        id="profile-email"
                        type="email"
                        autoComplete="email"
                        maxLength={320}
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          setProfileSaved(false);
                        }}
                        placeholder={t("settings.emailPlaceholder")}
                      />
                      <p className="text-[11px] text-ink-muted">{t("settings.emailHint")}</p>
                      {isEmailChanged && user?.hasPassword !== false && (
                        <div className="mt-2 space-y-1.5">
                          <label
                            htmlFor="profile-email-current-password"
                            className="block text-xs font-medium text-ink-subtle"
                          >
                            {t("settings.emailCurrentPasswordLabel")}
                          </label>
                          <Input
                            id="profile-email-current-password"
                            type="password"
                            autoComplete="current-password"
                            required
                            value={emailCurrentPassword}
                            onChange={(e) => setEmailCurrentPassword(e.target.value)}
                            placeholder={t("settings.emailCurrentPasswordPlaceholder")}
                          />
                        </div>
                      )}
                      {confirmingEmail && (
                        <p className="text-xs font-medium text-accent">
                          {t("settings.emailConfirmingNotice")}
                        </p>
                      )}
                      {pendingEmail && (
                        <div
                          role="status"
                          className="mt-2 rounded-xl border border-accent/35 bg-accent/10 p-3 text-xs text-ink"
                        >
                          {t("settings.emailPendingBanner", { email: pendingEmail })}
                        </div>
                      )}
                    </div>
                  </div>

                  {profileError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-state-crimson/35 bg-state-crimson/10 p-3 text-xs text-state-crimson-pale"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-state-crimson-soft" />
                      <span>{profileError}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/[0.08] pt-4">
                    <div>
                      {profileSaved && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-state-emerald">
                          <Check className="h-3.5 w-3.5" />
                          {t("settings.saved")}
                        </span>
                      )}
                    </div>
                    <Button type="submit" disabled={savingProfile || !usernameValid}>
                      {savingProfile ? t("common.saving") : t("settings.saveProfile")}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {activeTab === "account" && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-accent" />
                  {t("settings.passwordCardTitle")}
                </CardTitle>
                <CardDescription>{t("settings.passwordCardDesc")}</CardDescription>
              </CardHeader>

              <CardContent>
                <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-4">
                  {user?.hasPassword === false ? (
                    <div
                      role="note"
                      className="rounded-xl border border-ink/[0.1] bg-canvas-subtle px-3.5 py-3 text-xs leading-relaxed text-ink-secondary"
                    >
                      {t("settings.passwordNotSetNotice")}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="settings-current-password"
                        className="block text-xs font-medium text-ink-subtle"
                      >
                        {t("settings.currentPasswordLabel")}
                      </label>
                      <Input
                        id="settings-current-password"
                        type="password"
                        autoComplete="current-password"
                        required
                        value={currentPassword}
                        onChange={(e) => {
                          setCurrentPassword(e.target.value);
                          setPasswordSaved(false);
                        }}
                        placeholder={t("settings.currentPasswordPlaceholder")}
                      />
                    </div>
                  )}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="settings-new-password"
                        className="block text-xs font-medium text-ink-subtle"
                      >
                        {t("settings.newPasswordLabel")}
                      </label>
                      <Input
                        id="settings-new-password"
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={10}
                        value={newPassword}
                        onChange={(e) => {
                          setNewPassword(e.target.value);
                          setPasswordSaved(false);
                        }}
                        placeholder={t("settings.newPasswordPlaceholder")}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="settings-confirm-password"
                        className="block text-xs font-medium text-ink-subtle"
                      >
                        {t("settings.confirmNewPasswordLabel")}
                      </label>
                      <Input
                        id="settings-confirm-password"
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={10}
                        value={confirmNewPassword}
                        onChange={(e) => {
                          setConfirmNewPassword(e.target.value);
                          setPasswordSaved(false);
                        }}
                        placeholder={t("settings.confirmNewPasswordPlaceholder")}
                      />
                    </div>
                  </div>

                  <label
                    htmlFor="settings-revoke-other-sessions"
                    className="flex cursor-pointer items-center gap-2.5 text-xs text-ink-secondary"
                  >
                    <Checkbox
                      id="settings-revoke-other-sessions"
                      checked={revokeOtherSessions}
                      onChange={(e) => setRevokeOtherSessions(e.target.checked)}
                    />
                    <span>{t("settings.revokeOtherSessionsLabel")}</span>
                  </label>

                  {passwordError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-state-crimson/35 bg-state-crimson/10 p-3 text-xs text-state-crimson-pale"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-state-crimson-soft" />
                      <span>{passwordError}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <Button type="submit" disabled={savingPassword}>
                      {savingPassword
                        ? t("settings.updatingPassword")
                        : user?.hasPassword !== false
                          ? t("settings.changePasswordBtn")
                          : t("settings.setPasswordBtn")}
                    </Button>
                    {passwordSaved && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-state-emerald">
                        <Check className="h-3.5 w-3.5" />
                        {t("settings.saved")}
                      </span>
                    )}
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {activeTab === "account" && (
            <Card className="border-state-crimson/30">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-state-crimson-pale">
                  <Trash2 className="h-4 w-4" />
                  {t("settings.deleteAccountTitle")}
                </CardTitle>
                <CardDescription>{t("settings.deleteAccountDesc")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {deleteAccountError && (
                  <p role="alert" className="text-sm text-state-crimson-pale">
                    {deleteAccountError}
                  </p>
                )}
                <Button type="button" variant="danger" onClick={() => setDeleteAccountOpen(true)}>
                  {t("settings.deleteAccountBtn")}
                </Button>
              </CardContent>
            </Card>
          )}

          {activeTab === "account" && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-accent" />
                  {t("settings.languageTitle")}
                </CardTitle>
                <CardDescription>{t("settings.languageDesc")}</CardDescription>
              </CardHeader>
              <CardContent>
                <fieldset className="flex flex-wrap gap-2 border-0 p-0">
                  <legend className="sr-only">{t("settings.languageLabel")}</legend>
                  {availableLocales.map((entry) => {
                    const selected = locale === entry.code;
                    return (
                      <Button
                        key={entry.code}
                        type="button"
                        aria-pressed={selected}
                        variant={selected ? "primary" : "secondary"}
                        size="sm"
                        onClick={() => {
                          const nextLocale = entry.code as SupportedLocale;
                          setLocale(nextLocale);
                          notify(
                            t("settings.languageUpdated", { language: entry.label }),
                            "success",
                          );
                          void apiClient
                            .updateMyProfile({ locale: nextLocale })
                            .then((updated) => setUserProfile(updated))
                            .catch(() => undefined);
                        }}
                      >
                        {entry.label} ({entry.code.toUpperCase()})
                      </Button>
                    );
                  })}
                </fieldset>
              </CardContent>
            </Card>
          )}

          {activeTab === "account" && instanceEnabled && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-accent" />
                  {t("settings.seasonalTitle")}
                </CardTitle>
                <CardDescription>{t("settings.seasonalDesc")}</CardDescription>
              </CardHeader>
              <CardContent>
                <label
                  htmlFor="settings-seasonal-decorations"
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-4 py-3 text-sm"
                >
                  <span className="font-medium text-ink">{t("settings.seasonalToggleLabel")}</span>
                  <Checkbox
                    id="settings-seasonal-decorations"
                    checked={user?.seasonalDecorationsEnabled !== false}
                    disabled={savingSeasonal}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setSavingSeasonal(true);
                      void apiClient
                        .updateMyProfile({ seasonalDecorationsEnabled: next })
                        .then((updated) => {
                          setUserProfile(updated);
                          notify(
                            next
                              ? t("settings.seasonalEnabledToast")
                              : t("settings.seasonalDisabledToast"),
                            "success",
                          );
                        })
                        .catch(() => {
                          notify(t("settings.seasonalFailedToast"), "error");
                        })
                        .finally(() => {
                          setSavingSeasonal(false);
                        });
                    }}
                  />
                </label>
              </CardContent>
            </Card>
          )}

          {activeTab === "account" && (
            <Card>
              <CardHeader>
                <CardTitle>{t("settings.exportTitle")}</CardTitle>
                <CardDescription>{t("settings.exportDesc")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant="secondary"
                    disabled={exportingData}
                    onClick={() => void handleExportPersonalData()}
                  >
                    <Download className="h-4 w-4" />
                    {exportingData ? t("settings.exporting") : t("settings.exportBtn")}
                  </Button>
                  <label className="inline-flex min-h-11 sm:min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-ink/[0.12] bg-surface-elevated px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-hover focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-canvas">
                    <input
                      type="file"
                      accept="application/json,.json"
                      className="sr-only"
                      disabled={restoringData}
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        void handleSelectBackupFile(file);
                        e.target.value = "";
                      }}
                    />
                    <span>
                      {restoringData ? t("settings.inspectingBackup") : t("settings.restoreBtn")}
                    </span>
                  </label>
                </div>

                {restorePreview && (
                  <div className="space-y-2.5 rounded-xl border border-accent/35 bg-accent/10 p-3.5 text-xs">
                    <div className="font-medium text-ink">
                      {t("settings.readyToRestore")}{" "}
                      <span className="font-mono">{restorePreview.filename}</span>
                    </div>
                    <div className="text-ink-secondary">
                      {restorePreview.libraryRestored} {t("nav.library")} ·{" "}
                      {restorePreview.collectionsRestored} {t("nav.collections")} ·{" "}
                      {restorePreview.goalsRestored} {t("statistics.goalsTitle")}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        disabled={restoringData}
                        onClick={() => void handleConfirmRestore()}
                      >
                        {restoringData ? t("settings.restoring") : t("settings.confirmRestore")}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setRestorePreview(null)}>
                        {t("common.cancel")}
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Sessions Tab */}
          {activeTab === "sessions" && (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle>{t("settings.sessionsTitle")}</CardTitle>
                    <CardDescription className="mt-1">{t("settings.sessionsDesc")}</CardDescription>
                  </div>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={loggingOutAll || sessions.length === 0}
                    onClick={() => setConfirmLogoutAllOpen(true)}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    {loggingOutAll ? t("settings.signingOut") : t("settings.revokeAllSessions")}
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-3">
                {sessionsError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-state-crimson/35 bg-state-crimson/10 p-3 text-xs text-state-crimson-pale"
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
                  <p className="text-sm text-ink-secondary">{t("settings.noSessions")}</p>
                ) : (
                  <ul className="space-y-2.5">
                    {sessions.map((item) => {
                      const device = detectSessionDevice(item.userAgent);
                      const DeviceIcon =
                        device.type === "mobile"
                          ? Smartphone
                          : device.type === "tablet"
                            ? Tablet
                            : device.type === "desktop"
                              ? Laptop
                              : Globe;
                      return (
                        <li
                          key={item.id}
                          className="flex flex-col justify-between gap-3 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-4 sm:flex-row sm:items-center"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <DeviceIcon
                                aria-hidden="true"
                                className="h-4 w-4 shrink-0 text-ink-secondary"
                              />
                              <span
                                className="text-sm font-medium text-ink"
                                title={item.userAgent ?? undefined}
                              >
                                {device.label}
                              </span>
                              {item.isCurrent && (
                                <Badge variant="success">{t("settings.currentSession")}</Badge>
                              )}
                            </div>
                            <div className="text-xs text-ink-secondary tabular-nums">
                              {item.ipAddress ? `IP ${item.ipAddress} · ` : ""}
                              {t("settings.sessionLastActiveExpires", {
                                lastSeen: new Date(item.lastSeenAt).toLocaleString(locale),
                                expires: new Date(item.expiresAt).toLocaleDateString(locale),
                              })}
                            </div>
                            {item.userAgent && device.label !== item.userAgent && (
                              <div className="truncate text-[11px] text-ink-muted">
                                {item.userAgent}
                              </div>
                            )}
                          </div>
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={revokingId === item.id}
                            onClick={() => void handleRevokeSession(item.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {revokingId === item.id ? t("settings.revoking") : t("settings.revoke")}
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          )}

          {/* Personal API Keys & Connected Apps Tab (#14) */}
          {activeTab === "api-keys" && (
            <div className="space-y-5">
              <Card>
                <CardHeader>
                  <CardTitle>{t("settings.apiKeysTitle")}</CardTitle>
                  <CardDescription>{t("settings.apiKeysDesc")}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  <form onSubmit={(e) => void handleCreateApiKey(e)} className="space-y-4">
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Input
                        value={newKeyName}
                        onChange={(e) => setNewKeyName(e.target.value)}
                        placeholder={t("settings.apiKeyPlaceholder")}
                        aria-label={t("settings.apiKeysTitle")}
                        maxLength={128}
                        required
                      />
                      <Button type="submit" disabled={creatingKey || !newKeyName.trim()}>
                        <Plus className="h-4 w-4" />
                        {creatingKey ? t("settings.creatingKey") : t("settings.createApiKey")}
                      </Button>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {API_KEY_SCOPES.map((scope) => {
                        const checked = newKeyScopes.includes(scope);
                        return (
                          <label
                            key={scope}
                            htmlFor={`api-key-scope-${scope}`}
                            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-ink/[0.09] bg-canvas-subtle px-2.5 py-1.5 text-xs text-ink-subtle"
                          >
                            <Checkbox
                              id={`api-key-scope-${scope}`}
                              size="sm"
                              checked={checked}
                              onChange={() =>
                                setNewKeyScopes((prev) =>
                                  checked ? prev.filter((s) => s !== scope) : [...prev, scope],
                                )
                              }
                            />
                            <code>{scope}</code>
                          </label>
                        );
                      })}
                    </div>
                  </form>

                  {latestCreatedToken && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-ink/40 bg-ink/12 p-3 text-xs text-ink">
                      <code className="truncate">{latestCreatedToken}</code>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          void navigator.clipboard.writeText(latestCreatedToken);
                          notify(t("settings.apiKeyCopiedToast"), "success");
                        }}
                      >
                        <Copy className="h-3.5 w-3.5" />
                        {t("common.copy")}
                      </Button>
                    </div>
                  )}

                  {loadingKeys ? (
                    <Skeleton className="h-16 w-full rounded-xl" />
                  ) : apiKeys.length === 0 ? (
                    <p className="text-xs text-ink-secondary">{t("settings.apiKeysEmpty")}</p>
                  ) : (
                    (() => {
                      const archivedRevoked = apiKeys.filter(isArchivedRevokedKey);
                      const displayedKeys = showArchivedRevokedKeys
                        ? apiKeys
                        : apiKeys.filter((item) => !isArchivedRevokedKey(item));
                      return (
                        <div className="space-y-3">
                          {displayedKeys.length === 0 ? (
                            <p className="text-xs text-ink-secondary">
                              {t("settings.apiKeysEmpty")}
                            </p>
                          ) : (
                            <ul className="space-y-2.5">
                              {displayedKeys.map((item) => (
                                <li
                                  key={item.id}
                                  className="flex flex-col justify-between gap-3 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-3.5 text-xs sm:flex-row sm:items-center"
                                >
                                  <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-semibold text-ink">{item.name}</span>
                                      <code className="text-ink-secondary">{item.keyPrefix}…</code>
                                      {item.revokedAt ? (
                                        <Badge variant="danger">
                                          {t("settings.apiKeyStatusRevoked")}
                                        </Badge>
                                      ) : (
                                        <Badge variant="success">
                                          {t("settings.apiKeyStatusActive")}
                                        </Badge>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap gap-1">
                                      {item.scopes.map((s) => (
                                        <Badge key={s} variant="neutral">
                                          {s}
                                        </Badge>
                                      ))}
                                    </div>
                                    <div className="text-[11px] text-ink-muted tabular-nums">
                                      {t("settings.apiKeyCreatedOn", {
                                        date: new Date(item.createdAt).toLocaleDateString(locale),
                                      })}
                                      {" · "}
                                      {item.lastUsedAt
                                        ? t("settings.apiKeyLastUsed", {
                                            date: new Date(item.lastUsedAt).toLocaleString(locale),
                                          })
                                        : t("settings.apiKeyNeverUsed")}
                                      {item.revokedAt
                                        ? ` · ${t("settings.apiKeyRevokedOn", {
                                            date: new Date(item.revokedAt).toLocaleDateString(
                                              locale,
                                            ),
                                          })}`
                                        : ""}
                                    </div>
                                  </div>

                                  {!item.revokedAt && (
                                    <Button
                                      size="sm"
                                      variant="danger"
                                      onClick={() =>
                                        setPendingRevokeKey({ id: item.id, name: item.name })
                                      }
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                      {t("settings.revoke")}
                                    </Button>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}

                          {archivedRevoked.length > 0 && (
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-ink-muted">
                              <span>{t("settings.apiKeyAutoHideHint")}</span>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setShowArchivedRevokedKeys((prev) => !prev)}
                              >
                                {showArchivedRevokedKeys
                                  ? t("settings.apiKeyHideOlderRevoked")
                                  : formatPlural(archivedRevoked.length, {
                                      one: t("settings.apiKeyShowOlderRevokedOne", {
                                        count: archivedRevoked.length,
                                      }),
                                      other: t("settings.apiKeyShowOlderRevokedOther", {
                                        count: archivedRevoked.length,
                                      }),
                                    })}
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })()
                  )}
                </CardContent>
              </Card>

              {/* Connected Apps, OAuth & MCP Integration (#14) */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">{t("settings.connectedAppsTitle")}</CardTitle>
                  <CardDescription>{t("settings.connectedAppsDesc")}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs text-ink-secondary">
                  <div className="rounded-xl border border-ink/[0.08] bg-canvas-subtle p-3.5 font-mono text-[11px] text-ink">
                    <div>
                      Base URL:{" "}
                      {typeof window !== "undefined"
                        ? `${window.location.origin}/api/v1`
                        : "/api/v1"}
                    </div>
                    <div>Header: Authorization: Bearer ory_pat_&lt;your-personal-key&gt;</div>
                  </div>
                  <p className="text-ink-muted">{t("settings.connectedAppsNote")}</p>
                </CardContent>
              </Card>
            </div>
          )}
          {activeTab === "privacy" && <PrivacySettingsPanel />}
          {activeTab === "notifications" && <NotificationChannelsPanel />}
        </div>
      </div>

      <ConfirmDialog
        open={confirmLogoutAllOpen}
        onClose={() => setConfirmLogoutAllOpen(false)}
        onConfirm={async () => {
          setConfirmLogoutAllOpen(false);
          await handleLogoutAll();
        }}
        title={t("settings.revokeAllConfirmTitle")}
        description={t("settings.revokeAllConfirmDesc")}
        confirmLabel={t("settings.revokeAllSessions")}
        cancelLabel={t("common.cancel")}
        busy={loggingOutAll}
      />

      <ConfirmDialog
        open={Boolean(pendingRevokeKey)}
        onClose={() => setPendingRevokeKey(null)}
        onConfirm={async () => {
          if (!pendingRevokeKey) return;
          const id = pendingRevokeKey.id;
          setPendingRevokeKey(null);
          await handleRevokeApiKey(id);
        }}
        title={
          pendingRevokeKey
            ? t("settings.revokeKeyConfirmTitleNamed", { name: pendingRevokeKey.name })
            : t("settings.revokeKeyConfirmTitle")
        }
        description={t("settings.revokeKeyConfirmDesc")}
        confirmLabel={t("settings.revokeKeyConfirmBtn")}
        cancelLabel={t("common.cancel")}
      />
      <ConfirmDialog
        open={deleteAccountOpen}
        onClose={() => setDeleteAccountOpen(false)}
        onConfirm={handleDeleteAccount}
        title={t("settings.deleteAccountConfirmTitle")}
        description={t("settings.deleteAccountConfirmDesc")}
        confirmLabel={t("settings.deleteAccountBtn")}
        cancelLabel={t("common.cancel")}
        busy={deletingAccount}
      />
    </div>
  );
}
