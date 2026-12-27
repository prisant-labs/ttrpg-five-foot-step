# First-person renderer: the detail system

This page is the reference for how the first-person view chooses how sharp to draw. The code is in [src/editor/raycaster.ts](../src/editor/raycaster.ts), the Preferences controls (the gear button in the top bar) are in [src/editor/ui.ts](../src/editor/ui.ts), and the reasoning behind the design is in [the quality plan](research/2026-12-08-first-person-quality-plan.md). Read this page before you change anything that first person draws.

The short version: first person draws at a chosen number of rows and the browser stretches the picture to fit the screen. **Normal** is the original look and never changes. **High**, the default, adds bigger row counts and lowers itself on a slow computer.

## How a frame is drawn

First person is a software raycaster. Each frame, `render()` (in [src/editor/fp-render.ts](../src/editor/fp-render.ts) since R1.9 X7; the page, input and loop code stay in `raycaster.ts`) fills one `Uint32Array` of pixels (`pix`) that is `W` columns by `H` rows. It paints the ceiling and floor one screen row at a time, casts one ray per column to find walls on cell edges (see-through edges such as doors and windows are drawn back to front), then draws the object sprites from far to near, with lighting and fog applied per pixel. It then copies the pixels to the `#fp` canvas with `putImageData`. The canvas fills the view through CSS, so the browser stretches the small picture to the screen size. The mouse and keyboard, the HUD and the minimap are separate from this and do not depend on the row count.

Each frame is drawn in this order:

```mermaid
flowchart TB
    light["Work out the light<br/>and any moving doors"]
    floor["Ceiling or sky, and floor<br/>one screen row at a time"]
    walls["Walls<br/>one ray per column,<br/>see-through edges<br/>from back to front"]
    leaves["Swinging door leaves<br/>only while a door is moving"]
    sprites["Object sprites<br/>far to near,<br/>hidden behind nearer walls"]
    fade["Darken the picture<br/>only while a fade is running"]
    put["putImageData<br/>copies the pixels<br/>to the #35;fp canvas"]
    css["The browser stretches<br/>the canvas to fill the view"]

    light --> floor --> walls --> leaves --> sprites --> fade --> put --> css
```

Walls and door leaves also record how far away each pixel is. The sprites are tested against that record, so a chest behind a wall stays hidden.

## Internal resolution and the stretch

`H` is the number of rows and `W` follows from it: `W = Math.round(H * aspect / 2) * 2`, where `aspect` is the view's width over its height, clamped between 0.5 and 2.6. Cost per frame follows the pixel count, so doubling `H` roughly quadruples the time. The picture is stretched by the browser with `image-rendering: pixelated` by default, which keeps hard pixel edges. At 1440 by 900, the old top step of 460 rows is stretched about 1.8 times, and that stretch is most of the blockiness in the old look.

Pitch (looking up and down) is stored in rows. On High only, a step change scales the pitch by the new row count over the old one, so the horizon stays where it was. Normal leaves the pitch alone, exactly as before High existed. `npm run fp-ab` checks this.

## The two detail levels and their ladders

A ladder is the list of row counts a level may use. The view is always at one step of its ladder, except when a test pins an exact row count.

| Level | Ladder (rows) | Starting step | Where the ladder is built |
|---|---|---|---|
| Normal | 220, 300, 380, 460 | 380 | `RES` |
| High | 220, 300, 380, 460, 540, 640, 720, then FULL | 460 | `ladderFor("high", viewHeight)` |

FULL is the view's height in CSS pixels, rounded and capped at 1440. High keeps only the fixed steps below FULL and then adds FULL itself. At 900 pixels high, the ladder ends `720, 900`. A small view can end before 720. The ladder is never shorter than its first step. FULL is in CSS pixels, not device pixels, because a Retina screen has four device pixels per CSS pixel and drawing them all costs about four times as much for little visible gain.

`setResolution()` rebuilds the High ladder every time it runs, and it runs on every window resize. If the ladder changes, the view keeps the highest step at or below its current row count.

## Textures and lighting per level

Textures and lighting belong to the detail level. The step controller never changes them, because rebuilding them costs more than it would save.

| Level | Texture size (`TS`) | Light samples per square in each direction (`LR`) |
|---|---|---|
| Normal | 64 px | 2 |
| High | 128 px | 4 |

