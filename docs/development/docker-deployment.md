# Docker Deployment Guide

Oryven ships with a self-contained `docker-compose.yml` running four services on an isolated internal bridge network (`oryven-internal`):

- `oryven-postgres` (PostgreSQL 17, **never exposed publicly**)
- `oryven-api` (Hono + OpenAPI backend)
- `oryven-worker` (PostgreSQL job queue worker)
- `oryven-web` (Nginx serving the React SPA and proxying `/api/`, `/health`, `/ready`)

## Quick Deploy

1. Create `.env` from `.env.example` and set strong credentials:

   ```sh
   cp .env.example .env
   ```
2. Build and start the stack:

   ```sh
   docker compose up -d --build
   ```
3. Run database migrations:

   ```sh
   docker compose exec -T oryven-api bun ./dist/migrate.js
   ```
4. Verify health:

   ```sh
   curl -fsS http://127.0.0.1:8080/health
   curl -fsS http://127.0.0.1:8080/ready
   ```

## Reverse Proxy Integration (Pangolin, Traefik, Caddy, Nginx)

By default `oryven-web` binds to `${ORYVEN_BIND_ADDRESS:-127.0.0.1}:${ORYVEN_PORT:-8080}:80`.

- Place any external reverse proxy (such as Pangolin/Newt, Caddy, Traefik, or host Nginx) in front of `127.0.0.1:8080` to terminate TLS.
- Update `APP_URL` and `CORS_ORIGIN` in `.env` to match your public HTTPS domain.
- Oryven has **no hard dependency** on any specific reverse proxy or tunnel solution.

## Backups

Use the controlled backup helper:

```sh
./infrastructure/scripts/backup-db.sh ./backups 14
```
