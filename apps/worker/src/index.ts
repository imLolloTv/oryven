import { createLogger, parseWorkerEnv } from "@oryven/config";
import { createDatabase } from "@oryven/database";
import { createDefaultHandlers } from "./handlers.ts";
import { PostgresJobRepository } from "./queue.ts";
import { dispatchDueMediaReminders } from "./reminders.ts";
import { OryvenWorker } from "./worker.ts";

const env = parseWorkerEnv();
const logger = createLogger({
  service: "oryven-worker",
  level: env.LOG_LEVEL,
});

const database = createDatabase(env.DATABASE_URL, { maxConnections: 5 });
const repository = new PostgresJobRepository(database.db);
const handlers = createDefaultHandlers();

const worker = new OryvenWorker({
  workerId: env.WORKER_ID,
  pollIntervalMs: env.WORKER_POLL_INTERVAL_MS,
  concurrency: env.WORKER_CONCURRENCY,
  repository,
  handlers,
  logger,
  onTick: async () => {
    await dispatchDueMediaReminders(database.db, logger);
  },
  onTickIntervalMs: 15_000,
});

worker.start();

const healthServer = Bun.serve({
  hostname: env.WORKER_HEALTH_HOST,
  port: env.WORKER_HEALTH_PORT,
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/health") {
      const dbCheck = await database.checkConnection();
      const status = worker.getStatus();
      return Response.json(
        {
          status: dbCheck.ok && status.running ? "ok" : "degraded",
          service: "oryven-worker",
          timestamp: new Date().toISOString(),
          worker: status,
          database: dbCheck,
        },
        { status: dbCheck.ok && status.running ? 200 : 503 },
      );
    }
    return Response.json({ error: "Not found" }, { status: 404 });
  },
});

logger.info("worker.health_server_started", {
  host: healthServer.hostname,
  port: healthServer.port,
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  logger.info("worker.shutting_down", { signal });
  await worker.stop(env.WORKER_SHUTDOWN_TIMEOUT_MS);
  healthServer.stop(true);
  await database.close();
  logger.info("worker.stopped");
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
