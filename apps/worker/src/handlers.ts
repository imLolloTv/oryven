import type { Logger } from "@oryven/config";
import type { NotificationProvider } from "@oryven/shared";
import { deliverExternalNotification } from "./notifications.ts";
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

  handlers.set("notification.deliver", async (job, logger) => {
    const provider = job.payload?.provider as NotificationProvider | undefined;
    const config =
      job.payload?.config && typeof job.payload.config === "object"
        ? (job.payload.config as Record<string, unknown>)
        : {};
    const title = typeof job.payload?.title === "string" ? job.payload.title : "Oryven Reminder";
    const message =
      typeof job.payload?.message === "string"
        ? job.payload.message
        : "You have a scheduled Oryven notification.";

    if (!provider) {
      throw new Error("notification.deliver job missing provider");
    }

    await deliverExternalNotification({ provider, config, title, message });
    logger.info("worker.notification.delivered", {
      jobId: job.id,
      provider,
      channelId: typeof job.payload?.channelId === "string" ? job.payload.channelId : null,
    });
  });

  return handlers;
}
