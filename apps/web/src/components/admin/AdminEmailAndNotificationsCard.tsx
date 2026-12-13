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
import { Bell, Mail, Plus, Send, Trash2 } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";

interface AdminEmailSettings {
  enabled: boolean;
  provider: "disabled" | "smtp" | "http_relay";
  fromAddress: string | null;
  fromName: string;
  smtpHost: string | null;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string | null;
  hasSmtpPassword: boolean;
  relayUrl: string | null;
  hasRelayApiKey: boolean;
  lastTestStatus: string | null;
  lastTestedAt: string | null;
}

interface AdminNotificationChannel {
  id: string;
  name: string;
  provider: string;
  enabled: boolean;
  configPreview: Record<string, string>;
  lastTestStatus: string | null;
  lastTestedAt: string | null;
}

export function AdminEmailAndNotificationsCard() {
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [emailCfg, setEmailCfg] = useState<AdminEmailSettings>({
    enabled: false,
    provider: "disabled",
    fromAddress: "",
    fromName: "Oryven",
    smtpHost: "",
    smtpPort: 587,
    smtpSecure: false,
    smtpUser: "",
    hasSmtpPassword: false,
    relayUrl: "",
    hasRelayApiKey: false,
    lastTestStatus: null,
    lastTestedAt: null,
  });
  const [smtpPasswordInput, setSmtpPasswordInput] = useState("");
  const [relayApiKeyInput, setRelayApiKeyInput] = useState("");
  const [testRecipient, setTestRecipient] = useState("");
  const [savingEmail, setSavingEmail] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);

  const [channels, setChannels] = useState<AdminNotificationChannel[]>([]);
  const [chName, setChName] = useState("");
  const [chProvider, setChProvider] = useState("discord");
  const [chWebhookUrl, setChWebhookUrl] = useState("");
  const [creatingChannel, setCreatingChannel] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [emailRes, chRes] = await Promise.all([
        fetch("/api/v1/admin/email/settings", { credentials: "include" }).then((r) =>
          r.ok ? r.json() : null,
        ),
        fetch("/api/v1/admin/notifications/channels", { credentials: "include" }).then((r) =>
          r.ok ? r.json() : { items: [] },
        ),
      ]);
      if (emailRes) setEmailCfg(emailRes as AdminEmailSettings);
      setChannels((chRes as { items?: AdminNotificationChannel[] }).items ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveEmail = async (e: FormEvent) => {
    e.preventDefault();
    setSavingEmail(true);
    try {
      const res = await fetch("/api/v1/admin/email/settings", {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          enabled: emailCfg.enabled,
          provider: emailCfg.provider,
          fromAddress: emailCfg.fromAddress?.trim() || null,
          fromName: emailCfg.fromName.trim() || "Oryven",
          smtpHost: emailCfg.smtpHost?.trim() || null,
          smtpPort: Number(emailCfg.smtpPort) || 587,
          smtpSecure: emailCfg.smtpSecure,
          smtpUser: emailCfg.smtpUser?.trim() || null,
          ...(smtpPasswordInput ? { smtpPassword: smtpPasswordInput } : {}),
          relayUrl: emailCfg.relayUrl?.trim() || null,
          ...(relayApiKeyInput ? { relayApiKey: relayApiKeyInput } : {}),
        }),
      });
      if (!res.ok) throw new Error("Failed to save email settings");
      setSmtpPasswordInput("");
      setRelayApiKeyInput("");
      notify("Instance email settings saved.", "success");
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to save email settings.", "error");
    } finally {
      setSavingEmail(false);
    }
  };

  const handleTestEmail = async () => {
    setTestingEmail(true);
    try {
      const res = await fetch("/api/v1/admin/email/test", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ to: testRecipient.trim() || undefined }),
      });
      const data = (await res.json().catch(() => ({}))) as { delivered?: boolean; error?: string };
      if (res.ok && data.delivered) {
        notify("Test email sent successfully.", "success");
      } else {
        notify(data.error ?? "Test email failed.", "error");
      }
      await loadAll();
    } finally {
      setTestingEmail(false);
    }
  };

  const handleAddChannel = async (e: FormEvent) => {
    e.preventDefault();
    if (!chName.trim()) return;
    setCreatingChannel(true);
    try {
      const res = await fetch("/api/v1/admin/notifications/channels", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: chName.trim(),
          provider: chProvider,
          enabled: true,
          config: chWebhookUrl.trim() ? { webhookUrl: chWebhookUrl.trim() } : {},
        }),
      });
      if (!res.ok) throw new Error("Failed to add channel");
      setChName("");
      setChWebhookUrl("");
      notify("Instance notification channel added.", "success");
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to add channel.", "error");
    } finally {
      setCreatingChannel(false);
    }
  };

  const handleToggleChannel = async (ch: AdminNotificationChannel) => {
    await fetch(`/api/v1/admin/notifications/channels/${encodeURIComponent(ch.id)}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ enabled: !ch.enabled }),
    });
    await loadAll();
  };

  const handleDeleteChannel = async (id: string) => {
    await fetch(`/api/v1/admin/notifications/channels/${encodeURIComponent(id)}`, {
      method: "DELETE",
      credentials: "include",
    });
    notify("Instance notification channel removed.", "info");
    await loadAll();
  };

  if (loading) {
    return <Skeleton className="h-48 w-full rounded-xl" />;
  }

  return (
    <div className="space-y-6">
      {/* Instance Email Configuration (#78) */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Mail className="h-4 w-4 text-accent" />
              Instance Email Service
            </CardTitle>
            <Badge variant={emailCfg.enabled ? "success" : "neutral"}>
              {emailCfg.enabled ? emailCfg.provider.toUpperCase() : "Disabled"}
            </Badge>
          </div>
          <CardDescription>
            Configure SMTP or an HTTP email relay for password resets, invites, and account approval
            emails. Credentials are never exposed to standard users.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleSaveEmail(e)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="email-provider"
                  className="block text-xs font-medium text-ink-subtle"
                >
                  Provider
                </label>
                <Select
                  id="email-provider"
                  value={emailCfg.provider}
                  onChange={(e) =>
                    setEmailCfg({
                      ...emailCfg,
                      provider: e.target.value as AdminEmailSettings["provider"],
                      enabled: e.target.value !== "disabled",
                    })
                  }
                >
                  <option value="disabled">Disabled</option>
                  <option value="smtp">SMTP Server</option>
                  <option value="http_relay">HTTP Relay / Webhook</option>
                </Select>
              </div>
              <div className="space-y-1">
                <label htmlFor="email-from" className="block text-xs font-medium text-ink-subtle">
                  From Address
                </label>
                <Input
                  id="email-from"
                  type="email"
                  value={emailCfg.fromAddress ?? ""}
                  onChange={(e) => setEmailCfg({ ...emailCfg, fromAddress: e.target.value })}
                  placeholder="noreply@oryven.example"
                />
              </div>
            </div>

            {emailCfg.provider === "smtp" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  value={emailCfg.smtpHost ?? ""}
                  onChange={(e) => setEmailCfg({ ...emailCfg, smtpHost: e.target.value })}
                  placeholder="SMTP host (e.g. smtp.example.com)"
                  aria-label="SMTP host"
                />
                <Input
                  type="number"
                  value={String(emailCfg.smtpPort)}
                  onChange={(e) =>
                    setEmailCfg({ ...emailCfg, smtpPort: Number(e.target.value) || 587 })
                  }
                  placeholder="Port (587)"
                  aria-label="SMTP port"
                />
                <Input
                  value={emailCfg.smtpUser ?? ""}
                  onChange={(e) => setEmailCfg({ ...emailCfg, smtpUser: e.target.value })}
                  placeholder="SMTP username"
                  aria-label="SMTP username"
                />
                <Input
                  type="password"
                  value={smtpPasswordInput}
                  onChange={(e) => setSmtpPasswordInput(e.target.value)}
                  placeholder={emailCfg.hasSmtpPassword ? "•••••••• (saved)" : "SMTP password"}
                  aria-label="SMTP password"
                />
              </div>
            )}

            {emailCfg.provider === "http_relay" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  type="url"
                  value={emailCfg.relayUrl ?? ""}
                  onChange={(e) => setEmailCfg({ ...emailCfg, relayUrl: e.target.value })}
                  placeholder="https://relay.example.com/send"
                  aria-label="Relay URL"
                />
                <Input
                  type="password"
                  value={relayApiKeyInput}
                  onChange={(e) => setRelayApiKeyInput(e.target.value)}
                  placeholder={emailCfg.hasRelayApiKey ? "•••••••• (saved)" : "Relay API Key"}
                  aria-label="Relay API Key"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button type="submit" size="sm" disabled={savingEmail}>
                {savingEmail ? "Saving…" : "Save email config"}
              </Button>
              <Input
                type="email"
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder="Test recipient email…"
                aria-label="Test recipient email"
                className="max-w-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={testingEmail || !emailCfg.enabled}
                onClick={() => void handleTestEmail()}
              >
                <Send className="h-3.5 w-3.5" />
                {testingEmail ? "Sending…" : "Send test"}
              </Button>
              {emailCfg.lastTestStatus && (
                <Badge variant={emailCfg.lastTestStatus === "ok" ? "success" : "danger"}>
                  Last test: {emailCfg.lastTestStatus}
                </Badge>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Admin-Centralized Notification Channels (#77) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Bell className="h-4 w-4 text-accent" />
            Instance Notification Channels
          </CardTitle>
          <CardDescription>
            Manage instance-wide delivery channels. PWA Web Push is enabled by default for all
            users; add optional external providers here.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={(e) => void handleAddChannel(e)} className="grid gap-2 sm:grid-cols-4">
            <Input
              value={chName}
              onChange={(e) => setChName(e.target.value)}
              placeholder="Channel label (e.g. Instance Discord)"
              aria-label="Channel label"
            />
            <Select
              value={chProvider}
              onChange={(e) => setChProvider(e.target.value)}
              aria-label="Channel provider"
            >
              <option value="discord">Discord</option>
              <option value="telegram">Telegram</option>
              <option value="ntfy">ntfy</option>
              <option value="gotify">Gotify</option>
              <option value="apprise">Apprise</option>
              <option value="webhook">Webhook</option>
            </Select>
            <Input
              type="url"
              value={chWebhookUrl}
              onChange={(e) => setChWebhookUrl(e.target.value)}
              placeholder="Endpoint / Webhook URL"
              aria-label="Endpoint URL"
            />
            <Button type="submit" size="sm" disabled={creatingChannel || !chName.trim()}>
              <Plus className="h-3.5 w-3.5" />
              Add channel
            </Button>
          </form>

          {channels.length === 0 ? (
            <p className="text-xs text-ink-muted">No external instance channels configured yet.</p>
          ) : (
            <ul className="space-y-2">
              {channels.map((ch) => (
                <li
                  key={ch.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-ink">{ch.name}</span>
                    <Badge variant="neutral">{ch.provider}</Badge>
                    <Badge variant={ch.enabled ? "success" : "neutral"}>
                      {ch.enabled ? "Enabled" : "Disabled"}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="ghost" onClick={() => void handleToggleChannel(ch)}>
                      {ch.enabled ? "Disable" : "Enable"}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => void handleDeleteChannel(ch.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
