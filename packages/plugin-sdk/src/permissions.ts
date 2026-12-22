import { z } from "zod";

export const PLUGIN_PERMISSIONS = [
  "media.read",
  "media.write",
  "library.read",
  "library.write",
  "activity.read",
  "activity.write",
  "collections.read",
  "collections.write",
  "calendar.read",
  "tmdb.read",
  "users.read",
  "storage.read",
  "storage.write",
  "events.subscribe",
  "events.emit",
  "jobs.schedule",
  "api.routes",
  "network.fetch",
  "notifications.write",
  "ui.register",
  "ui.script",
  "auth.session",
] as const;

export const pluginPermissionSchema = z.enum(PLUGIN_PERMISSIONS);
export type PluginPermission = z.infer<typeof pluginPermissionSchema>;

/**
 * Permissions that grant elevated capabilities (custom HTTP endpoints, outbound network calls,
 * arbitrary client scripts, realtime event emission, or mutating core user data).
 * Admins are explicitly warned when approving plugins requesting any of these.
 */
export const SENSITIVE_PLUGIN_PERMISSIONS: readonly PluginPermission[] = [
  "api.routes",
  "network.fetch",
  "ui.script",
  "media.write",
  "library.write",
  "activity.write",
  "collections.write",
  "events.emit",
  "notifications.write",
  "auth.session",
] as const;

const sensitiveSet = new Set<string>(SENSITIVE_PLUGIN_PERMISSIONS);

export function isSensitivePluginPermission(permission: string): boolean {
  return sensitiveSet.has(permission);
}

export const PLUGIN_PERMISSION_METADATA: Record<
  PluginPermission,
  { label: string; description: string; sensitive: boolean }
> = {
  "media.read": {
    label: "Read Media Catalog",
    description: "Read movies, TV shows, seasons, and episode metadata.",
    sensitive: false,
  },
  "media.write": {
    label: "Write Media Catalog",
    description: "Create or update catalog metadata records.",
    sensitive: true,
  },
  "library.read": {
    label: "Read User Library",
    description: "Read a user's tracked library items and watch status.",
    sensitive: false,
  },
  "library.write": {
    label: "Write User Library",
    description: "Add, update, or remove items in a user's library.",
    sensitive: true,
  },
  "activity.read": {
    label: "Read Watch Activity",
    description: "Read watch history, partial playback progress, and ratings.",
    sensitive: false,
  },
  "activity.write": {
    label: "Write Watch Activity",
    description: "Log watches, update playback progress, or modify activity records.",
    sensitive: true,
  },
  "collections.read": {
    label: "Read Collections",
    description: "Read a user's personal or shared collections.",
    sensitive: false,
  },
  "collections.write": {
    label: "Write Collections",
    description: "Create or modify collections and their items.",
    sensitive: true,
  },
  "calendar.read": {
    label: "Read Release Calendar",
    description: "Read upcoming movie and episode release dates for a user.",
    sensitive: false,
  },
  "tmdb.read": {
    label: "Read TMDB Metadata (Mediated)",
    description:
      "Perform read-only GET requests against TMDB v3 endpoints using the instance's TMDB_API_KEY without exposing the key.",
    sensitive: false,
  },
  "users.read": {
    label: "Read User Profile",
    description: "Read basic profile metadata (username, locale, role).",
    sensitive: false,
  },
  "storage.read": {
    label: "Read Plugin Storage",
    description: "Read key-value entries inside this plugin's isolated storage namespace.",
    sensitive: false,
  },
  "storage.write": {
    label: "Write Plugin Storage",
    description:
      "Write or delete key-value entries inside this plugin's isolated storage namespace.",
    sensitive: false,
  },
  "events.subscribe": {
    label: "Subscribe to Core Events",
    description: "Receive notifications when core domain events occur.",
    sensitive: false,
  },
  "events.emit": {
    label: "Emit Realtime Events",
    description: "Publish realtime updates to connected clients on the Oryven event bus.",
    sensitive: true,
  },
  "jobs.schedule": {
    label: "Schedule Background Jobs",
    description: "Register recurring background jobs with bounded execution limits.",
    sensitive: false,
  },
  "api.routes": {
    label: "Register Custom API Routes",
    description: "Expose custom HTTP endpoints under /api/v1/p/<plugin-id>/*.",
    sensitive: true,
  },
  "network.fetch": {
    label: "Outbound Network Requests",
    description: "Perform outbound HTTP requests to domains allowlisted in the manifest.",
    sensitive: true,
  },
  "notifications.write": {
    label: "Send Notifications",
    description: "Create in-app notifications for users.",
    sensitive: true,
  },
  "ui.register": {
    label: "Register UI Extensions",
    description: "Add pages, settings panels, or media detail sections inside Oryven.",
    sensitive: false,
  },
  "ui.script": {
    label: "Inject Client Scripts",
    description: "Load custom JavaScript bundles in the browser (requires explicit admin review).",
    sensitive: true,
  },
  "auth.session": {
    label: "Authenticate & Bind User Sessions",
    description:
      "Inspect reverse-proxy/SSO request headers, resolve or provision external identities, bind them to existing accounts, and establish Oryven sessions.",
    sensitive: true,
  },
};
