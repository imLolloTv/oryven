# API Overview

All application API endpoints are versioned under `/api/v1` and documented with OpenAPI 3.1 (`/api/v1/openapi.json`).

## Operational & System Endpoints (Public)

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Process liveness probe (`200 OK`) |
| `GET` | `/ready` | Readiness probe verifying PostgreSQL connectivity (`200` or `503`) |
| `GET` | `/api/v1/health` | Versioned liveness check |
| `GET` | `/api/v1/system` | Platform metadata, active/planned media types, module readiness, `telemetryEnabled` |
| `GET` | `/api/v1/openapi.json` | Machine-readable OpenAPI 3.1 specification |

## Bootstrap & Authentication (`/api/v1/bootstrap/*`, `/api/v1/auth/*`)

> **Note:** In Milestone 1, protected bootstrap is implemented via the API endpoints below and OIDC is configured via environment variables (`OIDC_*`). The `/setup` web UI and OIDC web setup wizard are not implemented yet.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/bootstrap/status` | Public | Instance initialization status (`UNINITIALIZED` / `INITIALIZED`) & OIDC status |
| `POST` | `/api/v1/bootstrap/start` | Setup Token | Validates one-time setup token (`403` / `409`) and returns OIDC bootstrap URL |
| `GET` | `/api/v1/auth/providers` | Public | OIDC availability & `publicRegistrationEnabled` status |
| `GET` | `/api/v1/auth/login` | Public | Initiates OIDC Authorization Code + PKCE redirect (requires `INITIALIZED`) |
| `GET` | `/api/v1/auth/callback` | Public | Validates state/nonce/PKCE, completes atomic bootstrap or `(issuer, subject)` login |
| `GET` | `/api/v1/auth/me` | Session | Current user profile & current session info |
| `GET` | `/api/v1/auth/sessions` | Session | Lists all active sessions for the authenticated user |
| `DELETE` | `/api/v1/auth/sessions/:sessionId` | Session | Revokes a single session owned by the caller |
| `POST` | `/api/v1/auth/logout` | Session | Revokes current session & clears cookie |
| `POST` | `/api/v1/auth/logout-all` | Session | Revokes all active sessions for the caller |

## Users & Admin (`/api/v1/users/*`, `/api/v1/admin/*`)

| Method | Path | Role | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/users/me` | Any | Authenticated user's profile |
| `PATCH` | `/api/v1/users/me` | Any | Update own `displayName` or `avatarUrl` |
| `GET` | `/api/v1/admin/users` | `ADMIN` | Paginated list of all instance users |
| `PATCH` | `/api/v1/admin/users/:userId` | `ADMIN` | Update user role/status (protects last active `ADMIN` with `409`) |

## Global Catalog (`/api/v1/catalog/*`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/catalog` | Session | Paginated search/filter across global catalog items |
| `GET` | `/api/v1/catalog/:mediaItemId` | Session | Fetch a global catalog item with external IDs & movie details |
| `POST` | `/api/v1/catalog` | Session | Create or resolve a deduplicated catalog item by `(provider, namespace, externalId)` |

## Personal Library (`/api/v1/library/*`)

All `/api/v1/library` routes derive `userId` strictly from the authenticated session, reject unknown fields such as `userId` (`400`), and execute inside a PostgreSQL RLS transaction (`withUserContext`).

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/library` | Session | Paginated list of caller's personal library entries (`status`, `inWatchlist` filters) |
| `POST` | `/api/v1/library` | Session | Add a catalog item to caller's library |
| `GET` | `/api/v1/library/:entryId` | Session | Get single library entry (`404` if not owned by caller) |
| `PATCH` | `/api/v1/library/:entryId` | Session | Update status, watchlist flag, rating (`0.0–10.0`), or notes |
| `DELETE` | `/api/v1/library/:entryId` | Session | Remove entry from caller's library |


## Security & Client Conventions

- **CSRF Protection (Browser Sessions):** Cookie-authenticated mutative requests (`POST`, `PUT`, `PATCH`, `DELETE`) enforce fail-closed CSRF checks verifying `Origin`, `Referer`, and `Sec-Fetch-Site` against `APP_URL` and `CORS_ORIGIN`. Requests missing verifiable origin headers are rejected with `403 FORBIDDEN`.
- **Non-Browser Clients:** CLI tools, scripts, and external integrations should authenticate using `Authorization: Bearer <sessionToken>` without sending browser cookies; Bearer-only requests are exempt from browser CSRF checks.
- **Rate Limiting:** Global rate limit (`RATE_LIMIT_MAX`) plus stricter auth/bootstrap rate limit (`AUTH_RATE_LIMIT_MAX`, default `20`) on `/api/v1/auth/login`, `/api/v1/auth/callback`, and `/api/v1/bootstrap/*`.
