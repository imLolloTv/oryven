import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "./season.ts";

interface Petal {
  x: number;
  y: number;
  size: number;
  speedY: number;
  speedX: number;
  rotation: number;
  rotSpeed: number;
  opacity: number;
}

function SakuraCanvas() {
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

    const petals: Petal[] = Array.from({ length: 24 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: 3.5 + Math.random() * 3.5,
      speedY: 18 + Math.random() * 24,
      speedX: -12 - Math.random() * 14,
      rotation: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 1.6,
      opacity: 0.28 + Math.random() * 0.35,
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

      for (const p of petals) {
        p.y += p.speedY * dt;
        p.x += p.speedX * dt;
        p.rotation += p.rotSpeed * dt;

        if (p.y > height + 12 || p.x < -12) {
          p.y = -10;
          p.x = Math.random() * (width + 120);
        }

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(249, 168, 212, ${p.opacity})`;
        ctx.fill();
        ctx.restore();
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

export function SpringDecorations() {
  return (
    <>
      <SakuraCanvas />

      {/* Top-right sakura blossom sprig */}
      <div
        aria-hidden="true"
        className="top-safe pointer-events-none fixed right-0 z-[36] h-28 w-44 opacity-65"
      >
        <svg aria-hidden="true" viewBox="0 0 180 110" className="h-full w-full" fill="none">
          <path
            d="M 180 8 C 145 20, 115 24, 80 42 C 62 50, 44 52, 26 48"
            stroke="#7c5c4a"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M 128 24 C 118 42, 108 55, 92 68"
            stroke="#7c5c4a"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          {[
            { cx: 142, cy: 19, r: 6 },
            { cx: 102, cy: 33, r: 7 },
            { cx: 64, cy: 46, r: 5.5 },
            { cx: 95, cy: 64, r: 6 },
            { cx: 34, cy: 48, r: 5 },
          ].map((b) => (
            <g key={`${b.cx}-${b.cy}`} transform={`translate(${b.cx}, ${b.cy})`}>
              <circle cx="0" cy={-b.r * 0.65} r={b.r * 0.55} fill="#fbcfe8" />
              <circle cx={b.r * 0.62} cy={-b.r * 0.2} r={b.r * 0.55} fill="#f9a8d4" />
              <circle cx={b.r * 0.38} cy={b.r * 0.52} r={b.r * 0.55} fill="#fbcfe8" />
              <circle cx={-b.r * 0.38} cy={b.r * 0.52} r={b.r * 0.55} fill="#f9a8d4" />
              <circle cx={-b.r * 0.62} cy={-b.r * 0.2} r={b.r * 0.55} fill="#fbcfe8" />
              <circle cx="0" cy="0" r={b.r * 0.32} fill="#fbbf24" />
            </g>
          ))}
        </svg>
      </div>
    </>
  );
}
