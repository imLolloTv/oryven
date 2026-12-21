import { describe, expect, it } from "vitest";
import {
  batchAffectsMediaItem,
  isTextInputFocused,
  type RealtimeBatch,
  type RealtimeClientEvent,
} from "../RealtimeContext.tsx";

function makeEvent(overrides: Partial<RealtimeClientEvent> = {}): RealtimeClientEvent {
  return {
    id: "ev-1",
    seq: 1,
    type: "activity.created",
    timestamp: "2026-12-21T19:00:00.000Z",
    userId: "u-1",
    resources: ["activity", "media"],
    payload: {},
    ...overrides,
  };
}

describe("Realtime targeted update helpers (#198)", () => {
  it("matches when batch targets the same mediaItemId", () => {
    const batch: RealtimeBatch = {
      events: [makeEvent({ payload: { mediaItemId: "media-123" } })],
      resources: new Set(["activity", "media"]),
      resyncRequired: false,
    };
    expect(batchAffectsMediaItem(batch, "media-123")).toBe(true);
  });

  it("skips refetch when all events target a different mediaItemId", () => {
    const batch: RealtimeBatch = {
      events: [
        makeEvent({ id: "ev-1", payload: { mediaItemId: "media-other-1" } }),
        makeEvent({ id: "ev-2", payload: { mediaItemId: "media-other-2" } }),
      ],
      resources: new Set(["activity", "media"]),
      resyncRequired: false,
    };
    expect(batchAffectsMediaItem(batch, "media-123")).toBe(false);
  });

  it("matches when any coalesced event in a batch targets the current mediaItemId or omits mediaItemId", () => {
    const batchWithMatch: RealtimeBatch = {
      events: [
        makeEvent({ id: "ev-1", payload: { mediaItemId: "media-other" } }),
        makeEvent({ id: "ev-2", payload: { mediaItemId: "media-123" } }),
      ],
      resources: new Set(["activity", "media"]),
      resyncRequired: false,
    };
    expect(batchAffectsMediaItem(batchWithMatch, "media-123")).toBe(true);

    const batchWithoutId: RealtimeBatch = {
      events: [makeEvent({ payload: { method: "POST", path: "/api/v1/watches/batch" } })],
      resources: new Set(["activity", "media"]),
      resyncRequired: false,
    };
    expect(batchAffectsMediaItem(batchWithoutId, "media-123")).toBe(true);
  });

  it("always matches on resyncRequired regardless of payload", () => {
    const batch: RealtimeBatch = {
      events: [makeEvent({ payload: { mediaItemId: "media-other" } })],
      resources: new Set(["activity"]),
      resyncRequired: true,
    };
    expect(batchAffectsMediaItem(batch, "media-123")).toBe(true);
  });

  it("preserves focused text inputs when checking isTextInputFocused", () => {
    const originalDocument = globalThis.document;
    try {
      Object.defineProperty(globalThis, "document", {
        configurable: true,
        value: { activeElement: { tagName: "TEXTAREA" } },
      });
      expect(isTextInputFocused()).toBe(true);

      Object.defineProperty(globalThis, "document", {
        configurable: true,
        value: { activeElement: { tagName: "INPUT", type: "text" } },
      });
      expect(isTextInputFocused()).toBe(true);

      Object.defineProperty(globalThis, "document", {
        configurable: true,
        value: { activeElement: { tagName: "BUTTON" } },
      });
      expect(isTextInputFocused()).toBe(false);
    } finally {
      Object.defineProperty(globalThis, "document", {
        configurable: true,
        value: originalDocument,
      });
    }
  });
});
