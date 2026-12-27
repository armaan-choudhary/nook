import { beforeEach, afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { Keepsake } from "./Keepsake";
import { render as paint } from "./render";

vi.mock("./render", () => ({
  render: vi.fn(async () => [new File(["png"], "letter.png")]),
  warmKeepsakeBackground: vi.fn(),
}));
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("shares one complete image directly while preserving anonymity and excluding audio", async () => {
  vi.stubGlobal("URL", { createObjectURL: () => "blob:preview", revokeObjectURL: vi.fn() });
  const share = vi.fn();
  Object.defineProperty(navigator, "share", { value: share, configurable: true });
  const media = [
    {kind: "image" as const, url: "blob:photo"},
    {kind: "doodle" as const, url: "blob:drawing"},
  ];
  render(<Keepsake
    card={{kind:"letter", text:"Winter stars", to:"Zoë", ornament:"/star.png"}}
    voice media={media}
  />);
  fireEvent.click(screen.getByText("Save as keepsake"));
  fireEvent.click(await screen.findByText("Share image"));
  expect(screen.queryByText("Personalise")).toBeNull();
  expect(screen.getByText(/Voice notes stay private/)).toBeTruthy();
  const [card, , options] = vi.mocked(paint).mock.calls.at(-1)!;
  expect(card).toMatchObject({ text: "Winter stars", to: "Zoë" });
  expect(card).not.toHaveProperty("from");
  expect(options?.inserts).toEqual(media);
  expect(share).toHaveBeenCalledWith({ files: [expect.any(File)] });
  Reflect.deleteProperty(navigator, "share");
});
