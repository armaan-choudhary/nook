# 15 · Decisions, tradeoffs and references

## Confirmed direction from the product conversation

- Nook is a Christmas social app inspired by the feeling of Zola. Friends decorate one personal tree per season. Wishes and private Secret Santa groups coexist. No multi-tree village.
- Ornaments hold wishes and wrapped gifts represent private exchanges. Joining a group is an explicit action. The host never gets a master list of assignments.
- Aim for a warm, intuitive and modular illustrated experience on mobile and desktop. Frontend design evolves alongside the builder. No rigid screenshot or hardcoded client content.
- The project targets Winter Hacks. Treat the listed problem of repairing restricted draws as a first-class demonstration.

## Proposed defaults that may change

| Decision | Why it is a useful starting point | Revisit if |
| --- | --- | --- |
| Guest wishes, signed-in owners and group members | Makes writing a wish quick and private exchange rights durable | Abuse requires stronger contributor verification |
| Quiet guest projection with no exchange metadata | A shared link may travel beyond the intended audience | Explicit owner-approved social visibility is requested |
| One signed-in account per membership | Simple protection for private assignment retrieval | A verified guest identity strategy is designed |
| Server-side release in owner zone | Every contributor knows when the owner may open the wish | Product adopts a single global instant |
| 4–20 initial members, minimum 3 remaining | Small groups suit this demo. Very small groups make inference easy | Bigger groups require new performance and privacy tests |
| Lock before purchase | Avoids silently changing a committed gift | Additional cancellation or consent workflow is designed |
| Python Lambda with bounded DynamoDB state | Conditional commits make conflicts explicit | The roster or constraints no longer fit the bounded model |
| DOM and plain CSS first, optional PixiJS | One tree may need only lightweight layered art | Profiling or a desired gesture demonstrates a need |
| Refresh first, optional AppSync | Avoids coupling correctness to a socket | Stronger presence or instant delivery becomes necessary |
| Text first, private cleaned image/voice/doodle attachments next | Keeps sealed-content enforcement testable while adding personal media | Upload protection, format limits and reveal-time access are proven |

Ask for new decisions only when they block a meaningful next action. Otherwise proceed with the narrow reversible choice and record it. Examples and proposed limits belong in settings or tests. Replace any assumption superseded by user feedback.

## Primary references

| Topic | Source and application |
| --- | --- |
| Winter Hacks | [Listing](https://www.wemakedevs.org/aws/winter) and [tour rules](https://www.wemakedevs.org/aws/rules) for eligibility, deadlines, demo and credits |
| Access | [HTTP API JWT authorisers](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-jwt-authorizer.html) and [Cognito PKCE](https://docs.aws.amazon.com/cognito/latest/developerguide/using-pkce-in-authorization-code.html) for identity handling |
| Concurrency | [DynamoDB conditional versioning](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/BestPractices_ImplementingVersionControl.html) and [transactions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html) for lock and repair writes |
| Data limits | [Constraints](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Constraints.html), [read consistency](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.ReadConsistency.html) and [TTL](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html) for item boundaries, access and expiration |
| Media | [S3 presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) and [OWASP upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) for immutable media and validation |
| Live updates | [AppSync subscriptions](https://docs.aws.amazon.com/appsync/latest/devguide/aws-appsync-real-time-data.html) for publishing and subscription authorisation |
| Web settings | [Next.js environment variables](https://nextjs.org/docs/app/guides/environment-variables) for browser-visible deployment settings |
| Algorithms | [Columbia matching notes](https://www.columbia.edu/~cs2035/courses/ieor6614.S16/matching.pdf) for alternating paths and symmetric difference |

These links explain underlying mechanisms. Nook-specific policies, effort estimates and acceptance targets are project proposals. Verify SDK versions and deployment constraints at implementation time.

## T00 local baseline · 2026-12-19

- The public API policy starts at 4–20 members for first draw. The proposed repair floor remains 3. The opt-in fixture and older operations example may still use 3 for first draw. Align them when integrating exchanges.
- Use the configured Asia/Kolkata season zone for the initial local season. The UTC instants live in the public policy file. Freeze release times when creating trees in T01.
- OpenAPI includes four optional wish media operations because the web adapter now exposes them. Keep them unregistered in SAM and all media flags false until T09a. A direct storage PUT is outside the Nook HTTP API.
