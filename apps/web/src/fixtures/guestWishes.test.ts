import { afterEach, expect, it } from "vitest";
import { createFixtureApiClient, resetFixtureStore, setFixtureClockOffsetMs } from "./fixtureApiClient";

const guest = createFixtureApiClient(() => null);
const token = "tok_tree_aarav";
const send = (idempotencyKey: string) => guest.submitWish({
  treeToken: token, styleId: "heart", text: "Snow", senderMode: "anonymous", idempotencyKey,
});

afterEach(resetFixtureStore);

it("closes the guest tree at capacity and preserves the last receipt", async () => {
  const { limits } = await guest.getBootstrap();
  const initial = await guest.visitTree({ token });
  for (let i = initial.ornaments.length; i < limits.maxOrnamentsPerTree - 1; i++) {
    await send(String(i));
  }
  expect((await guest.visitTree({ token })).canContribute).toBe(true);
  const last = await send("last");
  expect((await guest.visitTree({ token })).canContribute).toBe(false);
  await expect(send("last")).resolves.toEqual(last);
  await expect(send("extra")).rejects.toMatchObject({ status: 422, code: "LIMIT_REACHED" });
});

it("rejects submissions after cutoff like the service", async () => {
  setFixtureClockOffsetMs(8 * 86400000);
  await expect(send("late")).rejects.toMatchObject({ status: 404, code: "RESOURCE_UNAVAILABLE" });
  await expect(
    guest.createWishUploadGrant({
      treeToken: token, kind: "image", mediaType: "image/png", sizeBytes: 100, idempotencyKey: "late-upload",
    })
  ).rejects.toMatchObject({ status: 404, code: "RESOURCE_UNAVAILABLE" });
});

it("rejects invalid wish inputs with 422 INVALID_INPUT like the service", async () => {
  await expect(
    guest.submitWish({
      treeToken: token, styleId: "heart", text: "   ", senderMode: "anonymous", idempotencyKey: "blank",
    })
  ).rejects.toMatchObject({ status: 422, code: "INVALID_INPUT" });
  await expect(
    guest.submitWish({
      treeToken: token, styleId: "heart", text: "x".repeat(401), senderMode: "anonymous", idempotencyKey: "long",
    })
  ).rejects.toMatchObject({ status: 422, code: "INVALID_INPUT" });
  await expect(
    guest.submitWish({
      treeToken: token, styleId: "heart", text: "Hello", senderMode: "named", idempotencyKey: "unnamed",
    })
  ).rejects.toMatchObject({ status: 422, code: "INVALID_INPUT" });
});
