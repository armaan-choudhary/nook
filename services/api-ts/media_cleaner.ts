/**
 * Bounded media validation and re-encoding pipeline.
 * - Images/doodles: sharp -> auto-orient, strip metadata, resize <= 1600x1600, WebP q84.
 * - Voice notes: strict Ogg/WebM Opus container checks -> WASM decode -> 16 kHz mono 16-bit WAV (<= 60s).
 */
import sharp from "sharp";
import { OpusDecoder } from "opus-decoder";
import { OggOpusDecoder } from "ogg-opus-decoder";

export interface CleanedMedia {
  bytes: Buffer;
  mediaType: "image/webp" | "audio/wav";
  sizeBytes: number;
  durationMs?: number;
}

const MAX_PIXELS = 12_000_000;
const MAX_WAV_FRAMES = 960_000; // 60 seconds at 16 kHz
const SAMPLE_RATE = 16_000;

const IMAGE_FORMATS: Record<string, string> = {
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
};

function encodeWavMono16(samples: Int16Array, sampleRate = SAMPLE_RATE): Buffer {
  const dataBytes = samples.length * 2;
  const buf = Buffer.allocUnsafe(44 + dataBytes);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32); // block align
  buf.writeUInt16LE(16, 34); // bits per sample
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samples.length; i += 1) {
    buf.writeInt16LE(samples[i]!, 44 + i * 2);
  }
  return buf;
}

function downmixAndResampleTo16k(channelData: Float32Array[], sourceRate: number): Int16Array {
  if (channelData.length === 0 || !channelData[0] || channelData[0].length === 0) {
    return new Int16Array(0);
  }
  const srcLen = channelData[0].length;
  const numChannels = channelData.length;
  const mono = new Float32Array(srcLen);
  if (numChannels === 1) {
    mono.set(channelData[0]);
  } else {
    for (let i = 0; i < srcLen; i += 1) {
      let sum = 0;
      for (let c = 0; c < numChannels; c += 1) {
        sum += channelData[c]![i] ?? 0;
      }
      mono[i] = sum / numChannels;
    }
  }

  let resampled: Float32Array;
  if (sourceRate === SAMPLE_RATE) {
    resampled = mono;
  } else {
    const ratio = sourceRate / SAMPLE_RATE;
    const outLen = Math.floor(srcLen / ratio);
    resampled = new Float32Array(outLen);
    for (let i = 0; i < outLen; i += 1) {
      const start = Math.floor(i * ratio);
      const end = Math.min(srcLen, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let acc = 0;
      for (let j = start; j < end; j += 1) {
        acc += mono[j]!;
      }
      resampled[i] = acc / (end - start);
    }
  }

  if (resampled.length === 0 || resampled.length > MAX_WAV_FRAMES) {
    throw new Error("Audio duration out of bounds");
  }
  const pcm = new Int16Array(resampled.length);
  for (let i = 0; i < resampled.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, resampled[i]!));
    pcm[i] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
  }
  return pcm;
}

/**
 * Minimal strict EBML/WebM parser for extracting single-track A_OPUS packets.
 */
interface ParsedWebm {
  channels: number;
  preSkip: number;
  packets: Uint8Array[];
}

function readVintId(buf: Buffer, pos: number): { id: number; len: number } | null {
  if (pos >= buf.length) return null;
  const first = buf[pos]!;
  if (first === 0) return null;
  let mask = 0x80;
  let len = 1;
  while (len <= 4 && (first & mask) === 0) {
    mask >>= 1;
    len += 1;
  }
  if (len > 4 || pos + len > buf.length) return null;
  let id = 0;
  for (let i = 0; i < len; i += 1) {
    id = id * 256 + buf[pos + i]!;
  }
  return { id, len };
}

function readVintSize(buf: Buffer, pos: number): { size: number; len: number; unknown: boolean } | null {
  if (pos >= buf.length) return null;
  const first = buf[pos]!;
  if (first === 0) return null;
  let mask = 0x80;
  let len = 1;
  while (len <= 8 && (first & mask) === 0) {
    mask >>= 1;
    len += 1;
  }
  if (len > 8 || pos + len > buf.length) return null;
  let value = first & (mask - 1);
  let allOnes = value === mask - 1;
  for (let i = 1; i < len; i += 1) {
    const byte = buf[pos + i]!;
    if (byte !== 0xff) allOnes = false;
    value = value * 256 + byte;
  }
  return { size: value, len, unknown: allOnes };
}

