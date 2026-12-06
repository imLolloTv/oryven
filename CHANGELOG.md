# Changelog

All notable changes to Oryven will be documented in this file.

## [0.1.0-m2] — Milestone 2 (Movies, TMDB Catalog & Watch History)

### Added
- Frontend auth onboarding & route protection: `/setup` bootstrap flow, `/login` OIDC sign-in with expiry/error handling, and `/settings` profile & active session revocation UI.
- `TmdbProviderAdapter` (`apps/api/src/modules/movies/tmdb.ts`) supporting TMDB v3/v4 credentials, request timeouts, `404`/`429`/`503` handling, and required TMDB attribution.
- Normalized global catalog extensions (`media_genres`, `media_item_genres`, `media_people`, `media_credits`) and concurrency-safe idempotent TMDB import (`/api/v1/movies/*`).
- Enhanced personal library endpoints & `/library` UI with poster-first grid, status tabs, watchlist toggle, 0–10 ratings, private notes, search (`q`), and sorting (`sort`).
- Append-only watch & rewatch history (`media_activity` with forced PostgreSQL RLS `0006_media_activity_rls.sql` and `ON DELETE RESTRICT`), `/api/v1/activity` endpoints with idempotency keys, and `/history` timeline UI.
- Comprehensive unit, PostgreSQL RLS (`oryven_app`), multi-user isolation, and Playwright E2E browser tests.

## [0.1.0-m1] — Milestone 1 (Authentication & Core)

### Added
- OIDC Authorization Code + PKCE (`S256`) + `nonce` authentication via `openid-client` (`GET /api/v1/auth/providers`, `/login`, `/callback`).
- Strict `(issuer, subject)` identity binding (`user_identities`), first-user `ADMIN` bootstrap, and `PUBLIC_REGISTRATION_ENABLED` registration gating.
- Hashed server-side sessions (`user_sessions`, SHA-256 token digests, HTTP-only cookies, expiration, session listing, single-session revocation, `/logout`, `/logout-all`).
- Server-side `requireAuth` & `requireRole("ADMIN")` authorization middleware, `/api/v1/users/me`, `/api/v1/admin/users` (including last-active-admin protection).
- Global deduplicated catalog (`media_items`, `media_external_ids`, `movie_details`) and personal library CRUD (`/api/v1/library`) with `ON DELETE RESTRICT` catalog safeguard.
- PostgreSQL Row Level Security (`ENABLE` + `FORCE ROW LEVEL SECURITY`) on `user_media` and `user_sessions`, `withUserContext` / `withSystemBypassRls` helpers, and non-superuser role `oryven_app` (`0002_enable_rls_and_app_role.sql`).
- Dual-license formalization: `AGPL-3.0-only` for Core and `Apache-2.0` for `@oryven/plugin-sdk`.
- Automated PostgreSQL integration & security tests covering OIDC state replay, registration gating, RBAC, IDOR prevention, forged `userId` rejection, and PostgreSQL RLS engine enforcement.

## [0.1.0-m0] — Milestone 0 (Foundation)

### Added
- Bun workspace monorepo (`apps/api`, `apps/worker`, `apps/web`, `packages/*`).
- `@oryven/config`: Zod-validated environment parsing and structured JSON logger with sensitive-key redaction.
- `@oryven/shared`: Versioned API contracts (`/api/v1`), error schemas, media type definitions, and architectural interfaces for provider adapters and importers.
- `@oryven/plugin-sdk`: Plugin manifest Zod schema, permission scopes, core event envelope types, UI extension point declarations, and `definePlugin` contract.
- `@oryven/database`: Drizzle ORM PostgreSQL schema (`users`, `user_identities`, `job_queue`, `event_outbox`), connection helper, migration runner, and initial SQL migration.
- `@oryven/api-client` & `@oryven/ui`: Typed HTTP client and dark/violet glassmorphic UI primitives.
- `apps/api`: Hono + OpenAPI 3.1 server with `/health`, `/ready`, `/api/v1/health`, `/api/v1/system`, `/api/v1/openapi.json`, request logging, security headers, CORS, and rate limiting.
- `apps/worker`: PostgreSQL `FOR UPDATE SKIP LOCKED` job worker with concurrency limits, exponential backoff retries, graceful shutdown, and `/health` endpoint.
- `apps/web`: React + Vite + Tailwind v4 responsive dark UI shell (`Overview`, `Library`, `Discover`, `Collections`, `Statistics`, `Settings`) and PWA manifest.
- Docker Compose production & dev stacks, Nginx reverse-proxy config, backup script, GitHub Actions CI, and comprehensive architecture/database/migration docs.
