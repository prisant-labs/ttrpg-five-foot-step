# Creature tokens: the design for #37

This file designs [#37 (creature tokens)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/37) from start to finish. It is stage 7, lane A, of the art and content run (`docs/plans/2026-12-12-art-content-run.md`). A session that builds #37 should need only this file, `AGENTS.md` and the prototype notes it cites.

Line numbers refer to commit `42e7568`, the last commit of #140 (High textures, part 2). #140 has since merged as `ac8bf44`, and `git diff --stat main HEAD -- legacy tests e2e` shows no difference, so the line numbers hold on main. Pull request 1 starts from a fresh branch off main.

## The answer in one paragraph

Creatures ship in four pull requests: three in lane A and one in lane B. They are split by body shape, so each shape arrives together with all of its features and all of its creatures. Pull request 1 carries every piece of shared code, plus the humanoid shape and all 27 humanoids. The owner has seen the humanoid, in picture A. Pull request 2 adds the beast, snake and blob shapes and their 28 creatures. Pull request 3 adds the flyer and dragon shapes and their 23 creatures, plus the printable standee sheet. Pull requests 2 and 3 add drawing code that only creatures call, and they change no shared code. A fourth pull request, in lane B, gives Bird's-eye a standing picture for each creature. The total is 78 creatures, from Tiny to Gargantuan, and every name is in the System Reference Document 5.1. The save format does not change: `props.side` is an optional key, which `canonical()` has kept since the first commit, so no `SCHEMA_VERSION` bump is needed. The editor grows by about 30 KB, with a range of 25 to 50 KB. No single pull request is expected to pass 25,600 bytes; if one does, its description must say why. No question needs the owner: the rules and the owner's earlier answers settle every point. The section "Changes after critique", at the end, lists what changed after two critics read the first draft.

## What is settled and must not be reopened

| Source | What it settles |
|---|---|
| D11 (`docs/TRANSITION.md`) | Art is drawn in code. There are six body shapes: humanoid, four-legged beast, snake, winged flyer, blob and dragon. Each creature varies one shape by its size, two colours and one feature. |
| The taste answer, 2026-12-12 (`_local/runs/2026-12-12-art-content/taste-answers.md`) | "Yes, picture A." On the map, each creature is drawn from the head to the waist inside its ring, with a number badge. Foe rings are solid red, ally rings doubled blue, neutral rings dashed amber. The owner saw this sentence in the round: "The ring and the number belong to the map and do not appear here" (first person). |
| Look A of the shading kit | Creatures draw with the kit's helpers: outlines and a soft lamp from the top left. |
| D13 | Creatures are new ids in a new `creature` category. They never enter an `objectPalette`, a room theme, `CAVE_DECOR` or a prebuilt recipe. `tests/fingerprints/generators.json` must not change. |
| D15 | The size limit is 1,500,000 bytes, and the editor is 740,342 bytes after #45 part 2. A pull request that adds more than 25,600 bytes must say why. |
| Rule 1 (`AGENTS.md`) | Creature names come only from the System Reference Document 5.1 or common folklore. |
| The owner's rules of 2026-12-13 | Triage each problem by whether a DM would notice it. An unplanned fix gets one hour. Opus reviews a diff only when it touches shared code. |

The prototype is commit `8f89162` on branch `taste/creature`. Its design notes are [`docs/plans/2026-12-14-creature-tokens/creature-kit.md`](2026-12-14-creature-tokens/creature-kit.md), and they remain the drawing specification for the shapes. This file overrides those notes wherever the two differ. The notes were written before #131 (kit icon cache), before #133 (repaint seam) and before #45 (High textures), and they leave the Player copy default, the labels and Bird's-eye open. The prototype starts from an older main. Nothing is rebased: pull request 1 ports the chosen option onto a fresh branch from main.

## 1. Data

### A catalog row for each creature

Each creature is one row at the end of `CATALOG` in `legacy/01-model.js`, after `player_start` (line 583). Rows are appended at the end so that no existing index moves; `legacy/03-editor.js` line 241 falls back to `CATALOG[6]`.

```js
/** Size letter: squares a side, and height in walls (the wall is 1). */
const SIZES = { T: [1, 0.2], S: [1, 0.45], M: [1, 0.75], L: [2, 1], H: [3, 1.3], G: [4, 1.6] };
/** How tall each body shape stands for its size: a wolf is lower than a man of the same size. */
const SHAPE_H = { humanoid: 1, beast: 0.6, snake: 0.7, flyer: 0.8, blob: 0.5, dragon: 0.7 };
/** How wide each shape's drawing is for its height: the first-person billboard is this many times as wide as it is tall. Starting values; tune in pull request 1 (humanoid) and in the pull request that adds each other shape. */
const SHAPE_W = { humanoid: 0.9, beast: 1.7, snake: 1.1, flyer: 1.6, blob: 1.3, dragon: 1.8 };
const cr = (typeId, name, size, shape, skin, garb, feat, hf, wf) => {
  const [n, hgt] = SIZES[size], height = hgt * (hf || SHAPE_H[shape]);
  return entry(typeId, "creature", name, n, n, false, false,
    { kind: "billboard", height, w: height * 1.5 * (wf || SHAPE_W[shape]), lift: shape === "flyer" ? 0.25 : 0 }, ALL,
    { creature: { shape, size, skin, garb, feat } });
};
// at the end of CATALOG:
  cr("goblin", "Goblin", "S", "humanoid", "#86a03c", "#6b4a2c", "ears"),
```

| Field | Meaning |
|---|---|
| `typeId` | A new lowercase id. Maps save it, so it can never be renamed. |
| `name` | The library name, in sentence case, as the System Reference Document spells it. |
| `size` | One letter from T to G. The letter sets the footprint, the height and the shape's build. |
| `shape` | A key of `FIGS`: `humanoid`, `beast`, `snake`, `flyer`, `blob` or `dragon`. |
| `skin`, `garb` | Two base colours. Skin covers skin, scales, fur, hide or jelly. Garb covers clothes, armour, a belly, a mane or wing membrane, depending on the shape. Keep each base above about grey 35, because a darker base gives a shade tone lighter than itself (`creature-kit.md`, "Two cautions on colour"). |
| `feat` | One key of `FEATS[shape]`, or `""` for none. |
| `hf` | Optional. A height factor for this row only, in place of `SHAPE_H[shape]`. The blob's factor of 0.5 suits a mound, but it would make the gelatinous cube a slab under 4 feet tall, so the cube passes about 0.9. The riding horse and the warhorse pass about 0.95, because a horse stands taller than a wolf. The argument exists from pull request 1, so no later pull request needs a plumbing edit for a creature that stands unusually tall or low. A feature cannot draw past the billboard's top, so height belongs to the row, not to the feature. |
| `wf` | Optional. A width factor for this row only, in place of `SHAPE_W[shape]`. A row passes it when its feature makes the drawing wider than the shape's usual span: the horses (`hooves` lengthens the neck), the giant spider (eight spread legs) and the crocodile (`jaws` gives a long flat body). The billboard is `height * 1.5 * wf` cells wide; 1.5 is the raycaster's `WALL_H`, which the core cannot import. |

A row costs about 72 bytes (measured in the prototype at 69 and 73). The `creature` object, `sprite3d.w` and `sprite3d.lift` are catalog vocabulary, like `dmOnly`. They are never saved. `CATEGORIES` (line 586) gains `{ id: "creature", name: "Creatures" }` between Connectors and Markers. `objectLayer` (line 775) returns 2 for any entry with `creature`, which puts creatures in the layer the markers use. Creatures block neither movement nor sight. Tokens move often, and a corridor full of goblins must not trap the first-person camera.

### Size and footprint

| Size | Footprint | Token radius R on the map | Height in walls before the shape factor |
|---|---|---|---|
| Tiny | 1x1, but the token is drawn half size | 0.27 | 0.2 |
| Small | 1x1 | 0.43 | 0.45 |
| Medium | 1x1 | 0.43 | 0.75 |
| Large | 2x2 | 0.93 | 1 |
| Huge | 3x3 | 1.43 | 1.3 |
| Gargantuan | 4x4 | 1.93 | 1.6 |

In the tabletop rules, several Tiny creatures can share a square. Here, every object sits on whole cells, so each Tiny token takes one cell and draws at half size. Nothing stops a DM from stacking several Tiny tokens on one cell. The swarm row ("Swarm of rats") stands for many Tiny creatures in one token. If a DM resizes a creature in the inspector, the token follows the new footprint, and the first-person picture keeps its catalog proportions.

### Side: `props.side`

`props.side` is `"ally"` or `"neutral"`. When the key is absent, the creature is a foe. The inspector writes the key only when the value is not the default:

```js
fSelect("prop-side", "Side", [["foe", "Foe"], ["ally", "Ally"], ["neutral", "Neutral"]], () => props().side || "foe",
  (v) => up((x) => { if (v === "foe") delete x.props.side; else x.props.side = v; }))
```

The change goes through `Editor.updateObject`, then `execObjOn` (`03-editor.js` lines 298 to 306), which records one `obj` op. Rule 5 therefore holds, and undo and redo restore the side. Never add `side` to `makeObject`'s defaults (line 650) or to the known keys in `canonical()`. A foe then saves no key, so a map full of foes saves exactly the bytes it would save without the feature. An unknown value, such as `"friend"` written by a newer build, is kept and drawn as a foe, which is rule 6 of `docs/SCHEMA.md`.

For creatures only, the inspector also hides the Locked and Trap DC fields, because they mean nothing on a goblin.

### The number badge: from the existing label

The badge reads the closing number of `props.label` (`/(\d+)\s*$/`). A separate number field would duplicate the label, which already round-trips.

- **The numbering rule: the highest number plus one.** When the Object tool places a creature (`03-editor.js` line 747), the label is set before `addObject`. The label is the catalog name, a space, and one more than the highest closing number among creatures of the same type on the level, for example "Goblin 4". The rule never fills a gap. If the DM deletes a dead Goblin 2 while Goblin 3 still stands, the next goblin is Goblin 4, so two goblins in the same fight never share a number. Only deleting the highest-numbered goblin lets its number come back, and then no other goblin holds it. The label is part of the same `obj` op as the placement, so one undo removes both. The rule writes saved data (`props.label`), so it is final once pull request 1 merges.
- **Numbering on paste and duplicate.** `paste` copies props (line 525), so a duplicate would repeat "Goblin 3". Paste therefore renumbers each pasted creature whose label has the automatic form, which is exactly its catalog name, a space and digits. It applies the same rule, one creature after another, inside the same `Paste` transaction. A label the DM wrote, such as "Grik the chief", is copied unchanged.
- **Numbers above 99.** The count goes on past 99 ("Goblin 100"), and the label always holds the full number. The badge is drawn only for a number of one or two digits. A three-digit number shows only in the label box, which is never skipped (next point), so no number is ever cut to its last two digits.
- **The map label box stays.** The label pass (`04-render2d.js` lines 1271 to 1288) is not changed. It draws "Goblin 4" in a box under the token, exactly as picture A shows: the owner's chosen picture has a label under each token as well as a badge. The label also carries the number at zooms where the badge is too small. The label pass starts at 16 CSS pixels a cell (`z >= 16 * dpr` in device pixels), while a one-digit badge on a Medium token needs about 30 device pixels a cell and a two-digit badge about 37 (the prototype's `fs = r * z * 1.3` or `1.05`, with `r = 0.155`). Between those zooms, which include fitting a 30-row map into a 900-pixel window, the label is the only place the number shows.
- The badge is drawn only when the number would stand at least 6 screen pixels tall. Below that, it is left out rather than drawn as a blank dot.

