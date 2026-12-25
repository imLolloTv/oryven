import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { PLUGIN_SDK_VERSION } from "@oryven/plugin-sdk";
import {
  ACTIVE_MEDIA_TYPES,
  ALL_MEDIA_TYPES,
  API_VERSION,
  healthResponseSchema,
  readinessResponseSchema,
  systemInfoResponseSchema,
} from "@oryven/shared";
import type { AppEnv } from "../../types.ts";
import { BACKEND_MODULES } from "../registry.ts";

export interface HealthRouteDeps {
  version: string;
  publicRegistrationEnabled: boolean;
  legalControllerName: string | null;
  legalContactEmail: string | null;
  checkDatabase: () => Promise<{ ok: boolean; latencyMs: number; error?: string }>;
}

export function registerHealthRoutes(app: OpenAPIHono<AppEnv>, deps: HealthRouteDeps): void {
  const buildHealthPayload = () => ({
    status: "ok" as const,
    service: "oryven-api",
    version: deps.version,
    timestamp: new Date().toISOString(),
  });

  app.get("/health", async (c) => {
    const dbCheck = await deps.checkDatabase();
    if (!dbCheck.ok) {
      return c.json(
        {
          status: "degraded" as const,
          service: "oryven-api",
          version: deps.version,
          timestamp: new Date().toISOString(),
          checks: {
            database: {
              status: "down" as const,
              latencyMs: dbCheck.latencyMs,
              ...(dbCheck.error ? { error: dbCheck.error } : {}),
            },
          },
        },
        503,
      );
    }
    return c.json(buildHealthPayload(), 200);
  });

  const readyRoute = createRoute({
    method: "get",
    path: "/ready",
    tags: ["Operations"],
    summary: "Readiness probe including PostgreSQL connectivity",
    responses: {
      200: {
        description: "Service and database are ready",
        content: { "application/json": { schema: readinessResponseSchema } },
      },
      503: {
        description: "Database dependency is unavailable",
        content: { "application/json": { schema: readinessResponseSchema } },
      },
    },
  });

  app.openapi(readyRoute, async (c) => {
    const dbCheck = await deps.checkDatabase();
    const payload = {
      status: dbCheck.ok ? ("ready" as const) : ("not_ready" as const),
      service: "oryven-api",
      version: deps.version,
      timestamp: new Date().toISOString(),
      checks: {
        database: {
          status: dbCheck.ok ? ("up" as const) : ("down" as const),
          latencyMs: dbCheck.latencyMs,
          ...(dbCheck.error ? { error: dbCheck.error } : {}),
        },
      },
    };
    return c.json(payload, dbCheck.ok ? 200 : 503);
  });

  const v1HealthRoute = createRoute({
    method: "get",
    path: "/api/v1/health",
    tags: ["Operations"],
    summary: "API v1 liveness check",
    responses: {
      200: {
        description: "API is alive",
        content: { "application/json": { schema: healthResponseSchema } },
      },
    },
  });

  app.openapi(v1HealthRoute, (c) => c.json(buildHealthPayload(), 200));

  const systemInfoRoute = createRoute({
    method: "get",
    path: "/api/v1/system",
    tags: ["System"],
    summary: "Public system capabilities and milestone status",
    responses: {
      200: {
        description: "System metadata and active modules",
        content: { "application/json": { schema: systemInfoResponseSchema } },
      },
    },
  });

  app.openapi(systemInfoRoute, (c) => {
    const plannedMediaTypes = ALL_MEDIA_TYPES.filter(
      (item) => !(ACTIVE_MEDIA_TYPES as readonly string[]).includes(item),
    );
    return c.json(
      {
        name: "Oryven" as const,
        tagline: "Your media, your universe." as const,
        version: deps.version,
        apiVersion: API_VERSION,
        milestone: "v1.0.0-rc.1 — Release Candidate",
        publicRegistrationEnabled: deps.publicRegistrationEnabled,
        legalControllerName: deps.legalControllerName,
        legalContactEmail: deps.legalContactEmail,
        pluginSdkVersion: PLUGIN_SDK_VERSION,
        activeMediaTypes: [...ACTIVE_MEDIA_TYPES],
        plannedMediaTypes,
        modules: [...BACKEND_MODULES],
      },
      200,
    );
  });
}
