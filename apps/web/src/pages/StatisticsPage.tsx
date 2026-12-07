import { OryvenApiError } from "@oryven/api-client";
import type { GoalMetric, GoalPeriod, StatisticsOverviewResponse } from "@oryven/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  EmptyState,
  Input,
  ProgressBar,
  Select,
  Skeleton,
  useToast,
} from "@oryven/ui";
import {
  AlertCircle,
  BarChart3,
  Clock,
  Film,
  Flame,
  Plus,
  Repeat,
  Star,
  Target,
  Trash2,
  Tv,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext.tsx";
import { apiClient } from "../lib/api.ts";

function formatWatchDuration(totalMinutes: number): string {
  if (totalMinutes <= 0) return "0m";
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

const METRIC_LABELS: Record<GoalMetric, string> = {
  movies_watched: "Movies watched",
  episodes_watched: "Episodes watched",
  hours_watched: "Hours watched",
};

export function StatisticsPage() {
  const { markSessionExpired } = useAuth();
  const { notify } = useToast();
  const currentYear = new Date().getFullYear();

  const [selectedYear, setSelectedYear] = useState<string>("all");
  const [data, setData] = useState<StatisticsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create goal modal state
  const [goalOpen, setGoalOpen] = useState(false);
  const [goalTitle, setGoalTitle] = useState("");
  const [goalMetric, setGoalMetric] = useState<GoalMetric>("movies_watched");
  const [goalPeriod, setGoalPeriod] = useState<GoalPeriod>("yearly");
  const [goalTarget, setGoalTarget] = useState("24");
  const [goalYear, setGoalYear] = useState(String(currentYear));
  const [goalMonth, setGoalMonth] = useState(String(new Date().getMonth() + 1));
  const [savingGoal, setSavingGoal] = useState(false);
  const [deletingGoalId, setDeletingGoalId] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const yearNum = selectedYear === "all" ? undefined : Number.parseInt(selectedYear, 10);
      const res = await apiClient.getStatistics(yearNum ? { year: yearNum } : undefined);
      setData(res);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load statistics.");
    } finally {
      setLoading(false);
    }
  }, [selectedYear, markSessionExpired]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const handleCreateGoal = async (event: FormEvent) => {
    event.preventDefault();
    const targetNum = Number.parseInt(goalTarget, 10);
    const yearNum = Number.parseInt(goalYear, 10);
    const monthNum = Number.parseInt(goalMonth, 10);
    if (!goalTitle.trim() || !Number.isFinite(targetNum) || targetNum < 1) return;

    setSavingGoal(true);
    try {
      await apiClient.createGoal({
        title: goalTitle.trim(),
        metric: goalMetric,
        period: goalPeriod,
        targetValue: targetNum,
        periodYear: Number.isFinite(yearNum) ? yearNum : currentYear,
        periodMonth: goalPeriod === "monthly" && Number.isFinite(monthNum) ? monthNum : null,
      });
      setGoalTitle("");
      setGoalOpen(false);
      notify("Watching goal created.", "success");
      await loadStats();
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      notify(err instanceof Error ? err.message : "Failed to create goal.", "error");
    } finally {
      setSavingGoal(false);
    }
  };

  const handleDeleteGoal = async (goalId: string) => {
    setDeletingGoalId(goalId);
    try {
      await apiClient.deleteGoal(goalId);
      notify("Goal removed.", "info");
      await loadStats();
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      notify(err instanceof Error ? err.message : "Failed to delete goal.", "error");
    } finally {
      setDeletingGoalId(null);
    }
  };

  const maxMonthlyWatches = Math.max(
    1,
    ...(data?.monthlyTimeline.map((m) => m.moviesWatched + m.episodesWatched) ?? [1]),
  );
  const maxGenreWatches = Math.max(1, ...(data?.topGenres.map((g) => g.watchCount) ?? [1]));

  return (
    <div className="space-y-8">
      <header className="flex flex-col justify-between gap-4 border-b border-ink/[0.09] pb-5 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Statistics</h1>
          <p className="text-sm text-ink-secondary">
            Private consumption insights, watch time, streaks, genres, and personal goals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Select
            aria-label="Filter statistics by year"
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="w-36"
          >
            <option value="all">All Time</option>
            {[currentYear, currentYear - 1, currentYear - 2].map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </Select>
          <Button onClick={() => setGoalOpen(true)}>
            <Plus className="h-4 w-4" />
            New goal
          </Button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-state-crimson/35 bg-state-crimson/10 p-4 text-sm text-state-crimson-pale"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-state-crimson-soft" />
            <span>{error}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={() => void loadStats()}>
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {["s1", "s2", "s3", "s4"].map((k) => (
              <Skeleton key={k} className="h-28 w-full rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : data ? (
        <>
          <section aria-label="Key metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="pt-5">
                <div className="flex items-center justify-between text-xs text-ink-secondary">
                  <span>Watch Time</span>
                  <Clock className="h-4 w-4 text-ink" />
                </div>
                <div className="mt-2 text-2xl font-semibold text-ink tabular-nums">
                  {formatWatchDuration(data.watchTime.totalMinutes)}
                </div>
                <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                  Movies {formatWatchDuration(data.watchTime.movieMinutes)} · TV{" "}
                  {formatWatchDuration(data.watchTime.tvMinutes)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-5">
                <div className="flex items-center justify-between text-xs text-ink-secondary">
                  <span>Logged Watches</span>
                  <BarChart3 className="h-4 w-4 text-state-emerald" />
                </div>
                <div className="mt-2 text-2xl font-semibold text-ink tabular-nums">
                  {data.counts.totalWatches}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-secondary tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <Film className="h-3 w-3" /> {data.counts.movieWatches}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Tv className="h-3 w-3" /> {data.counts.episodeWatches}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Repeat className="h-3 w-3" /> {data.counts.rewatches}
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-5">
                <div className="flex items-center justify-between text-xs text-ink-secondary">
                  <span>Watch Streak</span>
                  <Flame className="h-4 w-4 text-ink" />
                </div>
                <div className="mt-2 text-2xl font-semibold text-ink tabular-nums">
                  {data.streaks.currentStreakDays}{" "}
                  {data.streaks.currentStreakDays === 1 ? "day" : "days"}
                </div>
                <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                  Longest: {data.streaks.longestStreakDays}d · {data.streaks.activeDays}{" "}
                  {data.streaks.activeDays === 1 ? "active day" : "active days"}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="pt-5">
                <div className="flex items-center justify-between text-xs text-ink-secondary">
                  <span>Library &amp; Ratings</span>
                  <Star className="h-4 w-4 text-ink" />
                </div>
                <div className="mt-2 text-2xl font-semibold text-ink tabular-nums">
                  {data.counts.averageRating !== null
                    ? `${data.counts.averageRating.toFixed(1)} / 10`
                    : "—"}
                </div>
                <p className="mt-1 text-xs text-ink-secondary tabular-nums">
                  {data.counts.libraryMovies} {data.counts.libraryMovies === 1 ? "film" : "films"} ·{" "}
                  {data.counts.libraryTvShows} series · {data.counts.completedSeasons}{" "}
                  {data.counts.completedSeasons === 1 ? "season" : "seasons"} finished
                </p>
              </CardContent>
            </Card>
          </section>

          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Target className="h-4 w-4 text-ink" />
                  Personal Goals
                </CardTitle>
                <CardDescription>
                  Track monthly or yearly targets across films, episodes, and watch hours.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {data.goals.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Target className="h-5 w-5" />}
                  title="No personal goals yet"
                  description="Set a yearly film target or monthly episode milestone to track your pace."
                />
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {data.goals.map((goal) => (
                    <div
                      key={goal.id}
                      className="space-y-3 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-ink">{goal.title}</h3>
                            <Badge variant="neutral">
                              {goal.period === "monthly" && goal.periodMonth
                                ? `${goal.periodYear}-${String(goal.periodMonth).padStart(2, "0")}`
                                : String(goal.periodYear)}
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-xs text-ink-secondary">
                            {METRIC_LABELS[goal.metric]}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={deletingGoalId === goal.id}
                          aria-label={`Delete goal ${goal.title}`}
                          onClick={() => void handleDeleteGoal(goal.id)}
                          className="text-state-crimson-soft hover:bg-state-crimson/15 hover:text-ink"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="font-medium text-ink-subtle">
                            {goal.currentValue} / {goal.targetValue}
                          </span>
                          <span className="font-semibold text-ink">
                            {goal.completionPercentage}%
                          </span>
                        </div>
                        <ProgressBar
                          value={goal.completionPercentage}
                          label={`${goal.title} progress`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Monthly Timeline</CardTitle>
                <CardDescription>
                  Logged movie and episode watches across recent months (UTC).
                </CardDescription>
              </CardHeader>
              <CardContent>
                {data.monthlyTimeline.length === 0 ? (
                  <p className="text-sm text-ink-secondary">
                    Log watches in your library to populate your monthly timeline.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {data.monthlyTimeline.map((bucket) => {
                      const total = bucket.moviesWatched + bucket.episodesWatched;
                      const widthPct = Math.max(4, Math.round((total / maxMonthlyWatches) * 100));
                      return (
                        <div key={bucket.month} className="space-y-1">
                          <div className="flex items-center justify-between text-xs tabular-nums">
                            <span className="font-medium text-ink">{bucket.month}</span>
                            <span className="text-ink-secondary">
                              {total} {total === 1 ? "watch" : "watches"} ({bucket.moviesWatched}m /{" "}
                              {bucket.episodesWatched}e) ·{" "}
                              {formatWatchDuration(bucket.minutesWatched)}
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-ink/[0.08]">
                            <div
                              className="h-full rounded-full bg-ink"
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Top Genres</CardTitle>
                <CardDescription>Most watched genres in your history.</CardDescription>
              </CardHeader>
              <CardContent>
                {data.topGenres.length === 0 ? (
                  <p className="text-sm text-ink-secondary">No genre history recorded yet.</p>
                ) : (
                  <div className="space-y-3">
                    {data.topGenres.map((genre) => {
                      const widthPct = Math.max(
                        6,
                        Math.round((genre.watchCount / maxGenreWatches) * 100),
                      );
                      return (
                        <div key={genre.slug} className="space-y-1">
                          <div className="flex items-center justify-between text-xs tabular-nums">
                            <span className="font-medium text-ink">{genre.name}</span>
                            <span className="text-ink-secondary">
                              {genre.watchCount} · {formatWatchDuration(genre.minutesWatched)}
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-ink/[0.08]">
                            <div
                              className="h-full rounded-full bg-state-emerald"
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {data.watchTime.missingRuntimeEvents > 0 && (
            <p className="text-xs text-ink-muted tabular-nums">
              Note: {data.watchTime.missingRuntimeEvents} logged watch event(s) had no TMDB runtime
              metadata and contributed 0m to watch time.
            </p>
          )}
        </>
      ) : null}

      <Dialog
        open={goalOpen}
        onClose={() => setGoalOpen(false)}
        title="Create personal watching goal"
        description="Goals are private to your account and update automatically as you log watches."
      >
        <form onSubmit={(e) => void handleCreateGoal(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="goal-title" className="block text-xs font-medium text-ink-subtle">
              Title
            </label>
            <Input
              id="goal-title"
              required
              maxLength={128}
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
              placeholder="e.g. Watch 50 films this year"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="goal-metric" className="block text-xs font-medium text-ink-subtle">
                Metric
              </label>
              <Select
                id="goal-metric"
                value={goalMetric}
                onChange={(e) => setGoalMetric(e.target.value as GoalMetric)}
              >
                <option value="movies_watched">Movies watched</option>
                <option value="episodes_watched">Episodes watched</option>
                <option value="hours_watched">Hours watched</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="goal-period" className="block text-xs font-medium text-ink-subtle">
                Period
              </label>
              <Select
                id="goal-period"
                value={goalPeriod}
                onChange={(e) => setGoalPeriod(e.target.value as GoalPeriod)}
              >
                <option value="yearly">Yearly</option>
                <option value="monthly">Monthly</option>
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="goal-target" className="block text-xs font-medium text-ink-subtle">
                Target
              </label>
              <Input
                id="goal-target"
                type="number"
                min={1}
                max={100000}
                value={goalTarget}
                onChange={(e) => setGoalTarget(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="goal-year" className="block text-xs font-medium text-ink-subtle">
                Year
              </label>
              <Input
                id="goal-year"
                type="number"
                min={2000}
                max={2100}
                value={goalYear}
                onChange={(e) => setGoalYear(e.target.value)}
              />
            </div>

            {goalPeriod === "monthly" && (
              <div className="space-y-1.5">
                <label htmlFor="goal-month" className="block text-xs font-medium text-ink-subtle">
                  Month (1–12)
                </label>
                <Input
                  id="goal-month"
                  type="number"
                  min={1}
                  max={12}
                  value={goalMonth}
                  onChange={(e) => setGoalMonth(e.target.value)}
                />
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button variant="ghost" onClick={() => setGoalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingGoal || !goalTitle.trim()}>
              {savingGoal ? "Saving…" : "Create goal"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
