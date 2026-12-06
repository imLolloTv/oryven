import { type JobQueueRow, type OryvenDatabase, jobQueue } from "@oryven/database";
import { and, eq, lte, sql } from "drizzle-orm";

export interface ClaimedJob {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  attempts: number;
  maxAttempts: number;
  idempotencyKey: string | null;
}

export interface JobRepository {
  claimNext(workerId: string): Promise<ClaimedJob | null>;
  markCompleted(jobId: string): Promise<void>;
  markFailed(jobId: string, errorMessage: string, retryAt: Date | null): Promise<void>;
}

/**
 * PostgreSQL-backed job repository using `FOR UPDATE SKIP LOCKED` for safe multi-worker claiming.
 */
export class PostgresJobRepository implements JobRepository {
  constructor(private readonly db: OryvenDatabase) {}

  async claimNext(workerId: string): Promise<ClaimedJob | null> {
    const result = await this.db.execute(sql`
      WITH next_job AS (
        SELECT id
        FROM job_queue
        WHERE status = 'pending'
          AND run_at <= NOW()
        ORDER BY priority DESC, run_at ASC, created_at ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      UPDATE job_queue
      SET
        status = 'running',
        attempts = job_queue.attempts + 1,
        locked_at = NOW(),
        locked_by = ${workerId},
        updated_at = NOW()
      FROM next_job
      WHERE job_queue.id = next_job.id
      RETURNING
        job_queue.id,
        job_queue.type,
        job_queue.payload,
        job_queue.attempts,
        job_queue.max_attempts AS "maxAttempts",
        job_queue.idempotency_key AS "idempotencyKey";
    `);

    const row = (result as unknown as Array<Record<string, unknown>>)[0];
    if (!row) {
      return null;
    }

    return {
      id: String(row.id),
      type: String(row.type),
      payload: (row.payload as Record<string, unknown>) ?? {},
      attempts: Number(row.attempts),
      maxAttempts: Number(row.maxAttempts),
      idempotencyKey: row.idempotencyKey ? String(row.idempotencyKey) : null,
    };
  }

  async markCompleted(jobId: string): Promise<void> {
    await this.db
      .update(jobQueue)
      .set({
        status: "completed",
        completedAt: new Date(),
        lockedAt: null,
        lockedBy: null,
        updatedAt: new Date(),
      })
      .where(and(eq(jobQueue.id, jobId), eq(jobQueue.status, "running")));
  }

  async markFailed(jobId: string, errorMessage: string, retryAt: Date | null): Promise<void> {
    const nextStatus: JobQueueRow["status"] = retryAt ? "pending" : "failed";
    await this.db
      .update(jobQueue)
      .set({
        status: nextStatus,
        runAt: retryAt ?? new Date(),
        lastError: errorMessage,
        lockedAt: null,
        lockedBy: null,
        updatedAt: new Date(),
      })
      .where(eq(jobQueue.id, jobId));
  }

  async countPending(): Promise<number> {
    const rows = await this.db
      .select({ id: jobQueue.id })
      .from(jobQueue)
      .where(and(eq(jobQueue.status, "pending"), lte(jobQueue.runAt, new Date())));
    return rows.length;
  }
}
