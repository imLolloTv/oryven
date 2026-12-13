import type { OidcProviderBranding, OidcProviderId } from "@oryven/shared";
import { Button } from "@oryven/ui";
import { KeyRound, LogIn } from "lucide-react";
import { useI18n } from "../../i18n/I18nContext.tsx";

function ProviderIcon({ id }: { id: OidcProviderId }) {
  switch (id) {
    case "google":
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
          />
          <path
            fill="#34A853"
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
          />
          <path
            fill="#FBBC05"
            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
          />
          <path
            fill="#EA4335"
            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
          />
        </svg>
      );
    case "microsoft":
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
          <rect x="2" y="2" width="9.5" height="9.5" fill="#F25022" />
          <rect x="12.5" y="2" width="9.5" height="9.5" fill="#7FBA00" />
          <rect x="2" y="12.5" width="9.5" height="9.5" fill="#00A4EF" />
          <rect x="12.5" y="12.5" width="9.5" height="9.5" fill="#FFB900" />
        </svg>
      );
    case "authentik":
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
          <path
            fill="#FD4B2D"
            d="M12 2L3 7v10l9 5 9-5V7l-9-5zm0 3.2L17.8 8.4 12 11.6 6.2 8.4 12 5.2zm-6 5.6l5 2.8v5.2l-5-2.8v-5.2zm12 0v5.2l-5 2.8v-5.2l5-2.8z"
          />
        </svg>
      );
    case "authelia":
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
          <path
            fill="#3B82F6"
            d="M12 2L4 5.5v6.2c0 5.1 3.4 9.7 8 10.8 4.6-1.1 8-5.7 8-10.8V5.5L12 2zm0 4.2l4.2 8.8h-2.3l-.8-1.9h-2.2l-.8 1.9H7.8L12 6.2zm0 3.5l-.7 1.7h1.4L12 9.7z"
          />
        </svg>
      );
    case "pocket_id":
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="4" fill="#6366F1" />
          <circle cx="9.5" cy="11.5" r="2.2" fill="#FFFFFF" />
          <path
            d="M13.5 11.5h4.5M13.5 14.5h3"
            stroke="#FFFFFF"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );
    case "keycloak":
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
          <polygon points="12,2 21,7 21,17 12,22 3,17 3,7" fill="#008AAA" />
          <path
            d="M9 8v8M9 12l5-4M11.5 10.5L15.5 16"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case "okta":
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke="#007DC1" strokeWidth="4" />
        </svg>
      );
    case "auth0":
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
          <path
            fill="#EB5424"
            d="M17.5 3h-11L4.5 9.5 12 21l7.5-11.5L17.5 3zm-5.5 9.2L9.4 9.5l2.6-2 2.6 2-2.6 2.7z"
          />
        </svg>
      );
    case "zitadel":
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
          <path fill="#FF206E" d="M4 5h16l-9.5 11H20v3H4l9.5-11H4V5z" />
        </svg>
      );
    case "github":
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-current" aria-hidden="true">
          <path d="M12 2C6.48 2 2 6.58 2 12.24c0 4.53 2.87 8.37 6.84 9.73.5.1.68-.22.68-.49 0-.24-.01-1.04-.01-1.89-2.78.62-3.37-1.21-3.37-1.21-.45-1.18-1.11-1.5-1.11-1.5-.91-.64.07-.63.07-.63 1 .07 1.53 1.05 1.53 1.05.9 1.57 2.36 1.12 2.94.86.09-.67.35-1.12.64-1.38-2.22-.26-4.56-1.14-4.56-5.08 0-1.12.39-2.04 1.03-2.76-.1-.26-.45-1.31.1-2.73 0 0 .84-.28 2.75 1.05a9.3 9.3 0 0 1 5 0c1.91-1.33 2.75-1.05 2.75-1.05.55 1.42.2 2.47.1 2.73.64.72 1.03 1.64 1.03 2.76 0 3.95-2.34 4.82-4.57 5.07.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.59.69.49A10.25 10.25 0 0 0 22 12.24C22 6.58 17.52 2 12 2z" />
        </svg>
      );
    case "gitlab":
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
          <path fill="#FC6D26" d="M12 21L2.6 14.1l1.9-5.8L7.3 14h9.4l2.8-5.7 1.9 5.8L12 21z" />
          <path
            fill="#E24329"
            d="M7.3 14L4.5 8.3 6.4 2.5 9.2 14H7.3zm9.4 0l2.8-5.7-1.9-5.8L14.8 14h1.9z"
          />
        </svg>
      );
    default:
      return <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />;
  }
}

const PROVIDER_ACCENTS: Record<OidcProviderId, string> = {
  authentik: "border-[#FD4B2D]/35 hover:border-[#FD4B2D]/60 hover:bg-[#FD4B2D]/10",
  authelia: "border-[#3B82F6]/35 hover:border-[#3B82F6]/60 hover:bg-[#3B82F6]/10",
  pocket_id: "border-[#6366F1]/35 hover:border-[#6366F1]/60 hover:bg-[#6366F1]/10",
  keycloak: "border-[#008AAA]/35 hover:border-[#008AAA]/60 hover:bg-[#008AAA]/10",
  google: "border-ink/20 hover:border-ink/35",
  microsoft: "border-[#00A4EF]/35 hover:border-[#00A4EF]/60 hover:bg-[#00A4EF]/10",
  okta: "border-[#007DC1]/35 hover:border-[#007DC1]/60 hover:bg-[#007DC1]/10",
  auth0: "border-[#EB5424]/35 hover:border-[#EB5424]/60 hover:bg-[#EB5424]/10",
  zitadel: "border-[#FF206E]/35 hover:border-[#FF206E]/60 hover:bg-[#FF206E]/10",
  github: "border-ink/25 hover:border-ink/45",
  gitlab: "border-[#FC6D26]/35 hover:border-[#FC6D26]/60 hover:bg-[#FC6D26]/10",
  generic: "",
};

export interface OidcProviderButtonProps {
  provider?: OidcProviderBranding | null;
  loading?: boolean;
  onClick: () => void;
}

export function OidcProviderButton({
  provider,
  loading = false,
  onClick,
}: OidcProviderButtonProps) {
  const { t } = useI18n();
  const providerId: OidcProviderId = provider?.id ?? "generic";
  const displayName = provider?.displayName?.trim() || "OIDC";
  const accentClass = PROVIDER_ACCENTS[providerId];

  return (
    <Button
      type="button"
      variant="secondary"
      size="lg"
      className={`w-full ${accentClass}`}
      disabled={loading}
      onClick={onClick}
    >
      {providerId === "generic" ? <LogIn className="h-4 w-4" /> : <ProviderIcon id={providerId} />}
      {loading
        ? t("detail.checkingInstance")
        : t("detail.continueWithProvider", { provider: displayName })}
    </Button>
  );
}
