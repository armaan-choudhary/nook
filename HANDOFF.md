# Nook project handoff · 20 December 2026

**T09a–c now work locally. Continue T08 while T07 awaits authorization.** Stage-specific infrastructure and the local export are implemented. No AWS API calls, deployment, uploads or paid provisioning were performed. Obtain explicit approval for the target account, region, stage and costs before hosted work. Follow [T07 verification and rollback](docs/Nook-Dev-Pack/session/T07.md).

**Consecutive guest wishes · T02/T08.** The confirmation card offers **Hang another wish** while contributions are open. Each new draft starts blank and gets a fresh idempotency key. Retry a lost response with the original key. The browser posts to `/v1/visits/wishes` without authorization and refreshes `/v1/visits` after each success. The service and [contract](contracts/openapi.yaml) remain authoritative. No API schema change.

Keep the accepted-write limits at 8 per IPv4 /24 or IPv6 /64, 16 per invitation and 24 per tree per minute. Do not raise them without explicit approval. A 429 RATE_LIMITED response carries matching Retry-After and retryAfterSeconds. At 40 ornaments the visit immediately returns canContribute=false. Another new submission returns 422 LIMIT_REACHED. At cutoff the link returns 404 RESOURCE_UNAVAILABLE. The text fixture now matches these statuses, replacing 409 and 403 respectively. Test actual quotas against the service.

Anonymous wish and ornament rows carry no sender or network identifiers. Rate counters are separate and minute-scoped. New retry digests include the submission scope so identical messages under different keys have different digests. Existing 24-hour receipts retain retry compatibility. Guest ornaments expose only id, placementKey and styleId. See [wish tests](tests/test_wishes.py) and [SQLite smoke](apps/web/scripts/api-smoke.mjs).

**T08 local checkpoint, 20 December.** Reopening a guest link now protects the new draft from delayed receipts and clears earlier invalid-link warnings. The production SQLite smoke compares signed-in owner and anonymous guest responses on a populated tree. Automatic reconnect and keyboard skip links now work on guest visits. The Next.js 16.5.3 and Vitest 5.1.2 upgrade cleared all five npm advisories. Keep the explicit Webpack flags for production fixture exclusion. Playwright starts its own fixture server on 127.0.0.1:3200. Close the remaining [T08 checks](docs/Nook-Dev-Pack/session/T08.md) before release. See [STATUS](docs/Nook-Dev-Pack/session/STATUS.md) for limits.

**Earlier T07 local result, 19664c4.** SAM CLI 1.175.0 lint and local packaging, 85 Python tests, 36 web tests, production build, fixture scan and SQLite browser smoke passed. A separate static dev export passed simulated PKCE, invitation return, explicit join, direct exchange navigation, invalid visit recovery and versioned PNG delivery. The synthetic origins and local files do not establish hosted behavior.

## First session

