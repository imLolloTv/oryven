import { describe, expect, it } from "vitest";
import { RealtimeHub } from "../hub.ts";

describe("RealtimeHub (#144)", () => {
  it("isolates per-user events and broadcasts global events appropriately", () => {
    const hub = new RealtimeHub();
    const userAMessages: string[] = [];
    const userBMessages: string[] = [];
    const adminMessages: string[] = [];

    const unsubA = hub.registerClient({
      id: "c-a",
      userId: "user-a",
      role: "USER",
      send: (msg) => userAMessages.push(msg),
    });
    const unsubB = hub.registerClient({
      id: "c-b",
      userId: "user-b",
      role: "USER",
      send: (msg) => userBMessages.push(msg),
    });
    const unsubAdmin = hub.registerClient({
      id: "c-admin",
      userId: "user-admin",
      role: "ADMIN",
      send: (msg) => adminMessages.push(msg),
    });

    hub.publish({ type: "playback.progress", userId: "user-a", payload: { percent: 45 } });
    expect(userAMessages).toHaveLength(1);
    expect(userBMessages).toHaveLength(0);
    expect(adminMessages).toHaveLength(0);

    hub.publish({ type: "plugin.activated", userId: null, payload: { pluginId: "ics" } });
    expect(userAMessages).toHaveLength(2);
    expect(userBMessages).toHaveLength(1);
    expect(adminMessages).toHaveLength(1);

    // plugin.updated is always admin-only even if caller omits adminOnly flag
    hub.publish({ type: "plugin.updated", userId: null, payload: { pluginId: "ics" } });
    expect(userAMessages).toHaveLength(2);
    expect(userBMessages).toHaveLength(1);
    expect(adminMessages).toHaveLength(2);

    hub.publish({
      type: "system.update.available",
      userId: null,
      adminOnly: true,
      payload: { latestVersion: "1.1.0" },
    });
    expect(userAMessages).toHaveLength(2);
    expect(userBMessages).toHaveLength(1);
    expect(adminMessages).toHaveLength(3);

    unsubA();
    unsubB();
    unsubAdmin();
    expect(hub.getStats().connectedClients).toBe(0);
  });

  it("replays missed events since lastSeq scoped by user and role", () => {
    const hub = new RealtimeHub();
    const e1 = hub.publish({ type: "activity.created", userId: "user-a" });
    hub.publish({ type: "activity.created", userId: "user-b" });
    hub.publish({ type: "plugin.activated", userId: null });
    hub.publish({ type: "plugin.updated", userId: null, adminOnly: true });
    hub.publish({ type: "system.update.available", userId: null, adminOnly: true });

    const missedUserA = hub.getMissedEvents("user-a", "USER", e1.seq);
    expect(missedUserA.truncated).toBe(false);
    expect(missedUserA.events.map((e) => e.type)).toEqual(["plugin.activated"]);

    const missedAdmin = hub.getMissedEvents("user-admin", "ADMIN", e1.seq);
    expect(missedAdmin.events.map((e) => e.type)).toEqual([
      "plugin.activated",
      "plugin.updated",
      "system.update.available",
    ]);
  });
});
