# Nook backend implementation plan

**Current repo baseline** — The repo contains the Next.js client, [handwritten types](../../../apps/web/src/contracts/api.ts), an [HTTP adapter](../../../apps/web/src/api/client.ts), opt-in browser fixtures, `contracts/openapi.yaml`, `services/api/`, and `infra/`. (When this plan began on 19 December 2026, only the web client existed.) Preserve local changes and ensure they are included in the integration checkout before relying on clean CI.

**Finish line** — Two isolated browsers can use real sign-in, share a durable tree, deliver a sealed wish and run a private exchange through repair or pause and reveal. A reproducible release has redacted AWS evidence, a tested rollback and a handoff. Optional media and live features have separate gates.

Use [tickets](12-tickets.md) for scope and [verification](13-tests.md) for test IDs. Check off a step only after recording its proof in [STATUS](../session/STATUS.md). Each change starts with a failing test for its highest-risk case and ends with the smallest working path through handler, policy, persistence and client where applicable.

## Execution order

| Work | Start after | Milestone |
| --- | --- | --- |
| 0–1 · T00 | Now | The web client reads real policy over HTTP |
| 2 · T01 | 1 | A second browser sees a saved tree by invitation |
| 3 · T02 | 2 | First complete guest-to-owner journey |
| 4 · T03 | 2 | Independent memberships and private wishlists |
| 5 · T04 | 1 | Independently verified draw and repair engine |
| 6 · T05 | 4 and 5 | Durable, race-tested exchange lifecycle |
| 7 · T06–T07 | Start AWS baseline after 1, scene integration after 3 and 4, repeat after 6 | Hosted proof |
| 8 · T08, T10 | 3, 6 and 7 | Verified release and handoff |
| 9 · T09 | Stable core | Independently releasable additions |

For one implementer, finish the wish journey first, then the exchange. Start the AWS prerequisite checks early so credentials and callback configuration have time to be resolved. Keep local work moving if deployment is unavailable. If time runs short, cut optional features and visual variety first. Keep all privacy, concurrency and release checks.

## 0 · Freeze the wire contract

- [x] Maintain `contracts/openapi.yaml` from the [HTTP specification](07-api.md) and compare every operation with the adapter. It covers 32 core + 8 optional = 40 method/path combinations under `/v1`, including health. Specify public versus bearer access, query cursors, response envelopes, nullable fields, status codes, closed schemas and the client error catalogue.
- [ ] Build a compatibility test that captures synthetic requests from the actual adapter, validates headers and bodies, then checks handler responses against schemas and generated TypeScript against the existing types. Include empty 204, `{exchanges,nextCursor}`, a sealed read, a stale revision and a visitor response deliberately containing an extra private field. CI must reject that leak.
- [ ] Record the following proposed resolutions in [decisions](15-decisions.md) when implementing. Update affected fixtures and tests together.

| Issue | Proposed resolution |
| --- | --- |
| Fixture and operations example use 3 members, product proposes 4–20 at draw | Publish 4 as the first-draw minimum and 20 as maximum. Keep 3 as a separate server-only repair floor. Permit smaller forming groups. |
| Season default versus owner timezone | Start with the configured season zone, initially Asia/Kolkata. Freeze UTC cutoff and reveal on creation. Profile changes cannot move them. Freeze the separate exchange reveal at draw. |
| Fixture returns an unhandled tree path | Return absolute links on the configured web origin with `/visit#token=…` and `/exchange/join#token=…`. Align fixtures, strip fragments immediately after capture and clear short-lived join intent after use. |
| [Auth provider](../../../apps/web/src/auth/AuthContext.tsx) token and callback handling | Resolved: `AuthContext.tsx` requires `data.access_token` (no ID-token fallback) and allowlists callback paths (`["/", "/auth", "/exchange/join"]`) with safe `RETURN_HUB` handling. Keep API scopes and OAuth domain / JWT issuer configuration distinct, and continue testing join across sign-in. |
| Review and successor behavior | A lock on the freshly displayed revision acknowledges review. Transfer host to the earliest remaining joiner with stable ID tie-break. End an empty open group. |

**Exit** — All client operations have a contract test or explicit pending handler case. The schema and adapter agree before live wiring.

## 1 · Establish the service and first HTTP path

