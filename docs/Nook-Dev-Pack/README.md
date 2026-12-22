# Nook · Development pack

**A Christmas tree decorated by the people who matter to you.** A friend follows a link, hangs a wish and sees it settle on your tree. The message opens at Christmas. A wrapped gift below that same tree takes you into a private Secret Santa exchange.

**Resuming development?** Read the [project handoff](../../HANDOFF.md) first. It records the working implementation, evidence, remaining tickets and local setup. The original build brief below is for a new workspace.

## Start in two places

1. Extract this folder into the intended repository or workspace. For an existing repo keep these documents together under a subdirectory if filenames would collide. Do not overwrite an existing agent policy. Point your coding agent at [START_HERE.md](START_HERE.md) and [AGENTS.md](AGENTS.md).
2. Hand [NANO_BANANA.md](NANO_BANANA.md) directly to the asset generator. It stands alone. Begin with the calibration batch while the agent builds the first end-to-end flow.

For the first review, try the anonymous link in a signed-out browser. Hang a wish, then view the tree as its owner. The ornament should be visible and the message inaccessible even in the network response. The next review is a real private draw followed by a dropout.

## Where decisions live

| If you need to know… | Read |
| --- | --- |
| What are we building, for whom and where do we stop? | [Product](docs/01-product.md) |
| What can each person see or do? | [Journeys](docs/02-journeys.md) |
| How much design freedom does the agent have? | [Frontend direction](docs/03-frontend.md) |
| Where do images, placement and motion come from? | [Artwork contract](docs/04-artwork.md) |
| Which services own what? | [Architecture](docs/05-architecture.md) |
| How do we store and mutate state? | [Data](docs/06-data.md) |
| What requests and responses must agree? | [HTTP API](docs/07-api.md) |
| How do draws, exclusions and repairs work? | [Matching](docs/08-matching.md) |
| How do we handle release times, privacy and abuse? | [Trust and safety](docs/09-trust.md) |
| What happens on refresh, reconnect and reveal? | [Sync and time](docs/10-sync.md) |
| How do we run locally and deploy on Supabase + Netlify? | [Operations](docs/11-operations.md) |
| What should the agent do next? | [Build tickets](docs/12-tickets.md) |
| How do we implement the backend from scratch? | [Backend implementation plan](docs/16-backend-plan.md) |
| What proves it works? | [Test plan](docs/13-tests.md) |
| What should the frontend know about wish media? | [Frontend wish-media handoff](session/FRONTEND_WISH_MEDIA.md) |
| How do we tell the story in under three minutes? | [Demo and submission](docs/14-demo.md) |
| What did we assume and which references matter? | [Decision log and sources](docs/15-decisions.md) |
| What actually happened during the last session? | [Progress](session/STATUS.md) · [Review log](session/REVIEWS.md) |

## Working agreement

The product identity, privacy rules and behaviour are specific. The visual implementation is intentionally open. First-pass limits, infrastructure choices and timing defaults are recommendations, editable in one place. Examples in this pack belong in tests and development fixtures only. The app should make sense even when the first user has no friends, no messages, no exchange and no uploaded assets.
