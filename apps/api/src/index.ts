import { createLogger, parseApiEnv } from "@oryven/config";
import { createDatabase } from "@oryven/database";
import { createApp } from "./app.ts";
import { ensureInstanceBootstrapState } from "./modules/auth/bootstrap.ts";
import { OpenIdClientProvider } from "./modules/auth/oidc.ts";
import { TmdbProviderAdapter } from "./modules/movies/tmdb.ts";

const env = parseApiEnv();
const logger = createLogger({
  service: "oryven-api",
  level: env.LOG_LEVEL,
});

const database = createDatabase(env.DATABASE_URL);
await ensureInstanceBootstrapState({
  db: database.db,
  dataDir: env.ORYVEN_DATA_DIR,
  configuredSetupToken: env.ORYVEN_SETUP_TOKEN,
  logger,
});

const oidcRedirectUri = env.OIDC_REDIRECT_URI ?? `${env.APP_URL}/api/v1/auth/callback`;

const oidcProvider = new OpenIdClientProvider({
  issuerUrl: env.OIDC_ISSUER_URL,
  clientId: env.OIDC_CLIENT_ID,
  clientSecret: env.OIDC_CLIENT_SECRET,
  redirectUri: oidcRedirectUri,
  scopes: env.OIDC_SCOPES,
});

const tmdbAdapter = new TmdbProviderAdapter({
  apiKey: env.TMDB_API_KEY,
  apiBaseUrl: env.TMDB_API_BASE_URL,
  imageBaseUrl: env.TMDB_IMAGE_BASE_URL,
  timeoutMs: env.TMDB_REQUEST_TIMEOUT_MS,
});

const app = createApp({
  version: env.APP_VERSION,
  appUrl: env.APP_URL,
  corsOrigin: env.CORS_ORIGIN,
  publicRegistrationEnabled: env.PUBLIC_REGISTRATION_ENABLED,
  telemetryEnabled: env.TELEMETRY_ENABLED,
  rateLimitMax: env.RATE_LIMIT_MAX,
  authRateLimitMax: env.AUTH_RATE_LIMIT_MAX,
  rateLimitWindowMs: env.RATE_LIMIT_WINDOW_MS,
  logger,
  checkDatabase: database.checkConnection,
  db: database.db,
  oidcProvider,
  oidcRedirectUri,
  tmdbAdapter,
  dataDir: env.ORYVEN_DATA_DIR,
  sessionCookieName: env.SESSION_COOKIE_NAME,
  sessionCookieSecure: env.SESSION_COOKIE_SECURE ?? env.NODE_ENV === "production",
  sessionTtlSeconds: env.SESSION_TTL_SECONDS,
});

const server = Bun.serve({
  hostname: env.API_HOST,
  port: env.API_PORT,
  fetch: app.fetch,
});

logger.info("api.started", {
  host: server.hostname,
  port: server.port,
  environment: env.NODE_ENV,
  version: env.APP_VERSION,
  oidcConfigured: oidcProvider.isConfigured,
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  logger.info("api.shutting_down", { signal });
  server.stop(true);
  await database.close();
  logger.info("api.stopped");
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
