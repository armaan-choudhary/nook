# Mobile yard artwork

The built-in image generator used the supplied mobile reference and the original Nook dusk, mailbox, deck, lantern and log art. The runtime WebPs were downscaled from independent generations with Sharp at quality 94. The variant without a bunny is an edit of the right yard. All labels and action icons are separate from these illustrations.

The [mobile catalogue](../../apps/web/src/art/mobileYard.json) records sizes and hashes separately from the server-selected scene revision. Files live under [runtime scenery](../../apps/web/public/art/nook/runtime/scenery/). The original sprites and deck provide a fallback on load errors.

## Generation prompts

### yard-left.webp

Redraw just one foreground layer from first screenshot. Other images are actual pixel art style references. Left yard cutout: snow capped timber fence extends through LEFT crop edge behind Christmas wreath with scarlet bow, berry bushes, prominent red envelope mailbox on post at 62% across, little glowing gold lantern at right. Unified detailed crisp 16-bit pixel art, stepped edges, deep plum outlines, lilac dusk lighting, integrated contact shadows on lavender snow. No lettering, UI or text. Transparent background, tight crop, irregular shallow snow fringe under objects.

### yard-right.webp

Redraw just one foreground layer from first screenshot. Other images are actual pixel art style references. Right yard cutout: timber fence extends through RIGHT crop edge, small snow pine on left, bushes, amber lantern on right, snow capped hollow log with adorable sleeping cream bunny inside at center. Unified detailed crisp 16-bit pixel art, stepped edges, deep plum outlines, lilac dusk lighting, integrated contact shadows on lavender snow. No lettering, UI or text. Transparent background, tight crop, irregular shallow snow fringe under objects.

### tree-base.webp

Redraw just one foreground layer from first screenshot. Other images are actual pixel art style references. Wide shallow oval wooden platform with snowy top and front plank step. Small wrapped presents at far left and far right on deck. Leave middle half EMPTY for trunk layered later. No tree or stump. Unified detailed crisp 16-bit pixel art, stepped edges, deep plum outlines, lilac dusk lighting, integrated contact shadows on lavender snow. No lettering, UI or text. Transparent background, tight crop, irregular shallow snow fringe under objects.

### ground.webp

Redraw just one foreground layer from first screenshot. Other images are actual pixel art style references. Opaque seamless edge to edge snow foreground texture only, landscape 3:2. Entire frame lavender snowy ground, subtle pink highlights and blue shadow ripples, one narrow gently winding trail of small indented alternating footprints from bottom center to upper center. No horizon or objects. Unified detailed crisp 16-bit pixel art, stepped edges, deep plum outlines, lilac dusk lighting, integrated contact shadows on lavender snow. No lettering, UI or text.

### yard-right-empty.webp

Remove only the rabbit from this exact pixel art layer. Leave a dark EMPTY hollow log with straw bedding. Keep the composition, crop, transparent background, proportions, positions, lighting and pixels everywhere else exactly unchanged. No text.
