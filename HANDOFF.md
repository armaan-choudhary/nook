# Nook Deployment Guide · Supabase + Vercel

Nook runs as a **single Vercel deploy** (Next.js static export + TypeScript Vercel Function at `/v1/*`) backed by **Supabase** (Postgres, email/password Auth, private Storage bucket `nook-clean`, and Realtime private broadcast).

---

## 1. Prerequisites

- **Node.js 22+** (CI uses `26.13.1`)
- **npm 10+**
- A **Supabase** project
- A **Vercel** site connected to this repository (or deployed via Vercel CLI)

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

## 4. Vercel setup

For an existing Nook installation, reuse the current Supabase project and skip the database setup above. Keep the original `LINK_SECRET` so invitation digests remain stable.

1. Check out the `vercel` branch. From the repository root run `npx vercel login`, then `npx vercel link`. Create a new project under your chosen account. Keep the root as `./` and the framework preset as **Other**.
2. In **Project Settings → Environment Variables**, add these five values to **Production**. Use separate test credentials for previews. Never upload the entire local environment file.

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Existing Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Existing public key |
| `SUPABASE_DB_URL` | Private transaction pooler URL, port 6543, with SSL |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only service role key |
| `LINK_SECRET` | Original server-only invitation secret |

3. Leave `NEXT_PUBLIC_API_ORIGIN` unset. Vercel serves both the website and `/v1/*`. The function uses the public Supabase URL above, sets the production stage, and derives the site origin from Vercel system variables. For a custom domain you can set `WEB_ORIGIN` and `NOOK_WEB_ORIGIN` to the same HTTPS URL without a trailing slash. The default storage bucket is `nook-clean`.
4. Run `npx vercel deploy --prod` from the repository root. The checked-in `vercel.json` installs both packages, runs `npm run build:static`, serves `apps/web/out`, and packages `api/nook.ts`.
5. In **Supabase → Authentication → URL Configuration**, add the production origin and the auth return URL to the redirect allow list. Set the Site URL to the production origin when ready to switch. Keep any still-used return URLs during transition.
6. Verify `/v1/health` returns `{"status":"ok"}` and `/v1/bootstrap` returns a manifest URL on your production domain. Sign in and check an existing tree, a guest link, a media upload, and an exchange deep link. Previously shared links still point to their original host.
7. For automatic deployments, connect the GitHub repository in **Settings → Git**. In **Settings → Environments → Production → Branch Tracking**, choose `vercel`. The repository default branch contains an older version of Nook.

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
