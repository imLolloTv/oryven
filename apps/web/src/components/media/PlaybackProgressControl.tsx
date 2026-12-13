import type { PlaybackProgressEntry } from "@oryven/shared";
import { Badge, Button, Input, ProgressBar, useToast } from "@oryven/ui";
import { Clock, Play, Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { apiClient } from "../../lib/api.ts";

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

  return (
    <div
      className={
        compact
          ? "space-y-2 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-3"
          : "space-y-2.5 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-3.5"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <Play aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
          <span className="font-medium text-ink">{label ?? t("detail.playbackProgressTitle")}</span>
          {progress && progress.positionSeconds > 0 && (
            <Badge variant="accent">
              <Clock aria-hidden="true" className="h-2.5 w-2.5" />
              {formatPlaybackTimestamp(progress.positionSeconds)}
              {durationSeconds ? ` / ${formatPlaybackTimestamp(durationSeconds)}` : ""}
              {progress.progressPercent > 0 ? ` · ${progress.progressPercent}%` : ""}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {!editing && (
            <Button type="button" size="sm" variant="secondary" onClick={openEditor}>
              {progress ? t("detail.playbackUpdatePosition") : t("detail.playbackSetPosition")}
            </Button>
          )}
          {progress && !editing && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={saving}
              aria-label={t("common.clear")}
              onClick={() => void handleClear()}
              className="text-state-crimson-soft"
            >
              <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      {progress && progress.progressPercent > 0 && <ProgressBar value={progress.progressPercent} />}

      {editing && (
        <form onSubmit={(e) => void handleSave(e)} className="space-y-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder={t("detail.playbackPositionPlaceholder")}
              aria-label={t("detail.playbackProgressTitle")}
              className="w-44"
              autoFocus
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
