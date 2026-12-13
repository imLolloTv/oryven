import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, extname, resolve, sep } from "node:path";
import type { OpenAPIHono } from "@hono/zod-openapi";
import {
  type OryvenDatabase,
  importJobs,
  installedPlugins,
  pluginAuditLogs,
  withUserContext,
} from "@oryven/database";
import { validatePluginManifest } from "@oryven/plugin-sdk";
import { and, desc, eq } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { generateRandomToken, sha256Hex } from "../auth/crypto.ts";
import { getAuthContext, requireRole } from "../authorization/middleware.ts";
import type { TmdbAdapterClient } from "../movies/tmdb.ts";
import { ORYVEN_PLUGIN_SDK_VERSION } from "./compatibility.ts";
import { extractPluginBundleFromZip, fetchGitHubPluginManifest } from "./installer.ts";
import { ORYVEN_PLUGIN_THEME_CSS } from "./theme.ts";

export interface PluginsRoutesDeps {
  db: OryvenDatabase;
  tmdb: TmdbAdapterClient;
  requireAuth: MiddlewareHandler<AppEnv>;
  dataDir?: string;
}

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

  app.use("/api/v1/admin/plugins", deps.requireAuth, requireRole("ADMIN"));
  app.use("/api/v1/admin/plugins/*", deps.requireAuth, requireRole("ADMIN"));
  app.use("/api/v1/plugins/ui-extensions", deps.requireAuth);
  app.use("/api/v1/plugins/registry", deps.requireAuth);
  app.use("/api/v1/plugins/:pluginId/assets/*", deps.requireAuth);
  app.use("/api/v1/imports/*", deps.requireAuth);

  // ── Optional Plugin Registry Metadata & Host SDK Version (#3) ──────────────
  app.get("/api/v1/plugins/registry", (c) => {
    return c.json(
      {
        sdkVersion: ORYVEN_PLUGIN_SDK_VERSION,
        items: [],
      },
      200,
    );
  });

  // ── Shared Oryven Plugin Theme Stylesheet ──────────────────────────────────
  app.get("/api/v1/plugins/theme.css", (c) => {
    return c.body(ORYVEN_PLUGIN_THEME_CSS, 200, {
      "content-type": "text/css; charset=utf-8",
      "cache-control": "no-cache",
    });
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
      const mime =
        ASSET_MIME_TYPES[extname(targetFile).toLowerCase()] ?? "application/octet-stream";
      return c.body(content, 200, {
        "content-type": mime,
        "cache-control": "no-cache",
        "x-content-type-options": "nosniff",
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

  // ── Scoped Plugin Token Introspection (for out-of-process plugins) ─────────
  app.get("/api/v1/plugins/self", async (c) => {
    const authHeader = c.req.header("authorization") ?? "";
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (!match?.[1]) {
      return c.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "Plugin Bearer token required",
            requestId: c.get("requestId"),
          },
        },
        401,
      );
    }

    const tokenHash = await sha256Hex(match[1].trim());
    const [plugin] = await deps.db
      .select()
      .from(installedPlugins)
      .where(and(eq(installedPlugins.tokenHash, tokenHash), eq(installedPlugins.status, "active")))
      .limit(1);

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

  // ── Declarative UI Extension Slots (safe, zero arbitrary DOM scripts) ──────
  app.get("/api/v1/plugins/ui-extensions", async (c) => {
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

    const extensions = [];
    for (const plugin of active) {
      if (!plugin.approvedPermissions.includes("ui.register")) continue;
      const manifest = plugin.manifestJson as { uiExtensions?: Array<Record<string, unknown>> };
      for (const ext of manifest.uiExtensions ?? []) {
        extensions.push({
          pluginId: plugin.id,
          pluginName: plugin.name,
          pluginVersion: plugin.version,
          pluginDescription: plugin.description,
          ...ext,
        });
      }
    }
    return c.json({ items: extensions }, 200);
  });

  // ── Admin Plugin Management Lifecycle ──────────────────────────────────────
  app.get("/api/v1/admin/plugins", async (c) => {
    const [plugins, logs] = await Promise.all([
      deps.db.select().from(installedPlugins).orderBy(desc(installedPlugins.updatedAt)),
      deps.db.select().from(pluginAuditLogs).orderBy(desc(pluginAuditLogs.createdAt)).limit(50),
    ]);

    return c.json(
      {
        availableBuiltins: [],
        items: plugins.map((p) => ({
          id: p.id,
          name: p.name,
          version: p.version,
          description: p.description,
          author: p.author,
          status: p.status,
          approvedPermissions: p.approvedPermissions,
          config: p.configJson,
          manifest: p.manifestJson,
          createdAt: p.createdAt.toISOString(),
          updatedAt: p.updatedAt.toISOString(),
        })),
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
  ) {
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
          configJson: { _source: sourceMeta },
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
            configJson: { _source: sourceMeta },
            status: "installed",
            tokenHash: null,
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
  }

  app.post("/api/v1/admin/plugins/install", async (c) => {
    const auth = getAuthContext(c);
    const body = (await c.req.json()) as { manifest?: unknown };

    let manifest: ReturnType<typeof validatePluginManifest>;
    try {
      manifest = validatePluginManifest(body.manifest);
    } catch (err) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: err instanceof Error ? err.message : "Invalid plugin manifest",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    await installValidatedPlugin(manifest, auth.user.id, { type: "manifest" });

    return c.json(
      {
        id: manifest.id,
        name: manifest.name,
        version: manifest.version,
        status: "installed",
        requestedPermissions: manifest.permissions,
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

    let fetched: Awaited<ReturnType<typeof fetchGitHubPluginManifest>>;
    try {
      fetched = await fetchGitHubPluginManifest(body.repositoryUrl, body.ref);
    } catch (err) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: err instanceof Error ? err.message : "Failed to fetch plugin from GitHub",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    await installValidatedPlugin(fetched.manifest, auth.user.id, {
      type: "github",
      repositoryUrl: fetched.repo.normalizedUrl,
      ref: fetched.resolvedRef,
    });

    return c.json(
      {
        id: fetched.manifest.id,
        name: fetched.manifest.name,
        version: fetched.manifest.version,
        status: "installed",
        source: {
          type: "github",
          repositoryUrl: fetched.repo.normalizedUrl,
          ref: fetched.resolvedRef,
        },
        requestedPermissions: fetched.manifest.permissions,
      },
      201,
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
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const { manifest, files } = bundle;
    const pluginDir = resolve(pluginsRootDir, manifest.id);
    await rm(pluginDir, { recursive: true, force: true });
    await mkdir(pluginDir, { recursive: true });
    for (const [relPath, fileBytes] of files.entries()) {
      const dest = resolve(pluginDir, relPath);
      if (!dest.startsWith(`${pluginDir}${sep}`)) continue;
      await mkdir(dirname(dest), { recursive: true });
      await writeFile(dest, fileBytes);
    }

    await installValidatedPlugin(manifest, auth.user.id, {
      type: "zip",
      filename: fileEntry.name,
      bundledFiles: files.size,
    });

    return c.json(
      {
        id: manifest.id,
        name: manifest.name,
        version: manifest.version,
        status: "installed",
        source: { type: "zip", filename: fileEntry.name },
        requestedPermissions: manifest.permissions,
      },
      201,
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
    return c.body(null, 204);
  });

  // ── User-Isolated Import Jobs ──────────────────────────────────────────────
  app.post("/api/v1/imports/jobs", async (c) => {
    const auth = getAuthContext(c);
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
        ? body.status.trim().slice(0, 32)
        : "completed";

    const created = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [row] = await tx
        .insert(importJobs)
        .values({
          userId: auth.user.id,
          source,
          pluginId: typeof body.pluginId === "string" ? body.pluginId.slice(0, 128) : null,
          status,
          dryRun: Boolean(body.dryRun),
          totalItems: Math.max(0, Math.trunc(Number(body.totalItems) || 0)),
          processedItems: Math.max(
            0,
            Math.trunc(Number(body.processedItems ?? body.totalItems) || 0),
          ),
          importedItems: Math.max(0, Math.trunc(Number(body.importedItems) || 0)),
          skippedItems: Math.max(0, Math.trunc(Number(body.skippedItems) || 0)),
          failedItems: Math.max(0, Math.trunc(Number(body.failedItems) || 0)),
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
