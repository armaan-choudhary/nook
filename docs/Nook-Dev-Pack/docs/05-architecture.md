# 05 · System architecture

Use a single repository and a modular Python service deployed with AWS SAM. Keep the matching engine, permissions and time policy free of AWS and browser dependencies. One deployable API is enough for the first release. Prefer adding background work only where it has a concrete job, such as media sanitisation.

```mermaid
flowchart TD
  Web["Next.js client"] -->|sign in| Auth["Cognito"]
  Web -->|public and protected HTTP| Gateway["API Gateway"]
  Gateway --> API["Python Lambda"]
  API --> State[("DynamoDB")]
  API -->|optional media| Media[("Private S3")]
  Web --> Art["CloudFront artwork"]
  Art --> Public[("Art S3 origin")]
  API -. optional event .-> Sync["AppSync"]
  Sync -. refresh hint .-> Web
```

## Responsibilities

| Boundary | Responsible for | Excludes |
| --- | --- | --- |
| Web | Interaction, accessibility, share flow, rendering, safe in-memory state | Authorisation, draws, trusting local clock |
| Identity | Cognito sign-in and scoped access token | Exchange membership decisions |
| Gateway | HTTPS routes, JWT validation on protected requests, limits, allowed origins | Field-level visibility |
| Python service | Explicit public, owner, member and private projections, use cases, transaction conditions | Raw table objects crossing to browsers |
| Persistence | Durable user partitions, trees, exchange state and transactions | UI decisions |
| Optional push | Resource-scoped invalidations | Secret messages, recipient IDs or unrestricted subscriptions |

## Practical repo shape

- `apps/web` holds routes, components, presentation tokens, message catalogues, the typed API adapter, safe state and the optional renderer.
- `services/api` holds transport, principal resolution, policies, use cases, matching and storage adapters. Give each use case tests at the domain and handler layers.
- `contracts` holds the authored OpenAPI definition, JSON schemas, generated types and compatibility tests. Generate clients or types from a single reviewed schema.
- `infra` holds SAM, scoped roles, stage parameters and deployment instructions. `art` holds manifests and provenance, with large working masters outside the shipped app.
- `tests` holds synthetic fixtures, integration tests, E2E scenarios and an isolated demo seeder. `docs` holds decisions, runbooks and evidence. Preserve an existing layout where suitable.

## Current frontend integration boundary

The implemented web client is the concrete wire reference for backend work: [the typed DTOs](../../../apps/web/src/contracts/api.ts) and [the HTTP adapter](../../../apps/web/src/api/client.ts). They are hand-authored, not generated. There is no `contracts/openapi.yaml` in the current checkout yet; create it before wiring a live service, then add compatibility checks against the existing adapter so request paths, headers, and response fields stay aligned.

The current client already persists owner-selected tree appearance through `PATCH /trees/{t}` and reads it in both owner and guest tree projections. Treat appearance as public tree state, validate it against the shipped customization catalogue, and keep it in durable tree storage so a guest on another device sees the same tree. The local fixture adapter's browser storage is only a development stand-in.

Winter sky, snowfall, radio station, volume, light toggling and chime preferences are currently browser-local presentation settings. They do not belong in the profile, tree or a backend endpoint. The gift challenge is different: it is optional exchange data submitted at creation and shown in member detail and invite preview. See [the API contract](07-api.md).

## First technical choices

Use Next.js with TypeScript, plain CSS and a small typed data adapter. Prefer thin query state with explicit invalidation. Use Zustand only if independent views need shared transient state. Do not duplicate the database in a global store. Choose a client-only renderer boundary if using PixiJS; keep meaningful server or early HTML available.

Use a static-capable app shell and stable client routes for invite flows. Resolve the share token client-side from a URL fragment and exchange it through a POST body. Never interpolate a real token into telemetry, path examples or Open Graph metadata. A dynamic Next.js origin is optional. T07 uses Next static export, a CloudFront function for direct routes and separate private S3 origins for the web and artwork. See [hosting and rollback](../session/T07.md).

One HTTP API authorises all mutations. Begin with refresh on focus and modest polling while visible. Add AppSync only after correctness across tabs is proven. A Lambda write to DynamoDB alone does not emit a GraphQL subscription. Provide an explicit authorised publish path and retry or reconciliation. See [sync](10-sync.md).

## Three paths to trace

**Guest wish.** Resolve a revocable invitation → obtain public decorations and rules → validate the contribution server-side → commit metadata, sealed text, count and idempotency together → return a public receipt → invalidate the owner's safe view.

**Exchange.** Resolve signed-in identity → check current membership and exchange version → compute a complete candidate in memory → conditionally commit the new aggregate and related pointers → return an audience-safe projection → notify with a refetch hint.

**Reveal.** Authenticate → read the authoritative tree or exchange → enforce role, membership, current state and UTC instant → return an explicitly constructed private response with no shared caching. No scheduled rewrite of all items at midnight.

## Local parity and tradeoffs

A local identity adapter, injected clock and transactional repository may run under an isolated development command. Use the same application handlers and validators as production. Assert that cloud builds reject development login, fixed seeds and clock injection. Exercise the DynamoDB adapter in integration testing before claiming parity.

DynamoDB suits direct lookups and a small bounded draw. A larger unbounded group model, reporting workload or cross-group rules would justify revisiting the storage tradeoff. The default favours a simple conflict model over premature partition optimisation.