### Does any of this change the shape of saved data? No.

Decision: no `SCHEMA_VERSION` bump, no `MIGRATIONS` entry and no change to `canonical()`. Confidence: high, because each point below was checked in the code.

| Evidence | What it shows |
|---|---|
| `legacy/01-model.js` lines 959 to 968, in `canonical()` | Props are rebuilt with the five known keys first, then `Object.fromEntries(Object.entries(p).filter(...))` adds every other key unchanged. The comment on line 965 says "any extra keys kept for forward compatibility". |
| `git log -S` on that comment | It dates from `5be2d08`, the first commit ("Import the Gridwalk handoff verbatim"), and it is in tag v0.5.1 at line 958. Every released build has therefore kept unknown props keys. An older editor that opens a new map keeps `side` and saves it back. |
| `src/core/gridwalk-core.d.ts` line 8 | `ObjectProps` already ends with `[extra: string]: unknown`. |
| `docs/SCHEMA.md` rule 6 | An unknown object type survives a load as a placeholder. An older build shows a goblin as the purple "unknown" icon and keeps it. |
| `docs/plans/2026-12-12-art-content-run.md` line 89 | The 2026-12-12 walk decided this: "creature `side` (#37) [is an] optional propert[y] in `props`, written only when not the default. No `SCHEMA_VERSION` bump". |
| Labels | Numbering writes the existing `label` key, which every save already holds. |

What does change, all of it vocabulary or documentation:

- `src/core/gridwalk-core.d.ts`: `CatalogEntry` gains `creature?` (shape, size letter, skin, garb, feat), and `sprite3d` gains optional `w` and `lift`. `ObjectProps` documents `side?: "ally" | "neutral"` next to the index signature. `playerView` gains an optional second argument (see section 4).
- `docs/SCHEMA.md`, in pull request 1: in the object block (lines 54 to 60), a line `side?: "ally" | "neutral"   // creatures only; absent means foe` and a sentence after the block saying that `canonical()` keeps any other props key unchanged. In the catalog list (lines 128 to 137), a Creatures line after Connectors. The entry count on line 126. Pull requests 2 and 3 extend the Creatures line and the count.
- The places that pin the catalog count, which every lane A pull request updates (178 after pull request 1, 206 after pull request 2, 229 after pull request 3): `tests/core.test.ts` line 70; `docs/TESTING.md` line 58 (the `content` row) and line 510 (the wrong-count row); `docs/ROADMAP.md` lines 21, 30 and 31; `docs/SCHEMA.md` line 126. `e2e/editor-menu.cjs` lines 1139, 1144 and 1168 change once, in pull request 1, to read `Model.CATALOG.length` (section 6).
- A round-trip test in `tests/core.test.ts`. It checks that `side: "ally"` survives `serialize`, JSON and `migrate`; that a foe saves no `side` key; and that `roundTripOk` holds for a map with creatures. The sample maps stay byte-identical, which the fingerprint and sample tests already check.

## 2. The kit

### One drawing per shape, two painters

Each body shape is one function in `FIGS`, inside `Render2D` in `legacy/04-render2d.js`, exported as `Render2D.kit.FIGS`. The function draws on the 64-unit sprite grid. Its x axis runs from the creature's centre line, negative to the viewer's left. Its y axis runs down, and the feet stand at y = 64. A shape never touches a canvas. It calls a painter `P`, and each view supplies its own painter:

| Method | Draws | Map token (cell units) | First-person sprite (units of `T`) |
|---|---|---|---|
| `P.box(x, y, w, h, k, f)` | a shaded rectangle | `kBlock(..., [0, k], 0.01, f)` | `kBox` |
| `P.cyl(x, y, w, h, k)` | a capsule: a limb, a coil, a body | `kBlock` with a radius of half the short side, form 2 | `kb(c, 2, ...)` with `roundPath` |
| `P.orb(x, y, r, k)` | a ball: a head, a hand, a belly | `kDisc` | `kOrb` |
| `P.pg(points, k, f)` | a shaded polygon | `kPoly` | `kPg` |
| `P.bar(x1, y1, x2, y2, w, k)` | a slanted limb or shaft: spider legs, a spear, a wing rib | `kBar` | a stroke with round caps, then a lit edge on the lamp side |
| `P.dot(x, y, r, k)` | a flat unshaded dot: eyes, nostrils | `circ` | a plain filled circle |

`P.bar` is new; the prototype had the other five. It is added in pull request 1, with both painters, so that no later shape needs a painter change. A painter change is shared code, and it would bring an Opus review into pull request 2 or 3. Pull request 1's e2e draws a test figure that calls every painter method, `P.bar` included, in both views, so `P.bar` ships tested even though no humanoid feature in pull request 1 may need it.

Each shape is drawn in the pull request that adds its creatures: the humanoid in pull request 1, the beast, snake and blob in pull request 2, and the flyer and dragon in pull request 3. They follow the build tables and draw orders in `creature-kit.md`, "The six body shapes". The humanoid is front-on. The beast and the dragon are in profile, facing the viewer's left. The snake, the flyer and the blob are front-on. Each shape builds a dimensions object `d` first and then draws only from `d`. A feature's phase -1 call can then reshape the body, for example to give the spider eight legs or to flatten the crocodile. The prototype's humanoid drew from local constants, so its features could add parts but not reshape it. Pull request 1 fixes that for the humanoid. Because each shape ships with all of its features, every feature that reshapes `d` (`swarm` sets `d.n`, `hooves` lengthens the neck and legs, `spider`, `jaws`, `stinger` drops the legs, `fey` adds wing pairs) arrives in the same pull request as the shape code it depends on. No pull request relies on a hook that an earlier one shipped untested.

### Features

Each shape has its own feature table: `FEATS.humanoid.horns` and `FEATS.dragon.horns` are different drawings. The shape calls the creature's feature three times, with `front` set to -1, 0 and 1:

| `front` | When | Used for |
|---|---|---|
| -1 | before anything is drawn; it may also change `d` | a cape, wings, a tail, a longer neck, eight legs |
| 0 | after the torso, before the arms and the head | ears, a club, a spear, a bow |
| 1 | after everything else | a shield, horns, bones, wraps, a beak |

A creature names one feature by its key. A row therefore names its shape, its two colours and its feature in about 72 bytes, and a new feature costs about 170 bytes (the prototype measured 141 and 190).

### The map token (Tactical, Parchment, Painted)

`token(c, w, h, o, cr)` draws, in order:

1. In Tactical and Painted, a shadow disc offset by (0.03, 0.05) cells. Layer 2 gets no cast shadow from `drawShadow`, and Parchment has no shadows.
2. A disc in the side colour, mixed 78 percent toward `#15161a`. In Parchment the mix is 75 percent toward white.
3. The figure, clipped to the disc. The crop is always three numbers, `[k, cx, cy]`: the scale is `s = R * k / 64`, and the drawing point `(cx, cy)`, in drawing units, sits at the disc's centre. The ring therefore shows a window `128 / k` drawing units across. Each shape carries its own crop (`FIGS.beast.crop` and so on), and a shape whose builds differ a lot may set `d.crop` in its build instead. Tune each one by looking at 40 and 64 pixels a cell.

The owner chose picture A, "from the head to the waist", and turned down picture B, the whole figure. For the front-on humanoid, the crop is the prototype's: scale 2.8, with the drawing's top 0.92 R above the disc's centre, which is `[2.8, 0, 21]` in this notation (0.92 * 64 / 2.8 = 21). For the other shapes, this design reads "head to waist" as **the head and the front of the body, large enough to recognise**. The figure is never shrunk to fit whole inside the ring. This table is the specification for every shape. It overrides `creature-kit.md`, which says "whole animal" for the beast and the dragon (lines 118 and 239):

