import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { OryvenDatabase } from "@oryven/database";
import {
  apiErrorSchema,
  markSeasonWatchedInputSchema,
  setTvIgnoreInputSchema,
  tvEpisodeIgnoreResponseSchema,
  tvSeasonDetailResponseSchema,
  tvShowDetailResponseSchema,
} from "@oryven/shared";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { getAuthContext } from "../authorization/middleware.ts";
import { resolveRequestLocale } from "../movies/localization.ts";
import type { TmdbAdapterClient } from "../movies/tmdb.ts";
import { TvService } from "./service.ts";

export interface TvRoutesDeps {
  db: OryvenDatabase;
  tmdb: TmdbAdapterClient;
  requireAuth: MiddlewareHandler<AppEnv>;
}

export function registerTvRoutes(app: OpenAPIHono<AppEnv>, deps: TvRoutesDeps): void {
  const service = new TvService(deps.db, deps.tmdb);

  app.use("/api/v1/tv/*", deps.requireAuth);

  const importTvRoute = createRoute({
    method: "post",
    path: "/api/v1/tv/tmdb/{tmdbId}/import",
    tags: ["TV Shows"],
    summary: "Persist or refresh a TMDB TV show and seasons into the local deduplicated catalog",
    request: {
      params: z.object({ tmdbId: z.string().regex(/^\d+$/) }),
    },
    responses: {
      200: {
        description: "Imported local TV show details",
        content: { "application/json": { schema: tvShowDetailResponseSchema } },
      },
      404: {
        description: "TV show not found on TMDB",
        content: { "application/json": { schema: apiErrorSchema } },
      },
      503: {
        description: "TMDB adapter unavailable",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(importTvRoute, async (c) => {
    const auth = getAuthContext(c);
    const { tmdbId } = c.req.valid("param");
    const detail = await service.importTmdbTvShow(tmdbId, auth.user.id, resolveRequestLocale(c));
    return c.json(detail, 200);
  });

  const getTvShowRoute = createRoute({
    method: "get",
    path: "/api/v1/tv/{mediaItemId}",
    tags: ["TV Shows"],
    summary: "Fetch TV show metadata, seasons, personal library state, and episode progress",
    request: {
      params: z.object({ mediaItemId: z.string().uuid() }),
    },
    responses: {
      200: {
        description: "Local TV show details",
        content: { "application/json": { schema: tvShowDetailResponseSchema } },
      },
      404: {
        description: "TV show not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(getTvShowRoute, async (c) => {
    const auth = getAuthContext(c);
    const { mediaItemId } = c.req.valid("param");
    const detail = await service.getLocalTvShowDetails(
      mediaItemId,
      auth.user.id,
      resolveRequestLocale(c),
    );
    if (!detail) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "TV show not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }
    return c.json(detail, 200);
  });

  const getTvSeasonRoute = createRoute({
    method: "get",
    path: "/api/v1/tv/{mediaItemId}/seasons/{seasonNumber}",
    tags: ["TV Shows"],
    summary: "Sync on-demand and fetch episodes for a season with caller's watch counts",
    request: {
      params: z.object({
        mediaItemId: z.string().uuid(),
        seasonNumber: z.coerce.number().int().min(0).max(500),
      }),
    },
    responses: {
      200: {
        description: "Season metadata and episodes",
        content: { "application/json": { schema: tvSeasonDetailResponseSchema } },
      },
      404: {
        description: "TV show or season not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(getTvSeasonRoute, async (c) => {
    const auth = getAuthContext(c);
    const { mediaItemId, seasonNumber } = c.req.valid("param");
    const seasonDetail = await service.getSeasonDetails(
      mediaItemId,
      seasonNumber,
      auth.user.id,
      resolveRequestLocale(c),
    );
    if (!seasonDetail) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "TV show season not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }
    return c.json(seasonDetail, 200);
  });

  const markSeasonWatchedRoute = createRoute({
    method: "post",
    path: "/api/v1/tv/{mediaItemId}/seasons/{seasonNumber}/watch",
    tags: ["TV Shows"],
    summary: "Mark episodes in a TV season watched for the authenticated user",
    request: {
      params: z.object({
        mediaItemId: z.string().uuid(),
        seasonNumber: z.coerce.number().int().min(0).max(500),
      }),
      body: {
        required: false,
        content: { "application/json": { schema: markSeasonWatchedInputSchema } },
      },
    },
    responses: {
      200: {
        description: "Updated season episodes after logging watches",
        content: { "application/json": { schema: tvSeasonDetailResponseSchema } },
      },
      404: {
        description: "TV show or season not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(markSeasonWatchedRoute, async (c) => {
    const auth = getAuthContext(c);
    const { mediaItemId, seasonNumber } = c.req.valid("param");
    const body = c.req.valid("json") ?? markSeasonWatchedInputSchema.parse({});
    const seasonDetail = await service.markSeasonWatched(
      mediaItemId,
      seasonNumber,
      auth.user.id,
      body,
    );
    if (!seasonDetail) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "TV show season not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }
    return c.json(seasonDetail, 200);
  });

  const markSeriesWatchedRoute = createRoute({
    method: "post",
    path: "/api/v1/tv/{mediaItemId}/watch",
    tags: ["TV Shows"],
    summary:
      "Mark all regular seasons of a TV show watched or rewatched for the authenticated user",
    request: {
      params: z.object({
        mediaItemId: z.string().uuid(),
      }),
      body: {
        required: false,
        content: { "application/json": { schema: markSeasonWatchedInputSchema } },
      },
    },
    responses: {
      200: {
        description: "Updated TV show details after logging watches",
        content: { "application/json": { schema: tvShowDetailResponseSchema } },
      },
      404: {
        description: "TV show not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(markSeriesWatchedRoute, async (c) => {
    const auth = getAuthContext(c);
    const { mediaItemId } = c.req.valid("param");
    const body = c.req.valid("json") ?? markSeasonWatchedInputSchema.parse({});
    const detail = await service.markSeriesWatched(
      mediaItemId,
      auth.user.id,
      body,
      resolveRequestLocale(c),
    );
    if (!detail) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "TV show not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }
    return c.json(detail, 200);
  });

  const setSeasonIgnoredRoute = createRoute({
    method: "put",
    path: "/api/v1/tv/{mediaItemId}/seasons/{seasonNumber}/ignore",
    tags: ["TV Shows"],
    summary: "Mark or unmark a TV season as ignored for the authenticated user",
    request: {
      params: z.object({
        mediaItemId: z.string().uuid(),
        seasonNumber: z.coerce.number().int().min(0).max(500),
      }),
      body: {
        required: true,
        content: { "application/json": { schema: setTvIgnoreInputSchema } },
      },
    },
    responses: {
      200: {
        description: "Updated season details",
        content: { "application/json": { schema: tvSeasonDetailResponseSchema } },
      },
      404: {
        description: "TV show or season not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(setSeasonIgnoredRoute, async (c) => {
    const auth = getAuthContext(c);
    const { mediaItemId, seasonNumber } = c.req.valid("param");
    const { ignored } = c.req.valid("json");
    const seasonDetail = await service.setSeasonIgnored(
      mediaItemId,
      seasonNumber,
      auth.user.id,
      ignored,
      resolveRequestLocale(c),
    );
    if (!seasonDetail) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "TV show season not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }
    return c.json(seasonDetail, 200);
  });

  const setEpisodeIgnoredRoute = createRoute({
    method: "put",
    path: "/api/v1/tv/{mediaItemId}/episodes/{episodeId}/ignore",
    tags: ["TV Shows"],
    summary: "Mark or unmark a TV episode as ignored for the authenticated user",
    request: {
      params: z.object({
        mediaItemId: z.string().uuid(),
        episodeId: z.string().uuid(),
      }),
      body: {
        required: true,
        content: { "application/json": { schema: setTvIgnoreInputSchema } },
      },
    },
    responses: {
      200: {
        description: "Updated episode ignore state",
        content: { "application/json": { schema: tvEpisodeIgnoreResponseSchema } },
      },
      404: {
        description: "TV episode not found",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(setEpisodeIgnoredRoute, async (c) => {
    const auth = getAuthContext(c);
    const { mediaItemId, episodeId } = c.req.valid("param");
    const { ignored } = c.req.valid("json");
    const result = await service.setEpisodeIgnored(mediaItemId, episodeId, auth.user.id, ignored);
    if (!result) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "TV episode not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }
    return c.json(result, 200);
  });
}
