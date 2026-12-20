# Oryven

**Your media, your universe.**

Oryven is an open-source, self-hosted, multi-user platform for organizing, cataloging, and tracking personal media consumption.

> **Project status:** `v1.0.0` — Stable Release.
> Protected setup (`/setup`), local username/email + password authentication alongside optional OIDC PKCE (`(issuer, subject)` via `OIDC_*` env vars) with configurable registration modes (`open`, `invite_only`, `approval_required`), TMDB & AniList movies/TV/anime tracking with Next Up and playback progress, realtime WebSocket sync, private & collaborative collections, release calendar & ICS feeds, personal statistics/goals & portable JSON export/restore, local privacy-first community (`X-Robots-Tag: noindex, nofollow, noarchive`, strict reciprocal blocks, moderation), complete audit logging, in-app core & plugin updates, and isolated permission-gated plugin ecosystem (SDK `0.2.0`).

---

## Core Principles

- **Open source & transparent** — No paywalled features or artificial self-hosting limits.
- **Data ownership** — Your libraries, ratings, watch history, and collections belong to you.
- **Self-hosted first** — Zero mandatory cloud dependencies; runs via Docker Compose with PostgreSQL.
- **Modular monolith** — Clear domain boundaries without premature microservice overhead.
- **Multi-user isolation** — Local password authentication and optional OIDC identity binding (`issuer` + `subject`), server-side authorization, and forced PostgreSQL Row Level Security.
- **Extensible by design** — Official TypeScript Plugin SDK, manifest validation, permission scopes, and out-of-process runtime model.

---

## Technology Stack

| Area                      | Technology                                            |
| ------------------------- | ----------------------------------------------------- |
| Runtime & Package Manager | Bun (`1.3.x`)                                         |
| Language                  | TypeScript (strict)                                   |
| Frontend                  | React 19, Vite, Tailwind CSS v4                       |
| Backend                   | Hono + `@hono/zod-openapi`                            |
| Database & ORM            | PostgreSQL 18 + Drizzle ORM                           |
| Validation & Docs         | Zod + OpenAPI 3.1                                     |
| Background Jobs           | PostgreSQL (`FOR UPDATE SKIP LOCKED`, no Redis in v1) |
| Testing                   | Vitest + Playwright                                   |
| Deployment                | Docker Compose                                        |

---

## Repository Layout

```text
oryven/
├── apps/
│   ├── api/                 # Hono + OpenAPI modular monolith API
│   ├── web/                 # React + Vite + Tailwind dark UI shell
│   └── worker/              # PostgreSQL-backed background job worker
├── packages/
│   ├── api-client/          # Typed HTTP client shared by frontend & external callers
│   ├── config/              # Zod environment validation & structured JSON logger
│   ├── create-oryven-plugin/# CLI scaffolding generator for valid SDK 0.2.0 plugins
│   ├── database/            # Drizzle ORM schema, client & versioned SQL migrations
│   ├── plugin-sdk/          # Official plugin manifest, permissions, events & lifecycle SDK (0.2.0)
│   ├── shared/              # Shared API schemas, provider & importer contracts
│   └── ui/                  # Oryven UI primitives
├── infrastructure/
│   ├── docker/              # Multi-stage Dockerfiles & Nginx SPA/API proxy config
│   ├── monitoring/          # Healthcheck & logging notes
│   └── scripts/             # Controlled pg_dump backup script
└── docs/                    # Architecture, database, API, development & migration docs
```

---

## Quick Start (Local Development)

1. Copy `.env.example` to `.env`:

   ```sh
   cp .env.example .env
   ```
2. Install workspace dependencies:

   ```sh
   bun install
   ```
3. Start local PostgreSQL (`docker-compose.dev.yml`) and apply migrations:

   ```sh
   docker compose -f docker-compose.dev.yml up -d
   bun run db:migrate
   ```
4. Start API, worker, and frontend in separate terminals:

   ```sh
   bun run dev:api
   bun run dev:worker
   bun run dev:web
   ```

See [Getting Started](docs/development/getting-started.md), [OIDC Setup](docs/development/oidc-setup.md), and [Docker Deployment](docs/development/docker-deployment.md) for full instructions.

---

## Privacy, Telemetry & Legal

- [Anonymous Telemetry Specification](docs/architecture/telemetry.md) — opt-out (`TELEMETRY_ENABLED=false`), zero personal data
- [Privacy Policy](docs/legal/PRIVACY_POLICY.md)
- [Terms of Service](docs/legal/TERMS_OF_SERVICE.md)

---

## Product & Architecture Documentation

