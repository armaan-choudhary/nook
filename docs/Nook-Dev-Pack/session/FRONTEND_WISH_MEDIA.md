# Frontend handoff · wish media

The product direction includes optional **images, voice notes and doodles** alongside the existing text wish. Text remains required and works on its own.

## Current state

- **Frontend slice implemented (capability-gated, fixture-verified):** `apps/web/` now implements optional photo, voice-note, and raster-doodle attachments behind bootstrap capability flags and per-kind limits. Against any backend that leaves those flags `false` or omits `limits.wishMedia`, all media controls remain hidden and wish submission stays identical to text-only.
- **Typed contract & HTTP client** ([api.ts](../../../apps/web/src/contracts/api.ts), [client.ts](../../../apps/web/src/api/client.ts)):
  - Added optional `voiceNoteWishes` / `doodleWishes` flags and `limits.wishMedia` (`maxAttachmentsPerWish`, per-kind `maxCount`, `maxBytes`, `allowedMediaTypes`, `maxDurationMs`) on `BootstrapResponse`.
  - Added optional `attachmentKinds` on `OwnerOrnament` (pre-reveal kinds only — no filenames, URLs, or bytes), optional `attachments` IDs on `SubmitWishRequest` (omitted when empty), and optional `attachments` descriptors on `WishDetail`.
  - Added `createWishUploadGrant`, `uploadWishMediaBlob`, `completeWishUpload`, `getWishUploadStatus`, and `getWishAttachmentReadUrl` matching the optional P1 routes in [API](../docs/07-api.md).
  - `apps/web/src/contracts/generated.d.ts` and `contracts/openapi.yaml` were intentionally left untouched for coordination with the backend agent.
- **Fixture adapter** ([fixtureApiClient.ts](../../../apps/web/src/fixtures/fixtureApiClient.ts)): Opt-in dev fixture mode enables all three kinds with `FIXTURE_WISH_MEDIA_LIMITS`, validates SVG rejection, MIME/size/duration caps, claim-once submission, guest projection stripping, `423 SEALED` pre-reveal reads, `403 NOT_ALLOWED` non-owner reads, and immediate read revocation on ornament deletion.
- **Composer & viewer UI** (`apps/web/src/components/wishMedia/`):
  - Equal-width keepsakes toolbar (1/3 each when all three kinds are enabled, evenly split otherwise) inside `WishComposer` Step 1.
  - **Photo:** Validates count, SVG/SVGZ rejection, and allowed MIME first. Automatically compresses oversized raster photos client-side ([compressImage.ts](../../../apps/web/src/components/wishMedia/compressImage.ts)) under `limits.maxBytes` (prefers WebP, then JPEG, then allowed original MIME; fills JPEG transparency; downscales up to 5 passes to 320px floor). Always opens an explicit **"Attach this photo?"** confirmation panel with preview, size/compression info, **Attach photo**, **Choose another**, and **Cancel**.
  - **Voice note:** Explicit `MediaRecorder` flow ([VoiceNoteRecorder.tsx](../../../apps/web/src/components/wishMedia/VoiceNoteRecorder.tsx)) capped at `maxDurationMs`, non-autoplay `<audio controls>` preview, non-recording text alternative, and full stream/object-URL cleanup.
  - **Doodle:** Raster `<canvas>` pad ([DoodlePad.tsx](../../../apps/web/src/components/wishMedia/DoodlePad.tsx)) supporting pointer and keyboard drawing (arrow keys + Space/Enter), palette swatches, brush sizes, Undo/Clear, and PNG/WebP raster export only (no SVG).
  - **Personal letter captions:** Shown on the Step 2 preview letter and post-reveal opened wish view — *"A moment for you"* (photo), *"A note in my voice"* (voice note), *"A little sketch for you"* (doodle). Toolbar buttons and pre-reveal sealed kind tags remain concise (*"Photo"*, *"Voice note"*, *"Doodle"*).
  - **Retry safety:** `WishComposer` caches approved `mediaId`s per attachment and reuses `Idempotency-Key` only for unchanged `SubmitWishRequest` payloads; deleting or removing an attachment clears its keys so text-only submission always remains reachable.
  - **Sealed & post-reveal views:** `WishesDrawer` and `OrnamentInspector` show sealed kind tags/pills pre-reveal and load short-lived private read URLs with click-to-expand raster lightbox (Escape closes) and `preload="none"` audio after reveal.

## Still open before enabling in live environments

- Align final bootstrap capability field names, exact per-kind limits, and allowed MIME/codecs between `contracts/openapi.yaml`, `apps/web/src/contracts/generated.d.ts`, and `apps/web/src/contracts/api.ts`.
- Complete the live backend media staging/sanitisation/read-gate pipeline (**T09a**) and pass **TST22** and **TST27** before turning capabilities on in any non-fixture stage.
- Real microphone recording on physical mobile devices has not been verified in headless Chromium.

See [API](../docs/07-api.md), [trust](../docs/09-trust.md), [tickets](../docs/12-tickets.md), and [verification](../docs/13-tests.md).
