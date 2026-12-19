# 02 · Journeys and behaviour

Design a small number of connected interactions. Screen boundaries remain open.

## A · First visit as owner

1. Authenticate. Resolve the current season from the server. Create or retrieve the account's tree idempotently. Collect only the display information needed.
2. Give the first owner a meaningful action even with zero contributions. The tree is a real empty tree. Never insert fictional social activity.
3. Offer a tree invitation through the platform share sheet with a copy fallback. Explain what the link grants. Owners can rotate or disable it.
4. On return, load current contributions and private exchange memberships separately. Show the owner which wishes have arrived and what can be opened. A failed request should give a retry, never an empty overwrite.

## B · A friend's link

1. Resolve an opaque tree link without a login. Return a public projection even if the viewer is signed in. A broken or revoked link gets an unobtrusive recovery route.
2. Offer an ornament from the current catalogue, a short text wish, optional image, voice note or doodle when enabled, and an optional guest name or anonymous mode. State who can read the message and when. Avoid collecting email for this. Text-only contribution must always remain available.
3. Preview the complete contribution, including optional attachments. Do not expose the draft to other viewers. Confirm once. Preserve text and attachment selections on recoverable network failure in memory. Reuse the same operation key for a retry of unchanged content.
4. Wait for persistence before celebrating. On success, show which ornament was added and a route to make a personal tree. If creation requires auth, never carry the original message into a new account.
5. Sharing a link does not automatically subscribe someone to other trees. No forced reciprocal invitation.

## C · Opening a wish

An ornament can be revisited before Christmas. Show permitted sender metadata and the owner's local release time. At the boundary, recheck with the server. An unread wish becomes readable only to its owner, on explicit open; enabled attachments open with the wish. An anonymous wish remains anonymous. Later opens remain possible unless the owner removes it. A visitor never receives the body or attachments, even after Christmas.

## D · Creating a Secret Santa

- A signed-in host enters exchange name, budget, date/time, optional joining deadline and selected season. Confirm currency, timezone and shipping expectations in human terms. The host joins as a participant.
- Share an exchange invite distinct from the tree link. A guest gets only a minimal preview before sign-in. Preserve the intended join across login without storing the invitation in a redirect URL. Confirm join explicitly.
- Members enter suggested gifts, sizes or dislikes if desired. No postal addresses or required phone numbers. Each member owns their wishlist. Empty is allowed.
- The host sees the roster and can add symmetric exclusion pairs before drawing. If a valid draw is impossible, leave the group open. Ask the host to revisit restrictions without suggesting a particular match.
- After draw, members can intentionally reveal their own recipient, view that person's wishlist and lock the current assignment before buying. A fresh group invitation cannot reopen membership.
- At the configured exchange reveal time, each active participant may see their own giver. Never display a complete graph or silently publish pairings.

## E · When someone leaves

Before draw, remove the participant and obsolete exclusions. After draw, apply [the repair rules](08-matching.md). Pause if a lock, minimum size or exclusion blocks repair. In a pause, access to pairings and shopping actions is suspended. Give a neutral group explanation. Members who need to switch get a private update. No public message should identify affected givers. Do not send any message externally on behalf of users.

When the host leaves, transfer host permissions deterministically to the earliest remaining member, breaking ties by stable member ID. End an empty group. Notify the successor without showing previous matches. A paused group may be ended and replaced with a fresh group after coordination.

## F · Entry points and privacy

| Context | What may surface | What must stay hidden |
| --- | --- | --- |
| Guest tree | Owner's chosen display name, public tree appearance (including optional pet name), decorations, invitation availability | Contributions' bodies, group names and counts, profiles, author IDs, owner controls |
| Own tree | Sender label if permitted, reveal state, own exchange gifts | System-wide rosters, other givers, premature message contents |
| Exchange preview | Group name, optional gift challenge, date, budget, join availability | Roster, exclusions, wishlists and assignments |
| Member | Group roster with chosen names, own actions and state | Unrelated private trees, other members' shopping activity or messages |
| Host | Member rights plus exclusions and administrative actions | Everyone else's private drawing results |
| Former member | A neutral result of their leave operation | Group and thread access including stale links |

## Failure conditions to design alongside the happy path

No active season, invalid invite, expired sign-in, empty catalogue, full tree, slow image, offline submit, duplicate submission, ambiguous timeout, stale lock, paused exchange, deleted wish, failed upload, new message after a repair and no exchange yet. Every recoverable case should have a clear next action, in plain language.
