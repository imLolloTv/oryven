import { OryvenApiError } from "@oryven/api-client";
import type { CalendarReleaseItem } from "@oryven/shared";
import {
  Badge,
  Button,
  buttonVariants,
  Card,
  CardContent,
  cn,
  EmptyState,
  Skeleton,
  Tabs,
} from "@oryven/ui";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Compass,
  Film,
  List,
  Tv,
} from "lucide-react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MediaRemindersPanel } from "../components/notifications/MediaRemindersPanel.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";
import { mediaDetailPath } from "../lib/media.ts";
import { useRealtimeRefresh } from "../realtime/RealtimeContext.tsx";

type CalendarView = "agenda" | "month";

const CALENDAR_VIEW_STORAGE_KEY = "oryven.calendar.view";

function readStoredCalendarView(): CalendarView {
  try {
    const saved = window.localStorage.getItem(CALENDAR_VIEW_STORAGE_KEY);
    if (saved === "month" || saved === "agenda") return saved;
  } catch {
    // ignore storage errors
  }
  return "agenda";
}

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function monthRange(year: number, monthIndex: number): { from: string; to: string } {
  const first = new Date(year, monthIndex, 1);
  const last = new Date(year, monthIndex + 1, 0);
  return { from: toIsoDate(first), to: toIsoDate(last) };
}

