"use client";

import { useEffect, useRef } from "react";

interface SnowfallProps {
  enabled?: boolean;
  flurry?: boolean;
}

// Draw each depth in one colour to avoid parsing a new CSS colour per flake.
// Larger integer-sized square and pixel-cross flakes match the pixel-art scene.
const layers = [
  { count: 10, size: 3, alpha: 0.24, speed: 12, spread: 8, drift: 3, sway: 5, frequency: 0.36, cross: false },
  { count: 12, size: 4, alpha: 0.44, speed: 20, spread: 12, drift: 5, sway: 9, frequency: 0.48, cross: false },
  { count: 5, size: 6, alpha: 0.56, speed: 30, spread: 15, drift: 7, sway: 12, frequency: 0.44, cross: false },
  { count: 3, size: 9, alpha: 0.3, speed: 24, spread: 12, drift: 5, sway: 11, frequency: 0.32, cross: true },
];

function createLayers(width: number, height: number, flurry: boolean) {
  // Keep small screens snowy and bound the cost on ultrawide monitors.
  const density = Math.min(4.2, Math.max(1.25, width * height / 480_000)) * (flurry ? 1.8 : 1);
  return layers.map(layer => ({
    size: layer.size,
    alpha: layer.alpha,
    cross: layer.cross,
    particles: Array.from({ length: Math.round(layer.count * density) }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vy: layer.speed + Math.random() * layer.spread,
      vx: (Math.random() * 2 - 1) * layer.drift,
      phase: Math.random() * Math.PI * 2,
      sway: layer.sway * (1 + Math.random()),
      frequency: layer.frequency * (1 + Math.random()),
    })),
  }));
}

export function Snowfall({ enabled = true, flurry = false }: SnowfallProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    // Pixel-art snow only needs one backing pixel per CSS pixel, even on retina screens.
    let width = canvas.width = window.innerWidth;
    let height = canvas.height = window.innerHeight;
    let planes = createLayers(width, height, flurry);
    ctx.imageSmoothingEnabled = false;

    const resize = () => {
      if (width === window.innerWidth && height === window.innerHeight) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
      planes = createLayers(width, height, flurry);
      ctx.imageSmoothingEnabled = false;
    };

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const step = (now: number) => {
      if (document.hidden) return;

      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      ctx.clearRect(0, 0, width, height);

      const wind = Math.sin(elapsed * 0.45) * (flurry ? 22 : 6);
      ctx.fillStyle = "#fff0cf";
      for (const { particles, size, alpha, cross } of planes) {
        ctx.globalAlpha = alpha;
        const arm = cross ? Math.max(2, Math.round(size / 3)) : 0;
        const offset = cross ? Math.round((size - arm) / 2) : 0;
        for (const p of particles) {
          p.y += p.vy * dt;
          const sway = Math.sin(elapsed * p.frequency + p.phase) * p.sway;
          p.x += (p.vx + wind + sway) * dt;
          if (p.y > height + size) {
            p.y = -size;
            p.x = Math.random() * width;
          }
          if (p.x < -size) p.x = width;
          if (p.x > width + size) p.x = -size;
          const rx = Math.round(p.x);
          const ry = Math.round(p.y);
          if (cross) {
            ctx.fillRect(rx + offset, ry, arm, size);
            ctx.fillRect(rx, ry + offset, size, arm);
          } else {
            ctx.fillRect(rx, ry, size, size);
          }
        }
      }

      rafId = window.requestAnimationFrame(step);
    };

    const handleVisibility = () => {
      if (document.hidden || motionQuery?.matches) {
        ctx.clearRect(0, 0, width, height);
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      } else {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(step);
      }
    };

    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", handleVisibility);
    motionQuery?.addEventListener?.("change", handleVisibility);
    handleVisibility();

    return () => {
      window.cancelAnimationFrame(rafId);
      motionQuery?.removeEventListener?.("change", handleVisibility);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [enabled, flurry]);

  if (!enabled) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      className="nook-snowfall"
      aria-hidden="true"
    />
  );
}
