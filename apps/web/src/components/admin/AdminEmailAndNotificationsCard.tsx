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
import { Mail, Send } from "lucide-react";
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

export function AdminEmailAndNotificationsCard() {
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [emailCfg, setEmailCfg] = useState<AdminEmailSettings>({
    enabled: false,
    provider: "disabled",
    fromAddress: "",
    fromName: "Oryven",
    smtpHost: "",
    smtpPort: 465,
    smtpSecure: true,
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

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const emailRes = await fetch("/api/v1/admin/email/settings", {
        credentials: "include",
      }).then((r) => (r.ok ? r.json() : null));
      if (emailRes) setEmailCfg(emailRes as AdminEmailSettings);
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
      const port = Number(emailCfg.smtpPort) || 587;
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
          smtpPort: port,
          smtpSecure: port === 465 ? true : emailCfg.smtpSecure,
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
            Configure SMTP (Implicit TLS on port 465 or STARTTLS on port 587) or an HTTP email relay
            for password resets, invites, and account approval emails. Credentials are never exposed
            to standard users.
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
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    value={emailCfg.smtpHost ?? ""}
                    onChange={(e) => setEmailCfg({ ...emailCfg, smtpHost: e.target.value })}
                    placeholder="SMTP host (e.g. smtp.ionos.it)"
                    aria-label="SMTP host"
                  />
                  <Input
                    type="number"
                    value={String(emailCfg.smtpPort)}
                    onChange={(e) => {
                      const nextPort = Number(e.target.value) || 587;
                      setEmailCfg({
                        ...emailCfg,
                        smtpPort: nextPort,
                        smtpSecure:
                          nextPort === 465 ? true : nextPort === 587 ? false : emailCfg.smtpSecure,
                      });
                    }}
                    placeholder="Port (465 or 587)"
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
                <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-subtle">
                  <input
                    type="checkbox"
                    checked={emailCfg.smtpPort === 465 || emailCfg.smtpSecure}
                    disabled={emailCfg.smtpPort === 465}
                    onChange={(e) => setEmailCfg({ ...emailCfg, smtpSecure: e.target.checked })}
                    className="h-4 w-4 rounded accent-accent"
                  />
                  <span>
                    Use Implicit TLS / SSL (automatic on port 465; port 587 upgrades via STARTTLS)
                  </span>
                </label>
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
    </div>
  );
}
