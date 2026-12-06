# Database Schema Design

Oryven uses **PostgreSQL 17** managed via **Drizzle ORM** with versioned SQL migrations (`packages/database/drizzle/`).

## Separation of Concerns

1. **Global Content Catalog** (`media_items`, `media_external_ids`, `media_assets`, `media_people`, `media_credits`, `media_genres`, `movie_details`) — A movie exists once globally, shared across all users. Deleting global catalog items must never silently wipe another user's personal history without explicit safeguards (`RESTRICT` / soft archive).
2. **Personal User State** (`users`, `user_identities`, `user_media`, `collections`, `collection_items`, `reviews`) — Strictly owned by a single `user_id`.
3. **Append-Only Activity & Progress** (`media_activity`, `media_progress`) — Rewatches insert new activity rows rather than overwriting prior watches.

---

## Entity-Relationship Overview

```mermaid
erDiagram
  users ||--o{ user_identities : has
  users ||--o{ user_media : tracks
  users ||--o{ media_activity : logs
  users ||--o{ media_progress : records
  users ||--o{ collections : owns
  users ||--o{ reviews : writes
  users ||--o{ import_jobs : runs

  media_items ||--o{ media_external_ids : maps
  media_items ||--o{ media_assets : has
  media_items ||--o{ media_credits : credits
  media_items ||--o| movie_details : extends
  media_items ||--o{ user_media : referenced_by
  media_items ||--o{ media_activity : logged_in
  media_items ||--o{ collection_items : grouped_in
  media_items ||--o{ reviews : reviewed_in

  media_people ||--o{ media_credits : appears_in
  collections ||--o{ collection_items : contains
  import_jobs ||--o{ import_errors : records
```

---

## Milestone Rollout

### Implemented in Milestone 0
- `users` (`id`, `username`, `display_name`, `email`, `avatar_url`, `role`, `is_active`, timestamps)
- `user_identities` (`id`, `user_id`, `issuer`, `subject`, `email`, timestamps — unique `(issuer, subject)`)
- `job_queue` (`id`, `type`, `payload`, `status`, `priority`, `attempts`, `max_attempts`, `idempotency_key`, `run_at`, lock metadata, `last_error`, timestamps)
- `event_outbox` (`id`, `event_type`, `event_version`, `payload`, `idempotency_key`, `published_at`, `created_at`)

### Implemented in Milestone 1 (Authentication, Bootstrap, Sessions, Catalog & Isolated Library)
- `instance_state` (singleton `id = 1`, `status` `UNINITIALIZED` / `INITIALIZED`, SHA-256 `setup_token_hash`, `initialized_at`, `initialized_by_user_id`)
- `user_sessions` (`id`, `user_id`, `token_hash`, `expires_at`, `revoked_at`, `user_agent`, `ip_address`, `last_seen_at`, `created_at`) — **PostgreSQL RLS enabled & forced**
- `oidc_auth_states` (`id`, `state`, `nonce`, `code_verifier`, `purpose`, `setup_token_hash`, `redirect_to`, `expires_at`, `consumed_at`, `created_at`)
- `media_items` (canonical global media record with `media_type` enum)
- `media_external_ids` (namespaced unique `(provider, namespace, external_id)` — supports TMDB, IMDB, future providers)
- `movie_details` (runtime, tagline, status, imdb_id — category-specific extension table)
- `user_media` (`(user_id, media_item_id)` unique personal status, watchlist flag, 0–10 rating check constraint, notes; FK `media_item_id` uses `ON DELETE RESTRICT`) — **PostgreSQL RLS enabled & forced**
- Non-superuser PostgreSQL runtime role `oryven_app` (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`) with minimal DML grants (`0002_enable_rls_and_app_role.sql`, `0004_runtime_app_role_grants.sql`).

### Implemented in Milestone 2 (TMDB Movies, Credits, Genres & Watch History)
- `media_genres` (`id`, `slug`, `name` — canonical genre catalog)
- `media_item_genres` (composite join `(media_item_id, genre_id)`)
- `media_people` (`id`, `provider`, `external_id`, `name`, `profile_url` — unique `(provider, external_id)`)
- `media_credits` (`id`, `media_item_id`, `person_id`, `role` (`cast`/`director`), `character_name`, `order_index` — unique `(media_item_id, person_id, role, order_index)`)
- `media_activity` (`id`, `user_id` FK cascade, `media_item_id` FK `ON DELETE RESTRICT`, `watched_at`, `is_rewatch`, `notes`, `idempotency_key`, unique `(user_id, idempotency_key)`) — **PostgreSQL RLS enabled & forced** (`0006_media_activity_rls.sql`)

### Implemented in Milestone 3 (TV Shows, Episodic Tracking & Private Collections)
- `tv_show_details` (`media_item_id` PK/FK, `first_air_date`, `last_air_date`, `number_of_seasons`, `number_of_episodes`, `episode_run_time_minutes`, `status`, `tagline`, `in_production`)
- `tv_seasons` (`id`, `media_item_id`, `season_number`, `name`, `overview`, `air_date`, `poster_url`, `episode_count`, `episodes_synced_at` — unique `(media_item_id, season_number)`)
- `tv_episodes` (`id`, `season_id` FK cascade, `media_item_id`, `season_number`, `episode_number`, `name`, `overview`, `air_date`, `runtime_minutes`, `still_url` — unique `(season_id, episode_number)`)
- `media_activity.tv_episode_id` (nullable FK to `tv_episodes.id` with `ON DELETE RESTRICT` + `(user_id, tv_episode_id, watched_at)` index; Season 0 Specials excluded from automatic show completion denominators)
- `collections` (`id`, `user_id` FK cascade, `name`, `description`, `visibility` fixed to `'private'`, timestamps) — **PostgreSQL RLS enabled & forced** (`0009_collections_rls.sql`)
- `collection_items` (`id`, `collection_id` FK cascade, `user_id` FK cascade, `media_item_id` FK `ON DELETE RESTRICT`, `position`, `notes`, `added_at`, unique `(collection_id, media_item_id)`) — **PostgreSQL RLS enabled & forced** (`0009_collections_rls.sql`)

### Planned for Milestone 4–6
- `media_assets` & anime/manga/book progress extensions (`media_progress`)
- `reviews`
- `integrations` (encrypted credentials/config per user/system)
- `import_jobs` & `import_errors` (resumable checkpoints, idempotency, error reporting)

---

## Multi-User Isolation & Security

1. **OIDC Authentication:** `user_identities` binds `(issuer, subject)` uniquely to a `user_id`. Email is informational and never used as the sole login key.
2. **Application Enforcement:** The API derives `userId` strictly from the authenticated session context—never from request bodies or query parameters.
3. **PostgreSQL Row Level Security (RLS):** `user_media`, `user_sessions`, `media_activity`, `collections`, and `collection_items` enforce `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` (`0002_enable_rls_and_app_role.sql`, `0006_media_activity_rls.sql`, `0009_collections_rls.sql`). Application routes wrap user queries in `withUserContext(db, userId, ...)` (setting transaction-local `app.current_user_id`), while system-level auth resolution uses `withSystemBypassRls(...)`. Future personal tables (`media_progress`, `reviews`, `import_jobs`) will follow the same pattern.
