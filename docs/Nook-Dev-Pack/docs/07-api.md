# 07 · HTTP contract

Implement a versioned JSON API. Mount the routes below under `/v1`. Author OpenAPI before connecting the live web client. Check schema drift against the current typed adapter and use closed output schemas with explicit field allowlists. All placeholders here are synthetic.

## Common conventions

- Visitor means no account required. Signed means a validated access token. Owner, member and host refer to current resource relationships checked server-side.
- Use bearer access tokens on private calls. A link token is a separate, purpose-bound value. Send link material only in a redacted POST body. Pagination cursor fields (`nextCursor`) are reserved for winter-2026 scale and currently return `null`.
- A create returns 201, a read or confirmed change returns 200, a successful empty action may return 204. Include the authoritative resource version in write responses. A tree appearance save increments the tree version; exchange rules use the exchange version; a wishlist has its own version.
- Match the current adapter's headers: it sends `Idempotency-Key` on tree creation, link issue/revoke, wish submit/read, exchange creation, join, draw, lock, purchase, leave and end. `PATCH /me`, `PATCH /trees/{t}`, rules/wishlist `PUT`s use body `expectedVersion` without an idempotency header; ornament deletion uses `If-Match` with the tree version. Do not silently make an unimplemented header mandatory. Always bind shopping commands to the current `assignmentRevision` as well as exchange version. User IDs are derived from the principal. A roster ID may be provided for host-managed exclusions only.
- All resource-specific reads are private and uncached by shared caches. Return `requestId` on errors. Never echo input tokens or message bodies in error details. Dates use RFC 3339 UTC. Amounts are integers.

## Discovery, trees and wishes

| Method and route | Caller | Input → allowed result |
| --- | --- | --- |
| GET /health | Operator / platform health check | Minimal healthy response only; no account, stage secrets or table data. Not consumed by the web app |
| GET /bootstrap | Visitor | `{policyVersion,serverNow,season,supportedLocales,supportedCurrencies,supportedTreeStyles,supportedOrnamentIds,limits,capabilities,artRevision,manifestUrl}`; see the exact nested season, limit and capability fields below |
| GET /me | Signed | `{userId,displayName,locale,timeZone,activeSeasonId,version}` |
| PATCH /me | Signed | `{displayName?,locale?,timeZone?,expectedVersion}` → updated profile |
| POST /trees | Signed | `{seasonId,styleId}` + `Idempotency-Key` → tree summary; return existing pointer on a concurrent create |
| GET /me/tree | Signed | `seasonId` and optional cursor → `{tree|null,canCreateTree,ornaments,nextCursor}`. Load memberships separately |
| PATCH /trees/{t} | Owner | `{styleId,appearance?,expectedVersion}` → updated tree summary. A supplied appearance replaces the full saved appearance; omission preserves it |
| POST /trees/{t}/links | Owner | `{expectedVersion}` + `Idempotency-Key` → `{shareUrl,expiresAt,version}`; `shareUrl` must resolve to `/visit#token=<encoded token>` |
| POST /trees/{t}/links/revoke | Owner | `{expectedVersion}` + `Idempotency-Key` → `{shareActive:false,version}` |
| POST /visits | Visitor | `{token,cursor?}` → safe public projection, contribution window and current tree appearance |
| POST /visits/wishes | Visitor | Current request: `{treeToken,styleId,text,senderMode,senderLabel?}` + `Idempotency-Key` → `{ornament:{id,styleId,placementKey},createdAt}`. A media-enabled schema adds `attachments?:[approvedMediaId]` |
| GET /trees/{t}/wishes/{w} | Owner | After reveal only → `{wishId,ornamentId,senderLabel,isAnonymous,text,revealAt,openedAt,attachments?}`; media-enabled responses include owner-only attachment descriptors, never media URLs |
| POST /trees/{t}/wishes/{w}/read | Owner | Empty JSON body + `Idempotency-Key`; after reveal only → `{openedAt}` |
| DELETE /trees/{t}/ornaments/{o} | Owner | `If-Match: <tree version>` → 204. Must remove the wish and ornament together without opening |

