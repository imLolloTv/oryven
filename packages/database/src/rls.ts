import { sql } from "drizzle-orm";
import type { OryvenDatabase } from "./client.ts";

export type OryvenTransaction = Parameters<Parameters<OryvenDatabase["transaction"]>[0]>[0];

/**
 * Runs a database transaction scoped to a specific authenticated user for PostgreSQL RLS.
 * Always resets at transaction end (`set_config(..., true)`).
 */
export async function withUserContext<T>(
  db: OryvenDatabase,
  userId: string,
  fn: (tx: OryvenTransaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.bypass_rls', 'off', true)`);
    await tx.execute(sql`SELECT set_config('app.current_user_id', ${userId}, true)`);
    return fn(tx);
  });
}

/**
 * Runs a system-level transaction (e.g. session token lookup or OIDC login)
 * that explicitly enables `app.bypass_rls` only for the duration of the transaction.
 */
export async function withSystemBypassRls<T>(
  db: OryvenDatabase,
  fn: (tx: OryvenTransaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.current_user_id', '', true)`);
    await tx.execute(sql`SELECT set_config('app.bypass_rls', 'on', true)`);
    return fn(tx);
  });
}
