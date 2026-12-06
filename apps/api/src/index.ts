import { createLogger, parseApiEnv } from "@oryven/config";
import { createDatabase } from "@oryven/database";
import { createApp } from "./app.ts";

const env = parseApiEnv();
const logger = createLogger({
  service: "oryven-api",
  level: env.LOG_LEVEL,
});

const database = createDatabase(env.DATABASE_URL);

const app = createApp({
  version: env.APP_VERSION,
  corsOrigin: env.CORS_ORIGIN,
  publicRegistrationEnabled: env.PUBLIC_REGISTRATION_ENABLED,
  telemetryEnabled: env.TELEMETRY_ENABLED,
  rateLimitMax: env.RATE_LIMIT_MAX,
  rateLimitWindowMs: env.RATE_LIMIT_WINDOW_MS,
  logger,
  checkDatabase: database.checkConnection,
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
