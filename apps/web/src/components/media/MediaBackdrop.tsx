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
    <div className={cn("relative overflow-hidden bg-[#12121a]", className)}>
      {src && !failed ? (
        <img
          src={src}
          alt={alt}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover object-center"
        />
      ) : (
        <div className="h-full w-full bg-gradient-to-br from-[#191926] via-[#12121a] to-[#09090d]" />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090d] via-[#09090d]/70 to-[#09090d]/25" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#09090d]/85 via-[#09090d]/35 to-transparent" />
    </div>
  );
}
