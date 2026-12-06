import { OryvenApiError } from "@oryven/api-client";
import { normalizeUsername } from "@oryven/shared";
import {
  Avatar,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  useToast,
} from "@oryven/ui";
import { AlertCircle, Check, Settings } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { UsernameField } from "../components/profile/UsernameField.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { apiClient } from "../lib/api.ts";

export function ProfilePage() {
  const { user, setUserProfile, markSessionExpired } = useAuth();
  const { notify } = useToast();

  const [username, setUsername] = useState(user?.username ?? "");
  const [usernameValid, setUsernameValid] = useState(true);
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setUsername(user?.username ?? "");
    setDisplayName(user?.displayName ?? "");
    setAvatarUrl(user?.avatarUrl ?? "");
  }, [user?.username, user?.displayName, user?.avatarUrl]);

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!usernameValid) return;

    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const normalized = normalizeUsername(username);
      const updated = await apiClient.updateMyProfile({
        ...(normalized !== user?.username ? { username: normalized } : {}),
        displayName: displayName.trim() ? displayName.trim() : null,
        avatarUrl: avatarUrl.trim() ? avatarUrl.trim() : null,
      });
      setUserProfile(updated);
      setSaved(true);
      notify("Profile updated.", "success");
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : "Unable to update profile.";
      setError(message);
      notify(message, "error");
    } finally {
      setSaving(false);
    }
  };

  const previewName = displayName.trim() || normalizeUsername(username) || "User";

  return (
    <div className="mx-auto max-w-3xl space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[#f4f4f6] sm:text-3xl">
            Profile
          </h1>
          <p className="text-sm text-[#9c9caa]">
            Customize your username, display name, and avatar across Oryven.
          </p>
        </div>

        <Link to="/settings">
          <Button variant="secondary" size="sm">
            <Settings className="h-3.5 w-3.5" />
            Security & Settings
          </Button>
        </Link>
      </header>

      {/* Live Identity Preview */}
      <Card>
        <CardContent className="flex items-center gap-4 pt-5">
          <Avatar src={avatarUrl.trim() || null} name={previewName} size="xl" />
          <div className="min-w-0 space-y-0.5">
            <h2 className="truncate text-lg font-semibold text-[#f4f4f6]">{previewName}</h2>
            <p className="truncate text-sm text-[#9c9caa]">@{normalizeUsername(username)}</p>
          </div>
        </CardContent>
      </Card>

      {/* Profile Form */}
      <Card>
        <CardHeader>
          <CardTitle>Identity details</CardTitle>
          <CardDescription>
            Your username is your unique Oryven handle. Display name can be updated independently
            and does not affect your federated OIDC login.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
            <UsernameField
              id="profile-page-username"
              value={username}
              currentUsername={user?.username}
              onChange={(next) => {
                setUsername(next);
                setSaved(false);
              }}
              onValidityChange={setUsernameValid}
              disabled={saving}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="profile-page-display-name"
                  className="block text-xs font-medium text-[#d4d4dc]"
                >
                  Display name
                </label>
                <Input
                  id="profile-page-display-name"
                  type="text"
                  maxLength={128}
                  value={displayName}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    setSaved(false);
                  }}
                  placeholder="How your name appears in Oryven"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-page-avatar-url"
                  className="block text-xs font-medium text-[#d4d4dc]"
                >
                  Avatar URL
                </label>
                <Input
                  id="profile-page-avatar-url"
                  type="url"
                  maxLength={2048}
                  value={avatarUrl}
                  onChange={(e) => {
                    setAvatarUrl(e.target.value);
                    setSaved(false);
                  }}
                  placeholder="https://…"
                />
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-[#d96b6b]/30 bg-[#d96b6b]/10 p-3 text-xs text-[#f7d4d4]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#eba1a1]" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={saving || !usernameValid}>
                {saving ? "Saving…" : "Save profile"}
              </Button>
              {saved && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8ad8d0]">
                  <Check className="h-3.5 w-3.5" />
                  Saved
                </span>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
