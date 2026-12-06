import type { ReadinessResponse, SystemInfoResponse } from "@oryven/shared";
import { BarChart3, Compass, FolderKanban } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell.tsx";
import { AuthProvider, useAuth } from "./contexts/AuthContext.tsx";
import { apiClient } from "./lib/api.ts";
import { DiscoverPage } from "./pages/DiscoverPage.tsx";
import { HistoryPage } from "./pages/HistoryPage.tsx";
import { LibraryPage } from "./pages/LibraryPage.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { MovieDetailPage } from "./pages/MovieDetailPage.tsx";
import { OverviewPage } from "./pages/OverviewPage.tsx";
import { SectionPlaceholderPage } from "./pages/SectionPlaceholderPage.tsx";
import { SettingsPage } from "./pages/SettingsPage.tsx";
import { SetupPage } from "./pages/SetupPage.tsx";

function ProtectedShell({
  children,
  apiStatus,
  milestone,
}: {
  children: ReactNode;
  apiStatus: "loading" | "connected" | "degraded" | "offline";
  milestone?: string;
}) {
  const { loading, bootstrapStatus, user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-zinc-400">
        Loading Oryven…
      </div>
    );
  }

  if (bootstrapStatus?.status === "UNINITIALIZED") {
    return <Navigate to="/setup" replace />;
  }

  if (!user) {
    return (
      <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />
    );
  }

  const handleLogout = () => {
    navigate("/login", { replace: true });
    void logout();
  };

  return (
    <AppShell apiStatus={apiStatus} milestone={milestone} user={user} onLogout={handleLogout}>
      {children}
    </AppShell>
  );
}

function AppRoutes() {
  const { user } = useAuth();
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
    if (user) {
      void loadStatus();
    }
  }, [user, loadStatus]);

  const apiStatus = loading
    ? "loading"
    : !systemInfo
      ? "offline"
      : readiness?.status === "ready"
        ? "connected"
        : "degraded";

  const milestone = systemInfo?.milestone;

  return (
    <Routes>
      <Route path="/setup" element={<SetupPage />} />
      <Route path="/login" element={<LoginPage />} />

      <Route
        path="/"
        element={
          <ProtectedShell apiStatus={apiStatus} milestone={milestone}>
            <OverviewPage
              systemInfo={systemInfo}
              readiness={readiness}
              loading={loading}
              error={error}
              onRefresh={() => void loadStatus()}
            />
          </ProtectedShell>
        }
      />
      <Route
        path="/library"
        element={
          <ProtectedShell apiStatus={apiStatus} milestone={milestone}>
            <LibraryPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/discover"
        element={
          <ProtectedShell apiStatus={apiStatus} milestone={milestone}>
            <DiscoverPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/history"
        element={
          <ProtectedShell apiStatus={apiStatus} milestone={milestone}>
            <HistoryPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/movies/tmdb/:tmdbId"
        element={
          <ProtectedShell apiStatus={apiStatus} milestone={milestone}>
            <MovieDetailPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/movies/:mediaItemId"
        element={
          <ProtectedShell apiStatus={apiStatus} milestone={milestone}>
            <MovieDetailPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/collections"
        element={
          <ProtectedShell apiStatus={apiStatus} milestone={milestone}>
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
          </ProtectedShell>
        }
      />
      <Route
        path="/statistics"
        element={
          <ProtectedShell apiStatus={apiStatus} milestone={milestone}>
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
          </ProtectedShell>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedShell apiStatus={apiStatus} milestone={milestone}>
            <SettingsPage />
          </ProtectedShell>
        }
      />
      <Route
        path="*"
        element={
          <ProtectedShell apiStatus={apiStatus} milestone={milestone}>
            <SectionPlaceholderPage
              title="Page not found"
              subtitle="The requested route does not exist in Oryven."
              milestone="Navigation"
              icon={Compass}
              plannedCapabilities={["Use the sidebar to return to Overview"]}
            />
          </ProtectedShell>
        }
      />
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
