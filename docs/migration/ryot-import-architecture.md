# Ryot Migration Architecture (Planned — Milestone 6)

Complete, lossless migration from Ryot is a strategic requirement for Oryven.

> **Important:** The Ryot importer is **NOT** implemented in Milestone 0. Per project engineering rules, no Ryot export schema is invented or guessed here. Concrete parsing will begin only after inspecting real Ryot export files and documenting version differences.

## Architectural Contract (`@oryven/shared`)

`packages/shared/src/media.ts` defines the `MediaImporter<TSourceInput>` interface with:

- `dryRun(input)` → returns `ImportDryRunReport` (detected items, activities, collections, unsupported entities, and non-destructive validation issues).
- `execute(input, { userId, idempotencyKey, resumeFromCheckpoint })` → returns `ImportExecutionResult` with duplicate skipping and error tracking.

## Mandatory Guarantees for Future Implementation

1. **Zero source mutation:** Imports read source exports strictly read-only.
2. **Idempotency & deduplication:** Every imported entity/activity carries deterministic idempotency keys (`source + external_id + timestamp` / source record ID) so re-running or resuming an import never duplicates watch history.
3. **Resumability:** Backed by `import_jobs` checkpoints and `import_errors` diagnostic rows.
4. **Full fidelity targets:** Libraries, personal statuses, ratings, notes, reviews, watch history, rewatches, progress, ordered collections, original timestamps, external IDs, and category-specific metadata.
