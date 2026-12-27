import { printable } from "./privacy";
import { templates, type Card } from "./templates";
import { trees } from "./tree";

export function wrap(
  text: string,
  width: number,
  measure: (s: string) => number,
) {
  const result: string[] = [];
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  for (const paragraph of text.replace(/\r\n?/g, "\n").split("\n")) {
    let line = "";
    for (const word of paragraph.split(/(\s+)/u)) {
      if (!word) continue;
      if (measure(line + word) <= width) {
        line += word;
        continue;
      }
      if (line.trim()) result.push(line.trimEnd());
      line = "";
      if (!word.trim()) continue;
      for (const { segment } of segmenter.segment(word)) {
        if (line && measure(line + segment) > width) {
          result.push(line);
          line = "";
        }
        line += segment;
      }
    }
    result.push(line.trimEnd());
  }
  return result;
}

// Cache decoded static /art/ sprites across keepsake opens and Story toggles.
// User attachments (blob:/data:) are never cached across renders.
const staticImageCache = new Map<string, Promise<HTMLImageElement>>();
const loadedFontsBySet = new WeakMap<FontFaceSet, Set<string>>();

function loadStaticImage(src: string): Promise<HTMLImageElement> {
  if (!/^\/art\/[\w./-]+$/.test(src) || src.includes(".."))
    return Promise.reject(Error("Invalid artwork path"));
  const cached = staticImageCache.get(src);
  if (cached) return cached;
  const promise = (async () => {
    const img = new Image();
    img.src = src;
    await img.decode();
    return img;
  })();
  promise.catch(() => staticImageCache.delete(src));
  staticImageCache.set(src, promise);
  return promise;
}

export function warmKeepsakeBackground(kind: Card["kind"]) {
  if (typeof Image === "undefined") return;
  const t = templates[kind];
  const root = "/art/keepsakes/";
  void loadStaticImage(root + t.background).catch(() => {});
  if (t.foreground) void loadStaticImage(root + t.foreground).catch(() => {});
}

async function ensureFont(fontSpec: string, sample: string) {
  const fonts = document.fonts;
  if (!fonts) return;
  let seen = loadedFontsBySet.get(fonts);
  if (!seen) {
    seen = new Set();
    loadedFontsBySet.set(fonts, seen);
  }
  const cacheKey = `${fontSpec}|${sample}`;
  if (seen.has(cacheKey)) return;
  try {
    if (typeof fonts.check === "function" && fonts.check(fontSpec, sample)) {
      seen.add(cacheKey);
      return;
    }
    await fonts.load(fontSpec, sample);
    seen.add(cacheKey);
  } catch {
    // Keep the preferred family for any loaded glyphs. Canvas falls back per glyph.
  }
}

