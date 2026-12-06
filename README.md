# Oryven

**Your media, your universe.**

Oryven is an open-source, self-hosted, multi-user platform for organizing, cataloging, and tracking personal media consumption.

> **Project status:** Milestone 1 — Authentication & Core.
> Backend APIs for protected bootstrap (`UNINITIALIZED` → `INITIALIZED`), OIDC PKCE authentication (`(issuer, subject)` binding via env configuration), hashed server-side sessions, RBAC (`ADMIN`/`USER`), registration gating, global catalog deduplication, and multi-user library CRUD with PostgreSQL RLS are implemented. The `/setup` bootstrap web UI, OIDC web setup wizard, and TMDB movie tracking are not implemented yet.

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

## Roadmap

- **Milestone 0 — Foundation** *(Current)*: Monorepo, Drizzle migrations, health/readiness, worker queue, Plugin SDK contracts, Docker Compose, UI shell.
- **Milestone 1 — Authentication & Core**: OIDC authentication, sessions, RBAC (`ADMIN`/`USER`), multi-user isolation, global catalog & personal library CRUD.
- **Milestone 2 — Movies**: TMDB adapter, search, film details, watchlist, statuses, 0–10 ratings, notes, append-only watch history & rewatches.
- **Milestone 3 — User Experience**: Collections, statistics, timelines, filters, PWA & UI extension points.
- **Milestone 4 — Plugin Runtime & SDK**: Out-of-process Plugin Manager, permission enforcement, transactional outbox delivery, scheduled plugin jobs.
- **Milestone 5 — First-party Integrations**: `oryven-plugin-streamvault`, Jellyfin, Trakt.
- **Milestone 6 — Ryot Migration & Ecosystem**: Real-export-backed Ryot importer, plugin registry, MCP, webhooks & exports.

---

## License

Oryven uses a **dual-license** strategy:

- **Oryven Core, Web, API, Worker & Internal Packages (`apps/*`, `packages/*` except `plugin-sdk`):** [`AGPL-3.0-only`](LICENSE)
- **Plugin SDK (`@oryven/plugin-sdk`):** [`Apache-2.0`](packages/plugin-sdk/LICENSE)
- **Third-party Plugins:** External out-of-process plugins developed against `@oryven/plugin-sdk` may choose any license independently.

See [License Strategy & Analysis](docs/architecture/license-analysis.md) for the rationale behind this choice.
