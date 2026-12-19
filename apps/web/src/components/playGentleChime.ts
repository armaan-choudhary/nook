function withAudioContext(fn: (ctx: AudioContext) => void) {
  if (typeof window === "undefined") return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return;
  try {
    fn(new AudioCtx());
  } catch {
    // Ignore audio errors if autoplay policy restricts AudioContext.
  }
}

function playNotes(
  notes: readonly number[],
  options: { type?: OscillatorType; step?: number; peak?: number; decay?: number } = {}
) {
  const { type = "sine", step = 0.08, peak = 0.04, decay = 0.45 } = options;
  withAudioContext((ctx) => {
    const now = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const start = now + idx * step;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + decay);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + decay + 0.03);
    });
  });
}

export function playGentleChime() {
  playNotes([523.25, 659.25]);
}

export function playMailboxChime() {
  playNotes([440, 587.33], { type: "triangle", step: 0.07, peak: 0.035, decay: 0.38 });
}

export function playStarTwinkle() {
  playNotes([783.99, 1046.5, 1318.51], { step: 0.055, peak: 0.024, decay: 0.52 });
}

export function playCatChime() {
  playNotes([293.66, 329.63], { type: "sine", step: 0.09, peak: 0.025, decay: 0.36 });
}

export function playGiftRustle() {
  withAudioContext((ctx) => {
    const duration = 0.14;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1800;
    filter.Q.value = 1.1;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();
  });
}
