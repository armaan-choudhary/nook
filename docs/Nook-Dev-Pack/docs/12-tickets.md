# 12 · Agent build tickets

Follow dependency order. A ticket is complete only with implementation and evidence. Use one focused change per checkpoint. Status belongs in [the handoff](../session/STATUS.md). Treat the route list as a contract, not an instruction to build every endpoint before the first working experience.

## Parallel Frontend / Backend Split

The current web implementation is already in `apps/web`. Its hand-authored DTOs in `apps/web/src/contracts/api.ts` and wire behavior in `apps/web/src/api/client.ts` are the compatibility reference. This checkout does not yet contain `contracts/openapi.yaml`; the backend must author that schema and add compatibility checks before live integration. Do not assume the current frontend types are generated. The web has an **opt-in local fixture adapter** for development only; it is not the backend and its browser storage is not durable server behavior.

- **Frontend** keeps its typed adapter compatible with the reviewed OpenAPI schema and may generate types after the contract is stable.
- **Backend** builds the authoritative Python handlers, DynamoDB transactions, matching engine, and AWS SAM infrastructure against the schema.

## T00 · Establish the baseline

Read [architecture](05-architecture.md) and [operations](11-operations.md). Inspect git and existing instructions. Establish the working layout, version pins, one-command dev flow, stage validation, public configuration, health check, basic CI and API schema generation. Use fixtures only by explicit opt-in.

- **Frontend:** Initialize `apps/web` (Next.js, TypeScript, plain CSS), semantic CSS tokens, intent/locale message catalogue, runtime deployment config validation, typed API client + generated TS types from `contracts/`, `GET /bootstrap` consumer, opt-in dev fixture adapter, and web lint/typecheck/test/E2E setup.
- **Backend:** Initialize `services/api`, `contracts/openapi.yaml`, `infra/` SAM & DynamoDB skeleton, `GET /health` + `GET /bootstrap`, fail-closed stage config validation, composition-time gated dev identity/clock, and Python lint/typecheck/test/CI gates.

**Proof.** Clean startup, typed web-to-Python request, deliberately invalid configuration rejected, no hardcoded fixture values shipped. Record the actual run commands. Start the separate [art brief](../NANO_BANANA.md) whenever useful.

## T01 · Identity and a real empty tree

Requires T00. Implement principal resolution, season policy, profile and idempotent tree creation. Add owner link rotation and a guest-safe projection. Build the first adaptable interaction using [frontend direction](03-frontend.md).

- **Frontend:** Auth flow (Cognito PKCE or gated dev-login), owner empty-tree view (`GET /me/tree`, `POST /trees`), profile display name (`GET/PATCH /me`), share-link modal with share sheet + copy fallback + rotate/revoke (`POST /trees/{t}/links`, `/revoke`), and guest landing route capturing URL-fragment tokens via `POST /visits`.
- **Backend:** Principal resolution (`USER#u`), idempotent `POST /trees` transaction (`USER#u`, `SEASON#s`, `TREE#t`), keyed link-digest issuance/rotation/revocation, distinct guest-safe vs. owner-safe projections, and durable tree appearance read/write support. `PATCH /trees/{t}` accepts `appearance` with `styleId` and `expectedVersion`; validate against the shipped customization manifest, store it under the tree version, and return it to the owner and guest visit projections.

**Proof.** Two concurrent create attempts give one tree. Signed-out visitor resolves a fresh link, old link fails after rotation, second account cannot administer this tree. Empty owner sees an actionable invitation.

## T02 · Guest wish to sealed ornament

Requires T01. Implement catalogue validation, guest composer, text and anonymity, moderation, throttling, idempotent transaction, refresh, private metadata, owner-only reveal and removal. Read [API](07-api.md), [data](06-data.md) and [trust](09-trust.md).

- **Frontend:** Guest wish composer (bootstrap ornament catalogue, text-only wish, named/anonymous toggle, release-time notice, preview, `Idempotency-Key` retry preserving draft in memory), sealed-ornament rendering, owner ornament inspection with `serverNow` countdown, explicit open (`GET /trees/{t}/wishes/{w}`, `POST .../read`), and hide/remove without opening (`DELETE .../ornaments/{o}`).
- **Backend:** Validate `treeToken`, `styleId`, `text`, `senderMode` and optional self-reported `senderLabel`; photo/media is not part of the current web request. Add layered rate limits, atomic submit transaction (ornament + wish + slot + count + idempotency receipt), server-enforced `revealAt` gate (`423 SEALED` before reveal), owner-only read/remove, and zero wish body in visitor or list responses.

