import { OryvenApiError } from "@oryven/api-client";
import type { CommunitySafetyResponse, PrivacySettings, SectionVisibility } from "@oryven/shared";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from "@oryven/ui";
import { Flag, Lock, Shield, UserMinus } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useAuth } from "../../contexts/AuthContext.tsx";
import { apiClient } from "../../lib/api.ts";

const VISIBILITY_OPTIONS: Array<{ value: SectionVisibility; label: string }> = [
  { value: "community", label: "Everyone on this instance" },
  { value: "followers", label: "Followers & friends" },
  { value: "friends", label: "Friends only" },
  { value: "private", label: "Only me (Private)" },
];

const SECTION_FIELDS: ReadonlyArray<{
  field:
    | "profileVisibility"
    | "libraryVisibility"
    | "activityVisibility"
    | "reviewsVisibility"
    | "listsVisibility";
  label: string;
  hint: string;
}> = [
  {
    field: "profileVisibility",
    label: "Profile overview",
    hint: "Who can view your public profile page and bio.",
  },
  {
    field: "libraryVisibility",
    label: "Library highlights",
    hint: "Who can see titles and ratings from your library.",
  },
  {
    field: "activityVisibility",
    label: "Watch activity",
    hint: "Who can see your recent watches on your profile.",
  },
  {
    field: "reviewsVisibility",
    label: "Reviews",
    hint: "Default audience for your movie and series reviews.",
  },
  {
    field: "listsVisibility",
    label: "Collections & lists",
    hint: "Who can browse your shared collections.",
  },
];

