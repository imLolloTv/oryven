import { type OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import {
  type OryvenDatabase,
  collectionItems,
  collections,
  importErrors,
  importJobs,
  installedPlugins,
  mediaActivity,
  pluginAuditLogs,
  userMedia,
  withUserContext,
} from "@oryven/database";
import { validatePluginManifest } from "@oryven/plugin-sdk";
import { apiErrorSchema } from "@oryven/shared";
import { and, desc, eq } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { generateRandomToken, sha256Hex } from "../auth/crypto.ts";
import { getAuthContext, requireRole } from "../authorization/middleware.ts";
import { MoviesService } from "../movies/service.ts";
import type { TmdbAdapterClient } from "../movies/tmdb.ts";
import { TvService } from "../tv/service.ts";
import { extractPluginManifestFromZip, fetchGitHubPluginManifest } from "./installer.ts";
import { RYOT_IMPORTER_MANIFEST, parseRyotExport } from "./ryot-importer.ts";

export interface PluginsRoutesDeps {
  db: OryvenDatabase;
  tmdb: TmdbAdapterClient;
  requireAuth: MiddlewareHandler<AppEnv>;
}

/**
 * Out-of-process Plugin Host & Idempotent Importer API (M6, PD-042).
 * - Manifest validation strictly enforced via `@oryven/plugin-sdk`.
 * - Explicit admin permission approval required before activation & scoped token issuance.
 * - Zero direct PostgreSQL access for plugins; revocable SHA-256 scoped tokens only.
 * - Import jobs & errors strictly isolated per user under PostgreSQL RLS.
 */
export function registerPluginsRoutes(app: OpenAPIHono<AppEnv>, deps: PluginsRoutesDeps): void {
  const moviesService = new MoviesService(deps.db, deps.tmdb);
  const tvService = new TvService(deps.db, deps.tmdb);

  app.use("/api/v1/admin/plugins", deps.requireAuth, requireRole("ADMIN"));
  app.use("/api/v1/admin/plugins/*", deps.requireAuth, requireRole("ADMIN"));
  app.use("/api/v1/plugins/ui-extensions", deps.requireAuth);
  app.use("/api/v1/imports/*", deps.requireAuth);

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

    let manifest: ReturnType<typeof validatePluginManifest>;
    try {
      const bytes = new Uint8Array(await fileEntry.arrayBuffer());
      manifest = extractPluginManifestFromZip(bytes);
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

    await installValidatedPlugin(manifest, auth.user.id, {
      type: "zip",
      filename: fileEntry.name,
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
    await deps.db.insert(pluginAuditLogs).values({
      pluginId,
      actorUserId: auth.user.id,
      action: "uninstall",
      details: { userMediaPreserved: true },
    });
    return c.body(null, 204);
  });

  // ── User-Isolated Idempotent Import Jobs & Dedicated Ryot Importer (PD-042) ─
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

  const ryotImportRoute = createRoute({
    method: "post",
    path: "/api/v1/imports/ryot",
    tags: ["Imports"],
    summary: "Run idempotent Ryot JSON import via the dedicated Ryot Importer plugin (PD-042)",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              payload: z.unknown(),
              dryRun: z.boolean().default(false),
            }),
          },
        },
      },
    },
    responses: {
      200: {
        description: "Import job summary",
        content: {
          "application/json": {
            schema: z.object({
              jobId: z.string().uuid(),
              dryRun: z.boolean(),
              totalItems: z.number().int(),
              importedItems: z.number().int(),
              skippedItems: z.number().int(),
              failedItems: z.number().int(),
              errors: z.array(
                z.object({
                  itemIndex: z.number(),
                  itemTitle: z.string().nullable(),
                  errorMessage: z.string(),
                }),
              ),
            }),
          },
        },
      },
      400: {
        description: "Invalid Ryot payload",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      403: {
        description: "Ryot importer plugin is not active",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(ryotImportRoute, async (c) => {
    const auth = getAuthContext(c);
    const { payload, dryRun } = c.req.valid("json");

    // Require dedicated Ryot importer plugin to be installed and active (PD-042)
    const [plugin] = await deps.db
      .select({ status: installedPlugins.status })
      .from(installedPlugins)
      .where(eq(installedPlugins.id, RYOT_IMPORTER_MANIFEST.id))
      .limit(1);

    if (plugin?.status !== "active") {
      return c.json(
        {
          error: {
            code: "FORBIDDEN" as const,
            message:
              "The dedicated Ryot Importer plugin (oryven-plugin-ryot-importer) must be installed and activated by an administrator first.",
            requestId: c.get("requestId"),
          },
        },
        403,
      );
    }

    let parsed: ReturnType<typeof parseRyotExport>;
    try {
      parsed = parseRyotExport(payload);
    } catch (err) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR" as const,
            message: err instanceof Error ? err.message : "Invalid Ryot export JSON",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const totalItems = parsed.records.length + parsed.unsupportedCount;
    const jobId = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [job] = await tx
        .insert(importJobs)
        .values({
          userId: auth.user.id,
          source: "ryot",
          pluginId: RYOT_IMPORTER_MANIFEST.id,
          status: "running",
          dryRun,
          totalItems,
        })
        .returning({ id: importJobs.id });
      return job?.id ?? crypto.randomUUID();
    });

    let importedItems = 0;
    const skippedItems = parsed.unsupportedCount;
    let failedItems = 0;
    const errors: Array<{ itemIndex: number; itemTitle: string | null; errorMessage: string }> = [];

    if (!dryRun) {
      for (const [idx, record] of parsed.records.entries()) {
        try {
          const mediaItemId =
            record.mediaType === "movie"
              ? (await moviesService.importTmdbMovie(record.tmdbId, auth.user.id)).item.id
              : (await tvService.importTmdbTvShow(record.tmdbId, auth.user.id)).item.id;

          await withUserContext(deps.db, auth.user.id, async (tx) => {
            // Upsert library entry
            await tx
              .insert(userMedia)
              .values({
                userId: auth.user.id,
                mediaItemId,
                status: record.watches.length > 0 ? "completed" : "planned",
                inWatchlist: record.inWatchlist,
                rating: record.rating !== null ? record.rating.toFixed(1) : null,
                notes: record.notes,
              })
              .onConflictDoUpdate({
                target: [userMedia.userId, userMedia.mediaItemId],
                set: {
                  inWatchlist: record.inWatchlist,
                  ...(record.rating !== null ? { rating: record.rating.toFixed(1) } : {}),
                  ...(record.notes ? { notes: record.notes } : {}),
                  updatedAt: new Date(),
                },
              });

            // Idempotent append-only watches
            for (const [wIdx, w] of record.watches.entries()) {
              await tx
                .insert(mediaActivity)
                .values({
                  userId: auth.user.id,
                  mediaItemId,
                  watchedAt: new Date(w.watchedAt),
                  isRewatch: wIdx > 0,
                  idempotencyKey: w.idempotencyKey,
                })
                .onConflictDoNothing();
            }

            // Custom collections
            for (const collName of record.collections) {
              const existingColl = await tx
                .select({ id: collections.id })
                .from(collections)
                .where(and(eq(collections.userId, auth.user.id), eq(collections.name, collName)))
                .limit(1);
              let collId = existingColl[0]?.id;
              if (!collId) {
                const [newColl] = await tx
                  .insert(collections)
                  .values({ userId: auth.user.id, name: collName, visibility: "private" })
                  .returning({ id: collections.id });
                collId = newColl?.id;
              }
              if (collId) {
                await tx
                  .insert(collectionItems)
                  .values({
                    collectionId: collId,
                    userId: auth.user.id,
                    mediaItemId,
                    position: 0,
                  })
                  .onConflictDoNothing();
              }
            }
          });

          importedItems += 1;
        } catch (err) {
          failedItems += 1;
          const msg = err instanceof Error ? err.message : "Import item failed";
          errors.push({ itemIndex: idx, itemTitle: record.title, errorMessage: msg });
        }
      }
    } else {
      importedItems = parsed.records.length;
    }

    await withUserContext(deps.db, auth.user.id, async (tx) => {
      if (errors.length > 0) {
        await tx.insert(importErrors).values(
          errors.map((e) => ({
            jobId,
            userId: auth.user.id,
            itemIndex: e.itemIndex,
            itemTitle: e.itemTitle,
            errorMessage: e.errorMessage,
          })),
        );
      }

      await tx
        .update(importJobs)
        .set({
          status: "completed",
          processedItems: totalItems,
          importedItems,
          skippedItems,
          failedItems,
          completedAt: new Date(),
          summaryJson: { dryRun, unsupportedCount: parsed.unsupportedCount },
        })
        .where(eq(importJobs.id, jobId));
    });

    return c.json(
      {
        jobId,
        dryRun,
        totalItems,
        importedItems,
        skippedItems,
        failedItems,
        errors,
      },
      200,
    );
  });
}
