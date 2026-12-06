import type { ModuleStatus } from "@oryven/shared";

/**
 * Authoritative registry of modular-monolith backend domains.
 * Explicitly distinguishes Milestone 0 active capabilities from upcoming milestones.
 */
export const BACKEND_MODULES: readonly ModuleStatus[] = [
  {
    name: "health",
    status: "implemented",
    milestone: "M0",
    description: "Liveness, PostgreSQL readiness, and system metadata endpoints",
  },
  {
    name: "auth",
    status: "implemented",
    milestone: "M1",
    description: "OIDC authentication, secure sessions, and identity binding",
  },
  {
    name: "authorization",
    status: "implemented",
    milestone: "M1",
    description: "Role-based access control (ADMIN/USER) and multi-user isolation",
  },
  {
    name: "users",
    status: "implemented",
    milestone: "M1",
    description: "User profiles and account management",
  },
  {
    name: "catalog",
    status: "implemented",
    milestone: "M1",
    description: "Global media catalog deduplication and external IDs",
  },
  {
    name: "movies",
    status: "implemented",
    milestone: "M2",
    description: "TMDB movie search, metadata, cast, crew, and details",
  },
  {
    name: "tv",
    status: "implemented",
    milestone: "M3",
    description: "TMDB TV show import, seasons, on-demand episode sync, and episodic progress",
  },
  {
    name: "library",
    status: "implemented",
    milestone: "M1",
    description: "Personal library entries, watchlist, statuses, and ratings",
  },
  {
    name: "activity",
    status: "implemented",
    milestone: "M2",
    description: "Append-only watch history and rewatch tracking",
  },
  {
    name: "collections",
    status: "implemented",
    milestone: "M3",
    description: "Ordered private personal media collections",
  },
  {
    name: "reviews",
    status: "implemented",
    milestone: "M5",
    description: "Optional text reviews, independent ratings, reactions, and comments",
  },
  {
    name: "community",
    status: "implemented",
    milestone: "M5",
    description:
      "Instance-local profiles, privacy controls, relations, feed, polls, and moderation",
  },
  {
    name: "statistics",
    status: "implemented",
    milestone: "M4",
    description: "Consumption metrics, streaks, goals, and personal timelines",
  },
  {
    name: "integrations",
    status: "planned",
    milestone: "M5",
    description: "External media providers and first-party plugin integrations",
  },
  {
    name: "imports",
    status: "implemented",
    milestone: "M6",
    description: "Idempotent external library importers including dedicated Ryot importer plugin",
  },
  {
    name: "exports",
    status: "implemented",
    milestone: "M4",
    description: "Portable user-owned personal data export pipelines",
  },
  {
    name: "plugins",
    status: "implemented",
    milestone: "M6",
    description:
      "Out-of-process plugin host, manifest validation, scoped tokens, and UI extension points",
  },
];
