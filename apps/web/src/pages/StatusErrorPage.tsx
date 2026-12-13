import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@oryven/ui";
import { AlertTriangle, ArrowLeft, Check, Copy, Home, LogIn, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useI18n } from "../i18n/I18nContext.tsx";

interface ErrorCopy {
  title: string;
  description: string;
  tone: "warning" | "danger";
}

function getErrorCopy(code: string | null): ErrorCopy {
  switch (code) {
    case "401":
      return {
        title: "Authentication required",
        description:
          "Your session has expired or you need to sign in before viewing this resource.",
        tone: "warning",
      };
    case "403":
      return {
        title: "Access denied",
        description: "You do not have permission to access this resource on this Oryven instance.",
        tone: "danger",
      };
    case "404":
      return {
        title: "Page or resource not found",
        description: "The requested destination does not exist or may have been moved.",
        tone: "warning",
      };
    case "503":
      return {
        title: "Service temporarily unavailable",
        description:
          "Oryven is currently unable to complete this request. Please try again shortly.",
        tone: "warning",
      };
    default:
      return {
        title: "Something went wrong",
        description:
          "An unexpected error occurred while processing your request. You can try again or return home.",
        tone: "danger",
      };
  }
}

export function StatusErrorPage() {
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const [copied, setCopied] = useState(false);

  const code = searchParams.get("code") ?? "500";
  const requestId = searchParams.get("requestId");
  const copy = getErrorCopy(code);
  const localizedTitle =
    code === "404"
      ? t("statusError.notFoundTitle")
      : code === "403"
        ? t("statusError.forbiddenTitle")
        : code === "500"
          ? t("statusError.title")
          : copy.title;

  const handleCopyRequestId = async () => {
    if (!requestId) return;
    try {
      await navigator.clipboard.writeText(requestId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-12 text-ink">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-ink/[0.12] bg-surface">
            <img src="/favicon.svg" alt="" className="h-7 w-7" />
          </div>
          <div className="text-xl font-semibold tracking-tight text-ink">Oryven</div>
        </div>

        <Card elevated>
          <CardHeader className="space-y-2 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-state-crimson/30 bg-state-crimson/12 text-state-crimson-soft">
              {copy.tone === "danger" ? (
                <ShieldAlert className="h-5 w-5" />
              ) : (
                <AlertTriangle className="h-5 w-5" />
              )}
            </div>
            <div className="text-xs font-semibold tracking-wider text-ink-muted uppercase tabular-nums">
              Error {code}
            </div>
            <CardTitle className="text-xl">{localizedTitle}</CardTitle>
            <CardDescription>{copy.description}</CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {requestId && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3 py-2 text-xs">
                <div className="min-w-0">
                  <span className="text-ink-muted">Request ID: </span>
                  <code className="truncate font-mono text-ink-subtle">{requestId}</code>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleCopyRequestId()}
                  className="h-7 shrink-0 px-2 text-xs"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-state-emerald" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </>
                  )}
                </Button>
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row">
              <Link to="/" className="flex-1">
                <Button type="button" variant="primary" size="lg" className="w-full">
                  <Home className="h-4 w-4" />
                  Go home
                </Button>
              </Link>
              <Link to="/login" className="flex-1">
                <Button type="button" variant="secondary" size="lg" className="w-full">
                  <LogIn className="h-4 w-4" />
                  Sign in
                </Button>
              </Link>
            </div>

            <button
              type="button"
              onClick={() => window.history.back()}
              className="mx-auto flex cursor-pointer items-center gap-1.5 text-xs text-ink-muted transition-colors hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Go back
            </button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
