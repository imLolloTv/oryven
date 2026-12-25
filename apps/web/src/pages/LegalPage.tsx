import {
  buttonVariants,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@oryven/ui";
import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";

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
    <main className="oryven-auth-backdrop min-h-dvh px-4 py-10 text-ink">
      <div className="mx-auto max-w-3xl space-y-5">
        <div>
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
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">{t("legal.title")}</h1>
        <Card>
          <CardHeader>
            <CardTitle>{t("legal.privacyTitle")}</CardTitle>
            <CardDescription>{t("legal.privacyIntro")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm leading-6 text-ink-secondary">
            <p>{t("legal.privacyData")}</p>
            <p>{t("legal.privacyThirdParty")}</p>
            <p>{t("legal.privacyProviders")}</p>
            <p>{t("legal.privacyTelemetry")}</p>
            <p>{t("legal.privacyAi")}</p>
            <p>{t("legal.privacyRights")}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("legal.termsTitle")}</CardTitle>
            <CardDescription>{t("legal.termsIntro")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm leading-6 text-ink-secondary">
            <p>{t("legal.termsUse")}</p>
            <p>{t("legal.termsOpenSource")}</p>
            <p>{t("legal.operatorContact")}</p>
            <div className="border-t border-ink/[0.08] pt-3">
              <p className="font-medium text-ink">{t("legal.controllerLabel")}</p>
              <p>{controller.name ?? t("legal.controllerMissing")}</p>
              {controller.email && (
                <a
                  className="text-accent underline underline-offset-4"
                  href={`mailto:${controller.email}`}
                >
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
