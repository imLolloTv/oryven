import { normalizeUsername, validateUsername } from "@oryven/shared";
import { cn, Input } from "@oryven/ui";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { apiClient } from "../../lib/api.ts";

export interface UsernameFieldProps {
  id?: string;
  value: string;
  currentUsername?: string;
  onChange: (next: string) => void;
  onValidityChange?: (valid: boolean) => void;
  disabled?: boolean;
  label?: string;
}

export function UsernameField({
  id = "username-input",
  value,
  currentUsername,
  onChange,
  onValidityChange,
  disabled = false,
  label,
}: UsernameFieldProps) {
  const { t } = useI18n();
  const resolvedLabel = label ?? t("detail.usernameLabel");
  const [status, setStatus] = useState<
    "idle" | "unchanged" | "invalid" | "checking" | "available" | "taken" | "error"
  >("idle");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const normalized = normalizeUsername(value);
    const currentNorm = currentUsername ? normalizeUsername(currentUsername) : "";

    if (!normalized) {
      setStatus("invalid");
      setMessage("Username is required.");
      onValidityChange?.(false);
      return;
    }

    const clientCheck = validateUsername(normalized);
    if (!clientCheck.valid) {
      setStatus("invalid");
      setMessage(clientCheck.reason);
      onValidityChange?.(false);
      return;
    }

    if (currentNorm && normalized === currentNorm) {
      setStatus("unchanged");
      setMessage("Current username.");
      onValidityChange?.(true);
      return;
    }

    let cancelled = false;
    setStatus("checking");
    setMessage("Checking availability…");
    onValidityChange?.(false);

    const timer = window.setTimeout(async () => {
      try {
        const res = await apiClient.checkUsernameAvailability(normalized);
        if (cancelled) return;
        if (res.available) {
          setStatus("available");
          setMessage(`@${res.normalized} is available.`);
          onValidityChange?.(true);
        } else {
          setStatus("taken");
          setMessage(res.reason ?? t("detail.usernameTaken"));
          onValidityChange?.(false);
        }
      } catch {
        if (cancelled) return;
        setStatus("error");
        setMessage("Unable to verify availability right now. You can still submit.");
        onValidityChange?.(true);
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [value, currentUsername, onValidityChange, t]);

  const hasError = status === "invalid" || status === "taken";

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium text-ink-subtle">
        {resolvedLabel}
      </label>
      <div className="relative">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm text-ink-muted"
        >
          @
        </span>
        <Input
          id={id}
          name="username"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={32}
          disabled={disabled}
          hasError={hasError}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t("auth.usernamePlaceholder")}
          className="pr-10 pl-8"
        />
        <div className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2">
          {status === "checking" && <Loader2 className="h-4 w-4 animate-spin text-ink-secondary" />}
          {(status === "available" || status === "unchanged") && (
            <CheckCircle2 className="h-4 w-4 text-state-emerald" />
          )}
          {hasError && <AlertCircle className="h-4 w-4 text-state-crimson" />}
        </div>
      </div>

      {message && (
        <p
          aria-live="polite"
          className={cn(
            "text-xs",
            hasError
              ? "text-state-crimson-soft"
              : status === "available"
                ? "text-state-emerald-soft"
                : "text-ink-secondary",
          )}
        >
          {message}
        </p>
      )}
      <p className="text-[11px] text-ink-muted">
        3–32 characters. Lowercase letters, numbers, underscores, or hyphens.
      </p>
    </div>
  );
}