1. Run `git status --short`, `git branch -vv` and `git remote`. Read the [agent instructions](docs/Nook-Dev-Pack/AGENTS.md), [product](docs/Nook-Dev-Pack/docs/01-product.md), [current status](docs/Nook-Dev-Pack/session/STATUS.md), [decisions and reviews](docs/Nook-Dev-Pack/session/REVIEWS.md) and [tickets](docs/Nook-Dev-Pack/docs/12-tickets.md).
2. Run the local checks below. Treat the results in this document as inherited evidence. Record any differences before editing.
3. Verify the T06 public artwork revision `nook-winter-dusk-2026.2` and file hashes through T07 hosting. Run fixture E2E and production builds sequentially because starting Next dev regenerates type files. Season changes, retired IDs and missing-image fallback passed locally. The expanded fixture-disabled SQLite smoke passed for reconnect, two private gifts, guest isolation and keyboard navigation of 11 ornaments. The delayed assignment and membership list regression is in `apps/web/src/app/page.test.tsx`. Follow [sync](docs/Nook-Dev-Pack/docs/10-sync.md) and [TST19–21](docs/Nook-Dev-Pack/docs/13-tests.md).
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
| T06 · Scene and refresh | Runtime manifest with per-file digests, missing-image controls, season isolation, session-scoped state, polling with jitter and backoff, configured reveal countdown, private no-store API responses. | Check hosted S3/CloudFront delivery, asset rollback and real user feedback. Season changes and retired IDs were simulated. Test them against a staged policy. Repeat assistive technology and mobile checks in T08. |
| T07 · AWS | Static Next export, two private versioned S3 buckets, stage CloudFront routing, exact Cognito callbacks and CORS, scoped IAM, rate limits, redacted errors, retention, budget and rollback configuration. | Verify real sign-in and callback flow, hosted invitation navigation, stage isolation, permissions, CORS, throttles, redacted logs, costs, retention and rollback. Validate S3/CloudFront artwork delivery and hosting. With authorization, capture a sanitized authenticated request and conditional write on AWS. |
| T08 · Release checks | Local production build, smoke harness, unit and integration suites and [Playwright specs](apps/web/e2e/). Previous UI audit folders are absent from this checkout. | Reproduce from a complete clean checkout. Run the full applicable test matrix, mobile and assistive technology checks, slow network and privacy audit. Record release-candidate CI and staging results, known limitations, rollback rehearsal and fallback recording. |
| T09a · Wish media | SQLite validates and re-encodes photos, raster doodles and Opus voice notes. Owner reads require reveal. | Keep hosted flags off pending private storage, processing, retention tests and physical microphone checks. |
| T09b · Mailbox | Revision-bound threads, mute, report and repair revocation. | Hosted flag defaults off. Confirm moderation workflow and staged revocation. |
| T09c · Live updates | Local account feed and opt-in AppSync infrastructure. Browser coalesces hints and keeps polling. | Verify Cognito isolation and load, throttling, recovery and cost in an authorized stage. See [runbook](services/README.md#optional-features). |

**T06 privacy checkpoint.** Reproduced and fixed the old invitation assertion and added a fragment removal check. A new regression covers an assignment and older membership list arriving after removal. Added browser Back coverage after an account switch. See STATUS for local results.

## Still to do

- **Core release** depends on T06–T08. Track each applicable [TST01–27 case](docs/Nook-Dev-Pack/docs/13-tests.md) with environment, result and skipped checks. Review [trust boundaries](docs/Nook-Dev-Pack/docs/09-trust.md) and [operations](docs/Nook-Dev-Pack/docs/11-operations.md). Include abuse reporting before public rollout. Keep monitoring and rollback compatible with existing purchases and memberships.
- **T09d remains optional.** Aggregate pre-draw resilience estimates are outside this change.
- **T10 follows an accepted candidate.** Prepare the [demo](docs/Nook-Dev-Pack/docs/14-demo.md), mobile and desktop recordings, architecture and AWS evidence, license inventory, AI disclosure, support owner and runbook. Obtain authorization before provisioning paid resources, publishing, submitting or tearing down infrastructure.

## CI history

[Nook checks 50465512984](https://github.com/armaan-choudhary/nook/actions/runs/50465512984) passed on `65aefbc` in 2m33s, including setup, checks, build, Chromium installation, smoke and the static hosting rehearsal.

T06 was committed at `d561479`. Runner pin `da98a7a` restored Ubuntu 24.04 compatibility with Python 3.12.11. [Nook checks 50462978076](https://github.com/armaan-choudhary/nook/actions/runs/50462978076) and [the follow-up at 3d3ead9](https://github.com/armaan-choudhary/nook/actions/runs/50463280795) passed. The T07 workflow adds the synthetic hosting rehearsal after smoke.

## Reproduce the local baseline

T06 used Python 3.12.16, Node 22.23.1, npm 10.9.8 and Chrome 158. The existing .venv used Python 3.14 and lacked test dependencies. To preserve it, pass `VENV=/tmp/nook-env` to make while the temporary Python 3.12 environment exists. This run used `PLAYWRIGHT_BROWSERS_PATH=/tmp/nook-pw` pointing at installed Chrome. For fresh setups install Playwright Chromium. T05 used Python 3.12.11 and Node 26.13.1. The prior build used Next.js 15.5.31 and SAM CLI 1.175.0. See the [API runbook](services/README.md) for detailed walkthroughs.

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

**T06 local results, 19 December.** Passed 79 Python, 36 Vitest and 36 Playwright tests. The production web build, fixture marker scan, all 31 built artwork hashes and expanded SQLite smoke passed. Existing web warnings remain. SAM and DynamoDB Local were not rerun. The season change used mocked bootstrap and the missing PNG used a browser manifest override. See [STATUS](docs/Nook-Dev-Pack/session/STATUS.md) for the checkpoint history.

**Inherited T05 evidence, 19 December.** The DynamoDB-enabled check passed 108 Python and 30 web tests. Exchange cases exercised SQLite handler events and loopback HTTP with DynamoDB Local. Four competing draws committed once. The six-person repair preserved three locks and a purchase, replaced two revisions and denied the departing member. Independent reveal times passed. SAM lint and packaging, production build and local Chromium smoke passed with existing web warnings. Smoke used two browser contexts and two additional API joins. Physical-device testing, hosted identity, remote CI and cloud deployment remain unverified.

## Rules to preserve

- Keep sealed personal wishes separate from exchange wishlists. Guest links never grant membership. Hosts never receive the complete assignment graph.
- Enforce release, current membership, group version and assignment revision on the server. Default draw size is 4–20 with a repair floor of 3. Preserve surviving commitments or pause safely.
- Keep synthetic clocks and seeded assignments inside isolated tests. Never record raw private responses or credentials. Keep unavailable capabilities disabled at the API and UI.
