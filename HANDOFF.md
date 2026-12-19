# Nook project handoff · 19 December 2026

**Resume at T06.** The local app can deliver sealed text wishes and run private Secret Santa exchanges through withdrawal and reveal. The next task is to prove that the scene stays correct and private as accounts, connectivity and memberships change. Hosted sign-in, AWS evidence and release acceptance are still outstanding.

**Repository state.** At restoration, `main` and the local `origin/main` reference both pointed to `5134b31`. This commit includes the web app, backend, contracts, infrastructure and tests. It supersedes the earlier warning about untracked implementation files at `b612b31`. The working tree was clean before restoring this guide. Remote state, hosted CI and deployment were not checked. Preserve concurrent edits and keep credentials, local account files, caches and build output out of source control.

## First session

1. Run `git status --short`, `git branch -vv` and `git remote`. Read the [agent instructions](docs/Nook-Dev-Pack/AGENTS.md), [product](docs/Nook-Dev-Pack/docs/01-product.md), [current status](docs/Nook-Dev-Pack/session/STATUS.md), [decisions and reviews](docs/Nook-Dev-Pack/session/REVIEWS.md) and [tickets](docs/Nook-Dev-Pack/docs/12-tickets.md).
2. Run the local checks below. Treat the results in this document as inherited evidence. Record any differences before editing.
3. Start T06 with a regression test for a delayed assignment response arriving after sign-out or membership removal. Verify that no previous card, wishlist or gift shortcut reappears. If already covered, move to reconnect and Back navigation. Follow [sync](docs/Nook-Dev-Pack/docs/10-sync.md) and [TST19–21](docs/Nook-Dev-Pack/docs/13-tests.md).
4. Record each checkpoint in [STATUS](docs/Nook-Dev-Pack/session/STATUS.md) with files changed, tests run, failures, skipped checks and next action. Update this summary when priorities change. The [backend plan](docs/Nook-Dev-Pack/docs/16-backend-plan.md) describes implementation details. Its early checkboxes lag local progress and some combine local and hosted requirements.

## Done locally

| Ticket | Working behavior | Main evidence and entry points |
| --- | --- | --- |
| T00 | Python HTTP service, bootstrap policy, health, OpenAPI, generated web types, contract checks, build and CI definitions. Production build checks for fixture data. | `services/api/app.py`, `contracts/openapi.yaml`, `tests/test_contract.py`, `.github/workflows/check.yml` |
| T01 | Local bearer sign-in, profile, one tree per season, saved appearance, invitation issuance, rotation and revocation. Public visits have a restricted view. | `services/api/trees.py`, `tests/test_trees.py`, `scripts/catalogue.py` |
| T02 | Named and anonymous text wishes, sealed ornaments, owner-only timed opening and read acknowledgement, unopened removal, retry and capacity checks. | `services/api/wishes.py`, `tests/test_wishes.py` |
| T03 | Independent private groups, invitations, join without a tree, INR budget, deadlines, challenge, exclusions, personal wishlists, host transfer and ending. | `services/api/exchanges.py`, `tests/test_exchanges.py` |
| T04 | Complete matching and minimum-change repair with exclusions, locked edges and safe pause. Small cases checked against exhaustive enumeration. | `services/api/matching/`, `tests/test_matching.py` |
| T05 | Conditional draw, private recipient card, lock before purchase, stale revision rejection, atomic withdrawal with repair or pause and timed giver reveal. | `services/api/assignments.py`, `services/api/storage.py`, `tests/test_lifecycle.py`, web `SecretSantaDrawer.tsx` and `AssignmentCard.tsx` |

The web app under `apps/web/src/` includes tree customization, guest composition, winter controls, exchange setup and shopping. The fixture-disabled browser smoke test covers the main journeys. The six-person repair and concurrency cases run in the API suite.

## In progress

