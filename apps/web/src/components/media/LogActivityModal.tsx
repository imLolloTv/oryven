import type { LibraryStatus, TvEpisode, TvSeasonSummary } from "@oryven/shared";
import {
  Badge,
  Button,
  Checkbox,
  DatePicker,
  Dialog,
  Input,
  Select,
  Skeleton,
  TimePicker,
  useToast,
} from "@oryven/ui";
import { Calendar, Check, Clock, HelpCircle, Repeat } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { formatEpisodeCode, localDateInputToIso, toLocalDateInputValue } from "../../lib/media.ts";

const WATCH_PROVIDERS = [
  "Netflix",
  "Prime Video",
  "Disney+",
  "Apple TV+",
  "HBO Max",
  "NOW",
  "Plex",
  "Jellyfin",
  "Kodi",
] as const;

export interface LogActivityModalProps {
  open: boolean;
  onClose: () => void;
  mode: "movie" | "tv";
  title: string;
  currentStatus?: LibraryStatus | null;
  seasons?: TvSeasonSummary[];
  selectedSeasonNumber?: number | null;
  episodes?: TvEpisode[];
  loadingEpisodes?: boolean;
  defaultEpisodeId?: string | null;
  defaultIsRewatch?: boolean;
  onSeasonChange?: (seasonNumber: number) => void;
  onLogWatch: (payload: {
    tvEpisodeId?: string;
    watchedAt?: string | null;
    dateUnknown?: boolean;
    watchedTimeKnown?: boolean;
    source?: string;
    notes?: string;
    isRewatch?: boolean;
  }) => Promise<void>;
  onChangeStatus: (status: LibraryStatus) => Promise<void>;
}

type WhenOption = "now" | "date" | "unknown";

