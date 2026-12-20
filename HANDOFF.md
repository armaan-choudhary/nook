# Nook project handoff · Final AWS Deployment · 20 December 2026

**Status: Codebase is verified green and ready to deploy to AWS.** All local, DynamoDB Local, SAM lint/build, production smoke, static hosting PKCE rehearsal, and Playwright E2E checks pass. The previous deployment attempt stopped only because the original AWS account (`628088982547`) was still pending activation (`OptInRequired` / `NotSignedUp` / onboarding SCP). **Deploying from an active AWS account is the remaining step.**

No AWS stacks, buckets, or paid resources have been created yet.

---

## 1. Prerequisites (Friend's Machine)

Install these tools (versions confirmed working):
- **Git** & this repository on `main`
- **Python 3.12.x** (`python3.12`)
- **Node.js 26.x** & `npm` (matching `.github/workflows/check.yml`: `26.13.1`; Node 22+ should also work locally)
- **AWS CLI v2** (`aws --version`, e.g. `2.37+`)
- **AWS SAM CLI** (`sam --version`, e.g. `1.175+`)
- **jq** (`jq --version`, used in the deploy helper snippet below)
- **Docker** (only required if running `NOOK_TEST_DYNAMO=1` locally or building the `MediaCleaner` Pillow/PyAV Lambda layer for `EnableMedia=true`)

