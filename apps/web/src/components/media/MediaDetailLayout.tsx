import type { MovieGenre, MoviePersonCredit } from "@oryven/shared";
import { Avatar, Breadcrumb, type BreadcrumbItem } from "@oryven/ui";
import { Users } from "lucide-react";
import type { ReactNode } from "react";
import { useI18n } from "../../i18n/I18nContext.tsx";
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
    <section className="relative -mx-4 -mt-5 overflow-hidden border-b border-ink/[0.08] bg-canvas sm:-mx-6 lg:-mx-10 lg:-mt-7">
      <MediaBackdrop
        src={backdropUrl}
        alt=""
        className="pointer-events-none absolute inset-0 h-full w-full opacity-50"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-canvas to-transparent"
      />

      <div className="relative mx-auto flex min-h-[340px] max-w-[1360px] flex-col justify-between gap-6 px-4 pt-5 pb-8 sm:min-h-[390px] sm:px-6 sm:pt-6 sm:pb-10 lg:px-10 lg:pt-7 lg:pb-12">
        <Breadcrumb items={breadcrumbs} />

        <div className="flex flex-col gap-6 sm:flex-row sm:items-end lg:gap-9">
          <div className="w-36 shrink-0 sm:w-44 lg:w-52">
            <MediaPoster
              src={posterUrl}
              alt={title}
              mediaType={mediaType}
              size="large"
              className="shadow-[0_24px_56px_rgba(0,0,0,0.75)] ring-1 ring-ink/[0.16]"
            />
          </div>

          <div className="min-w-0 flex-1 space-y-4">
            {statusSlot && <div className="flex flex-wrap items-center gap-2">{statusSlot}</div>}

            <div className="space-y-1.5">
              <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-4xl lg:text-[2.6rem] lg:leading-[1.12]">
                {title}
              </h1>
              {originalTitle && originalTitle !== title && (
                <p className="text-sm text-ink-secondary">{originalTitle}</p>
              )}
              {tagline && <p className="text-sm italic text-ink/90">“{tagline}”</p>}
            </div>

            {metaItems.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-ink-subtle tabular-nums">
                {metaItems.map((item, idx) => (
                  <span key={item} className="inline-flex items-center gap-2.5">
                    {idx > 0 && <span className="text-ink-muted">·</span>}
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
                    className="rounded-md border border-ink/[0.12] bg-canvas/60 px-2.5 py-1 text-xs text-ink-subtle backdrop-blur-sm"
                  >
                    {genre.name}
                  </span>
                ))}
              </div>
            )}

            {overview && (
              <p className="max-w-3xl text-sm leading-relaxed text-ink-subtle">{overview}</p>
            )}

            {creditsLine && (
              <p className="text-xs text-ink-secondary">
                <span>{creditsLine.label} </span>
                <span className="font-medium text-ink">{creditsLine.value}</span>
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
  const { t } = useI18n();
  if (cast.length === 0) return null;

  return (
    <section aria-label={t("detail.castHeading")} className="space-y-4">
      <div className="flex items-center gap-2 border-b border-ink/[0.08] pb-2.5">
        <Users className="h-4 w-4 text-accent-hover" />
        <h2 className="text-base font-semibold tracking-tight text-ink">
          {t("detail.castHeading")}
        </h2>
      </div>
      <div className="shelf-scroll flex gap-3 overflow-x-auto pb-1 sm:grid sm:grid-cols-3 sm:overflow-visible sm:pb-0 md:grid-cols-4 lg:grid-cols-5">
        {cast.map((person) => (
          <div
            key={`${person.name}-${person.orderIndex}`}
            className="flex w-48 shrink-0 items-center gap-3 rounded-xl border border-ink/[0.08] bg-surface p-2.5 transition-colors hover:border-ink/[0.16] sm:w-auto"
          >
            <Avatar src={person.profileUrl} name={person.name} size="md" />
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-ink">{person.name}</div>
              {person.characterName && (
                <div className="truncate text-[11px] text-ink-secondary">
                  {person.characterName}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
