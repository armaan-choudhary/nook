import { beforeEach, describe, expect, it } from "vitest";
import { ApiError } from "@/api/client";
import {
  FIXTURE_ACCOUNTS,
  createFixtureApiClient,
  resetFixtureStore,
  setFixtureClockOffsetMs,
} from "./fixtureApiClient";

describe("fixtureApiClient", () => {
  beforeEach(() => {
    resetFixtureStore();
  });

  it("enforces idempotency key reuse and conflict on submitWish", async () => {
    let activeUser: string | null = "u_aarav";
    const client = createFixtureApiClient(() => activeUser);

    const tree = await client.getMeTree("winter_2026");
    expect(tree.tree?.id).toBe("tree_aarav");

    const link = await client.issueTreeLink("tree_aarav", {
      expectedVersion: tree.tree!.version,
      idempotencyKey: "idk_link_1",
    });
    const token = link.shareUrl.split("#token=")[1]!;

    activeUser = null;
    const first = await client.submitWish({
      treeToken: token,
      styleId: "penguin",
      text: "Warm winter wishes!",
      senderMode: "named",
      senderLabel: "Guest",
      idempotencyKey: "idk_wish_1",
    });

    const replay = await client.submitWish({
      treeToken: token,
      styleId: "penguin",
      text: "Warm winter wishes!",
      senderMode: "named",
      senderLabel: "Guest",
      idempotencyKey: "idk_wish_1",
    });
    expect(replay).toEqual(first);

    await expect(
      client.submitWish({
        treeToken: token,
        styleId: "penguin",
        text: "Different wish text",
        senderMode: "named",
        senderLabel: "Guest",
        idempotencyKey: "idk_wish_1",
      })
    ).rejects.toMatchObject({
      status: 409,
      code: "KEY_REUSED",
    });
  });

  it("keeps newly delivered anonymous wishes private until release", async () => {
    const guest = createFixtureApiClient(() => null);
    const owner = createFixtureApiClient(() => "u_aarav");
    const token = "tok_tree_aarav";
    const receipt = await guest.submitWish({
      treeToken: token, styleId: "bell", senderMode: "anonymous", senderLabel: "Ignored",
      text: "A sealed winter wish", idempotencyKey: "anonymous-bell",
    });
    expect(Object.keys(receipt.ornament).sort()).toEqual(["id", "placementKey", "styleId"]);
    const visit = await guest.visitTree({ token });
    expect(visit.ornaments.at(-1)).toEqual(receipt.ornament);
    const { ornaments } = await owner.getMeTree("winter_2026");
    const wish = ornaments.find(item => item.id === receipt.ornament.id)!;
    expect(wish).toMatchObject({ isAnonymous: true, senderLabel: null, state: "sealed" });
    expect(wish).not.toHaveProperty("text");
    await expect(owner.getWish(visit.treeId, wish.wishId)).rejects.toMatchObject({ code: "SEALED" });
    setFixtureClockOffsetMs(8 * 86400000);
    await expect(owner.getWish(visit.treeId, wish.wishId)).resolves.toMatchObject({
      text: "A sealed winter wish", senderLabel: null,
    });
  });

  it("enforces 423 SEALED before revealAt and unlocks after clock offset", async () => {
    const client = createFixtureApiClient(() => "u_aarav");
    const tree = await client.getMeTree("winter_2026");

    const sealedOrnament = tree.ornaments.find((o) => o.state === "sealed");
    const revealableOrnament = tree.ornaments.find((o) => o.state === "revealable");
    expect(sealedOrnament).toBeDefined();
    expect(revealableOrnament).toBeDefined();

    await expect(client.getWish("tree_aarav", sealedOrnament!.wishId)).rejects.toMatchObject({
      status: 423,
      code: "SEALED",
    });

    const openedNow = await client.getWish("tree_aarav", revealableOrnament!.wishId);
    expect(openedNow.text.length).toBeGreaterThan(0);

    setFixtureClockOffsetMs(8 * 24 * 60 * 60 * 1000);
    const unlocked = await client.getWish("tree_aarav", sealedOrnament!.wishId);
    expect(unlocked.wishId).toBe(sealedOrnament!.wishId);
    expect(unlocked.text.length).toBeGreaterThan(0);
  });

  it("returns zero-leakage guest projection on visitTree and 404 when revoked", async () => {
    let activeUser: string | null = "u_aarav";
    const client = createFixtureApiClient(() => activeUser);

    const guestBeforeRevoke = await client.visitTree({ token: "tok_tree_aarav" });
    expect(guestBeforeRevoke.treeId).toBe("tree_aarav");
    expect(guestBeforeRevoke.ornaments.length).toBe(3);

    for (const ornament of guestBeforeRevoke.ornaments) {
      expect(Object.keys(ornament).sort()).toEqual(["id", "placementKey", "styleId"]);
      expect("text" in ornament).toBe(false);
      expect("senderLabel" in ornament).toBe(false);
      expect("wishId" in ornament).toBe(false);
    }
    expect("exchanges" in guestBeforeRevoke).toBe(false);

    const tree = await client.getMeTree("winter_2026");
    await client.revokeTreeLink("tree_aarav", {
      expectedVersion: tree.tree!.version,
      idempotencyKey: "idk_revoke_1",
    });

    activeUser = null;
    await expect(client.visitTree({ token: "tok_tree_aarav" })).rejects.toMatchObject({
      status: 404,
      code: "RESOURCE_UNAVAILABLE",
    });
  });

  it("repairs 6-person exchange on leave when no locked edge is incident", async () => {
    let activeUser: string | null = "u_aarav";
    const client = createFixtureApiClient(() => activeUser);

    const detailBefore = await client.getExchange("ex_winter_6");
    expect(detailBefore.roster).toHaveLength(6);
    expect(detailBefore.phase).toBe("drawn");

    const aaravBefore = await client.getAssignment("ex_winter_6");
    expect(aaravBefore.recipientDisplayName).toBe("Diya");

    // Kabir locks his assignment (Kabir -> Meera). Diya leaving does NOT touch Kabir's lock.
    activeUser = "u_kabir";
    const kabirBefore = await client.getAssignment("ex_winter_6");
    await client.lockAssignment("ex_winter_6", {
      expectedVersion: detailBefore.version,
      assignmentRevision: kabirBefore.assignmentRevision,
      idempotencyKey: "idk_lock_kabir",
    });

    // Diya leaves (Aarav -> Diya -> Kabir)
    activeUser = "u_diya";
    const leaveRes = await client.leaveExchange("ex_winter_6", {
      expectedVersion: detailBefore.version,
      idempotencyKey: "idk_leave_diya",
    });
    expect(leaveRes).toEqual({ left: true });

    // Aarav should now be spliced to Kabir with needsReview = true and bumped assignmentRevision
    activeUser = "u_aarav";
    const detailAfter = await client.getExchange("ex_winter_6");
    expect(detailAfter.phase).toBe("drawn");
    expect(detailAfter.roster).toHaveLength(5);

    const aaravAfter = await client.getAssignment("ex_winter_6");
    expect(aaravAfter.recipientDisplayName).toBe("Kabir");
    expect(aaravAfter.needsReview).toBe(true);
    expect(aaravAfter.assignmentRevision).not.toBe(aaravBefore.assignmentRevision);

    // Stale assignmentRevision must be rejected with 409 ASSIGNMENT_CHANGED
    await expect(
      client.lockAssignment("ex_winter_6", {
        expectedVersion: detailAfter.version,
        assignmentRevision: aaravBefore.assignmentRevision,
        idempotencyKey: "idk_lock_stale",
      })
    ).rejects.toMatchObject({
      status: 409,
      code: "ASSIGNMENT_CHANGED",
    });
  });

  it("pauses 6-person exchange when leaving breaks an incident locked edge", async () => {
    let activeUser: string | null = "u_aarav";
    const client = createFixtureApiClient(() => activeUser);

    const detail = await client.getExchange("ex_winter_6");
    const aaravAssignment = await client.getAssignment("ex_winter_6");

    // Aarav locks his assignment to Diya
    await client.lockAssignment("ex_winter_6", {
      expectedVersion: detail.version,
      assignmentRevision: aaravAssignment.assignmentRevision,
      idempotencyKey: "idk_lock_aarav",
    });

    // Diya leaves -> locked edge Aarav -> Diya is incident to Diya -> group pauses!
    activeUser = "u_diya";
    await client.leaveExchange("ex_winter_6", {
      expectedVersion: detail.version,
      idempotencyKey: "idk_leave_diya_pause",
    });

    activeUser = "u_aarav";
    const detailPaused = await client.getExchange("ex_winter_6");
    expect(detailPaused.phase).toBe("paused");

    await expect(
      client.markPurchased("ex_winter_6", {
        expectedVersion: detailPaused.version,
        assignmentRevision: aaravAssignment.assignmentRevision,
        idempotencyKey: "idk_purchase_paused",
      })
    ).rejects.toMatchObject({
      status: 409,
      code: "GROUP_PAUSED",
    });
  });

  it("rejects impossible draw exclusions with 422 DRAW_IMPOSSIBLE and seals reveal until revealAt", async () => {
    let activeUser: string | null = "u_aarav";
    const client = createFixtureApiClient(() => activeUser);

    // Reveal is sealed before revealAt
    await expect(client.getExchangeReveal("ex_winter_6")).rejects.toBeInstanceOf(ApiError);
    await expect(client.getExchangeReveal("ex_winter_6")).rejects.toMatchObject({
      status: 423,
      code: "SEALED",
    });

    setFixtureClockOffsetMs(8 * 24 * 60 * 60 * 1000);
    const reveal = await client.getExchangeReveal("ex_winter_6");
    expect(reveal.giverDisplayName).toBe("Tara");

    // Create a 3-person exchange with impossible exclusions
    resetFixtureStore();
    const created = await client.createExchange({
      seasonId: "winter_2026",
      name: "Tiny Circle",
      budgetMinor: 1500,
      currency: "USD",
      timeZone: "UTC",
      joinUntil: new Date(Date.now() + 86400_000).toISOString(),
      revealAt: new Date(Date.now() + 2 * 86400_000).toISOString(),
      idempotencyKey: "idk_ex_create",
    });
    const invite = await client.issueExchangeLink(created.id, {
      expectedVersion: created.version,
      idempotencyKey: "idk_ex_link",
    });
    const token = invite.shareUrl.split("#token=")[1]!;

    for (const acc of FIXTURE_ACCOUNTS.slice(1, 3)) {
      activeUser = acc.userId;
      await client.joinExchange({
        token,
        displayName: acc.displayName,
        idempotencyKey: `idk_join_${acc.userId}`,
      });
    }

    activeUser = "u_aarav";
    const exDetail = await client.getExchange(created.id);
    const [r0, r1, r2] = exDetail.roster;
    const rules = await client.putExchangeRules(created.id, {
      exclusions: [
        { aRosterId: r0!.rosterId, bRosterId: r1!.rosterId },
        { aRosterId: r0!.rosterId, bRosterId: r2!.rosterId },
      ],
      expectedVersion: exDetail.version,
    });

    await expect(
      client.drawExchange(created.id, {
        expectedVersion: rules.version,
        idempotencyKey: "idk_draw_impossible",
      })
    ).rejects.toMatchObject({
      status: 422,
      code: "DRAW_IMPOSSIBLE",
    });
  });

  it("aligns bootstrap policy with services/api/policy.json", async () => {
    const client = createFixtureApiClient(() => null);
    const bootstrap = await client.getBootstrap();
    expect(bootstrap.limits.minExchangeMembers).toBe(4);
    expect(bootstrap.supportedCurrencies).toEqual(["INR"]);
    expect(bootstrap.season.timeZone).toBe("Asia/Kolkata");
    expect(bootstrap.capabilities.anonymousThreads).toBe(false);
    expect(bootstrap.capabilities.liveSync).toBe(false);
    await expect(client.waitForChanges("", undefined)).rejects.toMatchObject({
      status: 404,
      code: "RESOURCE_UNAVAILABLE",
    });
  });
});
