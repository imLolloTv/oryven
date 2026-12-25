import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  useToast,
} from "@oryven/ui";
import { AlertCircle, Check, CheckCircle2, Copy, KeyRound, Sparkles } from "lucide-react";
import { useState } from "react";
import { type TranslationKey, useI18n } from "../../i18n/I18nContext.tsx";

interface ProviderPreset {
  id: string;
  name: string;
  nameKey?: TranslationKey;
  issuerExample: string;
  scopes: string;
  supportsPublicClient: boolean;
  stepKeys: readonly TranslationKey[];
}

const DEFAULT_PRESET: ProviderPreset = {
  id: "authentik",
  name: "Authentik",
  issuerExample: "https://auth.example.com/application/o/oryven/",
  scopes: "openid profile email",
  supportsPublicClient: true,
  stepKeys: [
    "admin.oidcPresetAuthentikStep1",
    "admin.oidcPresetAuthentikStep2",
    "admin.oidcPresetAuthentikStep3",
  ],
};

const PROVIDER_PRESETS: readonly ProviderPreset[] = [
  DEFAULT_PRESET,
  {
    id: "authelia",
    name: "Authelia",
    issuerExample: "https://auth.example.com",
    scopes: "openid profile email",
    supportsPublicClient: false,
    stepKeys: [
      "admin.oidcPresetAutheliaStep1",
      "admin.oidcPresetAutheliaStep2",
      "admin.oidcPresetAutheliaStep3",
    ],
  },
  {
    id: "pocket_id",
    name: "Pocket ID",
    issuerExample: "https://id.example.com",
    scopes: "openid profile email",
    supportsPublicClient: true,
    stepKeys: [
      "admin.oidcPresetPocketIdStep1",
      "admin.oidcPresetPocketIdStep2",
      "admin.oidcPresetPocketIdStep3",
    ],
  },
  {
    id: "keycloak",
    name: "Keycloak",
    issuerExample: "https://sso.example.com/realms/main",
    scopes: "openid profile email",
    supportsPublicClient: true,
    stepKeys: [
      "admin.oidcPresetKeycloakStep1",
      "admin.oidcPresetKeycloakStep2",
      "admin.oidcPresetKeycloakStep3",
    ],
  },
  {
    id: "google",
    name: "Google",
    issuerExample: "https://accounts.google.com",
    scopes: "openid profile email",
    supportsPublicClient: false,
    stepKeys: [
      "admin.oidcPresetGoogleStep1",
      "admin.oidcPresetGoogleStep2",
      "admin.oidcPresetGoogleStep3",
    ],
  },
  {
    id: "custom",
    name: "Custom OIDC",
    nameKey: "admin.oidcPresetCustomName",
    issuerExample: "https://idp.example.com",
    scopes: "openid profile email",
    supportsPublicClient: true,
    stepKeys: [
      "admin.oidcPresetCustomStep1",
      "admin.oidcPresetCustomStep2",
      "admin.oidcPresetCustomStep3",
    ],
  },
];

interface DiscoveryResult {
  ok: boolean;
  issuer: string | null;
  authorizationEndpoint: string | null;
  tokenEndpoint: string | null;
  jwksUri: string | null;
  pkceS256Supported: boolean;
  recommendedClientAuthMethod: string | null;
  warnings: string[];
  error: string | null;
}

