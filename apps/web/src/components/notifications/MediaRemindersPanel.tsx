import type { MediaReminderDto } from "@oryven/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DateTimePicker,
  Skeleton,
  useToast,
} from "@oryven/ui";
import { Bell, CalendarClock, Check, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext.tsx";

type ReminderBucket = "upcoming" | "needs_scheduling" | "history";

export function MediaRemindersPanel() {
  const { notify } = useToast();
  const { t, locale } = useI18n();
  const [bucket, setBucket] = useState<ReminderBucket>("upcoming");
  const [reminders, setReminders] = useState<MediaReminderDto[]>([]);
  const [hasUnscheduledLegacy, setHasUnscheduledLegacy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [scheduleInputs, setScheduleInputs] = useState<Record<string, string>>({});

  const loadReminders = useCallback(async () => {
    setLoading(true);
    try {
      const [res, legacyRes] = await Promise.all([
        fetch(`/api/v1/reminders?bucket=${bucket}`, { credentials: "include" }),
        bucket === "needs_scheduling"
          ? Promise.resolve(null)
          : fetch("/api/v1/reminders?bucket=needs_scheduling", { credentials: "include" }),
      ]);
      if (res.ok) {
        const data = (await res.json()) as { items?: MediaReminderDto[] };
        const items = data.items ?? [];
        setReminders(items);
        if (bucket === "needs_scheduling") {
          setHasUnscheduledLegacy(items.length > 0);
        }
      }
      if (legacyRes?.ok) {
        const legacyData = (await legacyRes.json()) as { items?: MediaReminderDto[] };
        setHasUnscheduledLegacy((legacyData.items ?? []).length > 0);
      }
    } finally {
      setLoading(false);
    }
  }, [bucket]);

  useEffect(() => {
    void loadReminders();
  }, [loadReminders]);

  const handleSchedule = async (reminderId: string) => {
    const raw = scheduleInputs[reminderId];
    if (!raw) return;
    const iso = new Date(raw).toISOString();
    const res = await fetch(`/api/v1/reminders/${encodeURIComponent(reminderId)}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ remindAt: iso, status: "upcoming" }),
    });
    if (res.ok) {
      notify(t("reminders.scheduledToast"), "success");
      await loadReminders();
    } else {
      notify(t("reminders.scheduleFailed"), "error");
    }
  };

  const handleDismiss = async (reminderId: string) => {
    const res = await fetch(`/api/v1/reminders/${encodeURIComponent(reminderId)}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "dismissed" }),
    });
    if (res.ok) {
      notify(t("reminders.dismissedToast"), "info");
      await loadReminders();
    }
  };

  const handleDelete = async (reminderId: string) => {
    const res = await fetch(`/api/v1/reminders/${encodeURIComponent(reminderId)}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (res.ok) {
      notify(t("reminders.deletedToast"), "info");
      await loadReminders();
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-accent" />
              {t("reminders.title")}
            </CardTitle>
            <CardDescription>
              {t("reminders.descPrefix")}{" "}
              <Link to="/settings" className="text-accent hover:underline">
                {t("nav.settings")}
              </Link>
              .
            </CardDescription>
          </div>
          <div className="inline-flex gap-1 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-1">
            {(
              [
                { id: "upcoming", label: t("reminders.tabUpcoming") },
                ...(hasUnscheduledLegacy || bucket === "needs_scheduling"
                  ? [{ id: "needs_scheduling" as const, label: t("reminders.tabNeedsScheduling") }]
                  : []),
                { id: "history", label: t("reminders.tabHistory") },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBucket(tab.id)}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  bucket === tab.id
                    ? "bg-accent-active text-accent-ink shadow-sm"
                    : "text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>

      <CardContent>
        {loading ? (
          <Skeleton className="h-20 w-full rounded-xl" />
        ) : reminders.length === 0 ? (
          <p className="text-xs text-ink-muted">
            {bucket === "upcoming"
              ? t("reminders.emptyUpcoming")
              : bucket === "needs_scheduling"
                ? t("reminders.emptyNeedsScheduling")
                : t("reminders.emptyHistory")}
          </p>
        ) : (
          <div className="space-y-2.5">
            {reminders.map((rem) => (
              <div
                key={rem.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-4 py-3 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={
                        rem.mediaItem.mediaType === "tv_show"
                          ? `/tv/${rem.mediaItemId}`
                          : `/movies/${rem.mediaItemId}`
                      }
                      className="truncate text-sm font-semibold text-ink hover:text-accent-hover"
                    >
                      {rem.mediaItem.title}
                    </Link>
                    {rem.scope === "episode" && rem.episode && (
                      <Badge variant="neutral">
                        S{String(rem.episode.seasonNumber).padStart(2, "0")}E
                        {String(rem.episode.episodeNumber).padStart(2, "0")}
                        {rem.episode.name ? ` · ${rem.episode.name}` : ""}
                      </Badge>
                    )}
                    {rem.scope === "season" && rem.seasonNumber !== null && (
                      <Badge variant="neutral">
                        {t("reminders.scopeSeasonLabel", { season: rem.seasonNumber })}
                      </Badge>
                    )}
                    {rem.scope === "media" && rem.mediaItem.mediaType === "tv_show" && (
                      <Badge variant="neutral">{t("reminders.scopeWholeSeriesBadge")}</Badge>
                    )}
                    <Badge
                      variant={
                        rem.status === "upcoming"
                          ? "accent"
                          : rem.status === "needs_scheduling"
                            ? "warning"
                            : "neutral"
                      }
                    >
                      {rem.status === "upcoming"
                        ? t("reminders.tabUpcoming")
                        : rem.status === "needs_scheduling"
                          ? t("reminders.tabNeedsScheduling")
                          : t("reminders.tabHistory")}
                    </Badge>
                  </div>
                  {rem.note && <p className="text-ink-subtle">{rem.note}</p>}
                  <p className="text-ink-muted tabular-nums">
                    {t("reminders.triggerSummary", {
                      offset:
                        rem.offsetDays === -1
                          ? t("reminders.offsetDayBefore")
                          : rem.offsetDays === -3
                            ? t("reminders.offsetThreeDaysBefore")
                            : rem.offsetDays === -7
                              ? t("reminders.offsetWeekBefore")
                              : rem.offsetDays === 1
                                ? t("reminders.offsetDayAfter")
                                : t("reminders.offsetOnRelease"),
                      time: rem.notifyTime ?? "09:00",
                    })}
                  </p>
                  {rem.remindAt && (
                    <p className="text-ink-muted tabular-nums">
                      {t("reminders.scheduledAt", {
                        date: new Date(rem.remindAt).toLocaleString(locale),
                      })}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {rem.status === "needs_scheduling" && (
                    <>
                      <DateTimePicker
                        aria-label={t("reminders.scheduleAria", { title: rem.mediaItem.title })}
                        value={scheduleInputs[rem.id] ?? ""}
                        locale={locale}
                        onChange={(val) =>
                          setScheduleInputs((prev) => ({ ...prev, [rem.id]: val }))
                        }
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={!scheduleInputs[rem.id]}
                        onClick={() => void handleSchedule(rem.id)}
                      >
                        <CalendarClock className="h-3.5 w-3.5" />
                        {t("reminders.scheduleBtn")}
                      </Button>
                    </>
                  )}
                  {rem.status === "upcoming" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleDismiss(rem.id)}
                    >
                      <Check className="h-3.5 w-3.5" />
                      {t("reminders.dismissBtn")}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-state-crimson-soft"
                    aria-label={t("reminders.deleteAria", { title: rem.mediaItem.title })}
                    onClick={() => void handleDelete(rem.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
