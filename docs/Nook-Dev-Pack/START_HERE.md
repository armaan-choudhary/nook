# Nook · First build session

Copy the block into a coding agent at the root of the extracted pack. Keep this file beside the other documents.

```text
Build Nook, a mobile-first Christmas social web app. Use this pack as your project brief. Read AGENTS.md, README.md, session/STATUS.md, docs/01-product.md and docs/12-tickets.md first. Follow existing workspace instructions. Inspect the actual repo and current branch before editing. Work in a new project directory if the surrounding workspace contains unrelated work.

The core experience is one personal tree per season. Each guest can hang a sealed wish through a share link. Each private Secret Santa group has a gift beneath the owner's tree. Both features must work independently and together. Keep the UI exploratory. Read docs/03-frontend.md and docs/04-artwork.md before any frontend work. No hardcoded sample people, UI lists, coordinates, dates, room counts, copy, asset paths, limits or service URLs in components. Keep examples in opt-in development fixtures. Use a runtime catalogue and server data. Do not reproduce a screenshot.

Start with the earliest incomplete ticket and its referenced contracts. Work in testable end-to-end slices. Give me something I can try early, then continue independent engineering while I give visual feedback. Use an unobtrusive functional fallback if the art or cloud environment is unavailable. Never replace real domain logic with a demo shortcut. Keep Supabase + Netlify integration verifiable.

Implement and run checks, don't stop at a plan. At every checkpoint report actual evidence, how to try it, assumptions, unresolved issues and the next ticket. Keep session/STATUS.md current and add significant decisions to session/REVIEWS.md. Never fabricate build results, remote state, deployments or CI. Do not publish, provision chargeable infrastructure, submit or contact anyone without applicable authorization.
```

## Resume in a new session

Start with the [project handoff](../../HANDOFF.md). Preserve the local implementation, including untracked files.

```text
Resume Nook. Read the repository root HANDOFF.md, then the development pack AGENTS.md and session/STATUS.md, inspect the real working tree, and reconcile claims against files and tests. Check session/REVIEWS.md for the latest user decisions. Continue the earliest incomplete dependency in docs/12-tickets.md. Preserve working features, private data boundaries and local edits. Report the evidence for this run separately from inherited results.
```

## A useful first design checkpoint

Show one first-time visitor and one returning owner on a phone-sized screen with clearly identified fixture data. Demonstrate how each knows what to do, how the same tree changes after a wish, and how an exchange remains private. Ask for visual feedback on the part that is genuinely undecided. Continue the matching and contract work while the design evolves.
