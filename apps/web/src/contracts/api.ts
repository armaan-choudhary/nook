import type { Appearance } from "@/art/appearance";
export type ApiErrorCode =
  | "INVALID_INPUT"
  | "DRAW_IMPOSSIBLE"
  | "LIMIT_REACHED"
  | "SIGN_IN_REQUIRED"
  | "NOT_ALLOWED"
  | "RESOURCE_UNAVAILABLE"
  | "VERSION_CONFLICT"
  | "ASSIGNMENT_CHANGED"
  | "GROUP_PAUSED"
  | "KEY_REUSED"
  | "SEALED"
  | "RATE_LIMITED"
  | "TEMPORARILY_UNAVAILABLE";

export interface ApiErrorPayload {
  error: {
    code: ApiErrorCode;
    requestId: string;
    retryable: boolean;
    retryAfterSeconds?: number;
  };
}

export interface SeasonPolicy {
  id: string;
  labelKey: string;
  acceptingWishesUntil: string;
  wishRevealAt: string;
  timeZone: string;
}

export type WishMediaKind = "image" | "voiceNote" | "doodle";

export type WishUploadState = "pending" | "approved" | "rejected";

export interface WishMediaKindLimits {
  maxCount: number;
  maxBytes: number;
  allowedMediaTypes: string[];
  maxDurationMs?: number;
}

export interface WishMediaLimits {
  maxAttachmentsPerWish: number;
  image?: WishMediaKindLimits;
  voiceNote?: WishMediaKindLimits;
  doodle?: WishMediaKindLimits;
}

export interface WishAttachmentDescriptor {
  id: string;
  kind: WishMediaKind;
  mediaType: string;
  sizeBytes: number;
  durationMs?: number;
}

export interface CreateWishUploadRequest {
  treeToken: string;
  kind: WishMediaKind;
  mediaType: string;
  sizeBytes: number;
  durationMs?: number;
}

export interface WishUploadGrantResponse {
  mediaId: string;
  uploadUrl: string;
  requiredHeaders: Record<string, string>;
  expiresAt: string;
  maxBytes: number;
}

export interface WishUploadRefRequest {
  treeToken: string;
  mediaId: string;
}

export interface WishUploadStatusResponse {
  mediaId: string;
  state: WishUploadState;
}

export interface WishAttachmentReadResponse {
  readUrl: string;
  expiresAt: string;
}

export interface BootstrapResponse {
  policyVersion: string;
  serverNow: string;
  season: SeasonPolicy;
  supportedLocales: string[];
  supportedCurrencies: string[];
  supportedTreeStyles: string[];
  supportedOrnamentIds: string[];
  limits: {
    maxOrnamentsPerTree: number;
    maxWishLength: number;
    maxGuestNameLength: number;
    minExchangeMembers: number;
    maxExchangeMembers: number;
    refreshSeconds: number;
    wishMedia?: WishMediaLimits;
  };
  capabilities: {
    photoWishes: boolean;
    voiceNoteWishes?: boolean;
    doodleWishes?: boolean;
    anonymousThreads: boolean;
    liveSync: boolean;
  };
  artRevision: string;
  manifestUrl: string;
}

export interface MeProfile {
  userId: string;
  displayName: string;
  locale: string;
  timeZone: string;
  activeSeasonId: string | null;
  version: number;
}

export type WishState = "sealed" | "revealable" | "opened";

export interface OwnerOrnament {
  id: string;
  styleId: string;
  placementKey: string;
  wishId: string;
  senderLabel: string | null;
  isAnonymous: boolean;
  revealAt: string;
  state: WishState;
  createdAt: string;
  attachmentKinds?: WishMediaKind[];
}

export interface TreeSummary {
  appearance?: Appearance;
  id: string;
  seasonId: string;
  styleId: string;
  displayName: string;
  shareActive: boolean;
  shareExpiresAt: string | null;
  ornamentCount: number;
  version: number;
}

export interface MeTreeResponse {
  tree: TreeSummary | null;
  canCreateTree: boolean;
  ornaments: OwnerOrnament[];
  nextCursor: string | null;
}

export interface ShareLinkResponse {
  shareUrl: string;
  expiresAt: string;
  version: number;
}

export interface GuestOrnament {
  id: string;
  styleId: string;
  placementKey: string;
}

export interface GuestVisitResponse {
  appearance?: Appearance;
  treeId: string;
  displayName: string;
  styleId: string;
  canContribute: boolean;
  acceptingUntil: string;
  revealAt: string;
  ornaments: GuestOrnament[];
  nextCursor: string | null;
}

export interface SubmitWishRequest {
  treeToken: string;
  styleId: string;
  text: string;
  senderMode: "named" | "anonymous";
  senderLabel?: string;
  attachments?: string[];
}

export interface SubmitWishReceipt {
  ornament: GuestOrnament;
  createdAt: string;
}

export interface WishDetail {
  wishId: string;
  ornamentId: string;
  senderLabel: string | null;
  isAnonymous: boolean;
  text: string;
  revealAt: string;
  openedAt: string | null;
  attachments?: WishAttachmentDescriptor[];
}

export type ExchangePhase = "open" | "drawn" | "paused" | "revealed" | "ended";
export type ExchangeRole = "host" | "member";

export interface ExchangeSummary {
  id: string;
  seasonId: string;
  name: string;
  giftStyleId: string;
  phase: ExchangePhase;
  role: ExchangeRole;
  budgetMinor: number;
  currency: string;
  revealAt: string;
  needsReview: boolean;
  version: number;
}

export interface MeExchangesResponse {
  exchanges: ExchangeSummary[];
  nextCursor: string | null;
}

export interface SafeRosterMember {
  rosterId: string;
  displayName: string;
  role: ExchangeRole;
  isSelf: boolean;
}

export interface ExchangeDetail {
  challenge?: string;
  id: string;
  seasonId: string;
  name: string;
  budgetMinor: number;
  currency: string;
  timeZone: string;
  joinUntil: string;
  revealAt: string;
  phase: ExchangePhase;
  role: ExchangeRole;
  roster: SafeRosterMember[];
  shareActive: boolean;
  needsReview: boolean;
  allowedActions: Array<
    | "invite"
    | "revokeInvite"
    | "editRules"
    | "draw"
    | "editWishlist"
    | "viewAssignment"
    | "lock"
    | "purchase"
    | "leave"
    | "end"
    | "reveal"
  >;
  version: number;
}

export interface CreateExchangeRequest {
  challenge?: string;
  seasonId: string;
  name: string;
  budgetMinor: number;
  currency: string;
  timeZone: string;
  joinUntil: string;
  revealAt: string;
}

export interface ExchangePreviewResponse {
  challenge?: string;
  exchangeId: string;
  name: string;
  budgetMinor: number;
  currency: string;
  revealAt: string;
  joinUntil: string;
  canJoin: boolean;
}

export interface ExclusionPair {
  aRosterId: string;
  bRosterId: string;
}

export interface ExchangeRulesResponse {
  exclusions: ExclusionPair[];
  version: number;
}

export interface WishlistResponse {
  ideas: string;
  dislikes: string;
  city: string;
  version: number;
}

export interface AssignmentResponse {
  assignmentRevision: string;
  recipientDisplayName: string;
  recipientWishlist: {
    ideas: string;
    dislikes: string;
    city: string;
  };
  locked: boolean;
  purchased: boolean;
  needsReview: boolean;
  groupVersion: number;
}

export interface ExchangeRevealResponse {
  giverDisplayName: string;
  revealAt: string;
}
