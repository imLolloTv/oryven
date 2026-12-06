import { runMigrations } from "@oryven/database";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL environment variable is required to run migrations.");
  process.exit(1);
}

const migrationsDir = process.env.MIGRATIONS_DIR ?? "/app/drizzle";
await runMigrations(databaseUrl, {
  migrationsFolder: migrationsDir,
  appRoleName: process.env.POSTGRES_APP_USER ?? "oryven_app",
  appRolePassword: process.env.POSTGRES_APP_PASSWORD,
});
console.log(`Database migrations applied successfully from ${migrationsDir}.`);
