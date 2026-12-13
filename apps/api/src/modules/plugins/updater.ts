import type { Logger } from "@oryven/config";
import { installedPlugins, instanceGithubSettings, type OryvenDatabase } from "@oryven/database";
import { eq } from "drizzle-orm";
import { checkGitHubPluginUpdate, type GitHubPluginUpdateCheckResult } from "./installer.ts";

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
  return {
    available: Boolean(upd.available),
    latestVersion: typeof upd.latestVersion === "string" ? upd.latestVersion : null,
    latestCommitSha: typeof upd.latestCommitSha === "string" ? upd.latestCommitSha : null,
    checkedAt: typeof upd.checkedAt === "string" ? upd.checkedAt : null,
    error: typeof upd.error === "string" ? upd.error : null,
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
 * Uses the instance's connected GitHub OAuth token or PAT when available.
 */
export async function checkAllGitHubPluginUpdates(
  db: OryvenDatabase,
  options: {
    logger?: Logger;
    fetchImpl?: typeof fetch;
    onlyIfDue?: boolean;
    fallbackIntervalHours?: number;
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

  const token = settings?.accessToken ?? null;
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

    const result: GitHubPluginUpdateCheckResult = await checkGitHubPluginUpdate({
      repositoryUrl: src.repositoryUrl,
      ref: src.ref,
      currentVersion: plugin.version,
      currentCommitSha: src.commitSha ?? null,
      token,
      fetchImpl: options.fetchImpl,
    });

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

  // Record lastUpdateCheckAt on singleton settings row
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

  return {
    skipped: false,
    checkedAt,
    checkedCount: items.length,
    updatesAvailable,
    items,
  };
}
