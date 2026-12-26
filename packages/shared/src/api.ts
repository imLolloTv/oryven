import { z } from "zod";

export const API_VERSION = "v1" as const;
export const API_PREFIX = "/api/v1" as const;

export const errorCodeSchema = z.enum([
  "VALIDATION_ERROR",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "GONE",
  "RATE_LIMITED",
  "UPSTREAM_ERROR",
  "BAD_GATEWAY",
  "INTERNAL_ERROR",
  "SERVICE_UNAVAILABLE",
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const apiErrorParamsSchema = z.record(z.string(), z.union([z.string(), z.number()]));
export type ApiErrorParams = z.infer<typeof apiErrorParamsSchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    messageCode: z.string().optional(),
    params: apiErrorParamsSchema.optional(),
    requestId: z.string().optional(),
    details: z.unknown().optional(),
  }),
});
export type ApiErrorResponse = z.infer<typeof apiErrorSchema>;

export const paginationMetaSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(100),
  totalItems: z.number().int().min(0),
  totalPages: z.number().int().min(0),
});
export type PaginationMeta = z.infer<typeof paginationMetaSchema>;

export const healthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  service: z.string(),
  version: z.string(),
  timestamp: z.string(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const readinessResponseSchema = z.object({
  status: z.enum(["ready", "not_ready"]),
  service: z.string(),
  version: z.string(),
  timestamp: z.string(),
  checks: z.object({
    database: z.object({
      status: z.enum(["up", "down"]),
      latencyMs: z.number().nonnegative().optional(),
      error: z.string().optional(),
    }),
  }),
});
export type ReadinessResponse = z.infer<typeof readinessResponseSchema>;

export const moduleStatusSchema = z.object({
  name: z.string(),
  status: z.enum(["implemented", "planned"]),
  milestone: z.string(),
  description: z.string(),
});
export type ModuleStatus = z.infer<typeof moduleStatusSchema>;

export const systemInfoResponseSchema = z.object({
  name: z.literal("Oryven"),
  tagline: z.literal("Your media, your universe."),
  version: z.string(),
  apiVersion: z.literal(API_VERSION),
  milestone: z.string(),
  publicRegistrationEnabled: z.boolean(),
  legalControllerName: z.string().nullable().optional().default(null),
  legalContactEmail: z.string().email().nullable().optional().default(null),
  pluginSdkVersion: z.string(),
  activeMediaTypes: z.array(z.string()),
  plannedMediaTypes: z.array(z.string()),
  modules: z.array(moduleStatusSchema),
});
export type SystemInfoResponse = z.infer<typeof systemInfoResponseSchema>;
