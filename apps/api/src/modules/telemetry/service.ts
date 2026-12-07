/**
 * Anonymous Telemetry Service (#24).
 *
 * Strictly opt-out, non-blocking, fail-silent, and privacy-minimized.
 * Transmission remains gated by `privacyReviewApproved` (false until the external
 * collector completes formal privacy review).
 */

export const DEFAULT_TELEMETRY_ENDPOINT = "https://telemetry.oryven.dev/v1/heartbeat";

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
 * Emits an anonymous heartbeat if and only if telemetry is enabled AND the privacy review gate is open.
 * Always fails silently when the collector is offline or returns an error.
 */
export async function dispatchTelemetryIfEnabled(
  payload: AnonymousTelemetryPayload,
  options: TelemetryDispatchOptions,
): Promise<{ sent: boolean; ok: boolean }> {
  if (!options.enabled || !options.privacyReviewApproved) {
    return { sent: false, ok: true };
  }

  const endpoint = resolveTelemetryEndpoint(options.endpointOverride);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;

  try {
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(options.timeoutMs ?? 2500),
    });
    return { sent: true, ok: res.ok };
  } catch {
    // Strictly fail-silent: collector outages must never affect API, worker, or UI.
    return { sent: true, ok: false };
  }
}
