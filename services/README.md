# Nook API Service

TypeScript API powering all `/v1/*` routes (`contracts/openapi.yaml`).

- **`services/api-ts/app.ts`**: Shared router, fail-closed env validation, body limits, security headers, error redaction, and Fetch adapter.
- **`services/api-ts/storage.ts`**: `Store` interface with `SQLiteStore` (`node:sqlite`) and `PostgresStore` (`pg` with atomic CAS transactions and prefix queries).
- **`services/api-ts/auth.ts`**: Server-side Supabase Auth token verification (`/auth/v1/user`).
- **`services/api-ts/trees.ts`**, **`wishes.ts`**, **`exchanges.ts`**, **`assignments.ts`**, **`matching.ts`**, **`threads.ts`**: Domain logic and privacy invariants.
- **`services/api-ts/media.ts`**, **`media_cleaner.ts`**: Same-origin upload proxy, `sharp` image cleaning, strict WebM/Ogg Opus WASM decoding, and private `SupabaseMediaStorage` adapter.
- **`services/api-ts/live.ts`**: `LocalFeed` long-polling broker for local dev/smoke and `SupabaseRealtimeBroadcaster` for opaque private-channel invalidations.
- **`services/api-ts/local.ts`**: Loopback HTTP entry (`127.0.0.1:8000`) backed by `.nook-local/data.sqlite`.
- **`netlify/functions/api.ts`**: Netlify Functions v2 entry point handling `/v1/*`.
