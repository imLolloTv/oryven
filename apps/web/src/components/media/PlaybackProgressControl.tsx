import type { PlaybackProgressEntry } from "@oryven/shared";
import { Button, Input, ProgressBar, useToast } from "@oryven/ui";
import { Clock, Pencil, Trash2 } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { apiClient } from "../../lib/api.ts";
import {
  batchAffectsMediaItem,
  type RealtimeBatch,
  useRealtimeRefresh,
} from "../../realtime/RealtimeContext.tsx";

export function formatPlaybackTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Parses "HH:MM:SS", "MM:SS", or plain minutes ("45") into seconds.
 * Returns null if the input is invalid.
 */
export function parsePlaybackTimestamp(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^\d+$/.test(trimmed)) {
    const mins = Number(trimmed);
    return Number.isFinite(mins) && mins >= 0 ? mins * 60 : null;
  }

  const parts = trimmed.split(":");
  if (parts.length === 2 || parts.length === 3) {
    const nums = parts.map((p) => (/^\d+$/.test(p.trim()) ? Number(p.trim()) : Number.NaN));
    if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (nums.length === 2) {
      const [m, s] = nums as [number, number];
      if (s >= 60) return null;
      return m * 60 + s;
    }
    const [h, m, s] = nums as [number, number, number];
    if (m >= 60 || s >= 60) return null;
    return h * 3600 + m * 60 + s;
  }

  return null;
}

export interface PlaybackProgressControlProps {
  mediaItemId: string;
  tvEpisodeId?: string | null;
  durationMinutes?: number | null;
  label?: string;
  compact?: boolean;
  initialProgress?: PlaybackProgressEntry | null;
  onChanged?: (next: PlaybackProgressEntry | null) => void;
}

