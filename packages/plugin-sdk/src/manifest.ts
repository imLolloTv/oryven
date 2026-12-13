import { z } from "zod";
import { coreEventTypeSchema } from "./events.ts";
import { pluginPermissionSchema } from "./permissions.ts";

export const PLUGIN_UI_EXTENSION_POINTS = [
  "settings.page",
  "media.detail.section",
  "dashboard.widget",
  "media.context.action",
  "navigation.item",
] as const;

export const pluginUiExtensionPointSchema = z.enum(PLUGIN_UI_EXTENSION_POINTS);
export type PluginUiExtensionPoint = z.infer<typeof pluginUiExtensionPointSchema>;

const semverRegex = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z-.]+)?$/;
const pluginIdRegex = /^[a-z][a-z0-9-]{2,63}$/;

export const pluginConfigFieldSchema = z.object({
  key: z.string().min(1).max(64),
  type: z.enum(["string", "number", "boolean", "secret", "url", "select"]),
  label: z.string().min(1).max(128),
  description: z.string().max(500).optional(),
  required: z.boolean().default(false),
  options: z.array(z.string().min(1)).optional(),
});

export const pluginScheduledJobSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9._-]{1,63}$/),
  description: z.string().min(1).max(256),
  schedule: z.string().min(1).max(64),
  timeoutMs: z.number().int().min(1000).max(300_000).default(30_000),
  maxRetries: z.number().int().min(0).max(10).default(3),
});

const safeRelativePathSchema = z
  .string()
  .max(256)
  .regex(/^[A-Za-z0-9._/-]+$/)
  .refine((p) => !p.includes("..") && !p.startsWith("/"), "Path must be a safe relative path");

export const pluginUiExtensionSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9._-]{1,63}$/),
  point: pluginUiExtensionPointSchema,
  title: z.string().min(1).max(64),
  description: z.string().max(256).optional(),
  route: z.string().max(128).optional(),
  entryUrl: z.string().url().max(2048).optional(),
  entryPath: safeRelativePathSchema.optional(),
  adminOnly: z.boolean().optional(),
});

export const pluginClientScriptSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9._-]{1,63}$/),
  entryPath: safeRelativePathSchema,
  description: z.string().max(256).optional(),
  publicAssets: z.array(safeRelativePathSchema).default([]),
});

export const pluginDependencySchema = z.object({
  id: z.string().regex(pluginIdRegex),
  versionRange: z.string().min(1).max(64),
  optional: z.boolean().default(false),
});

export const pluginManifestSchema = z.object({
  id: z
    .string()
    .regex(pluginIdRegex, "Plugin id must be lowercase alphanumeric/hyphen (3-64 chars)"),
  name: z.string().min(2).max(100),
  description: z.string().min(1).max(500),
  version: z.string().regex(semverRegex, "Version must follow SemVer (e.g. 1.0.0)"),
  author: z.object({
    name: z.string().min(1).max(100),
    url: z.string().url().optional(),
  }),
  oryvenVersion: z.object({
    min: z.string().regex(semverRegex),
    max: z.string().regex(semverRegex).optional(),
  }),
  sdkVersion: z.string().regex(semverRegex),
  permissions: z.array(pluginPermissionSchema).default([]),
  configSchema: z.array(pluginConfigFieldSchema).default([]),
  events: z.array(coreEventTypeSchema).default([]),
  jobs: z.array(pluginScheduledJobSchema).default([]),
  uiExtensions: z.array(pluginUiExtensionSchema).default([]),
  clientScripts: z.array(pluginClientScriptSchema).default([]),
  dependencies: z.array(pluginDependencySchema).default([]),
});

export type PluginManifest = z.infer<typeof pluginManifestSchema>;

/**
 * Validates an untrusted plugin manifest prior to installation or upgrade.
 */
export function validatePluginManifest(input: unknown): PluginManifest {
  return pluginManifestSchema.parse(input);
}
