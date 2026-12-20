# Contributing to Oryven

Thank you for your interest in contributing to Oryven!

## Ground Rules

1. **Core vs. Plugin separation:** Never modify Oryven Core to implement a plugin-specific feature. When a plugin needs a capability that core does not yet expose, add a generic, permission-gated capability to `@oryven/plugin-sdk` and the plugin runtime instead.
2. **No fake implementations:** Do not submit mocked behavior disguised as real functionality.
3. **Respect multi-user isolation:** Personal data tables must enforce PostgreSQL Row-Level Security (`oryven_app`) and scope queries/mutations to the authenticated user on the server. Whenever `withSystemBypassRls` is required for cross-user collaborative reads/writes, enforce explicit server-side authorization checks.
4. **Strict typing & runtime validation:** Keep TypeScript strict, validate external inputs with Zod, and avoid `any`.
5. **No secrets or private infra:** Never commit `.env` files, tokens, private domains, or production credentials.

## Branching Model

- **`develop`**: Active development branch for upcoming releases (`1.1.x`). **Open all feature and bugfix Pull Requests against `develop`.**
- **`main`**: Stable release branch (`v1.0.0`, `v1.0.x`). Reconciled from `develop` on release.

## Development Workflow

Format only the files you modified with Biome:

```sh
bunx biome check --write <modified-files>
```

Before opening a Pull Request against `develop`, run:

```sh
bun install
bun run i18n:check
bun run typecheck
bun run test
bun run build
```

## Pull Requests

- Target the **`develop`** branch (CI requires passing `Lint, Typecheck, Migrations, RLS & Tests, Build` — including empty-database migration verification — and `Playwright E2E (Web)`).
- Keep PRs focused on a single concern.
- Add or update Vitest / Playwright tests for behavioral changes.
- Update relevant documentation in `docs/` (and [`imLolloTv/oryven-docs`](https://github.com/imLolloTv/oryven-docs) for user-facing changes) when modifying contracts, schema, or environment variables.
