import {
  Button,
  buttonVariants,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@oryven/ui";
import { AlertTriangle, ArrowLeft, Check, Copy, Home, LogIn, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useI18n } from "../i18n/I18nContext.tsx";

export function StatusErrorPage() {
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const [copied, setCopied] = useState(false);

  const code = searchParams.get("code") ?? "500";
  const requestId = searchParams.get("requestId");
  const tone: "warning" | "danger" =
    code === "401" || code === "404" || code === "503" ? "warning" : "danger";
  const localizedTitle =
    code === "401"
      ? t("statusError.unauthorizedTitle")
      : code === "403"
        ? t("statusError.forbiddenTitle")
        : code === "404"
          ? t("statusError.notFoundTitle")
          : code === "503"
            ? t("statusError.serviceUnavailableTitle")
            : t("statusError.title");
  const localizedDescription =
    code === "401"
      ? t("statusError.unauthorizedDesc")
      : code === "403"
        ? t("statusError.forbiddenDesc")
        : code === "404"
          ? t("statusError.notFoundDesc")
          : code === "503"
            ? t("statusError.serviceUnavailableDesc")
            : t("statusError.internalErrorDesc");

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
    <div className="oryven-auth-backdrop flex min-h-dvh items-center justify-center px-4 py-12 text-ink">
      <div className="animate-page-enter w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-accent/30 bg-accent/12 shadow-[inset_0_1px_0_rgba(242,237,228,0.1),0_8px_24px_rgba(229,160,13,0.16)]">
            <img src="/favicon.svg?v=3" alt="" width={28} height={28} className="h-7 w-7" />
          </div>
          <div className="text-xl font-semibold tracking-tight text-ink">Oryven</div>
        </div>

        <Card elevated className="oryven-glass-panel rounded-2xl">
          <CardHeader className="space-y-2 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-state-crimson/30 bg-state-crimson/12 text-state-crimson-soft">
              {tone === "danger" ? (
                <ShieldAlert className="h-5 w-5" />
              ) : (
                <AlertTriangle className="h-5 w-5" />
              )}
            </div>
            <div className="text-xs font-semibold tracking-wider text-ink-muted uppercase tabular-nums">
              {t("pages.error")} {code}
            </div>
            <CardTitle className="text-xl">{localizedTitle}</CardTitle>
            <CardDescription>{localizedDescription}</CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {requestId && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-ink/[0.08] bg-canvas-subtle px-3 py-2 text-xs">
                <div className="min-w-0">
                  <span className="text-ink-muted">{t("statusError.requestId")}: </span>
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
                      {t("statusError.copied")}
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      {t("statusError.copy")}
                    </>
                  )}
                </Button>
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row">
              <Link
                to="/"
                className={buttonVariants({ variant: "primary", size: "lg", className: "flex-1" })}
              >
                <Home className="h-4 w-4" />
                {t("statusError.backHome")}
              </Link>
              <Link
                to="/login"
                className={buttonVariants({
                  variant: "secondary",
                  size: "lg",
                  className: "flex-1",
                })}
              >
                <LogIn className="h-4 w-4" />
                {t("statusError.signIn")}
              </Link>
            </div>

            <button
              type="button"
              onClick={() => window.history.back()}
              className="mx-auto flex cursor-pointer items-center gap-1.5 text-xs text-ink-muted transition-colors hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {t("statusError.goBack")}
            </button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
