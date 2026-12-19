"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { PixelButton, PixelIcon } from "@/components/PixelUI";
import type { WishMediaKind } from "@/contracts/api";
import { formatMessage, getMessages } from "@/i18n/messages";
import { DoodlePad } from "./DoodlePad";
import { VoiceNoteRecorder } from "./VoiceNoteRecorder";
import { compressImageToLimit } from "./compressImage";
import {
  createDraftLocalId,
  formatBytes,
  formatDurationMs,
  getWishMediaKindLabel,
  getWishMediaLetterCaption,
  isSvgLikeFile,
  normalizeMediaType,
  safeCreateObjectUrl,
  safeRevokeObjectUrl,
  validateAttachmentCandidate,
  type DraftWishAttachment,
  type EnabledWishMediaPolicy,
} from "./validation";
import "./WishMedia.css";

interface PendingPhotoCandidate {
  blob: Blob;
  mediaType: string;
  sizeBytes: number;
  previewUrl: string | null;
  compressedFromBytes?: number;
}

export interface WishMediaComposerSectionProps {
  policy: EnabledWishMediaPolicy;
  attachments: DraftWishAttachment[];
  disabled?: boolean;
  onAdd: (attachment: DraftWishAttachment) => void;
  onRemove: (localId: string) => void;
}

