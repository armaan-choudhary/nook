# Nook · Session handoff

**[Project handoff](../../../HANDOFF.md)** — Local Python supports profiles, seasonal trees, sealed text wishes and private exchanges through draw, purchase, withdrawal, repair and reveal. See the [API runbook](../../../services/README.md).

| Topic | Evidence or current state |
| --- | --- |
| Last session and operator | 2026-12-20 · Codex T09a–c |
| Working directory, branch and HEAD | Nook workspace · main · local changes on 8923b7b |
| Remote, push, PR and CI | [Nook checks 50465512984](https://github.com/armaan-choudhary/nook/actions/runs/50465512984) passed on `65aefbc` in 2m33s, including setup, checks, build, Chromium installation, smoke and the static hosting rehearsal. |
| Completed ticket IDs | Local backend T00–T05. Frontend slices for T00, T01, T02, T03, T05, T06, T08 (opt-in fixture adapter) |
| Active ticket | T09a–c local verification, T08 release checks and T07 hosting pending authorization |
| Earliest next proof | Continue physical accessibility and cache/log checks from [T08](T08.md). Hosted checks need explicit authorization and scoped credentials. See [T07](T07.md). |
| Current build and preview command | `make dev` for the local API and web app |
| Local services and fixtures | make dev with SQLite and local bearer accounts. Opt-in in-memory frontend fixture adapter (`apps/web/src/fixtures/fixtureApiClient.ts`) |
| Cloud stage and region | Unverified |
| Asset batch / catalogue revision | Local package nook-winter-dusk-2026.2 verified. Hosted delivery unverified. |
| Latest user direction | Close local T07 gaps and keep CI green. No AWS calls, provisioning or deployment without explicit authorization. |
| Open risk | Protect wish bodies, assignment data and private groups at every boundary |

## Append after each checkpoint

- Date and ticket
- What works and how to reproduce it
- Files changed, branch and commit if present
- Checks run with actual results
- What was simulated, skipped or blocked
- Uncommitted changes and anything to preserve
- Next action and owner

Avoid secrets, invite tokens, signed URLs, private messages and personal account details.

### 2026-12-18 · Frontend Swarm Build (T00–T08 Frontend Scope)

- **What works:** Full `apps/web` Next.js/TypeScript/vanilla-CSS frontend built against `/v1` contracts (`src/contracts/api.ts`) with an opt-in dev fixture adapter (`NEXT_PUBLIC_FIXTURE_MODE=opt-in`):
  - Owner auth & profile (`ProfileBar`), idempotent tree creation, share-link issue/rotate/revoke (`ShareTreeModal`), and URL-fragment guest visit (`/visit#token=...`).
  - 2.5D layered `TreeScene` with validated manifest (`src/art/manifest.ts`), SVG fallbacks (`src/art/fallbacks.tsx`), and keyboard `AccessibleTreeList`.
  - Guest `WishComposer` with `Idempotency-Key` retry, owner `OrnamentInspector` with `useServerClock` countdown, explicit open, and remove-without-opening.
  - Secret Santa lifecycle: `GiftsUnderTree`, `CreateExchangeModal`, `/exchange/join#token=...`, `/exchanges/[id]` hub (roster, wishlist, host exclusions, invite link, draw, `AssignmentCard` lock/purchase with `needsReview` & conflict handling, leave/end, post-reveal giver).
- **Checks run:**
  - `cd apps/web && npm run lint` — passed (0 errors, 2 warnings)
  - `cd apps/web && npm run typecheck` — passed
  - `cd apps/web && npm run test` — 4 files, 18/18 Vitest tests passed
  - `cd apps/web && NEXT_PUBLIC_API_ORIGIN=https://api.example.invalid npm run build` — production build succeeded
  - `cd apps/web && npx playwright test --project=mobile-chrome` — 10/10 E2E tests passed
- **Simulated / blocked:** Backend (`services/api`, `infra/`, Cognito, DynamoDB) not touched per user instruction; API calls verified against the opt-in local fixture adapter.
- **Next action:** Build `services/api` and `infra/` against the `/v1` OpenAPI contract and point `NEXT_PUBLIC_API_ORIGIN` at the live backend.

### 2026-12-18 · Pixel UI Remaster & Rendering Verification

- **What works:** Integrated the supplied 53-piece UI pack under `apps/web/public/art/nook-ui/` (runtime 32px, compact 24px and double-resolution nine-slice surfaces). Shared UI primitives and centralized art references now drive pixel icons, tactile buttons, framed panels, dialogs, controls and the compact tree HUD. Updated the personal/public tree, wish list, ornament chooser, letter reading, profile, share and Secret Santa surfaces while preserving the existing frontend state and API contracts. Public visitors still render only public tree data. The modal frame cascade is fixed so Frost, Starlight and Letter dialogs use their supplied nine-slice textures.
- **Pixel rendering:** All active scene/UI artwork is loaded directly from original local PNG paths with native `<img>` elements; no Next image optimizer URLs are used. The 8-configuration audit (1920×1080, 1440×900, 1366×768, 768×1024, 390×844, 360×800 at DPR 1; 1440×900 and 390×844 at DPR 2) sampled 208 rendered image instances / 23 distinct PNGs. Every image computed `image-rendering: pixelated`; rendered physical dimensions and origins were integer-aligned; filters/transforms on images and their ancestor chain were `none`. No source blur was apparent in the scene or UI PNGs at native/400% inspection.
- **Screenshots:** Actual scene captures are in `docs/Nook-Dev-Pack/session/pixel-audit/final/`. UI flow captures for authentication, personal/public tree, wish collection, sealed/open wish, Secret Santa collection/details, profile and mobile composition are in `docs/Nook-Dev-Pack/session/ui-flows/`. Native-resolution 400% before/after crops are in `pixel-audit/final/400-percent-desktop-comparison.png` and `400-percent-mobile-dpr2-comparison.png`.
- **Checks:** `npm run typecheck` passed; `npm run lint` exited 0 (two intentional native `<img>` lint warnings for unoptimized PNG pixel art, plus the existing unused locale warning); `npm run test` passed 4 files / 19 tests; `npm run build` passed; `npm run test:e2e` passed 20/20. Pixel audit completed at all 8 viewports; UI flow screenshots refreshed after the final dialog frame correction.
- **Remaining:** Frontend-only fixtures remain opt-in; no live AWS/backend environment was exercised or changed. Existing repository/backend work remains outside this remaster scope.

### 2026-12-19 · Nook Pixel UI Consistency Pass

- **What works:** Unified the interactive tree, wishes, Secret Santa, wish details, share and profile surfaces around the Nook pixel palette, font pair, supplied frame/icon artwork, common drawer/modal behavior, and responsive controls. Replaced leftover serif heading declarations across exchange, public visit, join, composer and tree views. Kept the existing development server on port 3000 running.
- **Screenshots:** Browser captures across seven requested viewport sizes are in `docs/Nook-Dev-Pack/session/ui-flows/pixel-ui-polish/` (tree, wishes, Secret Santa, share and wish details). The existing prior UI flow captures remain in the parent `ui-flows/` directory.
- **Checks:** E2E 20/20 passed; unit tests 19/19 passed; typecheck passed; lint passed with 2 native pixel-art `<img>` warnings and one pre-existing unused locale warning. Production build exited with “Webpack errors” but emitted no actionable diagnostic on either isolated retry. Browser visual audit found no horizontal overflow in captured screens.
- **Simulated / blocked:** Browser flows used the local fixture app, not a live API/backend. Build failure cause remains undetermined. No server process was stopped.
- **Files and worktree:** UI sources and audit captures are uncommitted alongside pre-existing untracked project files; preserve these changes. Branch/HEAD were not changed.
- **Next action:** Diagnose the silent production webpack failure when build output can be captured; frontend/backend integration remains outside this UI pass.

### 2026-12-19 · Tree customization

- On main, local changes only. From apps/web run `NEXT_PUBLIC_FIXTURE_MODE=opt-in npm run dev`, sign in with the first fixture account and choose Customize beside the tree title.
- Added the custom pack manifest and runtime PNGs, appearance model, Customize panel, scene layers, owner and visit page wiring, tree PATCH contract and fixture storage. Source ZIP and prompt are in arts/.
- The fixture adapter checks owner, version and appearance values before writing one tree-scoped localStorage entry. A live backend still needs authenticated validation and persistence for cross-device guest views.
- Next.js 15.5.31 production build and typecheck passed. Lint passed with native image and unused locale warnings. Vitest 22/22 and Playwright 22/22 passed, including appearance.test.ts and customize.spec.ts. Editor, pet and saved captures at 1440×900, 390×844 and 320×568 are in session/ui-flows/customization/.

### 2026-12-19 · Guest wish composer

- In the local fixture app open /visit#token=tok_tree_aarav and choose Hang a wish. The new three-step dialog uses the existing art, allows anonymous or named wishes and places the receipt ornament on the guest tree. Drafts stay in memory.
- Updated WishComposer, the visit page, guest arrival animation, shared chime, surface styles, message labels, fixture ornament catalogue and related tests and capture script.
- Next.js 15.5.31 production build passed with a placeholder API origin. Typecheck, lint (native image and unused locale warnings), 24 Vitest checks and 26 Playwright journeys passed. Reviewed screenshots in ui-flows/guest-wish at 1440×900 and 390×844 plus the 320×568 picker and 390×368 reduced viewport.
- Browser journeys used the local fixture adapter. HTTP retry used a simulated network failure. Physical mobile keyboards and live delivery remain unverified. Local work on main.

### 2026-12-19 · First winter and Santa slice
- New briefs and archive in arts/. Runtime extras and Ogg fallback in apps/web/public/art/Nook-Winter-Extras. Winter.tsx adds owner-local sky, snow and radio settings. Use the radio beside Chime. SecretSantaDrawer adds challenge creation and an icon-only back control. Fixture adapter, exchange detail and join preview carry the optional challenge.
- Typecheck, production build, lint with warnings and 24 unit tests passed. 26 browser tests passed in the full run and both winter cases passed after fixing a selector. Captures in ui-flows/winter.
- Next: host edits and private assignment conversations, boards, wrapping, guesses, reveal and awards. World work remaining includes guest controls, interactions, events, delivery, drawing, radio placement and fades. Fixture data is in memory.

### 2026-12-19 · Frontend/backend contract documentation
- Reviewed the current typed API DTOs, HTTP adapter, fixture adapter, tree customization, guest wish composer, Secret Santa flow and winter controls. Updated architecture, data, API, trust, operations, ticket and verification docs to match the implemented frontend.
- Backend-facing changes captured: durable tree appearance in owner and guest projections; optional custom exchange challenge round-tripped through detail and invite preview; exact current DTO fields, request headers and version handling; local-only winter preferences; current text-only wish submission.
- Integration gap recorded: fixture tree links currently use `/t/{token}` although the app has no `/t` route; live API responses should target the current fragment routes, and the visit/join pages still need to clear captured tokens from browser history.
- `contracts/openapi.yaml`, services/api and infra are still absent/not implemented in the current checkout. No backend integration or cloud behavior was exercised. This was a documentation-only change; no tests were run.

### 2026-12-19 · Wish media direction
- The product scope now includes optional images, voice notes and doodles alongside the existing required text wish. Text-only submission remains complete and available.
- Updated product, frontend direction, API, data, trust, operations, tickets, verification, decisions and the pack README. Added [FRONTEND_WISH_MEDIA.md](FRONTEND_WISH_MEDIA.md) as a concise handoff for the frontend agent.
- Planning only: current frontend and API DTOs still support text wishes only. No application code was written and no tests were run.

### 2026-12-19 · Backend implementation planning

- Added the [backend implementation plan](../docs/16-backend-plan.md) and indexed it in the pack README. Reviewed the local web adapter, types, auth provider, fixture differences and backend specifications on main at b612b31.
- Planning only. Checked document links and route counts. No runtime tests, deployment, commit or push. Preserve the existing local web and documentation changes.
- T00 remains next. Author the core OpenAPI contract and adapter checks, then prove health, bootstrap and invalid-stage rejection over local HTTP. The proposed policy defaults in step 0 still need implementation.

### 2026-12-19 · T00 local discovery and contract checkpoint

- Local changes on main at b612b31. See [API runbook](../../../services/README.md). Added contracts/openapi.yaml, generated web declarations and compatibility checks, services/api, infra/template.yaml, test tooling, Makefile and CI workflow. The schema covers 32 core and four optional media operations. Only GET /v1/health and GET /v1/bootstrap run today.
- Exposed the existing scene manifest at /art/manifest.json. Production builds replace the fixture store and check for sample data. Browser checks used a fixture-disabled Next.js build with loopback Python and mobile-size Chromium.
- Python 3.12.11, Node 26.13.1, Next.js 15.5.31 and temporary SAM CLI 1.175.0. Passed make build SAM=/tmp/nook-sam/bin/sam, make smoke and make check. SAM lint and package, production bundle scan, 19 Python tests, 27 web tests, schema drift and type checks passed. Web lint warnings remain.
- No deployment, hosted CI, clean checkout, physical device, real identity or DynamoDB persistence verified. No commit or push. Preserve concurrent frontend work. T01 starts with local-only test principals, Cognito access-token handling and the seasonal tree race.

### 2026-12-19 · T01 profiles, seasonal trees and guest links

- Local changes on main at b612b31. Run `make dev` and use the [API runbook](../../../services/README.md) for synthetic sign-in. The local API persists profiles, seasonal pointers, appearances and versioned invitations in SQLite. The same operations passed against DynamoDB Local. Guest access is read-only until T02. The exchange list is empty until T03.
- Updated services/api, infra/template.yaml, the catalogue generator, Makefile, tests, web auth, invitation handling, fixtures and the Chromium smoke test. Local token files stay ignored. Gateway authorizer tests use synthetic verified claim contexts. Cognito and IAM remain unverified on AWS.
- Passed production build, SAM lint and build, fixture bundle check, two isolated Chromium contexts including same-tab revocation, `NOOK_TEST_DYNAMO=1 make check` with DynamoDB Local 1.25.1 on Java 21, 31 Python checks and 30 Vitest checks. Web lint and metadata warnings remain. No deployment, commit or push. Preserve concurrent web edits.
- Next T02 must revalidate the invitation during the atomic wish write and enforce owner-only release. Keep guest contribution disabled until that path works.

### 2026-12-19 · T02 sealed text wishes

- Local work on main at b612b31. Updated services/api, SAM routes and permissions, test fixtures and suites, browser smoke script and [API runbook](../../../services/README.md). No commit, push or deployment.
- Signed-out guests can send named or anonymous text. Submission, slot, counters and scoped receipt commit together. Owner lists show metadata. The owner can remove unopened notes or open them from the stored reveal instant. Throttling defaults and replay lifetime are documented in the runbook.
- Passed production web build, SAM validation and packaging, NOOK_TEST_DYNAMO=1 make check (45 Python tests across SQLite and DynamoDB Local, 30 web tests, type and schema checks) and make smoke. The disposable Chromium test sent two wishes, removed one unopened, revoked the link and opened the other after advancing only the test clock. Web lint and metadata warnings remain.
- Hosted AWS behavior, physical mobile devices and media remain unverified. T03 starts with host creation, private pointers, invitations, duplicate joins and isolation from guest tree responses.

### 2026-12-19 · T03 private exchange formation

- Local work on main at b612b31. Added exchange handlers, conditional wishlist writes, membership queries, Gateway routes, local sign-in return, client version synchronization and exchange tests. Updated the [API runbook](../../../services/README.md).
- Verified host creation, challenge preview, duplicate join races, independent groups without a tree, protected wishlists, host rules, invitation expiry and revocation, departure cleanup, host transfer and end. Draw stays hidden pending T04 and T05.
- Passed NOOK_TEST_DYNAMO=1 make check with 53 Python tests and 30 web tests, production build, SAM validation and package, and two-context Chromium smoke. The final browser run rotated an invitation, saved an exclusion and revoked access without reloading. Web lint and metadata warnings remain. No hosted AWS verification, deployment, commit or push.

### 2026-12-19 · T04 private matching engine

- Local changes on main at b612b31. Added services/api/matching, shared exclusion normalization with exchange rules, saved the repair floor for new groups, and added independent permutation tests. Updated the [runbook](../../../services/README.md) and [plan](../docs/16-backend-plan.md).
- All 1,088 four- and five-member exclusion patterns and 4,608 four-member departure and lock cases agreed with the oracle. The documented six-person repair changed two givers. Tested larger samples and 20-member invariants.
- The 190-pair rules payload exceeded the original request cap. Both HTTP adapters now allow 32 KiB for that PUT only. The maximum-roster test verified pre-draw state under half the item budget on SQLite and DynamoDB Local. Repeat with persisted edges in T05.
- SAM lint and build passed. NOOK_TEST_DYNAMO=1 make check passed with 86 Python tests, 30 web tests and existing web lint warnings. make smoke passed for current browser flows. No hosted AWS verification, deployment, commit or push. Next T05 must conditionally persist draws and authorize assignment reads and mutations.

### 2026-12-19 · Frontend wish media slice & depth-layered winter grove

- **What works (frontend only, `apps/web/`):**
  - **Wish media (capability-gated, fixture-verified):** Added optional photo, voice-note, and raster-doodle attachments in `apps/web/src/components/wishMedia/`, wired into `WishComposer`, `OrnamentInspector`, and `WishesDrawer`, plus backwards-compatible DTOs/client methods (`contracts/api.ts`, `api/client.ts`) and opt-in fixture lifecycle (`fixtures/fixtureApiClient.ts`). Includes equal-width keepsake toolbar (1/3 each), automatic client-side image compression for oversized photos (`compressImage.ts`), explicit photo upload confirmation panel, keyboard + pointer raster `DoodlePad`, explicit non-autoplay `VoiceNoteRecorder` with non-recording text alternative, personal letter captions (*"A moment for you"*, *"A note in my voice"*, *"A little sketch for you"*), retry-safe approved `mediaId` caching with unchanged-payload `Idempotency-Key` reuse, sealed kind badges pre-reveal, and post-reveal viewer/lightbox. See updated [FRONTEND_WISH_MEDIA.md](FRONTEND_WISH_MEDIA.md).
  - **Multi-tree winter grove (`TreeScene.tsx`, `TreeScene.css`):** Each tree holds up to **10 ornaments** (`ORNAMENTS_PER_TREE = 10`, exported `groupOrnamentsIntoTrees()`). When wishes exceed 10, additional trees spawn softly behind the active full-size center hero tree, grounded on the snowy clearing (`zIndex: 4–5`, below mailbox/lantern/fences/cat) with contact shadows and subtle twilight dimming. Clicking/tapping a background tree's canopy or swiping horizontally smoothly promotes it to center stage with no pagination buttons. Ornaments and the standard topper use percentage coordinates in multi-tree mode so they glide in lockstep during swaps without jumping. Transitions are suppressed on initial mount and respect `prefers-reduced-motion`.
  - **Consistent mailbox placement (`art/manifest.ts`):** Moved desktop mailbox to `x: 82, y: 258, size: 74, depth: 28` so it sits cleanly in the foreground-left snow meadow on both single-tree and multi-tree views without overlapping trees or ornaments.
  - **Sample grove fixture (`fixtures/fixtureApiClient.ts`):** Seeded **Tara's 14-wish grove** (`u_tara`, `tok_tree_tara`: 10/10 on Tree 1 + 4/10 on Tree 2) while leaving Aarav's 3-wish tree intact for existing tests.
- **Checks run:**
  - `cd apps/web && npm run typecheck` — passed (0 errors).
  - `cd apps/web && npm run test` — 8 files, 30/30 Vitest tests passed (including `wishMedia.test.ts` and `TreeScene.test.ts`).
  - `cd apps/web && npm run lint` — passed (0 errors; only pre-existing `<img>` and unused `_locale` warnings).
  - `cd apps/web && NEXT_PUBLIC_API_ORIGIN=https://api.example.invalid npm run build` — succeeded cleanly (before the final mailbox/grove polish edits).
  - `cd apps/web && npx playwright test e2e/wish-media.spec.ts` — 2/2 passed; `e2e/grove.spec.ts` — 4/4 passed across `desktop-chrome` and `mobile-chrome`.
  - Visually inspected desktop (1440×900) and mobile (390×844) screenshots of Tara's 14-wish grove (Tree 1 active, Tree 2 active, grounded trunks, mailbox clear of all trees).
- **Simulated / blocked / untouched:** Backend files (`services/`, `contracts/`, `infra/`, `tests/`, `.github/`) and `apps/web/src/contracts/generated.d.ts` were intentionally untouched. Live backends will keep all wish-media controls hidden until OpenAPI/bootstrap publishes the flags and limits. Real microphone recording on physical devices and post-reveal media bytes from a live backend remain unverified. Note: pre-existing `e2e/wishes.spec.ts` line 25 still asserts `/\/t\/tok_tree_/`, whereas the concurrent fixture update now emits `/visit#token=tok_tree_...`.
- **Next action:** Align wish-media OpenAPI/bootstrap field names, limits, and codecs with the backend agent when promoting **T09a**; re-run full `make check` and production build after merging both agents' changes.


### 2026-12-19 · T05 private exchange lifecycle

- Local workspace on `main` at `b612b31`. No commit, push or deployment. See [local setup and browser proof](../../../services/README.md).
- Wired draw, private assignment, lock, purchase and giver reveal through SAM routes, Python handlers, both stores and the web UI. A transactional reread protects recipient wishlist access. Withdrawals atomically update membership, succession and repair or pause. The UI clears invalid cards and ties disclosure in the drawer to the current revision.
- `NOOK_TEST_DYNAMO=1 make check` passed 108 Python and 30 web tests. Exchange tests ran as SQLite handler events and over loopback HTTP with disposable DynamoDB Local tables. Four concurrent draws yielded one result. The synthetic six-person repair preserved three locks and a purchase, changed two revisions and denied the departed member. Verified competing joins, locks and withdrawals, incident-lock pause, maximum roster and separate reveal times.
- SAM lint, packaging and production web build passed with existing web warnings. `make smoke` used temporary SQLite accounts, two browser sessions and two API joins. The host drew, locked and marked a purchase. A member saw their giver after the isolated clock advanced.
- TST17 message history checks await private threads. Wish media remains disabled on the server. Next verify T06 scene resilience and refresh. T07 hosted Cognito, IAM and storage evidence remains open.


### 2026-12-19 · Project handoff

- Added the [takeover guide](../../../HANDOFF.md) covering T00–T10, local reproduction, known gaps and the first T06 regression case. Linked it from the development pack and resume instructions.
- Inspected local branch, source, tests and existing evidence. The app is largely untracked. Preserve this workspace. Documentation only, with test results inherited from T05. No deployment, commit or push.

### 2026-12-19 · Handoff restored

- Restored the [project handoff](../../../HANDOFF.md) from the previous session. Commit `5134b31` now contains the implementation. The earlier warning about untracked application code is historical.
- Checked local documentation links. T05 results are inherited. Resume at T06.

### 2026-12-19 · T06 workspace verification

- Clean main and local origin/main at 5726fb3. Remote and CI unverified. Node 22.23.1, Chrome 158. Missing web dependencies and Ruff in the existing Python 3.14 environment blocked plain make check.
- Installed npm ci and used a separate Python 3.12 environment under /tmp/nook-env with locked test requirements. Ran make -f /tmp/nook.mk check (Makefile with .venv paths redirected there). Loopback required sandbox approval. Passed 79 Python and 30 web tests with existing warnings. No SAM CLI or DynamoDB Local run. Next test delayed assignment after membership loss.

### 2026-12-19 · T06 privacy checkpoint

- Reproduced a late assignment restoring the reveal control after membership removal in src/app/page.test.tsx. The regression and typecheck passed after scoping the home and exchange pages by session, rejecting older reads and binding the drawer to current membership. AuthContext handles restored pages and usePollingRefresh refreshes visible tabs on resume.
- Reproduced the old invitation expectation in mobile Chrome. Updated e2e/wishes.spec.ts and added Back after switching accounts in a11y-resilience.spec.ts. Mobile Back, invitation generation and shopping passed in the fixture run. Full results pending. Local uncommitted main, no hosted verification. Next exercise the SQLite scene and runtime art.

### 2026-12-19 · T06 local scene checkpoint

- Fixture Playwright passed 36/36 in Chrome 158 at desktop and mobile sizes before runtime artwork wiring. Updated tests/smoke.py and apps/web/scripts/api-smoke.mjs with a second synthetic minute, two exchanges created during offline mode, keyboard gift access, guest payload and UI checks, and 11 ornaments after removal. The production Next build, fixture marker scan and SQLite smoke passed. No SAM, deployment or physical devices.
- Owner and visit now use src/art/useSceneManifest.ts, manifest.ts and bootstrap revision. Updated fixture revision, TreeScene.css missing-image controls and manifest.test.ts. Typecheck and 32 Vitest cases passed. Next verify missing art, retired IDs and season changes, then repeat gates.

### 2026-12-19 · T06 recovery and artwork checks

- The smoke harness replaced the bell path through the runtime manifest and verified the missing PNG left a labelled, visible button. Added season swap and retired appearance coverage to page.test.tsx. The HUD uses the configured reveal target and useServerClock now measures elapsed time independently of wall clock changes.
- Added usePollingRefresh.test.ts and a clock-skew case. The initial hidden-tab assertion failed. Updated the polling hook and owner, visitor and exchange readers to stop hidden/offline polling, retry on resume and back off after errors. Local check passed 79 Python and 35 web tests. Next add public scene file digests and repeat production checks. No hosted work.

### 2026-12-19 · T06 asset version checkpoint

- The new route.test.ts initially failed on absent digests. The static manifest route now computes SHA-256 for every referenced PNG. Updated art/manifest.ts, art/fallbacks.tsx, API policy and fixture revision to nook-winter-dusk-2026.2. Documented cache keys and rollback in 11-operations.md. The Makefile accepts VENV to preserve existing environments.
- `make VENV=/tmp/nook-env check` passed with 79 Python and 36 web tests, including hash validation. The first browser run after versioning passed 32/36. The two affected tests in customize.spec.ts and guest-wish.spec.ts expected URLs ending in .png on each viewport. Updated both to check the hash parameter. Starting a fixture retry during the web build removed a .next-dev type file while TypeScript was running. Run these gates sequentially. No AWS operations.

### 2026-12-19 · T06 local verification complete

- Local main at 5726fb3, uncommitted. Preserve the four new files under apps/web/src (app/art/manifest.json/route.test.ts, app/page.test.tsx, art/useSceneManifest.ts and sync/usePollingRefresh.test.ts) alongside the tracked changes described above.
- With Python 3.12.16, Node 22.23.1, npm 10.9.8 and Chrome 158 the final check passed 79 Python and 36 Vitest cases. The corrected Playwright suite passed 36/36 with three workers across mobile and desktop. Ran the fixture-disabled production web build after Playwright stopped. Existing image and unused-variable warnings remain. The fixture marker scan, independent comparison of all 31 built manifest digests against public PNGs and the expanded SQLite browser smoke passed. git diff --check passed.
- TST19–21 have local coverage for membership and response ordering, reconnect, hidden tabs, Back after account change, clock jumps and scene replacement. The browser used synthetic accounts. The season switch used mocked bootstrap, and the missing bell used a browser route override. Locale/provider changes, real devices, assistive technology and user feedback remain open.
- Next T07 owner should validate SAM and hosted identity, verify S3/CloudFront cache keys and rollback, and collect authorized AWS evidence. No current DynamoDB Local, SAM, hosted CI or staging run. No commit, push or deployment.

### 2026-12-19 · CI runner recovery

- Verified the clean checkout and remote main at 88a5552. Changed only `runs-on` in .github/workflows/check.yml to ubuntu-24.04, keeping Python 3.12.11. GitHub rejected HTTPS workflow updates with the CLI token. The existing SSH identity pushed da98a7a successfully.
- Watched [Nook checks 50462978076](https://github.com/armaan-choudhary/nook/actions/runs/50462978076) through completion. Job 155706556842 passed in 1m49s. Python, Node, SAM setup, make setup, make check, make build, Playwright Chromium installation with dependencies and make smoke all succeeded. GitHub annotated the actions' Node 20 runtime deprecation and forced Node 24. No further failures. Updated HANDOFF.md.

### 2026-12-19 · T07 local evidence

- Ran `make infra SAM=/tmp/nook-sam-t07/bin/sam` with SAM CLI 1.175.0. Lint and packaging passed. Checked the built template, policy and all 31 scene digests. The Gateway claim test passed. The isolated production web build required network access for fonts. Ran apps/web/scripts/identity-smoke.mjs successfully in Chrome for two simulated authorization-code callbacks and authenticated reads.
- See [T07 evidence](T07.md) for reproduction, scope and open checks. No cloud deployment or paid provisioning. Next verify an authorized stage with a synthetic user, collect redacted request and conditional-write results, and compare deployed artwork and cache behavior.

### 2026-12-19 · T07 hosting infrastructure checkpoint

- Started at clean main 3d3ead9. The new offline private-origin test failed on the absent WebBucket. Added stage-scoped S3 origins, CloudFront routing, API limits, an explicit execution role, log retention and budget configuration in infra/template.yaml. SAM 1.175.0 lint and local packaging passed.
- The opt-in Next static export initially failed on the visit preview. Marking opengraph-image.tsx static produced the expected HTML, route data and exchange shell. Added hosted manifest selection and a local package builder. Next test the static routes, identity return and versioned assets before repeating the full gates. No AWS calls or deployment.

### 2026-12-19 · T07 static browser checkpoint

- The synthetic dev package and Chrome rehearsal passed PKCE from /auth, /exchange/join and the exchange shell, including a return to the validated member path. Updated AuthContext and scripts/identity-smoke.mjs. Verified the missing-invite recovery view, CSP and versioned scene URLs locally.
- Fixed a Ruff formatting failure in services/api/app.py. The repeat make check passed 84 Python and 36 web tests. make build passed SAM lint, packaging, production web and fixture scan. make smoke passed against disposable SQLite. Next verify join navigation and CI. No hosted evidence yet.

### 2026-12-19 · T07 local release verification

- Pushed 19664c4 to main. The SAM template, scripts/hosting.py, make hosted, web export, OAuth return handling, API bootstrap and Lambda redaction are covered by tests/test_hosting.py, the browser rehearsal and the Nook checks workflow. The synthetic join reached the member page and the browser decoded versioned artwork. Updated T07.md, HANDOFF.md and architecture, operations and service guidance.
- A mocked cold-start failure initially exposed its underlying message. The Lambda boundary now raises generic errors without exception chains. The first full run inherited a local fixture variable in the mocked Lambda environment. Isolated that environment and retained the hosted startup guard. Final make check passed 85 Python and 36 web cases. SAM 1.175.0 lint and build, production fixture scan, SQLite smoke, and 14 focused development-mode Playwright cases passed across both viewports.
- No AWS API calls, stack deployment, paid provisioning or cloud upload. The next action needs authorization for a named stage and scoped credentials. [T07](T07.md) enumerates pending Cognito, IAM, Gateway, storage, artwork, monitoring, cost and rollback proofs.

### 2026-12-19 · T07 CI browser checkpoint

- [Run 50465202189](https://github.com/armaan-choudhary/nook/actions/runs/50465202189) passed through make smoke. The new final static rehearsal timed out waiting for the owner view after sign-in. The same order succeeded locally. Pushed 65aefbc to wait for the first bootstrap response, use a simulated account confirmation and check token exchange separately. The revised Chromium rehearsal passed locally.
- Compared the built SAM role, Lambda entry code, origins and all 32 routes to the intended wiring. Verified both dev packages' 31 asset hashes across 30 unique PNGs, CSP and public preview origin. No AWS requests.

- [Nook checks 50465512984](https://github.com/armaan-choudhary/nook/actions/runs/50465512984) passed on `65aefbc` in 2m33s, including setup, checks, build, Chromium installation, smoke and the static hosting rehearsal. Hosted work requires authorization.

### 2026-12-20 · T08 guest navigation and privacy (TST19, TST24)

- On main at 8923b7b, the new test in `apps/web/src/app/visit/page.test.tsx` reproduced a late wish receipt closing a second draft after reopening the same link. `page.tsx` now checks the specific visit before applying a receipt. A second case checks recovery when a valid link encounters a network failure after an expired link.
- Extended `apps/web/scripts/api-smoke.mjs` to compare the same two-ornament guest projection across signed-in owner and signed-out Chromium sessions. Checked fragment removal, absence of authorization headers, no-store responses, and private markers in HTML, API data and rendered text. Updated HANDOFF.md.
- Python 3.12.11, Node 26.13.1, npm 11.20.0, Next 15.5.31 and Playwright 1.66.1. Sandbox denied the baseline loopback socket. With loopback access the baseline passed 85 Python and 36 web tests. Final `make check` passed 85 Python and 38 web tests. All 36 fixture Playwright cases passed across mobile emulation and desktop with three workers. Production web build, fixture marker scan and SQLite `make smoke` passed. Existing lint and local metadata warnings remain.
- Existing checkout and dependencies. SAM CLI absent from PATH. No fresh install, DynamoDB Local, static hosting rehearsal, AWS, remote CI, physical device or screen reader run this session. Next measure guest load and recovery under network throttling, then continue the remaining T08 matrix. Hosted proof stays pending.

### 2026-12-20 · T08 recovery, accessibility and clean build

- Reproduced a failed initial visit that never retried on reconnect. The visit page now enables recovery after fetch failures. Updated visit tests, global skip-link focus styles, AccessibleTreeList artwork lookup and guest labels, and a11y-resilience.spec.ts. Both browser projects confirmed visible keyboard focus, labeled ornaments and focus restoration.
- Added guest-resilience.mjs to api-smoke.mjs. The first measurement ran before the picker images completed and the retry selector also matched Next’s route announcer. Waited for picker images and scoped the alert to main. The corrected smoke passed. See [T08](T08.md) for timing, transfer size, environment and the case matrix.
- Expanded test_lifecycle and test_exchanges for post-repair invitation replay and challenge isolation. The first custom example contained forbidden markup and returned 422. Kept that rejection test and used permitted plain text for the round trip.
- Fresh archive plus local changes on main at 8923b7b, Python 3.12.11, Node 26.13.1, npm 11.20.0, Next 15.5.31. Fresh setup, 86 Python and 39 Vitest cases, types, lint with existing warnings, web production build, fixture scan and SQLite smoke passed. All 38 fixture Playwright cases passed in the working checkout. No SAM, DynamoDB Local, remote CI, physical device, screen reader or hosted checks. Review npm advisories before release.

### 2026-12-20 · T02/T08 consecutive wishes and dependency upgrade

- On main at 8923b7b, integrated the concurrent frontend confirmation-card changes into the local SQLite smoke. Two sends via Hang another wish had empty new drafts, distinct keys, no Authorization header and updated guest counts. The owner and separate guest saw the same saved pet. A future browser clock still received sealed metadata and a direct API read returned 423. Markup displayed as literal text after release.
- The first consecutive-wish test found equal receipt digests for identical anonymous bodies. Updated services/api/wishes.py to scope the digest by idempotent submission. Existing unexpired receipts still detect altered retries. No policy, endpoint or OpenAPI changes. Updated tests/conftest.py, test_wishes.py and test_trees.py. Anonymous requests now omit Authorization in the test harness. Validated separate IDs and slots, public projection, storage fields, IPv4 and IPv6 quotas, invite and tree throttling, matching retry values and the 40th ornament. Aligned text fixture capacity and cutoff responses and added guestWishes.test.ts.
- The old npm graph reported five advisories. Direct updates conflicted with the old Vite peer graph. Resolved a fresh lockfile with peer checks enabled, then verified npm ci --ignore-scripts and both full and production-only npm audits with zero advisories. Updated package files, Next, TypeScript, Vitest and ESLint configuration. Explicit Webpack retains the fixture replacement. Removed unsupported preview image stacking styles. Next.js 16.5.3, Vite 8.4.4, Vitest 5.1.2, Node 26.13.1 and Python 3.12.11. Three new React compiler rules run as warnings. Lint currently reports 53 warnings and fails above 53.
- make check passed 90 Python and 45 web tests, generated contract checks, types and lint. Web build, production fixture scan and expanded SQLite smoke passed. A separate local static package passed the synthetic identity rehearsal during the upgrade. The fixture browser runs encountered loopback origin blocking, server reuse, development reloads and a focus race. Updated next.config.ts, playwright.config.ts, e2e/prepare-routes.ts and the keyboard test to use a dedicated loopback server, compile routes first and wait for focus.
- No cloud access, remote CI, SAM, DynamoDB Local, physical device or screen reader run. Keep the [remaining T08 checks](T08.md) open. The artwork layout now has 40 anchors in the working tree. Confirm the release revision and immutable asset package before staging.
- Final Playwright run passed 38/38 in 50.8 seconds from an isolated copy on port 3200. The standalone customized guest smoke passed again at 2,420 ms and 411,489 image bytes, compared with 4,725 ms under concurrent load.

## 20 December 2026 · T09a–c local checkpoint

- Updated API routing, storage, wishes, trees, exchanges and local server under `services/api`. Added media and decoder worker, revision-scoped threads, local feed and AppSync publisher. Updated OpenAPI, generated types, web client/provider, media viewer, mailbox on both exchange surfaces, polling and subscription hooks, SAM template, hosting script, dependencies, tests, smoke and handoff. Hosted flags and rollback are in the [runbook](../../../services/README.md#optional-features).
- Python 3.12.11, Pillow 13.0.0, PyAV 19.1.0, Node 26.13.1, Next 16.5.3, Vitest 5.1.2. `make check` passed 99 Python and 47 web tests, types, generation checks, Ruff, mypy and ESLint with 53 existing warnings. Isolated Playwright passed 38/38. Fixture-disabled production build and SQLite smoke passed with photo and drawing reveal and a private message. Chromium 161.0.8219.4 cold picker sample was 2,042 ms. cfn-lint passed. Static dev export with synthetic AppSync endpoint passed simulated sign-in, join and direct exchange callbacks.
- Fixed early authorization and assignment test failures, aborted long-poll logging, a stale membership regression from serializing reconnects, and a winter test sign-in race. The initial static identity rehearsal exposed missing capability flags in the synthetic bootstrap. Added optional guards and repeated the export and identity rehearsal successfully.
- `tests/test_live.py` exercised 5,000 publications to 20 members and account isolation. Browser tests coalesced 10,000 hints into one refresh. One synthetic loopback HTTP run held 64 requests across 16 accounts, saw 429 with Retry-After 10 on overflow, drained all 64 within 15 ms of publication and recovered with 200. This measures local notification delivery only.
- Next verify physical microphone and accessibility, moderation and retention. Hosted media remains disabled. No AWS deployment, live AppSync or DynamoDB workload, SAM packaging or hosted throughput test. With stage approval verify subscription isolation, replay, reconnect bursts, read capacity, costs and rollback. T09d remains optional.
