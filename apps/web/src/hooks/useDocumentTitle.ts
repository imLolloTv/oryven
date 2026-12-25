import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { type TranslationKey, useI18n } from "../i18n/I18nContext.tsx";

export const APP_TITLE = "Oryven";

export function formatDocumentTitle(pageTitle?: string | null): string {
  const trimmed = pageTitle?.trim();
  if (!trimmed) return APP_TITLE;
  return `${trimmed} · ${APP_TITLE}`;
}

export function useDocumentTitle(pageTitle?: string | null) {
  useEffect(() => {
    if (pageTitle === undefined) return;
    document.title = formatDocumentTitle(pageTitle);
  }, [pageTitle]);
}

export function resolveRouteDocumentTitle(
  pathname: string,
  t: (key: TranslationKey) => string,
): string {
  const cleanPath = pathname.replace(/\/+$/, "") || "/";

  if (cleanPath === "/") return t("nav.home");
  if (cleanPath === "/discover") return t("nav.discover");
  if (cleanPath === "/library") return t("nav.library");
  if (cleanPath === "/history") return t("nav.history");
  if (cleanPath === "/calendar") return t("nav.calendar");
  if (cleanPath === "/collections") return t("nav.collections");
  if (cleanPath.startsWith("/collections/")) return t("nav.collections");
  if (cleanPath === "/statistics") return t("nav.statistics");
  if (cleanPath === "/community") return t("nav.community");
  if (cleanPath === "/plugins" || cleanPath.startsWith("/plugins/")) return t("nav.plugins");
  if (
    cleanPath === "/profile" ||
    cleanPath.startsWith("/profile/") ||
    cleanPath.startsWith("/u/")
  ) {
    return t("nav.profile");
  }
  if (cleanPath === "/settings") return t("nav.settings");
  if (cleanPath === "/admin" || cleanPath.startsWith("/admin/")) return t("nav.admin");
  if (cleanPath === "/login") return t("pages.signIn");
  if (cleanPath === "/legal") return t("legal.title");
  if (cleanPath === "/setup") return t("pages.setup");
  if (cleanPath === "/onboarding") return t("pages.onboarding");
  if (cleanPath === "/error") return t("pages.error");
  if (cleanPath.startsWith("/movies/")) return t("common.movie");
  if (cleanPath.startsWith("/tv/")) return t("common.tvShow");

  return t("pages.notFound");
}

export function RouteDocumentTitle() {
  const { pathname } = useLocation();
  const { t } = useI18n();

  useEffect(() => {
    const label = resolveRouteDocumentTitle(pathname, t);
    document.title = formatDocumentTitle(label);
  }, [pathname, t]);

  return null;
}
