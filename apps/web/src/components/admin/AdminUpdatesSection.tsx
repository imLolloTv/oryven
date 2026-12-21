import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Select,
  Skeleton,
  useToast,
} from "@oryven/ui";
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  History,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { useRealtimeRefresh } from "../../realtime/RealtimeContext.tsx";

interface ReleaseEntry {
  version: string;
  tagName: string;
  name: string;
  body: string;
  url: string;
  prerelease: boolean;
  publishedAt: string;
  isBreaking: boolean;
}

interface UpdateStatusResponse {
  currentVersion: string;
  channel: "stable" | "beta";
  updateAvailable: boolean;
  latestVersion: string | null;
  latestReleaseUrl: string | null;
  latestReleaseNotes: string | null;
  latestPublishedAt: string | null;
  latestIsBreaking: boolean;
  checkIntervalHours: number;
  lastCheckedAt: string | null;
  autoUpdateEnabled: boolean;
  autoUpdateWindowStart: number;
  autoUpdateWindowEnd: number;
  autoUpdateWebhookConfigured: boolean;
  lastAutoUpdateAt: string | null;
  lastAutoUpdateStatus: string | null;
  lastAutoUpdateMessage: string | null;
  releases: ReleaseEntry[];
}

const UTC_HOURS = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23,
] as const;

function renderInlineMarkdown(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRe =
    /(`[^`]+`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*|__([^_]+)__|~~([^~]+)~~|\*([^*]+)\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null = tokenRe.exec(text);
  let idx = 0;

  while (match !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const full = match[0];
    const key = `md-${idx++}-${match.index}`;
    if (full.startsWith("`") && full.endsWith("`")) {
      nodes.push(
        <code
          key={key}
          className="rounded bg-surface-elevated px-1.5 py-0.5 font-mono text-[11px] text-ink"
        >
          {full.slice(1, -1)}
        </code>,
      );
    } else if (match[2] && match[3]) {
      nodes.push(
        <a
          key={key}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent hover:underline"
        >
          {match[2]}
        </a>,
      );
    } else if (match[4] || match[5]) {
      nodes.push(
        <strong key={key} className="font-semibold text-ink">
          {renderInlineMarkdown(match[4] ?? match[5] ?? "")}
        </strong>,
      );
    } else if (match[6]) {
      nodes.push(
        <del key={key} className="text-ink-muted line-through">
          {renderInlineMarkdown(match[6])}
        </del>,
      );
    } else if (match[7]) {
      nodes.push(
        <em key={key} className="italic">
          {renderInlineMarkdown(match[7])}
        </em>,
      );
    }
    lastIndex = match.index + full.length;
    match = tokenRe.exec(text);
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function SafeReleaseNotes({ markdown }: { markdown: string }) {
  const lines = markdown.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i] ?? "";
    const trimmed = rawLine.trim();
    const key = `ln-${i}`;

    if (trimmed.startsWith("```")) {
      if (inCodeBlock) {
        blocks.push(
          <pre
            key={key}
            className="overflow-x-auto rounded-lg border border-ink/[0.08] bg-surface p-2.5 font-mono text-[11px] text-ink"
          >
            <code>{codeLines.join("\n")}</code>
          </pre>,
        );
        codeLines = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(rawLine);
      continue;
    }

    if (!trimmed) continue;

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={key} className="my-2 border-ink/[0.08]" />);
      continue;
    }
    if (trimmed.startsWith("#### ")) {
      blocks.push(
        <h5 key={key} className="pt-1 text-xs font-semibold text-ink">
          {renderInlineMarkdown(trimmed.slice(5))}
        </h5>,
      );
      continue;
    }
    if (trimmed.startsWith("### ")) {
      blocks.push(
        <h4 key={key} className="pt-1.5 text-xs font-semibold text-ink">
          {renderInlineMarkdown(trimmed.slice(4))}
        </h4>,
      );
      continue;
    }
    if (trimmed.startsWith("## ")) {
      blocks.push(
        <h3 key={key} className="pt-2 text-sm font-semibold text-ink">
          {renderInlineMarkdown(trimmed.slice(3))}
        </h3>,
      );
      continue;
    }
    if (trimmed.startsWith("# ")) {
      blocks.push(
        <h2 key={key} className="pt-2 text-sm font-bold text-ink">
          {renderInlineMarkdown(trimmed.slice(2))}
        </h2>,
      );
      continue;
    }

    const bulletMatch = /^(\s*)[-*]\s+(.*)$/.exec(rawLine);
    if (bulletMatch) {
      const indent = Math.min(2, Math.floor((bulletMatch[1]?.length ?? 0) / 2));
      blocks.push(
        <div key={key} className="flex gap-2" style={{ paddingLeft: `${0.5 + indent * 0.85}rem` }}>
          <span className="text-ink-muted">•</span>
          <span className="min-w-0 flex-1 leading-relaxed">
            {renderInlineMarkdown(bulletMatch[2] ?? "")}
          </span>
        </div>,
      );
      continue;
    }

    blocks.push(
      <p key={key} className="leading-relaxed">
        {renderInlineMarkdown(trimmed)}
      </p>,
    );
  }

  return <div className="space-y-1.5 text-xs text-ink-secondary">{blocks}</div>;
}

