import { OpenAPIHono } from "@hono/zod-openapi";
import type { Logger } from "@oryven/config";
import type { ApiErrorResponse } from "@oryven/shared";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { createErrorHandler, handleNotFound } from "./middleware/error-handler.ts";
import { createRateLimitMiddleware } from "./middleware/rate-limit.ts";
import { createRequestLoggerMiddleware } from "./middleware/request-logger.ts";
import { registerHealthRoutes } from "./modules/health/routes.ts";
import type { AppEnv } from "./types.ts";

export interface CreateAppOptions {
  version: string;
  corsOrigin: string;
  publicRegistrationEnabled: boolean;
  telemetryEnabled: boolean;
  rateLimitMax: number;
  rateLimitWindowMs: number;
  logger: Logger;
  checkDatabase: () => Promise<{ ok: boolean; latencyMs: number; error?: string }>;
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
  app.use(
    "*",
    cors({
      origin: options.corsOrigin.split(",").map((origin) => origin.trim()),
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization", "X-Request-Id", "Idempotency-Key"],
      exposeHeaders: ["X-Request-Id", "X-RateLimit-Limit", "X-RateLimit-Remaining"],
    }),
  );
  app.use("*", createRequestLoggerMiddleware(options.logger));
  app.use(
    "*",
    createRateLimitMiddleware({
      maxRequests: options.rateLimitMax,
      windowMs: options.rateLimitWindowMs,
    }),
  );

  app.notFound(handleNotFound);
  app.onError(createErrorHandler(options.logger));

  registerHealthRoutes(app, {
    version: options.version,
    publicRegistrationEnabled: options.publicRegistrationEnabled,
    telemetryEnabled: options.telemetryEnabled,
    checkDatabase: options.checkDatabase,
  });

  app.doc("/api/v1/openapi.json", {
    openapi: "3.1.0",
    info: {
      title: "Oryven API",
      version: options.version,
      description:
        "Self-hosted, multi-user media tracking platform API. Milestone 0 exposes operational health, readiness, and system metadata.",
    },
    servers: [{ url: "/" }],
  });

  return app;
}