**Proof.** Two browsers show one persisted ornament. Replaying a lost response duplicates nothing. Clock manipulation fails. Owner opens at the boundary. Visitor never sees text. Share the first interactive design checkpoint here.

## T03 · Private group lifecycle

Requires T01. Add host creation, join and revoke, membership pointers, safe roster, self wishlist, rules and per-owner gift representation. Follow [journeys](02-journeys.md).

- **Frontend:** Host create-exchange form (`POST /exchanges`), exchange invite modal & revoke, invite preview (`POST /exchange-previews`) + explicit join (`POST /exchanges/join` preserving intent across login), member wishlist editor (`GET/PUT /exchanges/{e}/wishlist`), host exclusion rules UI (`GET/PUT /exchanges/{e}/rules`), and owner-only wrapped gifts under own tree (`GET /me/exchanges`, hidden in guest mode).
- **Backend:** Exchange state aggregate (`EX#e`) + `USER#u MEMBER#e` pointers, join deadline & duplicate-join enforcement, host-only exclusion validation, self-only wishlist versioning, strict isolation so tree visitors see zero group data, and optional plain-text `challenge` round-tripped through creation, member detail and invite preview (100-character maximum; informational, not a draw rule). Return the server-selected `giftStyleId` in member summaries for the tree gift.

**Proof.** One account belongs to two groups without a second tree. A tree visitor sees neither. A group join after deadline, repeated join and roster manipulation each have tests.

## T04 · Matching engine

Requires T00. This can progress while frontend feedback is pending. Implement pure matching, exclusion validation, single-departure repair, locked pairs and paused outcomes from [matching](08-matching.md). Add an independent exhaustive oracle for small inputs.

- **Frontend:** None (pure backend domain module).
- **Backend:** Pure Python matching engine (`services/api/matching/` with zero AWS/web dependencies): augmenting-path first draw, exclusion normalization, BFS minimum-change repair, locked-edge reservation, `PAUSED` fallback, and exhaustive small-input oracle.

**Proof.** Cover a greedy dead end, impossible perfect matching, reciprocal pair, direct repair, forced two-change repair and locked conflict. Preserve failing seeds.

## T05 · Integrate draw, purchase and withdrawal

Requires T03 and T04. Wire private card access, shopping locks, purchase, withdrawal, role transfer, repair, neutral pause, end and release. Use conditional state writes and real response projections. Simulate simultaneous users.

- **Frontend:** Host draw trigger (`POST /exchanges/{e}/draw`) + `DRAW_IMPOSSIBLE` feedback, private recipient card (`GET /exchanges/{e}/assignment`) with `needsReview` acknowledgement, explicit lock (`POST .../lock`) & purchase (`POST .../purchase`) bound to `assignmentRevision`, conflict handling (`ASSIGNMENT_CHANGED`, `VERSION_CONFLICT`, `GROUP_PAUSED`), leave/end actions, and post-reveal giver view (`GET .../reveal`).
- **Backend:** Conditional DynamoDB writes integrating `T04`, edge revision generation & revocation on repair, deterministic host transfer on host leave, neutral `PAUSED` state, `REVEALED` / `ENDED` lifecycle gates, and zero complete-graph exposure.

**Proof.** Run the six-person scenario end to end. Verify unchanged locks survive, changed givers refetch, the former member loses access and stale actions cannot buy for a replacement. No complete graph in any UI or response.

## T06 · Scene integration and resilience

Requires T02 and T03. Connect genuine incoming art through [the manifest](04-artwork.md). Test scene changes without editing components. Add an accessible alternate path, overflow and correct viewer modes. Include refresh on focus, reconnection and safe fallbacks from [sync](10-sync.md).