- [ ] Inspect installed runtimes and pin compatible Python, Lambda and Node versions. Preserve the web package manager and lockfile. Create a Python dependency lock, sanitised environment example and the setup, dev, check, integration, E2E, build and isolated seed commands proposed in [operations](11-operations.md). Document actual commands after running them.
- [ ] Create one modular Python Lambda under `services/api/`. Separate HTTP/event translation, policy and clock, principal resolution, use cases, audience-specific serializers and DynamoDB access. Use the same handlers locally. Add an HTTP API, stage-specific table and scoped role in `infra/`. Verify real Gateway event shapes against the local adapter.
- [ ] Validate stage, origins, season order, policy bounds, catalogues and secret references at startup. Compose local identities, deterministic scenarios and time controls only in isolated development. Reject hosted overrides and cloud targets for reset or seed. Add safe error envelopes, request IDs, redacted logs and `private, no-store` on sensitive responses.
- [ ] Implement minimal `GET /health` and allowlisted `GET /bootstrap` with server time, public limits, manifest and disabled optional flags. Run the web app against the HTTP origin with fixtures off. Add CI for schema drift, Ruff, mypy, pytest, web checks and SAM validation/build.

**Exit** — A clean checkout starts locally, bootstrap renders through the real adapter and invalid stage configuration fails closed (TST23). This is the first implementation checkpoint.

## 2 · Identity, trees and invitations

- [ ] Map verified Cognito subject to a stable internal user. Check token purpose, issuer, client, expiry and scopes. Resolve current ownership from storage. Implement profile creation/read and versioned patch. Return an eligible empty tree when no seasonal pointer exists.
- [ ] Follow the [transaction model](06-data.md). Atomically create the user-season pointer and tree metadata. Return the winner on collision. Add paginated owner reads and conditional tree updates. Validate full appearance v1 against the shipped customization manifest, preserve omitted appearance and keep winter controls local.
- [ ] Implement command receipts with scoped keys, keyed payload fingerprints, explicit expiry and atomic writes. Reauthorize replays, return minimal receipts and reject changed payloads with `KEY_REUSED`. Use body versions for patches and replacements, and `If-Match` for ornament deletion. Resolve ambiguous unkeyed writes by refetching.
- [ ] Issue, rotate and revoke purpose-bound links with keyed digests, expiry and resource epochs. Use a short-lived encrypted issuance receipt for retries. Return the same still-active link without rotating twice. Build a separate guest visit serializer even for signed-in owners.

**Exit** — Race two creates, replay issuance, revoke or swap token purposes, try another account and verify saved appearance across browsers. Check invalid IDs, stale versions and extra fields (TST01–02, TST24–25).

## 3 · Guest wish through removal

- [ ] Validate active ornament, bounded trimmed text and named or anonymous mode. Store no anonymous identity. Apply source, token and tree limits with retry guidance. Recheck link epoch, expiry, acceptance window and capacity at write time.
- [ ] Commit ornament, sealed wish, monotonic slot, count, tree version and receipt together. On contention reread and retry only while the original intent remains valid. Return only the public receipt. Refresh owner metadata without sending text.
- [ ] Authorize owner before disclosing seal status. Gate both detail and read acknowledgement on server time. Return 423 before reveal and allow equality. Set first-open time once. Support unopened removal with atomic deletion and one count decrement. Never recycle slots. Link revocation stops new contributions.

**Exit** — With two sessions, lose a response, retry, race the last slot, change device time, check release at −1/0/+1 ms and delete unopened. Inspect both response audiences and logs for leaks (TST03–09).

## 4 · Private group formation

- [ ] Create exchange state, host membership, user pointer and receipt together. Validate season, budget in minor units, currency, zone and deadlines. Select a gift style server-side. Restrict the optional 100-character challenge to member detail and minimal invite preview.
- [ ] Implement host invitation lifecycle and explicit signed-in join without requiring a tree. Condition on open phase, current epoch, capacity, deadline and membership. Duplicate joins return the existing membership. Revalidate pointers before listing private gifts.
- [ ] Project roster and allowed actions by role. Implement host-only symmetric exclusions and self-only versioned wishlist reads/replacements with live membership checks. Keep wishlist records separate from wishes. Handle open departures, rule cleanup, successor and end.

**Exit** — Join two groups, attempt late and duplicate joins, forge roster IDs and probe another list. Verify visitor isolation and custom challenges (TST10–11, TST26). Repeat post-draw cases in step 6.

## 5 · Pure matching engine

- [x] Implement [matching](08-matching.md) in `services/api/matching/` without AWS or HTTP imports. Normalize exclusions, forbid self edges, allow reciprocals and use randomized augmenting paths with secure production randomness. Validate every complete bijection.
- [x] For a single departure reserve surviving locked endpoints by role. Pause on incident locks or too few survivors. Otherwise use breadth-first alternating paths to minimize changed surviving givers. Pause if no complete repair exists.
- [x] Compare feasibility and change count with independent permutation enumeration on small rosters. Preserve failing seeds. Test larger rosters for invariants and measure maximum serialized state against the DynamoDB item limit.

**Exit** — Cover greedy failure, impossible draw, reciprocals and the six-person example. Kabir leaving changes only Aanya and Dev. Removing the exclusion permits one change. Locking Aanya forces pause (domain cases for TST12–16).

## 6 · Commit the exchange lifecycle

