# Nook · Modular Christmas artwork for Nano Banana

**Use this file as a standalone generation brief.** Read the full art direction first. If given this document without another instruction, start with job A01 only. If given a job ID, generate that one job using the common instructions plus its row. For a batch, return each requested asset as a separate image if possible. If the tool returns one image at a time, work one job at a time. Never combine different jobs into a collage.

## The world

Nook is a Christmas social app. A person shares a single tree. Friends choose a tiny handmade ornament and hang a personal wish. Wrapped presents underneath represent private Secret Santa groups. The feeling should be like opening an illustrated Christmas card from a close friend on a quiet evening.

The application will layer separate images, real text and working interactions at runtime. Your job is to produce the illustration pieces. **Do not generate an app screen, buttons, labels, name tags, portraits, captions, readable writing, logos, decorative frames, badges, numerals, watermarks or a device mockup.**

## Master art direction

Create original 2.5D storybook artwork with a gentle three-quarter view, softly rounded forms, a restrained hand-painted gouache texture and clean, carefully designed silhouettes. Use quiet paper grain inside the shapes. Edge definition comes from local shaded colour and restrained thin contours. Keep edges legible at a phone's scale. Softly modelled volume with a few broad values is ideal.

Imagine a snowy clearing at blue hour. A honey-coloured light comes from the upper left and slightly towards the viewer. The shadow side picks up soft lavender light from the snow. The tree is deep spruce with cooler shadow greens. Snow has creamy highlights and periwinkle shadows. Add cranberry, soft gold, biscuit, cinnamon and a little frost blue. Keep blacks and whites gentle. Match the approved reference by eye. The palette is a relationship between warm objects and cool air, not a demand for identical colour everywhere.

The view is nearly front-on with a slight downward tilt. Upright subjects share a vertical axis. A small amount of the top of a present is visible. Keep the camera and light consistent between jobs. The goal is friendly volume in a layered illustrated scene. Avoid sharp polygon facets, glossy plastic, high-contrast 3D render lighting, elaborate photoreal detail, heavy black outlines, neon, poster design and busy patterned backgrounds.

Compose one complete subject inside the requested canvas. Leave room around the full silhouette, especially hanging loops, bow tips, tree edges and tails. No cropped parts. For cutouts keep a clean transparent background with real alpha if supported. Never paint a checkerboard. If alpha is unavailable, use one perfectly flat removable matte colour absent from that subject, visibly distinct from all edges, without grain, gradient, ground, shadows or glow on the matte. Tell the operator which matte was used in accompanying text only. Do not claim transparency if there is none. The operator will remove the matte and inspect the edges.

For every individual sprite use painted form shading inside its shape. No detached floor, distant scenery, broad cast shadows, sparkle fields or light halos outside the cutout. The application will add interaction effects and ground shadows. The only full-bleed artwork is an environment job explicitly requesting it.

## First calibration batch

Generate A01 first. Then use the approved tree as a style reference for A02, A03 and A04. Use an optional attached Nook screenshot only to understand the illustrated mood. Disregard all layout, interface, faces, people, branding and typography in it. If no reference is supplied, use this written brief.

### A01 · Bare tree master · tree.spruce

```text
Paint one beautiful undecorated evergreen Christmas tree as a reusable 2.5D storybook illustration cutout. Deep jade and blue-green spruce, gently irregular tiered boughs forming a generous, softly tapered silhouette. A few small pillows of fresh moonlit snow on the outer tips. A warm highlight catches the upper-left edges. Make the centre calm and visibly darker, with open broad areas of foliage where a developer can later hang bright small decorations. Leave visual breathing room in the upper, middle and lower tiers. Keep a natural tip for a detachable star and a short visible brown trunk at the bottom. One centred complete tree, portrait 4:5 canvas, roughly 85–90 percent of canvas height. No star, ornaments, lights, strings, hooks, gifts, bows, cat, people, ground, snowbank, background, text or UI. Clean isolated alpha cutout if possible. Apply the Nook master style.
```

### A02 · First ornament · ornament.penguin

```text
Paint one handmade hanging ornament of a plump little penguin, charcoal-blue back, warm cream belly, tiny orange beak and feet, closed happy eyes and a chunky cranberry knitted scarf. It is a small felt Christmas tree charm with a hint of stitching and subtle dimensional shading. Keep its friendly expression legible at small size. Include one small gold cap and an upright closed hanging loop precisely at the top centre. The loop belongs to the ornament. No long string. Show the whole charm on a square transparent canvas with breathing space. No branch, light string, tree, floor, drop shadow, letters, icon background or badge. Apply the Nook master style.
```

