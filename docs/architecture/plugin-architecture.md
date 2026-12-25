# Plugin Architecture

Extensibility is a first-class architectural pillar of Oryven. Core provides complete essential media-tracking capabilities without artificial paywalls (`PD-006`); third-party and first-party developers build plugins using `@oryven/plugin-sdk` against versioned `/api/v1` contracts—never by touching Oryven's database or internal source code. Metadata providers (such as TMDB, `PD-041`) feed the instance catalog directly and are distinct from plugins.

> **External importers (`PD-042`):** Per the product decisions baseline, third-party tracker migrations are delivered as **dedicated external plugins**, rather than hardcoding third-party export formats inside Oryven Core.

## 1. Execution Model & Isolation

**Current Execution Model:** Custom plugin route handlers and domain event handlers execute **in-process** inside the `oryven-api` runtime under explicit administrator approval (`ADMIN` / `OWNER`), strict manifest/SDK/version validation, permission checks, and SSRF-protected `ctx.fetch` allowlists. Out-of-process integrations can also run independently and authenticate against `/api/v1/plugins/self/*` using revocable SHA-256 scoped bearer tokens.

> **Target Architecture (Future):** Out-of-process isolated plugin runtime (isolated child process or optional Docker container) to provide OS/process-level memory and environment isolation for untrusted third-party plugins.

```text
Oryven Core (API + Worker)
   ├── Transactional Outbox / Event Dispatcher ──▶ Plugin Event Handlers (in-process, admin-approved)
   ├── Custom Route Dispatcher (/api/v1/p/:id/*) ──▶ Plugin Route Handlers (in-process, permission-gated)
   └── Scoped Token API (/api/v1/plugins/self/*) ◀── External / Out-of-process Plugin Processes
```

### Runtime Isolation Trade-offs

| Option                                                            | Pros                                                                                 | Cons                                                     | Status                                       |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------- | -------------------------------------------- |
| **In-process runtime** (admin-approved, permission-gated context) | Zero extra container overhead, works on small VPS & NAS without Docker socket access | Shares API process environment; requires trusted plugins | **Current** (admin-approved trusted plugins) |
| **Isolated child process / container** (future optional runtime)  | Strong process/filesystem/network/CPU cgroup isolation                               | Higher overhead, requires IPC / orchestration            | **Planned** for untrusted or heavy plugins   |

Plugins have **zero direct PostgreSQL access** through the SDK contract. All mediated data access (`ctx.data`, `ctx.storage`, `ctx.tmdb`) and `/api/v1/plugins/self/*` endpoints enforce explicit approved permissions, per-user RLS scoping, and audit logs. Only install plugins from trusted sources.

## 2. Plugin Manifest (`@oryven/plugin-sdk`)

Validated via `validatePluginManifest()` (`packages/plugin-sdk/src/manifest.ts`) prior to install and upgrade:

- `id` (lowercase slug), `name`, `description`, `version` (SemVer), `author`
- `oryvenVersion` (`min`, optional `max`) & `sdkVersion`
- `permissions`: explicit subset of `PLUGIN_PERMISSIONS` (`media.read`, `media.write`, `library.read`, `library.write`, `activity.read`, `activity.write`, `collections.read`, `collections.write`, `users.read`, `events.subscribe`, `jobs.schedule`, `ui.register`)
- `configSchema`: typed settings fields (`string`, `number`, `boolean`, `secret`, `url`, `select`)
- `events`: subscribed `CORE_EVENT_TYPES`
- `jobs`: bounded scheduled jobs (`schedule`, `timeoutMs`, `maxRetries`)
- `uiExtensions`: declarative registrations for official extension points only
- `dependencies`: optional/required plugin dependencies

## 3. Lifecycle

1. **Discovery** (local path, Git repository, or future optional registry)
2. **Installation** & **Manifest validation**
3. **Permission approval** (explicit admin/user grant; official plugins are NOT auto-trusted)
4. **Configuration** (encrypted server-side secrets)
5. **Initialization** (`onInitialize`)
6. **Activation** (`onActivate`, issues revocable scoped token)
7. **Execution** (event delivery, scheduled jobs, API calls)
8. **Update** (re-validates manifest & new permission diffs before activation)
9. **Deactivation** (`onDeactivate`, revokes active token)
10. **Uninstallation** (preserves all user-owned media/activity data already imported into Oryven)

