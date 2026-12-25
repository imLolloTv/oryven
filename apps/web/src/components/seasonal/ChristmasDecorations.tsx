import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "./season.ts";

interface BulbSpec {
  x: number;
  y: number;
  color: string;
  glow: string;
  delay: number;
  duration: number;
}

const BULB_PALETTE: ReadonlyArray<{ color: string; glow: string }> = [
  { color: "#fbbf24", glow: "rgba(251, 191, 36, 0.72)" }, // warm amber
  { color: "#f87171", glow: "rgba(248, 113, 113, 0.68)" }, // ruby red
  { color: "#34d399", glow: "rgba(52, 211, 153, 0.65)" }, // pine emerald
  { color: "#7dd3fc", glow: "rgba(125, 211, 252, 0.65)" }, // frost sky
  { color: "#fef3c7", glow: "rgba(254, 243, 199, 0.72)" }, // warm ivory
];

// Generate bulbs positioned neatly along 6 draped catenary arcs across a 1440px viewBox
const CHRISTMAS_BULBS: readonly BulbSpec[] = (() => {
  const bulbs: BulbSpec[] = [];
  const arcCount = 6;
  const arcWidth = 1440 / arcCount; // 240px per swag
  const bulbsPerArc = 5;

  for (let arc = 0; arc < arcCount; arc++) {
    const startX = arc * arcWidth;
    for (let i = 1; i <= bulbsPerArc; i++) {
      const t = i / (bulbsPerArc + 1);
      const x = startX + t * arcWidth;
      // Quadratic Bezier y(t) with P0=(0,2), P1=(120,34), P2=(240,2)
      const y = 2 * (1 - t) * (1 - t) + 2 * (1 - t) * t * 34 + t * t * 2;
      const palette = BULB_PALETTE[(arc * bulbsPerArc + i) % BULB_PALETTE.length] ?? {
        color: "#fbbf24",
        glow: "rgba(251, 191, 36, 0.72)",
      };
      bulbs.push({
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        color: palette.color,
        glow: palette.glow,
        delay: ((arc * 7 + i * 3) % 11) * 0.35,
        duration: 2.6 + ((arc + i) % 4) * 0.55,
      });
    }
  }
  return bulbs;
})();

const GARLAND_PATH = [
  "M 0 2 Q 120 34 240 2",
  "Q 360 34 480 2",
  "Q 600 34 720 2",
  "Q 840 34 960 2",
  "Q 1080 34 1200 2",
  "Q 1320 34 1440 2",
].join(" ");

interface Snowflake {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  driftPhase: number;
  driftAmp: number;
  driftFreq: number;
  opacity: number;
}

function SnowfallCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = prefersReducedMotion();
    let width = window.innerWidth;
    let height = window.innerHeight;
    let rafId = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize, { passive: true });

    const count = Math.min(54, Math.max(26, Math.floor(width / 28)));
    const flakes: Snowflake[] = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      radius: 1.0 + Math.random() * 2.2,
      speedY: 16 + Math.random() * 28,
      driftPhase: Math.random() * Math.PI * 2,
      driftAmp: 10 + Math.random() * 18,
      driftFreq: 0.4 + Math.random() * 0.6,
      opacity: 0.22 + Math.random() * 0.46,
    }));

    const drawStatic = () => {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(242, 237, 228, ${f.opacity * 0.6})`;
        ctx.fill();
      }
    };

    if (reduced) {
      drawStatic();
      return () => {
        window.removeEventListener("resize", resize);
      };
    }

    let lastTime = performance.now();

    const tick = (now: number) => {
      if (document.hidden) {
        lastTime = now;
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      ctx.clearRect(0, 0, width, height);
      const tSec = now / 1000;

      for (const f of flakes) {
        f.y += f.speedY * dt;
        const drawX = f.x + Math.sin(tSec * f.driftFreq + f.driftPhase) * f.driftAmp;

        if (f.y > height + 8) {
          f.y = -8;
          f.x = Math.random() * width;
        }

        ctx.beginPath();
        ctx.arc(drawX, f.y, f.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(246, 243, 238, ${f.opacity})`;
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-[34]" />;
}

export function ChristmasDecorations() {
  return (
    <>
      <SnowfallCanvas />

      {/* Top fairy lights garland draped across the viewport */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-[36] h-11 overflow-hidden sm:h-12"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 48"
          preserveAspectRatio="xMidYMin slice"
          className="h-full w-full"
          fill="none"
        >
          <path
            d={GARLAND_PATH}
            stroke="rgba(168, 160, 147, 0.32)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          {CHRISTMAS_BULBS.map((bulb) => (
            <g
              key={`${bulb.x}-${bulb.y}`}
              transform={`translate(${bulb.x}, ${bulb.y})`}
              className="oryven-seasonal-bulb"
              style={{
                animationDelay: `${bulb.delay}s`,
                animationDuration: `${bulb.duration}s`,
              }}
            >
              {/* Soft glow halo */}
              <circle cx="0" cy="8" r="10" fill={bulb.glow} opacity="0.32" />
              {/* Wire socket */}
              <rect x="-2" y="-1" width="4" height="4" rx="1" fill="#3a3630" />
              {/* Glowing bulb teardrop */}
              <path
                d="M -2.5 3 C -3.6 6.5, -2.5 11.5, 0 12.2 C 2.5 11.5, 3.6 6.5, 2.5 3 Z"
                fill={bulb.color}
              />
              {/* Specular filament dot */}
              <circle cx="-0.7" cy="6.5" r="1" fill="#ffffff" opacity="0.72" />
            </g>
          ))}
        </svg>
      </div>

      {/* Subtle corner holly & pine sprig accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed right-3 bottom-3 z-[35] hidden opacity-70 sm:block"
      >
        <svg aria-hidden="true" width="56" height="42" viewBox="0 0 56 42" fill="none">
          {/* Holly leaf left */}
          <path
            d="M 28 24 C 22 14, 10 13, 4 21 C 10 22, 13 26, 11 31 C 18 29, 24 28, 28 24 Z"
            fill="#2d6a4f"
            stroke="#5fb384"
            strokeWidth="0.9"
            opacity="0.85"
          />
          {/* Holly leaf right */}
          <path
            d="M 29 24 C 34 12, 46 10, 52 17 C 47 20, 46 25, 49 29 C 42 29, 34 28, 29 24 Z"
            fill="#265942"
            stroke="#5fb384"
            strokeWidth="0.9"
            opacity="0.85"
          />
          {/* Holly leaf bottom */}
          <path
            d="M 28 25 C 24 31, 25 37, 30 40 C 33 36, 36 33, 39 34 C 36 29, 32 26, 28 25 Z"
            fill="#1f4d38"
            stroke="#5fb384"
            strokeWidth="0.8"
            opacity="0.8"
          />
          {/* Red berries */}
          <circle cx="28" cy="23.5" r="3.4" fill="#ef6a58" />
          <circle cx="32.8" cy="25.8" r="2.9" fill="#dc4c3a" />
          <circle cx="25.2" cy="27.2" r="2.7" fill="#ef6a58" />
          {/* Berry specular glints */}
          <circle cx="27" cy="22.4" r="0.9" fill="#fde2de" opacity="0.85" />
          <circle cx="31.9" cy="24.9" r="0.8" fill="#fde2de" opacity="0.8" />
        </svg>
      </div>
    </>
  );
}
