import { CURRENT_TERMS_VERSION } from "@oryven/shared";
import {
  Badge,
  buttonVariants,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@oryven/ui";
import { ArrowLeft, Mail, Scale, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";

function LegalSection({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1.5 border-t border-ink/[0.07] pt-4 first:border-t-0 first:pt-0">
      <h2 className="text-sm font-semibold text-ink">{heading}</h2>
      <div className="space-y-2 text-sm leading-6 text-ink-secondary">{children}</div>
    </section>
  );
}

export function LegalPage() {
  const { t } = useI18n();
  const [controller, setController] = useState<{ name: string | null; email: string | null }>({
    name: null,
    email: null,
  });

  useEffect(() => {
    void apiClient
      .getSystemInfo()
      .then((info) =>
        setController({ name: info.legalControllerName, email: info.legalContactEmail }),
      )
      .catch(() => undefined);
  }, []);

  return (
    <main className="oryven-auth-backdrop min-h-dvh px-4 py-10 text-ink sm:py-14">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/login"
            className={buttonVariants({
              variant: "secondary",
              size: "sm",
              className: "group gap-2",
            })}
          >
            <ArrowLeft className="h-3.5 w-3.5 transition-transform duration-150 group-hover:-translate-x-0.5" />
            {t("legal.back")}
          </Link>
          <Badge variant="neutral">
            {t("legal.versionBadge", { version: CURRENT_TERMS_VERSION })}
          </Badge>
        </div>

        <header className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            {t("legal.title")}
          </h1>
          <p className="text-sm leading-6 text-ink-secondary">{t("legal.subtitle")}</p>
          <nav aria-label={t("legal.title")} className="flex flex-wrap gap-2 pt-2">
            <a
              href="#privacy"
              className={buttonVariants({ variant: "ghost", size: "sm", className: "gap-1.5" })}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-accent" />
              {t("legal.jumpPrivacy")}
            </a>
            <a
              href="#terms"
              className={buttonVariants({ variant: "ghost", size: "sm", className: "gap-1.5" })}
            >
              <Scale className="h-3.5 w-3.5 text-accent" />
              {t("legal.jumpTerms")}
            </a>
            <a
              href="#operator"
              className={buttonVariants({ variant: "ghost", size: "sm", className: "gap-1.5" })}
            >
              <Mail className="h-3.5 w-3.5 text-accent" />
              {t("legal.jumpContact")}
            </a>
          </nav>
        </header>

        <Card id="privacy" className="scroll-mt-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ShieldCheck className="h-5 w-5 text-accent" />
              {t("legal.privacyTitle")}
            </CardTitle>
            <CardDescription>{t("legal.privacyIntro")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <LegalSection heading={t("legal.privacyDataHeading")}>
              <p>{t("legal.privacyData")}</p>
            </LegalSection>
            <LegalSection heading={t("legal.privacyCookiesHeading")}>
              <p>{t("legal.privacyCookies")}</p>
            </LegalSection>
            <LegalSection heading={t("legal.privacyTelemetryHeading")}>
              <p>{t("legal.privacyTelemetry")}</p>
              <p>{t("legal.privacyAi")}</p>
            </LegalSection>
            <LegalSection heading={t("legal.privacyThirdPartyHeading")}>
              <p>{t("legal.privacyThirdParty")}</p>
              <p>{t("legal.privacyProviders")}</p>
            </LegalSection>
            <LegalSection heading={t("legal.privacyRightsHeading")}>
              <p>{t("legal.privacyRights")}</p>
            </LegalSection>
          </CardContent>
        </Card>

        <Card id="terms" className="scroll-mt-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Scale className="h-5 w-5 text-accent" />
              {t("legal.termsTitle")}
            </CardTitle>
            <CardDescription>{t("legal.termsIntro")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <LegalSection heading={t("legal.termsScopeHeading")}>
              <p>{t("legal.termsScope")}</p>
            </LegalSection>
            <LegalSection heading={t("legal.termsAccountHeading")}>
              <p>{t("legal.termsAccount")}</p>
            </LegalSection>
            <LegalSection heading={t("legal.termsUseHeading")}>
              <p>{t("legal.termsUse")}</p>
            </LegalSection>
            <LegalSection heading={t("legal.termsPluginsHeading")}>
              <p>{t("legal.termsPlugins")}</p>
            </LegalSection>
            <LegalSection heading={t("legal.termsLicenseHeading")}>
              <p>{t("legal.termsOpenSource")}</p>
            </LegalSection>
          </CardContent>
        </Card>

        <Card id="operator" className="scroll-mt-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Mail className="h-5 w-5 text-accent" />
              {t("legal.operatorTitle")}
            </CardTitle>
            <CardDescription>{t("legal.operatorContact")}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-3 rounded-xl border border-ink/[0.08] bg-canvas-subtle p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-0.5">
                <p className="text-xs font-medium tracking-wide text-ink-muted uppercase">
                  {t("legal.controllerLabel")}
                </p>
                <p className="text-sm font-semibold text-ink">
                  {controller.name ?? t("legal.controllerMissing")}
                </p>
              </div>
              {controller.email && (
                <a
                  href={`mailto:${controller.email}`}
                  className={buttonVariants({
                    variant: "secondary",
                    size: "sm",
                    className: "gap-2 self-start sm:self-auto",
                  })}
                >
                  <Mail className="h-3.5 w-3.5" />
                  {controller.email}
                </a>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
