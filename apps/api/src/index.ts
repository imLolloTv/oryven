import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createLogger, parseApiEnv } from "@oryven/config";
import { createDatabase, instanceState } from "@oryven/database";
import { eq } from "drizzle-orm";
import { createApp } from "./app.ts";
import { recordAuditLog } from "./modules/audit/service.ts";
import { ensureInstanceBootstrapState } from "./modules/auth/bootstrap.ts";
import { OpenIdClientProvider } from "./modules/auth/oidc.ts";
import { AuthService } from "./modules/auth/service.ts";
import { TmdbProviderAdapter } from "./modules/movies/tmdb.ts";
import { checkAllGitHubPluginUpdates } from "./modules/plugins/updater.ts";
import { realtimeHub } from "./modules/realtime/hub.ts";
import {
  authenticateRealtimeUpgrade,
  type RealtimeWsData,
  realtimeWebSocketHandlers,
} from "./modules/realtime/routes.ts";
import {
  buildAnonymousTelemetryPayload,
  dispatchTelemetryIfEnabled,
} from "./modules/telemetry/service.ts";
import { checkForCoreUpdate } from "./modules/updates/service.ts";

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
  githubOAuthClientId: env.GITHUB_OAUTH_CLIENT_ID,
  githubOAuthClientSecret: env.GITHUB_OAUTH_CLIENT_SECRET,
});

const realtimeAuthService = new AuthService({
  db: database.db,
  oidcProvider,
  publicRegistrationEnabled: env.PUBLIC_REGISTRATION_ENABLED,
  sessionTtlSeconds: env.SESSION_TTL_SECONDS,
  dataDir: env.ORYVEN_DATA_DIR,
});

const server = Bun.serve<RealtimeWsData>({
  hostname: env.API_HOST,
  port: env.API_PORT,
  async fetch(req, srv) {
    const url = new URL(req.url);
    if (
      url.pathname === "/api/v1/realtime/ws" &&
      req.headers.get("upgrade")?.toLowerCase() === "websocket"
    ) {
      const wsData = await authenticateRealtimeUpgrade(
        req,
        realtimeAuthService,
        env.SESSION_COOKIE_NAME,
      );
      if (!wsData) {
        return new Response("Unauthorized", { status: 401 });
      }
      if (srv.upgrade(req, { data: wsData })) {
        return undefined;
      }
      return new Response("WebSocket upgrade failed", { status: 400 });
    }
    return app.fetch(req);
  },
  websocket: realtimeWebSocketHandlers,
});

const realtimeHeartbeatTimer = setInterval(() => {
  if (realtimeHub.getStats().connectedClients > 0) {
    realtimeHub.publish({
      type: "system.ping",
      userId: null,
      payload: { ts: Date.now() },
    });
  }
}, 25_000);
realtimeHeartbeatTimer.unref?.();

logger.info("api.started", {
  host: server.hostname,
  port: server.port,
  environment: env.NODE_ENV,
  version: env.APP_VERSION,
  oidcConfigured: oidcProvider.isConfigured,
});

void recordAuditLog(database.db, {
  logType: "system",
  category: "system",
  action: "system.startup",
  severity: "info",
  message: `Oryven API started (v${env.APP_VERSION}, env=${env.NODE_ENV})`,
  metadata: {
    version: env.APP_VERSION,
    environment: env.NODE_ENV,
    oidcConfigured: oidcProvider.isConfigured,
  },
});

function getOrCreateAnonymousInstanceId(dataDir: string): string {
  const idPath = join(dataDir, "telemetry-instance-id");
  try {
    if (existsSync(idPath)) {
      const existing = readFileSync(idPath, "utf8").trim();
      if (existing.length >= 32) return existing;
    }
    mkdirSync(dataDir, { recursive: true });
    const fresh = randomUUID();
    writeFileSync(idPath, fresh, "utf8");
    return fresh;
  } catch {
    return randomUUID();
  }
}

async function emitTelemetryHeartbeat(): Promise<void> {
  if (!env.TELEMETRY_ENABLED) return;
  try {
    const [stateRow] = await database.db
      .select({ telemetryEnabled: instanceState.telemetryEnabled })
      .from(instanceState)
      .where(eq(instanceState.id, 1))
      .limit(1);
    if (stateRow && !stateRow.telemetryEnabled) return;

    const payload = buildAnonymousTelemetryPayload({
      instanceId: getOrCreateAnonymousInstanceId(env.ORYVEN_DATA_DIR),
      appVersion: env.APP_VERSION,
      activeMediaTypes: ["movie", "tv_show", "anime"],
    });
    await dispatchTelemetryIfEnabled(payload, {
      enabled: true,
      endpointOverride: env.TELEMETRY_ENDPOINT,
    });
  } catch {
    // Strictly fail-silent
  }
}

const telemetryTimer = setInterval(
  () => {
    void emitTelemetryHeartbeat();
  },
  24 * 60 * 60 * 1000,
);
telemetryTimer.unref?.();
void emitTelemetryHeartbeat();

const fallbackUpdateHours =
  env.PLUGIN_UPDATE_CHECK_INTERVAL_MINUTES > 0
    ? Math.max(1, Math.round(env.PLUGIN_UPDATE_CHECK_INTERVAL_MINUTES / 60))
    : 0;

async function runPeriodicPluginUpdateCheck(): Promise<void> {
  try {
    await checkAllGitHubPluginUpdates(database.db, {
      logger,
      onlyIfDue: true,
      fallbackIntervalHours: fallbackUpdateHours,
      envClientId: env.GITHUB_OAUTH_CLIENT_ID,
      envClientSecret: env.GITHUB_OAUTH_CLIENT_SECRET,
    });
  } catch {
    // Strictly fail-silent so network/GitHub outages never affect API availability
  }
  try {
    await checkForCoreUpdate({
      db: database.db,
      currentVersion: env.APP_VERSION,
      onlyIfDue: true,
      logger,
    });
  } catch {
    // Strictly fail-silent
  }
}

const pluginUpdatePollTimer = setInterval(
  () => {
    void runPeriodicPluginUpdateCheck();
  },
  30 * 60 * 1000,
);
pluginUpdatePollTimer.unref?.();
const pluginUpdateStartupTimer = setTimeout(() => {
  void runPeriodicPluginUpdateCheck();
}, 60 * 1000);
pluginUpdateStartupTimer.unref?.();

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  clearInterval(telemetryTimer);
  clearInterval(pluginUpdatePollTimer);
  clearTimeout(pluginUpdateStartupTimer);
  clearInterval(realtimeHeartbeatTimer);
  logger.info("api.shutting_down", { signal });
  server.stop(true);
  await database.close();
  logger.info("api.stopped");
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
