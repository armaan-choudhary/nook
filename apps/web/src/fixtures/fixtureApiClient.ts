import { parseAppearance, type Appearance } from "@/art/appearance";
import { ApiError, type NookApiClient } from "@/api/client";
import type {
  AssignmentResponse,
  BootstrapResponse,
  CreateExchangeRequest,
  CreateWishUploadRequest,
  ExchangeDetail,
  ExchangePreviewResponse,
  ExchangeRevealResponse,
  ExchangeRole,
  ExchangeRulesResponse,
  ExchangeSummary,
  ExclusionPair,
  GuestOrnament,
  GuestVisitResponse,
  MeExchangesResponse,
  MeProfile,
  MeTreeResponse,
  OwnerOrnament,
  ShareLinkResponse,
  SubmitWishReceipt,
  SubmitWishRequest,
  TreeSummary,
  WishAttachmentDescriptor,
  WishAttachmentReadResponse,
  WishDetail,
  WishMediaKind,
  WishMediaLimits,
  WishState,
  WishUploadGrantResponse,
  WishUploadRefRequest,
  WishUploadState,
  WishUploadStatusResponse,
  WishlistResponse,
} from "@/contracts/api";

export interface FixtureAccount {
  userId: string;
  displayName: string;
}

export const FIXTURE_ACCOUNTS: readonly FixtureAccount[] = [
  { userId: "u_aarav", displayName: "Aarav" },
  { userId: "u_diya", displayName: "Diya" },
  { userId: "u_kabir", displayName: "Kabir" },
  { userId: "u_meera", displayName: "Meera" },
  { userId: "u_rohan", displayName: "Rohan" },
  { userId: "u_tara", displayName: "Tara" },
] as const;

const SEASON_ID = "winter_2026";
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ORNAMENTS_PER_TREE = 40;
const HOUR_MS = 60 * 60 * 1000;
const FIXTURE_UPLOAD_SCHEME = "nook-fixture-upload://";

export const FIXTURE_WISH_MEDIA_LIMITS: WishMediaLimits = {
  maxAttachmentsPerWish: 3,
  image: {
    maxCount: 1,
    maxBytes: 3 * 1024 * 1024,
    allowedMediaTypes: ["image/png", "image/jpeg", "image/webp"],
  },
  voiceNote: {
    maxCount: 1,
    maxBytes: 2 * 1024 * 1024,
    allowedMediaTypes: ["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav"],
    maxDurationMs: 60_000,
  },
  doodle: {
    maxCount: 1,
    maxBytes: 1 * 1024 * 1024,
    allowedMediaTypes: ["image/png", "image/webp"],
  },
};

interface StoredMedia {
  mediaId: string;
  treeId: string;
  treeToken: string;
  kind: WishMediaKind;
  mediaType: string;
  sizeBytes: number;
  durationMs?: number;
  maxBytes: number;
  uploadUrl: string;
  expiresAt: string;
  state: WishUploadState;
  dataUrl: string | null;
  claimedByWishId: string | null;
  deleted: boolean;
}

interface StoredWish {
  wishId: string;
  ornamentId: string;
  styleId: string;
  placementKey: string;
  senderLabel: string | null;
  isAnonymous: boolean;
  text: string;
  revealAt: string;
  openedAt: string | null;
  createdAt: string;
  mediaIds: string[];
}

interface StoredTree {
  appearance?: Appearance;
  id: string;
  ownerUserId: string;
  seasonId: string;
  styleId: string;
  displayName: string;
  shareActive: boolean;
  shareToken: string | null;
  shareExpiresAt: string | null;
  version: number;
  wishes: StoredWish[];
}

interface StoredRosterMember {
  rosterId: string;
  userId: string;
  displayName: string;
  role: ExchangeRole;
}

interface StoredAssignment {
  giverRosterId: string;
  recipientRosterId: string;
  assignmentRevision: string;
  locked: boolean;
  purchased: boolean;
  needsReview: boolean;
}

interface StoredExchange {
  challenge?: string;
  id: string;
  seasonId: string;
  name: string;
  giftStyleId: string;
  budgetMinor: number;
  currency: string;
  timeZone: string;
  joinUntil: string;
  revealAt: string;
  acceptingUntil?: string;
  phase: ExchangeDetail["phase"];
  shareActive: boolean;
  shareToken: string | null;
  shareExpiresAt: string | null;
  roster: StoredRosterMember[];
  exclusions: ExclusionPair[];
  wishlists: Map<string, WishlistResponse>;
  assignments: Map<string, StoredAssignment>;
  assignmentRevisionCounter: number;
  version: number;
}

interface IdempotencyRecord {
  payloadSignature: string;
  response: unknown;
}

interface FixtureStore {
  profiles: Map<string, MeProfile>;
  trees: Map<string, StoredTree>;
  media: Map<string, StoredMedia>;
  exchanges: Map<string, StoredExchange>;
  idempotency: Map<string, IdempotencyRecord>;
  seasonAcceptingUntil: string;
  seasonWishRevealAt: string;
  idCounter: number;
}

let fixtureClockOffsetMs = 0;

function currentMs(): number {
  return Date.now() + fixtureClockOffsetMs;
}

function currentIso(): string {
  return new Date(currentMs()).toISOString();
}

function nextReqId(): string {
  store.idCounter += 1;
  return `fix_req_${store.idCounter}`;
}

