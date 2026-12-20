# Nook API

Run commands from the repository root. The API serves discovery, profiles, one seasonal tree per account, appearance edits, owner sharing, guest visits and sealed text wishes. The [OpenAPI contract](../contracts/openapi.yaml) describes the target. Private exchanges support formation, invitations, membership, wishlist editing, exclusions and draws, shopping, withdrawals, repairs and giver reveal. SQLite enables wish media, private messages and live updates.

## Local development

Use Python 3.12.11 with venv and pip, Node 26.13.1 with npm, and Make. The local media worker uses Linux resource limits, Pillow and PyAV. Lambda uses the runtime-provided AWS SDK. Python tooling is locked in [requirements.txt](../tests/requirements.txt). For infrastructure checks use SAM CLI 1.175.0. No AWS account is needed.

1. Run `make setup` to restore the Python and npm environments. This replaces installed web dependencies using the lockfile.
2. Run `make dev` and open <http://localhost:3000>. Use this exact browser origin for CORS. The API listens on 127.0.0.1 port 8000. Open /auth and paste the owner or friend test token from the ignored .nook-local/accounts.json into the access token field. Keep the secret field private. Each account starts without a tree. Use a separate browser profile for the second account. Stop with Ctrl+C. To run only Python use `make api`.
3. Run `curl -fsS http://127.0.0.1:8000/v1/bootstrap`. Expect server UTC time, configured winter season, catalogue, limits and capability flags. Edit [public policy](api/policy.json) and restart to change local policy. Never put secrets here.
4. Run `make check` for Python, schema validation, actual TypeScript adapter calls, generated type drift and the web quality suite. After reviewing a schema change run `make generate` and include the generated declaration with the change.
5. Run `make build` for SAM validation, local packaging and a production web build pointed at loopback. Install Chromium once with `cd apps/web && npx playwright install chromium`. Back at the root run `make smoke` with ports 8000 and 3100 free. It checks sign-in, creation, reload, sharing, two guest submissions, unopened removal, revocation, owner reveal, exchange creation, private joining, wishlist isolation, a four-member draw, lock, purchase and giver reveal in isolated mobile-size Chromium contexts. Only the disposable test harness advances the injected clock. It never uses the persistent development accounts.

## Persistence and identity

Local startup generates two random bearer credentials and a separate invitation key under `.nook-local/`. Keep that directory private. The SQLite database in the same directory persists across restarts. Hosted stages reject local identities and injected clocks. No HTTP time or identity override is accepted.

Run `make generate` after changing the customization manifest. Only the permitted asset IDs and anchors are packaged for validation. The appearance saved on a tree is visible by invitation. The owner and guest serializers never expose the raw tree record.

To exercise DynamoDB transactions, start DynamoDB Local on 127.0.0.1 port 18000 in a disposable environment. From its installation directory run `java -Djava.library.path=DynamoDBLocal_lib -jar DynamoDBLocal.jar -inMemory -sharedDb -disableTelemetry -port 18000`. In the repository run `NOOK_TEST_DYNAMO=1 make check`. Tests pin the endpoint to loopback, use synthetic credentials and create and remove only randomly named test tables. The ordinary suite exercises SQLite.

## Guest wishes

With the local server running, create a tree, choose Share tree and rotate the link. Open the copied invitation in a separate browser, choose Hang a wish, and send a named or anonymous note. Return to the owner tab and refocus or reload to see the sealed ornament. The server checks the frozen tree release instant on both detail and read acknowledgement. Use the isolated smoke test to exercise reveal without waiting. There is no clock control in the app.

Submission requires a valid link and an idempotency key. Receipts last 24 hours and are scoped to the verified invitation epoch. The current limits are 8 accepted wishes per source network, 16 per invitation and 24 per tree in a UTC minute. Source counters use a minute-specific keyed digest of an IPv4 /24 or IPv6 /64 network. A 429 includes retry guidance. Each tree holds at most 40 active decorations under the current public policy. Removing a wish frees capacity and retires its slot.

Guest responses include decoration IDs, styles and placement only for each ornament. Owner lists add seal state and optional self-reported attribution. Text stays in a separate immutable row. The first opened timestamp on the ornament is the durable receipt for marking it read. Removing the ornament atomically deletes both rows without fetching text. The API rejects attachments until media support is enabled.

## Private Secret Santa groups

Open Secret Santa from an owner tree, create an exchange and issue an invitation. Select INR and future join and reveal dates. The optional challenge is informational. Open the invitation in a separate browser profile, sign in with the friend credential and confirm the name to join. No personal tree is required for an invitee. The guest link and exchange link grant different access.

The API validates membership against current exchange state. A member sees their own wishlist. The host can edit symmetric exclusion pairs between distinct current roster entries. Invite and rule updates use the exchange version. Wishlist edits have independent versions and check membership at commit. A host departure invalidates existing invitations and transfers control to the earliest remaining joiner. Departures remove the member’s wishlist, membership pointer and obsolete exclusions. Ending removes access for everyone.

