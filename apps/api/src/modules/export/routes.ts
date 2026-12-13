import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  collectionItems,
  collections,
  mediaActivity,
  mediaExternalIds,
  mediaItems,
  type OryvenDatabase,
  tvEpisodes,
  userGoals,
  userMedia,
  withUserContext,
} from "@oryven/database";
import { apiErrorSchema, portableExportResponseSchema } from "@oryven/shared";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { getAuthContext } from "../authorization/middleware.ts";

export interface ExportRoutesDeps {
  db: OryvenDatabase;
  requireAuth: MiddlewareHandler<AppEnv>;
}

/**
 * Portable user-owned personal data export (PRD §9.2).
 * Exports strictly the authenticated user's personal records, referencing global catalog items
 * through canonical external identifiers (TMDB/IMDB/etc.) without duplicating shared metadata blobs.
 */
export function registerExportRoutes(app: OpenAPIHono<AppEnv>, deps: ExportRoutesDeps): void {
  app.use("/api/v1/export", deps.requireAuth);
  app.use("/api/v1/export/*", deps.requireAuth);

  const exportRoute = createRoute({
    method: "get",
    path: "/api/v1/export",
    tags: ["Export"],
    summary: "Export authenticated user's personal library, watch history, collections, and goals",
    request: {
      query: z.object({
        download: z.enum(["1", "true"]).optional(),
      }),
    },
    responses: {
      200: {
        description: "Portable JSON export of personal user data",
        content: { "application/json": { schema: portableExportResponseSchema } },
      },
      401: {
        description: "Authentication required",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(exportRoute, async (c) => {
    const auth = getAuthContext(c);
    const { download } = c.req.valid("query");

    const payload = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [libraryRows, activityRows, collectionRows, collectionItemRows, goalRows] =
        await Promise.all([
          tx
            .select({
              entry: userMedia,
              media: {
                id: mediaItems.id,
                mediaType: mediaItems.mediaType,
                title: mediaItems.title,
                releaseDate: mediaItems.releaseDate,
              },
            })
            .from(userMedia)
            .innerJoin(mediaItems, eq(userMedia.mediaItemId, mediaItems.id))
            .where(eq(userMedia.userId, auth.user.id))
            .orderBy(desc(userMedia.updatedAt)),
          tx
            .select({
              activity: mediaActivity,
              media: {
                id: mediaItems.id,
                mediaType: mediaItems.mediaType,
                title: mediaItems.title,
              },
              episode: {
                seasonNumber: tvEpisodes.seasonNumber,
                episodeNumber: tvEpisodes.episodeNumber,
                name: tvEpisodes.name,
              },
            })
            .from(mediaActivity)
            .innerJoin(mediaItems, eq(mediaActivity.mediaItemId, mediaItems.id))
            .leftJoin(tvEpisodes, eq(mediaActivity.tvEpisodeId, tvEpisodes.id))
            .where(eq(mediaActivity.userId, auth.user.id))
            .orderBy(desc(mediaActivity.watchedAt)),
          tx
            .select()
            .from(collections)
            .where(eq(collections.userId, auth.user.id))
            .orderBy(asc(collections.createdAt)),
          tx
            .select({
              item: collectionItems,
              media: {
                id: mediaItems.id,
                mediaType: mediaItems.mediaType,
                title: mediaItems.title,
              },
            })
            .from(collectionItems)
            .innerJoin(mediaItems, eq(collectionItems.mediaItemId, mediaItems.id))
            .where(eq(collectionItems.userId, auth.user.id))
            .orderBy(asc(collectionItems.position)),
          tx
            .select()
            .from(userGoals)
            .where(eq(userGoals.userId, auth.user.id))
            .orderBy(desc(userGoals.periodYear)),
        ]);

      const referencedMediaIds = Array.from(
        new Set([
          ...libraryRows.map((r) => r.media.id),
          ...activityRows.map((r) => r.media.id),
          ...collectionItemRows.map((r) => r.media.id),
        ]),
      );

      const extIdMap = new Map<
        string,
        Array<{ provider: string; namespace: string; externalId: string }>
      >();
      if (referencedMediaIds.length > 0) {
        const extRows = await tx
          .select({
            mediaItemId: mediaExternalIds.mediaItemId,
            provider: mediaExternalIds.provider,
            namespace: mediaExternalIds.namespace,
            externalId: mediaExternalIds.externalId,
          })
          .from(mediaExternalIds)
          .where(inArray(mediaExternalIds.mediaItemId, referencedMediaIds));

        for (const ext of extRows) {
          const list = extIdMap.get(ext.mediaItemId) ?? [];
          list.push({
            provider: ext.provider,
            namespace: ext.namespace,
            externalId: ext.externalId,
          });
          extIdMap.set(ext.mediaItemId, list);
        }
      }

      const itemsByCollection = new Map<string, typeof collectionItemRows>();
      for (const row of collectionItemRows) {
        const list = itemsByCollection.get(row.item.collectionId) ?? [];
        list.push(row);
        itemsByCollection.set(row.item.collectionId, list);
      }

      return {
        schemaVersion: "1.0" as const,
        exportedAt: new Date().toISOString(),
        user: {
          id: auth.user.id,
          username: auth.user.username,
          displayName: auth.user.displayName,
        },
        library: libraryRows.map((r) => ({
          mediaType: r.media.mediaType,
          title: r.media.title,
          releaseDate: r.media.releaseDate,
          externalIds: extIdMap.get(r.media.id) ?? [],
          status: r.entry.status,
          inWatchlist: r.entry.inWatchlist,
          rating: r.entry.rating !== null ? Number(r.entry.rating) : null,
          notes: r.entry.notes,
          createdAt: r.entry.createdAt.toISOString(),
          updatedAt: r.entry.updatedAt.toISOString(),
        })),
        activity: activityRows.map((r) => ({
          mediaType: r.media.mediaType,
          title: r.media.title,
          externalIds: extIdMap.get(r.media.id) ?? [],
          episode:
            r.activity.tvEpisodeId && r.episode?.name
              ? {
                  seasonNumber: r.episode.seasonNumber,
                  episodeNumber: r.episode.episodeNumber,
                  name: r.episode.name,
                }
              : null,
          watchedAt: r.activity.watchedAt ? r.activity.watchedAt.toISOString() : null,
          isRewatch: r.activity.isRewatch,
          notes: r.activity.notes,
          idempotencyKey: r.activity.idempotencyKey,
        })),
        collections: collectionRows.map((coll) => ({
          name: coll.name,
          description: coll.description,
          visibility: coll.visibility,
          items: (itemsByCollection.get(coll.id) ?? []).map((ci) => ({
            position: ci.item.position,
            mediaType: ci.media.mediaType,
            title: ci.media.title,
            notes: ci.item.notes,
            externalIds: extIdMap.get(ci.media.id) ?? [],
          })),
        })),
        goals: goalRows.map((g) => ({
          title: g.title,
          metric:
            g.metric === "episodes_watched" || g.metric === "hours_watched"
              ? (g.metric as "episodes_watched" | "hours_watched")
              : ("movies_watched" as const),
          period: g.period === "monthly" ? ("monthly" as const) : ("yearly" as const),
          targetValue: g.targetValue,
          periodYear: g.periodYear,
          periodMonth: g.periodMonth,
        })),
      };
    });

    if (download) {
      c.header(
        "Content-Disposition",
        `attachment; filename="oryven-export-${auth.user.username}.json"`,
      );
    }

    return c.json(payload, 200);
  });

  // ── Portable Account Backup Restore (#11) ──────────────────────────────────
  const restoreBackupSchema = z.object({
    dryRun: z.boolean().optional().default(false),
    backup: z.object({
      schemaVersion: z.literal("1.0"),
      library: z
        .array(
          z.object({
            mediaType: z.string(),
            title: z.string(),
            externalIds: z
              .array(
                z.object({
                  provider: z.string(),
                  namespace: z.string(),
                  externalId: z.string(),
                }),
              )
              .optional()
              .default([]),
            status: z
              .enum(["planned", "in_progress", "completed", "paused", "dropped"])
              .optional()
              .default("planned"),
            inWatchlist: z.boolean().optional().default(false),
            rating: z.number().min(0).max(10).nullable().optional(),
            notes: z.string().nullable().optional(),
          }),
        )
        .optional()
        .default([]),
      collections: z
        .array(
          z.object({
            name: z.string().min(1).max(128),
            description: z.string().nullable().optional(),
            visibility: z
              .enum(["private", "shared", "collaborative"])
              .optional()
              .default("private"),
            items: z
              .array(
                z.object({
                  position: z.number().int().nonnegative().optional().default(0),
                  notes: z.string().nullable().optional(),
                  externalIds: z
                    .array(
                      z.object({
                        provider: z.string(),
                        namespace: z.string(),
                        externalId: z.string(),
                      }),
                    )
                    .optional()
                    .default([]),
                }),
              )
              .optional()
              .default([]),
          }),
        )
        .optional()
        .default([]),
      goals: z
        .array(
          z.object({
            title: z.string().min(1).max(128),
            metric: z.enum(["movies_watched", "episodes_watched", "hours_watched"]),
            period: z.enum(["monthly", "yearly"]),
            targetValue: z.number().int().positive(),
            periodYear: z.number().int().min(2000).max(2100),
            periodMonth: z.number().int().min(1).max(12).nullable().optional(),
          }),
        )
        .optional()
        .default([]),
    }),
  });

  app.post("/api/v1/export/restore", async (c) => {
    const auth = getAuthContext(c);
    const raw = await c.req.json().catch(() => ({}));
    const parsed = restoreBackupSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR" as const,
            message: "Invalid Oryven portable backup JSON (expected schemaVersion 1.0)",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const { dryRun, backup } = parsed.data;

    const summary = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const resolveMediaId = async (
        extIds: Array<{ provider: string; namespace: string; externalId: string }>,
      ): Promise<string | null> => {
        for (const ext of extIds) {
          const [match] = await tx
            .select({ mediaItemId: mediaExternalIds.mediaItemId })
            .from(mediaExternalIds)
            .where(
              and(
                eq(mediaExternalIds.provider, ext.provider),
                eq(mediaExternalIds.namespace, ext.namespace),
                eq(mediaExternalIds.externalId, ext.externalId),
              ),
            )
            .limit(1);
          if (match) return match.mediaItemId;
        }
        return null;
      };

      let libraryMatched = 0;
      let libraryUnmatched = 0;
      let collectionsRestored = 0;
      let goalsRestored = 0;

      for (const entry of backup.library) {
        const mediaItemId = await resolveMediaId(entry.externalIds);
        if (!mediaItemId) {
          libraryUnmatched += 1;
          continue;
        }
        libraryMatched += 1;
        if (!dryRun) {
          const [existing] = await tx
            .select({ id: userMedia.id })
            .from(userMedia)
            .where(and(eq(userMedia.userId, auth.user.id), eq(userMedia.mediaItemId, mediaItemId)))
            .limit(1);
          if (!existing) {
            await tx.insert(userMedia).values({
              userId: auth.user.id,
              mediaItemId,
              status: entry.status,
              inWatchlist: entry.inWatchlist,
              rating:
                entry.rating !== null && entry.rating !== undefined ? String(entry.rating) : null,
              notes: entry.notes ?? null,
            });
          }
        }
      }

      for (const coll of backup.collections) {
        collectionsRestored += 1;
        if (!dryRun) {
          const [existingColl] = await tx
            .select({ id: collections.id })
            .from(collections)
            .where(and(eq(collections.userId, auth.user.id), eq(collections.name, coll.name)))
            .limit(1);

          let collectionId = existingColl?.id;
          if (!collectionId) {
            const [createdColl] = await tx
              .insert(collections)
              .values({
                userId: auth.user.id,
                name: coll.name,
                description: coll.description ?? null,
                visibility: coll.visibility,
              })
              .returning({ id: collections.id });
            collectionId = createdColl?.id;
          }

          if (collectionId) {
            for (const item of coll.items) {
              const mediaItemId = await resolveMediaId(item.externalIds);
              if (!mediaItemId) continue;
              const [existingItem] = await tx
                .select({ id: collectionItems.id })
                .from(collectionItems)
                .where(
                  and(
                    eq(collectionItems.collectionId, collectionId),
                    eq(collectionItems.mediaItemId, mediaItemId),
                  ),
                )
                .limit(1);
              if (!existingItem) {
                await tx.insert(collectionItems).values({
                  userId: auth.user.id,
                  collectionId,
                  mediaItemId,
                  position: item.position,
                  notes: item.notes ?? null,
                });
              }
            }
          }
        }
      }

      for (const goal of backup.goals) {
        goalsRestored += 1;
        if (!dryRun) {
          const [existingGoal] = await tx
            .select({ id: userGoals.id })
            .from(userGoals)
            .where(
              and(
                eq(userGoals.userId, auth.user.id),
                eq(userGoals.title, goal.title),
                eq(userGoals.periodYear, goal.periodYear),
              ),
            )
            .limit(1);
          if (!existingGoal) {
            await tx.insert(userGoals).values({
              userId: auth.user.id,
              title: goal.title,
              metric: goal.metric,
              period: goal.period,
              targetValue: goal.targetValue,
              periodYear: goal.periodYear,
              periodMonth: goal.periodMonth ?? null,
            });
          }
        }
      }

      return {
        dryRun,
        libraryRestored: libraryMatched,
        libraryUnmatched,
        collectionsRestored,
        goalsRestored,
      };
    });

    return c.json(summary, 200);
  });
}
