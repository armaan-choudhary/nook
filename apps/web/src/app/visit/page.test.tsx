import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createFixtureApiClient } from "@/fixtures/fixtureApiClient";
import { useApi, type ApiContextValue } from "@/api/ApiProvider";
import VisitPage from "./page";

vi.mock("@/api/ApiProvider", () => ({ useApi: vi.fn() }));
vi.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ isAuthenticated: false }) }));
vi.mock("@/components/Snowfall", () => ({ Snowfall: () => null }));
vi.mock("@/components/TreeScene", () => ({ TreeScene: () => null }));
vi.mock("@/components/playGentleChime", () => ({ playGentleChime: vi.fn() }));

afterEach(cleanup);

function openLink() {
  window.history.replaceState(null, "", "/visit#token=tok_tree_aarav");
  fireEvent(window, new HashChangeEvent("hashchange"));
}

it("keeps a new draft open when an earlier send finishes on the same invitation", async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  const client = createFixtureApiClient(() => null);
  vi.mocked(useApi).mockReturnValue({ client, bootstrap: null } as ApiContextValue);
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  const submit = client.submitWish.bind(client);
  const send = vi.spyOn(client, "submitWish").mockImplementation(async input => {
    const receipt = await submit(input);
    await pending;
    return receipt;
  });
  openLink();
  render(<VisitPage />);
  async function compose(text: string) {
    fireEvent.click(await screen.findByText("Hang a wish"));
    fireEvent.click(screen.getAllByRole("radio")[0]!);
    fireEvent.click(screen.getByText("Write your wish"));
    fireEvent.change(screen.getByLabelText("Your wish"), { target: { value: text } });
  }
  await compose("First wish");
  fireEvent.click(screen.getByRole("switch"));
  fireEvent.click(screen.getByText("Preview wish"));
  fireEvent.click(screen.getByText("Hang on tree"));
  await waitFor(() => expect(send).toHaveBeenCalledOnce());
  openLink();
  await compose("New draft");
  await act(async () => { finish(); await send.mock.results[0]!.value; });
  expect(screen.queryByText(/Your wish is hanging/)).toBeNull();
  expect(screen.getByDisplayValue("New draft")).toBeTruthy();
});

it("does not carry an expired invitation warning into a retryable visit", async () => {
  const client = createFixtureApiClient(() => null);
  vi.mocked(useApi).mockReturnValue({ client, bootstrap: null } as ApiContextValue);
  window.history.replaceState(null, "", "/visit#token=expired");
  render(<VisitPage />);
  await screen.findByText("This invitation isn’t active");
  vi.spyOn(client, "visitTree").mockRejectedValueOnce(new TypeError("offline"));
  openLink();
  await screen.findByRole("alert");
  expect(screen.queryByText("This invitation isn’t active")).toBeNull();
  fireEvent.click(screen.getByText("Try again"));
  await screen.findByText("Hang a wish");
  expect(screen.queryByRole("alert")).toBeNull();
});

it("recovers the initial visit on reconnect after the fragment is cleared", async () => {
  const client = createFixtureApiClient(() => null);
  vi.mocked(useApi).mockReturnValue({ client, bootstrap: null } as ApiContextValue);
  const visit = vi.spyOn(client, "visitTree").mockRejectedValueOnce(new TypeError("offline"));
  openLink();
  render(<VisitPage />);
  await screen.findByRole("alert");
  expect(window.location.hash).toBe("");
  fireEvent(window, new Event("online"));
  await screen.findByText("Hang a wish");
  expect(visit).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("lets a guest hang another wish directly from the confirmation card with a fresh draft and key", async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  const client = createFixtureApiClient(() => null);
  vi.mocked(useApi).mockReturnValue({ client, bootstrap: null } as ApiContextValue);
  const send = vi.spyOn(client, "submitWish");
  openLink();
  render(<VisitPage />);

  const hangButton = await screen.findByText("Hang a wish");
  const initialCount = Number(screen.getByText(/^\d+ wishes$/).textContent!.split(" ")[0]);
  fireEvent.click(hangButton);
  fireEvent.click(screen.getAllByRole("radio")[0]!);
  fireEvent.click(screen.getByText("Write your wish"));
  fireEvent.change(screen.getByLabelText("Your wish"), { target: { value: "First wish" } });
  fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Sam" } });
  fireEvent.click(screen.getByText("Preview wish"));
  fireEvent.click(screen.getByText("Hang on tree"));
  await screen.findByText(/Your wish is hanging/);
  expect(screen.getByText(`${initialCount + 1} wishes`)).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Hang another wish" }));
  fireEvent.click(screen.getAllByRole("radio")[1]!);
  fireEvent.click(screen.getByText("Write your wish"));
  expect((screen.getByLabelText("Your wish") as HTMLTextAreaElement).value).toBe("");
  expect((screen.getByLabelText("Your name") as HTMLInputElement).value).toBe("");
  fireEvent.change(screen.getByLabelText("Your wish"), { target: { value: "Second wish" } });
  fireEvent.click(screen.getByRole("switch"));
  fireEvent.click(screen.getByText("Preview wish"));
  fireEvent.click(screen.getByText("Hang on tree"));
  await screen.findByText(/Your wish is hanging/);
  expect(screen.getByText(`${initialCount + 2} wishes`)).toBeTruthy();

  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[0]![0].idempotencyKey).not.toBe(send.mock.calls[1]![0].idempotencyKey);
  expect(send.mock.calls[1]![0]).toMatchObject({
    text: "Second wish",
    senderMode: "anonymous",
  });
  expect(send.mock.calls[1]![0]).not.toHaveProperty("senderLabel");
});

it("hides Hang another wish when the tree reaches maxOrnamentsPerTree", async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  const client = createFixtureApiClient(() => null);
  const baseVisit = await client.visitTree({ token: "tok_tree_aarav" });
  const limit = baseVisit.ornaments.length + 1;
  const visitTree = client.visitTree.bind(client);
  vi.spyOn(client, "visitTree").mockImplementation(async input => {
    const res = await visitTree(input);
    return res.ornaments.length >= limit ? { ...res, canContribute: false } : res;
  });
  vi.mocked(useApi).mockReturnValue({
    client,
    bootstrap: { limits: { maxOrnamentsPerTree: limit, maxWishLength: 400, maxGuestNameLength: 40, refreshSeconds: 30 } },
  } as ApiContextValue);
  openLink();
  render(<VisitPage />);

  fireEvent.click(await screen.findByText("Hang a wish"));
  fireEvent.click(screen.getAllByRole("radio")[0]!);
  fireEvent.click(screen.getByText("Write your wish"));
  fireEvent.change(screen.getByLabelText("Your wish"), { target: { value: "Final wish" } });
  fireEvent.click(screen.getByRole("switch"));
  fireEvent.click(screen.getByText("Preview wish"));
  fireEvent.click(screen.getByText("Hang on tree"));
  await screen.findByText(/Your wish is hanging/);
  expect(screen.getByText(`${limit} wishes`)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Hang another wish" })).toBeNull();
});
