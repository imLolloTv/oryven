import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useAuth } from "../contexts/AuthContext.tsx";

export interface RealtimeClientEvent {
  id: string;
  seq: number;
  type: string;
  timestamp: string;
  userId: string | null;
  resources: string[];
  payload: Record<string, unknown>;
}

export interface RealtimeBatch {
  events: readonly RealtimeClientEvent[];
  resources: ReadonlySet<string>;
  resyncRequired: boolean;
}

/**
 * Returns true if the coalesced realtime batch could affect the specified media item.
 * Always returns true on `resyncRequired` or when an event omits `mediaItemId`.
 */
export function batchAffectsMediaItem(
  batch: RealtimeBatch,
  mediaItemId: string | null | undefined,
): boolean {
  if (batch.resyncRequired || !mediaItemId) return true;
  if (batch.events.length === 0) return true;
  return batch.events.some((ev) => {
    const targetId = ev.payload?.mediaItemId;
    return typeof targetId !== "string" || targetId === mediaItemId;
  });
}

/**
 * Returns true when focus is currently inside a text input/textarea so silent realtime
 * refreshes do not clobber unsaved user text (#198).
 */
export function isTextInputFocused(): boolean {
  if (typeof document === "undefined") return false;
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  return tag === "textarea" || (tag === "input" && (el as HTMLInputElement).type !== "checkbox");
}

type ResourceListener = (batch: RealtimeBatch) => void;

interface RealtimeContextValue {
  connected: boolean;
  lastSeq: number;
  subscribe: (resources: readonly string[], listener: ResourceListener) => () => void;
}

const RealtimeContext = createContext<RealtimeContextValue>({
  connected: false,
  lastSeq: 0,
  subscribe: () => () => {},
});

const COALESCE_WINDOW_MS = 180;
const BASE_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 30_000;
const CLIENT_PING_INTERVAL_MS = 25_000;