The textures are drawn by code. In `src/editor/fp-shared.ts` (where `T` moved from `raycaster.ts` in R1.9 X7), `T` (64) is the design grid that every drawing function uses, and it never changes. `texFrom()` makes a canvas of `TS` pixels and scales its drawing context by `TS / T` before it draws, so a 128 px texture is the same picture drawn at twice the size: cleaner edges, finer noise, and smoother light and shadow on objects drawn with the shading kit. By itself it adds no new shapes. Floor decals (flat objects stamped onto a cell's floor) are drawn the same way, with one map cell mapped to `TS` pixels.

Object sprites follow the same rule. At High each sprite is drawn at twice the size, 128 px, from the same drawing calls on the 64-unit grid `T`. A sprite drawn in `TS` units instead would come out twice as large at High, so sprite code never reads `TS`.

Each prepared level (`lv`) stores its own `ts` and `lr`. Everything that reads a texture or the light grid takes them from `lv`, so the buffers and the indices cannot disagree. Texture sets are cached per setting and size, and sprites per type and size. `spriteCanvas(typeId, size)`, which feeds the catalog contact sheet and the tests, returns the 64 px sprite, or the 128 px one when `size` is 128.

A door, an Undo or an edit prepares the whole level again. The stamped floor of a flat object is taken from the last `prepare()` while its square, everything about the object and the very floor texture under it are the same, and its smaller copies come with it. Only the stamps of the level prepared last are held, and leaving Walk drops them.

### High-only texture detail (#45)

A texture can draw detail that only High shows, such as mortar grain, wood grain, nail heads and worn edges. `textureSet()` calls `texFrom(..., size, true)`, and `texFrom` then hands the drawing function a second argument `h`: a seeded stream of its own, derived from the texture's seed, when the texture is 128 px, and `null` at 64 px. The detail is keyed to the texture size and not to the detail level, so the 128 px fallback (`hiTexFailed`) draws no detail either. The rules:

1. Draw the base picture first, exactly as at 64 px, from the shared stream `r`. Then draw detail only inside `if (h)`, from `h` and never from `r`. The base then consumes the shared stream the same way at both sizes (the wall closure feeds the wall, window and secret door), and Normal runs no extra code. Wrap each detail block in `c.save()` and `c.restore()`.
2. Draw on the 64-unit grid `T`, mostly in half-unit steps (half a unit is one pixel at 128 px). Strokes (cracks, knots, arch lines) antialias, and a few marks sit off the grid (three-row blocks, farmland rows, timber pegs); that is fine. Make grain, sheen and seam marks a whole unit (2 px) wide. Part 2 brought the glints that part 1 left at half a unit (the iron door's rivets, the portcullis highlight, the curtain rings and the stained-glass glints) to a whole unit. The shade on the portcullis bars and the stitches of the curtain hem followed in #180 (shimmer and repeated marks). A few half-unit marks remain, such as those on the stained glass's leading, which measured no worse in a slow strafe than the same window without High's detail. A one-pixel mark is sampled by the nearest-texel raycaster as the camera moves, so at 6 to 8 cells it blinks in and out, which a strafe test of a quarter pixel per frame showed. A whole-unit mark blinks much less. At a distance the smaller copies described below take over. The helpers `q2` (snap to the half-unit grid), `hiLines` (grain), `hiBevel` (a lit and a shaded edge), `hiRivet` (a nail head), `hiGrit` (one-unit specks), `hiBlots` (broad soft blots), `hiDome` (a lit, shaded dome) and `hiWave` (a one-unit wavy line) sit above `GEN`.
3. Keep the contrast low: alpha about 0.3 or less on stone, wood and cloth, and mostly under 0.2 (the one exception is the chipped corner in `GEN.blocks`, which paints the joint colour at 0.5; that is a shade darker than the stone, as strong as a 0.2 dark mark); up to 0.4 on the metal fittings (brass, iron, bronze), where the mark is a lighter or darker shade of the same metal. The raycaster picks one texel for each pixel, so a 1 px line with high contrast sparkles at a middle distance, before the smaller copies take over. Use only the texture's own colours, black, white, and the brass and iron the doors already use.
4. Never draw on see-through texels. For the window, arch, slit, barred door and portcullis, either draw the detail before the cut, or keep every mark inside the opaque parts. A mark on a transparent texel changes the mask.
5. Ceilings take the detail in a soft form. `genTex(spec, colors, seed, soft)` passes `h` and a seventh argument `sf` to the generator, and a generator that has a ceiling use (`blocks`, `planks`, `vaulted`, `noise`, `spores`, `stalactites`) keeps to whole-unit and broader marks at alpha 0.1 or less (the one exception is the `vaulted` ribs' wedge-stone joints, at 0.14), with no half-unit marks, knots, nail heads or cracks. A ceiling is seen at grazing angles, where a thin mark blinks most. The soft form is chosen by the caller, so the same generator draws its full detail on a wall or floor.

Part 1 gave detail code to the wall generators `blocks`, `hall`, `timber`, `planks` and `vaulted` (and so to the stone, marble, tile, brick, basalt, wood plank and farmland floors, which use `blocks` or `planks`), and to every door and window built in `textureSet`. Part 2 gave it to `noise`, `cobble`, `trunks`, `strata`, `fungal`, `spores`, `flowstone`, `stalactites` and `water`, and so to the cave rock, fungal, flowstone, sandstone, cliff and thicket walls, the cobblestone, gravel, dirt, grass, mud, rubble, sand, snow, ice, carpet, moss, ash, cave, leaves and straw floors, and the water, shallows and swamp floors, and it lets every ceiling take the soft form. The `paper` generator, added for the Haunted manor's `wallpaper` wall (#96, nine new settings), was written with its High detail from the start. The noise generator picks its detail from the option `d` in `GEN_OF` and `FLOOR_OF` (grit when there is none), and water from `d` (`ice`, `swamp`) and `bed`; the base picture ignores those options. A generator that needs the shapes it drew (cobble stones, trunks, strata layers and cracks, flowstone curtains, stalactite bases, water ripples) records them in the base loop without drawing from `r` any differently, and the detail reads the record. `rippleFrames` is unchanged: it warps the finished texture, so every ripple frame carries the detail, and at 64 px every frame is the same as before.

Giant’s hall uses `giant_block`, two staggered courses of the existing `blocks` texture per wall height. Castle stone has four. At High the mortar has a recessed edge, the stone faces pick up grain, and some blocks show a hairline crack or chipped corner.

`e2e/editor-fp-detail.cjs` check 7 has two parts. The first compares the built editor's textures with the detail stream forced off (the built-in hook `__noTexDetail`, in the same page, with no second copy of the file), and checks that exactly the in-scope 128 px textures differ and that no 64 px set differs. The second can fail where the first cannot: it hashes every setting's 64 px texture set, ripple frames included, and compares it with `e2e/reference/texture-hashes-64.json`, a list generated from main. Canvas drawing differs a little between browsers and systems, so the list is keyed by browser and platform. It holds Chromium on Windows and on Linux today. A second list, `e2e/reference/texture-hashes-128.json`, holds the 128 px sets for the same two keys. On a key with no entry (Firefox, WebKit, or Chromium outside CI) the check is skipped, says so, and writes the observed hashes to `e2e/out/texture-hashes-<px>-<key>.json`, where `<px>` is 64 or 128. On CI, a Chromium run with no entry fails the check instead of skipping it; to add that key, run `FPD_RECORD=1 node e2e/editor-fp-detail.cjs` on that platform with `dist/` built from main, or copy the observed hashes from a main build. Record only from main or from a build proven identical to it. The check was shown to fail by breaking the cobble stone radius, the ripple amplitude and the detail switch in scratch copies of the built editor (the script used to have an `FPD_BUILD` setting that pointed it at such a copy; it is gone with the text patch, so break `src/editor/raycaster.ts` in a scratch checkout and rebuild). `npm run fp-ab` and a texture hash against main remain the other guards for Normal.

### Smaller copies for far walls and floors (#180)

At High a texture has 128 texels for each cell. A wall eight cells away has about 25 pixels for each cell at 220 rows, and about 80 at 720 rows, in a window of 1440 by 900. The renderer picks one texel for each pixel, so it skipped texels, and it skipped other ones as the player moved. That made far walls and floors sparkle. Normal's textures have half as many texels, so they skip fewer.

A level prepared at High now also holds each texture it draws at half and at quarter size (`lv.small`, made by `shrink()` in `src/editor/raycaster.ts`). Each texel of a copy is the mean of the four it covers. `farMix(r)` in `src/editor/fp-shared.ts` says which copies to draw from, where `r` is the number of texels that one pixel covers: the texture itself up to 1, half size at 2, quarter size from 4, and a mix of two neighbours between those. For a wall, `r` is divided by `WALL_H`, because a wall texture is stretched over one and a half cells of height. The renderer decides once for each wall column and once for each floor or ceiling row, so the loop over the pixels stays as it is at Normal. These rules hold:

- **Normal has no copies.** `lv.small` is left out at 64 px, and the renderer then reads the texture itself.
- **A wall column mixes two copies before it is drawn** (`mixCol()` in `src/editor/fp-render.ts`). A wall you face lies at one distance, so a sudden switch would change all of it in one frame. A mix inside the pixel loop was tried, and it made every frame 10 to 30 percent slower, Normal too.
- **A floor or ceiling row draws from one copy.** Where two copies meet, some rows take one and some the other (`ROWS`), so no edge shows.
- **Holes stay holes.** A texel of a copy is see-through unless at least two of the four are drawn. An edge you can see through (`OPAQUE` is 0) stops at half size, because its bars lie on whole units and still fall on whole texels there. An archway does not stop, because it is mostly wall and must match the wall beside it.
- **Glow stays glow.** A texel glows when at least two of the four glow, and it is dimmer when only some do.
- **A swinging leaf uses the same rule as the wall pass**, so a door does not change its look when it starts to move.
- **Object sprites have no copies.** They still pick from the 128 px sprite at every distance.

Measured on 2026-12-23 in headless Chromium: the wall or floor is cut into patches of an eighth of a cell, and the number is the mean change of a patch's brightness, of 255, from one frame to the next in a strafe of a quarter pixel a frame.

| Scene | High before | High now | Normal |
|---|---|---|---|
| Forest wall, 8 cells, 220 rows | 1.74 | 0.99 | 1.59 |
| Dungeon wall, 6 cells, 220 rows | 0.90 | 0.56 | 0.76 |
| Dungeon wall, 9 cells, 460 rows | 0.52 | 0.47 | 0.49 |
| Sewer brick, 7 cells, 300 rows | 0.86 | 0.83 | 0.88 |
| Timber wall, 6 cells, 220 rows | 2.29 | 2.00 | 2.42 |
| Timber wall, 8 cells, 220 rows | 2.79 | 1.58 | 2.62 |
| Cave wall, 7.5 cells, 460 rows | 0.83 | 0.84 | 1.01 |
| Stone floor, 7 to 9 cells, 460 rows | 0.89 | 0.61 | 0.76 |
| Curtain, 8 cells, 220 rows | 1.82 | 1.40 | 1.29 |
| Archway in a temple, 9.5 cells, 460 rows | 0.73 | 1.24 | 1.25 |

An archway is the one scene that is less steady than before. Over distances from 3 to 10 cells at 460 rows its mean is 1.10 in a temple, against 0.98 before and 1.07 at Normal. With the frame and its joints left out it was 1.09, so nearly all of that rise comes from the smaller copies. In a dungeon the frame adds about half of it (0.68 before, 0.73 without the frame, 0.77 now).

Steadiness and crispness pull against each other. The first version of the copies switched at once, from 1.3 and 2.6 texels a pixel. It was steadier (0.36 for the dungeon wall at 220 rows), but brick joints smeared, and a whole wall changed in one frame as the player walked up to it: 5.4 of 255 for sewer brick, where the other frames change less than 1 on average. The largest frame of that walk is now 1.6. Crispness is the mean difference between neighbouring pixels, as a share of Normal's: sewer brick at 9 cells and 460 rows has 0.90, where the first version had 0.44. Large plain blocks are the softest, at about 0.7 (giant's hall).

At 300 rows or fewer, which High uses only on a slow computer, a wall more than about 8 squares away falls below 0.7 of Normal's crispness (dungeon: 0.60 at 9 squares and 0.53 at 11).

The column mix costs time. In paired runs on a shared computer, the city at 460 rows took about 4 percent longer than before (2 to 7 in seven runs) and a town about 3 percent. Dungeon, forest, swamp and sewer did not get slower. At 720 rows the six maps were within 3 percent.

`exit()` lets the level's pictures go, so nothing is kept after the walk.

### Marks that repeated or read as cracks (#180)

- **Timber plaster.** Every wall cell shared one texture, so its hairline crack showed on every cell. At High a `timber_frame` wall has four versions (`CRACKS` in `src/editor/raycaster.ts`), alike but for the crack; one has none. `crackAt()` picks one by the cell's place on the map, and no version stands beside itself along a wall. The versions come last in the texture list, so no other texture changes. A window and a secret door keep the first version.
- **Archway.** The wedge lines and the jamb courses ended in the open wall and read as cracks. They are now short and faint, and stay inside a narrow, slightly lighter stone frame round the opening. The frame has no dark line round it, because that line flickered. The courses fall on the wall's own rows of blocks, or every 8 units on a wall that has none.

### Shaded sprites (shading kit, #95)

Objects redrawn with the shading kit look rounded, lit by a soft lamp from above and a little to the left. The sprite helpers sit next to `box`, `orb` and `pg` in `src/editor/sprites.ts` and take the same arguments: `kBox` (a shaded rectangle; `f = 2` for a rounded lid; add 4 for a sunk part lit from the other side), `kCyl` (an upright cylinder, lit from the left and shaded across its width however squat it is; form 3), `kOrb` (a ball; an optional sixth argument picks another form, such as 3 for a round pot lit across its width) and `kPg` (a shaded polygon). `kGround(c)`, called last, darkens the bottom of everything drawn so far, so a standing object meets the floor. They share one colour ramp and one set of shading steps with the map icons, through `Render2D.kit`. Every step draws with `source-atop`, so it never changes a sprite's alpha or silhouette: the raycaster draws a texel only when its alpha is at least 128, and a soft shadow painted on transparent pixels would turn into a hard dark slab. Fire and glow are never shaded. A `FULLBRIGHT` object such as the brazier keeps its flame as it was and shades only its solid parts. Each sprite must stay within 8 grey levels of its old average brightness at 64 and 128 px. To hold that, a few sprites use a gentler form, a lit or shade base, or a colour that is not in the `K` palette (the cauldron `#3d424b`, the treasure pile `#eebf45`, the ice block `#c0e6f6`), and eleven standing sprites skip `kGround`: sacks, sarcophagus, pedestal, treasure pile, fountain, gravestone, hay bale, shrine, basin, stalagmite and ice block. Batch 2 (36 plants, camp, metal, ship and light sprites) uses colours outside `K` for the bush (`#2b7038`, `#3a8647`, `#4fa05b`), the palisade (`#5a3a1a`), the tent (`#d6cfbd`, `#b4ae9d`), the archery target face (`#faf4e2`) and the stairs (`mixc` from `#d2cbbb` to `#fffdf4`). It skips `kGround` for four more: nest, ladder, candles and rope. The Sewers pump house redraw (#157) uses colours outside `K` for the pump cylinder (verdigris `#5a9c86`, copper streak `#cf8a55`, pale patches `#8fc9b0`, lid `#6aa893`) and the outfall pipe (slime `#5e8c34`, water `#27414d`, hole `#251c19` and `#0d0908`, chip `#2a1a12`, crack `#663c29`); the wheel moved up to 2.0 grey levels from main (+1.5 at 64 px, +2.0 at 128 px), the pump up to 5.0 (+5.0 and +4.9), and the pipe 0.1 (0.0 and -0.1). Each exception was measured: with main's colour, or with `kGround`, each of these sprites moved 8.2 to 23.7 grey levels. The palm tree draws main's stroke trunk first and shades it with a `kPg` polygon drawn `source-atop`, so its mask stays main's. The anvil is one `kPg`, the outline of main's three rectangles, so it reads as one block of iron. The geyser rim calls `kb` directly because it is an ellipse. No batch 2 sprite changes which pixels are opaque (alpha 128 or more) or which pixels are flame, at 64 or 128 px. A later batch may do the same when the measurement needs it, and should add the object to this list.

Entering first person at High takes longer than at Normal, because the 128 px textures are made on entry. Each High frame costs about the same as a Normal frame at the same row count: texture size does not change the work per pixel, and four light samples add at most about 0.5 ms with torch flicker on. The measured frame costs and entry times are in the Progress section of [the quality plan](research/2026-12-08-first-person-quality-plan.md), not on this page.

Changing the detail level while first person is open rebuilds the level being walked (`loadLevel`), and the player stays where they are. Changing only the row count does not rebuild anything.

If the 128 px textures cannot be made (for example, the browser refuses a canvas), the renderer writes one console warning and uses 64 px textures for the rest of the page session. High keeps its four light samples in that case. `debug().texSize` then reports 64.

Light at four samples per square is sampled at slightly different points from light at two, so the values differ a little. At the centre of a torch's own square, `e2e/editor-fp-detail.cjs` expects High to be within 10% of Normal.

### Creature sprites (#37)

A creature's sprite is not drawn in `SPRITES` (`src/editor/sprites.ts`) by hand. A loop after the table builds `SPRITES[typeId]` for every catalog entry with `creature`, from the body shape's drawing in `Render2D.kit.FIGS`, through a sprite painter that offers the same six methods as the map's painter: `box`, `cyl`, `orb`, `pg`, `bar` and `dot`. Every call uses the 64-unit grid `T`, so the same calls draw at 64 and at 128 px. A creature takes no High-only detail stream: it looks the same at both levels, only sharper at High. The loop ends with `kGround`, except for a flyer, which hovers. Creatures are not in `FULLBRIGHT`, so the room's light and fog shade them. They show no ring and no number here: those belong to the map.

**The width follows the drawing.** The texture is square. The loop squeezes the drawing across by `a = height * WALL_H / sprite3d.w`, so that stretching the texture to the billboard gives the drawing back its true proportions. `cr()` in `src/core/tables/catalog.ts` (it left `model.ts` in R1.9 X2) sets `w = height * 1.5 * wf`, where `wf` is the shape's `SHAPE_W` value or a row's own, so `a` is `1 / wf` at every size. The drawing must therefore stay within `32 * wf` units of the centre line. That budget is the same for every size of a shape, and a figure that fills it uses every texel of the texture, about 60 texels across at Normal and 120 at High. The budget for each shape follows. Each value was tuned against the shape's widest build and feature (the flyer's widest wing reach is 48 units, the dragon's snout and its stinger reach about 53 units each way).

| Shape | `SHAPE_W` | Budget, units each side of the centre line |
|---|---|---|
| humanoid | 0.9 | 28.8 |
| beast | 1.6 | 51.2 |
| snake | 1.0 | 32 |
| flyer | 1.6 | 51.2 |
| blob | 1.3 | 41.6 |
| dragon | 1.8 | 57.6 |

A row whose feature makes the drawing wider than its shape's usual span passes its own `wf` (the crocodile's jaws pass 2, and the clubs of the ogre and the hill giant pass 1). A row whose drawing is narrower than its shape's span may pass a smaller one, to use more of the texture (the gelatinous cube passes 1, against the blob's 1.3). The horses need height rather than width, so they pass `hf` 0.95. `e2e/editor-creatures.cjs` enforces the budget: for every creature, at 64 and at 128 px, the outermost column on each side must hold no ink (alpha 64 or more) above the bottom 10 percent, which `kGround` shades on purpose.

