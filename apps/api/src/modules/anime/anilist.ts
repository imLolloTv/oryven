export interface MetadataProviderAdapter<TSummary = unknown, TDetail = unknown> {
  readonly providerId: string;
  readonly supportedMediaTypes: readonly string[];
  search(params: { query: string; page?: number; year?: number }): Promise<{
    items: TSummary[];
    page: number;
    hasNextPage: boolean;
    totalItems: number;
  }>;
  getTrending(params: { page?: number }): Promise<{
    items: TSummary[];
    page: number;
    hasNextPage: boolean;
    totalItems: number;
  }>;
  getDetails(externalId: string): Promise<TDetail>;
}

export interface AniListAnimeSummary {
  anilistId: string;
  title: string;
  originalTitle: string | null;
  overview: string | null;
  releaseDate: string | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  episodes: number | null;
  durationMinutes: number | null;
  season: string | null;
  seasonYear: number | null;
  status: string | null;
  averageScore: number | null;
  genres: string[];
}

interface RawAniListMedia {
  id: number;
  title?: { english?: string | null; romaji?: string | null; native?: string | null } | null;
  description?: string | null;
  startDate?: { year?: number | null; month?: number | null; day?: number | null } | null;
  coverImage?: { extraLarge?: string | null; large?: string | null } | null;
  bannerImage?: string | null;
  episodes?: number | null;
  duration?: number | null;
  season?: string | null;
  seasonYear?: number | null;
  status?: string | null;
  averageScore?: number | null;
  genres?: string[] | null;
}

const ANILIST_ENDPOINT = "https://graphql.anilist.co";

function stripHtmlTags(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

function formatAniListDate(
  date?: { year?: number | null; month?: number | null; day?: number | null } | null,
): string | null {
  if (!date?.year) return null;
  const y = String(date.year).padStart(4, "0");
  const m = String(date.month ?? 1).padStart(2, "0");
  const d = String(date.day ?? 1).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function mapAniListMedia(raw: RawAniListMedia): AniListAnimeSummary {
  const title = raw.title?.english?.trim() || raw.title?.romaji?.trim() || `AniList #${raw.id}`;
  const originalTitle = raw.title?.native?.trim() || raw.title?.romaji?.trim() || null;
  return {
    anilistId: String(raw.id),
    title,
    originalTitle: originalTitle !== title ? originalTitle : null,
    overview: stripHtmlTags(raw.description),
    releaseDate: formatAniListDate(raw.startDate),
    posterUrl: raw.coverImage?.extraLarge ?? raw.coverImage?.large ?? null,
    backdropUrl: raw.bannerImage ?? null,
    episodes: typeof raw.episodes === "number" && raw.episodes > 0 ? raw.episodes : null,
    durationMinutes: typeof raw.duration === "number" && raw.duration > 0 ? raw.duration : null,
    season: raw.season ?? null,
    seasonYear: raw.seasonYear ?? null,
    status: raw.status ?? null,
    averageScore:
      typeof raw.averageScore === "number" ? Math.round((raw.averageScore / 10) * 10) / 10 : null,
    genres: Array.isArray(raw.genres) ? raw.genres.filter((g): g is string => Boolean(g)) : [],
  };
}

const ANIME_FIELDS = `
  id
  title { english romaji native }
  description(asHtml: false)
  startDate { year month day }
  coverImage { extraLarge large }
  bannerImage
  episodes
  duration
  season
  seasonYear
  status
  averageScore
  genres
`;

export class AniListProviderAdapter
  implements MetadataProviderAdapter<AniListAnimeSummary, AniListAnimeSummary>
{
  readonly providerId = "anilist";
  readonly supportedMediaTypes = ["anime"] as const;

  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  private async queryGraphQL<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    const res = await this.fetchImpl(ANILIST_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(8_000),
    });

    if (!res.ok) {
      throw new Error(`AniList API returned HTTP ${res.status}`);
    }

    const payload = (await res.json()) as { data?: T; errors?: Array<{ message?: string }> };
    if (payload.errors?.length) {
      throw new Error(payload.errors[0]?.message ?? "AniList GraphQL query failed");
    }
    if (!payload.data) {
      throw new Error("AniList returned empty response data");
    }
    return payload.data;
  }

  async search(params: { query: string; page?: number; year?: number }) {
    const page = Math.max(1, params.page ?? 1);
    const gql = `
      query ($search: String, $page: Int, $perPage: Int, $seasonYear: Int) {
        Page(page: $page, perPage: $perPage) {
          pageInfo { currentPage hasNextPage total }
          media(type: ANIME, search: $search, seasonYear: $seasonYear, sort: POPULARITY_DESC) {
            ${ANIME_FIELDS}
          }
        }
      }
    `;
    const data = await this.queryGraphQL<{
      Page: {
        pageInfo: { currentPage: number; hasNextPage: boolean; total: number };
        media: RawAniListMedia[];
      };
    }>(gql, {
      search: params.query.trim(),
      page,
      perPage: 20,
      ...(params.year ? { seasonYear: params.year } : {}),
    });

    return {
      items: (data.Page.media ?? []).map(mapAniListMedia),
      page: data.Page.pageInfo.currentPage,
      hasNextPage: data.Page.pageInfo.hasNextPage,
      totalItems: data.Page.pageInfo.total ?? 0,
    };
  }

  async getTrending(params: { page?: number }) {
    const page = Math.max(1, params.page ?? 1);
    const gql = `
      query ($page: Int, $perPage: Int) {
        Page(page: $page, perPage: $perPage) {
          pageInfo { currentPage hasNextPage total }
          media(type: ANIME, sort: TRENDING_DESC) {
            ${ANIME_FIELDS}
          }
        }
      }
    `;
    const data = await this.queryGraphQL<{
      Page: {
        pageInfo: { currentPage: number; hasNextPage: boolean; total: number };
        media: RawAniListMedia[];
      };
    }>(gql, { page, perPage: 20 });

    return {
      items: (data.Page.media ?? []).map(mapAniListMedia),
      page: data.Page.pageInfo.currentPage,
      hasNextPage: data.Page.pageInfo.hasNextPage,
      totalItems: data.Page.pageInfo.total ?? 0,
    };
  }

  async getDetails(externalId: string): Promise<AniListAnimeSummary> {
    const numericId = Number.parseInt(externalId.trim(), 10);
    if (!Number.isFinite(numericId) || numericId <= 0) {
      throw new Error(`Invalid AniList ID "${externalId}"`);
    }
    const gql = `
      query ($id: Int!) {
        Media(id: $id, type: ANIME) {
          ${ANIME_FIELDS}
        }
      }
    `;
    const data = await this.queryGraphQL<{ Media: RawAniListMedia | null }>(gql, {
      id: numericId,
    });
    if (!data.Media) {
      throw new Error(`Anime #${numericId} not found on AniList`);
    }
    return mapAniListMedia(data.Media);
  }
}
