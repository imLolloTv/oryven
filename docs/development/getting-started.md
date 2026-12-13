# Getting Started (Development)

## Prerequisites

- **Bun** `1.3.x` or newer
- **Docker & Docker Compose** (for PostgreSQL and full-stack container runs)

## Setup

1. Clone the repository and copy environment configuration:

   ```sh
   cp .env.example .env
   ```
2. Install workspace dependencies:

   ```sh
   bun install
   ```
3. Start PostgreSQL for development:

   ```sh
   docker compose -f docker-compose.dev.yml up -d
   ```
4. Apply Drizzle migrations:

   ```sh
   bun run db:migrate
   ```
5. Start the services (in separate terminals):

   ```sh
   bun run dev:api
   bun run dev:worker
   bun run dev:web
   ```

- Frontend dev server: `http://localhost:5173` (proxies `/api`, `/health`, and `/ready` to `http://localhost:3001`)
- API server: `http://localhost:3001`
- OpenAPI JSON: `http://localhost:3001/api/v1/openapi.json`
- Worker health endpoint: `http://localhost:3002/health`

## Quality Checks

```sh
bun run lint
bun run typecheck
bun run build
```

### Unit, Integration & PostgreSQL RLS Tests

The Vitest suite includes PostgreSQL integration and Row Level Security (RLS) tests that require a running PostgreSQL 17 instance on `127.0.0.1:5432`. The production `docker-compose.yml` intentionally does **not** expose PostgreSQL on the host; use `docker-compose.dev.yml` for local development and testing:

```sh
docker compose -f docker-compose.dev.yml up -d
DATABASE_URL=postgres://oryven:oryven@127.0.0.1:5432/oryven \
  POSTGRES_APP_USER=oryven_app \
  POSTGRES_APP_PASSWORD=oryven_app_dev \
  bun run db:migrate
DATABASE_URL=postgres://oryven:oryven@127.0.0.1:5432/oryven \
  POSTGRES_APP_USER=oryven_app \
  POSTGRES_APP_PASSWORD=oryven_app_dev \
  bun run test
```

### Playwright E2E Tests

Playwright tests mock `/api/v1/**` routes and automatically start the Vite dev server on `http://127.0.0.1:5173` (override with `PLAYWRIGHT_BASE_URL` if testing an already running server):

```sh
bunx playwright install chromium
bun run test:e2e
```