**`prepareAt`.** For an entry with `sprite3d.w` the billboard is `w` cells wide, in place of today's `min(2.4, size * 0.92)` cap, and it lifts by `sprite3d.lift` walls (in place of `FLOAT`, which is unchanged). Under a ceiling (`v.sky` is null), a creature whose height plus lift exceeds one wall is scaled down evenly, width, height and lift alike, by `1 / (height + lift)`. Indoors, a Huge or Gargantuan creature therefore fills the room from floor to ceiling and no further, and a hill giant (1.3 walls) is the size of an ogre. Outdoors, or on a level with `lighting.openSky`, it stands at its full height. No existing entry carries `w` or `lift`, so every existing billboard gets exactly today's numbers: `npm run fp-ab` prints `60 identical, 0 different`.

**`Raycaster.drawSprite(c, typeId, pw, ph)`** draws a sprite fresh into a context, `pw` by `ph` pixels from its top left, scaling width and height apart (`pw / T` and `ph / T`). The panel's own shape then undoes the squeeze. It adds nothing to the sprite cache. The printable standee sheet of a later pull request uses it. `UI.creaturesHandoff(map)` hands the 3D viewer one 128 px picture, `w`, `height` and `lift` for each creature type on the map, in the `creatures` field of the `gridwalk.handoff3d` payload (left out when the map holds none).

