import { z } from "zod";
import { declarativePluginUiSchema } from "./declarative-ui.ts";
import { coreEventTypeSchema } from "./events.ts";
import { PLUGIN_SDK_VERSION } from "./lifecycle.ts";
import { pluginPermissionSchema } from "./permissions.ts";

export const PLUGIN_UI_EXTENSION_POINTS = [
  "settings.page",
  "media.detail.actions",
  "media.detail.section",
  "dashboard.widget",
  "media.context.action",
  "navigation.item",
] as const;

export const pluginUiExtensionPointSchema = z.enum(PLUGIN_UI_EXTENSION_POINTS);
export type PluginUiExtensionPoint = z.infer<typeof pluginUiExtensionPointSchema>;

const semverRegex = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z-.]+)?$/;
const pluginIdRegex = /^[a-z][a-z0-9-]{2,63}$/;
const domainRegex = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;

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

export const pluginApiRouteSchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9._-]{1,63}$/),
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).default("GET"),
    /** Route path under /api/v1/p/<pluginId> (e.g. "/feed.ics" or "/items/:id") */
    path: z
      .string()
      .min(1)
      .max(128)
      .regex(/^\/[A-Za-z0-9._/:=-]*$/, "Route path must start with '/' and use safe URL chars")
      .refine((p) => !p.includes(".."), "Route path must not contain '..'"),
    /**
     * Access control policy:
     * - "user": authenticated Oryven session or personal API key
     * - "admin": ADMIN or OWNER role required
     * - "token": user Personal API Key via ?token=ory_pat_... or Authorization Bearer (e.g. ICS feed)
     * - "public": unauthenticated (only when plugin has explicit admin approval for api.routes)
     */
    auth: z.enum(["user", "admin", "token", "public"]).default("user"),
    /** Bundled JS/MJS handler relative path inside the plugin archive */
    handler: safeRelativePathSchema.optional(),
    /** Optional upstream relative path when delegating to manifest.upstreamUrl */
    upstreamPath: z
      .string()
      .max(128)
      .regex(/^\/[A-Za-z0-9._/:=-]*$/)
      .refine((p) => !p.includes(".."), "upstreamPath must not contain '..'")
      .optional(),
    description: z.string().max(256).optional(),
    rateLimitPerMinute: z.number().int().min(1).max(600).default(60),
  })
  .refine((r) => Boolean(r.handler || r.upstreamPath), {
    message: "Plugin API route must declare either 'handler' or 'upstreamPath'",
  });

export type PluginApiRoute = z.infer<typeof pluginApiRouteSchema>;

export const pluginUiExtensionSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9._-]{1,63}$/),
  point: pluginUiExtensionPointSchema,
  title: z.string().min(1).max(64),
  description: z.string().max(256).optional(),
  route: z.string().max(128).optional(),
  entryUrl: z.string().url().max(2048).optional(),
  entryPath: safeRelativePathSchema.optional(),
  /** Declarative UI document rendered natively with Oryven design system (#139) */
  declarativeUi: declarativePluginUiSchema.optional(),
  /** Relative path to a bundled JSON file containing a DeclarativePluginUiDocument (#139) */
  uiSchemaPath: safeRelativePathSchema.optional(),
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

export const pluginChangelogEntrySchema = z.object({
  version: z.string().min(1).max(64),
  date: z.string().max(64).optional(),
  notes: z.string().max(4000),
});

export type PluginChangelogEntry = z.infer<typeof pluginChangelogEntrySchema>;

export const pluginLanguagePackSchema = z.object({
  code: z.string().regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/, "Invalid BCP-47 locale code"),
  name: z.string().min(1).max(64),
  nativeName: z.string().min(1).max(64),
  filePath: z
    .string()
    .min(1)
    .max(255)
    .refine(
      (p) => !p.includes("..") && !p.startsWith("/") && p.endsWith(".json"),
      "filePath must be a safe relative .json path",
    ),
  reviewed: z.boolean().default(false),
  provider: z.string().max(64).optional(),
});

export const pluginManifestLocaleOverrideSchema = z.object({
  name: z.string().min(1).max(128).optional(),
  description: z.string().min(1).max(500).optional(),
  uiExtensions: z.record(z.string(), z.string().min(1).max(128)).optional(),
  configSchema: z
    .record(
      z.string(),
      z.object({
        label: z.string().min(1).max(128).optional(),
        description: z.string().max(500).optional(),
      }),
    )
    .optional(),
});

