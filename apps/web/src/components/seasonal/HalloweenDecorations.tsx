import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "./season.ts";

interface Ember {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  driftPhase: number;
  opacity: number;
}

function HalloweenCanvas() {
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

    const embers: Ember[] = Array.from({ length: 24 }, () => ({
      x: Math.random() * width,
      y: height * (0.4 + Math.random() * 0.6),
      radius: 1.1 + Math.random() * 1.8,
      speedY: 12 + Math.random() * 20,
      driftPhase: Math.random() * Math.PI * 2,
      opacity: 0.2 + Math.random() * 0.45,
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
      for (const e of embers) {
        e.y -= e.speedY * dt;
        const x = e.x + Math.sin(tSec * 0.7 + e.driftPhase) * 14;
        if (e.y < -10) {
          e.y = height + 10;
          e.x = Math.random() * width;
        }
        ctx.beginPath();
        ctx.arc(x, e.y, e.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(249, 115, 22, ${e.opacity})`;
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

export function HalloweenDecorations() {
  return (
    <>
      <HalloweenCanvas />

      {/* Top-left cobweb */}
      <div
        aria-hidden="true"
        className="top-safe pointer-events-none fixed left-0 z-[36] h-28 w-28 opacity-35"
      >
        <svg aria-hidden="true" viewBox="0 0 120 120" className="h-full w-full" fill="none">
          <g stroke="#d6cfc3" strokeWidth="1">
            <line x1="0" y1="0" x2="110" y2="12" />
            <line x1="0" y1="0" x2="88" y2="55" />
            <line x1="0" y1="0" x2="55" y2="88" />
            <line x1="0" y1="0" x2="12" y2="110" />
            <path d="M 32 4 Q 26 16 24 24 Q 16 26 4 32" />
            <path d="M 62 7 Q 50 30 44 44 Q 30 50 7 62" />
            <path d="M 94 11 Q 74 44 65 65 Q 44 74 11 94" />
          </g>
        </svg>
      </div>

      {/* Top-right cobweb with tiny swaying spider */}
      <div
        aria-hidden="true"
        className="top-safe pointer-events-none fixed right-0 z-[36] h-36 w-32 opacity-40"
      >
        <svg aria-hidden="true" viewBox="0 0 128 144" className="h-full w-full" fill="none">
          <g stroke="#d6cfc3" strokeWidth="1">
            <line x1="128" y1="0" x2="18" y2="12" />
            <line x1="128" y1="0" x2="40" y2="55" />
            <line x1="128" y1="0" x2="73" y2="88" />
            <line x1="128" y1="0" x2="116" y2="110" />
            <path d="M 96 4 Q 102 16 104 24 Q 112 26 124 32" />
            <path d="M 66 7 Q 78 30 84 44 Q 98 50 121 62" />
            <path d="M 34 11 Q 54 44 63 65 Q 84 74 117 94" />
          </g>
          {/* Hanging spider on silk thread */}
          <g className="oryven-seasonal-sway" style={{ transformOrigin: "84px 44px" }}>
            <line x1="84" y1="44" x2="84" y2="108" stroke="#d6cfc3" strokeWidth="0.9" />
            <circle cx="84" cy="112" r="4.5" fill="#191714" stroke="#f97316" strokeWidth="0.8" />
            <circle cx="84" cy="118" r="3" fill="#191714" stroke="#f97316" strokeWidth="0.8" />
            <path
              d="M 80 112 L 73 109 M 80 114 L 72 115 M 80 116 L 74 120 M 88 112 L 95 109 M 88 114 L 96 115 M 88 116 L 94 120"
              stroke="#d6cfc3"
              strokeWidth="0.9"
              strokeLinecap="round"
            />
          </g>
        </svg>
      </div>
    </>
  );
}
