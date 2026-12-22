import type {
  ApiErrorCode,
  ApiErrorPayload,
  AssignmentResponse,
  BootstrapResponse,
  CreateExchangeRequest,
  CreateWishUploadRequest,
  ExchangeDetail,
  ExchangePreviewResponse,
  ExchangeRevealResponse,
  ExchangeRulesResponse,
  ExchangeSummary,
  ExclusionPair,
  GuestVisitResponse,
  MeExchangesResponse,
  MeProfile,
  MeTreeResponse,
  ShareLinkResponse,
  SubmitWishReceipt,
  SubmitWishRequest,
  TreeSummary,
  WishAttachmentReadResponse,
  WishDetail,
  WishUploadGrantResponse,
  WishUploadRefRequest,
  WishUploadStatusResponse,
  WishlistResponse,
} from "@/contracts/api";

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly requestId: string;
  readonly retryable: boolean;
  readonly retryAfterSeconds?: number;

  constructor(
    status: number,
    code: ApiErrorCode,
    requestId: string,
    retryable: boolean,
    retryAfterSeconds?: number
  ) {
    super(`${code} (${status})`);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.retryable = retryable;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

import type { components } from "@/contracts/generated";
export type Thread = components["schemas"]["Thread"];
export type ThreadRole = "giving" | "receiving";
export type ThreadCommand = components["schemas"]["ThreadCommand"];
export type Mailbox = components["schemas"]["Mailbox"];

export interface NookApiClient {
  getThread(id: string, role: ThreadRole): Promise<Thread>;
  updateThread(id: string, role: ThreadRole, command: ThreadCommand, key: string): Promise<Thread>;
  getMailbox(): Promise<Mailbox>;
  waitForChanges(cursor: string, signal?: AbortSignal): Promise<{cursor: string}>;
  getBootstrap(): Promise<BootstrapResponse>;
  getMe(): Promise<MeProfile>;
  patchMe(input: {
    displayName?: string;
    locale?: string;
    timeZone?: string;
    expectedVersion: number;
  }): Promise<MeProfile>;
  createTree(input: {
    seasonId: string;
    styleId: string;
    idempotencyKey: string;
  }): Promise<TreeSummary>;
  getMeTree(seasonId: string, cursor?: string): Promise<MeTreeResponse>;
  patchTree(
    treeId: string,
    input: { styleId: string; expectedVersion: number; appearance?: TreeSummary["appearance"] }
  ): Promise<TreeSummary>;
  issueTreeLink(
    treeId: string,
    input: { expectedVersion: number; idempotencyKey: string }
  ): Promise<ShareLinkResponse>;
  revokeTreeLink(
    treeId: string,
    input: { expectedVersion: number; idempotencyKey: string }
  ): Promise<{ shareActive: false; version: number }>;
  visitTree(input: { token: string; cursor?: string }): Promise<GuestVisitResponse>;
  createWishUploadGrant(
    input: CreateWishUploadRequest & { idempotencyKey: string }
  ): Promise<WishUploadGrantResponse>;
  uploadWishMediaBlob(grant: WishUploadGrantResponse, blob: Blob): Promise<void>;
  completeWishUpload(
    input: WishUploadRefRequest & { idempotencyKey: string }
  ): Promise<WishUploadStatusResponse>;
  getWishUploadStatus(input: WishUploadRefRequest): Promise<WishUploadStatusResponse>;
  submitWish(input: SubmitWishRequest & { idempotencyKey: string }): Promise<SubmitWishReceipt>;
  getWish(treeId: string, wishId: string): Promise<WishDetail>;
  getWishAttachmentReadUrl(
    treeId: string,
    wishId: string,
    mediaId: string
  ): Promise<WishAttachmentReadResponse>;
  markWishRead(
    treeId: string,
    wishId: string,
    idempotencyKey: string
  ): Promise<{ openedAt: string }>;
  deleteOrnament(
    treeId: string,
    ornamentId: string,
    treeVersion: number
  ): Promise<void>;
  createExchange(
    input: CreateExchangeRequest & { idempotencyKey: string }
  ): Promise<ExchangeSummary>;
  getMeExchanges(seasonId: string, cursor?: string): Promise<MeExchangesResponse>;
  getExchange(exchangeId: string): Promise<ExchangeDetail>;
  issueExchangeLink(
    exchangeId: string,
    input: { expectedVersion: number; idempotencyKey: string }
  ): Promise<ShareLinkResponse>;
  revokeExchangeLink(
    exchangeId: string,
    input: { expectedVersion: number; idempotencyKey: string }
  ): Promise<{ shareActive: false; version: number }>;
  previewExchange(token: string): Promise<ExchangePreviewResponse>;
  joinExchange(input: {
    token: string;
    displayName: string;
    idempotencyKey: string;
  }): Promise<ExchangeSummary>;
  getExchangeRules(exchangeId: string): Promise<ExchangeRulesResponse>;
  putExchangeRules(
    exchangeId: string,
    input: { exclusions: ExclusionPair[]; expectedVersion: number }
  ): Promise<ExchangeRulesResponse>;
  getWishlist(exchangeId: string): Promise<WishlistResponse>;
  putWishlist(
    exchangeId: string,
    input: { ideas: string; dislikes: string; city: string; expectedVersion: number }
  ): Promise<WishlistResponse>;
  drawExchange(
    exchangeId: string,
    input: { expectedVersion: number; idempotencyKey: string }
  ): Promise<{ phase: ExchangeDetail["phase"]; version: number }>;
  getAssignment(exchangeId: string): Promise<AssignmentResponse>;
  lockAssignment(
    exchangeId: string,
    input: {
      expectedVersion: number;
      assignmentRevision: string;
      idempotencyKey: string;
    }
  ): Promise<AssignmentResponse>;
  markPurchased(
    exchangeId: string,
    input: {
      expectedVersion: number;
      assignmentRevision: string;
      idempotencyKey: string;
    }
  ): Promise<AssignmentResponse>;
  leaveExchange(
    exchangeId: string,
    input: { expectedVersion: number; idempotencyKey: string }
  ): Promise<{ left: true }>;
  endExchange(
    exchangeId: string,
    input: { expectedVersion: number; confirm: true; idempotencyKey: string }
  ): Promise<{ phase: "ended"; version: number }>;
  getExchangeReveal(exchangeId: string): Promise<ExchangeRevealResponse>;
}

export type TokenProvider = () => string | null;

export class HttpNookApiClient implements NookApiClient {
  private readonly baseUrl: string;
  private readonly getToken: TokenProvider;
  private readonly onUnauthorized?: () => void;

  constructor(apiOrigin: string, getToken: TokenProvider, onUnauthorized?: () => void) {
    this.baseUrl = `${apiOrigin.replace(/\/+$/, "")}/v1`;
    this.getToken = getToken;
    this.onUnauthorized = onUnauthorized;
  }

  private async request<T>(
    path: string,
    init: RequestInit & {
      auth?: boolean;
      idempotencyKey?: string;
      ifMatch?: string;
    } = {}
  ): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set("Accept", "application/json");
    if (init.body !== undefined) {
      headers.set("Content-Type", "application/json");
    }
    if (init.idempotencyKey) {
      headers.set("Idempotency-Key", init.idempotencyKey);
    }
    if (init.ifMatch) {
      headers.set("If-Match", init.ifMatch);
    }
    let authToken: string | null = null;
    if (init.auth) {
      authToken = this.getToken();
      if (!authToken) {
        throw new ApiError(401, "SIGN_IN_REQUIRED", "client_no_token", false);
      }
      headers.set("Authorization", `Bearer ${authToken}`);
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers,
      cache: "no-store",
    });

    if (res.status === 204) {
      return undefined as T;
    }

    const text = await res.text();
    const retryAfterHeader = res.headers.get("Retry-After");
    const retryAfter = retryAfterHeader ? Number(retryAfterHeader) : undefined;
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        throw new ApiError(
          res.status,
          "TEMPORARILY_UNAVAILABLE",
          "invalid_json",
          res.status >= 500,
          Number.isFinite(retryAfter) ? retryAfter : undefined
        );
      }
    }

    if (!res.ok) {
      const errBody = parsed as Partial<ApiErrorPayload> | null;
      const code = errBody?.error?.code ?? "TEMPORARILY_UNAVAILABLE";
      if (init.auth && res.status === 401 && code === "SIGN_IN_REQUIRED" && authToken === this.getToken()) {
        this.onUnauthorized?.();
      }
      throw new ApiError(
        res.status,
        code,
        errBody?.error?.requestId ?? "unknown",
        errBody?.error?.retryable ?? res.status >= 500,
        Number.isFinite(retryAfter) ? retryAfter : errBody?.error?.retryAfterSeconds
      );
    }

    return parsed as T;
  }

  getThread(id: string, role: ThreadRole) {
    return this.request<Thread>(`/exchanges/${encodeURIComponent(id)}/threads/${role}`, { auth: true });
  }

  updateThread(id: string, role: ThreadRole, command: ThreadCommand, key: string) {
    return this.request<Thread>(`/exchanges/${encodeURIComponent(id)}/threads/${role}`, {
      auth: true, method: "POST", body: JSON.stringify(command), idempotencyKey: key,
    });
  }

  getMailbox() {
    return this.request<Mailbox>("/me/mailbox", { auth: true });
  }

  waitForChanges(cursor: string, signal?: AbortSignal) {
    return this.request<{cursor: string}>(`/me/changes?cursor=${encodeURIComponent(cursor)}`, { auth: true, signal });
  }

  getBootstrap() {
    return this.request<BootstrapResponse>("/bootstrap");
  }

  getMe() {
    return this.request<MeProfile>("/me", { auth: true });
  }

  patchMe(input: {
    displayName?: string;
    locale?: string;
    timeZone?: string;
    expectedVersion: number;
  }) {
    return this.request<MeProfile>("/me", {
      method: "PATCH",
      auth: true,
      body: JSON.stringify(input),
    });
  }

  createTree(input: { seasonId: string; styleId: string; idempotencyKey: string }) {
    return this.request<TreeSummary>("/trees", {
      method: "POST",
      auth: true,
      idempotencyKey: input.idempotencyKey,
      body: JSON.stringify({ seasonId: input.seasonId, styleId: input.styleId }),
    });
  }

  getMeTree(seasonId: string, cursor?: string) {
    const qs = new URLSearchParams({ seasonId });
    if (cursor) qs.set("cursor", cursor);
    return this.request<MeTreeResponse>(`/me/tree?${qs.toString()}`, { auth: true });
  }

  patchTree(treeId: string, input: { styleId: string; expectedVersion: number; appearance?: TreeSummary["appearance"] }) {
    return this.request<TreeSummary>(`/trees/${encodeURIComponent(treeId)}`, {
      method: "PATCH",
      auth: true,
      body: JSON.stringify(input),
    });
  }

  issueTreeLink(
    treeId: string,
    input: { expectedVersion: number; idempotencyKey: string }
  ) {
    return this.request<ShareLinkResponse>(
      `/trees/${encodeURIComponent(treeId)}/links`,
      {
        method: "POST",
        auth: true,
        idempotencyKey: input.idempotencyKey,
        body: JSON.stringify({ expectedVersion: input.expectedVersion }),
      }
    );
  }

  revokeTreeLink(
    treeId: string,
    input: { expectedVersion: number; idempotencyKey: string }
  ) {
    return this.request<{ shareActive: false; version: number }>(
      `/trees/${encodeURIComponent(treeId)}/links/revoke`,
      {
        method: "POST",
        auth: true,
        idempotencyKey: input.idempotencyKey,
        body: JSON.stringify({ expectedVersion: input.expectedVersion }),
      }
    );
  }

  visitTree(input: { token: string; cursor?: string }) {
    return this.request<GuestVisitResponse>("/visits", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  createWishUploadGrant(input: CreateWishUploadRequest & { idempotencyKey: string }) {
    const { idempotencyKey, ...payload } = input;
    return this.request<WishUploadGrantResponse>("/visits/uploads", {
      method: "POST",
      idempotencyKey,
      body: JSON.stringify(payload),
    });
  }

  async uploadWishMediaBlob(grant: WishUploadGrantResponse, blob: Blob) {
    // Expiration is enforced by the service even if the device clock is wrong.
    if (!Number.isFinite(Date.parse(grant.expiresAt))) {
      throw new ApiError(403, "RESOURCE_UNAVAILABLE", "client_grant_expired", false);
    }
    if (blob.size <= 0 || blob.size > grant.maxBytes) {
      throw new ApiError(400, "INVALID_INPUT", "client_size_limit", false);
    }
    const baseAbsolute =
      typeof window !== "undefined"
        ? new URL(this.baseUrl, window.location.origin)
        : new URL(this.baseUrl, "http://localhost");
    const apiOrigin = baseAbsolute.origin;
    let uploadUrl: URL;
    try {
      uploadUrl = new URL(grant.uploadUrl, baseAbsolute);
    } catch {
      throw new ApiError(400, "INVALID_INPUT", "client_invalid_upload_url", false);
    }
    const isSameOrigin = uploadUrl.origin === apiOrigin;
    const isAllowedScheme = uploadUrl.protocol === "https:" || (isSameOrigin && uploadUrl.protocol === "http:");
    if (!isAllowedScheme) {
      throw new ApiError(400, "INVALID_INPUT", "client_invalid_upload_url", false);
    }
    const headers = new Headers(grant.requiredHeaders);
    if (!isSameOrigin) {
      headers.delete("Authorization");
    }
    const res = await fetch(uploadUrl, {
      method: "PUT",
      headers,
      body: blob,
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      let errBody: Partial<ApiErrorPayload> | null = null;
      if (text) {
        try {
          errBody = JSON.parse(text) as Partial<ApiErrorPayload>;
        } catch {
          errBody = null;
        }
      }
      const retryAfterHeader = res.headers.get("Retry-After");
      const retryAfter = retryAfterHeader ? Number(retryAfterHeader) : undefined;
      throw new ApiError(
        res.status,
        errBody?.error?.code ?? (res.status === 429 ? "RATE_LIMITED" : "TEMPORARILY_UNAVAILABLE"),
        errBody?.error?.requestId ?? "client_upload_failed",
        errBody?.error?.retryable ?? (res.status >= 500 || res.status === 429),
        Number.isFinite(retryAfter) ? retryAfter : errBody?.error?.retryAfterSeconds
      );
    }
  }

  completeWishUpload(input: WishUploadRefRequest & { idempotencyKey: string }) {
    const { idempotencyKey, ...payload } = input;
    return this.request<WishUploadStatusResponse>("/visits/uploads/complete", {
      method: "POST",
      idempotencyKey,
      body: JSON.stringify(payload),
    });
  }

  getWishUploadStatus(input: WishUploadRefRequest) {
    return this.request<WishUploadStatusResponse>("/visits/uploads/status", {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  submitWish(input: SubmitWishRequest & { idempotencyKey: string }) {
    const { idempotencyKey, ...payload } = input;
    return this.request<SubmitWishReceipt>("/visits/wishes", {
      method: "POST",
      idempotencyKey,
      body: JSON.stringify(payload),
    });
  }

  getWish(treeId: string, wishId: string) {
    return this.request<WishDetail>(
      `/trees/${encodeURIComponent(treeId)}/wishes/${encodeURIComponent(wishId)}`,
      { auth: true }
    );
  }

  async getWishAttachmentReadUrl(treeId: string, wishId: string, mediaId: string) {
    const token = this.getToken();
    const result = await this.request<WishAttachmentReadResponse>(
      `/trees/${encodeURIComponent(treeId)}/wishes/${encodeURIComponent(wishId)}/attachments/${encodeURIComponent(mediaId)}`,
      { auth: true }
    );
    if (!result) return result;
    const baseAbsolute =
      typeof window !== "undefined"
        ? new URL(this.baseUrl, window.location.origin)
        : new URL(this.baseUrl, "http://localhost");
    const apiOrigin = baseAbsolute.origin;
    let url: URL;
    try {
      url = new URL(result.readUrl, baseAbsolute);
    } catch {
      throw new ApiError(404, "RESOURCE_UNAVAILABLE", "media_unavailable", false);
    }
    const isSameOrigin = url.origin === apiOrigin;
    const isAllowedScheme = url.protocol === "https:" || (isSameOrigin && url.protocol === "http:");
    if (!isAllowedScheme || !token || token !== this.getToken()) {
      throw new ApiError(404, "RESOURCE_UNAVAILABLE", "media_unavailable", false);
    }
    const response = await fetch(url, {
      headers: isSameOrigin ? { Authorization: "Bearer " + token } : undefined,
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
    });
    if (!response.ok || token !== this.getToken()) {
      throw new ApiError(404, "RESOURCE_UNAVAILABLE", "media_unavailable", false);
    }
    return { ...result, readUrl: URL.createObjectURL(await response.blob()) };
  }

  markWishRead(treeId: string, wishId: string, idempotencyKey: string) {
    return this.request<{ openedAt: string }>(
      `/trees/${encodeURIComponent(treeId)}/wishes/${encodeURIComponent(wishId)}/read`,
      {
        method: "POST",
        auth: true,
        idempotencyKey,
        body: JSON.stringify({}),
      }
    );
  }

  deleteOrnament(treeId: string, ornamentId: string, treeVersion: number) {
    return this.request<void>(
      `/trees/${encodeURIComponent(treeId)}/ornaments/${encodeURIComponent(ornamentId)}?expectedVersion=${encodeURIComponent(String(treeVersion))}`,
      {
        method: "DELETE",
        auth: true,
        ifMatch: String(treeVersion),
      }
    );
  }

  createExchange(input: CreateExchangeRequest & { idempotencyKey: string }) {
    const { idempotencyKey, ...payload } = input;
    return this.request<ExchangeSummary>("/exchanges", {
      method: "POST",
      auth: true,
      idempotencyKey,
      body: JSON.stringify(payload),
    });
  }

  getMeExchanges(seasonId: string, cursor?: string) {
    const qs = new URLSearchParams({ seasonId });
    if (cursor) qs.set("cursor", cursor);
    return this.request<MeExchangesResponse>(`/me/exchanges?${qs.toString()}`, {
      auth: true,
    });
  }

  getExchange(exchangeId: string) {
    return this.request<ExchangeDetail>(
      `/exchanges/${encodeURIComponent(exchangeId)}`,
      { auth: true }
    );
  }

  issueExchangeLink(
    exchangeId: string,
    input: { expectedVersion: number; idempotencyKey: string }
  ) {
    return this.request<ShareLinkResponse>(
      `/exchanges/${encodeURIComponent(exchangeId)}/links`,
      {
        method: "POST",
        auth: true,
        idempotencyKey: input.idempotencyKey,
        body: JSON.stringify({ expectedVersion: input.expectedVersion }),
      }
    );
  }

  revokeExchangeLink(
    exchangeId: string,
    input: { expectedVersion: number; idempotencyKey: string }
  ) {
    return this.request<{ shareActive: false; version: number }>(
      `/exchanges/${encodeURIComponent(exchangeId)}/links/revoke`,
      {
        method: "POST",
        auth: true,
        idempotencyKey: input.idempotencyKey,
        body: JSON.stringify({ expectedVersion: input.expectedVersion }),
      }
    );
  }

  previewExchange(token: string) {
    return this.request<ExchangePreviewResponse>("/exchange-previews", {
      method: "POST",
      body: JSON.stringify({ token }),
    });
  }

  joinExchange(input: {
    token: string;
    displayName: string;
    idempotencyKey: string;
  }) {
    return this.request<ExchangeSummary>("/exchanges/join", {
      method: "POST",
      auth: true,
      idempotencyKey: input.idempotencyKey,
      body: JSON.stringify({ token: input.token, displayName: input.displayName }),
    });
  }

  getExchangeRules(exchangeId: string) {
    return this.request<ExchangeRulesResponse>(
      `/exchanges/${encodeURIComponent(exchangeId)}/rules`,
      { auth: true }
    );
  }

  putExchangeRules(
    exchangeId: string,
    input: { exclusions: ExclusionPair[]; expectedVersion: number }
  ) {
    return this.request<ExchangeRulesResponse>(
      `/exchanges/${encodeURIComponent(exchangeId)}/rules`,
      {
        method: "PUT",
        auth: true,
        body: JSON.stringify(input),
      }
    );
  }

  getWishlist(exchangeId: string) {
    return this.request<WishlistResponse>(
      `/exchanges/${encodeURIComponent(exchangeId)}/wishlist`,
      { auth: true }
    );
  }

  putWishlist(
    exchangeId: string,
    input: { ideas: string; dislikes: string; city: string; expectedVersion: number }
  ) {
    return this.request<WishlistResponse>(
      `/exchanges/${encodeURIComponent(exchangeId)}/wishlist`,
      {
        method: "PUT",
        auth: true,
        body: JSON.stringify(input),
      }
    );
  }

  drawExchange(
    exchangeId: string,
    input: { expectedVersion: number; idempotencyKey: string }
  ) {
    return this.request<{ phase: ExchangeDetail["phase"]; version: number }>(
      `/exchanges/${encodeURIComponent(exchangeId)}/draw`,
      {
        method: "POST",
        auth: true,
        idempotencyKey: input.idempotencyKey,
        body: JSON.stringify({ expectedVersion: input.expectedVersion }),
      }
    );
  }

  getAssignment(exchangeId: string) {
    return this.request<AssignmentResponse>(
      `/exchanges/${encodeURIComponent(exchangeId)}/assignment`,
      { auth: true }
    );
  }

  lockAssignment(
    exchangeId: string,
    input: {
      expectedVersion: number;
      assignmentRevision: string;
      idempotencyKey: string;
    }
  ) {
    return this.request<AssignmentResponse>(
      `/exchanges/${encodeURIComponent(exchangeId)}/lock`,
      {
        method: "POST",
        auth: true,
        idempotencyKey: input.idempotencyKey,
        body: JSON.stringify({
          expectedVersion: input.expectedVersion,
          assignmentRevision: input.assignmentRevision,
        }),
      }
    );
  }

  markPurchased(
    exchangeId: string,
    input: {
      expectedVersion: number;
      assignmentRevision: string;
      idempotencyKey: string;
    }
  ) {
    return this.request<AssignmentResponse>(
      `/exchanges/${encodeURIComponent(exchangeId)}/purchase`,
      {
        method: "POST",
        auth: true,
        idempotencyKey: input.idempotencyKey,
        body: JSON.stringify({
          expectedVersion: input.expectedVersion,
          assignmentRevision: input.assignmentRevision,
        }),
      }
    );
  }

  leaveExchange(
    exchangeId: string,
    input: { expectedVersion: number; idempotencyKey: string }
  ) {
    return this.request<{ left: true }>(
      `/exchanges/${encodeURIComponent(exchangeId)}/leave`,
      {
        method: "POST",
        auth: true,
        idempotencyKey: input.idempotencyKey,
        body: JSON.stringify({ expectedVersion: input.expectedVersion }),
      }
    );
  }

  endExchange(
    exchangeId: string,
    input: { expectedVersion: number; confirm: true; idempotencyKey: string }
  ) {
    return this.request<{ phase: "ended"; version: number }>(
      `/exchanges/${encodeURIComponent(exchangeId)}/end`,
      {
        method: "POST",
        auth: true,
        idempotencyKey: input.idempotencyKey,
        body: JSON.stringify({
          expectedVersion: input.expectedVersion,
          confirm: input.confirm,
        }),
      }
    );
  }

  getExchangeReveal(exchangeId: string) {
    return this.request<ExchangeRevealResponse>(
      `/exchanges/${encodeURIComponent(exchangeId)}/reveal`,
      { auth: true }
    );
  }
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `idk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
