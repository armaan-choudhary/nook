# 06 · Data and transactional boundaries

Use opaque IDs and UTC instants, with an IANA timezone for intended local dates. Map Cognito subject to an internal account ID. Do not use email or display name as a key. Durable records carry created and updated timestamps as needed. A version is a monotonic integer. Money is an integer in the currency's minor units.

## Proposed DynamoDB keys

One table per stage is sufficient. PK and SK are technical keys, not public object identifiers. The symbols below are illustrative prefixes.

| Partition | Sort key | Purpose and principal fields |
| --- | --- | --- |
| USER#u | PROFILE | Public display name, locale, timezone, private preferences |
| USER#u | SEASON#s | Unique personal tree pointer for the season |
| USER#u | MEMBER#e | Private pointer to exchange and membership ID, no assignment |
| TREE#t | META | Owner, season, style, layout, link epoch, active, version, count, next slot, revealAt, closeAt |
| TREE#t | ORN#o | Allowed ornament attributes, stable slot key, creation time, sealed wish pointer, moderation status |
| TREE#t | WISH#w | Author mode, optional private sender label, plain text, optional approved media ID, openedAt |
| LINK#digest | META | Purpose, resource ID, epoch and expiry. Store a keyed digest, keep tokens out of logs |
| EX#e | STATE | Host, budget, currency, policy snapshot, deadline, revealAt, invitation epoch, status, version, active member map, blocks and assignment edges |
| EX#e | LIST#m | Wishlist for member m, version, ideas, avoid list, optional city |
| THREAD#k | MSG#time#id | Optional approved message and abstract role on one assignment revision |
| USER#u | EVENT#time#id | Optional minimal notification type, authorised reference, seen marker |
| REQUEST#scope | OP#key | Payload fingerprint, safe receipt or resource ID and expiry |
| MEDIA#m | META | Optional uploader scope, immutable clean key, state, mime, byte size, attached wish |

Member map entries hold stable random member ID, internal owner reference, display name and join order. Edge map keyed by giver member ID stores receiver member ID, opaque assignment revision, lock and optional purchase status. Keep confidential data out of indexes and event payloads. Use scoped queries with pagination. Filter and project for the intended viewer before serialisation.

## Invariants and operations

| Operation | Atomic boundary |
| --- | --- |
| First tree | Conditional create of user-season pointer and tree meta in one transaction. On collision read the winning pointer |
| Issue or rotate link | Require current owner or open exchange host, write new purpose-scoped link and advance resource epoch. Invalidate previous epoch. Return new raw link only to issuer. Reissuing rotates, so label it explicitly |
| Submit | Recheck invite version and expiry, open window and quota. Allocate a unique server slot. Commit ornament, wish, next slot, count, version, request receipt and optional media claim together |
| Hide or remove | Check ownership, remove public ornament and private wish together, update count once and queue media cleanup if applicable. Never decrement next slot |
| Create exchange | Commit state with host as member and user membership pointer together |
| Join / pre-draw leave | Check eligibility, duplicate membership, state and group version. Mutate aggregate, pointer and any departing wishlist in one transaction |
| Save wishlist | Authorise self and writable state. Condition on live membership via state version and on the wishlist version. Reject editing during pause or after reveal |
| Draw | Check host, eligibility and open version. Assign IDs and replace aggregate once. Seal invitation by state. Lose no memberships |
| Lock / purchase | Require authenticated current giver, exact assignment revision and current group version. Commit to the same aggregate under a condition |
| Late leave | Compute repair or pause before writing. Atomically remove the member, pointer and wishlist, transfer host if needed, replace state, and save receipt. Revoke stale edge revisions |
| Read private card | Use a coherent view of membership, edge and target list. If using a two-step lookup, use a transactional reread of state plus list and revalidate the target before returning |

A public guest link must survive copying between friends. Display a fresh raw token only at issuance. If the client can no longer retrieve the link, offer an explicit replacement and warn that the older invitation will stop working. An alternative is encrypted, owner-only link recovery documented in the decision log. No plaintext link in the tree object.

## Storage discipline

- Bound the member map and name lengths. Measure the maximally populated state item in tests and stay comfortably below DynamoDB's 400 KB item limit. Keep images, long text, threads and notification history outside it. Validate proposed limits before allowing a new policy.
- Use strong reads on the base table for permission-sensitive checks. A membership pointer or eventually consistent index may locate a record but cannot authorise it. Suppress ended or revoked membership details at read time.
- Place each item's version and permission condition on the same update action. Avoid two transaction actions on one item. Handle conflict by rereading, checking intent and retrying only safe operations. Never retry a stale lock against a different edge.
- Include the idempotency receipt in the same write transaction as the effect. Scope by principal or verified invitation plus action and resource. Use a high-entropy client key per logical operation. Compare a keyed payload digest. Same input returns a minimal safe result. Changed input with same key conflicts. Recheck permissions on replay. A completed leave may replay a generic success without returning group data.
- Link issuance needs special handling. Use a deterministic keyed token derived from a high-entropy operation ID and target epoch with a server-held secret, or store a short-lived encrypted response bound to the caller. Replays return the same still-valid link. Never rotate twice.
- TTL is eventual cleanup. Enforce explicit expiration in code for links, receipts and guest grants. When a logically expired record is still stored, conditionally replace it where appropriate.
- Prefer version invalidation and refetch over per-member fanout inside a draw. If a write also needs reliable asynchronous work, persist an outbox entry in that transaction and deduplicate delivery.
- After reveal, membership and pairings are frozen. Archive state must protect private permission boundaries. A removed contribution must not reappear through cached pages, old indexes or thumbnail URLs.
