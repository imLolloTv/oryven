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
import { apiClient } from "../lib/api.ts";

export function SetupPage() {
  const { loading, bootstrapStatus, user, authError, refreshAuth } = useAuth();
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

  const handleLocalSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = setupToken.trim();
    if (trimmed.length < 16) {
      setError("Enter the full one-time setup token (at least 16 characters).");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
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
          ? err.message
          : "Unable to initialize local administrator account.",
      );
      setSubmitting(false);
    }
  };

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
              <Badge variant={oidcConfigured ? "success" : "neutral"}>
                {oidcConfigured ? "OIDC + Local ready" : "Local password setup"}
              </Badge>
            </div>
            <CardTitle className="text-xl">Initialize your instance</CardTitle>
            <CardDescription>
              Create the first administrator using the one-time setup token generated when Oryven
              started — with a local password or via OIDC.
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

            <div className="rounded-xl border border-white/[0.06] bg-[#0c0c12] p-3.5 text-xs leading-relaxed text-[#9c9caa]">
              <div className="mb-1.5 flex items-center gap-2 font-medium text-[#f4f4f6]">
                <Terminal className="h-3.5 w-3.5 text-[#8c7ae6]" />
                Where to find your setup token
              </div>
              Check the <code className="text-[#d4d4dc]">oryven_api</code> startup logs, inspect{" "}
              <code className="text-[#d4d4dc]">setup-token.txt</code> inside{" "}
              <code className="text-[#d4d4dc]">ORYVEN_DATA_DIR</code>, or set{" "}
              <code className="text-[#d4d4dc]">ORYVEN_SETUP_TOKEN</code>.
            </div>

            {oidcConfigured && (
              <div
                role="tablist"
                aria-label="Setup method"
                className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/[0.08] bg-[#0c0c12] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "oidc"}
                  onClick={() => {
                    setMode("oidc");
                    setError(null);
                  }}
                  className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                    mode === "oidc"
                      ? "bg-[#8c7ae6] text-white"
                      : "text-[#9c9caa] hover:text-[#f4f4f6]"
                  }`}
                >
                  OIDC Sign-In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "local"}
                  onClick={() => {
                    setMode("local");
                    setError(null);
                  }}
                  className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                    mode === "local"
                      ? "bg-[#8c7ae6] text-white"
                      : "text-[#9c9caa] hover:text-[#f4f4f6]"
                  }`}
                >
                  Local Account
                </button>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-[#d96b6b]/30 bg-[#d96b6b]/10 p-3.5 text-xs text-[#f7d4d4]"
              >
                {error}
              </div>
            )}

            {mode === "oidc" && oidcConfigured ? (
              <form onSubmit={(e) => void handleOidcSubmit(e)} className="space-y-4">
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

                <Button type="submit" size="lg" className="w-full" disabled={loading || submitting}>
                  {submitting
                    ? "Verifying token & redirecting…"
                    : "Verify token & sign in via OIDC"}
                </Button>
              </form>
            ) : (
              <form onSubmit={(e) => void handleLocalSubmit(e)} className="space-y-4">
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

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="setup-username"
                      className="block text-xs font-medium text-[#d4d4dc]"
                    >
                      Admin username
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b6b7a]" />
                      <Input
                        id="setup-username"
                        name="username"
                        autoComplete="username"
                        required
                        value={username}
                        onChange={(event) => setUsername(event.target.value)}
                        placeholder="e.g. lorenzo"
                        className="pl-10"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="setup-display-name"
                      className="block text-xs font-medium text-[#d4d4dc]"
                    >
                      Display name (optional)
                    </label>
                    <Input
                      id="setup-display-name"
                      name="displayName"
                      value={displayName}
                      onChange={(event) => setDisplayName(event.target.value)}
                      placeholder="e.g. Lorenzo"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="setup-email" className="block text-xs font-medium text-[#d4d4dc]">
                    Email (optional)
                  </label>
                  <Input
                    id="setup-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@example.com"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="setup-password"
                    className="block text-xs font-medium text-[#d4d4dc]"
                  >
                    Password (min 8 characters)
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b6b7a]" />
                    <Input
                      id="setup-password"
                      name="password"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Choose a strong password"
                      className="pl-10"
                    />
                  </div>
                </div>

                <Button type="submit" size="lg" className="w-full" disabled={loading || submitting}>
                  {submitting
                    ? "Creating administrator…"
                    : "Create administrator & initialize Oryven"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
