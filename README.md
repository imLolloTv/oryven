# Oryven

**Your media, your universe.**

Oryven is an open-source, self-hosted media tracking platform for people who want one place to organize what they watch, keep track of their progress, and share their interests with a community they control.

Track **movies, TV shows, and anime** with personal libraries, detailed watch history, statistics, collections, a release calendar, and an extensible plugin system. Oryven is multi-user by design and keeps each installation independent: your data belongs to your instance.

<p align="center">
  <a href="https://github.com/imLolloTv/oryven/releases"><img src="https://img.shields.io/github/v/release/imLolloTv/oryven?display_name=tag&label=release" alt="Latest release"></a>
  <a href="https://github.com/imLolloTv/oryven/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--only-blue.svg" alt="AGPL-3.0-only license"></a>
  <a href="https://github.com/imLolloTv/oryven/actions"><img src="https://img.shields.io/github/actions/workflow/status/imLolloTv/oryven/ci.yml?branch=main&label=CI" alt="CI status"></a>
  <a href="https://github.com/imLolloTv/oryven/stargazers"><img src="https://img.shields.io/github/stars/imLolloTv/oryven?style=flat" alt="GitHub stars"></a>
</p>

## What you can do with Oryven

### Track your media

- Discover movies and TV shows, and organize anime in the same catalog.
- Keep a personal library with statuses, watchlists, ratings, and private notes.
- Track seasons and individual episodes, including rewatches and playback progress.
- Browse an append-only watch history and pick up where you left off with **Next Up**.
- Explore recommendations, trending titles, posters, backdrops, cast, and localized metadata.

### Understand your habits

- View personal watch-time estimates, activity timelines, rating distributions, genre breakdowns, and streaks.
- Set personal goals and follow your progress.
- Use the release calendar with agenda and month views, plus personal reminders.
- Export and restore your account data with portable JSON backups.

### Share with your instance community

- Create a profile and connect with people on the same Oryven instance.
- Follow users, manage friendships, and control follower approval.
- Choose privacy settings for profile, library, activity, reviews, collections, and statistics.
- Share reviews, comments, reactions, collaborative collections, and polls.
- Use chronological or ranked feeds, with reporting and moderation tools.

Community access is instance-scoped. Oryven does not provide a global social network across installations, and private personal data is not made public by default.

### Extend Oryven with plugins

- Install and manage plugins from the administration interface.
- Grant explicit, scoped permissions and manage plugin lifecycle and updates.
- Use plugin-provided pages, navigation items, dashboard widgets, and media actions.
- Integrate external services without giving plugins direct database access.

