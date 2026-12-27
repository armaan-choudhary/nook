import { afterEach, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { render, wrap } from "./render";
import { printable } from "./privacy";
import { DEFAULT_SCENE_MANIFEST as manifest } from "@/art/manifest";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "fonts");
});

it("keeps grapheme clusters and intentional blank lines intact", () => {
  const family = "👩🏾‍👩🏻‍👦🏼";
  const measure = (s: string) => [...new Intl.Segmenter().segment(s)].length;
  expect(wrap(family.repeat(5) + "\r\n\nÁ雪", 2, measure)).toEqual([
    family + family,
    family + family,
    family,
    "",
    "Á雪",
  ]);
  expect(wrap("      abcdef", 3, (s) => s.length)).toEqual(["abc", "def"]);
});

it("removes pasted Nook invitation credentials before selecting an excerpt", () => {
  for (const url of [
    "/visit#token=secret",
    "https://example.com/exchange/join#token=secret",
    "Bearer secret",
  ]) {
    expect(printable("Hello " + url)).not.toContain("secret");
  }
});

it("stitches long letters and visual attachments onto one sheet and fails closed on missing sprites", async () => {
  const ctx = {
    imageSmoothingEnabled: true,
    fillText: vi.fn(),
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    measureText: (s: string) => ({ width: s.length * 24 }),
  };
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: { load: vi.fn().mockRejectedValueOnce(new Error("Offline")).mockResolvedValue([]) },
  });
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      naturalWidth = 800;
      naturalHeight = 400;
      async decode() {
        if (this.src === "blob:local") return;
        if (!existsSync("public" + this.src)) throw Error("missing");
      }
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    ctx as unknown as CanvasRenderingContext2D,
  );
  const heights: number[] = [];
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
    this: HTMLCanvasElement,
    done,
    type,
  ) {
    expect([this.width, type]).toEqual([1080, "image/png"]);
    heights.push(this.height);
    done(new Blob(["page"], { type }));
  });
  const signal = new AbortController().signal;
  const letter = {
    kind: "letter" as const,
    text: Array(24).fill("नमस्ते 🎄").join("\n"),
    ornament: "/art/nook/runtime/ornaments/heart.png",
  };
  expect(await render(letter, signal)).toHaveLength(1);
  expect(ctx.fillText.mock.calls.filter(([s]) => s === "नमस्ते 🎄")).toHaveLength(
    24,
  );
  expect(ctx.imageSmoothingEnabled).toBe(false);
  expect(ctx.drawImage).toHaveBeenCalledWith(
    expect.objectContaining({ width: 180, height: 228 }), 0, 0, 180, 58, 0, 0, 1080, 348,
  );
  await expect(
    render({ ...letter, ornament: "/art/missing.png" }, signal),
  ).rejects.toThrow();
  const name = "Zoë 雪 🎄".repeat(4);
  for (const kind of ["portrait", "invitation"] as const) {
    await render(
      {
        kind,
        name,
        season: "2026",
        tree: { manifest, lights: true, style: "tree.spruce", ornaments: [] },
      },
      signal,
    );
  }
  await render({ kind: "ticket", name, deadline: "Dec 24" }, signal);
  expect(
    ctx.fillText.mock.calls.every(
      ([, , y, w]) => y > 60 && y < 2448 && w <= 900,
    ),
  ).toBe(true);
  expect(heights).toEqual([2448,1296,1332,576]);

  const note = {...letter,text:"One line"};
  const files = await render(note, signal, {inserts:[
    {kind:"image",url:"blob:local"}, {kind:"doodle",url:"blob:local"},
  ]});
  expect(files).toHaveLength(1);
  expect(heights.at(-1)).toBe(1728);
  expect(ctx.drawImage).toHaveBeenCalledWith(expect.objectContaining({src:"blob:local"}),174,414,732,366);
  expect(ctx.drawImage).toHaveBeenCalledWith(expect.objectContaining({src:"blob:local"}),174,882,732,366);
  await expect(render(note,signal,{inserts:[{kind:"image",url:"https://example.com/secret"}]})).rejects.toThrow("Local image required");
});
