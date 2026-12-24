import { resolve } from "node:path";
import { OpenAPIHono } from "@hono/zod-openapi";
import type { Logger } from "@oryven/config";
import type { OryvenDatabase } from "@oryven/database";
import type { ApiErrorResponse } from "@oryven/shared";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { createCsrfMiddleware } from "./middleware/csrf.ts";
import { createErrorHandler, createNotFoundHandler } from "./middleware/error-handler.ts";
import { createRateLimitMiddleware } from "./middleware/rate-limit.ts";
import { createRequestLoggerMiddleware } from "./middleware/request-logger.ts";
import { registerActivityRoutes } from "./modules/activity/routes.ts";
import { registerAnimeRoutes } from "./modules/anime/routes.ts";
import { createAuditMiddleware } from "./modules/audit/middleware.ts";
import { registerAuditRoutes } from "./modules/audit/routes.ts";
import type { OidcProviderClient } from "./modules/auth/oidc.ts";
import { registerAuthRoutes } from "./modules/auth/routes.ts";
import { AuthService } from "./modules/auth/service.ts";
import {
  createRequireAuthMiddleware,
  extractRawSessionToken,
} from "./modules/authorization/middleware.ts";
import { registerCalendarRoutes } from "./modules/calendar/routes.ts";
import { registerCatalogRoutes } from "./modules/catalog/routes.ts";
import { registerCollectionsRoutes } from "./modules/collections/routes.ts";
import { registerCommunityRoutes } from "./modules/community/routes.ts";
import { registerEmailRoutes } from "./modules/email/routes.ts";
import { registerExportRoutes } from "./modules/export/routes.ts";
import { registerHealthRoutes } from "./modules/health/routes.ts";
import { registerLibraryRoutes } from "./modules/library/routes.ts";
import { registerMoviesRoutes } from "./modules/movies/routes.ts";
import { type TmdbAdapterClient, TmdbProviderAdapter } from "./modules/movies/tmdb.ts";
import { registerNotificationsRoutes } from "./modules/notifications/routes.ts";
import { registerPluginsRoutes } from "./modules/plugins/routes.ts";
import { createRealtimeMutationMiddleware } from "./modules/realtime/middleware.ts";
import { registerRealtimeRoutes } from "./modules/realtime/routes.ts";
import { registerStatisticsRoutes } from "./modules/statistics/routes.ts";
import { registerTvRoutes } from "./modules/tv/routes.ts";
import { registerUpdatesRoutes } from "./modules/updates/routes.ts";
import { registerUsersRoutes } from "./modules/users/routes.ts";
import type { AppEnv } from "./types.ts";

export interface CreateAppOptions {
  version: string;
  appUrl: string;
  legalControllerName?: string;
  legalContactEmail?: string;
  corsOrigin: string;
  publicRegistrationEnabled: boolean;
  rateLimitMax: number;
  authRateLimitMax?: number;
  rateLimitWindowMs: number;
  logger: Logger;
  checkDatabase: () => Promise<{ ok: boolean; latencyMs: number; error?: string }>;
  db?: OryvenDatabase;
  oidcProvider?: OidcProviderClient;
  oidcRedirectUri?: string;
  tmdbAdapter?: TmdbAdapterClient;
  dataDir?: string;
  sessionCookieName?: string;
  sessionCookieSecure?: boolean;
  sessionTtlSeconds?: number;
  githubOAuthClientId?: string;
  githubOAuthClientSecret?: string;
}

/**
 * Builds the modular-monolith Hono + OpenAPI application.
 */
