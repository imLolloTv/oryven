import { OryvenApiError } from "@oryven/api-client";
import type { ActivityEntry, PaginatedActivityResponse } from "@oryven/shared";
import {
  Badge,
  Button,
  ConfirmDialog,
  Dialog,
  EmptyState,
  Input,
  Pagination,
  Skeleton,
  Textarea,
  buttonVariants,
  useToast,
} from "@oryven/ui";
import { AlertCircle, Calendar, Clock, Compass, Pencil, Repeat, Trash2 } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MediaPoster } from "../components/media/MediaPoster.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";
import {
  formatDisplayDate,
  formatEpisodeCode,
  formatReleaseYear,
  localDateInputToIso,
  mediaDetailPath,
  normalizeDisplayMediaType,
  toLocalDateInputValue,
} from "../lib/media.ts";

function groupByMonth(
  items: readonly ActivityEntry[],
): Array<{ label: string; entries: ActivityEntry[] }> {
  const groups = new Map<string, ActivityEntry[]>();
  for (const item of items) {
    const parsed = item.watchedAt ? new Date(item.watchedAt) : null;
    const key =
      !parsed || Number.isNaN(parsed.getTime())
        ? "Unknown date"
        : parsed.toLocaleDateString("en-US", { month: "long", year: "numeric" });
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }
  return Array.from(groups.entries()).map(([label, entries]) => ({ label, entries }));
}

