# 3D Spike object-model inventory

Source: `origin/main` at commit `93dbb43` (fetched 2026-12-10). Files read whole: `prototypes/spike3d/index.html` (438 lines, 50,144 bytes), `prototypes/spike3d/test/run.cjs`, `prototypes/spike3d/package.json`, and `legacy/01-model.js` (CATALOG at lines 400-580). Line numbers below are 1-based lines of those files on `origin/main`. Nothing in the working tree was touched.

Confidence: high on everything marked "read". Items marked **(inferred)** were reasoned from the code, not observed by running it. I did not run the Spike or its test.

## 1. How the Spike builds object models today

### The pipeline

- **One file, one IIFE.** All code is inside `(() => { ... })()` in `index.html` (lines 60-435). three.js r128 comes from cdnjs (line 58).
- **Lookup is by id string, not by index.** Line 227: `(PROPS[o.typeId] || (fallback))(kit(inner), o.w, o.h)`. `PROPS` is a plain object literal keyed by catalog `typeId` (lines 136-180).
- **A model is a function `(k, w, h) => void`.** `k` is a "kit" of primitive-adding helpers (lines 122-135). `w` and `h` are the object's footprint in cells. The function adds meshes in local coordinates: origin at the footprint's min corner (x, z), y up, one cell equals one world unit.
- **The kit** (`kit(g)`, lines 122-135) has eight helpers, all of which create a `THREE.Mesh` from a shared unit geometry and scale it:
  - `box(x, y, z, sx, sy, sz, col, opts)` takes a min corner and size.
  - `cyl(x, y, z, r, h, col, opts)` takes a base-center and radius.
  - `cone(...)` is the same signature as `cyl`.
  - `ball(x, y, z, r, col, opts)`.
  - `rock(x, y, z, r, col)`: an icosahedron squashed to 0.7 height, rotated by `x * 7`.
  - `ring(x, y, z, r, col, opts, flat)`: a torus, flat when `flat` is true.
  - `gem(...)`: an octahedron, emissive 0.5, `userData.spin = true`. **Nothing in the file reads `userData.spin`** (grep of the whole file finds only the assignment at line 131), so gems do not spin. (read)
  - `flame(x, y, z, s)`: a cone plus a ball, both emissive, no shadows (line 132).
- **Shared geometries** (line 97): `GEO = { box, cyl (14 segments), cone (10), ball (14x10), rock (icosahedron detail 0), ring (torus tube 0.12), gem (octahedron) }`. All are unit-size and scaled per mesh with non-uniform `mesh.scale`. No custom `BufferGeometry` is used for props. There is no `LatheGeometry`, `ExtrudeGeometry`, `Shape`, or rounded box anywhere in the file.
- **Materials** (line 99): `mat(color, opts)` returns a cached `MeshStandardMaterial`. Cache key is `color|emissive|opacity`. `roughness 0.85`, `metalness 0.02`. `emissive` option sets `emissive = color` and `emissiveIntensity = opts.emissive`. `opacity` option sets `transparent` and `opacity`. So materials are shared across all props with the same color. There are no textures on props; only floors, walls and ceilings use the canvas `tex()` helper (lines 105-118).
- **Palette** (line 81): `C = { wood, woodD, woodL, stone, stoneD, iron, metal, gold, red, cloth, green, greenD, greenL, sand, dark, rope }`. Models mostly use `C.*`, plus a handful of literal hex colors for emissive parts.
- **Per-mesh flags** (line 123): `castShadow = sh !== false`, `receiveShadow = true`. `box` turns off `castShadow` when `opts.flat` or `opts.opacity` is set; `ball` turns it off when `opacity` is set; `gem` and `flame` always turn it off.

### Placement and sizing to the grid (lines 224-231)

- `effSize(o)` (line 185) swaps width and height when `o.rotation % 180` is nonzero. Only quarter turns are meaningful **(inferred)**; other angles would give a wrong effective footprint.
- Each object gets two nested groups. `outer` is placed at the center of the rotated footprint (`o.x + ew/2, 0, o.y + eh/2`) and rotated by `-o.rotation` degrees about y. `inner` is offset by `(-o.w/2, 0, -o.h/2)` so the model sees an unrotated `w x h` box with its origin at the corner (line 226).
- Scale: 1 cell = 1 world unit = 5 ft (`FT = 1/5`, line 70, used for level elevation, `baseY = L.elevation * FT`, line 231). `WALL_H = 1.8` units, `EYE = 1.12`. So a 6 ft person is about 1.2 units and a 3 ft table is about 0.6 units. The catalog's `height` numbers (e.g. table 0.4) are billboard heights for the first-person raycaster, not the same scale as these meshes; the Spike models use their own heights (table top at 0.42 to 0.49).
- Models take `w` and `h` from the object, but most 1x1 models hard-code absolute coordinates inside 0..1 (e.g. `chair`, `chest`, `barrel`). Multi-cell models (table, bed, bench, counter, market_stall, bookshelf, altar, forge, cannon, rigging, gangplank, stairs, hatch, lava, deep_water, mast not) scale their extents from `w` and `h`. **Models do not read a size from the catalog `footprint` directly; they get `o.w`/`o.h` from the placed object**, which copies the catalog footprint at placement time **(inferred)**.

