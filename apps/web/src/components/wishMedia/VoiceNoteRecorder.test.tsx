import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { VoiceNoteRecorder } from "./VoiceNoteRecorder";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("stops resolved microphone tracks when unmounted during getUserMedia", async () => {
  let resolveStream!: (stream: MediaStream) => void;
  const getUserMedia = vi.fn().mockImplementation(
    () => new Promise<MediaStream>((resolve) => { resolveStream = resolve; })
  );
  const stopTrack = vi.fn();
  vi.stubGlobal("MediaRecorder", class {
    static isTypeSupported = () => true;
  });
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });

  const { unmount } = render(
    <VoiceNoteRecorder
      maxBytes={2_000_000}
      maxDurationMs={60_000}
      allowedMediaTypes={["audio/webm"]}
      onAttach={vi.fn()}
      onCancel={vi.fn()}
    />
  );

  fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
  unmount();

  await act(async () => {
    resolveStream({ getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream);
  });

  expect(stopTrack).toHaveBeenCalledTimes(1);
});
