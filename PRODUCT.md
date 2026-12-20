# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary user:** Self-hosting media enthusiasts (solo users, households, or small friend groups) who organize and track movies, TV shows, and anime, and want a noticeably better everyday UX than existing trackers such as Trakt or Letterboxd without giving up privacy or self-hosting control.
- **Secondary users:**
  - **Instance administrators** running a self-hosted instance for themselves, a family, or a private group (managing setup, registration modes, user roles, diagnostics, and moderation of published community content).
  - **Local community members** on shared instances who optionally share profiles, reviews, collections, or polls with people on the same installation.

## Product Purpose

Oryven is an open-source, self-hosted, multi-user platform for organizing, cataloging, and tracking personal media consumption across movies, TV shows, and anime.

It exists to solve the UX, completeness, freedom, and maintenance gaps in existing media trackers—combining deep episodic and catalog tracking with an approachable daily interface, full data ownership, and an optional local community. Success means a user can effortlessly log what they watch, track what is next, review their personal history and statistics, and optionally share with their own circle on infrastructure they control.

## Positioning

- **Complete open-source core with zero paywalls or mandatory cloud dependencies:** Runs autonomously via Docker Compose + PostgreSQL with no reliance on centralized Oryven servers or author-owned infrastructure.
- **True multi-user privacy isolation:** Forced PostgreSQL Row Level Security isolates personal libraries, watch history, ratings, notes, goals, and private collections—even instance `ADMIN` accounts cannot inspect users' private data.
- **Privacy-first local community:** Community features live inside each installation, are excluded from search indexing (`X-Robots-Tag: noindex, nofollow, noarchive`), enforce per-section visibility and strict reciprocal blocks, and remain strictly subordinate to the personal tracking experience.
- **Portable and extensible:** Includes portable JSON export and an official TypeScript Plugin SDK (`@oryven/plugin-sdk`) with out-of-process permissioned execution for external importers and integrations.

## Operating Context

- **Deployment & infrastructure:** Self-hosted via Docker Compose with PostgreSQL 18 (including background job queue via `FOR UPDATE SKIP LOCKED`, no Redis in v1), dedicated one-shot `oryven_migrate` container, and optional external reverse proxy with WebSocket support (`/api/v1/realtime/ws`).
- **Authentication & onboarding:** Protected initial instance setup (`/setup` with one-time `setup-token.txt` / `ORYVEN_SETUP_TOKEN`), local username/email + password authentication, optional OIDC PKCE (`(issuer, subject)` over HTTPS), and configurable registration policies (`open`, `invite_only`, `approval_required`).
- **Catalog & migration workflows:** Shared per-instance metadata catalog powered by TMDB and AniList (on-demand season/episode sync, localized titles), append-only watch/rewatch history with optional watch time and playback resume progress, and plugin-based migration from existing trackers plus portable JSON export and idempotent restore.
- **Monorepo UI scope:** Shared product truth applies across both the main web application (`apps/web`) and the shared UI primitives package (`packages/ui`).

## Capabilities and Constraints

- **Confirmed v1 capabilities (`v1.0.0`):**
  - Movies, TV shows, and anime via TMDB and AniList with episodic watch/rewatch history, optional watch time (`watchedTimeKnown`), playback resume progress, Season 0 specials excluded from automatic completion, _Mark season watched_, and _Next Up_.
  - Unified personal library, watch history, Release Calendar & built-in RFC 5545 ICS feeds, private and collaborative collections, personal statistics, streaks, yearly/monthly goals, portable JSON export & idempotent restore, realtime WebSocket updates, and Web Push / PWA support.
  - Local community with profiles (`/profile`, `/u/:username`), per-section privacy, chronological and explainable ranked feed, reviews, comments, reactions, polls, strict reciprocal blocks, and moderation/appeals.
  - Dedicated `/admin` console with `OWNER` role, complete API audit logs (14 categories, configurable retention), in-app core & plugin update checks with changelogs, SMTP/HTTP relay email, and OIDC Setup Wizard.
  - Permission-gated plugin ecosystem (SDK `0.2.0` & `@oryven/create-oryven-plugin`) with manifest validation, explicit permission approval, custom `/api/v1/p/<pluginId>/*` routes, isolated KV storage, mediated `tmdb.read`, declarative native UI, themed iframe UI kit, and GitHub OAuth/PAT or ZIP installation.
- **Confirmed constraints:**
  - **Multi-language / i18n is required** (e.g., English and Italian); UI copy and layouts must accommodate translation expansion and avoid hardcoded single-language assumptions.
  - **Self-hosted independence:** Zero mandatory external cloud services, author domains, or paywalled tiers.
  - **Domain separation:** Catalog presence must never leak which users watched, rated, or saved an item; personal activity is distinct from social publication.
  - **Admin boundary:** Administrative and moderation controls must never grant access to private user libraries, history, ratings, or notes.
- **Explicitly out of scope / undecided for v1:**
  - Future media categories (manga, books, audiobooks, video games, music, podcasts) are architecturally permitted but not required for v1 completeness.
  - Additional metadata providers beyond TMDB are supported by the adapter architecture but not required in v1.
  - The full list of supported locales beyond English and Italian is not yet finalized.

## Brand Commitments

- **Name:** Oryven
- **Tagline (binding):** `"Your media, your universe."`
- **Licensing & identity:** Dual-license open-source model (`AGPL-3.0-only` for core/apps/internal packages; `Apache-2.0` for `@oryven/plugin-sdk`), transparent and privacy-first.
- **Existing brand assets:** `apps/web/public/favicon.svg`, `apps/web/public/manifest.webmanifest`.

## Evidence on Hand

- Product documentation: `README.md`, `docs/product/PRD-v2.md`, `docs/product/PRODUCT-DECISIONS.md` (`PD-001`–`PD-043`), `docs/product/RELEASE-READINESS.md`.
- Legal & privacy specifications: `docs/legal/PRIVACY_POLICY.md`, `docs/legal/TERMS_OF_SERVICE.md`, `docs/architecture/telemetry.md`.
- Working application & UI primitives: `apps/web` and `packages/ui`, plus web assets in `apps/web/public/favicon.svg` and `apps/web/public/manifest.webmanifest`.
- **Absences (do not fabricate):** No third-party user testimonials, customer logos, adoption metrics, press coverage, or external benchmark comparisons exist yet.

## Product Principles

1. **UX quality is the highest product priority:** Everyday tracking, discovery, and playback-history workflows must feel effortless and coherent while keeping advanced tools accessible without clutter.
2. **Privacy and data ownership by default:** Personal data stays private unless explicitly shared, is isolated at the database level even from admins, and remains exportable in portable formats.
3. **Complete open-source core:** Essential tracking, statistics, collections, and self-hosting capabilities are never gated behind paywalls or cloud lock-in.
4. **Personal tracking before social:** Community features enhance shared instances when opted into, but never degrade or override the personal tracking experience.
5. **Controlled extensibility and independence:** Plugins and importers run with explicit permissions and isolation, and every installation operates independently without author-specific infrastructure.

## Accessibility & Inclusion

- **Standard:** Target **WCAG 2.1 AA** across `apps/web` and `packages/ui`, including full keyboard navigation, accessible color contrast, semantic landmarks/labels, and `prefers-reduced-motion` support.
- **Internationalization:** Multi-language / i18n support (including English and Italian) is a binding product requirement.
