# Creature kit for tokens on the map and in first person

This file specifies the creature kit for issue #37 (creature tokens). A later agent should be able to build all six body shapes and the whole starter list from this file alone. The kit follows decision D11 in `docs/TRANSITION.md`: creatures come from six body shapes, each varied by size, colour and one feature.

The prototype is commit "taste: creature kit, humanoid shape, goblin and ogre" on the local branch `taste/creature`, in the worktree `.claude/worktrees/taste-creature`. It sits on the shading kit commit `0cdc25c` (branch `taste/art-kit`), because every creature is drawn with the shading kit's helpers. It builds the standing humanoid shape and two creatures from it: a goblin (Small, one square) and an ogre (Large, 2x2). Both are new catalog ids in a new Creatures category, so no existing map changes.

The recommendation is to keep the prototype's look: a front-on figure, cropped to a bust inside a coloured ring on the map, and the whole figure in first person.

## What the DM sees

| Where | What the DM sees |
|---|---|
| The library | A new Creatures group, between Connectors and Markers, offered in every setting. |
| The map | A round token that fills the creature's space: one square for Tiny to Medium, 2x2 for Large, 3x3 for Huge and 4x4 for Gargantuan. Tiny takes half a square. Inside the ring is the creature from the head to the waist, lit from the top left like every other object. |
| The ring | Red for a foe, blue for an ally, amber for a neutral creature. The line also differs, so a grey print or Parchment still tells them apart: foe solid, ally doubled with a pale centre line, neutral dashed. |
| The badge | A small white disc at the ring's lower right with the label's closing number. A goblin labelled "Goblin 3" shows a 3. The full label still appears as the usual label beside the token. |
| First person | The whole creature, standing on the floor at its height, lit by the room. There is no ring and no number. |
| A Player copy | Not built yet. See "Player copy" below for the design. |

