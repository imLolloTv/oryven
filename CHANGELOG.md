# Changelog

All notable changes to Oryven will be documented in this file.

## [1.2.0] — 2026-12-26

Major feature, community, i18n, performance, and UX polish release across Web, API, Worker, and the Plugin Platform.

### Release-Driven Media Reminders & Notifications

- **End-to-End Media Reminders (`0043`–`0045`):** Programmable release-driven reminders for **movies**, **whole TV series**, **specific seasons**, and **individual episodes**, with user-selectable day offsets (on release day, 1/3/7 days before, 1 day after) and custom notification time.
- **Automatic Worker Scheduler:** Background worker atomically evaluates due movie releases and newly aired TV episodes with delivery deduplication (`media_reminder_deliveries`), dispatching localized in-app bell notifications and external channel jobs (`Discord`, `Telegram`, `Gotify`, `ntfy`, `Apprise`, `Webhook`, `Email SMTP`).
- **Single Active Reminder per Title:** Enforced via partial unique DB index (`0045_media_reminders_unique_active.sql`), API upsert, and in-modal edit/remove controls.
  - **Upgrade note:** Migration `0045_media_reminders_unique_active.sql` is forward-only and automatically deduplicates any pre-existing multiple active (`upcoming`) reminders per `(user_id, media_item_id)` by marking older rows `dismissed` before creating the partial unique index. Take a full PostgreSQL backup before upgrading.
- **In-App Notifications Inbox (`#210`, `0039`, `0042`):** Added per-user RLS-isolated notifications inbox, bell badge, mobile bottom-sheet notifications drawer, and structured `titleParams` persistence localized dynamically on read across built-in dictionaries and active language packs.

### TV Tracking, Statistics & Community

- **Ignore TV Seasons & Episodes (`0040`):** Users can exclude specific seasons or episodes from completion progress, denominators, and Next Up.
- **Next Up Progression Anchor (`#255`):** Progresses cleanly from the furthest watched regular episode (e.g., `S10E1 → S10E2`), excludes `planned` / `paused` / `dropped` / `completed` shows, and supports `limit` + `hasMore`.
- **Unknown Watch Date Support (`#252`):** Added unknown watch date option for bulk season/series watch logging and exposed an explicit `unknownDate` bucket in year/range statistics views without attributing unknown-date watches to any year, alongside timezone-aware heatmaps.
- **Community, Collections & Profiles (`#211`–`#217`, `#223`, `#246`):** Added full reviews UI (write/edit/delete, comments, reactions), follower/following/friends pages, protected profile & concurrent friend-request fixes, community/friends collection visibility & collaborator management, moderation appeals UI, Owner/Admin metallic crest badges, and custom avatar upload with live circular pan/zoom crop.

### Internationalization & Language Packs (`#228`–`#233`, `#254`)

- **Plugin Language Packs:** Data-only language pack plugins validated strictly against the canonical schema, selectable as user or instance default locale, with localized plugin manifests and pack generator script.
- **Structured API Error Localization & Email Dictionaries:** Added backward-compatible `messageCode` + `params` on API error responses, converted client error handling to `formatApiError`, moved all 8 transactional email templates into shared dictionaries with language-pack resolution, replaced all `(s)` plural strings with `Intl.PluralRules` (`formatPlural`), and added localized `DatePicker`/`TimePicker` `Intl` + `labels` support.

### UX Polish, Seasonal Themes & Performance (`#219`–`#227`, `#234`)

- **Seasonal Decorations (`0041`):** Optional Christmas, New Year, Valentine's, Spring, Summer, Autumn, and Halloween themes with instance/user toggles and live preview.
- **Context Menus & Navigation Motion:** Added right-click / long-press context menus across Home, Library, Discover, Collections, and History; fixed mobile dock and desktop sidebar active-pill scroll jumps; stabilized global scrollbar gutter (`scrollbar-gutter: stable`); and added directional slide transitions on Calendar month changes.
- **Performance & Security Hardening:** Added hot-query DB indexes (`0038`), batched TV progress & collection summary queries, SQL-pushed statistics windows, throttled `user_sessions.last_seen_at` writes, enforced `adminOnly` on targeted realtime publishes, and hardened plugin installation validation and out-of-process API contracts.

