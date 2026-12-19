# Nook · Review log

Keep the newest decision first. Record design choices separately from changes to business logic.

## Template

- Date, ticket and user feedback
- What the reviewer tried, including device or viewport
- What confused them or felt right
- Decision and why it affects the experience
- Scope of the change and contracts affected
- What stays open
- Evidence that the revision works

## Wish media direction · 2026-12-19

- **User direction:** Wishes may include images, voice notes and doodles.
- **Scope:** These are optional attachments alongside required text, planned after the current text-only flow. Keep each kind capability-gated and preserve text-only submission.
- **Privacy/handling:** Use private staging and cleaned objects, validate and sanitise each kind, represent doodles as raster images, and allow owner reads only after wish reveal.
- **Frontend handoff:** Added [FRONTEND_WISH_MEDIA.md](FRONTEND_WISH_MEDIA.md). The existing DTO and fixture adapter remain text-only; no code was changed.
- **Open:** Exact media limits, supported codecs, and capability field names belong in the next reviewed OpenAPI/frontend contract.

## Frontend/backend contract audit · 2026-12-19

- **Source reviewed:** `apps/web/src/contracts/api.ts`, `apps/web/src/api/client.ts`, the fixture adapter, current tree and exchange screens, and the shipped customization manifest.
- **Backend contract:** The web DTOs are currently hand-authored. `contracts/openapi.yaml` is not present yet; backend work should author it against the current client adapter and keep compatibility checks until types can be generated from the reviewed schema.
- **Tree customization:** Appearance is durable, owner-authored public tree data. Save it on `TREE#t`, return it to both owner and guest views, and validate IDs against the shipped customization catalogue.
- **Exchange challenge:** Optional trimmed plain text, maximum 100 characters. Preserve suggested and custom values, return them in member detail and invite preview, and do not use them as matching constraints.
- **Winter settings:** Sky, snowfall, radio, volume and chime remain device-local presentation state with no backend persistence or endpoint.
- **Integration gap found:** The fixture link issuer returns `/t/{token}`, but the app has no `/t` route and the tree share modal does not normalize that path. The live API should return a final fragment URL (`/visit#token=...` or `/exchange/join#token=...`); align the fixture adapter during integration. The visit and join screens also still need to remove captured tokens from browser history as required by the trust contract.
- **Open:** Live backend, cross-device persistence and AWS configuration remain unverified. No visual/product feedback was part of this contract audit.

## Starting direction

The user wants the intimacy of Zola, an evolving personal Christmas space and meaningful invitations. One ornament represents a wish. A gift represents a private exchange group. Keep the frontend adaptable. The last illustrated tree is an inspiration for atmosphere. Its positions, decorations, counts, labels and screen structure are examples.