## The step controller

With adaptation on, the view moves along its ladder to follow the frame cost. Each level has its own rule. **Normal** keeps the rule first person always had (`createLegacyStepper`, described at the end of this section), so a given computer settles on the same step as before High existed. **High** uses `createStepper` in `src/editor/raycaster.ts`, described here. It is a pure function of the costs it is fed: it has no DOM access and no clock of its own, so a test can drive it with made-up numbers (`Raycaster.stepper`).

A "frame cost" is the time `render()` takes, measured around the call in `frame()`. It includes the copy to the canvas bitmap. It leaves out the browser's own stretching and compositing, which happen later on the graphics card. `renderOnce()` never feeds the controller, so tests that time frames do not move the step.

| Rule | Value | Why it has this value |
|---|---|---|
| Budget | 10 ms | The cost entry measurement aims for. A frame must finish in about 16.7 ms for 60 frames a second, and the copy to the screen needs time that the measured costs leave out. The plan chose about 10 ms for drawing. |
| Window | 30 frames | The controller acts only on a full window, and clears it after every move. At 60 frames a second that is half a second of evidence. The median ignores a stray slow frame, such as one caused by garbage collection. |
| Drop | One step down when the median cost is over 13 ms (`DROP`) | 13 ms is the threshold first person has always dropped at. Dropping at the 10 ms budget instead put High one step below the original picture on a CPU slowed four times: 380 rows cost about 8.5 ms there, which the old rule kept. With the same threshold, High never settles below the step Normal's rule would keep. |
| Rise | One step up when `median * (next rows / current rows)^2 <= 0.75 * budget` | Cost follows pixel count, which is rows squared (measured in the plan: 460 rows cost 2.8 ms and 720 rows cost 6.4 ms on the fast CPU, a ratio of 2.3 against the 2.5 that rows squared predicts). Three quarters of the budget (7.5 ms) leaves headroom for a prediction that is a little low, and stays well clear of the 13 ms drop, so a rise is not undone by the next window. |
| Cool-down | 5000 ms after the last drop | Each step change rebuilds buffers and visibly changes the picture. Without a wait, a view near its limit would flip between two steps. |
| Never leave the ladder | Index stays between 0 and the last step | A drop at the first step and a rise at the last step do nothing. |

