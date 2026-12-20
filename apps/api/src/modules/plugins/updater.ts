import type { Logger } from "@oryven/config";
import { installedPlugins, instanceGithubSettings, type OryvenDatabase } from "@oryven/database";
import { eq } from "drizzle-orm";
import { realtimeHub } from "../realtime/hub.ts";
import {
  checkGitHubPluginUpdate,
  type GitHubPluginUpdateCheckResult,
  type PluginChangelogEntry,
  refreshGitHubOAuthToken,
} from "./installer.ts";

export interface PluginSourceMeta {
  type: "github" | "zip" | "manifest";
  repositoryUrl?: string;
  owner?: string;
  repo?: string;
  ref?: string;
  commitSha?: string | null;
  isPrivate?: boolean;
  filename?: string;
  bundledFiles?: number;
}

export interface PluginUpdateMeta {
  available: boolean;
  latestVersion: string | null;
  latestCommitSha: string | null;
  checkedAt: string | null;
  error: string | null;
  changelog?: PluginChangelogEntry[];
}

function parseChangelogArray(raw: unknown): PluginChangelogEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: PluginChangelogEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.version !== "string") continue;
    out.push({
      version: rec.version,
      ...(typeof rec.date === "string" ? { date: rec.date } : {}),
      notes: typeof rec.notes === "string" ? rec.notes : "",
    });
  }
  return out;
}

export function readPluginChangelog(configJson: unknown): PluginChangelogEntry[] {
  if (!configJson || typeof configJson !== "object") return [];
  return parseChangelogArray((configJson as Record<string, unknown>)._changelog);
}

export function readPluginSourceMeta(configJson: unknown): PluginSourceMeta | null {
  if (!configJson || typeof configJson !== "object") return null;
  const raw = (configJson as Record<string, unknown>)._source;
  if (!raw || typeof raw !== "object") return null;
  const src = raw as Record<string, unknown>;
  const type = src.type;
  if (type !== "github" && type !== "zip" && type !== "manifest") return null;
  return {
    type,
    repositoryUrl: typeof src.repositoryUrl === "string" ? src.repositoryUrl : undefined,
    owner: typeof src.owner === "string" ? src.owner : undefined,
    repo: typeof src.repo === "string" ? src.repo : undefined,
    ref: typeof src.ref === "string" ? src.ref : undefined,
    commitSha: typeof src.commitSha === "string" ? src.commitSha : null,
    isPrivate: Boolean(src.isPrivate),
    filename: typeof src.filename === "string" ? src.filename : undefined,
    bundledFiles: typeof src.bundledFiles === "number" ? src.bundledFiles : undefined,
  };
}

export function readPluginUpdateMeta(configJson: unknown): PluginUpdateMeta | null {
  if (!configJson || typeof configJson !== "object") return null;
  const raw = (configJson as Record<string, unknown>)._update;
  if (!raw || typeof raw !== "object") return null;
  const upd = raw as Record<string, unknown>;
  const changelog = parseChangelogArray(upd.changelog);
  return {
    available: Boolean(upd.available),
    latestVersion: typeof upd.latestVersion === "string" ? upd.latestVersion : null,
    latestCommitSha: typeof upd.latestCommitSha === "string" ? upd.latestCommitSha : null,
    checkedAt: typeof upd.checkedAt === "string" ? upd.checkedAt : null,
    error: typeof upd.error === "string" ? upd.error : null,
    ...(changelog.length > 0 ? { changelog } : {}),
  };
}

export async function getStoredGitHubSettings(db: OryvenDatabase) {
  const [row] = await db
    .select()
    .from(instanceGithubSettings)
    .where(eq(instanceGithubSettings.id, 1))
    .limit(1);
  return row ?? null;
}

// Serializes concurrent GitHub OAuth refresh calls so rotated refresh tokens are never burned (#154)
let refreshInFlight: Promise<string | null> | null = null;
const REFRESH_SKEW_MS = 5 * 60 * 1000; // refresh 5 minutes before expiry

/**
 * Returns a valid GitHub access token for the instance, transparently refreshing
 * expiring OAuth user tokens (with single-flight serialization) and marking expired
 * connections clearly in DB when refresh fails (#154).
 */
