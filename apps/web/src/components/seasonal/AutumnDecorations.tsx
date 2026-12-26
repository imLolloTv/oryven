import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "./season.ts";

interface AutumnLeaf {
  x: number;
  y: number;
  size: number;
  speedY: number;
  speedX: number;
  rotation: number;
  rotSpeed: number;
  swayPhase: number;
  opacity: number;
  color: string;
}

const LEAF_COLORS = [
  "rgba(234, 88, 12, ", // burnt orange
  "rgba(217, 119, 6, ", // warm amber
  "rgba(220, 38, 38, ", // autumn crimson
  "rgba(245, 158, 11, ", // golden oak
];

function AutumnCanvas() {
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

    const leaves: AutumnLeaf[] = Array.from({ length: 20 }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: 4.5 + Math.random() * 4,
      speedY: 16 + Math.random() * 20,
      speedX: -8 - Math.random() * 12,
      rotation: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 1.8,
      swayPhase: Math.random() * Math.PI * 2,
      opacity: 0.28 + Math.random() * 0.34,
      color: LEAF_COLORS[idx % LEAF_COLORS.length] ?? "rgba(234, 88, 12, ",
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
      for (const leaf of leaves) {
        leaf.y += leaf.speedY * dt;
        leaf.x += (leaf.speedX + Math.sin(tSec * 1.1 + leaf.swayPhase) * 14) * dt;
        leaf.rotation += leaf.rotSpeed * dt;

        if (leaf.y > height + 14 || leaf.x < -16) {
          leaf.y = -12;
          leaf.x = Math.random() * (width + 100);
        }

        ctx.save();
        ctx.translate(leaf.x, leaf.y);
        ctx.rotate(leaf.rotation);
        ctx.beginPath();
        // Crisp stylized leaf silhouette
        ctx.moveTo(0, -leaf.size);
        ctx.quadraticCurveTo(leaf.size * 0.85, -leaf.size * 0.1, 0, leaf.size);
        ctx.quadraticCurveTo(-leaf.size * 0.85, -leaf.size * 0.1, 0, -leaf.size);
        ctx.fillStyle = `${leaf.color}${leaf.opacity})`;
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

export function AutumnDecorations() {
  return (
    <>
      <AutumnCanvas />

      {/* Top-right autumn leaves sprig */}
      <div
        aria-hidden="true"
        className="top-safe pointer-events-none fixed right-0 z-[36] h-24 w-40 opacity-65"
      >
        <svg aria-hidden="true" viewBox="0 0 160 96" className="h-full w-full" fill="none">
          <path
            d="M 160 6 C 128 16, 102 22, 72 34 C 54 41, 38 40, 24 36"
            stroke="#78350f"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <g transform="translate(122, 16) rotate(-25)">
            <path d="M 0 -9 Q 7 -1 0 9 Q -7 -1 0 -9 Z" fill="#ea580c" />
          </g>
          <g transform="translate(88, 28) rotate(18)">
            <path d="M 0 -10 Q 8 -1 0 10 Q -8 -1 0 -10 Z" fill="#d97706" />
          </g>
          <g transform="translate(54, 37) rotate(-40)">
            <path d="M 0 -8 Q 6 -1 0 8 Q -6 -1 0 -8 Z" fill="#dc2626" />
          </g>
          <g transform="translate(106, 44) rotate(36)">
            <path d="M 0 -7 Q 5.5 -1 0 7 Q -5.5 -1 0 -7 Z" fill="#f59e0b" />
          </g>
        </svg>
      </div>
    </>
  );
}
