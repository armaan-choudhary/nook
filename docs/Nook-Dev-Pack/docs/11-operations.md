# 11 · Local development, Supabase, Netlify and release

## Local commands

| Command | Purpose |
| --- | --- |
| `make setup` | Install root API dependencies and `apps/web` dependencies |
| `make api` | Run local loopback TypeScript API (`http://127.0.0.1:8000/v1`) backed by `.nook-local/data.sqlite` |
| `make dev` | Start local API + Next.js dev server (`http://localhost:3000`) |
| `make generate` | Regenerate `services/api-ts/catalogue.json` and `apps/web/src/contracts/generated.d.ts` |
| `make check` | Catalogue check, root tsc, API tests (SQLite + Postgres when `NOOK_TEST_PG_URL` set), OpenAPI types check, web typecheck, lint, vitest |
| `make build` | Build static export (`NOOK_STATIC_EXPORT=1`), apply per-HTML SHA-256 CSP, and guard against fixture code in production chunks |
| `make smoke` | Build production Next.js + start isolated SQLite API + run `apps/web/scripts/api-smoke.mjs` |

## Required environment variables

| Scope | Variables | Notes |
| --- | --- | --- |
| Netlify runtime (server-only) | `STAGE`, `WEB_ORIGIN`, `SUPABASE_URL`, `SUPABASE_DB_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `LINK_SECRET` | `SUPABASE_DB_URL` uses Supabase's transaction pooler URL (`sslmode=require`). `LINK_SECRET` must be 32+ random bytes. |
| Netlify optional flags | `CLEAN_BUCKET`, `THREADS`, `LIVE_SYNC`, `MEDIA_ENABLED` | Defaults: `nook-clean`, `true`, `true`, `true`. |
| Build + browser | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_API_ORIGIN` | Leave `NEXT_PUBLIC_API_ORIGIN` empty on Netlify for same-origin `/v1/*`. |

## Deployment sequence

1. Create a Supabase project and run [`supabase/migrations/0001_nook.sql`](../../../supabase/migrations/0001_nook.sql).
2. Enable Email/Password auth in Supabase. Disable email confirmation for demo environments or configure custom SMTP.
3. Verify private `nook-clean` Storage bucket exists.
4. Connect the repository to Netlify and configure environment variables above.
5. Netlify builds using `netlify.toml` (`apps/web/out` + `netlify/functions/api.ts`).
6. Run post-deploy checks: unauthenticated `/` loads with zero CSP violations, email/password sign-up/sign-in, tree creation, guest wish submission + sealed `423 SEALED` verification, media upload/read, exchange lifecycle, and Realtime invalidations.
