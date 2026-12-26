import type { NotificationChannelDto, ReminderScope } from "@oryven/shared";
import { Button, DateTimePicker, Dialog, Input, useToast } from "@oryven/ui";
import { Bell } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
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
  defaultDateIso?: string | null;
  seasons?: ReminderSeasonOption[];
  episodes?: ReminderEpisodeOption[];
  onCreated?: () => void;
}

function toDefaultLocalDateTime(isoDate?: string | null): string {
  if (!isoDate) return "";
  const clean = isoDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return "";
  const today = new Date().toISOString().slice(0, 10);
  if (clean < today) return "";
  return `${clean}T09:00`;
}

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
  defaultDateIso = null,
  seasons = [],
  episodes = [],
  onCreated,
}: CreateReminderModalProps) {
  const { t, locale } = useI18n();
  const { notify } = useToast();

  const [scope, setScope] = useState<ReminderScope>(mediaType === "movie" ? "media" : defaultScope);
  const [seasonNumber, setSeasonNumber] = useState<number | null>(
    defaultSeasonNumber ?? defaultEpisode?.seasonNumber ?? seasons[0]?.seasonNumber ?? null,
  );
  const [episodeId, setEpisodeId] = useState<string>(defaultEpisode?.id ?? "");
  const [remindAtLocal, setRemindAtLocal] = useState<string>("");
  const [channelId, setChannelId] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [channels, setChannels] = useState<NotificationChannelDto[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const initialScope: ReminderScope = mediaType === "movie" ? "media" : defaultScope;
    setScope(initialScope);
    const initialSeason =
      defaultEpisode?.seasonNumber ?? defaultSeasonNumber ?? seasons[0]?.seasonNumber ?? null;
    setSeasonNumber(initialSeason);
    setEpisodeId(defaultEpisode?.id ?? "");
    const suggestedDate = defaultEpisode?.airDate ?? defaultDateIso;
    setRemindAtLocal(toDefaultLocalDateTime(suggestedDate));
    setChannelId("");
    setNote("");

    void (async () => {
      try {
        const res = await fetch("/api/v1/notifications/channels", { credentials: "include" });
        if (res.ok) {
          const data = (await res.json()) as { items?: NotificationChannelDto[] };
          setChannels((data.items ?? []).filter((ch) => ch.enabled));
        }
      } catch {
        // Non-fatal: channel list is optional
      }
    })();
  }, [open, mediaType, defaultScope, defaultSeasonNumber, defaultEpisode, defaultDateIso, seasons]);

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
        remindAt: remindAtLocal ? new Date(remindAtLocal).toISOString() : null,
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

      notify(t("reminders.createdToast"), "success");
      onCreated?.();
      onClose();
    } catch {
      notify(t("reminders.createFailed"), "error");
    } finally {
      setSaving(false);
    }
  };

  const canSubmit =
    !saving &&
    (mediaType === "movie" ||
      scope === "media" ||
      (scope === "season" && seasonNumber !== null) ||
      (scope === "episode" && episodeId.length > 0));

  const episodeOptions =
    defaultEpisode && !episodes.some((ep) => ep.id === defaultEpisode.id)
      ? [defaultEpisode, ...episodes]
      : episodes;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("reminders.createModalTitle")}
      description={`${title} — ${t("reminders.createModalDesc")}`}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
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
                    disabled: episodeOptions.length === 0,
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

        {mediaType === "tv_show" && scope === "season" && (
          <div className="space-y-1.5">
            <label
              htmlFor="reminder-season-select"
              className="block text-xs font-medium text-ink-secondary"
            >
              {t("reminders.seasonSelectLabel")}
            </label>
            <select
              id="reminder-season-select"
              value={seasonNumber ?? ""}
              onChange={(e) => setSeasonNumber(Number(e.target.value))}
              className="h-10 w-full rounded-xl border border-ink/[0.14] bg-canvas-subtle px-3 text-sm text-ink focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/25"
            >
              {seasons.map((s) => (
                <option key={s.seasonNumber} value={s.seasonNumber}>
                  {s.name
                    ? `${t("reminders.scopeSeasonLabel", { season: s.seasonNumber })} — ${s.name}`
                    : t("reminders.scopeSeasonLabel", { season: s.seasonNumber })}
                </option>
              ))}
            </select>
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
            <select
              id="reminder-episode-select"
              value={episodeId}
              onChange={(e) => {
                const nextId = e.target.value;
                setEpisodeId(nextId);
                const found = episodeOptions.find((ep) => ep.id === nextId);
                if (found?.airDate) {
                  const suggested = toDefaultLocalDateTime(found.airDate);
                  if (suggested) setRemindAtLocal(suggested);
                }
              }}
              className="h-10 w-full rounded-xl border border-ink/[0.14] bg-canvas-subtle px-3 text-sm text-ink focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/25"
            >
              {episodeOptions.map((ep) => {
                const code = `S${String(ep.seasonNumber).padStart(2, "0")}E${String(ep.episodeNumber).padStart(2, "0")}`;
                return (
                  <option key={ep.id} value={ep.id}>
                    {code} — {ep.name}
                  </option>
                );
              })}
            </select>
          </div>
        )}

        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-ink-secondary">
            {t("reminders.dateTimeLabel")}
          </span>
          <DateTimePicker
            value={remindAtLocal}
            onChange={setRemindAtLocal}
            locale={locale}
            aria-label={t("reminders.dateTimeLabel")}
          />
          <p className="text-[11px] text-ink-muted">{t("reminders.dateTimeHint")}</p>
        </div>

        {channels.length > 0 && (
          <div className="space-y-1.5">
            <label
              htmlFor="reminder-channel-select"
              className="block text-xs font-medium text-ink-secondary"
            >
              {t("reminders.channelLabel")}
            </label>
            <select
              id="reminder-channel-select"
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
              className="h-10 w-full rounded-xl border border-ink/[0.14] bg-canvas-subtle px-3 text-sm text-ink focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/25"
            >
              <option value="">{t("reminders.channelAllEnabled")}</option>
              {channels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.name} ({ch.provider})
                </option>
              ))}
            </select>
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

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={!canSubmit}>
            <Bell className="h-4 w-4" />
            {saving ? t("common.saving") : t("reminders.saveBtn")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