function readUIntBE(buf: Buffer, start: number, length: number): number {
  let v = 0;
  for (let i = 0; i < length; i += 1) {
    v = v * 256 + buf[start + i]!;
  }
  return v;
}

function parseBlockLacing(data: Buffer): Uint8Array[] {
  if (data.length < 4) throw new Error("Invalid block");
  const flags = data[3]!;
  const lacing = (flags >> 1) & 0x03;
  let offset = 4;
  if (lacing === 0) {
    return [new Uint8Array(data.subarray(offset))];
  }
  if (offset >= data.length) throw new Error("Truncated lacing");
  const frameCount = data[offset++]! + 1;
  if (frameCount > 64) throw new Error("Too many laced frames");
  const sizes: number[] = [];
  if (lacing === 1) {
    // Xiph lacing
    for (let i = 0; i < frameCount - 1; i += 1) {
      let sz = 0;
      let byte = 255;
      while (byte === 255) {
        if (offset >= data.length) throw new Error("Truncated xiph lacing");
        byte = data[offset++]!;
        sz += byte;
      }
      sizes.push(sz);
    }
  } else if (lacing === 2) {
    // Fixed-size lacing
    const rem = data.length - offset;
    if (rem % frameCount !== 0) throw new Error("Invalid fixed lacing");
    const sz = rem / frameCount;
    for (let i = 0; i < frameCount - 1; i += 1) sizes.push(sz);
  } else {
    // EBML lacing
    const first = readVintSize(data, offset);
    if (!first) throw new Error("Truncated EBML lacing");
    offset += first.len;
    let prev = first.size;
    sizes.push(prev);
    for (let i = 1; i < frameCount - 1; i += 1) {
      const diff = readVintSize(data, offset);
      if (!diff) throw new Error("Truncated EBML lacing diff");
      offset += diff.len;
      const bias = Math.pow(2, 7 * diff.len - 1) - 1;
      prev += diff.size - bias;
      if (prev < 0) throw new Error("Invalid EBML lacing size");
      sizes.push(prev);
    }
  }
  const frames: Uint8Array[] = [];
  for (const sz of sizes) {
    if (offset + sz > data.length) throw new Error("Truncated laced frame");
    frames.push(new Uint8Array(data.subarray(offset, offset + sz)));
    offset += sz;
  }
  frames.push(new Uint8Array(data.subarray(offset)));
  return frames;
}