**Normal's rule** (`createLegacyStepper`, test hook `Raycaster.legacyStepper`) is the original one, unchanged: one step down after 26 frames in a row over 13 ms, one step up after 241 frames in a row under 5 ms, and any frame in between resets both counts. One instance lives for the whole page, so the step carries over between entries, as it always did, and Normal starts at 380 rows the first time. Normal has no entry measurement.

High needs a different rise rule. The plan found that the fixed "under 5 ms" rule would stop climbing at 640 rows on a desktop that can afford full resolution, because the 640-row step already costs 5.0 ms. The prediction replaces it at High only.

What this gives, measured 2026-12-09 on the owner's desktop in headless Chromium, dungeon sample, 1440 by 900:

| Level | Normal CPU | CPU slowed 4x | Before High existed |
|---|---|---|---|
| Normal | 380 rows, then 460 after about 5 s | 380 rows | The same: 460 at normal speed, 380 slowed |
| High | 828 rows (full height) after entry measurement | 380 rows after entry measurement | Not applicable |

### Entry measurement

Each time first person is entered at High with adaptation on, the view measures afresh:

1. It starts at 460 rows and holds the view dark (`fade` is set to 1 and does not fall while `entry` is set).
2. It throws away the first 3 frame costs. The first frames after entering are slow while the browser warms up.
3. It takes the median of the next 8 costs and jumps straight to the highest step whose predicted cost, `median * (step / current)^2`, is at most the 10 ms budget. If no step fits, it jumps to the lowest step. The function is `entryRung`.
4. The view fades in from there, and the step controller takes over.

That is 11 frames, about 0.2 s on a fast computer and about 0.6 s on a CPU slowed four times. Because the view is held dark until it finishes, the jump to the measured step is never seen. A first version let the normal 0.24 s fade run during measurement, and the jump landed just as the fade ended. Normal's entry fade is unchanged: it starts at 0.6 and falls by 2.5 a second.

If a pin gives exact rows together with adaptation on, there is no entry measurement. The view starts at those rows and only the controller moves it.

### The one-time note

On High with adaptation on, the first time the stepper drops a step while the DM walks, a HUD note says `High detail lowered to N rows to keep it smooth`. It shows once per page session (`loweredSaid`), so a view that keeps stepping does not repeat it. Entry measurement never shows the note: it picks a size during the fade-in, before the DM has seen a sharper picture, so nothing was lowered from the DM's point of view.

## Open floor edges (#63)

A level with `lighting.openEdges` has no wall where floor meets empty space. `Prepared.rim` holds the texture of the rock there, and -1 on every other level. With -1 a frame costs one test of a constant for each step of a ray.

- **The empty squares** take one flat colour. Under an open sky it is the colour of the sky at the horizon, so no seam shows there. Under a ceiling it is the full colour of the fog, above the horizon and below it.
- **The rock** is drawn by `drawRim()` in `src/editor/fp-render.ts`, from inside the ray walk of the wall pass, at the moment a ray comes from empty space onto land. It reaches `DROP` (1.5) squares down. It takes the fog by its distance, as walls do, and fades downward into the colour of the empty squares. It stands under every outline edge, also under a drawn wall, door, window or fence.
- **It writes no depth.** Everything farther off stands on the floor or above it, so it ends above the row where the rock begins. Everything that overlaps the rock is nearer and is drawn later. The part behind nearer land is clipped at the row where that land ends.
- **A ray may take `w + h + 1` steps** instead of 96, because no wall stops it at the edge of the land. With 96 steps, land far off on a large map would have no rock.
- **The texture** is the setting's own wall. Walls of timber, planks, wallpaper or thicket get plain rock, and a ship keeps its planks.

## Doors that swing, and water that ripples

Two things move in first person, and both stop moving when Reduce motion is on (the Preferences setting, `setReduceMotion`).

**Doors.** A wood, iron, double or barred door (and a locked one, once it has been unlocked and opened) swings on a hinge over `DOOR_MS` (250 ms) instead of sliding. It always swings away from the player who opens or closes it. `startDoorAnim()` picks the side when the swing starts, from where the player stands against the edge line, and keeps it for that swing; the animation records it as `away` (+1 is south of a north edge or east of a west edge). A door flipped mid-swing keeps its side and turns back from where it is. The hinge is at the end where the 2D map draws it: the west end of a north edge, the north end of a west edge. A double door is two half-width leaves hinged at both ends, which both swing away. A portcullis still rises, a curtain still draws aside, and an archway has nothing to animate.

Opening, the leaf turns from shut to 90 degrees on the far side. Over the last `FADE` (30 percent) of the turn it thins out in a 4 by 4 ordered dither, so at 90 degrees nothing is left and nothing pops. Closing runs the same path backwards: the leaf appears out of the dither at 90 degrees on the far side and turns shut. The opacity is a function of how open the leaf is, not of time, so a door flipped mid-swing stays continuous. Once the swing is over, an open door is drawn exactly as before, which is not at all: a frame with no door animating is the same frame main draws, pixel for pixel (`e2e/editor-fp-motion.cjs` checks a door opened with E against one loaded open, and `npm run fp-ab` covers the rest of Normal).