export function WishMediaComposerSection({
  policy,
  attachments,
  disabled = false,
  onAdd,
  onRemove,
}: WishMediaComposerSectionProps) {
  const { wishMedia } = getMessages();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeTool, setActiveTool] = useState<"voiceNote" | "doodle" | null>(null);
  const [pendingPhoto, setPendingPhoto] = useState<PendingPhotoCandidate | null>(null);
  const pendingPhotoUrlRef = useRef<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const compressTokenRef = useRef(0);
  const [localError, setLocalError] = useState("");

  useEffect(() => {
    return () => {
      compressTokenRef.current += 1;
      safeRevokeObjectUrl(pendingPhotoUrlRef.current);
      pendingPhotoUrlRef.current = null;
    };
  }, []);

  if (!policy.hasAny) return null;

  function clearPendingPhoto() {
    compressTokenRef.current += 1;
    setCompressing(false);
    safeRevokeObjectUrl(pendingPhotoUrlRef.current);
    pendingPhotoUrlRef.current = null;
    setPendingPhoto(null);
  }

  const atTotalCap = attachments.length >= policy.maxAttachmentsPerWish;
  const countOf = (kind: WishMediaKind) => attachments.filter((item) => item.kind === kind).length;

  const canAddImage = Boolean(policy.image) && !atTotalCap && countOf("image") < (policy.image?.maxCount ?? 0);
  const canAddVoice =
    Boolean(policy.voiceNote) && !atTotalCap && countOf("voiceNote") < (policy.voiceNote?.maxCount ?? 0);
  const canAddDoodle =
    Boolean(policy.doodle) && !atTotalCap && countOf("doodle") < (policy.doodle?.maxCount ?? 0);

  function addValidated(kind: WishMediaKind, blob: Blob, fileName?: string, durationMs?: number) {
    const limits = policy[kind];
    if (!limits) return false;
    const result = validateAttachmentCandidate({
      kind,
      blob,
      limits,
      existing: attachments,
      maxAttachmentsPerWish: policy.maxAttachmentsPerWish,
      fileName,
      durationMs,
    });
    if (!result.ok) {
      setLocalError(result.message);
      return false;
    }
    setLocalError("");
    onAdd({
      localId: createDraftLocalId(kind),
      kind,
      blob,
      mediaType: result.mediaType,
      sizeBytes: blob.size,
      ...(durationMs !== undefined ? { durationMs } : {}),
      previewUrl: safeCreateObjectUrl(blob),
    });
    return true;
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Reset so selecting the same file again after removing it still fires change.
    event.target.value = "";
    if (!file || !policy.image) return;

    const imageLimits = policy.image;
    const rawMime = normalizeMediaType(file.type);
    const allowedNormalized = imageLimits.allowedMediaTypes.map(normalizeMediaType);

    // Reject count, SVG, and unsupported formats before attempting compression.
    if (attachments.length >= policy.maxAttachmentsPerWish) {
      clearPendingPhoto();
      setLocalError(
        formatMessage(wishMedia.tooManyAttachments, { max: policy.maxAttachmentsPerWish })
      );
      return;
    }
    if (countOf("image") >= imageLimits.maxCount) {
      clearPendingPhoto();
      setLocalError(formatMessage(wishMedia.tooManyAttachments, { max: imageLimits.maxCount }));
      return;
    }
    if (isSvgLikeFile(rawMime, file.name)) {
      clearPendingPhoto();
      setLocalError(wishMedia.svgRejected);
      return;
    }
    if (!rawMime || !allowedNormalized.includes(rawMime)) {
      clearPendingPhoto();
      const humanTypes = allowedNormalized
        .map((mime) => mime.split("/")[1]?.toUpperCase() ?? mime)
        .join(", ");
      setLocalError(formatMessage(wishMedia.unsupportedType, { types: humanTypes }));
      return;
    }

    setLocalError("");
    setActiveTool(null);
    clearPendingPhoto();

    if (file.size <= imageLimits.maxBytes) {
      const previewUrl = safeCreateObjectUrl(file);
      pendingPhotoUrlRef.current = previewUrl;
      setPendingPhoto({
        blob: file,
        mediaType: rawMime,
        sizeBytes: file.size,
        previewUrl,
      });
      return;
    }

    // Automatically compress oversized raster photos to fit within the server limit.
    const token = ++compressTokenRef.current;
    setCompressing(true);
    const compressed = await compressImageToLimit(file, imageLimits);
    if (token !== compressTokenRef.current) return;
    setCompressing(false);

    if (!compressed.ok) {
      setLocalError(
        formatMessage(wishMedia.photoCompressFailed, { max: formatBytes(imageLimits.maxBytes) })
      );
      return;
    }

    const previewUrl = safeCreateObjectUrl(compressed.blob);
    pendingPhotoUrlRef.current = previewUrl;
    setPendingPhoto({
      blob: compressed.blob,
      mediaType: compressed.mediaType,
      sizeBytes: compressed.compressedBytes,
      previewUrl,
      compressedFromBytes: compressed.originalBytes,
    });
  }

  function confirmPendingPhoto() {
    if (!pendingPhoto) return;
    // Transfer previewUrl ownership to the attached draft item.
    pendingPhotoUrlRef.current = null;
    const item: DraftWishAttachment = {
      localId: createDraftLocalId("image"),
      kind: "image",
      blob: pendingPhoto.blob,
      mediaType: pendingPhoto.mediaType,
      sizeBytes: pendingPhoto.sizeBytes,
      previewUrl: pendingPhoto.previewUrl,
    };
    setPendingPhoto(null);
    setLocalError("");
    onAdd(item);
  }

  return (
    <section className="wm-section" aria-label={wishMedia.sectionTitle}>
      <div className="wm-section__header">
        <span className="wm-section__title">{wishMedia.sectionTitle}</span>
        <span className="wm-section__hint">{wishMedia.sectionHint}</span>
      </div>

      <div className="wm-toolbar">
        {policy.image && (
          <>
            <input
              ref={fileInputRef}
              id="wish-photo-input"
              type="file"
              className="wm-file-input"
              accept={policy.image.allowedMediaTypes.join(",")}
              disabled={disabled || compressing || !canAddImage}
              onChange={(event) => void handleFileChange(event)}
            />
            <button
              type="button"
              className="wm-tool-btn"
              disabled={disabled || compressing || !canAddImage}
              onClick={() => {
                setLocalError("");
                setActiveTool(null);
                fileInputRef.current?.click();
              }}
            >
              <PixelIcon name="sparkle" size={24} />
              <span>{wishMedia.addPhoto}</span>
            </button>
          </>
        )}

        {policy.voiceNote && (
          <button
            type="button"
            className="wm-tool-btn"
            aria-expanded={activeTool === "voiceNote"}
            disabled={disabled || (!canAddVoice && activeTool !== "voiceNote")}
            onClick={() => {
              setLocalError("");
              clearPendingPhoto();
              setActiveTool((curr) => (curr === "voiceNote" ? null : "voiceNote"));
            }}
          >
            <PixelIcon name="sound" size={24} />
            <span>{wishMedia.addVoiceNote}</span>
          </button>
        )}

        {policy.doodle && (
          <button
            type="button"
            className="wm-tool-btn"
            aria-expanded={activeTool === "doodle"}
            disabled={disabled || (!canAddDoodle && activeTool !== "doodle")}
            onClick={() => {
              setLocalError("");
              clearPendingPhoto();
              setActiveTool((curr) => (curr === "doodle" ? null : "doodle"));
            }}
          >
            <PixelIcon name="write" size={24} />
            <span>{wishMedia.addDoodle}</span>
          </button>
        )}
      </div>

      {compressing && policy.image && (
        <p className="wm-note" role="status">
          {formatMessage(wishMedia.photoCompressing, { max: formatBytes(policy.image.maxBytes) })}
        </p>
      )}

      {pendingPhoto && (
        <div className="wm-panel" role="group" aria-labelledby="wm-photo-confirm-title">
          <div className="wm-panel__head">
            <strong id="wm-photo-confirm-title">{wishMedia.photoConfirmTitle}</strong>
            <span className="wm-hint">{wishMedia.photoConfirmHint}</span>
          </div>
          {pendingPhoto.previewUrl && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={pendingPhoto.previewUrl}
              alt={`${wishMedia.photoLabel} preview`}
              className="wm-confirm-img"
            />
          )}
          <span className="wm-hint tabular-nums">
            {pendingPhoto.mediaType.split("/")[1]?.toUpperCase() ?? pendingPhoto.mediaType} ·{" "}
            {formatBytes(pendingPhoto.sizeBytes)}
            {pendingPhoto.compressedFromBytes !== undefined
              ? ` · ${formatMessage(wishMedia.photoCompressedNote, {
                  from: formatBytes(pendingPhoto.compressedFromBytes),
                  to: formatBytes(pendingPhoto.sizeBytes),
                })}`
              : ""}
          </span>
          <div className="wm-actions">
            <div className="wm-actions__group">
              <PixelButton type="button" onClick={clearPendingPhoto} disabled={disabled}>
                {wishMedia.photoCancel}
              </PixelButton>
              <PixelButton
                type="button"
                disabled={disabled || !canAddImage}
                onClick={() => {
                  setLocalError("");
                  fileInputRef.current?.click();
                }}
              >
                {wishMedia.photoChooseAnother}
              </PixelButton>
            </div>
            <PixelButton
              type="button"
              variant="honey"
              disabled={disabled || !canAddImage}
              onClick={confirmPendingPhoto}
            >
              {wishMedia.photoAttach}
            </PixelButton>
          </div>
        </div>
      )}

      {activeTool === "doodle" && policy.doodle && (
        <DoodlePad
          maxBytes={policy.doodle.maxBytes}
          allowedMediaTypes={policy.doodle.allowedMediaTypes}
          onAttach={(blob) => {
            if (addValidated("doodle", blob)) {
              setActiveTool(null);
            }
          }}
          onCancel={() => setActiveTool(null)}
        />
      )}

      {activeTool === "voiceNote" && policy.voiceNote && (
        <VoiceNoteRecorder
          maxBytes={policy.voiceNote.maxBytes}
          maxDurationMs={policy.voiceNote.maxDurationMs ?? 60_000}
          allowedMediaTypes={policy.voiceNote.allowedMediaTypes}
          onAttach={(blob, durationMs) => {
            if (addValidated("voiceNote", blob, undefined, durationMs)) {
              setActiveTool(null);
            }
          }}
          onCancel={() => setActiveTool(null)}
        />
      )}

      {localError && (
        <p className="wm-error" role="alert">
          {localError}
        </p>
      )}

      {attachments.length > 0 && (
        <ul className="wm-chips" aria-label={wishMedia.previewLabel}>
          {attachments.map((item) => {
            const label = getWishMediaKindLabel(item.kind);
            const metaParts = [formatBytes(item.sizeBytes)];
            if (item.durationMs !== undefined) metaParts.push(formatDurationMs(item.durationMs));
            return (
              <li key={item.localId} className="wm-chip">
                {item.kind !== "voiceNote" && item.previewUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={item.previewUrl} alt={`${label} preview`} className="wm-chip__thumb" />
                ) : (
                  <PixelIcon name={item.kind === "voiceNote" ? "sound" : "write"} size={24} />
                )}
                <div className="wm-chip__info">
                  <span className="wm-chip__kind">{label}</span>
                  <span className="wm-chip__meta tabular-nums">{metaParts.join(" · ")}</span>
                </div>
                <button
                  type="button"
                  className="wm-chip__remove"
                  disabled={disabled}
                  aria-label={formatMessage(wishMedia.removeAttachment, { kind: label })}
                  onClick={() => onRemove(item.localId)}
                >
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function WishMediaPreviewList({ attachments }: { attachments: DraftWishAttachment[] }) {
  const { wishMedia } = getMessages();
  if (attachments.length === 0) return null;

  return (
    <div className="wm-preview-list" aria-label={wishMedia.previewLabel}>
      {attachments.map((item) => {
        const label = getWishMediaKindLabel(item.kind);
        const caption = getWishMediaLetterCaption(item.kind);
        const meta = item.durationMs !== undefined
          ? `${caption} · ${formatDurationMs(item.durationMs)}`
          : caption;
        return (
          <div key={item.localId} className="wm-preview-item">
            <span className="wm-preview-label">{meta}</span>
            {item.kind === "voiceNote" ? (
              item.previewUrl ? (
                <audio
                  controls
                  preload="metadata"
                  src={item.previewUrl}
                  className="wm-audio"
                  aria-label={label}
                />
              ) : (
                <span className="wm-hint">{formatBytes(item.sizeBytes)}</span>
              )
            ) : item.previewUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={item.previewUrl} alt={`${label} preview`} className="wm-preview-img" />
            ) : (
              <span className="wm-hint">{formatBytes(item.sizeBytes)}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
