# Oryven Repository & Agent Guidelines

## Core vs. Plugin Architecture Rule (Strict)

**Never modify the Oryven core to implement a plugin-specific feature.**

- **Plugin features live in plugins.** Examples that must **never** be implemented as feature-specific endpoints or logic in the core:
  - Watch Providers (`oryven-plugin-watch-providers`)
  - Discord webhook formatting/delivery (`oryven-plugin-discord`)
  - Custom ICS calendar feeds (`oryven-plugin-ics-calendar`)
  - Third-party importers (`oryven-plugin-ryot-importer`, `oryven-plugin-streamvault`)
  - External auth guards (`oryven-plugin-pangolin-guard`)
- **Extend the generic Plugin API when a capability is missing.** If a plugin needs something the core does not yet expose, add a **generic, permission-gated platform capability** to `@oryven/plugin-sdk` and the plugin runtime (`apps/api/src/modules/plugins/`), never the plugin's business logic:
  - Permission-gated custom HTTP routes (`api.routes` under `/api/v1/p/<pluginId>/*`)
  - Mediated host APIs that protect instance secrets (e.g., `tmdb.read` + `ctx.tmdb.get()` injects `TMDB_API_KEY` server-side without exposing it to plugins or browsers)
  - Generic domain event dispatching (`events` + `eventHandler` in `apps/api/src/modules/plugins/events-dispatcher.ts`)
  - Isolated plugin KV storage (`storage.read` / `storage.write`)
  - Declarative UI schema (`declarativeUi` / `@oryven/ui` design system components)

## Branching & Verification

- Open Pull Requests against `develop` (branch protection requires passing CI checks: `Lint, Typecheck, Migrations, RLS & Tests, Build` and `Playwright E2E (Web)`).
- Format only modified files (`bunx biome check --write <files>`) rather than running repo-wide formatting on Windows.
- Keep `packages/database/drizzle/0009_collections_rls.sql` and all PostgreSQL RLS policies intact; use explicit server-side authorization checks whenever `withSystemBypassRls` is required for cross-user collaborative reads/writes.
## Codebase Knowledge Graph (Graphify)

This repository includes a prebuilt [Graphify](https://github.com/Graphify-Labs/graphify) knowledge graph in `graphify-out/` (`graph.json`, `GRAPH_REPORT.md`, `graph.html`) with exclusions configured in `.graphifyignore`.

### How AI Agents Should Use It

- **Architecture & cross-file navigation:** Start by reading `graphify-out/GRAPH_REPORT.md` or querying `graphify-out/graph.json` (`graphify query "<question>"`, `graphify path "A" "B"`, `graphify explain "<symbol>"`) before doing broad multi-file scans.
- **Targeted lookups & edits:** Always verify exact implementation details in the underlying source files before editing. For single-file or known-symbol lookups, go straight to the source file.

### Install & Refresh

```bash
# Install once (if not already installed)
uv tool install graphifyy   # or: pip install graphifyy

# Incremental code graph refresh (AST-only, no LLM/API cost)
graphify update .
```
