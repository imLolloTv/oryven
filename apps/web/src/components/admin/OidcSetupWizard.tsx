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

interface ProviderPreset {
  id: string;
  name: string;
  issuerExample: string;
  scopes: string;
  supportsPublicClient: boolean;
  steps: string[];
}

const DEFAULT_PRESET: ProviderPreset = {
  id: "authentik",
  name: "Authentik",
  issuerExample: "https://auth.example.com/application/o/oryven/",
  scopes: "openid profile email",
  supportsPublicClient: true,
  steps: [
    "Create an OAuth2/OpenID Provider + Application in Authentik.",
    "Set Client Type to Confidential (recommended) or Public with PKCE S256.",
    "Add the Redirect URI shown below to Strict Redirect URIs.",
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
    steps: [
      "Add an OIDC client entry under identity_providers.oidc.clients in configuration.yml.",
      "Enable PKCE (require_pkce: true, pkce_challenge_method: S256).",
      "Register the Redirect URI below under redirect_uris.",
    ],
  },
  {
    id: "pocket_id",
    name: "Pocket ID",
    issuerExample: "https://id.example.com",
    scopes: "openid profile email",
    supportsPublicClient: true,
    steps: [
      "Create a new OIDC Client in Pocket ID.",
      "Add the Redirect URI below as a Callback URL.",
      "Enable PKCE (public client) or copy the generated Client Secret.",
    ],
  },
  {
    id: "keycloak",
    name: "Keycloak",
    issuerExample: "https://sso.example.com/realms/main",
    scopes: "openid profile email",
    supportsPublicClient: true,
    steps: [
      "Create a new OpenID Connect client inside your Keycloak realm.",
      "Enable Standard Flow and set PKCE Code Challenge Method to S256.",
      "Add the Redirect URI below under Valid redirect URIs.",
    ],
  },
  {
    id: "google",
    name: "Google",
    issuerExample: "https://accounts.google.com",
    scopes: "openid profile email",
    supportsPublicClient: false,
    steps: [
      "Create an OAuth 2.0 Web Application credential in Google Cloud Console.",
      "Add the Redirect URI below under Authorized redirect URIs.",
      "Copy both Client ID and Client Secret.",
    ],
  },
  {
    id: "custom",
    name: "Custom OIDC",
    issuerExample: "https://idp.example.com",
    scopes: "openid profile email",
    supportsPublicClient: true,
    steps: [
      "Ensure your IdP exposes /.well-known/openid-configuration over HTTPS.",
      "Enable Authorization Code flow with PKCE S256.",
      "Register the Redirect URI below.",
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
      notify(`Copied ${label}.`, "success");
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      notify("Clipboard unavailable in this browser context.", "error");
    }
  };

  const handleTestDiscovery = async () => {
    if (!issuerUrl.trim()) {
      notify("Enter your OIDC Issuer URL first.", "error");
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
            : "Discovery test failed.";
        notify(msg, "error");
        return;
      }
      const normalizedProbe: DiscoveryResult = {
        ...json,
        error: typeof json.error === "string" ? json.error : null,
      };
      setProbe(normalizedProbe);
      if (normalizedProbe.ok) {
        notify("OIDC discovery verified successfully!", "success");
      } else {
        notify(normalizedProbe.error ?? "OIDC discovery check reported an issue.", "error");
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
              Guided OIDC Configuration Wizard
            </CardTitle>
            <CardDescription>
              Step-by-step setup, live discovery verification, and environment generator for Single
              Sign-On.
            </CardDescription>
          </div>
          <Badge variant={oidcCurrentlyEnabled ? "success" : "neutral"}>
            {oidcCurrentlyEnabled ? "OIDC Active" : "OIDC Not Configured"}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Stepper */}
        <div className="grid grid-cols-3 gap-2">
          {[
            { num: 1 as const, label: "1. Provider" },
            { num: 2 as const, label: "2. Test Discovery" },
            { num: 3 as const, label: "3. Apply Config" },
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
                  {p.name}
                </Button>
              ))}
            </div>

            <div className="space-y-2 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-4 text-xs">
              <p className="font-semibold text-ink">{preset.name} setup checklist</p>
              <ol className="list-inside list-decimal space-y-1 text-ink-subtle">
                {preset.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ink/[0.08] bg-surface px-3 py-2">
                <div className="min-w-0">
                  <span className="text-ink-muted">Redirect URI: </span>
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
                  Copy
                </Button>
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="button" size="sm" onClick={() => setStep(2)}>
                Next: Enter credentials &amp; test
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
                  OIDC Issuer URL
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
                  Client ID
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
                  Client Secret{" "}
                  {preset.supportsPublicClient ? "(optional for PKCE public)" : "(required)"}
                </label>
                <Input
                  id="oidc-wizard-secret"
                  type="password"
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                  placeholder="Optional if public PKCE client"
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
                {testing ? "Testing discovery…" : "Test OIDC Discovery"}
              </Button>
              <Button type="button" size="sm" onClick={() => setStep(3)}>
                Next: Generate .env snippet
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
                    ? `Discovery verified · Auth method: ${probe.recommendedClientAuthMethod}`
                    : (probe.error ?? "Discovery check failed")}
                </div>
                {probe.ok && (
                  <p className="text-ink-subtle">
                    Issuer: <code>{probe.issuer}</code> · PKCE S256:{" "}
                    {probe.pkceS256Supported ? "Supported" : "Not advertised"}
                  </p>
                )}
                {probe.warnings.map((w) => (
                  <p key={w} className="text-state-amber">
                    Warning: {w}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <p className="text-xs text-ink-secondary">
              Add these environment variables to your Oryven API container (<code>.env</code> or{" "}
              <code>docker-compose.yml</code>) and restart the API service:
            </p>

            <pre className="overflow-x-auto rounded-xl border border-ink/[0.1] bg-canvas-subtle p-4 font-mono text-xs text-ink">
              {envSnippet}
            </pre>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setStep(2)}>
                Back to test
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void copyText(envSnippet, "OIDC .env snippet")}
              >
                {copiedField === "OIDC .env snippet" ? (
                  <Check className="h-3.5 w-3.5 text-state-emerald" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                Copy .env snippet
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
