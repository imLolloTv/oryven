# Contributing to Oryven

Thank you for your interest in contributing to Oryven!

## Ground Rules

1. **No fake implementations:** Do not submit mocked behavior disguised as real functionality.
2. **Respect multi-user isolation:** Personal data tables must always scope queries and mutations to the authenticated user on the server.
3. **Strict typing & runtime validation:** Keep TypeScript strict, validate external inputs with Zod, and avoid `any`.
4. **No secrets or private infra:** Never commit `.env` files, tokens, private domains, or VPS configurations.

## Development Workflow

```sh
bun install
bun run lint
bun run typecheck
bun run test
bun run build
```

## Pull Requests

- Target the `main` branch.
- Keep PRs focused on a single concern or milestone item.
- Add or update Vitest / Playwright tests for behavioral changes.
- Update relevant documentation under `docs/` when changing contracts, schema, or env vars.
