import { beforeEach, describe, expect, it } from "vitest";
import type { BootstrapResponse } from "@/contracts/api";
import {
  createFixtureApiClient,
  FIXTURE_WISH_MEDIA_LIMITS,
  resetFixtureStore,
  setFixtureClockOffsetMs,
} from "@/fixtures/fixtureApiClient";
import {
  formatBytes,
  formatDurationMs,
  resolveWishMediaPolicy,
  validateAttachmentCandidate,
} from "./validation";
import { compressImageToLimit, pickCompressionMime } from "./compressImage";

function baseBootstrap(): BootstrapResponse {
  return {
    policyVersion: "2026.1",
    serverNow: new Date().toISOString(),
    season: {
      id: "winter_2026",
      labelKey: "season.winter2026",
      acceptingWishesUntil: new Date(Date.now() + 86_400_000).toISOString(),
      wishRevealAt: new Date(Date.now() + 86_400_000).toISOString(),
      timeZone: "UTC",
    },
    supportedLocales: ["en"],
    supportedCurrencies: ["USD"],
    supportedTreeStyles: ["spruce"],
    supportedOrnamentIds: ["bell"],
    limits: {
      maxOrnamentsPerTree: 40,
      maxWishLength: 400,
      maxGuestNameLength: 40,
      minExchangeMembers: 3,
      maxExchangeMembers: 20,
      refreshSeconds: 30,
      wishMedia: FIXTURE_WISH_MEDIA_LIMITS,
    },
    capabilities: {
      photoWishes: false,
      voiceNoteWishes: false,
      doodleWishes: false,
      anonymousThreads: false,
      liveSync: false,
    },
    artRevision: "v1",
    manifestUrl: "/art/manifest.json",
  };
}

