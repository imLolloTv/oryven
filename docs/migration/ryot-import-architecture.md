# Ryot Migration Architecture (Planned — Dedicated Plugin Post-M2)

Complete, lossless migration from Ryot is a strategic requirement for Oryven.

> **Product Decision (`PD-042`):** Per the Cycle 2 Product Baseline, Ryot import will be implemented as a **dedicated plugin** after the first usable release of Oryven, consuming official `/api/v1` endpoints and `@oryven/plugin-sdk` rather than embedding Ryot-specific formats in Oryven Core or touching the database directly.
>
> **Important:** The Ryot importer plugin is **NOT** implemented in Milestone 0–2. Per project engineering rules, no Ryot export schema is invented or guessed here. Concrete parsing will begin only after inspecting real Ryot export files and documenting version differences.

## Architectural Contract (`@oryven/shared`)

`packages/shared/src/media.ts` defines the `MediaImporter<TSourceInput>` interface with:

- `dryRun(input)` → returns `ImportDryRunReport` (detected items, activities, collections, unsupported entities, and non-destructive validation issues).
- `execute(input, { userId, idempotencyKey, resumeFromCheckpoint })` → returns `ImportExecutionResult` with duplicate skipping and error tracking.

## Mandatory Guarantees for Future Plugin Implementation

1. **Zero source mutation:** Imports read source exports strictly read-only.
2. **Idempotency & deduplication:** Every imported entity/activity carries deterministic idempotency keys (`source + external_id + timestamp` / source record ID) so re-running or resuming an import never duplicates watch history.
3. **Resumability & error reporting:** Backed by `import_jobs` checkpoints and `import_errors` diagnostic rows.
4. **Full fidelity targets:** Libraries, personal statuses, ratings, notes, reviews, watch history, rewatches, progress, ordered collections, original timestamps, external IDs, and category-specific metadata.
5. **Plugin isolation & capability checks:** The Ryot plugin runs out-of-process with explicit user/admin permission approval (`media.write`, `library.write`, `activity.write`, `collections.write`), never accessing PostgreSQL directly.
