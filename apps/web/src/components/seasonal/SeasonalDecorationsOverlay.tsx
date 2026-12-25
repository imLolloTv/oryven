import { lazy, Suspense } from "react";
import { useSeasonal } from "../../contexts/SeasonalContext.tsx";

const ChristmasDecorations = lazy(() =>
  import("./ChristmasDecorations.tsx").then((m) => ({ default: m.ChristmasDecorations })),
);
const NewYearDecorations = lazy(() =>
  import("./NewYearDecorations.tsx").then((m) => ({ default: m.NewYearDecorations })),
);
const HalloweenDecorations = lazy(() =>
  import("./HalloweenDecorations.tsx").then((m) => ({ default: m.HalloweenDecorations })),
);
const SpringDecorations = lazy(() =>
  import("./SpringDecorations.tsx").then((m) => ({ default: m.SpringDecorations })),
);

export function SeasonalDecorationsOverlay() {
  const { isDecorating, activeSeason } = useSeasonal();

  if (!isDecorating) {
    return null;
  }

  return (
    <Suspense fallback={null}>
      {activeSeason === "christmas" && <ChristmasDecorations />}
      {activeSeason === "new_year" && <NewYearDecorations />}
      {activeSeason === "halloween" && <HalloweenDecorations />}
      {activeSeason === "spring" && <SpringDecorations />}
    </Suspense>
  );
}