- [x] Condition draw on host, open version, roster and time. Persist one complete result with opaque edge revisions and close invitations. Impossible draws leave state untouched. Return only phase and version.
- [x] Read the caller's edge and target wishlist coherently with a transactional reread. Require group version and exact revision for lock and purchase. Require prior lock for purchase. Reject stale intent and clear stale cards before refetch. Never expose the graph to a host.
- [x] Compute departure before committing membership, pointer and wishlist removal, host succession, repair or pause and receipt together. Preserve unchanged locks and revisions. Replace changed revisions and flag only affected givers. Serialize competing departures and recompute from fresh state.
- [x] Paused groups allow withdrawal and host end, suppressing cards, shopping, wishlist edits and reveal. At reveal freeze drawn groups and expose only own giver and outgoing gift. Undrawn expired groups permit cleanup only. Ending removes shortcuts and pairing access.

**Exit** — Run TST10–18 through HTTP and DynamoDB Local or an approved disposable stage. Race draw against join, lock against leave and two departures. Verify revoked access, neutral pause and independent reveal times. Defer only TST17's thread assertion until threads exist.

## 7 · Integrate and prove AWS behavior

- [ ] After T00, validate SAM locally and review stage isolation, account, region, cost alarms, retention, credentials and change set. With deployment authorization, provision separate development and demo resources. Configure Cognito PKCE, Gateway JWT routes, exact CORS including custom request headers, throttles, least-privilege roles and redacted access logs. Prove bootstrap and one authenticated request early.
- [ ] Publish versioned public artwork through CloudFront with a restricted S3 origin. Check trusted customization IDs against the release manifest. Wire HTTPS origins, callback and direct invite navigation in the chosen Amplify configuration. Exercise missing art, old saved IDs, a crowded tree and multiple private gifts.
- [ ] Verify [refresh behavior](10-sync.md) on focus, reconnect and visible jittered polling. Discard late private responses after logout, account switch or membership change. Test Back navigation, stale tabs and offline recovery (TST19–21).
- [ ] After T05, repeat both journeys with isolated synthetic accounts on the candidate stage. Record a sanitized AWS invocation and conditional version transition. Keep controlled clocks and seeded pairings in the isolated harness. Label local evidence separately. Without hosted verification, keep this milestone open.

## 8 · Release, rollback and handoff

- [ ] From a clean checkout run all CI checks, storage races and fixture-disabled Playwright journeys. Record version, environment, timestamp, result and skipped checks for each applicable TST01–27 case. TST22 and TST27 require media. Run phone, keyboard, screen reader and slow-network checks. Identify emulation explicitly.
- [ ] Audit [trust requirements](09-trust.md) across requests, errors, logs, caches, browser history and release bundles. Block release on private leaks, duplicate effects, assignment corruption, missing release guards, broken guest or core mobile flows, failed builds or shipped development controls. Add abuse reporting before public rollout.
- [ ] Version API, web and manifest together. Deploy compatible readers before new writers. Rehearse reverting code and manifest against current records without restoring stale purchases or membership. Monitor latency, errors, throttles, conflicts, pause counts and cost. On suspected leakage disable affected routes, revoke exposed grants and rerun authorization tests before reopening.
- [ ] Prepare the [demo](14-demo.md), fallback recording, architecture evidence, license inventory, AI disclosure and runbook. Document remaining limitations, release owner and judging-period support. Publish only with authorization. Review retention and costs afterward, obtaining approval before teardown.

**Done** — The recorded candidate passes the core tests, has real AWS evidence and can be reproduced and rolled back by another operator. Keep optional flags off until their own gates pass.

## 9 · Optional work after core verification

1. **T09a · Wish media.** Coordinate with the [frontend handoff](../session/FRONTEND_WISH_MEDIA.md). Extend OpenAPI, DTOs and bootstrap together with per-kind flags and limits. Implement grant, completion and status for private staging. Bind processing to the uploaded version, inspect actual bytes, re-encode images and audio, enforce duration and accept only raster doodles. Publish immutable private derivatives. Atomically claim approved IDs once with the text wish. Expose kinds only to the sealed owner and stream bytes through an authorized post-reveal route. Revoke access on removal, queue cleanup and expire abandoned uploads. Pass TST22 and TST27 plus the text-only suite before enabling each kind.
2. **T09b · Threads and mailbox.** Resolve current roles and revisions on every read and write. Retire changed threads, filter mailbox events against live membership and prove TST17 after repair and pause.
3. **T09c · Live updates.** Publish authorized resource invalidations via AppSync with retry and deduplication. Send no private content. Repeat TST19–20 with dropped and reordered events and polling recovery.
4. **T09d · Resilience estimate.** Reuse verified feasibility checks to count possible unlocked single departures. Report only the aggregate and explain that future locks can change feasibility.

Repeat step 8 for every promoted feature. A disabled capability must also be inaccessible through direct HTTP requests.