describe("wish media validation & policy", () => {
  it("enables each media kind only when capability flag and limits are both present", () => {
    const empty = resolveWishMediaPolicy(null);
    expect(empty.hasAny).toBe(false);

    const disabled = baseBootstrap();
    expect(resolveWishMediaPolicy(disabled).hasAny).toBe(false);

    const capWithoutLimits = baseBootstrap();
    capWithoutLimits.capabilities.photoWishes = true;
    capWithoutLimits.limits.wishMedia = undefined;
    expect(resolveWishMediaPolicy(capWithoutLimits).hasAny).toBe(false);

    const partial = baseBootstrap();
    partial.capabilities.doodleWishes = true;
    const policy = resolveWishMediaPolicy(partial);
    expect(policy.hasAny).toBe(true);
    expect(policy.image).toBeNull();
    expect(policy.voiceNote).toBeNull();
    expect(policy.doodle).not.toBeNull();
  });

  it("rejects SVG images, disallowed MIME types, oversize blobs, and excessive duration", () => {
    const svg = new Blob(["<svg></svg>"], { type: "image/svg+xml" });
    const svgRes = validateAttachmentCandidate({
      kind: "image",
      blob: svg,
      limits: FIXTURE_WISH_MEDIA_LIMITS.image!,
      existing: [],
      maxAttachmentsPerWish: 3,
      fileName: "evil.svg",
    });
    expect(svgRes.ok).toBe(false);

    const bmp = new Blob([new Uint8Array(64)], { type: "image/bmp" });
    const bmpRes = validateAttachmentCandidate({
      kind: "image",
      blob: bmp,
      limits: FIXTURE_WISH_MEDIA_LIMITS.image!,
      existing: [],
      maxAttachmentsPerWish: 3,
    });
    expect(bmpRes.ok).toBe(false);

    const huge = new Blob([new Uint8Array(FIXTURE_WISH_MEDIA_LIMITS.doodle!.maxBytes + 1)], {
      type: "image/png",
    });
    const hugeRes = validateAttachmentCandidate({
      kind: "doodle",
      blob: huge,
      limits: FIXTURE_WISH_MEDIA_LIMITS.doodle!,
      existing: [],
      maxAttachmentsPerWish: 3,
    });
    expect(hugeRes.ok).toBe(false);

    const audio = new Blob([new Uint8Array(128)], { type: "audio/webm" });
    const tooLong = validateAttachmentCandidate({
      kind: "voiceNote",
      blob: audio,
      limits: FIXTURE_WISH_MEDIA_LIMITS.voiceNote!,
      existing: [],
      maxAttachmentsPerWish: 3,
      durationMs: 65_000,
    });
    expect(tooLong.ok).toBe(false);

    const okAudio = validateAttachmentCandidate({
      kind: "voiceNote",
      blob: new Blob([new Uint8Array(128)], { type: "audio/webm;codecs=opus" }),
      limits: FIXTURE_WISH_MEDIA_LIMITS.voiceNote!,
      existing: [],
      maxAttachmentsPerWish: 3,
      durationMs: 12_000,
    });
    expect(okAudio).toEqual({ ok: true, mediaType: "audio/webm" });

    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatDurationMs(62_000)).toBe("1:02");
  });

  it("compresses oversized photos down under maxBytes and respects allowed MIME types", async () => {
    expect(pickCompressionMime("image/png", ["image/png", "image/jpeg", "image/webp"])).toBe(
      "image/webp"
    );
    expect(pickCompressionMime("image/png", ["image/png", "image/jpeg"])).toBe("image/jpeg");
    expect(pickCompressionMime("image/png", ["image/png"])).toBe("image/png");

    // Provide a lightweight 2d canvas context stub for jsdom.
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = (() => ({
      fillStyle: "",
      fillRect: () => {},
      clearRect: () => {},
    })) as unknown as typeof HTMLCanvasElement.prototype.getContext;

    try {
      const oversized = new Blob([new Uint8Array(5000)], { type: "image/jpeg" });
      let calls = 0;
      const res = await compressImageToLimit(
        oversized,
        {
          maxCount: 1,
          maxBytes: 1000,
          allowedMediaTypes: ["image/jpeg", "image/webp"],
        },
        {
          decode: async () => ({
            width: 3000,
            height: 2000,
            draw: () => {},
            cleanup: () => {},
          }),
          encode: async (_canvas, mime, quality) => {
            calls += 1;
            const size = quality <= 0.58 ? 800 : 1600;
            return new Blob([new Uint8Array(size)], { type: mime });
          },
        }
      );
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.mediaType).toBe("image/webp");
        expect(res.originalBytes).toBe(5000);
        expect(res.compressedBytes).toBe(800);
        expect(res.width).toBe(1920);
        expect(res.height).toBe(1280);
      }
      expect(calls).toBe(3);

      const failRes = await compressImageToLimit(
        oversized,
        {
          maxCount: 1,
          maxBytes: 500,
          allowedMediaTypes: ["image/jpeg"],
        },
        {
          decode: async () => ({
            width: 800,
            height: 600,
            draw: () => {},
            cleanup: () => {},
          }),
          encode: async (_canvas, mime) => new Blob([new Uint8Array(900)], { type: mime }),
        }
      );
      expect(failRes).toEqual({ ok: false, reason: "still-too-large" });
    } finally {
      HTMLCanvasElement.prototype.getContext = origGetContext;
    }
  });
});

