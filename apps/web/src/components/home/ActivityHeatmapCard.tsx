import type { ActivityEntry, StatisticsDailyActivityBucket } from "@oryven/shared";
import { AnimatedNumber, Badge, Card, CardContent, CardHeader, CardTitle } from "@oryven/ui";
import { ArrowRight, Flame } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext.tsx";

export interface ActivityHeatmapServerStats {
  totalMinutes: number;
  currentStreakDays: number;
  longestStreakDays: number;
  activeDays: number;
}

export interface ActivityHeatmapCardProps {
  activities: ActivityEntry[];
  dailyActivity?: StatisticsDailyActivityBucket[] | null;
  completedCount: number;
  serverStats?: ActivityHeatmapServerStats | null;
  loading?: boolean;
}

interface DayCell {
  dateKey: string;
  count: number;
  minutes: number;
  label: string;
}

function toUtcDateKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function ActivityHeatmapCard({
  activities,
  dailyActivity = null,
  completedCount,
  serverStats = null,
  loading = false,
}: ActivityHeatmapCardProps) {
  const { t } = useI18n();
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [hoveredDay, setHoveredDay] = useState<DayCell | null>(null);

  useEffect(() => {
    if (!loading && scrollContainerRef.current) {
      scrollContainerRef.current.scrollLeft = scrollContainerRef.current.scrollWidth;
    }
  }, [loading]);

  const stats = useMemo(() => {
    const countByDay = new Map<string, number>();
    const minutesByDay = new Map<string, number>();
    let totalMinutes = 0;

    if (dailyActivity && dailyActivity.length > 0) {
      for (const bucket of dailyActivity) {
        countByDay.set(bucket.date, (countByDay.get(bucket.date) ?? 0) + bucket.watches);
        minutesByDay.set(bucket.date, (minutesByDay.get(bucket.date) ?? 0) + bucket.minutes);
        totalMinutes += bucket.minutes;
      }
    } else if (!dailyActivity) {
      for (const act of activities) {
        const mins = act.episode ? 45 : 110;
        if (act.watchedAt) {
          const dt = new Date(act.watchedAt);
          if (!Number.isNaN(dt.getTime())) {
            const key = toUtcDateKey(dt);
            countByDay.set(key, (countByDay.get(key) ?? 0) + 1);
            minutesByDay.set(key, (minutesByDay.get(key) ?? 0) + mins);
          }
        }
        totalMinutes += mins;
      }
    }

    // Build last 52 weeks (364 days) ending today (UTC aligned with server daily buckets)
    const now = new Date();
    const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const totalDays = 364;
    const days: DayCell[] = [];
    let activeDays = 0;
    let longestStreak = 0;
    let runningStreak = 0;

    for (let i = totalDays - 1; i >= 0; i--) {
      const d = new Date(todayUtc);
      d.setUTCDate(todayUtc.getUTCDate() - i);
      const key = toUtcDateKey(d);
      const count = countByDay.get(key) ?? 0;
      const minutes = minutesByDay.get(key) ?? 0;
      if (count > 0) {
        activeDays += 1;
        runningStreak += 1;
        if (runningStreak > longestStreak) longestStreak = runningStreak;
      } else {
        runningStreak = 0;
      }
      days.push({
        dateKey: key,
        count,
        minutes,
        label: `${key}: ${count}`,
      });
    }

    // Current streak (counting back from today or yesterday)
    let currentStreak = 0;
    for (let i = days.length - 1; i >= 0; i--) {
      if ((days[i]?.count ?? 0) > 0) {
        currentStreak += 1;
      } else if (i !== days.length - 1) {
        break;
      }
    }

    // Group into 52 columns of 7 days
    const weeks: DayCell[][] = [];
    for (let w = 0; w < 52; w++) {
      weeks.push(days.slice(w * 7, w * 7 + 7));
    }

    return {
      weeks,
      activeDays: dailyActivity ? activeDays : serverStats ? serverStats.activeDays : activeDays,
      longestStreak: serverStats ? serverStats.longestStreakDays : longestStreak,
      currentStreak: serverStats ? serverStats.currentStreakDays : currentStreak,
      totalHours: Math.round((serverStats ? serverStats.totalMinutes : totalMinutes) / 60),
    };
  }, [activities, dailyActivity, serverStats]);

  const cellTone = (count: number) => {
    if (count <= 0) return "bg-ink/[0.06] hover:bg-ink/[0.14]";
    if (count === 1) return "bg-accent/35 hover:bg-accent/50";
    if (count <= 3) return "bg-accent/65 hover:bg-accent/80";
    return "bg-accent hover:bg-accent-hover";
  };

  return (
    <Card className="min-w-0 overflow-hidden">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CardTitle className="text-base">{t("home.yourActivity")}</CardTitle>
            {stats.currentStreak > 0 && (
              <Badge variant="accent">
                <Flame aria-hidden="true" className="h-3 w-3" />
                {stats.currentStreak}d
              </Badge>
            )}
          </div>
          <Link
            to="/statistics"
            className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-ink transition-colors hover:text-accent-hover"
          >
            <span>{t("nav.statistics")}</span>
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
          </Link>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5 transition-colors hover:border-ink/[0.14]">
            <div className="text-[11px] text-ink-secondary">{t("home.finished")}</div>
            <div className="mt-0.5 text-lg font-semibold text-ink tabular-nums">
              {loading ? "—" : <AnimatedNumber value={completedCount} />}
            </div>
          </div>
          <div className="rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5 transition-colors hover:border-ink/[0.14]">
            <div className="text-[11px] text-ink-secondary">{t("home.hoursLogged")}</div>
            <div className="mt-0.5 text-lg font-semibold text-ink tabular-nums">
              {loading ? (
                "—"
              ) : (
                <AnimatedNumber value={stats.totalHours} format={(n) => `${Math.round(n)}h`} />
              )}
            </div>
          </div>
          <div className="rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5 transition-colors hover:border-ink/[0.14]">
            <div className="text-[11px] text-ink-secondary">{t("home.activeDays")}</div>
            <div className="mt-0.5 text-lg font-semibold text-ink tabular-nums">
              {loading ? (
                "—"
              ) : (
                <>
                  <AnimatedNumber value={stats.activeDays} /> / 364
                </>
              )}
            </div>
          </div>
          <div className="rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5 transition-colors hover:border-ink/[0.14]">
            <div className="text-[11px] text-ink-secondary">{t("home.longestStreak")}</div>
            <div className="mt-0.5 text-lg font-semibold text-ink tabular-nums">
              {loading ? (
                "—"
              ) : (
                <AnimatedNumber value={stats.longestStreak} format={(n) => `${Math.round(n)}d`} />
              )}
            </div>
          </div>
        </div>

        <div className="min-w-0 space-y-2">
          <div
            ref={scrollContainerRef}
            role="img"
            aria-label={t("home.heatmapAria", {
              activeDays: stats.activeDays,
              totalHours: stats.totalHours,
              longestStreak: stats.longestStreak,
            })}
            onMouseLeave={() => setHoveredDay(null)}
            className="max-w-full overflow-x-auto pb-1"
          >
            <div className="inline-grid grid-flow-col gap-1">
              {stats.weeks.map((week, wIdx) => (
                <div key={week[0]?.dateKey ?? wIdx} className="grid grid-rows-7 gap-1">
                  {week.map((day) => (
                    <button
                      key={day.dateKey}
                      type="button"
                      title={day.label}
                      aria-label={day.label}
                      onMouseEnter={() => setHoveredDay(day)}
                      onFocus={() => setHoveredDay(day)}
                      className={`h-2.5 w-2.5 cursor-pointer rounded-[2px] transition-[transform,background-color] duration-150 hover:scale-125 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent ${cellTone(day.count)}`}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
            <div className="min-h-[16px] tabular-nums text-ink-secondary">
              {hoveredDay ? (
                <span>
                  <span className="font-medium text-ink">{hoveredDay.dateKey}</span>
                  {" · "}
                  {hoveredDay.count === 1
                    ? t("detail.watchCountOne", { count: hoveredDay.count })
                    : t("detail.watchCountMany", { count: hoveredDay.count })}
                  {hoveredDay.minutes > 0 ? ` · ${Math.round(hoveredDay.minutes)}m` : ""}
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-1.5">
              <span>{t("home.less")}</span>
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-ink/[0.06]" />
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-accent/35" />
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-accent/65" />
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-accent" />
              <span>{t("home.more")}</span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
