# 12 · Tickets (Supabase + Netlify Architecture)

Core milestones are implemented on the TypeScript + Supabase + Netlify stack:

- **T00 · Repo & API Contract** — `services/api-ts/`, `contracts/openapi.yaml`, `supabase/migrations/0001_nook.sql`, `GET /v1/health`, `GET /v1/bootstrap`, fail-closed config validation, CI gates.
- **T01 · Auth, Profile & Tree** — Supabase Auth email/password sign-in/sign-up, `GET/PATCH /v1/me`, `GET /v1/me/tree`, `POST /v1/trees`, revocable share links, guest `POST /v1/visits`.
- **T02 · Sealed Wishes & Media** — `POST /v1/visits/wishes`, server-enforced `423 SEALED` before `revealAt`, ornament removal, `sharp` WebP cleaning, strict WebM/Ogg Opus WASM decoding, private `nook-clean` Storage bucket.
- **T03 · Matching Engine** — Pure TypeScript matching (`services/api-ts/matching.ts`): augmenting-path first draw, exclusion normalization, BFS minimum-change repair, locked-edge reservation, `PAUSED` fallback, brute-force oracle tests.
- **T04 · Secret Santa Lifecycle** — Transactional CAS writes in SQLite and Postgres, edge revision revocation on repair, host transfer on departure, `PAUSED`/`REVEALED`/`ENDED` gates, host isolation.
- **T05 · Customization & Static Export** — Trusted appearance catalogue (`services/api-ts/catalogue.json`), Next.js static export (`apps/web/out`), per-HTML SHA-256 CSP (`scripts/apply-csp.mjs`).
- **T06 · Threads & Live Sync** — Anonymous exchange conversations & mailbox (`services/api-ts/threads.ts`), `LocalFeed` long-polling for local dev, private Supabase Realtime broadcast (`nook:<sha256(sub)>`) for hosted deployments.
- **T07 · Verification & Deploy** — SQLite + Postgres 16 integration tests, Vitest, loopback smoke, mocked Supabase rehearsal (`identity-smoke.mjs`), Playwright E2E, Netlify deploy preview with real Supabase keys.