### Fallback for types with no model (line 227)

```js
(PROPS[o.typeId] || ((k, w, h) => { const t = TALL[o.typeId];
  if (t) k.box(0.14, 0, 0.14, w - 0.28, Math.max(0.15, t * 1.5), h - 0.28, HAZARDS.has(o.typeId) ? 0xb3412f : 0x8a7a66);
  else k.box(0.08, 0, 0.08, w - 0.16, 0.03, h - 0.16, HAZARDS.has(o.typeId) ? 0xb3412f : 0x6f6a60); }))(kit(inner), o.w, o.h);
```

- If the type is in the `TALL` table (line 86, 75-odd entries giving a standing height): one box inset 0.14 on each side, height `max(0.15, TALL * 1.5)`, color `0x8a7a66` (tan-grey), or `0xb3412f` (rust red) if the id is in `HAZARDS` (line 85).
- Otherwise: a 0.03-high slab inset 0.08, color `0x6f6a60` (grey) or `0xb3412f` for hazards. The slab case is reached by the 25 catalog types whose sprite kind is `floor` or `none` and that are not in `TALL` (section 2).
- `TALL` values equal the catalog's `sprite3d.height` for every standing type (checked by comparing the table to the catalog lines). **The comment on line 86 says it is for "types this spike has no model for", but it also holds entries for modeled types** (e.g. `table`, `chair`), which it never uses. (read)

### Parallel hard-coded tables that duplicate catalog data

The Spike does not import the catalog. It re-declares, keyed by `typeId`:

| Line | Table | What it duplicates |
|---|---|---|
| 82 | `LIGHTS = { id: [radius, color, height] }` (17 entries) | catalog `light: { radius, color }` plus a new vertical offset |
| 83 | `BLOCKS` (Set, 80 entries) | catalog `blocksMovement`. I compared it with the catalog: **identical, no differences in either direction** |
| 84 | `CONNECTORS` (Set, 8) | catalog `connector: true` |
| 85 | `HAZARDS` (Set, 19) | catalog `category: "hazard"` (not verified id by id) |
| 86 | `TALL` (object) | catalog `sprite3d.height` |
| 87 | `NAMES` | catalog `name` (only 13 entries, used for the HUD) |

I did not compare `LIGHTS`, `CONNECTORS` or `HAZARDS` against the catalog entry by entry. A new object type that blocks movement or emits light would need edits in **both** the catalog and these Spike tables, or it will not block or light in 3D.

### Lighting and shadows

- Renderer: `antialias: true`, `outputEncoding = sRGBEncoding`, `shadowMap.enabled = true`, `PCFSoftShadowMap` (lines 90-91).
- Lights (lines 93-96): one `HemisphereLight`, one `DirectionalLight` "sun" with `castShadow` and a 2048x2048 shadow map, a pool of **6 `PointLight`s** (distance 7, decay 1.6; the first 2 cast shadows with 512x512 maps), and one "hand" point light that follows the camera.
- Object lights are not meshes' emissive glow. Each placed object whose type is in `LIGHTS` adds an entry to `lights[]` (line 229); `updateLights` (lines 274-280) picks the 6 nearest to the walker each frame and moves the pooled point lights onto them with a flicker of `1 + 0.1*sin*sin`. In overview mode the pool is all off (`near = []`, line 277).
- `layout()` (lines 249-265) sets background, `FogExp2`, hemisphere and sun intensity per setting and per level (open sky vs. enclosed).

### Doors are built separately (lines 208-218)

Doors, windows and portcullises are edge types built from `kit` in `buildLevel`, not catalog object models. They are swung each frame in `frame()` (lines 359-362). They are out of scope for the object catalog but they use the same kit, so any kit change affects them.

## 2. Exact counts

All numbers computed by script from the two files and cross-checked by hand.

| Quantity | Count | Notes |
|---|---|---|
| Catalog entries (`entry(...)` and `door(...)`) | **148** | `legacy/01-model.js` lines 415-580 |
| of which door stamps (`door(...)`, edges, not objects) | 6 | lines 417-422; never placed as objects |
| Object types (non-door entries) | **142** | includes `player_start` |
| Keys in the Spike's `PROPS` table | **43** | lines 136-180 |
| of which a real model | **42** | |
| of which an empty no-op | 1 | `player_start() {}` at line 179 |
| Object types with no `PROPS` entry (fall back to a block or slab) | **99** | 142 - 43 |
| of which fall back to a standing block (in `TALL`) | 74 | |
| of which fall back to a thin slab (flat catalog types) | 25 | |

