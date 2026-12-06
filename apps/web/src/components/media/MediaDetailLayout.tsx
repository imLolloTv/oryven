import type { MovieGenre, MoviePersonCredit } from "@oryven/shared";
import { Avatar, Breadcrumb, type BreadcrumbItem } from "@oryven/ui";
import { Users } from "lucide-react";
import type { ReactNode } from "react";
import { MediaBackdrop } from "./MediaBackdrop.tsx";
import { MediaPoster } from "./MediaPoster.tsx";

export interface MediaDetailHeroProps {
  breadcrumbs: readonly BreadcrumbItem[];
  mediaType: "movie" | "tv_show";
  title: string;
  originalTitle?: string | null;
  tagline?: string | null;
  overview?: string | null;
  posterUrl?: string | null;
  backdropUrl?: string | null;
  metaItems: readonly string[];
  genres: readonly MovieGenre[];
  creditsLine?: { label: string; value: string } | null;
  statusSlot?: ReactNode;
  actionsSlot?: ReactNode;
}

export function MediaDetailHero({
  breadcrumbs,
  mediaType,
  title,
  originalTitle,
  tagline,
  overview,
  posterUrl,
  backdropUrl,
  metaItems,
  genres,
  creditsLine,
  statusSlot,
  actionsSlot,
}: MediaDetailHeroProps) {
  return (
    <section className="relative overflow-hidden rounded-3xl border border-white/[0.07] bg-[#12121a]">
      {/* Cinematic Full-Bleed Backdrop */}
      <MediaBackdrop
        src={backdropUrl}
        alt=""
        className="pointer-events-none absolute inset-0 h-full w-full opacity-55"
      />

      <div className="relative space-y-6 p-5 sm:p-8 lg:p-10">
        <Breadcrumb items={breadcrumbs} />

        <div className="flex flex-col gap-6 sm:flex-row sm:items-end lg:gap-8">
          <div className="w-36 shrink-0 sm:w-44 lg:w-52">
            <MediaPoster
              src={posterUrl}
              alt={title}
              mediaType={mediaType}
              size="large"
              className="shadow-[0_16px_44px_rgba(0,0,0,0.65)] ring-1 ring-white/[0.1]"
            />
          </div>

          <div className="min-w-0 flex-1 space-y-4">
            {statusSlot && <div className="flex flex-wrap items-center gap-2">{statusSlot}</div>}

            <div className="space-y-1.5">
              <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-4xl">
                {title}
              </h1>
              {originalTitle && originalTitle !== title && (
                <p className="text-sm text-[#9c9caa]">{originalTitle}</p>
              )}
              {tagline && <p className="text-sm italic text-[#c4b8f8]/85">“{tagline}”</p>}
            </div>

            {metaItems.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-[#d4d4dc]">
                {metaItems.map((item, idx) => (
                  <span key={item} className="inline-flex items-center gap-2.5">
                    {idx > 0 && <span className="text-[#6b6b7a]">·</span>}
                    <span>{item}</span>
                  </span>
                ))}
              </div>
            )}

            {genres.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {genres.map((genre) => (
                  <span
                    key={genre.slug}
                    className="rounded-lg border border-white/[0.08] bg-[#09090d]/60 px-2.5 py-1 text-xs text-[#d4d4dc] backdrop-blur-sm"
                  >
                    {genre.name}
                  </span>
                ))}
              </div>
            )}

            {overview && (
              <p className="max-w-3xl text-sm leading-relaxed text-[#d4d4dc]/90">{overview}</p>
            )}

            {creditsLine && (
              <p className="text-xs text-[#9c9caa]">
                <span>{creditsLine.label} </span>
                <span className="font-medium text-[#f4f4f6]">{creditsLine.value}</span>
              </p>
            )}

            {actionsSlot && (
              <div className="flex flex-wrap items-center gap-2.5 pt-1">{actionsSlot}</div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export function MediaCastSection({ cast }: { cast: readonly MoviePersonCredit[] }) {
  if (cast.length === 0) return null;

  return (
    <section aria-label="Cast" className="space-y-4">
      <div className="flex items-center gap-2">
        <Users className="h-4 w-4 text-[#9c9caa]" />
        <h2 className="text-lg font-semibold tracking-tight text-[#f4f4f6]">Cast</h2>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        {cast.map((person) => (
          <div
            key={`${person.name}-${person.orderIndex}`}
            className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-[#12121a] p-2.5 transition-colors hover:border-white/[0.12]"
          >
            <Avatar src={person.profileUrl} name={person.name} size="md" />
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-[#f4f4f6]">{person.name}</div>
              {person.characterName && (
                <div className="truncate text-[11px] text-[#9c9caa]">{person.characterName}</div>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
