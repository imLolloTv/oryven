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
import { AlertCircle, CheckCircle2, Lock, LogIn, RefreshCw, ShieldAlert, User } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext.tsx";
import { apiClient } from "../lib/api.ts";

export function LoginPage() {
  const { loading, bootstrapStatus, authProviders, user, authError, sessionExpired, refreshAuth } =
    useAuth();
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
  const oidcEnabled = authProviders?.oidcEnabled ?? false;
  const registrationMode =
    authProviders?.registrationMode ??
    (authProviders?.publicRegistrationEnabled ? "open" : "invite_only");
  const loginHref = `${authProviders?.loginPath ?? "/api/v1/auth/login"}?redirectTo=${encodeURIComponent(fromPath)}${
    inviteToken.trim() ? `&invite=${encodeURIComponent(inviteToken.trim())}` : ""
  }`;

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
    <div className="flex min-h-screen items-center justify-center bg-[#09090d] px-4 py-12 text-[#f4f4f6]">
      <div className="animate-page-in w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.1] bg-[#181822] shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
            <img src="/favicon.svg" alt="" className="h-7 w-7" />
          </div>
          <div>
            <div className="text-xl font-semibold tracking-tight text-[#f4f4f6]">Oryven</div>
            <div className="text-xs text-[#9c9caa]">Your personal media universe</div>
          </div>
        </div>

        <Card elevated>
          <CardHeader className="space-y-1.5">
            <CardTitle className="text-xl">
              {mode === "signin" ? "Sign in to Oryven" : "Create your Oryven account"}
            </CardTitle>
            <CardDescription>
              Your library, watchlist, ratings, and watch history stay private to your account.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {sessionExpired && (
              <output className="flex items-start gap-2.5 rounded-xl border border-[#d9a441]/30 bg-[#d9a441]/10 p-3.5 text-xs text-[#f2d699]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#d9a441]" />
                <span>Your session expired or was revoked. Please sign in again.</span>
              </output>
            )}

            {pendingNotice && (
              <output className="flex items-start gap-2.5 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3.5 text-xs text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>{pendingNotice}</span>
              </output>
            )}

            {callbackError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-[#d96b6b]/30 bg-[#d96b6b]/10 p-3.5 text-xs text-[#f7d4d4]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#eba1a1]" />
                <span>Authentication failed: {callbackError}</span>
              </div>
            )}

            {authError && (
              <div
                role="alert"
                className="space-y-3 rounded-xl border border-[#d96b6b]/30 bg-[#d96b6b]/10 p-3.5 text-xs text-[#f7d4d4]"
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
                className="flex items-start gap-2.5 rounded-xl border border-[#d96b6b]/30 bg-[#d96b6b]/10 p-3.5 text-xs text-[#f7d4d4]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#eba1a1]" />
                <span>{formError}</span>
              </div>
            )}

            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/[0.08] bg-[#0c0c12] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "signin"}
                onClick={() => {
                  setMode("signin");
                  setFormError(null);
                }}
                className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  mode === "signin"
                    ? "bg-[#8c7ae6] text-white"
                    : "text-[#9c9caa] hover:text-[#f4f4f6]"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "register"}
                onClick={() => {
                  setMode("register");
                  setFormError(null);
                }}
                className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  mode === "register"
                    ? "bg-[#8c7ae6] text-white"
                    : "text-[#9c9caa] hover:text-[#f4f4f6]"
                }`}
              >
                Create account
              </button>
            </div>

            {mode === "signin" ? (
              <form onSubmit={(e) => void handleLocalLogin(e)} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-identifier"
                    className="block text-xs font-medium text-[#d4d4dc]"
                  >
                    Username or email
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b6b7a]" />
                    <Input
                      id="login-identifier"
                      name="identifier"
                      autoComplete="username"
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
                    className="block text-xs font-medium text-[#d4d4dc]"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b6b7a]" />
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
                    className="block text-xs font-medium text-[#d4d4dc]"
                  >
                    Username
                  </label>
                  <Input
                    id="register-username"
                    name="username"
                    autoComplete="username"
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
                      className="block text-xs font-medium text-[#d4d4dc]"
                    >
                      Display name
                    </label>
                    <Input
                      id="register-display-name"
                      name="displayName"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Optional"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="register-email"
                      className="block text-xs font-medium text-[#d4d4dc]"
                    >
                      Email
                    </label>
                    <Input
                      id="register-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Optional"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="register-password"
                    className="block text-xs font-medium text-[#d4d4dc]"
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
                      className="block text-xs font-medium text-[#d4d4dc]"
                    >
                      Invite token{" "}
                      {registrationMode === "invite_only" ? "(required)" : "(optional)"}
                    </label>
                    <Input
                      id="register-invite"
                      name="inviteToken"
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
                  <div className="flex-grow border-t border-white/[0.08]" />
                  <span className="mx-3 shrink text-[11px] uppercase tracking-wider text-[#6b6b7a]">
                    or
                  </span>
                  <div className="flex-grow border-t border-white/[0.08]" />
                </div>

                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  className="w-full"
                  disabled={loading}
                  onClick={() => window.location.assign(loginHref)}
                >
                  <LogIn className="h-4 w-4" />
                  {loading ? "Checking instance…" : "Continue with OIDC"}
                </Button>
              </>
            )}

            {authProviders && (
              <p className="text-center text-xs text-[#6b6b7a]">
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
