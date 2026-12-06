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
import { AlertCircle, ArrowRight, Sparkles } from "lucide-react";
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
    <div className="flex min-h-screen items-center justify-center bg-[#09090d] px-4 py-12 text-[#f4f4f6]">
      <div className="animate-page-in w-full max-w-md space-y-6">
        <div className="flex items-center justify-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.1] bg-[#181822]">
            <img src="/favicon.svg" alt="" className="h-6 w-6" />
          </div>
          <div>
            <div className="text-lg font-semibold tracking-tight text-white">Oryven</div>
            <div className="text-xs text-[#9c9caa]">Choose your identity</div>
          </div>
        </div>

        <Card elevated>
          <CardHeader className="space-y-2">
            <div className="inline-flex w-fit items-center gap-1.5 rounded-md bg-[#8c7ae6]/14 px-2.5 py-1 text-[11px] font-medium text-[#c4b8f8]">
              <Sparkles className="h-3 w-3" />
              First-time setup
            </div>
            <CardTitle className="text-xl">Pick your username</CardTitle>
            <CardDescription>
              Choose the unique handle that identifies your Oryven account. You can change it later
              anytime in Profile or Settings.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
              <div className="flex items-center gap-3.5 rounded-xl border border-white/[0.06] bg-[#0c0c12] p-3">
                <Avatar
                  src={user?.avatarUrl}
                  name={displayName.trim() || username.trim() || "Oryven"}
                  size="lg"
                />
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-[#f4f4f6]">
                    {displayName.trim() || normalizeUsername(username) || "Your Name"}
                  </div>
                  <div className="truncate text-xs text-[#9c9caa]">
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
                  className="block text-xs font-medium text-[#d4d4dc]"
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
                  className="flex items-start gap-2 rounded-xl border border-[#d96b6b]/30 bg-[#d96b6b]/10 p-3 text-xs text-[#f7d4d4]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#eba1a1]" />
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
