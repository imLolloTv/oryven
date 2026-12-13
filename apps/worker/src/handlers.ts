import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import type { Logger } from "@oryven/config";
import type { NotificationProvider } from "@oryven/shared";
import { deliverExternalNotification } from "./notifications.ts";
import type { ClaimedJob } from "./queue.ts";

export type JobHandler = (job: ClaimedJob, logger: Logger) => Promise<void>;

const DEFAULT_PLUGIN_TIMEOUT_MS = 30_000;
const MAX_PLUGIN_TIMEOUT_MS = 300_000;

export interface OutboxSubscriber {
  url: string;
  secret?: string;
}

function buildSanitizedPluginEnv(extraEnv?: Record<string, string>): NodeJS.ProcessEnv {
  // Strictly allowlist minimal runtime env vars; never pass DATABASE_URL or core secrets to plugin subprocesses.
  const allowed: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    NODE_ENV: process.env.NODE_ENV ?? "production",
    TZ: process.env.TZ ?? "UTC",
  };
  if (extraEnv) {
    for (const [key, value] of Object.entries(extraEnv)) {
      if (
        key.startsWith("ORYVEN_PLUGIN_") &&
        typeof value === "string" &&
        !key.includes("DATABASE")
      ) {
        allowed[key] = value;
      }
    }
  }
  return allowed;
}

/**
 * Executes a plugin job out-of-process using JSON-over-stdio IPC with strict timeout enforcement.
 */
export async function executePluginProcessIpc(params: {
  command: string;
  args?: string[];
  stdinPayload: Record<string, unknown>;
  timeoutMs?: number;
  env?: Record<string, string>;
}): Promise<{ stdout: string; parsed?: unknown }> {
  const timeoutMs = Math.min(
    MAX_PLUGIN_TIMEOUT_MS,
    Math.max(500, params.timeoutMs ?? DEFAULT_PLUGIN_TIMEOUT_MS),
  );

  return new Promise((resolve, reject) => {
    const child = spawn(params.command, params.args ?? [], {
      stdio: ["pipe", "pipe", "pipe"],
      env: buildSanitizedPluginEnv(params.env),
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);

    child.stdout.setEncoding("utf-8");
    child.stderr.setEncoding("utf-8");
    child.stdout.on("data", (chunk: string) => {
      if (stdout.length < 1_048_576) {
        stdout += chunk;
      }
    });
    child.stderr.on("data", (chunk: string) => {
      if (stderr.length < 262_144) {
        stderr += chunk;
      }
    });

    child.on("error", (err) => {
      clearTimeout(timer);
      reject(new Error(`Plugin process failed to start: ${err.message}`));
    });

    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (timedOut) {
        reject(new Error(`Plugin process timed out after ${timeoutMs}ms`));
        return;
      }
      if (code !== 0) {
        reject(
          new Error(
            `Plugin process exited with code ${code ?? "null"} (signal: ${signal ?? "none"}): ${stderr.trim() || "no stderr"}`,
          ),
        );
        return;
      }
      let parsed: unknown;
      const trimmed = stdout.trim();
      if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        try {
          parsed = JSON.parse(trimmed);
        } catch {
          parsed = undefined;
        }
      }
      resolve({ stdout: trimmed, parsed });
    });

    child.stdin.write(`${JSON.stringify(params.stdinPayload)}\n`);
    child.stdin.end();
  });
}

function assertHttpUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported webhook protocol "${parsed.protocol}"`);
  }
  return parsed;
}

export async function dispatchOutboxWebhook(params: {
  url: string;
  eventType: string;
  deliveryId: string;
  payload: unknown;
  secret?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const target = assertHttpUrl(params.url);
  const body = JSON.stringify({
    eventType: params.eventType,
    deliveryId: params.deliveryId,
    timestamp: new Date().toISOString(),
    data: params.payload,
  });

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Oryven-Event": params.eventType,
    "X-Oryven-Delivery": params.deliveryId,
  };
  if (params.secret) {
    const signature = createHmac("sha256", params.secret).update(body).digest("hex");
    headers["X-Oryven-Signature"] = `sha256=${signature}`;
  }

  const fetchFn = params.fetchImpl ?? fetch;
  const res = await fetchFn(target.toString(), {
    method: "POST",
    headers,
    body,
    signal: AbortSignal.timeout(params.timeoutMs ?? 10_000),
  });

  if (!res.ok) {
    throw new Error(`Outbox webhook delivery to ${target.host} failed with HTTP ${res.status}`);
  }
}

export interface DefaultHandlersOptions {
  fetchImpl?: typeof fetch;
}

export function createDefaultHandlers(
  options: DefaultHandlersOptions = {},
): Map<string, JobHandler> {
  const handlers = new Map<string, JobHandler>();

  handlers.set("system.heartbeat", async (job, logger) => {
    logger.debug("worker.heartbeat.executed", {
      jobId: job.id,
      idempotencyKey: job.idempotencyKey,
    });
  });

  handlers.set("outbox.dispatch", async (job, logger) => {
    const eventType =
      typeof job.payload?.eventType === "string" ? job.payload.eventType : "unknown";
    const subscribers: OutboxSubscriber[] = [];

    if (Array.isArray(job.payload?.subscribers)) {
      for (const entry of job.payload.subscribers) {
        if (
          entry &&
          typeof entry === "object" &&
          typeof (entry as { url?: unknown }).url === "string"
        ) {
          subscribers.push({
            url: (entry as { url: string }).url,
            secret:
              typeof (entry as { secret?: unknown }).secret === "string"
                ? (entry as { secret: string }).secret
                : undefined,
          });
        }
      }
    } else if (typeof job.payload?.targetUrl === "string") {
      subscribers.push({
        url: job.payload.targetUrl,
        secret: typeof job.payload?.secret === "string" ? job.payload.secret : undefined,
      });
    }

    for (const sub of subscribers) {
      await dispatchOutboxWebhook({
        url: sub.url,
        eventType,
        deliveryId: job.idempotencyKey ?? job.id,
        payload: job.payload?.data ?? job.payload ?? {},
        secret: sub.secret,
        fetchImpl: options.fetchImpl,
      });
    }

    logger.info("worker.outbox.dispatch", {
      jobId: job.id,
      idempotencyKey: job.idempotencyKey,
      eventType,
      deliveredCount: subscribers.length,
    });
  });

  handlers.set("plugin.job.execute", async (job, logger) => {
    const pluginId = typeof job.payload?.pluginId === "string" ? job.payload.pluginId : "unknown";
    const jobName = typeof job.payload?.jobName === "string" ? job.payload.jobName : "unknown";
    const timeoutMs =
      typeof job.payload?.timeoutMs === "number"
        ? job.payload.timeoutMs
        : DEFAULT_PLUGIN_TIMEOUT_MS;

    if (typeof job.payload?.command === "string" && job.payload.command.trim().length > 0) {
      const args = Array.isArray(job.payload.args)
        ? job.payload.args.filter((a): a is string => typeof a === "string")
        : [];
      const env =
        job.payload.env && typeof job.payload.env === "object"
          ? (job.payload.env as Record<string, string>)
          : undefined;

      const result = await executePluginProcessIpc({
        command: job.payload.command,
        args,
        timeoutMs,
        env,
        stdinPayload: {
          type: "plugin.job.execute",
          jobId: job.id,
          pluginId,
          jobName,
          data: job.payload.data ?? {},
        },
      });

      logger.info("worker.plugin.job.executed_ipc", {
        jobId: job.id,
        pluginId,
        jobName,
        hasJsonResult: result.parsed !== undefined,
      });
      return;
    }

    if (typeof job.payload?.endpointUrl === "string" && job.payload.endpointUrl.trim().length > 0) {
      const target = assertHttpUrl(job.payload.endpointUrl);
      const fetchFn = options.fetchImpl ?? fetch;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (typeof job.payload.scopedToken === "string" && job.payload.scopedToken.trim()) {
        headers.Authorization = `Bearer ${job.payload.scopedToken.trim()}`;
      }
      const res = await fetchFn(target.toString(), {
        method: "POST",
        headers,
        body: JSON.stringify({
          jobId: job.id,
          pluginId,
          jobName,
          data: job.payload.data ?? {},
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        throw new Error(`Plugin HTTP job "${jobName}" failed with HTTP ${res.status}`);
      }
      logger.info("worker.plugin.job.executed_http", {
        jobId: job.id,
        pluginId,
        jobName,
      });
      return;
    }

    logger.info("worker.plugin.job.execute", {
      jobId: job.id,
      pluginId,
      jobName,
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
