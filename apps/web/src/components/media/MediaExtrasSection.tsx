import type { MediaExtrasResponse } from "@oryven/shared";
import { Card, CardContent, CardHeader, CardTitle, Dialog, Skeleton } from "@oryven/ui";
import { Image as ImageIcon, Sparkles, Star } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/I18nContext.tsx";
import { apiClient } from "../../lib/api.ts";
import { formatReleaseYear } from "../../lib/media.ts";
import { MediaPoster } from "./MediaPoster.tsx";

export interface MediaExtrasSectionProps {
  mediaType: "movie" | "tv_show";
  tmdbId: string | null | undefined;
}

export function MediaExtrasSection({ mediaType, tmdbId }: MediaExtrasSectionProps) {
  const { t } = useI18n();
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
        <Skeleton className="h-44 w-full rounded-xl" />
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
              <Sparkles className="h-4 w-4 text-ink" />
              {t("detail.moreLikeThis")}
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
                    className="group block overflow-hidden rounded-xl border border-ink/[0.08] bg-canvas-subtle transition-colors hover:border-ink/45"
                  >
                    <div className="transition-transform duration-200 group-hover:scale-[1.02]">
                      <MediaPoster
                        src={rec.posterUrl}
                        alt={rec.title}
                        mediaType={rec.mediaType}
                        className="rounded-none"
                      />
                    </div>
                    <div className="space-y-0.5 p-2.5">
                      <div className="truncate text-xs font-medium text-ink">{rec.title}</div>
                      <div className="flex items-center justify-between text-[11px] text-ink-secondary tabular-nums">
                        <span>{formatReleaseYear(rec.releaseDate) ?? "—"}</span>
                        {rec.voteAverage !== null && rec.voteAverage > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-state-amber">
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
              <ImageIcon className="h-4 w-4 text-state-emerald" />
              {t("detail.imageGallery")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {extras.backdrops.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-ink-secondary">
                  {t("detail.backdrops")}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {extras.backdrops.slice(0, 6).map((img, idx) => (
                    <button
                      key={img.url}
                      type="button"
                      onClick={() => setPreviewUrl(img.url)}
                      className="group aspect-video cursor-pointer overflow-hidden rounded-xl border border-ink/[0.08] bg-canvas-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <img
                        src={img.url}
                        alt={t("detail.backdropAlt", { index: idx + 1 })}
                        width={640}
                        height={360}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {extras.posters.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-ink-secondary">{t("detail.posters")}</div>
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                  {extras.posters.slice(0, 6).map((img, idx) => (
                    <button
                      key={img.url}
                      type="button"
                      onClick={() => setPreviewUrl(img.url)}
                      className="group aspect-[2/3] cursor-pointer overflow-hidden rounded-xl border border-ink/[0.08] bg-canvas-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <img
                        src={img.url}
                        alt={t("detail.posterAlt", { index: idx + 1 })}
                        width={300}
                        height={450}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog
        open={Boolean(previewUrl)}
        onClose={() => setPreviewUrl(null)}
        title={t("detail.imagePreview")}
        className="max-w-[94vw] sm:max-w-5xl lg:max-w-6xl"
      >
        {previewUrl && (
          <div className="flex items-center justify-center">
            <img
              src={previewUrl.replace(
                /^(https:\/\/image\.tmdb\.org\/t\/p\/)(?:w\d+)(\/)/,
                "$1original$2",
              )}
              alt={t("detail.fullPreviewAlt")}
              className="max-h-[82dvh] w-auto max-w-full rounded-xl object-contain"
            />
          </div>
        )}
      </Dialog>
    </div>
  );
}
