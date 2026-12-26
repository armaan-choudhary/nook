import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { Keepsake } from "./Keepsake";
import { render as paint } from "./render";

vi.mock("./render", () => ({
  render: vi.fn(async () => [new File(["png"], "letter.png")]),
}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("keeps an anonymous wish anonymous and respects confirmation and excerpt selection", async () => {
  vi.stubGlobal("URL", {
    createObjectURL: () => "blob:preview",
    revokeObjectURL: vi.fn(),
  });
  const share = vi.fn();
  Object.defineProperty(navigator, "share", {
    value: share,
    configurable: true,
  });
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  render(
    <Keepsake
      card={{
        kind: "letter",
        text: "Winter stars",
        to: "Zoë",
        ornament: "/star.png",
      }}
    />,
  );
  fireEvent.click(screen.getByText(/Create/));
  expect(screen.queryByText(/Show sender/)).toBeNull();
  fireEvent.click(await screen.findByText("Share image"));
  expect(confirm).toHaveBeenCalled();
  expect(share).not.toHaveBeenCalled();
  const input = screen.getByRole("textbox") as HTMLTextAreaElement;
  input.setSelectionRange(7, 12);
  fireEvent.select(input);
  await waitFor(() =>
    expect(vi.mocked(paint).mock.calls.at(-1)?.[0]).toMatchObject({
      text: "stars",
    }),
  );
  expect(vi.mocked(paint).mock.calls.at(-1)?.[0]).not.toHaveProperty("to");
  confirm.mockReturnValue(true);
  fireEvent.click(await screen.findByText("Share image"));
  expect(share).toHaveBeenCalledWith({ files: [expect.any(File)] });
  Reflect.deleteProperty(navigator, "share");
});

it("only includes individually selected media and keeps voice notes out of the render request", async () => {
  vi.stubGlobal("URL", {createObjectURL: () => "blob:preview", revokeObjectURL: vi.fn()});
  render(<Keepsake
    card={{kind:"letter", text:"Hello", ornament:"/star.png"}}
    voice
    media={[{kind:"image",url:"blob:photo"},{kind:"doodle",url:"blob:drawing"}]}
  />);
  fireEvent.click(screen.getByText(/Create/));
  await screen.findByText("Save PNG");
  expect(screen.getByText(/Voice notes stay private/)).toBeTruthy();
  const options = () => vi.mocked(paint).mock.calls.at(-1)?.[2];
  expect(options()?.inserts).toEqual([]);
  fireEvent.click(screen.getByLabelText(/Include doodle/));
  await waitFor(() => expect(options()?.inserts).toEqual([{kind:"doodle",url:"blob:drawing"}]));
  fireEvent.click(screen.getByLabelText(/Include doodle/));
  await waitFor(() => expect(options()?.inserts).toEqual([]));
});
