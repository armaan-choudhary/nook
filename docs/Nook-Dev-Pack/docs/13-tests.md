# 13 · Verification plan

This is a test specification. Mark actual results in [STATUS](../session/STATUS.md). A passing screenshot alone is insufficient for permissions and concurrency.

## Fixtures and tools

Use names and controlled clocks from isolated test data. Keep two browsers or browser contexts with independent cookies plus a clean guest. Generate at least six accounts for exchange testing. Give every private field a distinct sentinel string and scan responses, initial HTML, caches, event payloads, error bodies and captured logs for disallowed strings. Test deployed token validation separately from simulated principals.

## Acceptance matrix

| ID | Action | Expected evidence |
| --- | --- | --- |
| TST01 | Race two initial owner requests | One active seasonal tree and same pointer |
| TST02 | Visit with a valid tree link, then a group token and a revoked link | Only first grants a guest projection. No group metadata |
| TST03 | Retry submission after lost response, then reuse key with edited text | One decoration, same receipt, conflict for changed payload |
| TST04 | Concurrent guest submissions at capacity | Count never exceeds configured cap. No orphan wish or duplicate slot |
| TST05 | Send anonymously and with forged identity fields | Owner receives no sender identity for anonymous. No verified badge for guest-supplied names |
| TST06 | Set device date forward, inspect network and call wish endpoint | No body or image access before stored instant |
| TST07 | Read at release minus 1 ms, equality and plus 1 ms | Denied then allowed twice for owner. Visitor and other account denied throughout |
| TST08 | Remove an unopened wish and replay visit | No visible decoration, no new private access, cleanup scheduled |
| TST09 | Reach cap, throttle, submit bad style and submit script-like content | Controlled errors or safe plain text. Draft survives recoverable failure |
| TST10 | Create two exchanges, join twice, use expired link, join after draw | Two private gifts, one membership each, late operations fail |
| TST11 | Request another wishlist or private card as host, visitor, ex-member | Only explicit own card or self-list allowed. No graph or unrelated data |
| TST12 | Draw impossible and valid groups, then double-submit draw | No partial result, then one durable complete draw |
| TST13 | Trigger the documented six-person repair | Two changed assignments, three locked unchanged, removed principal denied |
| TST14 | Leave with a lock on either incident edge | PAUSED, membership removed, no shopping, neutral explanation |
| TST15 | Concurrent lock and departure using same version | At most one commits at that version. Retry cannot lock a substituted recipient |
| TST16 | Two withdrawals, host exit and minimum-size failure | Serialised mutations, authorised successor, safety pause as appropriate |
| TST17 | Reuse old invite and old message thread after repair | No joins or previous recipient access, no message migration |
| TST18 | Reveal and exchange in different timezones | Server boundaries remain independent and each user sees only their own giver |
| TST19 | Suspend tab, lose connection, reorder invalidations, resume | Accurate final view, no replayed celebration or stale private data |
| TST20 | Switch accounts during a private response, then use Back | No earlier user's content, private in-memory state cleared |
| TST21 | Replace locale, provider URL, tree appearance catalogue, ornament catalogue, reveal date and art manifest | No component edits. Unsupported old appearance art falls back safely. No sample names or default group count in bundle |
| TST22 | Enable optional image, voice-note and doodle flows | Pass every media check in [trust](09-trust.md), including upload-grant reuse, MIME spoofing, duration/size limits, reveal gating, unavailable originals and raster-only doodles |
| TST23 | Production startup with local-only options | Configuration rejected. No clock or identity bypass route |
| TST24 | Guest mode on a signed-in owner's own share link | Same guest response as anonymous. No private gifts in sharing or previews |
| TST25 | Save a customized tree, reload as owner, then visit from another browser | Appearance persists in the tree record and matches in both owner and guest projections; stale tree version conflicts; unknown asset IDs, anchors, extra fields, duplicate decor IDs, URLs and oversized pet names are rejected |
| TST26 | Create an exchange with each suggested challenge and a custom challenge | Challenge round-trips in member detail and invite preview, custom text is bounded and rendered as text, it never changes matching constraints, and it is absent from tree guest responses |
| TST27 | Attach each supported wish-media kind, retry a submit, remove an unopened wish | Only approved media IDs can be claimed once; retries create no duplicate objects; no bytes or URLs appear before reveal; deletion revokes reads immediately and queues cleanup |

## Matching property tests

For randomly generated small rosters, generate exclusions, enumerate valid permutations independently and compare feasibility. Sample an initial valid permutation, lock a subset and remove one member. Enumerate all remaining feasible solutions that respect locks. For each compute the number of surviving givers assigned a different recipient. Assert solver output has minimum cost, or pause if policy or infeasibility dictates. Test all small cases within a bounded CI budget. Keep large cases for invariant checks. Shrink and save failing fixtures.

| Special input | Expected |
| --- | --- |
| A and B can each draw only C | No full assignment even when no giver has an empty neighbour list |
| Prior giver and departed member drew one another | No self-loop shortcut. Find another path or pause |
| Locked giver remains a valid recipient for a new giver | Preserve only the locked giver slot and its target recipient slot |
| Direct shortcut allowed | Exactly one surviving giver changes |
| Identical seed supplied to the test-only random adapter | Reproducible result. No seed accepted from production clients |

## Browser and usability checks

- Try a narrow phone viewport, a larger phone, desktop and landscape. Verify on actual mobile hardware if available. Record browser versions, network profile and device limits. Emulation is not a physical-device result.
- Test no ornaments, one, the boundary between density modes and configured maximum. Check zero, one and several exchange groups, long translated names, large text, failed image fetch and a missing old variant.
- Keyboard-only, screen reader names, reduced motion, zoom, target sizes, focus restoration, offline retry, slow network and no native share support. Ensure decorative assets neither read aloud redundantly nor capture action taps.
- Measure initial transferred image bytes, time to first useful action and idle work. Start with a provisional goal of a usable interaction within three seconds on an agreed midrange phone and throttled network. Measure and adjust. Avoid treating a desktop lab score as a promise.
- Give a fresh guest the invite link and no directions. Record whether they can complete a wish in about a minute. Use no genuine private content in the test evidence.

## Release gate

Block on assignment corruption, private leakage, unprotected media, duplicate effects, broken guest submission, missing server release checks, blocked core mobile actions, failed build or a false deployment claim. Omit incomplete optional features. Record check, environment, timestamp, evidence and remaining risk.
