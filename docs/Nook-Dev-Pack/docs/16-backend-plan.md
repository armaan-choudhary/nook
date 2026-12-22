# 16 · Backend plan (Migrated to TypeScript + Supabase + Netlify)

The backend runs on TypeScript with Netlify Functions v2 + Supabase:

1. **Storage (`services/api-ts/storage.ts`, `supabase/migrations/0001_nook.sql`)**
   - `SQLiteStore` (`node:sqlite`) for local dev, fast tests, and smoke.
   - `PostgresStore` (`pg`) for hosted Supabase (transaction pooler safe, no named prepared statements) and Postgres integration tests.
   - Preserves the single-table key model (`USER#`, `TREE#`, `ORN#`, `WISH#`, `LINK#`, `EX#`, `LIST#`, `THREAD#`, `REQUEST#`, `MEDIA#`, `LIMIT#`), prefix-ordered queries, atomic MVCC snapshots, CAS `commit` with `check` and delete-at-revision, and media expiry.
2. **Auth (`services/api-ts/auth.ts`)**
   - Server-side verification via Supabase Auth `/auth/v1/user` (supports HS256/ES256/RS256, expiry, and revoked sessions).
   - Opaque internal user IDs: `uid = sha256(sub)` lowercase hex, matching the Realtime RLS topic policy `nook:<uid>`.
3. **Domain & API (`services/api-ts/*.ts`, `netlify/functions/api.ts`)**
   - All 40 OpenAPI operations ported with unchanged request/response contracts, status codes, headers, privacy guarantees, idempotency receipts, and fail-closed config validation.
4. **Media (`services/api-ts/media.ts`, `services/api-ts/media_cleaner.ts`)**
   - Same-origin upload proxy (`/v1/staging/<mediaId>`), `sharp` WebP image/doodle sanitization (EXIF stripped, <= 1600×1600, q84), strict WebM/Ogg Opus WASM decode to 16 kHz mono 16-bit WAV (<= 60s), and private Supabase Storage (`nook-clean`) storage of approved derivatives only.
5. **Live Sync & Threads (`services/api-ts/live.ts`, `services/api-ts/threads.ts`)**
   - Anonymous exchange threads enabled by default.
   - `LocalFeed` long-polling for local dev/smoke and `SupabaseRealtimeBroadcaster` sending only an opaque nonce to each affected recipient's private topic `nook:<uid>`.
