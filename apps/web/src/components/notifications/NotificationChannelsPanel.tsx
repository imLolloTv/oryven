import type { NotificationChannelDto, NotificationProvider } from "@oryven/shared";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
  Skeleton,
  useToast,
} from "@oryven/ui";
import { Bell, Plus, Send, Trash2 } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";

interface FieldSpec {
  key: string;
  label: string;
  placeholder: string;
  type?: "text" | "password" | "url";
}

const PROVIDER_FIELDS: Record<NotificationProvider, readonly FieldSpec[]> = {
  discord: [
    {
      key: "webhookUrl",
      label: "Discord Webhook URL",
      placeholder: "https://discord.com/api/webhooks/...",
      type: "url",
    },
  ],
  telegram: [
    { key: "botToken", label: "Bot Token", placeholder: "123456:ABC-DEF...", type: "password" },
    { key: "chatId", label: "Chat ID", placeholder: "123456789" },
  ],
  email_smtp: [
    { key: "host", label: "SMTP Host", placeholder: "smtp.example.com" },
    { key: "from", label: "From Address", placeholder: "oryven@example.com" },
    { key: "to", label: "Recipient Email", placeholder: "you@example.com" },
  ],
  gotify: [
    {
      key: "serverUrl",
      label: "Gotify Server URL",
      placeholder: "https://gotify.example.com",
      type: "url",
    },
    { key: "appToken", label: "App Token", placeholder: "A1b2C3...", type: "password" },
  ],
  ntfy: [
    { key: "serverUrl", label: "ntfy Server URL", placeholder: "https://ntfy.sh", type: "url" },
    { key: "topic", label: "Topic", placeholder: "oryven-alerts" },
    { key: "token", label: "Access Token (optional)", placeholder: "tk_...", type: "password" },
  ],
  apprise: [
    {
      key: "apiUrl",
      label: "Apprise API URL",
      placeholder: "https://apprise.example.com/notify",
      type: "url",
    },
    { key: "urls", label: "Target URLs", placeholder: "tgram://..., discord://..." },
  ],
  webhook: [
    {
      key: "url",
      label: "Webhook URL",
      placeholder: "https://hooks.example.com/oryven",
      type: "url",
    },
    {
      key: "authHeader",
      label: "Authorization Header (optional)",
      placeholder: "Bearer ...",
      type: "password",
    },
  ],
};

const PROVIDER_LABELS: Record<NotificationProvider, string> = {
  discord: "Discord",
  telegram: "Telegram",
  email_smtp: "Email (SMTP)",
  gotify: "Gotify",
  ntfy: "ntfy",
  apprise: "Apprise",
  webhook: "Custom Webhook",
};

export function NotificationChannelsPanel() {
  const { notify } = useToast();
  const [channels, setChannels] = useState<NotificationChannelDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [provider, setProvider] = useState<NotificationProvider>("discord");
  const [configValues, setConfigValues] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState(false);

  const loadChannels = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/notifications/channels", { credentials: "include" });
      if (res.ok) {
        const data = (await res.json()) as { items?: NotificationChannelDto[] };
        setChannels(data.items ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/v1/notifications/channels", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          provider,
          config: configValues,
          enabled: true,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        notify(err.error?.message ?? "Failed to create notification channel.", "error");
        return;
      }
      setName("");
      setConfigValues({});
      notify("Notification channel saved.", "success");
      await loadChannels();
    } finally {
      setCreating(false);
    }
  };

  const handleToggle = async (channel: NotificationChannelDto) => {
    const res = await fetch(`/api/v1/notifications/channels/${encodeURIComponent(channel.id)}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ enabled: !channel.enabled }),
    });
    if (res.ok) {
      notify(channel.enabled ? "Channel paused." : "Channel enabled.", "info");
      await loadChannels();
    }
  };

  const handleTest = async (channel: NotificationChannelDto) => {
    const res = await fetch(
      `/api/v1/notifications/channels/${encodeURIComponent(channel.id)}/test`,
      {
        method: "POST",
        credentials: "include",
      },
    );
    if (res.ok) {
      notify(`Queued test notification for "${channel.name}" via worker.`, "success");
      await loadChannels();
    } else {
      notify("Failed to queue test notification.", "error");
    }
  };

  const handleDelete = async (channelId: string) => {
    const res = await fetch(`/api/v1/notifications/channels/${encodeURIComponent(channelId)}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (res.ok) {
      notify("Notification channel removed.", "info");
      await loadChannels();
    }
  };

  const activeFields = PROVIDER_FIELDS[provider];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-accent" />
            Add Notification Channel
          </CardTitle>
          <CardDescription>
            Configure external channels (Discord, Telegram, Email SMTP, Gotify, ntfy, Apprise, or
            Webhook). Deliveries are queued and sent asynchronously by the Oryven worker.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="notif-name" className="block text-xs font-medium text-ink-subtle">
                  Channel name
                </label>
                <Input
                  id="notif-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="My Discord Alerts"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="notif-provider"
                  className="block text-xs font-medium text-ink-subtle"
                >
                  Provider
                </label>
                <Select
                  id="notif-provider"
                  value={provider}
                  onChange={(e) => {
                    setProvider(e.target.value as NotificationProvider);
                    setConfigValues({});
                  }}
                >
                  {Object.entries(PROVIDER_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {activeFields.map((field) => (
                <div key={field.key} className="space-y-1.5">
                  <label
                    htmlFor={`notif-field-${field.key}`}
                    className="block text-xs font-medium text-ink-subtle"
                  >
                    {field.label}
                  </label>
                  <Input
                    id={`notif-field-${field.key}`}
                    type={field.type ?? "text"}
                    value={configValues[field.key] ?? ""}
                    onChange={(e) =>
                      setConfigValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    placeholder={field.placeholder}
                  />
                </div>
              ))}
            </div>

            <Button type="submit" size="sm" disabled={creating || !name.trim()}>
              <Plus className="h-3.5 w-3.5" />
              {creating ? "Saving…" : "Add channel"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Configured Channels</CardTitle>
          <CardDescription>
            Secrets and tokens are masked on display. Use Test to verify worker delivery.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-20 w-full rounded-xl" />
          ) : channels.length === 0 ? (
            <p className="text-xs text-ink-muted">No notification channels configured yet.</p>
          ) : (
            <div className="space-y-2.5">
              {channels.map((ch) => (
                <div
                  key={ch.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/[0.09] bg-canvas-subtle px-4 py-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink">{ch.name}</span>
                      <Badge variant="accent">{PROVIDER_LABELS[ch.provider]}</Badge>
                      <Badge variant={ch.enabled ? "success" : "neutral"}>
                        {ch.enabled ? "Enabled" : "Paused"}
                      </Badge>
                    </div>
                    <div className="text-xs text-ink-muted">
                      {Object.entries(ch.configPreview)
                        .map(([k, v]) => `${k}: ${v}`)
                        .join(" · ") || "Configured"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleTest(ch)}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Test
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => void handleToggle(ch)}
                    >
                      {ch.enabled ? "Pause" : "Enable"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-state-crimson-soft"
                      aria-label={`Delete ${ch.name}`}
                      onClick={() => void handleDelete(ch.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