**The backlog claim is right in its arithmetic, with two qualifications.** The [original catalog model issue (#50)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/50) said "models for the first 43 object types; the other 99 placeable types are plain blocks".

- 43 + 99 = 142 object types. That matches exactly if "43" means the `PROPS` keys and "99" means everything else.
- Qualification 1: only **42** of the 43 are real models. `player_start` is an empty function, so there are really 42 modeled types and 100 types that render as a block, a slab or nothing (99 plus the invisible `player_start`).
- Qualification 2: "the first 43 object types" is **not** the first 43 in catalog order. The modeled set is the 7 original hazards, 14 original furniture, 3 terrain, 4 light, 6 ship, 5 connectors, and 3 markers (`note_pin`, `monster_spawn`, `treasure`). In catalog order, 4 of the first 43 entries (`round_table`, `stool`, `desk`, `wardrobe`) have no model, while `note_pin`, `monster_spawn` and `treasure` further down do. `docs/HISTORY.md` line 63 words it better: "the original 43 object types only; newer ones are plain blocks."
- "Placeable": 141 if `player_start` is counted as non-placeable; I count 142 object types and 99 non-modeled. The backlog's 99 includes no `player_start`, so it already treats it as modeled.

Fallback types by catalog category (of the 99): structure 25, furniture 24, terrain 14, hazard 12, decor 11, light 4, ship 4, marker 3 (`npc`, `boss`, `objective`), connector 2.

Usage in the 7 sample maps (`prototypes/spike3d/maps/*.json`): 1,179 placed objects; 734 use a modeled type or `player_start`, **445 (38 percent) render as blocks or slabs**, spread over 53 of the 99 fallback types. Most frequent fallbacks: bush 50, pine_tree 40, gravestone 32, candles 30, flowers 22, dead_tree 21, obelisk 18, fence 16, armor_stand 14, stalagmite 14, spiral_stairs 12, statue 12, weapon_rack 12, mushrooms 11. This is a useful priority order for a plan. (computed by script from the JSON, high confidence)

## 3. Types that have a model

Line numbers are in `prototypes/spike3d/index.html`. "Shapes" lists the kit helpers used. All parts are unit primitives with scaled `mesh.scale`; no curved or custom profiles.

| id | Name | Line | Built from |
|---|---|---|---|
| table | Table | 137 | box top, 4 box legs (loop) |
| chair | Chair | 138 | box seat, box back, 4 box legs |
| bench | Bench | 139 | box seat, 2 box leg slabs |
| bed | Bed | 140 | box frame, box red blanket, box pillow, box headboard |
| chest | Chest | 141 | box body, box lid, small gold box latch |
| barrel | Barrel | 142 | cyl body, 2 cyl iron hoops (thin, slightly wider) |
| crate | Crate | 143 | box body, box wider band |
| bookshelf | Bookshelf | 144 | box carcass, 3 colored box book rows |
| altar | Altar | 145 | box block, box red cloth, cyl candle, flame |
| throne | Throne | 146 | box red seat, box gold back, 2 box gold arms |
| counter | Counter | 147 | box body, box top |
| market_stall | Market stall | 148 | 4 cyl posts, box goods table, row of box awning stripes (alternating red/cream) |
| anvil | Anvil | 149 | 2 stacked boxes |
| forge | Forge | 150 | box stone body, emissive orange box, flame |
| tree | Tree | 151 | cyl trunk, 3 balls of leaves |
| rocks | Rocks | 152 | 2 `rock` icosahedra |
| cliff_edge | Cliff edge | 153 | one thin box (0.08 high) |
| torch | Torch | 154 | cyl pole, flame |
| brazier | Brazier | 155 | cyl stem, cyl bowl, flame |
| campfire | Campfire | 156 | 2 crossed box logs, flame |
| lantern | Lantern | 157 | cyl post, emissive box lamp, box cap |
| mast | Mast | 158 | tall cyl (4.2 high), box yard-arm |
| wheel | Ship's wheel | 159 | box post, torus ring, gold ball hub (no spokes) |
| cannon | Cannon | 160 | box carriage, box barrel (a box, not a tube), 2 small cyl wheels |
| rigging | Rigging | 161 | thin box ropes, 2.6 high, in two grids (flat flag, no shadow) |
| gangplank | Gangplank | 162 | one flat box |
| hatch | Hatch | 163 | flat box, 4 box slats |
| stairs_up | Stairs up | 164 | 6 stacked box steps to WALL_H |
| stairs_down | Stairs down | 165 | dark flat box, 6 thin step lines, 2 box side curbs |
| ladder | Ladder | 166 | 2 cyl rails, box rungs (loop) |
| trapdoor | Trapdoor | 167 | flat box, flat torus ring handle |
| portal | Portal | 168 | 2 emissive tori, translucent ball |
| pit | Pit | 169 | flat dark box, 2 box rim slabs |
| spike_trap | Spike trap | 170 | flat box, 4 metal cones |
| pressure_plate | Pressure plate | 171 | 2 flat boxes |
| lava | Lava | 172 | flat emissive orange box |
| poison_gas | Poison gas | 173 | 3 translucent balls |
| collapsing_floor | Collapsing floor | 174 | 3 flat boxes (floor plus 2 crack lines) |
| deep_water | Deep water | 175 | flat translucent box |
| note_pin | Note pin | 176 | `gem` |
| monster_spawn | Monster spawn | 177 | `gem` |
| treasure | Treasure | 178 | `gem` |
| player_start | Player start | 179 | nothing (empty function, by design) |

Observations from the table: 30 of 42 models are boxes only or boxes plus a cylinder or ball. The only non-box silhouettes are barrel, tree, torch/brazier/lantern posts, rocks, spike cones, portal rings, wheel ring and flames. Curved things (barrel, cannon, wheel, mast) are approximated with straight primitives.

## 4. Types that fall back to a block

Columns:

- **Footprint**: catalog `footprint` in cells (w x h).
- **Sprite**: catalog `sprite3d` kind and height (`billboard` heights are 0..1 of wall height; `floor` means lies flat).
- **Blocks**: whether the Spike's `BLOCKS` set (line 83) marks it solid for walking.
- **Renders now**: what line 227 draws today.
- **Family**: my proposed shape family. The reasoning column is **(inferred)**: my judgement from the name and footprint, not anything stated in the repo.

There are 99 rows (all object types with no `PROPS` entry). The one extra `PROPS` entry, `player_start`, is an empty no-op and is not listed.

| id | Name | Catalog category | Footprint | Sprite | Blocks | Renders now | Family | Reasoning |
|---|---|---|---|---|---|---|---|---|
| `round_table` | Round table | furniture | 2x2 | billboard 0.4 | yes | block 0.6 high | composite | round top on a pedestal or legs; could also be lathe, but chairs/legs make it composite |
| `stool` | Stool | furniture | 1x1 | billboard 0.28 | no | block 0.42 high | lathe | turned seat with splayed legs; small round seat plus 3 cylinder legs |
| `desk` | Desk | furniture | 2x1 | billboard 0.45 | yes | block 0.68 high | composite | top plus drawer pedestal(s), boxes |
| `wardrobe` | Wardrobe | furniture | 2x1 | billboard 0.95 | yes | block 1.42 high | composite | tall box with two door panels and a cornice |
| `cupboard` | Cupboard | furniture | 1x1 | billboard 0.85 | yes | block 1.27 high | composite | box carcass with doors and a plinth |
| `fireplace` | Fireplace | furniture | 2x1 | billboard 0.85 | yes | block 1.27 high | composite | wall-hugging masonry frame with a firebox and a flame; also a light source |
| `cauldron` | Cauldron | furniture | 1x1 | billboard 0.45 | yes | block 0.68 high | lathe | round pot belly, rim and handle ring; a lathe profile |
| `keg_rack` | Keg rack | furniture | 2x1 | billboard 0.6 | yes | block 0.9 high | composite | rack frame holding several small barrels (lathe pieces) |
| `weapon_rack` | Weapon rack | furniture | 2x1 | billboard 0.7 | yes | block 1.05 high | composite | frame of posts and rails with thin blade and haft pieces |
| `armor_stand` | Armor stand | furniture | 1x1 | billboard 0.85 | yes | block 1.27 high | composite | post, crossbar and a torso built from a few boxes and a helm sphere |
| `workbench` | Workbench | furniture | 2x1 | billboard 0.45 | yes | block 0.68 high | composite | thick top, legs, a vise and tools; similar to table |
| `bunk_bed` | Bunk bed | furniture | 1x2 | billboard 0.8 | yes | block 1.2 high | composite | bed built twice with four posts and a ladder |
| `bedroll` | Bedroll | furniture | 1x2 | flat( | no | thin slab 0.03 | flat | catalog sprite is flat; a low rounded roll, close to a decal with slight relief |
| `sacks` | Sacks | furniture | 1x1 | billboard 0.4 | yes | block 0.6 high | rounded-box | soft lumpy sacks; squashed rounded boxes or ellipsoids, stacked |
| `urn` | Urn | furniture | 1x1 | billboard 0.5 | yes | block 0.75 high | lathe | classic turned vessel |
| `coffin` | Coffin | furniture | 1x2 | billboard 0.3 | yes | block 0.45 high | rounded-box | tapered hexagonal box with a lid; an extrude of a coffin outline would also fit |
| `sarcophagus` | Sarcophagus | furniture | 1x2 | billboard 0.45 | yes | block 0.68 high | rounded-box | heavy stone box with a lid ridge; extrude of an outline with bevel |
| `lectern` | Lectern | furniture | 1x1 | billboard 0.6 | yes | block 0.9 high | composite | post with a slanted book desk |
| `alchemy_table` | Alchemy table | furniture | 2x1 | billboard 0.6 | yes | block 0.9 high | composite | table with flasks (small lathe pieces) on top |
| `cage` | Cage | furniture | 1x1 | billboard 0.85 | yes | block 1.27 high | composite | thin vertical bars (cylinders) between a base and a top ring |
| `pedestal` | Pedestal | furniture | 1x1 | billboard 0.5 | yes | block 0.75 high | lathe | stepped column base, shaft and cap |
| `lever` | Lever | furniture | 1x1 | billboard 0.45 | no | block 0.68 high | composite | small base box with a tilted rod and a ball handle |
| `shackles` | Shackles | furniture | 1x1 | flat( | no | thin slab 0.03 | flat | flat sprite; chains and cuffs lying on the floor, small torus rings |
| `treasure_pile` | Treasure pile | furniture | 1x1 | billboard 0.3 | no | block 0.45 high | rock/terrain | mound of coins; low heap of small discs or a jittered cone, gold material |
| `rug` | Rug | decor | 2x3 | flat( | no | thin slab 0.03 | flat | flat rectangle with a border; texture or a slim extrude |
| `round_rug` | Round rug | decor | 2x2 | flat( | no | thin slab 0.03 | flat | flat disc with ring pattern |
| `banner` | Banner | decor | 1x1 | billboard 1.0 | no | block 1.5 high | extrude | cloth outline (swallowtail) given thin depth, hung from a rod |
| `ritual_circle` | Ritual circle | decor | 2x2 | flat( | no | thin slab 0.03 | flat | floor decal of rings and glyphs; could glow |
| `bloodstain` | Bloodstain | decor | 1x1 | flat( | no | thin slab 0.03 | flat | floor decal |
| `bones` | Bones | decor | 1x1 | flat( | no | thin slab 0.03 | flat | floor decal; small bone shapes lying flat (could be tiny lathe pieces) |
| `cobweb` | Cobweb | decor | 1x1 | flat( | no | thin slab 0.03 | flat | floor decal in the catalog; sparse line geometry or a transparent texture |
| `flowers` | Flowers | decor | 1x1 | flat( | no | thin slab 0.03 | plant | flat in the catalog, but small stems with colored blobs; plant family at floor height |
| `lily_pads` | Lily pads | decor | 1x1 | flat( | no | thin slab 0.03 | flat | flat discs on water |
| `rail_track` | Rail track | decor | 1x2 | flat( | no | thin slab 0.03 | flat | two rails and sleepers lying on the floor; thin boxes |
| `tracks` | Footprints | decor | 1x2 | flat( | no | thin slab 0.03 | flat | footprints decal |
| `well` | Well | structure | 1x1 | billboard 0.5 | yes | block 0.75 high | lathe | round stone ring plus beams and a roof; ring is a lathe, frame is composite |
| `fountain` | Fountain | structure | 2x2 | billboard 0.6 | yes | block 0.9 high | lathe | stacked round basins and a spout; strongly lathe |
| `statue` | Statue | structure | 1x1 | billboard 1.0 | yes | block 1.5 high | creature/figure | a humanoid figure on a plinth |
| `pillar` | Pillar | structure | 1x1 | billboard 1.0 | yes | block 1.5 high | lathe | column with base and capital |
| `obelisk` | Standing stone | structure | 1x1 | billboard 1.0 | yes | block 1.5 high | rock/terrain | standing stone; tapered or irregular slab (could be extrude) |
| `gravestone` | Gravestone | structure | 1x1 | billboard 0.45 | yes | block 0.68 high | extrude | arched or rounded-top slab outline given thickness |
| `fence` | Fence | structure | 2x1 | billboard 0.4 | yes | block 0.6 high | composite | posts and rails over a 2-cell run |
| `hedge` | Hedge | structure | 2x1 | billboard 0.55 | yes | block 0.83 high | plant | dense clipped bush; rounded box or merged blobs |
| `palisade` | Palisade | structure | 2x1 | billboard 1.0 | yes | block 1.5 high | composite | row of pointed logs; many cone-topped cylinders |
| `bridge` | Plank bridge | structure | 1x3 | flat( | no | thin slab 0.03 | composite | flat in catalog; planks and rails over a 3-cell run (or flat deck) |
| `signpost` | Signpost | structure | 1x1 | billboard 0.75 | no | block 1.13 high | composite | post plus an arrow-shaped board; board is an extrude |
| `tent` | Tent | structure | 2x2 | billboard 0.8 | yes | block 1.2 high | composite | cone or A-frame roof over a base; could be extrude of a triangle profile |
| `cart` | Cart | structure | 2x3 | billboard 0.55 | yes | block 0.83 high | composite | bed box, two wheels (torus or lathe), shafts |
| `hay_bale` | Hay bale | structure | 1x1 | billboard 0.45 | yes | block 0.68 high | rounded-box | rounded block, straw color; or a lathe cylinder for a round bale |
| `trough` | Trough | structure | 2x1 | billboard 0.3 | yes | block 0.45 high | composite | open-topped box from five boards |
| `scarecrow` | Scarecrow | structure | 1x1 | billboard 0.9 | yes | block 1.35 high | creature/figure | cross pole with a stuffed figure, hat and cloth |
| `hitching_post` | Hitching post | structure | 2x1 | billboard 0.4 | yes | block 0.6 high | composite | posts and a cross rail |
| `archery_target` | Archery target | structure | 1x1 | billboard 0.7 | yes | block 1.05 high | composite | round target disc (lathe/ring) on a stand |
| `training_dummy` | Training dummy | structure | 1x1 | billboard 0.8 | yes | block 1.2 high | creature/figure | post with a torso, head and arm bar |
| `ballista` | Ballista | structure | 2x2 | billboard 0.55 | yes | block 0.83 high | composite | frame, bow arms, a bolt; wooden war machine |
| `mine_cart` | Mine cart | structure | 1x1 | billboard 0.45 | yes | block 0.68 high | composite | tapered open box on two axles and wheels |
| `ore_pile` | Ore pile | structure | 1x1 | billboard 0.35 | yes | block 0.52 high | rock/terrain | heap of ore chunks; jittered icosahedra |
| `totem` | Totem | structure | 1x1 | billboard 1.0 | yes | block 1.5 high | composite | stacked carved cylinders and wings; could use lathe plus extrude face plates |
| `shrine` | Wayside shrine | structure | 1x1 | billboard 0.7 | yes | block 1.05 high | composite | small stone base with a niche and a candle; also a light source |
| `basin` | Basin | structure | 1x1 | billboard 0.45 | yes | block 0.68 high | lathe | round stone bowl on a pedestal |
| `pine_tree` | Pine tree | terrain | 1x1 | billboard 1.0 | yes | block 1.5 high | plant | stacked cones on a trunk |
| `dead_tree` | Dead tree | terrain | 1x1 | billboard 1.0 | yes | block 1.5 high | plant | bare trunk with a few angled branch cylinders |
| `palm_tree` | Palm tree | terrain | 1x1 | billboard 1.0 | yes | block 1.5 high | plant | curved trunk with fronds; fronds are flat extrudes |
| `bush` | Bush | terrain | 1x1 | billboard 0.4 | no | block 0.6 high | plant | clustered spheres |
| `stump` | Stump | terrain | 1x1 | billboard 0.25 | yes | block 0.38 high | lathe | short cylinder with a rough top and root flare |
| `log` | Fallen log | terrain | 2x1 | billboard 0.25 | yes | block 0.38 high | lathe | lying cylinder, 2 cells long; lathe turned on its side |
| `boulder` | Boulder | terrain | 2x2 | billboard 0.9 | yes | block 1.35 high | rock/terrain | big jittered icosahedron |
| `stalagmite` | Stalagmite | terrain | 1x1 | billboard 0.8 | yes | block 1.2 high | rock/terrain | tall tapered rock spike; cone with noise |
| `crystal` | Crystal | terrain | 1x1 | billboard 0.7 | yes | block 1.05 high | rock/terrain | faceted gem cluster, emissive; octahedra (spike already has a gem helper) |
| `mushrooms` | Giant mushrooms | terrain | 1x1 | billboard 0.5 | no | block 0.75 high | plant | stalk cylinders with cap domes; emissive; light source |
| `reeds` | Reeds | terrain | 1x1 | billboard 0.5 | no | block 0.75 high | plant | thin tall blades; many thin cones or planes |
| `cactus` | Cactus | terrain | 1x1 | billboard 0.75 | yes | block 1.13 high | plant | ribbed trunk with arms; lathe plus cylinders |
| `ice_block` | Ice block | terrain | 1x1 | billboard 0.8 | yes | block 1.2 high | rock/terrain | translucent faceted block; rounded box or jittered box with opacity |
| `nest` | Nest | terrain | 1x1 | billboard 0.2 | no | block 0.3 high | rock/terrain | ring of twigs with eggs; torus plus small spheres |
| `chasm` | Chasm | hazard | 1x2 | flat( | no | thin slab 0.03 | flat | flat 1x2 hazard; dark void with edge lip (same recipe as pit) |
| `web` | Spider web | hazard | 1x1 | flat( | no | thin slab 0.03 | flat | flat hazard; radial line geometry or textured plane |
| `bear_trap` | Bear trap | hazard | 1x1 | flat( | no | thin slab 0.03 | flat | flat hazard; toothed ring on the floor (torus plus small cones) |
| `fire` | Fire | hazard | 1x1 | billboard 0.6 | no | block 0.9 high | light/effect | flame helper; hazard with a light |
| `arrow_trap` | Arrow trap | hazard | 1x1 | flat( | no | thin slab 0.03 | flat | flat hazard; a floor plate decal (the trap is hidden in a wall) |
| `acid_pool` | Acid pool | hazard | 1x1 | flat( | no | thin slab 0.03 | flat | flat hazard; emissive green disc like lava or deep_water |
| `quicksand` | Quicksand | hazard | 1x1 | flat( | no | thin slab 0.03 | flat | flat hazard; sandy disc |
| `thin_ice` | Thin ice | hazard | 1x1 | flat( | no | thin slab 0.03 | flat | flat hazard; translucent pale plane with cracks |
| `glyph` | Warding glyph | hazard | 1x1 | flat( | no | thin slab 0.03 | flat | flat hazard; glowing floor decal, also a light source |
| `geyser` | Geyser | hazard | 1x1 | billboard 0.7 | no | block 1.05 high | light/effect | steam column and a rock ring; translucent cone/cylinder |
| `falling_rocks` | Falling rocks | hazard | 1x1 | flat( | no | thin slab 0.03 | flat | flat hazard in the catalog; scatter of small rocks on the floor |
| `brambles` | Brambles | hazard | 1x1 | flat( | no | thin slab 0.03 | plant | flat in the catalog; a tangle of thorny stems, low |
| `candles` | Candles | light | 1x1 | billboard 0.55 | no | block 0.83 high | light/effect | small wax lathe pieces plus flames; also a light source |
| `street_lamp` | Lamp post | light | 1x1 | billboard 1.0 | yes | block 1.5 high | light/effect | tall post with a lantern head (existing lantern helper); light source |
| `bonfire` | Bonfire | light | 2x2 | billboard 0.7 | yes | block 1.05 high | light/effect | log pile (campfire logs scaled up) plus a large flame; light source |
| `chandelier` | Chandelier | light | 2x2 | { kind: "none", height: 0 } | no | thin slab 0.03 | composite | sprite kind "none"; ring with candles hung from the ceiling; light source |
| `rowboat` | Rowboat | ship | 1x3 | billboard 0.3 | yes | block 0.45 high | composite | hull is a tapered, curved shape (lathe half or extrude of a hull outline) plus thwarts |
| `anchor` | Anchor | ship | 1x1 | billboard 0.6 | yes | block 0.9 high | composite | shank, stock, crown and flukes; torus for the ring; flukes are extrudes |
| `capstan` | Capstan | ship | 1x1 | billboard 0.5 | yes | block 0.75 high | lathe | turned drum with bars; lathe plus spoke cylinders |
| `fishing_net` | Fishing net | ship | 2x2 | flat( | no | thin slab 0.03 | flat | flat in the catalog; draped mesh or a transparent texture |
| `spiral_stairs` | Spiral stairs | connector | 1x1 | billboard 1.0 | no | block 1.5 high | composite | central lathe column with wedge steps arranged radially; connector |
| `rope` | Climbing rope | connector | 1x1 | billboard 1.0 | no | block 1.5 high | composite | hanging rope; a thin cylinder (or a chain of small ones) from ceiling |
| `npc` | NPC | marker | 1x1 | billboard 0.3 | no | block 0.45 high | creature/figure | person marker (pawn-like: lathe body plus ball head) |
| `boss` | Boss | marker | 1x1 | billboard 0.3 | no | block 0.45 high | creature/figure | larger figure marker; DM-only |
| `objective` | Objective | marker | 1x1 | billboard 0.3 | no | block 0.45 high | light/effect | marker; a floating gem or flag, not a creature |

### Family totals (99 types)

| Family | Count |
|---|---|
| composite furniture (and multi-part structures) | 32 |
| flat/decal | 21 |
| lathe | 11 |
| plant | 10 |
| rock/terrain | 8 |
| light/effect | 6 |
| creature/figure | 5 |
| rounded-box | 4 |
| extrude | 2 |
| other | 0 |

Judgement calls worth flagging: `flowers`, `brambles` and `lily_pads`/`bedroll`/`cobweb` are `floor` in the catalog but could be plants or low relief. `statue`, `scarecrow`, `training_dummy`, `armor_stand` (composite) and `npc`/`boss` all need some human-shaped figure; one shared "figure" builder could serve several. A single lathe helper would serve the 11 lathe types and parts of about 10 composites (columns, bowls, pots, tree trunks). Several fallback types already have an entry in `LIGHTS` (for example `shrine`, `crystal`, `mushrooms`, `fire`, `glyph`, `candles`, `street_lamp`, `bonfire`, `chandelier`), so a model for them can be a body plus an emissive part and let the existing point-light pool do the real lighting.

## 5. What `prototypes/spike3d/test/run.cjs` checks

- **Command.** From `prototypes/spike3d/`: `npm install` (fetches three 0.128.0 into `node_modules` for offline use), then `node test/run.cjs`. Playwright is resolved from the repo root, so run `npm install` at the root first (file header comments). It is **not** in the root `package.json` scripts, not in CI, and not in `docs/TESTING.md`. The root `e2e/editor-menu.cjs` only serves a stub for `/prototypes/spike3d/` (lines 19-24 and 152) and does not load the real viewer. (read)
- **Browser.** Playwright Chromium, `executablePath: process.env.CHROME_PATH || undefined`, launched with `--no-sandbox --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist --enable-webgl`, i.e. software WebGL, so it runs without a GPU. Viewport 1280x760.
- **Network.** A tiny Node http server on port 8123 serves the folder. The cdnjs three.js request is intercepted and answered from `node_modules/three/build/three.min.js`.
- **Sequence.** Loads the default map (`sunken-keep`); waits 2.5 s; logs `Spike.info()` (fps, draw calls, triangles, level, mode, position); screenshots overview; toggles Explode and screenshots; enters Walk mode and screenshots; holds `w`, then turns to four headings and walks to test wall collision; logs `Spike.canStand` at the end; finds a closed unlocked door, teleports in front of it, calls `Spike.interact()`, and logs the door state before and after plus whether it still blocks; follows a linked stair/ladder connector to another level and logs the arrival; switches to `millbrook-market` and walks; screenshots `thornwood-hollow`, `leaning-spire`, `st-orrins-rest`; screenshots `gilded-gull` exploded.
- **Outputs.** Nine PNGs in `prototypes/spike3d/test/out/`: `1-overview`, `2-exploded`, `3-walk`, `4-door-open`, `5-level2`, `6-village-over`, `7-village-walk`, `9-<map>` (three of them), `8-ship`. Console lines for `over`, `walk`, `standable-after-walls`, `door`, `prompt`, `travel`, `arrived`, `village`, `ship`, and `errors`.
- **What it asserts: nothing.** It prints values and a list of page console errors and page exceptions (`errors`) but never compares them with expected values and never sets a failing exit code on them. It fails (exit 1, "FAILED") only if a Playwright call throws, such as a missing selector or a navigation error. A plan that wants a pass/fail gate must add assertions, for example: `errors` is empty; `Spike.info().calls` stays under a budget; a new `Spike.world` query that every object has at least N meshes. As written, the test proves "the page loads, the maps build without throwing, the buttons exist", not "the models look right". The screenshots are for a human to look at.
- **Coverage of object models.** The 7 sample maps exercise 94 distinct object types, but the test only looks at screenshots of them, so it is the right harness to reuse for a model gallery but gives no automatic check of model correctness.
- The Spike exposes `window.Spike` (line 416) with `state`, `setMode`, `interact`, `world`, `canStand`, `doorAhead`, `info`. There is no test hook for "build one object of type X on an empty floor" or "list the types in this map". **(inferred gap, read from the exposed API)**

## 6. What makes adding many models awkward, and performance

### Structure problems

1. **No registry or metadata around a model.** `PROPS` is just id to function. A model's height, light, collision, and name live in four other tables (`TALL`, `LIGHTS`, `BLOCKS`, `NAMES`, lines 82-87) that must be edited in step. Missing an entry fails silently.
2. **Everything is in one inline script in one HTML file.** The 42 models, kit, textures, level builder, input and UI share a single 50 KB closure with lines up to several thousand characters (`TALL` and `BLOCKS` are one line each). Adding ~99 models inline would roughly double the file and make diffs unreadable. There is no module boundary, so a separate models file would need either a script tag or a build step; the phase 1 editor forbids a build step but this prototype is a standalone page. **(inferred)** that it is not bound by the same rule; AGENTS.md says the no-build-step rule is for `legacy/`.
3. **Primitive vocabulary is boxes, cylinders, cones, balls, rocks, tori, gems.** No lathe, extrude, rounded box, tapered box, or tube. A barrel is a straight cylinder with flat hoops; a round table cannot be drawn well. New helpers would be added to `kit()` and the shared `GEO` table.
4. **Hard-coded coordinates.** Models use literal numbers inside 0..1 and mix `w`/`h` scaling inconsistently (`chair` ignores `w`/`h`; `table` and `bed` use them). There is no shared notion of "table top height", "seat height", or "human scale". New models would drift in scale unless a convention is set.
5. **One monolithic kit instance per object.** `kit(inner)` is called per placed object and builds a fresh closure with 8 functions each time (line 227). Not a large cost but it is allocation per prop.
6. **Fallback is a single inline arrow in a 100+ character expression (line 227)**, so changing fallback behavior means editing a nested ternary-style expression.
7. **No shared look.** Colors are mostly the `C` palette, but there are literal hex values scattered in models (e.g. `0xff7a1e`, `0xffd75e`, `0x8b55d6`), and there is no per-setting recoloring of props (wall and door colors do vary per setting, via `SETTINGS`, line 72; props do not).
8. **`gem` spin is set up but never animated** (line 131 sets `userData.spin`, nothing reads it), and there is no animation hook for props at all, so any animated model (flames, banners, water) needs a new per-frame traversal.
9. **Single-model gallery is missing.** No way to view one type alone (no "show all types in a grid" page), which makes visual verification of 99 new models laborious. **(inferred gap)**

### Performance

- **Every prop part is its own `THREE.Mesh`.** There is no merging and no `InstancedMesh` for props (only walls and window glass are instanced, lines 220-221). A model such as `market_stall` is about 4 + 1 + 10 meshes; `rigging` is 4 + 5 = 9 flat boxes with no shadows. On a 328-object forest map (thornwood-hollow), the object count times parts is large; each mesh is a separate draw call and a separate shadow-pass draw call. The HUD already reports draw calls and triangles (line 370), but I did not run it, so I have no measured numbers. **(inferred, not measured)**
- **Shadow cost scales with parts.** Props cast shadows by default (line 123). The sun shadow map (2048) re-renders every frame (three's default `shadowMap.autoUpdate` is true, **inferred from r128 defaults**, not set in the file). The 2 shadow-casting point lights each re-render a cube map of 6 faces per frame at 512. Every prop mesh is drawn in each of these passes, so 99 more multi-part models multiply the shadow cost, particularly in walk mode in a lit interior. Setting `castShadow = false` on small parts (as flames already do) and merging parts per model would reduce this.
- **`updateLights` allocates and sorts every frame** (line 277): `lv.lights.map(...).sort(...).slice(...)` over all lights on the level, in walk mode only. More light-emitting models (candles, crystal, mushrooms, glyph, fire, street lamp and so on) grow this linearly to n log n per frame. Cheap for tens, noticeable for hundreds. **(inferred)**
- **Materials and geometries are already shared** (cached `mat()`, shared unit `GEO`), which is the right direction: new models that use the same cache keep material count low. But `mat` keys on the numeric color, and models that use many distinct literal colors will each add a material.
- **Texture memory is small** (floors, walls and ceilings only, 128 px, cached).
- Frame loop: `renderer.setPixelRatio` capped at 2 (line 356). No frustum culling beyond three's default per-mesh culling, no LOD, no level-of-detail for far props. Overview mode shows the whole level at once, so the whole object count is drawn from above.
- If the plan adds models to the editor's embedded 3D view (the `?embed=1` path, lines 417-421, loaded in an iframe by the editor), the budget is the same page.

## Items not verified

- I did not run the Spike, so no frame rate, draw-call or triangle numbers are measured.
- `LIGHTS`, `CONNECTORS`, `HAZARDS` were not compared id-by-id with the catalog (only `BLOCKS` and `TALL` were).
- Scale claims about "6 ft = 1.2 units" come from `FT = 1/5` and `EYE = 1.12`, not from any stated rule in the repo.
- The assumption that `o.w`/`o.h` on a placed object always equal the catalog footprint was not checked in `legacy/03-editor.js`.
