import { OryvenApiError } from "@oryven/api-client";
import { TMDB_ATTRIBUTION_TEXT, type TmdbTvShowPreview } from "@oryven/shared";
import { Badge, Button, Card, CardContent, Skeleton } from "@oryven/ui";
import { ArrowLeft, Info, Star, Tv } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { MediaCastSection, MediaDetailHero } from "../components/media/MediaDetailLayout.tsx";
import { useAuth } from "../contexts/AuthContext.tsx";
import { apiClient } from "../lib/api.ts";
import { formatReleaseYear } from "../lib/media.ts";

export function TvShowDetailPage() {
  const { tmdbId } = useParams<{ tmdbId?: string }>();
  const { markSessionExpired } = useAuth();

  const [show, setShow] = useState<TmdbTvShowPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadShow = useCallback(async () => {
    if (!tmdbId) {
      setError("Missing TV show identifier.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.getTmdbTvShowPreview(tmdbId);
      setShow(data);
    } catch (err) {
      if (err instanceof OryvenApiError && err.status === 401) {
        markSessionExpired();
        return;
      }
      setError(err instanceof OryvenApiError ? err.message : "Failed to load TV show details.");
    } finally {
      setLoading(false);
    }
  }, [tmdbId, markSessionExpired]);

  useEffect(() => {
    void loadShow();
  }, [loadShow]);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-80 w-full rounded-3xl" />
        <Skeleton className="h-28 w-full rounded-2xl" />
      </div>
    );
  }

  if (!show) {
    return (
      <div className="space-y-4">
        <Link
          to="/discover"
          className="inline-flex items-center gap-2 text-xs font-medium text-[#9c9caa] hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Discover
        </Link>
        <Card className="border-[#d96b6b]/30 bg-[#d96b6b]/10">
          <CardContent className="space-y-3 pt-5">
            <h1 className="text-base font-semibold text-[#f7d4d4]">Unable to load TV show</h1>
            <p className="text-sm text-[#f7d4d4]/80">{error ?? "TV show could not be found."}</p>
            <Button variant="secondary" size="sm" onClick={() => void loadShow()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const firstYear = formatReleaseYear(show.firstAirDate);
  const lastYear = formatReleaseYear(show.lastAirDate);
  const yearRange =
    firstYear && lastYear && lastYear !== firstYear ? `${firstYear}–${lastYear}` : firstYear;

  const metaItems: string[] = [];
  if (yearRange) metaItems.push(yearRange);
  if (show.numberOfSeasons !== null) {
    metaItems.push(`${show.numberOfSeasons} ${show.numberOfSeasons === 1 ? "Season" : "Seasons"}`);
  }
  if (show.numberOfEpisodes !== null) {
    metaItems.push(
      `${show.numberOfEpisodes} ${show.numberOfEpisodes === 1 ? "Episode" : "Episodes"}`,
    );
  }
  if (show.episodeRunTimeMinutes) {
    metaItems.push(`~${show.episodeRunTimeMinutes}m / ep`);
  }
  if (show.status) {
    metaItems.push(show.status);
  }

  return (
    <div className="space-y-8">
      <MediaDetailHero
        breadcrumbs={[
          {
            label: "Discover",
            renderLink: (label) => (
              <Link to="/discover?type=tv_show" className="text-[#9c9caa] hover:text-white">
                {label}
              </Link>
            ),
          },
          { label: show.title },
        ]}
        mediaType="tv_show"
        title={show.title}
        originalTitle={show.originalTitle}
        tagline={show.tagline}
        overview={show.overview}
        posterUrl={show.posterUrl}
        backdropUrl={show.backdropUrl}
        metaItems={metaItems}
        genres={show.genres}
        creditsLine={
          show.creators.length > 0
            ? { label: "Created by", value: show.creators.map((c) => c.name).join(", ") }
            : null
        }
        statusSlot={
          <>
            <Badge variant="info">
              <Tv className="h-3 w-3" />
              TV Series
            </Badge>
            {show.voteAverage !== null && (
              <Badge variant="neutral">
                <Star className="h-3 w-3 fill-[#d9a441] text-[#d9a441]" />
                {show.voteAverage.toFixed(1)} TMDB
              </Badge>
            )}
            {show.networks.slice(0, 2).map((network) => (
              <Badge key={network} variant="neutral">
                {network}
              </Badge>
            ))}
          </>
        }
      />

      {/* Transparent notice about TV tracking scope */}
      <div className="flex items-start gap-3 rounded-2xl border border-[#6b9bd2]/25 bg-[#6b9bd2]/8 p-4 text-sm text-[#d4e3f5]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#a5c6eb]" />
        <div className="space-y-1">
          <p className="font-medium text-[#f4f4f6]">
            TV show tracking is coming in a future milestone
          </p>
          <p className="text-xs leading-relaxed text-[#9c9caa]">
            You can search and explore TV series details from TMDB today. Personal library tracking
            and season/episode progress are kept distinct from films and will be added when full TV
            tracking ships.
          </p>
        </div>
      </div>

      <MediaCastSection cast={show.cast} />

      <footer className="border-t border-white/[0.06] pt-4 text-xs text-[#6b6b7a]">
        {show.attribution ?? TMDB_ATTRIBUTION_TEXT}
      </footer>
    </div>
  );
}
