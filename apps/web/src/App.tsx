import type { ReadinessResponse, SystemInfoResponse } from "@oryven/shared";
import { BarChart3, Compass, FolderKanban, Library, Settings } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell.tsx";
import { apiClient } from "./lib/api.ts";
import { OverviewPage } from "./pages/OverviewPage.tsx";
import { SectionPlaceholderPage } from "./pages/SectionPlaceholderPage.tsx";

export function App() {
  const [systemInfo, setSystemInfo] = useState<SystemInfoResponse | null>(null);
  const [readiness, setReadiness] = useState<ReadinessResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sys, ready] = await Promise.all([
        apiClient.getSystemInfo(),
        apiClient.getReadiness().catch(() => null),
      ]);
      setSystemInfo(sys);
      setReadiness(ready);
    } catch (err) {
      setSystemInfo(null);
      setReadiness(null);
      setError(err instanceof Error ? err.message : "Failed to reach Oryven API");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const apiStatus = loading
    ? "loading"
    : !systemInfo
      ? "offline"
      : readiness?.status === "ready"
        ? "connected"
        : "degraded";

  return (
    <BrowserRouter>
      <AppShell apiStatus={apiStatus}>
        <Routes>
          <Route
            path="/"
            element={
              <OverviewPage
                systemInfo={systemInfo}
                readiness={readiness}
                loading={loading}
                error={error}
                onRefresh={() => void loadStatus()}
              />
            }
          />
          <Route
            path="/library"
            element={
              <SectionPlaceholderPage
                title="Library"
                subtitle="Your personal media universe, strictly isolated per user account."
                milestone="Milestone 1 & 2"
                icon={Library}
                plannedCapabilities={[
                  "Poster-first responsive grid",
                  "Watchlist & personal statuses",
                  "0–10 ratings and personal notes",
                  "Append-only watch & rewatch history",
                ]}
              />
            }
          />
          <Route
            path="/discover"
            element={
              <SectionPlaceholderPage
                title="Discover"
                subtitle="Search and inspect global catalog metadata powered by external provider adapters."
                milestone="Milestone 2"
                icon={Compass}
                plannedCapabilities={[
                  "TMDB movie search & metadata",
                  "Rich film details, cast, crew, runtime",
                  "One-click add to personal library",
                  "Future adapters: AniList, IGDB, Open Library",
                ]}
              />
            }
          />
          <Route
            path="/collections"
            element={
              <SectionPlaceholderPage
                title="Collections"
                subtitle="Curate ordered personal lists across your tracked media."
                milestone="Milestone 3"
                icon={FolderKanban}
                plannedCapabilities={[
                  "Custom personal collections",
                  "Stable manual & rule-based ordering",
                  "Private visibility by default",
                  "Preserved during Ryot migration",
                ]}
              />
            }
          />
          <Route
            path="/statistics"
            element={
              <SectionPlaceholderPage
                title="Statistics"
                subtitle="Understand your watching habits, milestones, and yearly timelines."
                milestone="Milestone 3"
                icon={BarChart3}
                plannedCapabilities={[
                  "Watch-time & genre breakdowns",
                  "Activity timeline & rewatch insights",
                  "Rating distribution charts",
                  "Full portable data exports",
                ]}
              />
            }
          />
          <Route
            path="/settings"
            element={
              <SectionPlaceholderPage
                title="Settings"
                subtitle="Account identity, OIDC sessions, provider configuration, and plugin permissions."
                milestone="Milestone 1–4"
                icon={Settings}
                plannedCapabilities={[
                  "OIDC identity & session management",
                  "Admin provider API keys & registration policy",
                  "Plugin permissions & lifecycle controls",
                  "Ryot import & personal data export",
                ]}
              />
            }
          />
          <Route
            path="*"
            element={
              <SectionPlaceholderPage
                title="Page not found"
                subtitle="The requested route does not exist in Oryven."
                milestone="Navigation"
                icon={Compass}
                plannedCapabilities={["Use the sidebar to return to Overview"]}
              />
            }
          />
        </Routes>
      </AppShell>
    </BrowserRouter>
  );
}
