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

## Web Push (PWA Notifications)

| Variable            | Required     | Default | Description                                                                                |
| ------------------- | ------------ | ------- | ------------------------------------------------------------------------------------------ |
| `VAPID_PUBLIC_KEY`  | For Web Push | —       | URL-safe Base64 VAPID public key exposed via `GET /api/v1/notifications/push/vapid-key`    |
| `VAPID_PRIVATE_KEY` | For Web Push | —       | URL-safe Base64 VAPID private key used by `apps/worker` to sign outbound Web Push messages |
| `VAPID_SUBJECT`     | For Web Push | —       | Contact URI for VAPID claims (e.g. `mailto:admin@example.com` or instance `https://` URL)  |

If `VAPID_PUBLIC_KEY` is unset, Web Push subscription is reported as unavailable (`supported: false`) and the UI disables device registration gracefully.

## Email & SMTP Configuration

Oryven **does not use `.env` variables for SMTP credentials**. Instead, outbound email is managed by administrators from the **Admin panel (`/admin`)** and persisted in PostgreSQL (`instance_email_settings`, singleton row `id = 1`), exposed exclusively to `ADMIN` / `OWNER` roles via:

- `GET /api/v1/admin/email/settings` — returns non-secret configuration plus boolean flags (`hasSmtpPassword`, `hasRelayApiKey`); credentials are never returned over the API.
- `PATCH /api/v1/admin/email/settings` — updates provider, host, port, TLS mode, sender, and credentials.
- `POST /api/v1/admin/email/test` — sends a test message and records `lastTestStatus` / `lastTestedAt` (`200` on delivery, `502` on failure).

### Supported Providers (`apps/api`)

| Provider     | Behavior                                                                                                                                                                                                                                     |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `disabled`   | Default. No outbound email is sent; `sendInstanceEmail()` returns `{ delivered: false, provider: "disabled" }`.                                                                                                                              |
| `smtp`       | Native RFC 5321 client (`apps/api/src/modules/email/service.ts`). Port `465` or `smtpSecure: true` uses Implicit TLS; port `587` upgrades via `STARTTLS` when advertised. Supports `AUTH PLAIN` and `AUTH LOGIN` with a 20 s socket timeout. |
| `http_relay` | Sends JSON (`from`, `fromName`, `to`, `subject`, `text`, `html`) via HTTPS `POST` to `relayUrl` with optional `Authorization: Bearer <relayApiKey>` (10 s timeout).                                                                          |

### Flows & Runtime Ownership

| Flow                                                                                        | Component     | Current Behavior                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Password reset (self-service)** (`POST /api/v1/auth/password-reset/request` & `/confirm`) | `apps/api`    | Generates a 30-minute single-use token (`auth_action_tokens`, SHA-256 hashed) and dispatches a localized reset link via `sendInstanceEmail()`. Always returns HTTP `200` to prevent account enumeration. |
| **Admin password reset** (`POST /api/v1/admin/users/:userId/password-reset`)                | `apps/api`    | Generates a 30-minute single-use reset token and emails the user if SMTP/relay is enabled; if email is disabled or the user has no email, returns the one-time reset URL to the admin as a fallback.     |
| **Welcome email** (`POST /api/v1/auth/register`)                                            | `apps/api`    | Sends a localized welcome email asynchronously when an active local account registers with an email address.                                                                                             |
| **Registration invites** (`POST /api/v1/admin/email/send-invite`)                           | `apps/api`    | Admins can optionally enter a recipient email when creating an invite to email the localized invitation link directly.                                                                                   |
| **Account approval / rejection** (`PATCH /api/v1/admin/users/:userId`)                      | `apps/api`    | Automatically sends a localized approval or rejection notice asynchronously when an admin updates a user's `approvalStatus`.                                                                             |
| **Admin test email** (`POST /api/v1/admin/email/test`)                                      | `apps/api`    | Synchronous delivery test; updates `lastTestStatus` and `lastTestedAt`.                                                                                                                                  |
| **External notification channels (`email_smtp`)**                                           | `apps/worker` | Configured separately per notification channel in `notification_channels` and delivered by `apps/worker` (`apps/worker/src/notifications.ts`).                                                           |

### Failure Handling & Security

- **Unconfigured / unreachable SMTP**: never crashes API requests. `sendInstanceEmail()` returns `{ delivered: false, provider, error }`; password reset fails silently to avoid leaking account existence, while admin test returns HTTP `502` with the diagnostic summary.
- **Retries**: `apps/api` performs single-attempt delivery (no background retry loop for interactive auth/test emails).
- **Logging**: only `{ provider, delivered, error }` is logged (`email.delivery_attempt`); passwords, API keys, reset tokens, and message bodies are never logged or returned by API responses.