/**
 * Global WebSocket Realtime Provider (#144).
 * - Connects to `/api/v1/realtime/ws` whenever authenticated.
 * - Automatic exponential backoff reconnection + `lastSeq` replay on reconnect.
 * - Coalesces bursts of events (180ms window) to prevent render storms on weak devices (#141).
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [connected, setConnected] = useState(false);
  const [lastSeq, setLastSeq] = useState(0);

  const lastSeqRef = useRef(0);
  const listenersRef = useRef<Set<{ resources: Set<string>; listener: ResourceListener }>>(
    new Set(),
  );
  const pendingFlushRef = useRef<{
    timer: ReturnType<typeof setTimeout> | null;
    resources: Set<string>;
    events: RealtimeClientEvent[];
    resyncAll: boolean;
  }>({
    timer: null,
    resources: new Set(),
    events: [],
    resyncAll: false,
  });

  const scheduleNotify = useCallback((event: RealtimeClientEvent | null, resyncAll = false) => {
    const state = pendingFlushRef.current;
    if (resyncAll) {
      state.resyncAll = true;
    } else if (event) {
      state.events.push(event);
      for (const r of event.resources) {
        state.resources.add(r);
      }
    }

    if (state.timer !== null) return;
    state.timer = setTimeout(() => {
      const batchResources = new Set(state.resources);
      const batchEvents = state.events.slice();
      const shouldResyncAll = state.resyncAll;
      state.resources.clear();
      state.events = [];
      state.resyncAll = false;
      state.timer = null;

      for (const entry of listenersRef.current) {
        if (shouldResyncAll) {
          entry.listener({
            events: batchEvents,
            resources: batchResources,
            resyncRequired: true,
          });
          continue;
        }
        const matchedResources = new Set<string>();
        for (const r of batchResources) {
          if (entry.resources.has("*") || entry.resources.has(r)) {
            matchedResources.add(r);
          }
        }
        if (matchedResources.size > 0) {
          const matchedEvents = entry.resources.has("*")
            ? batchEvents
            : batchEvents.filter((ev) => ev.resources.some((r) => entry.resources.has(r)));
          entry.listener({
            events: matchedEvents,
            resources: matchedResources,
            resyncRequired: false,
          });
        }
      }
    }, COALESCE_WINDOW_MS);
  }, []);

  const subscribe = useCallback((resources: readonly string[], listener: ResourceListener) => {
    const entry = { resources: new Set(resources), listener };
    listenersRef.current.add(entry);
    return () => {
      listenersRef.current.delete(entry);
    };
  }, []);

  useEffect(() => {
    if (!user?.id) {
      setConnected(false);
      return;
    }

    let disposed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let attempt = 0;

    const clearTimers = () => {
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (pingTimer !== null) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
    };

    const connect = () => {
      if (disposed || typeof WebSocket === "undefined") return;
      clearTimers();

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const seqParam = lastSeqRef.current > 0 ? `?lastSeq=${lastSeqRef.current}` : "";
      const url = `${protocol}//${window.location.host}/api/v1/realtime/ws${seqParam}`;

      try {
        ws = new WebSocket(url);
      } catch {
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        if (disposed) {
          ws?.close();
          return;
        }
        attempt = 0;
        setConnected(true);
        pingTimer = setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(JSON.stringify({ kind: "ping" }));
            } catch {
              // ignore
            }
          }
        }, CLIENT_PING_INTERVAL_MS);
      };

      ws.onmessage = (msg) => {
        try {
          const frame = JSON.parse(String(msg.data)) as {
            kind?: string;
            seq?: number;
            resyncRequired?: boolean;
            event?: RealtimeClientEvent;
          };
          if (frame.kind === "welcome") {
            if (typeof frame.seq === "number" && frame.seq > lastSeqRef.current) {
              lastSeqRef.current = frame.seq;
              setLastSeq(frame.seq);
            }
            if (frame.resyncRequired) {
              scheduleNotify(null, true);
            }
          } else if (frame.kind === "event" && frame.event) {
            if (frame.event.seq > lastSeqRef.current) {
              lastSeqRef.current = frame.event.seq;
              setLastSeq(frame.event.seq);
            }
            if (frame.event.type !== "system.ping") {
              scheduleNotify(frame.event, false);
            }
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onclose = () => {
        clearTimers();
        setConnected(false);
        if (!disposed) {
          scheduleReconnect();
        }
      };

      ws.onerror = () => {
        // onclose will follow and trigger reconnect
      };
    };

    const scheduleReconnect = () => {
      if (disposed) return;
      attempt += 1;
      const delay = Math.min(
        MAX_BACKOFF_MS,
        BASE_BACKOFF_MS * 2 ** Math.min(attempt - 1, 5) + Math.floor(Math.random() * 400),
      );
      reconnectTimer = setTimeout(() => {
        connect();
      }, delay);
    };

    const handleVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING)
      ) {
        attempt = 0;
        connect();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    connect();

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      clearTimers();
      if (pendingFlushRef.current.timer !== null) {
        clearTimeout(pendingFlushRef.current.timer);
        pendingFlushRef.current.timer = null;
      }
      try {
        ws?.close(1000, "unmount");
      } catch {
        // ignore
      }
    };
  }, [user?.id, scheduleNotify]);

  return (
    <RealtimeContext.Provider value={{ connected, lastSeq, subscribe }}>
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  return useContext(RealtimeContext);
}

/**
 * Subscribes a view/hook to realtime invalidations for the specified resource tags
 * (e.g. `["activity", "upcoming", "library"]`). Automatically coalesced to avoid render storms.
 */
export function useRealtimeRefresh(
  resources: readonly string[],
  onRefresh: (batch: RealtimeBatch) => void | Promise<void>,
  enabled = true,
): void {
  const { subscribe } = useRealtime();
  const callbackRef = useRef(onRefresh);
  callbackRef.current = onRefresh;
  const key = resources.join("|");

  useEffect(() => {
    if (!enabled || !key) return;
    const list = key.split("|");
    return subscribe(list, (batch) => {
      void callbackRef.current(batch);
    });
  }, [enabled, key, subscribe]);
}
