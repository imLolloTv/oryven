# Changelog

All notable changes to Oryven will be documented in this file.

## [1.0.0] — 2026-12-20

First stable release of **Oryven**.

### Upgrading from `v1.0.0-rc.1` / `v1.0.0-rc.2`

- **Automatic Database Migrations**: Running `docker compose -f docker-compose.prod.yml up -d` runs the dedicated `oryven_migrate` one-shot container automatically before `oryven_api` and `oryven_worker` start. Take a full backup (`oryven_postgres` dump + `storage-data` volume + `.env`) before upgrading.
- **Reverse Proxy WebSocket Support**: Ensure your reverse proxy forwards `Upgrade` and `Connection: upgrade` headers for `/api/v1/realtime/ws` to enable live UI updates without refresh.
- **Plugin Migration Notes (SDK `0.2.0`)**:
  - The legacy `1.0.0` colon-permission compatibility API (`library:read`, `ui:page`, `network:outbound`, etc.) has been removed. All plugins must declare `"sdkVersion": "0.2.0"`, dot-notation permissions (`PLUGIN_PERMISSIONS`, e.g. `library.read`, `ui.register`), an object `author` (`{ "name": "..." }`), and `oryvenVersion: { "min": "0.1.0" }`.
  - All 4 official public plugins (`oryven-plugin-wrapped` `v1.2.0`, `oryven-plugin-ics-calendar` `v2.0.1`, `oryven-plugin-discord` `v2.1.0`, `oryven-plugin-watch-providers` `v2.2.0`) are updated and tagged for SDK `0.2.0`.

### Core

- **Realtime WebSocket Hub**: Added `/api/v1/realtime/ws` and `/api/v1/realtime/status` backed by the transactional `event_outbox` so library, history, notifications, and plugin state update live across tabs without refreshing.
- **Release Calendar & Core ICS Feed**: Added built-in RFC 5545 `.ics` feed (`GET /api/v1/calendar/feed.ics?token=ory_pat_…`) with proper 75-octet UTF-8 line folding, alongside personal reminders and agenda/month calendar views.
- **Localized Metadata & Playback Progress**: Added active-locale TMDB episode titles, exact playback resume timestamps (`user_playback_progress` with PostgreSQL RLS), optional watch time (`watchedTimeKnown`), and portable idempotent JSON account restore.
- **Complete Localization & Branded Emails**: Full English (`en`) and Italian (`it`) UI and email localization with instance default locale, SMTP SMTPS (465) & STARTTLS (587) support, HTTP email relay, and inline MIME CID Oryven logo.

### UI Redesign & Accessibility

- **Modernized Shell & Motion Polish**: Redesigned desktop collapsible rail (with `⌘K` Command Palette and Quick Add), mobile 4-item bottom dock + More sheet, self-hosted DM Sans typography, and smooth accessible transitions.
- **Unified Activity Logging & Custom Pickers**: Replaced native date/time inputs with design-system `DatePicker` and `TimePicker` components, unified movie and TV logging on `LogActivityModal`, and surfaced watch time and viewing context across detail pages and history.
- **QA & Resilience Fixes**: Fixed `/plugins` listing active standalone plugin pages consistently with the sidebar, fixed sidebar group header duplication, prevented Home search placeholder truncation, labeled ZIP-installed plugins distinctly from GitHub installs, and added an error boundary around Admin Plugins.

### Plugin API & SDK (`0.2.0`)

- **Unified SDK & Valid Scaffolding**: Consolidated all SDK version declarations to `0.2.0` (`PLUGIN_SDK_VERSION`, `packages/plugin-sdk/package.json`, `GET /api/v1/plugins/registry`) and fixed `@oryven/create-oryven-plugin` to scaffold immediately installable plugins passing `validatePluginManifest` with zero unknown fields.
- **Generic Platform Capabilities**: Added custom namespaced plugin HTTP routes (`/api/v1/p/<pluginId>/*` with `user`/`admin`/`token`/`public` auth and rate limiting), isolated plugin KV storage (`storage.read`/`storage.write`), mediated read-only TMDB proxy (`tmdb.read`, protecting `TMDB_API_KEY` server-side), server-side event handlers (`events.subscribe` + `eventHandler`), declarative native UI (`declarativeUi`/`uiSchemaPath`), shared `theme.css` + `ui-kit.js` for iframe plugins, and `adminOnly` UI extensions.
- **GitHub OAuth Refresh & Pre-Update Changelogs**: Added OAuth refresh token handling for private plugin repos, automatic plugin update checks with Admin nav badge, pre-update changelog viewer (`CHANGELOG.md` / manifest / GitHub Releases), repository links, and install-time warnings for unknown manifest fields.

### Security & Privacy

- **Complete API Audit Coverage**: Extended System & Audit Logs via global middleware to capture all API mutations and denied accesses (`401`/`403`/authenticated `404`) across 14 categories, with configurable retention (`AUDIT_LOG_RETENTION_DAYS`, default 90 days, range 7–3650) and automatic secret redaction.
- **Hardening & RLS Fixes**: Enforced PostgreSQL RLS across 15 personal tables, fixed empty-database migration ordering (`OWNER` enum), enforced privacy/block checks on community comments and reactions, enabled collaborative collection access for invited editors/viewers with explicit server-side authorization, restricted moderation appeals to involved users, and surfaced explicit configuration errors for non-HTTPS `OIDC_ISSUER_URL`.

### Updates & Operations

