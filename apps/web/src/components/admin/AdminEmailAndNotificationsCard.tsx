import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Input,
  Select,
  Skeleton,
  useToast,
} from "@oryven/ui";
import { Mail, Send } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useI18n } from "../../i18n/I18nContext.tsx";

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
  const { t, formatApiError } = useI18n();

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
      if (!res.ok) throw new Error(t("admin.emailSaveFailed"));
      setSmtpPasswordInput("");
      setRelayApiKeyInput("");
      notify(t("admin.emailSavedToast"), "success");
      await loadAll();
    } catch (err) {
      notify(formatApiError(err, t("admin.emailSaveFailed")), "error");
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
        notify(t("admin.emailTestSuccess"), "success");
      } else {
        notify(data.error ?? t("admin.emailTestFailed"), "error");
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
              {t("admin.emailServiceTitle")}
            </CardTitle>
            <Badge variant={emailCfg.enabled ? "success" : "neutral"}>
              {emailCfg.enabled ? emailCfg.provider.toUpperCase() : t("admin.emailDisabled")}
            </Badge>
          </div>
          <CardDescription>{t("admin.emailServiceDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleSaveEmail(e)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="email-provider"
                  className="block text-xs font-medium text-ink-subtle"
                >
                  {t("admin.emailProvider")}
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
                  <option value="disabled">{t("admin.emailProviderDisabled")}</option>
                  <option value="smtp">{t("admin.emailProviderSmtp")}</option>
                  <option value="http_relay">{t("admin.emailProviderRelay")}</option>
                </Select>
              </div>
              <div className="space-y-1">
                <label htmlFor="email-from" className="block text-xs font-medium text-ink-subtle">
                  {t("admin.emailFromAddress")}
                </label>
                <Input
                  id="email-from"
                  type="email"
                  value={emailCfg.fromAddress ?? ""}
                  onChange={(e) => setEmailCfg({ ...emailCfg, fromAddress: e.target.value })}
                  placeholder="noreply@example.com"
                />
              </div>
            </div>

            {emailCfg.provider === "smtp" && (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    value={emailCfg.smtpHost ?? ""}
                    onChange={(e) => setEmailCfg({ ...emailCfg, smtpHost: e.target.value })}
                    placeholder={t("admin.emailSmtpHostPlaceholder")}
                    aria-label={t("admin.emailSmtpHostPlaceholder")}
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
                    placeholder={t("admin.emailSmtpPortPlaceholder")}
                    aria-label={t("admin.emailSmtpPortPlaceholder")}
                  />
                  <Input
                    value={emailCfg.smtpUser ?? ""}
                    onChange={(e) => setEmailCfg({ ...emailCfg, smtpUser: e.target.value })}
                    placeholder={t("admin.emailSmtpUserPlaceholder")}
                    aria-label={t("admin.emailSmtpUserPlaceholder")}
                  />
                  <Input
                    type="password"
                    value={smtpPasswordInput}
                    onChange={(e) => setSmtpPasswordInput(e.target.value)}
                    placeholder={
                      emailCfg.hasSmtpPassword
                        ? t("admin.emailSecretSavedPlaceholder")
                        : t("admin.emailSmtpPasswordPlaceholder")
                    }
                    aria-label={t("admin.emailSmtpPasswordPlaceholder")}
                  />
                </div>
                <label
                  htmlFor="admin-smtp-tls"
                  className="flex cursor-pointer items-center gap-2.5 text-xs text-ink-subtle"
                >
                  <Checkbox
                    id="admin-smtp-tls"
                    size="sm"
                    checked={emailCfg.smtpPort === 465 || emailCfg.smtpSecure}
                    disabled={emailCfg.smtpPort === 465}
                    onChange={(e) => setEmailCfg({ ...emailCfg, smtpSecure: e.target.checked })}
                  />
                  <span>{t("admin.emailTlsHint")}</span>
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
                  aria-label={t("admin.emailRelayUrlAria")}
                />
                <Input
                  type="password"
                  value={relayApiKeyInput}
                  onChange={(e) => setRelayApiKeyInput(e.target.value)}
                  placeholder={
                    emailCfg.hasRelayApiKey
                      ? t("admin.emailSecretSavedPlaceholder")
                      : t("admin.emailRelayApiKeyPlaceholder")
                  }
                  aria-label={t("admin.emailRelayApiKeyPlaceholder")}
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button type="submit" size="sm" disabled={savingEmail}>
                {savingEmail ? t("common.saving") : t("admin.emailSave")}
              </Button>
              <Input
                type="email"
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder={t("admin.emailTestRecipientPlaceholder")}
                aria-label={t("admin.emailTestRecipientPlaceholder")}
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
                {testingEmail ? t("admin.emailSending") : t("admin.emailSendTest")}
              </Button>
              {emailCfg.lastTestStatus && (
                <Badge variant={emailCfg.lastTestStatus === "ok" ? "success" : "danger"}>
                  {t("admin.emailLastTest", { status: emailCfg.lastTestStatus })}
                </Badge>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
