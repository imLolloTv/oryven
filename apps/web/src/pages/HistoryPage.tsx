import { OryvenApiError } from "@oryven/api-client";
import type { ActivityEntry, PaginatedActivityResponse } from "@oryven/shared";
import {
  Badge,
  Button,
  buttonVariants,
  Checkbox,
  ConfirmDialog,
  ContextMenu,
  DatePicker,
  Dialog,
  EmptyState,
  Input,
  Pagination,
  Skeleton,
  Textarea,
  TimePicker,
  useToast,
} from "@oryven/ui";
import {
  AlertCircle,
  Calendar,
  Clock,
  Compass,
  Copy,
  ExternalLink,
  Eye,
  Film,
  MonitorPlay,
  Pencil,
  Repeat,
  Trash2,
  Tv,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { MediaPoster } from "../components/media/MediaPoster.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";
import {
  extractActivitySource,
  formatDisplayDateTime,
  formatEpisodeCode,
  formatReleaseYear,
  localDateInputToIso,
  mediaDetailPath,
  normalizeDisplayMediaType,
  toLocalDateInputValue,
  toLocalTimeInputValue,
} from "../lib/media.ts";
import { useRealtimeRefresh } from "../realtime/RealtimeContext.tsx";

function groupByMonth(
  items: readonly ActivityEntry[],
  localeTag: string,
  unknownLabel: string,
): Array<{ label: string; entries: ActivityEntry[] }> {
  const groups = new Map<string, ActivityEntry[]>();
  for (const item of items) {
    const parsed = item.watchedAt ? new Date(item.watchedAt) : null;
    const key =
      !parsed || Number.isNaN(parsed.getTime())
        ? unknownLabel
        : parsed.toLocaleDateString(localeTag, { month: "long", year: "numeric" });
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }
  return Array.from(groups.entries()).map(([label, entries]) => ({ label, entries }));
}

export function HistoryPage() {
  const { markSessionExpired } = useAuth();
  const navigate = useNavigate();
  const { t, locale } = useI18n();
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
  const [detailEntry, setDetailEntry] = useState<ActivityEntry | null>(null);

  // Edit dialog state
  const [editingEntry, setEditingEntry] = useState<ActivityEntry | null>(null);
  const [editDate, setEditDate] = useState("");
  const [editTime, setEditTime] = useState("");
  const [editUnknownDate, setEditUnknownDate] = useState(false);
  const [editIsRewatch, setEditIsRewatch] = useState(false);
  const [editSource, setEditSource] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const loadHistory = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
      }
      setError(null);
      try {
        const response = await apiClient.listActivities({ page, pageSize: 20 });
        setData(response);
      } catch (err) {
        if (err instanceof OryvenApiError && err.status === 401) {
          markSessionExpired();
          return;
        }
        setError(err instanceof Error ? err.message : t("history.loadFailed"));
      } finally {
        setLoading(false);
      }
    },
    [page, markSessionExpired, t],
  );

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useRealtimeRefresh(
    ["activity"],
    useCallback(() => {
      void loadHistory(true);
    }, [loadHistory]),
  );

  const openEditDialog = (entry: ActivityEntry) => {
    setEditingEntry(entry);
    const parsed = entry.watchedAt ? new Date(entry.watchedAt) : null;
    const isUnknown = !parsed || Number.isNaN(parsed.getTime());
    setEditUnknownDate(isUnknown);
    setEditDate(isUnknown ? toLocalDateInputValue() : toLocalDateInputValue(parsed));
    setEditTime(
      !isUnknown && parsed && entry.watchedTimeKnown !== false ? toLocalTimeInputValue(parsed) : "",
    );
    setEditIsRewatch(entry.isRewatch);
    const { source, cleanNotes } = extractActivitySource(entry);
    setEditSource(source ?? "");
    setEditNotes(cleanNotes ?? "");
  };

  const handleSaveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editingEntry) return;
    setSavingEdit(true);
    setError(null);
    try {
      await apiClient.updateActivity(editingEntry.id, {
        watchedAt:
          editUnknownDate || !editDate.trim() ? null : localDateInputToIso(editDate, editTime),
        watchedTimeKnown: !editUnknownDate && Boolean(editDate.trim()) && Boolean(editTime.trim()),
        isRewatch: editIsRewatch,
        source: editSource.trim() ? editSource.trim() : null,
        notes: editNotes.trim() ? editNotes.trim() : null,
      });
      setEditingEntry(null);
      notify(t("history.updatedToast"), "success");
      await loadHistory(true);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : t("history.updateFailed");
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
      notify(t("history.deletedToast"), "info");
      await loadHistory(true);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      const message = err instanceof Error ? err.message : t("history.removeFailed");
      setError(message);
      notify(message, "error");
    } finally {
      setDeletingId(null);
    }
  };

  const grouped = useMemo(
    () => groupByMonth(data?.items ?? [], locale, t("history.dateUnknown")),
    [data?.items, locale, t],
  );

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
          {t("history.findTitleToLog")}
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
          title={t("history.emptyTitle")}
          description={t("history.emptyDesc")}
          action={
            <Link to="/discover" className={buttonVariants({ size: "sm" })}>
              <Compass className="h-4 w-4" />
              {t("home.exploreDiscover")}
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
                  const { source, cleanNotes } = extractActivitySource(entry);
                  const entryHref = mediaDetailPath(entry.mediaItemId, entry.mediaItem?.mediaType);
                  const entryTitle = entry.mediaItem?.title ?? "Title";
                  return (
                    <li key={entry.id} className="relative">
                      <ContextMenu
                        title={entryTitle}
                        items={[
                          {
                            id: "open",
                            label: t("common.openDetails"),
                            icon: <ExternalLink className="h-3.5 w-3.5" />,
                            onSelect: () => navigate(entryHref),
                          },
                          {
                            id: "edit",
                            label: t("common.edit"),
                            icon: <Pencil className="h-3.5 w-3.5" />,
                            onSelect: () => openEditDialog(entry),
                          },
                          {
                            id: "copy-link",
                            label: t("common.copyLink"),
                            icon: <Copy className="h-3.5 w-3.5" />,
                            onSelect: () => {
                              void navigator.clipboard?.writeText(
                                `${window.location.origin}${entryHref}`,
                              );
                              notify(t("common.linkCopied"), "info");
                            },
                          },
                          {
                            id: "delete",
                            label: t("common.delete"),
                            icon: <Trash2 className="h-3.5 w-3.5" />,
                            danger: true,
                            onSelect: () => setPendingDeleteEntry(entry),
                          },
                        ]}
                      >
                        <div className="relative rounded-xl border border-ink/[0.08] bg-surface p-3.5 transition-colors hover:border-ink/[0.16] sm:p-4">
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
                                    to={mediaDetailPath(
                                      entry.mediaItemId,
                                      entry.mediaItem?.mediaType,
                                    )}
                                    className="text-sm font-semibold text-ink transition-colors hover:text-accent-hover sm:text-base"
                                  >
                                    {entry.mediaItem?.title ?? t("common.untitled")}
                                  </Link>
                                  {year && (
                                    <span className="text-xs text-ink-muted tabular-nums">
                                      {year}
                                    </span>
                                  )}
                                  <Badge variant="neutral">
                                    {entry.mediaItem?.mediaType === "tv_show" ? (
                                      <Tv className="h-3 w-3" />
                                    ) : (
                                      <Film className="h-3 w-3" />
                                    )}
                                    {entry.mediaItem?.mediaType === "tv_show"
                                      ? t("common.tvShow")
                                      : t("common.movie")}
                                  </Badge>
                                  {entry.episode && (
                                    <Badge variant="info">
                                      {formatEpisodeCode(
                                        entry.episode.seasonNumber,
                                        entry.episode.episodeNumber,
                                      )}{" "}
                                      · {entry.episode.name}
                                    </Badge>
                                  )}
                                  {source && (
                                    <Badge variant="neutral">
                                      <MonitorPlay className="h-3 w-3" />
                                      {source}
                                    </Badge>
                                  )}
                                  {entry.isRewatch && (
                                    <Badge variant="accent">
                                      <Repeat className="h-3 w-3" />
                                      {t("history.rewatch")}
                                    </Badge>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5 text-xs text-ink-secondary tabular-nums">
                                  <Calendar className="h-3.5 w-3.5 text-ink-muted" />
                                  <span>
                                    {entry.watchedAt
                                      ? formatDisplayDateTime(
                                          entry.watchedAt,
                                          entry.watchedTimeKnown,
                                        )
                                      : t("history.dateUnknown")}
                                  </span>
                                </div>

                                {cleanNotes && (
                                  <p className="pt-0.5 text-xs leading-relaxed text-ink-subtle sm:text-sm">
                                    {cleanNotes}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-center">
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`${t("history.detailsBtn")} ${entry.mediaItem?.title ?? ""}`}
                                onClick={() => setDetailEntry(entry)}
                              >
                                <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                                {t("history.detailsBtn")}
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`${t("common.edit")} ${entry.mediaItem?.title ?? ""}`}
                                onClick={() => openEditDialog(entry)}
                              >
                                <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                                {t("common.edit")}
                              </Button>
                              <Button
                                variant="danger"
                                size="sm"
                                aria-label={`${t("common.delete")} ${entry.mediaItem?.title ?? ""}`}
                                disabled={deletingId === entry.id}
                                onClick={() => setPendingDeleteEntry(entry)}
                              >
                                <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                                {deletingId === entry.id ? t("common.saving") : t("common.delete")}
                              </Button>
                            </div>
                          </div>
                        </div>
                      </ContextMenu>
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
            itemLabel={t("history.watchesCountLabel")}
            previousLabel={t("common.previous")}
            nextLabel={t("common.next")}
            ariaLabel={t("common.paginationAria")}
            onPageChange={setPage}
          />
        </div>
      )}

      {/* Watch Details Dialog */}
      <Dialog
        open={Boolean(detailEntry)}
        onClose={() => setDetailEntry(null)}
        title={t("history.detailsTitle")}
        description={detailEntry?.mediaItem?.title ?? undefined}
      >
        {detailEntry &&
          (() => {
            const { source, cleanNotes } = extractActivitySource(detailEntry);
            const detailYear = formatReleaseYear(detailEntry.mediaItem?.releaseDate);
            const detailHref = mediaDetailPath(
              detailEntry.mediaItemId,
              detailEntry.mediaItem?.mediaType,
            );
            const isTv = detailEntry.mediaItem?.mediaType === "tv_show";
            return (
              <div className="space-y-5">
                <div className="flex items-start gap-4">
                  <Link
                    to={detailHref}
                    onClick={() => setDetailEntry(null)}
                    className="w-16 shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <MediaPoster
                      src={detailEntry.mediaItem?.posterUrl}
                      alt={detailEntry.mediaItem?.title ?? "Media poster"}
                      mediaType={normalizeDisplayMediaType(detailEntry.mediaItem?.mediaType)}
                      size="compact"
                    />
                  </Link>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={detailHref}
                        onClick={() => setDetailEntry(null)}
                        className="text-base font-semibold text-ink hover:text-accent-hover"
                      >
                        {detailEntry.mediaItem?.title ?? t("common.untitled")}
                      </Link>
                      {detailYear && (
                        <span className="text-xs text-ink-muted tabular-nums">{detailYear}</span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="neutral">
                        {isTv ? <Tv className="h-3 w-3" /> : <Film className="h-3 w-3" />}
                        {isTv ? t("common.tvShow") : t("common.movie")}
                      </Badge>
                      {detailEntry.episode && (
                        <Badge variant="info">
                          {formatEpisodeCode(
                            detailEntry.episode.seasonNumber,
                            detailEntry.episode.episodeNumber,
                          )}{" "}
                          · {detailEntry.episode.name}
                        </Badge>
                      )}
                      {detailEntry.isRewatch && (
                        <Badge variant="accent">
                          <Repeat className="h-3 w-3" />
                          {t("history.rewatch")}
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>

                <dl className="grid grid-cols-1 gap-3 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-4 text-xs sm:grid-cols-2">
                  <div className="space-y-0.5">
                    <dt className="text-ink-muted">{t("history.detailsWatchedAt")}</dt>
                    <dd className="font-medium text-ink tabular-nums">
                      {detailEntry.watchedAt
                        ? formatDisplayDateTime(detailEntry.watchedAt, detailEntry.watchedTimeKnown)
                        : t("history.dateUnknown")}
                    </dd>
                  </div>
                  <div className="space-y-0.5">
                    <dt className="text-ink-muted">{t("history.detailsSource")}</dt>
                    <dd className="font-medium text-ink">
                      {source ?? (
                        <span className="text-ink-muted">{t("history.detailsSourceNotSet")}</span>
                      )}
                    </dd>
                  </div>
                  <div className="space-y-0.5">
                    <dt className="text-ink-muted">{t("history.detailsWatchType")}</dt>
                    <dd className="font-medium text-ink">
                      {detailEntry.isRewatch
                        ? t("history.rewatch")
                        : t("history.detailsFirstWatch")}
                    </dd>
                  </div>
                  <div className="space-y-0.5">
                    <dt className="text-ink-muted">{t("history.detailsLoggedAt")}</dt>
                    <dd className="font-medium text-ink tabular-nums">
                      {formatDisplayDateTime(detailEntry.createdAt, true)}
                    </dd>
                  </div>
                  {detailEntry.updatedAt && detailEntry.updatedAt !== detailEntry.createdAt && (
                    <div className="space-y-0.5 sm:col-span-2">
                      <dt className="text-ink-muted">{t("history.detailsUpdatedAt")}</dt>
                      <dd className="font-medium text-ink tabular-nums">
                        {formatDisplayDateTime(detailEntry.updatedAt, true)}
                      </dd>
                    </div>
                  )}
                </dl>

                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-ink-muted">
                    {t("history.detailsNotes")}
                  </div>
                  <div className="rounded-xl border border-ink/[0.08] bg-canvas-subtle p-3.5 text-sm leading-relaxed text-ink-subtle">
                    {cleanNotes ? (
                      <p className="whitespace-pre-wrap">{cleanNotes}</p>
                    ) : (
                      <span className="text-xs text-ink-muted">{t("history.detailsNoNotes")}</span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <Link
                    to={detailHref}
                    onClick={() => setDetailEntry(null)}
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    {t("history.detailsOpenTitle")}
                  </Link>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        const entryToEdit = detailEntry;
                        setDetailEntry(null);
                        openEditDialog(entryToEdit);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      {t("common.edit")}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setDetailEntry(null)}>
                      {t("nav.close")}
                    </Button>
                  </div>
                </div>
              </div>
            );
          })()}
      </Dialog>

      {/* Edit Activity Dialog */}
      <Dialog
        open={Boolean(editingEntry)}
        onClose={() => setEditingEntry(null)}
        title={`${t("history.editWatchTitle")} — ${editingEntry?.mediaItem?.title ?? t("common.movie")}`}
        description={t("history.editWatchDesc")}
      >
        <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-4">
          <div className="space-y-2">
            <label
              htmlFor="edit-watch-unknown-date"
              className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm text-ink-subtle"
            >
              <Checkbox
                id="edit-watch-unknown-date"
                checked={editUnknownDate}
                onChange={(e) => setEditUnknownDate(e.target.checked)}
              />
              {t("history.dateUnknown")}
            </label>
            {!editUnknownDate && (
              <div className="space-y-1.5">
                <label
                  htmlFor="edit-watch-date"
                  className="block text-xs font-medium text-ink-subtle"
                >
                  {t("history.watchedAtLabel")}
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
                  <DatePicker
                    id="edit-watch-date"
                    value={editDate}
                    onChange={setEditDate}
                    locale={locale}
                    aria-label={t("history.watchedAtLabel")}
                  />
                  <TimePicker
                    value={editTime}
                    onChange={setEditTime}
                    locale={locale}
                    aria-label={t("common.timeOptionalAria")}
                    className="sm:w-32"
                  />
                </div>
              </div>
            )}
          </div>

          <label
            htmlFor="edit-watch-rewatch"
            className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm text-ink-subtle"
          >
            <Checkbox
              id="edit-watch-rewatch"
              checked={editIsRewatch}
              onChange={(e) => setEditIsRewatch(e.target.checked)}
            />
            {t("logModal.isRewatch")}
          </label>

          <div className="space-y-1.5">
            <label
              htmlFor="edit-watch-source"
              className="block text-xs font-medium text-ink-subtle"
            >
              {t("logModal.where")}
            </label>
            <Input
              id="edit-watch-source"
              type="text"
              maxLength={120}
              value={editSource}
              onChange={(e) => setEditSource(e.target.value)}
              placeholder={t("logModal.wherePlaceholder")}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="edit-watch-notes" className="block text-xs font-medium text-ink-subtle">
              {t("history.notesLabel")}
            </label>
            <Textarea
              id="edit-watch-notes"
              rows={3}
              maxLength={10000}
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              placeholder={t("logModal.notesPlaceholder")}
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button variant="ghost" onClick={() => setEditingEntry(null)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={savingEdit}>
              {savingEdit ? t("common.saving") : t("common.save")}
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
        title={t("history.deleteConfirmTitle")}
        description={t("history.deleteConfirmDesc")}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        busy={Boolean(deletingId)}
      />
    </div>
  );
}
