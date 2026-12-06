import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@oryven/ui";
import { AlertCircle, LogIn, RefreshCw, ShieldAlert } from "lucide-react";
import { Navigate, useLocation, useSearchParams } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext.tsx";

export function LoginPage() {
  const { loading, bootstrapStatus, authProviders, user, authError, sessionExpired, refreshAuth } =
    useAuth();
  const [searchParams] = useSearchParams();
  const location = useLocation();

  if (!loading && bootstrapStatus?.status === "UNINITIALIZED") {
    return <Navigate to="/setup" replace />;
  }

  if (!loading && user) {
    if (!user.usernameConfirmed) {
      return <Navigate to="/onboarding" replace />;
    }
    const state = location.state as { from?: string } | null;
    const redirectTarget =
      state?.from?.startsWith("/") && !state.from.startsWith("//") ? state.from : "/";
    return <Navigate to={redirectTarget} replace />;
  }

  const state = location.state as { from?: string } | null;
  const fromPath = state?.from?.startsWith("/") && !state.from.startsWith("//") ? state.from : "/";
  const callbackError = searchParams.get("error");
  const oidcEnabled = authProviders?.oidcEnabled ?? true;
  const loginHref = `${authProviders?.loginPath ?? "/api/v1/auth/login"}?redirectTo=${encodeURIComponent(fromPath)}`;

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
            <CardTitle className="text-xl">Sign in to Oryven</CardTitle>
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

            {!loading && !oidcEnabled && (
              <div
                role="alert"
                className="rounded-xl border border-[#d9a441]/30 bg-[#d9a441]/10 p-3.5 text-xs text-[#f2d699]"
              >
                OIDC provider is not configured on this instance yet.
              </div>
            )}

            <Button
              type="button"
              size="lg"
              className="w-full"
              disabled={loading || !oidcEnabled}
              onClick={() => window.location.assign(loginHref)}
            >
              <LogIn className="h-4 w-4" />
              {loading ? "Checking instance…" : "Continue with OIDC"}
            </Button>

            {authProviders && (
              <p className="text-center text-xs text-[#6b6b7a]">
                {authProviders.publicRegistrationEnabled
                  ? "New OIDC accounts can register on this instance."
                  : "Public registration is disabled. Existing accounts only."}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
