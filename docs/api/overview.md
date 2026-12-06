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

> **Note:** Protected bootstrap is available via `/setup` in the web UI and the API endpoints below. OIDC provider settings remain configured via environment variables (`OIDC_*`).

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
| `GET` | `/api/v1/library` | Session | Paginated list of caller's personal library entries (`mediaType`, `status`, `inWatchlist`, `q`, `sort` filters + joined `mediaItem` summary & TV `progress`) |
| `POST` | `/api/v1/library` | Session | Add a catalog item to caller's library |
| `GET` | `/api/v1/library/:entryId` | Session | Get single library entry (`404` if not owned by caller) |
| `PATCH` | `/api/v1/library/:entryId` | Session | Update status, watchlist flag, rating (`0.0–10.0`), or notes |
| `DELETE` | `/api/v1/library/:entryId` | Session | Remove entry from caller's library |

## Movies & TMDB Discovery (`/api/v1/movies/*`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/movies/search` | Session | Search TMDB movies (`q`, `page`, optional `year`), annotating matches already imported locally + TMDB attribution |
| `GET` | `/api/v1/movies/tmdb/:tmdbId` | Session | Fetch live TMDB movie preview with genres, directors, and top 15 cast |
| `POST` | `/api/v1/movies/tmdb/:tmdbId/import` | Session | Idempotently persist TMDB movie, external IDs, genres, and credits into global catalog tables |
| `GET` | `/api/v1/movies/:mediaItemId` | Session | Get full local movie detail (`item`, `genres`, `directors`, `cast`), caller's `libraryEntry`, and caller's watch count & recent watches |

## Unified Discover & TV Shows (`/api/v1/discover/*`, `/api/v1/tv/*`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/discover/search` | Session | Search TMDB movies & TV series (`q`, `type`, `page`, `year`), annotating `localMediaItemId` |
| `GET` | `/api/v1/discover/trending` | Session | Trending TMDB movies & TV series (`type`, `page`), annotating `localMediaItemId` |
| `GET` | `/api/v1/tv/tmdb/:tmdbId` | Session | Read-only TMDB TV show preview with genres, creators, cast, and `localMediaItemId` |
| `POST` | `/api/v1/tv/tmdb/:tmdbId/import` | Session | Concurrency-safe, idempotent import of TMDB TV show, genres, credits, and season summaries into global catalog |
| `GET` | `/api/v1/tv/:mediaItemId` | Session | Local TV show detail, seasons, `libraryEntry`, and regular-episode progress (excluding Season 0 Specials from denominator) |
| `GET` | `/api/v1/tv/:mediaItemId/seasons/:seasonNumber` | Session | On-demand season episode sync & per-episode watch counts |
| `POST` | `/api/v1/tv/:mediaItemId/seasons/:seasonNumber/watch` | Session | Mark all episodes in a season watched (syncs episodes on demand and recalculates TV library status) |

## Append-Only Watch History & Next Up (`/api/v1/activity/*`)

All `/api/v1/activity` routes derive `userId` strictly from the authenticated session, reject forged `userId` (`400`), and execute inside PostgreSQL RLS transactions on `media_activity`.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/activity` | Session | Paginated chronological watch timeline for the caller (`mediaItemId` filter optional, includes `episode` summary for TV logs) |
| `POST` | `/api/v1/activity` | Session | Append a movie or episode watch/rewatch (`mediaItemId`, optional `tvEpisodeId`, `watchedAt`, auto/explicit `isRewatch`, `notes`, `idempotencyKey`, `markCompleted`) |
| `GET` | `/api/v1/activity/next-up` | Session | Caller's in-progress TV series paired with next unwatched regular episode (`seasonNumber > 0`) |
| `PATCH` | `/api/v1/activity/:activityId` | Session | Update watch timestamp, `isRewatch`, or notes (`404` if not owned by caller) |
| `DELETE` | `/api/v1/activity/:activityId` | Session | Delete a single watch event (`404` if not owned by caller) |

## Private Personal Collections (`/api/v1/collections/*`)

All `/api/v1/collections` routes enforce `visibility = 'private'`, derive `userId` strictly from `getAuthContext(c)`, and execute inside PostgreSQL RLS transactions on `collections` and `collection_items`.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/collections` | Session | List caller's private collections with item counts and preview posters |
| `POST` | `/api/v1/collections` | Session | Create a private collection (`name`, optional `description`) |
| `GET` | `/api/v1/collections/:collectionId` | Session | Get a private collection and its manually ordered media items |
| `PATCH` | `/api/v1/collections/:collectionId` | Session | Rename or update description of a private collection |
| `DELETE` | `/api/v1/collections/:collectionId` | Session | Delete a private collection owned by caller |
| `POST` | `/api/v1/collections/:collectionId/items` | Session | Append a local catalog movie or TV show (`409` on duplicate) |
| `PATCH` | `/api/v1/collections/:collectionId/items/reorder` | Session | Persist manual item ordering (`itemIds` exact permutation) |
| `DELETE` | `/api/v1/collections/:collectionId/items/:itemId` | Session | Remove item and re-compact item positions |


## Security & Client Conventions

- **CSRF Protection (Browser Sessions):** Cookie-authenticated mutative requests (`POST`, `PUT`, `PATCH`, `DELETE`) enforce fail-closed CSRF checks verifying `Origin`, `Referer`, and `Sec-Fetch-Site` against `APP_URL` and `CORS_ORIGIN`. Requests missing verifiable origin headers are rejected with `403 FORBIDDEN`.
- **Non-Browser Clients:** CLI tools, scripts, and external integrations should authenticate using `Authorization: Bearer <sessionToken>` without sending browser cookies; Bearer-only requests are exempt from browser CSRF checks.
- **Rate Limiting:** Global rate limit (`RATE_LIMIT_MAX`) plus stricter auth/bootstrap rate limit (`AUTH_RATE_LIMIT_MAX`, default `20`) on `/api/v1/auth/login`, `/api/v1/auth/callback`, and `/api/v1/bootstrap/start`.
