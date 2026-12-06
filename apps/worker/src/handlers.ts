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

  return handlers;
}
