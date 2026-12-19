# 01 · Product and scope

Nook is a Christmas social app. A friend can visit your tree and leave a meaningful wish in under a minute. Your friends may never meet each other. A smaller group can organise a Secret Santa exchange without making you sort your whole social life into groups.

## Two independent reasons to return

**Wishes.** Someone opens a shared tree, chooses a personal ornament, writes a wish, and hangs it. The owner sees a new decoration. Christmas unlocks the message. A visitor can then create their own tree or simply leave.

**Secret Santa.** A host creates an exchange, friends join intentionally, everyone privately receives a recipient, and a wrapped gift on each member’s own tree becomes the way back. The app protects committed gifts when plans change.

Both should work if the other has zero activity. No streaks, coins, engagement quotas or public popularity ranking. A return visit should reveal something a person did, something that opened, or something useful still to do.

## Terms the whole team should use

| Term | Meaning |
| --- | --- |
| Season | A configured edition of Christmas with an opening window, reveal instant and close instant |
| Tree | One account's personal seasonal space |
| Ornament | Visible decoration representing one accepted contribution |
| Wish | A sealed text message, optionally with image, voice-note or doodle attachments, addressed to the owner of that tree |
| Wishlist | The member's practical gift ideas and preferences for one exchange |
| Exchange | A private group for a Secret Santa draw, with an agreed budget and date |
| Gift | An owner-only representation of one exchange membership on a tree |
| Lock | A giver's explicit commitment to the displayed recipient before buying |
| Reveal | The moment an owner may read a wish, or separately when a member may discover their giver |

## Delivery order

| Priority | Ship when |
| --- | --- |
| P0 · Social | Real sign-in, own tree, revocable guest link, text wishes, named or anonymous contributions, visible ornaments, owner-only timed reveal, moderation and a path to create a tree all work |
| P0 · Exchange | Host, invite, join, basic wishlist, budget, date, exclusions, private assignment, gift lock, withdrawal, repair or safe pause, and private giver reveal work |
| P0 · Integration | Each exchange appears only to its member on their own tree. Updates refresh, empty states work and two isolated browsers agree. At least one real AWS component is demonstrated |
| P1 · Personal | Optional images, voice notes and doodles attached to sealed wishes; simple anonymous questions between matched users, mailbox and live updates improve the same flows |
| P2 · Later | Optional shared postcards, year browsing, advanced ornament editing and richer scenery |

Wish media is an optional attachment to the text wish. Keep the text-only flow complete and useful when a media kind is disabled, unavailable or fails to upload. Timebox media behind the working end-to-end flows. Never expose an unfinished upload, message or share button. Support multiple seasons in the model from day one.

## Initial policy assumptions

Use one server-side, validated policy per environment and one immutable policy snapshot for relevant exchange or tree rules. See [settings](11-operations.md). Starting defaults for the team to change include a Christmas midnight reveal in Asia/Kolkata, a gift budget entered by the host in INR, 4–20 people at first draw and a minimum of 3 after repair. A private group may be smaller while forming. A purchase lock covers the recipient assignment. A purchase cannot be reversed by leaving the app. Reciprocal assignments are allowed. These are proposed product decisions.

The owner can moderate contributions without opening them. A guest can choose a display name or anonymity. Never present a guest-supplied identity as verified. A visitor can view decorations by link, with attribution withheld by default. Exchange membership confers no access to a personal tree.

## Scope boundaries

No village, avatars wandering a world, public friend graph, groups for ordinary wishes, separate tree per exchange, shopping service, shipping addresses, payments or requirement to recommend gifts with AI. No requirement to reproduce any earlier screen. Nook can be beautiful with one ornament.

## Trial questions

Can a friend contribute from a phone without help? Can the owner tell that a wish is sealed? Can a stranger with a tree link discover group names? Can two friends explain what a wish and wishlist each do? Can someone leave an exchange without the host seeing pairings? Use direct observation with consent and synthetic data. Do not collect raw wishes for analytics.
