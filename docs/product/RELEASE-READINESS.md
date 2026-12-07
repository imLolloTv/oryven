# Oryven `v1.0.0-rc.1` — Release Readiness Summary

## Scope Completed (Milestones M0–M7)

| Milestone | Scope | Status |
| --- | --- | --- |
| **M0 — Foundation** | Monorepo Bun, `@oryven/config`, `@oryven/shared`, `@oryven/plugin-sdk`, `@oryven/database`, `@oryven/ui`, API/Worker/Web shells, Docker Compose | Completed |
| **M1 — Auth & Core** | Protected one-time bootstrap (`/setup`), OIDC PKCE `(issuer, subject)`, hashed sessions, fail-closed CSRF, RBAC (`ADMIN`/`USER`), non-superuser `oryven_app` + PostgreSQL RLS, global catalog & personal library | Completed |
| **M2 — Movies** | TMDB movie adapter & attribution, idempotent catalog import, `/discover`, `/movies/*`, `/library`, append-only watch/rewatch history (`/history`, `media_activity` RLS), onboarding & session management | Completed |
| **M3 — TV Shows & Collections** | TMDB TV show import, on-demand season/episode sync (Season 0 Specials excluded from completion), episodic watch/rewatch history, *Mark season watched*, *Next Up*, unified Library filter, ordered personal collections with RLS | Completed |
| **M4 — Statistics, Export & Registration Modes** | `/statistics` (watch time, UTC streaks, monthly timeline, rating distribution, top genres), `user_goals` (RLS), portable v1.0 JSON export (`/api/v1/export`), `PD-029` registration modes (`open`, `invite_only`, `approval_required`, `disabled`) & single-use invites | Completed |
| **M5 — Local Community & Moderation** | `X-Robots-Tag: noindex, nofollow, noarchive` (API + Nginx), zero anonymous access, per-section privacy with conservative private defaults, follows/friendships/mutes (RLS), strict reciprocal block (`PD-031`), chronological & explainable ranked feed, reviews/comments/reactions, collaborative collections, polls, moderation reports/actions/appeals | Completed |
| **M6 — Plugin Host & Ryot Importer** | Out-of-process plugin lifecycle (`installed_plugins`, `plugin_audit_logs`), `@oryven/plugin-sdk` manifest validation, explicit permission approval, revocable SHA-256 scoped Bearer tokens, UI extension slots, worker handlers (`outbox.dispatch`, `plugin.job.execute`), dedicated `oryven-plugin-ryot-importer` (`PD-042`) with standalone CLI runner, dry-run, idempotency, and data preservation on uninstall | Completed |
| **M7 — Release Candidate Hardening & Local Auth** | Local username/email + password authentication & local admin bootstrap (`0016_neat_doctor_octopus.sql`, `PD-043`) alongside optional OIDC PKCE, versioned GHCR release workflow, unused placeholder removal, Nginx `X-Robots-Tag` defense-in-depth, PostgreSQL RLS tests across all 9 personal tables under `oryven_app`, Playwright E2E across all core routes, Upgrade Guide, full Docker Compose live verification | Completed |

## Security & Isolation Verification Matrix

- **Authentication & Bootstrap (`PD-043`):** Protected one-time setup token (`UNINITIALIZED` → `INITIALIZED`), local password authentication (`users.password_hash` via `Bun.password`, `/api/v1/bootstrap/local`, `/api/v1/auth/local/*`), optional OIDC PKCE `(issuer, subject)`, SHA-256 hashed HTTP-only sessions, and fail-closed CSRF.
- **Runtime PostgreSQL Role:** `oryven_app` (`rolsuper = false`, `rolbypassrls = false`).
- **Forced PostgreSQL RLS (9 personal tables):** `user_sessions`, `user_media`, `media_activity`, `collections`, `collection_items`, `user_goals`, `user_mutes`, `import_jobs`, `import_errors`.
- **Anti-Indexing & Private Community (`PD-028`):** `X-Robots-Tag: noindex, nofollow, noarchive` enforced by both Hono API middleware (including `401`/`403` responses) and Nginx reverse proxy; zero anonymous access to community or personal data.
- **Strict Reciprocal Block (`PD-031`):** Blocked pairs are mutually invisible across feeds, member lists, reviews, and comments.
- **Plugin Isolation (`PD-042`):** Ryot importer is an isolated plugin with scoped revocable Bearer tokens, zero direct DB access from the out-of-process CLI runner, and full preservation of imported user data upon plugin uninstallation.

## Intentionally Deferred (Post-1.0)

- In-app web wizard for OIDC provider configuration (currently configured via `OIDC_*` environment variables).
- Additional metadata providers beyond TMDB (e.g., AniList, IGDB, OpenLibrary).
- Additional third-party plugins (e.g., `oryven-plugin-streamvault`, Jellyfin/Trakt sync) and external telemetry collector.
