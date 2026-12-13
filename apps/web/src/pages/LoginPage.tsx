import { OryvenApiError } from "@oryven/api-client";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "@oryven/ui";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Lock,
  LogIn,
  RefreshCw,
  ShieldAlert,
  User,
} from "lucide-react";
import { type FormEvent, useState } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { OidcProviderButton } from "../components/auth/OidcProviderButton.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";

interface AuthStatusBanner {
  tone: "pending" | "warning" | "danger";
  title: string;
  message: string;
}

function getAuthStatusBanner(status: string | null): AuthStatusBanner | null {
  switch (status) {
    case "pending_approval":
      return {
        tone: "pending",
        title: "Account pending administrator approval",
        message:
          "Your account request has been received. You will be able to sign in as soon as an administrator approves it.",
      };
    case "account_rejected":
      return {
        tone: "danger",
        title: "Registration request declined",
        message: "Your registration request was declined by an administrator on this instance.",
      };
    case "account_disabled":
      return {
        tone: "danger",
        title: "Account suspended",
        message:
          "This account has been deactivated by an administrator. Contact your instance owner for help.",
      };
    case "invite_required":
      return {
        tone: "warning",
        title: "Invitation required",
        message:
          "Public registration is disabled on this Oryven instance. Ask your administrator for an invite link.",
      };
    case "invite_invalid":
      return {
        tone: "danger",
        title: "Invalid or expired invite",
        message:
          "This registration invite link is invalid, expired, or has already reached its limit.",
      };
    case "invalid_state":
      return {
        tone: "warning",
        title: "Sign-in session expired",
        message: "Your sign-in flow expired or was already completed. Please try signing in again.",
      };
    case "oidc_not_configured":
      return {
        tone: "warning",
        title: "OIDC sign-in unavailable",
        message:
          "Single sign-on is not currently configured on this instance. Sign in with local credentials instead.",
      };
    case "oidc_error":
      return {
        tone: "danger",
        title: "Single sign-on failed",
        message: "The identity provider could not complete sign-in. Please try again.",
      };
    default:
      return null;
  }
}

