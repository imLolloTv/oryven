# Environment Variables Reference

All runtime environment variables are validated at startup via `@oryven/config` using Zod. Invalid or missing required variables fail fast with clear diagnostics (without printing secret values).

## Core & Web

| Variable      | Required | Default                 | Description                                     |
| ------------- | -------- | ----------------------- | ----------------------------------------------- |
| `NODE_ENV`    | No       | `development`           | `development`, `test`, or `production`          |
| `LOG_LEVEL`   | No       | `info`                  | `debug`, `info`, `warn`, or `error`             |
| `APP_VERSION` | No       | `0.1.0-m2`              | Version reported by health and system endpoints |
| `APP_URL`     | No       | `http://localhost:8080` | External public URL of Oryven                   |
| `CORS_ORIGIN` | No       | `http://localhost:5173` | Comma-separated allowed CORS origins            |

## PostgreSQL

| Variable                | Required | Default                | Description                                                                                     |
| ----------------------- | -------- | ---------------------- | ----------------------------------------------------------------------------------------------- |
| `POSTGRES_DB`           | Docker   | `oryven`               | PostgreSQL database name                                                                        |
| `POSTGRES_USER`         | Docker   | `oryven`               | PostgreSQL owner/migrator role (used by `oryven-postgres` and `oryven-migrate` only)            |
| `POSTGRES_PASSWORD`     | Docker   | `oryven`               | PostgreSQL owner password (change in production)                                                |
| `POSTGRES_APP_USER`     | Docker   | `oryven_app`           | Non-superuser runtime role (`NOSUPERUSER NOBYPASSRLS`) used by `oryven-api` and `oryven-worker` |
| `POSTGRES_APP_PASSWORD` | Docker   | `oryven_app_change_me` | Password configured for `POSTGRES_APP_USER` by the migrator                                     |
| `DATABASE_URL`          | **Yes**  | —                      | PostgreSQL connection URI (`postgres://oryven_app:...@host:5432/oryven`)                        |

## API (`apps/api`)

| Variable                      | Required  | Default                           | Description                                                                                                                                   |
| ----------------------------- | --------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `API_HOST`                    | No        | `0.0.0.0`                         | HTTP bind host                                                                                                                                |
| `API_PORT`                    | No        | `3001`                            | HTTP bind port                                                                                                                                |
| `PUBLIC_REGISTRATION_ENABLED` | No        | `false`                           | Controls whether new OIDC users can self-register after admin bootstrap                                                                       |
| `ORYVEN_SETUP_TOKEN`          | No        | —                                 | Optional pre-seeded setup token (min 24 chars); auto-generated into `ORYVEN_DATA_DIR/setup-token.txt` if unset                                |
| `ORYVEN_DATA_DIR`             | No        | `./storage`                       | Directory for local instance files such as `setup-token.txt` (`/var/lib/oryven` in Docker)                                                    |
| `AUTH_RATE_LIMIT_MAX`         | No        | `20`                              | Stricter per-window rate limit for `/api/v1/auth/login`, `/callback`, and `/bootstrap/*`                                                      |
| `TELEMETRY_ENABLED`           | No        | `true`                            | Enables opt-out anonymous instance telemetry (`false` disables)                                                                               |
| `TELEMETRY_ENDPOINT`          | No        | —                                 | Optional collector URL override (collector unimplemented in M0–M2; future hardcoded collector default will remain non-blocking & fail-silent) |
| `TMDB_API_KEY`                | For TMDB  | —                                 | TMDB v3 API key or v4 Read Access Token for movie search and metadata import (`503` if unset)                                                 |
| `TMDB_API_BASE_URL`           | No        | `https://api.themoviedb.org/3`    | TMDB REST API base URL                                                                                                                        |
| `TMDB_IMAGE_BASE_URL`         | No        | `https://image.tmdb.org/t/p`      | TMDB image CDN base URL for posters, backdrops, and cast photos                                                                               |
| `TMDB_REQUEST_TIMEOUT_MS`     | No        | `8000`                            | Request timeout in milliseconds for outbound TMDB API calls                                                                                   |
| `OIDC_ISSUER_URL`             | For login | —                                 | OIDC provider discovery issuer URL                                                                                                            |
| `OIDC_CLIENT_ID`              | For login | —                                 | OIDC client ID                                                                                                                                |
| `OIDC_CLIENT_SECRET`          | Optional  | —                                 | OIDC client secret (omit for public PKCE clients)                                                                                             |
| `OIDC_REDIRECT_URI`           | No        | `${APP_URL}/api/v1/auth/callback` | OIDC callback URL                                                                                                                             |
| `OIDC_SCOPES`                 | No        | `openid profile email`            | OIDC requested scopes                                                                                                                         |
| `SESSION_COOKIE_NAME`         | No        | `oryven_session`                  | Name of the HTTP-only session cookie                                                                                                          |
| `SESSION_TTL_SECONDS`         | No        | `604800`                          | Session lifetime in seconds (300 to 2592000)                                                                                                  |
| `SESSION_COOKIE_SECURE`       | No        | `NODE_ENV === "production"`       | Force `Secure` attribute on session cookie (`true`/`false`)                                                                                   |
| `RATE_LIMIT_MAX`              | No        | `120`                             | Max requests per client per window                                                                                                            |
| `RATE_LIMIT_WINDOW_MS`        | No        | `60000`                           | Rate limit window in milliseconds                                                                                                             |

## Worker (`apps/worker`)

| Variable                     | Required | Default           | Description                                |
| ---------------------------- | -------- | ----------------- | ------------------------------------------ |
| `WORKER_ID`                  | No       | `oryven-worker-1` | Identifier stored in `job_queue.locked_by` |
| `WORKER_POLL_INTERVAL_MS`    | No       | `2000`            | Queue polling interval in ms               |
| `WORKER_CONCURRENCY`         | No       | `2`               | Max concurrent jobs per worker (1–32)      |
| `WORKER_HEALTH_HOST`         | No       | `0.0.0.0`         | Health endpoint bind host                  |
| `WORKER_HEALTH_PORT`         | No       | `3002`            | Health endpoint port                       |
| `WORKER_SHUTDOWN_TIMEOUT_MS` | No       | `15000`           | Graceful drain timeout on SIGINT/SIGTERM   |
