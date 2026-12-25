import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "./season.ts";

interface Firefly {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
  speed: number;
}

function SummerFirefliesCanvas() {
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

    const fireflies: Firefly[] = Array.from({ length: 24 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 16,
      vy: -(4 + Math.random() * 10),
      radius: 1.4 + Math.random() * 2.2,
      phase: Math.random() * Math.PI * 2,
      speed: 1.1 + Math.random() * 1.4,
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
      for (const f of fireflies) {
        f.x += (f.vx + Math.sin(tSec * 0.6 + f.phase) * 8) * dt;
        f.y += f.vy * dt;

        if (f.y < -12) {
          f.y = height + 12;
          f.x = Math.random() * width;
        }
        if (f.x < -12) f.x = width + 12;
        if (f.x > width + 12) f.x = -12;

        const pulse = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(tSec * f.speed + f.phase));

        // Soft golden halo
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius * 3.2, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(251, 191, 36, ${pulse * 0.18})`;
        ctx.fill();

        // Warm core
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(254, 243, 199, ${pulse * 0.72})`;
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

export function SummerDecorations() {
  return (
    <>
      <SummerFirefliesCanvas />

      {/* Subtle golden sunbeam arc in the top-right corner */}
      <div
        aria-hidden="true"
        className="top-safe pointer-events-none fixed right-0 z-[36] h-28 w-36 opacity-50"
      >
        <svg aria-hidden="true" viewBox="0 0 144 112" className="h-full w-full" fill="none">
          <defs>
            <radialGradient id="oryven-summer-sun" cx="100%" cy="0%" r="85%">
              <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.45" />
              <stop offset="45%" stopColor="#f59e0b" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="144" cy="0" r="96" fill="url(#oryven-summer-sun)" />
          <g stroke="#fbbf24" strokeWidth="1.2" strokeLinecap="round" opacity="0.55">
            <line x1="144" y1="0" x2="88" y2="14" />
            <line x1="144" y1="0" x2="96" y2="38" />
            <line x1="144" y1="0" x2="112" y2="58" />
            <line x1="144" y1="0" x2="132" y2="70" />
          </g>
        </svg>
      </div>
    </>
  );
}
