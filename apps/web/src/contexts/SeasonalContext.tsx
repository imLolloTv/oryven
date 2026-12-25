import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { getActiveSeason, type SeasonalTheme } from "../components/seasonal/season.ts";
import { useAuth } from "./AuthContext.tsx";

export interface SeasonalContextValue {
  /** Calendar season for today (ignoring user/instance toggles). */
  activeSeason: SeasonalTheme;
  /** Whether the instance administrator has seasonal decorations enabled. */
  instanceEnabled: boolean;
  /** Whether the current user has seasonal decorations enabled. */
  userEnabled: boolean;
  /** Effective toggle: true only when BOTH instance AND user allow it. */
  effectiveEnabled: boolean;
  /** True when effectiveEnabled is true AND today falls inside a seasonal period. */
  isDecorating: boolean;
  /** Called by Admin UI after toggling the instance-wide setting. */
  setInstanceEnabled: (enabled: boolean) => void;
}

const SeasonalContext = createContext<SeasonalContextValue | null>(null);

export function SeasonalProvider({ children }: { children: ReactNode }) {
  const { authProviders, user } = useAuth();
  const [instanceEnabledOverride, setInstanceEnabledOverride] = useState<boolean | null>(null);
  const [activeSeason, setActiveSeason] = useState<SeasonalTheme>(() => getActiveSeason());

  // Sync override when authProviders reloads from server
  useEffect(() => {
    if (typeof authProviders?.seasonalDecorationsEnabled === "boolean") {
      setInstanceEnabledOverride(authProviders.seasonalDecorationsEnabled);
    }
  }, [authProviders?.seasonalDecorationsEnabled]);

  // Periodically re-check calendar date (e.g. midnight rollover on Dec 29 -> Dec 30)
  useEffect(() => {
    const timer = window.setInterval(
      () => {
        const next = getActiveSeason();
        setActiveSeason((prev) => (prev === next ? prev : next));
      },
      15 * 60 * 1000,
    );
    return () => window.clearInterval(timer);
  }, []);

  const instanceEnabled =
    instanceEnabledOverride ?? authProviders?.seasonalDecorationsEnabled ?? true;
  const userEnabled = user ? user.seasonalDecorationsEnabled !== false : true;
  const effectiveEnabled = instanceEnabled && userEnabled;
  const isDecorating = effectiveEnabled && activeSeason !== "none";

  // Apply subtle CSS data-season attribute on <html> when active
  useEffect(() => {
    const root = document.documentElement;
    if (isDecorating) {
      root.dataset.season = activeSeason;
    } else {
      delete root.dataset.season;
    }
    return () => {
      delete root.dataset.season;
    };
  }, [isDecorating, activeSeason]);

  const setInstanceEnabled = useCallback((enabled: boolean) => {
    setInstanceEnabledOverride(enabled);
  }, []);

  const value = useMemo<SeasonalContextValue>(
    () => ({
      activeSeason,
      instanceEnabled,
      userEnabled,
      effectiveEnabled,
      isDecorating,
      setInstanceEnabled,
    }),
    [
      activeSeason,
      instanceEnabled,
      userEnabled,
      effectiveEnabled,
      isDecorating,
      setInstanceEnabled,
    ],
  );

  return <SeasonalContext.Provider value={value}>{children}</SeasonalContext.Provider>;
}

export function useSeasonal(): SeasonalContextValue {
  const ctx = useContext(SeasonalContext);
  if (!ctx) {
    return {
      activeSeason: "none",
      instanceEnabled: false,
      userEnabled: false,
      effectiveEnabled: false,
      isDecorating: false,
      setInstanceEnabled: () => {},
    };
  }
  return ctx;
}
