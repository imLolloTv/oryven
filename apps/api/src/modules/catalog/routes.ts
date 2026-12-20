import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  type MediaExternalIdRow,
  type MediaItemRow,
  type MovieDetailsRow,
  mediaExternalIds,
  mediaItems,
  movieDetails,
  type OryvenDatabase,
} from "@oryven/database";
import {
  apiErrorSchema,
  catalogItemSchema,
  catalogListQuerySchema,
  createCatalogItemSchema,
  paginatedCatalogResponseSchema,
} from "@oryven/shared";
import { and, count, desc, eq, ilike, inArray } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";

export function toCatalogItemDto(
  item: MediaItemRow,
  externalIds: MediaExternalIdRow[],
  details: MovieDetailsRow | null,
) {
  return {
    id: item.id,
    mediaType: item.mediaType,
    title: item.title,
    originalTitle: item.originalTitle,
    overview: item.overview,
    releaseDate: item.releaseDate,
    posterUrl: item.posterUrl,
    backdropUrl: item.backdropUrl,
    externalIds: externalIds.map((ext) => ({
      id: ext.id,
      provider: ext.provider,
      namespace: ext.namespace,
      externalId: ext.externalId,
    })),
    movieDetails: details
      ? {
          runtimeMinutes: details.runtimeMinutes,
          tagline: details.tagline,
          status: details.status,
          imdbId: details.imdbId,
        }
      : null,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

export interface CatalogRoutesDeps {
  db: OryvenDatabase;
  requireAuth: MiddlewareHandler<AppEnv>;
}

interface WatchProviderEntry {
  providerId: number;
  providerName: string;
  logoUrl: string | null;
}

interface CachedWatchProviders {
  expiresAt: number;
  results: Record<
    string,
    {
      link?: string;
      flatrate?: Array<{ provider_id: number; provider_name: string; logo_path?: string | null }>;
      rent?: Array<{ provider_id: number; provider_name: string; logo_path?: string | null }>;
      buy?: Array<{ provider_id: number; provider_name: string; logo_path?: string | null }>;
    }
  >;
}

const WATCH_PROVIDERS_CACHE = new Map<string, CachedWatchProviders>();
const WATCH_PROVIDERS_TTL_MS = 6 * 60 * 60 * 1000;

function mapProviderList(
  raw?: Array<{ provider_id: number; provider_name: string; logo_path?: string | null }>,
): WatchProviderEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((p) => ({
    providerId: p.provider_id,
    providerName: p.provider_name,
    logoUrl: p.logo_path ? `https://image.tmdb.org/t/p/w92${p.logo_path}` : null,
  }));
}

export function registerCatalogRoutes(app: OpenAPIHono<AppEnv>, deps: CatalogRoutesDeps): void {
  app.use("/api/v1/catalog", deps.requireAuth);
  app.use("/api/v1/catalog/*", deps.requireAuth);

  // Server-side TMDB Watch Providers proxy using the instance's TMDB_API_KEY (#163)
  app.get("/api/v1/catalog/watch-providers", async (c) => {
    const rawType = (c.req.query("mediaType") ?? "").trim().toLowerCase();
    const mediaType =
      rawType === "tv" || rawType === "tv_show" ? "tv" : rawType === "movie" ? "movie" : null;
    const tmdbId = (c.req.query("tmdbId") ?? "").trim();
    const localeHeader = (
      c.req.query("locale") ??
      c.req.header("x-oryven-locale") ??
      "en"
    ).toLowerCase();
    const rawRegion = (c.req.query("region") ?? "").trim().toUpperCase();
    const region = /^[A-Z]{2}$/.test(rawRegion)
      ? rawRegion
      : localeHeader.startsWith("it")
        ? "IT"
        : "US";

    if (!mediaType || !/^\d+$/.test(tmdbId)) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Valid mediaType ('movie' or 'tv') and numeric tmdbId are required.",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    const apiKey = process.env.TMDB_API_KEY?.trim();
    if (!apiKey) {
      return c.json(
        {
          configured: false,
          region,
          link: null,
          flatrate: [],
          rent: [],
          buy: [],
          availableRegions: [],
        },
        200,
      );
    }

    const cacheKey = `${mediaType}:${tmdbId}`;
    const now = Date.now();
    let cached = WATCH_PROVIDERS_CACHE.get(cacheKey);
    if (!cached || cached.expiresAt <= now) {
      try {
        const baseUrl = (process.env.TMDB_API_BASE_URL ?? "https://api.themoviedb.org/3").replace(
          /\/+$/,
          "",
        );
        const res = await fetch(
          `${baseUrl}/${mediaType}/${tmdbId}/watch/providers?api_key=${encodeURIComponent(apiKey)}`,
          {
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(8_000),
          },
        );
        if (!res.ok) {
          return c.json(
            {
              configured: true,
              region,
              link: null,
              flatrate: [],
              rent: [],
              buy: [],
              availableRegions: [],
            },
            200,
          );
        }
        const json = (await res.json()) as { results?: CachedWatchProviders["results"] };
        cached = {
          expiresAt: now + WATCH_PROVIDERS_TTL_MS,
          results: json.results ?? {},
        };
        if (WATCH_PROVIDERS_CACHE.size > 1000) {
          WATCH_PROVIDERS_CACHE.clear();
        }
        WATCH_PROVIDERS_CACHE.set(cacheKey, cached);
      } catch {
        return c.json(
          {
            configured: true,
            region,
            link: null,
            flatrate: [],
            rent: [],
            buy: [],
            availableRegions: [],
          },
          200,
        );
      }
    }

    const regionData = cached.results[region];
    return c.json(
      {
        configured: true,
        region,
        link: regionData?.link ?? null,
        flatrate: mapProviderList(regionData?.flatrate),
        rent: mapProviderList(regionData?.rent),
        buy: mapProviderList(regionData?.buy),
        availableRegions: Object.keys(cached.results).sort(),
      },
      200,
      { "cache-control": "private, max-age=1800" },
    );
  });

  const listCatalogRoute = createRoute({
    method: "get",
    path: "/api/v1/catalog",
    tags: ["Catalog"],
    summary: "List global deduplicated catalog items",
    request: {
      query: catalogListQuerySchema,
    },
    responses: {
      200: {
        description: "Paginated catalog items",
        content: { "application/json": { schema: paginatedCatalogResponseSchema } },
      },
    },
  });

  app.openapi(listCatalogRoute, async (c) => {
    const { page, pageSize, mediaType, q } = c.req.valid("query");
    const offset = (page - 1) * pageSize;

    const filters = [];
    if (mediaType) {
      filters.push(eq(mediaItems.mediaType, mediaType));
    }
    if (q && q.length > 0) {
      filters.push(ilike(mediaItems.title, `%${q}%`));
    }
    const whereClause = filters.length > 0 ? and(...filters) : undefined;

    const [totalRow, items] = await Promise.all([
      deps.db.select({ value: count() }).from(mediaItems).where(whereClause),
      deps.db
        .select()
        .from(mediaItems)
        .where(whereClause)
        .orderBy(desc(mediaItems.createdAt), mediaItems.id)
        .limit(pageSize)
        .offset(offset),
    ]);

    const itemIds = items.map((item) => item.id);
    const [extRows, movieRows] =
      itemIds.length > 0
        ? await Promise.all([
            deps.db
              .select()
              .from(mediaExternalIds)
              .where(inArray(mediaExternalIds.mediaItemId, itemIds)),
            deps.db.select().from(movieDetails).where(inArray(movieDetails.mediaItemId, itemIds)),
          ])
        : [[], []];

    const extByItem = new Map<string, MediaExternalIdRow[]>();
    for (const ext of extRows) {
      const list = extByItem.get(ext.mediaItemId) ?? [];
      list.push(ext);
      extByItem.set(ext.mediaItemId, list);
    }

    const movieByItem = new Map<string, MovieDetailsRow>();
    for (const detail of movieRows) {
      movieByItem.set(detail.mediaItemId, detail);
    }

    const totalItems = Number(totalRow[0]?.value ?? 0);
    return c.json(
      {
        items: items.map((item) =>
          toCatalogItemDto(item, extByItem.get(item.id) ?? [], movieByItem.get(item.id) ?? null),
        ),
        pagination: {
          page,
          pageSize,
          totalItems,
          totalPages: Math.ceil(totalItems / pageSize),
        },
      },
      200,
    );
  });

  const getCatalogItemRoute = createRoute({
    method: "get",
    path: "/api/v1/catalog/{mediaItemId}",
    tags: ["Catalog"],
    summary: "Fetch a single global catalog item by ID",
    request: {
      params: z.object({ mediaItemId: z.string().uuid() }),
    },
    responses: {
      200: {
        description: "Catalog item",
        content: { "application/json": { schema: catalogItemSchema } },
      },
      404: {
        description: "Catalog item not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(getCatalogItemRoute, async (c) => {
    const { mediaItemId } = c.req.valid("param");
    const rows = await deps.db
      .select()
      .from(mediaItems)
      .where(eq(mediaItems.id, mediaItemId))
      .limit(1);
    const item = rows[0];
    if (!item) {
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

    const [extRows, movieRows] = await Promise.all([
      deps.db.select().from(mediaExternalIds).where(eq(mediaExternalIds.mediaItemId, item.id)),
      deps.db.select().from(movieDetails).where(eq(movieDetails.mediaItemId, item.id)).limit(1),
    ]);

    return c.json(toCatalogItemDto(item, extRows, movieRows[0] ?? null), 200);
  });

  const createCatalogItemRoute = createRoute({
    method: "post",
    path: "/api/v1/catalog",
    tags: ["Catalog"],
    summary: "Register or resolve a global catalog item (deduplicates by external provider IDs)",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: createCatalogItemSchema } },
      },
    },
    responses: {
      201: {
        description: "Created or resolved catalog item",
        content: { "application/json": { schema: catalogItemSchema } },
      },
    },
  });

  app.openapi(createCatalogItemRoute, async (c) => {
    const input = c.req.valid("json");

    const resolved = await deps.db.transaction(async (tx) => {
      let existingItemId: string | null = null;

      for (const ext of input.externalIds) {
        const match = await tx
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
        if (match[0]) {
          existingItemId = match[0].mediaItemId;
          break;
        }
      }

      if (existingItemId) {
        const [itemRows, extRows, movieRows] = await Promise.all([
          tx.select().from(mediaItems).where(eq(mediaItems.id, existingItemId)).limit(1),
          tx
            .select()
            .from(mediaExternalIds)
            .where(eq(mediaExternalIds.mediaItemId, existingItemId)),
          tx
            .select()
            .from(movieDetails)
            .where(eq(movieDetails.mediaItemId, existingItemId))
            .limit(1),
        ]);
        const item = itemRows[0];
        if (!item) {
          throw new Error("Referenced catalog item disappeared during transaction");
        }
        return toCatalogItemDto(item, extRows, movieRows[0] ?? null);
      }

      const insertedItems = await tx
        .insert(mediaItems)
        .values({
          mediaType: input.mediaType,
          title: input.title,
          originalTitle: input.originalTitle ?? null,
          overview: input.overview ?? null,
          releaseDate: input.releaseDate ?? null,
          posterUrl: input.posterUrl ?? null,
          backdropUrl: input.backdropUrl ?? null,
        })
        .returning();

      const item = insertedItems[0];
      if (!item) {
        throw new Error("Failed to insert catalog item");
      }

      const extRows: MediaExternalIdRow[] = [];
      for (const ext of input.externalIds) {
        const insertedExt = await tx
          .insert(mediaExternalIds)
          .values({
            mediaItemId: item.id,
            provider: ext.provider,
            namespace: ext.namespace,
            externalId: ext.externalId,
          })
          .onConflictDoNothing()
          .returning();
        if (insertedExt[0]) {
          extRows.push(insertedExt[0]);
        }
      }

      let movieDetailRow: MovieDetailsRow | null = null;
      if (input.mediaType === "movie" && input.movieDetails) {
        const insertedMovie = await tx
          .insert(movieDetails)
          .values({
            mediaItemId: item.id,
            runtimeMinutes: input.movieDetails.runtimeMinutes ?? null,
            tagline: input.movieDetails.tagline ?? null,
            status: input.movieDetails.status ?? null,
            imdbId: input.movieDetails.imdbId ?? null,
          })
          .returning();
        movieDetailRow = insertedMovie[0] ?? null;
      }

      return toCatalogItemDto(item, extRows, movieDetailRow);
    });

    return c.json(resolved, 201);
  });
}
