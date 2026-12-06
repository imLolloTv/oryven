import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@oryven/ui";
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
    <div className="flex min-h-screen items-center justify-center px-4 py-12 text-zinc-100">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-violet-400/30 bg-violet-500/15 shadow-[0_0_28px_-6px_rgba(139,92,246,0.65)]">
            <img src="/favicon.svg" alt="" className="h-7 w-7" />
          </div>
          <div>
            <div className="text-xl font-semibold tracking-tight text-white">Oryven</div>
            <div className="text-xs text-zinc-400">Your media, your universe</div>
          </div>
        </div>

        <Card className="border-violet-500/20 bg-[#0f0f18]/90">
          <CardHeader className="space-y-2.5">
            <Badge variant="violet" className="w-fit">
              OIDC Authentication
            </Badge>
            <CardTitle className="text-2xl text-white">Sign in to Oryven</CardTitle>
            <CardDescription className="text-zinc-300">
              Your movie library, watchlist, ratings, and watch history are strictly private to your
              authenticated account.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {sessionExpired && (
              <output className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-950/30 p-3.5 text-sm text-amber-200">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <span>Your session expired or was revoked. Please sign in again.</span>
              </output>
            )}

            {callbackError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-950/30 p-3.5 text-sm text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
                <span>Authentication failed: {callbackError}</span>
              </div>
            )}

            {authError && (
              <div
                role="alert"
                className="space-y-3 rounded-xl border border-rose-500/30 bg-rose-950/30 p-3.5 text-sm text-rose-200"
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
                className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-3.5 text-sm text-amber-200"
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
              <p className="text-center text-xs text-zinc-400">
                {authProviders.publicRegistrationEnabled
                  ? "Public registration is enabled on this instance for new OIDC accounts."
                  : "Public self-registration is disabled. Existing accounts only."}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