## [1.1.0] — 2026-12-21

Major visual identity refresh, targeted realtime updates, performance & accessibility hardening, and plugin platform enhancements.

### Brand Redesign & UX

- **Obsidian & 35mm Amber Identity:** Migrated SVG logo, PWA icons, manifest, email logo, `@oryven/ui` design tokens & primitives, transactional emails, and shared plugin theme CSS to Projection-Room Warm Obsidian (`#0b0a09`) and 35mm Edge-Code Amber (`#e5a00d`).
- **Mobile Navigation Redesign:** Replaced the mobile top bar and 4-tab dock with a **Floating Split Dock** (3 core tabs + detached menu orb), **Asymmetric Bento Bottom Sheet**, and **Scroll-Triggered Floating Context Pill**; extracted `MobileNavigation.tsx` from `AppShell.tsx`.
- **Calibrated Motion & Custom Controls:** Redesigned toast notifications, added calibrated enter/exit motion to dialogs, dropdowns, and tabs, and replaced native checkboxes with a custom `@oryven/ui` `Checkbox`.
- **Gallery, History, Library & Discover Polish:** Enlarged movie/TV gallery image preview dialog with full-resolution `/original/` TMDB images, added watch entry detail modals and localized month headers in History, expanded Library & Discover grids up to 7 columns with quick context actions, persisted Calendar view mode, rendered safe Markdown release notes in Admin Updates, and added a dedicated User Management modal in Admin Users.
- **Responsive Discover & Library Pagination:** Discover keeps its standard 20 results and fetches only enough additional titles to complete the final responsive row, resuming the next page from a provider cursor while preserving the metadata adapter context. Library keeps its standard 24 results and adds only enough titles to complete its final row. Page totals use the adjusted page size, and changing layout resets pagination to prevent overlaps.
- **URL Deep-Linking:** Synced `StatisticsPage` period filters (`range`, `year`, `from`, `to`, `compare`) and `AdminPage` section fallback via URL search params.

### Realtime, Performance & Accessibility

- **Targeted Realtime Updates (`#198`, `#200`):** Enriched WebSocket mutation events with entity payloads (`mediaItemId`, `libraryEntryId`, `seasonNumber`, `status`, `inWatchlist`, `rating`), separated `playback` from `activity`, added coalesced `RealtimeBatch` delivery, targeted slice refreshes in `OverviewPage`, media-ID/season filtering and input-focus protection in `MovieDetailPage`/`TvShowDetailPage`, and in-place payload patching in `LibraryPage` with zero flicker.
- **Bundle & Runtime Optimizations:** Removed runtime Zod schemas from `@oryven/api-client` browser bundles and extracted zero-Zod helpers in `@oryven/shared` (`AuthContext` chunk reduced `-84%`, zero bytes of `zod` in `@oryven/web`), lazy-loaded non-default i18n dictionaries, eliminated auth boot waterfall, downscaled TMDB card posters, added `content-visibility` on cards, and configured `Content-Security-Policy` & `Permissions-Policy` headers in nginx.
- **WCAG 2.2 AA Accessibility (Lighthouse 100/100):** Raised `ink-muted` contrast, added `<main>` landmarks to auth/setup/onboarding/loading views, added `DatePicker` focus rings, and wrapped root routes in `SectionErrorBoundary`.

### Account Settings & Passwordless Auth