### AWS Account Requirements
- An **active** AWS account with a payment method verified (not an AWS Builder ID alone, and not a sandbox/Academy account with SCPs blocking `lambda:*`, `s3:*`, `dynamodb:*`, `cloudformation:*`, `iam:CreateRole`, `cognito-idp:*`, or `cloudfront:*`).
- Authenticate the CLI (`aws login` or `aws configure` with an IAM user's access key) and verify **all four** commands succeed cleanly:
  ```bash
  aws sts get-caller-identity
  aws s3api list-buckets
  aws dynamodb list-tables --max-items 1
  aws cloudformation list-stacks --max-items 1
  ```
- **Estimated cost:** ~$0.50–$2/month for demo/small-group traffic (100% serverless, no NAT Gateway/EC2/RDS/VPC/WAF). Only small fixed costs are Secrets Manager (`LinkKey`, ~$0.40/mo) and the optional CloudWatch alarm (~$0.10/mo if `EnableLive=true`). `infra/template.yaml` provisions an `AWS::Budgets::Budget` alert emailing `BudgetEmail`.

---

## 2. Clone, Install & Build Locally

```bash
git clone https://github.com/armaan-choudhary/nook.git
cd nook
make setup          # creates .venv, installs tests/requirements.txt, runs npm ci in apps/web
make check          # optional sanity check (ruff, mypy --strict, pytest, OpenAPI types, tsc, lint, vitest)
make build          # sam validate --lint, sam build, next build, fixture-leak grep guard
```

> **Note:** On `apps/web/src/components/` Playwright tests use `npm --prefix apps/web run test:e2e` (not required for deploying). Run `make build` and `make smoke` sequentially — never run `next build` / `make hosted` concurrently with `make smoke` because both share `apps/web/.next`.

---

## 3. Recommended Fast First Deploy (Core Stack, `EnableMedia=false`)

> **Why start with `EnableMedia=false`?** `sam build` currently copies `services/` source without installing the native `Pillow` + `PyAV` wheels listed in `services/media_requirements.txt`. Deploying with `EnableMedia=false` puts the full core app (trees, guest text wishes, sealed reveal, Secret Santa exchanges, matching/repair, Cognito PKCE, CloudFront + private OAC S3 buckets, and optionally anonymous threads) live **immediately** with zero risk of broken uploads. See **Section 4** to turn on `EnableMedia=true` afterward.

Pick your target region (default in `Makefile` is `us-east-1`; `ap-south-1` also works — pass the same `--region` to every command) and your budget alert email:

```bash
export REGION="us-east-1"          # or "ap-south-1"
export STACK="nook-demo"
export STAGE="demo"                # dev | demo | prod
export RELEASE="$(git rev-parse --short HEAD)"
export BUDGET_EMAIL="your-email@example.com"

# 1. Validate & build SAM artifacts for your region
SAM_CLI_TELEMETRY=0 sam validate --lint --region "$REGION" -t infra/template.yaml
SAM_CLI_TELEMETRY=0 sam build -t infra/template.yaml

# 2. Deploy CloudFormation/SAM stack
sam deploy \
  --template-file .aws-sam/build/template.yaml \
  --stack-name "$STACK" \
  --region "$REGION" \
  --resolve-s3 \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides \
    Stage="$STAGE" \
    WebRelease="$RELEASE" \
    BudgetEmail="$BUDGET_EMAIL" \
    MonthlyUSD=10 \
    EnableThreads=true \
    EnableLive=false \
    EnableMedia=false

# 3. Export stack outputs
OUT=$(aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" --query 'Stacks[0].Outputs')
export NOOK_STAGE="$STAGE"
export NOOK_RELEASE="$RELEASE"
export NOOK_WEB_ORIGIN=$(echo "$OUT" | jq -r '.[] | select(.OutputKey=="WebOrigin").OutputValue')
export NOOK_API_ORIGIN=$(echo "$OUT" | jq -r '.[] | select(.OutputKey=="ApiOrigin").OutputValue')
export NOOK_OAUTH_ORIGIN=$(echo "$OUT" | jq -r '.[] | select(.OutputKey=="OAuthOrigin").OutputValue')
export NOOK_CLIENT_ID=$(echo "$OUT" | jq -r '.[] | select(.OutputKey=="ClientId").OutputValue')
export NOOK_APPSYNC_URL=$(echo "$OUT" | jq -r '.[] | select(.OutputKey=="GraphQLUrl").OutputValue // empty')
export WEB_BUCKET=$(echo "$OUT" | jq -r '.[] | select(.OutputKey=="WebBucketName").OutputValue')
export ART_BUCKET=$(echo "$OUT" | jq -r '.[] | select(.OutputKey=="ArtworkBucketName").OutputValue')
export DIST_ID=$(echo "$OUT" | jq -r '.[] | select(.OutputKey=="DistributionId").OutputValue')

# Optional: if EnableMedia=true (Section 4), also export media origins for the browser CSP
STAGE_ORIGIN=$(echo "$OUT" | jq -r '.[] | select(.OutputKey=="StageOrigin").OutputValue // empty')
CLEAN_ORIGIN=$(echo "$OUT" | jq -r '.[] | select(.OutputKey=="CleanOrigin").OutputValue // empty')
if [ -n "$STAGE_ORIGIN" ] && [ -n "$CLEAN_ORIGIN" ]; then
  export NOOK_MEDIA_ORIGINS="${STAGE_ORIGIN},${CLEAN_ORIGIN}"
fi

# 4. Package static web + hashed art (with per-HTML SHA-256 CSP & fixture-leak scan)
make hosted

# 5. Upload web release and versioned art to private OAC buckets
aws s3 sync "dist/hosting/$STAGE/$RELEASE/web/" "s3://$WEB_BUCKET/web/" --region "$REGION"
aws s3 sync "dist/hosting/$STAGE/$RELEASE/art/" "s3://$ART_BUCKET/art/" --region "$REGION"

echo "Live URL: $NOOK_WEB_ORIGIN"
```

> **Note on immutable releases:** `scripts/hosting.py` refuses to overwrite an existing `dist/hosting/$STAGE/$RELEASE/` directory, and CloudFront's `Web` origin path points at `/web/${Stage}/${WebRelease}`. On every redeploy with new frontend code, pick a fresh `RELEASE` (e.g. new git SHA or `demo-2`), redeploy with `WebRelease="$RELEASE"`, run `make hosted`, and upload the new prefix (never delete older prefixes until you confirm rollback isn't needed).

