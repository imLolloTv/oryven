import type { MediaExtrasResponse } from "@oryven/shared";
import { Card, CardContent, CardHeader, CardTitle, Dialog, Skeleton } from "@oryven/ui";
import { Image as ImageIcon, Sparkles, Star } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiClient } from "../../lib/api.ts";
import { formatReleaseYear } from "../../lib/media.ts";

export interface MediaExtrasSectionProps {
  mediaType: "movie" | "tv_show";
  tmdbId: string | null | undefined;
}

export function MediaExtrasSection({ mediaType, tmdbId }: MediaExtrasSectionProps) {
  const [extras, setExtras] = useState<MediaExtrasResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!tmdbId || !/^\d+$/.test(tmdbId)) return;
    let cancelled = false;
    setLoading(true);
    void apiClient
      .getMediaExtras(mediaType, tmdbId)
      .then((res) => {
        if (!cancelled) setExtras(res);
      })
      .catch(() => {
        if (!cancelled) setExtras(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mediaType, tmdbId]);

  if (!tmdbId) return null;
  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-44 w-full rounded-2xl" />
      </div>
    );
  }
  if (!extras) return null;

  const hasRecs = extras.recommendations.length > 0;
  const hasGallery = extras.backdrops.length > 0 || extras.posters.length > 0;
  if (!hasRecs && !hasGallery) return null;

  return (
    <div className="space-y-6">
      {hasRecs && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-[#c4b8f8]" />
              More like this
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {extras.recommendations.map((rec) => {
                const href =
                  rec.mediaType === "tv_show"
                    ? `/tv/tmdb/${rec.tmdbId}`
                    : `/movies/tmdb/${rec.tmdbId}`;
                return (
                  <Link
                    key={`${rec.mediaType}-${rec.tmdbId}`}
                    to={href}
                    className="group block overflow-hidden rounded-xl border border-white/[0.06] bg-[#0c0c12] transition-colors hover:border-[#8c7ae6]/40"
                  >
                    <div className="aspect-[2/3] w-full bg-[#151520]">
                      {rec.posterUrl ? (
                        <img
                          src={rec.posterUrl}
                          alt={rec.title}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-[11px] text-[#6b6b7a]">
                          No poster
                        </div>
                      )}
                    </div>
                    <div className="space-y-0.5 p-2.5">
                      <div className="truncate text-xs font-medium text-[#f4f4f6]">{rec.title}</div>
                      <div className="flex items-center justify-between text-[11px] text-[#9c9caa]">
                        <span>{formatReleaseYear(rec.releaseDate) ?? "—"}</span>
                        {rec.voteAverage !== null && (
                          <span className="inline-flex items-center gap-0.5 text-[#d9a441]">
                            <Star className="h-2.5 w-2.5 fill-current" />
                            {rec.voteAverage}
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {hasGallery && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ImageIcon className="h-4 w-4 text-[#8ad8d0]" />
              Image Gallery
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {extras.backdrops.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-[#9c9caa]">Backdrops</div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {extras.backdrops.slice(0, 6).map((img) => (
                    <button
                      key={img.url}
                      type="button"
                      onClick={() => setPreviewUrl(img.url)}
                      className="group aspect-video cursor-pointer overflow-hidden rounded-xl border border-white/[0.06] bg-[#0c0c12]"
                    >
                      <img
                        src={img.url}
                        alt="Backdrop"
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {extras.posters.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-[#9c9caa]">Posters</div>
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                  {extras.posters.slice(0, 6).map((img) => (
                    <button
                      key={img.url}
                      type="button"
                      onClick={() => setPreviewUrl(img.url)}
                      className="group aspect-[2/3] cursor-pointer overflow-hidden rounded-xl border border-white/[0.06] bg-[#0c0c12]"
                    >
                      <img
                        src={img.url}
                        alt="Poster"
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog open={Boolean(previewUrl)} onClose={() => setPreviewUrl(null)} title="Image preview">
        {previewUrl && (
          <img
            src={previewUrl}
            alt="Full preview"
            className="max-h-[75vh] w-full rounded-xl object-contain"
          />
        )}
      </Dialog>
    </div>
  );
}
