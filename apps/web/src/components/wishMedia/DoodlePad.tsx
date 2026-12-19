"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { getMessages } from "@/i18n/messages";
import { PixelButton } from "@/components/PixelUI";

const CANVAS_WIDTH = 384;
const CANVAS_HEIGHT = 256;
const BACKGROUND = "#FFF7E6";

const PALETTE = [
  { id: "ink", label: "Midnight ink", hex: "#2A1F47" },
  { id: "cranberry", label: "Cranberry", hex: "#B53042" },
  { id: "pine", label: "Pine green", hex: "#245F45" },
  { id: "honey", label: "Warm gold", hex: "#D6932C" },
  { id: "frost", label: "Frost blue", hex: "#3A72A8" },
  { id: "cocoa", label: "Cocoa brown", hex: "#7A4832" },
] as const;

const SIZES = [
  { id: "fine", label: "Fine", px: 4 },
  { id: "medium", label: "Medium", px: 8 },
  { id: "bold", label: "Bold", px: 14 },
] as const;

interface Point {
  x: number;
  y: number;
}

interface Stroke {
  color: string;
  size: number;
  points: Point[];
}

export interface DoodlePadProps {
  maxBytes: number;
  allowedMediaTypes: string[];
  onAttach: (blob: Blob) => void;
  onCancel: () => void;
}

