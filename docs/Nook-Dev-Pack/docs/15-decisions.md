# 15 · Architecture decisions (Supabase + Netlify)

| Decision | Rationale | Revisit if |
| --- | --- | --- |
| Single Netlify deploy (static export + `/v1/*` Function) | Same-origin API simplifies CORS and CSP; one deploy target | API latency or body-size limits require a dedicated backend |
| Supabase Postgres (`public.nook_records`) with RLS lockdown | Atomic CAS transactions, transaction-pooler safe, single-table key model minimizes porting risk | Reporting/analytics queries justify normalized tables |
| Supabase Auth (email + password) | Simple onboarding with server-side `/auth/v1/user` token verification | Social/OAuth providers or SSO are needed |
| Same-origin upload proxy + `sharp` + WASM Opus decoders | Zero raw guest uploads stored, EXIF stripped, no ffmpeg binary needed | Uploads exceed Netlify Function request body limit (switch to signed direct upload + `/complete` processing) |
| Private Supabase Realtime broadcast + 30s polling fallback | Opaque nonce hints only, zero private payload leakage, resilient to dropped sockets | Presence or richer real-time collaboration is needed |
| Opaque internal `uid = sha256(sub)` | Matches `realtime.messages` RLS policy and keeps raw auth IDs out of records | Never |