export const pluginManifestSchema = z.object({
  id: z
    .string()
    .regex(pluginIdRegex, "Plugin id must be lowercase alphanumeric/hyphen (3-64 chars)"),
  name: z.string().min(2).max(100),
  description: z.string().min(1).max(500),
  version: z.string().regex(semverRegex, "Version must follow SemVer (e.g. 1.0.0)"),
  repositoryUrl: z.string().url().max(2048).optional(),
  changelog: z.array(pluginChangelogEntrySchema).max(50).optional(),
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
  /** Optional bundled JS/MJS module exporting `onEvent(event, ctx)` for server-side event delivery (#162) */
  eventHandler: safeRelativePathSchema.optional(),
  jobs: z.array(pluginScheduledJobSchema).default([]),
  routes: z.array(pluginApiRouteSchema).max(32).default([]),
  allowedDomains: z
    .array(z.string().regex(domainRegex, "allowedDomains entries must be valid hostnames"))
    .max(20)
    .default([]),
  upstreamUrl: z
    .string()
    .url()
    .max(2048)
    .refine((u) => u.startsWith("https://"), "upstreamUrl must use https://")
    .optional(),
  uiExtensions: z.array(pluginUiExtensionSchema).default([]),
  clientScripts: z.array(pluginClientScriptSchema).default([]),
  dependencies: z.array(pluginDependencySchema).default([]),
  locales: z
    .record(
      z.string().regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/),
      pluginManifestLocaleOverrideSchema,
    )
    .optional(),
  languagePacks: z.array(pluginLanguagePackSchema).optional(),
});

export type PluginManifest = z.infer<typeof pluginManifestSchema>;
export type PluginManifestInput = z.input<typeof pluginManifestSchema>;

export interface PluginManifestValidationIssue {
  path: string;
  code: string;
  message: string;
}

export class PluginManifestValidationError extends Error {
  readonly issues: PluginManifestValidationIssue[];

  constructor(message: string, issues: PluginManifestValidationIssue[]) {
    super(message);
    this.name = "PluginManifestValidationError";
    this.issues = issues;
  }
}

function formatManifestPath(segments: readonly PropertyKey[]): string {
  if (segments.length === 0) return "manifest";
  let out = "";
  for (const seg of segments) {
    if (typeof seg === "number") {
      out += `[${seg}]`;
    } else {
      const key = String(seg);
      out += out ? `.${key}` : key;
    }
  }
  return out;
}

function readValueAtPath(root: unknown, segments: readonly PropertyKey[]): unknown {
  let curr: unknown = root;
  for (const seg of segments) {
    if (curr === null || curr === undefined) return undefined;
    if (typeof seg === "number" && Array.isArray(curr)) {
      curr = curr[seg];
    } else if (typeof curr === "object" && !Array.isArray(curr)) {
      curr = (curr as Record<PropertyKey, unknown>)[seg];
    } else {
      return undefined;
    }
  }
  return curr;
}

function formatSingleManifestIssue(
  issue: z.core.$ZodIssue,
  input: unknown,
): PluginManifestValidationIssue {
  const path = formatManifestPath(issue.path);
  const rawVal = readValueAtPath(input, issue.path);
  const formattedVal =
    typeof rawVal === "string" ? `"${rawVal}"` : rawVal !== undefined ? String(rawVal) : null;

  if (/^uiExtensions\[\d+\]\.point$/.test(path)) {
    const allowed =
      "values" in issue && Array.isArray(issue.values)
        ? ` (supported: ${issue.values.join(", ")})`
        : "";
    return {
      path,
      code: issue.code,
      message: formattedVal
        ? `Unsupported extension point ${formattedVal} at ${path}${allowed}.`
        : `Invalid extension point at ${path}${allowed}.`,
    };
  }

  if (/^permissions\[\d+\]$/.test(path)) {
    return {
      path,
      code: issue.code,
      message: formattedVal
        ? `Unsupported permission ${formattedVal} at ${path}.`
        : `Invalid permission at ${path}.`,
    };
  }

  if (path === "sdkVersion") {
    return {
      path,
      code: issue.code,
      message: formattedVal
        ? `Unsupported sdkVersion ${formattedVal} at sdkVersion (expected "${PLUGIN_SDK_VERSION}").`
        : `Invalid or missing sdkVersion (expected "${PLUGIN_SDK_VERSION}").`,
    };
  }

  if (issue.code === "invalid_type" && rawVal === undefined) {
    return {
      path,
      code: issue.code,
      message: `Missing required field "${path}".`,
    };
  }

  return {
    path,
    code: issue.code,
    message: path === "manifest" ? issue.message : `${path}: ${issue.message}`,
  };
}

