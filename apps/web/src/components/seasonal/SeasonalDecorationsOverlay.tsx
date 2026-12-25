import { lazy, Suspense } from "react";
import { useSeasonal } from "../../contexts/SeasonalContext.tsx";

const ChristmasDecorations = lazy(() =>
  import("./ChristmasDecorations.tsx").then((m) => ({ default: m.ChristmasDecorations })),
);
const NewYearDecorations = lazy(() =>
  import("./NewYearDecorations.tsx").then((m) => ({ default: m.NewYearDecorations })),
);
const ValentinesDecorations = lazy(() =>
  import("./ValentinesDecorations.tsx").then((m) => ({ default: m.ValentinesDecorations })),
);
const SpringDecorations = lazy(() =>
  import("./SpringDecorations.tsx").then((m) => ({ default: m.SpringDecorations })),
);
const SummerDecorations = lazy(() =>
  import("./SummerDecorations.tsx").then((m) => ({ default: m.SummerDecorations })),
);
const AutumnDecorations = lazy(() =>
  import("./AutumnDecorations.tsx").then((m) => ({ default: m.AutumnDecorations })),
);
const HalloweenDecorations = lazy(() =>
  import("./HalloweenDecorations.tsx").then((m) => ({ default: m.HalloweenDecorations })),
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
      {activeSeason === "valentines" && <ValentinesDecorations />}
      {activeSeason === "spring" && <SpringDecorations />}
      {activeSeason === "summer" && <SummerDecorations />}
      {activeSeason === "autumn" && <AutumnDecorations />}
      {activeSeason === "halloween" && <HalloweenDecorations />}
    </Suspense>
  );
}
