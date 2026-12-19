"use client";

import { useEffect, useRef } from "react";

interface SnowfallProps {
  enabled?: boolean;
  flurry?: boolean;
}

// Draw each depth in one colour to avoid parsing a new CSS colour per flake.
const layers = [
  { count: 35, size: 2, alpha: 0.37, speed: 14, spread: 12, drift: 4, sway: 6, frequency: 0.4, bokeh: false },
  { count: 45, size: 2, alpha: 0.68, speed: 26, spread: 18, drift: 6, sway: 12, frequency: 0.6, bokeh: false },
  { count: 14, size: 3, alpha: 0.46, speed: 40, spread: 20, drift: 8, sway: 18, frequency: 0.5, bokeh: false },
  { count: 7, size: 10, alpha: 0.2, speed: 32, spread: 16, drift: 6, sway: 14, frequency: 0.35, bokeh: true },
];

function createBokehSprite(): HTMLCanvasElement {
  const sprite = document.createElement("canvas");
  sprite.width = 16;
  sprite.height = 16;
  const g = sprite.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(8, 8, 1, 8, 8, 8);
    grad.addColorStop(0, "rgba(255, 240, 207, 1)");
    grad.addColorStop(0.5, "rgba(255, 232, 186, 0.45)");
    grad.addColorStop(1, "rgba(255, 232, 186, 0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 16, 16);
  }
  return sprite;
}

function createLayers(width: number, height: number, flurry: boolean) {
  // Keep small screens snowy and bound the cost on ultrawide monitors.
  const density = Math.min(5, Math.max(1.5, width * height / 450_000)) * (flurry ? 2 : 1);
  return layers.map(layer => ({
    size: layer.size,
    alpha: layer.alpha,
    bokeh: layer.bokeh,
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
    const bokehSprite = createBokehSprite();

    const resize = () => {
      if (width === window.innerWidth && height === window.innerHeight) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
      planes = createLayers(width, height, flurry);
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
      for (const { particles, size, alpha, bokeh } of planes) {
        ctx.globalAlpha = alpha;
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
          if (bokeh) {
            ctx.drawImage(bokehSprite, Math.round(p.x - size / 2), Math.round(p.y - size / 2), size, size);
          } else {
            ctx.fillRect(Math.round(p.x), Math.round(p.y), size, size);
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
