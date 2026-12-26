import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, extname, resolve, sep } from "node:path";
import type { OpenAPIHono } from "@hono/zod-openapi";
import {
  importJobs,
  installedPlugins,
  instanceGithubSettings,
  instanceState,
  type OryvenDatabase,
  pluginAuditLogs,
  withUserContext,
} from "@oryven/database";
import {
  type CoreEventType,
  findUnknownManifestFields,
  PLUGIN_SDK_VERSION,
  PluginManifestValidationError,
  resolveLocalizedPluginManifest,
  validateDeclarativePluginUi,
  validatePluginManifest,
} from "@oryven/plugin-sdk";
import { validateLanguagePackDictionary } from "@oryven/shared";
import { and, desc, eq } from "drizzle-orm";
import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "../../types.ts";
import { extractRequestIp, recordAuditLog } from "../audit/service.ts";
import { constantTimeEqual, generateRandomToken, sha256Hex } from "../auth/crypto.ts";
import { getAuthContext, requireRole } from "../authorization/middleware.ts";
import { resolveRequestLocale } from "../movies/localization.ts";
import type { TmdbAdapterClient } from "../movies/tmdb.ts";
import { type RealtimeEventType, realtimeHub } from "../realtime/hub.ts";
import {
  compareSemverVersions,
  exchangeGitHubOAuthCode,
  extractPluginBundleFromZip,
  extractPluginChangelog,
  fetchGitHubPluginBundle,
  fetchGitHubPluginManifest,
  fetchGitHubUserProfile,
  getRequiredManifestBundleFiles,
  listGitHubRepositories,
  type PluginChangelogEntry,
  validatePluginBundleAssets,
} from "./installer.ts";
import { createPluginStorageApi, dispatchPluginCustomRoute } from "./runtime.ts";
import {
  ORYVEN_PLUGIN_FONTS_CSS,
  ORYVEN_PLUGIN_THEME_CSS,
  ORYVEN_PLUGIN_UI_KIT_JS,
} from "./theme.ts";
import {
  checkAllGitHubPluginUpdates,
  getStoredGitHubSettings,
  getValidGitHubAccessToken,
  readPluginChangelog,
  readPluginSourceMeta,
  readPluginUpdateMeta,
} from "./updater.ts";

export interface PluginsRoutesDeps {
  db: OryvenDatabase;
  tmdb: TmdbAdapterClient;
  requireAuth: MiddlewareHandler<AppEnv>;
  resolveOptionalAuth?: (c: Context<AppEnv>) => Promise<{ userId: string; role: string } | null>;
  dataDir?: string;
  appUrl?: string;
  githubOAuthClientId?: string;
  githubOAuthClientSecret?: string;
  sessionCookieName?: string;
  sessionCookieSecure?: boolean;
  sessionTtlSeconds?: number;
}

const GITHUB_OAUTH_STATE_COOKIE = "oryven_gh_oauth_state";

const ASSET_MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

/**
 * Out-of-process Plugin Host & Idempotent Importer API (M6, PD-042).
 * - Manifest validation strictly enforced via `@oryven/plugin-sdk`.
 * - Explicit admin permission approval required before activation & scoped token issuance.
 * - Zero direct PostgreSQL access for plugins; revocable SHA-256 scoped tokens only.
 * - Import jobs & errors strictly isolated per user under PostgreSQL RLS.
 */
