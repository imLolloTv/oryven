/**
 * Plugin SDK SemVer compatibility & static manifest security audit (#3).
 */

export const ORYVEN_PLUGIN_SDK_VERSION = "1.0.0";

const ALLOWED_PERMISSIONS = new Set([
  "library:read",
  "library:write",
  "activity:read",
  "activity:write",
  "collections:read",
  "collections:write",
  "catalog:read",
  "ui:navigation",
  "ui:page",
  "webhooks:receive",
  "network:outbound",
]);

function parseSemver(version: string): [number, number, number] | null {
  const m = version.trim().match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function compareSemver(a: [number, number, number], b: [number, number, number]): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  return a[2] - b[2];
}

/**
 * Evaluates whether `currentVersion` satisfies a plugin's declared `sdkVersion` range.
 * Supports `*`, exact `x.y.z`, caret `^x.y.z`, and `>=x.y.z`.
 */
export function isSdkVersionCompatible(
  requiredRange?: string | null,
  currentVersion = ORYVEN_PLUGIN_SDK_VERSION,
): boolean {
  const range = requiredRange?.trim();
  if (!range || range === "*") return true;

  const current = parseSemver(currentVersion);
  if (!current) return false;

  if (range.startsWith("^")) {
    const target = parseSemver(range.slice(1));
    if (!target) return false;
    return current[0] === target[0] && compareSemver(current, target) >= 0;
  }

  if (range.startsWith(">=")) {
    const target = parseSemver(range.slice(2));
    if (!target) return false;
    return compareSemver(current, target) >= 0;
  }

  const exact = parseSemver(range);
  if (!exact) return false;
  return compareSemver(current, exact) === 0;
}

export interface PluginSecurityAuditReport {
  safe: boolean;
  warnings: string[];
  errors: string[];
}

export function auditPluginManifestSecurity(manifest: {
  id: string;
  entrypoint?: string;
  sdkVersion?: string;
  permissions?: string[];
}): PluginSecurityAuditReport {
  const warnings: string[] = [];
  const errors: string[] = [];

  if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(manifest.id)) {
    errors.push("Plugin id must be lowercase alphanumeric with hyphens (2–63 chars).");
  }

  if (manifest.entrypoint) {
    if (manifest.entrypoint.includes("..") || manifest.entrypoint.startsWith("/")) {
      errors.push("Plugin entrypoint must be a relative path inside the plugin directory.");
    }
  }

  if (!isSdkVersionCompatible(manifest.sdkVersion)) {
    errors.push(
      `Plugin requires SDK ${manifest.sdkVersion}, incompatible with host SDK ${ORYVEN_PLUGIN_SDK_VERSION}.`,
    );
  }

  const perms = manifest.permissions ?? [];
  for (const p of perms) {
    if (!ALLOWED_PERMISSIONS.has(p)) {
      errors.push(`Unknown or forbidden permission declared: "${p}".`);
    }
  }

  if (perms.includes("library:write") && perms.includes("network:outbound")) {
    warnings.push(
      "Plugin requests both library:write and network:outbound; review outbound hosts carefully.",
    );
  }

  return {
    safe: errors.length === 0,
    warnings,
    errors,
  };
}
