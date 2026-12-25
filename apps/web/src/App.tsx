import { CURRENT_TERMS_VERSION, isAdminRole } from "@oryven/shared";
import { buttonVariants, EmptyState, Skeleton, ToastProvider } from "@oryven/ui";
import { Compass } from "lucide-react";
import { lazy, type ReactNode, Suspense, useEffect } from "react";
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { SectionErrorBoundary } from "./components/common/SectionErrorBoundary.tsx";
import { AppShell } from "./components/layout/AppShell.tsx";
import { PluginClientScripts } from "./components/plugins/PluginClientScripts.tsx";
import { SeasonalDecorationsOverlay } from "./components/seasonal/SeasonalDecorationsOverlay.tsx";
import { AuthProvider, useAuth } from "./contexts/AuthContext.tsx";
import { SeasonalProvider } from "./contexts/SeasonalContext.tsx";
import { RouteDocumentTitle } from "./hooks/useDocumentTitle.ts";
import { I18nProvider, useI18n } from "./i18n/I18nContext.tsx";
import { RealtimeProvider } from "./realtime/RealtimeContext.tsx";

const AdminPage = lazy(() =>
  import("./pages/AdminPage.tsx").then((m) => ({ default: m.AdminPage })),
);
const CalendarPage = lazy(() =>
  import("./pages/CalendarPage.tsx").then((m) => ({ default: m.CalendarPage })),
);
const CollectionDetailPage = lazy(() =>
  import("./pages/CollectionDetailPage.tsx").then((m) => ({ default: m.CollectionDetailPage })),
);
const CollectionsPage = lazy(() =>
  import("./pages/CollectionsPage.tsx").then((m) => ({ default: m.CollectionsPage })),
);
const CommunityPage = lazy(() =>
  import("./pages/CommunityPage.tsx").then((m) => ({ default: m.CommunityPage })),
);
const DiscoverPage = lazy(() =>
  import("./pages/DiscoverPage.tsx").then((m) => ({ default: m.DiscoverPage })),
);
const HistoryPage = lazy(() =>
  import("./pages/HistoryPage.tsx").then((m) => ({ default: m.HistoryPage })),
);
const LibraryPage = lazy(() =>
  import("./pages/LibraryPage.tsx").then((m) => ({ default: m.LibraryPage })),
);
const LoginPage = lazy(() =>
  import("./pages/LoginPage.tsx").then((m) => ({ default: m.LoginPage })),
);
const LegalPage = lazy(() =>
  import("./pages/LegalPage.tsx").then((m) => ({ default: m.LegalPage })),
);
const MovieDetailPage = lazy(() =>
  import("./pages/MovieDetailPage.tsx").then((m) => ({ default: m.MovieDetailPage })),
);
const OnboardingPage = lazy(() =>
  import("./pages/OnboardingPage.tsx").then((m) => ({ default: m.OnboardingPage })),
);
const OverviewPage = lazy(() =>
  import("./pages/OverviewPage.tsx").then((m) => ({ default: m.OverviewPage })),
);
const PluginExtensionPage = lazy(() =>
  import("./pages/PluginExtensionPage.tsx").then((m) => ({ default: m.PluginExtensionPage })),
);
const PluginsImportPage = lazy(() =>
  import("./pages/PluginsImportPage.tsx").then((m) => ({ default: m.PluginsImportPage })),
);
const PublicProfilePage = lazy(() =>
  import("./pages/PublicProfilePage.tsx").then((m) => ({ default: m.PublicProfilePage })),
);
const SettingsPage = lazy(() =>
  import("./pages/SettingsPage.tsx").then((m) => ({ default: m.SettingsPage })),
);
const SetupPage = lazy(() =>
  import("./pages/SetupPage.tsx").then((m) => ({ default: m.SetupPage })),
);
const StatisticsPage = lazy(() =>
  import("./pages/StatisticsPage.tsx").then((m) => ({ default: m.StatisticsPage })),
);
const StatusErrorPage = lazy(() =>
  import("./pages/StatusErrorPage.tsx").then((m) => ({ default: m.StatusErrorPage })),
);
const TvShowDetailPage = lazy(() =>
  import("./pages/TvShowDetailPage.tsx").then((m) => ({ default: m.TvShowDetailPage })),
);

function RouteFallback() {
  return (
    <div className="space-y-4 py-4">
      <Skeleton className="h-9 w-56 rounded-lg" />
      <Skeleton className="h-36 w-full rounded-xl" />
      <Skeleton className="h-48 w-full rounded-xl" />
    </div>
  );
}

function ProtectedShell({ children }: { children: ReactNode }) {
  const { loading, bootstrapStatus, user, logout } = useAuth();
  const { t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();

  if (loading) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-canvas text-sm text-ink-secondary">
        {t("app.loading")}
      </main>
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
  if (user.termsAcceptedVersion !== CURRENT_TERMS_VERSION) {
    return <Navigate to="/onboarding" replace />;
  }

  const handleLogout = () => {
    navigate("/login", { replace: true });
    void logout();
  };

  return (
    <AppShell user={user} onLogout={handleLogout}>
      <Suspense fallback={<RouteFallback />}>{children}</Suspense>
    </AppShell>
  );
}

function AdminShell({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { t } = useI18n();
  if (user && !isAdminRole(user.role)) {
    return (
      <EmptyState
        icon={<Compass className="h-5 w-5" />}
        title={t("pages.adminRequiredTitle")}
        description={t("pages.adminRequiredDesc")}
        action={
          <Link to="/" className={buttonVariants({ size: "sm" })}>
            {t("pages.returnHome")}
          </Link>
        }
      />
    );
  }
  return <>{children}</>;
}

function SelfProfileRedirect() {
  const { user } = useAuth();
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <Navigate to={`/u/${encodeURIComponent(user.username)}`} replace />;
}

function NotFoundView() {
  const { t } = useI18n();
  return (
    <EmptyState
      icon={<Compass className="h-5 w-5" />}
      title={t("pages.notFound")}
      description={t("pages.notFoundDesc")}
      action={
        <Link to="/" className={buttonVariants({ size: "sm" })}>
          {t("pages.returnHome")}
        </Link>
      }
    />
  );
}

function AppRoutes() {
  const { t } = useI18n();
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-canvas text-sm text-ink-secondary">
          {t("app.loading")}
        </div>
      }
    >
      <Routes>
        <Route path="/setup" element={<SetupPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/legal" element={<LegalPage />} />
        <Route path="/error" element={<StatusErrorPage />} />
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
              <SelfProfileRedirect />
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
          path="/plugins/:pluginId"
          element={
            <ProtectedShell>
              <PluginExtensionPage />
            </ProtectedShell>
          }
        />
        <Route
          path="/plugins/:pluginId/:extensionId"
          element={
            <ProtectedShell>
              <PluginExtensionPage />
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
    </Suspense>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname) {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
  }, [pathname]);
  return null;
}

function AppErrorBoundary({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <SectionErrorBoundary
      title={t("errorBoundary.pageTitle")}
      description={t("errorBoundary.pageDescription")}
    >
      {children}
    </SectionErrorBoundary>
  );
}

export function App() {
  return (
    <I18nProvider>
      <BrowserRouter>
        <ScrollToTop />
        <RouteDocumentTitle />
        <ToastProvider>
          <AuthProvider>
            <PluginClientScripts />
            <SeasonalProvider>
              <SeasonalDecorationsOverlay />
              <RealtimeProvider>
                <AppErrorBoundary>
                  <AppRoutes />
                </AppErrorBoundary>
              </RealtimeProvider>
            </SeasonalProvider>
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </I18nProvider>
  );
}
