# Modular Monolith Design

Each backend domain inside `apps/api/src/modules/` owns its routes, Zod schemas, application services, and authorization checks.

## Module Map

| Module          | Target Milestone            | Responsibility                                                                                                                                                                                                  |
| --------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `health`        | M0 _(Implemented)_          | Liveness (`/health`), PostgreSQL readiness (`/ready`), `/api/v1/system`                                                                                                                                         |
| `auth`          | M1 _(Backend Implemented)_  | Protected bootstrap (`UNINITIALIZED`/`INITIALIZED`), OIDC PKCE login/callback, hashed sessions, logout                                                                                                          |
| `authorization` | M1 _(Implemented)_          | Role checks (`ADMIN`/`USER`), CSRF fail-closed protection, resource ownership enforcement                                                                                                                       |
| `users`         | M1 _(Implemented)_          | User profiles, registration gating, admin user management                                                                                                                                                       |
| `catalog`       | M1–M2 _(Base M1 / TMDB M2)_ | Global media catalog deduplication, external IDs, assets, genres, people                                                                                                                                        |
| `movies`        | M2                          | Movie-specific metadata and TMDB adapter integration                                                                                                                                                            |
| `library`       | M1–M2 _(API M1 / UI M2)_    | Personal `user_media` entries, status, watchlist, 0–10 rating, notes                                                                                                                                            |
| `activity`      | M2                          | Append-only watch history & rewatch events                                                                                                                                                                      |
| `collections`   | M3+                         | Ordered personal lists/collections                                                                                                                                                                              |
| `reviews`       | Post-M2                     | Personal notes/reviews and separate social reviews (`PD-033`)                                                                                                                                                   |
| `statistics`    | Post-M2                     | Deep v1 consumption stats, genres, formats, goals & streaks (`PD-040`)                                                                                                                                          |
| `community`     | Post-M2 Community Release   | Local profiles (per-section privacy), relations, feed, reactions, polls (`PD-039`)                                                                                                                              |
| `moderation`    | Post-M2 Community Release   | Reports, appeals, audit log, anti-spam & rate limiting (`PD-038`)                                                                                                                                               |
| `integrations`  | Post-M2                     | Provider configuration & synchronization state                                                                                                                                                                  |
| `imports`       | Post-M2 (Plugin)            | Import API contracts; external library migrations delivered as dedicated plugins (`PD-042`)                                                                                                                     |
| `exports`       | Post-M2                     | Portable user data exports                                                                                                                                                                                      |
| `plugins`       | Post-M2 _(Implemented)_     | In-process admin-approved route & event handlers, manifest validation, permission grants & scoped-token out-of-process API (`/api/v1/plugins/self/*`); full out-of-process handler isolation is a future target |

## Future Media Categories

Category modules (`tv_shows`, `anime`, `manga`, `books`, `audiobooks`, `games`, `music`, `podcasts`) are intentionally excluded from Milestone 0–2. Priority post-M2 categories are `tv_shows` (season/episode tracking) and `anime` (`PD-007`), each with dedicated detail and progress rules rather than forcing incompatible progress semantics into an over-abstracted generic table.
