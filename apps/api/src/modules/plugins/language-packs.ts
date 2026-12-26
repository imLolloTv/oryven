import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { installedPlugins, type OryvenDatabase } from "@oryven/database";
import { validatePluginManifest } from "@oryven/plugin-sdk";
import { validateLanguagePackDictionary } from "@oryven/shared";
import { eq } from "drizzle-orm";

/**
 * Resolves the default plugins root directory matching `registerPluginsRoutes`.
 */
export function resolvePluginsRootDir(dataDir?: string): string {
  return resolve(dataDir ?? process.env.DATA_DIR ?? "/var/lib/oryven", "plugins");
}

/**
 * Loads and validates an active plugin language pack dictionary for `locale`.
 * Returns `null` for built-in locales (`en`, `it`) or when no matching active pack exists.
 */
export async function loadActiveLanguagePackDictionary(
  db: OryvenDatabase,
  locale: string | null | undefined,
  pluginsRootDir?: string,
): Promise<Record<string, unknown> | null> {
  const requestedCode = locale?.trim().toLowerCase() ?? "";
  if (!requestedCode || requestedCode === "en" || requestedCode === "it") {
    return null;
  }
  const baseCode = requestedCode.split("-")[0] ?? "";
  if (baseCode === "en" || baseCode === "it") {
    return null;
  }
  if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(requestedCode)) {
    return null;
  }

  try {
    const active = await db
      .select({
        id: installedPlugins.id,
        manifestJson: installedPlugins.manifestJson,
      })
      .from(installedPlugins)
      .where(eq(installedPlugins.status, "active"));

    const rootDir = pluginsRootDir ?? resolvePluginsRootDir();
    for (const plugin of active) {
      let manifest: ReturnType<typeof validatePluginManifest>;
      try {
        manifest = validatePluginManifest(plugin.manifestJson);
      } catch {
        continue;
      }
      const match = (manifest.languagePacks ?? []).find((p) => {
        const code = p.code.toLowerCase();
        return code === requestedCode || code === baseCode;
      });
      if (!match) continue;
      const pluginDir = resolve(rootDir, plugin.id);
      const packPath = resolve(pluginDir, match.filePath);
      if (!packPath.startsWith(`${pluginDir}${sep}`)) {
        continue;
      }
      const raw = await readFile(packPath, "utf8");
      const parsed = JSON.parse(raw) as unknown;
      const validated = validateLanguagePackDictionary(parsed);
      if (validated.ok) {
        return validated.dictionary;
      }
    }
  } catch {
    return null;
  }

  return null;
}