export function DoodlePad({ maxBytes, allowedMediaTypes, onAttach, onCancel }: DoodlePadProps) {
  const { wishMedia } = getMessages();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [activeStroke, setActiveStroke] = useState<Stroke | null>(null);
  const [color, setColor] = useState<string>(PALETTE[0].hex);
  const [size, setSize] = useState<number>(SIZES[1].px);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);

  // Keyboard drawing cursor (normalized inside the canvas coordinate space)
  const [cursor, setCursor] = useState<Point>({ x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 });
  const [cursorFocused, setCursorFocused] = useState(false);
  const [penDown, setPenDown] = useState(false);

  const redraw = useCallback(
    (list: Stroke[], current: Stroke | null, showCursor: boolean, cursorPos: Point) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.fillStyle = BACKGROUND;
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

      const drawStroke = (stroke: Stroke) => {
        if (stroke.points.length === 0) return;
        ctx.strokeStyle = stroke.color;
        ctx.fillStyle = stroke.color;
        ctx.lineWidth = stroke.size;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        const first = stroke.points[0]!;
        if (stroke.points.length === 1) {
          ctx.beginPath();
          ctx.arc(first.x, first.y, stroke.size / 2, 0, Math.PI * 2);
          ctx.fill();
          return;
        }
        ctx.beginPath();
        ctx.moveTo(first.x, first.y);
        for (let i = 1; i < stroke.points.length; i += 1) {
          const pt = stroke.points[i]!;
          ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
      };

      for (const stroke of list) drawStroke(stroke);
      if (current) drawStroke(current);

      if (showCursor) {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cursorPos.x, cursorPos.y, Math.max(5, size / 2 + 2), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    },
    [color, size]
  );

  useEffect(() => {
    redraw(strokes, activeStroke, cursorFocused, cursor);
  }, [strokes, activeStroke, cursorFocused, cursor, redraw]);

  function toCanvasPoint(event: PointerEvent<HTMLCanvasElement>): Point {
    const rect = event.currentTarget.getBoundingClientRect();
    const scaleX = rect.width > 0 ? CANVAS_WIDTH / rect.width : 1;
    const scaleY = rect.height > 0 ? CANVAS_HEIGHT / rect.height : 1;
    return {
      x: Math.max(0, Math.min(CANVAS_WIDTH, (event.clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(CANVAS_HEIGHT, (event.clientY - rect.top) * scaleY)),
    };
  }

  function handlePointerDown(event: PointerEvent<HTMLCanvasElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const point = toCanvasPoint(event);
    setError("");
    setCursor(point);
    setActiveStroke({ color, size, points: [point] });
  }

  function handlePointerMove(event: PointerEvent<HTMLCanvasElement>) {
    if (!activeStroke) return;
    event.preventDefault();
    const point = toCanvasPoint(event);
    setCursor(point);
    setActiveStroke((prev) => (prev ? { ...prev, points: [...prev.points, point] } : null));
  }

  function commitActiveStroke() {
    setActiveStroke((prev) => {
      if (prev && prev.points.length > 0) {
        setStrokes((existing) => [...existing, prev]);
      }
      return null;
    });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    const step = event.shiftKey ? 24 : 12;
    const deltas: Record<string, Point> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    const delta = deltas[event.key];
    if (delta) {
      event.preventDefault();
      const next = {
        x: Math.max(4, Math.min(CANVAS_WIDTH - 4, cursor.x + delta.x)),
        y: Math.max(4, Math.min(CANVAS_HEIGHT - 4, cursor.y + delta.y)),
      };
      setCursor(next);
      if (penDown) {
        setActiveStroke((prev) =>
          prev
            ? { ...prev, points: [...prev.points, next] }
            : { color, size, points: [cursor, next] }
        );
      }
      return;
    }
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      setError("");
      if (!penDown) {
        setPenDown(true);
        setActiveStroke({ color, size, points: [cursor] });
      } else {
        setPenDown(false);
        commitActiveStroke();
      }
    }
  }

  function handleUndo() {
    setError("");
    setActiveStroke(null);
    setPenDown(false);
    setStrokes((prev) => prev.slice(0, -1));
  }

  function handleClear() {
    setError("");
    setActiveStroke(null);
    setPenDown(false);
    setStrokes([]);
  }

  function exportRaster() {
    const allStrokes = activeStroke ? [...strokes, activeStroke] : strokes;
    if (allStrokes.length === 0) {
      setError(wishMedia.doodleEmpty);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Redraw cleanly without keyboard cursor reticle before raster export
    redraw(allStrokes, null, false, cursor);
    setExporting(true);
    setError("");

    const preferredMime = allowedMediaTypes.includes("image/png")
      ? "image/png"
      : allowedMediaTypes[0] ?? "image/png";

    const finalize = (blob: Blob | null) => {
      setExporting(false);
      redraw(allStrokes, null, cursorFocused, cursor);
      if (!blob || blob.size === 0) {
        setError(wishMedia.doodleEmpty);
        return;
      }
      if (blob.size > maxBytes) {
        setError("This doodle is too large to attach. Try clearing a few strokes.");
        return;
      }
      onAttach(blob);
    };

    if (typeof canvas.toBlob === "function") {
      canvas.toBlob(finalize, preferredMime, 0.92);
    } else {
      finalize(null);
    }
  }

  return (
    <div className="wm-panel" role="group" aria-labelledby="wm-doodle-title">
      <div className="wm-panel__head">
        <strong id="wm-doodle-title">{wishMedia.doodleTitle}</strong>
        <span className="wm-hint">{wishMedia.doodleHint}</span>
      </div>

      <canvas
        ref={canvasRef}
        className="wm-doodle-canvas"
        width={CANVAS_WIDTH}
        height={CANVAS_HEIGHT}
        tabIndex={0}
        aria-label={wishMedia.doodleTitle}
        aria-describedby="wm-doodle-title"
        onFocus={() => setCursorFocused(true)}
        onBlur={() => {
          setCursorFocused(false);
          if (penDown) {
            setPenDown(false);
            commitActiveStroke();
          }
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={commitActiveStroke}
        onPointerCancel={commitActiveStroke}
        onKeyDown={handleKeyDown}
      />

      <div className="wm-doodle-tools">
        <div className="wm-swatches" role="radiogroup" aria-label={wishMedia.doodleColorLabel}>
          {PALETTE.map((swatch) => (
            <button
              key={swatch.id}
              type="button"
              role="radio"
              aria-checked={color === swatch.hex}
              aria-label={swatch.label}
              className="wm-swatch"
              style={{ backgroundColor: swatch.hex }}
              onClick={() => setColor(swatch.hex)}
            />
          ))}
        </div>
        <div className="wm-sizes" role="radiogroup" aria-label={wishMedia.doodleSizeLabel}>
          {SIZES.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={size === option.px}
              className="wm-size-btn"
              onClick={() => setSize(option.px)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p className="wm-error" role="alert">
          {error}
        </p>
      )}

      <div className="wm-actions">
        <div className="wm-actions__group">
          <PixelButton
            type="button"
            onClick={handleUndo}
            disabled={strokes.length === 0 && !activeStroke}
          >
            {wishMedia.doodleUndo}
          </PixelButton>
          <PixelButton
            type="button"
            onClick={handleClear}
            disabled={strokes.length === 0 && !activeStroke}
          >
            {wishMedia.doodleClear}
          </PixelButton>
        </div>
        <div className="wm-actions__group">
          <PixelButton type="button" onClick={onCancel} disabled={exporting}>
            {wishMedia.doodleCancel}
          </PixelButton>
          <PixelButton type="button" variant="honey" onClick={exportRaster} disabled={exporting}>
            {wishMedia.doodleSave}
          </PixelButton>
        </div>
      </div>
    </div>
  );
}