function nextEntityId(prefix: string): string {
  store.idCounter += 1;
  return `${prefix}_${store.idCounter}`;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function buildInitialStore(): FixtureStore {
  const baseMs = Date.now();
  const seasonAcceptingUntil = new Date(baseMs + 7 * DAY_MS).toISOString();
  const seasonWishRevealAt = new Date(baseMs + 7 * DAY_MS).toISOString();
  const pastRevealAt = new Date(baseMs - HOUR_MS).toISOString();
  const joinUntil = new Date(baseMs + 5 * DAY_MS).toISOString();

  const profiles = new Map<string, MeProfile>();
  for (const account of FIXTURE_ACCOUNTS) {
    profiles.set(account.userId, {
      userId: account.userId,
      displayName: account.displayName,
      locale: "en",
      timeZone: "UTC",
      activeSeasonId: SEASON_ID,
      version: 1,
    });
  }

  const aaravTree: StoredTree = {
    id: "tree_aarav",
    ownerUserId: "u_aarav",
    seasonId: SEASON_ID,
    styleId: "spruce",
    displayName: "Aarav",
    shareActive: true,
    shareToken: "tok_tree_aarav",
    shareExpiresAt: new Date(baseMs + 30 * DAY_MS).toISOString(),
    version: 3,
    wishes: [
      {
        wishId: "wish_1",
        ornamentId: "orn_1",
        styleId: "penguin",
        placementKey: "slot_01",
        senderLabel: "Diya",
        isAnonymous: false,
        text: "Wishing you warm cocoa and quiet mornings all winter.",
        revealAt: seasonWishRevealAt,
        openedAt: null,
        createdAt: new Date(baseMs - 3 * DAY_MS).toISOString(),
        mediaIds: [],
      },
      {
        wishId: "wish_2",
        ornamentId: "orn_2",
        styleId: "cocoa",
        placementKey: "slot_02",
        senderLabel: null,
        isAnonymous: true,
        text: "Thank you for always listening without rushing.",
        revealAt: seasonWishRevealAt,
        openedAt: null,
        createdAt: new Date(baseMs - 2 * DAY_MS).toISOString(),
        mediaIds: [],
      },
      {
        wishId: "wish_3",
        ornamentId: "orn_3",
        styleId: "heart",
        placementKey: "slot_03",
        senderLabel: "Kabir",
        isAnonymous: false,
        text: "Here is to a gentler new year together.",
        revealAt: pastRevealAt,
        openedAt: null,
        createdAt: new Date(baseMs - DAY_MS).toISOString(),
        mediaIds: [],
      },
    ],
  };

  const groveSamples: Array<{
    styleId: string;
    senderLabel: string | null;
    isAnonymous: boolean;
    text: string;
    revealable?: boolean;
  }> = [
    { styleId: "penguin", senderLabel: "Aarav", isAnonymous: false, text: "May your mornings stay slow and your coffee stay hot." },
    { styleId: "gingerbread", senderLabel: "Diya", isAnonymous: false, text: "So grateful for every late-night laugh this year." },
    { styleId: "cocoa", senderLabel: null, isAnonymous: true, text: "You bring calm into every room you walk into." },
    { styleId: "mushroom", senderLabel: "Kabir", isAnonymous: false, text: "Here is to tiny adventures and rainy bookstores." },
    { styleId: "heart", senderLabel: "Meera", isAnonymous: false, text: "Thank you for checking in when I needed it most.", revealable: true },
    { styleId: "bauble", senderLabel: "Rohan", isAnonymous: false, text: "Wishing you bright skies and an easy winter." },
    { styleId: "fox", senderLabel: null, isAnonymous: true, text: "Hope next year brings you a window seat everywhere." },
    { styleId: "snowman", senderLabel: "Sam", isAnonymous: false, text: "Still thinking about our snowy playlist swap!" },
    { styleId: "mitten", senderLabel: "Naina", isAnonymous: false, text: "Stay cozy and never lose your favorite scarf." },
    { styleId: "sleepy-moon", senderLabel: null, isAnonymous: true, text: "May you get the deepest rest all December.", revealable: true },
    { styleId: "candy-cane", senderLabel: "Dev", isAnonymous: false, text: "First wish on Tree 2! Sweetest holiday season to you." },
    { styleId: "bell", senderLabel: "Isha", isAnonymous: false, text: "Ringing in a joyful new chapter together." },
    { styleId: "cocoa", senderLabel: null, isAnonymous: true, text: "More candlelit dinners and board games in 2027!" },
    { styleId: "fox", senderLabel: "Ananya", isAnonymous: false, text: "Proud of everything you built this year." },
  ];

  const taraTree: StoredTree = {
    id: "tree_tara",
    ownerUserId: "u_tara",
    seasonId: SEASON_ID,
    styleId: "spruce",
    displayName: "Tara",
    shareActive: true,
    shareToken: "tok_tree_tara",
    shareExpiresAt: new Date(baseMs + 30 * DAY_MS).toISOString(),
    version: groveSamples.length,
    wishes: groveSamples.map((sample, idx) => ({
      wishId: `tara_wish_${idx + 1}`,
      ornamentId: `tara_orn_${idx + 1}`,
      styleId: sample.styleId,
      placementKey: `slot_${String(idx + 1).padStart(2, "0")}`,
      senderLabel: sample.senderLabel,
      isAnonymous: sample.isAnonymous,
      text: sample.text,
      revealAt: sample.revealable ? pastRevealAt : seasonWishRevealAt,
      openedAt: null,
      createdAt: new Date(baseMs - (groveSamples.length - idx) * 6 * HOUR_MS).toISOString(),
      mediaIds: [],
    })),
  };

  const trees = new Map<string, StoredTree>();
  trees.set(aaravTree.id, aaravTree);
  trees.set(taraTree.id, taraTree);

  const roster: StoredRosterMember[] = FIXTURE_ACCOUNTS.map((acc, index) => ({
    rosterId: `ros_${acc.displayName.toLowerCase()}`,
    userId: acc.userId,
    displayName: acc.displayName,
    role: index === 0 ? "host" : "member",
  }));

  const wishlists = new Map<string, WishlistResponse>();
  const sampleWishlists: Array<[string, WishlistResponse]> = [
    ["ros_aarav", { ideas: "Pour-over coffee kettle or wool socks", dislikes: "Scented candles", city: "Seattle", version: 1 }],
    ["ros_diya", { ideas: "Sketchbook and fountain pen ink", dislikes: "Peanuts", city: "Portland", version: 1 }],
    ["ros_kabir", { ideas: "Loose-leaf oolong tea", dislikes: "Loud mugs", city: "Austin", version: 1 }],
    ["ros_meera", { ideas: "Ceramic planter or gardening gloves", dislikes: "Milk chocolate", city: "Chicago", version: 1 }],
    ["ros_rohan", { ideas: "Board game expansion or cozy scarf", dislikes: "Wool itch", city: "Boston", version: 1 }],
    ["ros_tara", { ideas: "Matcha whisk set or paperback novel", dislikes: "Cinnamon", city: "Denver", version: 1 }],
  ];
  for (const [rosterId, wl] of sampleWishlists) {
    wishlists.set(rosterId, wl);
  }

  // Deterministic 6-cycle derangement: Aarav -> Diya -> Kabir -> Meera -> Rohan -> Tara -> Aarav
  const assignments = new Map<string, StoredAssignment>();
  for (let i = 0; i < roster.length; i += 1) {
    const giver = roster[i];
    const recipient = roster[(i + 1) % roster.length];
    if (giver && recipient) {
      assignments.set(giver.rosterId, {
        giverRosterId: giver.rosterId,
        recipientRosterId: recipient.rosterId,
        assignmentRevision: "rev_1",
        locked: false,
        purchased: false,
        needsReview: false,
      });
    }
  }

  const exchange: StoredExchange = {
    id: "ex_winter_6",
    seasonId: SEASON_ID,
    name: "Winter Hearth Exchange",
    giftStyleId: "cranberry",
    budgetMinor: 2500,
    currency: "USD",
    timeZone: "UTC",
    joinUntil,
    revealAt: seasonWishRevealAt,
    phase: "drawn",
    shareActive: true,
    shareToken: "tok_ex_winter_6",
    shareExpiresAt: new Date(baseMs + 14 * DAY_MS).toISOString(),
    roster,
    exclusions: [],
    wishlists,
    assignments,
    assignmentRevisionCounter: 1,
    version: 2,
  };

  const exchanges = new Map<string, StoredExchange>();
  exchanges.set(exchange.id, exchange);

  return {
    profiles,
    trees,
    media: new Map<string, StoredMedia>(),
    exchanges,
    idempotency: new Map<string, IdempotencyRecord>(),
    seasonAcceptingUntil,
    seasonWishRevealAt,
    idCounter: 100,
  };
}

let store: FixtureStore = buildInitialStore();

export function setFixtureClockOffsetMs(offsetMs: number): void {
  fixtureClockOffsetMs = offsetMs;
}

export function resetFixtureStore(): void {
  fixtureClockOffsetMs = 0;
  store = buildInitialStore();
}

function stableSignature(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSignature(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableSignature(v)}`).join(",")}}`;
}

function runIdempotent<T>(
  scope: string,
  idempotencyKey: string,
  payload: unknown,
  fn: () => T
): T {
  const compositeKey = `${scope}:${idempotencyKey}`;
  const payloadSignature = stableSignature(payload);
  const existing = store.idempotency.get(compositeKey);
  if (existing) {
    if (existing.payloadSignature !== payloadSignature) {
      throw new ApiError(409, "KEY_REUSED", nextReqId(), false);
    }
    return clone(existing.response as T);
  }
  const response = fn();
  store.idempotency.set(compositeKey, {
    payloadSignature,
    response: clone(response),
  });
  return response;
}

function isExcluded(exclusions: ExclusionPair[], a: string, b: string): boolean {
  return exclusions.some(
    (pair) =>
      (pair.aRosterId === a && pair.bRosterId === b) ||
      (pair.aRosterId === b && pair.bRosterId === a)
  );
}

function computeDerangement(
  rosterIds: string[],
  exclusions: ExclusionPair[],
  fixedEdges: Map<string, string> = new Map(),
  preferredEdges: Map<string, string> = new Map()
): Map<string, string> | null {
  const n = rosterIds.length;
  if (n < 3) return null;

  const usedRecipients = new Set<string>();
  const result = new Map<string, string>();

  for (const [giver, recipient] of fixedEdges.entries()) {
    if (!rosterIds.includes(giver) || !rosterIds.includes(recipient)) {
      return null;
    }
    if (giver === recipient || isExcluded(exclusions, giver, recipient)) {
      return null;
    }
    if (usedRecipients.has(recipient)) {
      return null;
    }
    result.set(giver, recipient);
    usedRecipients.add(recipient);
  }

  const remainingGivers = rosterIds.filter((id) => !result.has(id));
  // Order givers with fewest valid choices first (MRV heuristic)
  const candidatesFor = (giver: string): string[] => {
    const valid = rosterIds.filter(
      (r) => r !== giver && !usedRecipients.has(r) && !isExcluded(exclusions, giver, r)
    );
    const preferred = preferredEdges.get(giver);
    if (preferred && valid.includes(preferred)) {
      return [preferred, ...valid.filter((v) => v !== preferred)];
    }
    return valid;
  };

  remainingGivers.sort((a, b) => candidatesFor(a).length - candidatesFor(b).length);

  function backtrack(index: number): boolean {
    if (index === remainingGivers.length) {
      return true;
    }
    const giver = remainingGivers[index];
    if (!giver) return false;
    const candidates = candidatesFor(giver);
    for (const recipient of candidates) {
      result.set(giver, recipient);
      usedRecipients.add(recipient);
      if (backtrack(index + 1)) {
        return true;
      }
      usedRecipients.delete(recipient);
      result.delete(giver);
    }
    return false;
  }

  if (!backtrack(0)) {
    return null;
  }
  return result;
}

function toWishState(wish: StoredWish): WishState {
  if (wish.openedAt !== null) return "opened";
  if (currentMs() >= Date.parse(wish.revealAt)) return "revealable";
  return "sealed";
}

function canonicalMime(raw: string): string {
  return raw.split(";")[0]?.trim().toLowerCase() ?? "";
}

async function blobToDataUrl(blob: Blob, mediaType: string): Promise<string> {
  if (typeof blob.arrayBuffer === "function") {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return `data:${mediaType};base64,${btoa(binary)}`;
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Failed to read fixture blob"));
    };
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read fixture blob"));
    reader.readAsDataURL(blob);
  });
}