The plugin platform is built around the versioned API and `@oryven/plugin-sdk`. Plugins run out of process and use scoped credentials. See the [plugin architecture](https://github.com/imLolloTv/oryven/blob/main/docs/architecture/plugin-architecture.md).

## Screenshots

<p align="center">
  <img src="docs/assets/showcase/v1.1.0-preview/home-desktop.png" alt="Oryven home dashboard with Next Up and recent viewing activity" width="100%">
</p>
<p align="center">
  <img src="docs/assets/showcase/v1.1.0-preview/library-desktop.png" alt="Oryven library with tracked movies and TV shows" width="49%">
  <img src="docs/assets/showcase/v1.1.0-preview/movie-detail-desktop.png" alt="Oryven movie detail page" width="49%">
</p>
<p align="center">
  <img src="docs/assets/showcase/v1.1.0-preview/discover-desktop.png" alt="Oryven Discover page" width="68%">
  <img src="docs/assets/showcase/v1.1.0-preview/home-mobile.png" alt="Oryven mobile home dashboard" width="27%">
</p>

## Highlights in v1.1.0

The latest release focuses on a refreshed visual identity, more responsive interactions, accessibility, and authentication improvements.

- Projection-Room Warm Obsidian visual identity with 35mm Edge-Code Amber accents.
- Redesigned mobile navigation and refined motion and custom controls.
- Targeted realtime updates across the dashboard, library, and media detail pages.
- Faster frontend bundles, reduced loading overhead, and improved image delivery.
- WCAG 2.2 AA accessibility improvements (Lighthouse 100/100 in the release QA).
- Passwordless magic-link sign-in, local password management, and expanded account settings.
- Stronger plugin capabilities, self-hosted plugin fonts, and improved plugin installation.
- Additional privacy, authorization, moderation, and authentication hardening.

See the full [v1.1.0 changelog](CHANGELOG.md) and [all releases](https://github.com/imLolloTv/oryven/releases).

## Quick start — Docker

The recommended deployment path is Docker Compose. Oryven runs as four main services: web, API, background worker, and PostgreSQL. The database is kept on an internal Docker network; the web service binds to localhost by default so you can put your preferred reverse proxy in front of it.

1. Clone the repository and prepare the environment:

   ```sh
   git clone https://github.com/imLolloTv/oryven.git
   cd oryven
   cp .env.example .env
   ```

2. Edit `.env` and set strong, unique values for at least `POSTGRES_PASSWORD` and `POSTGRES_APP_PASSWORD`. Set the release version:

   ```dotenv
   ORYVEN_VERSION=1.1.0
   ```

   Configure `APP_URL`, `CORS_ORIGIN`, and `TMDB_API_KEY` as appropriate for your instance. OIDC is optional; local account authentication is available without an external identity provider.

3. Start Oryven:

   ```sh
   docker compose -f docker-compose.prod.yml up -d
   ```

   The production Compose stack runs the dedicated migration container before starting the API and worker.

4. Open `http://localhost:8080` (or the URL configured through your reverse proxy) and complete the initial setup.

For upgrades, backups, reverse proxy configuration, and operational details, follow the [Docker Deployment Guide](https://github.com/imLolloTv/oryven/blob/main/docs/development/docker-deployment.md). Always take a database and storage backup before upgrading.

### Configuration notes

- **TMDB:** Configure a TMDB API key or Read Access Token to enable TMDB metadata and discovery.
- **OIDC:** Optional. Configure `OIDC_ISSUER_URL` and `OIDC_CLIENT_ID` to enable an external OpenID Connect provider alongside local sign-in.
- **Email:** SMTP or an HTTP relay can be configured from the Admin interface for magic links, account flows, and notifications.
- **Web Push:** Configure VAPID keys to enable browser/PWA push notifications.
- **Telemetry:** Oryven includes a minimized anonymous instance heartbeat that is enabled by default and can be disabled with `TELEMETRY_ENABLED=false`. It does not collect personal library content or watch history. See the [privacy policy](https://github.com/imLolloTv/oryven/blob/main/docs/legal/PRIVACY_POLICY.md).

See the [environment reference](https://github.com/imLolloTv/oryven/blob/main/docs/development/environment.md) for all options.

## Development

### Requirements

- [Bun](https://bun.sh/) 1.3.x or newer
- [Docker](https://www.docker.com/) and Docker Compose
- PostgreSQL 17+ for local development and integration tests

### Run from source

```sh
git clone https://github.com/imLolloTv/oryven.git
cd oryven
cp .env.example .env
bun install
docker compose -f docker-compose.dev.yml up -d
bun run db:migrate
```

Start the services in separate terminals:

```sh
bun run dev:api
bun run dev:worker
bun run dev:web
```

The Vite frontend is available at `http://localhost:5173`, the API at `http://localhost:3001`, and the OpenAPI specification at `http://localhost:3001/api/v1/openapi.json`.

### Quality checks

```sh
bun run lint
bun run i18n:check
bun run typecheck
bun run test
bun run build
bun run test:e2e
```

Database integration and RLS tests require the development PostgreSQL instance. See the [Getting Started guide](https://github.com/imLolloTv/oryven/blob/main/docs/development/getting-started.md) for the complete test setup.

## Documentation

- [Getting Started](https://github.com/imLolloTv/oryven/blob/main/docs/development/getting-started.md)
- [Docker Deployment](https://github.com/imLolloTv/oryven/blob/main/docs/development/docker-deployment.md)
- [Environment Variables](https://github.com/imLolloTv/oryven/blob/main/docs/development/environment.md)
- [OIDC Setup](https://github.com/imLolloTv/oryven/blob/main/docs/development/oidc-setup.md)
- [Architecture Overview](https://github.com/imLolloTv/oryven/blob/main/docs/architecture/overview.md)
- [Plugin Architecture](https://github.com/imLolloTv/oryven/blob/main/docs/architecture/plugin-architecture.md)
- [API Overview](https://github.com/imLolloTv/oryven/blob/main/docs/api/overview.md)
- [Upgrade Guide](https://github.com/imLolloTv/oryven/blob/main/docs/development/upgrade-guide.md)
- [User documentation](https://github.com/imLolloTv/oryven-docs)
- [Changelog](CHANGELOG.md)
- [Contributing](CONTRIBUTING.md)
- [Security Policy](SECURITY.md)

## Technology

- **Frontend:** React, Vite, TypeScript, Tailwind CSS, shared Oryven UI system
- **Backend:** Bun, Hono, Zod, OpenAPI 3.1
- **Database:** PostgreSQL with Drizzle ORM and Row-Level Security
- **Background processing:** PostgreSQL-backed job queue and transactional outbox
- **Testing:** Vitest and Playwright
- **Deployment:** Docker Compose

Oryven is designed as a modular monolith. It does not require Redis, Kubernetes, or a separately deployed microservices stack.

## Privacy and security

Oryven is designed for self-hosting and multi-user isolation:

- Personal data is scoped to the authenticated user and protected with PostgreSQL Row-Level Security.
- The runtime database role is a non-superuser and does not bypass RLS.
- Authentication supports local credentials and optional OIDC.
- Plugin permissions are explicit, scoped, and revocable.
- Community visibility is controlled per section, with private defaults for personal data.
- Anonymous Internet access to instance content is not supported.

Please report security vulnerabilities privately through [GitHub Security Advisories](https://github.com/imLolloTv/oryven/security/advisories/new), rather than opening a public issue.

## License

- Oryven core is licensed under [GNU Affero General Public License v3.0 only](LICENSE).
- `@oryven/plugin-sdk` is licensed under [Apache License 2.0](packages/plugin-sdk/LICENSE).
- Third-party plugins may use their own licenses, subject to their own terms and applicable integration requirements.

## Acknowledgements

Movie and TV metadata and artwork are provided by [TMDB](https://www.themoviedb.org/). Oryven uses the TMDB API but is not endorsed or certified by TMDB.

Anime metadata is provided through [AniList](https://anilist.co/).

---

<p align="center">
  Made for your media universe.
</p>