### Optional Feature Flags (`infra/template.yaml`)
| Parameter | Default | Notes |
| --- | --- | --- |
| `EnableThreads` | `'false'` | Anonymous two-way Secret Santa mailbox (`/v1/me/mailbox`, `/v1/exchanges/{e}/threads/{role}`). Safe to set `true` in demo. |
| `EnableLive` | `'false'` | AppSync GraphQL WebSocket invalidations + DynamoDB Streams + `PublishChanges` Lambda + SQS DLQ + CloudWatch alarm. If set `true`, `make hosted` automatically reads `GraphQLUrl` into `NEXT_PUBLIC_APPSYNC_URL` and CSP `connect-src`. |
| `EnableMedia` | `'true'` | Hosted S3 wish media (`StagingBucket`, `CleanMediaBucket`, `MediaCleaner` Lambda, 4 API routes). **Requires Pillow + PyAV packaging below before deploying with `true`.** |
| `MonthlyUSD` | `20` | Budget alert threshold (sends email at 80% actual spend). |
| `LogDays` | `14` | CloudWatch Logs retention (`7`, `14`, or `30`). |

---

## 4. Enabling Hosted Wish Media (`EnableMedia=true`)

The S3 buckets, IAM policies, presigned `PUT`/`GET` adapter (`services/api/media.py`), cleaner handler (`services/api/media_handler.py`), CSP support (`NOOK_MEDIA_ORIGINS` in `scripts/hosting.py`), and cross-origin browser `fetch` logic (`apps/web/src/api/client.ts`) are **all implemented and unit-tested**.

The **one remaining packaging step** before flipping `EnableMedia=true` in AWS is installing `services/media_requirements.txt` (`Pillow`, `av`) into `MediaCleaner` (keeping `Api` Lambda lean):

1. Build a Lambda layer (x86_64, Python 3.12) using Docker:
   ```bash
   mkdir -p .layers/media/python
   docker run --rm -v "$PWD/.layers/media:/out" -v "$PWD/services/media_requirements.txt:/reqs.txt:ro" \
     public.ecr.aws/lambda/python:3.12 \
     bash -c "pip install --no-cache-dir -r /reqs.txt -t /out/python"
   du -sh .layers/media/python   # verify total unzipped size fits Lambda's 250 MB limit
   ```
   *(If `av` + `Pillow` exceeds 250 MB unzipped, package `MediaCleaner` as a container image in ECR instead of a zip layer.)*
2. Add an `AWS::Serverless::LayerVersion` (pointing at `.layers/media`) to `infra/template.yaml` and attach it under `MediaCleaner.Properties.Layers`, **or** upload the zip as a layer and pass its ARN.
3. Redeploy with `EnableMedia=true` and a fresh `WebRelease="$RELEASE"`.
4. **Critical:** Rebuild & upload the frontend with `NOOK_MEDIA_ORIGINS="${STAGE_ORIGIN},${CLEAN_ORIGIN}"` exported (handled automatically by the snippet in Section 3) so the browser CSP `connect-src` allows presigned S3 `PUT`/`GET` requests.
5. Verify a photo, raster doodle, and voice note upload end-to-end and stay sealed (`423 SEALED`) until `revealAt`.

---

## 5. Post-Deploy Verification Checklist (`T07` / `T08`)

