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
    <div className="flex min-h-screen items-center justify-center bg-[#09090d] px-4 py-12 text-[#f4f4f6]">
      <div className="animate-page-in w-full max-w-lg space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.1] bg-[#181822] shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
            <img src="/favicon.svg" alt="" className="h-7 w-7" />
          </div>
          <div>
            <div className="text-xl font-semibold tracking-tight text-[#f4f4f6]">Oryven</div>
            <div className="text-xs text-[#9c9caa]">Self-hosted instance setup</div>
          </div>
        </div>

        <Card elevated>
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="accent">
                <ShieldCheck className="h-3 w-3" />
                {bootstrapStatus?.status ?? "Checking state"}
              </Badge>
              <Badge variant={oidcConfigured ? "success" : "warning"}>
                {oidcConfigured ? "OIDC configured" : "OIDC missing"}
              </Badge>
            </div>
            <CardTitle className="text-xl">Initialize your instance</CardTitle>
            <CardDescription>
              Sign in as the first administrator using the one-time setup token generated when
              Oryven started. You will pick your username right after sign-in.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            {authError && (
              <div
                role="alert"
                className="rounded-xl border border-[#d96b6b]/30 bg-[#d96b6b]/10 p-3.5 text-xs text-[#f7d4d4]"
              >
                {authError}
              </div>
            )}

            {!loading && !oidcConfigured && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-xl border border-[#d9a441]/30 bg-[#d9a441]/10 p-3.5 text-xs text-[#f2d699]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#d9a441]" />
                <div>
                  OIDC environment variables (<code className="text-white">OIDC_ISSUER_URL</code>,{" "}
                  <code className="text-white">OIDC_CLIENT_ID</code>,{" "}
                  <code className="text-white">OIDC_CLIENT_SECRET</code>,{" "}
                  <code className="text-white">OIDC_REDIRECT_URI</code>) must be configured on the
                  API before bootstrap can complete.
                </div>
              </div>
            )}

            <div className="rounded-xl border border-white/[0.06] bg-[#0c0c12] p-3.5 text-xs leading-relaxed text-[#9c9caa]">
              <div className="mb-1.5 flex items-center gap-2 font-medium text-[#f4f4f6]">
                <Terminal className="h-3.5 w-3.5 text-[#8c7ae6]" />
                Where to find your setup token
              </div>
              Check the <code className="text-[#d4d4dc]">oryven-api</code> startup logs, inspect{" "}
              <code className="text-[#d4d4dc]">setup-token.txt</code> inside{" "}
              <code className="text-[#d4d4dc]">ORYVEN_DATA_DIR</code>, or set{" "}
              <code className="text-[#d4d4dc]">ORYVEN_SETUP_TOKEN</code>.
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-[#d96b6b]/30 bg-[#d96b6b]/10 p-3.5 text-xs text-[#f7d4d4]"
              >
                {error}
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="setup-token" className="block text-xs font-medium text-[#d4d4dc]">
                  One-time setup token
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b6b7a]" />
                  <Input
                    id="setup-token"
                    name="setupToken"
                    type="password"
                    autoComplete="off"
                    required
                    value={setupToken}
                    onChange={(event) => setSetupToken(event.target.value)}
                    placeholder="Paste your one-time setup token"
                    className="pl-10"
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