export function HistoryPage() {
  const { markSessionExpired } = useAuth();
  const { t } = useI18n();
  const { notify } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const page = useMemo(() => {
    const parsed = Number(searchParams.get("page"));
    return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
  }, [searchParams]);

  const setPage = (nextPage: number) => {
    setSearchParams(nextPage > 1 ? { page: String(nextPage) } : {}, { replace: true });
  };

  const [data, setData] = useState<PaginatedActivityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pendingDeleteEntry, setPendingDeleteEntry] = useState<ActivityEntry | null>(null);

  // Edit dialog state
  const [editingEntry, setEditingEntry] = useState<ActivityEntry | null>(null);
  const [editDate, setEditDate] = useState("");
  const [editUnknownDate, setEditUnknownDate] = useState(false);
  const [editIsRewatch, setEditIsRewatch] = useState(false);
  const [editNotes, setEditNotes] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.listActivities({ page, pageSize: 20 });
      setData(response);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load watch history.");
    } finally {
      setLoading(false);
    }
  }, [page, markSessionExpired]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const openEditDialog = (entry: ActivityEntry) => {
    setEditingEntry(entry);
    const parsed = entry.watchedAt ? new Date(entry.watchedAt) : null;
    const isUnknown = !parsed || Number.isNaN(parsed.getTime());
    setEditUnknownDate(isUnknown);
    setEditDate(isUnknown ? toLocalDateInputValue() : toLocalDateInputValue(parsed));
    setEditIsRewatch(entry.isRewatch);
    setEditNotes(entry.notes ?? "");
  };

  const handleSaveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editingEntry) return;
    setSavingEdit(true);
    setError(null);
    try {
      await apiClient.updateActivity(editingEntry.id, {
        watchedAt:
          editUnknownDate || !editDate.trim() ? null : localDateInputToIso(editDate),
        isRewatch: editIsRewatch,
        notes: editNotes.trim() ? editNotes.trim() : null,
      });
      setEditingEntry(null);
      notify("Watch entry updated.", "success");
      await loadHistory();
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : "Failed to update watch entry.";
      setError(message);
      notify(message, "error");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (activityId: string) => {
    setDeletingId(activityId);
    setError(null);
    try {
      await apiClient.deleteActivity(activityId);
      notify("Watch entry removed.", "info");
      await loadHistory();
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : "Failed to remove watch entry.";
      setError(message);
      notify(message, "error");
    } finally {
      setDeletingId(null);
    }
  };

  const grouped = useMemo(() => groupByMonth(data?.items ?? []), [data?.items]);

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-4 border-b border-ink/[0.09] pb-5 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {t("history.title")}
          </h1>
          <p className="text-sm text-ink-secondary">{t("history.subtitle")}</p>
        </div>

        <Link to="/discover" className={buttonVariants({ variant: "secondary" })}>
          <Compass className="h-4 w-4" />
          Find a title to log
        </Link>
      </header>

      {error && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-xl border border-state-crimson/35 bg-state-crimson/10 p-4 text-sm text-state-crimson-pale sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-state-crimson-soft" />
            <span>{error}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={() => void loadHistory()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {loading && (
        <div className="space-y-3">
          {["h1", "h2", "h3", "h4", "h5"].map((key) => (
            <Skeleton key={key} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      )}

      {!loading && !error && data && data.items.length === 0 && (
        <EmptyState
          icon={<Clock className="h-5 w-5" />}
          title="No watch history yet"
          description="Open any movie from Discover or your Library to log your first screening or rewatch."
          action={
            <Link to="/discover" className={buttonVariants({ size: "sm" })}>
              <Compass className="h-4 w-4" />
              Explore Discover
            </Link>
          }
        />
      )}

      {!loading && data && data.items.length > 0 && (
        <div className="space-y-8">
          {grouped.map((group) => (
            <section key={group.label} className="space-y-3">
              <h2 className="border-b border-ink/[0.08] pb-2 text-xs font-semibold tracking-[0.1em] text-ink uppercase">
                {group.label}
              </h2>

              <ol className="relative space-y-3 border-l border-ink/[0.1] pl-5 sm:pl-6">
                {group.entries.map((entry) => {
                  const year = formatReleaseYear(entry.mediaItem?.releaseDate);
                  return (
                    <li
                      key={entry.id}
                      className="relative rounded-xl border border-ink/[0.08] bg-surface p-3.5 transition-colors hover:border-ink/[0.16] sm:p-4"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute top-6 -left-[25px] h-2.5 w-2.5 rounded-full border-2 border-canvas bg-ink sm:-left-[29px]"
                      />

                      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                        <div className="flex items-start gap-3.5">
                          <Link
                            to={mediaDetailPath(entry.mediaItemId, entry.mediaItem?.mediaType)}
                            className="w-12 shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink sm:w-14"
                          >
                            <MediaPoster
                              src={entry.mediaItem?.posterUrl}
                              alt={entry.mediaItem?.title ?? "Media poster"}
                              mediaType={normalizeDisplayMediaType(entry.mediaItem?.mediaType)}
                              size="compact"
                            />
                          </Link>

                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                to={mediaDetailPath(entry.mediaItemId, entry.mediaItem?.mediaType)}
                                className="text-sm font-semibold text-ink transition-colors hover:text-accent-hover sm:text-base"
                              >
                                {entry.mediaItem?.title ?? "Title"}
                              </Link>
                              {year && (
                                <span className="text-xs text-ink-muted tabular-nums">{year}</span>
                              )}
                              {entry.episode && (
                                <Badge variant="info">
                                  {formatEpisodeCode(
                                    entry.episode.seasonNumber,
                                    entry.episode.episodeNumber,
                                  )}{" "}
                                  · {entry.episode.name}
                                </Badge>
                              )}
                              {entry.isRewatch && (
                                <Badge variant="accent">
                                  <Repeat className="h-3 w-3" />
                                  Rewatch
                                </Badge>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 text-xs text-ink-secondary tabular-nums">
                              <Calendar className="h-3.5 w-3.5 text-ink-muted" />
                              <span>
                                {entry.watchedAt
                                  ? formatDisplayDate(entry.watchedAt)
                                  : "Unknown date"}
                              </span>
                            </div>

                            {entry.notes && (
                              <p className="pt-0.5 text-xs leading-relaxed text-ink-subtle sm:text-sm">
                                {entry.notes}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-center">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Edit watch entry for ${entry.mediaItem?.title ?? "title"}`}
                            onClick={() => openEditDialog(entry)}
                          >
                            <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            aria-label={`Delete watch entry for ${entry.mediaItem?.title ?? "title"}`}
                            disabled={deletingId === entry.id}
                            onClick={() => setPendingDeleteEntry(entry)}
                          >
                            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                            {deletingId === entry.id ? "Removing…" : "Delete"}
                          </Button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}

          <Pagination
            page={data.pagination.page}
            totalPages={data.pagination.totalPages}
            totalItems={data.pagination.totalItems}
            itemLabel="watches"
            onPageChange={setPage}
          />
        </div>
      )}

      {/* Edit Activity Dialog */}
      <Dialog
        open={Boolean(editingEntry)}
        onClose={() => setEditingEntry(null)}
        title={`Edit watch — ${editingEntry?.mediaItem?.title ?? "Movie"}`}
        description="Update the watch date, rewatch flag, or notes for this timeline entry."
      >
        <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-4">
          <div className="space-y-2">
            <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm text-ink-subtle">
              <input
                type="checkbox"
                checked={editUnknownDate}
                onChange={(e) => setEditUnknownDate(e.target.checked)}
                className="h-4 w-4 rounded border-ink/20 bg-canvas-subtle accent-accent"
              />
              Unknown watch date
            </label>
            {!editUnknownDate && (
              <div className="space-y-1.5">
                <label
                  htmlFor="edit-watch-date"
                  className="block text-xs font-medium text-ink-subtle"
                >
                  Watch date
                </label>
                <Input
                  id="edit-watch-date"
                  type="date"
                  required
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                />
              </div>
            )}
          </div>

          <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm text-ink-subtle">
            <input
              type="checkbox"
              checked={editIsRewatch}
              onChange={(e) => setEditIsRewatch(e.target.checked)}
              className="h-4 w-4 rounded border-ink/20 bg-canvas-subtle accent-ink"
            />
            Mark as rewatch
          </label>

          <div className="space-y-1.5">
            <label htmlFor="edit-watch-notes" className="block text-xs font-medium text-ink-subtle">
              Notes
            </label>
            <Textarea
              id="edit-watch-notes"
              rows={3}
              maxLength={10000}
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              placeholder="Viewing notes…"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button variant="ghost" onClick={() => setEditingEntry(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingEdit}>
              {savingEdit ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(pendingDeleteEntry)}
        onClose={() => setPendingDeleteEntry(null)}
        onConfirm={async () => {
          if (!pendingDeleteEntry) return;
          const targetId = pendingDeleteEntry.id;
          setPendingDeleteEntry(null);
          await handleDelete(targetId);
        }}
        title="Delete watch entry?"
        description={
          pendingDeleteEntry
            ? `Remove this watch log for "${pendingDeleteEntry.mediaItem?.title ?? "this title"}" from your history?`
            : undefined
        }
        confirmLabel="Delete"
        busy={Boolean(deletingId)}
      />
    </div>
  );
}
