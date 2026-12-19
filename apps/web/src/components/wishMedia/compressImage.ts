import type { WishMediaKindLimits } from "@/contracts/api";
import { normalizeMediaType, safeCreateObjectUrl, safeRevokeObjectUrl } from "./validation";

const MAX_INITIAL_DIMENSION = 1920;
const MIN_DIMENSION = 320;
const SCALE_STEP = 0.75;
const MAX_SCALE_PASSES = 5;
const QUALITY_STEPS = [0.85, 0.72, 0.58, 0.45, 0.35] as const;

export type CompressImageResult =
  | {
      ok: true;
      blob: Blob;
      mediaType: string;
      originalBytes: number;
      compressedBytes: number;
      width: number;
      height: number;
      wasCompressed: true;
    }
  | {
      ok: false;
      reason: "still-too-large" | "decode-failed";
    };

export function pickCompressionMime(
  originalMime: string,
  allowedMediaTypes: string[]
): string | null {
  const allowed = allowedMediaTypes.map(normalizeMediaType).filter(Boolean);
  // Prefer lossy raster formats when allowed since PNG rarely shrinks camera photos.
  if (allowed.includes("image/webp")) return "image/webp";
  if (allowed.includes("image/jpeg")) return "image/jpeg";
  const norm = normalizeMediaType(originalMime);
  if (norm && allowed.includes(norm)) return norm;
  return allowed[0] ?? null;
}

interface DecodedSource {
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
  cleanup: () => void;
}

async function decodeImageSource(blob: Blob): Promise<DecodedSource | null> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob);
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          width: bitmap.width,
          height: bitmap.height,
          draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
          cleanup: () => bitmap.close?.(),
        };
      }
      bitmap.close?.();
    } catch {
      // Fall through to HTMLImageElement decoding.
    }
  }

  if (typeof Image === "undefined") return null;
  const url = safeCreateObjectUrl(blob);
  if (!url) return null;

  return new Promise<DecodedSource | null>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      if (width <= 0 || height <= 0) {
        safeRevokeObjectUrl(url);
        resolve(null);
        return;
      }
      resolve({
        width,
        height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => safeRevokeObjectUrl(url),
      });
    };
    img.onerror = () => {
      safeRevokeObjectUrl(url);
      resolve(null);
    };
    img.src = url;
  });
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number
): Promise<Blob | null> {
  if (typeof canvas.toBlob !== "function") {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    canvas.toBlob((result) => resolve(result), mime, quality);
  });
}

/**
 * Compresses a raster image client-side so it fits within `limits.maxBytes`.
 * Always respects `limits.allowedMediaTypes` and never accepts SVG/vector inputs.
 */
export async function compressImageToLimit(
  file: Blob,
  limits: WishMediaKindLimits,
  options?: {
    decode?: (blob: Blob) => Promise<DecodedSource | null>;
    encode?: (canvas: HTMLCanvasElement, mime: string, quality: number) => Promise<Blob | null>;
  }
): Promise<CompressImageResult> {
  const targetMime = pickCompressionMime(file.type, limits.allowedMediaTypes);
  if (!targetMime || typeof document === "undefined") {
    return { ok: false, reason: "decode-failed" };
  }

  const source = await (options?.decode ?? decodeImageSource)(file);
  if (!source) {
    return { ok: false, reason: "decode-failed" };
  }

  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { ok: false, reason: "decode-failed" };
    }

    let scale = Math.min(1, MAX_INITIAL_DIMENSION / Math.max(source.width, source.height));
    const encode = options?.encode ?? encodeCanvas;

    for (let pass = 0; pass < MAX_SCALE_PASSES; pass += 1) {
      const width = Math.max(1, Math.round(source.width * scale));
      const height = Math.max(1, Math.round(source.height * scale));
      canvas.width = width;
      canvas.height = height;

      if (targetMime === "image/jpeg") {
        // Fill transparent backgrounds cleanly before JPEG encoding.
        ctx.fillStyle = "#FFF7E6";
        ctx.fillRect(0, 0, width, height);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
      source.draw(ctx, width, height);

      const qualities = targetMime === "image/png" ? [1] : QUALITY_STEPS;
      for (const quality of qualities) {
        const candidate = await encode(canvas, targetMime, quality);
        if (candidate && candidate.size > 0 && candidate.size <= limits.maxBytes) {
          return {
            ok: true,
            blob: candidate,
            mediaType: normalizeMediaType(candidate.type) || targetMime,
            originalBytes: file.size,
            compressedBytes: candidate.size,
            width,
            height,
            wasCompressed: true,
          };
        }
      }

      const nextScale = scale * SCALE_STEP;
      const nextMaxSide = Math.max(source.width, source.height) * nextScale;
      if (nextMaxSide < MIN_DIMENSION) break;
      scale = nextScale;
    }

    return { ok: false, reason: "still-too-large" };
  } finally {
    source.cleanup();
  }
}