For a local draw, join with at least four accounts before the invitation closes. The local server adds guest3 through guest6 to the ignored accounts file on startup and keeps the existing owner and friend tokens. Use separate browser profiles. The host can draw before the reveal deadline. A successful draw closes invitations. An impossible draw leaves the group open for rule changes.

Each member can read their own recipient card and that recipient’s wishlist. Lock the current assignment before marking a purchase. Both actions require the current group version and assignment revision. After a conflict, reload the card and review any changed recipient before retrying. A withdrawal preserves surviving locks or pauses the group if repair is unsafe. In a paused group members can leave and the host can end the exchange. At the reveal instant a drawn group becomes read-only and each member can also see their own giver.

Run `.venv/bin/python -m pytest -q tests/test_exchanges.py tests/test_lifecycle.py` for the exchange scenarios. With DynamoDB Local listening on port 18000, set `NOOK_TEST_DYNAMO=1` to repeat them over loopback HTTP using disposable tables. The six-person repair test sets its starting assignment directly in the test store.

## Private matching engine

Run `.venv/bin/python -m pytest -q tests/test_matching.py` to verify the pure Python solver without a database. Use stable roster IDs for both sides of an exclusion. The rules editor and solver use the same normalization. At the 20-member maximum, the rules endpoint accepts a 32 KiB request to accommodate all 190 pairs. Other routes retain the 16 KiB limit.

- `draw` builds a complete assignment using randomized augmenting paths. It raises `DrawImpossible` if no complete assignment exists. Traversal uses system randomness by default and does not guarantee uniform sampling.
- `repair` accepts an existing assignment, one departing member, the unchanged exclusions and the set of locked giver IDs. A successful result includes the changed surviving givers. A `Paused` result carries no pairings. `InvalidDraw` indicates invalid input or inconsistent state.
- The caller must authorize actions, check phase and time, and commit the result conditionally. Keep the mapping internal. Never accept a seed or a prior assignment from the client. Older exchange records without a repair floor use the initial default of three when integrating the lifecycle.

## Hosted configuration

The SAM template declares a separate stack per stage, a retained DynamoDB table, Cognito authorization code client, API Gateway JWT authorizer, Secrets Manager invitation key and scoped Lambda role. The service reads verified Gateway claims and requires an access token with the configured issuer, client and openid scope. Use [the T07 package instructions](../docs/Nook-Dev-Pack/session/T07.md) for `make hosted`. WebOrigin is derived from the stage distribution. The package builder maps the public web, API, sign-in and client settings into the Next export. The web variable identifies the login domain. Lambda AUTH_ISSUER uses the distinct user pool issuer. Allowed callbacks are the configured web origin with /, /auth or /exchange/join.

The default make build points to loopback for local verification. Use `make infra` for local template validation and packaging. Before deployment follow [operations](../docs/Nook-Dev-Pack/docs/11-operations.md) and review the change set. Hosted authentication and IAM require stage verification.

## Optional features

Run `make setup` after updating the media dependencies. Use synthetic content locally. A voice or picture can identify its author. The API permits one photo (3 MiB), raster doodle (1 MiB) and Opus recording (2 MiB, 60 seconds) per wish. Staging grants expire after ten minutes or at cutoff, whichever comes first. Each tree can issue 24 grants per minute. Two decoder slots bound concurrent work. Only clean derivatives persist. The local CLI sweeps abandoned objects once per minute, and hosted deployments expire staging objects after one day via S3 lifecycle policy. Each read requires a current owner session and a 60-second signed URL after reveal. Hosted deployments use `StagingBucket`, `CleanMediaBucket`, and the `MediaCleaner` Lambda (`services/api/media_handler.py`, optional decoder dependencies listed in `services/media_requirements.txt`), controlled by `EnableMedia`.

Mailbox access follows the current assignment revision. Each side can send six messages per minute with a shared maximum of 60 per conversation. Reporting hides an incoming message and records its ID. No external moderation workflow is connected. Counts reflect visible incoming messages. Repair closes replaced conversations and reveal closes all conversations. Use `EnableThreads` to control hosted availability.

Local change requests wait up to 20 seconds with four slots per account and 64 overall. Excess requests return 429 with a ten-second retry delay. For an authorized hosted rehearsal, set `EnableLive=true` and build with `NOOK_APPSYNC_URL` set to the stack's `GraphQLUrl`. Both hosted flags default off. Events contain an account hash and opaque nonce. Clients refetch through authenticated routes and retain polling. The transactional outbox adds one write per affected transaction. Stream batches combine up to ten records per second-long window, with three concurrent publishers and six outbound workers each. Expired hints are dropped after five minutes. Before rollout, measure stream lag, publisher errors, read amplification, throttles and cost under realistic group sizes and reconnect bursts. Roll back by disabling the affected flags and rebuilding without the socket URL. Keep the data table intact.