describe("fixture wish media lifecycle & privacy", () => {
  beforeEach(() => {
    resetFixtureStore();
  });

  it("enforces SVG rejection, claim-once, reveal gating, guest privacy, and delete revocation", async () => {
    const guest = createFixtureApiClient(() => null);
    const owner = createFixtureApiClient(() => "u_aarav");
    const otherUser = createFixtureApiClient(() => "u_diya");

    // SVG upload grant rejected
    await expect(
      guest.createWishUploadGrant({
        treeToken: "tok_tree_aarav",
        kind: "doodle",
        mediaType: "image/svg+xml",
        sizeBytes: 64,
        idempotencyKey: "k_svg",
      })
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });

    // Valid raster doodle upload + approval
    const pngBlob = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], {
      type: "image/png",
    });
    const grant = await guest.createWishUploadGrant({
      treeToken: "tok_tree_aarav",
      kind: "doodle",
      mediaType: "image/png",
      sizeBytes: pngBlob.size,
      idempotencyKey: "k_grant_1",
    });

    // Submitting unapproved media fails
    await expect(
      guest.submitWish({
        treeToken: "tok_tree_aarav",
        styleId: "bell",
        text: "Too early",
        senderMode: "anonymous",
        attachments: [grant.mediaId],
        idempotencyKey: "k_early",
      })
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });

    await guest.uploadWishMediaBlob(grant, pngBlob);
    const done = await guest.completeWishUpload({
      treeToken: "tok_tree_aarav",
      mediaId: grant.mediaId,
      idempotencyKey: "k_complete_1",
    });
    expect(done.state).toBe("approved");

    const receipt = await guest.submitWish({
      treeToken: "tok_tree_aarav",
      styleId: "bell",
      text: "A doodle for you",
      senderMode: "anonymous",
      attachments: [grant.mediaId],
      idempotencyKey: "k_submit_1",
    });

    // Claiming the same approved media ID twice fails
    await expect(
      guest.submitWish({
        treeToken: "tok_tree_aarav",
        styleId: "cocoa",
        text: "Trying to reuse",
        senderMode: "anonymous",
        attachments: [grant.mediaId],
        idempotencyKey: "k_submit_2",
      })
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });

    // Guest visit projection never exposes attachment kinds or media metadata
    const visit = await guest.visitTree({ token: "tok_tree_aarav" });
    const guestOrn = visit.ornaments.find((o) => o.id === receipt.ornament.id);
    expect(guestOrn).toBeDefined();
    expect(Object.keys(guestOrn!).sort()).toEqual(["id", "placementKey", "styleId"]);

    // Owner sees attachmentKinds only before reveal; read is blocked with 423 SEALED
    const before = await owner.getMeTree("winter_2026");
    const ownerOrn = before.ornaments.find((o) => o.id === receipt.ornament.id);
    expect(ownerOrn?.attachmentKinds).toEqual(["doodle"]);
    expect("mediaUrl" in (ownerOrn ?? {})).toBe(false);

    await expect(
      owner.getWishAttachmentReadUrl("tree_aarav", ownerOrn!.wishId, grant.mediaId)
    ).rejects.toMatchObject({ status: 423, code: "SEALED" });

    // Advance past reveal instant
    setFixtureClockOffsetMs(8 * 24 * 60 * 60 * 1000);

    // Non-owner still denied
    await expect(
      otherUser.getWishAttachmentReadUrl("tree_aarav", ownerOrn!.wishId, grant.mediaId)
    ).rejects.toMatchObject({ status: 403, code: "NOT_ALLOWED" });

    // Owner receives descriptor (no URL) in getWish and short-lived readUrl from attachment route
    const detail = await owner.getWish("tree_aarav", ownerOrn!.wishId);
    expect(detail.attachments).toEqual([
      {
        id: grant.mediaId,
        kind: "doodle",
        mediaType: "image/png",
        sizeBytes: pngBlob.size,
      },
    ]);
    const read = await owner.getWishAttachmentReadUrl(
      "tree_aarav",
      ownerOrn!.wishId,
      grant.mediaId
    );
    expect(read.readUrl).toMatch(/^data:image\/png;base64,/);

    // Removing the ornament revokes attachment read immediately
    await owner.deleteOrnament("tree_aarav", ownerOrn!.id, before.tree!.version);
    await expect(
      owner.getWishAttachmentReadUrl("tree_aarav", ownerOrn!.wishId, grant.mediaId)
    ).rejects.toMatchObject({ status: 404, code: "RESOURCE_UNAVAILABLE" });
  });
});
