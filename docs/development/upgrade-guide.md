# Oryven Upgrade Guide (`v0.1.x` → `v1.0.0-rc.1`)

This guide explains how to upgrade an existing self-hosted Oryven Docker Compose deployment to **`v1.0.0-rc.1`** safely without losing data.

## 1. Before You Upgrade

1. **Back up PostgreSQL first** using the built-in script or `pg_dump`:

   ```sh
   ./infrastructure/scripts/backup-db.sh
   ```

   _(The script defaults to container `oryven_postgres`; override with `ORYVEN_POSTGRES_CONTAINER` if needed.)_
2. **Never run `docker compose down -v`** during an upgrade, as `-v` deletes the `postgres-data` and `storage-data` volumes.
3. **Preserve your `.env` file** (`OIDC_*`, `POSTGRES_*`, `TMDB_API_KEY`, `APP_URL`, `CORS_ORIGIN`, `ORYVEN_VERSION`).

## 2. Database Migrations Included in `v1.0.0-rc.1`

Running `docker compose up -d --build` (or `docker compose -f docker-compose.prod.yml up -d`) automatically executes the `oryven_migrate` service before `oryven_api` and `oryven_worker` start. It applies all pending Drizzle SQL migrations (`0000` through `0016`), including:

- `0008_common_gamora.sql` / `0009_collections_rls.sql` — TV shows (`tv_show_details`, `tv_seasons`, `tv_episodes`), episodic `media_activity.tv_episode_id`, private `collections` & `collection_items` with forced PostgreSQL RLS.
- `0010_strange_sage.sql` / `0011_goals_and_invites_rls.sql` — `user_goals` (forced RLS), `registration_mode`, `registration_invites`, `users.approval_status`.
- `0012_tan_patch.sql` / `0013_community_rls_and_grants.sql` — Local community tables, `user_privacy_settings`, strict reciprocal `user_blocks`, `user_mutes` (forced RLS), `polls`, `moderation_*`.
- `0014_marvelous_the_call.sql` / `0015_plugins_and_imports_rls.sql` — `installed_plugins`, `plugin_audit_logs`, `import_jobs` & `import_errors` (forced RLS).
- `0016_neat_doctor_octopus.sql` — Local password authentication (`users.password_hash`) alongside OIDC.

All 9 personal tables (`user_sessions`, `user_media`, `media_activity`, `collections`, `collection_items`, `user_goals`, `user_mutes`, `import_jobs`, `import_errors`) automatically receive `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, and minimal DML grants for the non-superuser `oryven_app` role.

## 3. Upgrade Steps (Docker Compose)

### Pre-built GHCR images (`docker-compose.prod.yml` / Portainer)

```sh
# Update ORYVEN_VERSION in .env (e.g., ORYVEN_VERSION=v1.0.0-rc.1)
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

### Building from source (`docker-compose.yml`)

```sh
git pull
docker compose up -d --build
```

Verify the stack:

```sh
docker compose ps
curl -s http://127.0.0.1:8080/health
curl -s http://127.0.0.1:8080/ready
curl -s http://127.0.0.1:8080/api/v1/system
```

Confirm that:

- `oryven_migrate` exited with code `0`.
- `oryven_postgres`, `oryven_api`, `oryven_worker`, and `oryven_web` are healthy.
- `GET /api/v1/system` reports `"milestone": "v1.0.0-rc.1 — Release Candidate"`.

## 4. Rollback

If you need to roll back:

1. Stop the application containers (**without `-v`**):

   ```sh
   docker compose stop oryven_web oryven_api oryven_worker
   ```
2. Restore the PostgreSQL backup taken in Step 1 (generated with `--clean --if-exists`):

   ```sh
   gunzip -c ./backups/oryven-oryven-<TIMESTAMP>.sql.gz | docker exec -i oryven_postgres psql -v ON_ERROR_STOP=1 -U oryven -d oryven
   ```
3. Check out the previous Git tag/commit (or revert `ORYVEN_VERSION` in `.env` for `docker-compose.prod.yml`).
4. Start the previous stack (`docker compose up -d --build` or `docker compose -f docker-compose.prod.yml up -d`).
