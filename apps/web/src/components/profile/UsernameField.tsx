import { normalizeUsername, validateUsername } from "@oryven/shared";
import { Input, cn } from "@oryven/ui";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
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
  label = "Username",
}: UsernameFieldProps) {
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
          setMessage(res.reason ?? "This username is already taken.");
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
  }, [value, currentUsername, onValidityChange]);

  const hasError = status === "invalid" || status === "taken";

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium text-[#d4d4dc]">
        {label}
      </label>
      <div className="relative">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-[#6b6b7a]"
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
          placeholder="your_username"
          className="pl-8 pr-10"
        />
        <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
          {status === "checking" && <Loader2 className="h-4 w-4 animate-spin text-[#9c9caa]" />}
          {(status === "available" || status === "unchanged") && (
            <CheckCircle2 className="h-4 w-4 text-[#4db6ac]" />
          )}
          {hasError && <AlertCircle className="h-4 w-4 text-[#d96b6b]" />}
        </div>
      </div>

      {message && (
        <p
          aria-live="polite"
          className={cn(
            "text-xs",
            hasError
              ? "text-[#eba1a1]"
              : status === "available"
                ? "text-[#8ad8d0]"
                : "text-[#9c9caa]",
          )}
        >
          {message}
        </p>
      )}
      <p className="text-[11px] text-[#6b6b7a]">
        3–32 characters. Lowercase letters, numbers, underscores, or hyphens.
      </p>
    </div>
  );
}