The leaf is not on the edge while it turns. `animHit()` lets rays pass, and `drawLeaves()` draws each leaf as a thin textured quad after the walls and before the billboards. Per screen column it intersects the ray with the leaf's segment, takes the texture column from where it hits, and draws the same wall-height strip as the wall pass, with the same light, fog and a side shade that follows the leaf's direction. At 0 degrees a leaf is the whole edge, so the first frame of an opening swing is the closed door pixel for pixel, and the last frame of a closing swing hands over to the wall pass with no more change than one step of the swing. Each leaf pixel is drawn only where no wall is nearer, and it writes its depth into the wall depth buffer. The billboards drawn next test that buffer as they always have, so a billboard in front of a leaf is drawn over it, and one behind it is hidden. A barred door keeps its see-through gaps, because transparent texels are skipped. As the door opens its hinge slides in by `PULL` (0.05 cell), so a leaf near 90 degrees never lies exactly on a wall line beside the doorway, where it would flicker against it.

Because the leaf swings away, no part of it comes nearer to the player than the door line while the player stays on their side of it. The leaf only ever occupies the square on the far side of the door: its hinge stays on the edge and its free end stays within one cell of the edge. Collision, sight and light are unchanged: `canStand`, `Model.castRay` and the baked light read the map, where the edit and the collision change at once and an open door is an open gap.

