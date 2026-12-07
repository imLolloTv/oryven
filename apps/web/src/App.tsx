import { Button, EmptyState, ToastProvider } from "@oryven/ui";
import { Compass } from "lucide-react";
import type { ReactNode } from "react";
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { AppShell } from "./components/layout/AppShell.tsx";
import { AuthProvider, useAuth } from "./contexts/AuthContext.tsx";
import { AdminPage } from "./pages/AdminPage.tsx";
import { CalendarPage } from "./pages/CalendarPage.tsx";
import { CollectionDetailPage } from "./pages/CollectionDetailPage.tsx";
import { CollectionsPage } from "./pages/CollectionsPage.tsx";
import { CommunityPage } from "./pages/CommunityPage.tsx";
import { DiscoverPage } from "./pages/DiscoverPage.tsx";
import { HistoryPage } from "./pages/HistoryPage.tsx";
import { LibraryPage } from "./pages/LibraryPage.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { MovieDetailPage } from "./pages/MovieDetailPage.tsx";
import { OnboardingPage } from "./pages/OnboardingPage.tsx";
import { OverviewPage } from "./pages/OverviewPage.tsx";
import { PluginsImportPage } from "./pages/PluginsImportPage.tsx";
import { ProfilePage } from "./pages/ProfilePage.tsx";
import { PublicProfilePage } from "./pages/PublicProfilePage.tsx";
import { SettingsPage } from "./pages/SettingsPage.tsx";
import { SetupPage } from "./pages/SetupPage.tsx";
import { StatisticsPage } from "./pages/StatisticsPage.tsx";
import { TvShowDetailPage } from "./pages/TvShowDetailPage.tsx";

function ProtectedShell({ children }: { children: ReactNode }) {
  const { loading, bootstrapStatus, user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090d] text-sm text-[#9c9caa]">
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

  if (!user.usernameConfirmed) {
    return <Navigate to="/onboarding" replace />;
  }

  const handleLogout = () => {
    navigate("/login", { replace: true });
    void logout();
  };

  return (
    <AppShell user={user} onLogout={handleLogout}>
      {children}
    </AppShell>
  );
}

function AdminShell({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (user && user.role !== "ADMIN") {
    return (
      <EmptyState
        icon={<Compass className="h-5 w-5" />}
        title="Administrator access required"
        description="This section is restricted to instance administrators."
        action={
          <Link to="/">
            <Button size="sm">Return Home</Button>
          </Link>
        }
      />
    );
  }
  return <>{children}</>;
}

function NotFoundView() {
  return (
    <EmptyState
      icon={<Compass className="h-5 w-5" />}
      title="Page not found"
      description="The route you requested does not exist in Oryven."
      action={
        <Link to="/">
          <Button size="sm">Return Home</Button>
        </Link>
      }
    />
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/setup" element={<SetupPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/onboarding" element={<OnboardingPage />} />

      <Route
        path="/"
        element={
          <ProtectedShell>
            <OverviewPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/discover"
        element={
          <ProtectedShell>
            <DiscoverPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/library"
        element={
          <ProtectedShell>
            <LibraryPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/history"
        element={
          <ProtectedShell>
            <HistoryPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/calendar"
        element={
          <ProtectedShell>
            <CalendarPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/movies/tmdb/:tmdbId"
        element={
          <ProtectedShell>
            <MovieDetailPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/movies/:mediaItemId"
        element={
          <ProtectedShell>
            <MovieDetailPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/tv/tmdb/:tmdbId"
        element={
          <ProtectedShell>
            <TvShowDetailPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/tv/:mediaItemId"
        element={
          <ProtectedShell>
            <TvShowDetailPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/collections"
        element={
          <ProtectedShell>
            <CollectionsPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/collections/:collectionId"
        element={
          <ProtectedShell>
            <CollectionDetailPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/statistics"
        element={
          <ProtectedShell>
            <StatisticsPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/community"
        element={
          <ProtectedShell>
            <CommunityPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/plugins"
        element={
          <ProtectedShell>
            <PluginsImportPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedShell>
            <ProfilePage />
          </ProtectedShell>
        }
      />
      <Route
        path="/u/:username"
        element={
          <ProtectedShell>
            <PublicProfilePage />
          </ProtectedShell>
        }
      />
      <Route
        path="/profile/:username"
        element={
          <ProtectedShell>
            <PublicProfilePage />
          </ProtectedShell>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedShell>
            <SettingsPage />
          </ProtectedShell>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedShell>
            <AdminShell>
              <AdminPage />
            </AdminShell>
          </ProtectedShell>
        }
      />
      <Route
        path="/admin/:section"
        element={
          <ProtectedShell>
            <AdminShell>
              <AdminPage />
            </AdminShell>
          </ProtectedShell>
        }
      />
      <Route
        path="*"
        element={
          <ProtectedShell>
            <NotFoundView />
          </ProtectedShell>
        }
      />
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
