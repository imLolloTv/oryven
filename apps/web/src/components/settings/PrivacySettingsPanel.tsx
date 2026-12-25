import { OryvenApiError } from "@oryven/api-client";
import type { CommunitySafetyResponse, PrivacySettings, SectionVisibility } from "@oryven/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Input,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from "@oryven/ui";
import { Flag, Lock, Shield, UserMinus } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useAuth } from "../../contexts/AuthContext.tsx";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { apiClient } from "../../lib/api.ts";

const VISIBILITY_OPTIONS = [
  { value: "community" as SectionVisibility, i18nKey: "privacy.visCommunity" as const },
  { value: "followers" as SectionVisibility, i18nKey: "privacy.visFollowers" as const },
  { value: "friends" as SectionVisibility, i18nKey: "privacy.visFriends" as const },
  { value: "private" as SectionVisibility, i18nKey: "privacy.visPrivate" as const },
];

const SECTION_FIELDS = [
  {
    field: "profileVisibility" as const,
    labelKey: "privacy.secProfileLabel" as const,
    hintKey: "privacy.secProfileHint" as const,
  },
  {
    field: "libraryVisibility" as const,
    labelKey: "privacy.secLibraryLabel" as const,
    hintKey: "privacy.secLibraryHint" as const,
  },
  {
    field: "activityVisibility" as const,
    labelKey: "privacy.secActivityLabel" as const,
    hintKey: "privacy.secActivityHint" as const,
  },
  {
    field: "reviewsVisibility" as const,
    labelKey: "privacy.secReviewsLabel" as const,
    hintKey: "privacy.secReviewsHint" as const,
  },
  {
    field: "listsVisibility" as const,
    labelKey: "privacy.secListsLabel" as const,
    hintKey: "privacy.secListsHint" as const,
  },
];

