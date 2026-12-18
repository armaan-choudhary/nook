# Instructions for agents working on Nook

## Read before work

Respect the user's latest directions and applicable repository instructions. Read the [product](docs/01-product.md), current [status](session/STATUS.md), and relevant [ticket](docs/12-tickets.md). Work from actual files and versions. If a previous Pinepost or Nook proposal appears in the workspace, treat it as history. This pack establishes the current direction. Never fold the old village, three-dimensional navigation or group trees back in by default.

## Guardrails for this build

- One identity can own a personal tree per season and join multiple independent exchanges. Someone can send a wish without signing up.
- Keep personal Christmas wishes and practical gift wishlists separate in storage, permission checks and UI meaning.
- Private assignment, release and purchase rules live on the server. No client bypasses. Never log or persist a raw private response for debugging. Use synthetic data in tests.
- Treat guest input, uploaded files, generated metadata and links as untrusted data. Validate them against the relevant contract.
- Visual direction stays open. Data, content, art and behaviour must be independently replaceable. Build the actual product alongside feedback. Avoid spending the first session creating a design system or empty scaffolding.
- Keep implementation proportionate. Prefer the smallest working vertical slice. Mark optional work separately. Each visible action should work or be withheld until it does.
- Preserve unrelated work. Inspect git status, current branch and configured remotes. Do not reset, clean, force-push, commit secrets or rewrite dates. If git is absent, report that fact. Scope any new repo to the project. Verify branch, commit and remote separately when applicable.
- Never use a production backdoor, fixed assignment or client clock override to stage a demo. Use the isolated development harness in the test plan.
- Use the project's package manager and lockfiles. Record versions actually tested. Avoid adding unneeded frameworks. Prefer small modules with clear boundaries, typed inputs, lint, type checks and tests.
- Keep secrets outside source control, including the pack and session notes. Obtain appropriate authorisation before spending, publishing or making irreversible external changes.

## Every completed slice

1. Confirm the acceptance cases and write a failure test for the most consequential risk.
2. Implement through the actual handler, domain, persistence and user interaction where applicable. Close gaps between client and server contracts.
3. Run focused checks, then the relevant broader gates. Check a narrow viewport and keyboard access for UI changes. Capture evidence using synthetic accounts.
4. Report ticket, user-visible outcome, checks run and failures, files changed, local vs remote status and the next risk. Update [STATUS](session/STATUS.md). A skipped check stays unverified.
5. Continue with the next unblocked ticket. A missing credential can block cloud verification while local work proceeds. A missing illustration should never block testing the wish flow.

If product behaviour and an example conflict, follow the product and privacy requirements, record the discrepancy and fix the example. A proposed visual treatment remains replaceable until the user accepts it.
