import { type OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import {
  type CollectionItemRow,
  type CollectionRow,
  type OryvenDatabase,
  collectionItems,
  collections,
  mediaItems,
  withUserContext,
} from "@oryven/database";
import {
  type CollectionDetailResponse,
  type CollectionItem,
  type CollectionSummary,
  addCollectionItemSchema,
  apiErrorSchema,
  collectionDetailResponseSchema,
  collectionItemSchema,
  collectionListResponseSchema,
  collectionSummarySchema,
  createCollectionSchema,
  reorderCollectionItemsSchema,
  updateCollectionSchema,
} from "@oryven/shared";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { getAuthContext } from "../authorization/middleware.ts";

export interface CollectionsRoutesDeps {
  db: OryvenDatabase;
  requireAuth: MiddlewareHandler<AppEnv>;
}

function toCollectionSummary(
  row: CollectionRow,
  itemCount: number,
  previewPosters: Array<string | null>,
  membership?: { containsMediaItem: boolean; matchingItemId: string | null },
): CollectionSummary {
  const visibility: "private" | "friends" | "followers" | "community" =
    row.visibility === "friends"
      ? "friends"
      : row.visibility === "followers"
        ? "followers"
        : row.visibility === "community"
          ? "community"
          : "private";
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    description: row.description,
    visibility,
    itemCount,
    previewPosters,
    ...(membership
      ? {
          containsMediaItem: membership.containsMediaItem,
          matchingItemId: membership.matchingItemId,
        }
      : {}),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toCollectionItemDto(
  row: CollectionItemRow,
  media: {
    id: string;
    mediaType: "movie" | "tv_show";
    title: string;
    releaseDate: string | null;
    posterUrl: string | null;
  },
): CollectionItem {
  return {
    id: row.id,
    collectionId: row.collectionId,
    mediaItemId: row.mediaItemId,
    position: row.position,
    notes: row.notes,
    mediaItem: media,
    addedAt: row.addedAt.toISOString(),
  };
}

function normalizeCollectionMediaType(mediaType: string): "movie" | "tv_show" {
  return mediaType === "tv_show" ? "tv_show" : "movie";
}

async function buildCollectionSummaryStats(
  tx: Parameters<Parameters<OryvenDatabase["transaction"]>[0]>[0],
  collectionIds: string[],
  checkMediaItemId?: string,
): Promise<
  Map<
    string,
    {
      itemCount: number;
      previewPosters: Array<string | null>;
      containsMediaItem: boolean;
      matchingItemId: string | null;
    }
  >
> {
  const stats = new Map<
    string,
    {
      itemCount: number;
      previewPosters: Array<string | null>;
      containsMediaItem: boolean;
      matchingItemId: string | null;
    }
  >();
  for (const id of collectionIds) {
    stats.set(id, {
      itemCount: 0,
      previewPosters: [],
      containsMediaItem: false,
      matchingItemId: null,
    });
  }
  if (collectionIds.length === 0) {
    return stats;
  }

  const rows = await tx
    .select({
      itemId: collectionItems.id,
      collectionId: collectionItems.collectionId,
      mediaItemId: collectionItems.mediaItemId,
      posterUrl: mediaItems.posterUrl,
    })
    .from(collectionItems)
    .innerJoin(mediaItems, eq(collectionItems.mediaItemId, mediaItems.id))
    .where(inArray(collectionItems.collectionId, collectionIds))
    .orderBy(asc(collectionItems.position), asc(collectionItems.addedAt));

  for (const row of rows) {
    const entry = stats.get(row.collectionId);
    if (!entry) {
      continue;
    }
    entry.itemCount += 1;
    if (entry.previewPosters.length < 4) {
      entry.previewPosters.push(row.posterUrl);
    }
    if (checkMediaItemId && row.mediaItemId === checkMediaItemId) {
      entry.containsMediaItem = true;
      entry.matchingItemId = row.itemId;
    }
  }

  return stats;
}

async function loadCollectionDetailTx(
  tx: Parameters<Parameters<OryvenDatabase["transaction"]>[0]>[0],
  collectionRow: CollectionRow,
): Promise<CollectionDetailResponse> {
  const rows = await tx
    .select({
      item: collectionItems,
      media: {
        id: mediaItems.id,
        mediaType: mediaItems.mediaType,
        title: mediaItems.title,
        releaseDate: mediaItems.releaseDate,
        posterUrl: mediaItems.posterUrl,
      },
    })
    .from(collectionItems)
    .innerJoin(mediaItems, eq(collectionItems.mediaItemId, mediaItems.id))
    .where(eq(collectionItems.collectionId, collectionRow.id))
    .orderBy(asc(collectionItems.position), asc(collectionItems.addedAt));

  const items = rows.map((entry) =>
    toCollectionItemDto(entry.item, {
      id: entry.media.id,
      mediaType: normalizeCollectionMediaType(entry.media.mediaType),
      title: entry.media.title,
      releaseDate: entry.media.releaseDate,
      posterUrl: entry.media.posterUrl,
    }),
  );

  return {
    collection: toCollectionSummary(
      collectionRow,
      items.length,
      items.slice(0, 4).map((item) => item.mediaItem.posterUrl),
    ),
    items,
  };
}

/**
 * Private personal media collections protected by server-side ownership checks and PostgreSQL RLS.
 */
export function registerCollectionsRoutes(
  app: OpenAPIHono<AppEnv>,
  deps: CollectionsRoutesDeps,
): void {
  app.use("/api/v1/collections", deps.requireAuth);
  app.use("/api/v1/collections/*", deps.requireAuth);

  const listCollectionsRoute = createRoute({
    method: "get",
    path: "/api/v1/collections",
    tags: ["Collections"],
    summary: "List the authenticated user's private collections",
    request: {
      query: z.object({
        mediaItemId: z.string().uuid().optional(),
      }),
    },
    responses: {
      200: {
        description: "Personal private collections",
        content: { "application/json": { schema: collectionListResponseSchema } },
      },
      401: {
        description: "Authentication required",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(listCollectionsRoute, async (c) => {
    const auth = getAuthContext(c);
    const { mediaItemId } = c.req.valid("query");
    const items = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const rows = await tx
        .select()
        .from(collections)
        .where(eq(collections.userId, auth.user.id))
        .orderBy(desc(collections.updatedAt), desc(collections.createdAt));

      const stats = await buildCollectionSummaryStats(
        tx,
        rows.map((row) => row.id),
        mediaItemId,
      );

      return rows.map((row) => {
        const stat = stats.get(row.id) ?? {
          itemCount: 0,
          previewPosters: [],
          containsMediaItem: false,
          matchingItemId: null,
        };
        return toCollectionSummary(
          row,
          stat.itemCount,
          stat.previewPosters,
          mediaItemId
            ? {
                containsMediaItem: stat.containsMediaItem,
                matchingItemId: stat.matchingItemId,
              }
            : undefined,
        );
      });
    });

    return c.json({ items }, 200);
  });

  const createCollectionRoute = createRoute({
    method: "post",
    path: "/api/v1/collections",
    tags: ["Collections"],
    summary: "Create a private personal collection",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: createCollectionSchema } },
      },
    },
    responses: {
      201: {
        description: "Collection created",
        content: { "application/json": { schema: collectionSummarySchema } },
      },
      400: {
        description: "Validation failed",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(createCollectionRoute, async (c) => {
    const auth = getAuthContext(c);
    const body = c.req.valid("json");

    const created = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [row] = await tx
        .insert(collections)
        .values({
          userId: auth.user.id,
          name: body.name,
          description: body.description ?? null,
          visibility: body.visibility ?? "private",
        })
        .returning();
      return row;
    });

    if (!created) {
      return c.json(
        {
          error: {
            code: "INTERNAL_ERROR" as const,
            message: "Failed to create collection",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    return c.json(toCollectionSummary(created, 0, []), 201);
  });

  const getCollectionRoute = createRoute({
    method: "get",
    path: "/api/v1/collections/{collectionId}",
    tags: ["Collections"],
    summary: "Fetch a private collection and its ordered media items",
    request: {
      params: z.object({ collectionId: z.string().uuid() }),
    },
    responses: {
      200: {
        description: "Collection detail",
        content: { "application/json": { schema: collectionDetailResponseSchema } },
      },
      404: {
        description: "Collection not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(getCollectionRoute, async (c) => {
    const auth = getAuthContext(c);
    const { collectionId } = c.req.valid("param");

    const detail = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [row] = await tx
        .select()
        .from(collections)
        .where(and(eq(collections.id, collectionId), eq(collections.userId, auth.user.id)))
        .limit(1);
      if (!row) {
        return null;
      }
      return loadCollectionDetailTx(tx, row);
    });

    if (!detail) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "Collection not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.json(detail, 200);
  });

  const updateCollectionRoute = createRoute({
    method: "patch",
    path: "/api/v1/collections/{collectionId}",
    tags: ["Collections"],
    summary: "Rename or update description of a private collection",
    request: {
      params: z.object({ collectionId: z.string().uuid() }),
      body: {
        required: true,
        content: { "application/json": { schema: updateCollectionSchema } },
      },
    },
    responses: {
      200: {
        description: "Collection updated",
        content: { "application/json": { schema: collectionSummarySchema } },
      },
      404: {
        description: "Collection not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(updateCollectionRoute, async (c) => {
    const auth = getAuthContext(c);
    const { collectionId } = c.req.valid("param");
    const body = c.req.valid("json");

    const updated = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [existing] = await tx
        .select()
        .from(collections)
        .where(and(eq(collections.id, collectionId), eq(collections.userId, auth.user.id)))
        .limit(1);
      if (!existing) {
        return null;
      }

      const [row] = await tx
        .update(collections)
        .set({
          name: body.name ?? existing.name,
          description: body.description !== undefined ? body.description : existing.description,
          visibility: body.visibility ?? existing.visibility,
          updatedAt: new Date(),
        })
        .where(and(eq(collections.id, collectionId), eq(collections.userId, auth.user.id)))
        .returning();

      if (!row) {
        return null;
      }

      const stats = await buildCollectionSummaryStats(tx, [row.id]);
      const stat = stats.get(row.id) ?? { itemCount: 0, previewPosters: [] };
      return toCollectionSummary(row, stat.itemCount, stat.previewPosters);
    });

    if (!updated) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "Collection not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.json(updated, 200);
  });

  const deleteCollectionRoute = createRoute({
    method: "delete",
    path: "/api/v1/collections/{collectionId}",
    tags: ["Collections"],
    summary: "Delete a private collection owned by the current user",
    request: {
      params: z.object({ collectionId: z.string().uuid() }),
    },
    responses: {
      204: { description: "Collection deleted" },
      404: {
        description: "Collection not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(deleteCollectionRoute, async (c) => {
    const auth = getAuthContext(c);
    const { collectionId } = c.req.valid("param");

    const deleted = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const rows = await tx
        .delete(collections)
        .where(and(eq(collections.id, collectionId), eq(collections.userId, auth.user.id)))
        .returning({ id: collections.id });
      return rows.length > 0;
    });

    if (!deleted) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "Collection not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.body(null, 204);
  });

  const addItemRoute = createRoute({
    method: "post",
    path: "/api/v1/collections/{collectionId}/items",
    tags: ["Collections"],
    summary: "Append a movie or TV show from the local catalog to a private collection",
    request: {
      params: z.object({ collectionId: z.string().uuid() }),
      body: {
        required: true,
        content: { "application/json": { schema: addCollectionItemSchema } },
      },
    },
    responses: {
      201: {
        description: "Collection item added",
        content: { "application/json": { schema: collectionItemSchema } },
      },
      404: {
        description: "Collection or media item not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      409: {
        description: "Media item already exists in collection",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(addItemRoute, async (c) => {
    const auth = getAuthContext(c);
    const { collectionId } = c.req.valid("param");
    const body = c.req.valid("json");

    const result = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [collectionRow] = await tx
        .select()
        .from(collections)
        .where(and(eq(collections.id, collectionId), eq(collections.userId, auth.user.id)))
        .limit(1);
      if (!collectionRow) {
        return { kind: "not_found" as const, message: "Collection not found" };
      }

      const [media] = await tx
        .select({
          id: mediaItems.id,
          mediaType: mediaItems.mediaType,
          title: mediaItems.title,
          releaseDate: mediaItems.releaseDate,
          posterUrl: mediaItems.posterUrl,
        })
        .from(mediaItems)
        .where(eq(mediaItems.id, body.mediaItemId))
        .limit(1);
      if (!media) {
        return { kind: "not_found" as const, message: "Media item not found" };
      }

      const existingItems = await tx
        .select({
          id: collectionItems.id,
          mediaItemId: collectionItems.mediaItemId,
          position: collectionItems.position,
        })
        .from(collectionItems)
        .where(eq(collectionItems.collectionId, collectionId))
        .orderBy(desc(collectionItems.position));

      if (existingItems.some((item) => item.mediaItemId === body.mediaItemId)) {
        return { kind: "conflict" as const };
      }

      const nextPosition = existingItems[0] ? existingItems[0].position + 1 : 0;
      const [inserted] = await tx
        .insert(collectionItems)
        .values({
          collectionId,
          userId: auth.user.id,
          mediaItemId: body.mediaItemId,
          position: nextPosition,
          notes: body.notes ?? null,
        })
        .returning();

      await tx
        .update(collections)
        .set({ updatedAt: new Date() })
        .where(eq(collections.id, collectionId));

      if (!inserted) {
        return { kind: "not_found" as const, message: "Collection not found" };
      }

      return {
        kind: "created" as const,
        item: toCollectionItemDto(inserted, {
          id: media.id,
          mediaType: normalizeCollectionMediaType(media.mediaType),
          title: media.title,
          releaseDate: media.releaseDate,
          posterUrl: media.posterUrl,
        }),
      };
    });

    if (result.kind === "not_found") {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: result.message,
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    if (result.kind === "conflict") {
      return c.json(
        {
          error: {
            code: "CONFLICT" as const,
            message: "Media item is already in this collection",
            requestId: c.get("requestId"),
          },
        },
        409,
      );
    }

    return c.json(result.item, 201);
  });

  const reorderItemsRoute = createRoute({
    method: "patch",
    path: "/api/v1/collections/{collectionId}/items/reorder",
    tags: ["Collections"],
    summary: "Persist manual ordering of items inside a private collection",
    request: {
      params: z.object({ collectionId: z.string().uuid() }),
      body: {
        required: true,
        content: { "application/json": { schema: reorderCollectionItemsSchema } },
      },
    },
    responses: {
      200: {
        description: "Updated ordered collection",
        content: { "application/json": { schema: collectionDetailResponseSchema } },
      },
      400: {
        description: "Item IDs do not match current collection items",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      404: {
        description: "Collection not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(reorderItemsRoute, async (c) => {
    const auth = getAuthContext(c);
    const { collectionId } = c.req.valid("param");
    const { itemIds } = c.req.valid("json");

    const result = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const [collectionRow] = await tx
        .select()
        .from(collections)
        .where(and(eq(collections.id, collectionId), eq(collections.userId, auth.user.id)))
        .limit(1);
      if (!collectionRow) {
        return { kind: "not_found" as const };
      }

      const existingRows = await tx
        .select({ id: collectionItems.id })
        .from(collectionItems)
        .where(eq(collectionItems.collectionId, collectionId));

      const uniqueInput = new Set(itemIds);
      const existingSet = new Set(existingRows.map((row) => row.id));
      const isExactMatch =
        uniqueInput.size === itemIds.length &&
        uniqueInput.size === existingSet.size &&
        itemIds.every((id) => existingSet.has(id));

      if (!isExactMatch) {
        return { kind: "invalid" as const };
      }

      for (const [index, itemId] of itemIds.entries()) {
        await tx
          .update(collectionItems)
          .set({ position: index })
          .where(
            and(
              eq(collectionItems.id, itemId),
              eq(collectionItems.collectionId, collectionId),
              eq(collectionItems.userId, auth.user.id),
            ),
          );
      }

      const [updatedCollection] = await tx
        .update(collections)
        .set({ updatedAt: new Date() })
        .where(eq(collections.id, collectionId))
        .returning();

      const detail = await loadCollectionDetailTx(tx, updatedCollection ?? collectionRow);
      return { kind: "ok" as const, detail };
    });

    if (result.kind === "not_found") {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "Collection not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    if (result.kind === "invalid") {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR" as const,
            message: "itemIds must contain every item ID in the collection exactly once",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    return c.json(result.detail, 200);
  });

  const removeItemRoute = createRoute({
    method: "delete",
    path: "/api/v1/collections/{collectionId}/items/{itemId}",
    tags: ["Collections"],
    summary: "Remove an item from a private collection",
    request: {
      params: z.object({
        collectionId: z.string().uuid(),
        itemId: z.string().uuid(),
      }),
    },
    responses: {
      204: { description: "Item removed from collection" },
      404: {
        description: "Collection or item not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(removeItemRoute, async (c) => {
    const auth = getAuthContext(c);
    const { collectionId, itemId } = c.req.valid("param");

    const removed = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const deletedRows = await tx
        .delete(collectionItems)
        .where(
          and(
            eq(collectionItems.id, itemId),
            eq(collectionItems.collectionId, collectionId),
            eq(collectionItems.userId, auth.user.id),
          ),
        )
        .returning({ id: collectionItems.id });

      if (deletedRows.length === 0) {
        return false;
      }

      const remaining = await tx
        .select({ id: collectionItems.id })
        .from(collectionItems)
        .where(eq(collectionItems.collectionId, collectionId))
        .orderBy(asc(collectionItems.position), asc(collectionItems.addedAt));

      for (const [index, row] of remaining.entries()) {
        await tx
          .update(collectionItems)
          .set({ position: index })
          .where(eq(collectionItems.id, row.id));
      }

      await tx
        .update(collections)
        .set({ updatedAt: new Date() })
        .where(eq(collections.id, collectionId));

      return true;
    });

    if (!removed) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "Collection item not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.body(null, 204);
  });
}