function toAttachmentDescriptor(media: StoredMedia): WishAttachmentDescriptor {
  return {
    id: media.mediaId,
    kind: media.kind,
    mediaType: media.mediaType,
    sizeBytes: media.sizeBytes,
    ...(media.durationMs !== undefined ? { durationMs: media.durationMs } : {}),
  };
}

function toOwnerOrnament(wish: StoredWish): OwnerOrnament {
  const attachmentKinds: WishMediaKind[] = [];
  for (const mediaId of wish.mediaIds) {
    const media = store.media.get(mediaId);
    if (media && !media.deleted) {
      attachmentKinds.push(media.kind);
    }
  }
  return {
    id: wish.ornamentId,
    styleId: wish.styleId,
    placementKey: wish.placementKey,
    wishId: wish.wishId,
    senderLabel: wish.isAnonymous ? null : wish.senderLabel,
    isAnonymous: wish.isAnonymous,
    revealAt: wish.revealAt,
    state: toWishState(wish),
    createdAt: wish.createdAt,
    ...(attachmentKinds.length > 0 ? { attachmentKinds } : {}),
  };
}

function toGuestOrnament(wish: StoredWish): GuestOrnament {
  return {
    id: wish.ornamentId,
    styleId: wish.styleId,
    placementKey: wish.placementKey,
  };
}

function appearanceKey(tree: StoredTree) {
  return "nook:fixture:appearance:" + JSON.stringify([tree.ownerUserId, tree.seasonId, tree.id]);
}

function savedAppearance(tree: StoredTree) {
  try {
    const raw = localStorage.getItem(appearanceKey(tree));
    if (raw) return parseAppearance(JSON.parse(raw));
  } catch {
    // Storage can be unavailable in a private browsing context.
  }
  return parseAppearance(tree.appearance);
}

function fixtureTree(userId: string, seasonId: string, displayName: string): StoredTree {
  return {
    id: "tree_" + encodeURIComponent(userId) + "_" + encodeURIComponent(seasonId),
    ownerUserId: userId, seasonId, displayName, styleId: "spruce",
    shareActive: false, shareToken: null, shareExpiresAt: null, version: 1, wishes: [],
  };
}

function toTreeSummary(tree: StoredTree): TreeSummary {
  return {
    id: tree.id,
    appearance: savedAppearance(tree),
    seasonId: tree.seasonId,
    styleId: tree.styleId,
    displayName: tree.displayName,
    shareActive: tree.shareActive,
    shareExpiresAt: tree.shareExpiresAt,
    ornamentCount: tree.wishes.length,
    version: tree.version,
  };
}

function toExchangeSummary(exchange: StoredExchange, userId: string): ExchangeSummary {
  const self = exchange.roster.find((m) => m.userId === userId);
  const assignment = self ? exchange.assignments.get(self.rosterId) : undefined;
  return {
    id: exchange.id,
    seasonId: exchange.seasonId,
    name: exchange.name,
    giftStyleId: exchange.giftStyleId,
    phase: exchange.phase,
    role: self?.role ?? "member",
    budgetMinor: exchange.budgetMinor,
    currency: exchange.currency,
    revealAt: exchange.revealAt,
    needsReview: assignment?.needsReview ?? false,
    version: exchange.version,
  };
}

function computeAllowedActions(
  exchange: StoredExchange,
  self: StoredRosterMember,
  assignment: StoredAssignment | undefined
): ExchangeDetail["allowedActions"] {
  const actions: ExchangeDetail["allowedActions"] = [];
  if (self.role === "host") {
    if (exchange.phase === "open") {
      actions.push("invite", "editRules");
      if (exchange.roster.length >= 3) {
        actions.push("draw");
      }
    }
    if (exchange.shareActive) {
      actions.push("revokeInvite");
    }
    if (exchange.phase !== "ended") {
      actions.push("end");
    }
  }
  if (exchange.phase !== "ended") {
    actions.push("editWishlist", "leave");
  }
  if (exchange.phase === "drawn" && assignment) {
    actions.push("viewAssignment");
    if (!assignment.locked) {
      actions.push("lock");
    }
    if (!assignment.purchased) {
      actions.push("purchase");
    }
  }
  if (
    (exchange.phase === "drawn" || exchange.phase === "revealed") &&
    currentMs() >= Date.parse(exchange.revealAt)
  ) {
    actions.push("reveal");
  }
  return actions;
}

