import { describe, expect, it } from "vitest";
import { TmdbProviderAdapter } from "../tmdb.ts";

describe("TmdbProviderAdapter person & multi search (#56)", () => {
  it("extracts known_for credits from person entries in searchMulti", async () => {
    const adapter = new TmdbProviderAdapter({
      apiKey: "test-key",
      fetch: async () =>
        new Response(
          JSON.stringify({
            page: 1,
            total_pages: 1,
            total_results: 2,
            results: [
              {
                id: 138,
                media_type: "person",
                name: "Quentin Tarantino",
                known_for: [
                  {
                    id: 680,
                    media_type: "movie",
                    title: "Pulp Fiction",
                    release_date: "1994-09-10",
                    vote_average: 8.5,
                  },
                ],
              },
              {
                id: 680,
                media_type: "movie",
                title: "Pulp Fiction",
                release_date: "1994-09-10",
                vote_average: 8.5,
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    });

    const result = await adapter.searchMulti({ query: "tarantino", page: 1 });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.title).toBe("Pulp Fiction");
    expect(result.items[0]?.tmdbId).toBe("680");
  });

  it("returns paginated filmography for directors and actors via searchPersonCredits", async () => {
    const credits = Array.from({ length: 25 }, (_, i) => ({
      id: 1000 + i,
      media_type: "movie",
      title: `Tarantino Film ${i + 1}`,
      release_date: `200${i % 10}-01-01`,
      popularity: 100 - i,
      vote_count: 1000,
      vote_average: 8.0,
      job: "Director",
      department: "Directing",
    }));

    const adapter = new TmdbProviderAdapter({
      apiKey: "test-key",
      fetch: async (input) => {
        const url = String(input);
        if (url.includes("/search/person")) {
          return new Response(
            JSON.stringify({
              page: 1,
              total_pages: 1,
              total_results: 1,
              results: [{ id: 138, name: "Quentin Tarantino", popularity: 80 }],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (url.includes("/person/138/combined_credits")) {
          return new Response(JSON.stringify({ cast: [], crew: credits }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response("Not Found", { status: 404 });
      },
    });

    const page1 = await adapter.searchPersonCredits({ query: "tarantino", type: "all", page: 1 });
    expect(page1.items).toHaveLength(20);
    expect(page1.totalResults).toBe(25);
    expect(page1.totalPages).toBe(2);

    const page2 = await adapter.searchPersonCredits({ query: "tarantino", type: "all", page: 2 });
    expect(page2.items).toHaveLength(5);
    expect(page2.page).toBe(2);
  });
});
