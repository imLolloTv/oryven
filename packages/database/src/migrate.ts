import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

/**
 * Applies versioned Drizzle SQL migrations against the target PostgreSQL instance.
 */
export async function runMigrations(
  databaseUrl: string,
  migrationsFolder = process.env.MIGRATIONS_DIR ?? resolve(import.meta.dir, "../drizzle"),
): Promise<void> {
  const sql = postgres(databaseUrl, { max: 1, onnotice: () => {} });
  try {
    const db = drizzle(sql);
    await migrate(db, { migrationsFolder });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

if (import.meta.main) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL environment variable is required to run migrations.");
    process.exit(1);
  }
  await runMigrations(databaseUrl);
  console.log("Database migrations applied successfully.");
}
