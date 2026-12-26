import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "./season.ts";

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  decay: number;
  color: string;
  size: number;
}

interface Rocket {
  x: number;
  y: number;
  targetY: number;
  vy: number;
  color: string;
}

const FIREWORK_COLORS = [
  "#fbbf24", // champagne amber
  "#fef3c7", // warm ivory
  "#f472b6", // rose gold
  "#7dd3fc", // midnight sky
  "#5fb384", // emerald spark
];

function FireworksCanvas() {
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

    const rockets: Rocket[] = [];
    const sparks: Spark[] = [];
    let nextLaunchIn = 0.8;

    const spawnRocket = () => {
      // Favor outer bands slightly so center reading area stays peaceful
      const onLeft = Math.random() < 0.5;
      const x = onLeft
        ? width * (0.08 + Math.random() * 0.28)
        : width * (0.64 + Math.random() * 0.28);
      const targetY = height * (0.12 + Math.random() * 0.24);
      const color =
        FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)] ?? "#fbbf24";
      rockets.push({
        x,
        y: height * 0.55 + Math.random() * (height * 0.25),
        targetY,
        vy: -(240 + Math.random() * 110),
        color,
      });
    };

    const burstRocket = (rocket: Rocket) => {
      const count = 26 + Math.floor(Math.random() * 12);
      const secondaryColor =
        FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)] ?? "#fef3c7";
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.2;
        const speed = 45 + Math.random() * 95;
        sparks.push({
          x: rocket.x,
          y: rocket.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          alpha: 0.9,
          decay: 0.55 + Math.random() * 0.45,
          color: i % 4 === 0 ? secondaryColor : rocket.color,
          size: 1.4 + Math.random() * 1.4,
        });
      }
    };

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

      nextLaunchIn -= dt;
      if (nextLaunchIn <= 0 && rockets.length < 2) {
        spawnRocket();
        nextLaunchIn = 2.4 + Math.random() * 2.6;
      }

      // Update rockets
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        if (!r) continue;
        r.y += r.vy * dt;
        ctx.beginPath();
        ctx.arc(r.x, r.y, 2, 0, Math.PI * 2);
        ctx.fillStyle = r.color;
        ctx.fill();

        // Subtle upward trail
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x, r.y + 14);
        ctx.strokeStyle = "rgba(254, 243, 199, 0.32)";
        ctx.lineWidth = 1.2;
        ctx.stroke();

        if (r.y <= r.targetY) {
          burstRocket(r);
          rockets.splice(i, 1);
        }
      }

      // Update sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        if (!s) continue;
        s.vx *= 0.97;
        s.vy = s.vy * 0.97 + 42 * dt; // gentle gravity
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.alpha -= s.decay * dt;

        if (s.alpha <= 0.02) {
          sparks.splice(i, 1);
          continue;
        }

        ctx.globalAlpha = Math.max(0, s.alpha);
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
        ctx.fillStyle = s.color;
        ctx.fill();
      }
      ctx.globalAlpha = 1;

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

const STAR_POSITIONS = [
  { x: 40, y: 4.5, scale: 0.72, delay: 0 },
  { x: 100, y: 7.5, scale: 0.88, delay: 0.7 },
  { x: 160, y: 4.5, scale: 0.72, delay: 1.4 },
] as const;

export function NewYearDecorations() {
  return (
    <>
      <FireworksCanvas />

      {/* Compact champagne-gold star bunting tiled 1:1 across any viewport width */}
      <div
        aria-hidden="true"
        className="top-safe pointer-events-none fixed inset-x-0 z-[36] h-6 overflow-visible"
      >
        <svg aria-hidden="true" width="100%" height="24" className="block w-full overflow-visible">
          <defs>
            <pattern
              id="oryven-newyear-bunting"
              width="200"
              height="24"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 0 0.5 Q 100 10 200 0.5"
                stroke="rgba(229, 160, 13, 0.3)"
                strokeWidth="1"
                fill="none"
              />
              {STAR_POSITIONS.map((star, idx) => (
                <g
                  key={`${star.x}-${star.y}`}
                  transform={`translate(${star.x}, ${star.y}) scale(${star.scale})`}
                  className="oryven-seasonal-bulb"
                  style={{
                    animationDelay: `${star.delay}s`,
                    animationDuration: "3.2s",
                  }}
                >
                  <circle cx="0" cy="0" r="6" fill="rgba(251, 191, 36, 0.22)" />
                  <path
                    d="M 0 -5 L 1.3 -1.3 L 5 0 L 1.3 1.3 L 0 5 L -1.3 1.3 L -5 0 L -1.3 -1.3 Z"
                    fill={idx % 2 === 0 ? "#fbbf24" : "#fef3c7"}
                  />
                </g>
              ))}
            </pattern>
          </defs>
          <rect width="100%" height="24" fill="url(#oryven-newyear-bunting)" />
        </svg>
      </div>
    </>
  );
}
