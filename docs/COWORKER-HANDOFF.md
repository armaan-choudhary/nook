# Nook AWS deployment and operations

**Verified on December 20, 2026 · Mumbai · `nook-demo`**

[Live site](https://d23o84gmayjtgb.cloudfront.net/) · [Auto-deploy](#auto-deploy) · [Command appendix](#commands) · [Troubleshooting](#trouble)

## 1. AWS overview

The demo is already running. AWS Serverless Application Model (SAM) is the command-line tool that builds and packages the code. CloudFormation reads the infrastructure file, shows you a proposed list of changes called a **change set**, and manages the AWS resources together as a **stack**. Lambda runs Python code when a request or upload arrives. Identity and Access Management (IAM) controls what you and those functions are allowed to do.

```text
Browser
  ├─ HTTPS → CloudFront (Delivery) → private S3 WebBucket and ArtBucket
  ├─ sign-in → Cognito (Users pool, Browser client, Login domain)
  ├─ HTTPS → API Gateway (Http) → Lambda (Api)
  │                                ├─ DynamoDB (State)
  │                                ├─ Secrets Manager (LinkKey)
  │                                └─ short-lived S3 upload and read permissions
  └─ optional media, enabled here
       ├─ upload → private StagingBucket → S3 event → MediaCleaner Lambda
       │                                             ├─ Pillow + PyAV layer
       │                                             ├─ State
       │                                             └─ private CleanMediaBucket
       └─ authorized download after release ← CleanMediaBucket

AWS Budgets → spending alert to the designated recipient
CloudWatch Logs ← Api and MediaCleaner
AppSync, PublishChanges and live updates are disabled.
```

**Choose one route.** The numbers below link to copy-paste blocks in §16. Read the matching section before running a block. Stop on any error.

1. **Normal update.** Follow [Auto-deploy to Mumbai](#auto-deploy). GitHub Actions builds, publishes and checks the site. This route requires no local AWS credentials or Docker setup.
2. **Inspect only.** Set up access in §§5–6, then use [05](#c05), [06](#c06) and [18](#c18). No deployment needed.
3. **Manual fallback for the current demo.** Follow §§5–7. Use the media path [11](#c11) → [12](#c12) → [13](#c13). For a new website build, use [14](#c14) → [16](#c16) → [17](#c17) **before** [15](#c15) so the files exist when CloudFront switches. Verify with [18](#c18). Skip the core-only installation.
4. **First installation in an empty environment only.** Follow §§5–8, then §10. Adding media later is a separate update in §9. Never run the core-only deployment against this media-enabled stack as a practice exercise. It would request removal of media resources.

## 2. Current live deployment

| Setting | Verified value |
|---|---|
| AWS account / region | `670523234718` / `ap-south-1` (Mumbai) |
| Stage / stack / status | `demo` / `nook-demo` / `UPDATE_COMPLETE` |
| Deployed commit / active WebRelease | `490a596` / `ci-490a596-1` |
| Last successful deployment | [Deploy Nook demo #1](https://github.com/armaan-choudhary/nook/actions/runs/50601390779) · previous media release `3cb6075-media1` |
| WebOrigin | https://d23o84gmayjtgb.cloudfront.net |
| ApiOrigin | https://9hjmck4ice.execute-api.ap-south-1.amazonaws.com |
| OAuthOrigin | https://nook-670523234718-ap-south-1-demo.auth.ap-south-1.amazoncognito.com |
| DistributionId | `E28L1ZKF4R68BL` |
| WebBucketName | `nook-demo-webbucket-qxox48mkrxpy` |
| ArtworkBucketName | `nook-demo-artbucket-a1lcqphgseya` |
| WebPrefix / ArtPrefix | `web/demo/ci-490a596-1/` / `art/releases/demo/` |
| StageBucketName | `nook-stage-670523234718-ap-south-1-demo` |
| CleanBucketName | `nook-clean-670523234718-ap-south-1-demo` |
| StageOrigin | `https://nook-stage-670523234718-ap-south-1-demo.s3.ap-south-1.amazonaws.com` |
| CleanOrigin | `https://nook-clean-670523234718-ap-south-1-demo.s3.ap-south-1.amazonaws.com` |
| Parameters | `EnableThreads=true`, `EnableLive=false`, `EnableMedia=true`, `MonthlyUSD=10`, `LogDays=14` |

In the AWS console, choose **Mumbai → CloudFormation → Stacks → nook-demo → Outputs**. The latest outputs take precedence over this snapshot. [Block 06](#c06) reads them with `aws cloudformation describe-stacks` and lists the resources. It omits the browser client identifier. [Block 16](#c16) loads that value directly into the build environment.

## 3. Resource inventory

The **logical ID** is the name used in the template. The **physical ID** is the name or identifier AWS assigned. Open **CloudFormation → nook-demo → Resources** to map one to the other. SAM generates some IDs. Recreating the stack can change them.

| Logical ID | AWS type | Physical name or ID | Purpose |
|---|---|---|---|
| Delivery | CloudFront distribution | `E28L1ZKF4R68BL` | Public HTTPS entry point |
| WebRoutes | CloudFront function | `nook-routes-ap-south-1-demo` | Maps browser paths to exported files |
| OriginAccess | CloudFront origin access control | `EDAS4I7ARFY26` | Lets CloudFront read private files |
| WebCache | CloudFront cache policy | `403ec456-5a8a-4dff-a4dd-8836713c66bb` | Controls web page caching |
| ArtCache | CloudFront cache policy | `49b71693-3ef0-4a82-b788-c27f48d06aea` | Caches versioned artwork |
| BrowserHeaders | CloudFront response headers policy | `cfbd1d69-c3da-4b95-a432-537c770967f5` | Adds browser security headers |
| WebBucket / WebPolicy | S3 bucket / bucket policy | `nook-demo-webbucket-qxox48mkrxpy` | Private web releases and read permissions |
| ArtBucket / ArtPolicy | S3 bucket / bucket policy | `nook-demo-artbucket-a1lcqphgseya` | Private artwork and read permissions |
| Http | API Gateway HTTP API | `9hjmck4ice` | Routes requests and checks authentication |
| HttpApiGatewayDefaultStage | API Gateway stage | `$default` | Serves the API without a /demo prefix |
| Api | Lambda function | `nook-demo-Api-X7Tb8EHXKtWy` | Runs the API |
| ApiLogs | CloudWatch log group | `nook-demo-ApiLogs-DLBngqj59VmU` | Custom API log destination |
| ApiRole | IAM role | `nook-demo-ApiRole-Py93tIpz37FW` | API permissions |
| ApiMediaPolicy | IAM policy | `nook--ApiMe-WnkQBfo2leId` | Grants scoped S3 operations |
| State | DynamoDB table | `nook-demo-State-1F5IYJZDB0MN2` | Persistent application records |
| Users | Cognito user pool | `ap-south-1_fwuwBpKug` | Sign-in directory |
| Browser | Cognito user pool client | Read privately from Outputs | Browser login configuration |
| Login | Cognito user pool domain | `nook-670523234718-ap-south-1-demo` | Hosted authentication endpoint |
| LinkKey | Secrets Manager secret | Withheld. Locate by logical ID | Signs private links. Never retrieve it for deployment |
| StagingBucket / StagingBucketPolicy | S3 bucket / bucket policy | `nook-stage-670523234718-ap-south-1-demo` | Receives unprocessed uploads |
| CleanMediaBucket / CleanMediaBucketPolicy | S3 bucket / bucket policy | `nook-clean-670523234718-ap-south-1-demo` | Stores approved derivatives |
| MediaCleaner | Lambda function | `nook-demo-MediaCleaner-Fk181YnBlu33` | Validates and converts uploaded files |
| MediaCleanerRole | IAM role | `nook-demo-MediaCleanerRole-LkrVpqFgp5kq` | Cleaner access to S3, logs and State |
| MediaDependencies12903161ac | Lambda layer version | `MediaDependencies:2` | Native libraries. Source ID is `MediaDependencies` |
| Api…Permission / MediaCleanerStagedObjectPermission | Lambda permissions | Generated per trigger. See [06](#c06) for each ID | Allow API Gateway and S3 to invoke the correct function |
| Budget | AWS Budgets budget | `Nook-ap-south-1-demo` | Stage-filtered alert at 80% of the monthly amount |

Outside the application stack, SAM manages its upload bucket in `aws-sam-cli-managed-default`. The cleaner writes to `/aws/lambda/nook-demo-MediaCleaner-Fk181YnBlu33`. The GitHub OIDC provider, deployment role and SSM budget parameter are also managed separately. Deleting the demo stack will leave them in place.

## 4. Account-specific workarounds

1. **Concurrency** means simultaneous function runs. This account reported 10 total and 10 unreserved in Mumbai. Lambda rejected the original API reservation because it required all 10 to stay available to the shared pool. This limit is specific to the account and region. The deployment omits the API reservation of 10 and the cleaner reservation of 4. The publisher's 3 do not apply while live updates are disabled.
2. **Dependency loop.** S3 needs permission to invoke the cleaner before it can install its notification. The cleaner previously needed the bucket to exist first. The patch gives the cleaner the same predictable staging name using account, region and stage, removing that loop.
3. **Regional signing.** A signed S3 URL must use a hostname the browser permits. The patch sets the API's S3 endpoint to Mumbai and uses bucket-specific regional hostnames for uploads and reads. Review this before changing regions.
4. **Decoder imports.** The decoder runs Python in isolated mode. The patch adds `/opt/python` to its import path so it can find the layer. It keeps isolation enabled.
5. **The patch is in the repository.** [docs/patches/media-deploy.patch](patches/media-deploy.patch) is the source for the ignored working copy at `.nook-local/media-deploy.patch`. It changes a copy of `infra/template.yaml`, `services/api/entry.py` and `services/api/media_worker.py`. [08](#c08) copies and verifies the repository patch and [11](#c11) applies it to an isolated directory. The relative layer path depends on that exact layout. Applying it directly at the repository root would point at the wrong directory.

For a permanent fix, propose a reviewed change that makes reservations optional, uses the deployment region for S3, packages the layer and includes the dependency and decoder fixes. Until then, always deploy the prepared copy.

## 5. What the owner must provide

- [ ] GitHub access to `armaan-choudhary/nook`. For routine releases, use a reviewed PR into `main` or permission to dispatch the workflow. To reproduce the verified release manually, use commit `490a596` or a clean archive at that commit.
- [ ] This guide and [the deployment patch](patches/media-deploy.patch) from the same repository revision. For ZIP delivery, include both under `docs/` with the patch in `docs/patches/`. No other private helper scripts are required. Never transfer the entire local directory.
- [ ] For local AWS commands only, authorized AWS access. The existing deployer is IAM user `nook-deploy` with `AdministratorAccess`. This grants broad account control. Prefer individual temporary role credentials. If the owner requires the existing IAM workflow, have the administrator issue a dedicated key for this operator through an approved secret manager. Never share an existing personal key or use root. Arrange revocation when the work ends.
- [ ] For manual SAM deployments only, the monitored budget recipient through a secure channel. Enter it only at the hidden SAM prompt. Confirm the intended AWS account, region and change window with the owner.
- [ ] Optional separate console read access for verification. A CLI access key alone does not sign you into the console.

## 6. Install tools and configure access for manual deployment

1. Run **one** installer block. [01](#c01) targets a fresh Fedora 44 x86_64 workstation. The AWS installers use administrator privileges. Verify downloaded installers against the vendor instructions in §17 before running them. [02](#c02) uses macOS with Homebrew. If needed, run `xcode-select --install` for Apple's command-line tools and install Homebrew from [brew.sh](https://brew.sh/). Wait for Docker Desktop to start. Repeat the Node PATH export in each new shell.
2. Use [03](#c03). The working machine used Python 3.12.16, Node 22.23.1, npm 10.9.8, jq 1.8.1, AWS CLI v2.44.5, SAM CLI 1.175.0 and Docker 29.9.3. Check that Docker shows a **Server** section. On Fedora, if socket access is denied, ask the administrator for Docker access or use `sudo docker` for Docker commands only. Do not run the AWS CLI as root.
3. For the IAM key workflow, the administrator opens **IAM → Users → nook-deploy → Security credentials → Access keys → Create access key → Command Line Interface**. The secret is shown once. Use [04](#c04) on a private terminal. The prompts ask for access key ID, secret access key, default region `ap-south-1`, then default output `json`. Enter values interactively. Keep screen sharing off. This updates the default CLI profile in your home directory. If you already have a profile, avoid overwriting it. Use `aws configure --profile nook-demo` and `export AWS_PROFILE=nook-demo` instead. For a temporary role, follow the administrator's sign-in procedure and skip key configuration.
4. Run [05](#c05) in every new Bash session. Expect account `670523234718` and the approved identity. The next commands show counts to avoid printing bucket names, private inventory or pagination tokens. Zero is fine if the command succeeds. The last command should show the current concurrency numbers. Stop on a wrong identity, any failed command, `OptInRequired`, `NotSignedUp`, `SubscriptionRequiredException` or an explicit service control policy (SCP) deny. An SCP is an organization-wide permission restriction. Ask the owner to resolve it. A successful list operation does not guarantee permission to deploy.
5. Run [06](#c06) for the existing stack. Confirm the names in §2. If it appears missing, check the account and region before considering a new installation.

## 7. Get the code and set up

1. Start in a parent folder and run [07](#c07). The checkout is pinned to a commit. `make setup VENV=.nook-local/venv312` creates a separate Python 3.12 environment and runs `npm ci` in `apps/web`, which refreshes `apps/web/node_modules`. Leave any unrelated `.venv` alone.
2. From now on, run commands from the repository root in **Bash**, keeping the same terminal open. If using a clean ZIP, extract it, enter the directory containing `Makefile` and `infra/`, verify the commit with the owner, and run only the two setup lines at the end of [07](#c07). In [10](#c10) or [11](#c11), replace the archive pipeline with `cp -R infra services .nook-local/core-deploy/` or `cp -R infra services .nook-local/media-deploy/` respectively. Use a clean source tree with no credentials, local databases or caches. Replace the Git substitution in [14](#c14) with the literal `490a596`.
3. The pinned commit includes the guide, workflow and patch. Run [08](#c08) to copy the tracked patch into `.nook-local/` and verify the checksum. Stop if the checksum differs. An intentional patch change needs a reviewed checksum update in both guides and the workflow.
4. Run [09](#c09) for a baseline check. It builds the original code in `.aws-sam/build/`. **Do not deploy that baseline here.** It still contains the reservations and lacks the layer. A successful build does not test AWS quotas. SAM may print “requirements.txt file not found” while copying services. The native media packages are installed separately in §9.

## 8. Build and deploy the core stack

**Only for an approved first installation where the stack is absent.** For the current live deployment, follow §9 instead. Both paths use the deployment command in [15](#c15).

1. Use [10](#c10) to make an isolated copy and remove the API reservation. It sets `MODE=core` and `MEDIA=false`. The cleaner is not created. Use [13](#c13) to lint and build this copy. Confirm `Build Succeeded`.
2. Run [14](#c14) once for a new release. Keep the proposed label. Run [15](#c15) in a private interactive terminal. On first creation the hosting outputs do not exist yet. When the stack reaches `CREATE_COMPLETE`, immediately publish with [16](#c16) and [17](#c17).
3. SAM shows defaults. Verify stack `nook-demo`, region `ap-south-1`, stage `demo`, the exact proposed release, 10 USD, 14 log days, threads enabled, live disabled and the intended media flag. At **Parameter BudgetEmail**, type the approved address in that terminal and press Enter. Input is hidden. The template uses `NoEcho`. Leave it out of command lines and saved configuration.
4. Answer **yes** to reviewing changes before deploy and allowing the expected IAM roles, **no** to disabling rollback and **no** to saving arguments. If SAM flags public routes, review them against `infra/template.yaml`. Guest and bootstrap routes are deliberately public. Stop if an owner-only route loses authorization. Review every deletion or replacement, especially storage, the user pool and the secret. Confirm execution only when the changes match the plan.
5. Wait for `CREATE_COMPLETE` or `UPDATE_COMPLETE`. If SAM reports no changes, verify the active release and parameters. On an error, follow §14.

| Deploy option | Meaning |
|---|---|
| `--guided`, `--confirm-changeset` | Ask questions, then show the proposed resource changes before applying them |
| `--template-file` | Use the built, patched template for the chosen mode |
| `--stack-name`, `--region` | Choose the stack and AWS region. A typo can target a different deployment |
| `--capabilities CAPABILITY_IAM` | Acknowledge that the template creates roles and permissions |
| `--parameter-overrides` | Pass stage, release, budget amount, log retention and feature switches. The recipient is entered interactively |
| `--resolve-s3` | For non-guided runs, SAM finds or creates its deployment bucket. Guided mode handles bucket selection automatically |

SAM uploads packaged code to the managed bucket before CloudFormation executes changes. Keep the reusable `aws-sam-cli-managed-default` stack and bucket. Neither is a website publishing destination.

## 9. Enable or maintain media

**Use this for the manual fallback.** The automated workflow builds the media layer for you.

1. Run [11](#c11) once on a clean copy. It sets `MODE=media` and `MEDIA=true`. The patch adds an `AWS::Serverless::LayerVersion` named `MediaDependencies`, with Python 3.12 and x86_64 compatibility. Only `MediaCleaner` references it via `Layers`. Both active function reservations are omitted.
2. Run [12](#c12). The Docker image is `public.ecr.aws/lambda/python:3.12`. The Bash entrypoint lets the container install packages instead of starting the Lambda handler. The `python/` directory must be at the layer root. On Apple silicon keep `--platform linux/amd64`. If Docker Desktop rejects the SELinux mount label, remove only `:Z` on macOS. Fedora uses that label for the dedicated build directory.
3. Run [13](#c13). The first manual layer used Pillow 13.0.0 and PyAV 19.1.0, about 127 MiB uncompressed. The requirements file is unpinned. Check versions and test any newer build. Lambda's 250 MB uncompressed limit includes the function and layers. The command uses a conservative byte check. If it fails, stop and plan a separate cleaner container image in Amazon Elastic Container Registry (ECR). Uploading a smaller ZIP does not change the unpacked limit.
4. **Updating this live media stack with unchanged origins:** use [14](#c14), then [16](#c16) and [17](#c17) to publish the new files first. Complete [15](#c15) with media enabled. Recheck [06](#c06) and confirm `WebPrefix` contains the proposed release. Do not run [17](#c17) twice.
5. **Adding media to a core-only stack:** the media origins do not exist yet. Use [14](#c14) then [15](#c15) with media enabled, followed immediately by [16](#c16) and [17](#c17). Plan a short maintenance window because CloudFront may switch before the files arrive. Verify with §12.

## 10. Frontend publishing and immutable releases

1. `WebRelease` tells CloudFront where to look. `NOOK_RELEASE` tells the packager where to write. Both must use the same `RELEASE`. The current folder is already published. Never reuse a published label such as `3cb6075`, `3cb6075-media1` or `ci-490a596-1` for a new build. [14](#c14) uses a UTC timestamp to generate a new label.
2. [16](#c16) reads only stack outputs. In media mode it sets `NOOK_MEDIA_ORIGINS="${StageOrigin},${CleanOrigin}"` before the build. The browser's Content Security Policy (CSP) lists allowed network destinations. The hosting script writes it into each HTML document. A missing origin blocks browser uploads or reads even if S3 permissions are correct.
3. **Do not run `.nook-local/host-core.sh` as-is.** It fixes the release at `3cb6075` and clears media origins. The original local media helper is also tied to a previous release. This guide needs neither.
4. [17](#c17) checks the target S3 prefix is unused, runs `make hosted VENV=.nook-local/venv312`, adds the same tree favicon as the live release, then syncs artwork and web files. The package already contains the stage and release subdirectories. Sync to `art/` and `web/` exactly once. Never append a second stage or release to the destination. Do not add `--delete`.
5. `scripts/hosting.py` refuses to overwrite an existing local package. It verifies artwork hashes and rejects fixture code. Keep older prefixes for rollback. If a sync is interrupted, keep the original release, rerun [16](#c16), set `base="dist/hosting/$NOOK_STAGE/$NOOK_RELEASE"` and retry only the two sync lines at the end of [17](#c17). If the files need rebuilding, choose a fresh release. A production Next build can change generated `apps/web/next-env.d.ts`. Inspect the diff before discarding only build-generated changes.

<a id="auto-deploy"></a>
### Auto-deploy to Mumbai

Open a PR from a branch and review **Nook checks** before merging. The deployment runs independently of that test workflow. A handoff-only change will not publish a release.

1. A push to `main` affecting `apps/**`, `services/**`, `infra/**`, `scripts/**`, `contracts/**`, `Makefile`, `docs/patches/**` or [deploy.yml](../.github/workflows/deploy.yml) starts **Deploy Nook demo**. Pull requests do not deploy. To run manually, choose **Actions → Deploy Nook demo → Run workflow → main**, or run `gh workflow run deploy.yml --ref main`.
2. GitHub OIDC obtains temporary AWS credentials for `arn:aws:iam::670523234718:role/nook-github-deploy`. AWS accepts only this repository’s immutable main-branch subject and the `sts.amazonaws.com` audience. The role has **AdministratorAccess** and main was unprotected at the last check. Ask the owner to protect main and require reviews of workflow and build changes. The job retrieves the budget recipient from SSM SecureString `/nook/demo/budget-email`. Never add AWS access keys to GitHub.
3. The job uploads artwork and the new `ci-<short SHA>-<run number>` website before switching CloudFront. Open [the deployment runs](https://github.com/armaan-choudhary/nook/actions/workflows/deploy.yml) and select the matching commit. A green deployment verifies the landing HTML, both CSP origins, bootstrap cache headers, feature flags, artwork and a JS or CSS asset. See §12 for authenticated tests. If upload already started, use **Run workflow** for a new number. **Re-run jobs** would reuse the same prefix.
4. A failed live check does not automatically roll back the stack. Read the previous prefix in the run summary. For the first CI release the previous label was `3cb6075-media1`. For a website rollback, wait for any active deployment to finish, set `RELEASE` to the verified previous label and use [15](#c15) with the prepared media build. Skip packaging and sync. For backend changes, revert through a reviewed PR into main. Avoid running manual deployments concurrently with Actions.

## 11. How to change things

**Golden rule.** Keep infrastructure changes in source. Console edits to managed resources cause drift, meaning reality no longer matches the template. Edit the source, prepare a clean deployment copy, validate, build, review a change set and update the **same stack**. CloudFormation updates affected resources. A small change can still cause a replacement.

For a routine update, submit changes through a PR, then follow [Auto-deploy](#auto-deploy). The examples below describe the manual fallback. The copy commands take committed files from `HEAD`. For a reviewed branch, check out the intended commit first. For uncommitted work, copy just the reviewed changed files into the matching prepared paths and preserve any patch changes. Never copy secrets. Use a fresh workspace for another deployment copy. Existing directory checks deliberately stop accidental reapplication.

| Change | Worked example |
|---|---|
| Infrastructure | In `infra/template.yaml`, review an increase to API log retention. This template already exposes `LogDays`. Change the deployment override from 14 to 30, keep the current release, run [13](#c13) and [15](#c15), and check the change set for `ApiLogs`. Check retention in CloudWatch. No website rebuild is needed. |
| Backend | For a reviewed change to the health handler in `services/api/app.py`, rebuild the media deployment copy containing that file. With unchanged frontend settings, set `export RELEASE=ci-490a596-1` only if that is still the live release. Use [13](#c13) and [15](#c15), then test `GET /v1/health` for 200. Do not republish an existing release. |
| Frontend | Change the page metadata in `apps/web/src/app/layout.tsx`. Prepare the matching media build, choose a new release and follow §9 step 4. Verify the new page title and active prefix. |
| Data | To investigate a missing test record, choose **DynamoDB → Tables → State's physical table → Explore table items → Query**. Use the approved synthetic partition key `PK` and sort key `SK`. Prefer the application for writes. If a repair needs the console or SDK, get owner approval and use a conditional operation that checks the previous revision. Never modify the template to edit a row. |

## 12. Verify the deployment

The first CI run passed the public checks. A separate browser check verified the Cognito redirect and 14 artwork requests with no landing errors. The earlier manual media run verified two WebP derivatives, one WAV and HTTP 423 on all three sealed attachments. **Post-reveal playback is still pending.** The original deployment machine has a local check scheduled for December 25 at 00:05 IST. See [HANDOFF §5](../HANDOFF.md) before repeating it.

### AWS console and command line

1. Run [18](#c18). It uses the IDs from §2. If a resource was recreated, use [06](#c06) to find its new name. The two log commands count lines without printing the messages. Zero can simply mean there were no recent events.
2. **CloudFormation → Stacks → nook-demo.** Check Events for the first failure, Resources for physical IDs, Outputs for origins and prefixes, and Parameters for feature flags. Keep private values out of screenshots.
3. **Lambda → Functions.** Open the API and cleaner. Under Monitor check errors, duration and throttles. Under Configuration check concurrency and triggers. Both functions should share unreserved concurrency. The API trigger is API Gateway. The cleaner has an S3 object-created trigger for `staging/` and one Python 3.12 x86_64 layer. Check Layers in the function overview or Code tab.
4. **CloudWatch → Log groups.** Search `/aws/lambda/nook-demo-` for the cleaner. The API uses the separate custom group in §3. Review errors privately. The API group has 14-day retention in the current stack. Never paste raw events into chat.
5. **DynamoDB → Tables.** Confirm the State table is active. Explore only authorized synthetic items. **Cognito → User pools → Users** should show test sign-ins. Check the browser app client's callback URLs and sign-out URL against the active CloudFront origin.
6. **CloudFront → Distributions → Delivery.** Confirm status **Deployed**, the web origin path matches the release, and any intended invalidations are complete. Check uploaded files and caching before requesting an invalidation. New release folders do not require deleting older files.
7. **API Gateway → APIs → Http → Stages.** Confirm `$default`. **S3 → Buckets** should show the new web prefix and versioned art. Keep Block Public Access enabled. Direct bucket URLs are private.
8. **Bootstrap correction.** The route is GET-only. On this deployment `curl -I` sends HEAD and returned 404. [18](#c18) uses GET, discards the body and prints only status and cache headers. Expect HTTP 200 and `cache-control: private, no-store`. The landing page should also return 200.

### T07/T08 acceptance checks

Use synthetic data, authorized test accounts and a private browser window. These tests create real records. Avoid private screenshots, copied response bodies, signed URLs and browser network exports.

1. Open the HTTPS site. In DevTools, check the Console for errors and CSP violations. In Network confirm successful requests under `/art/releases/demo/`. Check the HTML's CSP `connect-src` contains both media origins.
2. Start at `/auth`. Use Cognito to sign in. Confirm the browser returns to the expected route through the PKCE sign-in flow, then sign out and confirm it returns to `/`. Never capture the callback query string.
3. Sign in again. Create a test tree, change its pet, decorations or lights and reload. Confirm the saved state persists.
4. Open a test guest invitation in another browser session. Ensure the fragment disappears from `/visit` and the visits response contains no private gifts, exchange membership or assignment data. Submit named and anonymous test wishes. Before the server's reveal time, owner reads should return HTTP 423 with `SEALED`.
5. Create a test exchange. Confirm a signed-out invite preview at `/exchange/join`, sign-in, return and join. Use at least four test members. Test exclusions, private wishlists, drawing names, locking and purchase. Withdraw a member and check repair or pause. Confirm the host never receives the complete assignment graph.
6. Test anonymous thread replies, mute and report. Verify a withdrawn member loses stale access. AppSync refresh and the publisher dead-letter queue apply only if live updates are enabled in a future deployment.
7. Submit a photo, raster doodle and voice note. Confirm browser PUT requests succeed, the cleaner approves all three, and S3 has two WebP derivatives and one WAV for the test. Check metadata only before release. Verify 423 on the wish and each attachment. After the real reveal, sign in as the test owner, display both images and play the audio. Do not change server time or read sealed files directly. The bundled 2026 season stops accepting wishes at **December 25, 2026, 00:00 IST**. After that cutoff, use an approved future test season for new submissions.
8. Review logs for accidental emails, tokens or wish contents. For an approved rollback rehearsal, select a previously published release with compatible origins and flags, use its exact `RELEASE` in [15](#c15), verify the site, then restore the intended release the same way. Skip packaging and sync. The original core release lacks the media CSP, so it is unsuitable for testing media playback. A website rollback does not reverse data changes.

<a id="cleanup"></a>
## 13. Tear-down and cleanup

**Destructive. Skip this entire section during redeployment.** Removing the stack takes the demo offline. Get explicit owner approval, preserve any required backups and privately record resource IDs from the Resources tab before deletion.

1. Check the account, region and stack again with [05](#c05) and [06](#c06). Stop writes and inspect the staging bucket. **At this commit `StagingBucket` has no `DeletionPolicy: Retain`**, despite the note in HANDOFF §5. CloudFormation will attempt to delete it. A nonempty versioned bucket can block deletion. Only after approval, use S3 → bucket → Empty to remove all versions and delete markers. Check incomplete multipart uploads as well.
2. Run only [19](#c19) for the approved teardown. It requests deletion. Watch CloudFormation Events until `DELETE_COMPLETE`. If deletion fails, identify the exact resource before retrying.
3. CloudFormation leaves the following resources because of `DeletionPolicy: Retain`. **Retained means the resource still exists outside the deleted stack.** Confirm ownership and backup status again before manual deletion.

| Retained ID | Approved manual cleanup |
|---|---|
| WebBucket, ArtBucket, CleanMediaBucket | In S3 verify each exact bucket ID, choose Empty to remove versions and delete markers, then Delete. Never empty the SAM deployment bucket. |
| State | In DynamoDB, confirm backup requirements, select the exact table and choose Delete. |
| Users | In Cognito, confirm no users still need access, select the exact user pool and choose Delete. |
| LinkKey | In Secrets Manager, match the privately recorded physical ID and choose Schedule deletion with a recovery window. Do not reveal the value. |

4. Check for a surviving cleaner log group, old layer versions and any budget alerts that still need review. Keep `aws-sam-cli-managed-default`. Retained clean media buckets have fixed names and can block recreation until the owner resolves ownership.
5. **Billing.** The owner reports a Free Plan credit end date of **December 30, 2026**. Verify this in Billing and Cost Management before relying on it. The Free Plan has no usage invoice while it remains free. Credits can run out earlier, some actions can automatically upgrade the plan, and a paid account can incur charges. A Free Plan can close at expiry, so arrange backups or an upgrade in advance. The stage-filtered $10 budget sends an alert at 80% of tracked actual spending. It cannot stop spending or guarantee coverage of every cost. See [AWS plan rules](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html).

<a id="trouble"></a>
## 14. Troubleshooting

| Symptom | What to check or do |
|---|---|
| Deployment skipped | Confirm the push reached main and changed a watched path. Check the Deploy Nook demo workflow separately from Nook checks. |
| OIDC or SSM access denied | Check the main branch, exact trust conditions in [HANDOFF §3](../HANDOFF.md), and parameter permissions with the account owner. Do not widen trust or add static credentials. |
| Reserved concurrency failure | [05](#c05) reports 10 total and 10 unreserved here. Check the **built** template and remove the two active reservations with the patch. Leave live disabled. |
| `ROLLBACK_*`, `UPDATE_ROLLBACK_*` or failed change set | Check Events or the failed change set's reason. Find the first failed resource. A failed initial stack in `ROLLBACK_COMPLETE` needs owner-approved cleanup before recreation. An update rollback can leave the prior stack live. Do not delete it blindly. |
| Circular dependency on StagingBucket | Confirm the cleaner uses the patched deterministic name and you passed the correct built template. |
| Upload blocked by CSP | Check both regional origins in the live HTML and the host of the failed request without copying its signed query. Rebuild with [16](#c16) and a fresh release. Check S3 CORS and regional signing. |
| Upload accepted but processing fails | Check the cleaner trigger, layer architecture, decoder path and CloudWatch errors. Never make the bucket public. |
| “Choose a fresh NOOK_RELEASE” or prefix check fails | A local package or remote prefix already exists. Choose a new label unless resuming an interrupted sync of the same package. |
| “Could not resolve host” | Check network access, DNS, VPN and proxy settings. Retry after connectivity returns. The Next build also downloads a Google font. |
| CLI displays `(END)` | Press `q` to leave the pager. Use `export AWS_PAGER=""` in the current shell. |
| Wrong region or missing stack | Choose Mumbai and repeat [05](#c05). Confirm the active AWS profile. CloudFront is global. |
| Budget prompt looks frozen | Type the approved address in the same terminal and press Enter. It has no visible echo. Never add it to the command line. |
| IAM or SCP deny, account signup error | Stop and give the administrator the service, action and sanitized error code. Do not use root or try to work around a deny. |
| Bootstrap HEAD returns 404 | Run the GET in [18](#c18). A GET failure deserves investigation. |
| Missing layer or patch fails | Confirm the base commit and [08](#c08) checksum. Use a fresh deployment copy. The layer belongs under `.nook-local/layers/media/python/`. |
| Landing page returns 403 after a switch | Check the CloudFront origin path and exact S3 prefix for `index.html`. Restore a compatible release if required. |

## 15. Sensitive-data rules

1. Never commit `.nook-local/`, `.env` files, CLI credentials, tokens, sign-in codes, signed links, budget recipients, raw responses, local databases or real user records.
2. Keep shell tracing off. Never put credentials or the budget address in command arguments, history, screenshots, chat, tickets or a SAM config file. Use a private terminal. Do not dump all environment variables or full stack descriptions.
3. Review the patch and any helper before sharing. Never send the whole working directory. If sensitive information appears in a patch, isolate it and have the owner rotate exposed credentials before any distribution.
4. Use synthetic test records. Share only redacted status codes, counts and error categories. Never screenshot the Cognito user list, live DynamoDB rows or a browser window containing private links.

<a id="commands"></a>
## 16. Command cheatsheet

Use Bash on Fedora or macOS. Open Bash with `bash` if your shell is zsh. Copy **one numbered block at a time** in the same terminal. Skip the other OS, the other deployment mode and the deletion block. Stop on errors, including a failed check with no output.

**Manual fallback with new web files:** 01 or 02 → 03 → 04 if needed → 05 → 06 → 07 → 08 → 09 → 11 → 12 → 13 → 14 → 16 → 17 → 15 → 06 → 18.

**First core installation only:** 01 or 02 → 03 → 04 if needed → 05 → 07 → 09 → 10 → 13 → 14 → 15 → 16 → 17 → 06 → 18 with the newly assigned IDs.

<a id="c01"></a>
### 01 · Fedora 44, x86_64

```bash
sudo dnf install -y git make patch tar curl unzip jq python3.12 nodejs22 nodejs22-npm moby-engine docker-cli
sudo systemctl enable --now docker
(
  set -e
  cd "$(mktemp -d)"
  curl -fL https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip -o aws.zip
  unzip -q aws.zip
  sudo ./aws/install
  curl -fL https://github.com/aws/aws-sam-cli/releases/download/v1.175.0/aws-sam-cli-linux-x86_64.zip -o sam.zip
  unzip -q sam.zip -d sam-installation
  sudo ./sam-installation/install
)
```

<a id="c02"></a>
### 02 · macOS with Homebrew

```bash
brew install git python@3.12 node@22 jq awscli aws-sam-cli
brew install --cask docker-desktop
export PATH="$(brew --prefix node@22)/bin:$PATH"
open -a Docker
```

<a id="c03"></a>
### 03 · Versions

```bash
git --version
make --version
python3.12 --version
node --version
npm --version
jq --version
aws --version
sam --version
docker version
```

<a id="c04"></a>
### 04 · First-time CLI setup

```bash
aws configure
```

<a id="c05"></a>
### 05 · Session and preflight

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

<a id="c06"></a>
### 06 · Read the existing stack

```bash
aws cloudformation describe-stacks --stack-name nook-demo --region ap-south-1 \
  --query "Stacks[0].Outputs[?OutputKey!='ClientId'].[OutputKey,OutputValue]" --output table
aws cloudformation list-stack-resources --stack-name nook-demo --region ap-south-1 \
  --query "StackResourceSummaries[?LogicalResourceId!='Browser' && LogicalResourceId!='LinkKey'].[LogicalResourceId,ResourceType,PhysicalResourceId]" --output table
```

<a id="c07"></a>
### 07 · Clone and setup

```bash
git clone https://github.com/armaan-choudhary/nook.git
cd nook
git checkout 490a596
git rev-parse --short HEAD
git status --short
make setup VENV=.nook-local/venv312
.nook-local/venv312/bin/python --version
```

<a id="c08"></a>
### 08 · Prepare the deployment copy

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

<a id="c09"></a>
### 09 · Baseline check only

```bash
sam validate --lint --region ap-south-1 -t infra/template.yaml
sam build -t infra/template.yaml
```

<a id="c10"></a>
### 10 · Core only, first installation

```bash
export MODE=core MEDIA=false
(
  set -e
  mkdir .nook-local/core-deploy
  git archive HEAD infra services | tar -x -C .nook-local/core-deploy
  python3.12 - <<'PY'
from pathlib import Path
p = Path('.nook-local/core-deploy/infra/template.yaml')
s = p.read_text()
line = '      ReservedConcurrentExecutions: 10\n'
assert s.count(line) == 1
p.write_text(s.replace(line, ''))
PY
)
```

<a id="c11"></a>
### 11 · Media path, prepare once per clean copy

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

<a id="c12"></a>
### 12 · Media path, build layer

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

<a id="c13"></a>
### 13 · Validate and build the selected deployment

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

<a id="c14"></a>
### 14 · Choose a new web release

```bash
export RELEASE="$(git rev-parse --short HEAD)-$MODE-$(date -u +%Y%m%d%H%M%S)"
printf 'Proposed release %s\n' "$RELEASE"
```

<a id="c15"></a>
### 15 · Review and deploy the selected build

See §8 for the hidden prompt and review steps. When updating the existing media site with new web files, finish 16 and 17 first.

```bash
(
  set -e
  test "$(aws sts get-caller-identity --query Account --output text)" = 670523234718
  test "$REGION/$STACK/$STAGE" = ap-south-1/nook-demo/demo
  case "$MODE/$MEDIA" in core/false|media/true) ;; *) exit 1 ;; esac
  sam deploy --guided --confirm-changeset \
    --template-file ".nook-local/$MODE-build/template.yaml" \
    --stack-name "$STACK" --region "$REGION" --capabilities CAPABILITY_IAM \
    --parameter-overrides Stage="$STAGE" WebRelease="${RELEASE:?}" MonthlyUSD=10 \
    LogDays=14 EnableThreads=true EnableLive=false EnableMedia="$MEDIA"
)
```

<a id="c16"></a>
### 16 · Read hosting configuration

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

<a id="c17"></a>
### 17 · Package and publish once per new release

Use only for a fresh release. Stop if 16 failed.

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

<a id="c18"></a>
### 18 · Check the deployment

```bash
aws cloudformation describe-stack-events --stack-name nook-demo --max-items 10 \
  --query 'StackEvents[].[Timestamp,LogicalResourceId,ResourceStatus]' --output table
aws cloudfront get-distribution --id E28L1ZKF4R68BL --query 'Distribution.Status' --output text
aws apigatewayv2 get-stages --api-id 9hjmck4ice --query 'Items[].StageName' --output text
aws dynamodb describe-table --table-name nook-demo-State-1F5IYJZDB0MN2 --query 'Table.[TableStatus,ItemCount]' --output table
aws logs tail nook-demo-ApiLogs-DLBngqj59VmU --since 1h --format short | wc -l
aws logs tail /aws/lambda/nook-demo-MediaCleaner-Fk181YnBlu33 --since 1h --format short | wc -l
curl -fsS -o /dev/null -w '%{http_code}\n' https://d23o84gmayjtgb.cloudfront.net/
curl -fsS -D - -o /dev/null https://9hjmck4ice.execute-api.ap-south-1.amazonaws.com/v1/bootstrap \
  | grep -Ei '^(HTTP/|cache-control:)'
```

<a id="c19"></a>
### 19 · Destructive teardown only

**This deletes the live stack.** Read [§13](#cleanup) and obtain explicit approval first.

```bash
aws cloudformation delete-stack --stack-name nook-demo --region ap-south-1
```

## 17. References

### Repository and handoff files

- [HANDOFF.md](../HANDOFF.md) §§1–3 cover the current deployment, GitHub Actions and the manual fallback. §4 covers media. §5 records verification and the pending playback check.
- [Deployment workflow](../.github/workflows/deploy.yml), [publish script](../scripts/deploy-demo.sh) and [live verifier](../scripts/verify-deployment.py).
- [infra/template.yaml](../infra/template.yaml) defines resources, conditions, output names and retention. The deployment patch supplies changes absent from this commit.
- [services/](../services/) contains the Lambda code. [Media requirements](../services/media_requirements.txt) lists the native dependencies.
- [apps/web/](../apps/web/) contains the website. [scripts/hosting.py](../scripts/hosting.py) packages it and writes the CSP. [Makefile](../Makefile) defines setup and hosted targets.
- [docs/patches/media-deploy.patch](patches/media-deploy.patch) is tracked in Git. Its working copy at `.nook-local/media-deploy.patch` stays local.

### Vendor documentation

- [AWS CLI installation](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html), [SAM CLI installation](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html) and [SAM deploy options](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-cli-command-reference-sam-deploy.html)
- [Homebrew AWS CLI](https://formulae.brew.sh/formula/awscli), [SAM CLI](https://formulae.brew.sh/formula/aws-sam-cli), [Node 22](https://formulae.brew.sh/formula/node@22), [Python 3.12](https://formulae.brew.sh/formula/python@3.12) and [Docker Desktop](https://formulae.brew.sh/cask/docker-desktop)
- [IAM access key management](https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_access-keys.html) and [IAM security recommendations](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html)
- [Lambda package limits](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html), [CloudFormation retention](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-attribute-deletionpolicy.html) and [emptying versioned S3 buckets](https://docs.aws.amazon.com/AmazonS3/latest/userguide/empty-bucket.html)
