import { expect, test } from "@playwright/test";

const BASE_USER = {
  id: "11111111-1111-4111-8111-111111111111",
  username: "cinephile",
  usernameConfirmed: true,
  termsAcceptedVersion: "2026-12-24",
  displayName: "Ada Cinephile",
  email: "ada@example.test",
  avatarUrl: null,
  role: "ADMIN" as const,
  isActive: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const SAMPLE_SESSION = {
  id: "22222222-2222-4222-8222-222222222222",
  userAgent: "Chromium Playwright",
  ipAddress: "127.0.0.1",
  lastSeenAt: "2026-01-02T12:00:00.000Z",
  expiresAt: "2026-01-09T12:00:00.000Z",
  createdAt: "2026-01-02T12:00:00.000Z",
  isCurrent: true,
};

const MOVIE_ID = "33333333-3333-4333-8333-333333333333";
const LIBRARY_ID = "44444444-4444-4444-8444-444444444444";
const ACTIVITY_ID_1 = "55555555-5555-4555-8555-555555555555";
const ACTIVITY_ID_2 = "66666666-6666-4666-8666-666666666666";

test.describe("Oryven Complete UI/UX Flows", () => {
  test.beforeEach(async ({ page }) => {
    await page.routeWebSocket(/\/api\/v1\/realtime\/ws/, (ws) => {
      ws.send(
        JSON.stringify({ kind: "welcome", clientId: "e2e-ws", seq: 0, resyncRequired: false }),
      );
    });
  });

  test("redirects uninitialized instance to /setup and submits setup token", async ({ page }) => {
    let submittedToken = "";
    await page.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/v1/bootstrap/status") {
        return route.fulfill({
          json: { status: "UNINITIALIZED", oidcConfigured: true },
        });
      }
      if (url.pathname === "/api/v1/auth/providers") {
        return route.fulfill({
          json: {
            oidcEnabled: true,
            publicRegistrationEnabled: false,
            loginPath: "/api/v1/auth/login",
          },
        });
      }
      if (url.pathname === "/api/v1/bootstrap/start") {
        const body = route.request().postDataJSON() as { setupToken: string };
        submittedToken = body.setupToken;
        return route.fulfill({
          status: 400,
          json: {
            error: {
              code: "UNAUTHORIZED",
              message: "Simulated invalid token verification after capture",
            },
          },
        });
      }
      if (url.pathname === "/api/v1/i18n/packs") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/notifications/unread-count") {
        return route.fulfill({ json: { unreadCount: 0 } });
      }
      if (url.pathname === "/api/v1/notifications/inbox") {
        return route.fulfill({
          json: { items: [], unreadCount: 0, page: 1, pageSize: 20, hasMore: false },
        });
      }
      return route.fulfill({ status: 404, json: {} });
    });

    await page.goto("/");
    await expect(page).toHaveURL(/\/setup$/);
    await expect(page.getByRole("heading", { name: /Initialize your instance/i })).toBeVisible();

    await page.getByLabel(/One-time setup token/i).fill("setup-token-1234567890abcdef");
    await page.getByRole("button", { name: /Verify token & sign in via OIDC/i }).click();
    await expect(page.getByRole("alert")).toContainText(/Simulated invalid token verification/i);
    expect(submittedToken).toBe("setup-token-1234567890abcdef");
  });

  test("redirects unauthenticated user to /login from protected routes", async ({ page }) => {
    await page.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/v1/bootstrap/status") {
        return route.fulfill({
          json: { status: "INITIALIZED", oidcConfigured: true },
        });
      }
      if (url.pathname === "/api/v1/auth/providers") {
        return route.fulfill({
          json: {
            oidcEnabled: true,
            publicRegistrationEnabled: true,
            loginPath: "/api/v1/auth/login",
          },
        });
      }
      if (url.pathname === "/api/v1/auth/me") {
        return route.fulfill({
          status: 401,
          json: { error: { code: "UNAUTHORIZED", message: "Not signed in" } },
        });
      }
      if (url.pathname === "/api/v1/i18n/packs") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/notifications/unread-count") {
        return route.fulfill({ json: { unreadCount: 0 } });
      }
      if (url.pathname === "/api/v1/notifications/inbox") {
        return route.fulfill({
          json: { items: [], unreadCount: 0, page: 1, pageSize: 20, hasMore: false },
        });
      }
      return route.fulfill({ status: 404, json: {} });
    });

    await page.goto("/library");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: /Sign in to Oryven/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Continue with OIDC/i })).toBeEnabled();
  });

  test("guides new user through username onboarding before entering Home", async ({ page }) => {
    let currentUser = { ...BASE_USER, usernameConfirmed: false };

    await page.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();

      if (url.pathname === "/api/v1/bootstrap/status") {
        return route.fulfill({ json: { status: "INITIALIZED", oidcConfigured: true } });
      }
      if (url.pathname === "/api/v1/auth/providers") {
        return route.fulfill({
          json: {
            oidcEnabled: true,
            publicRegistrationEnabled: true,
            loginPath: "/api/v1/auth/login",
          },
        });
      }
      if (url.pathname === "/api/v1/auth/me") {
        return route.fulfill({ json: { user: currentUser, session: SAMPLE_SESSION } });
      }
      if (url.pathname === "/api/v1/users/username-availability") {
        const candidate = (url.searchParams.get("username") ?? "").toLowerCase();
        return route.fulfill({
          json: {
            available: candidate !== "taken_name",
            normalized: candidate,
            reason: candidate === "taken_name" ? "This username is already taken." : null,
          },
        });
      }
      if (url.pathname === "/api/v1/users/me" && method === "PATCH") {
        const body = route.request().postDataJSON() as {
          username?: string;
          displayName?: string | null;
        };
        currentUser = {
          ...currentUser,
          username: body.username ?? currentUser.username,
          displayName: body.displayName ?? currentUser.displayName,
          usernameConfirmed: true,
          termsAcceptedVersion: "2026-12-24",
        };
        return route.fulfill({ json: currentUser });
      }
      if (url.pathname === "/api/v1/watches/next-up") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/library" || url.pathname === "/api/v1/watches") {
        return route.fulfill({
          json: { items: [], pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 } },
        });
      }
      if (url.pathname === "/api/v1/discover/trending") {
        return route.fulfill({
          json: {
            items: [],
            pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
            attribution: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
          },
        });
      }
      if (url.pathname === "/api/v1/i18n/packs") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/notifications/unread-count") {
        return route.fulfill({ json: { unreadCount: 0 } });
      }
      if (url.pathname === "/api/v1/notifications/inbox") {
        return route.fulfill({
          json: { items: [], unreadCount: 0, page: 1, pageSize: 20, hasMore: false },
        });
      }
      return route.fulfill({ status: 404, json: {} });
    });

    await page.goto("/");
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByRole("heading", { name: /Pick your username/i })).toBeVisible();

    await page.getByLabel(/Choose your username/i).fill("taken_name");
    await expect(page.getByText(/already taken/i)).toBeVisible();

    await page.getByLabel(/Choose your username/i).fill("cinema_ada");
    await expect(page.getByText(/@cinema_ada is available/i)).toBeVisible();

    await page.getByLabel(/I agree to the/i).check();
    await page.getByRole("button", { name: /Continue to Oryven/i }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("@cinema_ada").first()).toBeVisible();
  });

  test("supports full Home -> Sidebar -> Unified Discover (Movies & TV) -> Movie Detail -> Watch/Rewatch -> Library -> History -> Profile/Settings -> Logout/Expiry", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    let currentUser = { ...BASE_USER };
    let imported = false;
    let expireSessionNow = false;
    let libraryEntry: {
      id: string;
      userId: string;
      mediaItemId: string;
      status: "planned" | "in_progress" | "completed" | "paused" | "dropped";
      inWatchlist: boolean;
      rating: number | null;
      notes: string | null;
      createdAt: string;
      updatedAt: string;
    } | null = null;

    const activities: Array<{
      id: string;
      userId: string;
      mediaItemId: string;
      watchedAt: string;
      isRewatch: boolean;
      notes: string | null;
      idempotencyKey: string | null;
      mediaItem: {
        id: string;
        mediaType: "movie";
        title: string;
        releaseDate: string | null;
        posterUrl: string | null;
      };
      createdAt: string;
      updatedAt: string;
    }> = [];

    const catalogItem = {
      id: MOVIE_ID,
      mediaType: "movie" as const,
      title: "Inception",
      originalTitle: "Inception",
      overview: "Dreams within dreams.",
      releaseDate: "2010-07-16",
      posterUrl: null,
      backdropUrl: null,
      externalIds: [
        {
          id: "77777777-7777-4777-8777-777777777777",
          provider: "tmdb",
          namespace: "movie",
          externalId: "27205",
        },
      ],
      movieDetails: {
        runtimeMinutes: 148,
        tagline: "Your mind is the scene of the crime.",
        status: "Released",
        imdbId: "tt1375666",
      },
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    await page.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();

      if (url.pathname === "/api/v1/bootstrap/status") {
        return route.fulfill({ json: { status: "INITIALIZED", oidcConfigured: true } });
      }
      if (url.pathname === "/api/v1/auth/providers") {
        return route.fulfill({
          json: {
            oidcEnabled: true,
            publicRegistrationEnabled: true,
            loginPath: "/api/v1/auth/login",
          },
        });
      }
      if (url.pathname === "/api/v1/auth/me") {
        return route.fulfill({ json: { user: currentUser, session: SAMPLE_SESSION } });
      }
      if (expireSessionNow && url.pathname === "/api/v1/library") {
        return route.fulfill({
          status: 401,
          json: { error: { code: "UNAUTHORIZED", message: "Session expired" } },
        });
      }
      if (url.pathname === "/api/v1/system") {
        return route.fulfill({
          json: {
            name: "oryven",
            version: "0.1.0-m2",
            milestone: "Milestone 2 — Movies",
            apiVersion: "v1",
            pluginSdkVersion: "0.1.0",
            environment: "test",
            publicRegistrationEnabled: true,
            activeMediaTypes: ["movie"],
            plannedMediaTypes: ["tv_show"],
            modules: [{ name: "movies", milestone: "Milestone 2", status: "implemented" }],
          },
        });
      }
      if (url.pathname === "/api/v1/discover/trending") {
        return route.fulfill({
          json: {
            items: [
              {
                tmdbId: "95396",
                mediaType: "tv_show",
                title: "Severance",
                originalTitle: "Severance",
                overview: "Work-life balance.",
                releaseDate: "2022-02-18",
                posterUrl: null,
                backdropUrl: null,
                voteAverage: 8.4,
                localMediaItemId: null,
              },
            ],
            pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
            attribution: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
          },
        });
      }
      if (url.pathname === "/api/v1/discover/search") {
        return route.fulfill({
          json: {
            items: [
              {
                tmdbId: "27205",
                mediaType: "movie",
                title: "Inception",
                originalTitle: "Inception",
                overview: "Dreams within dreams.",
                releaseDate: "2010-07-16",
                posterUrl: null,
                backdropUrl: null,
                voteAverage: 8.4,
                localMediaItemId: imported ? MOVIE_ID : null,
              },
              {
                tmdbId: "95396",
                mediaType: "tv_show",
                title: "Severance",
                originalTitle: "Severance",
                overview: "Work-life balance.",
                releaseDate: "2022-02-18",
                posterUrl: null,
                backdropUrl: null,
                voteAverage: 8.5,
                localMediaItemId: null,
              },
            ],
            pagination: { page: 1, pageSize: 20, totalItems: 2, totalPages: 1 },
            attribution: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
          },
        });
      }
      if (url.pathname === "/api/v1/tv/tmdb/95396" && method === "GET") {
        return route.fulfill({
          json: {
            tmdbId: "95396",
            title: "Severance",
            originalTitle: "Severance",
            overview: "Work-life balance taken literally.",
            firstAirDate: "2022-02-18",
            lastAirDate: "2025-03-21",
            numberOfSeasons: 2,
            numberOfEpisodes: 19,
            episodeRunTimeMinutes: 52,
            tagline: "There's more to work than life.",
            status: "Returning Series",
            posterUrl: null,
            backdropUrl: null,
            voteAverage: 8.4,
            networks: ["Apple TV+"],
            genres: [{ slug: "drama", name: "Drama" }],
            creators: [{ name: "Dan Erickson", profileUrl: null }],
            cast: [
              {
                name: "Adam Scott",
                role: "cast",
                characterName: "Mark Scout",
                profileUrl: null,
                orderIndex: 0,
              },
            ],
            localMediaItemId: null,
            attribution: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
          },
        });
      }
      if (url.pathname === "/api/v1/movies/tmdb/27205" && method === "GET") {
        return route.fulfill({
          json: {
            tmdbId: "27205",
            imdbId: "tt1375666",
            title: "Inception",
            originalTitle: "Inception",
            overview: "Dreams within dreams.",
            releaseDate: "2010-07-16",
            runtimeMinutes: 148,
            tagline: "Your mind is the scene of the crime.",
            status: "Released",
            posterUrl: null,
            backdropUrl: null,
            genres: [{ slug: "action", name: "Action" }],
            directors: [
              {
                name: "Christopher Nolan",
                role: "director",
                characterName: null,
                profileUrl: null,
                orderIndex: 0,
              },
            ],
            cast: [
              {
                name: "Leonardo DiCaprio",
                role: "cast",
                characterName: "Dom Cobb",
                profileUrl: null,
                orderIndex: 0,
              },
            ],
            localMediaItemId: imported ? MOVIE_ID : null,
            attribution: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
          },
        });
      }
      if (url.pathname === "/api/v1/movies/tmdb/27205/import" && method === "POST") {
        imported = true;
        return route.fulfill({
          json: {
            item: catalogItem,
            genres: [{ slug: "action", name: "Action" }],
            directors: [
              {
                name: "Christopher Nolan",
                role: "director",
                characterName: null,
                profileUrl: null,
                orderIndex: 0,
              },
            ],
            cast: [
              {
                name: "Leonardo DiCaprio",
                role: "cast",
                characterName: "Dom Cobb",
                profileUrl: null,
                orderIndex: 0,
              },
            ],
            libraryEntry,
            watchCount: activities.length,
            recentActivities: activities,
            attribution: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
          },
        });
      }
      if (url.pathname === `/api/v1/movies/${MOVIE_ID}` && method === "GET") {
        return route.fulfill({
          json: {
            item: catalogItem,
            genres: [{ slug: "action", name: "Action" }],
            directors: [
              {
                name: "Christopher Nolan",
                role: "director",
                characterName: null,
                profileUrl: null,
                orderIndex: 0,
              },
            ],
            cast: [
              {
                name: "Leonardo DiCaprio",
                role: "cast",
                characterName: "Dom Cobb",
                profileUrl: null,
                orderIndex: 0,
              },
            ],
            libraryEntry,
            watchCount: activities.length,
            recentActivities: activities,
            attribution: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
          },
        });
      }
      if (url.pathname === "/api/v1/library" && method === "GET") {
        const items = libraryEntry
          ? [
              {
                ...libraryEntry,
                mediaItem: {
                  id: MOVIE_ID,
                  mediaType: "movie",
                  title: "Inception",
                  originalTitle: "Inception",
                  overview: "Dreams within dreams.",
                  releaseDate: "2010-07-16",
                  posterUrl: null,
                  backdropUrl: null,
                  runtimeMinutes: 148,
                },
              },
            ]
          : [];
        return route.fulfill({
          json: {
            items,
            pagination: { page: 1, pageSize: 20, totalItems: items.length, totalPages: 1 },
          },
        });
      }
      if (url.pathname === "/api/v1/library" && method === "POST") {
        const body = route.request().postDataJSON() as {
          status: "planned" | "in_progress" | "completed" | "paused" | "dropped";
          inWatchlist: boolean;
          rating?: number | null;
          notes?: string | null;
        };
        libraryEntry = {
          id: LIBRARY_ID,
          userId: currentUser.id,
          mediaItemId: MOVIE_ID,
          status: body.status,
          inWatchlist: body.inWatchlist,
          rating: body.rating ?? null,
          notes: body.notes ?? null,
          createdAt: "2026-01-02T12:00:00.000Z",
          updatedAt: "2026-01-02T12:00:00.000Z",
        };
        return route.fulfill({
          status: 201,
          json: {
            ...libraryEntry,
            mediaItem: {
              id: MOVIE_ID,
              mediaType: "movie",
              title: "Inception",
              originalTitle: "Inception",
              overview: "Dreams within dreams.",
              releaseDate: "2010-07-16",
              posterUrl: null,
              backdropUrl: null,
              runtimeMinutes: 148,
            },
          },
        });
      }
      if (url.pathname === "/api/v1/watches/next-up") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/watches/progress" && method === "GET") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/admin/plugins" && method === "GET") {
        return route.fulfill({ json: { items: [], auditLogs: [] } });
      }
      if (url.pathname === "/api/v1/watches" && method === "GET") {
        return route.fulfill({
          json: {
            items: activities,
            pagination: { page: 1, pageSize: 20, totalItems: activities.length, totalPages: 1 },
          },
        });
      }
      if (url.pathname === "/api/v1/watches" && method === "POST") {
        const body = route.request().postDataJSON() as {
          watchedAt?: string;
          isRewatch?: boolean;
          notes?: string | null;
          markCompleted?: boolean;
        };
        const nextEntry = {
          id: activities.length === 0 ? ACTIVITY_ID_1 : ACTIVITY_ID_2,
          userId: currentUser.id,
          mediaItemId: MOVIE_ID,
          watchedAt: body.watchedAt ?? "2026-02-01T20:00:00.000Z",
          isRewatch: body.isRewatch ?? activities.length > 0,
          notes: body.notes ?? null,
          idempotencyKey: null,
          mediaItem: {
            id: MOVIE_ID,
            mediaType: "movie" as const,
            title: "Inception",
            releaseDate: "2010-07-16",
            posterUrl: null,
          },
          createdAt: "2026-02-01T20:00:00.000Z",
          updatedAt: "2026-02-01T20:00:00.000Z",
        };
        activities.unshift(nextEntry);
        if (body.markCompleted && libraryEntry) {
          libraryEntry = { ...libraryEntry, status: "completed" };
        }
        return route.fulfill({ status: 201, json: nextEntry });
      }
      if (url.pathname === "/api/v1/users/username-availability") {
        const candidate = (url.searchParams.get("username") ?? "").toLowerCase();
        return route.fulfill({ json: { available: true, normalized: candidate, reason: null } });
      }
      if (url.pathname === "/api/v1/users/me" && method === "PATCH") {
        const body = route.request().postDataJSON() as { username?: string; displayName?: string };
        currentUser = {
          ...currentUser,
          username: body.username ?? currentUser.username,
          displayName: body.displayName ?? currentUser.displayName,
        };
        return route.fulfill({ json: currentUser });
      }
      if (url.pathname === "/api/v1/auth/sessions" && method === "GET") {
        return route.fulfill({ json: { sessions: [SAMPLE_SESSION] } });
      }
      if (
        url.pathname === "/api/v1/community/reviews" ||
        url.pathname === "/api/v1/moderation/my-actions" ||
        url.pathname === "/api/v1/moderation/my-reports"
      ) {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/i18n/packs") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/notifications/unread-count") {
        return route.fulfill({ json: { unreadCount: 0 } });
      }
      if (url.pathname === "/api/v1/notifications/inbox") {
        return route.fulfill({
          json: { items: [], unreadCount: 0, page: 1, pageSize: 20, hasMore: false },
        });
      }
      return route.fulfill({ status: 404, json: {} });
    });

    // 1. Personal Home (no technical diagnostics on Home!)
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Ada Cinephile" })).toBeVisible();
    await expect(page.getByText(/Plugin SDK/i)).toHaveCount(0);
    await expect(page.getByText(/Modular Monolith/i)).toHaveCount(0);

    // Collapsible sidebar toggle works
    await page.getByRole("button", { name: /Collapse sidebar/i }).click();
    await expect(page.getByRole("button", { name: /Expand sidebar/i })).toBeVisible();
    await page.getByRole("button", { name: /Expand sidebar/i }).click();

    // 2. Unified Discover (Movies & TV Shows)
    await page.getByRole("link", { name: "Discover", exact: true }).click();
    await expect(page).toHaveURL(/\/discover$/);
    await page.getByRole("searchbox", { name: /Search movies and TV shows/i }).fill("Inception");
    await page.getByRole("button", { name: /^Search$/i }).click();
    await expect(page.getByText(/This product uses the TMDB API/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /Severance/i }).first()).toBeVisible();

    // Open TV show preview first
    await page
      .getByRole("link", { name: /Severance/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/tv\/tmdb\/95396$/);
    await expect(page.getByText("Dan Erickson")).toBeVisible();
    await expect(page.getByText("2 Seasons")).toBeVisible();

    // Navigate back to Discover and open Inception
    await page.goto("/discover?q=Inception");
    await page
      .getByRole("link", { name: /Inception/i })
      .first()
      .click();

    // 3. Movie Detail -> Add to library -> Log watch & Rewatch via Dialog
    await expect(page).toHaveURL(/\/movies\/tmdb\/27205$/);
    await expect(page.getByText("Christopher Nolan")).toBeVisible();
    await expect(page.getByText("Leonardo DiCaprio")).toBeVisible();

    await page.getByRole("button", { name: "9 / 10", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/movies/${MOVIE_ID}$`));
    await expect(page.getByText(/Rating saved \(9\/10\)/i).first()).toBeVisible();

    await page.getByRole("button", { name: /Private Notes/i }).click();
    const notesBox = page.getByPlaceholder(/Write private thoughts/i);
    await notesBox.fill("Must watch in IMAX");
    await notesBox.blur();

    // Log Watch via unified LogActivityModal (#189)
    await page
      .getByRole("button", { name: /^Log watch$/i })
      .first()
      .click();
    await page.getByPlaceholder(/Optional note/i).fill("First screening");
    await page.getByRole("button", { name: /Log finished/i }).click();
    await expect(page.getByText("1 watch")).toBeVisible();

    // Log Rewatch via unified LogActivityModal (#189)
    await page
      .getByRole("button", { name: /^Log rewatch$/i })
      .first()
      .click();
    await page.getByPlaceholder(/Optional note/i).fill("Rewatch at home");
    await page.getByRole("button", { name: /Log finished/i }).click();
    await expect(page.getByText("2 watches")).toBeVisible();

    // 4. Library page
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "Library", exact: true })
      .click();
    await expect(page).toHaveURL(/\/library$/);
    await expect(page.getByRole("heading", { name: /^Library$/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /Inception/i })).toBeVisible();

    // 5. Watch History timeline
    await page.getByRole("link", { name: "History", exact: true }).click();
    await expect(page).toHaveURL(/\/history$/);
    await expect(page.getByText("Rewatch at home")).toBeVisible();
    await expect(page.getByText("First screening")).toBeVisible();

    // 6. Settings (via Account avatar menu per #75) -> Username change -> Sessions -> Admin Instance Diagnostics
    await page.getByRole("button", { name: "Account menu" }).first().click();
    await page.getByRole("menuitem", { name: "Settings", exact: true }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await page.getByLabel(/^Username$/i).fill("ada_updated");
    await expect(page.getByText(/@ada_updated is available/i)).toBeVisible();
    await page.getByRole("button", { name: /Save profile/i }).click();
    await expect(page.getByText("@ada_updated").first()).toBeVisible();

    await page.getByRole("tab", { name: /Security & Sessions/i }).click();
    await expect(page.getByText("Chromium Playwright")).toBeVisible();
    await expect(page.getByRole("tab", { name: /Instance & System/i })).toHaveCount(0);

    await page.getByRole("link", { name: /^Admin( Console)?$/i }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByText(/Instance Diagnostics/i)).toBeVisible();

    // 7. Mid-session 401 expiry redirects cleanly to /login with expired notice
    expireSessionNow = true;
    await page.getByRole("link", { name: "Library", exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText(/Your session expired or was revoked/i)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("renders cleanly on mobile 360px without horizontal overflow and opens drawer", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });

    await page.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/v1/bootstrap/status") {
        return route.fulfill({ json: { status: "INITIALIZED", oidcConfigured: true } });
      }
      if (url.pathname === "/api/v1/auth/providers") {
        return route.fulfill({
          json: {
            oidcEnabled: true,
            publicRegistrationEnabled: true,
            loginPath: "/api/v1/auth/login",
          },
        });
      }
      if (url.pathname === "/api/v1/auth/me") {
        return route.fulfill({ json: { user: BASE_USER, session: SAMPLE_SESSION } });
      }
      if (url.pathname === "/api/v1/watches/next-up") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/library" || url.pathname === "/api/v1/watches") {
        return route.fulfill({
          json: { items: [], pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 } },
        });
      }
      if (url.pathname === "/api/v1/discover/trending") {
        return route.fulfill({
          json: {
            items: [],
            pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
            attribution: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
          },
        });
      }
      if (url.pathname === "/api/v1/i18n/packs") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/notifications/unread-count") {
        return route.fulfill({ json: { unreadCount: 0 } });
      }
      if (url.pathname === "/api/v1/notifications/inbox") {
        return route.fulfill({
          json: { items: [], unreadCount: 0, page: 1, pageSize: 20, hasMore: false },
        });
      }
      return route.fulfill({ status: 404, json: {} });
    });

    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Ada Cinephile" })).toBeVisible();

    // Verify no horizontal overflow
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(hasOverflow).toBe(false);

    // Open mobile More bottom sheet, verify secondary navigation, then navigate to Discover via floating dock
    await page.getByRole("button", { name: "More", exact: true }).click();
    await expect(page.getByRole("link", { name: "Collections", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).last().click();
    await page.getByRole("link", { name: "Discover", exact: true }).click();
    await expect(page).toHaveURL(/\/discover$/);
  });

  test("tracks TV show episodes, Next Up, library TV filter, episode history badges, and private collections", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
    });

    const tvMediaId = "77777777-7777-4777-8777-777777777777";
    const movieMediaId = "88888888-8888-4888-8888-888888888888";
    const season0Id = "99999999-9999-4999-8999-000000000000";
    const season1Id = "99999999-9999-4999-8999-111111111111";
    const ep1Id = "aaaaaaaa-aaaa-4aaa-8aaa-111111111111";
    const ep2Id = "aaaaaaaa-aaaa-4aaa-8aaa-222222222222";
    const collId = "bbbbbbbb-bbbb-4bbb-8bbb-111111111111";
    const collItemTvId = "cccccccc-cccc-4ccc-8ccc-111111111111";
    const collItemMovieId = "cccccccc-cccc-4ccc-8ccc-222222222222";

    let importedTv = false;
    let ep1Watches = 0;
    let ep2Watches = 0;
    let tvLibraryStatus: "planned" | "in_progress" | "completed" = "planned";
    let collectionCreated = false;
    let collectionItemsList: Array<{
      id: string;
      collectionId: string;
      mediaItemId: string;
      position: number;
      notes: string | null;
      mediaItem: {
        id: string;
        mediaType: "movie" | "tv_show";
        title: string;
        releaseDate: string | null;
        posterUrl: string | null;
      };
      addedAt: string;
    }> = [];
    const activityEntries: Array<Record<string, unknown>> = [];

    const buildTvDetail = () => {
      const watchedRegular = (ep1Watches > 0 ? 1 : 0) + (ep2Watches > 0 ? 1 : 0);
      const nextEp =
        ep1Watches === 0
          ? {
              id: ep1Id,
              seasonNumber: 1,
              episodeNumber: 1,
              name: "Pilot",
              airDate: "2008-01-20",
              stillUrl: null,
            }
          : ep2Watches === 0
            ? {
                id: ep2Id,
                seasonNumber: 1,
                episodeNumber: 2,
                name: "Cat's in the Bag...",
                airDate: "2008-01-27",
                stillUrl: null,
              }
            : null;
      return {
        item: {
          id: tvMediaId,
          mediaType: "tv_show",
          title: "Breaking Bad",
          originalTitle: "Breaking Bad",
          overview: "Chemistry teacher turns manufacturer.",
          releaseDate: "2008-01-20",
          posterUrl: null,
          backdropUrl: null,
          externalIds: [],
          movieDetails: null,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
        tvDetails: {
          firstAirDate: "2008-01-20",
          lastAirDate: "2013-09-29",
          numberOfSeasons: 1,
          numberOfEpisodes: 2,
          episodeRunTimeMinutes: 47,
          status: "Ended",
          tagline: "Remember my name.",
          inProduction: false,
        },
        genres: [{ slug: "drama", name: "Drama" }],
        creators: [{ name: "Vince Gilligan", profileUrl: null }],
        cast: [],
        seasons: [
          {
            id: season0Id,
            seasonNumber: 0,
            name: "Specials",
            overview: "Bonus clips.",
            airDate: "2009-02-17",
            posterUrl: null,
            episodeCount: 1,
            synced: false,
            watchedEpisodes: 0,
          },
          {
            id: season1Id,
            seasonNumber: 1,
            name: "Season 1",
            overview: "First season.",
            airDate: "2008-01-20",
            posterUrl: null,
            episodeCount: 2,
            synced: true,
            watchedEpisodes: watchedRegular,
          },
        ],
        libraryEntry: importedTv
          ? {
              id: LIBRARY_ID,
              userId: BASE_USER.id,
              mediaItemId: tvMediaId,
              status: tvLibraryStatus,
              inWatchlist: false,
              rating: null,
              notes: null,
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            }
          : null,
        progress: {
          watchedRegularEpisodes: watchedRegular,
          totalRegularEpisodes: 2,
          completionPercentage: Math.round((watchedRegular / 2) * 100),
          nextEpisode: nextEp,
        },
        attribution: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
      };
    };

    await page.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();

      if (url.pathname === "/api/v1/bootstrap/status") {
        return route.fulfill({ json: { status: "INITIALIZED", oidcConfigured: true } });
      }
      if (url.pathname === "/api/v1/auth/providers") {
        return route.fulfill({
          json: {
            oidcEnabled: true,
            publicRegistrationEnabled: true,
            loginPath: "/api/v1/auth/login",
          },
        });
      }
      if (url.pathname === "/api/v1/auth/me") {
        return route.fulfill({ json: { user: BASE_USER, session: SAMPLE_SESSION } });
      }
      if (
        url.pathname === "/api/v1/plugins/ui-extensions" ||
        url.pathname === "/api/v1/plugins/client-scripts"
      ) {
        return route.fulfill({ json: { items: [] } });
      }
      if (
        url.pathname === "/api/v1/discover/trending" ||
        url.pathname === "/api/v1/discover/search"
      ) {
        return route.fulfill({
          json: {
            items: [
              {
                mediaType: "tv_show",
                tmdbId: "1396",
                localMediaItemId: importedTv ? tvMediaId : null,
                title: "Breaking Bad",
                originalTitle: "Breaking Bad",
                overview: "Chemistry teacher turns manufacturer.",
                releaseDate: "2008-01-20",
                posterUrl: null,
                backdropUrl: null,
                voteAverage: 8.9,
              },
            ],
            pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
            attribution: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
          },
        });
      }
      if (url.pathname === "/api/v1/tv/tmdb/1396" && method === "GET") {
        return route.fulfill({
          json: {
            tmdbId: "1396",
            localMediaItemId: importedTv ? tvMediaId : null,
            title: "Breaking Bad",
            originalTitle: "Breaking Bad",
            overview: "Chemistry teacher turns manufacturer.",
            firstAirDate: "2008-01-20",
            lastAirDate: "2013-09-29",
            numberOfSeasons: 1,
            numberOfEpisodes: 2,
            episodeRunTimeMinutes: 47,
            status: "Ended",
            tagline: "Remember my name.",
            posterUrl: null,
            backdropUrl: null,
            networks: ["AMC"],
            voteAverage: 8.9,
            genres: [{ slug: "drama", name: "Drama" }],
            creators: [{ name: "Vince Gilligan", profileUrl: null }],
            cast: [],
            attribution: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
          },
        });
      }
      if (url.pathname === "/api/v1/tv/tmdb/1396/import" && method === "POST") {
        importedTv = true;
        return route.fulfill({ json: buildTvDetail() });
      }
      if (url.pathname === `/api/v1/tv/${tvMediaId}` && method === "GET") {
        return route.fulfill({ json: buildTvDetail() });
      }
      if (url.pathname === `/api/v1/tv/${tvMediaId}/seasons/1` && method === "GET") {
        return route.fulfill({
          json: {
            mediaItemId: tvMediaId,
            season: buildTvDetail().seasons[1],
            episodes: [
              {
                id: ep1Id,
                seasonId: season1Id,
                seasonNumber: 1,
                episodeNumber: 1,
                name: "Pilot",
                overview: "First episode.",
                airDate: "2008-01-20",
                runtimeMinutes: 58,
                stillUrl: null,
                watchCount: ep1Watches,
                lastWatchedAt: ep1Watches > 0 ? "2026-02-01T20:00:00.000Z" : null,
              },
              {
                id: ep2Id,
                seasonId: season1Id,
                seasonNumber: 1,
                episodeNumber: 2,
                name: "Cat's in the Bag...",
                overview: "Second episode.",
                airDate: "2008-01-27",
                runtimeMinutes: 48,
                stillUrl: null,
                watchCount: ep2Watches,
                lastWatchedAt: ep2Watches > 0 ? "2026-02-02T20:00:00.000Z" : null,
              },
            ],
            attribution: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
          },
        });
      }
      if (url.pathname === "/api/v1/watches" && method === "POST") {
        const body = route.request().postDataJSON() as {
          tvEpisodeId?: string;
          isRewatch?: boolean;
        };
        const isEp1 = body.tvEpisodeId === ep1Id;
        const rewatch = isEp1 ? ep1Watches > 0 : ep2Watches > 0;
        if (isEp1) {
          ep1Watches += 1;
        } else {
          ep2Watches += 1;
        }
        tvLibraryStatus = ep1Watches > 0 && ep2Watches > 0 ? "completed" : "in_progress";
        const entry = {
          id: `55555555-5555-4555-8555-00000000000${activityEntries.length + 1}`,
          userId: BASE_USER.id,
          mediaItemId: tvMediaId,
          tvEpisodeId: body.tvEpisodeId ?? null,
          watchedAt: "2026-02-01T20:00:00.000Z",
          isRewatch: rewatch,
          notes: null,
          idempotencyKey: null,
          mediaItem: {
            id: tvMediaId,
            mediaType: "tv_show",
            title: "Breaking Bad",
            releaseDate: "2008-01-20",
            posterUrl: null,
          },
          episode: {
            id: isEp1 ? ep1Id : ep2Id,
            seasonNumber: 1,
            episodeNumber: isEp1 ? 1 : 2,
            name: isEp1 ? "Pilot" : "Cat's in the Bag...",
          },
          createdAt: "2026-02-01T20:00:00.000Z",
          updatedAt: "2026-02-01T20:00:00.000Z",
        };
        activityEntries.unshift(entry);
        return route.fulfill({ status: 201, json: entry });
      }
      if (url.pathname === "/api/v1/watches/next-up" && method === "GET") {
        if (!importedTv || ep1Watches === 0 || ep2Watches > 0) {
          return route.fulfill({ json: { items: [] } });
        }
        return route.fulfill({
          json: {
            items: [
              {
                mediaItemId: tvMediaId,
                title: "Breaking Bad",
                posterUrl: null,
                backdropUrl: null,
                watchedRegularEpisodes: 1,
                totalRegularEpisodes: 2,
                completionPercentage: 50,
                nextEpisode: {
                  id: ep2Id,
                  seasonNumber: 1,
                  episodeNumber: 2,
                  name: "Cat's in the Bag...",
                  airDate: "2008-01-27",
                  stillUrl: null,
                },
              },
            ],
          },
        });
      }
      if (url.pathname === "/api/v1/watches/progress" && method === "GET") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/admin/plugins" && method === "GET") {
        return route.fulfill({ json: { items: [], auditLogs: [] } });
      }
      if (url.pathname === "/api/v1/watches" && method === "GET") {
        return route.fulfill({
          json: {
            items: activityEntries,
            pagination: {
              page: 1,
              pageSize: 20,
              totalItems: activityEntries.length,
              totalPages: 1,
            },
          },
        });
      }
      if (url.pathname === "/api/v1/library" && method === "GET") {
        const typeFilter = url.searchParams.get("mediaType");
        const shouldReturn = importedTv && (!typeFilter || typeFilter === "tv_show");
        const detail = buildTvDetail();
        return route.fulfill({
          json: {
            items: shouldReturn
              ? [
                  {
                    ...detail.libraryEntry,
                    mediaItem: {
                      id: tvMediaId,
                      mediaType: "tv_show",
                      title: "Breaking Bad",
                      originalTitle: "Breaking Bad",
                      overview: "Chemistry teacher turns manufacturer.",
                      releaseDate: "2008-01-20",
                      posterUrl: null,
                      backdropUrl: null,
                      runtimeMinutes: 47,
                    },
                    progress: {
                      watchedEpisodes: detail.progress.watchedRegularEpisodes,
                      totalEpisodes: detail.progress.totalRegularEpisodes,
                      completionPercentage: detail.progress.completionPercentage,
                    },
                  },
                ]
              : [],
            pagination: {
              page: 1,
              pageSize: 20,
              totalItems: shouldReturn ? 1 : 0,
              totalPages: shouldReturn ? 1 : 0,
            },
          },
        });
      }
      if (url.pathname === "/api/v1/collections" && method === "GET") {
        return route.fulfill({
          json: {
            items: collectionCreated
              ? [
                  {
                    id: collId,
                    userId: BASE_USER.id,
                    name: "Desert Dramas",
                    description: "Top neo-western picks",
                    visibility: "private",
                    itemCount: collectionItemsList.length,
                    previewPosters: [],
                    createdAt: "2026-02-01T00:00:00.000Z",
                    updatedAt: "2026-02-01T00:00:00.000Z",
                  },
                ]
              : [],
          },
        });
      }
      if (url.pathname === "/api/v1/collections" && method === "POST") {
        const body = route.request().postDataJSON() as { name: string };
        collectionCreated = true;
        return route.fulfill({
          status: 201,
          json: {
            id: collId,
            userId: BASE_USER.id,
            name: body.name,
            description: "Top neo-western picks",
            visibility: "private",
            itemCount: collectionItemsList.length,
            previewPosters: [],
            createdAt: "2026-02-01T00:00:00.000Z",
            updatedAt: "2026-02-01T00:00:00.000Z",
          },
        });
      }
      if (url.pathname === `/api/v1/collections/${collId}/items` && method === "POST") {
        const tvItem = {
          id: collItemTvId,
          collectionId: collId,
          mediaItemId: tvMediaId,
          position: 0,
          notes: null,
          mediaItem: {
            id: tvMediaId,
            mediaType: "tv_show" as const,
            title: "Breaking Bad",
            releaseDate: "2008-01-20",
            posterUrl: null,
          },
          addedAt: "2026-02-01T00:00:00.000Z",
        };
        const movieItem = {
          id: collItemMovieId,
          collectionId: collId,
          mediaItemId: movieMediaId,
          position: 1,
          notes: null,
          mediaItem: {
            id: movieMediaId,
            mediaType: "movie" as const,
            title: "No Country for Old Men",
            releaseDate: "2007-11-09",
            posterUrl: null,
          },
          addedAt: "2026-02-01T00:00:00.000Z",
        };
        collectionItemsList = [tvItem, movieItem];
        return route.fulfill({ status: 201, json: tvItem });
      }
      if (url.pathname === `/api/v1/collections/${collId}` && method === "GET") {
        return route.fulfill({
          json: {
            collection: {
              id: collId,
              userId: BASE_USER.id,
              name: "Desert Dramas",
              description: "Top neo-western picks",
              visibility: "private",
              itemCount: collectionItemsList.length,
              previewPosters: [],
              createdAt: "2026-02-01T00:00:00.000Z",
              updatedAt: "2026-02-01T00:00:00.000Z",
            },
            items: collectionItemsList,
          },
        });
      }
      if (url.pathname === `/api/v1/collections/${collId}/items/reorder` && method === "PATCH") {
        const body = route.request().postDataJSON() as { itemIds: string[] };
        const byId = new Map(collectionItemsList.map((item) => [item.id, item]));
        collectionItemsList = body.itemIds
          .map((id, idx) => {
            const found = byId.get(id);
            return found ? { ...found, position: idx } : null;
          })
          .filter((item): item is NonNullable<typeof item> => item !== null);
        return route.fulfill({
          json: {
            collection: {
              id: collId,
              userId: BASE_USER.id,
              name: "Desert Dramas",
              description: "Top neo-western picks",
              visibility: "private",
              itemCount: collectionItemsList.length,
              previewPosters: [],
              createdAt: "2026-02-01T00:00:00.000Z",
              updatedAt: "2026-02-01T00:00:00.000Z",
            },
            items: collectionItemsList,
          },
        });
      }
      if (url.pathname.endsWith("/collaborators") && method === "GET") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname.startsWith("/api/v1/discover/extras/")) {
        return route.fulfill({
          json: {
            recommendations: [],
            posters: [],
            backdrops: [],
            attribution: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
          },
        });
      }
      if (
        url.pathname === "/api/v1/community/reviews" ||
        url.pathname === "/api/v1/moderation/my-actions" ||
        url.pathname === "/api/v1/moderation/my-reports" ||
        url.pathname.endsWith("/collaborators")
      ) {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/i18n/packs") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/notifications/unread-count") {
        return route.fulfill({ json: { unreadCount: 0 } });
      }
      if (url.pathname === "/api/v1/notifications/inbox") {
        return route.fulfill({
          json: { items: [], unreadCount: 0, page: 1, pageSize: 20, hasMore: false },
        });
      }
      return route.fulfill({ status: 404, json: {} });
    });

    // 1. Discover -> open Breaking Bad -> import on demand -> log Pilot & rewatch
    await page.goto("/discover");
    await page.getByRole("link", { name: /Breaking Bad/i }).click();
    await expect(page).toHaveURL(/\/tv\/tmdb\/1396$/);
    await page.getByRole("button", { name: /Track & load seasons/i }).click();
    await expect(page).toHaveURL(new RegExp(`/tv/${tvMediaId}$`));

    await expect(page.getByRole("tab", { name: /Specials/i })).toBeVisible();
    await expect(page.getByText("Pilot", { exact: true })).toBeVisible();

    await page
      .getByRole("button", { name: /Mark watched/i })
      .first()
      .click();
    await expect(page.getByText("1 / 2 episodes")).toBeVisible();
    await expect(page.getByText("50%", { exact: true })).toBeVisible();

    await page
      .getByRole("button", { name: /Log rewatch/i })
      .first()
      .click();
    await expect(page.getByText("2×")).toBeVisible();

    // 2. Add to private collection
    await page.getByRole("button", { name: /Add to collection/i }).click();
    await page.getByLabel(/New collection name/i).fill("Desert Dramas");
    await page.getByRole("button", { name: /^Create$/i }).click();
    await expect(page.getByRole("button", { name: /Added/i })).toBeVisible();
    await page.keyboard.press("Escape");

    // 3. Home Next Up -> check S01E02
    await page.getByRole("link", { name: "Home", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("S01E02", { exact: true })).toBeVisible();

    // 4. Library TV Shows filter
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "Library", exact: true })
      .click();
    await expect(page).toHaveURL(/\/library$/);
    await page.getByRole("tab", { name: "TV Shows" }).click();
    await expect(page).toHaveURL(/type=tv_show/);
    await expect(page.getByText("1/2 eps")).toBeVisible();

    // 5. History episode badge
    await page.getByRole("link", { name: "History", exact: true }).click();
    await expect(page).toHaveURL(/\/history$/);
    await expect(page.getByText(/S01E01 · Pilot/i).first()).toBeVisible();

    // 6. Collections -> detail -> reorder items
    await page.getByRole("link", { name: "Collections", exact: true }).click();
    await expect(page).toHaveURL(/\/collections$/);
    await page.getByRole("link", { name: /Desert Dramas/i }).click();
    await expect(page).toHaveURL(new RegExp(`/collections/${collId}$`));
    await page.getByRole("button", { name: /Move Breaking Bad down/i }).click();
    await expect(
      page.getByRole("list", { name: "Ordered collection items" }).locator("li").first(),
    ).toContainText("No Country for Old Men");
    expect(errors).toEqual([]);
  });

  test("navigates Statistics, Community, and Plugins cleanly without console errors", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
    });

    await page.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/v1/bootstrap/status") {
        return route.fulfill({ json: { status: "INITIALIZED", oidcConfigured: true } });
      }
      if (url.pathname === "/api/v1/auth/providers") {
        return route.fulfill({
          json: {
            oidcEnabled: true,
            publicRegistrationEnabled: true,
            loginPath: "/api/v1/auth/login",
          },
        });
      }
      if (url.pathname === "/api/v1/auth/me") {
        return route.fulfill({ json: { user: BASE_USER, session: SAMPLE_SESSION } });
      }
      if (url.pathname === "/api/v1/statistics") {
        return route.fulfill({
          json: {
            year: 2026,
            watchTime: {
              totalMinutes: 1940,
              movieMinutes: 1200,
              tvMinutes: 740,
              missingRuntimeEvents: 0,
            },
            counts: {
              totalWatches: 28,
              movieWatches: 10,
              episodeWatches: 18,
              rewatches: 4,
              uniqueMoviesWatched: 7,
              uniqueShowsWatched: 3,
              completedSeasons: 2,
              libraryMovies: 8,
              libraryTvShows: 4,
              watchlistCount: 3,
              averageRating: 8.5,
            },
            streaks: {
              currentStreakDays: 5,
              longestStreakDays: 12,
              activeDays: 14,
              lastWatchDate: "2026-02-01",
            },
            topGenres: [{ slug: "sci-fi", name: "Sci-Fi", watchCount: 5, minutesWatched: 650 }],
            monthlyTimeline: [
              {
                month: "2026-01",
                moviesWatched: 5,
                episodesWatched: 7,
                rewatches: 1,
                minutesWatched: 820,
              },
              {
                month: "2026-02",
                moviesWatched: 5,
                episodesWatched: 11,
                rewatches: 3,
                minutesWatched: 1120,
              },
            ],
            goals: [
              {
                id: "dddddddd-dddd-4ddd-8ddd-111111111111",
                title: "Watch 20 Movies in 2026",
                metric: "movies_watched",
                period: "yearly",
                targetValue: 20,
                currentValue: 10,
                completionPercentage: 50,
                periodYear: 2026,
                periodMonth: null,
                createdAt: "2026-01-01T00:00:00.000Z",
                updatedAt: "2026-01-01T00:00:00.000Z",
              },
            ],
          },
        });
      }
      if (url.pathname === "/api/v1/community/feed") {
        return route.fulfill({
          json: {
            mode: "chronological",
            scope: "discover",
            items: [
              {
                id: "review:eeeeeeee-eeee-4eee-8eee-111111111111",
                kind: "review",
                createdAt: "2026-02-01T12:00:00.000Z",
                rankReason: "Chronological order",
                author: {
                  id: BASE_USER.id,
                  username: BASE_USER.username,
                  displayName: BASE_USER.displayName,
                  avatarUrl: null,
                },
                title: "Inception",
                summary: "Still holds up brilliantly.",
                mediaItem: {
                  id: MOVIE_ID,
                  title: "Inception",
                  mediaType: "movie",
                  posterUrl: null,
                },
                rating: 9,
                targetId: "eeeeeeee-eeee-4eee-8eee-111111111111",
                reactionCount: 2,
                commentCount: 1,
              },
            ],
          },
        });
      }
      if (url.pathname === "/api/v1/community/polls") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/community/privacy") {
        return route.fulfill({
          json: {
            bio: null,
            profileVisibility: "community",
            libraryVisibility: "private",
            activityVisibility: "private",
            reviewsVisibility: "community",
            listsVisibility: "private",
            requireFollowApproval: true,
            autoPublishActivity: false,
          },
        });
      }
      if (url.pathname === "/api/v1/community/members") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/admin/plugins") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/imports/jobs") {
        return route.fulfill({ json: { items: [] } });
      }
      if (
        url.pathname === "/api/v1/plugins/ui-extensions" ||
        url.pathname === "/api/v1/plugins/client-scripts"
      ) {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/i18n/packs") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/notifications/unread-count") {
        return route.fulfill({ json: { unreadCount: 0 } });
      }
      if (url.pathname === "/api/v1/notifications/inbox") {
        return route.fulfill({
          json: { items: [], unreadCount: 0, page: 1, pageSize: 20, hasMore: false },
        });
      }
      return route.fulfill({ status: 404, json: {} });
    });

    await page.goto("/statistics");
    await expect(page.getByRole("heading", { name: /Statistics/i })).toBeVisible();
    await expect(page.getByText("Watch 20 Movies in 2026")).toBeVisible();

    await page.getByRole("link", { name: "Community", exact: true }).click();
    await expect(page).toHaveURL(/\/community$/);
    await expect(page.getByText("Still holds up brilliantly.")).toBeVisible();

    await page.getByRole("link", { name: "Plugins & Import", exact: true }).click();
    await expect(page).toHaveURL(/\/plugins$/);
    await expect(page.getByRole("heading", { name: /Plugins & Import/i })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("manages users, plugins, and moderation in dedicated /admin console and blocks non-admins", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

    const pendingUserId = "99999999-9999-4999-8999-999999999999";
    const reportId = "88888888-8888-4888-8888-888888888888";
    let pendingUser = {
      id: pendingUserId,
      username: "new_member",
      usernameConfirmed: true,
      displayName: "New Member",
      email: "new@example.test",
      avatarUrl: null,
      role: "USER" as const,
      isActive: false,
      approvalStatus: "pending" as "pending" | "approved" | "rejected",
      createdAt: "2026-03-01T00:00:00.000Z",
      updatedAt: "2026-03-01T00:00:00.000Z",
    };
    let reportStatus = "open";
    let currentRole: "ADMIN" | "USER" = "ADMIN";

    await page.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();

      if (url.pathname === "/api/v1/bootstrap/status") {
        return route.fulfill({ json: { status: "INITIALIZED", oidcConfigured: true } });
      }
      if (url.pathname === "/api/v1/auth/providers") {
        return route.fulfill({
          json: {
            oidcEnabled: true,
            publicRegistrationEnabled: false,
            loginPath: "/api/v1/auth/login",
          },
        });
      }
      if (url.pathname === "/api/v1/auth/me") {
        return route.fulfill({
          json: { user: { ...BASE_USER, role: currentRole }, session: SAMPLE_SESSION },
        });
      }
      if (url.pathname === "/api/v1/system") {
        return route.fulfill({
          json: {
            name: "oryven",
            version: "1.0.0-rc.1",
            milestone: "v1.0.0-rc.1",
            apiVersion: "v1",
            pluginSdkVersion: "0.1.0",
            environment: "test",
            publicRegistrationEnabled: false,
            activeMediaTypes: ["movie", "tv_show"],
            plannedMediaTypes: ["anime"],
            modules: [],
          },
        });
      }
      if (url.pathname === "/api/v1/admin/registration") {
        return route.fulfill({ json: { registrationMode: "approval_required" } });
      }
      if (url.pathname === "/api/v1/admin/invites") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/admin/users" && method === "GET") {
        return route.fulfill({
          json: {
            items: [{ ...BASE_USER, approvalStatus: "approved" }, pendingUser],
            pagination: { page: 1, pageSize: 100, totalItems: 2, totalPages: 1 },
          },
        });
      }
      if (url.pathname === `/api/v1/admin/users/${pendingUserId}` && method === "PATCH") {
        pendingUser = { ...pendingUser, approvalStatus: "approved", isActive: true };
        return route.fulfill({ json: pendingUser });
      }
      if (url.pathname === "/api/v1/admin/plugins") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/moderation/reports" && method === "GET") {
        return route.fulfill({
          json: {
            items: [
              {
                id: reportId,
                reporterId: BASE_USER.id,
                targetType: "review",
                targetId: MOVIE_ID,
                category: "spam",
                reason: "Off-topic spam review",
                status: reportStatus,
                resolutionNote: reportStatus === "resolved" ? "Removed spam content" : null,
                createdAt: "2026-03-02T12:00:00.000Z",
              },
            ],
          },
        });
      }
      if (url.pathname === `/api/v1/moderation/reports/${reportId}/resolve` && method === "POST") {
        reportStatus = "resolved";
        return route.fulfill({ json: { actionId: "77777777-7777-4777-8777-777777777777" } });
      }
      if (url.pathname === "/api/v1/moderation/actions") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/moderation/appeals") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/admin/email/settings") {
        return route.fulfill({
          json: {
            enabled: false,
            provider: "disabled",
            fromAddress: null,
            fromName: "Oryven",
            smtpHost: null,
            smtpPort: 587,
            smtpSecure: false,
            smtpUser: null,
            hasSmtpPassword: false,
            relayUrl: null,
            hasRelayApiKey: false,
            lastTestStatus: null,
            lastTestedAt: null,
          },
        });
      }
      if (url.pathname === "/api/v1/admin/notifications/channels") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/i18n/packs") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/notifications/unread-count") {
        return route.fulfill({ json: { unreadCount: 0 } });
      }
      if (url.pathname === "/api/v1/notifications/inbox") {
        return route.fulfill({
          json: { items: [], unreadCount: 0, page: 1, pageSize: 20, hasMore: false },
        });
      }
      return route.fulfill({ status: 404, json: {} });
    });

    await page.goto("/admin/users");
    await expect(page.getByRole("heading", { name: /^Administration$/i })).toBeVisible();
    await expect(page.getByText("@new_member")).toBeVisible();
    await page.getByRole("button", { name: /^Manage$/i }).click();
    await page.getByRole("button", { name: /^Approve$/i }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByText("Pending approval")).toHaveCount(0);

    await page.getByRole("tab", { name: /Moderation/i }).click();
    await expect(page).toHaveURL(/\/admin\/moderation$/);
    await expect(page.getByText("Off-topic spam review")).toBeVisible();
    await page.getByRole("button", { name: /^Review$/i }).click();
    await page.getByLabel(/Internal note/i).fill("Removed spam content");
    await page.getByRole("button", { name: /Apply decision/i }).click();
    await expect(page.getByText(/Moderation decision recorded/i)).toBeVisible();

    // Non-admin user is blocked from /admin
    currentRole = "USER";
    await page.goto("/admin");
    await expect(page.getByText(/Administrator access required/i)).toBeVisible();
    await expect(page.getByRole("link", { name: "Admin Console", exact: true })).toHaveCount(0);

    expect(errors).toEqual([]);
  });

  test("renders full personal /profile showcase and public member profile /u/:username", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

    let followingBob = false;
    const bobId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

    await page.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();

      if (url.pathname === "/api/v1/bootstrap/status") {
        return route.fulfill({ json: { status: "INITIALIZED", oidcConfigured: true } });
      }
      if (url.pathname === "/api/v1/auth/providers") {
        return route.fulfill({
          json: {
            oidcEnabled: true,
            publicRegistrationEnabled: true,
            loginPath: "/api/v1/auth/login",
          },
        });
      }
      if (url.pathname === "/api/v1/auth/me") {
        return route.fulfill({ json: { user: BASE_USER, session: SAMPLE_SESSION } });
      }
      if (url.pathname === "/api/v1/community/privacy") {
        return route.fulfill({
          json: {
            bio: "Sci-fi and cinema enthusiast.",
            profileVisibility: "community",
            libraryVisibility: "private",
            activityVisibility: "private",
            reviewsVisibility: "community",
            listsVisibility: "private",
            requireFollowApproval: true,
            autoPublishActivity: false,
          },
        });
      }
      if (url.pathname === "/api/v1/community/profiles/cinephile") {
        return route.fulfill({
          json: {
            member: {
              id: BASE_USER.id,
              username: BASE_USER.username,
              displayName: BASE_USER.displayName,
              avatarUrl: null,
              bio: "Sci-fi and cinema enthusiast.",
              isFollowing: false,
              followPending: false,
              isFriend: false,
              friendRequestPending: false,
              isMuted: false,
            },
            stats: {
              followersCount: 4,
              followingCount: 3,
              friendsCount: 2,
              reviewsCount: 1,
              libraryCount: 7,
              watchesCount: 7,
            },
            visibleSections: { library: true, activity: true, reviews: true, lists: true },
            featuredLibrary: [
              {
                id: "lib-1",
                mediaItemId: "media-1",
                mediaType: "movie",
                title: "Inception",
                posterUrl: null,
                status: "completed",
                rating: 9.5,
              },
            ],
            recentActivity: [],
            reviews: [],
            collections: [],
          },
        });
      }
      if (url.pathname === "/api/v1/community/profiles/bob_cinema") {
        return route.fulfill({
          json: {
            member: {
              id: bobId,
              username: "bob_cinema",
              displayName: "Bob Cinema",
              avatarUrl: null,
              bio: "Classic noir fan.",
              isFollowing: followingBob,
              followPending: false,
              isFriend: false,
              friendRequestPending: false,
              isMuted: false,
            },
            stats: {
              followersCount: followingBob ? 6 : 5,
              followingCount: 2,
              friendsCount: 1,
              reviewsCount: 3,
            },
            visibleSections: { library: false, activity: false, reviews: true, lists: false },
          },
        });
      }
      if (url.pathname === "/api/v1/community/profiles/hidden_user") {
        return route.fulfill({
          status: 404,
          json: { error: { code: "NOT_FOUND", message: "Profile not found" } },
        });
      }
      if (url.pathname === `/api/v1/community/users/${bobId}/follow` && method === "POST") {
        followingBob = true;
        return route.fulfill({ status: 204 });
      }
      if (url.pathname === "/api/v1/statistics") {
        return route.fulfill({
          json: {
            year: null,
            watchTime: {
              totalMinutes: 420,
              movieMinutes: 300,
              tvMinutes: 120,
              missingRuntimeEvents: 0,
            },
            counts: {
              totalWatches: 7,
              movieWatches: 4,
              episodeWatches: 3,
              rewatches: 1,
              uniqueMoviesWatched: 3,
              uniqueShowsWatched: 1,
              completedSeasons: 0,
              libraryMovies: 5,
              libraryTvShows: 2,
              watchlistCount: 1,
              averageRating: 8.5,
            },
            streaks: {
              currentStreakDays: 3,
              longestStreakDays: 10,
              activeDays: 15,
              lastWatchDate: "2026-03-01",
            },
            topGenres: [],
            monthlyTimeline: [],
            goals: [],
          },
        });
      }
      if (url.pathname === "/api/v1/library") {
        return route.fulfill({
          json: {
            items: [
              {
                id: LIBRARY_ID,
                userId: BASE_USER.id,
                mediaItemId: MOVIE_ID,
                status: "completed",
                inWatchlist: false,
                rating: 9,
                notes: null,
                createdAt: "2026-01-01T00:00:00.000Z",
                updatedAt: "2026-01-01T00:00:00.000Z",
                mediaItem: {
                  id: MOVIE_ID,
                  mediaType: "movie",
                  title: "Inception",
                  originalTitle: "Inception",
                  overview: "Dreams within dreams.",
                  releaseDate: "2010-07-16",
                  posterUrl: null,
                  backdropUrl: null,
                  runtimeMinutes: 148,
                },
              },
            ],
            pagination: { page: 1, pageSize: 8, totalItems: 1, totalPages: 1 },
          },
        });
      }
      if (url.pathname === "/api/v1/watches") {
        return route.fulfill({
          json: { items: [], pagination: { page: 1, pageSize: 8, totalItems: 0, totalPages: 0 } },
        });
      }
      if (url.pathname === "/api/v1/collections") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/community/reviews") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/i18n/packs") {
        return route.fulfill({ json: { items: [] } });
      }
      if (url.pathname === "/api/v1/notifications/unread-count") {
        return route.fulfill({ json: { unreadCount: 0 } });
      }
      if (url.pathname === "/api/v1/notifications/inbox") {
        return route.fulfill({
          json: { items: [], unreadCount: 0, page: 1, pageSize: 20, hasMore: false },
        });
      }
      return route.fulfill({ status: 404, json: {} });
    });

    await page.goto("/profile");
    await expect(page).toHaveURL(/\/u\/cinephile$/);
    await expect(page.getByRole("heading", { name: "Ada Cinephile" })).toBeVisible();
    await expect(page.getByText("Sci-fi and cinema enthusiast.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Edit profile" })).toBeVisible();
    await expect(page.getByText("Inception")).toBeVisible();

    await page.goto("/u/bob_cinema");
    await expect(page.getByRole("heading", { name: "Bob Cinema" })).toBeVisible();
    await expect(page.getByText("Classic noir fan.")).toBeVisible();
    await page.getByRole("button", { name: /^Follow$/i }).click();
    await expect(page.getByRole("button", { name: /^Following$/i })).toBeVisible();

    await page.goto("/u/hidden_user");
    await expect(page.getByText(/Profile unavailable/i)).toBeVisible();

    expect(errors).toEqual([]);
  });
});
