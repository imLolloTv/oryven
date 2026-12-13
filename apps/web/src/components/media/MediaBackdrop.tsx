import { cn } from "@oryven/ui";
import { useState } from "react";

export interface MediaBackdropProps {
  src?: string | null;
  alt?: string;
  className?: string;
}

export function MediaBackdrop({ src, alt = "", className }: MediaBackdropProps) {
  const [failed, setFailed] = useState(false);

  return (
    <div className={cn("relative overflow-hidden bg-canvas-subtle", className)}>
      {src && !failed ? (
        <img
          src={src}
          alt={alt}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover object-center"
        />
      ) : (
        <div className="h-full w-full bg-canvas-subtle" />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-canvas via-canvas/78 to-canvas/35" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-canvas/88 via-canvas/40 to-transparent" />
    </div>
  );
}
