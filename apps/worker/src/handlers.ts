import type { Logger } from "@oryven/config";
import type { ClaimedJob } from "./queue.ts";

export type JobHandler = (job: ClaimedJob, logger: Logger) => Promise<void>;

export function createDefaultHandlers(): Map<string, JobHandler> {
  const handlers = new Map<string, JobHandler>();

  handlers.set("system.heartbeat", async (job, logger) => {
    logger.debug("worker.heartbeat.executed", {
      jobId: job.id,
      idempotencyKey: job.idempotencyKey,
    });
  });

  handlers.set("outbox.dispatch", async (job, logger) => {
    logger.info("worker.outbox.dispatch", {
      jobId: job.id,
      idempotencyKey: job.idempotencyKey,
      eventType: typeof job.payload?.eventType === "string" ? job.payload.eventType : "unknown",
    });
  });

  handlers.set("plugin.job.execute", async (job, logger) => {
    logger.info("worker.plugin.job.execute", {
      jobId: job.id,
      pluginId: typeof job.payload?.pluginId === "string" ? job.payload.pluginId : "unknown",
      jobName: typeof job.payload?.jobName === "string" ? job.payload.jobName : "unknown",
    });
  });

  return handlers;
}