- **Expanded Account Settings (`#203`, `#206`):** Added editable email address (`PATCH /api/v1/users/me` with uniqueness validation), 1-click magic-link confirmation in the new inbox plus security notification in the previous inbox when instance email is enabled (`POST /api/v1/auth/email-change/confirm`), Role / Member Since badges, and a dedicated **Password & Sign-In** card (`POST /api/v1/users/me/password`) to change or set a local password with optional revocation of other active sessions.
- **Passwordless Magic Link Login (`#203`, `#205`):** Added non-enumerable `POST /api/v1/auth/magic-link/request` and single-use `POST /api/v1/auth/magic-link/verify` endpoints backed by `auth_action_tokens` and `user_sessions` (strict RLS compliant), `magicLinkEnabled` on `/api/v1/auth/providers`, localized EN/IT magic-link emails, and automatic `?magicToken=` sign-in on `/login`.
- **Clean Email Rendering (`#205`):** Switched email header logos from inline CID attachments to direct HTTPS `/icons/icon-192.png` (with HTML/CSS amber monogram fallback) so Gmail and other clients no longer display `oryven-logo.png` as an attachment pill.

### Plugin Platform & Fixes

- **Generic `auth.session` Capability:** Added permission-gated `auth.session` (`ctx.auth`) capability and auth sync events for external auth plugins.
- **Shared Self-Hosted Plugin Fonts & Downloads (`#204`):** Injected self-hosted `DM Sans` `@font-face` declarations into `/api/v1/plugins/theme.css` and bundled plugin HTML iframes, enabled downloads in bundled plugin iframes, and added auto-resizing with mobile bottom scroll clearance.
- **Fixes & Pre-Release Security Hardening (`#209`):** Reciprocal block now severs shared collection collaborations in both directions and denies collection access; `reviewsVisibility` (`followers`/`friends`) is enforced across review lists and feeds; `friends`-visibility collections are hidden from non-friends on profiles; deactivated accounts are excluded from community feeds, reviews, and follow/friend targets; invite `maxUses` consumption is atomic; magic-link, password-reset, and email-change-confirm endpoints have dedicated auth rate limits, per-email throttling, previous-token invalidation, and full action-token revocation on password change/reset; email changes always require current password verification for accounts with a local password; removed the non-functional `notifyCommunity` UI toggle until in-app community notifications ship; fixed Home mobile horizontal overflow (`min-w-0` / `overflow-x-clip`).
- **Other Fixes:** Prevented mobile horizontal overflow in Admin Plugins GitHub repo picker & ZIP form (`#202`), auto-synced unsynced latest TV seasons in Calendar, marked all unwatched regular episodes watched when setting a series to completed (`markTvSeriesWatched`), validated required plugin bundle files on GitHub/ZIP install (`#197`), fixed `.env.example` `CORS_ORIGIN`, hid revoked API keys after 24h with archive toggle, and removed redundant Section Visibility card from `PublicProfilePage`.

## [1.0.0] — 2026-12-20

First stable release of **Oryven**.

### Upgrading from `v1.0.0-rc.1` / `v1.0.0-rc.2`

- **Automatic Database Migrations:** Running `docker compose -f docker-compose.prod.yml up -d` executes the dedicated `oryven_migrate` one-shot container automatically before `oryven_api` and `oryven_worker` start. Always take a full backup (`oryven_postgres` dump + `storage-data` volume + `.env`) before upgrading.
- **Reverse Proxy WebSocket Support:** Configure your reverse proxy to forward `Upgrade` and `Connection: upgrade` headers for `/api/v1/realtime/ws` to enable live UI updates without refreshing.
- **Breaking Change — Core ICS Feed Removed (`#195`):** The temporary `GET /api/v1/calendar/feed.ics` core endpoint has been removed and now returns `410 Gone` with migration details. Subscribable RFC 5545 `.ics` feeds are provided exclusively by the official **ICS Calendar** plugin (`oryven-plugin-ics-calendar` `v2.0.1`) at `/api/v1/p/oryven-plugin-ics-calendar/feed.ics?token=ory_pat_…`. The in-app Release Calendar (`/calendar`, Agenda/Month/Reminders) remains built into core.
- **Plugin Migration Notes (SDK `0.2.0`):**
  - The legacy `1.0.0` colon-permission compatibility API (`library:read`, `ui:page`, `network:outbound`, etc.) has been removed. All plugins must declare `"sdkVersion": "0.2.0"`, dot-notation permissions (`PLUGIN_PERMISSIONS`, e.g. `library.read`, `ui.register`), an object `author` (`{ "name": "..." }`), and `oryvenVersion: { "min": "0.1.0" }`.
  - All 4 official public plugins are updated and tagged for SDK `0.2.0`: `oryven-plugin-wrapped` (`v1.2.0`), `oryven-plugin-ics-calendar` (`v2.0.1`), `oryven-plugin-discord` (`v2.1.0`), and `oryven-plugin-watch-providers` (`v2.2.0`).

