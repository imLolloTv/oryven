# Oryven

**Your media, your universe.**

Oryven is an open-source, self-hosted, multi-user platform for organizing, cataloging, and tracking personal media consumption.

> **Project status:** Milestone 2 — Movies.
> Protected setup (`/setup`), OIDC PKCE authentication (`(issuer, subject)` via `OIDC_*` env vars), multi-user library CRUD with PostgreSQL RLS, TMDB movie search/import & movie detail pages, and append-only watch/rewatch history (`/history`, `media_activity`) are implemented. TV shows, anime, collections/deep statistics, social features, Ryot importer, and the telemetry collector remain planned for future milestones.

---

## Core Principles

- **Open source & transparent** — No paywalled features or artificial self-hosting limits.
- **Data ownership** — Your libraries, ratings, watch history, and collections belong to you.
- **Self-hosted first** — Zero mandatory cloud dependencies; runs via Docker Compose with PostgreSQL.
- **Modular monolith** — Clear domain boundaries without premature microservice overhead.
- **Multi-user isolation** — OIDC identity binding (`issuer` + `subject`) and server-side authorization.
- **Extensible by design** — Official TypeScript Plugin SDK, manifest validation, permission scopes, and out-of-process runtime model.

---

## Technology Stack

| Area | Technology |
| --- | --- |
| Runtime & Package Manager | Bun (`1.3.x`) |
| Language | TypeScript (strict) |
| Frontend | React 19, Vite, Tailwind CSS v4 |
| Backend | Hono + `@hono/zod-openapi` |
| Database & ORM | PostgreSQL 17 + Drizzle ORM |
| Validation & Docs | Zod + OpenAPI 3.1 |
| Background Jobs | PostgreSQL (`FOR UPDATE SKIP LOCKED`, no Redis in v1) |
| Testing | Vitest + Playwright |
| Deployment | Docker Compose |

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
│   ├── database/            # Drizzle ORM schema, client & versioned SQL migrations
│   ├── plugin-sdk/          # Official plugin manifest, permissions, events & lifecycle SDK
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
- [Product Decisions Log (`PD-001`–`PD-042`)](docs/product/PRODUCT-DECISIONS.md)
- [Milestone 2 Roadmap](docs/product/M2-ROADMAP.md) & [Milestone 3 Roadmap](docs/product/M3-ROADMAP.md)
- [Architecture Overview](docs/architecture/overview.md) & [Plugin Architecture](docs/architecture/plugin-architecture.md)
- [Database Schema Design](docs/database/schema-design.md) & [API Overview](docs/api/overview.md)

---

## Roadmap

- **Milestone 0 — Foundation** *(Completed)*: Monorepo, Drizzle migrations, health/readiness, worker queue, Plugin SDK contracts, Docker Compose, UI shell.
- **Milestone 1 — Authentication & Core** *(Completed)*: Protected bootstrap API (`UNINITIALIZED`/`INITIALIZED`), OIDC PKCE (`(issuer, subject)`), hashed sessions, CSRF, RBAC (`ADMIN`/`USER`), non-superuser PostgreSQL RLS (`oryven_app`), global catalog & personal library CRUD APIs.
- **Milestone 2 — Movies & End-to-End Personal Experience** *(Completed)*: Frontend onboarding/OIDC auth UI (`/setup`, `/onboarding`, login/logout), TMDB movie adapter, search, film details, personal library UI, append-only watch history & rewatch tracking. See [M2 Roadmap](docs/product/M2-ROADMAP.md).
- **Milestone 3 — TV Shows & Private Personal Collections** *(Completed)*: End-to-end TMDB TV show import, on-demand season/episode sync (with Season 0 Specials excluded from automatic completion), episodic watch/rewatch history, *Mark season watched*, *Next Up*, unified Library type filter, and RLS-protected private ordered collections. See [M3 Roadmap](docs/product/M3-ROADMAP.md).
- **Post-M3 — Anime, Deep Statistics & Exports**: AniList/extra providers, deep v1 stats (`PD-040` pending metric formulas), portable personal exports.
- **Post-M2 — Community Release**: Per-section privacy (`PD-026`, `PD-027`), no search indexing (`PD-028`), configurable registration (`PD-029`), relations & strict block (`PD-030`, `PD-031`), chronological + explainable feed (`PD-032`), reactions/reviews/collaborative lists/polls (`PD-033`–`PD-037`), full moderation (`PD-038`, `PD-039`).
- **Post-M2 — Plugin Runtime & Ecosystem**: Out-of-process Plugin Host, `oryven-plugin-streamvault`, dedicated Ryot importer plugin (`PD-042`), Jellyfin/Trakt, MCP & webhooks.

---

## License

Oryven uses a **dual-license** strategy:

- **Oryven Core, Web, API, Worker & Internal Packages (`apps/*`, `packages/*` except `plugin-sdk`):** [`AGPL-3.0-only`](LICENSE)
- **Plugin SDK (`@oryven/plugin-sdk`):** [`Apache-2.0`](packages/plugin-sdk/LICENSE)
- **Third-party Plugins:** External out-of-process plugins developed against `@oryven/plugin-sdk` may choose any license independently.

See [License Strategy & Analysis](docs/architecture/license-analysis.md) for the rationale behind this choice.