- **In-App Core Update System**: Added GitHub Releases update checker (default 24h interval), cached changelog viewer, breaking/major upgrade flagging, optional webhook deployment trigger (`ORYVEN_AUTO_UPDATE_WEBHOOK_URL/TOKEN`), and opt-in non-breaking auto-update within a UTC maintenance window.
- **Docker Resilience**: Added dynamic Docker DNS resolution in Nginx (`oryven_web`) with `depends_on: restart: true` to eliminate stale-IP 502s after `oryven_api` restarts, aligned all default image tags and `APP_VERSION` to `1.0.0`, and bundled `CHANGELOG.md` into the API image.

### Documentation

- Rewrote public documentation (`imLolloTv/oryven-docs`) for v1.0.0 fresh installs, complete `.env` reference, unified Plugin SDK `0.2.0`, official public plugins, community/privacy, ICS calendars, imports, Web Push/PWA, and admin security best practices.

## [1.0.0-rc.1] — Release Candidate (Milestones 4–7)

### Added

- **Personal Statistics, Goals & Portable Export (M4 — `0010`/`0011`):** Added `user_goals` (with forced PostgreSQL RLS), `GET /api/v1/statistics` (watch totals, estimated watch minutes, UTC streaks, monthly timeline, rating distribution, top genres), `/api/v1/statistics/goals`, portable v1.0 JSON export (`GET /api/v1/export`), and `/statistics` UI page.
- **Configurable Registration Modes (`PD-029`):** Added `registration_mode` (`open`, `invite_only`, `approval_required`), single-use SHA-256 `registration_invites`, `users.approval_status`, and admin controls in `/admin`.
- **Local Community, Section Privacy, Polls & Moderation (M5 — `0012`/`0013`):** Added global `X-Robots-Tag: noindex, nofollow, noarchive` header on API & Nginx (`PD-028`), per-section privacy with conservative private defaults (`user_privacy_settings`), follows/friendships/mutes (RLS on `user_mutes`), strict reciprocal block (`PD-031`), chronological & explainable ranked feed, reviews with spoilers, comments, bounded reactions, collaborative collection permissions, polls (public/anonymous), moderation reports/actions/appeals, and `/community` UI page.
- **Out-of-Process Plugin Host & Import Jobs (M6 — `0014`/`0015`, `PD-042`):** Added `installed_plugins`, `plugin_audit_logs`, `import_jobs`, and `import_errors` (forced PostgreSQL RLS on import tables), `@oryven/plugin-sdk` manifest validation, explicit permission approval, revocable SHA-256 scoped Bearer tokens, `/api/v1/plugins/self`, `/api/v1/plugins/ui-extensions`, `/api/v1/imports/jobs`, worker handlers (`outbox.dispatch`, `plugin.job.execute`), and `/plugins` UI page.
- **Local Password Authentication & Bootstrap (`0016_neat_doctor_octopus.sql`, `PD-043`):** Added first-class local username/email + password authentication alongside optional OIDC PKCE (`POST /api/v1/bootstrap/local`, `POST /api/v1/auth/local/login`, `POST /api/v1/auth/local/register`, `POST /api/v1/auth/local/password`), enabling zero-external-IdP self-hosted deployments while preserving registration modes, invite tokens, and admin approval flows.
- **Versioned GHCR Release Workflow:** Added `.github/workflows/release.yml` and `docker-compose.prod.yml` to publish multi-service container images (`oryven-api`, `oryven-worker`, `oryven-web`) on GitHub Container Registry for version tags, pre-releases, and `develop`.
- **Release Readiness Hardening (M7):** Removed unused placeholder page, added Nginx `X-Robots-Tag` defense-in-depth header, extended PostgreSQL RLS test suite to cover all 9 personal RLS tables under `oryven_app`, extended Playwright E2E coverage to `/statistics`, `/community`, and `/plugins`, and added Upgrade Guide & Release Readiness documentation.

## [0.1.0-m3] — Milestone 3 (TV Shows & Private Personal Collections)

### Added

- **TV Shows Catalog & On-Demand Episodes (`0008_common_gamora.sql`):** Normalized `tv_show_details`, `tv_seasons`, and `tv_episodes` catalog tables, concurrency-safe idempotent `POST /api/v1/tv/tmdb/:tmdbId/import`, on-demand season episode sync (`GET /api/v1/tv/:mediaItemId/seasons/:seasonNumber`), and TMDB discovery `localMediaItemId` annotation for series.
- **Episodic Watch History, Season Completion & Next Up:** Extended `media_activity` with nullable `tv_episode_id` (`ON DELETE RESTRICT`), per-episode rewatch detection, bulk `POST /api/v1/tv/:mediaItemId/seasons/:seasonNumber/watch`, `GET /api/v1/activity/next-up`, and unified `/api/v1/library` `mediaType` filtering + TV progress (`watchedEpisodes`, `totalEpisodes`, `completionPercentage`). Season `0` (`Specials`) remains visible and manually watchable while excluded from automatic show completion percentages.
- **Private Personal Collections (`0009_collections_rls.sql`):** Added `collections` (`visibility = 'private'`) and manually ordered `collection_items` (`ON DELETE RESTRICT`) with forced PostgreSQL Row Level Security under `oryven_app` and CRUD/reorder routes under `/api/v1/collections/*`.
- **Web UI Extensions:** Completed `/tv/:mediaItemId` & `/tv/tmdb/:tmdbId` interactive season/episode tracker, **Next Up** widget on Home (`/`), `/library` media-type filter + episode progress, `/history` `SxxEyy` episode badges, `/collections` & `/collections/:collectionId` management + reorder UI, and shared **Add to collection** picker on movies and TV shows.
- **Auth Resilience:** Added `OIDC_TOKEN_AUTH_METHOD` / token-endpoint auth method handling and Nginx `oryven_api` upstream routing fix for self-hosted OIDC flows.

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