export function formatPluginManifestValidationError(
  error: z.ZodError,
  input?: unknown,
): PluginManifestValidationError {
  const issues = error.issues.map((issue) => formatSingleManifestIssue(issue, input));
  const preview = issues.slice(0, 2).map((i) => i.message);
  const extra = issues.length > 2 ? ` (+${issues.length - 2} more)` : "";
  const summary =
    preview.length > 0
      ? `Invalid plugin manifest: ${preview.join(" ")}${extra}`
      : "Invalid plugin manifest.";
  return new PluginManifestValidationError(summary, issues);
}

/**
 * Validates an untrusted plugin manifest prior to installation or upgrade.
 */
export function validatePluginManifest(input: unknown): PluginManifest {
  const parsed = pluginManifestSchema.safeParse(input);
  if (!parsed.success) {
    throw formatPluginManifestValidationError(parsed.error, input);
  }
  return parsed.data;
}

const KNOWN_MANIFEST_KEYS = new Set<string>(Object.keys(pluginManifestSchema.shape));

/**
 * Returns any top-level fields present in an untrusted manifest object that are not
 * recognized by the host's `pluginManifestSchema` (and would otherwise be stripped silently) (#175).
 */
export function findUnknownManifestFields(input: unknown): string[] {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return [];
  }
  return Object.keys(input as Record<string, unknown>).filter(
    (key) => !KNOWN_MANIFEST_KEYS.has(key),
  );
}

/**
 * Resolves localized manifest display strings (`name`, `description`, `uiExtensions[].title`,
 * `configSchema[].label/description`) for a target BCP-47 locale with base-language fallback (#233).
 */
export function resolveLocalizedPluginManifest(
  manifest: PluginManifest,
  locale: string,
): PluginManifest {
  const locales = manifest.locales;
  if (!locales) return manifest;
  const normalized = locale.trim().toLowerCase();
  const base = normalized.split("-")[0] ?? normalized;
  const override = locales[normalized] ?? locales[base];
  if (!override) return manifest;

  return {
    ...manifest,
    name: override.name ?? manifest.name,
    description: override.description ?? manifest.description,
    uiExtensions: manifest.uiExtensions.map((ext) => ({
      ...ext,
      title: override.uiExtensions?.[ext.id] ?? ext.title,
    })),
    configSchema: manifest.configSchema.map((field) => ({
      ...field,
      label: override.configSchema?.[field.key]?.label ?? field.label,
      description: override.configSchema?.[field.key]?.description ?? field.description,
    })),
  };
}

function flattenDictionary(obj: Record<string, unknown>, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") {
      out.set(key, v);
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const [ck, cv] of flattenDictionary(v as Record<string, unknown>, key)) {
        out.set(ck, cv);
      }
    }
  }
  return out;
}

function extractPlaceholders(value: string): string[] {
  const matches = value.match(/\{\{(\w+)\}\}/g) ?? [];
  return Array.from(new Set(matches)).sort();
}

export interface LanguagePackValidationReport {
  valid: boolean;
  totalCanonicalKeys: number;
  translatedKeys: number;
  coveragePercent: number;
  missingKeys: string[];
  extraKeys: string[];
  placeholderMismatches: Array<{ key: string; expected: string[]; actual: string[] }>;
}

/**
 * Validates a plugin language pack dictionary against the canonical English dictionary,
 * checking key coverage and `{{placeholder}}` token integrity (#254).
 */
export function validateLanguagePackDictionary(
  pack: Record<string, unknown>,
  canonicalEn: Record<string, unknown>,
): LanguagePackValidationReport {
  const canonicalFlat = flattenDictionary(canonicalEn);
  const packFlat = flattenDictionary(pack);
  const missingKeys: string[] = [];
  const extraKeys: string[] = [];
  const placeholderMismatches: Array<{ key: string; expected: string[]; actual: string[] }> = [];
  let translatedKeys = 0;

  for (const [key, enVal] of canonicalFlat.entries()) {
    const packVal = packFlat.get(key);
    if (!packVal?.trim()) {
      missingKeys.push(key);
      continue;
    }
    const expected = extractPlaceholders(enVal);
    const actual = extractPlaceholders(packVal);
    if (expected.join(",") !== actual.join(",")) {
      placeholderMismatches.push({ key, expected, actual });
      continue;
    }
    translatedKeys += 1;
  }

  for (const key of packFlat.keys()) {
    if (!canonicalFlat.has(key)) {
      extraKeys.push(key);
    }
  }

  const totalCanonicalKeys = canonicalFlat.size;
  const coveragePercent =
    totalCanonicalKeys > 0 ? Math.round((translatedKeys / totalCanonicalKeys) * 100) : 100;

  return {
    valid: placeholderMismatches.length === 0,
    totalCanonicalKeys,
    translatedKeys,
    coveragePercent,
    missingKeys,
    extraKeys,
    placeholderMismatches,
  };
}
