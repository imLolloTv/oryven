import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

export interface RunMigrationsOptions {
  migrationsFolder?: string;
  appRoleName?: string;
  appRolePassword?: string;
}

const VALID_PG_IDENTIFIER = /^[a-z_][a-z0-9_]{0,62}$/;

/**
 * Applies versioned Drizzle SQL migrations against the target PostgreSQL instance
 * and optionally configures the non-superuser runtime application role (`oryven_app`).
 */
export async function runMigrations(
  databaseUrl: string,
  migrationsFolderOrOptions?: string | RunMigrationsOptions,
): Promise<void> {
  const options: RunMigrationsOptions =
    typeof migrationsFolderOrOptions === "string"
      ? { migrationsFolder: migrationsFolderOrOptions }
      : (migrationsFolderOrOptions ?? {});

  const migrationsFolder =
    options.migrationsFolder ??
    process.env.MIGRATIONS_DIR ??
    fileURLToPath(new URL("../drizzle", import.meta.url));

  const appRoleName = options.appRoleName ?? process.env.POSTGRES_APP_USER ?? "oryven_app";
  const appRolePassword = options.appRolePassword ?? process.env.POSTGRES_APP_PASSWORD;

  const sql = postgres(databaseUrl, { max: 1, onnotice: () => {} });
  try {
    // PostgreSQL forbids using a newly added enum value in the same transaction that added it
    // (SQLSTATE 55P04). Because drizzle-orm's migrate() runs all pending SQL files inside one
    // transaction, pre-commit 'OWNER' on existing databases before running 0020/0021.
    const existingRoleEnum = await sql<{ exists: boolean }[]>`
      SELECT EXISTS (
        SELECT 1
        FROM pg_type t
        JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = 'public' AND t.typname = 'user_role'
      ) AS exists
    `;
    if (existingRoleEnum[0]?.exists) {
      await sql.unsafe(
        `ALTER TYPE "public"."user_role" ADD VALUE IF NOT EXISTS 'OWNER' BEFORE 'ADMIN'`,
      );
    }

    const db = drizzle(sql);
    await migrate(db, { migrationsFolder });

    if (appRolePassword && appRolePassword.length > 0) {
      if (!VALID_PG_IDENTIFIER.test(appRoleName)) {
        throw new Error(`Invalid PostgreSQL role identifier: "${appRoleName}"`);
      }

      const escapedPassword = `'${appRolePassword.replaceAll("'", "''")}'`;
      await sql.unsafe(`
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${appRoleName}') THEN
            CREATE ROLE "${appRoleName}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD ${escapedPassword};
          ELSE
            ALTER ROLE "${appRoleName}" WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD ${escapedPassword};
          END IF;
        END
        $$;
      `);
      await sql.unsafe(`GRANT USAGE ON SCHEMA public TO "${appRoleName}"`);
      await sql.unsafe(`REVOKE CREATE ON SCHEMA public FROM "${appRoleName}"`);
      await sql.unsafe(
        `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "${appRoleName}"`,
      );
      await sql.unsafe(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "${appRoleName}"`);
    }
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
