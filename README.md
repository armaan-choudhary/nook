# Nook

**A Christmas tree decorated by the people who matter to you.**

A friend follows a link, hangs a sealed wish on your tree, and sees it settle. Messages unlock at Christmas. Wrapped gifts beneath your own tree take you into private Secret Santa exchanges.

## Current Status

- **Stage:** Project brief & contract-first setup (`T00` pending)
- **Active split:** Frontend (`apps/web`) and Backend (`services/api`, `infra/`) are being built in parallel against `contracts/openapi.yaml`.

## Start Here

| What you need | Document |
| --- | --- |
| Agent & build instructions | [`docs/Nook-Dev-Pack/AGENTS.md`](docs/Nook-Dev-Pack/AGENTS.md) |
| Product & scope | [`docs/Nook-Dev-Pack/docs/01-product.md`](docs/Nook-Dev-Pack/docs/01-product.md) |
| Architecture & repo layout | [`docs/Nook-Dev-Pack/docs/05-architecture.md`](docs/Nook-Dev-Pack/docs/05-architecture.md) |
| HTTP API contract | [`docs/Nook-Dev-Pack/docs/07-api.md`](docs/Nook-Dev-Pack/docs/07-api.md) |
| Frontend direction & artwork contract | [`docs/Nook-Dev-Pack/docs/03-frontend.md`](docs/Nook-Dev-Pack/docs/03-frontend.md) · [`04-artwork.md`](docs/Nook-Dev-Pack/docs/04-artwork.md) |
| Matching & repair rules | [`docs/Nook-Dev-Pack/docs/08-matching.md`](docs/Nook-Dev-Pack/docs/08-matching.md) |
| Build tickets (FE / BE split) | [`docs/Nook-Dev-Pack/docs/12-tickets.md`](docs/Nook-Dev-Pack/docs/12-tickets.md) |
| Session status & review log | [`docs/Nook-Dev-Pack/session/STATUS.md`](docs/Nook-Dev-Pack/session/STATUS.md) · [`REVIEWS.md`](docs/Nook-Dev-Pack/session/REVIEWS.md) |

## Planned Repo Layout

```text
apps/web        Next.js (TypeScript, plain CSS) frontend
services/api    Python API & matching engine (AWS Lambda / SAM)
contracts       OpenAPI schema, JSON schemas & generated types
infra           AWS SAM templates, DynamoDB & stage config
tests           Fixtures, integration & E2E tests
art             Asset manifests & provenance
docs            Development pack & session handoff notes
```
