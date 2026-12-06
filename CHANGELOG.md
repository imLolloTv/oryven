# Changelog

All notable changes to Oryven will be documented in this file.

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
