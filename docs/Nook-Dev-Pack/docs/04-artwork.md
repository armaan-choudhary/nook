# 04 · Modular art and rendering contract

The committed page is composed from assets and live data. An image of an entire screen cannot function as its implementation. Give the generator [the standalone brief](../NANO_BANANA.md). Store sources outside the shipped bundle and track provenance.

## Build a replaceable catalogue

A release manifest has a schema version, immutable revision, base paths, logical IDs, file hashes, dimensions, type, accessible label keys, pivots, safe placement regions, optional variants and fallback mappings. The build rejects broken references, duplicate IDs, out-of-range anchors and missing labels. Serve public artwork only. Never place a wish photo in the catalogue.

Illustrative fragment for a contract test only, with abstract coordinates unrelated to approved artwork.

```json
{
  "schemaVersion": 1,
  "revision": "fixture-a",
  "assets": [
    {"id":"tree.sample","kind":"tree","file":"tree-sample.webp","size":[800,1000],"pivot":[0.5,1],"labelKey":"art.tree"},
    {"id":"charm.sample","kind":"ornament","file":"charm-sample.webp","size":[320,320],"pivot":[0.5,0.08],"labelKey":"art.charm"}
  ],
  "layouts": [
    {"id":"fixture","base":"tree.sample","anchors":[{"id":"branch-a","u":0.43,"v":0.36,"radius":0.06}]}
  ]
}
```

The production asset pipeline computes digests. Generate anchors after the actual tree is approved. Normalise to the uncropped image rectangle with origin top left. Use the smaller dimension for clearances. Map through the same scale and offset as the displayed tree. If files are trimmed, adjust pivots and anchors together.

## Data flow

1. Load policy, current manifest and an authorised projection of the tree. Render meaningful text and controls while artwork downloads. Validate compatible versions before use.
2. Join safe ornament style IDs against the catalogue. Keep an enduring logical ornament ID across variants and migrations. Persist a stable placement key on the backend, never device pixels. Keep a compatibility map when retiring artwork.
3. Prefer named positions from the chosen layout. On a larger layout preserve existing keys and add new ones. If a custom position is later supported, let the server resolve conflicts deterministically. Reserve one visible focal region for any active interaction.
4. At high counts, use a denser layout, pages or an accessible collection. No disappearing wishes. Keep all items available by keyboard. A design capacity must never become a hidden business rule.
5. Resolve gifts from private memberships only. Display a private list for any overflow. Remove private elements completely when switching to a guest view or share preview.
6. Apply motion only to the intended element. A hanging item pivots at the hook. A foreground occluder should not steal pointer events. Preserve an opt-out and pause idle effects when hidden.

## Production path

- Source master with intact edge pixels → inspect alpha and matching view angle → trim under controlled bounds → record size and pivots → generate responsive sizes and compressed WebP or PNG → validate manifest → publish hashed assets → switch manifest revision.
- Use a simple manifest per environment before considering an atlas. Keep metadata, localisation and image versions in sync. Ship the scene's essential subset first. Lazy-load unrelated options.
- Use one style reference per batch. Check small silhouettes on dark foliage, pale snow and at phone size. Reject checkerboard backgrounds, matte fringes, clipped hooks, stray letters, unexpected signatures, mismatched perspective and baked buttons.
- If generated art is unavailable, use configurable labelled controls with simple local shapes. Log the absent asset key without user information. A broken image must never block writing, reading or managing a group.

## Acceptance experiment

Replace one ornament with a new file, add one catalogue option, move an anchor, change the locale and turn motion off. The component source must remain unchanged. Repeat with an old persisted asset ID, an empty collection and an unavailable image URL.
