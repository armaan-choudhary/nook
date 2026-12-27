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

async function image(src: string) {
  if (!/^\/art\/[\w./-]+$/.test(src) || src.includes(".."))
    throw Error("Invalid artwork path");
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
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
  let face = getComputedStyle(document.documentElement)
    .getPropertyValue(hand ? "--font-letter" : "--font-pixel-face")
    .trim();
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
  if (card.kind === "letter" && inserts.length) {
    paths.add(root + "insert.webp");
    paths.add(root + "tape.webp");
  }
  if (t.foreground) paths.add(root + t.foreground);
  if (card.kind === "letter") paths.add(card.ornament);
  const images = new Map<string, HTMLImageElement>();
  await Promise.all([
    document.fonts.load(
      font(48),
      headings.map((h) => h.value).join("") +
        (card.kind === "letter" ? card.text : "") +
        "Nook",
    ).catch(() => {
      // Measure and draw with the same fallback if the web font is offline.
      face = hand ? "cursive" : "monospace";
    }),
    ...Array.from(paths, async (src) => images.set(src, await image(src))),
  ]);
  signal.throwIfAborted();
  const b = t.body;
  ctx.font = font(b?.size ?? 48);
  const lines =
    b && card.kind === "letter"
      ? wrap(printable(card.text), t.width, (s) => ctx.measureText(s).width)
      : [];
  const pages = card.kind === "letter" && !card.text.trim() ? 0 : Math.max(
    1,
    groups.length,
    b ? Math.ceil(lines.length / b.rows) : 0,
  );
  const count = pages + (hand ? inserts.length : 0);
  if (!count) return [];
  const files: File[] = [];
  async function save(index: number) {
    signal.throwIfAborted();
    const output = story ? document.createElement("canvas") : canvas;
    if (story) {
      output.width = 1080;
      output.height = 1920;
      const frame = output.getContext("2d")!;
      frame.fillStyle = "#191435";
      frame.fillRect(0, 0, 1080, 1920);
      if (card.kind === "invitation") {
        // Keep the lower centre clear for a tappable sticker in the Story app.
        for (let i = 0; i < 96; i++) {
          const x = ((i * 71) % 180) * 6;
          const y = ((i * 113) % 320) * 6;
          if (x > 114 && x < 966 && y > 1392 && y < 1692) continue;
          frame.fillStyle = i % 4 ? "#867abe" : "#ffdc85";
          frame.fillRect(x, y, 6, 6);
          if (i % 8 === 0) {
            frame.fillRect(x - 12, y, 30, 6);
            frame.fillRect(x, y - 12, 6, 30);
          }
        }
        frame.drawImage(canvas, 45, 156, 990, 1221);
      } else {
        frame.drawImage(canvas, 0, (1920 - canvas.height) / 2);
      }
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
  scene.height = canvas.height / pixel;
  const art = scene.getContext("2d")!;
  art.imageSmoothingEnabled = false;
  for (let i = 0; i < pages; i++) {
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
    ctx.drawImage(scene, 0, 0, canvas.width, canvas.height);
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
      label(h.value, h.y, h.size, h.color, "center", h.x, h.width);
    }
    if (b && card.kind === "letter") {
      lines
        .slice(i * b.rows, (i + 1) * b.rows)
        .forEach((line, j) =>
          label(line, b.top + j * b.leading, b.size, ink, "start"),
        );
    }
    if (count > 1 && t.counter) {
      label((i + 1) + " / " + count, t.counter.y, hand ? 32 : 23, t.counter.color, "center", t.counter.x);
    }
    await save(i);
  }

  // Only already-authorized local pixels enter the export. Preserve the entire
  // original composition and discard metadata by drawing onto a fresh frame.
  for (let i = pages; i < count; i++) {
    signal.throwIfAborted();
    const {url, kind} = inserts[i - pages]!;
    if (!/^(blob:|data:image\/(png|jpeg|webp);base64,)/.test(url)) throw Error("Local image required");
    const media = new Image();
    media.src = url;
    await media.decode();
    canvas.height = templates.portrait.height;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(images.get(root + "insert.webp")!, 0, 0, 1080, canvas.height);
    const scale = Math.min(960 / media.naturalWidth, 888 / media.naturalHeight);
    const w = Math.round(media.naturalWidth * scale);
    const h = Math.round(media.naturalHeight * scale);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(media, (1080-w)/2, 162+(888-h)/2, w, h);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(images.get(root + "tape.webp")!, 0, 0, 1080, canvas.height);
    ctx.textBaseline = "middle";
    label(kind === "image" ? "A photo for you" : "A doodle for you", 1146, 64);
    label((i + 1) + " / " + count, 1230, 36);
    await save(i);
  }
  canvas.width = 0;
  return files;
}
