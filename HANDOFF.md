# Nook Deployment Guide · Supabase + Netlify

Nook runs as a **single Netlify deploy** (Next.js static export + TypeScript Netlify Function at `/v1/*`) backed by **Supabase** (Postgres, email/password Auth, private Storage bucket `nook-clean`, and Realtime private broadcast).

---

## 1. Prerequisites

- **Node.js 22+** (CI uses `26.13.1`)
- **npm 10+**
- A **Supabase** project
- A **Netlify** site connected to this repository (or deployed via Netlify CLI)

---

## 2. Local Development

```bash
cp .env.example .env   # optional; fill in keys when testing hosted mode
make setup             # installs root + apps/web dependencies
make dev               # starts local SQLite API (:8000) and Next.js (:3000)
```

In local mode (`STAGE=local`), the API stores state in `.nook-local/data.sqlite` and generates local bearer tokens in `.nook-local/accounts.json` (paste a token into `/auth` to sign in).

---

## 3. Supabase Setup

1. **Create a Supabase project.**
2. **Run the migration:** Execute [`supabase/migrations/0001_nook.sql`](supabase/migrations/0001_nook.sql) in the Supabase SQL Editor (or via `supabase db push` / `psql`).
   - Creates `public.nook_records` with prefix and media-expiry indexes.
   - Enables RLS with no client policies (server-side access only).
   - Creates the private `nook-clean` Storage bucket for cleaned WebP/WAV derivatives (max 3 MB).
   - Adds the Realtime authorization policy `nook_read_own_hints` so authenticated users can subscribe only to `nook:<sha256(auth.uid())>`.
3. **Configure Auth (Email + Password):**
   - Enable Email provider under **Authentication → Providers**.
   - **Free-tier SMTP note:** Supabase's built-in email sender has low rate limits. For smooth demo/onboarding, either **disable "Confirm email"** in Authentication settings or configure a custom SMTP provider. The `/auth` page handles both flows cleanly.
4. **Collect credentials:**
   - Project URL (`SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_URL`)
   - Anon/publishable key (`NEXT_PUBLIC_SUPABASE_ANON_KEY`)
   - Service role key (`SUPABASE_SERVICE_ROLE_KEY` — **server-only**)
   - **Transaction pooler** Postgres connection string (`SUPABASE_DB_URL`, port `6543`, `?sslmode=require`)

---

## 4. Netlify Environment Variables

Set these in **Netlify UI → Site configuration → Environment variables**:

| Variable | Scope | Example / Notes |
| --- | --- | --- |
| `STAGE` | Runtime | `prod` (or `dev` / `demo`) |
| `WEB_ORIGIN` | Runtime | `https://<your-site>.netlify.app` (no trailing slash) |
| `SUPABASE_URL` | Runtime | `https://<project-ref>.supabase.co` |
| `SUPABASE_DB_URL` | Runtime (secret) | Supabase transaction pooler connection string |
| `SUPABASE_SERVICE_ROLE_KEY` | Runtime (secret) | Never expose to browser |
| `LINK_SECRET` | Runtime (secret) | 32+ random bytes (`openssl rand -hex 32`), keep stable across deploys |
| `CLEAN_BUCKET` | Runtime (optional) | Defaults to `nook-clean` |
| `THREADS` | Runtime (optional) | Defaults to `true` |
| `LIVE_SYNC` | Runtime (optional) | Defaults to `true` |
| `MEDIA_ENABLED` | Runtime (optional) | Defaults to `true` |
| `NEXT_PUBLIC_SUPABASE_URL` | Build + Browser | Same as `SUPABASE_URL` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Build + Browser | Safe for browser |
| `NEXT_PUBLIC_API_ORIGIN` | Build (optional) | Leave empty (`""`) for same-origin `/v1/*` |

Netlify reads `netlify.toml` to run `npm ci && npm --prefix apps/web ci && npm run build:netlify`, publish `apps/web/out`, and bundle `netlify/functions/api.ts`.

---

## 5. Verification Commands

```bash
make check                                      # catalogue, tsc, API tests (SQLite + Postgres if NOOK_TEST_PG_URL set), OpenAPI types, web lint/typecheck/vitest
make build                                      # static export + per-HTML CSP + fixture-leak guard
make smoke                                      # production Next.js + isolated SQLite TS API + browser smoke
npm --prefix apps/web run test:e2e              # Playwright fixture E2E suite
node apps/web/scripts/identity-smoke.mjs        # mocked Supabase email/password + CSP rehearsal on apps/web/out
```

To run the backend tests against a real Postgres instance locally:

```bash
psql "$NOOK_TEST_PG_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/0001_nook.sql
NOOK_TEST_PG_URL="$NOOK_TEST_PG_URL" npm run test:api
```

---

## 6. Operational Notes

- **Free-tier pauses:** Supabase free projects pause after inactivity; resume the project in the dashboard if API calls start returning `503`.
- **Realtime fallback:** If Realtime is disconnected or unavailable, the frontend continues polling every 30 seconds.
- **No client DB access:** `nook_records` is completely inaccessible to `anon` and `authenticated` roles via PostgREST.
- **Media:** Uploaded photos/doodles are re-encoded with `sharp` (auto-orient, metadata stripped, resized within 1600×1600, WebP q84). Voice notes (Ogg/WebM Opus) are strictly demuxed, decoded in WASM, and saved as 16 kHz mono 16-bit WAV (max 60s). Only approved derivatives are stored in `nook-clean`.
