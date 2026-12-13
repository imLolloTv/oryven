import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_TELEMETRY_ENDPOINT,
  FALLBACK_TELEMETRY_ENDPOINT,
  buildAnonymousTelemetryPayload,
  dispatchTelemetryIfEnabled,
  resolveTelemetryEndpoint,
  resolveTelemetryEndpoints,
} from "./service.ts";

describe("Anonymous Telemetry Service (#1 / #24)", () => {
  it("uses oryven.dpdns.org as primary, collector-oryven.nloreee.it as fallback, and honors override", () => {
    expect(DEFAULT_TELEMETRY_ENDPOINT).toBe("https://oryven.dpdns.org/v1/heartbeat");
    expect(FALLBACK_TELEMETRY_ENDPOINT).toBe("https://collector-oryven.nloreee.it/v1/heartbeat");
    expect(resolveTelemetryEndpoint()).toBe(DEFAULT_TELEMETRY_ENDPOINT);
    expect(resolveTelemetryEndpoints()).toEqual([
      DEFAULT_TELEMETRY_ENDPOINT,
      FALLBACK_TELEMETRY_ENDPOINT,
    ]);
    expect(resolveTelemetryEndpoints("https://collector.example.test/v1")).toEqual([
      "https://collector.example.test/v1",
    ]);
  });

  it("produces a strict privacy-minimized payload free of PII fields", () => {
    const payload = buildAnonymousTelemetryPayload({
      instanceId: "550e8400-e29b-41d4-a716-446655440000",
      appVersion: "1.0.0",
      activeMediaTypes: ["movie", "tv_show"],
      now: new Date("2026-12-13T00:00:00.000Z"),
    });

    expect(Object.keys(payload).sort()).toEqual([
      "activeMediaTypes",
      "appVersion",
      "instanceId",
      "schemaVersion",
      "timestamp",
    ]);
    const serialized = JSON.stringify(payload);
    for (const forbidden of ["email", "username", "ip", "hostname", "library", "token", "secret"]) {
      expect(serialized.toLowerCase()).not.toContain(forbidden);
    }
  });

  it("emits zero requests when toggle is OFF or privacy review gate is explicitly closed", async () => {
    const fetchMock = vi.fn();
    const payload = buildAnonymousTelemetryPayload({
      instanceId: "550e8400-e29b-41d4-a716-446655440000",
      appVersion: "1.0.0",
      activeMediaTypes: ["movie"],
    });

    const resOff = await dispatchTelemetryIfEnabled(payload, {
      enabled: false,
      privacyReviewApproved: true,
      fetchImpl: fetchMock,
    });
    expect(resOff).toEqual({ sent: false, ok: true });

    const resClosedGate = await dispatchTelemetryIfEnabled(payload, {
      enabled: true,
      privacyReviewApproved: false,
      fetchImpl: fetchMock,
    });
    expect(resClosedGate).toEqual({ sent: false, ok: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back to collector-oryven.nloreee.it when primary endpoint fails", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("ECONNREFUSED"))
      .mockResolvedValueOnce(new Response(JSON.stringify({ accepted: true }), { status: 202 }));

    const payload = buildAnonymousTelemetryPayload({
      instanceId: "550e8400-e29b-41d4-a716-446655440000",
      appVersion: "1.0.0",
      activeMediaTypes: ["movie", "tv_show"],
    });

    const result = await dispatchTelemetryIfEnabled(payload, {
      enabled: true,
      fetchImpl: fetchMock,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(DEFAULT_TELEMETRY_ENDPOINT);
    expect(fetchMock.mock.calls[1]?.[0]).toBe(FALLBACK_TELEMETRY_ENDPOINT);
    expect(result).toEqual({
      sent: true,
      ok: true,
      endpointUsed: FALLBACK_TELEMETRY_ENDPOINT,
    });
  });

  it("fails silently without throwing when both collectors are offline", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
    const payload = buildAnonymousTelemetryPayload({
      instanceId: "550e8400-e29b-41d4-a716-446655440000",
      appVersion: "1.0.0",
      activeMediaTypes: ["movie", "tv_show"],
    });

    const result = await dispatchTelemetryIfEnabled(payload, {
      enabled: true,
      fetchImpl: fetchMock,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ sent: true, ok: false });
  });
});
