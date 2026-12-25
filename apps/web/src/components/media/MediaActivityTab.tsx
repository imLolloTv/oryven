import type { TvSeasonSummary } from "@oryven/shared";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, ProgressBar } from "@oryven/ui";
import { Clock, MonitorPlay, Repeat, Trash2 } from "lucide-react";
import { useMemo } from "react";
import { useI18n } from "../../i18n/I18nContext.tsx";
import {
  extractActivitySource,
  formatDisplayDateTime,
  formatEpisodeCode,
  formatRuntime,
} from "../../lib/media.ts";

export interface ActivityTimelineItem {
  id: string;
  watchedAt: string | null;
  watchedTimeKnown?: boolean;
  isRewatch: boolean;
  source?: string | null;
  notes: string | null;
  episode?: {
    seasonNumber: number;
    episodeNumber: number;
    name?: string | null;
  } | null;
}

export interface MediaActivityTabProps {
  mode: "movie" | "tv";
  activities: ActivityTimelineItem[];
  runtimeMinutes?: number | null;
  watchedEpisodes?: number;
  totalEpisodes?: number;
  seasons?: TvSeasonSummary[];
  onDeleteActivity?: (activityId: string) => Promise<void>;
}

export function MediaActivityTab({
  mode,
  activities,
  runtimeMinutes = null,
  watchedEpisodes = 0,
  totalEpisodes = 0,
  seasons = [],
  onDeleteActivity,
}: MediaActivityTabProps) {
  const { t, locale } = useI18n();

  const summary = useMemo(() => {
    let totalMinutes = 0;
    const timestamps: number[] = [];

    for (const act of activities) {
      totalMinutes += runtimeMinutes ?? (act.episode ? 45 : 110);
      if (act.watchedAt) {
        const ms = new Date(act.watchedAt).getTime();
        if (!Number.isNaN(ms)) timestamps.push(ms);
      }
    }

    let spanDays = 0;
    if (timestamps.length >= 2) {
      const min = Math.min(...timestamps);
      const max = Math.max(...timestamps);
      spanDays = Math.max(1, Math.round((max - min) / (1000 * 60 * 60 * 24)));
    } else if (timestamps.length === 1) {
      spanDays = 1;
    }

    const byMonth = new Map<string, ActivityTimelineItem[]>();
    for (const act of activities) {
      const dt = act.watchedAt ? new Date(act.watchedAt) : null;
      const key =
        !dt || Number.isNaN(dt.getTime())
          ? t("common.unknown")
          : dt.toLocaleDateString(locale, { month: "long", year: "numeric" });
      const list = byMonth.get(key) ?? [];
      list.push(act);
      byMonth.set(key, list);
    }

    return {
      totalMinutes,
      spanDays,
      months: Array.from(byMonth.entries()),
    };
  }, [activities, runtimeMinutes, locale, t]);

  return (
    <div className="space-y-6">
      {/* Summary KPIs */}
      <div className="grid grid-cols-3 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-ink-secondary">
              {mode === "tv" ? t("activityTab.episodes") : t("activityTab.watches")}
            </div>
            <div className="mt-1 text-xl font-semibold text-ink tabular-nums">
              {mode === "tv" ? `${watchedEpisodes}/${totalEpisodes}` : activities.length}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-ink-secondary">{t("activityTab.timeSpent")}</div>
            <div className="mt-1 text-xl font-semibold text-ink tabular-nums">
              {formatRuntime(summary.totalMinutes) ?? "0m"}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-ink-secondary">{t("activityTab.span")}</div>
            <div className="mt-1 text-xl font-semibold text-ink tabular-nums">
              {summary.spanDays > 0 ? `${summary.spanDays}d` : "—"}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Per-season completion bars for TV shows */}
      {mode === "tv" && seasons.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t("activityTab.seasonCoverage")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {seasons
              .filter((s) => s.seasonNumber > 0)
              .map((s) => {
                const pct =
                  s.episodeCount > 0 ? Math.round((s.watchedEpisodes / s.episodeCount) * 100) : 0;
                return (
                  <div key={s.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-ink">{s.name}</span>
                      <span className="text-ink-secondary tabular-nums">
                        {s.watchedEpisodes}/{s.episodeCount} ({pct}%)
                      </span>
                    </div>
                    <ProgressBar
                      value={pct}
                      label={t("detail.seasonCompletionAria", { name: s.name })}
                    />
                  </div>
                );
              })}
          </CardContent>
        </Card>
      )}

      {/* Chronological Timeline grouped by month */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Clock className="h-4 w-4 text-accent" />
            {t("activityTab.timeline")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {summary.months.length === 0 ? (
            <p className="text-xs text-ink-muted">{t("activityTab.empty")}</p>
          ) : (
            <div className="space-y-5">
              {summary.months.map(([monthLabel, items]) => (
                <div key={monthLabel} className="space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    {monthLabel} ({items.length})
                  </div>
                  <ul className="space-y-2">
                    {items.map((act) => {
                      const { source, cleanNotes } = extractActivitySource(act);
                      return (
                        <li
                          key={act.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium text-ink tabular-nums">
                                {formatDisplayDateTime(act.watchedAt, act.watchedTimeKnown)}
                              </span>
                              {act.episode && (
                                <Badge variant="info">
                                  {formatEpisodeCode(
                                    act.episode.seasonNumber,
                                    act.episode.episodeNumber,
                                  )}
                                </Badge>
                              )}
                              {act.episode?.name && (
                                <span className="truncate text-ink-secondary">
                                  {act.episode.name}
                                </span>
                              )}
                              {source && (
                                <Badge variant="neutral">
                                  <MonitorPlay className="h-2.5 w-2.5" />
                                  {source}
                                </Badge>
                              )}
                              {act.isRewatch && (
                                <Badge variant="accent">
                                  <Repeat className="h-2.5 w-2.5" />
                                  {t("history.rewatch")}
                                </Badge>
                              )}
                            </div>
                            {cleanNotes && <p className="text-ink-muted">{cleanNotes}</p>}
                          </div>
                          {onDeleteActivity && (
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={t("detail.deleteWatchEntryAria")}
                              onClick={() => void onDeleteActivity(act.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-state-crimson-soft" />
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
