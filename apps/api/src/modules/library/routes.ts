import { type OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import {
  type OryvenDatabase,
  type UserMediaRow,
  mediaItems,
  userMedia,
  withUserContext,
} from "@oryven/database";
import {
  addLibraryEntrySchema,
  apiErrorSchema,
  libraryEntrySchema,
  libraryListQuerySchema,
  paginatedLibraryResponseSchema,
  updateLibraryEntrySchema,
} from "@oryven/shared";
import { and, count, desc, eq } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { getAuthContext } from "../authorization/middleware.ts";

function toLibraryEntryDto(row: UserMediaRow) {
  return {
    id: row.id,
    userId: row.userId,
    mediaItemId: row.mediaItemId,
    status: row.status,
    inWatchlist: row.inWatchlist,
    rating: row.rating !== null ? Number(row.rating) : null,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export interface LibraryRoutesDeps {
  db: OryvenDatabase;
  requireAuth: MiddlewareHandler<AppEnv>;
}

/**
 * Multi-user isolated library CRUD.
 * Ownership is ALWAYS derived from `getAuthContext(c).user.id` AND enforced via PostgreSQL RLS (`withUserContext`).
 */
export function registerLibraryRoutes(app: OpenAPIHono<AppEnv>, deps: LibraryRoutesDeps): void {
  app.use("/api/v1/library", deps.requireAuth);
  app.use("/api/v1/library/*", deps.requireAuth);

  const listLibraryRoute = createRoute({
    method: "get",
    path: "/api/v1/library",
    tags: ["Library"],
    summary: "List personal library entries for the authenticated user",
    request: {
      query: libraryListQuerySchema,
    },
    responses: {
      200: {
        description: "Authenticated user's library entries",
        content: { "application/json": { schema: paginatedLibraryResponseSchema } },
      },
    },
  });

  app.openapi(listLibraryRoute, async (c) => {
    const auth = getAuthContext(c);
    const { page, pageSize, status, inWatchlist } = c.req.valid("query");
    const offset = (page - 1) * pageSize;

    const result = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const filters = [eq(userMedia.userId, auth.user.id)];
      if (status) {
        filters.push(eq(userMedia.status, status));
      }
      if (inWatchlist !== undefined) {
        filters.push(eq(userMedia.inWatchlist, inWatchlist));
      }
      const whereClause = and(...filters);

      const [totalRow, rows] = await Promise.all([
        tx.select({ value: count() }).from(userMedia).where(whereClause),
        tx
          .select()
          .from(userMedia)
          .where(whereClause)
          .orderBy(desc(userMedia.updatedAt), userMedia.id)
          .limit(pageSize)
          .offset(offset),
      ]);

      const totalItems = Number(totalRow[0]?.value ?? 0);
      return {
        items: rows.map(toLibraryEntryDto),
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

  const addLibraryRoute = createRoute({
    method: "post",
    path: "/api/v1/library",
    tags: ["Library"],
    summary: "Add a catalog item to the authenticated user's personal library",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: addLibraryEntrySchema } },
      },
    },
    responses: {
      201: {
        description: "Library entry created",
        content: { "application/json": { schema: libraryEntrySchema } },
      },
      404: {
        description: "Referenced catalog item does not exist",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      409: {
        description: "Media item already exists in user's library",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(addLibraryRoute, async (c) => {
    const auth = getAuthContext(c);
    const input = c.req.valid("json");

    const outcome = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const catalogExists = await tx
        .select({ id: mediaItems.id })
        .from(mediaItems)
        .where(eq(mediaItems.id, input.mediaItemId))
        .limit(1);

      if (catalogExists.length === 0) {
        return { kind: "catalog_missing" as const };
      }

      const existingEntry = await tx
        .select({ id: userMedia.id })
        .from(userMedia)
        .where(
          and(eq(userMedia.userId, auth.user.id), eq(userMedia.mediaItemId, input.mediaItemId)),
        )
        .limit(1);

      if (existingEntry.length > 0) {
        return { kind: "duplicate" as const };
      }

      const inserted = await tx
        .insert(userMedia)
        .values({
          userId: auth.user.id,
          mediaItemId: input.mediaItemId,
          status: input.status,
          inWatchlist: input.inWatchlist,
          rating:
            input.rating !== undefined && input.rating !== null ? input.rating.toFixed(1) : null,
          notes: input.notes ?? null,
        })
        .returning();

      const row = inserted[0];
      if (!row) {
        throw new Error("Failed to insert library entry");
      }

      return { kind: "created" as const, entry: toLibraryEntryDto(row) };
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

    if (outcome.kind === "duplicate") {
      return c.json(
        {
          error: {
            code: "CONFLICT" as const,
            message: "Catalog item is already present in your personal library",
            requestId: c.get("requestId"),
          },
        },
        409,
      );
    }

    return c.json(outcome.entry, 201);
  });

  const getLibraryEntryRoute = createRoute({
    method: "get",
    path: "/api/v1/library/{entryId}",
    tags: ["Library"],
    summary: "Fetch a single personal library entry owned by the authenticated user",
    request: {
      params: z.object({ entryId: z.string().uuid() }),
    },
    responses: {
      200: {
        description: "Library entry",
        content: { "application/json": { schema: libraryEntrySchema } },
      },
      404: {
        description: "Library entry not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(getLibraryEntryRoute, async (c) => {
    const auth = getAuthContext(c);
    const { entryId } = c.req.valid("param");

    const row = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const rows = await tx
        .select()
        .from(userMedia)
        .where(and(eq(userMedia.id, entryId), eq(userMedia.userId, auth.user.id)))
        .limit(1);
      return rows[0] ?? null;
    });

    if (!row) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "Library entry not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.json(toLibraryEntryDto(row), 200);
  });

  const updateLibraryEntryRoute = createRoute({
    method: "patch",
    path: "/api/v1/library/{entryId}",
    tags: ["Library"],
    summary: "Update a personal library entry owned by the authenticated user",
    request: {
      params: z.object({ entryId: z.string().uuid() }),
      body: {
        required: true,
        content: { "application/json": { schema: updateLibraryEntrySchema } },
      },
    },
    responses: {
      200: {
        description: "Updated library entry",
        content: { "application/json": { schema: libraryEntrySchema } },
      },
      404: {
        description: "Library entry not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(updateLibraryEntryRoute, async (c) => {
    const auth = getAuthContext(c);
    const { entryId } = c.req.valid("param");
    const input = c.req.valid("json");

    const updated = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const rows = await tx
        .update(userMedia)
        .set({
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.inWatchlist !== undefined ? { inWatchlist: input.inWatchlist } : {}),
          ...(input.rating !== undefined
            ? { rating: input.rating !== null ? input.rating.toFixed(1) : null }
            : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(userMedia.id, entryId), eq(userMedia.userId, auth.user.id)))
        .returning();
      return rows[0] ?? null;
    });

    if (!updated) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "Library entry not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.json(toLibraryEntryDto(updated), 200);
  });

  const deleteLibraryEntryRoute = createRoute({
    method: "delete",
    path: "/api/v1/library/{entryId}",
    tags: ["Library"],
    summary: "Delete a personal library entry owned by the authenticated user",
    request: {
      params: z.object({ entryId: z.string().uuid() }),
    },
    responses: {
      204: { description: "Library entry deleted" },
      404: {
        description: "Library entry not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(deleteLibraryEntryRoute, async (c) => {
    const auth = getAuthContext(c);
    const { entryId } = c.req.valid("param");

    const deleted = await withUserContext(deps.db, auth.user.id, async (tx) => {
      const rows = await tx
        .delete(userMedia)
        .where(and(eq(userMedia.id, entryId), eq(userMedia.userId, auth.user.id)))
        .returning({ id: userMedia.id });
      return rows.length > 0;
    });

    if (!deleted) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "Library entry not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }

    return c.body(null, 204);
  });
}