function formatDayHeading(iso: string, locale: string, todayLabel: string): string {
  const today = toIsoDate(new Date());
  const d = new Date(`${iso}T12:00:00`);
  const formatted = d.toLocaleDateString(locale, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  if (iso === today) return `${todayLabel} · ${formatted}`;
  return formatted;
}

export function CalendarPage() {
  const { markSessionExpired } = useAuth();
  const { t, locale, formatNumber, formatPlural, formatApiError } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const now = useMemo(() => new Date(), []);

  const [savedView, setSavedView] = useState<CalendarView>(() => readStoredCalendarView());
  const urlViewParam = searchParams.get("view");
  const view: CalendarView =
    urlViewParam === "month" || urlViewParam === "agenda" ? urlViewParam : savedView;
  const cursorYear = useMemo(() => {
    const parsed = Number(searchParams.get("year"));
    return Number.isInteger(parsed) && parsed >= 1900 && parsed <= 2100
      ? parsed
      : now.getFullYear();
  }, [searchParams, now]);
  const cursorMonth = useMemo(() => {
    const parsed = Number(searchParams.get("month"));
    return Number.isInteger(parsed) && parsed >= 1 && parsed <= 12 ? parsed - 1 : now.getMonth();
  }, [searchParams, now]);

  const updateCalendarParams = (next: { view?: CalendarView; year?: number; month?: number }) => {
    const nextView = next.view ?? view;
    const nextYear = next.year ?? cursorYear;
    const nextMonth = next.month ?? cursorMonth;
    if (next.view) {
      setSavedView(next.view);
      try {
        window.localStorage.setItem(CALENDAR_VIEW_STORAGE_KEY, next.view);
      } catch {
        // ignore storage errors
      }
    }
    const params: Record<string, string> = {};
    if (nextView !== "agenda") params.view = nextView;
    if (nextYear !== now.getFullYear() || nextMonth !== now.getMonth()) {
      params.year = String(nextYear);
      params.month = String(nextMonth + 1);
    }
    setSearchParams(params, { replace: true });
  };

  const setView = (nextView: CalendarView) => updateCalendarParams({ view: nextView });

  const [items, setItems] = useState<CalendarReleaseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [monthDirection, setMonthDirection] = useState<1 | -1>(1);
  const [error, setError] = useState<string | null>(null);

  const range = useMemo(() => monthRange(cursorYear, cursorMonth), [cursorYear, cursorMonth]);

  const loadCalendar = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
      }
      setError(null);
      try {
        const res = await apiClient.getCalendar(range);
        setItems(res.items);
      } catch (err) {
        if (err instanceof OryvenApiError && err.status === 401) {
          markSessionExpired();
          return;
        }
        setError(formatApiError(err, t("calendar.loadFailed")));
      } finally {
        setLoading(false);
        setHasLoadedOnce(true);
      }
    },
    [range, markSessionExpired, t, formatApiError],
  );

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar]);

  useRealtimeRefresh(
    ["calendar", "library"],
    useCallback(() => {
      void loadCalendar(true);
    }, [loadCalendar]),
  );

  const shiftMonth = (delta: number) => {
    setMonthDirection(delta >= 0 ? 1 : -1);
    const d = new Date(cursorYear, cursorMonth + delta, 1);
    updateCalendarParams({ year: d.getFullYear(), month: d.getMonth() });
  };

  const resetToday = () => {
    const today = new Date();
    const targetOrdinal = today.getFullYear() * 12 + today.getMonth();
    const currentOrdinal = cursorYear * 12 + cursorMonth;
    setMonthDirection(targetOrdinal >= currentOrdinal ? 1 : -1);
    updateCalendarParams({ year: today.getFullYear(), month: today.getMonth() });
  };

  const monthKey = `${cursorYear}-${cursorMonth}`;

  const monthLabel = new Date(cursorYear, cursorMonth, 1).toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
  });

  const groupedByDate = useMemo(() => {
    const map = new Map<string, CalendarReleaseItem[]>();
    for (const item of items) {
      const list = map.get(item.date) ?? [];
      list.push(item);
      map.set(item.date, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [items]);

  const monthGridCells = useMemo(() => {
    const firstDay = new Date(cursorYear, cursorMonth, 1);
    const daysInMonth = new Date(cursorYear, cursorMonth + 1, 0).getDate();
    // Monday-first grid (0 = Mon ... 6 = Sun)
    const leadingBlanks = (firstDay.getDay() + 6) % 7;
    const byDate = new Map<string, CalendarReleaseItem[]>();
    for (const item of items) {
      const list = byDate.get(item.date) ?? [];
      list.push(item);
      byDate.set(item.date, list);
    }

    const cells: Array<{
      iso: string | null;
      day: number | null;
      releases: CalendarReleaseItem[];
    }> = [];
    for (let i = 0; i < leadingBlanks; i++) {
      cells.push({ iso: null, day: null, releases: [] });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = toIsoDate(new Date(cursorYear, cursorMonth, day));
      cells.push({ iso, day, releases: byDate.get(iso) ?? [] });
    }
    return cells;
  }, [cursorYear, cursorMonth, items]);

  const todayIso = toIsoDate(new Date());

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-ink/[0.09] pb-5 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {t("calendar.releasesTab")}
          </h1>
          <p className="text-sm text-ink-secondary">{t("calendar.subtitle")}</p>
        </div>

        <Tabs
          ariaLabel={t("calendar.title")}
          value={view}
          onChange={setView}
          items={[
            {
              value: "agenda",
              label: t("calendar.agendaView"),
              icon: <List className="h-3.5 w-3.5" />,
            },
            {
              value: "month",
              label: t("calendar.monthView"),
              icon: <CalendarIcon className="h-3.5 w-3.5" />,
            },
          ]}
        />
      </header>

      {/* Month Navigator */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/[0.09] bg-canvas-subtle px-4 py-3">
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            aria-label={t("calendar.prevMonth")}
            onClick={() => shiftMonth(-1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="relative min-w-[160px] overflow-hidden text-center">
            <AnimatePresence mode="wait" initial={false} custom={monthDirection}>
              <m.span
                key={monthKey}
                custom={monthDirection}
                initial={{ opacity: 0, x: monthDirection * 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: monthDirection * -14 }}
                transition={{ duration: 0.18, ease: [0.19, 1, 0.22, 1] }}
                className="block text-sm font-semibold capitalize text-ink"
              >
                {monthLabel}
              </m.span>
            </AnimatePresence>
          </div>
          <Button
            size="sm"
            variant="ghost"
            aria-label={t("calendar.nextMonth")}
            onClick={() => shiftMonth(1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="neutral">
            {formatPlural(items.length, {
              one: t("calendar.releaseCountOne"),
              other: t("calendar.releaseCountOther", { count: formatNumber(items.length) }),
            })}
          </Badge>
          <Button size="sm" variant="secondary" onClick={resetToday}>
            {t("calendar.today")}
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-state-crimson/35 bg-state-crimson/10 p-4 text-xs text-state-crimson-pale"
        >
          <span>{error}</span>
          <Button size="sm" variant="secondary" onClick={() => void loadCalendar()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {loading && !hasLoadedOnce ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
        </div>
      ) : (
        <div className="overflow-x-clip">
          <AnimatePresence mode="wait" initial={false} custom={monthDirection}>
            <m.div
              key={`${monthKey}-${view}`}
              custom={monthDirection}
              initial={{ opacity: 0, x: monthDirection * 28 }}
              animate={{ opacity: loading ? 0.65 : 1, x: 0 }}
              exit={{ opacity: 0, x: monthDirection * -28 }}
              transition={{ duration: 0.22, ease: [0.19, 1, 0.22, 1] }}
            >
              {items.length === 0 && view === "agenda" ? (
                <EmptyState
                  icon={<CalendarIcon className="h-5 w-5" />}
                  title={t("calendar.emptyTitle")}
                  description={t("calendar.emptyDesc")}
                  action={
                    <Link
                      to="/discover"
                      className={buttonVariants({ variant: "secondary", size: "sm" })}
                    >
                      <Compass className="h-3.5 w-3.5" />
                      {t("home.exploreDiscover")}
                    </Link>
                  }
                />
              ) : view === "agenda" ? (
                <div className="space-y-5">
                  {groupedByDate.map(([date, dayItems]) => (
                    <section key={date} className="space-y-2.5">
                      <h2 className="border-b border-ink/[0.08] pb-1.5 text-xs font-semibold tracking-wider text-ink uppercase tabular-nums">
                        {formatDayHeading(date, locale, t("calendar.today"))}
                      </h2>
                      <div className="space-y-2">
                        {dayItems.map((entry) => (
                          <Link
                            key={entry.id}
                            to={mediaDetailPath(entry.mediaItemId, entry.mediaType)}
                            className="block"
                          >
                            <Card className="transition-colors hover:border-ink/40">
                              <CardContent className="flex items-center justify-between gap-4 pt-4">
                                <div className="flex min-w-0 items-center gap-3.5">
                                  <div className="h-14 w-10 shrink-0 overflow-hidden rounded-lg bg-canvas-subtle">
                                    {entry.posterUrl && (
                                      <img
                                        src={entry.posterUrl}
                                        alt={entry.title}
                                        loading="lazy"
                                        decoding="async"
                                        className="h-full w-full object-cover"
                                      />
                                    )}
                                  </div>
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="truncate text-sm font-semibold text-ink">
                                        {entry.title}
                                      </span>
                                      {entry.episodeLabel && (
                                        <Badge variant="accent">{entry.episodeLabel}</Badge>
                                      )}
                                    </div>
                                    {entry.episodeTitle && (
                                      <p className="truncate text-xs text-ink-secondary">
                                        {entry.episodeTitle}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                <div className="flex shrink-0 items-center gap-2">
                                  <Badge variant="neutral">
                                    {entry.mediaType === "tv_show" ? (
                                      <>
                                        <Tv className="h-3 w-3" />
                                        {t("calendar.episodeBadge")}
                                      </>
                                    ) : (
                                      <>
                                        <Film className="h-3 w-3" />
                                        {t("common.movie")}
                                      </>
                                    )}
                                  </Badge>
                                </div>
                              </CardContent>
                            </Card>
                          </Link>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              ) : (
                /* Month Grid View */
                <div className="overflow-x-auto">
                  <div className="min-w-[640px] space-y-1.5">
                    <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold tracking-wider text-ink-muted uppercase">
                      {[0, 1, 2, 3, 4, 5, 6].map((offset) => {
                        // 2024-01-01 is a Monday
                        const label = new Date(Date.UTC(2024, 0, 1 + offset)).toLocaleDateString(
                          locale,
                          {
                            weekday: "short",
                            timeZone: "UTC",
                          },
                        );
                        return (
                          <div key={offset} className="py-1">
                            {label}
                          </div>
                        );
                      })}
                    </div>
                    <div className="grid grid-cols-7 gap-1.5">
                      {monthGridCells.map((cell, idx) => (
                        <div
                          key={cell.iso ?? `blank-${idx}`}
                          className={cn(
                            "min-h-[100px] rounded-xl border p-2",
                            cell.iso
                              ? cell.iso === todayIso
                                ? "border-ink/60 bg-ink/10"
                                : "border-ink/[0.08] bg-canvas-subtle"
                              : "border-transparent bg-transparent",
                          )}
                        >
                          {cell.day !== null && (
                            <>
                              <div
                                className={cn(
                                  "mb-1.5 text-xs font-medium tabular-nums",
                                  cell.iso === todayIso ? "text-ink" : "text-ink-secondary",
                                )}
                              >
                                {cell.day}
                              </div>
                              <div className="space-y-1">
                                {cell.releases.slice(0, 3).map((rel) => (
                                  <Link
                                    key={rel.id}
                                    to={mediaDetailPath(rel.mediaItemId, rel.mediaType)}
                                    className="block truncate rounded-md bg-ink/[0.06] px-1.5 py-0.5 text-[11px] text-ink transition-colors hover:bg-ink/25"
                                    title={`${rel.title}${rel.episodeLabel ? ` ${rel.episodeLabel}` : ""}`}
                                  >
                                    {rel.episodeLabel ? `${rel.episodeLabel} ` : ""}
                                    {rel.title}
                                  </Link>
                                ))}
                                {cell.releases.length > 3 && (
                                  <div className="px-1 text-[10px] text-ink-secondary tabular-nums">
                                    {t("calendar.moreCount", { count: cell.releases.length - 3 })}
                                  </div>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </m.div>
          </AnimatePresence>
        </div>
      )}

      <MediaRemindersPanel />
    </div>
  );
}
