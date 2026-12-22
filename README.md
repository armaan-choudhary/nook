# Nook

**A Christmas tree decorated by the people who matter to you.**

Nook is a quiet, personal Christmas space built for Winter Hacks (December 2026). Instead of noisy feeds or group chats, Nook brings two simple traditions together around one tree:

- **Sealed Wishes:** Share a link with friends—even without an account—so they can pick an ornament, write a wish (with optional photo, doodle, or voice note), and hang it on your tree. Every wish stays sealed until Christmas.
- **Private Secret Santa:** Organize an exchange with a budget, date, and exclusions. Each group you join appears as a wrapped gift beneath your own tree, keeping pairings and wishlists completely private.

## How It Works

1. **Grow your tree** — Sign up with email and password to set up your personal tree and share an invite link.
2. **Collect wishes** — Friends open your link, choose an ornament, and leave a named or anonymous note. You see the new decoration right away, while the message waits until reveal time.
3. **Host or join Secret Santa** — Create a private exchange, set a budget and exclusions, and draw names. Lock your gift before buying; if plans change and someone leaves, Nook repairs pairings with minimal disruption while protecting already-committed gifts.

## Privacy by Design

- **No public friend graph:** Visitors to your tree never see your Secret Santa groups, and exchange hosts cannot view anyone else's pairing.
- **Server-enforced reveals:** Sealed wish text and media stay off the client until the configured Christmas reveal time.
- **Revocable links:** Rotate or disable your tree's share link anytime, or remove an unwanted ornament without opening it.
- **Strict data isolation:** `public.nook_records` has RLS enabled with no client policies; only the server-side Netlify Function accesses Postgres, Supabase Storage (`nook-clean`), and Realtime broadcast.

## Architecture

- **Frontend:** Next.js static export (`apps/web`) deployed on Netlify.
- **API:** TypeScript Netlify Function (`netlify/functions/api.ts`, core in `services/api-ts/`) serving `/v1/*` same-origin.
- **Database, Auth, Storage, Realtime:** Supabase (Postgres with atomic CAS, email/password Auth, private Storage bucket `nook-clean`, private Realtime broadcast channel `nook:<sha256(sub)>`).

See [HANDOFF.md](HANDOFF.md) for local development, Supabase setup, and Netlify deployment instructions.