Organise the owner ornament list with wish references and seal metadata. The guest projection gets a different type. It cannot acquire owner fields simply by sending a query flag. A tree owner visiting a shared URL gets guest mode until they explicitly open their own view. GET /me/tree without an existing pointer returns an empty owner result with creation eligibility. GET /me/exchanges works even when the account has not yet created a tree. Signed-in invitees must be able to join without finishing unrelated tree customisation.

The current web adapter's compact projection shapes are:

- `TreeSummary`: `{id,seasonId,styleId,appearance?,displayName,shareActive,shareExpiresAt,ornamentCount,version}`.
- Owner ornament: `{id,styleId,placementKey,wishId,senderLabel,isAnonymous,revealAt,state,createdAt}`, where `state` is `sealed`, `revealable` or `opened`.
- Guest visit: `{treeId,appearance?,displayName,styleId,canContribute,acceptingUntil,revealAt,ornaments:[{id,styleId,placementKey}],nextCursor}`. Do not include wish IDs, sender labels, read state, owner controls or exchange data.
- `ExchangeSummary`: `{id,seasonId,name,giftStyleId,phase,role,budgetMinor,currency,revealAt,needsReview,version}`. `role` is `host` or `member`; `phase` is `open`, `drawn`, `paused`, `revealed` or `ended`.
- Exchange roster member: `{rosterId,displayName,role,isSelf}`. `allowedActions` is an explicit list of actions for the current member and phase, not a client-calculated permission grant.
- API errors: `{error:{code,requestId,retryable,retryAfterSeconds?}}`. Codes must be in the current client catalogue; unknown error codes are treated as temporary failure.

The bootstrap DTO uses `limits:{maxOrnamentsPerTree,maxWishLength,maxGuestNameLength,minExchangeMembers,maxExchangeMembers,refreshSeconds}` and currently has `capabilities:{photoWishes,anonymousThreads,liveSync}` (with optional `doodleWishes` in `contracts/openapi.yaml`). Optional wish media fields (`attachments` on wish submission/detail and `attachmentKinds` on owner ornament metadata) already exist in `contracts/openapi.yaml` and are gated behind those capability flags. The client always supports focus refresh and polling, so `liveSync` must not imply that polling can be skipped unless an authorised push path is actually deployed.

## Exchanges