export type Insert = {kind: "image" | "doodle"; url: string};
export async function render(
  card: Card, signal: AbortSignal,
  { story = false, inserts = [] }: { story?: boolean; inserts?: Insert[] } = {},
) {
  const t = templates[card.kind];
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = t.height;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  const hand = t.font === "letter";
  const face = getComputedStyle(document.documentElement)
    .getPropertyValue(hand ? "--font-letter" : "--font-pixel-face")
    .split(",")[0]?.trim();
  const font = (size: number) =>
    (hand ? "600 " : "400 ") +
    size +
    "px " +
    (face || (hand ? "cursive" : "monospace")) +
    ", sans-serif";
  const root = "/art/keepsakes/";
  const groups =
    t.pagination === "trees" && "tree" in card ? trees(card.tree) : [];
  const headings = t
    .headings(card)
    .map((h) => ({ ...h, value: printable(h.value) }));
  const paths = new Set([
    root + t.background,
    ...groups.flat().map((l) => l.src),
  ]);
  if (t.foreground) paths.add(root + t.foreground);
  if (card.kind === "letter") paths.add(card.ornament);
  const images = new Map<string, HTMLImageElement>();
  const fontSample =
    headings.map((h) => h.value).join("") +
    (card.kind === "letter" ? card.text : "") +
    "Nook";
  await Promise.all([
    ensureFont(font(48), fontSample),
    ...Array.from(paths, async (src) => images.set(src, await loadStaticImage(src))),
  ]);
  signal.throwIfAborted();
  const b = t.body;
  ctx.font = font(b?.size ?? 48);
  const lines = b && card.kind === "letter" && card.text.trim()
    ? wrap(printable(card.text).trim().replace(/(?:\r?\n[ \t]*){3,}/g, "\n\n"), t.width, s => ctx.measureText(s).width)
    : [];
  const count = Math.max(1, groups.length);
  // Decode every authorised visual in parallel before exporting. Never send a partial wish.
  const photos: { image: HTMLImageElement; width: number; height: number; top: number }[] = [];
  let mediaHeight = 0;
  if (b && card.kind === "letter") {
    if (!lines.length && !inserts.length) return [];
    const decoded = await Promise.all(
      inserts.map(async ({ url }) => {
        if (!/^(blob:|data:image\/(png|jpeg|webp);base64,)/.test(url)) throw Error("Local image required");
        const img = new Image();
        img.src = url;
        await img.decode();
        return img;
      })
    );
    signal.throwIfAborted();
    for (const img of decoded) {
      const scale = Math.min(732 / img.naturalWidth, 690 / img.naturalHeight);
      const width = Math.round(img.naturalWidth * scale);
      const height = Math.round(img.naturalHeight * scale);
      photos.push({ image: img, width, height, top: 342 + lines.length * b.leading + mediaHeight });
      mediaHeight += height + 102;
    }
  }
  const extra = b ? Math.max(0, lines.length + Math.ceil(mediaHeight / b.leading) - b.rows) * b.leading : 0;
  if (extra) {
    canvas.height += extra;
    ctx.imageSmoothingEnabled = false;
  }
  const files: File[] = [];
  async function save(index: number) {
    signal.throwIfAborted();
    const useStory = story && !hand && card.kind !== "invitation";
    const output = useStory ? document.createElement("canvas") : canvas;
    if (useStory) {
      output.width = 1080;
      output.height = 1920;
      const frame = output.getContext("2d")!;
      frame.fillStyle = "#191435";
      frame.fillRect(0, 0, 1080, 1920);
      frame.drawImage(canvas, 0, (1920 - canvas.height) / 2);
    }
    const blob = await new Promise<Blob>((resolve, reject) =>
      output.toBlob(v => v ? resolve(v) : reject(Error("PNG failed")), "image/png"),
    );
    const name = "nook-" + card.kind + "-" + String(index + 1).padStart(2, "0") + ".png";
    files.push(new File([blob], name, {type: "image/png"}));
  }
  ctx.textBaseline = "middle";
  const ink = hand ? "#532d36" : "#fff4da";
  function label(
    value: string,
    y: number,
    size: number,
    color = ink,
    align: CanvasTextAlign = "center",
    center = 540,
    width = t.width,
  ) {
    ctx.fillStyle = color;
    ctx.direction = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(
      value,
    )
      ? "rtl"
      : "ltr";
    ctx.textAlign = align;
    ctx.font = font(size);
    // Bound single-line labels independently of the fixed-size message body.
    while (size > 32 && ctx.measureText(value).width > width)
      ctx.font = font(--size);
    const x =
      align === "center"
        ? center
        : 540 + ((ctx.direction === "rtl" ? 1 : -1) * t.width) / 2;
    ctx.fillText(value, x, y, width);
  }
  // At 360 CSS px each art pixel spans two screen pixels. Rasterize all
  // sprites together, then enlarge exactly once. Type stays on the print grid.
  const pixel = t.pixel;
  const scene = document.createElement("canvas");
  scene.width = canvas.width / pixel;
  scene.height = t.height / pixel;
  const art = scene.getContext("2d")!;
  art.imageSmoothingEnabled = false;
  for (let i = 0; i < count; i++) {
    signal.throwIfAborted();
    art.drawImage(images.get(root + t.background)!, 0, 0, scene.width, scene.height);
    if (b && card.kind === "letter") {
      const size = 23;
      art.drawImage(
        images.get(card.ornament)!,
        132,
        Math.round(b.ornamentY / pixel - size / 2),
        size,
        size,
      );
    }
    if (t.tree) {
      const scale = t.tree.size / (256 * pixel);
      const bottom = t.tree.ground / pixel;
      for (const layer of groups[i]!) {
        const size = Math.round(layer.size * scale);
        art.drawImage(
          images.get(layer.src)!,
          Math.round(scene.width / 2 + (layer.x - 128) * scale),
          Math.round(bottom + (layer.y - 248) * scale),
          size,
          size,
        );
      }
    }
    if (t.foreground) {
      art.drawImage(images.get(root + t.foreground)!, 0, 0, scene.width, scene.height);
    }
    if (extra && b) {
      // Repeat a ruled strip between the stamp and envelope. Neither end is stretched.
      const seam = 58;
      const row = b.leading / pixel;
      const strip = (src: number, dest: number, height: number) =>
        ctx.drawImage(scene, 0, src, scene.width, height, 0, dest * pixel, canvas.width, height * pixel);
      strip(0, 0, seam);
      for (let y = 0; y < extra / pixel; y += row) strip(seam, seam + y, row);
      strip(seam, seam + extra / pixel, scene.height - seam);
    } else {
      ctx.drawImage(scene, 0, 0, canvas.width, canvas.height);
    }
    for (const h of headings) {
      // Balance long names over the available title space before squeezing glyphs.
      ctx.font = font(32);
      const measure = (s: string) => ctx.measureText(s).width;
      if (h.rows && measure(h.value) > t.width) {
        const rows = wrap(h.value, t.width, measure);
        const limit = h.rows;
        if (rows.length <= limit) {
          rows.forEach((row, j) =>
            label(row, h.y + (j - (rows.length - 1) / 2) * 41, 32, h.color, "center", h.x),
          );
          continue;
        }
      }
      label(h.value, h.y + (h.footer ? extra : 0), h.size, h.color, "center", h.x, h.width);
    }
    if (b && card.kind === "letter") {
      lines.forEach((line, j) => label(line, b.top + j * b.leading, b.size, ink, "start"));
      for (const {image, width, height, top} of photos) {
        const left = Math.round((canvas.width - width) / 2);
        ctx.fillStyle = "#c69969";
        ctx.fillRect(left - 15, top - 12, width + 36, height + 42);
        ctx.fillStyle = "#fffdf6";
        ctx.fillRect(left - 18, top - 18, width + 36, height + 42);
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(image, left, top, width, height);
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = "#e9bb69cc";
        ctx.fillRect(465, top - 33, 150, 36);
      }
    }
    if (count > 1 && t.counter) {
      label((i + 1) + " / " + count, t.counter.y, hand ? 32 : 23, t.counter.color, "center", t.counter.x);
    }
    await save(i);
  }

  canvas.width = 0;
  return files;
}