export function createApp(options: CreateAppOptions): OpenAPIHono<AppEnv> {
  const app = new OpenAPIHono<AppEnv>({
    defaultHook: (result, c) => {
      if (!result.success) {
        const requestId = c.get("requestId");
        const body: ApiErrorResponse = {
          error: {
            code: "VALIDATION_ERROR",
            message: "Request validation failed",
            requestId,
            details: result.error.flatten(),
          },
        };
        return c.json(body, 400);
      }
      return undefined;
    },
  });

  app.use("*", secureHeaders());
  // Enforce non-indexability header across all responses (PD-028)
  app.use("*", async (c, next) => {
    await next();
    c.header("X-Robots-Tag", "noindex, nofollow, noarchive");
  });
  app.use(
    "*",
    cors({
      origin: options.corsOrigin.split(",").map((origin) => origin.trim()),
      credentials: true,
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: [
        "Content-Type",
        "Authorization",
        "X-Request-Id",
        "Idempotency-Key",
        "X-Oryven-Locale",
        "X-Oryven-Import",
      ],
      exposeHeaders: [
        "X-Request-Id",
        "X-RateLimit-Limit",
        "X-RateLimit-Remaining",
        "X-RateLimit-Reset",
        "Retry-After",
      ],
    }),
  );
  app.use("*", createRequestLoggerMiddleware(options.logger));
  app.use(
    "*",
    createRateLimitMiddleware({
      maxRequests: options.rateLimitMax,
      windowMs: options.rateLimitWindowMs,
      importMaxRequests: Math.max(options.rateLimitMax * 5, 1500),
    }),
  );

  app.notFound(createNotFoundHandler(options.appUrl));
  app.onError(createErrorHandler(options.logger, options.appUrl, options.db));

  registerHealthRoutes(app, {
    version: options.version,
    publicRegistrationEnabled: options.publicRegistrationEnabled,
    legalControllerName: options.legalControllerName ?? null,
    legalContactEmail: options.legalContactEmail ?? null,
    checkDatabase: options.checkDatabase,
  });

  if (options.db && options.oidcProvider) {
    const cookieName = options.sessionCookieName ?? "oryven_session";
    const corsOrigins = options.corsOrigin.split(",").map((origin) => origin.trim());
    const authRateLimiter = createRateLimitMiddleware({
      maxRequests: options.authRateLimitMax ?? 20,
      windowMs: options.rateLimitWindowMs,
    });

    app.use("/api/v1/auth/login", authRateLimiter);
    app.use("/api/v1/auth/login/local", authRateLimiter);
    app.use("/api/v1/auth/register", authRateLimiter);
    app.use("/api/v1/auth/callback", authRateLimiter);
    app.use("/api/v1/auth/magic-link/request", authRateLimiter);
    app.use("/api/v1/auth/magic-link/verify", authRateLimiter);
    app.use("/api/v1/auth/password-reset/request", authRateLimiter);
    app.use("/api/v1/auth/password-reset/confirm", authRateLimiter);
    app.use("/api/v1/auth/email-change/confirm", authRateLimiter);
    app.use("/api/v1/bootstrap/start", authRateLimiter);
    app.use("/api/v1/bootstrap/local", authRateLimiter);
    app.use(
      "/api/v1/*",
      createCsrfMiddleware({
        sessionCookieName: cookieName,
        allowedOrigins: [options.appUrl, ...corsOrigins],
      }),
    );
    app.use(
      "/api/v1/*",
      createRealtimeMutationMiddleware({
        db: options.db,
        pluginsRootDir: resolve(
          options.dataDir ?? process.env.DATA_DIR ?? "/var/lib/oryven",
          "plugins",
        ),
        logger: options.logger,
      }),
    );
    app.use(
      "/api/v1/*",
      createAuditMiddleware({
        db: options.db,
        logger: options.logger,
      }),
    );

    const authService = new AuthService({
      db: options.db,
      oidcProvider: options.oidcProvider,
      publicRegistrationEnabled: options.publicRegistrationEnabled,
      sessionTtlSeconds: options.sessionTtlSeconds ?? 604_800,
      dataDir: options.dataDir,
    });
    const requireAuth = createRequireAuthMiddleware(authService, cookieName);

    registerAuthRoutes(app, {
      authService,
      requireAuth,
      sessionCookieName: cookieName,
      sessionCookieSecure: options.sessionCookieSecure ?? false,
      oidcRedirectUri: options.oidcRedirectUri ?? `${options.appUrl}/api/v1/auth/callback`,
      appUrl: options.appUrl,
      db: options.db,
      logger: options.logger,
    });

    registerUsersRoutes(app, {
      db: options.db,
      requireAuth,
      publicRegistrationEnabled: options.publicRegistrationEnabled,
      logger: options.logger,
      appUrl: options.appUrl,
    });

    registerAuditRoutes(app, {
      db: options.db,
      requireAuth,
    });

    registerCatalogRoutes(app, {
      db: options.db,
      requireAuth,
    });

    registerLibraryRoutes(app, {
      db: options.db,
      requireAuth,
    });

    const tmdb = options.tmdbAdapter ?? new TmdbProviderAdapter();

    registerMoviesRoutes(app, {
      db: options.db,
      tmdb,
      requireAuth,
    });

    registerTvRoutes(app, {
      db: options.db,
      tmdb,
      requireAuth,
    });

    registerAnimeRoutes(app, {
      db: options.db,
      requireAuth,
    });

    registerActivityRoutes(app, {
      db: options.db,
      requireAuth,
      tmdb,
    });

    registerCollectionsRoutes(app, {
      db: options.db,
      requireAuth,
    });

    registerCalendarRoutes(app, {
      db: options.db,
      requireAuth,
      tmdb,
    });

    registerNotificationsRoutes(app, {
      db: options.db,
      requireAuth,
    });

    registerEmailRoutes(app, {
      db: options.db,
      logger: options.logger,
      appUrl: options.appUrl,
      requireAuth,
      sessionCookieName: cookieName,
      sessionCookieSecure: options.sessionCookieSecure ?? false,
      sessionTtlSeconds: options.sessionTtlSeconds,
    });

    registerStatisticsRoutes(app, {
      db: options.db,
      requireAuth,
    });

    registerExportRoutes(app, {
      db: options.db,
      requireAuth,
    });

    registerCommunityRoutes(app, {
      db: options.db,
      requireAuth,
    });

    registerRealtimeRoutes(app, {
      requireAuth,
    });

    registerUpdatesRoutes(app, {
      db: options.db,
      currentVersion: options.version,
      logger: options.logger,
      requireAuth,
    });

    registerPluginsRoutes(app, {
      db: options.db,
      tmdb,
      requireAuth,
      resolveOptionalAuth: async (c) => {
        const raw = extractRawSessionToken(c, cookieName);
        if (!raw) return null;
        const resolved = await authService.authenticateToken(raw);
        if (!resolved) return null;
        return { userId: resolved.user.id, role: resolved.user.role };
      },
      dataDir: options.dataDir,
      appUrl: options.appUrl,
      githubOAuthClientId: options.githubOAuthClientId,
      githubOAuthClientSecret: options.githubOAuthClientSecret,
      sessionCookieName: cookieName,
      sessionCookieSecure: options.sessionCookieSecure,
      sessionTtlSeconds: options.sessionTtlSeconds,
    });
  }

  app.doc("/api/v1/openapi.json", {
    openapi: "3.1.0",
    info: {
      title: "Oryven API",
      version: options.version,
      description:
        "Self-hosted, multi-user media tracking platform API (v1.0.0-rc.1). Complete personal tracking, statistics, exports, local community, moderation, and out-of-process plugin host.",
    },
    servers: [{ url: "/" }],
  });

  return app;
}