export function LogActivityModal({
  open,
  onClose,
  mode,
  title,
  currentStatus,
  seasons = [],
  selectedSeasonNumber = null,
  episodes = [],
  loadingEpisodes = false,
  defaultEpisodeId = null,
  defaultIsRewatch = false,
  onSeasonChange,
  onLogWatch,
  onChangeStatus,
}: LogActivityModalProps) {
  const { t, locale } = useI18n();
  const { notify } = useToast();

  const [tab, setTab] = useState<"watch" | "status">("watch");
  const [episodeId, setEpisodeId] = useState<string>(defaultEpisodeId ?? "");
  const [whenMode, setWhenMode] = useState<WhenOption>("now");
  const [dateValue, setDateValue] = useState<string>(() => toLocalDateInputValue());
  const [timeValue, setTimeValue] = useState<string>("");
  const [whereProvider, setWhereProvider] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [isRewatch, setIsRewatch] = useState<boolean>(defaultIsRewatch);
  const [selectedStatus, setSelectedStatus] = useState<LibraryStatus>(
    currentStatus === "paused" || currentStatus === "dropped" ? currentStatus : "planned",
  );
  const [submitting, setSubmitting] = useState(false);
  const episodeListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setTab("watch");
    setWhenMode("now");
    setDateValue(toLocalDateInputValue());
    setWhereProvider("");
    setNotes("");
    setIsRewatch(defaultIsRewatch);
    setSelectedStatus(
      currentStatus === "paused" || currentStatus === "dropped" ? currentStatus : "planned",
    );
  }, [open, currentStatus, defaultIsRewatch]);

  useEffect(() => {
    if (!open || episodes.length === 0) return;
    if (defaultEpisodeId && episodes.some((ep) => ep.id === defaultEpisodeId)) {
      setEpisodeId(defaultEpisodeId);
      return;
    }
    if (!episodes.some((ep) => ep.id === episodeId)) {
      const nextUnwatched = episodes.find((ep) => ep.watchCount === 0);
      setEpisodeId(nextUnwatched?.id ?? episodes[0]?.id ?? "");
    }
  }, [open, defaultEpisodeId, episodes, episodeId]);

  useEffect(() => {
    if (!open || !episodeId || episodes.length === 0 || !episodeListRef.current) return;
    const selectedEl = episodeListRef.current.querySelector<HTMLElement>(
      `[data-episode-id="${episodeId}"]`,
    );
    selectedEl?.scrollIntoView({ block: "nearest" });
  }, [open, episodeId, episodes.length]);

  const activeEpisode = episodes.find((ep) => ep.id === episodeId) ?? null;

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      if (tab === "status") {
        await onChangeStatus(selectedStatus);
        onClose();
        return;
      }

      if (mode === "tv" && !episodeId) {
        notify("Select an episode to log.", "error");
        return;
      }

      const trimmedSource = whereProvider.trim();
      const trimmedNotes = notes.trim();

      await onLogWatch({
        ...(mode === "tv" ? { tvEpisodeId: episodeId } : {}),
        ...(whenMode === "unknown"
          ? { watchedAt: null, dateUnknown: true, watchedTimeKnown: false }
          : whenMode === "date" && dateValue
            ? {
                watchedAt: localDateInputToIso(dateValue, timeValue),
                watchedTimeKnown: Boolean(timeValue.trim()),
              }
            : { watchedTimeKnown: true }),
        ...(trimmedSource ? { source: trimmedSource } : {}),
        ...(trimmedNotes ? { notes: trimmedNotes } : {}),
        ...(isRewatch ? { isRewatch: true } : {}),
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const primaryCtaLabel =
    tab === "status"
      ? selectedStatus === "planned"
        ? t("logModal.addToWatchlist")
        : selectedStatus === "paused"
          ? t("logModal.markOnHold")
          : t("logModal.markDropped")
      : mode === "tv" && activeEpisode
        ? `${t("common.markWatched")} (${formatEpisodeCode(activeEpisode.seasonNumber, activeEpisode.episodeNumber)})`
        : t("logModal.logFinished");

  return (
    <Dialog open={open} onClose={onClose} title={t("logModal.title")} description={title}>
      <div className="space-y-4">
        {/* What happened toggle */}
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-ink-secondary">{t("logModal.whatHappened")}</div>
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-ink/[0.1] bg-canvas-subtle p-1">
            <button
              type="button"
              onClick={() => setTab("watch")}
              className={
                tab === "watch"
                  ? "rounded-lg bg-accent-active px-3 py-2 text-xs font-semibold text-accent-ink"
                  : "rounded-lg px-3 py-2 text-xs font-medium text-ink-secondary hover:text-ink"
              }
            >
              {mode === "tv" ? t("logModal.tabEpisode") : t("logModal.tabFinished")}
            </button>
            <button
              type="button"
              onClick={() => setTab("status")}
              className={
                tab === "status"
                  ? "rounded-lg bg-accent-active px-3 py-2 text-xs font-semibold text-accent-ink"
                  : "rounded-lg px-3 py-2 text-xs font-medium text-ink-secondary hover:text-ink"
              }
            >
              {t("logModal.tabStatus")}
            </button>
          </div>
        </div>

        {tab === "watch" ? (
          <div className="space-y-4">
            {/* TV Season & Episode Picker */}
            {mode === "tv" && (
              <div className="space-y-2.5">
                {seasons.length > 0 && onSeasonChange && (
                  <div className="space-y-1">
                    <label
                      htmlFor="log-season-select"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      {t("logModal.season")}
                    </label>
                    <Select
                      id="log-season-select"
                      value={String(selectedSeasonNumber ?? seasons[0]?.seasonNumber ?? 1)}
                      onChange={(e) => onSeasonChange(Number(e.target.value))}
                    >
                      {seasons.map((s) => (
                        <option key={s.id} value={s.seasonNumber}>
                          {s.name} ({s.watchedEpisodes}/{s.episodeCount})
                        </option>
                      ))}
                    </Select>
                  </div>
                )}

                <div className="space-y-1">
                  <div className="text-xs font-medium text-ink-secondary">
                    {t("logModal.episode")}
                  </div>
                  <div
                    ref={episodeListRef}
                    className="max-h-40 space-y-1 overflow-y-auto overscroll-contain rounded-xl border border-ink/[0.08] bg-canvas-subtle p-1.5"
                  >
                    {loadingEpisodes && episodes.length === 0 ? (
                      <div className="space-y-1.5 p-1">
                        <Skeleton className="h-9 w-full rounded-lg" />
                        <Skeleton className="h-9 w-full rounded-lg" />
                        <Skeleton className="h-9 w-full rounded-lg" />
                      </div>
                    ) : (
                      episodes.map((ep) => {
                        const isSelected = ep.id === episodeId;
                        return (
                          <button
                            key={ep.id}
                            data-episode-id={ep.id}
                            type="button"
                            onClick={() => setEpisodeId(ep.id)}
                            className={
                              isSelected
                                ? "flex w-full items-center justify-between gap-2 rounded-lg bg-accent/15 px-2.5 py-2 text-left text-xs font-medium text-ink ring-1 ring-accent/40"
                                : "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-ink-secondary hover:bg-surface-hover hover:text-ink"
                            }
                          >
                            <span className="truncate">
                              <span className="mr-1.5 font-mono text-[11px] text-ink-muted">
                                E{ep.episodeNumber}
                              </span>
                              {ep.name}
                            </span>
                            <div className="flex shrink-0 items-center gap-1">
                              {ep.watchCount > 0 && (
                                <Badge variant="success">{t("logModal.watchedBadge")}</Badge>
                              )}
                              {ep.watchCount === 0 && ep.id === defaultEpisodeId && (
                                <Badge variant="accent">{t("logModal.nextUpBadge")}</Badge>
                              )}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* When did you watch it? */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-ink-secondary">{t("logModal.when")}</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ["now", t("logModal.justNow"), Clock],
                    ["date", t("logModal.pickDate"), Calendar],
                    ["unknown", t("logModal.dontRemember"), HelpCircle],
                  ] as const
                ).map(([val, label, Icon]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setWhenMode(val)}
                    className={
                      whenMode === val
                        ? "flex items-center justify-center gap-1.5 rounded-lg bg-accent-active px-2.5 py-2 text-xs font-medium text-accent-ink"
                        : "flex items-center justify-center gap-1.5 rounded-lg border border-ink/[0.1] bg-canvas-subtle px-2.5 py-2 text-xs text-ink-secondary hover:text-ink"
                    }
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                ))}
              </div>
              {whenMode === "date" && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
                  <DatePicker
                    value={dateValue}
                    onChange={setDateValue}
                    locale={locale}
                    aria-label={t("logModal.pickDate")}
                  />
                  <TimePicker
                    value={timeValue}
                    onChange={setTimeValue}
                    locale={locale}
                    aria-label={locale === "it" ? "Ora (opzionale)" : "Time (optional)"}
                    placeholder="HH:MM"
                    className="sm:w-32"
                  />
                </div>
              )}
            </div>

            {/* Where did you watch it? */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-ink-secondary">{t("logModal.where")}</div>
              <Input
                value={whereProvider}
                onChange={(e) => setWhereProvider(e.target.value)}
                placeholder={t("logModal.wherePlaceholder")}
                aria-label={t("logModal.where")}
              />
              <div className="flex flex-wrap gap-1.5">
                {WATCH_PROVIDERS.map((provider) => {
                  const active = whereProvider === provider;
                  return (
                    <button
                      key={provider}
                      type="button"
                      onClick={() => setWhereProvider(active ? "" : provider)}
                      className={
                        active
                          ? "rounded-full bg-accent-active px-2.5 py-1 text-[11px] font-medium text-accent-ink"
                          : "rounded-full border border-ink/[0.1] bg-canvas-subtle px-2.5 py-1 text-[11px] text-ink-secondary hover:border-ink/[0.2] hover:text-ink"
                      }
                    >
                      {provider}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional note + rewatch */}
            <div className="space-y-2">
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t("logModal.notesPlaceholder")}
                aria-label={t("logModal.notesPlaceholder")}
              />
              <label
                htmlFor="log-activity-rewatch"
                className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary"
              >
                <Checkbox
                  id="log-activity-rewatch"
                  size="sm"
                  checked={isRewatch}
                  onChange={(e) => setIsRewatch(e.target.checked)}
                />
                <Repeat className="h-3.5 w-3.5" />
                <span>{t("logModal.isRewatch")}</span>
              </label>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {(
              [
                ["planned", t("logModal.statusBacklog"), t("logModal.statusBacklogDesc")],
                ["paused", t("logModal.statusOnHold"), t("logModal.statusOnHoldDesc")],
                ["dropped", t("logModal.statusDropped"), t("logModal.statusDroppedDesc")],
              ] as const
            ).map(([statusVal, label, desc]) => {
              const active = selectedStatus === statusVal;
              return (
                <button
                  key={statusVal}
                  type="button"
                  onClick={() => setSelectedStatus(statusVal)}
                  className={
                    active
                      ? "flex w-full items-start justify-between gap-3 rounded-xl border border-accent/50 bg-accent/10 p-3 text-left"
                      : "flex w-full items-start justify-between gap-3 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-3 text-left hover:border-ink/[0.18]"
                  }
                >
                  <div>
                    <div className="text-sm font-medium text-ink">{label}</div>
                    <div className="mt-0.5 text-xs text-ink-secondary">{desc}</div>
                  </div>
                  {active && <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" />}
                </button>
              );
            })}
            {mode === "tv" && (
              <p className="text-[11px] text-ink-muted">{t("logModal.episodesPreservedHint")}</p>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-ink/[0.08] pt-3">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="button" size="sm" disabled={submitting} onClick={() => void handleSubmit()}>
            {submitting ? t("common.saving") : primaryCtaLabel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