export async function getValidGitHubAccessToken(
  db: OryvenDatabase,
  options: {
    envClientId?: string | null;
    envClientSecret?: string | null;
    forceRefresh?: boolean;
    fetchImpl?: typeof fetch;
    logger?: Logger;
  } = {},
): Promise<string | null> {
  const stored = await getStoredGitHubSettings(db);
  if (!stored?.accessToken) return null;
  if (stored.authType !== "oauth") {
    // PATs do not use OAuth refresh tokens
    return stored.accessToken;
  }

  const expiresAtMs = stored.accessTokenExpiresAt?.getTime() ?? null;
  const needsRefresh =
    Boolean(options.forceRefresh) ||
    (expiresAtMs !== null && Date.now() + REFRESH_SKEW_MS >= expiresAtMs);

  if (!needsRefresh) {
    return stored.accessToken;
  }

  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = (async () => {
    try {
      const now = new Date();
      const refreshExpiresAtMs = stored.refreshTokenExpiresAt?.getTime() ?? null;
      if (
        !stored.refreshToken ||
        (refreshExpiresAtMs !== null && now.getTime() >= refreshExpiresAtMs)
      ) {
        await db
          .update(instanceGithubSettings)
          .set({
            tokenStatus: "expired",
            tokenError: "GitHub OAuth session expired. Please reconnect your GitHub account.",
            updatedAt: now,
          })
          .where(eq(instanceGithubSettings.id, 1));
        return null;
      }

      const clientId = options.envClientId?.trim() || stored.oauthClientId?.trim();
      const clientSecret = options.envClientSecret?.trim() || stored.oauthClientSecret?.trim();
      if (!clientId || !clientSecret) {
        await db
          .update(instanceGithubSettings)
          .set({
            tokenStatus: "refresh_failed",
            tokenError: "OAuth client credentials missing; cannot refresh GitHub token.",
            updatedAt: now,
          })
          .where(eq(instanceGithubSettings.id, 1));
        return null;
      }

      const rotated = await refreshGitHubOAuthToken({
        clientId,
        clientSecret,
        refreshToken: stored.refreshToken,
        fetchImpl: options.fetchImpl,
      });

      const nextAccessExpiry = rotated.expiresIn
        ? new Date(now.getTime() + rotated.expiresIn * 1000)
        : null;
      const nextRefreshExpiry = rotated.refreshTokenExpiresIn
        ? new Date(now.getTime() + rotated.refreshTokenExpiresIn * 1000)
        : stored.refreshTokenExpiresAt;

      await db
        .update(instanceGithubSettings)
        .set({
          accessToken: rotated.accessToken,
          refreshToken: rotated.refreshToken ?? stored.refreshToken,
          accessTokenExpiresAt: nextAccessExpiry,
          refreshTokenExpiresAt: nextRefreshExpiry,
          tokenStatus: "valid",
          tokenError: null,
          updatedAt: now,
        })
        .where(eq(instanceGithubSettings.id, 1));

      return rotated.accessToken;
    } catch (err) {
      const message = err instanceof Error ? err.message : "GitHub OAuth refresh failed";
      options.logger?.warn("plugins.github_token_refresh_failed", { error: message });
      await db
        .update(instanceGithubSettings)
        .set({
          tokenStatus: "refresh_failed",
          tokenError: message,
          updatedAt: new Date(),
        })
        .where(eq(instanceGithubSettings.id, 1));
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export interface PluginUpdateSummaryItem {
  pluginId: string;
  name: string;
  currentVersion: string;
  updateAvailable: boolean;
  latestVersion: string | null;
  latestCommitSha: string | null;
  checkedAt: string;
  error: string | null;
}

/**
 * Checks all GitHub-sourced installed plugins (public & private) for updates.
 * Uses the instance's connected GitHub OAuth token (auto-refreshed) or PAT when available.
 */
export async function checkAllGitHubPluginUpdates(
  db: OryvenDatabase,
  options: {
    logger?: Logger;
    fetchImpl?: typeof fetch;
    onlyIfDue?: boolean;
    fallbackIntervalHours?: number;
    envClientId?: string | null;
    envClientSecret?: string | null;
  } = {},
): Promise<{
  skipped: boolean;
  checkedAt: string;
  checkedCount: number;
  updatesAvailable: number;
  items: PluginUpdateSummaryItem[];
}> {
  const now = new Date();
  const checkedAt = now.toISOString();
  const settings = await getStoredGitHubSettings(db);
  const intervalHours = settings?.updateCheckIntervalHours ?? options.fallbackIntervalHours ?? 6;

  if (options.onlyIfDue) {
    if (intervalHours <= 0) {
      return { skipped: true, checkedAt, checkedCount: 0, updatesAvailable: 0, items: [] };
    }
    if (settings?.lastUpdateCheckAt) {
      const elapsedMs = now.getTime() - settings.lastUpdateCheckAt.getTime();
      if (elapsedMs < intervalHours * 60 * 60 * 1000) {
        return { skipped: true, checkedAt, checkedCount: 0, updatesAvailable: 0, items: [] };
      }
    }
  }

  let token = await getValidGitHubAccessToken(db, {
    envClientId: options.envClientId,
    envClientSecret: options.envClientSecret,
    fetchImpl: options.fetchImpl,
    logger: options.logger,
  });

  const allPlugins = await db.select().from(installedPlugins);
  const githubPlugins = allPlugins.filter((p) => {
    const src = readPluginSourceMeta(p.configJson);
    return src?.type === "github" && Boolean(src.repositoryUrl);
  });

  const items: PluginUpdateSummaryItem[] = [];
  let updatesAvailable = 0;

  for (const plugin of githubPlugins) {
    const src = readPluginSourceMeta(plugin.configJson);
    if (!src?.repositoryUrl) continue;

    let result: GitHubPluginUpdateCheckResult = await checkGitHubPluginUpdate({
      repositoryUrl: src.repositoryUrl,
      ref: src.ref,
      currentVersion: plugin.version,
      currentCommitSha: src.commitSha ?? null,
      token,
      fetchImpl: options.fetchImpl,
    });

    // Retry once with a forced OAuth refresh on HTTP 401
    if (result.error?.includes("HTTP 401") && settings?.authType === "oauth") {
      const refreshed = await getValidGitHubAccessToken(db, {
        envClientId: options.envClientId,
        envClientSecret: options.envClientSecret,
        forceRefresh: true,
        fetchImpl: options.fetchImpl,
        logger: options.logger,
      });
      if (refreshed) {
        token = refreshed;
        result = await checkGitHubPluginUpdate({
          repositoryUrl: src.repositoryUrl,
          ref: src.ref,
          currentVersion: plugin.version,
          currentCommitSha: src.commitSha ?? null,
          token,
          fetchImpl: options.fetchImpl,
        });
      }
    }

    if (result.updateAvailable) {
      updatesAvailable += 1;
    }

    const existingConfig =
      plugin.configJson && typeof plugin.configJson === "object"
        ? (plugin.configJson as Record<string, unknown>)
        : {};
    const nextConfig: Record<string, unknown> = {
      ...existingConfig,
      _update: {
        available: result.updateAvailable,
        latestVersion: result.latestVersion,
        latestCommitSha: result.latestCommitSha,
        checkedAt: result.checkedAt,
        error: result.error,
        ...(result.changelog && result.changelog.length > 0 ? { changelog: result.changelog } : {}),
      },
    };

    await db
      .update(installedPlugins)
      .set({
        configJson: nextConfig,
        updatedAt: now,
      })
      .where(eq(installedPlugins.id, plugin.id));

    items.push({
      pluginId: plugin.id,
      name: plugin.name,
      currentVersion: plugin.version,
      updateAvailable: result.updateAvailable,
      latestVersion: result.latestVersion,
      latestCommitSha: result.latestCommitSha,
      checkedAt: result.checkedAt,
      error: result.error,
    });
  }

  await db
    .insert(instanceGithubSettings)
    .values({
      id: 1,
      lastUpdateCheckAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: instanceGithubSettings.id,
      set: {
        lastUpdateCheckAt: now,
        updatedAt: now,
      },
    });

  options.logger?.info("plugins.update_check.completed", {
    checkedCount: items.length,
    updatesAvailable,
  });

  if (updatesAvailable > 0) {
    realtimeHub.publish({
      type: "plugin.updated",
      userId: null,
      adminOnly: true,
      payload: {
        updatesAvailable,
        plugins: items
          .filter((i) => i.updateAvailable)
          .map((i) => ({
            pluginId: i.pluginId,
            name: i.name,
            currentVersion: i.currentVersion,
            latestVersion: i.latestVersion,
          })),
      },
    });
  }

  return {
    skipped: false,
    checkedAt,
    checkedCount: items.length,
    updatesAvailable,
    items,
  };
}