export function LoginPage() {
  const { loading, bootstrapStatus, authProviders, user, authError, sessionExpired, refreshAuth } =
    useAuth();
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const initialInvite = searchParams.get("invite") ?? "";
  const [mode, setMode] = useState<"signin" | "register">(initialInvite ? "register" : "signin");
  const [identifier, setIdentifier] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteToken, setInviteToken] = useState(initialInvite);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);
  const [copiedRequestId, setCopiedRequestId] = useState(false);

  if (!loading && bootstrapStatus?.status === "UNINITIALIZED") {
    return <Navigate to="/setup" replace />;
  }

  const state = location.state as { from?: string } | null;
  const fromPath = state?.from?.startsWith("/") && !state.from.startsWith("//") ? state.from : "/";

  if (!loading && user) {
    if (!user.usernameConfirmed) {
      return <Navigate to="/onboarding" replace />;
    }
    return <Navigate to={fromPath} replace />;
  }

  const callbackError = searchParams.get("error");
  const statusParam = searchParams.get("status");
  const requestIdParam = searchParams.get("requestId");
  const statusBanner = getAuthStatusBanner(statusParam);
  const oidcEnabled = authProviders?.oidcEnabled ?? false;
  const registrationMode =
    authProviders?.registrationMode ??
    (authProviders?.publicRegistrationEnabled ? "open" : "invite_only");
  const canSignup =
    Boolean(initialInvite.trim()) ||
    (Boolean(authProviders) &&
      (registrationMode === "open" || registrationMode === "approval_required"));
  const effectiveMode: "signin" | "register" = canSignup ? mode : "signin";
  const loginHref = `${authProviders?.loginPath ?? "/api/v1/auth/login"}?redirectTo=${encodeURIComponent(fromPath)}${
    inviteToken.trim() ? `&invite=${encodeURIComponent(inviteToken.trim())}` : ""
  }`;

  const handleCopyRequestId = async () => {
    if (!requestIdParam) return;
    try {
      await navigator.clipboard.writeText(requestIdParam);
      setCopiedRequestId(true);
      window.setTimeout(() => setCopiedRequestId(false), 2000);
    } catch {
      // Clipboard may be unavailable.
    }
  };

  const handleLocalLogin = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setFormError(null);
    setPendingNotice(null);
    try {
      await apiClient.loginLocal({
        identifier: identifier.trim(),
        password,
      });
      await refreshAuth();
      navigate(fromPath, { replace: true });
    } catch (err) {
      setFormError(
        err instanceof OryvenApiError ? err.message : "Unable to sign in with local credentials.",
      );
      setSubmitting(false);
    }
  };

  const handleLocalRegister = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setFormError(null);
    setPendingNotice(null);
    try {
      const result = await apiClient.registerLocal({
        username: username.trim().toLowerCase(),
        password,
        displayName: displayName.trim() || null,
        email: email.trim() || null,
        inviteToken: inviteToken.trim() || null,
      });
      if (result.pendingApproval) {
        setPendingNotice(
          "Your account has been created and is waiting for administrator approval before you can sign in.",
        );
        setMode("signin");
        setPassword("");
        setSubmitting(false);
        return;
      }
      await refreshAuth();
      navigate(fromPath, { replace: true });
    } catch (err) {
      setFormError(err instanceof OryvenApiError ? err.message : "Unable to create account.");
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-12 text-ink">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-ink/[0.12] bg-surface">
            <img src="/favicon.svg" alt="" className="h-7 w-7" />
          </div>
          <div>
            <div className="text-xl font-semibold tracking-tight text-ink">Oryven</div>
            <div className="text-xs text-ink-secondary">Your media, your universe.</div>
          </div>
        </div>

        <Card elevated>
          <CardHeader className="space-y-1.5">
            <CardTitle className="text-xl">
              {effectiveMode === "signin" ? "Sign in to Oryven" : "Create your Oryven account"}
            </CardTitle>
            <CardDescription>
              Your library, watchlist, ratings, and watch history stay private to your account.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {sessionExpired && (
              <output className="flex items-start gap-2.5 rounded-xl border border-ink/30 bg-ink/10 p-3.5 text-xs text-ink">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
                <span>Your session expired or was revoked. Please sign in again.</span>
              </output>
            )}

            {pendingNotice && (
              <output className="flex items-start gap-2.5 rounded-xl border border-state-emerald/35 bg-state-emerald/12 p-3.5 text-xs text-state-emerald-pale">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-state-emerald" />
                <span>{pendingNotice}</span>
              </output>
            )}

            {statusBanner && (
              <div
                role={statusBanner.tone === "pending" ? "status" : "alert"}
                className={`space-y-2 rounded-xl border p-3.5 text-xs ${
                  statusBanner.tone === "pending"
                    ? "border-accent/35 bg-accent/10 text-ink"
                    : statusBanner.tone === "warning"
                      ? "border-state-amber/35 bg-state-amber/10 text-ink"
                      : "border-state-crimson/35 bg-state-crimson/10 text-state-crimson-pale"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {statusBanner.tone === "pending" ? (
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-state-crimson-soft" />
                  )}
                  <div className="space-y-1">
                    <p className="font-semibold text-ink">{statusBanner.title}</p>
                    <p className="text-ink-subtle">{statusBanner.message}</p>
                  </div>
                </div>
                {requestIdParam && (
                  <div className="flex items-center justify-between gap-2 border-t border-ink/[0.08] pt-2 text-[11px] text-ink-muted">
                    <span className="truncate font-mono">Ref: {requestIdParam}</span>
                    <button
                      type="button"
                      onClick={() => void handleCopyRequestId()}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-ink-subtle hover:text-ink"
                    >
                      {copiedRequestId ? (
                        <>
                          <Check className="h-3 w-3 text-state-emerald" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Copy ID
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}

            {callbackError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-state-crimson/35 bg-state-crimson/10 p-3.5 text-xs text-state-crimson-pale"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-state-crimson-soft" />
                <span>Authentication failed: {callbackError}</span>
              </div>
            )}

            {authError && (
              <div
                role="alert"
                className="space-y-3 rounded-xl border border-state-crimson/35 bg-state-crimson/10 p-3.5 text-xs text-state-crimson-pale"
              >
                <p>{authError}</p>
                <Button variant="secondary" size="sm" onClick={() => void refreshAuth()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry connection
                </Button>
              </div>
            )}

            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-state-crimson/35 bg-state-crimson/10 p-3.5 text-xs text-state-crimson-pale"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-state-crimson-soft" />
                <span>{formError}</span>
              </div>
            )}

            {canSignup && (
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="grid grid-cols-2 gap-1.5 rounded-xl border border-ink/[0.09] bg-canvas-subtle p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveMode === "signin"}
                  onClick={() => {
                    setMode("signin");
                    setFormError(null);
                  }}
                  className={`min-h-10 cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    effectiveMode === "signin"
                      ? "bg-accent-active text-accent-ink shadow-sm"
                      : "text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
                  }`}
                >
                  {t("auth.signIn")}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveMode === "register"}
                  onClick={() => {
                    setMode("register");
                    setFormError(null);
                  }}
                  className={`min-h-10 cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    effectiveMode === "register"
                      ? "bg-accent-active text-accent-ink shadow-sm"
                      : "text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
                  }`}
                >
                  {t("auth.createAccount")}
                </button>
              </div>
            )}

            {effectiveMode === "signin" ? (
              <form onSubmit={(e) => void handleLocalLogin(e)} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-identifier"
                    className="block text-xs font-medium text-ink-subtle"
                  >
                    Username or email
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                    <Input
                      id="login-identifier"
                      name="identifier"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="username or email"
                      className="pl-10"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-ink-subtle"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                    <Input
                      id="login-password"
                      name="password"
                      type="password"
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Your password"
                      className="pl-10"
                    />
                  </div>
                </div>

                <Button type="submit" size="lg" className="w-full" disabled={loading || submitting}>
                  <LogIn className="h-4 w-4" />
                  {submitting ? "Signing in…" : "Sign in"}
                </Button>
              </form>
            ) : (
              <form onSubmit={(e) => void handleLocalRegister(e)} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="register-username"
                    className="block text-xs font-medium text-ink-subtle"
                  >
                    Username
                  </label>
                  <Input
                    id="register-username"
                    name="username"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="lowercase_handle"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="register-display-name"
                      className="block text-xs font-medium text-ink-subtle"
                    >
                      Display name
                    </label>
                    <Input
                      id="register-display-name"
                      name="displayName"
                      autoComplete="name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Optional"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="register-email"
                      className="block text-xs font-medium text-ink-subtle"
                    >
                      Email
                    </label>
                    <Input
                      id="register-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Optional"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="register-password"
                    className="block text-xs font-medium text-ink-subtle"
                  >
                    Password (min 8 characters)
                  </label>
                  <Input
                    id="register-password"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Choose a strong password"
                  />
                </div>

                {(registrationMode === "invite_only" || initialInvite) && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="register-invite"
                      className="block text-xs font-medium text-ink-subtle"
                    >
                      Invite token{" "}
                      {registrationMode === "invite_only" ? "(required)" : "(optional)"}
                    </label>
                    <Input
                      id="register-invite"
                      name="inviteToken"
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      required={registrationMode === "invite_only"}
                      value={inviteToken}
                      onChange={(e) => setInviteToken(e.target.value)}
                      placeholder="Paste your invite token"
                    />
                  </div>
                )}

                <Button type="submit" size="lg" className="w-full" disabled={loading || submitting}>
                  {submitting ? "Creating account…" : "Create account"}
                </Button>
              </form>
            )}

            {oidcEnabled && (
              <>
                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-ink/[0.09]" />
                  <span className="mx-3 shrink text-[11px] tracking-wider text-ink-muted uppercase">
                    or
                  </span>
                  <div className="flex-grow border-t border-ink/[0.09]" />
                </div>

                <OidcProviderButton
                  provider={authProviders?.oidcProvider}
                  loading={loading}
                  onClick={() => window.location.assign(loginHref)}
                />
              </>
            )}

            {authProviders && (
              <p className="text-center text-xs text-ink-muted">
                {registrationMode === "open"
                  ? "Open registration is enabled on this instance."
                  : registrationMode === "approval_required"
                    ? "New registrations require administrator approval."
                    : "Invite-only registration. Ask your administrator for an invite token."}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
