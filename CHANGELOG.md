# Changelog

All notable changes to Oryven will be documented in this file.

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