| Method and route | Caller | Input → allowed result |
| --- | --- | --- |
| POST /exchanges | Signed | `{seasonId,name,budgetMinor,currency,timeZone,joinUntil,revealAt,challenge?}` + `Idempotency-Key` → own `ExchangeSummary` |
| GET /me/exchanges | Signed | `seasonId` and optional cursor → own summaries `{id,seasonId,name,giftStyleId,phase,role,budgetMinor,currency,revealAt,needsReview,version}` only, suitable for gift representations |
| GET /exchanges/{e} | Member | `{id,seasonId,name,challenge?,budgetMinor,currency,timeZone,joinUntil,revealAt,phase,role,roster,shareActive,needsReview,allowedActions,version}`; allowed actions are `invite`, `revokeInvite`, `editRules`, `draw`, `editWishlist`, `viewAssignment`, `lock`, `purchase`, `leave`, `end`, `reveal` |
| POST /exchanges/{e}/links | Host | `{expectedVersion}` + `Idempotency-Key` → `{shareUrl,expiresAt,version}`; `shareUrl` must resolve to `/exchange/join#token=<encoded token>` |
| POST /exchanges/{e}/links/revoke | Host | `{expectedVersion}` + `Idempotency-Key` → `{shareActive:false,version}` |
| POST /exchange-previews | Visitor | `{token}` → minimal preview `{exchangeId,name,challenge?,budgetMinor,currency,revealAt,joinUntil,canJoin}` |
| POST /exchanges/join | Signed | `{token,displayName}` + `Idempotency-Key` → membership summary or existing membership |
| GET /exchanges/{e}/rules | Host | `{exclusions:[{aRosterId,bRosterId}],version}` only |
| PUT /exchanges/{e}/rules | Host | `{exclusions,expectedVersion}` using the current exchange version → validated rules and new version |
| GET /exchanges/{e}/wishlist | Member | Own `{ideas,dislikes,city,version}` |
| PUT /exchanges/{e}/wishlist | Member | `{ideas,dislikes,city,expectedVersion}` using the wishlist version → saved list and new version |
| POST /exchanges/{e}/draw | Host | `{expectedVersion}` + `Idempotency-Key` → `{phase,version}`. No pairs in result |
| GET /exchanges/{e}/assignment | Member | `{assignmentRevision,recipientDisplayName,recipientWishlist:{ideas,dislikes,city},locked,purchased,needsReview,groupVersion}` for the caller's own active giver edge |
| POST /exchanges/{e}/lock | Member | `{expectedVersion,assignmentRevision}` + `Idempotency-Key` → updated own assignment projection |
| POST /exchanges/{e}/purchase | Member | `{expectedVersion,assignmentRevision}` + `Idempotency-Key` → updated own assignment projection |
| POST /exchanges/{e}/leave | Member | `{expectedVersion}` + `Idempotency-Key`, self only → `{left:true}` |
| POST /exchanges/{e}/end | Host | `{expectedVersion,confirm:true}` + `Idempotency-Key` → `{phase:"ended",version}` |
| GET /exchanges/{e}/reveal | Member | Only after the exchange's reveal instant → `{giverDisplayName,revealAt}` for the caller only |

After a repair, the assignment endpoint and member summary may report `needsReview` to a changed giver. If an explicit acknowledgement is implemented, require the exact revision. A successful lock may acknowledge it. The client must present the current assignment before enabling lock. On conflict discard stale private state, refetch and ask again.

The tree `appearance` object currently has `{version:1,tree,topper,pet,petName,lights,decor}`. It is the saved visual customization, not a client-supplied asset path. The web client sends the whole object on save; validate its closed shape and catalogue IDs server-side. Include it in owner and visitor tree responses, but never expose owner-only wish metadata in the visitor projection. An absent response value means the web uses its original appearance fallback. The current base `styleId` remains separate from `appearance.tree`; the web sends the existing base style when saving appearance.

For wish submission, require nonempty trimmed text within bootstrap's `maxWishLength`; require `senderLabel` for `senderMode:"named"`, and omit it for `senderMode:"anonymous"`. A sender label is self-reported plain text, never verified identity. `styleId` must be one of the active `supportedOrnamentIds`. The current request is text-only. When media is enabled, add only approved attachment IDs to the same idempotent wish command; text-only submission must continue to work.

When wish media is enabled, each post-reveal attachment descriptor is `{id,kind,mediaType,sizeBytes,durationMs?}`. Request a short-lived read URL only from the separate attachment route after reveal. Before reveal, owner metadata may list `attachmentKinds` but must not contain filenames, URLs, bytes, transcript text or binary content. The guest projection never reports attachment kinds.

`challenge` is optional, trimmed plain text, at most 100 characters. The current form offers `Handmade`, `Inside joke`, `One colour`, `Under budget`, or a custom value; accept the custom value rather than enforcing those suggestions as an enum. Return it only in member detail and invite preview. It is descriptive context and does not alter draw rules.

The current frontend does not call backend endpoints for winter sky, snowfall, radio, volume, transient light toggling or chimes. These are device-local settings. Wish images, voice notes and doodles, anonymous exchange threads, mailbox and push remain future work; the current wish request contains no media ID.

Invite tokens belong in URL fragments, never in a path or query string. The tree UI shares the returned URL directly, and the exchange UI normalizes the returned URL to its join route. There is no `/t/{token}` route in the current web app; the fixture adapter currently returns that shape, so align it when integrating or use the fragment URLs above from the service.

