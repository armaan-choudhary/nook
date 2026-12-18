# 08 · Private draw and minimum-change repair

The engine accepts validated domain objects and an injectable random source. It returns a complete candidate or a typed failure. It owns no network, database, notifications or presentation. Production uses a secure system randomness source. Tests may supply a deterministic order.

## Model

Represent each active member twice, once as a giver and once as a recipient. One allowed edge means the giver can draw that recipient. Remove self edges and both directions of every exclusion. Normalise IDs and deduplicate exclusions. Reject unknown members and self-exclusions. Reciprocal gifts remain possible unless excluded. This model permits multiple cycles.

A valid result is a bijection over the current roster. Every giver has exactly one recipient. Each recipient appears exactly once. Every edge is allowed and every locked pair is preserved. Revalidate these properties before persisting any draw or repair.

## Lifecycle

| Phase | Permitted behaviour |
| --- | --- |
| OPEN | Invite, join until deadline, leave, adjust exclusions, edit own wishlist, end or draw |
| DRAWN | No new members or exclusions. View own card, lock, mark purchased, leave with repair. Wishlist may update until reveal, with clear notice that a gift may already be committed |
| PAUSED | Revoke shopping, assignments, reveal and messaging. Further departures remove access while remaining paused. Host can end it |
| REVEALED | Derived when a drawn exchange reaches revealAt. Freeze graph. Active members may see their own giver and their own outgoing gift |
| ENDED | No participant reads of old pairings. Membership lists remove gift shortcuts. Do not auto-start a replacement |

A revoked invitation, late browser tab or duplicate action must not reopen a phase. Refuse a draw after revealAt. Joining closes at the configured deadline or actual draw, whichever comes first. An open group that reaches revealAt without a draw becomes expired for trading, allowing only cleanup.

## First draw

1. Validate host, version, time, roster bounds and exclusions. Snapshot the exact roster and policy. Check for obvious empty neighbour sets. This quick check alone is insufficient.
2. Randomise giver and permitted-neighbour order once for this attempt. Build a maximum bipartite matching by growing one augmenting path per unmatched giver. An occupied target can be reassigned through an alternating path.
3. If the result has fewer pairs than members, return DRAW_IMPOSSIBLE and keep OPEN. No provisional names or partially committed draw.
4. Validate the result, generate independent opaque edge revisions, initialise locks to false, then save the aggregate conditionally. Send only an availability signal. The host has no privileged assignment endpoint.

Sequential augmenting searches are adequate for the proposed small group limit. Upper bound O(VE). Random traversal varies outcomes but does not guarantee uniform sampling across all valid draws. Do not advertise uniform randomness or collusion resistance.

## One departure after draw

Assume one departure per committed mutation and otherwise unchanged constraints. Denote the departing person by d. The current giver to d is p. The recipient of d is q. They may be the same person if there was a reciprocal pair.

```text
repair(state, d):
    verify active, drawn, before reveal, version current
    p = inverse(state.match)[d]
    q = state.match[d]
    remaining = members without d
    if too few remaining or locked[p] or locked[d]:
        return paused_state_without_member_access(d)
    candidate = match without the outgoing edges of d and p
    fixed = remaining locked edges
    omit their giver slots and their recipient slots from search
    queue = [giver(p)]
    mark start visited
    while queue nonempty:
        g = dequeue()
        for r in permitted nonfixed recipients of g:
            skip the current matched edge and any visited recipient
            record predecessor of recipient(r) as giver(g)
            if r is q:
                flip edges along the reconstructed alternating path
                validate full candidate including fixed edges
                return changed_state(candidate)
            g2 = giver currently matched to r in candidate
            if g2 is unvisited:
                record predecessor of giver(g2) as recipient(r)
                mark and enqueue giver(g2)
    return paused_state_without_member_access(d)
```

Keep visited sets separate for the two roles. Mark recipients when first discovered. Copy the path before updating maps. Replace forward and inverse edges consistently. A locked giver can still receive a different giver. Only the fixed endpoints in their specific roles are reserved.

**Why it works.** Removing d leaves one unmatched giver and one unmatched recipient. The difference between the partial matching and any full repair contains a connecting augmenting path plus optional cycles. Extra cycles cannot reduce the number of changed givers. Each additional matched edge traversed changes one more surviving giver. Breadth-first search therefore minimises changed surviving assignments under the stated assumptions. Search costs O(V+E).

## Commit semantics

- Persist membership removal, successor host, obsolete wishlist deletion, aggregate, request receipt and any required indexes atomically. An unsuccessful repair still removes the departing person's access and commits PAUSED. Never expose a partial graph. A paused record contains locked commitments needed for support or cleanup only, with no normal pairing access.
- Preserve existing revisions for unchanged edges. Replace revisions and close old private threads for changed edges. Discard any draft notification naming an old recipient. Mark only affected active givers for review.
- A lock binds the giver to the exact visible revision before purchase. A purchase requires a lock. No silent unlock. If a concurrent membership change wins, reject the stale request. Refetch before another explicit confirmation.
- Serialise simultaneous departures with version checks. Recompute each successful request from the latest state. This has no global optimality guarantee across a batch. If batch withdrawal is added, use minimum-cost full matching with unchanged edges costing zero, changed edges one and forbidden edges absent. Validate fixed pairs first.
- A paused group gets a neutral explanation. Do not identify lock holders or blame a specific pair. No algorithm can undo a reveal that someone already saw.

## Verified example for automated tests

Fictional labels only. Exclude Aanya and Meher in both directions. Lock Meher, Riya and Ishaan as givers. Kabir leaves.

| Giver | Before | After |
| --- | --- | --- |
| Aanya | Kabir | Riya |
| Kabir | Meher | Removed |
| Meher | Dev | Dev |
| Dev | Riya | Meher |
| Riya | Ishaan | Ishaan |
| Ishaan | Aanya | Aanya |

The shortcut Aanya to Meher is forbidden. Two givers must change. Of 120 permutations over the five remaining people, only one obeys these locks and exclusions. Also locking Aanya's original purchase must pause. Removing the exclusion instead, with only the original three locks, permits a one-change repair.

Never show this table in the host UI. Seed this state in an isolated test setup to show a real repair. For more fixtures compare the search against an independent exhaustive oracle for small groups. Do not require a particular choice among equally optimal valid answers.
