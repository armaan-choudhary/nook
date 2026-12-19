# 03 · Frontend direction, deliberately open

**Aim for the feeling of coming home to a small change somebody made for you.** Warm, quiet, personal, easy to understand on the first visit. Zola's evolving shared sky is the emotional reference. The personal Christmas tree gives Nook its own identity.

## The few things to protect

- An owner should recognise their tree before needing to read instructions. Wishes feel attached to ornaments. A wrapped gift takes its owner to a particular exchange.
- A friend arriving by invitation should know how to contribute without learning the whole app. Let the gesture feel special. The act of sending stays quick.
- Image, voice-note and doodle attachments are optional additions to a text wish. Keep text-only submission easy, gate each media kind by server capability, and provide accessible preview, playback and drawing controls.
- The same experience should feel intentional when nearly empty and when full. Leave room for the artwork and human messages. Avoid invented activity, arbitrary urgency and decorative clutter.
- Protect intimacy. Give the owner control over when to open something private. Let the recipient linger or skip any reveal animation. Keep invitation previews safe.

## What the builder can explore with the user

Choose composition, typography, palette, illustration density, spacing, transitions, navigation, interaction surfaces and how much of the season to show at once. Explore different treatments before committing to a visual system. A fixed-view 2.5D illustration assembled from layers is a starting point. A single delightful action is worth more than many animated props.

No approved screenshot, pinned screen count, required viewport coordinates, mandatory arrangement of controls or fixed icon family exists. Prior images express mood. The app is still successful if the visual treatment changes during development.

## What belongs outside components

| Varies with | Source of truth |
| --- | --- |
| Person, links, tree, wishes, gifts, unread status, roles | Authorised API responses |
| Season, dates, reveal, supported currencies, limits, capabilities | Versioned public policy plus per-resource server fields |
| Button labels, plural forms, errors, hints and spoken descriptions | Message catalogue keyed by intent and locale |
| Artwork, variants, placement anchors, density modes, fallback IDs | Validated scene manifest |
| Type, space, motion, colour, surface styling | Replaceable semantic tokens in plain CSS |
| API origin, auth issuer and asset base | Validated deployment configuration |
| Story examples | Isolated development fixtures or test setup |

Use real loops and stable IDs. No in-component sample data, inline UI copy, files named in components, magic coordinates, baked names in images, array-index identity, inferred roles or time checks based on Christmas literals. Keep design tokens and catalogue defaults authored in configuration. A missing required API origin must be reported clearly. Never silently switch to demo data.

## Small interaction contract

A view receives a minimal model and emits intentions such as inspect ornament, submit wish, open exchange or request share. Keep requests and mutations in typed application services. Rendering receives display-safe data. Keep draft and temporary selection distinct from saved state. An animation can reflect a committed event but must never determine whether it succeeded.

Prefer Next.js, TypeScript and vanilla CSS. Start with accessible DOM plus layered images or SVG if sufficient. Add a PixiJS adapter only if measured scene complexity warrants it. Maintain a DOM equivalent for every essential canvas or scene action. The choice of renderer can change without changing business logic.

## Check together

Review a phone-sized anonymous visit and a returning owner first. Show empty, partially filled and crowded data. Ask which action felt natural, where the scene became noisy and whether any task required guessing. Capture the answer in the [review log](../session/REVIEWS.md). Refine the atmosphere while continuing backend work.

Test keyboard and screen reader paths, focus return after dismissal, contrast over changing art, dynamic text sizes, reduced motion, touch with one hand, slow connections and muted by default. The scene can be skipped. Provide a discoverable way to reach all wishes and exchanges even if an ornament is small, overlapped or outside view.
