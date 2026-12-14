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
  const { setLocale } = useI18n();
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
        const [bootstrap, providers] = await Promise.all([
          apiClient.getBootstrapStatus(),
          apiClient.getAuthProviders().catch(() => null),
        ]);
        setBootstrapStatus(bootstrap);
        setAuthProviders(providers);

        if (bootstrap.status === "UNINITIALIZED") {
          setUser(null);
          setSession(null);
          return;
        }

        try {
          const me = await apiClient.getMe();
          setUser(me.user);
          setSession(me.session);
          setSessionExpired(false);
          if (me.user.locale === "en" || me.user.locale === "it") {
            setLocale(me.user.locale as SupportedLocale);
          }
        } catch (err) {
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
            if (
              !hasStored &&
              !browserSupported &&
              (providers?.defaultLocale === "en" || providers?.defaultLocale === "it")
            ) {
              setLocale(providers.defaultLocale as SupportedLocale);
            }
          } else {
            throw err;
          }
        }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : "Failed to verify authentication state");
      } finally {
        setLoading(false);
      }
    },
    [setLocale],
  );

  useEffect(() => {
    void refreshAuth();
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
