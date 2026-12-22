# 10 · Time, refresh and live updates

## A clock contract

Store a season's intended local reveal as an IANA zone plus an unambiguous UTC instant. Resolve it on the server at creation. Freeze it on the tree. Visitors see when the owner's wish unlocks in their own locale. Exchange reveal is a separate instant selected by its host. Freeze at draw. Require a join deadline no later than reveal. Reject ambiguous local inputs until the host chooses the intended offset.

For initial setup, Christmas midnight in India on 25 December 2026 corresponds to `2026-12-24T18:30:00Z`. This is a test fixture. Shipping code reads configuration. An owner travelling across zones cannot move the release point.

- Before reveal, return only safe metadata. At equality, authorise a fresh server read. After reveal, opened state is independent of access. Guests may submit only during the configured accepting interval. Default close is the wish reveal instant.
- Use serverNow and elapsed time to display a countdown. On tab wake or clock skew, refetch. Changing the device clock must never unlock content. When offline, retry after reconnection and do not infer that the time guarantee has been met.
- Use logical time checks even when no scheduled process exists. TTL is for removing old records, never for unlocking a wish, expiring a permission immediately or enforcing an exact deadline.
- A new season creates a new pointer. Do not migrate previous wishes or exchange membership into it automatically.

## Delivery plan

**First working release.** After a write, invalidate the relevant queries. Refresh on focus and reconnect. While an active view is visible, use server-configured modest polling with jitter, backoff and rate-limit handling. Stop hidden-tab polling. No network request per animation frame. A demo using polling must be described accurately.

**Live enhancement.** Use a private Supabase Realtime broadcast channel scoped per authorized account (`nook:<sha256(sub)>`). Publish only an opaque nonce from the API after a successful commit using the server-side service-role key. Restrict subscriptions via the `realtime.messages` RLS policy. A guest session can continue using the visitor endpoint. The change hint is never an authorization grant.

Illustrative event structure for an owner-scoped channel only.

```json
{"eventId":"ev_demo","kind":"TREE_CHANGED","resourceId":"t_demo","version":8}
```

| Situation | Reconciliation |
| --- | --- |
| New ornament | Read safe metadata and animate unseen stable IDs once |
| New exchange or departure | Refresh own memberships. Evict stale gift and private views |
| Group version changes | Revalidate immediately and hide stale private information until confirmed |
| Duplicate or old event | Ignore when same or older revision is already applied |
| Missing range, disconnect or resume | Rebuild view from authoritative snapshot and resubscribe |
| Conflicting response arrives late | Reject stale revision or an earlier principal's response even if the request succeeded |
| Scheduled release | Refresh on eligibility, never ship message data via push |
| Send failed after successful persistence | Use polling recovery. Add an outbox if durable delivery is required |

Live subscriptions can outlast membership changes. Publish private updates only to entitled accounts at dispatch time. Disconnect or invalidate stale access where supported. Even if a hint leaks, a former member must not fetch the resource. No client publishes membership or gift-state events directly.

## Gentle retention

New contributions, real messages, eligibility to open something and changed responsibilities are the signals worth surfacing. Support unread markers in the right audience. Do not fabricate visits or expose when a particular giver read their assignment. External notifications require separate opt-in and appropriate sending authorisation.
