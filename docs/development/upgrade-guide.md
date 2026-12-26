# Oryven Upgrade Guide (`v1.1.0` → `v1.2.0`)

This guide explains how to upgrade an existing self-hosted Oryven Docker Compose deployment to **`v1.2.0`** safely without losing data.

## 1. Before You Upgrade

1. **Back up PostgreSQL first (mandatory before `v1.2.0`)** using the built-in script or `pg_dump`:

   ```sh
   ./infrastructure/scripts/backup-db.sh
   ```

   > **Important (`0045_media_reminders_unique_active.sql`):** Upgrading to `v1.2.0` runs a forward-only deduplication migration that deletes older duplicate active reminders per `(user_id, media_item_id)` (keeping the most recently updated) before creating a partial unique index. Rollback to `v1.1.0` requires restoring from this backup.

   _(The script defaults to container `oryven_postgres`; override with `ORYVEN_POSTGRES_CONTAINER` if needed.)_
2. **Never run `docker compose down -v`** during an upgrade, as `-v` deletes the `postgres-data` and `storage-data` volumes.
3. **Preserve your `.env` file** (`OIDC_*`, `POSTGRES_*`, `TMDB_API_KEY`, `APP_URL`, `CORS_ORIGIN`, `ORYVEN_VERSION`).

## 2. Database Migrations Included in `v1.2.0`

Running `docker compose up -d --build` (or `docker compose -f docker-compose.prod.yml up -d`) automatically executes the `oryven_migrate` service before `oryven_api` and `oryven_worker` start. It applies all pending Drizzle SQL migrations (`0034` through `0045` when upgrading from `v1.1.0`, or `0000` through `0045` on a fresh database), including:

- `0034`–`0037` — Legal terms acceptance history and telemetry removal.
- `0038_hot_query_indexes.sql` — Performance indexes for library, history, reviews, and community feed.
- `0039_user_notifications_inbox.sql` / `0042_user_notifications_title_params.sql` — Per-user RLS-isolated notifications inbox and structured `title_params` for read-time localization.
- `0040_user_tv_ignores.sql` — Per-user ignored TV seasons and episodes.
- `0041_seasonal_decorations.sql` — Instance and user seasonal theme toggles.
- `0043_media_reminders_scope.sql` / `0044_media_reminders_release_driven.sql` / `0045_media_reminders_unique_active.sql` — Release-driven media reminders (`media` / `season` / `episode`), delivery deduplication (`media_reminder_deliveries`), and single-active-reminder partial unique index.

## 3. Upgrade Steps (Docker Compose)

### Pre-built GHCR images (`docker-compose.prod.yml` / Portainer)

```sh
# Update ORYVEN_VERSION in .env (e.g., ORYVEN_VERSION=1.2.0)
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
- `GET /api/v1/system` reports `"version": "1.2.0"`.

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
