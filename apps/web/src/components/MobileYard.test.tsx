import { fireEvent, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DEFAULT_SCENE_MANIFEST } from "@/art/manifest";
import { TreeScene, portraitTree } from "./TreeScene";

vi.mock("./Snowfall", () => ({ Snowfall: () => null }));

it("keeps the topper below the header and the platform above the dock", () => {
  for (const width of [320, 340, 360, 375, 390, 410, 430, 480, 560, 640, 720, 768]) {
    for (const height of [Math.max(width, 520), Math.max(width, 680), 844, 1024, 1180]) {
      for (const [top, bottom] of [[0, 0], [44, 34]] as const) {
        const { size, ground } = portraitTree(width, height, top, bottom);
        expect(ground - size * 1.04).toBeGreaterThan(100 + top);
        expect(ground + size * 0.09).toBeLessThan(height - bottom - 100);
        expect(size * 0.9).toBeLessThan(width);
      }
    }
  }
});

it("keeps owner actions operable, hides them from visitors and restores sprites on failure", () => {
  vi.stubGlobal("innerWidth", 390);
  vi.stubGlobal("innerHeight", 844);
  try {
    const props = {
      manifest: DEFAULT_SCENE_MANIFEST, treeStyleId: "spruce", ornaments: [],
      onSelectOrnament: vi.fn(), onOpenWishes: vi.fn(), gifts: [{id: "a", styleId: "pine", name: "Fixture"}],
    };
    const { container, rerender } = render(<TreeScene {...props} isGuestView={false} />);
    const button = container.querySelector<HTMLButtonElement>(".nook-yard--left button")!;
    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    expect(props.onOpenWishes).toHaveBeenCalledOnce();
    expect(container.querySelector(".nook-scene-gift")).toBeTruthy();
    rerender(<TreeScene {...props} isGuestView />);
    expect(container.querySelector(".nook-yard--left button, .nook-scene-gift")).toBeNull();
    fireEvent.error(container.querySelector(".nook-mobile-base")!);
    expect(container.querySelector('img[src$="mailbox.png"]')).toBeTruthy();
  } finally {
    vi.unstubAllGlobals();
  }
});