## Optional P1 endpoints

`contracts/openapi.yaml` defines 40 operations total: 32 core operations (including `GET /health`) and the 8 optional operations below.

| Method and route | Rule |
| --- | --- |
| POST /visits/uploads | Visitor with valid tree token: `{treeToken,kind,mediaType,sizeBytes,durationMs?}` + `Idempotency-Key` → `{mediaId,uploadUrl,requiredHeaders,expiresAt,maxBytes}` for one constrained staging object. `kind` is `image`, `voiceNote` or `doodle` |
| POST /visits/uploads/complete | Same tree token and upload grant: `{treeToken,mediaId}` + `Idempotency-Key` → `{mediaId,state}` where state is pending, approved or rejected. Bind processing to the exact staged object version |
| POST /visits/uploads/status | Visitor with the same tree token: `{treeToken,mediaId}` → current processing state only; never returns the object or another upload's metadata |
| GET /trees/{t}/wishes/{w}/attachments/{m} | Owner, after wish reveal only → `{readUrl,expiresAt}` or streamed bytes; `private, no-store` |
| GET /me/mailbox | Authenticated cursor → minimal permitted events, filtered against current membership |
| GET /me/changes | `waitForChanges`: Authenticated query `cursor` (empty on first connection) → `ChangeHint` `{cursor}`. Local/optional change feed hint |
| GET /exchanges/{e}/threads/{role} | Role is giving or receiving. Resolve current edge on server. Return alias-labelled messages without identity data |
| POST /exchanges/{e}/threads/{role} | Plain text and opaque thread revision → safe message receipt. Reject obsolete or paused threads |

## Example projections

A link visitor can receive the following decoration. This list should be safe even if someone saves the response. Wish attachment kinds and content stay out of this projection.

```json
{"treeId":"tree_demo","appearance":{"version":1,"tree":"spruce","topper":"star","pet":"tabby","petName":"","lights":"original","decor":{}},"displayName":"Demo owner","styleId":"spruce","canContribute":true,"acceptingUntil":"2026-12-24T18:30:00Z","revealAt":"2026-12-24T18:30:00Z","ornaments":[{"id":"o_demo","styleId":"penguin","placementKey":"slot_1"}],"nextCursor":null}
```

The owner can separately receive the following sealed metadata. A wish body or media URL here is a release-blocking defect.

```json
{"id":"o_demo","styleId":"penguin","placementKey":"slot_1","wishId":"w_demo","senderLabel":"A friend","isAnonymous":false,"revealAt":"2026-12-24T18:30:00Z","state":"sealed","createdAt":"2026-12-18T12:00:00Z"}
```

For a stale assignment, return a stable code that maps to copy in the client catalogue.

```json
{"error":{"code":"ASSIGNMENT_CHANGED","requestId":"req_demo","retryable":false}}
```

| Status | Example codes | Response behaviour |
| --- | --- | --- |
| 400 / 422 | INVALID_INPUT, DRAW_IMPOSSIBLE, LIMIT_REACHED | Show safe field hints or revise rules, no partial result |
| 401 | SIGN_IN_REQUIRED | Authenticate, preserve safe intent |
| 403 / 404 | NOT_ALLOWED, RESOURCE_UNAVAILABLE | Hide inaccessible resources. Unknown and invalid links appear equivalent |
| 409 | VERSION_CONFLICT, ASSIGNMENT_CHANGED, GROUP_PAUSED, KEY_REUSED | Refresh state and seek confirmation where needed |
| 423 | SEALED | Only to authorised viewer with safe release instant. Others get generic unavailable |
| 429 | RATE_LIMITED | Honour Retry-After and preserve unsent draft |
| 503 | TEMPORARILY_UNAVAILABLE | Retry safe reads with backoff. Reuse command key on ambiguous failure |

Never expose raw storage records, stack traces, graph edges, identities in anonymous threads, expired link contents or debugging fields.