| Shape | What the ring shows | Starting crop `[k, cx, cy]`, to tune |
|---|---|---|
| humanoid | the head to the waist | `[2.8, 0, 21]` (the prototype's) |
| beast (profile) | the head, the neck and the forequarters; the tail and the hind legs fall outside the ring | `[2.6, -16, 38]` |
| dragon (profile) | the head, the neck, the forequarters and the near wing's root | `[2.4, -14, 34]` |
| flyer | the head, the body and the inner half of each raised wing | `[2.2, 0, 30]` |
| snake | the head, the neck and the top coil | `[2.4, 0, 28]` |
| blob | the whole mass, because a blob has no head or waist | `[1.8, 0, 46]` |

The reason for the tight crop is legibility. A wolf's head, 18 drawing units across, fills about 0.4 of the ring at a 49-unit window, but only about 0.27 of it at the 67-unit window that a whole-animal crop such as `creature-kit.md`'s example `[1.9, 0.6]` would need.

This reading is an interpretation of the owner's answer, not a recorded choice. Section 7 lists it as a risk, and the owner reviews all the art before the release (D16).
4. The ring, `wd = max(0.05, 0.13 R)` wide, over an ink ring. A foe ring is solid. A neutral ring is dashed (`[1.7 wd, 1.2 wd]`). An ally ring has a `#f6f2e8` line down its middle. The patterns tell the sides apart in Parchment and in a grey print, where red and blue are close (about 97 against 112).
5. The badge: a `#f6f2e8` disc at `(0.74 R, 0.74 R)`, with the number in bold ink, drawn in screen pixels so it stays sharp. It is drawn only for a one- or two-digit number that would stand at least 6 screen pixels tall.

The token always stands upright. Rotation is saved but not drawn, because an upside-down portrait reads as a mistake. The token resets the kit's light to `LX = LY = 0.707`, because `drawObject` turns the light into the object's frame (line 783).

### How the token uses the kit icon cache

The kit icon cache (#131) cannot carry a ring or a badge. `kitCopy` calls `icon(g, w, h)` with no object (line 757), and the cache key on line 770 holds no props. A cached whole token would show one goblin's side and number on every goblin. There were two options:

| Option | Cost | Verdict |
|---|---|---|
| Keep creatures out of `KIT_ICONS` and draw every token straight onto the map | About 20 kit parts for each token, each with a gradient fill, a clip and three strokes, on every repaint and at every new zoom step. Thirty tokens means about 600 such parts per pass. Parchment's ink wash already pushed batch 2 to +20 percent at cold draws. | Rejected |
| **Cache the figure, and draw the rest straight onto the map** | One cached copy per creature type and look. The disc, the ring and the badge are a few strokes and one text call for each token. | **Chosen** |

How it works:

- `drawObject` (line 781) gets a creature branch. It sets up an upright frame for the object (the same box, no turn), so `LX` and `LY` stay at 0.707.
- It draws the shadow and the side-tinted disc straight onto the map.
- It then calls `drawKitIcon(c, figure, "cr:" + typeId, { w, h, rotation: 0 })`. `figure` draws only the clipped figure, on a transparent background. The key therefore depends only on the type, the size of the box, the style and the zoom. Because the rotation passed is always 0, an upright token builds one copy per type rather than four.
- **The pen seed is pinned for the figure.** `drawObject` sets `SEED` from the object's position (`04-render2d.js` line 785), and in Parchment `drawKitIcon` folds `SEED` modulo 8 into the cache key (lines 769 and 770). Left alone, 30 creatures of 12 types would build close to one figure per token on a cold Parchment draw, and use up to eight times the cache pixels. The creature branch therefore saves `SEED`, sets it to a fixed hash of the `typeId` before `drawKitIcon`, and restores it afterwards. Each type then has one Parchment look per zoom, and the disc and ring, drawn straight onto the map, keep their position-based pen wobble.
- **A bad figure cannot blank the map.** The figure call sits inside `try { ... } finally { c.restore() }` with a `catch` that draws nothing and logs the `typeId` once. A drawing that throws would otherwise escape `drawObject` and stop the whole map repaint, not just one token. The self-check and the e2e (section 4) are what find such a row; the guard only limits the damage if one slips through.
- It draws the ring and the badge straight onto the map last.
- `ICONS[typeId]` stays the whole token, drawn as a foe with no badge. `thumb`, the library, the inspector and the drag ghost (which draws at an alpha below 1 and so bypasses the cache, line 788) all use it.

The limits of the cache, from the constants on lines 735 and 736:

| Limit | What it means for creatures |
|---|---|
| `KIT_BIG` = 160,000 pixels | A copy is the box plus 0.2 cell of margin each side, plus 2 pixels, so it is about `(n + 0.4) * z + 5` pixels across at `z` device pixels a cell. Above about 89 device pixels a cell for a Gargantuan token, 116 for Huge, 164 for Large and 282 for Small or Medium, the copy is too big and the figure draws straight onto the map. On a screen with `dpr` 2, device pixels are twice CSS pixels, so the figure goes direct above about 45 CSS pixels a cell for Gargantuan, 58 for Huge and 82 for Large. The working zoom of 40 to 64 CSS pixels therefore draws Huge and Gargantuan figures direct, about 30 to 40 kit parts each, on every view-mode pan frame. Section 5 measures that case at `dpr` 2. |
| `KIT_MAX` = 600 looks | With the pen seed pinned, each creature type keeps one look per style and zoom, in Parchment as in the other styles. Twelve types at one zoom use 12 looks. |
| `KIT_CAP` = 12,000,000 pixels | At 256 device pixels a cell, a Medium copy is about 131,000 pixels, and a Large copy about 383,000 (it then exceeds `KIT_BIG` and is not kept). Twelve kept types would add about 1.6 million. The forest sample alone already holds 8.4 million at that zoom in Parchment (`04-render2d.js` line 736), so on a furnished map the headroom is about 3.6 million, not "room to spare". Section 5 measures the peak with creatures laid over the forest and village samples. Raising `KIT_CAP` needs a pan measurement and the owner's yes, because it is memory. |
| `KIT_PAD` = 0.2 cell | The ring sits inside the box (`R` is at most half the box less 0.07), so nothing reaches the margin. |

`e2e/editor-kit-cache.cjs` walks `Render2D.kit.cache.icons()`, which returns `KIT_ICONS`. The creature looks are keyed `"cr:" + typeId` and are not in that set, so today's script would check none of them. Pull request 1 extends the script with a creature pass. For every creature, in the three styles, it draws at 13.5 pixels a cell (where `DETAIL` is false, below 18 CSS pixels a cell, `z >= 18 * dpr` on lines 925 and 1182, so the kit draws without its bands), at 34 pixels a cell as the script does today, and at one zoom below and one above that creature's `KIT_BIG` threshold. At each zoom it checks two things. The cached draw must give the same pixels as the draw with `cache.off(true)`. And with `cache.probe(true)`, `edgeHits()` must stay at zero, so no copy is cropped. The pass reads the creature list from `CATALOG`, so pull requests 2 and 3 get it with no edit.

`e2e/editor-repaint-seam.cjs` checks dirty-rectangle repaints on the sample maps only, which hold no creatures under D13. Pull request 1 adds one creature level to its list: a room holding tokens of every size, some placed across the edge of the edit rectangles the script makes. It runs at the script's two zooms (32 and 13.5) in the three styles, under the same `RUN_MAX` limits. That checks the ring stroke and the cached-figure blit of a token that straddles a repaint edge, which is per-frame drawing code under the owner's rule.

### The first-person sprite (Normal and High)

`legacy/05-raycaster.js` builds `SPRITES[typeId]` for every creature in a loop after the `SPRITES` table (line 832). The loop scales the drawing across by `a = hg / w`, where `hg = sprite3d.height * WALL_H` and `w = sprite3d.w`. Stretched to the billboard, the figure then keeps its true proportions. It then calls the shape with the sprite painter and finishes with `kGround(c)`, except for flyers: a flyer hovers, so its feet do not meet the floor and it skips `kGround`. The drawing must stay within `±32 / a` units of the centre line.

**The width follows the drawing, not the footprint.** Because `cr()` sets `w = hg * wf` (with `wf` from `SHAPE_W` or the row), `a` is `1 / wf` for every size, and the budget is simply `±32 * wf` drawing units: ±28.8 for the humanoid, ±54 for the beast, ±35 for the snake, ±51 for the flyer, ±42 for the blob and ±58 for the dragon. The first draft took the width from the footprint (`max(0.45, n * 0.92)`), and the critics showed where that fails. The riding horse and warhorse got a budget of ±41.3 while the heavy beast's snout reaches x = -46.9 (`-bl / 2 - 1.9 hr` with `bl` 52 and `hr` 11), before `hooves` lengthens the neck. The Medium wolf had 4.5 units to spare. The Medium red dragon wyrmling got ±37 for a profile dragon with a tail. And the Tiny rat, at `a` about 0.2, was only about 12 texels wide at Normal. Under the new rule a figure that fills its budget is about 60 texels wide at Normal and 120 at High, whatever its size, and every texel of the texture is used.

`SHAPE_W` holds starting values. Each shape's pull request tunes its value so that the widest build with the widest feature fits, and passes `wf` on a row whose feature needs more (section 1). A check in the creature e2e enforces it: for every creature, at 64 and 128 pixels, the sprite texture's outermost column on each side must hold no ink above the bottom rows that `kGround` covers (it shades the whole texture width on purpose). A figure that reaches the edge has been clipped. `docs/FIRST-PERSON.md` gets the budget per shape in place of the stale table in `creature-kit.md`, "First-person size". Every drawing call uses the 64-unit grid `T`. `texFrom` scales the context, so at High the same calls draw at 128 pixels. Sprites take no High-only detail stream, so a creature looks the same at both detail levels, only sharper at High.

Creatures are not in `FULLBRIGHT` (line 833), so the room's light and fog shade them. They show no ring and no number in first person, which the owner saw stated in the taste round. The sprite cache key is `typeId@size` (line 837), so a texture could not carry a per-object colour anyway.

### How size scales the drawing, and one renderer change

`prepareAt` (line 905) caps every billboard at 2.4 cells wide and at `hgt * 1.6 + 0.4`. As a result, Huge and Gargantuan creatures look identical in first person today. Pull request 1 changes line 905 for entries that carry the new fields, and only for them:

- **Width.** `w: en.sprite3d.w || <today's formula>`. The ancient red dragon, for example, gets 1.68 * 1.8 = 3.0 cells, past today's cap of 2.4.
- **Lift.** `lift: en.sprite3d.lift || FLOAT[o.typeId] || 0`, and the height stays the catalog height. The `FLOAT` table does not change. The prototype notes warned that reusing `FLOAT` would force the height to 0.4 and break the proportions.
- **Height under a ceiling.** Huge and Gargantuan creatures may stand above the wall (1.3 and 1.6 walls). When the level has a ceiling (`v.sky` is null), a creature whose height plus lift exceeds 1 is scaled down evenly, width, height and lift alike, by `1 / (height + lift)`. Indoors, a giant fills the room from floor to ceiling. Outdoors, it stands at full height. Scaling evenly keeps the drawing's proportions, because `a` depends only on the ratio of height to width.

No existing catalog entry carries `w` or `lift`, and none is a creature. Every existing billboard therefore gets exactly today's numbers. This is a renderer change, not an art change, so D12's exception does not apply: `npm run fp-ab` must print `60 identical, 0 different`. That is expected, because the fp-ab maps hold no creatures (inferred, not run).

Pull request 1 adds the width, lift and ceiling-fit lines, but only humanoids exist in it, and no humanoid flies. Its e2e therefore exercises lift by setting `sprite3d.lift` on a goblin's catalog entry inside the page, and checks that the sprite's lowest drawn row rises on screen. It exercises the ceiling fit with the hill giant (Huge) indoors and on an open-sky level.

A Tiny creature is small on screen, because its billboard is about 0.2 to 0.3 cells tall, but its texture is no longer starved: under the width rule above it uses the same texel count as any other creature.

### The six shapes and their features, by pull request

| Shape | Pull request | View | Builds | Map crop (section 2 table) | Features | Estimated bytes for the shape |
|---|---|---|---|---|---|---|
| humanoid | 1 | front | small (T, S), plain (M), hulking (L, H, G) | head to waist | `ears`, `horns`, `tusks`, `bones`, `spear`, `club`, `sword`, `snout`, `reach`, `claws`, `wraps`, `cape`, `hood`, `robe`, `shield`, `bow`, `staff`, `axe`, `rock` | 1,333 measured |
| beast | 2 | profile | small (T, S), plain (M), heavy (L+) | head, neck and forequarters | `rat`, `bear`, `spider`, `tusks`, `swarm`, `hooves`, `mane`, `stripes`, `beak`, `jaws` | about 1,400 |
| snake | 2 | front, coiled | thin, plain, thick | head, neck and top coil | `worm`, `naga` | about 1,000 |
| blob | 2 | front | by size | whole mass | `cube`, `vines`, `chest` | about 700 |
| flyer | 3 | front, wings up in a V | by size | head, body and inner wings | `nose`, `bat`, `horns`, `fey`, `face`, `beak` | about 1,200 |
| dragon | 3 | profile, wings raised | wyrmling (T, M), young (L), adult (H), ancient (G) | head, neck, forequarters and wing root | `horns`, `crest`, `frill`, `spikes`, `stinger` | about 1,600 |

`creature-kit.md` describes what each feature draws. Its descriptions remain the specification, apart from these additions: `worm` (a round maw ringed with teeth, and no eyes), `chest` (the blob drawn as a wooden chest with a toothed lid), `stripes` (dark bars across the body), `axe` (a broad blade on a haft in the right hand), `rock` (a boulder held overhead in both hands) and `fey` (a small pale face, pointed ears and two pairs of dragonfly wings).

## 3. The creature list

Every name below was checked on 2026-12-13 against the System Reference Document 5.1 monster list, as served by `https://www.dnd5eapi.co/api/2014/monsters` (334 entries). Every size was checked against the same source, one request per creature. The one exception is the vampire: the list names it "Vampire, Vampire Form", and its Medium size comes from memory. Confidence is high for the names and the sizes. Nothing on the list is a name the document leaves out, such as beholder, mind flayer, displacer beast, umber hulk, carrion crawler or yuan-ti. Each id is new and is saved in maps, so it is final once merged. The sprite's id `fey_sprite` avoids confusion with the code's word "sprite"; the library name is "Sprite".

The colours are starting values. Adjust them only after looking at the token and the sprite.

The creatures are grouped by the pull request that adds them, which is decided by shape. The first draft grouped them into a mixed starter batch of 18 and two batches by theme; the rows themselves are unchanged, apart from the `hf` and `wf` notes.

### Pull request 1: humanoids (27)

| id | Name | Size | Shape | Skin | Garb | Feature |
|---|---|---|---|---|---|---|
| `goblin` | Goblin | S | humanoid | `#86a03c` | `#6b4a2c` | ears |
| `kobold` | Kobold | S | humanoid | `#a5553a` | `#6b5a3a` | horns |
| `orc` | Orc | M | humanoid | `#7d8f6a` | `#5a3c2c` | tusks |
| `skeleton` | Skeleton | M | humanoid | `#ddd5bf` | `#ddd5bf` | bones |
| `guard` | Guard | M | humanoid | `#d2a27c` | `#7a8590` | spear |
| `ogre` | Ogre | L | humanoid | `#b59a6c` | `#5e6a40` | club |
| `hill_giant` | Hill giant | H | humanoid | `#c49a6c` | `#7a6a4a` | club |
| `hobgoblin` | Hobgoblin | M | humanoid | `#c0643a` | `#3e4a5e` | sword |
| `bugbear` | Bugbear | M | humanoid | `#9a7040` | `#4a3a2a` | club |
| `gnoll` | Gnoll | M | humanoid | `#b0905a` | `#5a4630` | snout |
| `lizardfolk` | Lizardfolk | M | humanoid | `#5f8a5a` | `#6b5a3a` | spear |
| `zombie` | Zombie | M | humanoid | `#8a9a7a` | `#5d5246` | reach |
| `ghoul` | Ghoul | M | humanoid | `#a3a58a` | `#4a4a44` | claws |
| `mummy` | Mummy | M | humanoid | `#cfc3a0` | `#b8ab88` | wraps |
| `vampire` | Vampire | M | humanoid | `#e6ddd0` | `#3e2c44` | cape |
| `bandit` | Bandit | M | humanoid | `#c99a74` | `#5a4a3a` | hood |
| `cultist` | Cultist | M | humanoid | `#c99a74` | `#6a1f2a` | robe |
| `knight` | Knight | M | humanoid | `#d2a27c` | `#9aa3ad` | shield |
| `scout` | Scout | M | humanoid | `#c99a74` | `#4f6a3a` | bow |
| `mage` | Mage | M | humanoid | `#d8ab82` | `#3a4f8a` | staff |
| `commoner` | Commoner | M | humanoid | `#d2a27c` | `#8a7a5a` | (none) |
| `veteran` | Veteran | M | humanoid | `#c08a64` | `#6a5a4a` | axe |
| `troll` | Troll | L | humanoid | `#5f7f4f` | `#4a3d2a` | claws |
| `minotaur` | Minotaur | L | humanoid | `#6a4a32` | `#5a3a2a` | horns |
| `stone_giant` | Stone giant | H | humanoid | `#8e9096` | `#6d6a64` | rock |
| `frost_giant` | Frost giant | H | humanoid | `#b8cede` | `#6a7f96` | axe |
| `fire_giant` | Fire giant | H | humanoid | `#5a4f4c` | `#a8423a` | sword |

Pull request 1 covers the sizes Small, Medium, Large and Huge. No humanoid is Tiny or Gargantuan, so pull request 1's tests reach those token sizes by resizing a creature in the inspector (a 4 by 4 hill giant follows the Gargantuan footprint and cache path) and, for Tiny, by placing a test entry with size `T` inside the page. Pull requests 2 and 3 bring real Tiny and Gargantuan creatures and repeat the measurements.

### Pull request 2: beasts, snakes and blobs (28)

| id | Name | Size | Shape | Skin | Garb | Feature |
|---|---|---|---|---|---|---|
| `rat` | Rat | T | beast | `#7a6a5e` | `#a89a8a` | rat |
| `wolf` | Wolf | M | beast | `#7d7f86` | `#b8b2a6` | (none) |
| `brown_bear` | Brown bear | L | beast | `#6b4a2e` | `#8a6a48` | bear |
| `giant_spider` | Giant spider | L | beast | `#3e3838` | `#8a2a2a` | spider; probably passes `wf` |
| `dire_wolf` | Dire wolf | L | beast | `#5a5c63` | `#9a958a` | (none) |
| `winter_wolf` | Winter wolf | L | beast | `#dfe6ea` | `#b8c6cf` | (none) |
| `mastiff` | Mastiff | M | beast | `#a07a4e` | `#d0b48c` | (none) |
| `polar_bear` | Polar bear | L | beast | `#e8e4d8` | `#c8c2b2` | bear |
| `boar` | Boar | M | beast | `#6a5040` | `#4a3a30` | tusks |
| `giant_rat` | Giant rat | S | beast | `#7a6a5e` | `#a89a8a` | rat |
| `swarm_of_rats` | Swarm of rats | M | beast | `#6e6258` | `#a89a8a` | swarm |
| `riding_horse` | Riding horse | L | beast | `#8a5a34` | `#3a2a1c` | hooves; `hf` about 0.95 and probably `wf` |
| `warhorse` | Warhorse | L | beast | `#5a4a40` | `#8a2f3d` | hooves; `hf` about 0.95 and probably `wf` |
| `lion` | Lion | L | beast | `#c8963c` | `#8a5a24` | mane |
| `tiger` | Tiger | L | beast | `#d0802c` | `#3a2a20` | stripes |
| `owlbear` | Owlbear | L | beast | `#7a5a3a` | `#c8a878` | beak |
| `crocodile` | Crocodile | L | beast | `#4f6a3a` | `#a8a878` | jaws; probably passes `wf` |
| `giant_poisonous_snake` | Giant poisonous snake | M | snake | `#5a7a3a` | `#c8c088` | (none) |
| `purple_worm` | Purple worm | G | snake | `#6a3a7a` | `#a87ab8` | worm |
| `gelatinous_cube` | Gelatinous cube | L | blob | `#7fd6b0` | `#b8f0d8` | cube; `hf` about 0.9 |
| `giant_constrictor_snake` | Giant constrictor snake | H | snake | `#7a6a3a` | `#c8b078` | (none) |
| `guardian_naga` | Guardian naga | L | snake | `#c8a040` | `#7a5a20` | naga |
| `spirit_naga` | Spirit naga | L | snake | `#3e4a5a` | `#8a96a8` | naga |
| `black_pudding` | Black pudding | L | blob | `#3d3944` | `#5a5664` | (none) |
| `ochre_jelly` | Ochre jelly | L | blob | `#c8902a` | `#e6b860` | (none) |
| `gray_ooze` | Gray ooze | M | blob | `#8a8c90` | `#b0b2b6` | (none) |
| `shambling_mound` | Shambling mound | L | blob | `#4a6a3a` | `#6a8a4a` | vines |
| `mimic` | Mimic | M | blob | `#a9773f` | `#e8e0cc` | chest |

### Pull request 3: flyers and dragons (23)

| id | Name | Size | Shape | Skin | Garb | Feature |
|---|---|---|---|---|---|---|
| `stirge` | Stirge | T | flyer | `#8a3a3a` | `#5a2a2a` | nose |
| `giant_bat` | Giant bat | L | flyer | `#4a3a3a` | `#5a4048` | bat |
| `young_red_dragon` | Young red dragon | L | dragon | `#b23a2a` | `#e6a050` | horns |
| `ancient_red_dragon` | Ancient red dragon | G | dragon | `#b23a2a` | `#e6a050` | horns |
| `bat` | Bat | T | flyer | `#4a3a3a` | `#3a2a2e` | bat |
| `imp` | Imp | T | flyer | `#a8332a` | `#6a2422` | horns |
| `fey_sprite` | Sprite | T | flyer | `#e0c8a8` | `#9ad0e0` | fey |
| `harpy` | Harpy | M | flyer | `#c9a07a` | `#8a6a4a` | face |
| `gargoyle` | Gargoyle | M | flyer | `#7a7f86` | `#5a5f66` | horns |
| `griffon` | Griffon | L | flyer | `#b8863c` | `#e6dfce` | beak |
| `giant_eagle` | Giant eagle | L | flyer | `#6a4a2a` | `#e8e4d8` | beak |
| `roc` | Roc | G | flyer | `#8a6a4a` | `#d8c8a8` | beak |
| `pseudodragon` | Pseudodragon | T | dragon | `#b07a4a` | `#d8b080` | crest |
| `red_dragon_wyrmling` | Red dragon wyrmling | M | dragon | `#b23a2a` | `#e6a050` | horns |
| `adult_red_dragon` | Adult red dragon | H | dragon | `#b23a2a` | `#e6a050` | horns |
| `adult_black_dragon` | Adult black dragon | H | dragon | `#3e3e48` | `#6a6a5a` | horns |
| `adult_blue_dragon` | Adult blue dragon | H | dragon | `#2f5fa8` | `#8ab0d8` | frill |
| `adult_green_dragon` | Adult green dragon | H | dragon | `#3a7a3a` | `#a8c878` | horns |
| `adult_white_dragon` | Adult white dragon | H | dragon | `#dfe6ea` | `#b8c6cf` | spikes |
| `adult_gold_dragon` | Adult gold dragon | H | dragon | `#d8a83a` | `#f0d890` | crest |
| `adult_silver_dragon` | Adult silver dragon | H | dragon | `#c0c6ce` | `#e8ecf0` | crest |
| `young_bronze_dragon` | Young bronze dragon | L | dragon | `#a8783a` | `#d0a868` | crest |
| `wyvern` | Wyvern | L | dragon | `#6a5a3a` | `#8a7a58` | stinger |

The three pull requests hold 78 creatures (27, 28 and 23), against the plan's target of 35 or more. They span 6 Tiny, 3 Small, 28 Medium, 26 Large, 12 Huge and 3 Gargantuan creatures. Any row can be cut without touching anything else. If the budget or the review time runs short, cut rows first. Then cut the rarer features (`swarm`, `naga`, `fey`, `stinger`) together with their rows. A whole shape should not be cut, because D11 names all six.

## 4. Every surface

| Surface | What the DM gets | Code it touches | Shared code under the owner's rule 3? | Pull request |
|---|---|---|---|---|
| Map icon, all three styles | The token: a bust in a side ring with a badge, as in section 2 | `ICONS` loop, `token`, `FIGS`, `FEATS` and the `drawObject` creature branch in `04-render2d.js` | Yes for the token, the painter and the `drawObject` branch: they are the drawing kit and its caches. No for a shape or a feature, which only creatures call. | 1 (all shared code and the humanoid); 2 and 3 add shapes, features and rows |
| Labels on the map | A "Goblin 4" box under each token, as in picture A, drawn by today's label pass | nothing: the label pass is unchanged | No | none |
| Object picker thumbnails | Opening the Creatures row, or searching, draws each creature's 156-pixel thumbnail once | `catalogItem` in `07-ui.js` (lines 688 to 691): creature thumbnails are kept across setting changes, because a token reads no setting colour (pull request 1 checks that it does not) | No: panel code | 1 |
| First-person sprite (rule 6) | The whole figure, lit by the room, sized by size and shape; flyers hover | sprite loop after `SPRITES`, and `prepareAt` line 905 | Yes: `prepareAt` builds what each frame draws | 1 (the loop and `prepareAt`); 2 and 3 add only shapes the loop already calls |
| Object picker | A "Creatures" folding row inside "Everything else", between Connectors and Markers, in every setting. Search finds creatures by name or by the word "creature" | `CATEGORIES` in `01-model.js`; nothing in `07-ui.js`, because `byKind` (line 724) walks `CATEGORIES` | No: a table entry | 1 |
| Inspector | A Side select; Locked and Trap DC hidden for creatures | `renderProps`, `07-ui.js` lines 903 to 920 | No: panel fields, written through the existing `updateObject` op | 1 |
| Numbering | New and pasted creatures get the highest number of their type plus one | `03-editor.js` lines 523 to 526 and 747 | Yes: editor tools | 1 |
| Player copy switch | In Export PNG, a "Creatures" box that is enabled only while Player copy is ticked, and **unticked by default** | `playerView` in `01-model.js` (line 1019), `exportPng` in `08-io.js` (line 47), `openExport` in `07-ui.js` (line 1323) and its hint (line 1337), the Share dialog's image text (line 1386), the Player copy menu item's tooltip (`legacy/head.html` line 610, `#btnExportPlayer`), and the comment on `08-io.js` line 43 | Yes: export is part of saving and loading, and `playerView` is core | 1 |
| Printable standee sheet | File, then "Print creature standees": each creature at true size, folded into a paper standee | a new dialog in `07-ui.js`, a small print helper in `08-io.js`, print CSS in `head.html`; it calls `Raycaster.drawSprite`, which pull request 1 adds; `e2e/editor-menu.cjs` line 230, which compares the File menu to an exact list of four items, gains the fifth | No: new code that touches none of the listed areas | 3 |
| Bird's-eye | A standing picture of each creature on a base in its side colour | the `creatures` field in `handoff3d` (`07-ui.js` line 1429), in pull request 1; `prototypes/spike3d/index.html`, in pull request 4 | Yes: batching and shadows | 1 (handoff), 4 (viewer, lane B) |
| Phase 2 app (`src/`), paused under D4 | A grey rounded square with the creature's first letter on the Pixi map, and a grey box in its 3D view | nothing: `PixiMapView.tsx` line 26 and `buildLevel.ts` line 61 already draw any catalog entry, using `CATEGORY_COLOR` with a grey fallback | No | none; the generated core carries the rows |
| In-app self-check | "Every catalog type has a 2D icon and a first-person form" covers creatures with no change. A new check, "Every creature names a real shape and feature and draws", catches a typo in a row | `08-io.js`, after line 159 | No | 1 |

### The creature row check

Pull requests 2 and 3 add mostly rows, and a typo in a row's `shape` or `feat` is the likeliest mistake in them. The existing self-check (`08-io.js` lines 155 to 159) only tests that `ICONS[typeId]` and `SPRITES[typeId]` exist, and the loops create both entries even for a bad feature key. Vitest cannot see `FIGS` or `FEATS`, which live in `04-render2d.js`. Pull request 1 therefore adds one check to the in-app self-check, and the same assertions to `e2e/editor-creatures.cjs`. For every catalog entry with `creature`:

- `Render2D.kit.FIGS` has the entry's `shape`.
- `feat` is `""` or a key of `FEATS[shape]`.
- Calling the figure itself, `FIGS[shape]` with the map painter and again with the sprite painter, outside the try/finally guard, finishes without throwing. The check must call the unguarded figure: drawing `ICONS[typeId]` would pass even for a broken figure, because the guard swallows the error. As a second line of defence, the guard counts the figures it caught, and the check fails if that count is above zero after `Raycaster.spriteCanvas(typeId, 64)` and a draw of `ICONS[typeId]`.

The self-check runs in the browser at the DM's request and in `npm run e2e`, so a bad row fails the e2e before it merges.

### The Player copy: hidden unless the DM ticks it

`playerView(level, opts)` takes an optional `{ creatures: true }`. Without it, every entry with `creature` is left out. With it, creatures are kept. A creature whose label has the automatic form ("Goblin 3") keeps it, because it names only what the picture already shows, so the badge and the label box both stay and a player can say "I attack goblin 3". A creature whose label the DM wrote, such as "Grik the chief", may hold a secret, so its label is cut to its closing number, or blanked if it has none. Every other label is still blanked. Cutting automatic labels to the bare number, as the first draft did, would have drawn a box saying only "3" beside a badge saying "3".

The default is hidden, for these reasons:

- Today the Monster spawn and Boss markers are `dmOnly`, so a Player copy never shows them (line 578 and line 581). A DM who replaces those markers with creature tokens would otherwise leak an ambush onto the printed handout. That is the same harm `dmOnly` exists to prevent.
- A token wrongly hidden costs one more export. A token wrongly shown cannot be taken back once the page is printed.
- `creature-kit.md` proposed showing creatures by default. That proposal predates this reasoning and is overridden here.

Creatures are not marked `dmOnly`. `tests/player-copy.test.ts` asserts the exact `dmOnly` list, and the switch needs creatures to be optional rather than always hidden. The existing tests use only sample and generated maps, which hold no creatures under D13, so they stay green with no edit. New tests cover four cases: a creature is dropped by default; under `{ creatures: true }` it is kept with its automatic label; a DM-written creature label is cut to its number; and the given level is never mutated.

Four places list what a Player copy hides, and all four gain creatures in pull request 1:

- The Export dialog's hint (`07-ui.js` line 1337) becomes: "Hides secret doors, hidden traps, DM markers, labels, notes and creatures. Tick Creatures to show them, numbered."
- The Share dialog's image text (`07-ui.js` line 1386) adds "and creatures" to its list.
- The tooltip on the File menu's Player copy item (`legacy/head.html` line 610) becomes "Export a PNG without secret doors, hidden traps, DM markers, labels, notes or creatures".
- The comment on `08-io.js` line 43 adds creatures (no visible change).

Check the visible wording with the runts script.

The Player copy switch ships in pull request 1, together with the first creature. A pull request that shipped creatures without it would leak ambushes for as long as it stayed on main.

### The printable standee sheet

There is no print code in the editor today. A search of `legacy/` for "print" finds only the style blurb "Best for the table and for print". Backlog row 2, [#33 (true-scale print with page tiling)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/33), is still open. The standee sheet is therefore the first print feature, and it builds the small piece #33 can reuse:

- **A print helper** in `08-io.js`: `printPages(pages, paper)`. It takes canvases drawn at 300 dots per inch, puts each one in a hidden `#printRoot` as an image sized in CSS inches, and calls `window.print()`. CSS in `head.html` (`@media print`) hides the app, shows `#printRoot`, and sets `@page` to Letter or A4 with 0.4 inch margins. #33 can later pass its tiled map pages to the same helper.
- **A fallback.** A hosted viewer may run the editor in a sandboxed frame, where `window.print()` can silently do nothing. So the dialog always offers a second button, "Save pages as PNG", which saves each 300 dpi page through the existing `saveBlob` route. A line under the buttons says: "Print at 100% (actual size). One square is one inch."
- **The dialog.** It opens from a new File menu item, "Print creature standees…", after Player copy. It lists the creature types on the current level, each with a count that defaults to the number on the level, and it offers Letter or A4. `e2e/editor-menu.cjs` line 230 compares the File menu's visible items to an exact list of four, so pull request 3 adds the fifth item to that list.
- **One standee.** Each standee is a vertical strip as wide as its footprint, at one inch a square. From top to bottom: a base tab 0.5 inch deep; the front panel; a dashed fold line; the back panel, which is the same picture turned 180 degrees, so it reads upright once folded; a dashed fold line; and a second base tab. The panel is `sprite3d.height * 1.5` inches tall and `sprite3d.w` inches wide. Those are the first-person billboard's own dimensions, so the drawing keeps the proportions it has in first person. A Medium humanoid comes out about 1.1 inches tall and 1.0 inch wide, and the ancient red dragon about 3.0 inches wide and 1.7 inches tall. Because `sprite3d.w` now follows the drawing (section 2), a panel can be wider or narrower than the footprint; the strip is as wide as the wider of the two, with the panel centred. Each base tab carries the side colour as a band and the creature's number. Solid lines are cut lines.
- **The picture.** It is the first-person drawing, rendered fresh at print resolution by `Raycaster.drawSprite(c, typeId, pw, ph)`, an export that pull request 1 adds. The sprite texture is square, and the drawing inside it is squeezed across by `a` so that it stretches back to true proportions on the billboard. The export therefore scales width and height separately, by `pw / T` and `ph / T`, and the panel's own width-to-height ratio undoes the squeeze. Nothing is added to the sprite cache.

Bytes: about 1,800 to 3,000 for the dialog, the layout, the helper and the CSS. Pull request 3 touches no shared code, because `drawSprite` already exists.

### Bird's-eye: a standee, not a model

Today the Bird's-eye viewer draws any type it has no model for from the `TALL` table (`index.html` line 1197). `TALL` is a hand-kept copy that lists no creature. A creature would therefore draw as a flat beige plate 0.03 high, like a rug.

The Bird's-eye surface has three options:

| Option | Cost | Verdict |
|---|---|---|
| A model for each body shape, built from primitives | Six shapes and about 40 features, again in three.js, at about 1.5 KB a shape. It would duplicate the whole kit in a second drawing language. | Not now |
| **A standee: the creature's own first-person picture on an upright plane that turns to face the camera, on a base disc in its side colour** | About 2 to 3 KB in the viewer, outside the editor's budget, plus about 300 bytes in the editor | **Chosen** |
| An explicit fallback: a disc in the side colour and a grey pawn whose height follows the footprint | About 600 bytes | Used only when no pictures were handed over |

The standee is chosen because it is the same drawing the DM sees in first person and on the paper standee. The owner chose models with shadows for objects. That answer was about objects, and D11 puts creature art in the code-drawn kit.

How the standee works:

- The editor's `handoff3d` (line 1429) adds a `creatures` field. For each creature type on the map, it holds the 128 pixel sprite (`Raycaster.spriteCanvas(id, 128).toDataURL()`) with `w`, `height` and `lift`. Only the types on the map are sent, at about 8 to 15 KB each, so ten types add about 150 KB to the handoff. The handoff already reports a storage error with a toast.
- The viewer builds one upright double-sided plane for each creature. Its material uses the picture with `alphaTest: 0.5`, and the plane is `small` (it casts no sun shadow). Under it lie a contact shadow disc and a base disc in the side colour, read from `props.side`, at a new `LAYER` height at least 0.002 from every other entry. Each frame, the plane turns about the vertical axis to face the camera. In the overview, it also tilts back about its bottom edge by `min(state.pitch, 1.0)` radians, so its face points up toward the camera. That is about 30 small rotations a frame.

The tilt is needed because the overview looks down. A vertical plane seen from pitch `p` shows only `cos(p)` of its height. The overview starts at pitch 0.9 (`prototypes/spike3d/index.html` line 1222), where an upright plane would look 38 percent shorter than it is, and the DM can tilt to 1.5 (line 1382), where it would be a sliver (cos 1.5 = 0.07). With the tilt, the plane shows `cos(p - min(p, 1.0))` of its height: all of it up to pitch 1.0, and 88 percent at 1.5. In walk mode the camera is at eye height (line 1360), so the tilt is 0 and the standee stands upright. A tilted standee leans over the cells behind it, which reads as a standee seen from above; it does not change the creature's base or its position.
- The standees of one type share one material in one `InstancedMesh`, so a type costs one draw call. The base discs go through `k.mesh`, so they batch by colour.
- Sun shadows are left off on purpose. Whether three.js r128 casts an `alphaTest` silhouette was not checked in the vendored `vendor/three.min.js`, and a cut-out turning and tilting with the camera would cast a shadow that swings.
- Without the handoff (Load map JSON, or a sample), the viewer cannot tell a foe creature from an unknown object. A creature then draws as today's plate. With the handoff but no picture for a type, it draws the fallback disc and pawn.
- `test/make-every-object.cjs` reads the editor's `CATALOG` straight from `legacy/01-model.js` (line 9). Without a change, every creature would enter the every-object map. Its 4 by 4 slots would let Huge and Gargantuan plates overlap, and `BATCHED_CALLS` could move. Pull request 1 therefore adds one line there that skips `category === "creature"`. That keeps lane B's guard where it is until pull request 4 adds a creature fixture of its own. The line is a test-only edit in a lane B folder, so warn lane B before merging.

Until pull request 4 merges, creatures appear in Bird's-eye as flat plates. A DM would notice that, so pull request 4 should follow pull request 1 closely.

## 5. Speed

### The test map

The checks use three fixture maps, built in the e2e script:

- **Creatures:** a 30 by 30 stone room holding 30 creatures, about 2 Tiny, 4 Small, 12 Medium, 8 Large, 2 Huge and 2 Gargantuan, with mixed sides and automatic labels. Pull request 1 builds it from humanoids, reaching Tiny and Gargantuan by the means section 3 describes. Pull requests 2 and 3 rebuild it with 12 types drawn from every shape so far, the heaviest ones (spider, dragon, flyer) included.
- **Furniture:** the same room holding 30 existing objects of similar sizes (chests, barrels, statues, tables and a few larger pieces), in the same cells. This is the baseline. An empty room is not a fair one, because any object costs time to draw: 30 chests and barrels already cost more than 30 goblins and ogres in first person (critics' figures below).
- **Furnished:** creatures laid over the forest sample (Thornwood Hollow) and the village sample (Millbrook Market), for the cache peak. A bare room understates it, because the forest alone already holds 8.4 million of the 12 million cache pixels.

The critics measured the prototype (`taste-creature`, goblins and ogres, software canvas, medians). Those figures are theirs; this design has not reproduced them:

- Cold draw at 40 pixels a cell in Tactical: 30 creatures 9.1 ms, 30 furniture 3.1 ms, empty 2.2 ms. That is about 0.2 ms a token, and the heavier shapes have two to three times the parts.
- First person at Normal, 380 rows, 24 goblins and 6 ogres in view: 3.3 ms, against 2.4 ms empty and 4.1 ms for 30 chests and barrels. At High: 13.6 ms against 11.7 ms empty.
- One 156-pixel library thumbnail: goblin 0.9 ms, ogre 1.3 ms, chest 0.2 ms.

### What each pull request measures

| Measure | How | Gate | Pull request |
|---|---|---|---|
| Cold map draw, a new zoom step (empty kit cache) | Time `createCache().present` with `dirty: "all"` on the creatures fixture and on the furniture fixture, in all three styles, at 40 and 64 CSS px a cell, at `dpr` 1 and `dpr` 2 | **The absolute clause decides:** the creatures fixture is no more than 16 ms (one frame) slower than the furniture fixture in every style, zoom and `dpr`. Report the percentage too, but do not gate on it. Under the owner's rule, a one-time cost shorter than one frame goes to the backlog. | 1, and repeated in 2 and 3 |
| One-edit repaint | Move one creature, so `present` repaints one dirty rectangle; time it on both fixtures, the same styles and zooms | No more than 4 ms slower than the furniture fixture | 1, 2 and 3 |
| View-mode pan | At `dpr` 2 and 64 CSS px a cell (128 device px, so the 30-cell room is past the 3,072-pixel cache, `04-render2d.js` lines 1323 and 1339 to 1344), pan across both fixtures. Each pan frame redraws every visible token, and Huge and Gargantuan figures draw direct because they pass `KIT_BIG`. Report the median frame | A pan frame recurs, so the one-frame rule for one-time costs does not apply. The creatures fixture's median pan frame is no more than 4 ms slower than the furniture fixture's. If it fails, the first remedy is to cache Huge and Gargantuan figures at a capped resolution rather than draw them direct; that touches the kit cache and needs the owner's yes if it raises `KIT_BIG`. | 1, 2 and 3 |
| Drag ghost | Time one direct draw of the Huge and Gargantuan tokens (the ghost bypasses the cache) | Under 4 ms | 1, 2 and 3 |
| Kit cache peak | Pan over the furnished fixtures (forest and village with creatures) at 256 device px a cell in Parchment, on a 2880 by 1800 screen, and read `Render2D.kit.cache.stats().pixels` at its peak; also count the looks | Under `KIT_CAP` (12,000,000) and `KIT_MAX` (600), and report the headroom left. `e2e/editor-kit-cache.cjs` must pass, including its forest pan. Raising `KIT_CAP` needs the owner's yes. | 1, 2 and 3 |
| Creatures row in the object picker | In a fresh page, time opening the Creatures row (every creature's 156-pixel thumbnail drawn), and time it again after a setting change | Report both. The second must be near zero, because creature thumbnails are kept across setting changes (section 4). If the first passes 200 ms, draw creature thumbnails at a smaller size. | 1, 2 and 3 |
| Sprite build time | In a fresh page, time the first `Raycaster.spriteCanvas(id, 64)` and `(id, 128)` for every creature | No creature over 8 ms at 128 px. Report the sum for the fixture's 12 types. | 1, 2 and 3 |
| First-person entry | Time entry to `fade === 0` on the creatures fixture and on the furniture fixture, at Normal and High, with detail pinned as `AGENTS.md` requires | Report the extra entry time. Under 150 ms extra at High. | 1, 2 and 3 |
| First-person frame | Median `renderOnce` cost at Normal, 380 rows, and at High, standing so that all 30 objects are in view, on both fixtures from the same spot | No more than 10 percent slower than the furniture fixture. Sprites cost per covered pixel, so the furniture fixture, not an empty room, is the fair comparison. | 1, 2 and 3 |
| Normal unchanged | `npm run fp-ab` | `60 identical, 0 different` | 1, 2 and 3 |
| Standee sheet | Render 30 standees on Letter pages | Report the time; it is a one-time cost | 3 |
| Bird's-eye frame | `node test/effects.cjs --frames` on a creature fixture with the handoff and on the baseline | The overview frame no more than 10 percent slower. Report the draw calls. `BATCHED_CALLS` is unchanged for the every-object map. | 4 |
| Handoff size | Bytes of the `creatures` field for the fixture | Report it | 4 |

All timings come from headless Chromium on software rendering, so they give ratios, not real speeds. Interleave the runs (A, B, A, B) and take medians over at least three of each.

## 6. Pull-request split

| # | Lane | Scope | Editor bytes (estimate) | Shared code, so Opus review | Checks | Screenshots that change |
|---|---|---|---|---|---|---|
| 1. Creature kit and the humanoids | A | Shared code: `SIZES`, `SHAPE_H`, `SHAPE_W` and `cr()` with its `hf` and `wf` arguments; the category; `objectLayer`; both painters, including `P.bar`; the token; the cache split in `drawObject`, with the pinned pen seed and the try/finally guard; the sprite loop; the `prepareAt` width, lift and ceiling fit; the Side select; numbering on placement and paste; the Player copy switch and its four wordings; the `Raycaster.drawSprite` export and the `creatures` field in `handoff3d`, so that later pull requests in both lanes need no shared-code edit. Creature-only code: the humanoid shape, its crop and its 19 features; 27 rows. Panel code: creature thumbnails kept across setting changes. Checks: the creature row check in the self-check; the creature pass in `e2e/editor-kit-cache.cjs` (13.5 and 34 px and both sides of `KIT_BIG`); a creature level in `e2e/editor-repaint-seam.cjs`; a new e2e script `e2e/editor-creatures.cjs` (rotation identity in three styles, the three rings, the badge at one, two and three digits, numbering by the highest number plus one and one-step undo, the Player copy with and without creatures, a test figure that calls every painter method, the sprite edge check, lift and the ceiling fit, first person at Normal and High with pinned detail, `Raycaster.drawSprite` into a canvas of a set size with ink present and none at its edges, and the `creatures` field of `handoff3d` for a map holding two types: one entry per type, each with a picture, `w`, `height` and `lift`); creature contact sheets; the e2e count fix; the every-object filter; the `d.ts` changes; tests (round trip, numbering, Player copy, counts). Docs: `SCHEMA.md` (props block, catalog list and count), `ROADMAP.md` and `TESTING.md` counts, the "Shaded sprites" and creature notes and the budget per shape in `FIRST-PERSON.md`, a creature section in the add-content skill; `CHANGELOG.md` | 11 to 20 KB (about 14 KB central) | **Yes**: the kit and its cache, per-frame drawing, `prepareAt`, editor tools, export | `npm run sync-core && npm run check`; `npm run e2e`; `node e2e/editor-kit-cache.cjs`; `node e2e/editor-repaint-seam.cjs`; `npm run fp-ab` (must be 60 identical); every measurement marked 1 in section 5; `tests/fingerprints/generators.json` unchanged; size before and after | New compared references `x-creatures-tactical.png` and `x-creature-sprites.png`, which hold a fixed list of pull request 1's creatures. `q1-share-dialog.png` probably changes, because of the reworded image text. The other 15 should not change (see below). |
| 2. Beasts, snakes and blobs | A | The beast, snake and blob shapes with their crops and 15 features; 28 rows, some with `hf` or `wf`; each shape's `SHAPE_W` value tuned. No painter, token, cache or plumbing edit; if one proves necessary, it moves the pull request into Opus review. | 6 to 13 KB (about 8 KB central) | No: drawing code that only creatures call, and table entries. A Sonnet review of the three shapes. | The same commands, including the creature row check and the sprite edge check; every measurement marked 2 in section 5, with the fixture rebuilt from every shape so far; look at every new creature on the uncompared sheets in three styles at 40 and 64 px a cell, and in first person at Normal and High | None compared. New creatures appear on the uncompared sheets `x-creatures-all-<style>.png` and `x-creature-sprites-all.png` |
| 3. Flyers and dragons, plus standees | A | The flyer and dragon shapes with their crops and 11 features; 23 rows; the standee sheet, the print helper and the fifth File menu item (with `e2e/editor-menu.cjs` line 230) | 7 to 14 KB (about 9 KB central) | No: drawing code that only creatures call, table entries, and new print code outside the listed areas. A Sonnet review of the two shapes and the print code. | As in 2, plus a print check. In Chromium, call `page.emulateMedia({ media: "print" })` and assert that the bounding box of a 1x1 standee base is 96 CSS pixels wide (one inch) within one pixel. Then call `page.pdf()` on Letter and check only the page count, because the repo has no PDF parser. Also check that the PNG fallback page is 2550 by 3300 pixels. | As in 2 |
| 4. Bird's-eye standees | B | The viewer's standee (turning to face the camera, and tilting back by `min(pitch, 1.0)` in the overview, upright in walk mode) and fallback, and a creature fixture for `test/effects.cjs`. Check a tilted standee in front of a wall at pitch 1.0 and 1.5: a plane leaning back up to 1.0 radian can pass into the wall behind it and be cut by the depth test. If it is, lower the tilt cap or shorten the lean near walls. The editor side (the `creatures` field in `handoff3d`) already shipped in pull request 1, so this pull request stays inside `prototypes/spike3d/`. | 0 bytes in the editor; about 2 to 3 KB in the viewer, which is outside the budget | **Yes**: batching, shadows, depth layers | `node test/effects.cjs` (guard and frames), `node test/every-object.cjs`, `npm run check`; the Bird's-eye measurements in section 5 | The viewer's own shots only |

**Order.** Pull request 1 starts on a fresh branch from main after #140 (High textures, part 2) merges. Pull requests 2 and 3 follow it in lane A, one after the other. They no longer share any compared reference, but both append to `CATALOG`, the catalog counts and `CHANGELOG.md`, so running them side by side would only add rebase work. Pull request 4 can start in lane B as soon as pull request 1 merges. Lane B's #98, #99, #100 and #101 are still open, so the main loop schedules pull request 4 between them.

**Size.** The total is about 30 KB in the editor, with a range of 25 to 50 KB, which leaves the editor near 770,000 of 1,500,000 bytes. The plan forecast 22 KB for #37. The difference comes from 78 creatures instead of about 35, and from the pieces the prototype left out: the cache split, the renderer change and the print helper. Every effort in this run has cost two to four times its estimate (#45 cost five times its own). Each pull request is expected to stay under 25,600 bytes. If one passes it, most likely pull request 1, its description must say why: pull request 1 holds every piece of shared code so that the two after it need no shared-code edit. The run's 6,000-byte reserve stays far away.

**Screenshots.** Three test edits in pull request 1 keep the compared references stable:

- `e2e/editor-contact-sheets.cjs` builds `x-icons-*` and `x-sprites` from `CATALOG` (`.slice(43 - 6)` and `.slice(34)`). Appended creatures would grow those sheets, and in the icon sheet's three-cell slots a Huge or Gargantuan token would overlap its neighbours. The filters gain `&& !e.creature`. `x-icons-tactical.png` and `x-sprites.png` then stay byte-identical. New sheets take their place, in two kinds:
  - **Compared, fixed.** `x-creatures-tactical.png` shows a fixed list of ids, written in the script (pull request 1's creatures, every size it reaches), each at true size in its own slot as foe, ally and neutral with the label "Name 3". `x-creature-sprites.png` shows the same list's sprites at 64 and 128 px. Both join the compared list in `e2e/compare-screenshots.mjs`, which raises the compared count from 16 to 18. Pull request 1 updates the places that state 16: `AGENTS.md` lines 28 and 30, and `docs/TESTING.md` lines 204, 379 and 526. Because the list is fixed, they never grow, and pull requests 2 and 3 need no reference refresh (about an hour of fixed overhead each saved).
  - **Uncompared, growing.** `x-creatures-all-<style>.png` for the three styles and `x-creature-sprites-all.png` show every creature in `CATALOG`. They are saved to `e2e/out/` for the reviewer and the owner to look at, and are not compared.
- `e2e/editor-menu.cjs` hard-codes 151 three times (lines 1139, 1144 and 1168). It changes to read `Model.CATALOG.length`, so the later pull requests need no edit there.
- `tests/core.test.ts` line 70 pins `CATALOG.length` at 151, and the docs repeat the count (section 1 lists every place). Each pull request raises it: to 178, then 206, then 229.

Four of the compared references were opened while writing this design: `b-dungeon-tactical`, `c-dwarven`, `p1-dungeon` and `y4-stamped`. None shows the Objects panel or a catalog count. They show the Levels panel, the prebuilt list or a cropped side panel. `a1-picker.png` is the start-up map picker, not the object library. No sample map holds a creature, under D13. Those references should therefore stay unchanged (medium confidence; `y2-prebuilts` was not opened).

One reference will probably change. Pull request 1 rewords the Share dialog's image text (`07-ui.js` line 1386), and `q1-share-dialog.png` shows that dialog. Refresh it from the pull request's CI run with `npm run screenshots:fetch -- <PR number> --accept`, and say so in the description.

## 7. Risks

| Risk | Would a DM notice? | What limits it |
|---|---|---|
| "Head to waist" for beasts, flyers, snakes and dragons is this design's reading of picture A (section 2). The owner may want a different crop for a shape he has not seen. | Yes | Crops are one array per shape, so changing one is a one-line edit. The creature sheets put every shape in front of the owner before the release (D16). |
| Pull request 1 touches six shared areas at once, so its review is the costliest of the issue. | Indirectly | It carries only the humanoid, the shape the owner has seen, so its one fix round is spent on shared code rather than on first art tuning of five new shapes. Pull requests 2 and 3 change no shared code, which saves two Opus reviews. The Opus reviewer gets the diff and this file. |
| A later shape needs a shared-code change after all, for example a painter method or a token tweak. | Indirectly | Each shape ships with all of its features, so no hook goes untested across pull requests. The painter test figure exercises every method in pull request 1. If a change is still needed, that pull request goes to Opus review. |
| The byte estimates have low confidence: five of the six shapes and about 40 features exist only on paper. | No | Each pull request reports the measured size. Rows and rare features can be cut without touching anything else. |
| The five unbuilt shapes may not read well. The owner saw only the humanoid. | Yes | Look at every creature on the uncompared sheets in three styles and at 40 and 64 px a cell, and in first person at Normal and High. Tune the crops, the `SHAPE_W` values and the colours there. The owner reviews all the art before the release (D16). |
| The `SHAPE_W` starting values are guesses, so a shape may need a wider or narrower billboard than first set. | Only if clipped | The sprite edge check fails any creature whose drawing reaches the texture's edge, and a row can pass its own `wf`. |
| A crowded map shows a label box under every token as well as a badge, as picture A does. Thirty goblins means thirty boxes. | Yes, on a crowded map | This is what the owner chose in picture A, and the label carries the number at zooms where the badge is too small. A DM can clear a label in the inspector, which also removes that token's badge. If the owner finds it cluttered, a later change can skip an automatic label whenever its badge is drawn, using one shared test for the 6-pixel rule. |
| Tiny creatures are small on screen in first person. | A little | Their textures use the full width under the width rule, so they are sharp for their size. Keep Tiny features bold. |
| Indoors, Huge and Gargantuan creatures are scaled down to the ceiling. A hill giant and an ogre share the humanoid aspect, the hulking build and the club, so indoors in first person the hill giant is the same size as the ogre and differs only in colour. | Possibly | The map and the standee sheet show true size. Outdoors and on an open-sky level, the full height shows. |
| Under the width rule, a wide shape of Medium size is wider than its cell in first person: the wolf about 1.15 cells, and the red dragon wyrmling and the harpy about 1.4. Neighbouring billboards overlap more than objects do today. | A little | The billboard was never limited to its footprint; today's cap is 2.4 cells for any object. The map token stays inside its cell. If it reads badly, a row can pass a smaller `wf`, at the cost of a tighter drawing budget. |
| The compared screenshot sheets hold only pull request 1's humanoids, so the beast, snake, blob, flyer and dragon never get a compared reference. A later change that breaks one of them would not fail the screenshot comparison. | Only after a later change | The creature row check, the sprite edge check and the kit-cache creature pass cover every creature on every run. The uncompared sheets show every creature for a reviewer. If this proves too thin, one creature of each later shape can join the fixed list in a later pull request, with one reference refresh. |
| Parchment cold draws grow. Batch 2 of the shading kit already ran +20 percent on the forest sample. | Only if past the gate | Only the figure is cached, with the pen seed pinned so each type builds one Parchment look, and the ring and badge are a few strokes. Measured in each pull request against the furniture fixture. |
| On a hi-dpi screen at the working zoom, Huge and Gargantuan figures pass `KIT_BIG` and draw direct on every view-mode pan frame. | Only as slowness | The view-mode pan is measured at `dpr` 2 in each pull request, gated at one frame slower than the furniture fixture. |
| `KIT_CAP` could be reached when zoomed far in on a crowded, furnished map. The forest sample alone uses 8.4 of its 12 million pixels. | Only as slowness | The cache degrades gracefully: a copy that does not fit serves its one draw. Measured over the forest and village samples, and raising the cap needs the owner's yes. |
| A typo in a row's `shape` or `feat` draws a creature wrong or throws. | Yes | The creature row check in the self-check and the e2e catches it before merge, and the try/finally guard keeps one bad figure from blanking the map. |
| `window.print()` may do nothing inside a hosted viewer's frame. | Yes | The dialog always offers "Save pages as PNG". |
| A printer may scale the page, so the standees come out the wrong size. | Yes | The dialog asks for 100% (actual size). A first printed page and a ruler remain the real test, as #33 already notes. |
| Bird's-eye shows creatures as flat plates until pull request 4 merges. | Yes | Schedule pull request 4 right after pull request 1. |
| Lane B may be editing `prototypes/spike3d/` when pull request 1 adds its one-line filter to `make-every-object.cjs`. | No | It is a test-only line. Rebase it with care, and tell lane B. |
| Numbering on paste could surprise a DM who wants exact copies. | Slightly | Only labels in the automatic form change. A label the DM wrote is copied unchanged. |
| The Player copy hides creatures by default, which differs from the prototype notes. | Yes, as one extra export | Explained in section 4. The tick box is in the same dialog. |
| An older editor that opens a newer map shows creatures as purple "unknown" squares. | Yes, rarely | Rule 6 keeps the creatures and their `side` keys, so nothing is lost. |
| Real screens, a real GPU and a colour-blind DM are untested. | Yes | The play-test checklist for #32 should include creatures. The ring patterns do not rely on colour alone. |

## What is verified and what is not

Verified while writing this design (high confidence):

- `canonical()` keeps unknown props keys, and has done so since the first commit and in v0.5.1.
- `ObjectProps` has an index signature.
- Generators read only `objectPalette`; the generator code uses no category but hazard and marker, and never `catalogFor`.
- The kit cache key and `kitCopy` carry no props.
- `prepareAt` caps billboards at 2.4 cells wide.
- There is no print code in `legacy/`.
- The Bird's-eye fallback for an unknown type is a flat plate.
- `make-every-object.cjs` reads the editor's catalog.
- `e2e/editor-menu.cjs` and `tests/core.test.ts` hard-code 151, and so do `docs/TESTING.md` lines 58 and 510, `docs/ROADMAP.md` lines 21, 30 and 31, and `docs/SCHEMA.md` line 126.
- `e2e/editor-menu.cjs` line 230 compares the File menu to an exact list of four items.
- Four places list what a Player copy hides: `07-ui.js` lines 1337 and 1386, `head.html` line 610 and the `08-io.js` line 43 comment.
- The self-check (`08-io.js` lines 155 to 159) tests only that icons and sprites exist, and `npm run e2e` runs it.
- `drawObject` sets `SEED` from the object's position, and `drawKitIcon` puts `SEED` modulo 8 into the Parchment cache key.
- A warm `present` with no dirty rectangle only copies the cached canvas, so it never draws a creature; view mode redraws on every pan.
- The label pass starts at 16 device pixels a cell, and the prototype's badge needs about 30 (one digit) or 37 (two digits) on a Medium token. Picture A shows a label box under each token as well as the badge.
- The Bird's-eye overview starts at pitch 0.9 and allows 0.12 to 1.5, and the viewer has a walk mode at eye height.
- Library thumbnails are drawn at 156 pixels with the kit cache bypassed, and are cleared when the setting changes.
- `WALL_H` is 1.5, and the current billboard width rule is `min(max(0.45, min(2.4, size * 0.92)), hgt * 1.6 + 0.4)`.
- `e2e/editor-kit-cache.cjs` checks only the ids in `KIT_ICONS`, so it needs a creature pass.
- Main holds #140, and `legacy`, `tests` and `e2e` show no difference from the commit this design cites.
- Phase 2 draws any catalog entry as a grey placeholder, so it needs no change.
- Four of the 16 compared references show no Objects panel.
- Every name in section 3 is on the System Reference Document 5.1 list, and every size was looked up, except the vampire's.

Not verified (inferred):

- The byte figures for the five unbuilt shapes and the new features.
- That `npm run fp-ab` stays at 60 identical after the `prepareAt` change. It should, because no existing entry carries the new fields.
- The `KIT_BIG` thresholds above, which are arithmetic only.
- The critics' timings in section 5, which this design quotes but did not reproduce.
- The starting crops and `SHAPE_W` values, which are estimates from the build tables and need tuning by eye.
- That a creature token reads no setting colour, which is what lets its library thumbnail survive a setting change. Pull request 1 checks it.
- How three.js r128 treats `alphaTest` in shadows. The design avoids depending on it.
- Whether the 16 compared screenshots stay unchanged.
- How any of it looks on a real screen, or how a standee folds on real paper.

## Changes after critique

Two critics read the first draft and made 16 findings: 2 "must" and 14 "should". Each was checked against the code before acting, and every one held. All 16 were taken. In three of them, the fix differs from the one the critic proposed, and the reason is given in that row.

| Finding | What changed |
|---|---|
| **Must: the number vanishes at overview zoom.** The draft skipped the label box for an automatic label, but the badge needs about 30 to 37 device pixels a cell, while labels start at 16. | Taken, by a different fix. The automatic-label skip is gone, and the label pass is unchanged. Picture A, which the owner chose, shows "Goblin 3" under each token as well as the badge, so keeping the label is the reading closest to his answer. It also removes one per-frame shared-code edit from pull request 1. The critic's alternative, skipping the label only when the badge is drawn, is recorded in section 7 as a fallback in case the owner finds the boxes cluttered. The Player copy now keeps automatic labels whole, so it never draws a box reading only "3" beside a badge reading "3". |
| **Must: the Bird's-eye standee goes edge-on from above.** | Taken. In the overview the plane also tilts back about its base by `min(pitch, 1.0)`, so it shows all of its height up to pitch 1.0 and 88 percent at 1.5. In walk mode it stays upright. The critic's other option, laying the token flat, was declined because the viewer's walk mode looks from eye height, where a flat token would vanish. |
| The File menu test and the Player copy tooltip | Taken. Pull request 3 updates `e2e/editor-menu.cjs` line 230. Pull request 1 rewords all four places that list what a Player copy hides, the `head.html` tooltip and the `08-io.js` comment included. |
| A check that every row names a real shape and feature and draws | Taken. A creature row check goes into the in-app self-check (which `npm run e2e` runs) and into the creature e2e. A try/finally guard around the figure keeps a throwing drawing from blanking the whole map. The check calls the figure outside the guard, and also reads the guard's count of caught failures, so the guard cannot make the check pass when it should fail. |
| Pin the numbering rule | Taken. The rule is the highest number of the type plus one, never filling a gap. Numbers go past 99, the label always holds the full number, and the badge shows only one or two digits. |
| Every place that pins the catalog count | Taken. Section 1 lists them all, `TESTING.md` included, along with the `SCHEMA.md` props block and categories. The counts are now 178, 206 and 229, because the split changed. |
| The crop contradiction and its notation | Taken. Section 2's crop table is the one specification, and it says so over `creature-kit.md`. Every crop is now `[k, cx, cy]` in drawing units, with starting values for each shape. The humanoid's is `[2.8, 0, 21]`. |
| Two speed gates that could not do their job | Taken. First person and the map draws are gated against a furniture fixture of 30 existing objects instead of an empty room. The warm-redraw gate, which timed a pure copy, is replaced by a one-edit repaint and a view-mode pan at `dpr` 2. Both are gated at 4 ms over the furniture fixture, because they recur on every edit or pan frame. |
| The cold-draw clause | Taken. The absolute clause decides: no more than one frame (16 ms) slower than the furniture fixture. The percentage is reported but not gated. |
| Pin the Parchment pen seed | Taken. The creature branch saves `SEED`, sets a fixed hash of the `typeId`, and restores it afterwards, so the ring keeps its wobble. The `KIT_MAX` and `KIT_CAP` rows were rewritten for one look per type. |
| A width for each row in first person | Taken, through a table rather than per-row numbers. `cr()` derives the width from the height and a per-shape `SHAPE_W` aspect, with an optional per-row `wf`. It cannot measure the figure itself, because `cr()` lives in the core and `FIGS` in `04-render2d.js`. This gives a budget of `±32 * wf` units at every size and full texture use for Tiny creatures. A sprite edge check catches any clipping. The standee and Bird's-eye sizes follow from the same `w`. |
| Run the gates at `dpr` 2 and on a furnished map | Taken. The cold draw and the pan run at `dpr` 2, and the cache peak is measured over the forest and village samples. The repo has no tavern sample, so the village stands in as the furnished map. The `KIT_BIG` row now gives the CSS-pixel thresholds at `dpr` 2. |
| Creatures in the repaint-seam and kit-cache scripts | Taken. A creature level joins `editor-repaint-seam.cjs`, and the kit-cache creature pass adds 13.5 and 34 pixels a cell. |
| Pull request 1 is too big, and the hooks are untested | Taken, by a different split. The critic proposed splitting pull request 1 into 1a and 1b, which adds about an hour of fixed overhead. Instead, the creatures are split by shape. Pull request 1 carries all the shared code plus the humanoid, the one shape the owner has seen. Pull request 2 carries the beast, snake and blob, and pull request 3 the flyer and dragon. Each shape ships with every feature and hook it uses, so no pull request relies on an untested hook. Lane A still has three pull requests, and pull request 1 is smaller (about 14 KB instead of 19). Pull request 1's e2e tests `P.bar`, lift and `drawSprite` directly, because no humanoid needs them. The cost: pull requests 2 and 3 now carry new drawing code, not just table rows. They get a Sonnet review, but no Opus review, because only creatures call that code. |
| Library thumbnails | Taken. Opening the Creatures row is now a measurement in section 5. Creature thumbnails are kept across setting changes, and there is a fallback to smaller thumbnails if the first opening passes 200 ms. |
| Compare only a fixed set of creatures | Taken. The compared sheets hold a fixed list of pull request 1's creatures. The growing sheets are saved but not compared, so pull requests 2 and 3 need no reference refresh. |

Nothing was declined outright. The critics' timings are quoted in section 5 as theirs; this design did not rerun them.

A self-review after these edits made six follow-on fixes:
- The new width rule makes an indoor hill giant the same size as an ogre in first person, so the risk row now says so.
- Medium wide shapes now overflow their cell in first person, which is a new risk row.
- The compared sheets cover only humanoids, which is also a new risk row.
- The places that state "16 screenshots" are now listed, because the compared count becomes 18.
- Pull request 4 checks that a tilted standee is not cut by the wall behind it.
- Pull request 1's e2e tests `drawSprite` and the `creatures` field of `handoff3d` directly.
