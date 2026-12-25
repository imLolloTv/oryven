# Oryven Plugin API — Preventive Capability Inventory

> Tracks generic platform capabilities exposed by Oryven Core (`@oryven/plugin-sdk` + `apps/api/src/modules/plugins/runtime.ts`) versus core domains, so plugins do not require ad-hoc core changes.
>
> **Core vs. Plugin Rule (strict):** Core only exposes generic, permission-gated platform capabilities. Plugin-specific business logic (ICS formatting, Discord embeds, Watch Providers UI, third-party importers, external auth guards) always stays in plugins.

## Capability Matrix

| Domain | Core Capability | Exposed in `ctx` / SDK Today | Permission(s) | Status & Gap Assessment | Priority |
| --- | --- | --- | --- | --- | --- |
| **User Profile & Locale** | Effective user locale (`users.locale` → instance default → `Accept-Language`) | `ctx.locale`, `ctx.userId`, `ctx.isAdmin` | None (read-only context) | **Closed (#249).** Timezone & display preferences can be added additively when core stores per-user timezone. | P1 (Closed) |
| **Calendar / Upcoming** | Upcoming & recent movie/episode releases, localized titles & episode names | `ctx.data.getCalendarItems(from, to)` | `calendar.read` or `library.read` | **Closed (#249).** Uses `loadCalendarItems` with `ctx.locale`. | P1 (Closed) |
| **Library** | User library items, status, rating, localized titles | `ctx.data.getLibrary({ limit, status })` | `library.read` | **Closed (#249).** Titles are now localized via `ctx.locale`. Future gap: cursor/page pagination & notes/watchlist filters. | P1 (Closed) / P2 (Pagination) |
| **Activity & Watch History** | Watch logs, rewatches, timestamps | `ctx.data.getActivity({ limit })` | `activity.read` | **Partial.** Gap: date range filtering (`from`/`to`), playback progress summary, and aggregate stats helper for Wrapped-style plugins. | P2 |
| **Collections & Lists** | Personal & collaborative collections | Not yet in `ctx.data` | `collections.read` (planned) | **Gap.** Read-only collection list & items (honoring RLS + visibility) useful for export/sync plugins. | P2 |
| **Media Metadata & External IDs** | Local catalog metadata, genres, credits, TMDB/IMDb IDs | Mediated `ctx.tmdb.get()` | `tmdb.read` | **Good for TMDB.** Gap: local catalog lookup by `mediaItemId` or `(provider, externalId)` without extra TMDB roundtrips. | P2 |
| **Community** | Profiles, reviews, follows, friends | Not exposed | `community.read` (planned) | **Deferred.** Must enforce exact `canViewSection` + reciprocal block rules; never bypass privacy. | P3 |
| **Domain Events** | Realtime & webhook-style event dispatch | `manifest.events` + `eventHandler`, `ctx.events.emit` | `events.emit` | **Active.** Covers `activity.created`, `library.item.added`, `library.item.updated`, and `playback.progress` via WebSocket hub. | P1 (Active) |
| **Storage (KV)** | Isolated per-plugin/per-user JSON KV store | `ctx.storage.{get,set,delete,list}` | `storage.read`, `storage.write` | **Complete.** 256 KiB per key, strictly scoped by `pluginId`. | Complete |
| **UI Extensions & Slots** | Settings page, dashboard widget, media detail section & actions, context action, nav item, declarative UI + bundled icons | `manifest.uiExtensions`, `declarativeUi`, `clientScripts` | `ui.register`, `ui.script` | **Complete.** | Complete |
| **Auth Mediation** | External identity resolution & session issuance | `ctx.auth.*` | `auth.session` | **Complete.** | Complete |
| **Outbound HTTP** | Domain-allowlisted server-side fetch | `ctx.fetch(url, init)` | `network.fetch` + `allowedDomains` | **Complete.** | Complete |
| **Notifications** | In-app / push user notifications | Not yet exposed | `notifications.send` (planned) | **Blocked on #210** (core user notification inbox). Expose generic `ctx.notifications.send()` once #210 lands. | P2 (Post-#210) |

## Design Rules for Future Additions

1. **Locale-aware by default:** Every `ctx.data.*` method returning catalog titles or episode names must apply `loadMediaLocalizationMap` / `loadEpisodeLocalizationMap` using `ctx.locale`.
2. **Same privacy & RLS invariants as core:** Never expose raw SQL or cross-user reads without `withUserContext` and `canViewSection`.
3. **Additive SDK evolution:** New fields on `PluginRouteContext` (like `ctx.locale`) and new methods on `ctx.data` must be additive and backward-compatible within `sdkVersion: "0.2.0"`.
4. **No single-plugin logic in core:** If a requested API only makes sense for one plugin's format (e.g. ICS strings, Discord webhook JSON, external importer mappings), keep it in the plugin.