export function createFixtureApiClient(getUserId: () => string | null): NookApiClient {
  const requireUser = (): MeProfile => {
    const userId = getUserId();
    if (!userId) {
      throw new ApiError(401, "SIGN_IN_REQUIRED", nextReqId(), false);
    }
    const profile = store.profiles.get(userId);
    if (!profile) {
      throw new ApiError(401, "SIGN_IN_REQUIRED", nextReqId(), false);
    }
    return profile;
  };

  const requireOwnedTree = (treeId: string, userId: string): StoredTree => {
    const tree = store.trees.get(treeId);
    if (!tree) {
      throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
    }
    if (tree.ownerUserId !== userId) {
      throw new ApiError(403, "NOT_ALLOWED", nextReqId(), false);
    }
    return tree;
  };

  const requireExchangeMember = (
    exchangeId: string,
    userId: string
  ): { exchange: StoredExchange; self: StoredRosterMember } => {
    const exchange = store.exchanges.get(exchangeId);
    if (!exchange) {
      throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
    }
    const self = exchange.roster.find((m) => m.userId === userId);
    if (!self) {
      throw new ApiError(403, "NOT_ALLOWED", nextReqId(), false);
    }
    return { exchange, self };
  };

  const toAssignmentResponse = (
    exchange: StoredExchange,
    assignment: StoredAssignment
  ): AssignmentResponse => {
    const recipient = exchange.roster.find((m) => m.rosterId === assignment.recipientRosterId);
    const wishlist = exchange.wishlists.get(assignment.recipientRosterId) ?? {
      ideas: "",
      dislikes: "",
      city: "",
      version: 1,
    };
    return {
      assignmentRevision: assignment.assignmentRevision,
      recipientDisplayName: recipient?.displayName ?? "",
      recipientWishlist: {
        ideas: wishlist.ideas,
        dislikes: wishlist.dislikes,
        city: wishlist.city,
      },
      locked: assignment.locked,
      purchased: assignment.purchased,
      needsReview: assignment.needsReview,
      groupVersion: exchange.version,
    };
  };

  return {
    async getThread() { throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false); },
    async updateThread() { throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false); },
    async getMailbox() { throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false); },
    async waitForChanges() { throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false); },
    async getBootstrap(): Promise<BootstrapResponse> {
      return {
        policyVersion: "2026.1",
        serverNow: currentIso(),
        season: {
          id: SEASON_ID,
          labelKey: "season.winter2026",
          acceptingWishesUntil: store.seasonAcceptingUntil,
          wishRevealAt: store.seasonWishRevealAt,
          timeZone: "Asia/Kolkata",
        },
        supportedLocales: ["en"],
        supportedCurrencies: ["INR"],
        supportedTreeStyles: ["spruce"],
        supportedOrnamentIds: [
          "penguin",
          "gingerbread",
          "mushroom",
          "heart",
          "cocoa",
          "bauble",
          "fox",
          "snowman",
          "mitten",
          "sleepy-moon",
          "candy-cane",
          "bell",
        ],
        limits: {
          maxOrnamentsPerTree: MAX_ORNAMENTS_PER_TREE,
          maxWishLength: 400,
          maxGuestNameLength: 40,
          minExchangeMembers: 4,
          maxExchangeMembers: 20,
          refreshSeconds: 30,
          wishMedia: clone(FIXTURE_WISH_MEDIA_LIMITS),
        },
        capabilities: {
          photoWishes: true,
          voiceNoteWishes: true,
          doodleWishes: true,
          anonymousThreads: false,
          liveSync: false,
        },
        artRevision: "nook-winter-dusk-2026.2",
        manifestUrl: "/art/manifest.json",
      };
    },

    async getMe(): Promise<MeProfile> {
      return clone(requireUser());
    },

    async patchMe(input): Promise<MeProfile> {
      const profile = requireUser();
      if (profile.version !== input.expectedVersion) {
        throw new ApiError(409, "VERSION_CONFLICT", nextReqId(), false);
      }
      if (input.displayName !== undefined) {
        const trimmed = input.displayName.trim();
        if (!trimmed) {
          throw new ApiError(400, "INVALID_INPUT", nextReqId(), false);
        }
        profile.displayName = trimmed;
        for (const tree of store.trees.values()) {
          if (tree.ownerUserId === profile.userId) {
            tree.displayName = trimmed;
          }
        }
      }
      if (input.locale !== undefined) {
        profile.locale = input.locale;
      }
      if (input.timeZone !== undefined) {
        profile.timeZone = input.timeZone;
      }
      profile.version += 1;
      return clone(profile);
    },

    async createTree(input): Promise<TreeSummary> {
      const profile = requireUser();
      return runIdempotent(
        `createTree:${profile.userId}`,
        input.idempotencyKey,
        { seasonId: input.seasonId, styleId: input.styleId },
        () => {
          for (const existing of store.trees.values()) {
            if (
              existing.ownerUserId === profile.userId &&
              existing.seasonId === input.seasonId
            ) {
              throw new ApiError(409, "LIMIT_REACHED", nextReqId(), false);
            }
          }
          const newTree = fixtureTree(profile.userId, input.seasonId, profile.displayName);
          newTree.styleId = input.styleId;
          store.trees.set(newTree.id, newTree);
          return toTreeSummary(newTree);
        }
      );
    },

    async getMeTree(seasonId: string): Promise<MeTreeResponse> {
      const profile = requireUser();
      for (const tree of store.trees.values()) {
        if (tree.ownerUserId === profile.userId && tree.seasonId === seasonId) {
          return {
            tree: toTreeSummary(tree),
            canCreateTree: false,
            ornaments: tree.wishes.map(toOwnerOrnament),
            nextCursor: null,
          };
        }
      }
      const restored = fixtureTree(profile.userId, seasonId, profile.displayName);
      if (savedAppearance(restored)) {
        store.trees.set(restored.id, restored);
        return { tree: toTreeSummary(restored), canCreateTree: false, ornaments: [], nextCursor: null };
      }
      return {
        tree: null,
        canCreateTree: true,
        ornaments: [],
        nextCursor: null,
      };
    },

    async patchTree(treeId, input): Promise<TreeSummary> {
      const profile = requireUser();
      const tree = requireOwnedTree(treeId, profile.userId);
      if (tree.version !== input.expectedVersion) {
        throw new ApiError(409, "VERSION_CONFLICT", nextReqId(), false);
      }
      if (input.styleId !== "spruce") throw new ApiError(400, "INVALID_INPUT", nextReqId(), false);
      if (input.appearance !== undefined) {
        const appearance = parseAppearance(input.appearance);
        if (!appearance) throw new ApiError(400, "INVALID_INPUT", nextReqId(), false);
        localStorage.setItem(appearanceKey(tree), JSON.stringify(appearance));
        tree.appearance = appearance;
      }
      tree.styleId = input.styleId;
      tree.version += 1;
      return toTreeSummary(tree);
    },

    async issueTreeLink(treeId, input): Promise<ShareLinkResponse> {
      const profile = requireUser();
      return runIdempotent(
        `issueTreeLink:${profile.userId}:${treeId}`,
        input.idempotencyKey,
        { expectedVersion: input.expectedVersion },
        () => {
          const tree = requireOwnedTree(treeId, profile.userId);
          if (tree.version !== input.expectedVersion) {
            throw new ApiError(409, "VERSION_CONFLICT", nextReqId(), false);
          }
          if (
            tree.shareActive &&
            tree.shareToken &&
            tree.shareExpiresAt &&
            currentMs() < Date.parse(tree.shareExpiresAt)
          ) {
            return {
              shareUrl: `/visit#token=${encodeURIComponent(tree.shareToken)}`,
              expiresAt: tree.shareExpiresAt,
              version: tree.version,
            };
          }
          const token = nextEntityId("tok_tree");
          const expiresAt = new Date(currentMs() + 30 * DAY_MS).toISOString();
          tree.shareActive = true;
          tree.shareToken = token;
          tree.shareExpiresAt = expiresAt;
          tree.version += 1;
          return {
            shareUrl: `/visit#token=${encodeURIComponent(token)}`,
            expiresAt,
            version: tree.version,
          };
        }
      );
    },

    async revokeTreeLink(treeId, input): Promise<{ shareActive: false; version: number }> {
      const profile = requireUser();
      return runIdempotent(
        `revokeTreeLink:${profile.userId}:${treeId}`,
        input.idempotencyKey,
        { expectedVersion: input.expectedVersion },
        () => {
          const tree = requireOwnedTree(treeId, profile.userId);
          if (tree.version !== input.expectedVersion) {
            throw new ApiError(409, "VERSION_CONFLICT", nextReqId(), false);
          }
          tree.shareActive = false;
          tree.shareToken = null;
          tree.shareExpiresAt = null;
          tree.version += 1;
          return {
            shareActive: false,
            version: tree.version,
          };
        }
      );
    },

    async visitTree(input): Promise<GuestVisitResponse> {
      let matched: StoredTree | undefined;
      for (const tree of store.trees.values()) {
        if (tree.shareActive && tree.shareToken === input.token) {
          matched = tree;
          break;
        }
      }
      if (
        !matched ||
        (matched.shareExpiresAt !== null && currentMs() >= Date.parse(matched.shareExpiresAt))
      ) {
        throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
      }

      const canContribute = currentMs() < Date.parse(store.seasonAcceptingUntil) && matched.wishes.length < MAX_ORNAMENTS_PER_TREE;
      return {
        treeId: matched.id,
        appearance: savedAppearance(matched),
        displayName: matched.displayName,
        styleId: matched.styleId,
        canContribute,
        acceptingUntil: store.seasonAcceptingUntil,
        revealAt: store.seasonWishRevealAt,
        ornaments: matched.wishes.map(toGuestOrnament),
        nextCursor: null,
      };
    },

    async createWishUploadGrant(
      input: CreateWishUploadRequest & { idempotencyKey: string }
    ): Promise<WishUploadGrantResponse> {
      const { idempotencyKey, ...payload } = input;
      return runIdempotent("createWishUploadGrant", idempotencyKey, payload, () => {
        let matched: StoredTree | undefined;
        for (const tree of store.trees.values()) {
          if (tree.shareActive && tree.shareToken === payload.treeToken) {
            matched = tree;
            break;
          }
        }
        if (
          !matched ||
          (matched.shareExpiresAt !== null && currentMs() >= Date.parse(matched.shareExpiresAt))
        ) {
          throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
        }
        if (currentMs() >= Date.parse(store.seasonAcceptingUntil)) {
          throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
        }
        const kindPolicy = FIXTURE_WISH_MEDIA_LIMITS[payload.kind];
        if (!kindPolicy) {
          throw new ApiError(400, "INVALID_INPUT", nextReqId(), false);
        }
        const normalizedMime = canonicalMime(payload.mediaType);
        if (
          normalizedMime === "image/svg+xml" ||
          !kindPolicy.allowedMediaTypes.includes(normalizedMime)
        ) {
          throw new ApiError(400, "INVALID_INPUT", nextReqId(), false);
        }
        if (
          !Number.isFinite(payload.sizeBytes) ||
          payload.sizeBytes <= 0 ||
          payload.sizeBytes > kindPolicy.maxBytes
        ) {
          throw new ApiError(400, "INVALID_INPUT", nextReqId(), false);
        }
        if (payload.kind === "voiceNote") {
          if (
            payload.durationMs !== undefined &&
            (!Number.isFinite(payload.durationMs) ||
              payload.durationMs <= 0 ||
              (kindPolicy.maxDurationMs !== undefined &&
                payload.durationMs > kindPolicy.maxDurationMs))
          ) {
            throw new ApiError(400, "INVALID_INPUT", nextReqId(), false);
          }
        }
        const mediaId = nextEntityId("media");
        const uploadUrl = `${FIXTURE_UPLOAD_SCHEME}${mediaId}`;
        const expiresAt = new Date(currentMs() + 5 * 60 * 1000).toISOString();
        const record: StoredMedia = {
          mediaId,
          treeId: matched.id,
          treeToken: payload.treeToken,
          kind: payload.kind,
          mediaType: normalizedMime,
          sizeBytes: payload.sizeBytes,
          durationMs: payload.durationMs,
          maxBytes: kindPolicy.maxBytes,
          uploadUrl,
          expiresAt,
          state: "pending",
          dataUrl: null,
          claimedByWishId: null,
          deleted: false,
        };
        store.media.set(mediaId, record);
        return {
          mediaId,
          uploadUrl,
          requiredHeaders: { "Content-Type": normalizedMime },
          expiresAt,
          maxBytes: kindPolicy.maxBytes,
        };
      });
    },

    async uploadWishMediaBlob(grant: WishUploadGrantResponse, blob: Blob): Promise<void> {
      const record = store.media.get(grant.mediaId);
      if (!record || record.uploadUrl !== grant.uploadUrl || record.deleted) {
        throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
      }
      if (record.state === "approved" || record.claimedByWishId !== null) {
        throw new ApiError(409, "VERSION_CONFLICT", nextReqId(), false);
      }
      if (currentMs() > Date.parse(record.expiresAt)) {
        throw new ApiError(403, "RESOURCE_UNAVAILABLE", nextReqId(), false);
      }
      const normalizedMime = canonicalMime(blob.type || record.mediaType);
      if (
        normalizedMime === "image/svg+xml" ||
        blob.size <= 0 ||
        blob.size > record.maxBytes
      ) {
        record.state = "rejected";
        throw new ApiError(400, "INVALID_INPUT", nextReqId(), false);
      }
      record.dataUrl = await blobToDataUrl(blob, record.mediaType);
      record.sizeBytes = blob.size;
    },

    async completeWishUpload(
      input: WishUploadRefRequest & { idempotencyKey: string }
    ): Promise<WishUploadStatusResponse> {
      const { idempotencyKey, ...payload } = input;
      return runIdempotent("completeWishUpload", idempotencyKey, payload, () => {
        const record = store.media.get(payload.mediaId);
        if (!record || record.treeToken !== payload.treeToken || record.deleted) {
          throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
        }
        if (record.state === "rejected" || !record.dataUrl) {
          record.state = "rejected";
          return { mediaId: record.mediaId, state: "rejected" };
        }
        record.state = "approved";
        return { mediaId: record.mediaId, state: "approved" };
      });
    },

    async getWishUploadStatus(input: WishUploadRefRequest): Promise<WishUploadStatusResponse> {
      const record = store.media.get(input.mediaId);
      if (!record || record.treeToken !== input.treeToken || record.deleted) {
        throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
      }
      return { mediaId: record.mediaId, state: record.state };
    },

    async submitWish(input: SubmitWishRequest & { idempotencyKey: string }): Promise<SubmitWishReceipt> {
      const { idempotencyKey, ...payload } = input;
      return runIdempotent("submitWish", idempotencyKey, payload, () => {
        let matched: StoredTree | undefined;
        for (const tree of store.trees.values()) {
          if (tree.shareActive && tree.shareToken === payload.treeToken) {
            matched = tree;
            break;
          }
        }
        if (
          !matched ||
          (matched.shareExpiresAt !== null && currentMs() >= Date.parse(matched.shareExpiresAt))
        ) {
          throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
        }
        if (currentMs() >= Date.parse(store.seasonAcceptingUntil)) {
          throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
        }
        const trimmedText = payload.text.trim();
        if (trimmedText.length === 0 || trimmedText.length > 400) {
          throw new ApiError(422, "INVALID_INPUT", nextReqId(), false);
        }
        if (matched.wishes.length >= MAX_ORNAMENTS_PER_TREE) {
          throw new ApiError(422, "LIMIT_REACHED", nextReqId(), false);
        }

        const isAnonymous = payload.senderMode === "anonymous";
        const senderLabel = isAnonymous ? null : payload.senderLabel?.trim() || null;
        if (!isAnonymous && !senderLabel) {
          throw new ApiError(422, "INVALID_INPUT", nextReqId(), false);
        }

        const requestedMediaIds = payload.attachments ?? [];
        if (requestedMediaIds.length > FIXTURE_WISH_MEDIA_LIMITS.maxAttachmentsPerWish) {
          throw new ApiError(422, "INVALID_INPUT", nextReqId(), false);
        }
        const uniqueMediaIds = new Set(requestedMediaIds);
        if (uniqueMediaIds.size !== requestedMediaIds.length) {
          throw new ApiError(422, "INVALID_INPUT", nextReqId(), false);
        }
        const kindCounts: Record<WishMediaKind, number> = { image: 0, voiceNote: 0, doodle: 0 };
        const approvedMedia: StoredMedia[] = [];
        for (const mediaId of requestedMediaIds) {
          const media = store.media.get(mediaId);
          if (
            !media ||
            media.deleted ||
            media.treeId !== matched.id ||
            media.state !== "approved" ||
            media.claimedByWishId !== null
          ) {
            throw new ApiError(422, "INVALID_INPUT", nextReqId(), false);
          }
          kindCounts[media.kind] += 1;
          const maxForKind = FIXTURE_WISH_MEDIA_LIMITS[media.kind]?.maxCount ?? 0;
          if (kindCounts[media.kind] > maxForKind) {
            throw new ApiError(422, "INVALID_INPUT", nextReqId(), false);
          }
          approvedMedia.push(media);
        }

        const ornamentId = nextEntityId("orn");
        const wishId = nextEntityId("wish");
        const slotIndex = matched.wishes.length + 1;
        const placementKey = `slot_${String(slotIndex).padStart(2, "0")}`;
        const createdAt = currentIso();

        for (const media of approvedMedia) {
          media.claimedByWishId = wishId;
        }

        const wish: StoredWish = {
          wishId,
          ornamentId,
          styleId: payload.styleId,
          placementKey,
          senderLabel,
          isAnonymous,
          text: trimmedText,
          revealAt: store.seasonWishRevealAt,
          openedAt: null,
          createdAt,
          mediaIds: approvedMedia.map((m) => m.mediaId),
        };
        matched.wishes.push(wish);
        matched.version += 1;

        return {
          ornament: toGuestOrnament(wish),
          createdAt,
        };
      });
    },

    async getWish(treeId: string, wishId: string): Promise<WishDetail> {
      const profile = requireUser();
      const tree = requireOwnedTree(treeId, profile.userId);
      const wish = tree.wishes.find((w) => w.wishId === wishId);
      if (!wish) {
        throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
      }
      if (currentMs() < Date.parse(wish.revealAt)) {
        throw new ApiError(423, "SEALED", nextReqId(), false);
      }
      const attachments: WishAttachmentDescriptor[] = [];
      for (const mediaId of wish.mediaIds) {
        const media = store.media.get(mediaId);
        if (media && !media.deleted) {
          attachments.push(toAttachmentDescriptor(media));
        }
      }
      return {
        wishId: wish.wishId,
        ornamentId: wish.ornamentId,
        senderLabel: wish.isAnonymous ? null : wish.senderLabel,
        isAnonymous: wish.isAnonymous,
        text: wish.text,
        revealAt: wish.revealAt,
        openedAt: wish.openedAt,
        ...(attachments.length > 0 ? { attachments } : {}),
      };
    },

    async getWishAttachmentReadUrl(
      treeId: string,
      wishId: string,
      mediaId: string
    ): Promise<WishAttachmentReadResponse> {
      const profile = requireUser();
      const tree = requireOwnedTree(treeId, profile.userId);
      const wish = tree.wishes.find((w) => w.wishId === wishId);
      if (!wish || !wish.mediaIds.includes(mediaId)) {
        throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
      }
      if (currentMs() < Date.parse(wish.revealAt)) {
        throw new ApiError(423, "SEALED", nextReqId(), false);
      }
      const media = store.media.get(mediaId);
      if (!media || media.deleted || media.claimedByWishId !== wishId || !media.dataUrl) {
        throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
      }
      return {
        readUrl: media.dataUrl,
        expiresAt: new Date(currentMs() + 5 * 60 * 1000).toISOString(),
      };
    },

    async markWishRead(
      treeId: string,
      wishId: string,
      idempotencyKey: string
    ): Promise<{ openedAt: string }> {
      const profile = requireUser();
      return runIdempotent(
        `markWishRead:${profile.userId}:${treeId}:${wishId}`,
        idempotencyKey,
        { treeId, wishId },
        () => {
          const tree = requireOwnedTree(treeId, profile.userId);
          const wish = tree.wishes.find((w) => w.wishId === wishId);
          if (!wish) {
            throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
          }
          if (currentMs() < Date.parse(wish.revealAt)) {
            throw new ApiError(423, "SEALED", nextReqId(), false);
          }
          if (wish.openedAt === null) {
            wish.openedAt = currentIso();
          }
          return { openedAt: wish.openedAt };
        }
      );
    },

    async deleteOrnament(treeId: string, ornamentId: string, treeVersion: number): Promise<void> {
      const profile = requireUser();
      const tree = requireOwnedTree(treeId, profile.userId);
      if (tree.version !== treeVersion) {
        throw new ApiError(409, "VERSION_CONFLICT", nextReqId(), false);
      }
      const index = tree.wishes.findIndex((w) => w.ornamentId === ornamentId);
      if (index === -1) {
        throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
      }
      const [removed] = tree.wishes.splice(index, 1);
      if (removed) {
        for (const mediaId of removed.mediaIds) {
          const media = store.media.get(mediaId);
          if (media) {
            media.deleted = true;
            media.dataUrl = null;
          }
        }
      }
      tree.version += 1;
    },

    async createExchange(
      input: CreateExchangeRequest & { idempotencyKey: string }
    ): Promise<ExchangeSummary> {
      const profile = requireUser();
      const { idempotencyKey, ...payload } = input;
      return runIdempotent(`createExchange:${profile.userId}`, idempotencyKey, payload, () => {
        const name = payload.name.trim();
        if (payload.challenge !== undefined && (typeof payload.challenge !== "string" || payload.challenge.length > 100)) {
          throw new ApiError(400, "INVALID_INPUT", nextReqId(), false);
        }
        if (!name || !Number.isSafeInteger(payload.budgetMinor) || payload.budgetMinor < 0) {
          throw new ApiError(400, "INVALID_INPUT", nextReqId(), false);
        }
        const exchangeId = nextEntityId("ex");
        const hostRosterId = nextEntityId("ros");
        const hostMember: StoredRosterMember = {
          rosterId: hostRosterId,
          userId: profile.userId,
          displayName: profile.displayName,
          role: "host",
        };
        const wishlists = new Map<string, WishlistResponse>();
        wishlists.set(hostRosterId, { ideas: "", dislikes: "", city: "", version: 1 });

        const exchange: StoredExchange = {
          id: exchangeId,
          seasonId: payload.seasonId,
          name,
          giftStyleId: "cranberry",
          challenge: payload.challenge?.trim() || undefined,
          budgetMinor: payload.budgetMinor,
          currency: payload.currency,
          timeZone: payload.timeZone,
          joinUntil: payload.joinUntil,
          revealAt: payload.revealAt,
          phase: "open",
          shareActive: false,
          shareToken: null,
          shareExpiresAt: null,
          roster: [hostMember],
          exclusions: [],
          wishlists,
          assignments: new Map(),
          assignmentRevisionCounter: 0,
          version: 1,
        };
        store.exchanges.set(exchangeId, exchange);
        return toExchangeSummary(exchange, profile.userId);
      });
    },

    async getMeExchanges(seasonId: string): Promise<MeExchangesResponse> {
      const profile = requireUser();
      const exchanges: ExchangeSummary[] = [];
      for (const exchange of store.exchanges.values()) {
        if (
          exchange.seasonId === seasonId &&
          exchange.roster.some((m) => m.userId === profile.userId)
        ) {
          exchanges.push(toExchangeSummary(exchange, profile.userId));
        }
      }
      return { exchanges, nextCursor: null };
    },

    async getExchange(exchangeId: string): Promise<ExchangeDetail> {
      const profile = requireUser();
      const { exchange, self } = requireExchangeMember(exchangeId, profile.userId);
      const assignment = exchange.assignments.get(self.rosterId);
      return {
        id: exchange.id,
        seasonId: exchange.seasonId,
        name: exchange.name,
        challenge: exchange.challenge,
        budgetMinor: exchange.budgetMinor,
        currency: exchange.currency,
        timeZone: exchange.timeZone,
        joinUntil: exchange.joinUntil,
        revealAt: exchange.revealAt,
        phase: exchange.phase,
        role: self.role,
        roster: exchange.roster.map((member) => ({
          rosterId: member.rosterId,
          displayName: member.displayName,
          role: member.role,
          isSelf: member.userId === profile.userId,
        })),
        shareActive: exchange.shareActive,
        needsReview: assignment?.needsReview ?? false,
        allowedActions: computeAllowedActions(exchange, self, assignment),
        version: exchange.version,
      };
    },

    async issueExchangeLink(exchangeId, input): Promise<ShareLinkResponse> {
      const profile = requireUser();
      return runIdempotent(
        `issueExchangeLink:${profile.userId}:${exchangeId}`,
        input.idempotencyKey,
        { expectedVersion: input.expectedVersion },
        () => {
          const { exchange, self } = requireExchangeMember(exchangeId, profile.userId);
          if (self.role !== "host") {
            throw new ApiError(403, "NOT_ALLOWED", nextReqId(), false);
          }
          if (exchange.version !== input.expectedVersion) {
            throw new ApiError(409, "VERSION_CONFLICT", nextReqId(), false);
          }
          const token = nextEntityId("tok_ex");
          const expiresAt = exchange.joinUntil;
          exchange.shareActive = true;
          exchange.shareToken = token;
          exchange.shareExpiresAt = expiresAt;
          exchange.version += 1;
          return {
            shareUrl: `/exchange/join#token=${encodeURIComponent(token)}`,
            expiresAt,
            version: exchange.version,
          };
        }
      );
    },

    async revokeExchangeLink(
      exchangeId,
      input
    ): Promise<{ shareActive: false; version: number }> {
      const profile = requireUser();
      return runIdempotent(
        `revokeExchangeLink:${profile.userId}:${exchangeId}`,
        input.idempotencyKey,
        { expectedVersion: input.expectedVersion },
        () => {
          const { exchange, self } = requireExchangeMember(exchangeId, profile.userId);
          if (self.role !== "host") {
            throw new ApiError(403, "NOT_ALLOWED", nextReqId(), false);
          }
          if (exchange.version !== input.expectedVersion) {
            throw new ApiError(409, "VERSION_CONFLICT", nextReqId(), false);
          }
          exchange.shareActive = false;
          exchange.shareToken = null;
          exchange.shareExpiresAt = null;
          exchange.version += 1;
          return { shareActive: false, version: exchange.version };
        }
      );
    },

    async previewExchange(token: string): Promise<ExchangePreviewResponse> {
      let matched: StoredExchange | undefined;
      for (const exchange of store.exchanges.values()) {
        if (exchange.shareActive && exchange.shareToken === token) {
          matched = exchange;
          break;
        }
      }
      if (!matched) {
        throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
      }
      const canJoin =
        matched.phase === "open" &&
        currentMs() <= Date.parse(matched.joinUntil) &&
        matched.roster.length < 20;
      return {
        exchangeId: matched.id,
        name: matched.name,
        challenge: matched.challenge,
        budgetMinor: matched.budgetMinor,
        currency: matched.currency,
        revealAt: matched.revealAt,
        joinUntil: matched.joinUntil,
        canJoin,
      };
    },

    async joinExchange(input): Promise<ExchangeSummary> {
      const profile = requireUser();
      return runIdempotent(
        `joinExchange:${profile.userId}`,
        input.idempotencyKey,
        { token: input.token, displayName: input.displayName },
        () => {
          let matched: StoredExchange | undefined;
          for (const exchange of store.exchanges.values()) {
            if (exchange.shareActive && exchange.shareToken === input.token) {
              matched = exchange;
              break;
            }
          }
          if (!matched) {
            throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
          }
          if (matched.phase !== "open" || currentMs() > Date.parse(matched.joinUntil)) {
            throw new ApiError(403, "NOT_ALLOWED", nextReqId(), false);
          }
          if (matched.roster.length >= 20) {
            throw new ApiError(409, "LIMIT_REACHED", nextReqId(), false);
          }
          const already = matched.roster.find((m) => m.userId === profile.userId);
          if (already) {
            return toExchangeSummary(matched, profile.userId);
          }
          const trimmedName = input.displayName.trim();
          if (!trimmedName) {
            throw new ApiError(400, "INVALID_INPUT", nextReqId(), false);
          }
          const rosterId = nextEntityId("ros");
          matched.roster.push({
            rosterId,
            userId: profile.userId,
            displayName: trimmedName,
            role: "member",
          });
          matched.wishlists.set(rosterId, { ideas: "", dislikes: "", city: "", version: 1 });
          matched.version += 1;
          return toExchangeSummary(matched, profile.userId);
        }
      );
    },

    async getExchangeRules(exchangeId: string): Promise<ExchangeRulesResponse> {
      const profile = requireUser();
      const { exchange, self } = requireExchangeMember(exchangeId, profile.userId);
      if (self.role !== "host") {
        throw new ApiError(403, "NOT_ALLOWED", nextReqId(), false);
      }
      return {
        exclusions: clone(exchange.exclusions),
        version: exchange.version,
      };
    },

    async putExchangeRules(exchangeId, input): Promise<ExchangeRulesResponse> {
      const profile = requireUser();
      const { exchange, self } = requireExchangeMember(exchangeId, profile.userId);
      if (self.role !== "host") {
        throw new ApiError(403, "NOT_ALLOWED", nextReqId(), false);
      }
      if (exchange.phase !== "open") {
        throw new ApiError(409, "NOT_ALLOWED", nextReqId(), false);
      }
      if (exchange.version !== input.expectedVersion) {
        throw new ApiError(409, "VERSION_CONFLICT", nextReqId(), false);
      }
      const validIds = new Set(exchange.roster.map((m) => m.rosterId));
      for (const pair of input.exclusions) {
        if (
          pair.aRosterId === pair.bRosterId ||
          !validIds.has(pair.aRosterId) ||
          !validIds.has(pair.bRosterId)
        ) {
          throw new ApiError(400, "INVALID_INPUT", nextReqId(), false);
        }
      }
      exchange.exclusions = clone(input.exclusions);
      exchange.version += 1;
      return {
        exclusions: clone(exchange.exclusions),
        version: exchange.version,
      };
    },

    async getWishlist(exchangeId: string): Promise<WishlistResponse> {
      const profile = requireUser();
      const { exchange, self } = requireExchangeMember(exchangeId, profile.userId);
      const wl = exchange.wishlists.get(self.rosterId) ?? {
        ideas: "",
        dislikes: "",
        city: "",
        version: 1,
      };
      return clone(wl);
    },

    async putWishlist(exchangeId, input): Promise<WishlistResponse> {
      const profile = requireUser();
      const { exchange, self } = requireExchangeMember(exchangeId, profile.userId);
      const current = exchange.wishlists.get(self.rosterId) ?? {
        ideas: "",
        dislikes: "",
        city: "",
        version: 1,
      };
      if (current.version !== input.expectedVersion) {
        throw new ApiError(409, "VERSION_CONFLICT", nextReqId(), false);
      }
      const updated: WishlistResponse = {
        ideas: input.ideas,
        dislikes: input.dislikes,
        city: input.city,
        version: current.version + 1,
      };
      exchange.wishlists.set(self.rosterId, updated);
      return clone(updated);
    },

    async drawExchange(
      exchangeId,
      input
    ): Promise<{ phase: ExchangeDetail["phase"]; version: number }> {
      const profile = requireUser();
      return runIdempotent(
        `drawExchange:${profile.userId}:${exchangeId}`,
        input.idempotencyKey,
        { expectedVersion: input.expectedVersion },
        () => {
          const { exchange, self } = requireExchangeMember(exchangeId, profile.userId);
          if (self.role !== "host") {
            throw new ApiError(403, "NOT_ALLOWED", nextReqId(), false);
          }
          if (exchange.version !== input.expectedVersion) {
            throw new ApiError(409, "VERSION_CONFLICT", nextReqId(), false);
          }
          if (exchange.phase !== "open") {
            throw new ApiError(409, "NOT_ALLOWED", nextReqId(), false);
          }
          const rosterIds = exchange.roster.map((m) => m.rosterId);
          const pairing = computeDerangement(rosterIds, exchange.exclusions);
          if (!pairing) {
            throw new ApiError(422, "DRAW_IMPOSSIBLE", nextReqId(), false);
          }
          exchange.assignmentRevisionCounter += 1;
          const rev = `rev_${exchange.assignmentRevisionCounter}`;
          exchange.assignments.clear();
          for (const [giverRosterId, recipientRosterId] of pairing.entries()) {
            exchange.assignments.set(giverRosterId, {
              giverRosterId,
              recipientRosterId,
              assignmentRevision: rev,
              locked: false,
              purchased: false,
              needsReview: false,
            });
          }
          exchange.phase = "drawn";
          exchange.version += 1;
          return { phase: exchange.phase, version: exchange.version };
        }
      );
    },

    async getAssignment(exchangeId: string): Promise<AssignmentResponse> {
      const profile = requireUser();
      const { exchange, self } = requireExchangeMember(exchangeId, profile.userId);
      if (exchange.phase === "paused") {
        throw new ApiError(409, "GROUP_PAUSED", nextReqId(), false);
      }
      const assignment = exchange.assignments.get(self.rosterId);
      if (!assignment) {
        throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
      }
      return toAssignmentResponse(exchange, assignment);
    },

    async lockAssignment(exchangeId, input): Promise<AssignmentResponse> {
      const profile = requireUser();
      return runIdempotent(
        `lockAssignment:${profile.userId}:${exchangeId}`,
        input.idempotencyKey,
        {
          expectedVersion: input.expectedVersion,
          assignmentRevision: input.assignmentRevision,
        },
        () => {
          const { exchange, self } = requireExchangeMember(exchangeId, profile.userId);
          if (exchange.phase === "paused") {
            throw new ApiError(409, "GROUP_PAUSED", nextReqId(), false);
          }
          if (exchange.phase !== "drawn") {
            throw new ApiError(409, "NOT_ALLOWED", nextReqId(), false);
          }
          if (exchange.version !== input.expectedVersion) {
            throw new ApiError(409, "VERSION_CONFLICT", nextReqId(), false);
          }
          const assignment = exchange.assignments.get(self.rosterId);
          if (!assignment) {
            throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
          }
          if (assignment.assignmentRevision !== input.assignmentRevision) {
            throw new ApiError(409, "ASSIGNMENT_CHANGED", nextReqId(), false);
          }
          assignment.locked = true;
          assignment.needsReview = false;
          return toAssignmentResponse(exchange, assignment);
        }
      );
    },

    async markPurchased(exchangeId, input): Promise<AssignmentResponse> {
      const profile = requireUser();
      return runIdempotent(
        `markPurchased:${profile.userId}:${exchangeId}`,
        input.idempotencyKey,
        {
          expectedVersion: input.expectedVersion,
          assignmentRevision: input.assignmentRevision,
        },
        () => {
          const { exchange, self } = requireExchangeMember(exchangeId, profile.userId);
          if (exchange.phase === "paused") {
            throw new ApiError(409, "GROUP_PAUSED", nextReqId(), false);
          }
          if (exchange.phase !== "drawn") {
            throw new ApiError(409, "NOT_ALLOWED", nextReqId(), false);
          }
          if (exchange.version !== input.expectedVersion) {
            throw new ApiError(409, "VERSION_CONFLICT", nextReqId(), false);
          }
          const assignment = exchange.assignments.get(self.rosterId);
          if (!assignment) {
            throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
          }
          if (assignment.assignmentRevision !== input.assignmentRevision) {
            throw new ApiError(409, "ASSIGNMENT_CHANGED", nextReqId(), false);
          }
          assignment.locked = true;
          assignment.purchased = true;
          assignment.needsReview = false;
          return toAssignmentResponse(exchange, assignment);
        }
      );
    },

    async leaveExchange(exchangeId, input): Promise<{ left: true }> {
      const profile = requireUser();
      return runIdempotent(
        `leaveExchange:${profile.userId}:${exchangeId}`,
        input.idempotencyKey,
        { expectedVersion: input.expectedVersion },
        () => {
          const { exchange, self } = requireExchangeMember(exchangeId, profile.userId);
          if (exchange.version !== input.expectedVersion) {
            throw new ApiError(409, "VERSION_CONFLICT", nextReqId(), false);
          }

          const departingId = self.rosterId;
          const remainingRoster = exchange.roster.filter((m) => m.rosterId !== departingId);

          // Promote next member to host if host leaves
          if (self.role === "host" && remainingRoster[0]) {
            remainingRoster[0].role = "host";
          }

          if (exchange.phase === "drawn") {
            const departingAssignment = exchange.assignments.get(departingId);
            let incomingAssignment: StoredAssignment | undefined;
            for (const a of exchange.assignments.values()) {
              if (a.recipientRosterId === departingId) {
                incomingAssignment = a;
                break;
              }
            }

            const hasIncidentLock =
              Boolean(departingAssignment?.locked) || Boolean(incomingAssignment?.locked);

            exchange.roster = remainingRoster;
            exchange.assignments.delete(departingId);

            if (hasIncidentLock || remainingRoster.length < 3) {
              exchange.phase = "paused";
              exchange.version += 1;
              return { left: true };
            }

            // Minimal-change repair: try direct splice first
            const remainingIds = remainingRoster.map((m) => m.rosterId);
            const giverId = incomingAssignment?.giverRosterId;
            const targetId = departingAssignment?.recipientRosterId;

            let repaired: Map<string, string> | null = null;
            if (
              giverId &&
              targetId &&
              giverId !== targetId &&
              !isExcluded(exchange.exclusions, giverId, targetId)
            ) {
              repaired = new Map<string, string>();
              for (const [g, a] of exchange.assignments.entries()) {
                repaired.set(g, g === giverId ? targetId : a.recipientRosterId);
              }
            } else {
              const fixedEdges = new Map<string, string>();
              const preferredEdges = new Map<string, string>();
              for (const [g, a] of exchange.assignments.entries()) {
                if (a.recipientRosterId === departingId) continue;
                if (a.locked) {
                  fixedEdges.set(g, a.recipientRosterId);
                } else {
                  preferredEdges.set(g, a.recipientRosterId);
                }
              }
              repaired = computeDerangement(
                remainingIds,
                exchange.exclusions,
                fixedEdges,
                preferredEdges
              );
            }

            if (!repaired) {
              exchange.phase = "paused";
              exchange.version += 1;
              return { left: true };
            }

            exchange.assignmentRevisionCounter += 1;
            const nextRev = `rev_${exchange.assignmentRevisionCounter}`;
            for (const [g, newRecipient] of repaired.entries()) {
              const prev = exchange.assignments.get(g);
              const changed = prev ? prev.recipientRosterId !== newRecipient : true;
              exchange.assignments.set(g, {
                giverRosterId: g,
                recipientRosterId: newRecipient,
                assignmentRevision: nextRev,
                locked: prev?.locked ?? false,
                purchased: prev?.purchased ?? false,
                needsReview: changed ? true : (prev?.needsReview ?? false),
              });
            }
            exchange.version += 1;
            return { left: true };
          }

          exchange.roster = remainingRoster;
          exchange.version += 1;
          return { left: true };
        }
      );
    },

    async endExchange(exchangeId, input): Promise<{ phase: "ended"; version: number }> {
      const profile = requireUser();
      return runIdempotent(
        `endExchange:${profile.userId}:${exchangeId}`,
        input.idempotencyKey,
        { expectedVersion: input.expectedVersion, confirm: input.confirm },
        () => {
          const { exchange, self } = requireExchangeMember(exchangeId, profile.userId);
          if (self.role !== "host") {
            throw new ApiError(403, "NOT_ALLOWED", nextReqId(), false);
          }
          if (exchange.version !== input.expectedVersion) {
            throw new ApiError(409, "VERSION_CONFLICT", nextReqId(), false);
          }
          exchange.phase = "ended";
          exchange.shareActive = false;
          exchange.shareToken = null;
          exchange.version += 1;
          return { phase: "ended", version: exchange.version };
        }
      );
    },

    async getExchangeReveal(exchangeId: string): Promise<ExchangeRevealResponse> {
      const profile = requireUser();
      const { exchange, self } = requireExchangeMember(exchangeId, profile.userId);
      if (currentMs() < Date.parse(exchange.revealAt)) {
        throw new ApiError(423, "SEALED", nextReqId(), false);
      }
      let giverRosterId: string | null = null;
      for (const assignment of exchange.assignments.values()) {
        if (assignment.recipientRosterId === self.rosterId) {
          giverRosterId = assignment.giverRosterId;
          break;
        }
      }
      const giver = exchange.roster.find((m) => m.rosterId === giverRosterId);
      if (!giver) {
        throw new ApiError(404, "RESOURCE_UNAVAILABLE", nextReqId(), false);
      }
      return {
        giverDisplayName: giver.displayName,
        revealAt: exchange.revealAt,
      };
    },
  };
}
