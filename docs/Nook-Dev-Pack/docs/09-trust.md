# 09 · Privacy, abuse prevention and trust

Treat a screenshot of the raw network responses as part of product review. Hiding a field in a component does not protect it. Define positive field allowlists on the server for each audience and reject schema drift.

## Identity and invitation rules

- Use an established Cognito client with authorisation code and PKCE for a public browser client. Use exact allowed callback URLs, state verification and appropriate token validation. A browser must never receive a client secret. Authorise API scopes using access tokens. Validate issuer, audience or client ID, expiry and token purpose. Bind identities from verified claims.
- Protected routes must load current resource relationships. Changing a URL, role, member ID, season, anonymous flag or stored client state cannot grant rights. Never rely on an unguessable ID alone.
- Treat tree and group links as separate capabilities. Use high-entropy tokens with at least 128 bits of unpredictability, explicit purpose, expiry, epoch and revocation. Keep digests server-side. Share tokens in fragments, remove from browser history once captured, and keep a short-lived intent across sign-in in scoped session state cleared immediately after use. Avoid third-party scripts and analytics on these routes. Do not use open redirects.
- Render a generic preview for metadata crawlers. Never include private group names, wish contents, senders or reputation metrics in unfurls. Provide a copy-link fallback on unsupported browsers.
- Use exact approved origins, no credentialed wildcard CORS, HTTPS, restrictive content security policy and referrer policy. If using cookie-based sessions add CSRF controls and secure cookie flags.

## Sealed content

A wish remains server-only until the stored instant. Return a separate metadata object. Access includes the current owner, correct tree relationship, nonremoved wish and serverNow at or after revealAt. Reading some other user's ID must always fail. Check the same rules for media and derivative thumbnails.

Do not prefetch a sealed body or stash it in initial HTML, React hydration, URLs, service workers, persistent state, notification text, diagnostics or event payloads. Apply private no-store on sensitive responses. Revalidate private views on focus, sign-out, browser history restore and membership changes. Clear inaccessible data from memory and never display stale responses if a role has changed.

This design trusts the service to enforce release. Do not promise cryptographic time locks, end-to-end secrecy, sender verification for guests or immunity to inference in a small group. A sender may reveal their identity in text, a picture, a voice note or a doodle.

## Guest safety

- Validate payload size, Unicode length, allowed style IDs, sender mode, message limits and content type. Display plain text only. Refuse markup as executable content. Avoid remote image fetches or embedded user HTML.
- Validate tree appearance on the server against the shipped customization manifest. Accept only known IDs and anchors, bounded `petName` plain text, and a bounded closed object; never persist or render a client-provided path, URL, markup or generated asset metadata. The saved appearance is intentionally included in the public tree projection, so it must contain no private data.
- Treat an exchange gift challenge as untrusted plain text even though it is shown only in member detail and invite preview. Trim and cap it at 100 characters, render as text, and never interpret it as a matching rule or trusted identity.
- Use layered rate limits by coarse request source, token and tree. Bound growth per tree, idempotency period and total media bytes. Return retry guidance. A high-risk spike can trigger an additional challenge or temporarily suspend new writes while keeping reads available.
- Give owners the ability to remove unwanted ornaments without opening them, disable contributions and rotate links. Include a route to report abuse before a public rollout. Use minimal, time-limited operational metadata with no public identity correlation.
- For anonymous mode omit the sender label and sender account link from the stored wish. Do not request a contact address. Explain any limited abuse protections honestly. Named guest labels are self-reported.
- Only give the owner their own private gift list. Do not return unrelated exchange data on any visitor endpoint, including counts or present colour hints.

## Optional wish media: images, voice notes and doodles

Keep every media kind disabled until the full client and server flow passes the checks below. Use separate private staging and cleaned storage locations. Keep public artwork completely separate. Text-only wishes remain available when media is disabled or upload fails.

1. Issue a short-lived constrained upload grant bound to the current tree invitation, a server-generated staging key, one media kind and policy limits. Enforce per-kind byte, count and duration limits on the server. Accept only allowlisted image and audio formats. Never fetch a remote URL.
2. For photos, verify actual bytes and dimensions with a bounded decoder, limit pixel count and resources, strip metadata including GPS, re-encode and create an immutable derivative. Reject SVG, animated images, corrupt files and oversized decodes.
3. Treat a doodle as a raster image exported from the drawing surface. Run it through the same image validation and sanitisation as a photo. Do not accept arbitrary SVG, HTML or executable/vector markup.
4. For voice notes, validate the actual container and codec rather than trusting the browser's declared MIME, enforce duration and byte caps, decode in a bounded worker and re-encode to an approved playback format. Strip metadata. Do not transcribe or analyse the audio by default; a voice can identify its sender even when the written wish is anonymous.
5. Pin processing to the exact staged object version or bytes. A reusable presigned upload must never alter an approved derivative. Attach each approved media ID to only its intended wish once, in the same transaction as wish submission. Expire rejected, abandoned and unclaimed media.
6. Serve a short-lived private read only to the tree owner after reveal. Use `private, no-store`, no shared CDN caching, and no public bucket access. Removing a wish must deny new reads immediately even if object cleanup is asynchronous.
7. Test wrong owner, premature retrieval, double finalisation, cross-tree and swapped media IDs, spoofed MIME, oversize payload/duration, malformed audio, active SVG, staging overwrite, rejected processing, retry and deleted content.

## Secret Santa privacy

The group host can administer rules and see membership. The host cannot enumerate assignments or read other wishlists. Each active giver may retrieve one current receiver's list. After reveal each receiver may retrieve their own giver. A dropout or pause disables the previous edge, any message permissions and previous recipient data immediately on the server. The server cannot retract details someone already saved.

For optional anonymous chat derive the current edge from authenticated membership and role. Use a distinct thread per revision. Strip raw identity fields, attachments, avatar URLs and typing metadata. Allow muting and moderation. Reject stale sends. Never forward a previous pair's messages to a replacement.

## Deployment review

Restrict IAM by function, table access and bucket prefix. Keep private objects inaccessible publicly. Redact tokens, text, exchange maps, full requests and signed links in all stages. Use correlation IDs and aggregate counters only. Agree on deletion, archive retention, abuse response, media consent and contact information before accepting real sensitive contributions. Provide removal and account deletion handling before general rollout. Preserve the user's ability to manage past wishes without making indefinite retention claims.