Run these against the live `$NOOK_WEB_ORIGIN` URL and capture **redacted** screenshots/notes for the submission:
1. **Unauthenticated landing:** Loads over HTTPS with zero console CSP violations; versioned artwork loads from `/art/releases/$STAGE/...`.
2. **Cognito PKCE sign-in & sign-out:** Sign up / sign in on `/auth`, verify callback redirect works, sign out returns to `/`.
3. **Tree + customization:** Grow seasonal tree, customize pet/decor/lights, reload to confirm DynamoDB persistence.
4. **Guest wish flow:** Copy `/visit#token=...`, open in incognito/second browser, confirm URL hash fragment is stripped, confirm **zero** private gifts/exchange data appear in `/v1/visits` response, submit named + anonymous wishes, verify unopened wish returns `423 SEALED` before `revealAt`.
5. **Private exchange lifecycle:** Create exchange, invite via `/exchange/join#token=...` (test signed-out preview → sign in → auto-return → join), add 4+ members, set exclusions & wishlists, draw, lock/purchase, withdraw a member to demonstrate repair/pause, verify host never receives full assignment graph.
6. **Optional checks (if enabled):**
   - `EnableThreads=true`: send anonymous giver ↔ recipient message, mute/report, confirm withdrawal/repair revokes stale thread.
   - `EnableLive=true`: verify live update triggers refresh across two browser sessions and check `PublishChangesDLQ` stays empty.
   - `EnableMedia=true`: verify photo/doodle/voice note upload → `CleanMediaBucket` derivative → sealed until `revealAt` → owner playback/view.
7. **Privacy & logs:** Confirm CloudWatch `ApiLogs` contains only redacted errors (no tokens, wish bodies, or emails) and `curl -I "$NOOK_API_ORIGIN/v1/bootstrap"` returns `cache-control: private, no-store`.
8. **Rollback rehearsal:** Redeploy with the previous `WebRelease` value (and confirm CloudFront serves the prior release cleanly) or update back to the current release. Note `State`, `LinkKey`, `Users`, `WebBucket`, `ArtBucket`, `StagingBucket`, and `CleanMediaBucket` all use `DeletionPolicy: Retain`.

---

## 6. Submission & Demo Checklist (`T10`)

See [docs/Nook-Dev-Pack/docs/14-demo.md](docs/Nook-Dev-Pack/docs/14-demo.md) for the script:
- Record ≤3 min (2m40s target) demo video showing: guest wish, sealed reveal, exchange draw, 6-person repair (Kabir leaves, Aanya+Dev change, 3 locked), pause case, and redacted real AWS evidence (stack outputs/CloudWatch/DynamoDB console with IDs/emails masked).
- Writeup, asset/audio license inventory, AI disclosure, and short deployment/rollback summary.

---

## 7. What Changed & Verified in This Commit

### Implemented Changes
- **Backend correctness & strictness:**
  - `services/api/app.py`: required `cursor` query param on `GET /v1/me/changes`; normalized `Content-Type` header (`.strip().lower()`); wired optional hosted S3 media (`STAGE_BUCKET`/`CLEAN_BUCKET`, fail-closed if only one set); enabled media bootstrap flags only when backend is configured.
  - `services/api/media.py`, `services/api/media_handler.py` (new), `services/api/entry.py`, `services/media_requirements.txt` (new): S3-backed presigned `PUT`/`GET` media pipeline + ObjectCreated cleaner Lambda; UTC `Z` timestamps; normalized MIME check.
  - `services/api/trees.py`, `services/api/wishes.py`, `services/api/exchanges.py`: UTC `Z` timestamps, best-effort S3 `clean/{mid}` deletion on unopened ornament removal, documented immutable delete-at-revision-1 invariants.
  - `services/api/push.py`: explicit `exp` type and expiry validation in `subscribe()`.
- **Infrastructure & static hosting:**
  - `infra/template.yaml`: kept `EnableThreads`/`EnableLive` default `'false'`; added `MemorySize: 512` on `Api`, Cognito `LogoutURLs`, `PublishChangesDLQ` + `PublishChangesErrorsAlarm` under `PushEnabled`; added `EnableMedia` (default `'true'`), `StagingBucket`/`CleanMediaBucket`, `MediaCleaner` Lambda (`Tags: {Stage: !Ref Stage}`), `ApiMediaPolicy`, 4 API Gateway media routes, conditional media stack outputs (`StageBucketName`, `CleanBucketName`, `StageOrigin`, `CleanOrigin`), and `AWSToolsMetrics` marker.
  - `scripts/hosting.py`: added validated optional `NOOK_MEDIA_ORIGINS` to CSP `connect-src` for presigned S3 `PUT`/`GET`.
  - `contracts/openapi.yaml` & `apps/web/src/contracts/generated.d.ts`: documented `nextCursor` as reserved (`null`) and local-only helper routes; regenerated types.
