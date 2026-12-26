import { randomUUID } from "node:crypto";

export type RealtimeEventType =
  | "activity.created"
  | "activity.updated"
  | "activity.deleted"
  | "playback.progress"
  | "library.item.added"
  | "library.item.updated"
  | "library.item.removed"
  | "collection.created"
  | "collection.updated"
  | "collection.deleted"
  | "notification.created"
  | "notification.read"
  | "plugin.activated"
  | "plugin.deactivated"
  | "plugin.updated"
  | "plugin.event"
  | "system.update.available"
  | "system.ping";

export interface RealtimeEvent {
  id: string;
  seq: number;
  type: RealtimeEventType;
  timestamp: string;
  /** Target user ID, or null for global broadcast (e.g. plugin/system events) */
  userId: string | null;
  /** Optional resource tags so clients can invalidate only affected queries */
  resources: string[];
  payload: Record<string, unknown>;
}

export interface RealtimeClient {
  id: string;
  userId: string;
  role: string;
  send: (payload: string) => void;
  close?: () => void;
}

const MAX_REPLAY_BUFFER = 500;

/**
 * In-process Realtime Event Bus (#144).
 * Fans out typed domain and plugin events to connected WebSocket clients,
 * strictly enforcing per-user isolation (a client only receives its own user events
 * and global non-sensitive system/plugin broadcasts).
 */
export class RealtimeHub {
  private readonly clients = new Map<string, RealtimeClient>();
  private readonly userClients = new Map<string, Set<string>>();
  private readonly replayBuffer: Array<{ event: RealtimeEvent; adminOnly: boolean }> = [];
  private seq = 0;

  registerClient(client: RealtimeClient): () => void {
    this.clients.set(client.id, client);
    let userSet = this.userClients.get(client.userId);
    if (!userSet) {
      userSet = new Set();
      this.userClients.set(client.userId, userSet);
    }
    userSet.add(client.id);

    return () => {
      this.unregisterClient(client.id);
    };
  }

  unregisterClient(clientId: string): void {
    const client = this.clients.get(clientId);
    if (!client) return;
    this.clients.delete(clientId);
    const userSet = this.userClients.get(client.userId);
    if (userSet) {
      userSet.delete(clientId);
      if (userSet.size === 0) {
        this.userClients.delete(client.userId);
      }
    }
  }

  getStats(): { connectedClients: number; connectedUsers: number; currentSeq: number } {
    return {
      connectedClients: this.clients.size,
      connectedUsers: this.userClients.size,
      currentSeq: this.seq,
    };
  }

  /**
   * Publishes an event to a specific user (when `userId` is set) or globally (when `userId` is null).
   */
  publish(input: {
    type: RealtimeEventType;
    userId: string | null;
    resources?: string[];
    payload?: Record<string, unknown>;
    adminOnly?: boolean;
  }): RealtimeEvent {
    this.seq += 1;
    const event: RealtimeEvent = {
      id: randomUUID(),
      seq: this.seq,
      type: input.type,
      timestamp: new Date().toISOString(),
      userId: input.userId,
      resources: input.resources ?? defaultResourcesForEvent(input.type),
      payload: input.payload ?? {},
    };

    const isAdminOnly =
      input.adminOnly === true ||
      input.type === "system.update.available" ||
      input.type === "plugin.updated";

    if (input.type !== "system.ping") {
      this.replayBuffer.push({ event, adminOnly: isAdminOnly });
      if (this.replayBuffer.length > MAX_REPLAY_BUFFER) {
        this.replayBuffer.splice(0, this.replayBuffer.length - MAX_REPLAY_BUFFER);
      }
    }

    const serialized = JSON.stringify({ kind: "event", event });

    if (input.userId) {
      const targetIds = this.userClients.get(input.userId);
      if (targetIds) {
        for (const clientId of targetIds) {
          const client = this.clients.get(clientId);
          if (!client) continue;
          if (isAdminOnly && client.role !== "ADMIN" && client.role !== "OWNER") {
            continue;
          }
          this.safeSend(clientId, serialized);
        }
      }
    } else {
      for (const [clientId, client] of this.clients.entries()) {
        if (isAdminOnly && client.role !== "ADMIN" && client.role !== "OWNER") {
          continue;
        }
        this.safeSend(clientId, serialized);
      }
    }

    return event;
  }

  /**
   * Returns missed events after `lastSeq` visible to `userId` / `role` for seamless reconnect resync.
   */
  getMissedEvents(
    userId: string,
    role: string,
    lastSeq: number,
  ): { events: RealtimeEvent[]; truncated: boolean; currentSeq: number } {
    if (lastSeq <= 0 || this.replayBuffer.length === 0) {
      return { events: [], truncated: lastSeq > 0 && this.seq > lastSeq, currentSeq: this.seq };
    }
    const oldestSeq = this.replayBuffer[0]?.event.seq ?? this.seq;
    const truncated = lastSeq < oldestSeq - 1;
    const isAdmin = role === "ADMIN" || role === "OWNER";

    const events = this.replayBuffer
      .filter((entry) => {
        if (entry.event.seq <= lastSeq) return false;
        if (entry.event.userId !== null && entry.event.userId !== userId) return false;
        if (entry.adminOnly && !isAdmin) return false;
        return true;
      })
      .map((entry) => entry.event);

    return { events, truncated, currentSeq: this.seq };
  }

  private safeSend(clientId: string, serialized: string): void {
    const client = this.clients.get(clientId);
    if (!client) return;
    try {
      client.send(serialized);
    } catch {
      this.unregisterClient(clientId);
    }
  }
}

function defaultResourcesForEvent(type: RealtimeEventType): string[] {
  switch (type) {
    case "activity.created":
    case "activity.updated":
    case "activity.deleted":
      return ["activity", "library", "statistics", "upcoming", "media"];
    case "playback.progress":
      return ["activity", "upcoming", "media"];
    case "library.item.added":
    case "library.item.updated":
    case "library.item.removed":
      return ["library", "upcoming", "media", "calendar"];
    case "collection.created":
    case "collection.updated":
    case "collection.deleted":
      return ["collections"];
    case "notification.created":
    case "notification.read":
      return ["notifications"];
    case "plugin.activated":
    case "plugin.deactivated":
    case "plugin.updated":
      return ["plugins"];
    case "plugin.event":
      return ["plugins"];
    case "system.update.available":
      return ["system"];
    default:
      return [];
  }
}

export const realtimeHub = new RealtimeHub();
