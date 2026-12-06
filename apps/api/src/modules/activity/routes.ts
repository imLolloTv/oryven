import { type OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import {
  type MediaActivityRow,
  type OryvenDatabase,
  mediaActivity,
  mediaItems,
  userMedia,
  withUserContext,
} from "@oryven/database";
import {
  activityEntrySchema,
  activityListQuerySchema,
  apiErrorSchema,
  logActivitySchema,
  paginatedActivityResponseSchema,
  updateActivitySchema,
} from "@oryven/shared";
import { and, count, desc, eq } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { getAuthContext } from "../authorization/middleware.ts";

function toActivityDto(
  row: MediaActivityRow,
  media?: {
    id: string;
    mediaType:
      | "movie"
      | "tv_show"
      | "anime"
      | "manga"
      | "book"
      | "audiobook"
      | "game"
      | "music"
      | "podcast";
    title: string;
    releaseDate: string | null;
    posterUrl: string | null;
  },
) {
  return {
    id: row.id,
    userId: row.userId,
    mediaItemId: row.mediaItemId,
    watchedAt: row.watchedAt.toISOString(),
    isRewatch: row.isRewatch,
    notes: row.notes,
    idempotencyKey: row.idempotencyKey,
    ...(media ? { mediaItem: media } : {}),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export interface ActivityRoutesDeps {
  db: OryvenDatabase;
  requireAuth: MiddlewareHandler<AppEnv>;
}

/**
 * Append-only watch & rewatch history.
 * Strictly isolated per user via server-side auth context + PostgreSQL RLS (`withUserContext`).
 */
export function registerActivityRoutes(app: OpenAPIHono<AppEnv>, deps: ActivityRoutesDeps): void {
  app.use("/api/v1/activity", deps.requireAuth);
  app.use("/api/v1/activity/*", deps.requireAuth);

  const listActivityRoute = createRoute({
    method: "get",
    path: "/api/v1/activity",
    tags: ["Activity"],
    summary: "List personal watch and rewatch history for the authenticated user",
    request: {
      query: activityListQuerySchema,
    },
    responses: {
      200: {
        description: "Paginated watch history",
        content: { "application/json": { schema: paginatedActivityResponseSchema } },
      },
    },
  });

  app.openapi(listActivityRoute, async (c) => {
    const auth = getAuthContext(c);
    const { page, pageSize, mediaItemId } = c.req.valid("query");
    const offset = (page - 1) * pageSize;

    const result = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const filters = [eq(mediaActivity.userId, auth.user.id)];
      if (mediaItemId) {
        filters.push(eq(mediaActivity.mediaItemId, mediaItemId));
      }
      const whereClause = and(...filters);

      const [totalRow, rows] = await Promise.all([
        tx.select({ value: count() }).from(mediaActivity).where(whereClause),
        tx
          .select({
            activity: mediaActivity,
            media: {
              id: mediaItems.id,
              mediaType: mediaItems.mediaType,
              title: mediaItems.title,
              releaseDate: mediaItems.releaseDate,
              posterUrl: mediaItems.posterUrl,
            },
          })
          .from(mediaActivity)
          .innerJoin(mediaItems, eq(mediaActivity.mediaItemId, mediaItems.id))
          .where(whereClause)
          .orderBy(desc(mediaActivity.watchedAt), desc(mediaActivity.createdAt))
          .limit(pageSize)
          .offset(offset),
      ]);

      const totalItems = Number(totalRow[0]?.value ?? 0);
      return {
        items: rows.map((row) => toActivityDto(row.activity, row.media)),
        pagination: {
          page,
          pageSize,
          totalItems,
          totalPages: Math.ceil(totalItems / pageSize),
        },
      };
    });

    return c.json(result, 200);
  });

  const logActivityRoute = createRoute({
    method: "post",
    path: "/api/v1/activity",
    tags: ["Activity"],
    summary: "Log a watch or rewatch event (append-only; never overwrites prior watches)",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: logActivitySchema } },
      },
    },
    responses: {
      201: {
        description: "Watch activity logged",
        content: { "application/json": { schema: activityEntrySchema } },
      },
      404: {
        description: "Catalog item not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(logActivityRoute, async (c) => {
    const auth = getAuthContext(c);
    const input = c.req.valid("json");
    const headerIdempotencyKey = c.req.header("idempotency-key")?.trim();
    const idempotencyKey = input.idempotencyKey ?? (headerIdempotencyKey || undefined);

    const outcome = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const catalogRows = await tx
        .select({
          id: mediaItems.id,
          mediaType: mediaItems.mediaType,
          title: mediaItems.title,
          releaseDate: mediaItems.releaseDate,
          posterUrl: mediaItems.posterUrl,
        })
        .from(mediaItems)
        .where(eq(mediaItems.id, input.mediaItemId))
        .limit(1);

      const catalogItem = catalogRows[0];
      if (!catalogItem) {
        return { kind: "catalog_missing" as const };
      }

      if (idempotencyKey) {
        const existingIdempotent = await tx
          .select()
          .from(mediaActivity)
          .where(
            and(
              eq(mediaActivity.userId, auth.user.id),
              eq(mediaActivity.idempotencyKey, idempotencyKey),
            ),
          )
          .limit(1);

        if (existingIdempotent[0]) {
          return {
            kind: "ok" as const,
            entry: toActivityDto(existingIdempotent[0], catalogItem),
          };
        }
      }

      let isRewatch = input.isRewatch;
      if (isRewatch === undefined) {
        const priorRows = await tx
          .select({ value: count() })
          .from(mediaActivity)
          .where(
            and(
              eq(mediaActivity.userId, auth.user.id),
              eq(mediaActivity.mediaItemId, input.mediaItemId),
            ),
          );
        isRewatch = Number(priorRows[0]?.value ?? 0) > 0;
      }

      const inserted = await tx
        .insert(mediaActivity)
        .values({
          userId: auth.user.id,
          mediaItemId: input.mediaItemId,
          watchedAt: new Date(input.watchedAt),
          isRewatch,
          notes: input.notes ?? null,
          idempotencyKey: idempotencyKey ?? null,
        })
        .returning();

      const activityRow = inserted[0];
      if (!activityRow) {
        throw new Error("Failed to insert activity record");
      }

      if (input.markCompleted) {
        const existingLib = await tx
          .select({ id: userMedia.id })
          .from(userMedia)
          .where(
            and(eq(userMedia.userId, auth.user.id), eq(userMedia.mediaItemId, input.mediaItemId)),
          )
          .limit(1);

        if (existingLib[0]) {
          await tx
            .update(userMedia)
            .set({ status: "completed", inWatchlist: false, updatedAt: new Date() })
            .where(and(eq(userMedia.id, existingLib[0].id), eq(userMedia.userId, auth.user.id)));
        } else {
          await tx.insert(userMedia).values({
            userId: auth.user.id,
            mediaItemId: input.mediaItemId,
            status: "completed",
            inWatchlist: false,
          });
        }
      }

      return { kind: "ok" as const, entry: toActivityDto(activityRow, catalogItem) };
    });

    if (outcome.kind === "catalog_missing") {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "Catalog item not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.json(outcome.entry, 201);
  });

  const updateActivityRoute = createRoute({
    method: "patch",
    path: "/api/v1/activity/{activityId}",
    tags: ["Activity"],
    summary: "Update a personal watch event owned by the authenticated user",
    request: {
      params: z.object({ activityId: z.string().uuid() }),
      body: {
        required: true,
        content: { "application/json": { schema: updateActivitySchema } },
      },
    },
    responses: {
      200: {
        description: "Updated activity entry",
        content: { "application/json": { schema: activityEntrySchema } },
      },
      404: {
        description: "Activity entry not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(updateActivityRoute, async (c) => {
    const auth = getAuthContext(c);
    const { activityId } = c.req.valid("param");
    const input = c.req.valid("json");

    const updated = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const rows = await tx
        .update(mediaActivity)
        .set({
          ...(input.watchedAt !== undefined ? { watchedAt: new Date(input.watchedAt) } : {}),
          ...(input.isRewatch !== undefined ? { isRewatch: input.isRewatch } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(mediaActivity.id, activityId), eq(mediaActivity.userId, auth.user.id)))
        .returning();
      return rows[0] ?? null;
    });

    if (!updated) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "Activity entry not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.json(toActivityDto(updated), 200);
  });

  const deleteActivityRoute = createRoute({
    method: "delete",
    path: "/api/v1/activity/{activityId}",
    tags: ["Activity"],
    summary: "Delete a personal watch event owned by the authenticated user",
    request: {
      params: z.object({ activityId: z.string().uuid() }),
    },
    responses: {
      204: { description: "Activity entry deleted" },
      404: {
        description: "Activity entry not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(deleteActivityRoute, async (c) => {
    const auth = getAuthContext(c);
    const { activityId } = c.req.valid("param");

    const deleted = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const rows = await tx
        .delete(mediaActivity)
        .where(and(eq(mediaActivity.id, activityId), eq(mediaActivity.userId, auth.user.id)))
        .returning({ id: mediaActivity.id });
      return rows.length > 0;
    });

    if (!deleted) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "Activity entry not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.body(null, 204);
  });
}