The pictures are in `../shots/`. Start with `creature-map-tactical.png` (today's Monster spawn markers next to the tokens), then `creature-sides.png`, `creature-crop.png`, `creature-fp-after-high.png` and `creature-sprites.png`. `creature-manifest.json` describes each picture in one sentence.

## Decisions this file settles

| Question | Decision | Why |
|---|---|---|
| Token picture | The front-on figure, the same drawing as the first-person sprite, cropped to a bust inside the ring | One drawing per shape serves both views, which halves the bytes. A DM also recognises the same goblin in both views. A bust makes the face large enough to read at 40 px per cell. |
| Rotation | The token always stays upright. Rotation is saved but not drawn. | An upside-down portrait reads as a mistake. A facing notch on the ring could show rotation later for about 100 bytes. |
| Movement and sight | Creatures block neither. | Tokens move often, Tiny creatures share squares, and a corridor full of goblins must not trap the first-person camera. |
| Drawing layer | Layer 2, with the markers (`objectLayer` in `legacy/01-model.js`) | A token draws over furniture, rugs and walls, and a click on a square picks the creature before the table under it. |
| Shadow | A small offset dark disc drawn by the token itself, in Tactical and Painted only | Layer 2 gets no cast shadow from `drawShadow`, and Parchment has no shadows. |
| Side | `props.side` on the object: `"ally"` or `"neutral"`; absent means foe | Most placed creatures are foes, so most saves gain nothing. `canonical()` keeps unknown props keys, so there is no `SCHEMA_VERSION` bump (rule 2). |
| Number badge | The trailing digits of `props.label`, at most two | The label already exists and already round-trips. A separate number field would duplicate it. |
| First-person ring and number | Not shown | The sprite cache key is `typeId@size + look`, so a texture cannot carry a per-object colour or number. A walkthrough is also the players' view, where game-piece rings look out of place. The plan's wording could be read as a ring and a badge in both views, so the owner should confirm this in the taste round. |
| Settings | Every creature uses `settings: ALL` and never enters an `objectPalette`, a theme or a prebuilt recipe | Decision D13: the generators read the palettes, so this keeps every generated map byte-identical. |
| Names | System Reference Document 5.1 or common folklore only | AGENTS.md rule 1. Nothing the document leaves out, such as beholder, mind flayer, displacer beast or umber hulk. |

## Data: one catalog row per creature

Creatures are rows at the end of `CATALOG` in `legacy/01-model.js`, after `player_start`. Appending keeps every earlier index in place; `legacy/03-editor.js` uses `CATALOG[6]` as a fallback.

```js
/** Creature sizes: squares a side, and standing height (1 is the wall, the tallest first person can draw). */
const SIZES = { T: [1, 0.2], S: [1, 0.45], M: [1, 0.75], L: [2, 1], H: [3, 1], G: [4, 1] };
const cr = (typeId, name, size, shape, skin, garb, feat) =>
  entry(typeId, "creature", name, SIZES[size][0], SIZES[size][0], false, false, bb(SIZES[size][1]), ALL, { creature: { shape, size, skin, garb, feat } });

// at the end of CATALOG:
  cr("goblin", "Goblin", "S", "humanoid", "#86a03c", "#6b4a2c", "ears"),
  cr("ogre", "Ogre", "L", "humanoid", "#b59a6c", "#5e6a40", "club"),
```

| Field | Meaning |
|---|---|
| `typeId` | A new lowercase id with underscores, such as `giant_rat`. It is saved in maps, so never rename it later. |
| `name` | What the library shows, in sentence case. |
| `size` | One letter: `T` Tiny, `S` Small, `M` Medium, `L` Large, `H` Huge, `G` Gargantuan. It sets the footprint, the first-person height and the shape's build. |
| `shape` | A key of `FIGS`: `humanoid` today; later `beast`, `snake`, `flyer`, `blob` and `dragon`. |
| `skin` | The main colour: skin, scales, fur, hide or jelly. |
| `garb` | The second colour: clothes, armour, belly, mane or wing membrane, depending on the shape. |
| `feat` | One key of the shape's own feature table, `FEATS[shape]`, or `""` for none. |

The `creature` object is catalog vocabulary, like `dmOnly`. It is never saved. `CATEGORIES` gains `{ id: "creature", name: "Creatures" }` before the markers, and `objectLayer` returns 2 for any entry with `creature`. `src/core/gridwalk-core.d.ts` declares `creature?` on `CatalogEntry`.

The final pull request will also need per-shape heights, because a wolf is lower than a man of the same size class. Add a factor table and multiply: `bb(Math.min(1, SIZES[size][1] * (SHAPE_H[shape] || 1)))`. The factors are in "First-person size" below.

## How the drawing is shared

### One drawing per shape, two painters

Each body shape is one function in `FIGS`, inside `Render2D` in `legacy/04-render2d.js`, exported as `Render2D.kit.FIGS`. It draws the creature front-on (or in profile, for the profile shapes) on the 64-unit sprite grid. The x axis runs from the creature's centre line, negative to the viewer's left. The y axis runs down from the top of the texture, and the feet stand at y = 64.

The function never touches a canvas directly. It calls a painter `P`, and each view supplies its own:

| Method | Draws | Map token (cell units) | First-person sprite (`T` units) |
|---|---|---|---|
| `P.box(x, y, w, h, k, f)` | A shaded rectangle; `f` 0 flat, 2 curved | `kBlock(..., [0, k], 0.01, f)` | `kBox(c, x, y, w, h, k, f)` |
| `P.cyl(x, y, w, h, k)` | A capsule: a limb, a coil, a body | `kBlock(..., [0, k], min(w, h) / 2, 2)` | `kb(c, 2, ...)` with `roundPath`, lit across its width |
| `P.orb(x, y, r, k)` | A ball: a head, a hand, a belly | `kDisc(..., [0, k])` | `kOrb(c, x, y, r, k)` |
| `P.pg(points, k, f)` | A shaded polygon from a flat point list | `kPoly(..., [0, k], f)` | `kPg(c, k, points, f)` |
| `P.dot(x, y, r, k)` | A flat unshaded dot: eyes, nostrils | `circ(c, X, Y, r, k)` | `orb(c, x, y, r, k)`; see the note below |

The map painter converts each coordinate itself (`X = x * s`, `Y = y * s - R * 0.92`), so line widths and the kit's band widths stay in cell units. The sprite painter instead scales the context once (below). Colours are plain hex strings; the map painter wraps them as `[0, k]`, because the kit reads only `m[1]`.

The sprite's `dot` calls `orb`, the old flat circle helper. The shading-kit rollout plans to delete `orb` once no sprite calls it, so keep it for `dot`, or give `dot` its own two-line circle fill.

Every colour goes through the shading kit, so the five-tone ramp, the light from the top left, and Parchment's muted flat fills all apply. Do not ramp a colour darker than about grey 35; fill it with `P.dot` instead (shading-kit.md, "Don'ts").

### Features

Features live in one table per shape: `FEATS.humanoid.ears`, `FEATS.beast.tusks` and so on. The shape looks its feature up as `FEATS[shape][cr.feat]`. Separate tables matter, because the same name means different drawings on different shapes: humanoid `horns` sit on a front-on head, while dragon `horns` sweep back from a head in profile. Within a shape, a feature is shared: the humanoid `club` serves the ogre, the bugbear and the hill giant.

The shape calls its feature three times with the dimensions object `d`, passing `front` as -1, 0 and 1:

| `front` | When | For |
|---|---|---|
| -1 | Before anything else | Things behind the whole body: a cape, wings, a tail |
| 0 | After the torso, before the arms and the head | Things held or tucked behind: the ears, a club, a spear |
| 1 | After everything | Things in front: a shield, horns, bones, wraps |

A feature tests the flag and draws in one phase only. Note that -1 is truthy, so `if (!front)` means phase 0 alone. The built humanoid makes all three calls.

A phase -1 call may also change `d` before anything is drawn, for example to give a spider eight thin legs or to flatten a crocodile. That works only if the shape builds `d` first and then draws from `d`'s fields. The built humanoid does not: it draws from local constants, so its features can add parts but cannot change its proportions. Write the beast, blob and dragon shapes to draw from `d`, because their features need it.

`d` holds the shape's computed sizes. For the humanoid these are `hr` (head radius), `hy` (head centre), `sw` (shoulder half-width), `sy` (shoulder line), `ww` (waist half-width), `yh` (hip line), `ax` (arm centre, positive), `ay` (hand centre), `aw` (arm width), `k` (skin) and `g` (garb). By convention the figure's right hand is at `-d.ax`, the viewer's left; a weapon goes there and a shield goes on `+d.ax`.

### The map token

`token(c, w, h, o, cr)` in `legacy/04-render2d.js` draws, in order:

1. In Tactical and Painted, a shadow disc offset by (0.03, 0.05) cells, `rgba(0,0,0,.35)`.
2. A disc: the side colour mixed 78 percent toward `#15161a`, or in Parchment 75 percent toward white (then muted by `col`).
3. The figure, clipped to the disc, at scale `s = R * 2.8 / 64`, with y = 0 at `R * 0.92` above the centre. This shows the head to the waist.
4. The ring, `wd = max(0.05, R * 0.13)` wide, over an ink ring `wd + 1.6` line widths wide. Neutral uses a dash of `[1.7 wd, 1.2 wd]`; ally adds a `#f6f2e8` line `0.32 wd` wide down its middle.
5. The badge, if the label ends in digits and the number would be at least 6 screen pixels tall: a `#f6f2e8` disc of radius `clamp(R * 0.36, 0.15, 0.24)` at `(0.74 R, 0.74 R)` with the number in bold ink. The text is drawn in screen pixels, so it stays sharp at every zoom. Below 6 pixels the badge is left out rather than drawn as a blank dot.

`R` is `min(w, h) / 2 - 0.07`, or 0.27 for Tiny. The whole token is counter-rotated, so it stays upright. After the counter-rotation, `token` resets the kit's light to `LX = LY = 0.707`. `drawObject` had turned the light into the rotated object's frame, and without the reset a turned token was lit from the wrong side. `creature-rotation.cjs` checks that a token draws pixel-identical at 0, 90, 180 and 270 degrees in all three styles. `drawObject` now passes the object as a fourth argument to every icon function; the other 142 icons ignore it.

The crop is per shape. Profile shapes (beast, dragon) and wide shapes (flyer, blob) should show the whole body. Give each shape a crop pair, for example `FIGS.beast.crop = [1.9, 0.6]`, and let `token` read `FIGS[shape].crop || [2.8, 0.92]`. Tune the pair by looking at the token at 40 and 64 px per cell. `creature-crop.cjs` shows how to render a crop variant without editing the source.

### The first-person sprite

`legacy/05-raycaster.js` builds `SPRITES[typeId]` for every creature in a loop after the `SPRITES` table. First person stretches the square texture to a billboard `w` wide and `hg` tall (`prepareAt`, near line 510):

- `hg = sprite3d.height * WALL_H`
- `w = min(clamp(squares * 0.92, 0.45, 2.4), hg * 1.6 + 0.4)`

The sprite scales the drawing by `a = hg / w` across, around the centre line. After the stretch, the figure shows its true proportions. The drawing must therefore stay within `±32 / a` units of the centre line, or the texture clips it. The sprite then calls `kGround(c)` last, after restoring the transform, so the ground contact covers the whole texture.

Creatures are not in `FULLBRIGHT`, so the room's light and fog shade them.

Flying creatures should hover, but `FLOAT` cannot simply be reused. `prepareAt` gives anything in `FLOAT` a fixed height of 0.4 (`h: FLOAT[o.typeId] ? 0.4 : hgt`), while the width still comes from the catalog height, so the sprite's `a` compensation would be wrong. The final pull request must change that line for creatures: keep the catalog height and apply only the lift, for example `h: FLOAT[o.typeId] && !(en && en.creature) ? 0.4 : hgt`. Then add flyers to `FLOAT` with a lift of about 0.3 in the sprite loop. No existing object is a creature, so this should leave `npm run fp-ab` at 60 identical (inferred, not run).

### First-person size

| Shape | Height factor | T | S | M | L | H and G |
|---|---|---|---|---|---|---|
| humanoid | 1 | a 0.34, ±93 | a 0.73, ±43 | a 1.22, ±26 | a 0.82, ±39 | a 0.62, ±51 |
| beast | 0.6 | a 0.26, ±122 | a 0.44, ±72 | a 0.73, ±43 | a 0.49, ±65 | a 0.49, ±65 |
| snake | 0.7 | a 0.29, ±112 | a 0.51, ±62 | a 0.86, ±37 | a 0.57, ±56 | a 0.50, ±63 |
| flyer | 0.8 | a 0.31, ±104 | a 0.59, ±54 | a 0.98, ±32 | a 0.65, ±49 | a 0.52, ±61 |
| blob | 0.5 | a 0.23, ±136 | a 0.37, ±87 | a 0.61, ±52 | a 0.47, ±68 | a 0.47, ±68 |
| dragon | 0.7 | a 0.29, ±112 | a 0.51, ±62 | a 0.86, ±37 | a 0.57, ±56 | a 0.50, ±63 |

Each cell gives `a` and the half-width budget in drawing units. A Medium humanoid is the tightest: everything, ears and weapons included, must fit within ±26 units.

A small `a` also means few texels. A Tiny humanoid's `a` of 0.34 leaves a figure 40 units wide only about 14 texels wide at Normal (28 at High). Tiny creatures will look coarse in first person at Normal; keep their features bold.

There is one real limit. Heights stop at the wall, and the billboard's width stops at 2.4 cells or `hg * 1.6 + 0.4`. So in first person Huge and Gargantuan creatures stand no taller than Large ones, and Huge and Gargantuan look identical; only the map shows their size. Fixing it needs a renderer change for creatures only: let `sprite3d` carry its own width, and allow heights above 1 for Huge (about 1.3) and Gargantuan (about 1.6). Above the wall, the creature's head is drawn over the ceiling, which honestly says it is too big for the room. No existing object would change, so `npm run fp-ab` should still print 60 identical (inferred, not run). Treat this as a decision for the stage 7 pull request.

## The six body shapes

Every shape varies three ways. Size picks a build (its proportions), the footprint and the height. The two colours paint the parts. One feature adds the creature's signature. Each table row below is the starting point; adjust numbers only after looking at both views.

### 1. Standing humanoid (built)

Front view. Builds by size, all in drawing units:

| Build | Sizes | `hr` head radius | `sw` shoulders | `ww` waist | `yh` hip line | `lw` leg width | `lx` leg offset | `aw` arm width |
|---|---|---|---|---|---|---|---|---|
| small: big head, short legs | T, S | 10 | 9.5 | 8.5 | 47 | 5.5 | 4.2 | 4.6 |
| plain | M | 7 | 10 | 8.5 | 37 | 6 | 4.2 | 4.6 |
| hulking: broad, belly, small low head | L, H, G | 6.5 | 15 | 14 | 42 | 9 | 6.5 | 7.5 |

Derived: `hy = 2 + hr` (plus 3 when hulking); `sy = hy + hr * 0.8` (0.45 when hulking); `ax = sw + aw * 0.15`; `ay = yh + 4` (plus 1 when hulking).

Draw order:

1. The feature, phase -1.
2. Two legs, `P.cyl(±lx - lw / 2, yh, lw, 64 - yh)`, in the garb mixed 30 percent toward black.
3. The torso, a six-point polygon with sloped shoulders, `[-0.45 sw, sy - 2, 0.45 sw, sy - 2, sw, sy + 4, ww, yh + 3, -ww, yh + 3, -sw, sy + 4]`, in the garb, curved (`f` 2).
4. Hulking only: a belly, `P.orb(0, yh - 0.55 ww, 0.75 ww)`, in the skin.
5. A belt, `P.box(-ww - 0.5, yh - 1, 2 ww + 1, 3)`, in `#3a2a1c`.
6. The feature, phase 0.
7. Two arms, `P.cyl(±ax - aw / 2, sy + 1, aw, ay - sy - 1)`, and two hands, `P.orb(±ax, ay, 0.62 aw)`, in the skin.
8. The head, `P.orb(0, hy, hr)`, in the skin.
9. Two eyes, `P.dot(±0.36 hr, hy + 0.08 hr, max(1, 0.13 hr))`, in `#1a1418`, and a mouth, `P.box(-0.32 hr, hy + 0.48 hr, 0.64 hr, max(1, 0.1 hr))`, in `#3a1e1a`.
10. The feature, phase 1.

Features, with what each draws. The first two are built; the rest are designs:

| Feature | Phase | Draws | Used by |
|---|---|---|---|
| `ears` (built) | 0 | Two skin triangles from the head's sides, tips up and out: `[±0.72 hr, hy - 0.3 hr, ±2.05 hr, hy - 0.72 hr, ±0.78 hr, hy + 0.38 hr]` | goblin |
| `club` (built) | 0 | A tapered wooden club, `#9a6b3c`, from the right hand to the ground: `[x - 1.4, ay - 5, x + 1.4, ay - 4, x - 3, 63.5, x - 14, 60]` with `x = -ax` | ogre, bugbear, hill giant |
| `horns` | 1 | Two bone triangles, `#ddd5bf`, rising from the top of the head and curving out | kobold, minotaur |
| `tusks` | 1 | Two small `#f6f1e2` triangles from the mouth corners, pointing up | orc |
| `snout` | 1 | A short skin capsule across the lower face with a dark nose dot, and two upright ears | gnoll |
| `hood` | 0 and 1 | At 0, a garb ball 1.2 `hr` behind the head; at 1, a garb band over the forehead, so the face shows | bandit |
| `robe` | 0 | A garb trapezoid from the waist to the ground, wider at the hem, over the legs | cultist, mage |
| `sword` | 0 | A `#c0c6ce` blade rising from the right hand, with a dark crossguard | hobgoblin |
| `spear` | 0 | A wooden shaft from y 6 to 64 at the right hand, with an iron point from y 0 to 6 | guard, lizardfolk |
| `bow` | 0 | A curved wooden polygon held in the left hand, with a pale string | scout |
| `shield` | 1 | A round wooden or steel disc over the left forearm, with a metal boss | knight |
| `staff` | 0 | A tall wooden staff at the right hand with a pale blue orb on top (not emissive) | mage |
| `claws` | 1 | Three short dark triangles under each hand | ghoul, troll |
| `bones` | 1 | Three dark ribs and a spine line across the torso, and dark eye sockets over the eyes | skeleton |
| `cape` | -1 | A dark garb polygon behind the body, from the shoulders to near the ground | vampire |
| `wraps` | 1 | Two or three pale diagonal strips across the torso and the head | mummy |
| `reach` | 1 | Both forearms raised forward: short skin capsules with hands at chest height, drawn over the torso | zombie |
| `tail` | -1 | A tapering skin polygon from the hip down and out to one side | lizardfolk alternative |
| `""` | none | Nothing; the plain figure | commoner |

Measured cost: 1,333 bytes for the shape, 190 for `ears`, 141 for `club`.

### 2. Four-legged beast (design)

Profile view, facing the viewer's left, because a beast seen front-on reads as a blob. The body is a horizontal capsule centred on x = 0.

| Build | Sizes | `bl` body length | `bh` body height | `ll` leg length | `lw` leg width | `hr` head radius |
|---|---|---|---|---|---|---|
| small, low | T, S | 34 | 15 | 10 | 4 | 8 |
| plain | M | 44 | 20 | 20 | 5.5 | 9 |
| heavy | L, H, G | 52 | 28 | 18 | 9 | 11 |

The body's top is `by = 64 - ll - bh`. Draw order:

1. The feature, phase -1.
2. Two far legs, offset 2 units toward the tail, in the skin mixed 25 percent toward black: at `x = -bl / 2 + lw` and `x = bl / 2 - 1.6 lw`, from `by + bh / 2` to 64.
3. The tail: a tapering skin polygon from `(bl / 2, by + 3)` out to `(bl / 2 + 10, by + 12)`.
4. The body, `P.cyl(-bl / 2, by, bl, bh)`, in the skin.
5. The belly: a lighter garb polygon along the underside, a third of `bh` deep.
6. Two near legs at the same x as the far ones, in the skin.
7. The head, `P.orb(-bl / 2 - 0.3 hr, by + 0.2 hr, hr)`, the snout, `P.cyl(-bl / 2 - 1.9 hr, by + 0.25 hr, 1.3 hr, 0.9 hr)`, an ear triangle on top, an eye dot and a nose dot.
8. The feature, phase 1.

| Feature | Draws | Used by |
|---|---|---|
| `""` | The plain canine: pointed ear, bushy tail | wolf, dire wolf, winter wolf |
| `bear` | Phase -1 shortens the snout and drops the tail; round ears | brown bear |
| `tusks` | Two pale curved tusks from the snout; a bristly garb ridge on the back | boar |
| `mane` | A large garb ball behind the head, and a tuft on the tail | lion |
| `hooves` | Phase -1 lengthens the legs and neck; dark hooves; a garb mane along the neck | riding horse |
| `rat` | Round ears and a long thin pink tail | giant rat |
| `swarm` | Phase -1 sets `d.n = 3`; the shape draws its body three times at 0.45 scale, offset | swarm of rats |
| `spider` | Phase -1 sets eight thin bent legs, a round abdomen behind and a small head | giant spider |
| `beak` | A hooked beak in place of the snout, and a ruff of feathers round the head | owlbear |
| `jaws` | Phase -1 flattens the body and shortens the legs; a long flat snout with pale teeth | crocodile |

Crop on the map: the whole animal. Estimated cost: about 1,400 bytes for the shape and 120 to 220 for each feature.

### 3. Snake (design)

Front view of a coiled serpent with a raised neck. Builds: thin (T, S), plain (M), thick (L and up), scaling the coil widths by 0.8, 1 and 1.3.

1. Three coils from the ground up, each a capsule: widths 44, 34 and 24 units times the build scale, each 8 units tall, overlapping by 2, centred on x = 0, in the skin.
2. A garb belly stripe across the front of each coil.
3. The neck: a curved polygon rising from the top coil to the head, 7 units wide.
4. The head: an orb plus a short flattened snout, two eye dots, and a small red forked tongue.
5. The feature, phase 1.

| Feature | Draws | Used by |
|---|---|---|
| `""` | The plain snake | giant poisonous snake, giant constrictor snake |
| `hood` | A wide garb fan behind the head (phase 0) | cobra-like serpent |
| `naga` | A broader, flatter head with a human-like face and a garb crest | guardian naga, spirit naga |

Crop on the map: the head and the top two coils. Estimated cost: about 1,000 bytes for the shape.

### 4. Winged flyer (design)

Front view, wings raised in a V so the width stays close to the height. Flyers hover, which needs the `prepareAt` change described under "The first-person sprite" before they join `FLOAT`.

1. Two wings, phase -1 style: each a fan polygon from the shoulder to a tip high and out, in the garb, with three darker ribs.
2. The body: a short skin capsule.
3. Two legs or talons: short dark strokes under the body.
4. The head: an orb, with eyes.
5. The feature, phase 1.

| Feature | Draws | Used by |
|---|---|---|
| `bat` | Scalloped wing edges and large ears | bat, giant bat |
| `beak` | A hooked beak and feathered wing edges | giant eagle, griffon |
| `face` | A human face on the head, and hair | harpy |
| `horns` | Small horns, and a thin tail | imp, gargoyle |
| `nose` | A long needle-like proboscis | stirge |

Crop on the map: the whole creature, wings included. Estimated cost: about 1,200 bytes for the shape.

### 5. Blob (design)

Front view of a dome or a block of jelly. Sprites cannot be see-through, because first person draws any texel with alpha of 128 or more as opaque. So show "inside" things with a lighter garb tone instead of transparency.

1. The mass: a wide capsule on the ground with an orb on top, in the skin.
2. Three to five bubbles: garb dots, lighter than the skin.
3. The feature, phase 1.

| Feature | Draws | Used by |
|---|---|---|
| `""` | The plain mound | black pudding, ochre jelly, gray ooze |
| `cube` | Phase -1 swaps the mound for a tall box with rounded corners; a pale skull and bones inside | gelatinous cube |
| `vines` | Dark green strands hanging over the mound | shambling mound |

Crop on the map: the whole mass. Estimated cost: about 700 bytes for the shape.

### 6. Dragon (design)

Profile view, facing the viewer's left, like the beast, with wings raised behind the back and a long neck and tail. Builds: wyrmling (M), young (L), adult (H) and ancient (G). The size letter picks both the build and the footprint. The colour is the dragon's kind: red, blue, green, black and white, or the metallic gold, silver, brass, bronze and copper.

1. The far wing, phase -1 style: a large garb fan behind the back.
2. The far legs and the tail, in the skin mixed toward black.
3. The body, a capsule; the belly, a garb strip.
4. The near legs, with dark claws.
5. The neck, a curved polygon; the head, a long wedge with an eye and nostril dots.
6. The near wing's leading edge over the body.
7. The feature, phase 1.

| Feature | Draws | Used by |
|---|---|---|
| `horns` | Two swept-back horns | red, black and green dragons |
| `frill` | A single nose horn and a frilled crest | blue dragon |
| `spikes` | A row of spines along the neck and back | white dragon, wyvern |
| `crest` | A smooth, broad head crest | the metallic dragons |
| `stinger` | Phase -1 drops the front legs; a barbed tail tip | wyvern |

Crop on the map: the whole dragon. Estimated cost: about 1,600 bytes for the shape.

## Footprint by size

| Size | Footprint | Token radius `R` | Build | First-person height factor before the shape factor |
|---|---|---|---|---|
| Tiny | 1x1, token half a square | 0.27 | small | 0.2 |
| Small | 1x1 | 0.43 | small | 0.45 |
| Medium | 1x1 | 0.43 | plain | 0.75 |
| Large | 2x2 | 0.93 | hulking or heavy | 1 |
| Huge | 3x3 | 1.43 | hulking or heavy | 1 |
| Gargantuan | 4x4 | 1.93 | hulking or heavy | 1 |

Tiny creatures share a square in the tabletop rules. Here every object sits on whole cells, so a Tiny token takes one cell and draws at half size. Several Tiny creatures in one square are a swarm entry, such as "Swarm of rats", which draws three small bodies in one token. If the DM resizes a creature in the inspector, the token follows the new footprint, but the first-person sprite keeps its catalog proportions; that distortion is accepted.

## The side ring

| Value of `props.side` | Ring | Pattern |
|---|---|---|
| absent (foe) | `#c8372d` red | solid |
| `"ally"` | `#2f7fd0` blue | doubled, with a pale line down the middle |
| `"neutral"` | `#d9a521` amber | dashed, so the ink under it shows between dashes |

In grey, red and blue are close (about 97 against 112), which is why the pattern also differs. `creature-sides.png` shows all three in Tactical, in a grey print and in Parchment.

Writing rule: the inspector writes `side` only when it is not the default. Its select reads `props().side || "foe"`. On change, it runs `up((x) => { if (v === "foe") delete x.props.side; else x.props.side = v; })`, so going back to foe removes the key. Never add `side` to `makeObject`'s defaults or to the known keys in `canonical()`. A prototype check confirmed that `side: "ally"` survives `serialize`, JSON and `migrate`, that `roundTripOk` is true, and that an ogre with no side saves no `side` key.

The final pull request needs:

- a `fSelect("prop-side", "Side", ...)` in the object inspector in `legacy/07-ui.js`, shown only for creatures; it should also hide Locked and Trap DC for creatures;
- a round-trip test in `tests/core.test.ts`: side kept, foe absent, existing saves byte-identical;
- one line in `docs/SCHEMA.md` under the object props: "`side`: `"ally"` or `"neutral"` on a creature; absent means foe".

## The number badge

The badge reads `/(\d+)\s*$/` from the label and shows the last two digits. Today the DM types the label. The final pull request should number new creatures on placement: when the Object tool places a creature, set its label to its name plus the next free number among creatures of the same type on the level, such as "Goblin 4". Set it inside the same operation as the placement, so one undo removes both. A DM can clear or change the label as before.

## Player copy

Today `playerView` in `legacy/01-model.js` keeps every object that is not `dmOnly`, and blanks every label. Today's Monster spawn marker is `dmOnly`, so a Player copy hides it. A creature token, as built, shows in a Player copy instead. That is a behaviour change for a DM who swaps markers for tokens, so the switch below matters. Creatures are not `dmOnly`: `tests/player-copy.test.ts` asserts the exact `dmOnly` list, and a creature is not always a secret. A prototype check confirmed that a Player copy today keeps the goblin and the ogre with their labels blanked, so the badge would vanish.

The design for the final pull request:

1. `playerView(level, opts)` takes an optional `{ creatures: false }` and then leaves out every entry with `creature`.
2. For a creature it keeps, it reduces the label to its closing number, so the badge stays and a player can say "I attack goblin 3". Every other label is still blanked.
3. The Export PNG dialog in `legacy/07-ui.js` gains a "Creatures" check box, ticked by default and enabled only while Player copy is ticked. The hint becomes: "Hides secret doors, hidden traps, DM markers, labels and notes. Untick Creatures to hide them too, for an ambush."
4. `IO.exportPng` passes `creatures` through to `playerView`.
5. Tests: a creature survives a Player copy with its number only; `creatures: false` removes it; the existing assertions about labels gain an exception for creature numbers.

## Printable token sheet (optional, issue #37)

A File menu item, "Print creature standees", renders every creature on the current level as a paper standee at true size, one square to an inch. Each standee is the first-person drawing twice, mirrored about a dashed fold line, on a base strip one square deep. Lay them out on letter or A4 pages and print with `window.print()`. Estimated cost: 1,200 to 1,800 bytes.

## Byte cost

Measured with `creature-bytes.py`, which builds the editor the same way `scripts/build-legacy.sh` does. The budget is 750,000 bytes.

| Build | Bytes | Change |
|---|---|---|
| Base: the shading kit, `0cdc25c` | 660,117 | |
| Creature kit, no creature rows: plumbing, the humanoid shape, two features | 666,745 | +6,628 |
| Plus the goblin row | 666,818 | +73 |
| Plus the ogre row (the prototype) | 666,887 | +69 |

| Part | Bytes |
|---|---|
| Token: disc, ring, side pattern, badge, light reset, map painter, icon loop | 2,683 |
| Humanoid shape (`FIGS.humanoid`) | 1,333 |
| Sprite painter and loop in `05-raycaster.js` | 897 |
| Section comment and the `FEATS` and `FIGS` shells | 575 |
| `SIZES` and `cr()` | 418 |
| `ears` feature | 190 |
| `club` feature | 141 |
| Catalog comment, category, layer, `drawObject` argument, kit exports | about 390 |
| One creature row | about 70 |

About 655 of these bytes are comments inside the creature code. So a creature that reuses an existing shape and feature costs about 70 bytes, and one that needs a new feature costs about 210 to 260.

Projection for the whole of issue #37, with low confidence until more shapes are built. It counts what this file specifies: 41 features across the six shapes, two of them built, and the 50 creatures of the starter list.

| Item | Bytes |
|---|---|
| Plumbing already built (token, painters, sizes, loops, small edits) | about 5,000 |
| The humanoid plus five more shapes at 700 to 1,600 each | about 7,200 |
| 41 features at about 170 each | about 7,000 |
| 50 creature rows at about 72 each | about 3,600 |
| Height factors, crop pairs, the `FLOAT` change, side select, auto-numbering, Player copy switch | about 1,500 |
| Subtotal without the token sheet | about 24,300 |
| Optional token sheet | about 1,500 |
| Total | about 25,800 |

This is more than the plan's estimate of about 22 KB for issue #37, because the spec grew to 41 features and 50 creatures. On the shading-kit build of 660,117 bytes it would still leave the editor near 686,000, under the 750,000 budget, before other stages add theirs. If the budget runs short, drop the token sheet first, then cut the rarer features (swarm, naga, stinger) and their creatures.

## Starter list (50 creatures)

Every name is from the System Reference Document 5.1 (SRD) or is a plain animal or folklore name. I checked these from memory, with medium confidence; check each against the SRD's list of monsters before merging. The two built rows are marked.

| id | Name | Size | Shape | Skin | Garb | Feature |
|---|---|---|---|---|---|---|
| `goblin` (built) | Goblin | S | humanoid | `#86a03c` | `#6b4a2c` | ears |
| `ogre` (built) | Ogre | L | humanoid | `#b59a6c` | `#5e6a40` | club |
| `kobold` | Kobold | S | humanoid | `#a5553a` | `#6b5a3a` | horns |
| `hobgoblin` | Hobgoblin | M | humanoid | `#c0643a` | `#3e4a5e` | sword |
| `bugbear` | Bugbear | M | humanoid | `#9a7040` | `#4a3a2a` | club |
| `orc` | Orc | M | humanoid | `#7d8f6a` | `#5a3c2c` | tusks |
| `gnoll` | Gnoll | M | humanoid | `#b0905a` | `#5a4630` | snout |
| `skeleton` | Skeleton | M | humanoid | `#ddd5bf` | `#ddd5bf` | bones |
| `zombie` | Zombie | M | humanoid | `#8a9a7a` | `#5d5246` | reach |
| `ghoul` | Ghoul | M | humanoid | `#a3a58a` | `#4a4a44` | claws |
| `mummy` | Mummy | M | humanoid | `#cfc3a0` | `#b8ab88` | wraps |
| `vampire` | Vampire | M | humanoid | `#e6ddd0` | `#2a1f2c` | cape |
| `bandit` | Bandit | M | humanoid | `#c99a74` | `#5a4a3a` | hood |
| `cultist` | Cultist | M | humanoid | `#c99a74` | `#6a1f2a` | robe |
| `guard` | Guard | M | humanoid | `#d2a27c` | `#7a8590` | spear |
| `knight` | Knight | M | humanoid | `#d2a27c` | `#9aa3ad` | shield |
| `scout` | Scout | M | humanoid | `#c99a74` | `#4f6a3a` | bow |
| `mage` | Mage | M | humanoid | `#d8ab82` | `#3a4f8a` | staff |
| `commoner` | Commoner | M | humanoid | `#d2a27c` | `#8a7a5a` | (none) |
| `lizardfolk` | Lizardfolk | M | humanoid | `#5f8a5a` | `#6b5a3a` | spear |
| `troll` | Troll | L | humanoid | `#5f7f4f` | `#4a3d2a` | claws |
| `minotaur` | Minotaur | L | humanoid | `#6a4a32` | `#5a3a2a` | horns |
| `hill_giant` | Hill giant | H | humanoid | `#c49a6c` | `#7a6a4a` | club |
| `wolf` | Wolf | M | beast | `#7d7f86` | `#b8b2a6` | (none) |
| `dire_wolf` | Dire wolf | L | beast | `#5a5c63` | `#9a958a` | (none) |
| `winter_wolf` | Winter wolf | L | beast | `#dfe6ea` | `#b8c6cf` | (none) |
| `brown_bear` | Brown bear | L | beast | `#6b4a2e` | `#8a6a48` | bear |
| `boar` | Boar | M | beast | `#6a5040` | `#4a3a30` | tusks |
| `giant_rat` | Giant rat | S | beast | `#7a6a5e` | `#a89a8a` | rat |
| `rat_swarm` | Swarm of rats | M | beast | `#6e6258` | `#a89a8a` | swarm |
| `riding_horse` | Horse | L | beast | `#8a5a34` | `#3a2a1c` | hooves |
| `lion` | Lion | L | beast | `#c8963c` | `#8a5a24` | mane |
| `giant_spider` | Giant spider | L | beast | `#2e2a2a` | `#8a2a2a` | spider |
| `owlbear` | Owlbear | L | beast | `#7a5a3a` | `#c8a878` | beak |
| `crocodile` | Crocodile | L | beast | `#4f6a3a` | `#a8a878` | jaws |
| `giant_snake` | Giant poisonous snake | M | snake | `#5a7a3a` | `#c8c088` | (none) |
| `constrictor` | Giant constrictor snake | H | snake | `#7a6a3a` | `#c8b078` | (none) |
| `guardian_naga` | Guardian naga | L | snake | `#c8a040` | `#7a5a20` | naga |
| `giant_bat` | Giant bat | L | flyer | `#4a3a3a` | `#3a2a2e` | bat |
| `stirge` | Stirge | T | flyer | `#8a3a3a` | `#5a2a2a` | nose |
| `harpy` | Harpy | M | flyer | `#c9a07a` | `#8a6a4a` | face |
| `griffon` | Griffon | L | flyer | `#b8863c` | `#e6dfce` | beak |
| `imp` | Imp | T | flyer | `#a8332a` | `#5a1a1a` | horns |
| `gargoyle` | Gargoyle | M | flyer | `#7a7f86` | `#5a5f66` | horns |
| `gelatinous_cube` | Gelatinous cube | L | blob | `#7fd6b0` | `#b8f0d8` | cube |
| `black_pudding` | Black pudding | L | blob | `#3d3944` | `#5a5664` | (none) |
| `ochre_jelly` | Ochre jelly | L | blob | `#c8902a` | `#e6b860` | (none) |
| `red_dragon` | Red dragon | H | dragon | `#b23a2a` | `#e6a050` | horns |
| `blue_dragon` | Blue dragon | H | dragon | `#2f5fa8` | `#8ab0d8` | frill |
| `wyvern` | Wyvern | L | dragon | `#6a5a3a` | `#8a7a58` | stinger |

Two cautions on colour. Keep every base above about grey 35, or the kit's ramp makes the shade tone lighter than the base; that is why the black pudding and the black dragon use a dark slate rather than true black. The skeleton uses the same colour twice on purpose, because its clothes are its bones.

More dragons follow the same row with another colour and size: green `#3a7a3a`, black `#3a3a44`, white `#dfe6ea`, gold `#d8a83a`, silver `#c0c6ce`, and wyrmling (M), young (L) and ancient (G) sizes. Each is one row of about 75 bytes.

## How to check a creature

1. `npm run sync-core` after editing `legacy/01-model.js`, then `npm run check`. Update the `CATALOG.length` expectation in `tests/core.test.ts`; the prototype set it to 150.
2. `npm run build-legacy` and note the editor's size (D15).
3. Run `creature-shots.cjs` (map in three styles, sides, zoom, sprites, first person at Normal and High) and look at every picture. Run `creature-crop.cjs` when a shape's crop changes.
4. Run `creature-rotation.cjs <gridwalk.html>`. It must report that every style draws the goblin and the ogre the same at all four rotations.
5. Run `kit-sheets.cjs` on the build before and after, and compare like with like (look A with look A, look B with look B). For this prototype, all 142 existing icons and 105 existing sprites stayed pixel-identical in both looks; only the goblin and the ogre were new.
6. `node e2e/editor-contact-sheets.cjs` must report no errors; its in-app self-check confirms every catalog type has an icon and a first-person form.
7. `tests/fingerprints/generators.json` must not change (D13).

## Verified and not verified

Verified, with Playwright's Chromium on a software canvas (high confidence):

- `npm run check` passes: typecheck, 141 tests, both builds, with an unchanged fingerprint file.
- Every existing icon in all three map styles, and every existing sprite at 64 and 128 pixels, is pixel-identical to the shading-kit build in both looks.
- The in-app self-check passes all eleven checks, and the stock contact sheets report no errors.
- `side` round-trips; a foe saves no `side` key.
- A token draws pixel-identical at 0, 90, 180 and 270 degrees in all three styles, after the light-reset fix. Before the fix, a turned token was lit from the wrong side.
- The goblin and the ogre draw without errors in look A and look B, in every map style, at 24, 40 and 64 px per cell, and at Normal and High in first person.

Not verified:

- No person has looked at these creatures on a real monitor with a real GPU.
- The five other shapes are designs only. Their numbers are starting points, and their byte estimates have low confidence.
- The Player copy switch, the side select, auto-numbering and the token sheet are designs only.
- The SRD names are from memory (medium confidence).
- `npm run fp-ab` was not run. The creature code adds sprites but changes no existing one, and the existing sprites are pixel-identical, so Normal first person should be unchanged (inferred).
- The taste pictures use look A only. Look B was checked by hash, not by eye.
- `npm run e2e` was not run in full, and the CI screenshot references were not compared. The Creatures group will change the library panel, so the final pull request should expect to refresh some references.