### A03 · First gift · gift.cranberry

```text
Paint one compact square present in warm cranberry-red paper with a simple golden ribbon crossing the front and a full tied bow on top. A softly worn paper texture, modest three-quarter angle with a little top and the right side visible. The box sits level on a common invisible baseline. The front is clear and recognisable when tiny. A square canvas containing one isolated complete present with the bow tips inside the frame. No loose gift tag, name, numbers, text, floor, shadow, snow, other packages, background or UI. Apply the Nook master style.
```

### A04 · Empty winter clearing · environment.twilight

```text
Paint a quiet snowy forest clearing at twilight as a full-bleed portrait 9:16 environment plate for a layered storybook illustration. A deep indigo sky lightens gently to muted lilac at the horizon. A few tiny pinprick stars. Distant soft evergreen silhouettes frame the far sides, with a clear central region of low detail. A broad pale blue-lavender snow floor across the lower part. Restrained atmospheric perspective, powdery snow, soft brushwork and gentle light. The middle must remain open for a separate tree. Keep the top calm for future readable text and the lower region clear for separate foreground props. No central tree, decorated trees, buildings, people, pets, presents, decorations, lamp, signage, snowflakes crossing the foreground, moon, lettering, interface or vignette frame. No transparency. Apply the Nook master style.
```

Evaluate the four results together in a temporary layered composition. Can the penguin be recognised on the dark tree at phone size? Does the gift sit naturally in the clearing? Is the tree lively without being visually noisy? Correct the master before producing variants. Once approved, keep approved references attached when the generator lacks prior context. Avoid style drift from repeatedly using only the most recent output.

## Remaining individual jobs

Every row is an individual generation prompt. Use the category directions below with the master style and the specified variation. Logical IDs are handoff metadata. Do not print them in images.

### B · Personal ornaments

Use A02 as reference for scale, finish, top-centred attachment and contour weight. Each is a single handmade hanging charm on its own square cutout. Fit an imaginary common bounding box with consistent visual weight. Keep cap and closed hanging loop intact. Each decoration should be distinct by silhouette even without colour. **No tree, branch, hanging thread, ground, scene or interface.**

| Job | Logical ID | Individual variation |
| --- | --- | --- |
| B01 | ornament.gingerbread | Smiling gingerbread person with rounded outstretched arms, white icing cuffs, two cranberry buttons and a tiny bow |
| B02 | ornament.mushroom | Soft scarlet mushroom cap with five irregular cream dots, stout warm ivory stem and subtle stitched edge |
| B03 | ornament.heart | Plump cranberry felt heart with cream blanket stitching and one tiny embroidered twig |
| B04 | ornament.cocoa | Ivory mug of cocoa, handle on right, two tiny marshmallows and a small red stitched snowflake motif. No steam beyond silhouette |
| B05 | ornament.bauble | Frost-blue round bauble with two warm ivory curved bands, satin finish and a small golden cap |
| B06 | ornament.fox | Cinnamon fox face with pointed ears, cream cheeks, dark nose and gently smiling eyes |
| B07 | ornament.snowman | Two rounded snow sections, tiny carrot nose, red scarf and navy felt hat. Loop sits above the hat |
| B08 | ornament.mitten | One cobalt blue wool mitten with pale folded cuff, ivory embroidered star and a clear thumb |
| B09 | ornament.moon | Sleepy butter-gold crescent with closed eye and subtle stitched edge. Centre the loop over its visual weight |
| B10 | ornament.candy | Single curved candy cane in red and cream stripes with a tiny evergreen ribbon |
| B11 | ornament.camera | Chunky vintage teal compact camera with cream round lens, brass shutter and no branding |

### C · Presents, topper and personal details

Reference A01–A03. Single cutout per job. For additional presents keep A03's camera pitch and baseline. Use one package per exchange and keep gift labels out of the art.

