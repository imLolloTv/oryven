# Modular Monolith Design

Each backend domain inside `apps/api/src/modules/` owns its routes, Zod schemas, application services, and authorization checks.

## Module Map

| Module | Target Milestone | Responsibility |
| --- | --- | --- |
| `health` | M0 *(Active)* | Liveness (`/health`), PostgreSQL readiness (`/ready`), `/api/v1/system` |
| `auth` | M1 | OIDC login/callback, secure HTTP-only sessions, logout |
| `authorization` | M1 | Role checks (`ADMIN` / `USER`), resource ownership enforcement |
| `users` | M1 | User profiles, registration gating |
| `catalog` | M1–M2 | Global media catalog deduplication, external IDs, assets, genres, people |
| `movies` | M2 | Movie-specific metadata and TMDB adapter integration |
| `library` | M1–M2 | Personal `user_media` entries, status, watchlist, 0–10 rating, notes |
| `activity` | M2 | Append-only watch history & rewatch events |
| `collections` | M3 | Ordered personal collections |
| `reviews` | M2–M3 | Long-form personal reviews |
| `statistics` | M3 | Personal consumption stats & timelines |
| `integrations` | M5 | Provider configuration & synchronization state |
| `imports` | M6 | Idempotent library importers (including future Ryot importer) |
| `exports` | M6 | Portable user data exports |
| `plugins` | M4 | Plugin installation, manifest validation, permission grants & outbox dispatch |

## Future Media Categories

Category modules (`tv_shows`, `anime`, `manga`, `books`, `audiobooks`, `games`, `music`, `podcasts`) are intentionally excluded from Milestone 0–2. When added later, each category gets dedicated detail and progress rules rather than forcing incompatible progress semantics into an over-abstracted generic table.
