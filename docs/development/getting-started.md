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
bun run test
bun run build
```
