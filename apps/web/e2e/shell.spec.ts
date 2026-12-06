import { expect, test } from "@playwright/test";

const BASE_USER = {
  id: "11111111-1111-4111-8111-111111111111",
  username: "cinephile",
  usernameConfirmed: true,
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
        };
        return route.fulfill({ json: currentUser });
      }
      if (url.pathname === "/api/v1/library" || url.pathname === "/api/v1/activity") {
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
      return route.fulfill({ status: 404, json: {} });
    });

    await page.goto("/");
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByRole("heading", { name: /Pick your username/i })).toBeVisible();

    await page.getByLabel(/Choose your username/i).fill("taken_name");
    await expect(page.getByText(/already taken/i)).toBeVisible();

    await page.getByLabel(/Choose your username/i).fill("cinema_ada");
    await expect(page.getByText(/@cinema_ada is available/i)).toBeVisible();

    await page.getByRole("button", { name: /Continue to Oryven/i }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("@cinema_ada")).toBeVisible();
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
            telemetryEnabled: true,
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
      if (url.pathname === "/api/v1/activity" && method === "GET") {
        return route.fulfill({
          json: {
            items: activities,
            pagination: { page: 1, pageSize: 20, totalItems: activities.length, totalPages: 1 },
          },
        });
      }
      if (url.pathname === "/api/v1/activity" && method === "POST") {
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

    await page.getByLabel(/Personal rating/i).fill("9");
    await page.getByLabel(/Private notes/i).fill("Must watch in IMAX");
    await page.getByRole("button", { name: /Add to library/i }).click();
    await expect(page).toHaveURL(new RegExp(`/movies/${MOVIE_ID}$`));
    await expect(page.getByText("Saved to your personal library.").first()).toBeVisible();

    // Log Watch via Dialog
    await page
      .getByRole("button", { name: /^Log watch$/i })
      .first()
      .click();
    await page.getByLabel(/Watch notes/i).fill("First screening");
    await page.getByRole("button", { name: /Save watch/i }).click();
    await expect(page.getByText("1 watch")).toBeVisible();

    // Log Rewatch via Dialog
    await page
      .getByRole("button", { name: /^Log rewatch$/i })
      .first()
      .click();
    await page.getByLabel(/Watch notes/i).fill("Rewatch at home");
    await page.getByRole("button", { name: /Save rewatch/i }).click();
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

    // 6. Settings -> Username change -> Sessions -> Admin Instance Diagnostics
    await page.getByRole("link", { name: "Settings", exact: true }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await page.getByLabel(/^Username$/i).fill("ada_updated");
    await expect(page.getByText(/@ada_updated is available/i)).toBeVisible();
    await page.getByRole("button", { name: /Save profile/i }).click();
    await expect(page.getByText("@ada_updated").first()).toBeVisible();

    await page.getByRole("tab", { name: /Security & Sessions/i }).click();
    await expect(page.getByText("Chromium Playwright")).toBeVisible();

    await page.getByRole("tab", { name: /Instance & System/i }).click();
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
      if (url.pathname === "/api/v1/library" || url.pathname === "/api/v1/activity") {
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
      return route.fulfill({ status: 404, json: {} });
    });

    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Ada Cinephile" })).toBeVisible();

    // Verify no horizontal overflow
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(hasOverflow).toBe(false);

    // Open mobile drawer and navigate to Discover
    await page.getByRole("button", { name: /Open navigation menu/i }).click();
    await page.getByRole("link", { name: "Discover", exact: true }).click();
    await expect(page).toHaveURL(/\/discover$/);
  });
});
