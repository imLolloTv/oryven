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
      return { items, page, totalPages: 5, totalResults: 65 };
    });
    const db = {
      select: () => ({ from: () => ({ where: async () => [] }) }),
    } as unknown as OryvenDatabase;
    const tmdb = { attribution: "TMDB", getTrending } as unknown as TmdbAdapterClient;
    const service = new MoviesService(db, tmdb);

    const collected: string[] = [];
    let cursor: string | undefined;
    const pageLengths: number[] = [];
    for (let page = 1; page <= 4; page += 1) {
      const response = await service.getTrendingDiscover({
        type: "movie",
        page,
        pageSize: 21,
        cursor,
      });
      if (page === 1) {
        expect(response.items[0]?.title).toBe("TMDB Title 1");
        expect(response.nextCursor).toBe("2:8");
        expect(response.pagination).toMatchObject({
          page: 1,
          pageSize: 21,
          totalItems: 65,
          totalPages: 4,
        });
      }
      pageLengths.push(response.items.length);
      collected.push(...response.items.map((item) => item.tmdbId));
      cursor = response.nextCursor ?? undefined;
    }
    expect(pageLengths).toEqual([21, 21, 21, 2]);
    expect(collected).toEqual(Array.from({ length: 65 }, (_, index) => String(index + 1)));
    expect(new Set(collected).size).toBe(65);
    expect(cursor).toBeUndefined();

    const directSecondPage = await service.getTrendingDiscover({
      type: "movie",
      page: 2,
      pageSize: 21,
    });
    expect(directSecondPage.items.map((item) => item.tmdbId)).toEqual(
      Array.from({ length: 21 }, (_, index) => String(index + 22)),
    );
  });
});
