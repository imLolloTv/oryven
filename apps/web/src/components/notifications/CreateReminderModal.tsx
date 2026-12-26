import type { MediaReminderDto, NotificationChannelDto, ReminderScope } from "@oryven/shared";
import { Button, Dialog, Input, Select, TimePicker, useToast } from "@oryven/ui";
import { Bell, Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/I18nContext.tsx";

export interface ReminderSeasonOption {
  seasonNumber: number;
  name?: string | null;
}

export interface ReminderEpisodeOption {
  id: string;
  seasonNumber: number;
  episodeNumber: number;
  name: string;
  airDate?: string | null;
}

export interface CreateReminderModalProps {
  open: boolean;
  onClose: () => void;
  mediaType: "movie" | "tv_show";
  title: string;
  mediaItemId: string | null;
  ensureLocalMediaItemId?: () => Promise<string>;
  defaultScope?: ReminderScope;
  defaultSeasonNumber?: number | null;
  defaultEpisode?: ReminderEpisodeOption | null;
  seasons?: ReminderSeasonOption[];
  episodes?: ReminderEpisodeOption[];
  loadSeasonEpisodes?: (seasonNumber: number) => Promise<ReminderEpisodeOption[]>;
  onCreated?: () => void;
}

const OFFSET_OPTIONS = [
  { value: 0, labelKey: "reminders.offsetOnRelease" as const },
  { value: -1, labelKey: "reminders.offsetDayBefore" as const },
  { value: -3, labelKey: "reminders.offsetThreeDaysBefore" as const },
  { value: -7, labelKey: "reminders.offsetWeekBefore" as const },
  { value: 1, labelKey: "reminders.offsetDayAfter" as const },
];

export function CreateReminderModal({
  open,
  onClose,
  mediaType,
  title,
  mediaItemId,
  ensureLocalMediaItemId,
  defaultScope = "media",
  defaultSeasonNumber = null,
  defaultEpisode = null,
  seasons = [],
  episodes = [],
  loadSeasonEpisodes,
  onCreated,
}: CreateReminderModalProps) {
  const { t, locale } = useI18n();
  const { notify } = useToast();

  const wasOpenRef = useRef(false);
  const [scope, setScope] = useState<ReminderScope>(mediaType === "movie" ? "media" : defaultScope);
  const [seasonNumber, setSeasonNumber] = useState<number | null>(null);
  const [episodeId, setEpisodeId] = useState<string>("");
  const [seasonEpisodesCache, setSeasonEpisodesCache] = useState<
    Record<number, ReminderEpisodeOption[]>
  >({});
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);
  const [offsetDays, setOffsetDays] = useState<number>(0);
  const [notifyTime, setNotifyTime] = useState<string>("09:00");
  const [channelId, setChannelId] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [channels, setChannels] = useState<NotificationChannelDto[]>([]);
  const [existingReminderId, setExistingReminderId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Initialize modal state ONLY when transitioning from closed -> open
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    const initialScope: ReminderScope = mediaType === "movie" ? "media" : defaultScope;
    setScope(initialScope);

    const regularSeasons = seasons.filter((s) => s.seasonNumber > 0);
    const latestRegular =
      regularSeasons.length > 0
        ? (regularSeasons[regularSeasons.length - 1]?.seasonNumber ?? null)
        : (seasons[0]?.seasonNumber ?? null);
    const initialSeason = defaultEpisode?.seasonNumber ?? defaultSeasonNumber ?? latestRegular;
    setSeasonNumber(initialSeason);
    setEpisodeId(defaultEpisode?.id ?? "");
    setOffsetDays(0);
    setNotifyTime("09:00");
    setChannelId("");
    setNote("");
    setExistingReminderId(null);

    if (episodes.length > 0) {
      const grouped: Record<number, ReminderEpisodeOption[]> = {};
      for (const ep of episodes) {
        const list = grouped[ep.seasonNumber] ?? [];
        list.push(ep);
        grouped[ep.seasonNumber] = list;
      }
      setSeasonEpisodesCache((prev) => ({ ...prev, ...grouped }));
    }

    void (async () => {
      try {
        const [chRes, remRes] = await Promise.all([
          fetch("/api/v1/notifications/channels", { credentials: "include" }),
          mediaItemId
            ? fetch(
                `/api/v1/reminders?mediaItemId=${encodeURIComponent(mediaItemId)}&bucket=upcoming`,
                { credentials: "include" },
              )
            : Promise.resolve(null),
        ]);
        if (chRes.ok) {
          const data = (await chRes.json()) as { items?: NotificationChannelDto[] };
          setChannels((data.items ?? []).filter((ch) => ch.enabled));
        }
        if (remRes?.ok) {
          const remData = (await remRes.json()) as { items?: MediaReminderDto[] };
          const existing = remData.items?.[0];
          if (existing) {
            setExistingReminderId(existing.id);
            setOffsetDays(existing.offsetDays ?? 0);
            setNotifyTime(existing.notifyTime ?? "09:00");
            setChannelId(existing.channelId ?? "");
            setNote(existing.note ?? "");
            // Only override scope/season/episode when opened from the generic header button
            if (defaultScope === "media" && !defaultEpisode && defaultSeasonNumber === null) {
              setScope(existing.scope);
              if (existing.seasonNumber !== null) setSeasonNumber(existing.seasonNumber);
              if (existing.tvEpisodeId) setEpisodeId(existing.tvEpisodeId);
            }
          }
        }
      } catch {
        // Non-fatal
      }
    })();
  }, [
    open,
    mediaItemId,
    mediaType,
    defaultScope,
    defaultSeasonNumber,
    defaultEpisode,
    seasons,
    episodes,
  ]);

  // Load episodes on demand when user selects a season in "Single episode" mode
  useEffect(() => {
    if (!open || mediaType !== "tv_show" || scope !== "episode" || seasonNumber === null) return;
    if (seasonEpisodesCache[seasonNumber] && seasonEpisodesCache[seasonNumber].length > 0) {
      const list = seasonEpisodesCache[seasonNumber];
      if (!list.some((ep) => ep.id === episodeId)) {
        const today = new Date().toISOString().slice(0, 10);
        const firstUpcoming = list.find((ep) => !ep.airDate || ep.airDate >= today) ?? list[0];
        setEpisodeId(firstUpcoming?.id ?? "");
      }
      return;
    }
    if (!loadSeasonEpisodes) return;

    let cancelled = false;
    setLoadingEpisodes(true);
    void loadSeasonEpisodes(seasonNumber)
      .then((loaded) => {
        if (cancelled) return;
        setSeasonEpisodesCache((prev) => ({ ...prev, [seasonNumber]: loaded }));
        const today = new Date().toISOString().slice(0, 10);
        const firstUpcoming = loaded.find((ep) => !ep.airDate || ep.airDate >= today) ?? loaded[0];
        setEpisodeId((prev) =>
          loaded.some((ep) => ep.id === prev) ? prev : (firstUpcoming?.id ?? ""),
        );
      })
      .catch(() => {
        // ignore load error
      })
      .finally(() => {
        if (!cancelled) setLoadingEpisodes(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, mediaType, scope, seasonNumber, seasonEpisodesCache, episodeId, loadSeasonEpisodes]);

  const currentSeasonEpisodes =
    seasonNumber !== null ? (seasonEpisodesCache[seasonNumber] ?? []) : [];
  const episodeOptions =
    defaultEpisode &&
    defaultEpisode.seasonNumber === seasonNumber &&
    !currentSeasonEpisodes.some((ep) => ep.id === defaultEpisode.id)
      ? [defaultEpisode, ...currentSeasonEpisodes]
      : currentSeasonEpisodes;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const targetMediaId = mediaItemId ?? (await ensureLocalMediaItemId?.());
      if (!targetMediaId) {
        notify(t("reminders.createFailed"), "error");
        return;
      }

      const payload: Record<string, unknown> = {
        mediaItemId: targetMediaId,
        scope: mediaType === "movie" ? "media" : scope,
        channelId: channelId || null,
        offsetDays,
        notifyTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(notifyTime) ? notifyTime : "09:00",
        note: note.trim() || null,
      };

      if (mediaType === "tv_show") {
        if (scope === "season") {
          payload.seasonNumber = seasonNumber;
        } else if (scope === "episode") {
          payload.tvEpisodeId = episodeId || null;
        }
      }

      const res = await fetch("/api/v1/reminders", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        notify(t("reminders.createFailed"), "error");
        return;
      }

      notify(
        existingReminderId || res.status === 200
          ? t("reminders.updatedToast")
          : t("reminders.createdToast"),
        "success",
      );
      onCreated?.();
      onClose();
    } catch {
      notify(t("reminders.createFailed"), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveExisting = async () => {
    if (!existingReminderId) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/v1/reminders/${encodeURIComponent(existingReminderId)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok) {
        notify(t("reminders.deletedToast"), "info");
        setExistingReminderId(null);
        onCreated?.();
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const canSubmit =
    !saving &&
    (mediaType === "movie" ||
      scope === "media" ||
      (scope === "season" && seasonNumber !== null) ||
      (scope === "episode" && episodeId.length > 0 && !loadingEpisodes));

  const scopeHint =
    mediaType === "movie"
      ? t("reminders.releaseDrivenHintMovie")
      : scope === "season"
        ? t("reminders.releaseDrivenHintSeason")
        : scope === "episode"
          ? t("reminders.releaseDrivenHintEpisode")
          : t("reminders.releaseDrivenHintShow");

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("reminders.createModalTitle")}
      description={`${title} — ${t("reminders.createModalDesc")}`}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {existingReminderId && (
          <p className="rounded-xl border border-accent/25 bg-accent/10 px-3 py-2 text-xs text-ink">
            {t("reminders.existingActiveNotice")}
          </p>
        )}
        {mediaType === "tv_show" && (
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-ink-secondary">
              {t("reminders.scopeLabel")}
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "media", label: t("reminders.scopeShow"), disabled: false },
                  {
                    id: "season",
                    label: t("reminders.scopeSeason"),
                    disabled: seasons.length === 0 && seasonNumber === null,
                  },
                  {
                    id: "episode",
                    label: t("reminders.scopeEpisode"),
                    disabled: seasons.length === 0 && episodeOptions.length === 0,
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={opt.disabled}
                  onClick={() => setScope(opt.id)}
                  className={`cursor-pointer rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    scope === opt.id
                      ? "border-accent bg-accent/15 text-accent-hover"
                      : "border-ink/[0.1] bg-canvas-subtle text-ink-secondary hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {mediaType === "tv_show" && (scope === "season" || scope === "episode") && (
          <div className="space-y-1.5">
            <label
              htmlFor="reminder-season-select"
              className="block text-xs font-medium text-ink-secondary"
            >
              {t("reminders.seasonSelectLabel")}
            </label>
            <Select
              id="reminder-season-select"
              value={seasonNumber !== null ? String(seasonNumber) : ""}
              onChange={(e) => setSeasonNumber(Number(e.target.value))}
            >
              {seasons.map((s) => (
                <option key={s.seasonNumber} value={String(s.seasonNumber)}>
                  {s.name
                    ? `${t("reminders.scopeSeasonLabel", { season: s.seasonNumber })} — ${s.name}`
                    : t("reminders.scopeSeasonLabel", { season: s.seasonNumber })}
                </option>
              ))}
            </Select>
          </div>
        )}

        {mediaType === "tv_show" && scope === "episode" && (
          <div className="space-y-1.5">
            <label
              htmlFor="reminder-episode-select"
              className="block text-xs font-medium text-ink-secondary"
            >
              {t("reminders.episodeSelectLabel")}
            </label>
            {loadingEpisodes ? (
              <p className="rounded-xl border border-ink/[0.1] bg-canvas-subtle px-3 py-2.5 text-xs text-ink-muted">
                {t("reminders.loadingEpisodes")}
              </p>
            ) : episodeOptions.length === 0 ? (
              <p className="rounded-xl border border-ink/[0.1] bg-canvas-subtle px-3 py-2.5 text-xs text-ink-muted">
                {t("reminders.noUpcomingEpisodesInSeason")}
              </p>
            ) : (
              <Select
                id="reminder-episode-select"
                value={episodeId}
                onChange={(e) => setEpisodeId(e.target.value)}
              >
                {episodeOptions.map((ep) => {
                  const code = `S${String(ep.seasonNumber).padStart(2, "0")}E${String(ep.episodeNumber).padStart(2, "0")}`;
                  const dateSuffix = ep.airDate ? ` (${ep.airDate})` : "";
                  return (
                    <option key={ep.id} value={ep.id}>
                      {code} — {ep.name}
                      {dateSuffix}
                    </option>
                  );
                })}
              </Select>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="reminder-offset-select"
              className="block text-xs font-medium text-ink-secondary"
            >
              {t("reminders.offsetLabel")}
            </label>
            <Select
              id="reminder-offset-select"
              value={String(offsetDays)}
              onChange={(e) => setOffsetDays(Number(e.target.value))}
            >
              {OFFSET_OPTIONS.map((opt) => (
                <option key={opt.value} value={String(opt.value)}>
                  {t(opt.labelKey)}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-ink-secondary">
              {t("reminders.notifyTimeLabel")}
            </span>
            <TimePicker
              value={notifyTime}
              onChange={(val) => setNotifyTime(val || "09:00")}
              locale={locale}
              clearable={false}
              aria-label={t("reminders.notifyTimeLabel")}
            />
          </div>
        </div>

        <p className="rounded-xl border border-accent/20 bg-accent/[0.06] px-3 py-2 text-xs text-ink-secondary">
          {scopeHint}
        </p>

        {channels.length > 0 && (
          <div className="space-y-1.5">
            <label
              htmlFor="reminder-channel-select"
              className="block text-xs font-medium text-ink-secondary"
            >
              {t("reminders.channelLabel")}
            </label>
            <Select
              id="reminder-channel-select"
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
            >
              <option value="">{t("reminders.channelAllEnabled")}</option>
              {channels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.name} ({ch.provider})
                </option>
              ))}
            </Select>
          </div>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="reminder-note-input"
            className="block text-xs font-medium text-ink-secondary"
          >
            {t("reminders.noteLabel")}
          </label>
          <Input
            id="reminder-note-input"
            value={note}
            maxLength={500}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t("reminders.notePlaceholder")}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <div>
            {existingReminderId && (
              <Button
                type="button"
                variant="ghost"
                className="text-state-crimson-soft"
                disabled={saving}
                onClick={() => void handleRemoveExisting()}
              >
                <Trash2 className="h-4 w-4" />
                {t("reminders.removeBtn")}
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              <Bell className="h-4 w-4" />
              {saving
                ? t("common.saving")
                : existingReminderId
                  ? t("reminders.updateBtn")
                  : t("reminders.saveBtn")}
            </Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
