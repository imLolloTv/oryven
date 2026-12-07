import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_TELEMETRY_ENDPOINT,
  buildAnonymousTelemetryPayload,
  dispatchTelemetryIfEnabled,
  resolveTelemetryEndpoint,
} from "./service.ts";

describe("Anonymous Telemetry Service (#24)", () => {
  it("uses hardcoded default endpoint and honors TELEMETRY_ENDPOINT override", () => {
    expect(resolveTelemetryEndpoint()).toBe(DEFAULT_TELEMETRY_ENDPOINT);
    expect(resolveTelemetryEndpoint("")).toBe(DEFAULT_TELEMETRY_ENDPOINT);
    expect(resolveTelemetryEndpoint("https://collector.example.test/v1")).toBe(
      "https://collector.example.test/v1",
    );
  });

  it("produces a strict privacy-minimized payload free of PII fields", () => {
    const payload = buildAnonymousTelemetryPayload({
      instanceId: "550e8400-e29b-41d4-a716-446655440000",
      appVersion: "1.0.0-rc.1",
      activeMediaTypes: ["movie", "tv_show"],
      now: new Date("2026-12-07T00:00:00.000Z"),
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

  it("emits zero requests when toggle is OFF or privacy review gate is not approved", async () => {
    const fetchMock = vi.fn();
    const payload = buildAnonymousTelemetryPayload({
      instanceId: "550e8400-e29b-41d4-a716-446655440000",
      appVersion: "1.0.0-rc.1",
      activeMediaTypes: ["movie"],
    });

    const resOff = await dispatchTelemetryIfEnabled(payload, {
      enabled: false,
      privacyReviewApproved: true,
      fetchImpl: fetchMock,
    });
    expect(resOff).toEqual({ sent: false, ok: true });

    const resPendingReview = await dispatchTelemetryIfEnabled(payload, {
      enabled: true,
      privacyReviewApproved: false,
      fetchImpl: fetchMock,
    });
    expect(resPendingReview).toEqual({ sent: false, ok: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails silently without throwing when the collector is offline", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
    const payload = buildAnonymousTelemetryPayload({
      instanceId: "550e8400-e29b-41d4-a716-446655440000",
      appVersion: "1.0.0-rc.1",
      activeMediaTypes: ["movie", "tv_show"],
    });

    const result = await dispatchTelemetryIfEnabled(payload, {
      enabled: true,
      privacyReviewApproved: true,
      fetchImpl: fetchMock,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ sent: true, ok: false });
  });
});