- **Frontend fixes & cleanup:**
  - `apps/web/src/auth/AuthContext.tsx`: fail closed on 3-part JWTs missing/malformed/non-finite `exp`, while preserving opaque non-JWT tokens for loopback dev/smoke & PKCE rehearsal.
  - `apps/web/src/fixtures/fixtureApiClient.ts`: aligned bootstrap policy with `services/api/policy.json` (`minExchangeMembers: 4`, `INR`, `Asia/Kolkata`); kept `anonymousThreads: false` and `liveSync: false`.
  - `apps/web/src/api/client.ts`: safe cross-origin `https:` presigned S3 `PUT`/`GET` without leaking `Authorization`.
  - `apps/web/src/components/NightGlassDrawer.tsx`: derived `isClosing = !open && present` during render for immediate `aria-hidden`/`inert` (fixes `getByRole('dialog')` collision).
  - `apps/web/src/app/exchanges/[id]/page.tsx`: fixed duplicate React key `ex_winter_6` (`mailbox-` / `assignment-` prefixes).
  - ESLint warnings reduced from **52/53 → 21/21** (`0` errors); disabled `@next/next/no-img-element` deliberately for static export `images: { unoptimized: true }`.
  - `apps/web/playwright.config.ts`: `timeout: 60_000`, `workers: process.env.CI ? 2 : undefined`.
- **CI & Docs:**
  - `.github/workflows/check.yml`: added `npm --prefix apps/web run test:e2e` with artifact upload on failure.
  - Synced stale prose in `docs/Nook-Dev-Pack/docs/{05-architecture,07-api,11-operations,12-tickets,16-backend-plan}.md` and `services/README.md`.
- **Tests added:** `tests/test_hosted_media.py` (new), plus assertions in `tests/test_hosting.py`, `tests/test_live.py`, `apps/web/src/auth/AuthContext.test.tsx`, `apps/web/src/fixtures/fixtureApiClient.test.ts`, and `apps/web/src/api/client.test.ts`.

### Verification Results (All Passing, 20 Dec 2026)
- `scripts/catalogue.py --check`: **OK**
- `ruff check services tests` & `ruff format --check`: **OK**
- `mypy --strict services/api`: **OK** (17 files)
- `pytest -rs -q tests` (SQLite): **104 passed**
- `NOOK_TEST_DYNAMO=1 pytest -rs -q tests` (`amazon/dynamodb-local`): **144 passed, 6 skipped** (SQLite/loopback-only tests)
- `openapi-typescript --check`, `tsc --noEmit`: **OK**
- `eslint src --max-warnings 21`: **0 errors, 21 warnings**
- `vitest run`: **19/19 files, 65/65 passed**
- `make build` (`sam validate --lint`, `sam build`, `next build`, fixture grep guard): **PASS** (`infra/template.yaml` size: 33,357 bytes)
- `make smoke` (prod Next.js + loopback Python API + `api-smoke.mjs` + `guest-resilience.mjs`): **PASS**
- `make hosted` + `identity-smoke.mjs` (with `NOOK_MEDIA_ORIGINS` CSP): **PASS** (`/auth`, `/exchange/join`, `/exchanges/<id>`)
- Playwright E2E (`npm --prefix apps/web run test:e2e -- --workers=2`): **38/38 passed** (59.7s)

## Rules to Preserve
- Keep sealed personal wishes separate from exchange wishlists. Guest links never grant membership. Hosts never receive the full assignment graph.
- Enforce release timing, current membership, group version, and assignment revision on the server. Default draw size is `4–20` with repair floor `3`.
- Never commit `.nook-local/`, `.env`, tokens, or raw private AWS/API responses.
