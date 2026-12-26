# Oryven

**Your media, your universe.**

Oryven is an open-source, self-hosted platform for organizing and tracking films, TV shows, and anime. It supports multiple users, personal libraries, watch history, collections, statistics, and plugins.

## Screenshots

These screenshots show the Oryven interface (`v1.2.0` is the upcoming release; `v1.1.0` is the previous stable release). The screenshots use TMDB metadata and artwork.

<p align="center">
  <img src="docs/assets/showcase/v1.1.0-preview/home-desktop.png" alt="Oryven home dashboard with Next Up and recent viewing activity" width="100%">
</p>

<p align="center">
  <img src="docs/assets/showcase/v1.1.0-preview/library-desktop.png" alt="Oryven library showing tracked films and series in a poster grid" width="49%">
  <img src="docs/assets/showcase/v1.1.0-preview/movie-detail-desktop.png" alt="Oryven film detail with artwork, rating, and watch history" width="49%">
</p>

<p align="center">
  <img src="docs/assets/showcase/v1.1.0-preview/discover-desktop.png" alt="Oryven Discover with trending TMDB titles" width="68%">
  <img src="docs/assets/showcase/v1.1.0-preview/home-mobile.png" alt="Oryven home dashboard on a mobile screen" width="27%">
</p>

## TMDB attribution

Movie and series artwork and metadata are provided by TMDB. Oryven uses the TMDB API but is not endorsed or certified by TMDB.

## Run locally

Requirements: [Bun](https://bun.sh/) and Docker.

```sh
cp .env.example .env
bun install
docker compose -f docker-compose.dev.yml up -d
bun run db:migrate
```

Start the API, worker, and web app in separate terminals:

```sh
bun run dev:api
bun run dev:worker
bun run dev:web
```

Open the local address printed by the web app. See [Getting Started](docs/development/getting-started.md) for setup details and [Docker Deployment](docs/development/docker-deployment.md) for a containerized installation.

## Documentation

- [Configuration](docs/development/environment.md)
- [OIDC setup](docs/development/oidc-setup.md)
- [Upgrade guide](docs/development/upgrade-guide.md)
- [Architecture](docs/architecture/overview.md)
- [Plugin development](docs/architecture/plugin-architecture.md)
- [API overview](docs/api/overview.md)
- [Privacy policy](docs/legal/PRIVACY_POLICY.md)
- [Terms of service](docs/legal/TERMS_OF_SERVICE.md)
- [External providers and sub-processor register](docs/legal/SUBPROCESSORS.md)
- [Security policy](SECURITY.md)
- [Contributing](CONTRIBUTING.md)

## License

Oryven core is licensed under [AGPL-3.0-only](LICENSE). The plugin SDK is licensed under [Apache-2.0](packages/plugin-sdk/LICENSE).

See [Third-Party Notices](THIRD_PARTY_NOTICES.md) for bundled fonts, icons, and provider artwork notes.