**Fences (#55)** use the same idea. The wall pass skips an edge with the code `E_FENCE`, and `drawFences()` draws the boxes of `fenceBoxes()` (`src/core/fences.ts`) after the leaves and before the billboards. For each column it finds where the ray enters and leaves a box, and draws the front and, from above, the top. Every pixel is tested against the wall depth buffer and writes its own depth, so a billboard behind a railing shows between the bars. The heights are shares of the wall height, and all are under the eye. A level without fences makes no fence textures and skips the pass. About 1,900 fences on one level mostly cost 1 to 4 ms a frame more than as many windows at Normal, and 1 to 8 ms at High. The dearest view, along many rows of hedges, cost about 5 ms more at Normal and 16 ms more at High. All of this was measured on the test machine without a graphics card (2026-12-25), and an ordinary map has far fewer fences.

**Gates (#55)** are drawn by `drawFences()` too, also when they are open. A closed gate has the edge code `E_GATE`, which the wall pass skips as it skips `E_FENCE`; it stops the player, and F passes it as it passes any closed door. A locked gate has the code `E_FENCE`, so F does not pass it. While a gate swings, its boxes keep the place where the swing ends, and `drawFences()` turns the view round the hinge by the part of the swing that is left. So the drawing loop is the same, and the last frame of a swing equals the frame of a gate that was loaded that way. The leaf always swings to the side that the map shows, and not away from the player. On a map with a gate on all 1,404 sides, a frame took about 10 ms at Normal and 31 to 33 ms at High with wooden gates, and 7 ms and 23 ms with iron ones. The same map took 7 to 10 ms and 22 ms with wooden fences, 6 ms and 20 ms with railings, and 10 ms and 38 ms with hedges (2026-12-25, on the test machine without a graphics card).

The leaf pass runs only while a door swings, and only for that door's leaves. A swing frame draws the open doorway behind the leaf and then the leaf over it, so close to a door it costs about as much as the closed-door view and more than the open one. At High, 720 rows, standing 0.4 to 0.7 cells from a door, a swing frame cost 0.9 to 1.15 times the closed-door view and 1.1 to 1.5 times the open view on the test machine; an independent review measured up to 1.34 times the closed view and 1.83 times the open view, nearest the closed angle. On a machine whose High step already runs near the 13 ms drop line, toggling a door again and again from close by can make the step controller drop one step, which main's cheaper slide did not. Reduce motion skips the swing: E shows the open doorway or the closed door at once, exactly as main does.

`debug().leaves` reports what the leaf pass drew in the last frame: `px`, the number of leaf pixels, and `near`, the nearest depth among them (`Infinity` when none). `doorAnims()` reports each running animation's `away`. The e2e script reads both.

**Water.** Water, shallows and swamp show a gentle ripple. `rippleFrames()` builds `RIPPLE_N` (6) frames of each of those textures when the texture set is built. Frame 0 is the texture itself, byte for byte. The others shift the rows and columns by a travelling wave, in whole texels and wrapping at the tile edge, so the tile still joins its neighbours and nothing does trigonometry while drawing. `render()` picks a frame from the frame time (`floor(tNow / 190) % 6`, so one loop takes about 1.1 s) and swaps those textures into a copy of the texture list for that frame; frame 0 leaves the list alone. Ice shares the water drawing but is not in `RIPPLE_IDS`, so it never moves. A floor decal stamped on a water square (a flat object) is its own texture and does not ripple. Reduce motion holds frame 0.

At High the frames are 128 px and cost about 64 KB each, three textures with five extra frames each, built once per setting and size.

Screenshots and the ripple: because the ripple follows the clock, any script that takes a first-person screenshot of a view that could hold water pins the clock with `Gridwalk.Raycaster.pinClock(0)` next to the detail pin (`pinClock(null)` follows the frame time again). `pinClock(ms)` holds the time that the torch flicker and the ripple read, and leaves door animations on the real clock. Without it, two runs of the same script differ in the torch light across every wall (14 percent of the pixels of `d1-fp-start` on one pair of runs, before this change too). `pinRipple(n)` holds only the ripple frame and is used by `editor-fp-motion.cjs`. The reference screenshots `d1-fp-start`, `d3-fp-level2`, `p5-fp-door` and `y-fp-tower` are taken by scripts that pin the clock. Two runs of every reference script now differ by about 0.005 percent of the pixels at most (0.0052 percent of `fp-high-dungeon` in the worse of two measured pairs of runs). The two High references run under Reduce motion, which holds frame 0 anyway. `npm run fp-ab` runs under Reduce motion too, so water is frame 0 there.

## Preferences, not map data

Three browser preferences hold the choices. The editor's `store` helper keeps them next to its other `gridwalk.` keys.

| Key | Values | When unset |
|---|---|---|
| `gridwalk.fpDetail` | `"normal"` or `"high"` | High |
| `gridwalk.fpSmooth` | `"on"` or `"off"` | Off (crisp pixels) |
| `gridwalk.fpMouse` | `"lock"` or `"drag"` | Hold and drag (the default since 2026-12-11, the owner's choice to try; before, Mouse lock) |

They are not map data because they describe the computer and the person, not the map. A DM who opens a shared map should get their own screen's setting, and the save format (schema v2) needs no new version. The Preferences dialog (`openPrefs()`, opened by the gear button) writes them. `init()` reads them and calls `Raycaster.setDetail(...)` and `Raycaster.setSmooth(...)`, next to the `setReduceMotion` call. The mouse mode is chosen in the Walk bar (`#mbMouse`, `setMouseMode()` in `src/editor/ui.ts`), not in Preferences, and `init()` passes it to `Raycaster.setMouseMode(...)`. The control ids are `help-fp-detail` (a select) and `help-fp-smooth` (a checkbox). Keep those ids, with their old `help-` prefix, because the tests use them.

## What touch can do

Walk on a touch screen can look, and nothing more (#301):

| Gesture | What it does |
|---|---|
| One finger that drags | Looks around, as far for each pixel as a drag with the mouse button held. The first 8 pixels only tell a drag from a tap. |
| A tap | Nothing. With Mouse lock on, it does not capture the pointer. |
| A second finger | Nothing of its own. The first one on the view goes on looking. A thumb that rests on the panel, the rail or a bar does not count, so another finger can look meanwhile. |
| A pinch or a swipe | The page does not zoom, scroll or go back; the first finger looks around, as in any drag. `#stage` in `index.html` has `touch-action: none`, which also covers the small map, the hint at a door, the warnings and the level button. The bars and the rail around the view allow no pinch either. The root has `overscroll-behavior: none`. |
| Two fingers while the page is zoomed | They move and zoom the page. A pinch on the texts of the panel zooms the page, and then the view can fill the whole screen, so there has to be a way back from it. The editor sets `--z` on the body while `visualViewport.scale` is above 1, and `touch-action` reads it. |

Touch cannot walk, open a door, use stairs, or switch walking through doors and walls. All of these are keys. They would need buttons on the screen, which is a new feature and is not built. The level button does take you to another level by touch, and the Map button takes you back.

The code is one listener in `build()` in `src/editor/raycaster.ts`. It hands a finger's moves to `onMouseMove()`, so the finger and the mouse turn the view by the same rule. It calls off the mouse press that a browser makes of a tap.

The checks are in `e2e/editor-touch.cjs` (see [TESTING.md](TESTING.md#touch)). They are emulation: nobody has tried this on a real tablet.

## Sound

Walk can play quiet background sound, made in code with the Web Audio API. There are no sound files and no network requests. It is a browser preference and it is off by default: `gridwalk.ambience` (`"on"` or `"off"`) and `gridwalk.ambienceVolume` (0 to 100, 50 when unset). The Preferences dialog has a "Sound in Walk" checkbox and a volume slider that is disabled while the box is off. Like the other preferences, it never goes into map data, saves or share links.

The code is one block in `src/editor/raycaster.ts`. The UI pushes the preference in with `Raycaster.setAmbience(on, volume)` at start-up and when it changes. Nothing is created in Map or Bird's-eye. The `AudioContext` is made the first time Walk starts with the preference on, which is a key press or a click, so browsers accept it. It resumes on entering Walk and suspends (after a short fade) on leaving Walk, when the page is hidden, and when the preference is turned off while walking. The volume applies live.

All four beds come from one noise buffer, made once with a small local seeded generator. It does not touch the map generators' stream or anything the raycaster draws with. Every 250 ms the mix moves toward its targets with `setTargetAtTime`, so nothing clicks:

| Bed | What it sounds like | When it is on |
|---|---|---|
| drip | Sparse, randomly timed filtered clicks over a very low room tone | The walked level has no open sky, and the setting's row does not have `"dry"` in `ambience`, as Lighthouse does |
| wind | Low-passed noise with a slow swell | The level has open sky (`lv.sky`, from `lighting.openSky` or the setting) |
| sea | Slow swells of filtered noise | Open sky or a coastal setting, and Water or Shallows within 5 cells of the viewer (louder the closer); a coastal setting never goes below 0.5. A setting is coastal when its row in `src/core/tables/settings.ts` has `"sea"` in `ambience`, as Coast, Pirate cove and Lighthouse do |
| fire | Sparse crackles | Louder the closer the nearest fire object is, and nothing beyond 6 cells. Fire objects are torch, brazier, campfire, forge, fireplace, fire, bonfire, lava, the giant's hearth and the signal fire |

`Raycaster.debug().ambience` is `{ on, state, beds: { drip, wind, sea, fire } }`. `state` is the `AudioContext` state, or `"none"` when none was made. `beds` holds the target gains from 0 to 1 and is computed even with sound off, so tests can check the choice without audio. Sound never touches a drawn frame: `npm run fp-ab` still prints 60 identical. The check is in `e2e/editor-fp-modes.cjs`, which wraps `AudioContext` to count constructions.

## Test hooks

These are on `window.Gridwalk.Raycaster`.

| Hook | What it does |
|---|---|
| `setDetail(level, opts)` | `level` is `"normal"` or `"high"` (anything else means High). `opts.rows` pins an exact row count and turns adaptation off unless `opts.adapt` is given. `opts.adapt` defaults to true when there is no pin. It applies at once when first person is active, or at the next `enter()`. The pin lasts for the page session across entries, until `setDetail` is called again. |
| `pinClock(ms)` | Holds the time that torch flicker and the water ripple read at `ms` (door animations keep the real clock), or follows the frame time again when null. Scripts that take first-person reference screenshots pin it at 0. |
| `pinRipple(n)` | Holds the water ripple on frame `n` (0 to 5; 0 is the plain texture), or follows the frame time again when `n` is null. Reduce motion still wins. See "Doors that swing, and water that ripples". |
| `setAmbience(on, volume)` | Sound in Walk: `on` is the preference, `volume` is 0 to 100. Applies at once while walking. See "Sound". |
| `setSmooth(on)` | Sets `image-rendering` on `#fp` to `auto` (smooth) or `pixelated` (crisp). |
| `legacyStepper` | `createLegacyStepper({ ladder, index })` returns `{ push(costMs), index }`: Normal's original rule. `push` returns the new index when it moves, otherwise -1. |
| `stepper` | `createStepper({ ladder, index, budget, dropAt, window, coolDown, riseFactor })` returns `{ push(costMs, nowMs), index, reset(i), setLadder(l, i) }`. `push` returns the new index when it moves, otherwise -1. |
| `entryRung(ladder, index, cost)` | The pure entry-measurement choice. |
| `ladderFor(level, viewHeight)` | The ladder for a level and a view height. |
| `renderOnce()` | Draws one frame and returns its cost. It never feeds the controller. |
| `poke({ x, y, a, pitch })` | Sets the player position, angle and pitch. |
| `setMouseMode(mode)` | `"drag"` (the default: hold a button on the view and drag; never captured) or `"lock"` (the pointer is captured on entry and on a click on the view). Anything else means `"drag"`. Switching to `"drag"` while captured frees the pointer without leaving first person. |
| `releaseMouse()` | Frees a captured pointer without leaving first person, as M does. The `?` key uses it before it opens the shortcuts. |
| `goToLevel(i, start)` | Walks level `i` instead: same spot if it can stand there, else at `start` (from `Editor.walkStart()`). The level button and the Levels panel use it while walking. |
| `walked()` | `{ id, name }` of the level being walked, or null outside first person. The walker knows its level by this id, not by its place in the list. |
| `reconcile()` | Finds the walked level again by id after an edit, undo or redo, and returns its index, -1 if it is gone, or -2 if it changed and has no floor left to stand on. A level that changed (any op on it, its replacement, a new set of levels, or a map property such as the setting, all reported by `noteOp(op)` from the editor's History listener) is prepared again; the player stays put if they can stand there, else moves to the nearest open square they could walk to if objects were no obstacle (so it stays on their side of walls and closed doors), or to the nearest open square anywhere when there is none. Walk itself, a level change (by the list, stairs or a ladder) and G do the same for a walker who cannot stand. `Editor.syncWalk()` calls it from `fixLevelIndex()`, so it runs after every edit, undo and redo; on -1 or -2 it ends first person at once and shows a message that says why. |
| `debug()` | Returns `W`, `H`, `fps`, `x`, `y`, `a`, `level`, `levelId` (the walked level's id), `stale` (an edit touched that level since it was prepared), `sprites`, `locked`, `mouse` (`"lock"` or `"drag"`), `ghost`, `passDoors`, and the detail fields `detail`, `adapt`, `smooth`, `ladder`, `rows` (the pin, or 0), `fade` (the entry fade still to run, 0 when the view is fully bright), `measuring` (true until entry measurement has picked a step), `texSize` (64 or 128) and `lightRes` (2 or 4). While first person is open, those two describe the level being drawn; otherwise they describe what the next entry will use. It also returns `ambience` (see "Sound") and `leaves` (`{ px, near }`, what the door leaves drew in the last frame; see "Doors that swing, and water that ripples"). |

Every e2e script that takes a first-person screenshot must pin detail before it enters first person:

```js
Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }); // screenshots must not depend on machine speed
```

The reference screenshots were taken at 380 rows. Without the pin, a fast or slow machine would pick a different step and change the picture.

## Proving that Normal is unchanged

`npm run fp-ab` runs [scripts/fp-ab.cjs](../scripts/fp-ab.cjs). It builds the editor from the baseline named in `scripts/fp-ab.baseline` (`main`, which means `origin/main`, unless a commit is frozen there) into a temporary folder, builds this checkout fresh with Vite (`npm run build`, into `dist/`; the one-file copy is not used), and compares first-person canvas pixels (by hash) for every sample map at each of Normal's four row counts. A correct result is `60 identical, 0 different`. Run it before any first-person change and again after. An art-only pull request, one that only redraws sprites, textures or door and window looks, may end with some frames different under decision D12 in [TRANSITION.md](TRANSITION.md): it lists what it redrew and attaches before and after screenshots at Normal and High.

What it proves: at those 60 combinations, Normal draws walls, floors, ceilings, sprites, light and fog byte for byte as the baseline does, and a step change does not alter the pitch.

What it does not prove: other positions or pitches, walking, door animation (`e2e/editor-fp-motion.cjs` covers the swing, and checks that a door opened with E ends exactly as a door loaded open), the water ripple (Reduce motion holds frame 0), torch flicker, High detail, the HUD and minimap, other window sizes, other browsers, or which step the controller picks. For High detail, run `node scripts/fp-ab.cjs --detail high`. It makes the same comparison at 300, 460, 640 and 720 rows and fails on a difference. Run it after a change that must not change High. CI does not run it. The header of the script lists these limits and explains how it stays repeatable. [TESTING.md](TESTING.md#first-person-ab-check) has the short form.

## Checklist for a new detail feature

Stage 2 of the plan added 128 px textures and four light samples per square at High by following this list. Use it for any later feature.

1. Run `npm run fp-ab` on the untouched branch first. It must print `60 identical, 0 different`.
2. Make the feature apply only when the detail level is High. Do not change what a code path draws at Normal. Normal keeps 64 px textures, `LR` of 2 and its four steps.
3. If the feature changes what is drawn per frame, check whether the step controller's cost prediction still holds. The prediction assumes cost follows pixel count.
4. If a feature costs time only on entry (as 128 px textures do), measure that cost on a slow CPU and decide whether it belongs inside the 0.24 s entry fade.
5. Read the level through the same names the hook needs: keep `fade`, `RES`, `resIdx`, `setResolution`, `renderOnce`, `poke`, `debug` and the `return { enter, exit,` anchor, and keep the two built-in test hooks `__abPrep` and `__abRows`, which sit after `enter, exit,` in `src/editor/raycaster.ts` and which `scripts/fp-ab.cjs` calls. For an older baseline without them, the script injects the same text before the anchor.
6. Keep the preference in a browser key (`gridwalk.` prefix), never in the map. If the feature has its own switch, add a Preferences control (`openPrefs()` in `src/editor/ui.ts`) with a stable id and one plain-words hint.
7. Update the pinned High screenshots (`fp-high-dungeon.png`, `fp-high-village.png`). Their references come from a Linux CI run through `npm run screenshots:accept -- <folder>`, never from Windows or macOS.
8. Add a check to `e2e/editor-fp-detail.cjs` for the new behaviour.
9. Add a line to `CHANGELOG.md` and update this page.
10. Run `npm run check`, `npm run e2e`, and `npm run fp-ab`, and look at the screenshots.

## What is not verified

Everything here was run in headless Chromium on one Windows desktop. The owner has tried and used the editor quite a bit (2026-12-19), with a real mouse and graphics card, but a change an agent makes has not been tried by a person until the owner tries it.

- **Real laptops.** The step controller's budget, window and cool-down were chosen from desktop numbers and a 4x CPU slowdown that only stands in for a weak laptop. Whether High settles where the plan expects on real weak hardware is unknown.
- **Retina and 4K screens.** FULL is in CSS pixels. How a high-density screen looks and performs is untested.
- **Safari and Firefox.** `image-rendering: pixelated` and the smooth setting were checked only in Chromium.
- **iPads and touch devices.** Looking around by touch was checked in Chromium's touch emulation only. Nothing was tried on a tablet, and walking needs a keyboard.
- **The look of High and of smooth scaling.** The test screenshots prove that High at 720 rows draws and does not change between runs. They do not prove it looks better to a person.
- **Frame time on slow machines in real use.** The controller's behaviour is tested with made-up costs, not with a genuinely slow computer.