| Job | Logical ID | Canvas | Individual variation |
| --- | --- | --- | --- |
| C01 | gift.frost | Square | Slightly taller frost-blue package with small scattered snow motifs and ivory bow |
| C02 | gift.pine | Square | Low rectangular spruce-green package, honey ribbon, soft paper creases, simple knot |
| C03 | topper.star | Square | Small five-point folded gold paper star, warm centre and softly shaded facets. No loop, stem, rays, glow or tree |
| C04 | prop.cat | Landscape 3:2 | Curled sleeping orange tabby, tucked paws and a tail wrapping close to its nose. One cosy silhouette, no bed or ground |
| C05 | prop.mailbox | Portrait 4:5 | Snow-capped cranberry roadside mailbox on a short timber post. Small cream envelope symbol painted on front. No letters or words |
| C06 | prop.radio | Landscape 4:3 | Small warm walnut tabletop radio with brass knobs and woven speaker. No dial numbers or logos |
| C07 | gift.open | Square | Open cranberry gift with gold ribbon and lid tilted back, empty interior, no sparkles or lettering. Match A03 framing |
| C08 | prop.envelope | Landscape 4:3 | Sealed ivory envelope with tiny cranberry wax seal, blank front and no address |

### D · Optional layered scenery

Keep the clearing's blue-hour palette and light direction consistent. Preserve separation between decorative layers and the primary tree.

| Job | Logical ID | Individual variation |
| --- | --- | --- |
| D01 | environment.wide | Recompose A04 as a full-bleed landscape 16:9 plate with generous quiet sky, softly lit snow and empty centre. Extend the world sideways rather than stretching the portrait painting |
| D02 | foreground.left | Transparent portrait corner cutout. A few snow-laden spruce branches enter from lower left, tapering towards centre. Only the left and bottom frame edges may crop |
| D03 | foreground.right | A different lower-right cluster of spruce tips and a few muted red berries. Preserve upper-left lighting. Transparent outside the cluster |
| D04 | prop.lantern | Isolated small wood and brass lantern with warm amber panes and a snow cap. No extending light rays |
| D05 | tree.frosted | Use A01 as a strict shape reference. Preserve silhouette, framing, trunk and branch clearances while adding more cool snow at outer tips. No decorations |

### E · Optional release details

Use the approved matching source as a strict composition reference. Change only the indicated detail. Return each result separately for alignment checks.

| Job | Logical ID | Individual variation |
| --- | --- | --- |
| E01 | prop.mailbox.open | Match C05 scale and baseline, small door open with a single blank cream envelope peeking out |
| E02 | prop.cat.awake | Match C04 pose and silhouette, open eyes and raise one ear slightly |
| E03 | prop.envelope.open | Match C08, lifted flap and a little blank ivory letter visible. No writing |

## Build order and handling

- **First usable set** — A01 through A04, B01 through B06, C01 and C03. This gives seven ornament choices and two distinct gifts with an independent topper.
- **Next** — C04 and C05 for warmth, then D01 for wide displays. Other assets depend on actual product needs.
- **Leave procedural effects to the developer** — light strings aligned to branches, glow, falling snow, ground shadows, twinkle, hover, unread indications, captions, motion and controls. The tree must also work completely undecorated.
- **If the generator cannot output separate files**, run one job per request. Use the same approved first references. Never export multiple ornaments fused together. Target generous masters such as 2048 px on the tree's long edge and 1024 px for individual small subjects if available. Keep the largest clean native result. Do not invent missing resolution by adding noise.
- **Handoff** — Keep a source master and a cleaned transparent export. Use the logical ID for naming where supported. Record job ID, actual pixel dimensions, alpha or matte, chosen reference, any manual cleanup, rights and model actually used. Keep labels and notes in a separate manifest, never painted into pixels.

## Focused correction prompts

**Cutout problem.** Preserve the exact subject, angle, silhouette and internal colours. Remove all surrounding scenery, painted contact shadow and halo. Output actual transparency if supported. Otherwise fill the entire exterior with one perfectly uniform contrasting matte absent from the subject. No checkerboard.

**Too detailed.** Keep the same character and the same pose. Simplify tiny marks into broad readable shapes. Maintain soft internal shading. Increase separation between foreground details so it reads on a phone against dark green.

**Style drift.** Use the approved tree and penguin as style masters. Match their perspective, edge treatment, paper texture and upper-left lighting. Keep this job's silhouette and colour identity. Remove any elements borrowed from the reference that do not belong to this subject.

**Alignment problem.** Keep the full original frame and the subject's footprint unchanged. Preserve all geometry outside the requested small edit. Avoid reinterpreting the scene. The operator will check the overlay before treating it as a paired state.
