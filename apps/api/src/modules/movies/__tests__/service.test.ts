import type { OryvenDatabase } from "@oryven/database";
import { describe, expect, it, vi } from "vitest";
import { MoviesService } from "../service.ts";
import type { TmdbAdapterClient } from "../tmdb.ts";

describe("MoviesService discovery pagination", () => {
  it("fills a grid page from short provider pages and resumes without overlap", async () => {
    const getTrending = vi.fn(async function (
      this: { attribution: string },
      query: { page?: number },
    ) {
      const page = query.page ?? 1;
      const items = Array.from({ length: 13 }, (_, index) => {
        const id = String((page - 1) * 13 + index + 1);
        return {
          tmdbId: id,
          mediaType: "movie" as const,
          title: `${this.attribution} Title ${id}`,
          originalTitle: null,
          overview: null,
          releaseDate: null,
          posterUrl: null,
          backdropUrl: null,
          voteAverage: null,
        };
      });
      return { items, page, totalPages: 2, totalResults: 26 };
    });
    const db = {
      select: () => ({ from: () => ({ where: async () => [] }) }),
    } as unknown as OryvenDatabase;
    const tmdb = { attribution: "TMDB", getTrending } as unknown as TmdbAdapterClient;
    const service = new MoviesService(db, tmdb);

    const firstPage = await service.getTrendingDiscover({ type: "movie", page: 1, pageSize: 21 });
    expect(firstPage.items).toHaveLength(21);
    expect(firstPage.items[0]?.title).toBe("TMDB Title 1");
    expect(firstPage.pagination).toMatchObject({
      page: 1,
      pageSize: 21,
      totalItems: 26,
      totalPages: 2,
    });
    expect(firstPage.nextCursor).toBe("2:8");

    const secondPage = await service.getTrendingDiscover({
      type: "movie",
      page: 2,
      pageSize: 21,
      cursor: firstPage.nextCursor ?? undefined,
    });
    expect(secondPage.items.map((item) => item.tmdbId)).toEqual(["22", "23", "24", "25", "26"]);
    expect(secondPage.nextCursor).toBeNull();
    expect(new Set([...firstPage.items, ...secondPage.items].map((item) => item.tmdbId)).size).toBe(
      26,
    );

    const directSecondPage = await service.getTrendingDiscover({
      type: "movie",
      page: 2,
      pageSize: 21,
    });
    expect(directSecondPage.items.map((item) => item.tmdbId)).toEqual([
      "22",
      "23",
      "24",
      "25",
      "26",
    ]);
  });
});
