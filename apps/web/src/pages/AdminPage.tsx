import { OryvenApiError } from "@oryven/api-client";
import type { ReadinessResponse, SystemInfoResponse } from "@oryven/shared";
import {
  Badge,
  Button,
  buttonVariants,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Select,
  Tabs,
  useToast,
} from "@oryven/ui";
import {
  Activity,
  Database,
  ExternalLink,
  Flag,
  Puzzle,
  RefreshCw,
  ScrollText,
  Server,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AdminEmailAndNotificationsCard } from "../components/admin/AdminEmailAndNotificationsCard.tsx";
import { AdminLogsSection } from "../components/admin/AdminLogsSection.tsx";
import { AdminModerationSection } from "../components/admin/AdminModerationSection.tsx";
import { AdminPluginsSection } from "../components/admin/AdminPluginsSection.tsx";
import { AdminUpdatesSection } from "../components/admin/AdminUpdatesSection.tsx";
import { AdminUsersSection } from "../components/admin/AdminUsersSection.tsx";
import { OidcSetupWizard } from "../components/admin/OidcSetupWizard.tsx";
import { SectionErrorBoundary } from "../components/common/SectionErrorBoundary.tsx";
import type { PreviewableSeason } from "../components/seasonal/season.ts";
import { useAuth } from "../contexts/AuthContext.tsx";
import { useSeasonal } from "../contexts/SeasonalContext.tsx";
import { type SupportedLocale, useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";

type AdminSection = "system" | "users" | "plugins" | "moderation" | "logs";

function parseAdminSection(raw: string | undefined): AdminSection {
  if (
    raw === "users" ||
    raw === "plugins" ||
    raw === "moderation" ||
    raw === "logs" ||
    raw === "system"
  ) {
    return raw;
  }
  return "system";
}

function formatVersionTag(version: string): string {
  return version.startsWith("v") ? version : `v${version}`;
}

export function AdminPage() {
  const { user, authProviders, markSessionExpired, refreshAuth } = useAuth();
  const { instanceEnabled, setInstanceEnabled, previewSeason, setPreviewSeason } = useSeasonal();
  const { t, availableLocales, formatApiError } = useI18n();
  const { notify } = useToast();
  const { section } = useParams<{ section?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const activeSection = parseAdminSection(section ?? searchParams.get("section") ?? undefined);

  const [systemInfo, setSystemInfo] = useState<SystemInfoResponse | null>(null);
  const [readiness, setReadiness] = useState<ReadinessResponse | null>(null);
  const [systemLoading, setSystemLoading] = useState(false);
  const [systemError, setSystemError] = useState<string | null>(null);
  const [defaultLocale, setDefaultLocale] = useState<SupportedLocale>("en");
  const [savingDefaultLocale, setSavingDefaultLocale] = useState(false);
  const [savingSeasonal, setSavingSeasonal] = useState(false);

  const handleSectionChange = (next: AdminSection) => {
    navigate(`/admin/${next}`);
  };

  const loadSystemDiagnostics = useCallback(async () => {
    setSystemLoading(true);
    setSystemError(null);
    try {
      const [sys, ready, localeRes, seasonalRes] = await Promise.all([
        apiClient.getSystemInfo(),
        apiClient.getReadiness().catch(() => null),
        fetch("/api/v1/admin/locale", { credentials: "include" })
          .then((r) => (r.ok ? (r.json() as Promise<{ defaultLocale: SupportedLocale }>) : null))
          .catch(() => null),
        fetch("/api/v1/admin/seasonal-decorations", { credentials: "include" })
          .then((r) => (r.ok ? (r.json() as Promise<{ enabled: boolean }>) : null))
          .catch(() => null),
      ]);
      setSystemInfo(sys);
      setReadiness(ready);
      if (
        typeof localeRes?.defaultLocale === "string" &&
        /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(localeRes.defaultLocale.trim())
      ) {
        setDefaultLocale(localeRes.defaultLocale.trim().toLowerCase() as SupportedLocale);
      }
      if (typeof seasonalRes?.enabled === "boolean") {
        setInstanceEnabled(seasonalRes.enabled);
      }
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setSystemError(formatApiError(err, t("errors.SERVICE_UNAVAILABLE")));
    } finally {
      setSystemLoading(false);
    }
  }, [markSessionExpired, setInstanceEnabled, t, formatApiError]);

  useEffect(() => {
    if (activeSection === "system") {
      void loadSystemDiagnostics();
    }
  }, [activeSection, loadSystemDiagnostics]);

  const handleChangeDefaultLocale = async (next: SupportedLocale) => {
    setSavingDefaultLocale(true);
    try {
      const res = await fetch("/api/v1/admin/locale", {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ defaultLocale: next }),
      });
      if (!res.ok) {
        notify(t("admin.defaultLocaleFailedToast"), "error");
        return;
      }
      setDefaultLocale(next);
      notify(t("admin.defaultLocaleSavedToast"), "success");
    } finally {
      setSavingDefaultLocale(false);
    }
  };

  const handleToggleSeasonalDecorations = async (next: boolean) => {
    setSavingSeasonal(true);
    try {
      const res = await fetch("/api/v1/admin/seasonal-decorations", {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled: next }),
      });
      if (!res.ok) {
        notify(t("admin.seasonalDecorationsFailedToast"), "error");
        return;
      }
      setInstanceEnabled(next);
      void refreshAuth({ silent: true });
      notify(
        next
          ? t("admin.seasonalDecorationsEnabledToast")
          : t("admin.seasonalDecorationsDisabledToast"),
        "success",
      );
    } finally {
      setSavingSeasonal(false);
    }
  };

  const dbStatus = readiness?.checks.database.status ?? "down";

  const tabs = [
    {
      value: "system" as const,
      label: t("admin.systemTab"),
      icon: <Server className="h-3.5 w-3.5" />,
    },
    {
      value: "users" as const,
      label: t("admin.usersTab"),
      icon: <Users className="h-3.5 w-3.5" />,
    },
    {
      value: "plugins" as const,
      label: t("admin.pluginsTab"),
      icon: <Puzzle className="h-3.5 w-3.5" />,
    },
    {
      value: "moderation" as const,
      label: t("admin.moderationTab"),
      icon: <Flag className="h-3.5 w-3.5" />,
    },
    {
      value: "logs" as const,
      label: t("admin.logsTab"),
      icon: <ScrollText className="h-3.5 w-3.5" />,
    },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-7">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              {t("admin.title")}
            </h1>
            <Badge variant={user?.role === "OWNER" ? "warning" : "accent"}>
              <ShieldAlert className="h-3 w-3" />
              {user?.role === "OWNER" ? "OWNER" : "ADMIN"}
            </Badge>
          </div>
          <p className="text-sm text-ink-secondary">{t("admin.subtitle")}</p>
        </div>
      </header>

      <Tabs
        ariaLabel={t("admin.title")}
        items={tabs}
        value={activeSection}
        onChange={handleSectionChange}
      />

      {activeSection === "system" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-ink">
                {t("admin.systemDiagnosticsTitle")}
              </h2>
              <p className="text-xs text-ink-secondary">{t("admin.systemDiagnosticsDesc")}</p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={systemLoading}
              onClick={() => void loadSystemDiagnostics()}
            >
              <RefreshCw className={systemLoading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
              {systemLoading ? t("admin.systemChecking") : t("admin.systemRefreshStatus")}
            </Button>
          </div>

          {systemError && (
            <div
              role="alert"
              className="rounded-xl border border-state-crimson/30 bg-state-crimson/10 p-3.5 text-xs text-state-crimson-pale"
            >
              {systemError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
                    {t("admin.systemApiServer")}
                  </span>
                  <Activity className="h-4 w-4 text-ink-secondary" />
                </div>
                <CardTitle className="text-lg">
                  {systemLoading
                    ? t("admin.systemChecking")
                    : systemInfo
                      ? formatVersionTag(systemInfo.version)
                      : t("admin.systemOffline")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Badge variant={systemInfo ? "success" : "danger"}>
                  {systemInfo ? `REST ${systemInfo.apiVersion}` : t("admin.systemUnreachable")}
                </Badge>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
                    PostgreSQL
                  </span>
                  <Database className="h-4 w-4 text-ink-secondary" />
                </div>
                <CardTitle className="text-lg">
                  {systemLoading
                    ? t("admin.systemChecking")
                    : dbStatus === "up"
                      ? t("admin.systemConnected")
                      : t("admin.systemUnavailable")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Badge variant={dbStatus === "up" ? "success" : "warning"}>
                  {readiness?.checks.database.latencyMs !== undefined
                    ? `${readiness.checks.database.latencyMs} ms`
                    : t("admin.systemNoConnection")}
                </Badge>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
                    {t("admin.systemPluginSdk")}
                  </span>
                  <Puzzle className="h-4 w-4 text-ink-secondary" />
                </div>
                <CardTitle className="text-lg">
                  {formatVersionTag(systemInfo?.pluginSdkVersion ?? "0.1.0")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Badge variant="neutral">{t("admin.systemPluginHostActive")}</Badge>
              </CardContent>
            </Card>
          </div>

          <AdminEmailAndNotificationsCard />

          {systemInfo && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-ink-secondary" />
                  <CardTitle>{t("admin.systemPolicyTitle")}</CardTitle>
                </div>
                <CardDescription>{t("admin.systemPolicyDesc")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-2 text-xs text-ink-secondary sm:grid-cols-2">
                  <div className="flex items-center justify-between rounded-lg bg-canvas-subtle px-3 py-2">
                    <span>{t("admin.systemPublicReg")}</span>
                    <span className="font-medium text-ink">
                      {systemInfo.publicRegistrationEnabled
                        ? t("admin.systemEnabled")
                        : t("admin.systemDisabled")}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-lg bg-canvas-subtle px-3 py-2">
                    <div className="min-w-0">
                      <div className="font-medium text-ink">{t("admin.defaultLocaleTitle")}</div>
                      <p className="text-[11px] text-ink-muted">{t("admin.defaultLocaleDesc")}</p>
                    </div>
                    <Select
                      aria-label={t("admin.defaultLocaleTitle")}
                      value={defaultLocale}
                      disabled={savingDefaultLocale}
                      onChange={(e) =>
                        void handleChangeDefaultLocale(e.target.value as SupportedLocale)
                      }
                      className="w-32 shrink-0"
                    >
                      {availableLocales.map((loc) => (
                        <option key={loc.code} value={loc.code}>
                          {loc.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
                <label
                  htmlFor="admin-seasonal-decorations"
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-lg bg-canvas-subtle px-3 py-2.5 text-xs text-ink-secondary"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-ink">
                      {t("admin.seasonalDecorationsTitle")}
                    </div>
                    <p className="text-[11px] text-ink-muted">
                      {t("admin.seasonalDecorationsDesc")}
                    </p>
                  </div>
                  <Checkbox
                    id="admin-seasonal-decorations"
                    checked={instanceEnabled}
                    disabled={savingSeasonal}
                    onChange={(e) => void handleToggleSeasonalDecorations(e.target.checked)}
                    aria-label={t("admin.seasonalDecorationsTitle")}
                  />
                </label>
                {instanceEnabled && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-canvas-subtle px-3 py-2 text-xs text-ink-secondary">
                    <div className="min-w-0">
                      <div className="font-medium text-ink">{t("admin.seasonalPreviewTitle")}</div>
                      <p className="text-[11px] text-ink-muted">{t("admin.seasonalPreviewDesc")}</p>
                    </div>
                    <Select
                      aria-label={t("admin.seasonalPreviewTitle")}
                      value={previewSeason ?? "auto"}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPreviewSeason(val === "auto" ? null : (val as PreviewableSeason));
                      }}
                      className="w-44 shrink-0"
                    >
                      <option value="auto">{t("admin.seasonalPreviewAuto")}</option>
                      <option value="christmas">{t("admin.seasonalPreviewChristmas")}</option>
                      <option value="new_year">{t("admin.seasonalPreviewNewYear")}</option>
                      <option value="valentines">{t("admin.seasonalPreviewValentines")}</option>
                      <option value="spring">{t("admin.seasonalPreviewSpring")}</option>
                      <option value="summer">{t("admin.seasonalPreviewSummer")}</option>
                      <option value="autumn">{t("admin.seasonalPreviewAutumn")}</option>
                      <option value="halloween">{t("admin.seasonalPreviewHalloween")}</option>
                    </Select>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <AdminUpdatesSection />

          <OidcSetupWizard oidcCurrentlyEnabled={authProviders?.oidcEnabled} />
        </div>
      )}

      {activeSection === "users" && <AdminUsersSection />}

      {activeSection === "plugins" && (
        <SectionErrorBoundary
          title={t("admin.pluginsTitle")}
          description={t("errors.INTERNAL_ERROR")}
        >
          <AdminPluginsSection />
        </SectionErrorBoundary>
      )}

      {activeSection === "moderation" && <AdminModerationSection />}

      {activeSection === "logs" && <AdminLogsSection />}

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="text-sm font-semibold text-ink">Oryven</span>
            {systemInfo?.version && (
              <Badge variant="neutral">
                {/^\d/.test(systemInfo.version) ? `v${systemInfo.version}` : systemInfo.version}
              </Badge>
            )}
            <span aria-hidden="true">·</span>
            <span>
              {t("admin.footerCreatedBy")}{" "}
              <a
                href="https://nloreee.it"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-ink-secondary transition-colors hover:text-accent"
              >
                @nloreee
              </a>
            </span>
          </div>
          <a
            href="https://github.com/nloreee/oryven"
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({
              variant: "secondary",
              size: "sm",
              className: "gap-1.5",
            })}
          >
            <span>{t("admin.footerGithubRepo")}</span>
            <ExternalLink className="h-3.5 w-3.5 opacity-80" />
          </a>
        </CardContent>
      </Card>
    </div>
  );
}
