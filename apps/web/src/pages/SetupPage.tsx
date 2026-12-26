import { OryvenApiError } from "@oryven/api-client";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "@oryven/ui";
import { KeyRound, Lock, ShieldCheck, Terminal, User } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";

export function SetupPage() {
  const { loading, bootstrapStatus, user, authError, refreshAuth } = useAuth();
  const { t, formatApiError } = useI18n();
  const navigate = useNavigate();
  const oidcConfigured = bootstrapStatus?.oidcConfigured ?? false;

  const [mode, setMode] = useState<"oidc" | "local">("local");
  const [setupToken, setSetupToken] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading) {
      setMode(oidcConfigured ? "oidc" : "local");
    }
  }, [loading, oidcConfigured]);

  if (!loading && bootstrapStatus?.status === "INITIALIZED") {
    return <Navigate to={user ? "/" : "/login"} replace />;
  }

  const handleOidcSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = setupToken.trim();
    if (trimmed.length < 16) {
      setError(t("setup.tokenTooShort"));
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const response = await apiClient.startBootstrap(trimmed, "/");
      window.location.assign(response.authorizationUrl);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 409) {
        await refreshAuth();
        return;
      }
      setError(
        err instanceof OryvenApiError
          ? err.messageCode
            ? formatApiError(err, t("setup.oidcBootstrapFailed"))
            : err.message
          : t("setup.oidcBootstrapFailed"),
      );
      setSubmitting(false);
    }
  };

  const handleLocalSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = setupToken.trim();
    if (trimmed.length < 16) {
      setError(t("setup.tokenTooShort"));
      return;
    }
    if (password.length < 8) {
      setError(t("setup.passwordTooShort"));
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await apiClient.bootstrapLocal({
        setupToken: trimmed,
        username: username.trim().toLowerCase(),
        password,
        displayName: displayName.trim() || null,
        email: email.trim() || null,
      });
      await refreshAuth();
      navigate("/", { replace: true });
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 409) {
        await refreshAuth();
      }
      setError(
        err instanceof OryvenApiError
          ? err.messageCode
            ? formatApiError(err, t("setup.localBootstrapFailed"))
            : err.message
          : t("setup.localBootstrapFailed"),
      );
      setSubmitting(false);
    }
  };

  return (
    <main className="oryven-auth-backdrop flex min-h-dvh items-center justify-center px-4 py-12 text-ink">
      <div className="animate-page-enter w-full max-w-lg space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-accent/30 bg-accent/12 shadow-[inset_0_1px_0_rgba(242,237,228,0.1),0_8px_24px_rgba(229,160,13,0.16)]">
            <img src="/favicon.svg?v=3" alt="" width={28} height={28} className="h-7 w-7" />
          </div>
          <div>
            <div className="text-xl font-semibold tracking-tight text-ink">Oryven</div>
            <div className="text-xs text-ink-secondary">{t("setup.selfHostedSubtitle")}</div>
          </div>
        </div>

        <Card elevated className="oryven-glass-panel rounded-2xl">
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="accent">
                <ShieldCheck className="h-3 w-3" />
                {bootstrapStatus?.status === "UNINITIALIZED"
                  ? t("setup.statusUninitialized")
                  : bootstrapStatus?.status === "INITIALIZED"
                    ? t("setup.statusInitialized")
                    : (bootstrapStatus?.status ?? t("setup.checkingState"))}
              </Badge>
              <Badge variant={oidcConfigured ? "success" : "neutral"}>
                {oidcConfigured ? t("setup.oidcAndLocalReady") : t("setup.localPasswordSetup")}
              </Badge>
            </div>
            <CardTitle className="text-xl">{t("setup.initializeTitle")}</CardTitle>
            <CardDescription>{t("setup.initializeDesc")}</CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            {authError && (
              <div
                role="alert"
                className="rounded-xl border border-state-crimson/35 bg-state-crimson/10 p-3.5 text-xs text-state-crimson-pale"
              >
                {authError}
              </div>
            )}

            <div className="rounded-xl border border-ink/[0.08] bg-canvas-subtle p-3.5 text-xs leading-relaxed text-ink-secondary">
              <div className="mb-1.5 flex items-center gap-2 font-medium text-ink">
                <Terminal className="h-3.5 w-3.5 text-ink" />
                {t("setup.whereToFindToken")}
              </div>
              {t("setup.whereToFindTokenPrefix")}{" "}
              <code className="text-ink-subtle">oryven_api</code> {t("setup.whereToFindTokenMid1")}{" "}
              <code className="text-ink-subtle">setup-token.txt</code>{" "}
              {t("setup.whereToFindTokenMid2")}{" "}
              <code className="text-ink-subtle">ORYVEN_DATA_DIR</code>
              {t("setup.whereToFindTokenMid3")}{" "}
              <code className="text-ink-subtle">ORYVEN_SETUP_TOKEN</code>.
            </div>

            {oidcConfigured && (
              <div
                role="tablist"
                aria-label={t("setup.setupMethodAria")}
                className="grid grid-cols-2 gap-1.5 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "oidc"}
                  onClick={() => {
                    setMode("oidc");
                    setError(null);
                  }}
                  className={`min-h-10 cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    mode === "oidc"
                      ? "bg-accent-active text-accent-ink shadow-sm"
                      : "text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
                  }`}
                >
                  {t("setup.oidcTab")}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "local"}
                  onClick={() => {
                    setMode("local");
                    setError(null);
                  }}
                  className={`min-h-10 cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    mode === "local"
                      ? "bg-accent-active text-accent-ink shadow-sm"
                      : "text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
                  }`}
                >
                  {t("setup.localTab")}
                </button>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-state-crimson/35 bg-state-crimson/10 p-3.5 text-xs text-state-crimson-pale"
              >
                {error}
              </div>
            )}

            {mode === "oidc" && oidcConfigured ? (
              <form onSubmit={(e) => void handleOidcSubmit(e)} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="setup-token"
                    className="block text-xs font-medium text-ink-subtle"
                  >
                    {t("setup.setupTokenLabel")}
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                    <Input
                      id="setup-token"
                      name="setupToken"
                      type="password"
                      autoComplete="off"
                      required
                      value={setupToken}
                      onChange={(event) => setSetupToken(event.target.value)}
                      placeholder={t("setup.setupTokenPlaceholder")}
                      className="pl-10"
                    />
                  </div>
                </div>

                <Button type="submit" size="lg" className="w-full" disabled={loading || submitting}>
                  {submitting ? t("setup.verifyingTokenRedirect") : t("setup.verifyTokenOidc")}
                </Button>
              </form>
            ) : (
              <form onSubmit={(e) => void handleLocalSubmit(e)} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="setup-token"
                    className="block text-xs font-medium text-ink-subtle"
                  >
                    {t("setup.setupTokenLabel")}
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                    <Input
                      id="setup-token"
                      name="setupToken"
                      type="password"
                      autoComplete="off"
                      required
                      value={setupToken}
                      onChange={(event) => setSetupToken(event.target.value)}
                      placeholder={t("setup.setupTokenPlaceholder")}
                      className="pl-10"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="setup-username"
                      className="block text-xs font-medium text-ink-subtle"
                    >
                      {t("setup.adminUsernameLabel")}
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                      <Input
                        id="setup-username"
                        name="username"
                        autoComplete="username"
                        autoCapitalize="none"
                        spellCheck={false}
                        required
                        value={username}
                        onChange={(event) => setUsername(event.target.value)}
                        placeholder={t("setup.adminUsernamePlaceholder")}
                        className="pl-10"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="setup-display-name"
                      className="block text-xs font-medium text-ink-subtle"
                    >
                      {t("onboarding.displayNameLabel")}
                    </label>
                    <Input
                      id="setup-display-name"
                      name="displayName"
                      autoComplete="name"
                      value={displayName}
                      onChange={(event) => setDisplayName(event.target.value)}
                      placeholder={t("setup.displayNamePlaceholder")}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="setup-email"
                    className="block text-xs font-medium text-ink-subtle"
                  >
                    {t("setup.emailOptionalLabel")}
                  </label>
                  <Input
                    id="setup-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="admin@example.com"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="setup-password"
                    className="block text-xs font-medium text-ink-subtle"
                  >
                    {t("auth.passwordMin8")}
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                    <Input
                      id="setup-password"
                      name="password"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder={t("auth.chooseStrongPassword")}
                      className="pl-10"
                    />
                  </div>
                </div>

                <Button type="submit" size="lg" className="w-full" disabled={loading || submitting}>
                  {submitting ? t("setup.creatingAdmin") : t("setup.createAdminBtn")}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
