import { OryvenApiError } from "@oryven/api-client";
import { normalizeUsername } from "@oryven/shared";
import {
  Avatar,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  useToast,
} from "@oryven/ui";
import { AlertCircle, ArrowRight } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { UsernameField } from "../components/profile/UsernameField.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { apiClient } from "../lib/api.ts";

export function OnboardingPage() {
  const { loading, bootstrapStatus, user, setUserProfile, markSessionExpired } = useAuth();
  const navigate = useNavigate();
  const { notify } = useToast();

  const [username, setUsername] = useState(user?.username ?? "");
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [usernameValid, setUsernameValid] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loading && bootstrapStatus?.status === "UNINITIALIZED") {
    return <Navigate to="/setup" replace />;
  }

  if (!loading && !user) {
    return <Navigate to="/login" replace />;
  }

  if (!loading && user?.usernameConfirmed) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!usernameValid) return;
    setSubmitting(true);
    setError(null);
    try {
      const updated = await apiClient.updateMyProfile({
        username: normalizeUsername(username),
        confirmUsername: true,
        displayName: displayName.trim() ? displayName.trim() : null,
      });
      setUserProfile(updated);
      notify(`Welcome to Oryven, @${updated.username}!`, "success");
      navigate("/", { replace: true });
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setError(
        err instanceof OryvenApiError
          ? err.message
          : "Unable to save your username. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-12 text-ink">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-ink/[0.12] bg-surface">
            <img src="/favicon.svg" alt="" className="h-6 w-6" />
          </div>
          <div>
            <div className="text-lg font-semibold tracking-tight text-ink">Oryven</div>
            <div className="text-xs text-ink-secondary">Choose your identity</div>
          </div>
        </div>

        <Card elevated>
          <CardHeader className="space-y-2">
            <CardTitle className="text-xl">Pick your username</CardTitle>
            <CardDescription>
              Choose the unique handle that identifies your Oryven account. You can change it later
              anytime in Profile or Settings.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
              <div className="flex items-center gap-3.5 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-3">
                <Avatar
                  src={user?.avatarUrl}
                  name={displayName.trim() || username.trim() || "Oryven"}
                  size="lg"
                />
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-ink">
                    {displayName.trim() || normalizeUsername(username) || "Your Name"}
                  </div>
                  <div className="truncate text-xs text-ink-secondary">
                    @{normalizeUsername(username) || "username"}
                  </div>
                </div>
              </div>

              <UsernameField
                id="onboarding-username"
                value={username}
                currentUsername={user?.username}
                onChange={setUsername}
                onValidityChange={setUsernameValid}
                disabled={submitting}
                label="Choose your username"
              />

              <div className="space-y-1.5">
                <label
                  htmlFor="onboarding-display-name"
                  className="block text-xs font-medium text-ink-subtle"
                >
                  Display name (optional)
                </label>
                <Input
                  id="onboarding-display-name"
                  type="text"
                  maxLength={128}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="How your name appears in Oryven"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-state-crimson/35 bg-state-crimson/10 p-3 text-xs text-state-crimson-pale"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-state-crimson-soft" />
                  <span>{error}</span>
                </div>
              )}

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={submitting || !usernameValid}
              >
                {submitting ? "Saving…" : "Continue to Oryven"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