### Core Tracking, Catalog & Media

- **Anime & Unified Discovery:** Added AniList integration alongside TMDB for unified movie, TV show, and anime search, plus TMDB recommendations and image galleries (backdrops & posters) on media detail pages.
- **Localized Metadata & Playback Progress:** Propagated active site locale to TMDB for localized movie/TV/episode titles, added exact playback resume position tracking (`user_playback_progress` with PostgreSQL RLS) as a compact secondary control, and surfaced partial episode progress in the UI.
- **Watch History & Batch Logging:** Added native unknown watch dates, optional watch time (`watchedTimeKnown`), watch source/platform metadata display, batch watch logging (`POST /api/v1/watches/batch`), and full-range activity history charts.
- **Release Calendar:** Added `/calendar` (Agenda & Month views, personal reminders) in core; subscribable RFC 5545 `.ics` feeds are served via the official `oryven-plugin-ics-calendar` plugin (`/api/v1/p/oryven-plugin-ics-calendar/feed.ics`).
- **Library Management & Portable Restore:** Added Library view modes, filters, batch actions, desktop/mobile `ContextMenu`, and idempotent portable JSON account backup & restore (`/settings`).
- **Realtime WebSocket Hub:** Added `/api/v1/realtime/ws` and `/api/v1/realtime/status` backed by the transactional `event_outbox` so library, history, notifications, and plugin state refresh live across tabs without F5.

### UI Redesign, PWA & Internationalization

- **Complete UI/UX Redesign:** Introduced the Cobalt Blue design system, self-hosted DM Sans typography, collapsible desktop navigation rail, sticky utility header with `⌘K` Command Palette and Quick Add, mobile 4-item bottom dock + More sheet, tactile motion polish, and performance optimizations for low-end devices.
- **Unified Logging & Custom Design-System Pickers:** Replaced native date/time/select inputs with custom `DatePicker`, `TimePicker`, and `Select` components; unified Movie and TV watch logging on `LogActivityModal` (removing the legacy movie watch dialog) and hid shows with no watchable episodes from Next Up.
- **Dedicated Admin Console & Profiles:** Separated administration into `/admin` (System, Users, Plugins, Moderation, Logs) with an `OWNER` role, and built full personal `/profile` showcases plus public `/u/:username` profiles.
- **Complete PWA Experience:** Added full PWA icons, `apple-touch-icon`, web manifest, Service Worker, container-boot `?v=` cache-busting on assets/manifest, and automatic reload prompts after deployments.
- **Full EN / IT Localization & Branded Emails:** Completed English (`en`) and Italian (`it`) translations across all pages and Admin views, added configurable instance default locale, redesigned dark HTML email templates with inline MIME CID Oryven logo, and added SMTP (port 465 SMTPS & 587 STARTTLS) plus HTTP Email Relay support.
- **Redesign QA Polish:** Fixed `/plugins` listing active standalone plugin pages consistently with the sidebar, fixed duplicate sidebar group headers, surfaced watch time in Movie Detail "Your Watches", prevented Home search placeholder truncation, distinguished ZIP-installed plugins from GitHub installs, and wrapped Admin Plugins in an error boundary.

### Plugin API & SDK (`0.2.0`)