| Ticket | Already available | Remaining acceptance work |
| --- | --- | --- |
| T06 · Scene and refresh | Pixel artwork, manifest and fallbacks, customization catalogue, multiple trees for overflow at 10 ornaments per tree, reduced motion, focus and reconnect listeners, visible polling with jitter, private no-store API responses. | Test empty, crowded and missing-art states, season/catalogue swaps, old saved IDs, multiple gifts and visitor isolation against the local API. Check keyboard alternatives, offline recovery and late responses. Verify public asset versioning and delivery with T07. |
| T07 · AWS | SAM template, Lambda entry point, Gateway/Cognito configuration, DynamoDB adapter and local transaction tests. | Verify real sign-in and callback flow, hosted invitation navigation, stage isolation, permissions, CORS, throttles, redacted logs, costs, retention and rollback. Validate S3/CloudFront artwork delivery and hosting. With authorization, capture a sanitized authenticated request and conditional write on AWS. |
| T08 · Release checks | Local production build, smoke harness, unit and integration suites and [Playwright specs](apps/web/e2e/). Previous UI audit folders are absent from this checkout. | Reproduce from a complete clean checkout. Run the full applicable test matrix, mobile and assistive technology checks, slow network and privacy audit. Record actual CI and staging results, known limitations, rollback rehearsal and fallback recording. |
| T09a · Optional wish media | Capability-gated image, voice and doodle UI with fixture tests. See [media handoff](docs/Nook-Dev-Pack/session/FRONTEND_WISH_MEDIA.md). | Live API supports text only. Agree on OpenAPI flags, limits and codecs. Implement private staging, validation, processing, one-time attachment claims, authorized release and cleanup. Keep disabled until TST22 and TST27 pass. |

**Known test mismatch.** `apps/web/e2e/wishes.spec.ts` line 25 expects the old tree path. The fixture now emits `/visit#token=…`. Reproduce it, update the expectation to the current invitation contract and verify fragment removal. The production smoke and Vitest results do not establish that the entire fixture Playwright suite passes.

## Still to do

- **Core release** depends on T06–T08. Track each applicable [TST01–27 case](docs/Nook-Dev-Pack/docs/13-tests.md) with environment, result and skipped checks. Review [trust boundaries](docs/Nook-Dev-Pack/docs/09-trust.md) and [operations](docs/Nook-Dev-Pack/docs/11-operations.md). Include abuse reporting before public rollout. Keep monitoring and rollback compatible with existing purchases and memberships.
- **T09b–d are optional.** Implement role-scoped anonymous threads and mailbox with revocation after repair (remaining TST17 assertion), AppSync invalidations with polling recovery, and aggregate pre-draw resilience estimates independently. Repeat T08 for each enabled feature.
- **T10 follows an accepted candidate.** Prepare the [demo](docs/Nook-Dev-Pack/docs/14-demo.md), mobile and desktop recordings, architecture and AWS evidence, license inventory, AI disclosure, support owner and runbook. Obtain authorization before provisioning paid resources, publishing, submitting or tearing down infrastructure.

## Reproduce the local baseline

From the repository root, use Python 3.12.11, Node 26.13.1 and npm. The prior build used Next.js 15.5.31 and SAM CLI 1.175.0. See the [API runbook](services/README.md) for detailed walkthroughs.

```sh
make setup             # Fresh environment only. Replaces installed web dependencies.
make check             # Python, schema, generated types, TypeScript, lint and Vitest
make dev               # Web on localhost:3000 and SQLite API on 127.0.0.1:8000
```

Open `http://localhost:3000/auth`. Use separate browser profiles and synthetic accounts from ignored `.nook-local/accounts.json`. Never copy tokens into notes. Use owner, friend, guest3 and guest4 for a first draw. Stop development servers before the production smoke run.

```sh
# With disposable DynamoDB Local on 127.0.0.1:18000
NOOK_TEST_DYNAMO=1 make check
# With SAM CLI on PATH and Chromium installed
make build
make smoke             # Uses ports 3100 and 8000 with disposable accounts
```

The earlier run used DynamoDB Local 1.25.1 with Java 21 and a temporary SAM binary at `/tmp/nook-sam/bin/sam`. Temporary tools may disappear. Override `SAM` on the make command if needed. Run `make generate` after changing the schema or customization catalogue and review generated changes. Fixture-only UI work uses `cd apps/web && NEXT_PUBLIC_FIXTURE_MODE=opt-in npm run dev` separately.

**Last recorded evidence, T05 on 19 December.** The DynamoDB-enabled check passed 108 Python and 30 web tests. Exchange cases exercised SQLite handler events and loopback HTTP with DynamoDB Local. Four competing draws committed once. The six-person repair preserved three locks and a purchase, replaced two revisions and denied the departing member. Independent reveal times passed. SAM lint and packaging, production build and local Chromium smoke passed with existing web warnings. Smoke used two browser contexts and two additional API joins. Physical-device testing, hosted identity, remote CI and cloud deployment remain unverified.

## Rules to preserve

- Keep sealed personal wishes separate from exchange wishlists. Guest links never grant membership. Hosts never receive the complete assignment graph.
- Enforce release, current membership, group version and assignment revision on the server. Default draw size is 4–20 with a repair floor of 3. Preserve surviving commitments or pause safely.
- Keep synthetic clocks and seeded assignments inside isolated tests. Never record raw private responses or credentials. Keep unavailable capabilities disabled at the API and UI.
