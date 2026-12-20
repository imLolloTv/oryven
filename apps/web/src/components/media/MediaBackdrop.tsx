import { cn } from "@oryven/ui";
import { useState } from "react";

export interface MediaBackdropProps {
  src?: string | null;
  alt?: string;
  className?: string;
}

export function MediaBackdrop({ src, alt = "", className }: MediaBackdropProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = Boolean(src && failedSrc === src);

  return (
    <div className={cn("relative overflow-hidden bg-canvas-subtle", className)}>
      {src && !failed ? (
        <img
          src={src}
          alt={alt}
          width={1280}
          height={720}
          loading="eager"
          fetchPriority="high"
          decoding="async"
          onError={() => setFailedSrc(src)}
          className="h-full w-full object-cover object-center"
        />
      ) : (
        <div className="h-full w-full bg-canvas-subtle" />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-canvas via-canvas/70 to-canvas/20" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-canvas/92 via-canvas/45 to-transparent" />
    </div>
  );
}