- **Unified SDK & Valid Scaffolding:** Consolidated all SDK version declarations to `0.2.0` (`PLUGIN_SDK_VERSION`, `packages/plugin-sdk/package.json`, `GET /api/v1/plugins/registry`), removed the legacy `compatibility.ts` colon-permission module, and fixed `@oryven/create-oryven-plugin` to generate immediately installable plugins passing `validatePluginManifest` with zero unknown fields.
- **Generic Permission-Gated Capabilities:** Added custom namespaced plugin HTTP routes (`/api/v1/p/<pluginId>/*` with `user`/`admin`/`token`/`public` auth and per-route rate limits), isolated plugin KV storage (`storage.read`/`storage.write`), mediated read-only TMDB proxy (`tmdb.read`, protecting `TMDB_API_KEY` server-side), server-side event handlers (`events.subscribe` + `eventHandler`), declarative native UI (`declarativeUi` / `uiSchemaPath`), `adminOnly` UI extensions, and opt-in `ui.script` client scripts.
- **Plugin UI Kit & Theme Inheritance:** Added `/api/v1/plugins/theme.css` and `/api/v1/plugins/ui-kit.js` with custom design-system dropdowns, iframe auto-expansion for open menus, overscroll containment, query parameter & consent redirect forwarding, and cache-busting.
- **GitHub Integration & Lifecycle:** Added GitHub OAuth (with automatic refresh token handling) and PAT support for private plugin repositories, periodic update checks with Admin nav badge and toast alerts, on-demand and pre-update changelog modals (`CHANGELOG.md` / manifest / GitHub Releases), repository links, and install-time warnings for unknown manifest fields.

### Security, Privacy & Community

- **Complete API Audit Coverage:** Added persistent System & Audit Logs (`/admin/logs`) via global middleware covering all API mutations and denied accesses (`401`/`403`/authenticated `404`) across 14 categories, with configurable retention (`AUDIT_LOG_RETENTION_DAYS`, default 90 days, range 7–3650) and recursive secret redaction.
- **PostgreSQL RLS & Authorization Hardening:** Enforced PostgreSQL Row-Level Security across 15 personal tables (including `user_api_keys`, `notification_channels`, `media_reminders`, `user_push_subscriptions`, `user_notification_preferences`, and `user_playback_progress`), enforced privacy and reciprocal block checks on comments/reactions, fixed collaborative collection read/write authorization for invited editors/viewers, and restricted moderation appeals to involved users.
- **Personal API Keys, OIDC & Notifications:** Added scoped Personal API Keys (`ory_pat_…` with RLS) and Connected Apps / MCP support, interactive OIDC Setup Wizard, adaptive token-endpoint auth selection, explicit configuration error for non-HTTPS `OIDC_ISSUER_URL`, Web Push VAPID notifications, and invite expiration/revocation.
- **Anonymous Telemetry:** Added strictly opt-out, privacy-minimized anonymous heartbeat client (`oryven.dpdns.org` with fallback `collector-oryven.nloreee.it`) and writable Admin UI toggle.

### Updates, Docker & Operations

- **In-App Core Update System:** Added GitHub Releases update checker (default 24h interval), cached changelog viewer, breaking/major upgrade flagging, optional webhook deployment trigger (`ORYVEN_AUTO_UPDATE_WEBHOOK_URL/TOKEN`), and opt-in non-breaking auto-update within a UTC maintenance window.
- **Docker & CI Hardening:** Added dynamic Docker DNS resolution in Nginx (`oryven_web`) with `depends_on: restart: true` to prevent stale-IP 502s after `oryven_api` restarts, fixed empty-database `OWNER` enum migration ordering, disabled production Vite sourcemaps, added `APP_VERSION` build-arg and bundled `CHANGELOG.md` in `Dockerfile.api`, aligned all default image tags and `package.json` versions to `1.0.0`, and added Playwright E2E and empty-DB migration verification in CI.

### Documentation

- Rewrote and expanded public documentation (`imLolloTv/oryven-docs`) for v1.0.0: fresh-install guides, complete `.env` reference, unified Plugin SDK `0.2.0`, official public plugins, community/privacy, release calendar & ICS feeds, imports, Web Push/PWA, admin security best practices, and API/RLS architecture.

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
