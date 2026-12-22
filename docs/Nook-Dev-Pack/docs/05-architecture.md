# 05 · Architecture (Supabase + Netlify)

Nook uses a single repository with a Next.js static export frontend and a modular TypeScript API deployed as a single Netlify Function (`netlify/functions/api.ts`), backed by Supabase. Domain modules (`matching.ts`, permissions, time policy) remain free of transport and browser dependencies.

```mermaid
flowchart LR
  Web["Next.js static export (Netlify)"] -->|email/password| Auth["Supabase Auth"]
  Web -->|/v1/* same-origin| API["Netlify Function (TypeScript)"]
  API --> DB[("Supabase Postgres\nnook_records")]
  API --> Storage[("Supabase Storage\nnook-clean (private)")]
  API -->|verify token| Auth
  API -. opaque nonce .-> RT["Supabase Realtime\nprivate broadcast"]
  RT -. change hint .-> Web
  Web --> Art["Static artwork (/art/*)"]
```

## Trust Boundaries

| Layer | Owns | Must never own |
| --- | --- | --- |
| Web (`apps/web`) | Interaction, accessibility, share flow, rendering, safe in-memory state | Authorization, draws, trusting local clock, service-role keys |
| Identity (`Supabase Auth`) | Email/password sign-in, session refresh, JWT issuance | Exchange membership decisions |
| API (`services/api-ts`) | Validation, token verification, matching, sealing, idempotency, CAS transactions, media cleaning | Logging tokens, wish bodies, or emails |
| Database (`public.nook_records`) | Transactional key/value JSONB records with revision CAS | Client/anon/authenticated PostgREST access (RLS locked down) |
| Storage (`nook-clean`) | Cleaned WebP/WAV derivatives only | Raw guest uploads, public URLs |
| Realtime | Opaque nonce broadcast on private topic `nook:<sha256(sub)>` | Wish text, sender names, pairings, or identity payloads |

## Repository Layout

- `apps/web` — Next.js static export frontend (`output: "export"`).
- `services/api-ts` — TypeScript API core (`app.ts`, `storage.ts`, `auth.ts`, `trees.ts`, `wishes.ts`, `exchanges.ts`, `assignments.ts`, `matching.ts`, `threads.ts`, `media.ts`, `media_cleaner.ts`, `live.ts`, `local.ts`).
- `netlify/functions/api.ts` — Netlify Functions v2 entry serving `/v1/*`.
- `supabase/migrations/0001_nook.sql` — Postgres schema, indexes, RLS lockdown, private `nook-clean` bucket, and Realtime authorization policy.
- `contracts/openapi.yaml` — Source-of-truth OpenAPI specification shared between backend and frontend types.
- `scripts/` — `apply-csp.mjs` (per-HTML SHA-256 CSP + fixture leak check), `catalogue.mjs`, `smoke.ts`.
