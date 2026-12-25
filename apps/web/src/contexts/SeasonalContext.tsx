import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  getActiveSeason,
  type PreviewableSeason,
  parseSeasonalPreview,
  type SeasonalTheme,
} from "../components/seasonal/season.ts";
import { useAuth } from "./AuthContext.tsx";

const PREVIEW_STORAGE_KEY = "oryven.seasonal.preview";

function readInitialPreviewSeason(): PreviewableSeason | null {
  if (typeof window === "undefined") return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const queryParam = params.get("season");
    if (queryParam !== null) {
      if (queryParam.trim().toLowerCase() === "auto" || queryParam.trim() === "") {
        window.sessionStorage.removeItem(PREVIEW_STORAGE_KEY);
        return null;
      }
      const parsed = parseSeasonalPreview(queryParam);
      if (parsed) {
        window.sessionStorage.setItem(PREVIEW_STORAGE_KEY, parsed);
        return parsed;
      }
    }
    return parseSeasonalPreview(window.sessionStorage.getItem(PREVIEW_STORAGE_KEY));
  } catch {
    return null;
  }
}

export interface SeasonalContextValue {
  /** Active seasonal theme (preview override if set, otherwise calendar season). */
  activeSeason: SeasonalTheme;
  /** Local browser preview override, or null when using automatic calendar detection. */
  previewSeason: PreviewableSeason | null;
  /** Whether the instance administrator has seasonal decorations enabled. */
  instanceEnabled: boolean;
  /** Whether the current user has seasonal decorations enabled. */
  userEnabled: boolean;
  /** Effective toggle: true only when BOTH instance AND user allow it. */
  effectiveEnabled: boolean;
  /** True when effectiveEnabled is true AND an active or previewed season is set. */
  isDecorating: boolean;
  /** Called by Admin UI after toggling the instance-wide setting. */
  setInstanceEnabled: (enabled: boolean) => void;
  /** Set or clear a local browser preview season (null = automatic by date). */
  setPreviewSeason: (season: PreviewableSeason | null) => void;
}

const SeasonalContext = createContext<SeasonalContextValue | null>(null);

export function SeasonalProvider({ children }: { children: ReactNode }) {
  const { authProviders, user } = useAuth();
  const [instanceEnabledOverride, setInstanceEnabledOverride] = useState<boolean | null>(null);
  const [calendarSeason, setCalendarSeason] = useState<SeasonalTheme>(() => getActiveSeason());
  const [previewSeason, setPreviewSeasonState] = useState<PreviewableSeason | null>(() =>
    readInitialPreviewSeason(),
  );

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
        setCalendarSeason((prev) => (prev === next ? prev : next));
      },
      15 * 60 * 1000,
    );
    return () => window.clearInterval(timer);
  }, []);

  const activeSeason: SeasonalTheme = previewSeason ?? calendarSeason;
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

  const setPreviewSeason = useCallback((season: PreviewableSeason | null) => {
    setPreviewSeasonState(season);
    try {
      if (season) {
        window.sessionStorage.setItem(PREVIEW_STORAGE_KEY, season);
      } else {
        window.sessionStorage.removeItem(PREVIEW_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const value = useMemo<SeasonalContextValue>(
    () => ({
      activeSeason,
      previewSeason,
      instanceEnabled,
      userEnabled,
      effectiveEnabled,
      isDecorating,
      setInstanceEnabled,
      setPreviewSeason,
    }),
    [
      activeSeason,
      previewSeason,
      instanceEnabled,
      userEnabled,
      effectiveEnabled,
      isDecorating,
      setInstanceEnabled,
      setPreviewSeason,
    ],
  );

  return <SeasonalContext.Provider value={value}>{children}</SeasonalContext.Provider>;
}

export function useSeasonal(): SeasonalContextValue {
  const ctx = useContext(SeasonalContext);
  if (!ctx) {
    return {
      activeSeason: "none",
      previewSeason: null,
      instanceEnabled: false,
      userEnabled: false,
      effectiveEnabled: false,
      isDecorating: false,
      setInstanceEnabled: () => {},
      setPreviewSeason: () => {},
    };
  }
  return ctx;
}
