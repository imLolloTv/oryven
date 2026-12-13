import { describe, expect, it } from "vitest";
import { AniListProviderAdapter } from "../modules/anime/anilist.ts";

describe("AniList metadata provider adapter (#13)", () => {
  it("maps trending and search results and strips HTML from descriptions", async () => {
    const mockFetch = (async () =>
      new Response(
        JSON.stringify({
          data: {
            Page: {
              pageInfo: { currentPage: 1, hasNextPage: true, total: 42 },
              media: [
                {
                  id: 16498,
                  title: {
                    english: "Attack on Titan",
                    romaji: "Shingeki no Kyojin",
                    native: "進撃の巨人",
                  },
                  description: "Humanity fights back.<br><br><i>Classic anime.</i>",
                  startDate: { year: 2013, month: 4, day: 7 },
                  coverImage: { extraLarge: "https://cdn.anilist.co/cover.jpg" },
                  bannerImage: "https://cdn.anilist.co/banner.jpg",
                  episodes: 25,
                  duration: 24,
                  season: "SPRING",
                  seasonYear: 2013,
                  status: "FINISHED",
                  averageScore: 84,
                  genres: ["Action", "Drama"],
                },
              ],
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as unknown as typeof fetch;

    const adapter = new AniListProviderAdapter(mockFetch);
    const res = await adapter.search({ query: "Attack on Titan", page: 1 });

    expect(res.totalItems).toBe(42);
    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({
      anilistId: "16498",
      title: "Attack on Titan",
      originalTitle: "進撃の巨人",
      overview: "Humanity fights back.\n\nClassic anime.",
      releaseDate: "2013-04-07",
      episodes: 25,
      durationMinutes: 24,
      averageScore: 8.4,
      genres: ["Action", "Drama"],
    });
  });

  it("rejects invalid AniList IDs cleanly", async () => {
    const adapter = new AniListProviderAdapter();
    await expect(adapter.getDetails("not-a-number")).rejects.toThrow(/Invalid AniList ID/i);
  });
});
