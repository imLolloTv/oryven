import { useSeasonal } from "../../contexts/SeasonalContext.tsx";

/**
 * Tiny handcrafted seasonal badge perched on the Oryven logo when decorations are active.
 */
export function SeasonalBrandAccent() {
  const { isDecorating, activeSeason } = useSeasonal();
  if (!isDecorating) return null;

  if (activeSeason === "christmas") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 20"
        className="pointer-events-none absolute -top-2.5 -right-2 h-4.5 w-5 rotate-[14deg] drop-shadow-sm"
        fill="none"
      >
        {/* Santa hat body */}
        <path d="M 3 15 C 5 6, 12 2, 20 7 C 16 8, 15 11, 16 15 Z" fill="#dc2626" />
        {/* White fluffy brim */}
        <rect x="2" y="13.5" width="15" height="4" rx="2" fill="#f8fafc" />
        {/* Pom-pom */}
        <circle cx="20.5" cy="7.5" r="2.6" fill="#f8fafc" />
      </svg>
    );
  }

  if (activeSeason === "new_year") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 18 18"
        className="pointer-events-none absolute -top-1.5 -right-1.5 h-3.5 w-3.5 oryven-seasonal-bulb"
        fill="none"
      >
        <path d="M 9 1 L 11 7 L 17 9 L 11 11 L 9 17 L 7 11 L 1 9 L 7 7 Z" fill="#fbbf24" />
      </svg>
    );
  }

  if (activeSeason === "halloween") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 18 18"
        className="pointer-events-none absolute -top-1.5 -right-1.5 h-3.5 w-3.5"
        fill="none"
      >
        <circle cx="9" cy="10" r="6" fill="#f97316" />
        <path
          d="M 9 4 C 9 2, 11 2, 11.5 3"
          stroke="#5fb384"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M 6.5 9 L 7.8 10.5 L 6.5 10.5 Z M 11.5 9 L 10.2 10.5 L 11.5 10.5 Z"
          fill="#191714"
        />
      </svg>
    );
  }

  if (activeSeason === "spring") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 18 18"
        className="pointer-events-none absolute -top-1.5 -right-1.5 h-3.5 w-3.5"
        fill="none"
      >
        <circle cx="9" cy="5.2" r="2.7" fill="#fbcfe8" />
        <circle cx="12.6" cy="7.8" r="2.7" fill="#f9a8d4" />
        <circle cx="11.2" cy="12" r="2.7" fill="#fbcfe8" />
        <circle cx="6.8" cy="12" r="2.7" fill="#f9a8d4" />
        <circle cx="5.4" cy="7.8" r="2.7" fill="#fbcfe8" />
        <circle cx="9" cy="9" r="1.6" fill="#fbbf24" />
      </svg>
    );
  }

  return null;
}
