import type { ReviewItem, SectionVisibility } from "@oryven/shared";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Select,
  Textarea,
  useToast,
} from "@oryven/ui";
import { Eye, MessageSquare, Pencil, Star, ThumbsUp, Trash2 } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext.tsx";
import { type TranslationKey, useI18n } from "../../i18n/I18nContext.tsx";
import { apiClient } from "../../lib/api.ts";

export interface MediaReviewsSectionProps {
  mediaItemId: string;
  title?: string;
}

const VISIBILITY_OPTIONS: Array<{ value: SectionVisibility; labelKey: TranslationKey }> = [
  { value: "community", labelKey: "community.title" },
  { value: "followers", labelKey: "profile.followers" },
  { value: "friends", labelKey: "profile.friends" },
  { value: "private", labelKey: "common.private" },
];

export function MediaReviewsSection({ mediaItemId }: MediaReviewsSectionProps) {
  const { user } = useAuth();
  const { t, formatDate, formatNumber, formatApiError } = useI18n();
  const { notify } = useToast();

  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [body, setBody] = useState("");
  const [rating, setRating] = useState<string>("");
  const [containsSpoilers, setContainsSpoilers] = useState(false);
  const [visibility, setVisibility] = useState<SectionVisibility>("community");
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});

  const loadReviews = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.listReviews(mediaItemId);
      setReviews(res.items);
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, [mediaItemId]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  const myReview = user ? (reviews.find((r) => r.userId === user.id) ?? null) : null;

  const openEditor = () => {
    setBody(myReview?.body ?? "");
    setRating(
      myReview?.rating !== null && myReview?.rating !== undefined ? String(myReview.rating) : "",
    );
    setContainsSpoilers(myReview?.containsSpoilers ?? false);
    setVisibility((myReview?.visibility as SectionVisibility) ?? "community");
    setEditing(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = body.trim();
    const numericRating = rating.trim() ? Number(rating) : null;
    if (!trimmed && numericRating === null) {
      notify(t("reviewsSection.validationEmpty"), "error");
      return;
    }
    if (
      numericRating !== null &&
      (Number.isNaN(numericRating) || numericRating < 1 || numericRating > 10)
    ) {
      notify(t("reviewsSection.validationRating"), "error");
      return;
    }
    setSaving(true);
    try {
      await apiClient.upsertReview({
        mediaItemId,
        body: trimmed || null,
        rating: numericRating,
        containsSpoilers,
        visibility,
      });
      setEditing(false);
      await loadReviews();
      notify(
        myReview ? t("reviewsSection.savedUpdated") : t("reviewsSection.savedPublished"),
        "success",
      );
    } catch (err) {
      notify(formatApiError(err, t("reviewsSection.saveFailed")), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!myReview) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/v1/community/reviews/${encodeURIComponent(myReview.id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error(t("reviewsSection.deleteFailed"));
      setEditing(false);
      await loadReviews();
      notify(t("reviewsSection.deleted"), "success");
    } catch (err) {
      notify(formatApiError(err, t("reviewsSection.deleteFailed")), "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-accent" />
          <CardTitle>{t("reviewsSection.title")}</CardTitle>
          <Badge variant="neutral">{reviews.length}</Badge>
        </div>
        {user && !editing && (
          <Button type="button" variant="secondary" size="sm" onClick={openEditor}>
            <Pencil className="h-3.5 w-3.5" />
            {myReview ? t("reviewsSection.editYourReview") : t("reviewsSection.writeReview")}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {editing && (
          <form
            onSubmit={handleSave}
            className="space-y-3 rounded-xl border border-border bg-surface-elevated/60 p-4"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="media-review-rating"
                  className="mb-1 block text-xs font-medium text-ink-secondary"
                >
                  {t("reviewsSection.ratingLabel")}
                </label>
                <input
                  id="media-review-rating"
                  type="number"
                  min={1}
                  max={10}
                  step={0.5}
                  value={rating}
                  onChange={(e) => setRating(e.target.value)}
                  placeholder="8.5"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-accent"
                />
              </div>
              <div>
                <label
                  htmlFor="media-review-visibility"
                  className="mb-1 block text-xs font-medium text-ink-secondary"
                >
                  {t("reviewsSection.visibilityLabel")}
                </label>
                <Select
                  id="media-review-visibility"
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as SectionVisibility)}
                >
                  {VISIBILITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {t(opt.labelKey)}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div>
              <label
                htmlFor="media-review-body"
                className="mb-1 block text-xs font-medium text-ink-secondary"
              >
                {t("reviewsSection.bodyLabel")}
              </label>
              <Textarea
                id="media-review-body"
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={t("reviewsSection.bodyPlaceholder")}
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={containsSpoilers}
                onChange={(e) => setContainsSpoilers(e.target.checked)}
                className="rounded border-border"
              />
              {t("reviewsSection.containsSpoilers")}
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div>
                {myReview && (
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    disabled={deleting || saving}
                    onClick={() => void handleDelete()}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t("common.delete")}
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={saving}
                  onClick={() => setEditing(false)}
                >
                  {t("common.cancel")}
                </Button>
                <Button type="submit" size="sm" disabled={saving}>
                  {saving
                    ? t("common.saving")
                    : myReview
                      ? t("reviewsSection.updateReview")
                      : t("reviewsSection.publishReview")}
                </Button>
              </div>
            </div>
          </form>
        )}

        {loading ? (
          <p className="text-sm text-ink-muted">{t("reviewsSection.loading")}</p>
        ) : reviews.length === 0 ? (
          <p className="text-sm text-ink-muted">{t("reviewsSection.empty")}</p>
        ) : (
          <div className="space-y-3">
            {reviews.map((rev) => {
              const hiddenSpoiler = rev.containsSpoilers && !revealedSpoilers[rev.id];
              return (
                <div
                  key={rev.id}
                  className="rounded-xl border border-border bg-surface-elevated/40 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      to={`/u/${encodeURIComponent(rev.author.username)}`}
                      className="flex items-center gap-2 hover:text-accent"
                    >
                      <Avatar
                        src={rev.author.avatarUrl ?? undefined}
                        name={rev.author.displayName ?? rev.author.username}
                        size="sm"
                      />
                      <div>
                        <p className="text-sm font-medium text-ink">
                          {rev.author.displayName ?? rev.author.username}
                        </p>
                        <p className="text-xs text-ink-muted">
                          @{rev.author.username} · {formatDate(rev.updatedAt)}
                        </p>
                      </div>
                    </Link>
                    <div className="flex items-center gap-2">
                      {rev.rating !== null && (
                        <Badge variant="accent">
                          <Star className="mr-1 h-3 w-3 fill-current" />
                          {formatNumber(rev.rating, {
                            minimumFractionDigits: 1,
                            maximumFractionDigits: 1,
                          })}
                        </Badge>
                      )}
                      {rev.containsSpoilers && (
                        <Badge variant="warning">{t("reviewsSection.spoilerBadge")}</Badge>
                      )}
                    </div>
                  </div>

                  {rev.body && (
                    <div className="mt-2.5">
                      {hiddenSpoiler ? (
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedSpoilers((prev) => ({ ...prev, [rev.id]: true }))
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-ink-secondary hover:bg-surface-hover hover:text-ink"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          {t("reviewsSection.revealSpoiler")}
                        </button>
                      ) : (
                        <p className="whitespace-pre-wrap text-sm text-ink-subtle">{rev.body}</p>
                      )}
                    </div>
                  )}

                  <div className="mt-2.5 flex items-center gap-4 text-xs text-ink-muted">
                    <span className="inline-flex items-center gap-1">
                      <ThumbsUp className="h-3.5 w-3.5" />
                      {Object.values(rev.reactions ?? {}).reduce(
                        (a: number, b: number) => a + b,
                        0,
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="h-3.5 w-3.5" />
                      {rev.commentCount ?? 0}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
