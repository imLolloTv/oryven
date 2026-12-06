import { createLogger } from "@oryven/config";
import { describe, expect, it } from "vitest";
import type { JobHandler } from "../handlers.ts";
import type { ClaimedJob, JobRepository } from "../queue.ts";
import { OryvenWorker } from "../worker.ts";

interface InMemoryJobRecord extends ClaimedJob {
  status: "pending" | "running" | "completed" | "failed";
  lastError?: string;
  retryAt?: Date | null;
}

class InMemoryJobRepository implements JobRepository {
  constructor(public readonly jobs: InMemoryJobRecord[]) {}

  async claimNext(): Promise<ClaimedJob | null> {
    const next = this.jobs.find((job) => job.status === "pending");
    if (!next) {
      return null;
    }
    next.status = "running";
    next.attempts += 1;
    return {
      id: next.id,
      type: next.type,
      payload: next.payload,
      attempts: next.attempts,
      maxAttempts: next.maxAttempts,
      idempotencyKey: next.idempotencyKey,
    };
  }

  async markCompleted(jobId: string): Promise<void> {
    const job = this.jobs.find((item) => item.id === jobId);
    if (job) {
      job.status = "completed";
    }
  }

  async markFailed(jobId: string, errorMessage: string, retryAt: Date | null): Promise<void> {
    const job = this.jobs.find((item) => item.id === jobId);
    if (job) {
      job.status = retryAt ? "pending" : "failed";
      job.lastError = errorMessage;
      job.retryAt = retryAt;
    }
  }
}

describe("OryvenWorker", () => {
  const silentLogger = createLogger({
    service: "worker-test",
    level: "error",
    sink: () => {},
  });

  it("executes registered handlers and marks jobs completed", async () => {
    const repo = new InMemoryJobRepository([
      {
        id: "job-1",
        type: "system.heartbeat",
        payload: {},
        attempts: 0,
        maxAttempts: 3,
        idempotencyKey: "hb-1",
        status: "pending",
      },
    ]);

    const executed: string[] = [];
    const handlers = new Map<string, JobHandler>([
      [
        "system.heartbeat",
        async (job) => {
          executed.push(job.id);
        },
      ],
    ]);

    const worker = new OryvenWorker({
      workerId: "w-1",
      pollIntervalMs: 1000,
      concurrency: 2,
      repository: repo,
      handlers,
      logger: silentLogger,
    });

    await worker.pollOnce();
    expect(executed).toEqual(["job-1"]);
    expect(repo.jobs[0]?.status).toBe("completed");
    expect(worker.getStatus().processedCount).toBe(1);
  });

  it("schedules retries with backoff until maxAttempts is reached", async () => {
    const repo = new InMemoryJobRepository([
      {
        id: "job-retry",
        type: "sync.test",
        payload: {},
        attempts: 0,
        maxAttempts: 2,
        idempotencyKey: null,
        status: "pending",
      },
    ]);

    const handlers = new Map<string, JobHandler>([
      [
        "sync.test",
        async () => {
          throw new Error("upstream timeout");
        },
      ],
    ]);

    const worker = new OryvenWorker({
      workerId: "w-1",
      pollIntervalMs: 1000,
      concurrency: 1,
      repository: repo,
      handlers,
      logger: silentLogger,
      baseBackoffMs: 1000,
    });

    await worker.pollOnce();
    expect(repo.jobs[0]?.status).toBe("pending");
    expect(repo.jobs[0]?.retryAt).toBeInstanceOf(Date);

    await worker.pollOnce();
    expect(repo.jobs[0]?.status).toBe("failed");
    expect(repo.jobs[0]?.lastError).toBe("upstream timeout");
    expect(repo.jobs[0]?.retryAt).toBeNull();
  });

  it("fails immediately when a job type has no registered handler", async () => {
    const repo = new InMemoryJobRepository([
      {
        id: "job-unknown",
        type: "unknown.job",
        payload: {},
        attempts: 0,
        maxAttempts: 3,
        idempotencyKey: null,
        status: "pending",
      },
    ]);

    const worker = new OryvenWorker({
      workerId: "w-1",
      pollIntervalMs: 1000,
      concurrency: 1,
      repository: repo,
      handlers: new Map(),
      logger: silentLogger,
    });

    await worker.pollOnce();
    expect(repo.jobs[0]?.status).toBe("failed");
    expect(repo.jobs[0]?.lastError).toMatch(/No handler registered/);
  });
});
