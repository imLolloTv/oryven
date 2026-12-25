import { OryvenApiError } from "@oryven/api-client";
import { CURRENT_TERMS_VERSION, normalizeUsername } from "@oryven/shared";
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
import { useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";

export function OnboardingPage() {
  const { loading, bootstrapStatus, user, setUserProfile, markSessionExpired } = useAuth();
  const { t, formatApiError } = useI18n();
  const navigate = useNavigate();
  const { notify } = useToast();

  const [username, setUsername] = useState(user?.username ?? "");
  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [usernameValid, setUsernameValid] = useState(true);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loading && bootstrapStatus?.status === "UNINITIALIZED") {
    return <Navigate to="/setup" replace />;
  }

  if (!loading && !user) {
    return <Navigate to="/login" replace />;
  }

  if (!loading && user?.usernameConfirmed && user.termsAcceptedVersion === CURRENT_TERMS_VERSION) {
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
        termsAcceptedVersion: CURRENT_TERMS_VERSION,
        displayName: displayName.trim() ? displayName.trim() : null,
      });
      setUserProfile(updated);
      notify(t("onboarding.welcomeToast"), "success");
      navigate("/", { replace: true });
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setError(formatApiError(err, t("errors.INTERNAL_ERROR")));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="oryven-auth-backdrop flex min-h-dvh items-center justify-center px-4 py-12 text-ink">
      <div className="animate-page-enter w-full max-w-md space-y-6">
        <div className="flex items-center justify-center gap-2.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-accent/30 bg-accent/12 shadow-[inset_0_1px_0_rgba(242,237,228,0.1),0_8px_24px_rgba(229,160,13,0.16)]">
            <img src="/favicon.svg?v=3" alt="" width={24} height={24} className="h-6 w-6" />
          </div>
          <div>
            <div className="text-lg font-semibold tracking-tight text-ink">Oryven</div>
            <div className="text-xs text-ink-secondary">{t("onboarding.title")}</div>
          </div>
        </div>

        <Card elevated className="oryven-glass-panel rounded-2xl">
          <CardHeader className="space-y-2">
            <CardTitle className="text-xl">{t("onboarding.title")}</CardTitle>
            <CardDescription>{t("onboarding.subtitle")}</CardDescription>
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
                    {displayName.trim() ||
                      normalizeUsername(username) ||
                      t("onboarding.yourNameFallback")}
                  </div>
                  <div className="truncate text-xs text-ink-secondary">
                    @{normalizeUsername(username) || t("auth.usernamePlaceholder")}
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
                label={t("onboarding.chooseUsername")}
              />

              <div className="space-y-1.5">
                <label
                  htmlFor="onboarding-display-name"
                  className="block text-xs font-medium text-ink-subtle"
                >
                  {t("onboarding.displayNameLabel")}
                </label>
                <Input
                  id="onboarding-display-name"
                  type="text"
                  maxLength={128}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={t("onboarding.displayNamePlaceholder")}
                />
              </div>

              <label
                htmlFor="accept-terms"
                className="flex items-start gap-2.5 text-sm text-ink-secondary"
              >
                <input
                  id="accept-terms"
                  type="checkbox"
                  required
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-1 accent-accent"
                />
                <span>
                  {t("legal.acceptTermsPrefix")}{" "}
                  <a
                    href="/legal"
                    target="_blank"
                    rel="noreferrer"
                    className="text-accent underline underline-offset-4"
                  >
                    {t("legal.termsTitle")}
                  </a>
                  .
                </span>
              </label>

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
                disabled={submitting || !usernameValid || !termsAccepted}
              >
                {submitting ? t("onboarding.saving") : t("onboarding.continueBtn")}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