function parseWebmOpus(raw: Buffer): ParsedWebm {
  if (raw.length < 16 || raw[0] !== 0x1a || raw[1] !== 0x45 || raw[2] !== 0xdf || raw[3] !== 0xa3) {
    throw new Error("Invalid WebM EBML header");
  }
  let docType = "";
  let trackCount = 0;
  let trackNumber = -1;
  let trackType = -1;
  let codecId = "";
  let channels = 1;
  let preSkip = 0;
  const packets: Uint8Array[] = [];

  const ID_EBML = 0x1a45dfa3;
  const ID_DOCTYPE = 0x4282;
  const ID_SEGMENT = 0x18538067;
  const ID_TRACKS = 0x1654ae6b;
  const ID_TRACK_ENTRY = 0xae;
  const ID_TRACK_NUMBER = 0xd7;
  const ID_TRACK_TYPE = 0x83;
  const ID_CODEC_ID = 0x86;
  const ID_CODEC_PRIVATE = 0x63a2;
  const ID_AUDIO = 0xe1;
  const ID_CHANNELS = 0x9f;
  const ID_CLUSTER = 0x1f43b675;
  const ID_BLOCK_GROUP = 0xa0;
  const ID_SIMPLE_BLOCK = 0xa3;
  const ID_BLOCK = 0xa1;

  function walk(start: number, end: number, depth: number): void {
    if (depth > 8) throw new Error("EBML nesting too deep");
    let pos = start;
    while (pos < end) {
      const idInfo = readVintId(raw, pos);
      if (!idInfo) throw new Error("Malformed EBML element ID");
      pos += idInfo.len;
      const szInfo = readVintSize(raw, pos);
      if (!szInfo) throw new Error("Malformed EBML element size");
      pos += szInfo.len;
      const elemEnd = szInfo.unknown ? end : Math.min(end, pos + szInfo.size);
      if (!szInfo.unknown && pos + szInfo.size > end) {
        throw new Error("Truncated EBML element");
      }

      switch (idInfo.id) {
        case ID_EBML:
        case ID_SEGMENT:
        case ID_TRACKS:
        case ID_CLUSTER:
        case ID_BLOCK_GROUP:
        case ID_AUDIO:
          walk(pos, elemEnd, depth + 1);
          break;
        case ID_TRACK_ENTRY:
          trackCount += 1;
          if (trackCount > 1) throw new Error("Only single audio track allowed");
          walk(pos, elemEnd, depth + 1);
          break;
        case ID_DOCTYPE:
          docType = raw.subarray(pos, elemEnd).toString("ascii").replace(/\0+$/, "");
          break;
        case ID_TRACK_NUMBER:
          trackNumber = readUIntBE(raw, pos, elemEnd - pos);
          break;
        case ID_TRACK_TYPE:
          trackType = readUIntBE(raw, pos, elemEnd - pos);
          break;
        case ID_CODEC_ID:
          codecId = raw.subarray(pos, elemEnd).toString("ascii");
          break;
        case ID_CHANNELS:
          channels = readUIntBE(raw, pos, elemEnd - pos);
          break;
        case ID_CODEC_PRIVATE: {
          const priv = raw.subarray(pos, elemEnd);
          if (priv.length >= 12 && priv.subarray(0, 8).toString("ascii") === "OpusHead") {
            channels = priv[9]!;
            preSkip = priv.readUInt16LE(10);
          }
          break;
        }
        case ID_SIMPLE_BLOCK:
        case ID_BLOCK: {
          if (trackNumber < 0) throw new Error("Block before track header");
          const tn = readVintSize(raw, pos);
          if (!tn) throw new Error("Malformed block track number");
          if (tn.size !== trackNumber) throw new Error("Unexpected track in block");
          const frames = parseBlockLacing(raw.subarray(pos, elemEnd));
          for (const frame of frames) {
            if (frame.length > 0) packets.push(frame);
            if (packets.length > 6000) throw new Error("Too many Opus packets");
          }
          break;
        }
        default:
          break;
      }
      pos = elemEnd;
    }
  }

  walk(0, raw.length, 0);

  if (docType !== "webm" && docType !== "matroska") {
    throw new Error("Unsupported WebM doctype");
  }
  if (docType !== "webm") {
    throw new Error("Expected webm doctype");
  }
  if (trackCount !== 1 || trackType !== 2 || codecId !== "A_OPUS") {
    throw new Error("Expected single A_OPUS audio track");
  }
  if (packets.length === 0) {
    throw new Error("No audio packets");
  }
  return { channels: Math.max(1, Math.min(2, channels)), preSkip, packets };
}

function validateOggOpus(raw: Buffer): void {
  if (raw.length < 48 || raw.subarray(0, 4).toString("ascii") !== "OggS") {
    throw new Error("Invalid Ogg header");
  }
  let pos = 0;
  let serial: number | null = null;
  let pageCount = 0;
  let sawOpusHead = false;
  while (pos + 27 <= raw.length) {
    if (raw.subarray(pos, pos + 4).toString("ascii") !== "OggS") {
      throw new Error("Corrupt Ogg page");
    }
    const pageSerial = raw.readUInt32LE(pos + 14);
    if (serial === null) serial = pageSerial;
    else if (pageSerial !== serial) throw new Error("Multi-stream Ogg rejected");
    const segCount = raw[pos + 26]!;
    if (pos + 27 + segCount > raw.length) throw new Error("Truncated Ogg segment table");
    let bodyLen = 0;
    for (let i = 0; i < segCount; i += 1) {
      bodyLen += raw[pos + 27 + i]!;
    }
    const bodyStart = pos + 27 + segCount;
    if (bodyStart + bodyLen > raw.length) throw new Error("Truncated Ogg page body");
    if (pageCount === 0) {
      const head = raw.subarray(bodyStart, bodyStart + Math.min(bodyLen, 19));
      if (head.length < 19 || head.subarray(0, 8).toString("ascii") !== "OpusHead") {
        throw new Error("Ogg stream is not Opus");
      }
      sawOpusHead = true;
    }
    pos = bodyStart + bodyLen;
    pageCount += 1;
    if (pageCount > 10_000) throw new Error("Too many Ogg pages");
  }
  if (!sawOpusHead || pos !== raw.length) {
    throw new Error("Invalid Ogg Opus stream");
  }
}

