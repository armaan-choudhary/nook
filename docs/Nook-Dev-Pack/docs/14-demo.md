# 14 · Demo & submission checklist

Keep demo recordings under 3 minutes, showing:
- Landing page & static art loading cleanly over HTTPS with zero CSP violations.
- Email/password sign-up/sign-in via Supabase Auth.
- Tree growth, customization, and revocable share link.
- Guest wish submission (text + photo/doodle/voice note) with strict guest projection and `423 SEALED` verification before `revealAt`.
- Secret Santa draw, locked gift protection, minimum-change repair on member withdrawal, paused fallback, and reveal after `revealAt`.
- Live updates across two isolated browser sessions via Supabase Realtime (opaque nonce only) and fallback polling.

Remove any private tokens, emails, database URLs, or service-role keys before publishing screenshots or recordings.
