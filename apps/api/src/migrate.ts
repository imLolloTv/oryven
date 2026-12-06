import { runMigrations } from "@oryven/database";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL environment variable is required to run migrations.");
  process.exit(1);
}

const migrationsDir = process.env.MIGRATIONS_DIR ?? "/app/drizzle";
await runMigrations(databaseUrl, migrationsDir);
console.log(`Database migrations applied successfully from ${migrationsDir}.`);