export function registerPluginsRoutes(app: OpenAPIHono<AppEnv>, deps: PluginsRoutesDeps): void {
  const pluginsRootDir = resolve(
    deps.dataDir ?? process.env.DATA_DIR ?? "/var/lib/oryven",
    "plugins",
  );
  const uiKitBootVersion = Date.now().toString(36);

  function injectPluginUiKitHtml(rawHtml: string): string {
    let html = rawHtml.replace(
      /\/api\/v1\/plugins\/theme\.css(?=["'])/g,
      `/api/v1/plugins/theme.css?v=${uiKitBootVersion}`,
    );
    if (!html.includes("data-oryven-fonts")) {
      const fontStyleTag = `<style data-oryven-fonts>${ORYVEN_PLUGIN_FONTS_CSS}\n:root { --oy-font-sans: "DM Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }\nhtml, body, button, input, select, textarea { font-family: var(--oy-font-sans); }</style>`;
      html = html.includes("</head>")
        ? html.replace("</head>", `${fontStyleTag}</head>`)
        : `${fontStyleTag}${html}`;
    }
    if (!html.includes("/api/v1/plugins/ui-kit.js")) {
      const injectTag = `<script src="/api/v1/plugins/ui-kit.js?v=${uiKitBootVersion}" defer></script>`;
      html = html.includes("</body>")
        ? html.replace("</body>", `${injectTag}</body>`)
        : `${html}${injectTag}`;
    }
    return html;
  }

  app.use("/api/v1/admin/plugins", deps.requireAuth, requireRole("ADMIN"));
  app.use("/api/v1/admin/plugins/*", deps.requireAuth, requireRole("ADMIN"));
  app.use("/api/v1/plugins/ui-extensions", deps.requireAuth);
  app.use("/api/v1/plugins/client-scripts", deps.requireAuth);
  app.use("/api/v1/plugins/registry", deps.requireAuth);
  app.use("/api/v1/plugins/:pluginId/assets/*", deps.requireAuth);
  app.use("/api/v1/plugins/:pluginId/config", deps.requireAuth);
  app.use("/api/v1/imports/*", deps.requireAuth);

  // ── Custom Namespaced Plugin API Routes (/api/v1/p/:pluginId/*) (#137) ─────
  app.all("/api/v1/p/:pluginId/*", async (c) => {
    const pluginId = c.req.param("pluginId");
    const prefix = `/api/v1/p/${pluginId}`;
    const rawSubPath = c.req.path.slice(prefix.length) || "/";
    const optionalUser = deps.resolveOptionalAuth ? await deps.resolveOptionalAuth(c) : null;
    return dispatchPluginCustomRoute({
      c,
      db: deps.db,
      pluginsRootDir,
      pluginId,
      subPath: rawSubPath,
      userId: optionalUser?.userId ?? null,
      userRole: optionalUser?.role ?? null,
      sessionCookieName: deps.sessionCookieName,
      sessionCookieSecure: deps.sessionCookieSecure,
      sessionTtlSeconds: deps.sessionTtlSeconds,
    });
  });

  app.all("/api/v1/p/:pluginId", async (c) => {
    const pluginId = c.req.param("pluginId");
    const optionalUser = deps.resolveOptionalAuth ? await deps.resolveOptionalAuth(c) : null;
    return dispatchPluginCustomRoute({
      c,
      db: deps.db,
      pluginsRootDir,
      pluginId,
      subPath: "/",
      userId: optionalUser?.userId ?? null,
      userRole: optionalUser?.role ?? null,
      sessionCookieName: deps.sessionCookieName,
      sessionCookieSecure: deps.sessionCookieSecure,
      sessionTtlSeconds: deps.sessionTtlSeconds,
    });
  });

  // ── Data-Only Plugin Language Packs (/api/v1/i18n/packs) (#254) ───────────
  async function getInstanceDefaultLocaleCode(): Promise<string> {
    try {
      const [row] = await deps.db
        .select({ defaultLocale: instanceState.defaultLocale })
        .from(instanceState)
        .where(eq(instanceState.id, 1))
        .limit(1);
      return row?.defaultLocale?.trim().toLowerCase() || "en";
    } catch {
      return "en";
    }
  }

  app.get("/api/v1/i18n/packs", async (c) => {
    const optionalUser = deps.resolveOptionalAuth ? await deps.resolveOptionalAuth(c) : null;
    const allowedAnonymousCode = optionalUser ? null : await getInstanceDefaultLocaleCode();

    const active = await deps.db
      .select({
        id: installedPlugins.id,
        name: installedPlugins.name,
        version: installedPlugins.version,
        manifestJson: installedPlugins.manifestJson,
      })
      .from(installedPlugins)
      .where(eq(installedPlugins.status, "active"));

    const items: Array<{
      code: string;
      name: string;
      nativeName: string;
      reviewed: boolean;
      provider: string | null;
      pluginId?: string;
      pluginName?: string;
      pluginVersion?: string;
    }> = [];

    const seenCodes = new Set<string>();
    for (const plugin of active) {
      let manifest: ReturnType<typeof validatePluginManifest>;
      try {
        manifest = validatePluginManifest(plugin.manifestJson);
      } catch {
        continue;
      }
      for (const pack of manifest.languagePacks ?? []) {
        const code = pack.code.toLowerCase();
        if (seenCodes.has(code)) continue;
        if (!optionalUser && code !== allowedAnonymousCode) continue;
        seenCodes.add(code);
        items.push({
          code,
          name: pack.name,
          nativeName: pack.nativeName,
          reviewed: pack.reviewed,
          provider: pack.provider ?? null,
          ...(optionalUser
            ? {
                pluginId: plugin.id,
                pluginName: plugin.name,
                pluginVersion: plugin.version,
              }
            : {}),
        });
      }
    }

    return c.json({ items }, 200);
  });

  app.get("/api/v1/i18n/packs/:code", async (c) => {
    const requestedCode = c.req.param("code").trim().toLowerCase();
    if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(requestedCode) || requestedCode === "en") {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            messageCode: "PLUGIN_INVALID_LOCALE_CODE",
            params: { code: requestedCode },
            message: "Invalid locale code",
          },
        },
        400,
      );
    }

    const optionalUser = deps.resolveOptionalAuth ? await deps.resolveOptionalAuth(c) : null;
    if (!optionalUser) {
      const instanceDefault = await getInstanceDefaultLocaleCode();
      if (requestedCode !== instanceDefault) {
        return c.json(
          {
            error: {
              code: "UNAUTHORIZED",
              message: "Authentication required to fetch non-default language packs",
              requestId: c.get("requestId"),
            },
          },
          401,
        );
      }
    }

    const active = await deps.db
      .select({
        id: installedPlugins.id,
        manifestJson: installedPlugins.manifestJson,
      })
      .from(installedPlugins)
      .where(eq(installedPlugins.status, "active"));

    for (const plugin of active) {
      let manifest: ReturnType<typeof validatePluginManifest>;
      try {
        manifest = validatePluginManifest(plugin.manifestJson);
      } catch {
        continue;
      }
      const match = (manifest.languagePacks ?? []).find(
        (p) => p.code.toLowerCase() === requestedCode,
      );
      if (!match) continue;
      const pluginDir = resolve(pluginsRootDir, plugin.id);
      const packPath = resolve(pluginDir, match.filePath);
      if (!packPath.startsWith(`${pluginDir}${sep}`)) {
        continue;
      }
      try {
        const raw = await readFile(packPath, "utf8");
        const parsed = JSON.parse(raw) as unknown;
        const validated = validateLanguagePackDictionary(parsed);
        if (!validated.ok) {
          return c.json(
            {
              error: {
                code: "VALIDATION_ERROR",
                messageCode: "PLUGIN_INVALID_LANGUAGE_PACK",
                message: `Language pack dictionary is invalid: ${validated.reason}`,
              },
            },
            400,
          );
        }
        return c.json(
          {
            code: requestedCode,
            name: match.name,
            nativeName: match.nativeName,
            reviewed: match.reviewed,
            ...(optionalUser ? { pluginId: plugin.id } : {}),
            dictionary: validated.dictionary,
          },
          200,
        );
      } catch {
        return c.json(
          { error: { code: "INTERNAL_ERROR", message: "Failed to read language pack dictionary" } },
          500,
        );
      }
    }

    return c.json(
      {
        error: {
          code: "NOT_FOUND",
          messageCode: "PLUGIN_LANGUAGE_PACK_NOT_FOUND",
          params: { code: requestedCode },
          message: "Language pack not found",
        },
      },
      404,
    );
  });

  // ── Optional Plugin Registry Metadata & Host SDK Version ──────────────────
  // Exposes the single canonical PLUGIN_SDK_VERSION (0.2.0, dot-notation permissions).
  // The legacy 1.0.0 colon-permission compatibility API has been removed and is not supported.
  app.get("/api/v1/plugins/registry", (c) => {
    return c.json(
      {
        sdkVersion: PLUGIN_SDK_VERSION,
        items: [],
      },
      200,
    );
  });

  // ── Shared Oryven Plugin Theme Stylesheet & Custom Dropdown UI Kit (#164) ─
  app.get("/api/v1/plugins/theme.css", (c) => {
    return c.body(ORYVEN_PLUGIN_THEME_CSS, 200, {
      "content-type": "text/css; charset=utf-8",
      "cache-control": "no-cache",
    });
  });

  app.get("/api/v1/plugins/ui-kit.js", (c) => {
    return c.body(ORYVEN_PLUGIN_UI_KIT_JS, 200, {
      "content-type": "application/javascript; charset=utf-8",
      "cache-control": "no-cache",
    });
  });

  // ── Public Client Scripts & Allowlisted Public Assets (opt-in `ui.script`) ──
  function readUserPluginConfig(
    manifestJson: unknown,
    configJson: unknown,
    options: { includeSecrets: boolean },
  ): Record<string, unknown> {
    const manifest = manifestJson as {
      configSchema?: Array<{ key?: string; type?: string }>;
    };
    const secretKeys = new Set(
      (manifest.configSchema ?? [])
        .filter((f) => f.type === "secret" && typeof f.key === "string")
        .map((f) => f.key as string),
    );
    const raw =
      configJson && typeof configJson === "object" && !Array.isArray(configJson)
        ? (configJson as Record<string, unknown>)
        : {};
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(raw)) {
      if (key.startsWith("_")) continue;
      if (secretKeys.has(key)) {
        if (options.includeSecrets) {
          out[key] = typeof value === "string" && value.length > 0 ? "••••••••" : "";
        }
        continue;
      }
      out[key] = value;
    }
    return out;
  }

  app.get("/api/v1/plugins/client-scripts", async (c) => {
    const active = await deps.db
      .select({
        id: installedPlugins.id,
        name: installedPlugins.name,
        version: installedPlugins.version,
        manifestJson: installedPlugins.manifestJson,
        configJson: installedPlugins.configJson,
        approvedPermissions: installedPlugins.approvedPermissions,
      })
      .from(installedPlugins)
      .where(eq(installedPlugins.status, "active"));

    const items: Array<{
      pluginId: string;
      pluginName: string;
      pluginVersion: string;
      id: string;
      scriptUrl: string;
      description?: string;
      config: Record<string, unknown>;
    }> = [];

    for (const plugin of active) {
      if (!plugin.approvedPermissions.includes("ui.script")) continue;
      const manifest = plugin.manifestJson as {
        clientScripts?: Array<{ id?: string; entryPath?: string; description?: string }>;
      };
      const scripts = Array.isArray(manifest.clientScripts) ? manifest.clientScripts : [];
      if (scripts.length === 0) continue;

      const publicConfig = readUserPluginConfig(plugin.manifestJson, plugin.configJson, {
        includeSecrets: false,
      });

      for (const script of scripts) {
        if (
          typeof script.id !== "string" ||
          typeof script.entryPath !== "string" ||
          script.entryPath.includes("..") ||
          script.entryPath.startsWith("/")
        ) {
          continue;
        }
        items.push({
          pluginId: plugin.id,
          pluginName: plugin.name,
          pluginVersion: plugin.version,
          id: script.id,
          scriptUrl: `/api/v1/plugins/${encodeURIComponent(plugin.id)}/public/${script.entryPath}`,
          ...(typeof script.description === "string" ? { description: script.description } : {}),
          config: publicConfig,
        });
      }
    }

    return c.json({ items }, 200, { "cache-control": "no-store" });
  });

  app.get("/api/v1/plugins/:pluginId/public/*", async (c) => {
    const pluginId = c.req.param("pluginId");
    if (!/^[a-z][a-z0-9-]{2,63}$/.test(pluginId)) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid plugin ID",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const [plugin] = await deps.db
      .select({
        status: installedPlugins.status,
        approvedPermissions: installedPlugins.approvedPermissions,
        manifestJson: installedPlugins.manifestJson,
      })
      .from(installedPlugins)
      .where(eq(installedPlugins.id, pluginId))
      .limit(1);

    if (
      !plugin ||
      plugin.status !== "active" ||
      !plugin.approvedPermissions.includes("ui.script")
    ) {
      return c.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "Plugin is not active or lacks ui.script permission",
            requestId: c.get("requestId"),
          },
        },
        403,
      );
    }

    const prefix = `/api/v1/plugins/${pluginId}/public/`;
    const rawRelPath = decodeURIComponent(c.req.path.slice(prefix.length)).replace(/^\/+/, "");
    if (!rawRelPath || rawRelPath.includes("..")) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid asset path",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const manifest = plugin.manifestJson as {
      clientScripts?: Array<{ entryPath?: string; publicAssets?: string[] }>;
    };
    const allowlisted = new Set<string>();
    for (const script of manifest.clientScripts ?? []) {
      if (typeof script.entryPath === "string") allowlisted.add(script.entryPath);
      for (const asset of script.publicAssets ?? []) {
        if (typeof asset === "string") allowlisted.add(asset);
      }
    }

    if (!allowlisted.has(rawRelPath)) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Public plugin asset not declared in manifest",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    const pluginDir = resolve(pluginsRootDir, pluginId);
    const targetFile = resolve(pluginDir, rawRelPath);
    if (!targetFile.startsWith(`${pluginDir}${sep}`)) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid asset path",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    try {
      const content = await readFile(targetFile);
      const ext = extname(targetFile).toLowerCase();
      const mime = ASSET_MIME_TYPES[ext] ?? "application/octet-stream";
      if (ext === ".html") {
        const html = injectPluginUiKitHtml(content.toString("utf8"));
        return c.body(html, 200, {
          "content-type": mime,
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
          "content-security-policy":
            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'self'",
        });
      }
      return c.body(content, 200, {
        "content-type": mime,
        "cache-control": "no-cache",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; sandbox",
      });
    } catch {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Plugin public asset not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }
  });

  // ── Bundled Plugin UI Assets (extracted from uploaded .zip) ────────────────
  app.get("/api/v1/plugins/:pluginId/assets/*", async (c) => {
    const pluginId = c.req.param("pluginId");
    if (!/^[a-z][a-z0-9-]{2,63}$/.test(pluginId)) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid plugin ID",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const [plugin] = await deps.db
      .select({
        status: installedPlugins.status,
        approvedPermissions: installedPlugins.approvedPermissions,
        manifestJson: installedPlugins.manifestJson,
      })
      .from(installedPlugins)
      .where(eq(installedPlugins.id, pluginId))
      .limit(1);

    if (
      !plugin ||
      plugin.status !== "active" ||
      !plugin.approvedPermissions.includes("ui.register")
    ) {
      return c.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "Plugin is not active or lacks ui.register permission",
            requestId: c.get("requestId"),
          },
        },
        403,
      );
    }

    const prefix = `/api/v1/plugins/${pluginId}/assets/`;
    const rawRelPath = decodeURIComponent(c.req.path.slice(prefix.length)).replace(/^\/+/, "");
    if (!rawRelPath || rawRelPath.includes("..")) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid asset path",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const manifest = plugin.manifestJson as {
      uiExtensions?: Array<{ entryPath?: string; adminOnly?: boolean }>;
    };
    const declaredUiEntries = (manifest.uiExtensions ?? [])
      .map((ext) => ext.entryPath)
      .filter((p): p is string => typeof p === "string" && p.length > 0);
    const isAllowedUiAssetPath =
      declaredUiEntries.includes(rawRelPath) || /^(?:ui|assets|public|dist)\//.test(rawRelPath);
    if (
      !isAllowedUiAssetPath ||
      rawRelPath.startsWith("server/") ||
      rawRelPath === "manifest.json"
    ) {
      return c.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "Requested file is not an exposed plugin UI asset",
            requestId: c.get("requestId"),
          },
        },
        403,
      );
    }
    const isAdminOnlyEntry = (manifest.uiExtensions ?? []).some(
      (ext) => ext.adminOnly === true && ext.entryPath === rawRelPath,
    );
    if (isAdminOnlyEntry) {
      const auth = getAuthContext(c);
      const isAdmin = auth.user.role === "ADMIN" || auth.user.role === "OWNER";
      if (!isAdmin) {
        return c.json(
          {
            error: {
              code: "FORBIDDEN",
              message: "Administrator privileges required to access this plugin UI",
              requestId: c.get("requestId"),
            },
          },
          403,
        );
      }
    }

    const pluginDir = resolve(pluginsRootDir, pluginId);
    const targetFile = resolve(pluginDir, rawRelPath);
    if (!targetFile.startsWith(`${pluginDir}${sep}`)) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid asset path",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    try {
      const content = await readFile(targetFile);
      const ext = extname(targetFile).toLowerCase();
      const mime = ASSET_MIME_TYPES[ext] ?? "application/octet-stream";
      if (ext === ".html") {
        const html = injectPluginUiKitHtml(content.toString("utf8"));
        return c.body(html, 200, {
          "content-type": mime,
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
          "content-security-policy":
            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'self'",
        });
      }
      return c.body(content, 200, {
        "content-type": mime,
        "cache-control": "no-cache",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; sandbox",
      });
    } catch {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Plugin asset not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }
  });

  // ── Scoped Plugin Token Introspection & Out-of-Process APIs (#137) ─────────
  async function authenticatePluginBearer(c: Context<AppEnv>) {
    const authHeader = c.req.header("authorization") ?? "";
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (!match?.[1]) return null;
    const tokenHash = await sha256Hex(match[1].trim());
    const [plugin] = await deps.db
      .select()
      .from(installedPlugins)
      .where(and(eq(installedPlugins.tokenHash, tokenHash), eq(installedPlugins.status, "active")))
      .limit(1);
    return plugin ?? null;
  }

  app.get("/api/v1/plugins/self", async (c) => {
    const plugin = await authenticatePluginBearer(c);
    if (!plugin) {
      return c.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "Invalid or revoked plugin token",
            requestId: c.get("requestId"),
          },
        },
        401,
      );
    }

    return c.json(
      {
        id: plugin.id,
        name: plugin.name,
        version: plugin.version,
        status: plugin.status,
        approvedPermissions: plugin.approvedPermissions,
      },
      200,
    );
  });

  app.get("/api/v1/plugins/self/storage", async (c) => {
    const plugin = await authenticatePluginBearer(c);
    if (!plugin) {
      return c.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "Invalid plugin token",
            requestId: c.get("requestId"),
          },
        },
        401,
      );
    }
    const approved = new Set(plugin.approvedPermissions);
    if (!approved.has("storage.read")) {
      return c.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "Permission 'storage.read' required",
            requestId: c.get("requestId"),
          },
        },
        403,
      );
    }
    const userId = c.req.query("userId")?.trim() || null;
    const scope = userId ? "user" : "global";
    const storage = createPluginStorageApi(deps.db, plugin.id, userId, approved);
    const key = c.req.query("key")?.trim();
    if (key) {
      const value = await storage.get(key, scope);
      return c.json({ key, value }, 200);
    }
    const items = await storage.list(c.req.query("prefix")?.trim(), scope);
    return c.json({ items }, 200);
  });

  app.put("/api/v1/plugins/self/storage/:key", async (c) => {
    const plugin = await authenticatePluginBearer(c);
    if (!plugin) {
      return c.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "Invalid plugin token",
            requestId: c.get("requestId"),
          },
        },
        401,
      );
    }
    const approved = new Set(plugin.approvedPermissions);
    if (!approved.has("storage.write")) {
      return c.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "Permission 'storage.write' required",
            requestId: c.get("requestId"),
          },
        },
        403,
      );
    }
    const body = (await c.req.json().catch(() => ({}))) as { value?: unknown; userId?: string };
    const userId =
      typeof body.userId === "string" && body.userId.trim() ? body.userId.trim() : null;
    const storage = createPluginStorageApi(deps.db, plugin.id, userId, approved);
    const key = c.req.param("key");
    try {
      await storage.set(key, body.value ?? null, userId ? "user" : "global");
      return c.json({ key, ok: true }, 200);
    } catch (err) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: err instanceof Error ? err.message : "Failed to write plugin storage",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }
  });

  app.delete("/api/v1/plugins/self/storage/:key", async (c) => {
    const plugin = await authenticatePluginBearer(c);
    if (!plugin) {
      return c.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "Invalid plugin token",
            requestId: c.get("requestId"),
          },
        },
        401,
      );
    }
    const approved = new Set(plugin.approvedPermissions);
    if (!approved.has("storage.write")) {
      return c.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "Permission 'storage.write' required",
            requestId: c.get("requestId"),
          },
        },
        403,
      );
    }
    const userId = c.req.query("userId")?.trim() || null;
    const storage = createPluginStorageApi(deps.db, plugin.id, userId, approved);
    await storage.delete(c.req.param("key"), userId ? "user" : "global");
    return c.body(null, 204);
  });

  app.post("/api/v1/plugins/self/events", async (c) => {
    const plugin = await authenticatePluginBearer(c);
    if (!plugin) {
      return c.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "Invalid plugin token",
            requestId: c.get("requestId"),
          },
        },
        401,
      );
    }
    const approved = new Set(plugin.approvedPermissions);
    if (!approved.has("events.emit")) {
      return c.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "Permission 'events.emit' required",
            requestId: c.get("requestId"),
          },
        },
        403,
      );
    }
    const body = (await c.req.json().catch(() => ({}))) as {
      type?: CoreEventType;
      userId?: string | null;
      payload?: Record<string, unknown>;
    };
    const requestedType =
      typeof body.type === "string" && body.type.trim() ? body.type.trim() : "plugin.event";
    if (requestedType !== "plugin.event" && !requestedType.startsWith(`plugin.${plugin.id}.`)) {
      return c.json(
        {
          error: {
            code: "FORBIDDEN",
            message: `Plugins may only emit 'plugin.event' or 'plugin.${plugin.id}.*' events`,
            requestId: c.get("requestId"),
          },
        },
        403,
      );
    }
    const targetUserId = typeof body.userId === "string" ? body.userId.trim() : "";
    if (!targetUserId || !plugin.installedByUserId || targetUserId !== plugin.installedByUserId) {
      return c.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "Plugins cannot emit global events or target another user via self/events",
            requestId: c.get("requestId"),
          },
        },
        403,
      );
    }
    const ev = realtimeHub.publish({
      type: requestedType as RealtimeEventType,
      userId: targetUserId,
      payload: { ...(body.payload ?? {}), pluginId: plugin.id },
    });
    return c.json({ id: ev.id, seq: ev.seq }, 202);
  });

  // ── User-accessible Public Plugin Config (for Declarative Plugin UI #139) ──
  app.get("/api/v1/plugins/:pluginId/config", async (c) => {
    const pluginId = c.req.param("pluginId");
    const [plugin] = await deps.db
      .select({
        id: installedPlugins.id,
        status: installedPlugins.status,
        manifestJson: installedPlugins.manifestJson,
        configJson: installedPlugins.configJson,
      })
      .from(installedPlugins)
      .where(eq(installedPlugins.id, pluginId))
      .limit(1);

    if (!plugin || plugin.status !== "active") {
      return c.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Plugin not found or inactive",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.json(
      {
        pluginId: plugin.id,
        config: readUserPluginConfig(plugin.manifestJson, plugin.configJson, {
          includeSecrets: false,
        }),
      },
      200,
    );
  });

  // ── Declarative UI Extension Slots (safe, zero arbitrary DOM scripts) ──────
  app.get("/api/v1/plugins/ui-extensions", async (c) => {
    const auth = getAuthContext(c);
    const isAdmin = auth.user.role === "ADMIN" || auth.user.role === "OWNER";

    const active = await deps.db
      .select({
        id: installedPlugins.id,
        name: installedPlugins.name,
        version: installedPlugins.version,
        description: installedPlugins.description,
        manifestJson: installedPlugins.manifestJson,
        approvedPermissions: installedPlugins.approvedPermissions,
      })
      .from(installedPlugins)
      .where(eq(installedPlugins.status, "active"));

    const locale = resolveRequestLocale(c);
    const extensions = [];
    for (const plugin of active) {
      if (!plugin.approvedPermissions.includes("ui.register")) continue;
      let localizedManifest = plugin.manifestJson as {
        name?: string;
        uiExtensions?: Array<Record<string, unknown>>;
      };
      try {
        localizedManifest = resolveLocalizedPluginManifest(
          validatePluginManifest(plugin.manifestJson),
          locale,
        ) as unknown as { name?: string; uiExtensions?: Array<Record<string, unknown>> };
      } catch {
        // fall back to stored manifest
      }
      for (const ext of localizedManifest.uiExtensions ?? []) {
        if (ext.adminOnly === true && !isAdmin) continue;
        let resolvedDeclarativeUi = ext.declarativeUi ?? undefined;
        if (
          !resolvedDeclarativeUi &&
          typeof ext.uiSchemaPath === "string" &&
          !ext.uiSchemaPath.includes("..") &&
          !ext.uiSchemaPath.startsWith("/")
        ) {
          const pluginDir = resolve(pluginsRootDir, plugin.id);
          const schemaFile = resolve(pluginDir, ext.uiSchemaPath);
          if (schemaFile.startsWith(`${pluginDir}${sep}`)) {
            try {
              const rawText = await readFile(schemaFile, "utf8");
              resolvedDeclarativeUi = validateDeclarativePluginUi(JSON.parse(rawText));
            } catch {
              // Invalid or missing declarative UI schema file: skip declarative payload
            }
          }
        }
        // Guard against stale/empty navigation items whose bundled entryPath no longer exists (#132)
        if (ext.point === "navigation.item") {
          const hasEntryPath =
            typeof ext.entryPath === "string" &&
            !ext.entryPath.includes("..") &&
            !ext.entryPath.startsWith("/");
          const hasEntryUrl =
            typeof ext.entryUrl === "string" && ext.entryUrl.startsWith("https://");
          if (!resolvedDeclarativeUi && !hasEntryUrl) {
            if (!hasEntryPath) continue;
            const pluginDir = resolve(pluginsRootDir, plugin.id);
            const entryFile = resolve(pluginDir, ext.entryPath as string);
            if (!entryFile.startsWith(`${pluginDir}${sep}`)) continue;
            try {
              await access(entryFile);
            } catch {
              continue;
            }
          }
        }
        extensions.push({
          pluginId: plugin.id,
          pluginName: plugin.name,
          pluginVersion: plugin.version,
          pluginDescription: plugin.description,
          ...ext,
          ...(resolvedDeclarativeUi ? { declarativeUi: resolvedDeclarativeUi } : {}),
        });
      }
    }
    return c.json({ items: extensions }, 200, { "cache-control": "no-store" });
  });

  // ── Admin Plugin Management Lifecycle ──────────────────────────────────────
  async function writePluginBundleFiles(pluginId: string, files: Map<string, Uint8Array>) {
    const pluginDir = resolve(pluginsRootDir, pluginId);
    await rm(pluginDir, { recursive: true, force: true });
    await mkdir(pluginDir, { recursive: true });
    for (const [relPath, fileBytes] of files.entries()) {
      const dest = resolve(pluginDir, relPath);
      if (!dest.startsWith(`${pluginDir}${sep}`)) continue;
      await mkdir(dirname(dest), { recursive: true });
      await writeFile(dest, fileBytes);
    }
  }

  async function resolveGitHubOAuthCredentials() {
    const stored = await getStoredGitHubSettings(deps.db);
    const envClientId = deps.githubOAuthClientId?.trim() || null;
    const envClientSecret = deps.githubOAuthClientSecret?.trim() || null;
    const dbClientId = stored?.oauthClientId?.trim() || null;
    const dbClientSecret = stored?.oauthClientSecret?.trim() || null;

    if (envClientId && envClientSecret) {
      return {
        clientId: envClientId,
        clientSecret: envClientSecret,
        source: "env" as const,
        stored,
      };
    }
    if (dbClientId && dbClientSecret) {
      return {
        clientId: dbClientId,
        clientSecret: dbClientSecret,
        source: "db" as const,
        stored,
      };
    }
    return {
      clientId: envClientId ?? dbClientId,
      clientSecret: null,
      source: "none" as const,
      stored,
    };
  }

  function buildGitHubCallbackUrl(reqUrl: string): string {
    if (deps.appUrl?.trim()) {
      return `${deps.appUrl.replace(/\/+$/, "")}/api/v1/admin/plugins/github/oauth/callback`;
    }
    const parsed = new URL(reqUrl);
    return `${parsed.origin}/api/v1/admin/plugins/github/oauth/callback`;
  }

  // ── GitHub OAuth & PAT Connection Management (for public & private repos) ──
  app.get("/api/v1/admin/plugins/github/status", async (c) => {
    const { clientId, clientSecret, source, stored } = await resolveGitHubOAuthCredentials();
    return c.json(
      {
        connected: Boolean(stored?.accessToken),
        authType: stored?.accessToken ? (stored.authType ?? "pat") : "none",
        tokenStatus: stored?.accessToken ? (stored.tokenStatus ?? "valid") : "none",
        tokenError: stored?.tokenError ?? null,
        accessTokenExpiresAt: stored?.accessTokenExpiresAt
          ? stored.accessTokenExpiresAt.toISOString()
          : null,
        accountLogin: stored?.accountLogin ?? null,
        accountAvatarUrl: stored?.accountAvatarUrl ?? null,
        connectedAt: stored?.connectedAt ? stored.connectedAt.toISOString() : null,
        oauthConfigured: Boolean(clientId && clientSecret),
        oauthClientIdSource: source,
        oauthClientId: clientId,
        callbackUrl: buildGitHubCallbackUrl(c.req.url),
        updateCheckIntervalHours: stored?.updateCheckIntervalHours ?? 6,
        lastUpdateCheckAt: stored?.lastUpdateCheckAt
          ? stored.lastUpdateCheckAt.toISOString()
          : null,
      },
      200,
    );
  });

  app.put("/api/v1/admin/plugins/github/oauth-config", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      oauthClientId?: string | null;
      oauthClientSecret?: string | null;
      updateCheckIntervalHours?: number;
    };

    const existing = await getStoredGitHubSettings(deps.db);
    const nextClientId =
      body.oauthClientId !== undefined
        ? body.oauthClientId?.trim() || null
        : (existing?.oauthClientId ?? null);
    const nextClientSecret =
      body.oauthClientSecret && body.oauthClientSecret.trim().length > 0
        ? body.oauthClientSecret.trim()
        : (existing?.oauthClientSecret ?? null);
    const rawInterval = body.updateCheckIntervalHours;
    const nextInterval =
      typeof rawInterval === "number" && Number.isFinite(rawInterval)
        ? Math.min(168, Math.max(0, Math.trunc(rawInterval)))
        : (existing?.updateCheckIntervalHours ?? 6);

    await deps.db
      .insert(instanceGithubSettings)
      .values({
        id: 1,
        oauthClientId: nextClientId,
        oauthClientSecret: nextClientSecret,
        updateCheckIntervalHours: nextInterval,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: instanceGithubSettings.id,
        set: {
          oauthClientId: nextClientId,
          oauthClientSecret: nextClientSecret,
          updateCheckIntervalHours: nextInterval,
          updatedAt: new Date(),
        },
      });

    return c.json(
      {
        oauthConfigured: Boolean(
          (deps.githubOAuthClientId && deps.githubOAuthClientSecret) ||
            (nextClientId && nextClientSecret),
        ),
        oauthClientId: nextClientId,
        updateCheckIntervalHours: nextInterval,
      },
      200,
    );
  });

  app.get("/api/v1/admin/plugins/github/oauth/start", async (c) => {
    const { clientId, clientSecret } = await resolveGitHubOAuthCredentials();
    if (!clientId || !clientSecret) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message:
              "GitHub OAuth is not configured. Set GITHUB_OAUTH_CLIENT_ID / GITHUB_OAUTH_CLIENT_SECRET or save them in Admin -> Plugins.",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const state = generateRandomToken(24);
    setCookie(c, GITHUB_OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: "Lax",
      secure: deps.sessionCookieSecure ?? false,
      path: "/api/v1/admin/plugins/github/oauth",
      maxAge: 600,
    });

    const redirectUri = buildGitHubCallbackUrl(c.req.url);
    const authorizeUrl = new URL("https://github.com/login/oauth/authorize");
    authorizeUrl.searchParams.set("client_id", clientId);
    authorizeUrl.searchParams.set("redirect_uri", redirectUri);
    authorizeUrl.searchParams.set("scope", "repo read:user");
    authorizeUrl.searchParams.set("state", state);

    return c.redirect(authorizeUrl.toString(), 302);
  });

  app.get("/api/v1/admin/plugins/github/oauth/callback", async (c) => {
    const appBase = (deps.appUrl ?? "").replace(/\/+$/, "");
    const redirectBack = (status: string, reason?: string) => {
      const target = `${appBase}/admin/plugins?github=${encodeURIComponent(status)}${reason ? `&reason=${encodeURIComponent(reason)}` : ""}`;
      return c.redirect(target, 302);
    };

    const code = c.req.query("code")?.trim();
    const state = c.req.query("state")?.trim();
    const ghError = c.req.query("error")?.trim();
    const expectedState = getCookie(c, GITHUB_OAUTH_STATE_COOKIE);
    deleteCookie(c, GITHUB_OAUTH_STATE_COOKIE, {
      path: "/api/v1/admin/plugins/github/oauth",
    });

    if (ghError) {
      return redirectBack("error", ghError);
    }
    if (!code || !state || !expectedState || !constantTimeEqual(state, expectedState)) {
      return redirectBack("error", "invalid_state");
    }

    const { clientId, clientSecret } = await resolveGitHubOAuthCredentials();
    if (!clientId || !clientSecret) {
      return redirectBack("error", "oauth_not_configured");
    }

    try {
      const tokenResult = await exchangeGitHubOAuthCode({
        clientId,
        clientSecret,
        code,
        redirectUri: buildGitHubCallbackUrl(c.req.url),
      });
      const profile = await fetchGitHubUserProfile(tokenResult.accessToken);
      const now = new Date();
      const accessTokenExpiresAt = tokenResult.expiresIn
        ? new Date(now.getTime() + tokenResult.expiresIn * 1000)
        : null;
      const refreshTokenExpiresAt = tokenResult.refreshTokenExpiresIn
        ? new Date(now.getTime() + tokenResult.refreshTokenExpiresIn * 1000)
        : null;

      await deps.db
        .insert(instanceGithubSettings)
        .values({
          id: 1,
          authType: "oauth",
          accessToken: tokenResult.accessToken,
          refreshToken: tokenResult.refreshToken,
          accessTokenExpiresAt,
          refreshTokenExpiresAt,
          tokenStatus: "valid",
          tokenError: null,
          accountLogin: profile.login,
          accountAvatarUrl: profile.avatarUrl,
          connectedAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: instanceGithubSettings.id,
          set: {
            authType: "oauth",
            accessToken: tokenResult.accessToken,
            refreshToken: tokenResult.refreshToken,
            accessTokenExpiresAt,
            refreshTokenExpiresAt,
            tokenStatus: "valid",
            tokenError: null,
            accountLogin: profile.login,
            accountAvatarUrl: profile.avatarUrl,
            connectedAt: now,
            updatedAt: now,
          },
        });

      return redirectBack("connected");
    } catch (err) {
      return redirectBack(
        "error",
        err instanceof Error ? err.message.slice(0, 120) : "oauth_exchange_failed",
      );
    }
  });

  app.post("/api/v1/admin/plugins/github/pat", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { token?: string };
    const token = body.token?.trim();
    if (!token || token.length < 10) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "A valid GitHub Personal Access Token is required.",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    let profile: Awaited<ReturnType<typeof fetchGitHubUserProfile>>;
    try {
      profile = await fetchGitHubUserProfile(token);
    } catch (err) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: err instanceof Error ? err.message : "Failed to verify GitHub token.",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const now = new Date();
    await deps.db
      .insert(instanceGithubSettings)
      .values({
        id: 1,
        authType: "pat",
        accessToken: token,
        refreshToken: null,
        accessTokenExpiresAt: null,
        refreshTokenExpiresAt: null,
        tokenStatus: "valid",
        tokenError: null,
        accountLogin: profile.login,
        accountAvatarUrl: profile.avatarUrl,
        connectedAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: instanceGithubSettings.id,
        set: {
          authType: "pat",
          accessToken: token,
          refreshToken: null,
          accessTokenExpiresAt: null,
          refreshTokenExpiresAt: null,
          tokenStatus: "valid",
          tokenError: null,
          accountLogin: profile.login,
          accountAvatarUrl: profile.avatarUrl,
          connectedAt: now,
          updatedAt: now,
        },
      });

    return c.json(
      {
        connected: true,
        authType: "pat",
        accountLogin: profile.login,
        accountAvatarUrl: profile.avatarUrl,
        connectedAt: now.toISOString(),
      },
      200,
    );
  });

  app.delete("/api/v1/admin/plugins/github/connection", async (c) => {
    await deps.db
      .insert(instanceGithubSettings)
      .values({
        id: 1,
        authType: "none",
        accessToken: null,
        refreshToken: null,
        accessTokenExpiresAt: null,
        refreshTokenExpiresAt: null,
        tokenStatus: "valid",
        tokenError: null,
        accountLogin: null,
        accountAvatarUrl: null,
        connectedAt: null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: instanceGithubSettings.id,
        set: {
          authType: "none",
          accessToken: null,
          refreshToken: null,
          accessTokenExpiresAt: null,
          refreshTokenExpiresAt: null,
          tokenStatus: "valid",
          tokenError: null,
          accountLogin: null,
          accountAvatarUrl: null,
          connectedAt: null,
          updatedAt: new Date(),
        },
      });

    return c.json({ connected: false }, 200);
  });

  app.get("/api/v1/admin/plugins/github/repos", async (c) => {
    const token = await getValidGitHubAccessToken(deps.db, {
      envClientId: deps.githubOAuthClientId,
      envClientSecret: deps.githubOAuthClientSecret,
    });
    if (!token) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message:
              "GitHub is not connected or the OAuth session has expired. Reconnect GitHub in Admin -> Plugins.",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const query = c.req.query("q") ?? "";
    try {
      const repos = await listGitHubRepositories(token, { query, perPage: 60 });
      return c.json({ items: repos }, 200);
    } catch (err) {
      return c.json(
        {
          error: {
            code: "UPSTREAM_ERROR",
            message: err instanceof Error ? err.message : "Failed to list GitHub repositories.",
            requestId: c.get("requestId"),
          },
        },
        502,
      );
    }
  });

  app.get("/api/v1/admin/plugins", async (c) => {
    const [plugins, logs] = await Promise.all([
      deps.db.select().from(installedPlugins).orderBy(desc(installedPlugins.updatedAt)),
      deps.db.select().from(pluginAuditLogs).orderBy(desc(pluginAuditLogs.createdAt)).limit(50),
    ]);

    const locale = resolveRequestLocale(c);
    return c.json(
      {
        availableBuiltins: [],
        items: plugins.map((p) => {
          let localizedManifest = p.manifestJson;
          let localizedName = p.name;
          let localizedDescription = p.description;
          try {
            const resolved = resolveLocalizedPluginManifest(
              validatePluginManifest(p.manifestJson),
              locale,
            );
            localizedManifest = resolved;
            localizedName = resolved.name;
            localizedDescription = resolved.description;
          } catch {
            // fall back to stored fields
          }
          return {
            id: p.id,
            name: localizedName,
            version: p.version,
            description: localizedDescription,
            author: p.author,
            status: p.status,
            approvedPermissions: p.approvedPermissions,
            config: readUserPluginConfig(p.manifestJson, p.configJson, { includeSecrets: false }),
            source: readPluginSourceMeta(p.configJson),
            update: readPluginUpdateMeta(p.configJson),
            changelog: readPluginChangelog(p.configJson),
            manifest: localizedManifest,
            createdAt: p.createdAt.toISOString(),
            updatedAt: p.updatedAt.toISOString(),
          };
        }),
        auditLogs: logs.map((l) => ({
          id: l.id,
          pluginId: l.pluginId,
          actorUserId: l.actorUserId,
          action: l.action,
          details: l.details,
          createdAt: l.createdAt.toISOString(),
        })),
      },
      200,
    );
  });

  async function installValidatedPlugin(
    manifest: ReturnType<typeof validatePluginManifest>,
    actorUserId: string,
    sourceMeta: Record<string, unknown>,
    changelog: PluginChangelogEntry[] = [],
    bundleFiles?: Map<string, Uint8Array>,
  ): Promise<
    | { ok: true; status: "installed" | "active" }
    | "downgrade"
    | "missing_assets"
    | "incompatible_version"
    | "invalid_language_pack"
  > {
    if (compareSemverVersions(manifest.sdkVersion, PLUGIN_SDK_VERSION) > 0) {
      return "incompatible_version";
    }
    const currentOryvenVersion = process.env.ORYVEN_VERSION?.trim() || "1.2.0";
    if (
      manifest.oryvenVersion?.min &&
      compareSemverVersions(currentOryvenVersion, manifest.oryvenVersion.min) < 0
    ) {
      return "incompatible_version";
    }
    if (
      manifest.oryvenVersion?.max &&
      compareSemverVersions(currentOryvenVersion, manifest.oryvenVersion.max) > 0
    ) {
      return "incompatible_version";
    }

    if (manifest.languagePacks && manifest.languagePacks.length > 0) {
      const hasExecutableCode =
        Boolean(manifest.eventHandler) ||
        (manifest.routes?.length ?? 0) > 0 ||
        (manifest.clientScripts?.length ?? 0) > 0;
      if (hasExecutableCode) {
        return "invalid_language_pack";
      }
      for (const pack of manifest.languagePacks) {
        if (pack.code.trim().toLowerCase() === "en") {
          return "invalid_language_pack";
        }
        let rawText: string | null = null;
        if (bundleFiles) {
          const bytes = bundleFiles.get(pack.filePath);
          if (!bytes) return "missing_assets";
          rawText = new TextDecoder().decode(bytes);
        } else {
          const pluginDir = resolve(pluginsRootDir, manifest.id);
          const packPath = resolve(pluginDir, pack.filePath);
          if (!packPath.startsWith(`${pluginDir}${sep}`)) return "missing_assets";
          try {
            rawText = await readFile(packPath, "utf8");
          } catch {
            return "missing_assets";
          }
        }
        try {
          const parsed = JSON.parse(rawText) as unknown;
          const validated = validateLanguagePackDictionary(parsed);
          if (!validated.ok) {
            return "invalid_language_pack";
          }
        } catch {
          return "invalid_language_pack";
        }
      }
    }

    const [existing] = await deps.db
      .select({
        version: installedPlugins.version,
        status: installedPlugins.status,
        configJson: installedPlugins.configJson,
        approvedPermissions: installedPlugins.approvedPermissions,
        tokenHash: installedPlugins.tokenHash,
      })
      .from(installedPlugins)
      .where(eq(installedPlugins.id, manifest.id))
      .limit(1);
    if (existing && compareSemverVersions(manifest.version, existing.version) < 0) {
      return "downgrade";
    }
    if (bundleFiles) await writePluginBundleFiles(manifest.id, bundleFiles);
    if (!bundleFiles) {
      const missingAssets = [];
      for (const relativePath of getRequiredManifestBundleFiles(manifest)) {
        const pluginDir = resolve(pluginsRootDir, manifest.id);
        const assetPath = resolve(pluginDir, relativePath);
        if (!assetPath.startsWith(`${pluginDir}${sep}`)) {
          missingAssets.push(relativePath);
          continue;
        }
        try {
          await access(assetPath);
        } catch {
          missingAssets.push(relativePath);
        }
      }
      if (missingAssets.length > 0) return "missing_assets";
    }

    const preservedUserConfig: Record<string, unknown> = {};
    if (
      existing?.configJson &&
      typeof existing.configJson === "object" &&
      !Array.isArray(existing.configJson)
    ) {
      for (const [k, v] of Object.entries(existing.configJson as Record<string, unknown>)) {
        if (k === "_source" || k === "_changelog" || k === "_update") continue;
        preservedUserConfig[k] = v;
      }
    }

    const mergedConfig: Record<string, unknown> = {
      ...preservedUserConfig,
      _source: sourceMeta,
      ...(changelog.length > 0 ? { _changelog: changelog } : {}),
    };

    const existingApproved = new Set(existing?.approvedPermissions ?? []);
    const allPermissionsStillApproved = manifest.permissions.every((p) => existingApproved.has(p));
    const nextStatus =
      existing && existing.status === "active" && allPermissionsStillApproved
        ? "active"
        : "installed";
    const nextTokenHash = nextStatus === "active" ? (existing?.tokenHash ?? null) : null;

    await deps.db.transaction(async (tx) => {
      await tx
        .insert(installedPlugins)
        .values({
          id: manifest.id,
          name: manifest.name,
          version: manifest.version,
          description: manifest.description,
          author: manifest.author.name,
          status: "installed",
          manifestJson: manifest,
          approvedPermissions: [],
          configJson: mergedConfig,
          tokenHash: null,
          installedByUserId: actorUserId,
        })
        .onConflictDoUpdate({
          target: installedPlugins.id,
          set: {
            name: manifest.name,
            version: manifest.version,
            description: manifest.description,
            author: manifest.author.name,
            manifestJson: manifest,
            configJson: mergedConfig,
            status: nextStatus,
            tokenHash: nextTokenHash,
            updatedAt: new Date(),
          },
        });

      await tx.insert(pluginAuditLogs).values({
        pluginId: manifest.id,
        actorUserId,
        action: "install",
        details: {
          version: manifest.version,
          requestedPermissions: manifest.permissions,
          source: sourceMeta,
        },
      });
    });
    return { ok: true, status: nextStatus };
  }

  function installError(
    c: Context<AppEnv>,
    result:
      | true
      | "downgrade"
      | "missing_assets"
      | "incompatible_version"
      | "invalid_language_pack",
  ) {
    if (result === "downgrade") {
      return c.json(
        {
          error: {
            code: "CONFLICT",
            message: "Plugin downgrade is not allowed.",
            requestId: c.get("requestId"),
          },
        },
        409,
      );
    }
    if (result === "incompatible_version") {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Plugin requires a newer Oryven or Plugin SDK version than this instance.",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }
    if (result === "invalid_language_pack") {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message:
              "Language pack must be data-only, cannot override built-in 'en', and must contain valid JSON dictionaries.",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }
    return c.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Plugin manifest declares files that are missing from the installed bundle.",
          requestId: c.get("requestId"),
        },
      },
      400,
    );
  }

  app.post("/api/v1/admin/plugins/install", async (c) => {
    const auth = getAuthContext(c);
    const body = (await c.req.json()) as { manifest?: unknown };

    let manifest: ReturnType<typeof validatePluginManifest>;
    const unknownFields = findUnknownManifestFields(body.manifest);
    try {
      manifest = validatePluginManifest(body.manifest);
    } catch (err) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: err instanceof Error ? err.message : "Invalid plugin manifest",
            ...(err instanceof PluginManifestValidationError
              ? { details: { issues: err.issues } }
              : {}),
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const warnings =
      unknownFields.length > 0
        ? [
            `Unrecognized manifest fields were ignored by this Oryven version: ${unknownFields.join(", ")}.`,
          ]
        : [];

    const installed = await installValidatedPlugin(
      manifest,
      auth.user.id,
      { type: "manifest" },
      extractPluginChangelog(null, manifest),
    );
    if (typeof installed === "string") return installError(c, installed);

    return c.json(
      {
        id: manifest.id,
        name: manifest.name,
        version: manifest.version,
        status: installed.status,
        requestedPermissions: manifest.permissions,
        warnings,
      },
      201,
    );
  });

  app.post("/api/v1/admin/plugins/install/github", async (c) => {
    const auth = getAuthContext(c);
    const body = (await c.req.json().catch(() => ({}))) as {
      repositoryUrl?: string;
      ref?: string;
    };

    if (!body.repositoryUrl?.trim()) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "repositoryUrl is required (e.g. https://github.com/owner/repo)",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const token = await getValidGitHubAccessToken(deps.db, {
      envClientId: deps.githubOAuthClientId,
      envClientSecret: deps.githubOAuthClientSecret,
    });

    let manifest: ReturnType<typeof validatePluginManifest>;
    let repoInfo: { owner: string; repo: string; normalizedUrl: string };
    let resolvedRef: string;
    let commitSha: string | null = null;
    let isPrivate = false;
    let bundledFiles = 0;
    let fetchedBundle: Awaited<ReturnType<typeof fetchGitHubPluginBundle>> | null = null;
    let changelog: PluginChangelogEntry[] = [];
    let unknownFields: string[] = [];

    try {
      const bundle = await fetchGitHubPluginBundle(body.repositoryUrl, body.ref, { token });
      fetchedBundle = bundle;
      manifest = bundle.manifest;
      repoInfo = bundle.repo;
      resolvedRef = bundle.resolvedRef;
      commitSha = bundle.commitSha;
      isPrivate = bundle.isPrivate;
      bundledFiles = bundle.files.size;
      changelog = extractPluginChangelog(bundle.files, manifest);
      unknownFields = bundle.unknownManifestFields;
    } catch (bundleErr) {
      // Fallback to manifest-only fetch ONLY if the plugin declares zero local server/UI bundle files (#197)
      try {
        const fetched = await fetchGitHubPluginManifest(body.repositoryUrl, body.ref, { token });
        const requiredFiles = getRequiredManifestBundleFiles(fetched.manifest);
        if (requiredFiles.length > 0) {
          return c.json(
            {
              error: {
                code: "VALIDATION_ERROR",
                message:
                  bundleErr instanceof Error
                    ? bundleErr.message
                    : `Plugin requires bundled files (${requiredFiles.join(", ")}) that could not be downloaded from GitHub.`,
                requestId: c.get("requestId"),
              },
            },
            400,
          );
        }
        manifest = fetched.manifest;
        repoInfo = fetched.repo;
        resolvedRef = fetched.resolvedRef;
        commitSha = fetched.commitSha ?? null;
        isPrivate = fetched.isPrivate ?? false;
        changelog = extractPluginChangelog(null, manifest);
      } catch {
        return c.json(
          {
            error: {
              code: "VALIDATION_ERROR",
              message:
                bundleErr instanceof Error
                  ? bundleErr.message
                  : "Failed to fetch plugin from GitHub",
              ...(bundleErr instanceof PluginManifestValidationError
                ? { details: { issues: bundleErr.issues } }
                : {}),
              requestId: c.get("requestId"),
            },
          },
          400,
        );
      }
    }

    const sourceMeta = {
      type: "github" as const,
      repositoryUrl: repoInfo.normalizedUrl,
      owner: repoInfo.owner,
      repo: repoInfo.repo,
      ref: resolvedRef,
      commitSha,
      isPrivate,
      bundledFiles,
    };

    const warnings =
      unknownFields.length > 0
        ? [
            `Unrecognized manifest fields were ignored by this Oryven version: ${unknownFields.join(", ")}.`,
          ]
        : [];

    const installed = await installValidatedPlugin(
      manifest,
      auth.user.id,
      sourceMeta,
      changelog,
      fetchedBundle?.files,
    );
    if (typeof installed === "string") return installError(c, installed);

    return c.json(
      {
        id: manifest.id,
        name: manifest.name,
        version: manifest.version,
        status: installed.status,
        source: sourceMeta,
        requestedPermissions: manifest.permissions,
        warnings,
      },
      201,
    );
  });

  app.post("/api/v1/admin/plugins/check-updates", async (c) => {
    const result = await checkAllGitHubPluginUpdates(deps.db, {
      onlyIfDue: false,
      envClientId: deps.githubOAuthClientId,
      envClientSecret: deps.githubOAuthClientSecret,
    });
    return c.json(result, 200);
  });

  app.post("/api/v1/admin/plugins/:pluginId/update", async (c) => {
    const auth = getAuthContext(c);
    const pluginId = c.req.param("pluginId");

    const [plugin] = await deps.db
      .select()
      .from(installedPlugins)
      .where(eq(installedPlugins.id, pluginId))
      .limit(1);

    if (!plugin) {
      return c.json(
        {
          error: { code: "NOT_FOUND", message: "Plugin not found", requestId: c.get("requestId") },
        },
        404,
      );
    }

    const source = readPluginSourceMeta(plugin.configJson);
    if (!source || source.type !== "github" || !source.repositoryUrl) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Only plugins installed from GitHub can be updated automatically.",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const token = await getValidGitHubAccessToken(deps.db, {
      envClientId: deps.githubOAuthClientId,
      envClientSecret: deps.githubOAuthClientSecret,
    });

    let bundle: Awaited<ReturnType<typeof fetchGitHubPluginBundle>>;
    try {
      bundle = await fetchGitHubPluginBundle(source.repositoryUrl, source.ref, { token });
    } catch (err) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message:
              err instanceof Error ? err.message : "Failed to download plugin update from GitHub.",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    if (bundle.manifest.id !== pluginId) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: `Remote manifest ID "${bundle.manifest.id}" does not match installed plugin "${pluginId}".`,
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    if (compareSemverVersions(bundle.manifest.version, plugin.version) < 0) {
      return c.json(
        {
          error: {
            code: "CONFLICT",
            message: "Plugin downgrade is not allowed.",
            requestId: c.get("requestId"),
          },
        },
        409,
      );
    }

    const currentOryvenVersion = process.env.ORYVEN_VERSION?.trim() || "1.2.0";
    if (
      compareSemverVersions(bundle.manifest.sdkVersion, PLUGIN_SDK_VERSION) > 0 ||
      (bundle.manifest.oryvenVersion?.min &&
        compareSemverVersions(currentOryvenVersion, bundle.manifest.oryvenVersion.min) < 0) ||
      (bundle.manifest.oryvenVersion?.max &&
        compareSemverVersions(currentOryvenVersion, bundle.manifest.oryvenVersion.max) > 0)
    ) {
      return installError(c, "incompatible_version");
    }

    await writePluginBundleFiles(pluginId, bundle.files);

    // Preserve active status if no new permissions were requested; otherwise require re-approval
    const approvedSet = new Set(plugin.approvedPermissions);
    const requiresReapproval = bundle.manifest.permissions.some((perm) => !approvedSet.has(perm));
    const nextStatus = requiresReapproval ? "installed" : plugin.status;
    const nextTokenHash = requiresReapproval ? null : plugin.tokenHash;

    const now = new Date();
    const existingConfig =
      plugin.configJson && typeof plugin.configJson === "object"
        ? (plugin.configJson as Record<string, unknown>)
        : {};
    const nextSource = {
      type: "github" as const,
      repositoryUrl: bundle.repo.normalizedUrl,
      owner: bundle.repo.owner,
      repo: bundle.repo.repo,
      ref: bundle.resolvedRef,
      commitSha: bundle.commitSha,
      isPrivate: bundle.isPrivate,
      bundledFiles: bundle.files.size,
    };
    const extractedChangelog = extractPluginChangelog(bundle.files, bundle.manifest);
    const nextConfig: Record<string, unknown> = {
      ...existingConfig,
      _source: nextSource,
      ...(extractedChangelog.length > 0 ? { _changelog: extractedChangelog } : {}),
      _update: {
        available: false,
        latestVersion: bundle.manifest.version,
        latestCommitSha: bundle.commitSha,
        checkedAt: now.toISOString(),
        error: null,
      },
    };

    await deps.db.transaction(async (tx) => {
      await tx
        .update(installedPlugins)
        .set({
          name: bundle.manifest.name,
          version: bundle.manifest.version,
          description: bundle.manifest.description,
          author: bundle.manifest.author.name,
          manifestJson: bundle.manifest,
          configJson: nextConfig,
          status: nextStatus,
          tokenHash: nextTokenHash,
          updatedAt: now,
        })
        .where(eq(installedPlugins.id, pluginId));

      await tx.insert(pluginAuditLogs).values({
        pluginId,
        actorUserId: auth.user.id,
        action: "update",
        details: {
          previousVersion: plugin.version,
          newVersion: bundle.manifest.version,
          commitSha: bundle.commitSha,
          requiresReapproval,
        },
      });
    });

    realtimeHub.publish({
      type: "plugin.updated",
      userId: null,
      adminOnly: true,
      payload: { pluginId, version: bundle.manifest.version, status: nextStatus },
    });

    const warnings =
      bundle.unknownManifestFields.length > 0
        ? [
            `Unrecognized manifest fields were ignored by this Oryven version: ${bundle.unknownManifestFields.join(", ")}.`,
          ]
        : [];

    return c.json(
      {
        id: pluginId,
        name: bundle.manifest.name,
        previousVersion: plugin.version,
        version: bundle.manifest.version,
        status: nextStatus,
        requiresReapproval,
        source: nextSource,
        warnings,
      },
      200,
    );
  });

  app.post("/api/v1/admin/plugins/install/zip", async (c) => {
    const auth = getAuthContext(c);
    const formData = await c.req.formData().catch(() => null);
    const fileEntry = formData?.get("file");

    if (!(fileEntry instanceof File)) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Missing 'file' field containing a plugin .zip archive",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    let bundle: ReturnType<typeof extractPluginBundleFromZip>;
    try {
      const bytes = new Uint8Array(await fileEntry.arrayBuffer());
      bundle = extractPluginBundleFromZip(bytes);
    } catch (err) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: err instanceof Error ? err.message : "Invalid plugin ZIP archive",
            ...(err instanceof PluginManifestValidationError
              ? { details: { issues: err.issues } }
              : {}),
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const { manifest, files, unknownManifestFields } = bundle;
    const missingAssets = validatePluginBundleAssets(manifest, files);
    if (missingAssets.length > 0) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: `Plugin ZIP archive is missing required files declared in its manifest: ${missingAssets.join(", ")}.`,
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }
    const warnings =
      unknownManifestFields.length > 0
        ? [
            `Unrecognized manifest fields were ignored by this Oryven version: ${unknownManifestFields.join(", ")}.`,
          ]
        : [];
    const installed = await installValidatedPlugin(
      manifest,
      auth.user.id,
      {
        type: "zip",
        filename: fileEntry.name,
        bundledFiles: files.size,
      },
      extractPluginChangelog(files, manifest),
      files,
    );
    if (typeof installed === "string") return installError(c, installed);

    return c.json(
      {
        id: manifest.id,
        name: manifest.name,
        version: manifest.version,
        status: installed.status,
        source: { type: "zip", filename: fileEntry.name },
        requestedPermissions: manifest.permissions,
        warnings,
      },
      201,
    );
  });

  app.get("/api/v1/admin/plugins/:pluginId/config", async (c) => {
    const pluginId = c.req.param("pluginId");
    const [plugin] = await deps.db
      .select({
        id: installedPlugins.id,
        status: installedPlugins.status,
        manifestJson: installedPlugins.manifestJson,
        configJson: installedPlugins.configJson,
        approvedPermissions: installedPlugins.approvedPermissions,
      })
      .from(installedPlugins)
      .where(eq(installedPlugins.id, pluginId))
      .limit(1);

    if (!plugin) {
      return c.json(
        {
          error: { code: "NOT_FOUND", message: "Plugin not found", requestId: c.get("requestId") },
        },
        404,
      );
    }

    const manifest = validatePluginManifest(plugin.manifestJson);
    return c.json(
      {
        pluginId: plugin.id,
        status: plugin.status,
        approvedPermissions: plugin.approvedPermissions,
        configSchema: manifest.configSchema,
        config: readUserPluginConfig(plugin.manifestJson, plugin.configJson, {
          includeSecrets: true,
        }),
      },
      200,
    );
  });

  app.put("/api/v1/admin/plugins/:pluginId/config", async (c) => {
    const auth = getAuthContext(c);
    const pluginId = c.req.param("pluginId");
    const body = (await c.req.json().catch(() => null)) as {
      config?: Record<string, unknown>;
    } | null;

    if (!body || !body.config || typeof body.config !== "object" || Array.isArray(body.config)) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Body must include a 'config' object",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const [plugin] = await deps.db
      .select({
        id: installedPlugins.id,
        manifestJson: installedPlugins.manifestJson,
        configJson: installedPlugins.configJson,
      })
      .from(installedPlugins)
      .where(eq(installedPlugins.id, pluginId))
      .limit(1);

    if (!plugin) {
      return c.json(
        {
          error: { code: "NOT_FOUND", message: "Plugin not found", requestId: c.get("requestId") },
        },
        404,
      );
    }

    const manifest = validatePluginManifest(plugin.manifestJson);
    const existingRaw =
      plugin.configJson &&
      typeof plugin.configJson === "object" &&
      !Array.isArray(plugin.configJson)
        ? (plugin.configJson as Record<string, unknown>)
        : {};

    const nextConfig: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(existingRaw)) {
      if (k.startsWith("_")) nextConfig[k] = v;
    }

    for (const field of manifest.configSchema) {
      const incoming = body.config[field.key];
      if (incoming === undefined || incoming === null || incoming === "") {
        if (field.type === "secret" && typeof existingRaw[field.key] === "string") {
          nextConfig[field.key] = existingRaw[field.key];
          continue;
        }
        if (field.required) {
          return c.json(
            {
              error: {
                code: "VALIDATION_ERROR",
                message: `Configuration field '${field.key}' is required`,
                requestId: c.get("requestId"),
              },
            },
            400,
          );
        }
        continue;
      }

      switch (field.type) {
        case "boolean": {
          if (typeof incoming !== "boolean") {
            return c.json(
              {
                error: {
                  code: "VALIDATION_ERROR",
                  message: `Field '${field.key}' must be a boolean`,
                  requestId: c.get("requestId"),
                },
              },
              400,
            );
          }
          nextConfig[field.key] = incoming;
          break;
        }
        case "number": {
          const num = typeof incoming === "number" ? incoming : Number(incoming);
          if (!Number.isFinite(num)) {
            return c.json(
              {
                error: {
                  code: "VALIDATION_ERROR",
                  message: `Field '${field.key}' must be a finite number`,
                  requestId: c.get("requestId"),
                },
              },
              400,
            );
          }
          nextConfig[field.key] = num;
          break;
        }
        case "url": {
          if (typeof incoming !== "string") {
            return c.json(
              {
                error: {
                  code: "VALIDATION_ERROR",
                  message: `Field '${field.key}' must be a URL string`,
                  requestId: c.get("requestId"),
                },
              },
              400,
            );
          }
          const trimmed = incoming.trim();
          const isRelativePath = trimmed.startsWith("/") && !trimmed.startsWith("//");
          if (!isRelativePath) {
            try {
              const parsed = new URL(trimmed);
              if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
                throw new Error("Unsupported protocol");
              }
            } catch {
              return c.json(
                {
                  error: {
                    code: "VALIDATION_ERROR",
                    message: `Field '${field.key}' must be a valid http(s) URL or relative path`,
                    requestId: c.get("requestId"),
                  },
                },
                400,
              );
            }
          }
          nextConfig[field.key] = trimmed;
          break;
        }
        case "select": {
          if (
            typeof incoming !== "string" ||
            (field.options && field.options.length > 0 && !field.options.includes(incoming))
          ) {
            return c.json(
              {
                error: {
                  code: "VALIDATION_ERROR",
                  message: `Field '${field.key}' must be one of: ${(field.options ?? []).join(", ")}`,
                  requestId: c.get("requestId"),
                },
              },
              400,
            );
          }
          nextConfig[field.key] = incoming;
          break;
        }
        case "secret":
        case "string": {
          if (typeof incoming !== "string") {
            return c.json(
              {
                error: {
                  code: "VALIDATION_ERROR",
                  message: `Field '${field.key}' must be a string`,
                  requestId: c.get("requestId"),
                },
              },
              400,
            );
          }
          if (field.type === "secret" && incoming === "••••••••" && existingRaw[field.key]) {
            nextConfig[field.key] = existingRaw[field.key];
          } else {
            nextConfig[field.key] = incoming.trim();
          }
          break;
        }
      }
    }

    await deps.db.transaction(async (tx) => {
      await tx
        .update(installedPlugins)
        .set({
          configJson: nextConfig,
          updatedAt: new Date(),
        })
        .where(eq(installedPlugins.id, pluginId));

      await tx.insert(pluginAuditLogs).values({
        pluginId,
        actorUserId: auth.user.id,
        action: "configure",
        details: {
          updatedKeys: Object.keys(nextConfig).filter((k) => !k.startsWith("_")),
        },
      });
    });

    return c.json(
      {
        pluginId,
        config: readUserPluginConfig(plugin.manifestJson, nextConfig, { includeSecrets: true }),
      },
      200,
    );
  });

  app.post("/api/v1/admin/plugins/:pluginId/activate", async (c) => {
    const auth = getAuthContext(c);
    const pluginId = c.req.param("pluginId");
    const body = (await c.req.json()) as { approvedPermissions?: string[] };

    const [plugin] = await deps.db
      .select()
      .from(installedPlugins)
      .where(eq(installedPlugins.id, pluginId))
      .limit(1);

    if (!plugin) {
      return c.json(
        {
          error: { code: "NOT_FOUND", message: "Plugin not found", requestId: c.get("requestId") },
        },
        404,
      );
    }

    const manifest = validatePluginManifest(plugin.manifestJson);

    // Ensure all local bundled files declared in the manifest exist on disk before activation (#218)
    const requiredFiles = getRequiredManifestBundleFiles(manifest);
    if (requiredFiles.length > 0) {
      const pluginDir = resolve(pluginsRootDir, pluginId);
      const missingOnDisk: string[] = [];
      for (const relPath of requiredFiles) {
        const absPath = resolve(pluginDir, relPath);
        if (!absPath.startsWith(`${pluginDir}${sep}`)) {
          missingOnDisk.push(relPath);
          continue;
        }
        try {
          await access(absPath);
        } catch {
          missingOnDisk.push(relPath);
        }
      }
      if (missingOnDisk.length > 0) {
        return c.json(
          {
            error: {
              code: "VALIDATION_ERROR",
              message: `Cannot activate plugin "${pluginId}": missing required bundled files on disk (${missingOnDisk.join(", ")}). Reinstall the plugin from a ZIP bundle or GitHub release.`,
              requestId: c.get("requestId"),
            },
          },
          400,
        );
      }
    }

    const approved = new Set(body.approvedPermissions ?? []);
    const missing = manifest.permissions.filter((perm) => !approved.has(perm));
    if (missing.length > 0) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: `Explicit permission approval required for: ${missing.join(", ")}`,
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const rawToken = `oryven_plg_${generateRandomToken(32)}`;
    const tokenHash = await sha256Hex(rawToken);

    await deps.db.transaction(async (tx) => {
      await tx
        .update(installedPlugins)
        .set({
          status: "active",
          approvedPermissions: manifest.permissions,
          tokenHash,
          updatedAt: new Date(),
        })
        .where(eq(installedPlugins.id, pluginId));

      await tx.insert(pluginAuditLogs).values({
        pluginId,
        actorUserId: auth.user.id,
        action: "activate",
        details: { approvedPermissions: manifest.permissions },
      });
    });

    realtimeHub.publish({
      type: "plugin.activated",
      userId: null,
      payload: { pluginId, version: manifest.version },
    });

    void recordAuditLog(deps.db, {
      category: "plugins",
      action: "plugin.enabled",
      actorUserId: auth.user.id,
      actorUsername: auth.user.username,
      targetType: "plugin",
      targetId: pluginId,
      message: `Activated plugin "${pluginId}" with ${manifest.permissions.length} approved permission(s)`,
      metadata: { approvedPermissions: manifest.permissions },
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });

    return c.json(
      {
        id: pluginId,
        status: "active",
        approvedPermissions: manifest.permissions,
        scopedToken: rawToken,
      },
      200,
    );
  });

  app.post("/api/v1/admin/plugins/:pluginId/deactivate", async (c) => {
    const auth = getAuthContext(c);
    const pluginId = c.req.param("pluginId");
    const updated = await deps.db
      .update(installedPlugins)
      .set({ status: "disabled", tokenHash: null, updatedAt: new Date() })
      .where(eq(installedPlugins.id, pluginId))
      .returning({ id: installedPlugins.id });

    if (updated.length === 0) {
      return c.json(
        {
          error: { code: "NOT_FOUND", message: "Plugin not found", requestId: c.get("requestId") },
        },
        404,
      );
    }

    await deps.db.insert(pluginAuditLogs).values({
      pluginId,
      actorUserId: auth.user.id,
      action: "deactivate",
      details: {},
    });

    realtimeHub.publish({
      type: "plugin.deactivated",
      userId: null,
      payload: { pluginId },
    });

    void recordAuditLog(deps.db, {
      category: "plugins",
      action: "plugin.disabled",
      actorUserId: auth.user.id,
      actorUsername: auth.user.username,
      targetType: "plugin",
      targetId: pluginId,
      message: `Disabled plugin "${pluginId}"`,
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });

    return c.json({ id: pluginId, status: "disabled" }, 200);
  });

  app.delete("/api/v1/admin/plugins/:pluginId", async (c) => {
    const auth = getAuthContext(c);
    const pluginId = c.req.param("pluginId");
    const deleted = await deps.db
      .delete(installedPlugins)
      .where(eq(installedPlugins.id, pluginId))
      .returning({ id: installedPlugins.id });
    if (deleted.length === 0) {
      return c.json(
        {
          error: { code: "NOT_FOUND", message: "Plugin not found", requestId: c.get("requestId") },
        },
        404,
      );
    }
    await rm(resolve(pluginsRootDir, pluginId), { recursive: true, force: true }).catch(() => {});
    await deps.db.insert(pluginAuditLogs).values({
      pluginId,
      actorUserId: auth.user.id,
      action: "uninstall",
      details: { userMediaPreserved: true },
    });

    realtimeHub.publish({
      type: "plugin.deactivated",
      userId: null,
      payload: { pluginId, uninstalled: true },
    });

    void recordAuditLog(deps.db, {
      category: "plugins",
      action: "plugin.uninstalled",
      severity: "warn",
      actorUserId: auth.user.id,
      actorUsername: auth.user.username,
      targetType: "plugin",
      targetId: pluginId,
      message: `Uninstalled plugin "${pluginId}"`,
      ipAddress: extractRequestIp(c),
      requestId: c.get("requestId"),
    });

    return c.body(null, 204);
  });

  // ── User-Isolated Import Jobs ──────────────────────────────────────────────
  const ALLOWED_IMPORT_JOB_STATUSES = new Set(["pending", "running", "completed", "failed"]);
  const MAX_IMPORT_JOB_ITEMS = 100_000;

  app.post("/api/v1/imports/jobs", async (c) => {
    const auth = getAuthContext(c);
    const pluginBearer = await authenticatePluginBearer(c);
    const isAdmin = auth.user.role === "ADMIN" || auth.user.role === "OWNER";
    const pluginCanImport =
      pluginBearer !== null &&
      (pluginBearer.approvedPermissions.includes("activity.write") ||
        pluginBearer.approvedPermissions.includes("library.write"));

    if (!isAdmin && !pluginCanImport) {
      return c.json(
        {
          error: {
            code: "FORBIDDEN",
            message: "Recording import jobs requires administrator or authorized plugin privileges",
            requestId: c.get("requestId"),
          },
        },
        403,
      );
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      source?: string;
      pluginId?: string;
      status?: string;
      dryRun?: boolean;
      totalItems?: number;
      processedItems?: number;
      importedItems?: number;
      skippedItems?: number;
      failedItems?: number;
      summary?: Record<string, unknown>;
    };

    const source =
      typeof body.source === "string" && body.source.trim()
        ? body.source.trim().slice(0, 64)
        : "plugin";
    const status =
      typeof body.status === "string" && body.status.trim()
        ? body.status.trim().toLowerCase()
        : "completed";

    if (!ALLOWED_IMPORT_JOB_STATUSES.has(status)) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid import job status",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const parseCount = (val: unknown, fallback = 0): number | null => {
      if (val === undefined || val === null) return fallback;
      if (typeof val !== "number" || !Number.isFinite(val) || !Number.isInteger(val)) return null;
      if (val < 0 || val > MAX_IMPORT_JOB_ITEMS) return null;
      return val;
    };

    const totalItems = parseCount(body.totalItems, 0);
    const processedItems = parseCount(body.processedItems, totalItems ?? 0);
    const importedItems = parseCount(body.importedItems, 0);
    const skippedItems = parseCount(body.skippedItems, 0);
    const failedItems = parseCount(body.failedItems, 0);

    if (
      totalItems === null ||
      processedItems === null ||
      importedItems === null ||
      skippedItems === null ||
      failedItems === null ||
      processedItems > totalItems ||
      importedItems + skippedItems + failedItems > totalItems
    ) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Import job item counts are invalid or inconsistent",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const created = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [row] = await tx
        .insert(importJobs)
        .values({
          userId: auth.user.id,
          source,
          pluginId:
            pluginBearer?.id ??
            (typeof body.pluginId === "string" ? body.pluginId.slice(0, 128) : null),
          status,
          dryRun: Boolean(body.dryRun),
          totalItems,
          processedItems,
          importedItems,
          skippedItems,
          failedItems,
          summaryJson: body.summary ?? {},
          completedAt: status === "completed" || status === "failed" ? new Date() : null,
        })
        .returning({ id: importJobs.id });
      return row;
    });

    return c.json({ id: created?.id ?? null }, 201);
  });
  app.get("/api/v1/imports/jobs", async (c) => {
    const auth = getAuthContext(c);
    const rows = await withUserContext(deps.db, auth.user.id, async (tx) =>
      tx
        .select()
        .from(importJobs)
        .where(eq(importJobs.userId, auth.user.id))
        .orderBy(desc(importJobs.createdAt))
        .limit(30),
    );
    return c.json(
      {
        items: rows.map((r) => ({
          id: r.id,
          source: r.source,
          pluginId: r.pluginId,
          status: r.status,
          dryRun: r.dryRun,
          totalItems: r.totalItems,
          processedItems: r.processedItems,
          importedItems: r.importedItems,
          skippedItems: r.skippedItems,
          failedItems: r.failedItems,
          summary: r.summaryJson,
          createdAt: r.createdAt.toISOString(),
          completedAt: r.completedAt ? r.completedAt.toISOString() : null,
        })),
      },
      200,
    );
  });
}
