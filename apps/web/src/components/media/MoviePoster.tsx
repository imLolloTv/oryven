import { cn } from "@oryven/ui";
import { Film } from "lucide-react";

export interface MoviePosterProps {
  src?: string | null;
  alt: string;
  className?: string;
}

export function MoviePoster({ src, alt, className }: MoviePosterProps) {
  if (!src) {
    return (
      <div
        className={cn(
          "flex aspect-[2/3] w-full flex-col items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-gradient-to-br from-violet-950/35 via-[#13131f] to-[#0a0a12] p-3 text-center text-zinc-500",
          className,
        )}
      >
        <Film className="h-7 w-7 text-violet-400/60" />
        <span className="line-clamp-2 text-[11px] font-medium text-zinc-400">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      className={cn(
        "aspect-[2/3] w-full rounded-xl border border-white/[0.08] bg-[#0b0b12] object-cover",
        className,
      )}
    />
  );
}
