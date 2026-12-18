# 07 · HTTP contract

Implement a versioned JSON API. Mount the routes below under `/v1`. Author OpenAPI in the implementation repo before client wiring. Check schema drift and use closed output schemas with explicit field allowlists. All placeholders here are synthetic.

## Common conventions

- Visitor means no account required. Signed means a validated access token. Owner, member and host refer to current resource relationships checked server-side.
- Use bearer access tokens on private calls. A link token is a separate, purpose-bound value. Send link material only in a redacted POST body. Use opaque pagination cursors for collections.
- A create returns 201, a read or confirmed change returns 200, a successful empty action may return 204. Get the authoritative resource version in the body of responses used for writes.
- Send `Idempotency-Key` for commands with side effects. Include `expectedVersion` in versioned command bodies. Always bind shopping commands to `assignmentRevision`. User IDs are derived from the principal. A roster ID may be provided for host-managed exclusions only.
- All resource-specific reads are private and uncached by shared caches. Return `requestId` on errors. Never echo input tokens or message bodies in error details. Dates use RFC 3339 UTC. Amounts are integers.

## Discovery, trees and wishes

| Method and route | Caller | Input → allowed result |
| --- | --- | --- |
| GET /bootstrap | Visitor | Public policy, serverNow, season, locale keys, limits, capabilities, art revision and manifest URL |
| GET /me | Signed | Own display profile, preferences and season pointer if present |
| PATCH /me | Signed | Display name, supported locale or zone and version → own profile |
| POST /trees | Signed | Season ID and supported style → own tree reference, existing or created |
| GET /me/tree | Signed | Season and cursor → private tree summary, permitted ornaments and next cursor. Load memberships separately |
| PATCH /trees/{t} | Owner | Style choice and version → new tree version |
| POST /trees/{t}/links | Owner | Version → newly issued or rotated share URL and expiry |
| POST /trees/{t}/links/revoke | Owner | Version → sharing disabled |
| POST /visits | Visitor | Tree link token and optional cursor → safe public projection, contribution eligibility and current art policy |
| POST /visits/wishes | Visitor | Tree token, style ID, plain text, sender mode, optional label and approved media ID → minimal ornament receipt |
| GET /trees/{t}/wishes/{w} | Owner | After reveal only → sender label if permitted, text and optional temporary image access |
| POST /trees/{t}/wishes/{w}/read | Owner | After reveal only → mark read idempotently |
| DELETE /trees/{t}/ornaments/{o} | Owner | Conditional removal using If-Match tree version → 204 |

Organise the owner ornament list with wish references and seal metadata. The guest projection gets a different type. It cannot acquire owner fields simply by sending a query flag. A tree owner visiting a shared URL gets guest mode until they explicitly open their own view. GET /me/tree without an existing pointer returns an empty owner result with creation eligibility. GET /me/exchanges works even when the account has not yet created a tree. Signed-in invitees must be able to join without finishing unrelated tree customisation.

## Exchanges

| Method and route | Caller | Input → allowed result |
| --- | --- | --- |
| POST /exchanges | Signed | Season, name, budgetMinor, currency, timeZone, joinUntil, revealAt → private member summary |
| GET /me/exchanges | Signed | Season and cursor → own active or revealed summaries only, suitable for gift representations |
| GET /exchanges/{e} | Member | Group name, schedule, budget, safe roster, own role, phase, version and allowed actions |
| POST /exchanges/{e}/links | Host | Open version → exchange invite URL and expiry |
| POST /exchanges/{e}/links/revoke | Host | Open version → no further joins via old link |
| POST /exchange-previews | Visitor | Exchange token → minimal preview and eligibility to request join |
| POST /exchanges/join | Signed | Exchange token and chosen display name → membership or existing membership |
| GET /exchanges/{e}/rules | Host | Exclusions and version only |
| PUT /exchanges/{e}/rules | Host | Open version and unordered pairs of current roster IDs → validated rules |
| GET /exchanges/{e}/wishlist | Member | Own ideas, dislikes, optional city and wishlist version |
| PUT /exchanges/{e}/wishlist | Member | Self only, initial list version zero, later actual version → saved list |
| POST /exchanges/{e}/draw | Host | Open version → phase and version. No pairs in result |
| GET /exchanges/{e}/assignment | Member | Active giver's current recipient label, wishlist, lock state and private assignment revision |
| POST /exchanges/{e}/lock | Member | Group version and assignment revision → confirmed lock and new version |
| POST /exchanges/{e}/purchase | Member | Exact locked revision and version → own purchased state |
| POST /exchanges/{e}/leave | Member | Current version, self only → generic left receipt |
| POST /exchanges/{e}/end | Host | Open or paused version and explicit confirmation → ended state |
| GET /exchanges/{e}/reveal | Member | Only after the exchange's reveal instant → caller's own giver display name |

After a repair, the assignment endpoint and member summary may report `needsReview` to a changed giver. If an explicit acknowledgement is implemented, require the exact revision. A successful lock may acknowledge it. The client must present the current assignment before enabling lock. On conflict discard stale private state, refetch and ask again.

## Optional P1 endpoints

| Method and route | Rule |
| --- | --- |
| POST /visits/uploads | Authorised contribution within quota → restricted temporary upload instructions and media ID |
| POST /visits/uploads/complete | Same upload grant → pending, rejected or approved. Accept only the approved immutable ID on submit |
| GET /me/mailbox | Authenticated cursor → minimal permitted events, filtered against current membership |
| GET /exchanges/{e}/threads/{role} | Role is giving or receiving. Resolve current edge on server. Return alias-labelled messages without identity data |
| POST /exchanges/{e}/threads/{role} | Plain text and opaque thread revision → safe message receipt. Reject obsolete or paused threads |

## Example projections

A link visitor can receive the following decoration. This list should be safe even if someone saves the response.

```json
{"displayName":"Demo owner","canContribute":true,"ornaments":[{"id":"o_demo","styleId":"charm.sample","placementKey":"branch-a"}],"nextCursor":null}
```

The owner can separately receive the following sealed metadata. A wish body or media URL here is a release-blocking defect.

```json
{"id":"o_demo","styleId":"charm.sample","placementKey":"branch-a","wishId":"w_demo","senderLabel":"A friend","revealAt":"2026-12-24T18:30:00Z","state":"sealed"}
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