export function PrivacySettingsPanel() {
  const { markSessionExpired } = useAuth();
  const { t } = useI18n();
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
  const [myActions, setMyActions] = useState<
    Array<{
      id: string;
      actionType: string;
      targetType: string;
      reason: string;
      createdAt: string;
      appeal: { id: string; status: string; resolutionNotes: string | null } | null;
    }>
  >([]);
  const [myReports, setMyReports] = useState<
    Array<{
      id: string;
      targetType: string;
      reason: string;
      status: string;
      resolutionNotes: string | null;
      createdAt: string;
    }>
  >([]);

  const loadModerationSelfService = useCallback(async () => {
    try {
      const [actionsRes, reportsRes] = await Promise.all([
        fetch("/api/v1/moderation/my-actions", { credentials: "include" }),
        fetch("/api/v1/moderation/my-reports", { credentials: "include" }),
      ]);
      if (actionsRes.ok) {
        const data = (await actionsRes.json()) as { items?: typeof myActions };
        setMyActions(data.items ?? []);
      }
      if (reportsRes.ok) {
        const data = (await reportsRes.json()) as { items?: typeof myReports };
        setMyReports(data.items ?? []);
      }
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    void loadModerationSelfService();
  }, [loadModerationSelfService]);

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
      notify(err instanceof Error ? err.message : t("privacy.loadFailed"), "error");
    } finally {
      setLoading(false);
    }
  }, [markSessionExpired, notify, t]);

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
      notify(t("privacy.savedToast"), "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : t("privacy.saveFailed"), "error");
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
        notify(t("privacy.appealInvalidUuid"), "error");
        return;
      }
      setAppealActionId("");
      setAppealReason("");
      notify(t("privacy.appealSubmittedToast"), "success");
      void loadModerationSelfService();
    } catch (err) {
      notify(err instanceof Error ? err.message : t("privacy.appealFailed"), "error");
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
            {t("privacy.title")}
          </CardTitle>
          <CardDescription>{t("privacy.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleSavePrivacy(e)} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              {SECTION_FIELDS.map(({ field, labelKey, hintKey }) => (
                <div
                  key={field}
                  className="space-y-1.5 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-3.5"
                >
                  <label htmlFor={field} className="block text-xs font-semibold text-ink">
                    {t(labelKey)}
                  </label>
                  <p className="text-[11px] text-ink-secondary">{t(hintKey)}</p>
                  <Select
                    id={field}
                    value={privacy[field]}
                    onChange={(e) =>
                      setPrivacy({ ...privacy, [field]: e.target.value as SectionVisibility })
                    }
                  >
                    {VISIBILITY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {t(opt.i18nKey)}
                      </option>
                    ))}
                  </Select>
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="privacy-bio" className="block text-xs font-medium text-ink-subtle">
                {t("privacy.publicBio")}
              </label>
              <Textarea
                id="privacy-bio"
                rows={2}
                maxLength={500}
                value={privacy.bio ?? ""}
                onChange={(e) => setPrivacy({ ...privacy, bio: e.target.value || null })}
                placeholder={t("privacy.bioPlaceholder")}
              />
            </div>

            <div className="space-y-2.5 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-4">
              <label
                htmlFor="privacy-require-follow"
                className="flex cursor-pointer items-start gap-2.5 text-sm text-ink-subtle"
              >
                <Checkbox
                  id="privacy-require-follow"
                  checked={privacy.requireFollowApproval}
                  onChange={(e) =>
                    setPrivacy({ ...privacy, requireFollowApproval: e.target.checked })
                  }
                  className="mt-0.5"
                />
                <span>
                  <span className="block font-medium text-ink">
                    {t("privacy.requireFollowApprovalTitle")}
                  </span>
                  <span className="text-xs text-ink-secondary">
                    {t("privacy.requireFollowApprovalDesc")}
                  </span>
                </span>
              </label>

              <label
                htmlFor="privacy-auto-publish"
                className={
                  privacy.activityVisibility === "private"
                    ? "flex cursor-not-allowed items-start gap-2.5 text-sm text-ink-muted opacity-60"
                    : "flex cursor-pointer items-start gap-2.5 text-sm text-ink-subtle"
                }
              >
                <Checkbox
                  id="privacy-auto-publish"
                  checked={privacy.autoPublishActivity}
                  disabled={privacy.activityVisibility === "private"}
                  onChange={(e) =>
                    setPrivacy({ ...privacy, autoPublishActivity: e.target.checked })
                  }
                  className="mt-0.5"
                />
                <span>
                  <span className="block font-medium text-ink">
                    {t("privacy.shareActivityTitle")}
                  </span>
                  <span className="text-xs text-ink-secondary">
                    {t("privacy.shareActivityDesc")}
                  </span>
                </span>
              </label>
            </div>

            <Button type="submit" disabled={saving}>
              {saving ? t("common.saving") : t("privacy.saveBtn")}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Shield className="h-4 w-4 text-ink-secondary" />
            {t("privacy.mutedBlockedTitle")}
          </CardTitle>
          <CardDescription>{t("privacy.mutedBlockedDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-ink">
              {t("privacy.mutedCount", { count: safety.mutedUsers.length })}
            </div>
            {safety.mutedUsers.length === 0 ? (
              <p className="text-xs text-ink-muted">{t("privacy.noMuted")}</p>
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
                          notify(t("privacy.unmutedToast", { username: u.username }), "info");
                          void loadPrivacy();
                        })
                        .catch(() => notify(t("privacy.unmuteFailed"), "error"))
                    }
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                    {t("privacy.unmute")}
                  </Button>
                </div>
              ))
            )}
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-ink">
              {t("privacy.blockedCount", { count: safety.blockedUsers.length })}
            </div>
            {safety.blockedUsers.length === 0 ? (
              <p className="text-xs text-ink-muted">{t("privacy.noBlocked")}</p>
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
                          notify(t("privacy.unblockedToast", { username: u.username }), "info");
                          void loadPrivacy();
                        })
                        .catch(() => notify(t("privacy.unblockFailed"), "error"))
                    }
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                    {t("privacy.unblock")}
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
            {t("privacy.appealTitle")}
          </CardTitle>
          <CardDescription>{t("privacy.appealDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {myActions.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                {t("privacy.moderationActionsHeading")}
              </p>
              {myActions.map((act) => (
                <div
                  key={act.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-elevated/50 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-medium text-ink">
                      {act.actionType === "dismiss"
                        ? t("admin.modActionDismiss")
                        : act.actionType === "hide_content"
                          ? t("admin.modActionHide")
                          : act.actionType === "restore_content"
                            ? t("admin.modActionRestore")
                            : act.actionType === "warn_user"
                              ? t("admin.modActionWarn")
                              : act.actionType === "suspend_user"
                                ? t("admin.modActionSuspend")
                                : act.actionType === "unsuspend_user"
                                  ? t("admin.modActionUnsuspend")
                                  : act.actionType.replace("_", " ")}
                    </span>
                    <span className="text-ink-muted"> · {act.reason}</span>
                  </div>
                  {act.appeal ? (
                    <Badge variant="neutral">
                      {t("privacy.appealStatusBadge", {
                        status:
                          act.appeal.status === "open"
                            ? t("admin.modAppealStatusOpen")
                            : act.appeal.status === "upheld"
                              ? t("admin.modAppealStatusUpheld")
                              : act.appeal.status === "overturned"
                                ? t("admin.modAppealStatusOverturned")
                                : act.appeal.status,
                      })}
                    </Badge>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setAppealActionId(act.id)}
                    >
                      {t("privacy.appealThisActionBtn")}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}

          {myReports.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                {t("privacy.submittedReportsHeading")}
              </p>
              {myReports.map((rep) => (
                <div
                  key={rep.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-elevated/40 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-medium text-ink">
                      {rep.targetType === "user"
                        ? t("admin.modTargetUser")
                        : rep.targetType === "review"
                          ? t("admin.modTargetReview")
                          : rep.targetType === "comment"
                            ? t("admin.modTargetComment")
                            : rep.targetType === "collection"
                              ? t("admin.modTargetCollection")
                              : rep.targetType}
                    </span>
                    <span className="text-ink-muted"> · {rep.reason}</span>
                    {rep.resolutionNotes && (
                      <span className="text-ink-secondary"> — {rep.resolutionNotes}</span>
                    )}
                  </div>
                  <Badge variant="neutral">
                    {rep.status === "open"
                      ? t("admin.modStatusOpen")
                      : rep.status === "resolved"
                        ? t("admin.modStatusResolved")
                        : rep.status === "dismissed"
                          ? t("admin.modStatusDismissed")
                          : rep.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmitAppeal(e)} className="space-y-3">
            <Input
              value={appealActionId}
              onChange={(e) => setAppealActionId(e.target.value)}
              placeholder={t("privacy.appealActionIdPlaceholder")}
              aria-label={t("privacy.appealActionIdPlaceholder")}
            />
            <Textarea
              rows={2}
              value={appealReason}
              onChange={(e) => setAppealReason(e.target.value)}
              placeholder={t("privacy.appealReasonPlaceholder")}
              aria-label={t("privacy.appealReasonPlaceholder")}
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
              {submittingAppeal ? t("privacy.submitting") : t("privacy.submitAppeal")}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
