import { OryvenApiError } from "@oryven/api-client";
import type {
  AuthProvidersResponse,
  BootstrapStatusResponse,
  SessionInfo,
  UserProfile,
} from "@oryven/shared";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { type SupportedLocale, useI18n } from "../i18n/I18nContext.tsx";
import { apiClient } from "../lib/api.ts";

export interface AuthContextValue {
  loading: boolean;
  bootstrapStatus: BootstrapStatusResponse | null;
  authProviders: AuthProvidersResponse | null;
  user: UserProfile | null;
  session: SessionInfo | null;
  authError: string | null;
  sessionExpired: boolean;
  refreshAuth: (options?: { silent?: boolean }) => Promise<void>;
  setUserProfile: (updated: UserProfile) => void;
  markSessionExpired: () => void;
  clearSessionExpired: () => void;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [bootstrapStatus, setBootstrapStatus] = useState<BootstrapStatusResponse | null>(null);
  const [authProviders, setAuthProviders] = useState<AuthProvidersResponse | null>(null);
  const { setLocale, t, formatApiError } = useI18n();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  const refreshAuth = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setLoading(true);
      }
      setAuthError(null);
      try {
        const [bootstrap, providers, meResult] = await Promise.all([
          apiClient.getBootstrapStatus(),
          apiClient.getAuthProviders().catch(() => null),
          apiClient.getMe().then(
            (data) => ({ ok: true as const, data }),
            (err) => ({ ok: false as const, err }),
          ),
        ]);
        setBootstrapStatus(bootstrap);
        setAuthProviders(providers);

        if (bootstrap.status === "UNINITIALIZED") {
          setUser(null);
          setSession(null);
          return;
        }

        if (meResult.ok) {
          setUser(meResult.data.user);
          setSession(meResult.data.session);
          setSessionExpired(false);
          if (
            typeof meResult.data.user.locale === "string" &&
            /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(meResult.data.user.locale)
          ) {
            setLocale(meResult.data.user.locale.toLowerCase() as SupportedLocale);
          }
        } else {
          const err = meResult.err;
          if (err instanceof OryvenApiError && (err.status === 401 || err.status === 403)) {
            setUser(null);
            setSession(null);
            const hasStored = (() => {
              try {
                return Boolean(window.localStorage.getItem("oryven.locale"));
              } catch {
                return false;
              }
            })();
            const browserLang =
              typeof navigator !== "undefined"
                ? (navigator.languages?.[0] ?? navigator.language ?? "").toLowerCase().split("-")[0]
                : "";
            const browserSupported = browserLang === "en" || browserLang === "it";
            const providerLocale = providers?.defaultLocale?.trim().toLowerCase() ?? "";
            const providerLocaleValid = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(providerLocale);
            if (
              !hasStored &&
              providerLocaleValid &&
              (!browserSupported || providerLocale !== "en")
            ) {
              setLocale(providerLocale as SupportedLocale);
            }
          } else {
            throw err;
          }
        }
      } catch (err) {
        setAuthError(formatApiError(err, t("auth.verifyAuthFailed")));
      } finally {
        setLoading(false);
      }
    },
    [setLocale, t, formatApiError],
  );

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  useEffect(() => {
    function handleExternalAuthChange() {
      void refreshAuth({ silent: true });
    }
    window.addEventListener("oryven:auth-changed", handleExternalAuthChange);
    return () => {
      window.removeEventListener("oryven:auth-changed", handleExternalAuthChange);
    };
  }, [refreshAuth]);

  const setUserProfile = useCallback((updated: UserProfile) => {
    setUser(updated);
  }, []);

  const markSessionExpired = useCallback(() => {
    setUser(null);
    setSession(null);
    setSessionExpired(true);
  }, []);

  const clearSessionExpired = useCallback(() => {
    setSessionExpired(false);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiClient.logout();
    } catch (err) {
      if (!(err instanceof OryvenApiError && err.status === 401)) {
        throw err;
      }
    } finally {
      setUser(null);
      setSession(null);
      setSessionExpired(false);
      window.dispatchEvent(new CustomEvent("oryven:auth-logout"));
    }
  }, []);

  const logoutAll = useCallback(async () => {
    try {
      await apiClient.logoutAll();
    } catch (err) {
      if (!(err instanceof OryvenApiError && err.status === 401)) {
        throw err;
      }
    } finally {
      setUser(null);
      setSession(null);
      setSessionExpired(false);
      window.dispatchEvent(new CustomEvent("oryven:auth-logout"));
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      loading,
      bootstrapStatus,
      authProviders,
      user,
      session,
      authError,
      sessionExpired,
      refreshAuth,
      setUserProfile,
      markSessionExpired,
      clearSessionExpired,
      logout,
      logoutAll,
    }),
    [
      loading,
      bootstrapStatus,
      authProviders,
      user,
      session,
      authError,
      sessionExpired,
      refreshAuth,
      setUserProfile,
      markSessionExpired,
      clearSessionExpired,
      logout,
      logoutAll,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