async function cleanImage(raw: Buffer, mime: string): Promise<CleanedMedia> {
  const expectedFormat = IMAGE_FORMATS[mime];
  if (!expectedFormat) throw new Error("Unsupported image MIME");
  const probe = sharp(raw, {
    limitInputPixels: MAX_PIXELS,
    failOn: "error",
  });
  const meta = await probe.metadata();
  if (meta.format !== expectedFormat) {
    throw new Error("Image format mismatch");
  }
  if ((meta.pages ?? 1) > 1) {
    throw new Error("Animated images rejected");
  }
  if (!meta.width || !meta.height || meta.width * meta.height > MAX_PIXELS) {
    throw new Error("Image pixel limit exceeded");
  }
  // Sharp strips EXIF/XMP/IPTC/ICC metadata by default when withMetadata() is omitted.
  const out = await sharp(raw, {
    limitInputPixels: MAX_PIXELS,
    failOn: "error",
  })
    .rotate()
    .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
    .ensureAlpha()
    .webp({ quality: 84 })
    .toBuffer();
  return {
    bytes: out,
    mediaType: "image/webp",
    sizeBytes: out.length,
  };
}

async function cleanVoice(raw: Buffer, mime: string): Promise<CleanedMedia> {
  if (mime === "audio/ogg") {
    validateOggOpus(raw);
    const decoder = new OggOpusDecoder();
    try {
      await decoder.ready;
      const decoded = await decoder.decodeFile(new Uint8Array(raw));
      const pcm = downmixAndResampleTo16k(decoded.channelData, decoded.sampleRate);
      const wav = encodeWavMono16(pcm, SAMPLE_RATE);
      return {
        bytes: wav,
        mediaType: "audio/wav",
        sizeBytes: wav.length,
        durationMs: Math.floor((pcm.length + 15) / 16),
      };
    } finally {
      decoder.free();
    }
  }

  if (mime === "audio/webm") {
    const parsed = parseWebmOpus(raw);
    const decoder = new OpusDecoder({
      sampleRate: SAMPLE_RATE,
      channels: parsed.channels,
      preSkip: parsed.preSkip,
    });
    try {
      await decoder.ready;
      const decoded = decoder.decodeFrames(parsed.packets);
      if (decoded.errors.length > 0 || decoded.samplesDecoded === 0) {
        throw new Error("Opus decode failed");
      }
      const pcm = downmixAndResampleTo16k(decoded.channelData, decoded.sampleRate);
      const wav = encodeWavMono16(pcm, SAMPLE_RATE);
      return {
        bytes: wav,
        mediaType: "audio/wav",
        sizeBytes: wav.length,
        durationMs: Math.floor((pcm.length + 15) / 16),
      };
    } finally {
      decoder.free();
    }
  }

  throw new Error("Unsupported audio MIME");
}

let activeWorkers = 0;
const MAX_CONCURRENT_WORKERS = 2;

export async function cleanMedia(raw: Buffer, mime: string): Promise<CleanedMedia | null> {
  if (activeWorkers >= MAX_CONCURRENT_WORKERS) {
    throw new Error("MEDIA_BUSY");
  }
  activeWorkers += 1;
  try {
    return mime.startsWith("audio/") ? await cleanVoice(raw, mime) : await cleanImage(raw, mime);
  } catch {
    return null;
  } finally {
    activeWorkers -= 1;
  }
}
