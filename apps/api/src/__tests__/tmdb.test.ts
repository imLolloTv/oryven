import { HTTPException } from "hono/http-exception";
import { describe, expect, it } from "vitest";
import { TmdbProviderAdapter } from "../modules/movies/tmdb.ts";

describe("TmdbProviderAdapter", () => {
  it("reports unconfigured and throws HTTP 503 when TMDB_API_KEY is missing", async () => {
    const adapter = new TmdbProviderAdapter({ apiKey: undefined });
    expect(adapter.isConfigured).toBe(false);

    await expect(adapter.searchMovies({ query: "Inception" })).rejects.toMatchObject({
      status: 503,
    });
    await expect(adapter.getMovieDetails("27205")).rejects.toMatchObject({
      status: 503,
    });
  });

  it("authenticates with v3 api_key query param for short keys and maps search results", async () => {
    let capturedUrl = "";
    const adapter = new TmdbProviderAdapter({
      apiKey: "v3_short_key",
      apiBaseUrl: "https://tmdb.example.test/3",
      imageBaseUrl: "https://images.example.test/t/p",
      fetch: async (input) => {
        capturedUrl = String(input);
        return new Response(
          JSON.stringify({
            page: 2,
            total_pages: 5,
            total_results: 42,
            results: [
              {
                id: 27205,
                title: "Inception",
                original_title: "Inception",
                overview: "A thief steals corporate secrets.",
                release_date: "2010-07-16",
                poster_path: "/edv5CZvWj09upOsy2Y6IwDhK8bt.jpg",
                backdrop_path: "/s3TBrRGB1iav7gFOCNx3H31MoES.jpg",
                vote_average: 8.36,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    });

    const page = await adapter.searchMovies({ query: "Inception", page: 2, year: 2010 });
    expect(capturedUrl).toContain("api_key=v3_short_key");
    expect(capturedUrl).toContain("query=Inception");
    expect(capturedUrl).toContain("page=2");
    expect(capturedUrl).toContain("year=2010");
    expect(page.page).toBe(2);
    expect(page.totalPages).toBe(5);
    expect(page.totalResults).toBe(42);
    expect(page.items[0]).toEqual({
      tmdbId: "27205",
      title: "Inception",
      originalTitle: "Inception",
      overview: "A thief steals corporate secrets.",
      releaseDate: "2010-07-16",
      posterUrl: "https://images.example.test/t/p/w500/edv5CZvWj09upOsy2Y6IwDhK8bt.jpg",
      backdropUrl: "https://images.example.test/t/p/w1280/s3TBrRGB1iav7gFOCNx3H31MoES.jpg",
      voteAverage: 8.4,
    });
  });

  it("uses Bearer authorization for v4 JWT read access tokens and maps genres, directors, and top 15 cast", async () => {
    let authHeader = "";
    const adapter = new TmdbProviderAdapter({
      apiKey: `eyJ.${"a".repeat(80)}.sig`,
      apiBaseUrl: "https://tmdb.example.test/3",
      imageBaseUrl: "https://images.example.test/t/p",
      fetch: async (_input, init) => {
        const headers = new Headers(init?.headers);
        authHeader = headers.get("Authorization") ?? "";
        return new Response(
          JSON.stringify({
            id: 27205,
            imdb_id: "tt1375666",
            title: "Inception",
            original_title: "Inception",
            overview: "Mind-bending heist.",
            release_date: "2010-07-16",
            runtime: 148,
            tagline: "Your mind is the scene of the crime.",
            status: "Released",
            poster_path: "/poster.jpg",
            backdrop_path: "/backdrop.jpg",
            genres: [
              { id: 28, name: "Action" },
              { id: 878, name: "Science Fiction" },
            ],
            credits: {
              crew: [
                { id: 525, name: "Christopher Nolan", job: "Director", profile_path: "/nolan.jpg" },
                { id: 999, name: "Emma Thomas", job: "Producer", profile_path: null },
              ],
              cast: Array.from({ length: 20 }, (_, i) => ({
                id: 1000 + i,
                name: `Actor ${i + 1}`,
                character: `Role ${i + 1}`,
                order: i,
                profile_path: i === 0 ? "/lead.jpg" : null,
              })),
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    });

    const details = await adapter.getMovieDetails("27205");
    expect(authHeader).toMatch(/^Bearer eyJ\./);
    expect(details).not.toBeNull();
    expect(details?.imdbId).toBe("tt1375666");
    expect(details?.runtimeMinutes).toBe(148);
    expect(details?.genres).toEqual([
      { slug: "action", name: "Action" },
      { slug: "science-fiction", name: "Science Fiction" },
    ]);
    expect(details?.directors).toHaveLength(1);
    expect(details?.directors[0]?.name).toBe("Christopher Nolan");
    expect(details?.directors[0]?.externalId).toBe("525");
    expect(details?.cast).toHaveLength(15);
    expect(details?.cast[0]?.characterName).toBe("Role 1");
  });

  it("returns null on TMDB 404 and propagates 429 / 503 appropriately", async () => {
    const adapter404 = new TmdbProviderAdapter({
      apiKey: "key",
      fetch: async () => new Response(null, { status: 404 }),
    });
    expect(await adapter404.getMovieDetails("999999")).toBeNull();

    const adapter429 = new TmdbProviderAdapter({
      apiKey: "key",
      fetch: async () => new Response(null, { status: 429 }),
    });
    await expect(adapter429.searchMovies({ query: "Dune" })).rejects.toSatisfy(
      (err: unknown) => err instanceof HTTPException && err.status === 429,
    );

    const adapter500 = new TmdbProviderAdapter({
      apiKey: "key",
      fetch: async () => new Response(null, { status: 500 }),
    });
    await expect(adapter500.searchMovies({ query: "Dune" })).rejects.toSatisfy(
      (err: unknown) => err instanceof HTTPException && err.status === 503,
    );

    const adapterTimeout = new TmdbProviderAdapter({
      apiKey: "key",
      fetch: async () => {
        const err = new Error("Aborted");
        err.name = "TimeoutError";
        throw err;
      },
    });
    await expect(adapterTimeout.searchMovies({ query: "Dune" })).rejects.toSatisfy(
      (err: unknown) => err instanceof HTTPException && err.status === 503,
    );
  });

  it("searches TV shows, filters multi-search to movies & TV, and maps TV show details", async () => {
    const requestedPaths: string[] = [];
    const adapter = new TmdbProviderAdapter({
      apiKey: "v3_short_key",
      apiBaseUrl: "https://tmdb.example.test/3",
      imageBaseUrl: "https://images.example.test/t/p",
      fetch: async (input) => {
        const url = new URL(String(input));
        requestedPaths.push(url.pathname);

        if (url.pathname.endsWith("/search/tv")) {
          return new Response(
            JSON.stringify({
              page: 1,
              total_pages: 1,
              total_results: 1,
              results: [
                {
                  id: 95396,
                  name: "Severance",
                  original_name: "Severance",
                  overview: "Mark leads a team of office workers.",
                  first_air_date: "2022-02-18",
                  poster_path: "/sev.jpg",
                  backdrop_path: "/sev-bg.jpg",
                  vote_average: 8.42,
                },
              ],
            }),
            { status: 200 },
          );
        }

        if (url.pathname.endsWith("/search/multi")) {
          return new Response(
            JSON.stringify({
              page: 1,
              total_pages: 1,
              total_results: 3,
              results: [
                { id: 27205, media_type: "movie", title: "Inception", release_date: "2010-07-16" },
                { id: 95396, media_type: "tv", name: "Severance", first_air_date: "2022-02-18" },
                { id: 525, media_type: "person", name: "Christopher Nolan" },
              ],
            }),
            { status: 200 },
          );
        }

        if (url.pathname.endsWith("/tv/95396")) {
          return new Response(
            JSON.stringify({
              id: 95396,
              name: "Severance",
              original_name: "Severance",
              overview: "Work-life balance taken literally.",
              first_air_date: "2022-02-18",
              last_air_date: "2025-03-21",
              number_of_seasons: 2,
              number_of_episodes: 19,
              episode_run_time: [52],
              tagline: "There's more to work than life.",
              status: "Returning Series",
              poster_path: "/sev.jpg",
              backdrop_path: "/sev-bg.jpg",
              vote_average: 8.4,
              networks: [{ id: 2552, name: "Apple TV+" }],
              created_by: [{ id: 1, name: "Dan Erickson", profile_path: null }],
              genres: [{ id: 18, name: "Drama" }],
              credits: {
                cast: [{ id: 10, name: "Adam Scott", character: "Mark Scout", order: 0 }],
              },
            }),
            { status: 200 },
          );
        }

        return new Response(null, { status: 404 });
      },
    });

    const tvSearch = await adapter.searchTvShows({ query: "Severance", year: 2022 });
    expect(tvSearch.items).toHaveLength(1);
    expect(tvSearch.items[0]?.mediaType).toBe("tv_show");
    expect(tvSearch.items[0]?.title).toBe("Severance");

    const multi = await adapter.searchMulti({ query: "test" });
    expect(multi.items).toHaveLength(2);
    expect(multi.items.map((i) => i.mediaType)).toEqual(["movie", "tv_show"]);

    const tvDetails = await adapter.getTvShowDetails("95396");
    expect(tvDetails?.numberOfSeasons).toBe(2);
    expect(tvDetails?.numberOfEpisodes).toBe(19);
    expect(tvDetails?.episodeRunTimeMinutes).toBe(52);
    expect(tvDetails?.networks).toEqual(["Apple TV+"]);
    expect(tvDetails?.creators[0]?.name).toBe("Dan Erickson");
    expect(tvDetails?.cast[0]?.name).toBe("Adam Scott");
    expect(requestedPaths).toContain("/3/search/tv");
    expect(requestedPaths).toContain("/3/search/multi");
    expect(requestedPaths).toContain("/3/tv/95396");
  });
});
