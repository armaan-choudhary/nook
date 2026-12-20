# Nook AWS handoff · 20 December 2026

**Live in Mumbai.** [Open the demo](https://d23o84gmayjtgb.cloudfront.net/) · [Successful GitHub Actions deployment #1](https://github.com/armaan-choudhary/nook/actions/runs/50601390779). CloudFormation reports `UPDATE_COMPLETE`. Hosted media and anonymous threads are enabled. AppSync and live updates are disabled.

**Next check:** verify owner playback after the December 25 reveal. The three uploads passed processing and remain sealed. See §5 for the scheduled check and fallback. A rollback rehearsal and submission evidence are still open.

**Deploy through GitHub Actions.** The [workflow](.github/workflows/deploy.yml) applies the [tracked patch](docs/patches/media-deploy.patch) to an isolated build copy. The base template alone cannot reproduce this stack. See the [coworker guide](docs/COWORKER-HANDOFF.md) for setup, inventory, troubleshooting and cleanup.

## 1. Current AWS deployment and prerequisites

| Setting | Verified value |
|---|---|
| Account / region | `670523234718` / `ap-south-1` (Mumbai) |
| Stack / stage | `nook-demo` / `demo` |
| Deployed commit / WebRelease | `490a596` / `ci-490a596-1` |
| Previous media release / original core release | `3cb6075-media1` / `3cb6075` |
| WebOrigin | https://d23o84gmayjtgb.cloudfront.net |
| ApiOrigin | https://9hjmck4ice.execute-api.ap-south-1.amazonaws.com |
| OAuthOrigin | https://nook-670523234718-ap-south-1-demo.auth.ap-south-1.amazoncognito.com |
| DistributionId | `E28L1ZKF4R68BL` |
| WebBucketName / WebPrefix | `nook-demo-webbucket-qxox48mkrxpy` / `web/demo/ci-490a596-1/` |
| ArtworkBucketName / ArtPrefix | `nook-demo-artbucket-a1lcqphgseya` / `art/releases/demo/` |
| StageBucketName | `nook-stage-670523234718-ap-south-1-demo` |
| CleanBucketName | `nook-clean-670523234718-ap-south-1-demo` |
| Features | `EnableThreads=true`, `EnableLive=false`, `EnableMedia=true` |
| Budget and logs | `MonthlyUSD=10`, alert at 80% of tracked actual spend, `LogDays=14` for API logs |

The budget sends an alert and does not cap spending. The owner reports a Free Plan credit end date of December 30, 2026. Confirm the current balance and expiry in AWS Billing before that date. Keep the reusable SAM deployment stack `aws-sam-cli-managed-default` separate from `nook-demo`.

The manual deployment machine used Git, Bash, Make, patch, Python 3.12.16, Node 22.23.1, npm 10.9.8, AWS CLI 2.44.5, SAM CLI 1.175.0, jq 1.8.1 and Docker 29.9.3. Use an approved AWS profile. The deployer used here was IAM user `nook-deploy`.

Run in one Bash session. Check the account and identity before making changes. Stop on failed authentication, `OptInRequired`, `NotSignedUp`, `SubscriptionRequiredException`, IAM denial or an organization policy denial. The list commands only print counts.

```bash
export REGION=ap-south-1 AWS_DEFAULT_REGION=ap-south-1 AWS_REGION=ap-south-1
export STACK=nook-demo STAGE=demo AWS_PAGER="" SAM_CLI_TELEMETRY=0
set +x
set +H
set -o pipefail
aws sts get-caller-identity --query '[Account,Arn]' --output table
aws s3api list-buckets --query 'length(Buckets)' --output json
aws dynamodb list-tables --max-items 1 --region ap-south-1 --query 'length(TableNames)' --output json
aws cloudformation list-stacks --max-items 1 --region ap-south-1 --query 'length(StackSummaries)' --output json
aws lambda get-account-settings --query 'AccountLimit.[ConcurrentExecutions,UnreservedConcurrentExecutions]' --output json
```

Read the current outputs without printing the client ID or stack parameters.

```bash
aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" \
  --query "Stacks[0].Outputs[?OutputKey!='ClientId'].[OutputKey,OutputValue]" --output table
```

## 2. Set up a clean checkout for manual deployment

GitHub Actions handles its own setup. To reproduce the deployed source locally, start in the parent of a fresh workspace. The pinned commit below includes the workflow and patch. For a new change, branch from the latest `main` instead.

```bash
git clone https://github.com/armaan-choudhary/nook.git
cd nook
git checkout 490a596
git rev-parse --short HEAD
git status --short
make setup VENV=.nook-local/venv312
.nook-local/venv312/bin/python --version
```

The separate Python environment preserves the original `.venv`. Setup also runs `npm ci` in `apps/web`. Optional checks include `make check VENV=.nook-local/venv312` and `npm --prefix apps/web run test:e2e`. Run builds and smoke tests sequentially because they share `apps/web/.next`. The Makefile's baseline infrastructure target uses `us-east-1`. Use the explicit Mumbai commands below for deployment.

Copy the tracked patch to the ignored build directory and verify its checksum. When intentionally updating the patch, review the diff and update the pinned checksum in both handoffs and the workflow together.

```bash
mkdir -p .nook-local
cp docs/patches/media-deploy.patch .nook-local/media-deploy.patch
python3.12 - <<'PY'
from pathlib import Path
import hashlib
p = Path(".nook-local/media-deploy.patch")
if hashlib.sha256(p.read_bytes()).hexdigest() != "c5db64b21f04ff864352ae983e3c79776ee764f78b069340736f62d329c18e80":
    raise SystemExit("Stop and verify the patch with the owner")
print("Patch matches the handoff")
PY
```

## 3. Update the existing stack

### Normal route via GitHub Actions

1. Open a PR and review **Nook checks** before merging. A push to `main` touching `apps/**`, `services/**`, `infra/**`, `scripts/**`, `contracts/**`, `Makefile`, `docs/patches/**` or `.github/workflows/deploy.yml` starts **Deploy Nook demo**. PRs and handoff-only changes do not deploy. The deployment workflow runs independently of the checks workflow.
2. To deploy the current main revision on demand, use **Actions → Deploy Nook demo → Run workflow → main** or `gh workflow run deploy.yml --ref main`. Watch the corresponding run in [Actions](https://github.com/armaan-choudhary/nook/actions/workflows/deploy.yml). Use `gh run list --workflow deploy.yml --limit 5` to find the run ID and `gh run watch RUN_ID --exit-status` with that ID.
3. The runner builds the patched SAM app and native layer, then [publishes](scripts/deploy-demo.sh) artwork and the new web prefix before changing CloudFront. Labels use `ci-<7-character SHA>-<run number>`. The job reads the stack outputs again and [checks the public release](scripts/verify-deployment.py). The summary records the previous prefix. A failed live check does not automatically roll back the stack.
4. If a run already uploaded files, start a **new dispatch**. Rerunning the same run reuses its number and the prefix guard rejects overwrites. Deployments are serialized in `deploy-demo-main`. Do not run the manual path concurrently.

**Access boundary.** GitHub OIDC obtains temporary AWS credentials for `arn:aws:iam::670523234718:role/nook-github-deploy`. Trust requires audience `sts.amazonaws.com` and the exact immutable subject `repo:armaan-choudhary@67652100/nook@1501662793:ref:refs/heads/main`. The role has **AdministratorAccess**. Main was unprotected at verification time. Require branch protection and review of deployable code and workflows. The budget recipient comes from SSM SecureString `/nook/demo/budget-email`. No static AWS keys are stored in GitHub.

### Manual fallback

1. **Prepare the media build in §4 first.** Return here with `MODE=media`, `MEDIA=true` and the patched SAM build. Keep the same shell open. Review the proposed release against CloudFormation Outputs.
2. **Website change with the existing origins:** follow §3.1 to upload a new release before switching CloudFront. This avoids pointing the distribution at an empty folder. **Backend-only update:** skip §3.1 and set `export RELEASE=ci-490a596-1` only if that is still the current release and the browser configuration is unchanged.
3. Deploy the prepared build in §3.2. If creating a stack from scratch or adding media to a core-only stack, the new origins do not exist in advance. In that case deploy the new release label first, then immediately load the new outputs, package and sync in §3.1 using that same label. Allow for a short interruption.

### 3.1. Package and publish a new web release

Choose a fresh label once. Keep all published prefixes, including `3cb6075`, `3cb6075-media1` and `ci-490a596-1`. The core package lacks the media CSP.

```bash
export RELEASE="$(git rev-parse --short HEAD)-$MODE-$(date -u +%Y%m%d%H%M%S)"
printf 'Proposed release %s\n' "$RELEASE"
```

Load the stack outputs in memory. Both regional S3 origins must be in `NOOK_MEDIA_ORIGINS` before `make hosted` writes the HTML Content Security Policy. Do not use `.nook-local/host-core.sh` as-is. It hardcodes the old release and clears the media origins. The local media helper is also pinned to a specific release.

```bash
load_nook_outputs() {
  local out
  out=$(aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" \
    --query 'Stacks[0].Outputs' --output json) || return 1
  nook_value() { jq -er --arg k "$1" '.[] | select(.OutputKey==$k) | .OutputValue' <<< "$out"; }
  NOOK_STAGE="$STAGE"
  NOOK_RELEASE="${RELEASE:?}"
  NOOK_WEB_ORIGIN=$(nook_value WebOrigin) || return 1
  NOOK_API_ORIGIN=$(nook_value ApiOrigin) || return 1
  NOOK_OAUTH_ORIGIN=$(nook_value OAuthOrigin) || return 1
  NOOK_CLIENT_ID=$(nook_value ClientId) || return 1
  WEB_BUCKET=$(nook_value WebBucketName) || return 1
  ART_BUCKET=$(nook_value ArtworkBucketName) || return 1
  DIST_ID=$(nook_value DistributionId) || return 1
  unset NOOK_APPSYNC_URL NOOK_MEDIA_ORIGINS
  if [ "$MEDIA" = true ]; then
    StageOrigin=$(nook_value StageOrigin) || return 1
    CleanOrigin=$(nook_value CleanOrigin) || return 1
    export NOOK_MEDIA_ORIGINS="${StageOrigin},${CleanOrigin}"
  fi
  export NOOK_STAGE NOOK_RELEASE NOOK_WEB_ORIGIN NOOK_API_ORIGIN NOOK_OAUTH_ORIGIN
  export NOOK_CLIENT_ID WEB_BUCKET ART_BUCKET DIST_ID
  printf 'Target %s for %s\n' "$NOOK_WEB_ORIGIN" "$NOOK_RELEASE"
}
load_nook_outputs
```

Stop on a missing output or unexpected target. The package already includes the stage and release folders. Sync to `art/` and `web/` without `--delete`. The favicon step reproduces the deployed fix for the browser's missing icon request.

```bash
(
  set -e
  load_nook_outputs
  target="web/$NOOK_STAGE/$NOOK_RELEASE/"
  test "$(aws s3api list-objects-v2 --bucket "$WEB_BUCKET" --prefix "$target" \
    --no-paginate --max-keys 1 --query KeyCount --output text)" = 0
  make hosted VENV=.nook-local/venv312
  base="dist/hosting/$NOOK_STAGE/$NOOK_RELEASE"
  test -f "$base/${target}index.html"
  python3.12 - "$base/${target}favicon.ico" <<'PYICON'
import struct, sys
from pathlib import Path
png = Path("apps/web/public/art/nook-ui/runtime/icons/tree.png").read_bytes()
assert struct.unpack(">II", png[16:24]) == (32, 32)
with open(sys.argv[1], "xb") as f:
    f.write(struct.pack("<HHHBBBBHHII", 0, 1, 1, 32, 32, 0, 0, 1, 32, len(png), 22) + png)
PYICON
  aws s3 sync "$base/art/" "s3://$ART_BUCKET/art/" --region "$REGION" --only-show-errors
  aws s3 sync "$base/web/" "s3://$WEB_BUCKET/web/" --region "$REGION" --only-show-errors
)
```

If a transfer fails, retry just the sync commands using the same verified local package. If a rebuild is needed, choose a new release. `scripts/hosting.py` rejects overwriting an existing package. Review any generated changes to `apps/web/next-env.d.ts` before restoring them.

### 3.2. Review and apply the SAM change set

```bash
(
  set -e
  test "$(aws sts get-caller-identity --query Account --output text)" = 670523234718
  test "$REGION/$STACK/$STAGE" = ap-south-1/nook-demo/demo
  test "$MODE/$MEDIA" = media/true
  sam deploy --guided --confirm-changeset \
    --template-file ".nook-local/$MODE-build/template.yaml" \
    --stack-name "$STACK" --region "$REGION" --capabilities CAPABILITY_IAM \
    --parameter-overrides Stage="$STAGE" WebRelease="${RELEASE:?}" MonthlyUSD=10 \
    LogDays=14 EnableThreads=true EnableLive=false EnableMedia="$MEDIA"
)
```

Verify all prompted values, especially the release and media flag. Enter the approved budget recipient privately at the hidden `BudgetEmail` prompt. Decline saving arguments. Allow the expected IAM resources, keep rollback enabled and confirm only after reviewing the change set. Stop on unexpected replacements or deletions. Guided SAM handles its artifact bucket automatically. The prior non-guided retry used `--resolve-s3` and retained the existing budget recipient.

Wait for `UPDATE_COMPLETE`, then check `WebPrefix` against `web/demo/$RELEASE/` and run §5. On failure, inspect **CloudFormation → nook-demo → Events** and the failed change set reason. Diagnose the first failing resource before retrying.

## 4. Hosted media and deployment-only patch

The active Python 3.12 x86_64 layer is `MediaDependencies:2`, attached only to `MediaCleaner`. The first manual layer used Pillow 13.0.0 and PyAV 19.1.0 and measured about 127 MiB uncompressed. CI rebuilds from the unpinned requirements and checks the combined cleaner and layer size before deployment.

The patch covers three files and four deployment requirements.

- **Concurrency:** Mumbai reported 10 total and 10 unreserved. AWS rejected a reservation that would leave fewer than 10 unreserved in this account. The deployed template omits `ReservedConcurrentExecutions` on `Api` (10) and `MediaCleaner` (4). Both omissions were verified in Lambda. `PublishChanges` is disabled.
- **Layer and S3 trigger:** `infra/template.yaml` adds a conditional `AWS::Serverless::LayerVersion` and attaches it to the cleaner. The cleaner receives a deterministic staging bucket name to avoid a circular dependency between the S3 notification, Lambda permission and bucket.
- **Regional URLs:** `services/api/entry.py` uses regional S3 signing and virtual-host addressing so the URLs match the CSP. Review the Mumbai endpoint before changing regions.
- **Isolated worker:** `services/api/media_worker.py` adds `/opt/python` to the isolated decoder's import path so it can load native dependencies.

**Fresh workspace only.** The following creates an isolated deployment copy from committed `HEAD`. It excludes uncommitted edits. The patch's relative layer path depends on this layout. If the directory already exists, inspect it and use a fresh workspace for a new source revision. Never apply the patch twice. A future reviewed source change should incorporate these fixes and parameterize the region and reservations.

```bash
export MODE=media MEDIA=true
(
  set -e
  mkdir .nook-local/media-deploy
  git archive HEAD infra services | tar -x -C .nook-local/media-deploy
  cd .nook-local/media-deploy
  patch -p1 < ../media-deploy.patch
)
```

Build the layer in the Lambda image. The requirements are unpinned, so check installed versions. On an existing machine with a verified layer and the correct patched source, set `export MODE=media MEDIA=true` and proceed directly to validation. Do not overwrite the existing layer directory.

```bash
(
  set -e
  mkdir -p .nook-local/layers
  mkdir .nook-local/layers/media
  mkdir .nook-local/layers/media/python
  cp services/media_requirements.txt .nook-local/layers/media/requirements.txt
  docker run --rm --platform linux/amd64 --user "$(id -u):$(id -g)" \
    -v "$PWD/.nook-local/layers/media:/out:Z" --entrypoint /bin/bash \
    public.ecr.aws/lambda/python:3.12 -ec '
      python -m pip install --no-cache-dir --no-compile --only-binary=:all: -r /out/requirements.txt -t /out/python
      PYTHONPATH=/out/python python -B -c "import av,PIL.Image;print(av.__version__,PIL.__version__)"'
  du -sh .nook-local/layers/media
)
```

Validate and build the patched copy. Stop if the combined uncompressed size exceeds the conservative 250 MB check. Consider an ECR container image for the cleaner if it no longer fits.

```bash
(
  set -e
  T=".nook-local/${MODE:?}-deploy/infra/template.yaml"
  sam validate --lint --region ap-south-1 -t "$T"
  sam build -t "$T" -b ".nook-local/$MODE-build"
  if [ "$MODE" = media ]; then
    python3.12 - <<'PY'
from pathlib import Path
roots = [Path(".nook-local/layers/media"), Path(".nook-local/media-build/MediaCleaner")]
assert all(p.is_dir() for p in roots)
assert (roots[0]/"python/PIL").is_dir() and (roots[0]/"python/av").is_dir()
size = sum(f.stat().st_size for d in roots for f in d.rglob("*") if f.is_file())
print("Uncompressed bytes including cleaner", size)
if size > 250_000_000:
    raise SystemExit("Stop. Review container packaging before deploying.")
PY
  fi
)
```

Return to §3 for publishing and deployment.

## 5. Live verification and outstanding work (T07 / T08)

Run these read-only checks against the current release. Use **GET** for bootstrap. The live API returned 404 for HEAD (`curl -I`). Expect 200 for both requests and `cache-control: private, no-store` for bootstrap.

```bash
curl -fsS -o /dev/null -w '%{http_code}\n' https://d23o84gmayjtgb.cloudfront.net/
curl -fsS -D - -o /dev/null https://9hjmck4ice.execute-api.ap-south-1.amazonaws.com/v1/bootstrap \
  | grep -Ei '^(HTTP/|cache-control:)'
```

**Current release.** The automated check verified exact landing HTML, both CSP media origins, bootstrap caching and feature flags, one versioned artwork file and one JS/CSS asset against the package. The follow-up Chrome check found zero landing errors or CSP violations, 14 successful artwork requests and a working Cognito PKCE redirect. The account, exchange and upload tests below were performed during the earlier manual deployments. CI does not repeat those authenticated flows.

| Area | Evidence across December 20 deployments |
|---|---|
| HTTPS and CSP | Landing page returned 200 with zero browser errors. Both media origins were in `connect-src`. Versioned artwork loaded under `/art/releases/demo/`. Cognito's own hosted page had a separate cosmetic favicon error. |
| Authentication and state | Cognito PKCE sign-in, callback, sign-out, tree creation and customized tree persistence passed. |
| Guest privacy | The guest fragment was stripped, private exchange data was absent, and both named and anonymous wishes stayed sealed. |
| Exchange and threads | Signed-out preview, return after login, four members, exclusions, private wishlists, draw, host isolation, lock and purchase passed. Anonymous reply, mute and report passed. Withdrawal paused the exchange and revoked stale access. |
| Media | JPEG, raster PNG doodle and WebM voice note each returned 200 on upload. The cleaner approved all three. S3 metadata confirmed two encrypted WebP derivatives and one encrypted WAV. No current staging objects remained. |
| Release gate | The wish and all three attachment reads returned HTTP 423 `SEALED`. Real post-reveal playback is pending. |
| Logs | The cleaner recorded three invocation reports with no error or privacy matches in the inspected logs. The API group had zero events at the check. Review `nook-demo-ApiLogs-DLBngqj59VmU` and `/aws/lambda/nook-demo-MediaCleaner-Fk181YnBlu33` privately. |

### Pending playback check

1. The 2026 season closes for new wishes and reveals existing ones at **December 25, 2026, 00:00 IST** (December 24 at 18:30 UTC). Keep the server's timing controls intact.
2. A one-time local user timer, `nook-demo-media-reveal.timer`, was verified scheduled for **December 25 at 00:05 IST**. It runs on the original deployment machine. It needs the user session, network, AWS access, Chrome and the original workspace. A reboot or logout can clear this transient timer. The local helper now reads the active release from CloudFormation through `.nook-local/ci/verify-outputs.sh` and checks the expected account and origins. This timer runs independently of GitHub Actions.
3. The synthetic media owner is disabled pending the check. The helper re-enables it, signs in, decodes both images, plays the audio and removes the identity on success. It disables the identity again on failure. Four earlier core test identities were removed. Synthetic application records may remain.
4. On the original machine, check the timer and look for the completion marker after the scheduled time. Review the redacted result locally. Record playback as passed only after confirming all three checks.

```bash
systemctl --user list-timers nook-demo-media-reveal.timer --no-pager
grep -E 'live playback/decode passed|Test identity removed|Reveal check completed|Failed at' \
  .nook-local/reveal-result.txt
```

If the timer was missed, first verify the release, the test identity's status and that no check is running. After the reveal, run `bash .nook-local/reveal-check.sh` on the original machine. It overwrites the result file. Preserve prior diagnostic notes first. These local helpers and the synthetic identity reference are excluded from Git. Do not transfer the local directory.

### Rollback and cleanup

- **Rehearsal pending.** The previous media-compatible release is `3cb6075-media1`. Confirm it is still available and the origins are unchanged. After any active deployment finishes, use §3.2 with the known-good media build and that previous release label. Skip §3.1. Review the change set, check CloudFront and restore the intended release the same way. A website switch does not revert data or backend changes. For a code rollback, revert the change through a reviewed PR to main.
- The original failed stack and four unused retained resources were deleted. The old unused secret was scheduled for deletion with seven days of recovery. Do not confuse it with the active `LinkKey`.
- For any future teardown, `State`, `LinkKey`, `Users`, `WebBucket`, `ArtBucket` and `CleanMediaBucket` use `DeletionPolicy: Retain`. **StagingBucket has no retention policy** at this revision. Nonempty versioned buckets can block deletion. Obtain approval and verify backups before destructive cleanup.

---

## 6. Submission & Demo Checklist (`T10`)

See [docs/Nook-Dev-Pack/docs/14-demo.md](docs/Nook-Dev-Pack/docs/14-demo.md) for the script:
- Record ≤3 min (2m40s target) demo video showing: guest wish, sealed reveal, exchange draw, 6-person repair (Kabir leaves, Aanya+Dev change, 3 locked), pause case, and redacted real AWS evidence (stack outputs/CloudWatch/DynamoDB console with IDs/emails masked).
- Writeup, asset/audio license inventory, AI disclosure, and short deployment/rollback summary.

---

## 7. Base commit 3cb6075 and historical test results

These results were recorded for the base code before the AWS deployment. The deployment-only changes are listed in §4. The hosted media and media test files also passed a separate nine-test run during deployment.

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

### Local and CI checks recorded on December 20, 2026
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
