import { OryvenApiError } from "@oryven/api-client";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@oryven/ui";
import { AlertTriangle, KeyRound, ShieldCheck, Terminal } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext.tsx";
import { apiClient } from "../lib/api.ts";

export function SetupPage() {
  const { loading, bootstrapStatus, user, authError, refreshAuth } = useAuth();
  const [setupToken, setSetupToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loading && bootstrapStatus?.status === "INITIALIZED") {
    return <Navigate to={user ? "/" : "/login"} replace />;
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = setupToken.trim();
    if (trimmed.length < 16) {
      setError("Enter the full one-time setup token (at least 16 characters).");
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
          ? err.message
          : "Unable to verify setup token and start OIDC bootstrap.",
      );
      setSubmitting(false);
    }
  };

  const oidcConfigured = bootstrapStatus?.oidcConfigured ?? false;

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-12 text-zinc-100">
      <div className="w-full max-w-lg space-y-6">
        <div className="flex items-center justify-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-violet-400/30 bg-violet-500/15 shadow-[0_0_28px_-6px_rgba(139,92,246,0.65)]">
            <img src="/favicon.svg" alt="" className="h-7 w-7" />
          </div>
          <div>
            <div className="text-xl font-semibold tracking-tight text-white">Oryven</div>
            <div className="text-xs text-zinc-400">Self-hosted instance bootstrap</div>
          </div>
        </div>

        <Card className="border-violet-500/25 bg-[#0f0f18]/90">
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="violet">
                <ShieldCheck className="h-3.5 w-3.5" />
                {bootstrapStatus?.status ?? "Checking state"}
              </Badge>
              <Badge variant={oidcConfigured ? "success" : "warning"}>
                {oidcConfigured ? "OIDC configured" : "OIDC missing"}
              </Badge>
            </div>
            <CardTitle className="text-2xl text-white">Initialize your instance</CardTitle>
            <CardDescription className="text-zinc-300">
              Authenticate as the first instance administrator using the one-time setup token
              generated when Oryven started.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            {authError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-3.5 text-sm text-rose-200"
              >
                {authError}
              </div>
            )}

            {!loading && !oidcConfigured && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-950/30 p-3.5 text-sm text-amber-200"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <div>
                  OIDC environment variables (
                  <code className="text-amber-100">OIDC_ISSUER_URL</code>,{" "}
                  <code className="text-amber-100">OIDC_CLIENT_ID</code>,{" "}
                  <code className="text-amber-100">OIDC_CLIENT_SECRET</code>,{" "}
                  <code className="text-amber-100">OIDC_REDIRECT_URI</code>) must be configured on
                  the API before bootstrap can complete.
                </div>
              </div>
            )}

            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5 text-xs leading-relaxed text-zinc-400">
              <div className="mb-1.5 flex items-center gap-2 font-medium text-zinc-200">
                <Terminal className="h-3.5 w-3.5 text-violet-300" />
                Where to find your setup token
              </div>
              Check the <code className="text-zinc-200">oryven-api</code> startup logs for the
              bootstrap notice, inspect <code className="text-zinc-200">setup-token.txt</code>{" "}
              inside <code className="text-zinc-200">ORYVEN_DATA_DIR</code>, or set{" "}
              <code className="text-zinc-200">ORYVEN_SETUP_TOKEN</code>.
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-3.5 text-sm text-rose-200"
              >
                {error}
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="setup-token" className="block text-sm font-medium text-zinc-200">
                  One-time setup token
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
                  <input
                    id="setup-token"
                    name="setupToken"
                    type="password"
                    autoComplete="off"
                    required
                    value={setupToken}
                    onChange={(event) => setSetupToken(event.target.value)}
                    placeholder="Paste your one-time setup token"
                    className="w-full rounded-xl border border-white/10 bg-[#09090f] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/40"
                  />
                </div>
              </div>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={loading || submitting || !oidcConfigured}
              >
                {submitting ? "Verifying token & redirecting…" : "Verify token & sign in via OIDC"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
