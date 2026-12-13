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
  "users.read",
  "events.subscribe",
  "jobs.schedule",
  "ui.register",
  "ui.script",
] as const;

export const pluginPermissionSchema = z.enum(PLUGIN_PERMISSIONS);
export type PluginPermission = z.infer<typeof pluginPermissionSchema>;
