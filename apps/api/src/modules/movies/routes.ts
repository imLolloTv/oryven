import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { OryvenDatabase } from "@oryven/database";
import {
  apiErrorSchema,
  discoverSearchQuerySchema,
  discoverSearchResponseSchema,
  discoverTrendingQuerySchema,
  movieDetailResponseSchema,
  tmdbMoviePreviewSchema,
  tmdbSearchQuerySchema,
  tmdbSearchResponseSchema,
  tmdbTvShowPreviewSchema,
} from "@oryven/shared";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../../types.ts";
import { getAuthContext } from "../authorization/middleware.ts";
import { resolveRequestLocale } from "./localization.ts";
import { MoviesService } from "./service.ts";
import type { TmdbAdapterClient } from "./tmdb.ts";

export interface MoviesRoutesDeps {
  db: OryvenDatabase;
  tmdb: TmdbAdapterClient;
  requireAuth: MiddlewareHandler<AppEnv>;
}

export function registerMoviesRoutes(app: OpenAPIHono<AppEnv>, deps: MoviesRoutesDeps): void {
  const service = new MoviesService(deps.db, deps.tmdb);

  app.use("/api/v1/movies/*", deps.requireAuth);
  app.use("/api/v1/discover/*", deps.requireAuth);
  app.use("/api/v1/tv/*", deps.requireAuth);

  const discoverSearchRoute = createRoute({
    method: "get",
    path: "/api/v1/discover/search",
    tags: ["Discover"],
    summary: "Search movies and TV shows via TMDB provider adapter",
    request: {
      query: discoverSearchQuerySchema,
    },
    responses: {
      200: {
        description: "Unified TMDB search results across movies and TV shows",
        content: { "application/json": { schema: discoverSearchResponseSchema } },
      },
      503: {
        description: "TMDB provider unavailable or not configured",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(discoverSearchRoute, async (c) => {
    const query = c.req.valid("query");
    const results = await service.searchDiscover({
      ...query,
      language: resolveRequestLocale(c),
    });
    return c.json(results, 200);
  });

  const discoverTrendingRoute = createRoute({
    method: "get",
    path: "/api/v1/discover/trending",
    tags: ["Discover"],
    summary: "Fetch weekly trending movies and TV shows via TMDB",
    request: {
      query: discoverTrendingQuerySchema,
    },
    responses: {
      200: {
        description: "Weekly trending titles from TMDB",
        content: { "application/json": { schema: discoverSearchResponseSchema } },
      },
      503: {
        description: "TMDB provider unavailable or not configured",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(discoverTrendingRoute, async (c) => {
    const query = c.req.valid("query");
    const results = await service.getTrendingDiscover({
      ...query,
      language: resolveRequestLocale(c),
    });
    return c.json(results, 200);
  });

  const tvPreviewRoute = createRoute({
    method: "get",
    path: "/api/v1/tv/tmdb/{tmdbId}",
    tags: ["TV Shows"],
    summary: "Fetch TMDB TV show preview details without mutating the local catalog",
    request: {
      params: z.object({ tmdbId: z.string().regex(/^\d+$/) }),
    },
    responses: {
      200: {
        description: "TMDB TV show preview",
        content: { "application/json": { schema: tmdbTvShowPreviewSchema } },
      },
      404: {
        description: "TV show not found on TMDB",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(tvPreviewRoute, async (c) => {
    const { tmdbId } = c.req.valid("param");
    const preview = await service.getTvShowPreview(tmdbId, resolveRequestLocale(c));
    return c.json(preview, 200);
  });

  const searchMoviesRoute = createRoute({
    method: "get",
    path: "/api/v1/movies/search",
    tags: ["Movies"],
    summary: "Search movies via TMDB provider adapter",
    request: {
      query: tmdbSearchQuerySchema,
    },
    responses: {
      200: {
        description: "TMDB search results annotated with local catalog presence",
        content: { "application/json": { schema: tmdbSearchResponseSchema } },
      },
      503: {
        description: "TMDB provider unavailable or not configured",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(searchMoviesRoute, async (c) => {
    const query = c.req.valid("query");
    const results = await service.searchTmdbMovies({
      ...query,
      language: resolveRequestLocale(c),
    });
    return c.json(results, 200);
  });

  const tmdbPreviewRoute = createRoute({
    method: "get",
    path: "/api/v1/movies/tmdb/{tmdbId}",
    tags: ["Movies"],
    summary: "Fetch TMDB movie preview details without mutating the local catalog",
    request: {
      params: z.object({ tmdbId: z.string().regex(/^\d+$/) }),
    },
    responses: {
      200: {
        description: "TMDB movie preview",
        content: { "application/json": { schema: tmdbMoviePreviewSchema } },
      },
      404: {
        description: "Movie not found on TMDB",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(tmdbPreviewRoute, async (c) => {
    const { tmdbId } = c.req.valid("param");
    const preview = await service.getTmdbPreview(tmdbId, resolveRequestLocale(c));
    return c.json(preview, 200);
  });

  const importTmdbMovieRoute = createRoute({
    method: "post",
    path: "/api/v1/movies/tmdb/{tmdbId}/import",
    tags: ["Movies"],
    summary: "Persist or refresh a TMDB movie into the local deduplicated catalog",
    request: {
      params: z.object({ tmdbId: z.string().regex(/^\d+$/) }),
    },
    responses: {
      200: {
        description: "Imported local movie details",
        content: { "application/json": { schema: movieDetailResponseSchema } },
      },
      404: {
        description: "Movie not found on TMDB",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(importTmdbMovieRoute, async (c) => {
    const auth = getAuthContext(c);
    const { tmdbId } = c.req.valid("param");
    const detail = await service.importTmdbMovie(tmdbId, auth.user.id, resolveRequestLocale(c));
    return c.json(detail, 200);
  });

  const getLocalMovieRoute = createRoute({
    method: "get",
    path: "/api/v1/movies/{mediaItemId}",
    tags: ["Movies"],
    summary:
      "Fetch full movie details along with caller's personal library state and watch history",
    request: {
      params: z.object({ mediaItemId: z.string().uuid() }),
    },
    responses: {
      200: {
        description: "Movie details",
        content: { "application/json": { schema: movieDetailResponseSchema } },
      },
      404: {
        description: "Movie not found in local catalog",
        content: { "application/json": { schema: apiErrorSchema } },
      },
    },
  });

  app.openapi(getLocalMovieRoute, async (c) => {
    const auth = getAuthContext(c);
    const { mediaItemId } = c.req.valid("param");
    const detail = await service.getLocalMovieDetails(
      mediaItemId,
      auth.user.id,
      resolveRequestLocale(c),
    );
    if (!detail) {
      return c.json(
        {
          error: {
            code: "NOT_FOUND" as const,
            message: "Movie not found",
            requestId: c.get("requestId"),
          },
        },
        404,
      );
    }
    return c.json(detail, 200);
  });

  app.get("/api/v1/discover/extras/:mediaType/:tmdbId", async (c) => {
    const mediaType = c.req.param("mediaType");
    const tmdbId = c.req.param("tmdbId");
    if ((mediaType !== "movie" && mediaType !== "tv_show") || !/^\d+$/.test(tmdbId)) {
      return c.json(
        {
          error: {
            code: "VALIDATION_ERROR" as const,
            message: "Invalid mediaType or tmdbId",
            requestId: c.get("requestId"),
          },
        },
        400,
      );
    }

    if (!deps.tmdb.getMediaExtras) {
      return c.json(
        {
          recommendations: [],
          posters: [],
          backdrops: [],
          attribution: deps.tmdb.attribution,
        },
        200,
      );
    }

    const extras = await deps.tmdb.getMediaExtras(mediaType, tmdbId, resolveRequestLocale(c));
    return c.json(extras, 200);
  });
}
