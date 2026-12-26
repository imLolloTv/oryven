import type { Logger } from "@oryven/config";
import type { JobHandler } from "./handlers.ts";
import type { ClaimedJob, JobRepository } from "./queue.ts";

export interface OryvenWorkerOptions {
  workerId: string;
  pollIntervalMs: number;
  concurrency: number;
  repository: JobRepository;
  handlers: Map<string, JobHandler>;
  logger: Logger;
  baseBackoffMs?: number;
  /** Optional periodic maintenance hook (e.g. dispatching due media reminders) */
  onTick?: () => Promise<void>;
  /** Minimum interval between `onTick` invocations (default 15_000ms) */
  onTickIntervalMs?: number;
}

export interface WorkerStatus {
  workerId: string;
  running: boolean;
  inFlight: number;
  processedCount: number;
  failedCount: number;
}

/**
 * PostgreSQL-backed background worker with bounded concurrency, exponential retry backoff,
 * and graceful shutdown waiting for in-flight jobs.
 */
export class OryvenWorker {
  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly inFlightJobs = new Set<Promise<void>>();
  private processedCount = 0;
  private failedCount = 0;
  private lastOnTickAt = 0;

  constructor(private readonly options: OryvenWorkerOptions) {}

  start(): void {
    if (this.running) {
      return;
    }
    this.running = true;
    this.options.logger.info("worker.started", {
      workerId: this.options.workerId,
      concurrency: this.options.concurrency,
      pollIntervalMs: this.options.pollIntervalMs,
    });
    this.scheduleNextTick(0);
  }

  async stop(timeoutMs = 15_000): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    if (this.inFlightJobs.size === 0) {
      return;
    }

    await Promise.race([
      Promise.allSettled([...this.inFlightJobs]),
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  }

  getStatus(): WorkerStatus {
    return {
      workerId: this.options.workerId,
      running: this.running,
      inFlight: this.inFlightJobs.size,
      processedCount: this.processedCount,
      failedCount: this.failedCount,
    };
  }

  async pollOnce(): Promise<boolean> {
    let claimedAny = false;
    while (this.inFlightJobs.size < this.options.concurrency) {
      const job = await this.options.repository.claimNext(this.options.workerId);
      if (!job) {
        break;
      }
      claimedAny = true;
      const task = this.executeJob(job).finally(() => {
        this.inFlightJobs.delete(task);
      });
      this.inFlightJobs.add(task);
    }

    if (this.inFlightJobs.size > 0) {
      await Promise.allSettled([...this.inFlightJobs]);
    }
    return claimedAny;
  }

  private scheduleNextTick(delayMs: number): void {
    if (!this.running) {
      return;
    }
    this.timer = setTimeout(() => {
      void this.tick();
    }, delayMs);
  }

  private async tick(): Promise<void> {
    if (!this.running) {
      return;
    }
    try {
      if (this.options.onTick) {
        const now = Date.now();
        const minInterval = this.options.onTickIntervalMs ?? 15_000;
        if (now - this.lastOnTickAt >= minInterval) {
          this.lastOnTickAt = now;
          try {
            await this.options.onTick();
          } catch (hookError) {
            this.options.logger.error("worker.on_tick_error", { error: hookError });
          }
        }
      }

      while (this.running && this.inFlightJobs.size < this.options.concurrency) {
        const job = await this.options.repository.claimNext(this.options.workerId);
        if (!job) {
          break;
        }
        const task = this.executeJob(job).finally(() => {
          this.inFlightJobs.delete(task);
        });
        this.inFlightJobs.add(task);
      }
    } catch (error) {
      this.options.logger.error("worker.poll_error", { error });
    } finally {
      this.scheduleNextTick(this.options.pollIntervalMs);
    }
  }

  private async executeJob(job: ClaimedJob): Promise<void> {
    const jobLogger = this.options.logger.child({
      jobId: job.id,
      jobType: job.type,
      attempt: job.attempts,
    });

    const handler = this.options.handlers.get(job.type);
    if (!handler) {
      const message = `No handler registered for job type "${job.type}"`;
      jobLogger.error("worker.job.missing_handler", { message });
      this.failedCount += 1;
      await this.options.repository.markFailed(job.id, message, null);
      return;
    }

    try {
      await handler(job, jobLogger);
      await this.options.repository.markCompleted(job.id);
      this.processedCount += 1;
      jobLogger.info("worker.job.completed");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const canRetry = job.attempts < job.maxAttempts;
      const baseMs = this.options.baseBackoffMs ?? 5000;
      const retryAt = canRetry
        ? new Date(Date.now() + baseMs * 2 ** Math.max(0, job.attempts - 1))
        : null;

      this.failedCount += 1;
      await this.options.repository.markFailed(job.id, message, retryAt);
      jobLogger.warn("worker.job.failed", {
        canRetry,
        retryAt: retryAt?.toISOString() ?? null,
        error,
      });
    }
  }
}
