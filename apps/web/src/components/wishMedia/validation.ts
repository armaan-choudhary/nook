import type {
  BootstrapResponse,
  WishMediaKind,
  WishMediaKindLimits,
} from "@/contracts/api";
import { formatMessage, getMessages } from "@/i18n/messages";

export interface DraftWishAttachment {
  localId: string;
  kind: WishMediaKind;
  blob: Blob;
  mediaType: string;
  sizeBytes: number;
  durationMs?: number;
  previewUrl: string | null;
  approvedMediaId?: string;
}

export interface EnabledWishMediaPolicy {
  maxAttachmentsPerWish: number;
  image: WishMediaKindLimits | null;
  voiceNote: WishMediaKindLimits | null;
  doodle: WishMediaKindLimits | null;
  hasAny: boolean;
}

export function normalizeMediaType(raw: string): string {
  return raw.split(";")[0]?.trim().toLowerCase() ?? "";
}

function isValidKindLimits(limits: WishMediaKindLimits | undefined): limits is WishMediaKindLimits {
  if (!limits) return false;
  return (
    Number.isFinite(limits.maxCount) &&
    limits.maxCount > 0 &&
    Number.isFinite(limits.maxBytes) &&
    limits.maxBytes > 0 &&
    Array.isArray(limits.allowedMediaTypes) &&
    limits.allowedMediaTypes.length > 0
  );
}

/**
 * Enable each wish media kind ONLY when the server enables its capability flag
 * AND supplies valid per-kind limits in bootstrap.
 */
export function resolveWishMediaPolicy(
  bootstrap: BootstrapResponse | null | undefined
): EnabledWishMediaPolicy {
  const limits = bootstrap?.limits.wishMedia;
  const caps = bootstrap?.capabilities;
  if (!limits || !caps || !Number.isFinite(limits.maxAttachmentsPerWish) || limits.maxAttachmentsPerWish <= 0) {
    return {
      maxAttachmentsPerWish: 0,
      image: null,
      voiceNote: null,
      doodle: null,
      hasAny: false,
    };
  }
  const image = caps.photoWishes && isValidKindLimits(limits.image) ? limits.image : null;
  const voiceNote =
    caps.voiceNoteWishes === true && isValidKindLimits(limits.voiceNote)
      ? limits.voiceNote
      : null;
  const doodle =
    caps.doodleWishes === true && isValidKindLimits(limits.doodle) ? limits.doodle : null;

  return {
    maxAttachmentsPerWish: limits.maxAttachmentsPerWish,
    image,
    voiceNote,
    doodle,
    hasAny: Boolean(image || voiceNote || doodle),
  };
}

export function getWishMediaKindLabel(kind: WishMediaKind): string {
  const { wishMedia } = getMessages();
  if (kind === "image") return wishMedia.photoLabel;
  if (kind === "voiceNote") return wishMedia.voiceNoteLabel;
  return wishMedia.doodleLabel;
}

export function getWishMediaLetterCaption(kind: WishMediaKind): string {
  const { wishMedia } = getMessages();
  if (kind === "image") return wishMedia.photoLetterCaption;
  if (kind === "voiceNote") return wishMedia.voiceNoteLetterCaption;
  return wishMedia.doodleLetterCaption;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, Math.round(bytes))} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace(/\.0$/, "")} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, "")} MB`;
}

export function formatDurationMs(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.round(durationMs / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function isSvgLikeFile(mediaType: string, fileName?: string): boolean {
  const norm = normalizeMediaType(mediaType);
  if (norm === "image/svg+xml" || norm.includes("svg")) return true;
  if (fileName && /\.svgz?$/i.test(fileName.trim())) return true;
  return false;
}

export function validateAttachmentCandidate(params: {
  kind: WishMediaKind;
  blob: Blob;
  limits: WishMediaKindLimits;
  existing: DraftWishAttachment[];
  maxAttachmentsPerWish: number;
  fileName?: string;
  durationMs?: number;
}): { ok: true; mediaType: string } | { ok: false; message: string } {
  const { wishMedia } = getMessages();
  const { kind, blob, limits, existing, maxAttachmentsPerWish, fileName, durationMs } = params;

  if (existing.length >= maxAttachmentsPerWish) {
    return {
      ok: false,
      message: formatMessage(wishMedia.tooManyAttachments, { max: maxAttachmentsPerWish }),
    };
  }

  const sameKindCount = existing.filter((item) => item.kind === kind).length;
  if (sameKindCount >= limits.maxCount) {
    return {
      ok: false,
      message: formatMessage(wishMedia.tooManyAttachments, { max: limits.maxCount }),
    };
  }

  const mediaType = normalizeMediaType(blob.type);
  if (kind !== "voiceNote" && isSvgLikeFile(mediaType, fileName)) {
    return { ok: false, message: wishMedia.svgRejected };
  }

  const allowedNormalized = limits.allowedMediaTypes.map(normalizeMediaType);
  if (!mediaType || !allowedNormalized.includes(mediaType)) {
    const humanTypes = allowedNormalized
      .map((mime) => mime.split("/")[1]?.toUpperCase() ?? mime)
      .join(", ");
    return {
      ok: false,
      message: formatMessage(wishMedia.unsupportedType, { types: humanTypes }),
    };
  }

  if (blob.size <= 0 || blob.size > limits.maxBytes) {
    return {
      ok: false,
      message: formatMessage(wishMedia.fileTooLarge, { max: formatBytes(limits.maxBytes) }),
    };
  }

  if (
    kind === "voiceNote" &&
    limits.maxDurationMs !== undefined &&
    durationMs !== undefined &&
    durationMs > limits.maxDurationMs
  ) {
    return {
      ok: false,
      message: formatMessage(wishMedia.durationTooLong, {
        max: formatDurationMs(limits.maxDurationMs),
      }),
    };
  }

  return { ok: true, mediaType };
}

export function createDraftLocalId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function safeCreateObjectUrl(blob: Blob): string | null {
  if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
    return null;
  }
  try {
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export function safeRevokeObjectUrl(url: string | null | undefined): void {
  if (!url || typeof URL === "undefined" || typeof URL.revokeObjectURL !== "function") {
    return;
  }
  if (url.startsWith("blob:")) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore cleanup failures in detached environments.
    }
  }
}