- [Product Requirements Document (PRD v2.1)](docs/product/PRD-v2.md)
- [Product Decisions Log (`PD-001`–`PD-043`)](docs/product/PRODUCT-DECISIONS.md)
- [Milestone 2 Roadmap](docs/product/M2-ROADMAP.md) & [Milestone 3 Roadmap](docs/product/M3-ROADMAP.md)
- [Architecture Overview](docs/architecture/overview.md) & [Plugin Architecture](docs/architecture/plugin-architecture.md)
- [Database Schema Design](docs/database/schema-design.md) & [API Overview](docs/api/overview.md)

---

## Roadmap

- **Milestone 0 — Foundation** _(Completed)_: Monorepo, Drizzle migrations, health/readiness, worker queue, Plugin SDK contracts, Docker Compose, UI shell.
- **Milestone 1 — Authentication & Core** _(Completed)_: Protected bootstrap API (`UNINITIALIZED`/`INITIALIZED`), OIDC PKCE (`(issuer, subject)`), hashed sessions, CSRF, RBAC (`ADMIN`/`USER`), non-superuser PostgreSQL RLS (`oryven_app`), global catalog & personal library CRUD APIs.
- **Milestone 2 — Movies & End-to-End Personal Experience** _(Completed)_: Frontend onboarding/OIDC auth UI (`/setup`, `/onboarding`, login/logout), TMDB movie adapter, search, film details, personal library UI, append-only watch history & rewatch tracking. See [M2 Roadmap](docs/product/M2-ROADMAP.md).
- **Milestone 3 — TV Shows & Private Personal Collections** _(Completed)_: End-to-end TMDB TV show import, on-demand season/episode sync (with Season 0 Specials excluded from automatic completion), episodic watch/rewatch history, _Mark season watched_, _Next Up_, unified Library type filter, and RLS-protected private ordered collections. See [M3 Roadmap](docs/product/M3-ROADMAP.md).
- **Milestone 4 — Statistics, Goals, Portable Export & Registration Modes** _(Completed)_: Personal statistics (`/statistics`), watch streaks, yearly/monthly goals (`user_goals` with RLS), portable v1.0 JSON export (`/api/v1/export`), and configurable registration policies (`open`, `invite_only`, `approval_required`).
- **Milestone 5 — Local Community, Section Privacy, Polls & Moderation** _(Completed)_: Per-section privacy (`PD-026`, `PD-027`), `X-Robots-Tag: noindex, nofollow, noarchive` (`PD-028`), relations & strict reciprocal block (`PD-030`, `PD-031`), chronological & explainable ranked feed (`PD-032`), reviews/comments/reactions/collaborative lists/polls (`PD-033`–`PD-037`), and moderation reports/actions/appeals (`PD-038`, `PD-039`).
- **Milestone 6 — Out-of-Process Plugin Host** _(Completed)_: Manifest validation, explicit permission approval, revocable SHA-256 scoped tokens, UI extension points, worker event dispatch, and external plugin installation via GitHub/ZIP (`PD-042`).
- **Milestone 7 — Release Candidate `v1.0.0-rc.1`** _(Completed)_: Local username/email + password authentication & local bootstrap alongside OIDC (`PD-043`), versioned GHCR Docker release workflow, full RLS verification, E2E & Docker Compose live stack verification, Upgrade Guide, and [Release Readiness Report](docs/product/RELEASE-READINESS.md).
- **Release `v1.0.0`** _(Current)_: UI/UX redesign, WebSocket realtime sync, in-app core & plugin update system, complete API audit logging, unified Plugin SDK `0.2.0` & scaffolding, and rewritten public documentation (`imLolloTv/oryven-docs`).

---

## Branching & Release Model

- **`main`**: Stable release branch (`v1.0.0`, `v1.0.x`, etc.). Tagged releases publish `1.0.0`, `1.0`, and `latest` images on GHCR.
- **`develop`**: Active development branch for upcoming releases (`1.1.x`). Open all feature and bugfix Pull Requests against **`develop`**. Pushing to `develop` publishes unstable `:develop` images on GHCR.

---

## License

Oryven uses a **dual-license** strategy:

- **Oryven Core, Web, API, Worker & Internal Packages (`apps/*`, `packages/*` except `plugin-sdk`):** [`AGPL-3.0-only`](LICENSE)
- **Plugin SDK (`@oryven/plugin-sdk`):** [`Apache-2.0`](packages/plugin-sdk/LICENSE)
- **Third-party Plugins:** External out-of-process plugins developed against `@oryven/plugin-sdk` may choose any license independently.

See [License Strategy & Analysis](docs/architecture/license-analysis.md) for the rationale behind this choice.

## AI Disclosure

This project was designed, developed, and documented with the assistance of **Artificial Intelligence (AI)** tools, under human direction, review, and curation. Contributions, audits, and improvements from the community are always welcome!
