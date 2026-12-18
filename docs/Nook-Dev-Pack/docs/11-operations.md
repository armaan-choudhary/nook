# 11 · Local development, AWS and release

The commands and settings below are an implementation contract. This pack contains no runnable app. Establish the actual commands in T00, record them in the repo's runbook and verify from a clean checkout. Respect an existing toolchain if one is present.

## Local baseline

1. Inspect the repo, supported Node and Python runtimes, package manager, lockfiles and AWS tooling. Select compatible maintained releases and pin the tested versions. Keep a single lockfile per ecosystem. Confirm the chosen Lambda runtime is available in the target region.
2. Establish Next.js, TypeScript, plain CSS, an HTTP adapter and Python handler entry. Prefer pytest, Ruff, mypy or an equivalent, a small JS test runner and browser automation for critical flows. No infrastructure account should be needed to run the domain tests.
3. Provide a reproducible local server using the same use cases with a transactional adapter, then exercise DynamoDB Local or a disposable approved stage. Route local HTTP through a narrow adapter or SAM. Verify request and claim translation against actual API Gateway events.
4. Include a development-only identity provider with multiple test users and an injected clock. Gate it at composition time. Refuse startup with local identities, seed secrets or time controls in a hosted production stage. Never accept identity via an unchecked public request header.
5. Ship a sanitised environment example, setup prerequisites, a clean reset for disposable data, fixture generation and reproducible build steps. Local reset must refuse cloud destinations. Document how to run two isolated sessions.

| Suggested task | What it should do |
| --- | --- |
| `make setup` | Validate prerequisites and restore pinned dependencies |
| `make dev` | Start the local storage, API and web processes with clear URLs and clean shutdown |
| `make seed-demo` | Create only the isolated fictional scenario, fail closed on an unsafe stage |
| `make check` | Lint, type-check, verify schemas and run unit plus local contract tests |
| `make test-integration` | Exercise transactions, version races, permissions and storage against the selected isolated adapter |
| `make test-e2e` | Run browser flows in separate sessions |
| `make build` | Produce the web build, validate asset manifests and validate/build SAM resources |

The names are proposed conveniences. If a repo already has equivalents, document the mapping. Do not claim these tasks exist before implementing them.

## Settings inventory

| Location | Suggested settings | Rule |
| --- | --- | --- |
| Deployment | STAGE, AWS_REGION, WEB_ORIGIN, API_ORIGIN, AUTH_ISSUER, CLIENT_ID, ART_ORIGIN | Validate allowed origins and stage separation |
| Server only | TABLE_NAME, UPLOAD_BUCKET, CLEAN_BUCKET, LINK_KEY_REF, RECEIPT_KEY_REF, EVENT_PUBLISH_TARGET | Keep key material and roles out of web builds |
| Runtime public bootstrap | season, locale, supported zones, enabled capabilities, manifest revision and URL, refresh hints | Explicit allowlist, no private identities or secrets |
| Server-enforced policy | Message lengths, member bounds, quotas, allowed types, joining and reveal windows | Return only safe presentation limits to the client |
| Development only | Endpoint overrides, fixture mode, injected time and emulator roles | Never compiled into the shipped client |

Browser-exposed Next.js build variables can be frozen at build time. Prefer a public deployment descriptor on the app origin plus the API bootstrap for changing policy. Never attach a secret to a public environment variable. The server remains authoritative when cached bootstrap data is old.

### Example policy for local testing only

```json
{
  "season":{"id":"winter-demo","timeZone":"Asia/Kolkata","opensAt":"2026-12-16T18:30:00Z","revealAt":"2026-12-24T18:30:00Z","closeAt":"2026-12-24T18:30:00Z"},
  "exchange":{"minDraw":4,"minAfterLeave":3,"maxMembers":20,"currencies":["INR"]},
  "limits":{"wishChars":800,"displayNameChars":48,"maxWishes":100,"wishlistIdeas":5,"photoBytes":3145728},
  "capabilities":{"photos":false,"mailbox":false,"liveEvents":false,"anonymousWishes":true},
  "refreshSeconds":20
}
```

Validate positive bounds, time ordering, current manifest and supported currency metadata. Keep rate-limit thresholds, IP handling and token expiry on the server. On configuration failure show a safe temporary failure and a request identifier. Do not silently select an old season.

## AWS deployment sequence

1. Verify stage, authority, AWS account identity, region, credentials expiry, budget guardrails and data retention requirements. Inspect the SAM change set before executing. A docs request grants no deployment permission.
2. Set up distinct development and demonstration stages. Define DynamoDB, scoped Lambda roles, HTTP API routes, Cognito client and allowed callbacks. Restrict public routes to the intended bootstrap, preview, contribution and conditional upload actions. Configure exact CORS, route throttling and safe logging. If temporarily enabling local preview origins, scope them to that stage.
3. If using S3 and CloudFront, block public bucket access and restrict public distribution origin access to artwork. Set lifecycle cleanup for staging. Use scoped private access for approved media. Keep data and art paths disjoint.
4. Under authorisation run the repo's validated SAM deployment flow. Record sanitised outputs. Apply the web origin and identity redirect URLs, then configure Amplify Hosting for the chosen Next.js build. Verify direct invite navigation, HTTPS and fresh bootstrap resolution. Roll optional AppSync out only when tested.
5. Smoke-test in two sessions using fictional accounts. Verify Cognito access, a public contribution, owner denial before release, exclusion enforcement, a working repair and a stale lock rejection. Inspect payloads and capped aggregate logs. Confirm anonymous visitors cannot access private AWS resources.
6. Record an actual AWS operation for the demo. Show a redacted invocation or a version transition with aggregate counters. Never film credentials, full table items or signed links. A diagram alone is insufficient evidence.

## CI, observation and rollback

- On each change run web lint, type checks, contract compatibility and build, Python quality and domain suites, plus isolated storage tests. Run smoke E2E on critical flows. Prevent fixture code, secrets, unavailable art and development adapters in release bundles. Use least-privilege repo permissions. Keep deployment credentials off untrusted pull requests.
- Monitor API error rate and latency, throttles, Lambda errors, conditional conflict count, repeated paused exchanges, media failures and billing alarms. Use counts and anonymous request identifiers. Adjust polling and media features if resource use spikes. Budget alerts are advisory, not a spend ceiling.
- Version UI, API and asset manifest together. Deploy backwards-compatible readers before changing writers. Keep a last-known-good build and manifest. Disable a broken optional feature, roll back its code, verify current records and retest. Never roll back by restoring old assignments over new purchases.
- If a privacy breach is suspected, disable the affected route or sharing capability, preserve minimal protected evidence, revoke exposed grants, determine scope and follow the owner's incident process. Verify authorisation tests before reopening.
- After the event, review unused stages, storage, log retention and running costs. Obtain approval before deleting user data or infrastructure. Keep the demo usable for the agreed judging period.
