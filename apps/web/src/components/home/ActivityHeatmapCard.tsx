import type { ActivityEntry } from "@oryven/shared";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@oryven/ui";
import { ArrowRight, Flame, LayoutGrid, Table2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext.tsx";

export interface ActivityHeatmapCardProps {
  activities: ActivityEntry[];
  completedCount: number;
  loading?: boolean;
}

interface DayCell {
  dateKey: string;
  count: number;
  label: string;
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function ActivityHeatmapCard({
  activities,
  completedCount,
  loading = false,
}: ActivityHeatmapCardProps) {
  const { t } = useI18n();
  const [viewMode, setViewMode] = useState<"chart" | "table">("chart");

  const stats = useMemo(() => {
    const countByDay = new Map<string, number>();
    let totalMinutes = 0;

    for (const act of activities) {
      if (act.watchedAt) {
        const dt = new Date(act.watchedAt);
        if (!Number.isNaN(dt.getTime())) {
          const key = toLocalDateKey(dt);
          countByDay.set(key, (countByDay.get(key) ?? 0) + 1);
        }
      }
      totalMinutes += act.episode ? 45 : 110;
    }

    // Build last 52 weeks (364 days) ending today
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const totalDays = 364;
    const days: DayCell[] = [];
    let activeDays = 0;
    let longestStreak = 0;
    let runningStreak = 0;

    for (let i = totalDays - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = toLocalDateKey(d);
      const count = countByDay.get(key) ?? 0;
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

    const recentActiveDays = days
      .filter((d) => d.count > 0)
      .slice(-14)
      .reverse();

    return {
      weeks,
      activeDays,
      longestStreak,
      currentStreak,
      totalHours: Math.round(totalMinutes / 60),
      totalLogs: activities.length,
      recentActiveDays,
    };
  }, [activities]);

  const cellTone = (count: number) => {
    if (count <= 0) return "bg-ink/[0.06]";
    if (count === 1) return "bg-accent/35";
    if (count <= 3) return "bg-accent/65";
    return "bg-accent";
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CardTitle className="text-base">{t("home.yourActivity")}</CardTitle>
            {stats.currentStreak > 0 && (
              <Badge variant="accent">
                <Flame className="h-3 w-3" />
                {stats.currentStreak}d
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-3">
            <div className="inline-flex rounded-lg border border-ink/[0.1] bg-canvas-subtle p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("chart")}
                className={
                  viewMode === "chart"
                    ? "inline-flex items-center gap-1 rounded-md bg-accent-active px-2.5 py-1 font-medium text-accent-ink"
                    : "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-ink-secondary hover:text-ink"
                }
              >
                <LayoutGrid className="h-3 w-3" />
                {t("home.chart")}
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={
                  viewMode === "table"
                    ? "inline-flex items-center gap-1 rounded-md bg-accent-active px-2.5 py-1 font-medium text-accent-ink"
                    : "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-ink-secondary hover:text-ink"
                }
              >
                <Table2 className="h-3 w-3" />
                {t("home.table")}
              </button>
            </div>
            <Link
              to="/statistics"
              className="inline-flex items-center gap-1 text-xs font-medium text-ink transition-colors hover:text-accent-hover"
            >
              <span>{t("nav.statistics")}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5">
            <div className="text-[11px] text-ink-secondary">{t("home.finished")}</div>
            <div className="mt-0.5 text-lg font-semibold text-ink tabular-nums">
              {loading ? "—" : completedCount.toLocaleString()}
            </div>
          </div>
          <div className="rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5">
            <div className="text-[11px] text-ink-secondary">{t("home.hoursLogged")}</div>
            <div className="mt-0.5 text-lg font-semibold text-ink tabular-nums">
              {loading ? "—" : `${stats.totalHours}h`}
            </div>
          </div>
          <div className="rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5">
            <div className="text-[11px] text-ink-secondary">{t("home.activeDays")}</div>
            <div className="mt-0.5 text-lg font-semibold text-ink tabular-nums">
              {loading ? "—" : `${stats.activeDays} / 364`}
            </div>
          </div>
          <div className="rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5">
            <div className="text-[11px] text-ink-secondary">{t("home.longestStreak")}</div>
            <div className="mt-0.5 text-lg font-semibold text-ink tabular-nums">
              {loading ? "—" : `${stats.longestStreak}d`}
            </div>
          </div>
        </div>

        {viewMode === "chart" ? (
          <div className="space-y-2">
            <div className="overflow-x-auto pb-1">
              <div className="inline-grid grid-flow-col gap-1">
                {stats.weeks.map((week, wIdx) => (
                  <div key={week[0]?.dateKey ?? wIdx} className="grid grid-rows-7 gap-1">
                    {week.map((day) => (
                      <div
                        key={day.dateKey}
                        title={day.label}
                        className={`h-2.5 w-2.5 rounded-[2px] ${cellTone(day.count)}`}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-end gap-1.5 text-[11px] text-ink-muted">
              <span>{t("home.less")}</span>
              <span className="h-2.5 w-2.5 rounded-[2px] bg-ink/[0.06]" />
              <span className="h-2.5 w-2.5 rounded-[2px] bg-accent/35" />
              <span className="h-2.5 w-2.5 rounded-[2px] bg-accent/65" />
              <span className="h-2.5 w-2.5 rounded-[2px] bg-accent" />
              <span>{t("home.more")}</span>
            </div>
          </div>
        ) : stats.recentActiveDays.length === 0 ? (
          <p className="text-xs text-ink-muted">{t("home.noRecentActivityDays")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-ink/[0.08] text-ink-muted">
                  <th className="py-1.5 font-medium">{t("home.date")}</th>
                  <th className="py-1.5 text-right font-medium">{t("home.watchesCount")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/[0.06]">
                {stats.recentActiveDays.map((row) => (
                  <tr key={row.dateKey}>
                    <td className="py-1.5 text-ink tabular-nums">{row.dateKey}</td>
                    <td className="py-1.5 text-right font-medium text-ink tabular-nums">
                      {row.count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