export function PlaybackProgressControl({
  mediaItemId,
  tvEpisodeId = null,
  durationMinutes = null,
  label,
  compact = false,
  initialProgress,
  onChanged,
}: PlaybackProgressControlProps) {
  const { t } = useI18n();
  const { notify } = useToast();

  const [progress, setProgress] = useState<PlaybackProgressEntry | null>(initialProgress ?? null);
  const [editing, setEditing] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialProgress !== undefined) {
      setProgress(initialProgress);
      return;
    }
    let cancelled = false;
    void apiClient
      .listPlaybackProgress({
        mediaItemId,
        ...(tvEpisodeId ? { tvEpisodeId } : {}),
      })
      .then((res) => {
        if (cancelled) return;
        const match =
          res.items.find((item) =>
            tvEpisodeId ? item.tvEpisodeId === tvEpisodeId : item.tvEpisodeId === null,
          ) ?? null;
        setProgress(match);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [mediaItemId, tvEpisodeId, initialProgress]);

  const refetchProgress = useCallback(() => {
    void apiClient
      .listPlaybackProgress({
        mediaItemId,
        ...(tvEpisodeId ? { tvEpisodeId } : {}),
      })
      .then((res) => {
        const match =
          res.items.find((item) =>
            tvEpisodeId ? item.tvEpisodeId === tvEpisodeId : item.tvEpisodeId === null,
          ) ?? null;
        setProgress(match);
      })
      .catch(() => {});
  }, [mediaItemId, tvEpisodeId]);

  useRealtimeRefresh(
    ["playback", "activity"],
    useCallback(
      (batch: RealtimeBatch) => {
        if (!batchAffectsMediaItem(batch, mediaItemId)) return;

        if (!batch.resyncRequired && batch.resources.has("playback")) {
          let patched = false;
          for (const ev of batch.events) {
            if (ev.type !== "playback.progress") continue;
            const evMediaId = ev.payload?.mediaItemId;
            if (typeof evMediaId === "string" && evMediaId !== mediaItemId) continue;
            const evEpisodeId =
              typeof ev.payload?.tvEpisodeId === "string" ? ev.payload.tvEpisodeId : null;
            if (evEpisodeId !== (tvEpisodeId ?? null)) continue;

            if (ev.payload?.cleared === true) {
              setProgress(null);
              patched = true;
            } else if (typeof ev.payload?.positionSeconds === "number") {
              setProgress((prev) => ({
                id:
                  typeof ev.payload?.progressId === "string"
                    ? ev.payload.progressId
                    : (prev?.id ?? ""),
                userId: prev?.userId ?? "",
                mediaItemId,
                tvEpisodeId: tvEpisodeId ?? null,
                positionSeconds: ev.payload.positionSeconds as number,
                durationSeconds:
                  typeof ev.payload?.durationSeconds === "number"
                    ? ev.payload.durationSeconds
                    : ev.payload?.durationSeconds === null
                      ? null
                      : (prev?.durationSeconds ?? null),
                progressPercent:
                  typeof ev.payload?.progressPercent === "number"
                    ? ev.payload.progressPercent
                    : (prev?.progressPercent ?? 0),
                createdAt:
                  prev?.createdAt ??
                  (typeof ev.payload?.updatedAt === "string"
                    ? ev.payload.updatedAt
                    : new Date().toISOString()),
                updatedAt:
                  typeof ev.payload?.updatedAt === "string"
                    ? ev.payload.updatedAt
                    : new Date().toISOString(),
              }));
              patched = true;
            }
          }
          if (patched && !batch.resources.has("activity")) {
            return;
          }
        }

        if (initialProgress === undefined) {
          refetchProgress();
        }
      },
      [mediaItemId, tvEpisodeId, initialProgress, refetchProgress],
    ),
  );

  const durationSeconds =
    progress?.durationSeconds ??
    (durationMinutes && durationMinutes > 0 ? durationMinutes * 60 : null);

  const openEditor = () => {
    setInputValue(progress ? formatPlaybackTimestamp(progress.positionSeconds) : "");
    setEditing(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const parsedSeconds = parsePlaybackTimestamp(inputValue);
    if (parsedSeconds === null) {
      notify(t("detail.playbackInvalidInput"), "error");
      return;
    }
    setSaving(true);
    try {
      const saved = await apiClient.upsertPlaybackProgress({
        mediaItemId,
        tvEpisodeId,
        positionSeconds: parsedSeconds,
        ...(durationSeconds ? { durationSeconds } : {}),
      });
      setProgress(saved);
      setEditing(false);
      onChanged?.(saved);
      notify(
        t("detail.playbackSavedToast", { time: formatPlaybackTimestamp(saved.positionSeconds) }),
        "success",
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : t("errors.INTERNAL_ERROR"), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    try {
      await apiClient.clearPlaybackProgress({ mediaItemId, tvEpisodeId });
      setProgress(null);
      setEditing(false);
      onChanged?.(null);
      notify(t("detail.playbackClearedToast"), "info");
    } catch (err) {
      notify(err instanceof Error ? err.message : t("errors.INTERNAL_ERROR"), "error");
    } finally {
      setSaving(false);
    }
  };

  const hasProgress = Boolean(progress && progress.positionSeconds > 0);

  if (!hasProgress && !editing) {
    return (
      <div className="flex items-center">
        <button
          type="button"
          onClick={openEditor}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-ink-muted transition-colors hover:bg-ink/[0.06] hover:text-ink"
        >
          <Clock aria-hidden="true" className="h-3.5 w-3.5" />
          <span>
            {label
              ? `${label} · ${t("detail.playbackSetPosition")}`
              : t("detail.playbackSetPosition")}
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className={compact ? "space-y-1.5" : "space-y-2"}>
      {hasProgress && progress && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-ink-secondary">
              <Clock aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
              <span className="font-medium tabular-nums text-ink">
                {formatPlaybackTimestamp(progress.positionSeconds)}
              </span>
              {durationSeconds ? (
                <span className="tabular-nums text-ink-muted">
                  / {formatPlaybackTimestamp(durationSeconds)}
                </span>
              ) : null}
              {progress.progressPercent > 0 ? (
                <span className="tabular-nums text-ink-muted">· {progress.progressPercent}%</span>
              ) : null}
            </div>

            {!editing && (
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={openEditor}
                  aria-label={t("detail.playbackUpdatePosition")}
                  title={t("detail.playbackUpdatePosition")}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-ink/[0.08] hover:text-ink"
                >
                  <Pencil aria-hidden="true" className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleClear()}
                  aria-label={t("common.clear")}
                  title={t("common.clear")}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-state-crimson/15 hover:text-state-crimson-soft"
                >
                  <Trash2 aria-hidden="true" className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
          {progress.progressPercent > 0 && <ProgressBar value={progress.progressPercent} />}
        </div>
      )}

      {editing && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="space-y-2 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder={t("detail.playbackPositionPlaceholder")}
              aria-label={t("detail.playbackProgressTitle")}
              className="w-40"
              autoFocus={
                typeof window !== "undefined" &&
                window.matchMedia?.("(pointer: fine)").matches === true
              }
            />
            <Button type="submit" size="sm" disabled={saving || !inputValue.trim()}>
              {saving ? t("common.saving") : t("common.save")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={saving}
              onClick={() => setEditing(false)}
            >
              {t("common.cancel")}
            </Button>
          </div>
          <p className="text-[11px] text-ink-muted">{t("detail.playbackPositionHint")}</p>
        </form>
      )}
    </div>
  );
}
