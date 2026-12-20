import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Logger } from "@oryven/config";
import { instanceUpdateSettings, type OryvenDatabase } from "@oryven/database";
import { eq } from "drizzle-orm";
import { recordAuditLog } from "../audit/service.ts";
import { realtimeHub } from "../realtime/hub.ts";

export interface CachedReleaseEntry {
  version: string;
  tagName: string;
  name: string;
  body: string;
  url: string;
  prerelease: boolean;
  publishedAt: string;
  isBreaking: boolean;
}

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string | null;
}

const DEFAULT_UPDATES_REPO = "imLolloTv/oryven";

export function parseSemver(raw: string): ParsedSemver | null {
  const cleaned = raw.trim().replace(/^v/i, "");
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/.exec(cleaned);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease: m[4] ?? null,
  };
}

/**
 * Compares two SemVer strings. Returns >0 if `a > b`, <0 if `a < b`, 0 if equal.
 * Stable releases sort higher than prereleases of the same core version (1.0.0 > 1.0.0-rc.1).
 */
export function compareSemver(aRaw: string, bRaw: string): number {
  const a = parseSemver(aRaw);
  const b = parseSemver(bRaw);
  if (!a || !b) return 0;
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;
  if (!a.prerelease && b.prerelease) return 1;
  if (a.prerelease && !b.prerelease) return -1;
  if (a.prerelease && b.prerelease) {
    return a.prerelease.localeCompare(b.prerelease, undefined, { numeric: true });
  }
  return 0;
}

export function isBreakingUpgrade(
  currentVersion: string,
  targetVersion: string,
  releaseBody = "",
): boolean {
  const cur = parseSemver(currentVersion);
  const next = parseSemver(targetVersion);
  if (cur && next && next.major > cur.major) {
    return true;
  }
  return /\bBREAKING\s+CHANGE\b|^\s*#{1,3}\s*breaking\b/im.test(releaseBody);
}

export function isWithinMaintenanceWindow(
  utcHour: number,
  windowStart: number,
  windowEnd: number,
): boolean {
  const h = ((utcHour % 24) + 24) % 24;
  const start = ((windowStart % 24) + 24) % 24;
  const end = ((windowEnd % 24) + 24) % 24;
  if (start === end) return true;
  if (start < end) {
    return h >= start && h < end;
  }
  // Overnight wrap (e.g. 23..02)
  return h >= start || h < end;
}

/**
 * Parses local CHANGELOG.md as an offline/fallback changelog history source.
 */