export function AdminUpdatesSection() {
  const { t, formatDate } = useI18n();
  const { notify } = useToast();

  const [status, setStatus] = useState<UpdateStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [triggering, setTriggering] = useState(false);
  const [expandedTag, setExpandedTag] = useState<string | null>(null);

  const [channel, setChannel] = useState<"stable" | "beta">("stable");
  const [intervalHours, setIntervalHours] = useState("24");
  const [autoUpdateEnabled, setAutoUpdateEnabled] = useState(false);
  const [windowStart, setWindowStart] = useState("3");
  const [windowEnd, setWindowEnd] = useState("5");

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/admin/updates/status", { credentials: "include" });
      if (!res.ok) return;
      const data = (await res.json()) as UpdateStatusResponse;
      setStatus(data);
      setChannel(data.channel);
      setIntervalHours(String(data.checkIntervalHours));
      setAutoUpdateEnabled(data.autoUpdateEnabled);
      setWindowStart(String(data.autoUpdateWindowStart));
      setWindowEnd(String(data.autoUpdateWindowEnd));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useRealtimeRefresh(["system"], loadStatus);

  const handleCheckNow = async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/v1/admin/updates/check", {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to check for updates");
      const data = (await res.json()) as {
        updateAvailable: boolean;
        latestVersion: string | null;
      };
      notify(
        data.updateAvailable && data.latestVersion
          ? `New version v${data.latestVersion} available`
          : "Oryven is up to date",
        data.updateAvailable ? "info" : "success",
      );
      await loadStatus();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Update check failed", "error");
    } finally {
      setChecking(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/v1/admin/updates/settings", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel,
          checkIntervalHours: Number(intervalHours),
          autoUpdateEnabled,
          autoUpdateWindowStart: Number(windowStart),
          autoUpdateWindowEnd: Number(windowEnd),
        }),
      });
      if (!res.ok) throw new Error("Failed to save update settings");
      notify(t("admin.updatesSavedToast"), "success");
      await loadStatus();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to save settings", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleTriggerUpdate = async () => {
    if (!status?.latestVersion) return;
    if (
      status.latestIsBreaking &&
      !window.confirm(
        `v${status.latestVersion} includes breaking changes or a major version bump. Have you backed up your database and reviewed the changelog?`,
      )
    ) {
      return;
    }
    setTriggering(true);
    try {
      const res = await fetch("/api/v1/admin/updates/trigger", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmBreaking: status.latestIsBreaking }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(body.error?.message ?? "Failed to trigger update");
      }
      notify(body.message ?? "Update triggered", "success");
      await loadStatus();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Update trigger failed", "error");
    } finally {
      setTriggering(false);
    }
  };

  if (loading) {
    return <Skeleton className="h-44 w-full rounded-xl" />;
  }

  const rawCurrentVersion = status?.currentVersion?.trim() || "1.0.0";
  const isSemverBuild = /^v?\d+\.\d+\.\d+/.test(rawCurrentVersion);
  const displayCurrentVersion = isSemverBuild
    ? rawCurrentVersion.startsWith("v")
      ? rawCurrentVersion
      : `v${rawCurrentVersion}`
    : rawCurrentVersion;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <ArrowUpCircle className="h-4 w-4 text-accent" />
              {t("admin.updatesTitle")}
            </CardTitle>
            <CardDescription className="mt-1">{t("admin.updatesDesc")}</CardDescription>
          </div>
          <Button
            size="sm"
            variant="secondary"
            disabled={checking}
            onClick={() => void handleCheckNow()}
          >
            <RefreshCw
              aria-hidden="true"
              className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`}
            />
            {checking ? t("admin.updatesCheckingBtn") : t("admin.updatesCheckBtn")}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Version Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-ink">
                {t("admin.updatesCurrentLabel")} {displayCurrentVersion}
              </span>
              {!isSemverBuild ? (
                <Badge variant="info">{t("admin.updatesDevBuildBadge")}</Badge>
              ) : status?.updateAvailable && status.latestVersion ? (
                <Badge variant={status.latestIsBreaking ? "warning" : "accent"}>
                  <ArrowUpCircle aria-hidden="true" className="h-3 w-3" />
                  {t("admin.updatesAvailableBadge", { version: status.latestVersion })}
                </Badge>
              ) : (
                <Badge variant="success">
                  <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
                  {t("admin.updatesUpToDateBadge")}
                </Badge>
              )}
              {isSemverBuild && status?.latestIsBreaking && status.updateAvailable && (
                <Badge variant="danger">
                  <ShieldAlert aria-hidden="true" className="h-3 w-3" />
                  {t("admin.updatesBreakingBadge")}
                </Badge>
              )}
            </div>
            {!isSemverBuild && (
              <p className="text-[11px] text-ink-secondary">{t("admin.updatesDevBuildHint")}</p>
            )}
            <p className="text-[11px] text-ink-muted">
              {status?.lastCheckedAt
                ? t("admin.updatesLastChecked", {
                    date: formatDate(status.lastCheckedAt, {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    }),
                  })
                : t("admin.updatesNotCheckedYet")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {status?.updateAvailable && status.latestReleaseUrl && (
              <a
                href={status.latestReleaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
              >
                {t("admin.updatesReleaseNotes")}
                <ExternalLink aria-hidden="true" className="h-3 w-3" />
              </a>
            )}
            {status?.updateAvailable && status.autoUpdateWebhookConfigured && (
              <Button
                size="sm"
                variant={status.latestIsBreaking ? "danger" : "primary"}
                disabled={triggering}
                onClick={() => void handleTriggerUpdate()}
              >
                {triggering ? t("admin.updatesTriggeringBtn") : t("admin.updatesTriggerBtn")}
              </Button>
            )}
          </div>
        </div>

        {/* Settings Form */}
        <form
          onSubmit={(e) => void handleSaveSettings(e)}
          className="space-y-4 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="upd-channel" className="text-[11px] font-medium text-ink-secondary">
                {t("admin.updatesChannelLabel")}
              </label>
              <Select
                id="upd-channel"
                value={channel}
                onChange={(e) => setChannel(e.target.value === "beta" ? "beta" : "stable")}
              >
                <option value="stable">{t("admin.updatesChannelStable")}</option>
                <option value="beta">{t("admin.updatesChannelBeta")}</option>
              </Select>
            </div>
            <div className="space-y-1">
              <label htmlFor="upd-interval" className="text-[11px] font-medium text-ink-secondary">
                {t("admin.updatesIntervalLabel")}
              </label>
              <Select
                id="upd-interval"
                value={intervalHours}
                onChange={(e) => setIntervalHours(e.target.value)}
              >
                <option value="0">{t("admin.updatesIntervalManual")}</option>
                <option value="6">{t("admin.updatesInterval6h")}</option>
                <option value="24">{t("admin.updatesInterval24h")}</option>
                <option value="168">{t("admin.updatesInterval168h")}</option>
              </Select>
            </div>
          </div>

          <label
            htmlFor="upd-auto-enabled"
            className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-ink/[0.08] bg-surface p-3"
          >
            <div className="space-y-0.5">
              <div className="text-xs font-medium text-ink">{t("admin.updatesAutoTitle")}</div>
              <p className="text-[11px] text-ink-muted">{t("admin.updatesAutoDesc")}</p>
            </div>
            <Checkbox
              id="upd-auto-enabled"
              checked={autoUpdateEnabled}
              onChange={(e) => setAutoUpdateEnabled(e.target.checked)}
              className="mt-0.5"
            />
          </label>

          {autoUpdateEnabled && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="upd-win-start"
                  className="text-[11px] font-medium text-ink-secondary"
                >
                  {t("admin.updatesWindowStartLabel")}
                </label>
                <Select
                  id="upd-win-start"
                  value={windowStart}
                  onChange={(e) => setWindowStart(e.target.value)}
                >
                  {UTC_HOURS.map((h) => (
                    <option key={h} value={String(h)}>
                      {String(h).padStart(2, "0")}:00 UTC
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <label htmlFor="upd-win-end" className="text-[11px] font-medium text-ink-secondary">
                  {t("admin.updatesWindowEndLabel")}
                </label>
                <Select
                  id="upd-win-end"
                  value={windowEnd}
                  onChange={(e) => setWindowEnd(e.target.value)}
                >
                  {UTC_HOURS.map((h) => (
                    <option key={h} value={String(h)}>
                      {String(h).padStart(2, "0")}:00 UTC
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          )}

          {autoUpdateEnabled && !status?.autoUpdateWebhookConfigured && (
            <div className="flex items-start gap-2 rounded-lg border border-state-amber/30 bg-state-amber/10 p-2.5 text-[11px] text-ink">
              <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{t("admin.updatesWebhookMissing")}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <Button type="submit" size="sm" disabled={saving}>
              {saving ? t("common.saving") : t("admin.updatesSaveBtn")}
            </Button>
            {status?.lastAutoUpdateMessage && (
              <span className="text-[11px] text-ink-muted">{status.lastAutoUpdateMessage}</span>
            )}
          </div>
        </form>

        {/* Changelog History */}
        {status?.releases && status.releases.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
              <History aria-hidden="true" className="h-3.5 w-3.5 text-ink-muted" />
              {t("admin.updatesChangelogTitle")}
            </div>
            <div className="divide-y divide-ink/[0.08] rounded-xl border border-ink/[0.09] bg-canvas-subtle">
              {status.releases.slice(0, 8).map((rel) => {
                const isExpanded = expandedTag === rel.tagName;
                return (
                  <div key={rel.tagName} className="p-3">
                    <button
                      type="button"
                      onClick={() => setExpandedTag(isExpanded ? null : rel.tagName)}
                      className="flex w-full items-center justify-between gap-2 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-ink">{rel.tagName}</span>
                        {rel.prerelease && (
                          <Badge variant="neutral">{t("admin.updatesPrereleaseBadge")}</Badge>
                        )}
                        {rel.isBreaking && (
                          <Badge variant="danger">{t("admin.updatesBreakingShortBadge")}</Badge>
                        )}
                        <span className="text-[11px] text-ink-muted">
                          {formatDate(rel.publishedAt, {
                            year: "numeric",
                            month: "short",
                            day: "numeric",
                          })}
                        </span>
                      </div>
                      {isExpanded ? (
                        <ChevronUp aria-hidden="true" className="h-3.5 w-3.5 text-ink-muted" />
                      ) : (
                        <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 text-ink-muted" />
                      )}
                    </button>
                    {isExpanded && (
                      <div className="mt-3 border-t border-ink/[0.08] pt-2.5">
                        {rel.body ? (
                          <SafeReleaseNotes markdown={rel.body} />
                        ) : (
                          <p className="text-xs text-ink-muted">{t("admin.updatesNoNotes")}</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