- **Frontend:** Runtime art manifest loader & validator, normalized `(u, v)` anchor placement & hook-pivot motion, unobtrusive labelled-shape fallbacks for missing art, overflow & accessible keyboard list equivalent, reduced-motion & muted-by-default support, and focus/reconnect refresh + visibility-aware jittered polling.
- **Backend:** Public art S3 + CloudFront manifest hosting & asset digest pipeline, trusted validation catalogue for the customization IDs accepted in tree appearance (with stable IDs across deployments), `refreshSeconds` policy tuning, and `private, no-store` cache headers on sensitive reads. Winter sky/snow/radio/volume/chime settings remain local to the browser and add no endpoint.

**Proof.** Switch the catalogue and season, test empty and crowded trees, one missing asset, multiple exchange gifts and guest-mode privacy. Use genuine or clearly identified temporary artwork. Record product feedback.

## T07 · AWS proof

Start after T00, verify again after T05. Deploy only within actual authority. Otherwise run available local AWS tooling and make the verification gap explicit. Exercise the real identity path and storage conditions. Confirm stage isolation, secret redaction and request limits.

- **Frontend:** Static-capable / Amplify hosting config, direct invite-navigation rewrites, HTTPS + `WEB_ORIGIN`/`API_ORIGIN` wiring.
- **Backend:** SAM deployment, DynamoDB, Cognito, API Gateway CORS/throttling, least-privilege IAM roles, log redaction, and recorded AWS operation evidence.

**Proof.** Reproducible deployment or local AWS evidence in [operations](11-operations.md), a real recorded AWS action and rollback notes. A local mock alone is not evidence of a deployed AWS integration.

## T08 · Release candidate

Requires T02, T05, T06 and the relevant AWS path from T07. Execute [tests](13-tests.md). Freeze scope if time is short. Capture a fallback recording early. Fix reproducible defects before visual extras.

- **Frontend:** Narrow-viewport (phone) & keyboard/screen-reader accessibility pass, Playwright E2E across two isolated browser sessions, and network-payload privacy audit.
- **Backend:** Integration tests against DynamoDB Local / stage, version-race concurrency tests, and backend authorization/projection audit.

**Proof.** Clean build, actual test summary, signed-out browser smoke run, no private leaks, staged capture and known limitations.

## T09 · Optional improvements

Only promote features that can meet T08 again. Choose independently.

- **T09a** Add optional images, voice notes and doodles to sealed wishes after all upload tests pass. *(FE: capability-gated media composer, preview and playback/doodle UI; BE: scoped staging grants, image/audio sanitizers, raster doodle validation, approved attachment IDs and reveal-gated reads). Keep text-only wishes complete and available.*
- **T09b** Add role-scoped anonymous threads and mailbox access. Validate revocation after repair. *(FE: thread & mailbox UI; BE: `THREAD#k` / `EVENT#` handlers).*
- **T09c** Add authorised AppSync invalidations with polling recovery. *(FE: subscription client + refetch reconciliation; BE: AppSync publisher).*
- **T09d** Add optional pre-draw resilience estimates. Count removable members for whom a full unlocked draw would still exist. Report only an aggregate and explain that locks can change feasibility. Avoid guaranteed-repair claims. *(FE: pre-draw resilience badge; BE: resilience calculation).*

**Proof.** Show only completed capabilities. Hidden features cannot be activated by editing client state.

## T10 · Submission preparation

Requires a verified candidate. Prepare the [demo and writeup](14-demo.md), licensing inventory and accurate AI disclosure. Keep a record of all unverified steps. Submit or publish only under appropriate authorisation.

- **Frontend:** Walkthrough screen capture of mobile & desktop flows.
- **Backend:** Architecture/AWS evidence capture, licensing inventory, AI disclosure, and runbook updates.

## Suggested event pacing in IST

| Window | Outcome |
| --- | --- |
| Fri 18 Dec | Establish AWS path. Prove guest wish and start group plus solver work |
| Sat 19 Dec | Complete draw, repair, cross-session privacy and first recorded walkthrough |
| Sun 20 Dec | Freeze, rerun release checks, record and leave several hours for upload and submission |

If slipping, preserve T02, T03, T04, T05 and real AWS evidence. Reduce animation, media, optional live transport and decoration variety first. Do not remove server-side protection or substitute sample results for live behaviour.