export async function loadLocalChangelogEntries(): Promise<CachedReleaseEntry[]> {
  try {
    const changelogPath = resolve(process.cwd(), "CHANGELOG.md");
    const raw = await readFile(changelogPath, "utf8");
    const sections = raw.split(/^##\s+/m).slice(1);
    const entries: CachedReleaseEntry[] = [];
    for (const sec of sections.slice(0, 15)) {
      const lines = sec.split(/\r?\n/);
      const header = lines[0]?.trim() ?? "";
      const body = lines.slice(1).join("\n").trim();
      const verMatch = /\[?v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\]?/.exec(header);
      if (!verMatch?.[1]) continue;
      const version = verMatch[1];
      const dateMatch = /(\d{4}-\d{2}-\d{2})/.exec(header);
      entries.push({
        version,
        tagName: `v${version}`,
        name: header,
        body,
        url: `https://github.com/${DEFAULT_UPDATES_REPO}/releases/tag/v${version}`,
        prerelease: version.includes("-"),
        publishedAt: dateMatch?.[1] ? `${dateMatch[1]}T00:00:00.000Z` : new Date().toISOString(),
        isBreaking: /\bBREAKING\s+CHANGE\b/i.test(body),
      });
    }
    return entries;
  } catch {
    return [];
  }
}

export async function getUpdateSettings(db: OryvenDatabase) {
  const [row] = await db
    .select()
    .from(instanceUpdateSettings)
    .where(eq(instanceUpdateSettings.id, 1))
    .limit(1);
  return row ?? null;
}

export async function fetchGitHubReleases(options?: {
  repo?: string;
  fetchImpl?: typeof fetch;
}): Promise<CachedReleaseEntry[]> {
  const repo =
    options?.repo?.trim() || process.env.ORYVEN_UPDATES_REPO?.trim() || DEFAULT_UPDATES_REPO;
  const fetchImpl = options?.fetchImpl ?? fetch;
  const res = await fetchImpl(`https://api.github.com/repos/${repo}/releases?per_page=15`, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "Oryven-Update-Checker",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    throw new Error(`GitHub Releases API returned HTTP ${res.status}`);
  }

  const rawList = (await res.json()) as Array<{
    tag_name?: string;
    name?: string;
    body?: string;
    html_url?: string;
    draft?: boolean;
    prerelease?: boolean;
    published_at?: string;
  }>;

  const entries: CachedReleaseEntry[] = [];
  for (const item of rawList) {
    if (item.draft || !item.tag_name) continue;
    const parsed = parseSemver(item.tag_name);
    if (!parsed) continue;
    const version = item.tag_name.replace(/^v/i, "");
    const body = (item.body ?? "").trim();
    entries.push({
      version,
      tagName: item.tag_name,
      name: item.name?.trim() || item.tag_name,
      body,
      url: item.html_url ?? `https://github.com/${repo}/releases/tag/${item.tag_name}`,
      prerelease: Boolean(item.prerelease || parsed.prerelease),
      publishedAt: item.published_at ?? new Date().toISOString(),
      isBreaking: /\bBREAKING\s+CHANGE\b|^\s*#{1,3}\s*breaking\b/im.test(body),
    });
  }

  entries.sort((a, b) => compareSemver(b.version, a.version));
  return entries;
}

export async function checkForCoreUpdate(params: {
  db: OryvenDatabase;
  currentVersion: string;
  onlyIfDue?: boolean;
  logger?: Logger;
  fetchImpl?: typeof fetch;
}): Promise<{
  checked: boolean;
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  isBreaking: boolean;
  channel: "stable" | "beta";
  releases: CachedReleaseEntry[];
  autoUpdateTriggered: boolean;
}> {
  const existing = await getUpdateSettings(params.db);
  const channel: "stable" | "beta" = existing?.channel === "beta" ? "beta" : "stable";
  const intervalHours = existing?.checkIntervalHours ?? 24;

  if (params.onlyIfDue) {
    if (intervalHours <= 0) {
      return {
        checked: false,
        currentVersion: params.currentVersion,
        latestVersion: existing?.latestVersion ?? null,
        updateAvailable: Boolean(
          existing?.latestVersion &&
            compareSemver(existing.latestVersion, params.currentVersion) > 0,
        ),
        isBreaking: existing?.latestIsBreaking ?? false,
        channel,
        releases: existing?.cachedReleasesJson ?? [],
        autoUpdateTriggered: false,
      };
    }
    if (existing?.lastCheckedAt) {
      const elapsedMs = Date.now() - existing.lastCheckedAt.getTime();
      if (elapsedMs < intervalHours * 3_600_000) {
        return {
          checked: false,
          currentVersion: params.currentVersion,
          latestVersion: existing.latestVersion ?? null,
          updateAvailable: Boolean(
            existing.latestVersion &&
              compareSemver(existing.latestVersion, params.currentVersion) > 0,
          ),
          isBreaking: existing.latestIsBreaking,
          channel,
          releases: existing.cachedReleasesJson ?? [],
          autoUpdateTriggered: false,
        };
      }
    }
  }

  let releases: CachedReleaseEntry[] = [];
  try {
    releases = await fetchGitHubReleases({ fetchImpl: params.fetchImpl });
  } catch (err) {
    params.logger?.warn("updates.github_check_failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    releases = existing?.cachedReleasesJson?.length
      ? existing.cachedReleasesJson
      : await loadLocalChangelogEntries();
  }

  if (releases.length === 0) {
    releases = await loadLocalChangelogEntries();
  }

  const eligible = channel === "beta" ? releases : releases.filter((r) => !r.prerelease);
  const latest = eligible[0] ?? null;
  const updateAvailable = Boolean(
    latest && compareSemver(latest.version, params.currentVersion) > 0,
  );
  const breaking = latest
    ? isBreakingUpgrade(params.currentVersion, latest.version, latest.body)
    : false;
  const now = new Date();

  await params.db
    .insert(instanceUpdateSettings)
    .values({
      id: 1,
      channel,
      lastCheckedAt: now,
      latestVersion: latest?.version ?? null,
      latestReleaseUrl: latest?.url ?? null,
      latestReleaseNotes: latest?.body ?? null,
      latestPublishedAt: latest?.publishedAt ? new Date(latest.publishedAt) : null,
      latestIsBreaking: breaking,
      cachedReleasesJson: releases,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: instanceUpdateSettings.id,
      set: {
        lastCheckedAt: now,
        latestVersion: latest?.version ?? null,
        latestReleaseUrl: latest?.url ?? null,
        latestReleaseNotes: latest?.body ?? null,
        latestPublishedAt: latest?.publishedAt ? new Date(latest.publishedAt) : null,
        latestIsBreaking: breaking,
        cachedReleasesJson: releases,
        updatedAt: now,
      },
    });

  if (updateAvailable && latest) {
    realtimeHub.publish({
      type: "system.update.available",
      userId: null,
      adminOnly: true,
      payload: {
        currentVersion: params.currentVersion,
        latestVersion: latest.version,
        isBreaking: breaking,
        url: latest.url,
      },
    });
  }

  // Opt-in automatic update trigger (strictly non-breaking, inside maintenance window, webhook configured)
  let autoUpdateTriggered = false;
  const webhookUrl = process.env.ORYVEN_AUTO_UPDATE_WEBHOOK_URL?.trim();
  if (
    updateAvailable &&
    latest &&
    !breaking &&
    existing?.autoUpdateEnabled &&
    webhookUrl &&
    isWithinMaintenanceWindow(
      now.getUTCHours(),
      existing.autoUpdateWindowStart,
      existing.autoUpdateWindowEnd,
    )
  ) {
    const triggerRes = await triggerUpdateWebhook({
      db: params.db,
      webhookUrl,
      currentVersion: params.currentVersion,
      targetVersion: latest.version,
      fetchImpl: params.fetchImpl,
    });
    autoUpdateTriggered = triggerRes.ok;
  }

  return {
    checked: true,
    currentVersion: params.currentVersion,
    latestVersion: latest?.version ?? null,
    updateAvailable,
    isBreaking: breaking,
    channel,
    releases,
    autoUpdateTriggered,
  };
}

export async function triggerUpdateWebhook(params: {
  db: OryvenDatabase;
  webhookUrl: string;
  currentVersion: string;
  targetVersion: string;
  actorUserId?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; status: number; message: string }> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const token = process.env.ORYVEN_AUTO_UPDATE_WEBHOOK_TOKEN?.trim();
  const now = new Date();

  try {
    const res = await fetchImpl(params.webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        event: "oryven.update",
        currentVersion: params.currentVersion,
        targetVersion: params.targetVersion,
        triggeredAt: now.toISOString(),
      }),
      signal: AbortSignal.timeout(15_000),
    });

    const ok = res.ok;
    const message = ok
      ? `Update webhook triggered for v${params.targetVersion} (HTTP ${res.status})`
      : `Update webhook failed with HTTP ${res.status}`;

    await params.db
      .update(instanceUpdateSettings)
      .set({
        lastAutoUpdateAt: now,
        lastAutoUpdateStatus: ok ? "triggered" : "failed",
        lastAutoUpdateMessage: message,
        updatedAt: now,
      })
      .where(eq(instanceUpdateSettings.id, 1));

    await recordAuditLog(params.db, {
      logType: "system",
      category: "system",
      action: ok ? "system.update.triggered" : "system.update.failed",
      severity: ok ? "info" : "error",
      actorUserId: params.actorUserId ?? null,
      message,
      metadata: {
        currentVersion: params.currentVersion,
        targetVersion: params.targetVersion,
        httpStatus: res.status,
      },
    });

    return { ok, status: res.status, message };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to call update webhook";
    await params.db
      .update(instanceUpdateSettings)
      .set({
        lastAutoUpdateAt: now,
        lastAutoUpdateStatus: "failed",
        lastAutoUpdateMessage: message,
        updatedAt: now,
      })
      .where(eq(instanceUpdateSettings.id, 1));
    return { ok: false, status: 0, message };
  }
}