export function PrivacySettingsPanel() {
  const { markSessionExpired } = useAuth();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [privacy, setPrivacy] = useState<PrivacySettings | null>(null);
  const [safety, setSafety] = useState<CommunitySafetyResponse>({
    mutedUsers: [],
    blockedUsers: [],
  });
  const [saving, setSaving] = useState(false);

  const [appealActionId, setAppealActionId] = useState("");
  const [appealReason, setAppealReason] = useState("");
  const [submittingAppeal, setSubmittingAppeal] = useState(false);

  const loadPrivacy = useCallback(async () => {
    setLoading(true);
    try {
      const [privRes, safetyRes] = await Promise.all([
        apiClient.getPrivacySettings(),
        apiClient.getCommunitySafety(),
      ]);
      setPrivacy(privRes);
      setSafety(safetyRes);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      notify(err instanceof Error ? err.message : "Failed to load privacy settings.", "error");
    } finally {
      setLoading(false);
    }
  }, [markSessionExpired, notify]);

  useEffect(() => {
    void loadPrivacy();
  }, [loadPrivacy]);

  const handleSavePrivacy = async (event: FormEvent) => {
    event.preventDefault();
    if (!privacy) return;
    setSaving(true);
    try {
      const updated = await apiClient.updatePrivacySettings({
        profileVisibility: privacy.profileVisibility,
        libraryVisibility: privacy.libraryVisibility,
        activityVisibility: privacy.activityVisibility,
        reviewsVisibility: privacy.reviewsVisibility,
        listsVisibility: privacy.listsVisibility,
        requireFollowApproval: privacy.requireFollowApproval,
        autoPublishActivity: privacy.autoPublishActivity,
        bio: privacy.bio,
      });
      setPrivacy(updated);
      notify("Privacy preferences saved.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to save privacy settings.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitAppeal = async (event: FormEvent) => {
    event.preventDefault();
    if (!appealActionId.trim() || appealReason.trim().length < 5) return;
    setSubmittingAppeal(true);
    try {
      const res = await fetch("/api/v1/moderation/appeals", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          actionId: appealActionId.trim(),
          reason: appealReason.trim(),
        }),
      });
      if (!res.ok) {
        notify("Could not submit appeal. Check the Moderation Action UUID.", "error");
        return;
      }
      setAppealActionId("");
      setAppealReason("");
      notify("Moderation appeal submitted.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to submit appeal.", "error");
    } finally {
      setSubmittingAppeal(false);
    }
  };

  if (loading || !privacy) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-64 w-full rounded-xl" />
        <Skeleton className="h-36 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-accent" />
            Profile &amp; Community Privacy
          </CardTitle>
          <CardDescription>
            Choose who on this instance can view each part of your profile and watch activity.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleSavePrivacy(e)} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              {SECTION_FIELDS.map(({ field, label, hint }) => (
                <div
                  key={field}
                  className="space-y-1.5 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-3.5"
                >
                  <label htmlFor={field} className="block text-xs font-semibold text-ink">
                    {label}
                  </label>
                  <p className="text-[11px] text-ink-secondary">{hint}</p>
                  <Select
                    id={field}
                    value={privacy[field]}
                    onChange={(e) =>
                      setPrivacy({ ...privacy, [field]: e.target.value as SectionVisibility })
                    }
                  >
                    {VISIBILITY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </Select>
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="privacy-bio" className="block text-xs font-medium text-ink-subtle">
                Public Bio
              </label>
              <Textarea
                id="privacy-bio"
                rows={2}
                maxLength={500}
                value={privacy.bio ?? ""}
                onChange={(e) => setPrivacy({ ...privacy, bio: e.target.value || null })}
                placeholder="Favorite genres, directors, or current marathon…"
              />
            </div>

            <div className="space-y-2.5 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-4">
              <label className="flex cursor-pointer items-start gap-2.5 text-sm text-ink-subtle">
                <input
                  type="checkbox"
                  checked={privacy.requireFollowApproval}
                  onChange={(e) =>
                    setPrivacy({ ...privacy, requireFollowApproval: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 rounded accent-accent"
                />
                <span>
                  <span className="block font-medium text-ink">
                    Require approval for new followers
                  </span>
                  <span className="text-xs text-ink-secondary">
                    Review incoming follow requests before granting follower visibility.
                  </span>
                </span>
              </label>

              <label
                className={
                  privacy.activityVisibility === "private"
                    ? "flex cursor-not-allowed items-start gap-2.5 text-sm text-ink-muted opacity-60"
                    : "flex cursor-pointer items-start gap-2.5 text-sm text-ink-subtle"
                }
              >
                <input
                  type="checkbox"
                  checked={privacy.autoPublishActivity}
                  disabled={privacy.activityVisibility === "private"}
                  onChange={(e) =>
                    setPrivacy({ ...privacy, autoPublishActivity: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 rounded accent-accent disabled:cursor-not-allowed"
                />
                <span>
                  <span className="block font-medium text-ink">
                    Share watch activity to the Community feed
                  </span>
                  <span className="text-xs text-ink-secondary">
                    Only active when Watch activity visibility is not set to Private.
                  </span>
                </span>
              </label>
            </div>

            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save privacy settings"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Shield className="h-4 w-4 text-ink-secondary" />
            Muted &amp; Blocked Accounts
          </CardTitle>
          <CardDescription>
            Muted accounts stay hidden from your feed. Blocked accounts cannot view your profile or
            interact with you.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-ink">Muted ({safety.mutedUsers.length})</div>
            {safety.mutedUsers.length === 0 ? (
              <p className="text-xs text-ink-muted">No muted accounts.</p>
            ) : (
              safety.mutedUsers.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-ink/[0.08] bg-canvas-subtle px-3 py-2"
                >
                  <span className="truncate text-xs text-ink">
                    {u.displayName ?? u.username}{" "}
                    <span className="text-ink-muted">@{u.username}</span>
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      void apiClient
                        .unmuteUser(u.id)
                        .then(() => {
                          notify(`Unmuted @${u.username}`, "info");
                          void loadPrivacy();
                        })
                        .catch(() => notify("Failed to unmute account.", "error"))
                    }
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                    Unmute
                  </Button>
                </div>
              ))
            )}
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-ink">
              Blocked ({safety.blockedUsers.length})
            </div>
            {safety.blockedUsers.length === 0 ? (
              <p className="text-xs text-ink-muted">No blocked accounts.</p>
            ) : (
              safety.blockedUsers.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-ink/[0.08] bg-canvas-subtle px-3 py-2"
                >
                  <span className="truncate text-xs text-ink">
                    {u.displayName ?? u.username}{" "}
                    <span className="text-ink-muted">@{u.username}</span>
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      void apiClient
                        .unblockUser(u.id)
                        .then(() => {
                          notify(`Unblocked @${u.username}`, "info");
                          void loadPrivacy();
                        })
                        .catch(() => notify("Failed to unblock account.", "error"))
                    }
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                    Unblock
                  </Button>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Flag className="h-4 w-4 text-ink-secondary" />
            Submit Moderation Appeal
          </CardTitle>
          <CardDescription>
            Appeal a moderation decision by providing the moderation action ID and your explanation.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleSubmitAppeal(e)} className="space-y-3">
            <Input
              value={appealActionId}
              onChange={(e) => setAppealActionId(e.target.value)}
              placeholder="Moderation action UUID"
              aria-label="Moderation action UUID"
            />
            <Textarea
              rows={2}
              value={appealReason}
              onChange={(e) => setAppealReason(e.target.value)}
              placeholder="Explain why you believe this moderation decision should be reconsidered…"
              aria-label="Appeal explanation"
              maxLength={2000}
            />
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              disabled={
                submittingAppeal || !appealActionId.trim() || appealReason.trim().length < 5
              }
            >
              {submittingAppeal ? "Submitting…" : "Submit appeal"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
