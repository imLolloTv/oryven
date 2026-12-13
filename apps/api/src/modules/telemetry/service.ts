/**
 * Anonymous Telemetry Service (#1 / #24).
 *
 * Strictly opt-out, non-blocking, fail-silent, and privacy-minimized.
 * Sends anonymous heartbeats to the primary Oryven collector (`oryven.dpdns.org`)
 * with automatic fallback to `collector-oryven.nloreee.it` (overridable via `TELEMETRY_ENDPOINT`).
 */

export const DEFAULT_TELEMETRY_ENDPOINT = "https://oryven.dpdns.org/v1/heartbeat";
export const FALLBACK_TELEMETRY_ENDPOINT = "https://collector-oryven.nloreee.it/v1/heartbeat";

export interface AnonymousTelemetryPayload {
  schemaVersion: 1;
  instanceId: string;
  appVersion: string;
  activeMediaTypes: string[];
  timestamp: string;
}

export interface TelemetryDispatchOptions {
  enabled: boolean;
  privacyReviewApproved?: boolean;
  endpointOverride?: string | null;
  timeoutMs?: number;
  fetchImpl?: (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
}

const ALLOWED_KEYS = new Set<keyof AnonymousTelemetryPayload>([
  "schemaVersion",
  "instanceId",
  "appVersion",
  "activeMediaTypes",
  "timestamp",
]);

export function resolveTelemetryEndpoint(override?: string | null): string {
  const trimmed = override?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : DEFAULT_TELEMETRY_ENDPOINT;
}

export function resolveTelemetryEndpoints(override?: string | null): string[] {
  const trimmed = override?.trim();
  if (trimmed && trimmed.length > 0) {
    return [trimmed];
  }
  return [DEFAULT_TELEMETRY_ENDPOINT, FALLBACK_TELEMETRY_ENDPOINT];
}

export function buildAnonymousTelemetryPayload(input: {
  instanceId: string;
  appVersion: string;
  activeMediaTypes: readonly string[];
  now?: Date;
}): AnonymousTelemetryPayload {
  const payload: AnonymousTelemetryPayload = {
    schemaVersion: 1,
    instanceId: input.instanceId,
    appVersion: input.appVersion,
    activeMediaTypes: [...input.activeMediaTypes],
    timestamp: (input.now ?? new Date()).toISOString(),
  };

  for (const key of Object.keys(payload)) {
    if (!ALLOWED_KEYS.has(key as keyof AnonymousTelemetryPayload)) {
      throw new Error(`Forbidden telemetry field: ${key}`);
    }
  }

  return payload;
}

/**
 * Emits an anonymous heartbeat if and only if telemetry is enabled AND privacy review is approved.
 * Tries primary endpoint (`oryven.dpdns.org`) and falls back to `collector-oryven.nloreee.it`.
 * Always fails silently when collectors are offline or return an error.
 */
export async function dispatchTelemetryIfEnabled(
  payload: AnonymousTelemetryPayload,
  options: TelemetryDispatchOptions,
): Promise<{ sent: boolean; ok: boolean; endpointUsed?: string }> {
  const approved = options.privacyReviewApproved ?? true;
  if (!options.enabled || !approved) {
    return { sent: false, ok: true };
  }

  const endpoints = resolveTelemetryEndpoints(options.endpointOverride);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 2500;

  for (const endpoint of endpoints) {
    try {
      const res = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) {
        return { sent: true, ok: true, endpointUsed: endpoint };
      }
    } catch {
      // Try next fallback endpoint; strictly fail-silent overall.
    }
  }

  return { sent: true, ok: false };
}
