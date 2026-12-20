"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getMessages } from "@/i18n/messages";
import { PixelButton } from "@/components/PixelUI";
import {
  formatDurationMs,
  normalizeMediaType,
  safeCreateObjectUrl,
  safeRevokeObjectUrl,
} from "./validation";

export interface VoiceNoteRecorderProps {
  maxBytes: number;
  maxDurationMs: number;
  allowedMediaTypes: string[];
  onAttach: (blob: Blob, durationMs: number) => void;
  onCancel: () => void;
}

function pickSupportedMime(allowed: string[]): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const check = typeof MediaRecorder.isTypeSupported === "function"
    ? (mime: string) => MediaRecorder.isTypeSupported(mime)
    : () => false;

  for (const raw of allowed) {
    const mime = normalizeMediaType(raw);
    if (mime && check(mime)) return mime;
  }
  return undefined;
}

const subscribeNoop = () => () => {};
const getCanRecord = () =>
  typeof window !== "undefined" &&
  typeof MediaRecorder !== "undefined" &&
  Boolean(navigator.mediaDevices?.getUserMedia);
const getCanRecordServer = () => false;

export function VoiceNoteRecorder({
  maxBytes,
  maxDurationMs,
  allowedMediaTypes,
  onAttach,
  onCancel,
}: VoiceNoteRecorderProps) {
  const { wishMedia } = getMessages();
  const supported = useSyncExternalStore(subscribeNoop, getCanRecord, getCanRecordServer);
  const [recording, setRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordedDurationMs, setRecordedDurationMs] = useState(0);
  const [error, setError] = useState("");

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const urlRef = useRef<string | null>(null);
  const unmountedRef = useRef(false);

  const stopTracks = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const clearRecording = useCallback(() => {
    safeRevokeObjectUrl(urlRef.current);
    urlRef.current = null;
    setRecordedUrl(null);
    setRecordedBlob(null);
    setRecordedDurationMs(0);
    setElapsedMs(0);
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      const recorder = recorderRef.current;
      if (recorder) {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
      }
      stopTracks();
      safeRevokeObjectUrl(urlRef.current);
      urlRef.current = null;
    };
  }, [stopTracks]);

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  }, []);

  async function startRecording() {
    setError("");
    clearRecording();
    if (!supported) {
      setError(wishMedia.voiceUnsupported);
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      if (!unmountedRef.current) setError(wishMedia.voicePermissionDenied);
      return;
    }

    if (unmountedRef.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    streamRef.current = stream;
    chunksRef.current = [];
    const preferredMime = pickSupportedMime(allowedMediaTypes);
    let recorder: MediaRecorder;
    try {
      recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
    } catch {
      stopTracks();
      setError(wishMedia.voiceUnsupported);
      return;
    }

    recorderRef.current = recorder;
    startedAtRef.current = Date.now();
    setRecording(true);
    setElapsedMs(0);

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    recorder.onstop = () => {
      stopTracks();
      if (unmountedRef.current) {
        chunksRef.current = [];
        return;
      }
      const durationMs = Math.min(maxDurationMs, Math.max(250, Date.now() - startedAtRef.current));
      setRecording(false);
      const rawType = recorder.mimeType || preferredMime || allowedMediaTypes[0] || "audio/webm";
      const canonicalType = normalizeMediaType(rawType);
      const blob = new Blob(chunksRef.current, { type: canonicalType });
      chunksRef.current = [];

      if (blob.size === 0) {
        setError(wishMedia.voiceUnsupported);
        return;
      }
      if (blob.size > maxBytes) {
        setError("That recording is too large. Try recording a shorter note.");
        return;
      }
      const nextUrl = safeCreateObjectUrl(blob);
      urlRef.current = nextUrl;
      setRecordedBlob(blob);
      setRecordedUrl(nextUrl);
      setRecordedDurationMs(durationMs);
      setElapsedMs(durationMs);
    };

    recorder.start();
    timerRef.current = window.setInterval(() => {
      const nextElapsed = Date.now() - startedAtRef.current;
      if (nextElapsed >= maxDurationMs) {
        setElapsedMs(maxDurationMs);
        stopRecording();
      } else {
        setElapsedMs(nextElapsed);
      }
    }, 200);
  }

  return (
    <div className="wm-panel" role="group" aria-labelledby="wm-voice-title">
      <div className="wm-panel__head">
        <strong id="wm-voice-title">{wishMedia.voiceTitle}</strong>
        <span className="wm-hint">{wishMedia.voiceHint}</span>
      </div>

      {!supported ? (
        <p className="wm-note">{wishMedia.voiceUnsupported}</p>
      ) : recordedBlob ? (
        <div className="wm-voice-preview">
          <div className="wm-voice-meta">
            <span className="tabular-nums">{formatDurationMs(recordedDurationMs)}</span>
            <span className="wm-hint">{wishMedia.voiceNoAutoplay}</span>
          </div>
          {recordedUrl && (
            <audio
              controls
              preload="metadata"
              src={recordedUrl}
              className="wm-audio"
              aria-label={wishMedia.voiceNoteLabel}
            />
          )}
        </div>
      ) : (
        <div className="wm-voice-status" aria-live="polite">
          <span className={recording ? "wm-rec-dot is-live" : "wm-rec-dot"} aria-hidden="true" />
          <span className="tabular-nums">
            {recording
              ? `${wishMedia.voiceRecordingLabel} · ${formatDurationMs(elapsedMs)} / ${formatDurationMs(maxDurationMs)}`
              : `Up to ${formatDurationMs(maxDurationMs)}`}
          </span>
        </div>
      )}

      <p className="wm-note">{wishMedia.voiceTextAlternative}</p>

      {error && (
        <p className="wm-error" role="alert">
          {error}
        </p>
      )}

      <div className="wm-actions">
        <PixelButton
          type="button"
          onClick={() => {
            if (recording) stopRecording();
            clearRecording();
            onCancel();
          }}
        >
          {wishMedia.voiceCancel}
        </PixelButton>

        <div className="wm-actions__group">
          {recording ? (
            <PixelButton type="button" variant="cranberry" onClick={stopRecording}>
              {wishMedia.voiceStop}
            </PixelButton>
          ) : recordedBlob ? (
            <>
              <PixelButton type="button" onClick={() => void startRecording()}>
                {wishMedia.voiceReRecord}
              </PixelButton>
              <PixelButton
                type="button"
                variant="honey"
                onClick={() => onAttach(recordedBlob, recordedDurationMs)}
              >
                {wishMedia.voiceSave}
              </PixelButton>
            </>
          ) : supported ? (
            <PixelButton type="button" variant="honey" onClick={() => void startRecording()}>
              {wishMedia.voiceStart}
            </PixelButton>
          ) : null}
        </div>
      </div>
    </div>
  );
}