## 4. Events (Transactional Outbox)

Core mutations write domain records and an `event_outbox` row inside the **same PostgreSQL transaction**. The worker dispatches unpublished outbox events with unique `id`, `version`, `timestamp`, and `idempotencyKey`, enabling at-least-once delivery with retries without losing events across commits.

## 5. UI Extension Points

Plugins cannot inject arbitrary DOM scripts into the frontend. Instead, they declare extensions targeting official slots:

- `settings.page`
- `media.detail.actions`
- `media.detail.section`
- `dashboard.widget`
- `media.context.action`
- `navigation.item`

Slots render schema-driven declarative UI or sandboxed `iframe` views using Oryven's design system and a strict `postMessage` theme/context protocol.

### Media detail placements

Media detail extensions can choose between two reusable placements:

- `media.detail.actions` renders compact plugin actions in the hero action row, alongside Oryven's built-in actions. Use it for a focused button or a small set of controls that act on the currently viewed title.
- `media.detail.section` renders a full-width section below the main media details. Use it for richer plugin UI, cards, and supporting information.

Both placements receive the same contextual bindings: `context.mediaType` (`movie` or `tv`), `context.tmdbId`, `context.mediaId`, `context.title`, `context.locale`, and `context.extensionId`. Declarative extensions can reference these in labels, values, and action URLs. The action placement supports both declarative UI and sandboxed entry-point views; entry-point views start at a compact height and can request resizing through the existing `oryven:resize` message protocol.

Declarative buttons may set `iconPath` to a safe relative path for a decorative icon bundled in the plugin archive (for example, `ui/logo.svg`). Oryven serves that asset through the plugin asset endpoint and renders it at a consistent size beside the button label. The button label remains the accessible name; the image is treated as decorative.

Set `adminOnly: true` on an extension that should only appear for administrators and owners, such as a plugin configuration page. The API omits that extension from the UI extension list for other users.

Example manifest fragment:

```json
{
  "id": "open-in-catalog",
  "point": "media.detail.actions",
  "title": "Open in Catalog",
  "declarativeUi": {
    "schemaVersion": 1,
    "root": {
      "type": "button",
      "label": "Open in Catalog",
      "action": {
        "type": "link",
        "href": "https://catalog.example/{{context.mediaType}}/{{context.tmdbId}}",
        "external": true
      }
    }
  }
}
```

## 6. Official Public Reference Plugins & Execution Model

Oryven maintains four official public plugins that validate the Plugin SDK across distinct extension points:

- **`oryven-plugin-ics-calendar`**: Personalized localized iCalendar (`.ics`) subscription feeds using PAT auth, `ctx.locale`, and `ctx.data.getCalendarItems()`.
- **`oryven-plugin-watch-providers`**: Mediated TMDB streaming/watch provider lookups via `ctx.tmdb.get()` without exposing `TMDB_API_KEY`.
- **`oryven-plugin-discord`**: Domain event subscriber (`events.subscribe`) sending formatted webhook notifications on watch activity.
- **`oryven-plugin-wrapped`**: Year-in-review UI extension (`ui.register`) leveraging Oryven statistics APIs.

**Execution Trust Model:** Custom route handlers and event handlers currently execute in-process inside the API runtime under explicit administrator approval (`ADMIN` / `OWNER`) and version/SDK compatibility checks. Out-of-process integrations can authenticate against `/api/v1/plugins/self/*` using revocable scoped tokens. Only install plugins from trusted sources.

## 7. Future Registry & Scaffolding CLI

- Future CLI: `bunx create-oryven-plugin` (generates manifest, TypeScript entry, config schema, and test harness).
- Future optional registry: metadata directory (source repo, license, versions, permissions) with no marketplace, no payments, and full support for direct Git/local installs.
