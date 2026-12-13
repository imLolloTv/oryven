import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
  useToast,
} from "@oryven/ui";
import { Bell, CheckCircle2, Globe, Smartphone, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

interface AvailableChannel {
  id: string;
  name: string;
  provider: string;
  enabled: boolean;
}

interface PushSubscriptionItem {
  id: string;
  endpoint: string;
  userAgent: string | null;
  isActive: boolean;
  lastSuccessAt: string | null;
  lastError: string | null;
  createdAt: string;
}

interface NotificationPrefs {
  webPushEnabled: boolean;
  enabledChannelIds: string[];
  notifyNewEpisodes: boolean;
  notifyReminders: boolean;
  notifyCommunity: boolean;
  notifySystem: boolean;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function NotificationChannelsPanel() {
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [subscribingPush, setSubscribingPush] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [subscriptions, setSubscriptions] = useState<PushSubscriptionItem[]>([]);
  const [availableChannels, setAvailableChannels] = useState<AvailableChannel[]>([]);
  const [prefs, setPrefs] = useState<NotificationPrefs>({
    webPushEnabled: true,
    enabledChannelIds: [],
    notifyNewEpisodes: true,
    notifyReminders: true,
    notifyCommunity: true,
    notifySystem: true,
  });

  const browserPushSupported =
    typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window;
  const [permissionState, setPermissionState] = useState<NotificationPermission>(
    browserPushSupported ? Notification.permission : "denied",
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [availRes, prefsRes, subsRes, vapidRes] = await Promise.all([
        fetch("/api/v1/notifications/available-channels", { credentials: "include" }).then((r) =>
          r.ok ? r.json() : { items: [] },
        ),
        fetch("/api/v1/notifications/preferences", { credentials: "include" }).then((r) =>
          r.ok ? r.json() : null,
        ),
        fetch("/api/v1/notifications/push/subscriptions", { credentials: "include" }).then((r) =>
          r.ok ? r.json() : { items: [] },
        ),
        fetch("/api/v1/notifications/push/vapid-key", { credentials: "include" }).then((r) =>
          r.ok ? r.json() : { publicKey: null },
        ),
      ]);

      setAvailableChannels((availRes as { items?: AvailableChannel[] }).items ?? []);
      if (prefsRes) {
        setPrefs(prefsRes as NotificationPrefs);
      }
      setSubscriptions((subsRes as { items?: PushSubscriptionItem[] }).items ?? []);
      setVapidPublicKey((vapidRes as { publicKey?: string | null }).publicKey ?? null);
    } catch {
      notify("Failed to load notification preferences.", "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const persistPrefs = async (next: NotificationPrefs) => {
    setPrefs(next);
    setSavingPrefs(true);
    try {
      const res = await fetch("/api/v1/notifications/preferences", {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(next),
      });
      if (!res.ok) throw new Error("Failed to save preferences");
      notify("Notification preferences saved.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to save preferences.", "error");
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleEnableBrowserPush = async () => {
    if (!browserPushSupported) {
      notify("This browser does not support Web Push notifications.", "error");
      return;
    }
    setSubscribingPush(true);
    try {
      const perm = await Notification.requestPermission();
      setPermissionState(perm);
      if (perm !== "granted") {
        notify("Browser notification permission was not granted.", "error");
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      const subscribeOpts: PushSubscriptionOptionsInit = {
        userVisibleOnly: true,
        ...(vapidPublicKey
          ? { applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource }
          : {}),
      };
      const sub = await reg.pushManager.subscribe(subscribeOpts);
      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error("Incomplete push subscription returned by browser.");
      }

      const res = await fetch("/api/v1/notifications/push/subscriptions", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        }),
      });
      if (!res.ok) throw new Error("Failed to register push subscription.");

      notify("PWA Push notifications enabled for this device.", "success");
      await loadAll();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Could not enable push notifications on this device.",
        "error",
      );
    } finally {
      setSubscribingPush(false);
    }
  };

  const handleRevokeSubscription = async (id: string) => {
    try {
      await fetch(`/api/v1/notifications/push/subscriptions/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      setSubscriptions((prev) => prev.filter((s) => s.id !== id));
      notify("Device push subscription removed.", "info");
    } catch {
      notify("Failed to remove device subscription.", "error");
    }
  };

  const toggleChannel = (channelId: string) => {
    const exists = prefs.enabledChannelIds.includes(channelId);
    const nextIds = exists
      ? prefs.enabledChannelIds.filter((id) => id !== channelId)
      : [...prefs.enabledChannelIds, channelId];
    void persistPrefs({ ...prefs, enabledChannelIds: nextIds });
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-44 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Primary Channel: PWA Web Push (#77) */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-accent" />
              PWA Push Notifications
              <Badge variant="info">Primary</Badge>
            </CardTitle>
            <Button
              size="sm"
              disabled={!browserPushSupported || subscribingPush}
              onClick={() => void handleEnableBrowserPush()}
            >
              <Bell className="h-3.5 w-3.5" />
              {subscribingPush ? "Enabling…" : "Enable on this device"}
            </Button>
          </div>
          <CardDescription>
            Receive instant notifications directly on your installed Oryven PWA or browser without
            configuring third-party webhooks.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-4 py-3 text-xs">
            <div className="space-y-0.5">
              <div className="font-medium text-ink">Browser support &amp; permission</div>
              <div className="text-ink-secondary">
                {!browserPushSupported
                  ? "This browser does not support Service Worker Web Push."
                  : permissionState === "granted"
                    ? "Permission granted. Manage registered devices below."
                    : permissionState === "denied"
                      ? "Notifications are blocked in your browser settings."
                      : "Click 'Enable on this device' to subscribe."}
              </div>
            </div>
            <Badge
              variant={
                !browserPushSupported
                  ? "neutral"
                  : permissionState === "granted"
                    ? "success"
                    : permissionState === "denied"
                      ? "danger"
                      : "warning"
              }
            >
              {!browserPushSupported ? "Unsupported" : permissionState}
            </Badge>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-ink-subtle">
            <input
              type="checkbox"
              checked={prefs.webPushEnabled}
              disabled={savingPrefs}
              onChange={(e) => void persistPrefs({ ...prefs, webPushEnabled: e.target.checked })}
              className="h-4 w-4 rounded accent-accent"
            />
            Receive notifications via PWA Push
          </label>

          {subscriptions.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-ink">
                Registered devices ({subscriptions.length})
              </div>
              <ul className="space-y-2">
                {subscriptions.map((sub) => (
                  <li
                    key={sub.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 font-medium text-ink">
                        <CheckCircle2 className="h-3.5 w-3.5 text-state-emerald" />
                        <span className="truncate">
                          {sub.userAgent ? sub.userAgent.slice(0, 72) : "Registered browser device"}
                        </span>
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        Added {new Date(sub.createdAt).toLocaleDateString()}
                        {sub.lastError ? ` · Last error: ${sub.lastError}` : ""}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void handleRevokeSubscription(sub.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-state-crimson-soft" />
                      Revoke
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Admin-Configured Optional Instance Channels (#77) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Globe className="h-4 w-4 text-ink-secondary" />
            Instance Notification Channels
          </CardTitle>
          <CardDescription>
            Optional delivery channels configured by your instance administrator. Enable the ones
            you want to receive alerts on.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {availableChannels.length === 0 ? (
            <p className="text-xs text-ink-muted">
              No additional external channels have been enabled by the instance administrator. PWA
              Push is active as your primary channel.
            </p>
          ) : (
            <div className="space-y-2">
              {availableChannels.map((ch) => {
                const active = prefs.enabledChannelIds.includes(ch.id);
                return (
                  <label
                    key={ch.id}
                    className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-4 py-3 text-sm"
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={active}
                        disabled={savingPrefs}
                        onChange={() => toggleChannel(ch.id)}
                        className="h-4 w-4 rounded accent-accent"
                      />
                      <span className="font-medium text-ink">{ch.name}</span>
                      <Badge variant="neutral">{ch.provider}</Badge>
                    </div>
                    <Badge variant={active ? "success" : "neutral"}>
                      {active ? "Enabled" : "Off"}
                    </Badge>
                  </label>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Event Categories */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Notification Events</CardTitle>
          <CardDescription>Choose which events trigger notifications.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {(
            [
              ["notifyNewEpisodes", "New episode & movie releases"],
              ["notifyReminders", "Personal media reminders"],
              ["notifyCommunity", "Community activity, follows & replies"],
              ["notifySystem", "Account & security alerts"],
            ] as const
          ).map(([field, label]) => (
            <label
              key={field}
              className="flex cursor-pointer items-center gap-2.5 text-sm text-ink-subtle"
            >
              <input
                type="checkbox"
                checked={prefs[field]}
                disabled={savingPrefs}
                onChange={(e) => void persistPrefs({ ...prefs, [field]: e.target.checked })}
                className="h-4 w-4 rounded accent-accent"
              />
              {label}
            </label>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