export function OidcSetupWizard({ oidcCurrentlyEnabled }: { oidcCurrentlyEnabled?: boolean }) {
  const { t } = useI18n();
  const { notify } = useToast();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [presetId, setPresetId] = useState<string>("authentik");
  const [issuerUrl, setIssuerUrl] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [scopes, setScopes] = useState("openid profile email");
  const [testing, setTesting] = useState(false);
  const [probe, setProbe] = useState<DiscoveryResult | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const preset: ProviderPreset = PROVIDER_PRESETS.find((p) => p.id === presetId) ?? DEFAULT_PRESET;
  const redirectUri = `${window.location.origin}/api/v1/auth/callback`;

  const envSnippet = [
    `OIDC_ISSUER_URL=${(probe?.issuer ?? issuerUrl.trim()) || preset.issuerExample}`,
    `OIDC_CLIENT_ID=${clientId.trim() || "oryven"}`,
    ...(clientSecret.trim() ? [`OIDC_CLIENT_SECRET=${clientSecret.trim()}`] : []),
    `OIDC_REDIRECT_URI=${redirectUri}`,
    `OIDC_SCOPES=${scopes.trim() || "openid profile email"}`,
  ].join("\n");

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      notify(t("admin.oidcCopiedFieldToast", { label }), "success");
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      notify(t("admin.oidcClipboardUnavailable"), "error");
    }
  };

  const handleTestDiscovery = async () => {
    if (!issuerUrl.trim()) {
      notify(t("admin.oidcEnterIssuerFirst"), "error");
      return;
    }
    setTesting(true);
    setProbe(null);
    try {
      const res = await fetch("/api/v1/admin/oidc/test", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          issuerUrl: issuerUrl.trim(),
          hasClientSecret: Boolean(clientSecret.trim()),
        }),
      });
      const json = (await res.json()) as Omit<DiscoveryResult, "error"> & {
        error?: string | { message?: string } | null;
      };
      if (!res.ok) {
        const msg =
          json.error && typeof json.error === "object" && json.error.message
            ? json.error.message
            : t("admin.oidcDiscoveryFailed");
        notify(msg, "error");
        return;
      }
      const normalizedProbe: DiscoveryResult = {
        ...json,
        error: typeof json.error === "string" ? json.error : null,
      };
      setProbe(normalizedProbe);
      if (normalizedProbe.ok) {
        notify(t("admin.oidcDiscoveryVerifiedToast"), "success");
      } else {
        notify(normalizedProbe.error ?? t("admin.oidcDiscoveryIssue"), "error");
      }
    } finally {
      setTesting(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-accent" />
              {t("admin.oidcWizardTitle")}
            </CardTitle>
            <CardDescription>{t("admin.oidcWizardDesc")}</CardDescription>
          </div>
          <Badge variant={oidcCurrentlyEnabled ? "success" : "neutral"}>
            {oidcCurrentlyEnabled
              ? t("admin.oidcStatusActive")
              : t("admin.oidcStatusNotConfigured")}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Stepper */}
        <div className="grid grid-cols-3 gap-2">
          {[
            { num: 1 as const, label: t("admin.oidcStep1") },
            { num: 2 as const, label: t("admin.oidcStep2") },
            { num: 3 as const, label: t("admin.oidcStep3") },
          ].map((item) => (
            <button
              key={item.num}
              type="button"
              onClick={() => setStep(item.num)}
              className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                step === item.num
                  ? "border-accent/50 bg-accent/15 text-ink"
                  : "border-ink/[0.09] bg-canvas-subtle text-ink-secondary hover:text-ink"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {PROVIDER_PRESETS.map((p) => (
                <Button
                  key={p.id}
                  type="button"
                  size="sm"
                  variant={presetId === p.id ? "primary" : "secondary"}
                  onClick={() => {
                    setPresetId(p.id);
                    setScopes(p.scopes);
                  }}
                >
                  {p.nameKey ? t(p.nameKey) : p.name}
                </Button>
              ))}
            </div>

            <div className="space-y-2 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-4 text-xs">
              <p className="font-semibold text-ink">
                {t("admin.oidcSetupChecklist", {
                  provider: preset.nameKey ? t(preset.nameKey) : preset.name,
                })}
              </p>
              <ol className="list-inside list-decimal space-y-1 text-ink-subtle">
                {preset.stepKeys.map((sk) => (
                  <li key={sk}>{t(sk)}</li>
                ))}
              </ol>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ink/[0.08] bg-surface px-3 py-2">
                <div className="min-w-0">
                  <span className="text-ink-muted">{t("admin.oidcRedirectUriLabel")} </span>
                  <code className="font-mono text-ink">{redirectUri}</code>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => void copyText(redirectUri, "Redirect URI")}
                >
                  {copiedField === "Redirect URI" ? (
                    <Check className="h-3.5 w-3.5 text-state-emerald" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {t("common.copy")}
                </Button>
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="button" size="sm" onClick={() => setStep(2)}>
                {t("admin.oidcNextCredentials")}
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <label
                  htmlFor="oidc-wizard-issuer"
                  className="block text-xs font-medium text-ink-subtle"
                >
                  {t("admin.oidcIssuerUrlLabel")}
                </label>
                <Input
                  id="oidc-wizard-issuer"
                  value={issuerUrl}
                  onChange={(e) => setIssuerUrl(e.target.value)}
                  placeholder={preset.issuerExample}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="oidc-wizard-client-id"
                  className="block text-xs font-medium text-ink-subtle"
                >
                  {t("admin.oidcClientIdLabel")}
                </label>
                <Input
                  id="oidc-wizard-client-id"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder="oryven"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="oidc-wizard-secret"
                  className="block text-xs font-medium text-ink-subtle"
                >
                  {t("admin.oidcClientSecretLabel")}{" "}
                  {preset.supportsPublicClient
                    ? t("admin.oidcSecretOptionalPkce")
                    : t("auth.requiredSuffix")}
                </label>
                <Input
                  id="oidc-wizard-secret"
                  type="password"
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                  placeholder={t("admin.oidcSecretPlaceholder")}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={testing || !issuerUrl.trim()}
                onClick={() => void handleTestDiscovery()}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {testing ? t("admin.oidcTestingDiscovery") : t("admin.oidcTestDiscoveryBtn")}
              </Button>
              <Button type="button" size="sm" onClick={() => setStep(3)}>
                {t("admin.oidcNextSnippet")}
              </Button>
            </div>

            {probe && (
              <div
                role={probe.ok ? "status" : "alert"}
                className={`space-y-1.5 rounded-xl border p-3.5 text-xs ${
                  probe.ok
                    ? "border-state-emerald/35 bg-state-emerald/10 text-ink"
                    : "border-state-crimson/35 bg-state-crimson/10 text-state-crimson-pale"
                }`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  {probe.ok ? (
                    <CheckCircle2 className="h-4 w-4 text-state-emerald" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-state-crimson-soft" />
                  )}
                  {probe.ok
                    ? t("admin.oidcDiscoveryVerifiedMeta", {
                        method: probe.recommendedClientAuthMethod ?? "",
                      })
                    : (probe.error ?? t("admin.oidcDiscoveryFailed"))}
                </div>
                {probe.ok && (
                  <p className="text-ink-subtle">
                    {t("admin.oidcIssuerPrefix")} <code>{probe.issuer}</code> · PKCE S256:{" "}
                    {probe.pkceS256Supported
                      ? t("admin.oidcPkceSupported")
                      : t("admin.oidcPkceNotAdvertised")}
                  </p>
                )}
                {probe.warnings.map((w) => (
                  <p key={w} className="text-state-amber">
                    {t("admin.oidcWarningPrefix")} {w}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <p className="text-xs text-ink-secondary">
              {t("admin.oidcEnvInstructionsPrefix")}
              <code>.env</code> {t("admin.oidcEnvInstructionsOr")} <code>docker-compose.yml</code>
              {t("admin.oidcEnvInstructionsSuffix")}
            </p>

            <pre className="overflow-x-auto rounded-xl border border-ink/[0.1] bg-canvas-subtle p-4 font-mono text-xs text-ink">
              {envSnippet}
            </pre>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setStep(2)}>
                {t("admin.oidcBackToTest")}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void copyText(envSnippet, t("admin.oidcSnippetLabel"))}
              >
                {copiedField === t("admin.oidcSnippetLabel") ? (
                  <Check className="h-3.5 w-3.5 text-state-emerald" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {t("admin.oidcCopySnippetBtn")}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
