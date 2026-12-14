import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  cn,
  Skeleton,
  useToast,
} from "@oryven/ui";
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  Film,
  ShieldAlert,
  Smartphone,
  Trash2,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useI18n } from "../../i18n/I18nContext.tsx";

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

function ToggleSwitch({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50",
        checked
          ? "border-accent/60 bg-accent"
          : "border-ink/[0.14] bg-canvas-subtle hover:border-ink/25",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none block h-4 w-4 rounded-full bg-white shadow-sm transition-transform",
          checked ? "translate-x-5" : "translate-x-1",
        )}
      />
    </button>
  );
}

export function NotificationChannelsPanel() {
  const { notify } = useToast();
  const { t } = useI18n();

  const [loading, setLoading] = useState(true);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [subscribingPush, setSubscribingPush] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [subscriptions, setSubscriptions] = useState<PushSubscriptionItem[]>([]);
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
      const [prefsRes, subsRes, vapidRes] = await Promise.all([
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

      if (prefsRes) {
        setPrefs(prefsRes as NotificationPrefs);
      }
      setSubscriptions((subsRes as { items?: PushSubscriptionItem[] }).items ?? []);
      setVapidPublicKey((vapidRes as { publicKey?: string | null }).publicKey ?? null);
    } catch {
      notify(t("notifications.loadFailed"), "error");
    } finally {
      setLoading(false);
    }
  }, [notify, t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const persistPrefs = async (next: NotificationPrefs) => {
    const prev = prefs;
    setPrefs(next);
    setSavingPrefs(true);
    try {
      const res = await fetch("/api/v1/notifications/preferences", {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(next),
      });
      if (!res.ok) throw new Error(t("notifications.saveFailed"));
      notify(t("notifications.savedToast"), "success");
    } catch (err) {
      setPrefs(prev);
      notify(err instanceof Error ? err.message : t("notifications.saveFailed"), "error");
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleEnableBrowserPush = async () => {
    if (!browserPushSupported) {
      notify(t("notifications.browserUnsupportedToast"), "error");
      return;
    }
    if (!vapidPublicKey) {
      notify(t("notifications.vapidMissingToast"), "info");
      return;
    }
    setSubscribingPush(true);
    try {
      const perm = await Notification.requestPermission();
      setPermissionState(perm);
      if (perm !== "granted") {
        notify(t("notifications.permissionDeniedToast"), "error");
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
      });
      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error(t("notifications.incompleteSubscription"));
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
      if (!res.ok) throw new Error(t("notifications.registerFailed"));

      notify(t("notifications.enabledToast"), "success");
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : t("notifications.enableFailed"), "error");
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
      notify(t("notifications.deviceRemovedToast"), "info");
    } catch {
      notify(t("notifications.deviceRemoveFailed"), "error");
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-52 w-full rounded-2xl" />
        <Skeleton className="h-56 w-full rounded-2xl" />
      </div>
    );
  }

  const serverPushReady = Boolean(vapidPublicKey);
  const canSubscribe = browserPushSupported && serverPushReady && !subscribingPush;

  const statusBadge = !browserPushSupported
    ? { variant: "neutral" as const, label: t("notifications.statusUnsupported") }
    : !serverPushReady
      ? { variant: "warning" as const, label: t("notifications.statusNotConfigured") }
      : permissionState === "granted"
        ? { variant: "success" as const, label: t("notifications.statusGranted") }
        : permissionState === "denied"
          ? { variant: "danger" as const, label: t("notifications.statusBlocked") }
          : { variant: "warning" as const, label: t("notifications.statusPrompt") };

  const statusDescription = !browserPushSupported
    ? t("notifications.browserUnsupportedDesc")
    : !serverPushReady
      ? t("notifications.vapidMissingDesc")
      : permissionState === "granted"
        ? t("notifications.permissionGrantedDesc")
        : permissionState === "denied"
          ? t("notifications.permissionBlockedDesc")
          : t("notifications.permissionPromptDesc");

  const eventItems = [
    {
      field: "notifyNewEpisodes" as const,
      title: t("notifications.eventReleasesTitle"),
      desc: t("notifications.eventReleasesDesc"),
      Icon: Film,
    },
    {
      field: "notifyReminders" as const,
      title: t("notifications.eventRemindersTitle"),
      desc: t("notifications.eventRemindersDesc"),
      Icon: CalendarClock,
    },
    {
      field: "notifyCommunity" as const,
      title: t("notifications.eventCommunityTitle"),
      desc: t("notifications.eventCommunityDesc"),
      Icon: Users,
    },
    {
      field: "notifySystem" as const,
      title: t("notifications.eventSystemTitle"),
      desc: t("notifications.eventSystemDesc"),
      Icon: ShieldAlert,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Primary Channel: PWA Web Push */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-accent/25 bg-accent/10 text-accent">
                <Smartphone className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base">{t("notifications.pwaTitle")}</CardTitle>
                  <Badge variant="info">{t("notifications.primaryBadge")}</Badge>
                </div>
                <CardDescription className="text-xs leading-relaxed sm:text-sm">
                  {t("notifications.pwaDesc")}
                </CardDescription>
              </div>
            </div>
            <Button
              size="sm"
              className="w-full shrink-0 sm:w-auto"
              disabled={!canSubscribe}
              onClick={() => void handleEnableBrowserPush()}
            >
              <Bell className="h-3.5 w-3.5" />
              {subscribingPush ? t("notifications.enabling") : t("notifications.enableOnDevice")}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Status banner */}
          <div
            className={cn(
              "flex flex-col gap-2.5 rounded-xl border px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between",
              !serverPushReady
                ? "border-state-amber/30 bg-state-amber/10"
                : "border-ink/[0.08] bg-canvas-subtle",
            )}
          >
            <div className="flex items-start gap-2.5">
              {!serverPushReady && (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-state-amber" />
              )}
              <div className="space-y-0.5">
                <div className="font-medium text-ink">{t("notifications.deviceStatusTitle")}</div>
                <div className="leading-relaxed text-ink-secondary">{statusDescription}</div>
              </div>
            </div>
            <Badge variant={statusBadge.variant} className="w-fit shrink-0">
              {statusBadge.label}
            </Badge>
          </div>

          {/* Master toggle row */}
          <div className="flex items-center justify-between gap-4 rounded-xl border border-ink/[0.08] bg-canvas-subtle/60 px-4 py-3">
            <div className="min-w-0 space-y-0.5">
              <div className="text-sm font-medium text-ink">
                {t("notifications.receivePushTitle")}
              </div>
              <div className="text-xs text-ink-secondary">{t("notifications.receivePushDesc")}</div>
            </div>
            <ToggleSwitch
              checked={prefs.webPushEnabled}
              disabled={savingPrefs}
              label={t("notifications.receivePushTitle")}
              onChange={(checked) => void persistPrefs({ ...prefs, webPushEnabled: checked })}
            />
          </div>

          {/* Registered devices */}
          {subscriptions.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="text-xs font-semibold tracking-wide text-ink-secondary uppercase">
                {t("notifications.registeredDevices", { count: subscriptions.length })}
              </div>
              <ul className="divide-y divide-ink/[0.06] overflow-hidden rounded-xl border border-ink/[0.08] bg-canvas-subtle/60">
                {subscriptions.map((sub) => (
                  <li
                    key={sub.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 font-medium text-ink">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-state-emerald" />
                        <span className="truncate">
                          {sub.userAgent
                            ? sub.userAgent.slice(0, 72)
                            : t("notifications.registeredDeviceFallback")}
                        </span>
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        {t("notifications.deviceAddedOn", {
                          date: new Date(sub.createdAt).toLocaleDateString(),
                        })}
                        {sub.lastError ? ` · ${sub.lastError}` : ""}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="shrink-0 text-state-crimson-soft hover:bg-state-crimson/12"
                      onClick={() => void handleRevokeSubscription(sub.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {t("settings.revoke")}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Event Categories */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{t("notifications.eventsTitle")}</CardTitle>
          <CardDescription>{t("notifications.eventsDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="divide-y divide-ink/[0.06] border-t border-ink/[0.06]">
            {eventItems.map(({ field, title, desc, Icon }) => (
              <div
                key={field}
                className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-ink/[0.02]"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ink/[0.08] bg-canvas-subtle text-ink-secondary">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm font-medium text-ink">{title}</div>
                    <div className="text-xs text-ink-secondary">{desc}</div>
                  </div>
                </div>
                <ToggleSwitch
                  checked={prefs[field]}
                  disabled={savingPrefs}
                  label={title}
                  onChange={(checked) => void persistPrefs({ ...prefs, [field]: checked })}
                />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
