import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "./season.ts";

interface FloatingHeart {
  x: number;
  y: number;
  size: number;
  speedY: number;
  driftPhase: number;
  driftAmp: number;
  opacity: number;
  color: string;
}

const HEART_COLORS = ["rgba(244, 63, 94, ", "rgba(251, 113, 133, ", "rgba(253, 164, 175, "];

function drawHeart(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.beginPath();
  const topCurveHeight = size * 0.3;
  ctx.moveTo(x, y + topCurveHeight);
  ctx.bezierCurveTo(x, y, x - size / 2, y, x - size / 2, y + topCurveHeight);
  ctx.bezierCurveTo(
    x - size / 2,
    y + (size + topCurveHeight) / 2,
    x,
    y + (size + topCurveHeight) / 1.4,
    x,
    y + size,
  );
  ctx.bezierCurveTo(
    x,
    y + (size + topCurveHeight) / 1.4,
    x + size / 2,
    y + (size + topCurveHeight) / 2,
    x + size / 2,
    y + topCurveHeight,
  );
  ctx.bezierCurveTo(x + size / 2, y, x, y, x, y + topCurveHeight);
  ctx.closePath();
}

function HeartsCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (prefersReducedMotion()) {
      return;
    }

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

    const hearts: FloatingHeart[] = Array.from({ length: 18 }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: 6 + Math.random() * 6,
      speedY: 14 + Math.random() * 18,
      driftPhase: Math.random() * Math.PI * 2,
      driftAmp: 12 + Math.random() * 16,
      opacity: 0.16 + Math.random() * 0.24,
      color: HEART_COLORS[idx % HEART_COLORS.length] ?? "rgba(244, 63, 94, ",
    }));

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
      for (const h of hearts) {
        h.y -= h.speedY * dt;
        const x = h.x + Math.sin(tSec * 0.8 + h.driftPhase) * h.driftAmp;

        if (h.y < -16) {
          h.y = height + 16;
          h.x = Math.random() * width;
        }

        drawHeart(ctx, x, h.y, h.size);
        ctx.fillStyle = `${h.color}${h.opacity})`;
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

const HEART_BUNTING = [
  { x: 42, y: 4.2, color: "#fb7185", delay: 0 },
  { x: 100, y: 6.8, color: "#f43f5e", delay: 0.7 },
  { x: 158, y: 4.2, color: "#fda4af", delay: 1.4 },
] as const;

export function ValentinesDecorations() {
  return (
    <>
      <HeartsCanvas />

      {/* Compact rose-gold heart bunting tiled 1:1 across any viewport width */}
      <div
        aria-hidden="true"
        className="top-safe pointer-events-none fixed inset-x-0 z-[36] h-6 overflow-visible"
      >
        <svg aria-hidden="true" width="100%" height="24" className="block w-full overflow-visible">
          <defs>
            <pattern
              id="oryven-valentines-bunting"
              width="200"
              height="24"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 0 0.5 Q 100 9.5 200 0.5"
                stroke="rgba(251, 113, 133, 0.3)"
                strokeWidth="1"
                fill="none"
              />
              {HEART_BUNTING.map((item) => (
                <g
                  key={`${item.x}-${item.y}`}
                  transform={`translate(${item.x}, ${item.y})`}
                  className="oryven-seasonal-bulb"
                  style={{
                    animationDelay: `${item.delay}s`,
                    animationDuration: "3.4s",
                  }}
                >
                  <circle cx="0" cy="2.6" r="5" fill="rgba(244, 63, 94, 0.2)" />
                  <path
                    d="M 0 5.4 C -2.8 3.6, -4 1.6, -2.5 0.3 C -1.5 -0.5, -0.4 0, 0 1 C 0.4 0, 1.5 -0.5, 2.5 0.3 C 4 1.6, 2.8 3.6, 0 5.4 Z"
                    fill={item.color}
                  />
                </g>
              ))}
            </pattern>
          </defs>
          <rect width="100%" height="24" fill="url(#oryven-valentines-bunting)" />
        </svg>
      </div>
    </>
  );
}
