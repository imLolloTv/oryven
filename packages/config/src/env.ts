import { z } from "zod";

const booleanStringSchema = z
  .union([z.boolean(), z.enum(["true", "false", "1", "0", "yes", "no"])])
  .transform((value) => {
    if (typeof value === "boolean") {
      return value;
    }
    return value === "true" || value === "1" || value === "yes";
  });

const postgresUrlSchema = z
  .string()
  .min(1, "DATABASE_URL is required")
  .refine(
    (value) => value.startsWith("postgres://") || value.startsWith("postgresql://"),
    "DATABASE_URL must start with postgres:// or postgresql://",
  );

const optionalNonEmptyStringSchema = z
  .string()
  .optional()
  .transform((value) => {
    const trimmed = value?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  });

const optionalUrlSchema = z
  .union([z.literal(""), z.string().url()])
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined));

export const logLevelSchema = z.enum(["debug", "info", "warn", "error"]);
export type LogLevel = z.infer<typeof logLevelSchema>;

export const nodeEnvSchema = z.enum(["development", "test", "production"]);
export type NodeEnv = z.infer<typeof nodeEnvSchema>;

export const baseEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema.default("development"),
  LOG_LEVEL: logLevelSchema.default("info"),
});

export const apiEnvSchema = baseEnvSchema.extend({
  API_HOST: z.string().min(1).default("0.0.0.0"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: postgresUrlSchema,
  CORS_ORIGIN: z.string().min(1).default("http://localhost:5173"),
  APP_URL: z.string().url().default("http://localhost:8080"),
  LEGAL_CONTROLLER_NAME: optionalNonEmptyStringSchema,
  LEGAL_CONTACT_EMAIL: z
    .union([z.literal(""), z.string().trim().email()])
    .optional()
    .transform((value) => (value ? value : undefined)),
  APP_VERSION: z.string().min(1).default("1.1.0"),
  PUBLIC_REGISTRATION_ENABLED: booleanStringSchema.prefault("false"),
  OIDC_ISSUER_URL: optionalUrlSchema,
  OIDC_CLIENT_ID: optionalNonEmptyStringSchema,
  OIDC_CLIENT_SECRET: optionalNonEmptyStringSchema,
  OIDC_REDIRECT_URI: optionalUrlSchema,
  OIDC_SCOPES: z.string().min(1).default("openid profile email"),
  ORYVEN_SETUP_TOKEN: optionalNonEmptyStringSchema.refine(
    (value) => value === undefined || value.length >= 24,
    "ORYVEN_SETUP_TOKEN must be at least 24 characters long when provided",
  ),
  ORYVEN_DATA_DIR: z.string().min(1).default("./storage"),
  SESSION_COOKIE_NAME: z.string().min(1).default("oryven_session"),
  SESSION_TTL_SECONDS: z.coerce.number().int().min(300).max(2_592_000).default(604_800),
  SESSION_COOKIE_SECURE: z
    .union([z.literal(""), booleanStringSchema])
    .optional()
    .transform((value) => (typeof value === "boolean" ? value : undefined)),
  TMDB_API_KEY: optionalNonEmptyStringSchema,
  TMDB_API_BASE_URL: z.string().url().default("https://api.themoviedb.org/3"),
  TMDB_IMAGE_BASE_URL: z.string().url().default("https://image.tmdb.org/t/p"),
  TMDB_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30_000).default(8000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(20),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(300),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
  GITHUB_OAUTH_CLIENT_ID: optionalNonEmptyStringSchema,
  GITHUB_OAUTH_CLIENT_SECRET: optionalNonEmptyStringSchema,
  PLUGIN_UPDATE_CHECK_INTERVAL_MINUTES: z.coerce.number().int().min(0).max(10_080).default(360),
});

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export const workerEnvSchema = baseEnvSchema.extend({
  DATABASE_URL: postgresUrlSchema,
  WORKER_ID: z.string().min(1).default("oryven-worker-1"),
  WORKER_POLL_INTERVAL_MS: z.coerce.number().int().min(100).default(2000),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(2),
  WORKER_HEALTH_HOST: z.string().min(1).default("0.0.0.0"),
  WORKER_HEALTH_PORT: z.coerce.number().int().min(1).max(65535).default(3002),
  WORKER_SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).default(15_000),
});

export type WorkerEnv = z.infer<typeof workerEnvSchema>;

/**
 * Formats Zod validation failures into a concise, secret-free diagnostic string.
 */
export function formatEnvError(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const key = issue.path.join(".") || "ENV";
      return `- ${key}: ${issue.message}`;
    })
    .join("\n");
}

/**
 * Parses and validates environment variables required by `@oryven/api`.
 */
export function parseApiEnv(rawEnv: Record<string, string | undefined> = process.env): ApiEnv {
  const result = apiEnvSchema.safeParse(rawEnv);
  if (!result.success) {
    throw new Error(`Invalid API environment configuration:\n${formatEnvError(result.error)}`);
  }
  return result.data;
}

/**
 * Parses and validates environment variables required by `@oryven/worker`.
 */
export function parseWorkerEnv(
  rawEnv: Record<string, string | undefined> = process.env,
): WorkerEnv {
  const result = workerEnvSchema.safeParse(rawEnv);
  if (!result.success) {
    throw new Error(`Invalid Worker environment configuration:\n${formatEnvError(result.error)}`);
  }
  return result.data;
}
