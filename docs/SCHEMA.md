# Five Foot Step map schema, version 2

This is the save format for Five Foot Step battle maps. It is plain JSON, has no renderer in it, and is the contract between the 2D editor, the first-person view, the 3D view and any future engine (three.js, Unreal, a VTT export).

The TypeScript version of this contract is `src/core/types.ts`. The code that enforces it is `canonical()` and `migrate()` in `src/core/model.ts`. The content tables the ids refer to are in `src/core/tables/` (`terrains.ts`, `settings.ts` and `catalog.ts`), and the prebuilt recipes are in `src/core/library.ts`.

The content expansion of November 30, 2026 (more floors, objects, settings and prebuilts) added vocabulary only. The schema is still version 2 and older saves load unchanged.

## Shape

```
Map {
  schemaVersion: 2
  id: string
  name: string
  settingId: string            // see Settings
  gridFeetPerCell: 5
  seed: string | null          // the seed that generated it, null for hand-built maps (new in v2)
  levels: Level[]              // order = display order
}

Level {
  id, name: string
  elevation: number            // floor number; higher is further up. Used to find the level below.
  width, height: number        // in cells, 1 to 200 (default 30)
  cells: (Cell | null)[][]     // cells[y][x]; null = empty space (solid rock, open air, sea)
  edges: Edge[]                // sparse; only edges that hold something
  objects: MapObject[]         // order = draw order
  lighting: {
    ambient: number | null     // 0 to 1; null = use the setting's default
    fogColor: string | null
    fogDensity: number | null
    openSky: boolean | null    // true = no ceiling in first person and 3D (new in v2)
    openEdges?: true           // no wall where floor meets empty space; written only when on (rule 3)
  }
}

Cell { terrainId: string, passable: boolean, difficult: boolean, note: string }

Edge {
  x, y: number
  side: "n" | "w"
  type: "wall" | "door" | "window" | "secret"
  state: "closed" | "open" | "locked" | null     // doors only; an archway is always "open"
  variant: null                                  // wall, secret, or the plain window
         | "wood" | "iron" | "double" | "portcullis" | "barred" | "curtain" | "archway"
         | "gate" | "iron_gate"                  // doors (DOOR_VARIANTS); the last two are the gates of a fence (rule 7)
         | "slit" | "stained"                    // windows (WINDOW_VARIANTS); a newer build's window value is kept (rule 7)
         | "fence" | "railing" | "hedge"          // fences (FENCES in src/core/fences.ts), on type "window" (rule 7)
}

MapObject {
  id, typeId: string           // typeId is a catalog entry
  x, y: number                 // top-left cell of the area it covers
  rotation: 0 | 90 | 180 | 270
  w, h: number                 // unrotated size in cells; 90 and 270 swap them
  props: {
    locked: boolean
    trapDC: number | null
    label: string
    linkedLevelId: string | null     // connectors: where this leads
    linkedObjectId: string | null    // connectors: the object at the other end
    side?: "ally" | "neutral"        // creatures only; absent means foe
    variant?: string                 // the colour or material, for the objects in src/core/variants.ts; absent means the default
  }
}
```

`canonical()` keeps every props key it does not know, with its value. It has done so since the first commit, except for a key named `__proto__` (see below). That is why `side` needs no `SCHEMA_VERSION` bump: it is written only when it is not the default, so a map of foes saves the same bytes as before. A value other than `"ally"` or `"neutral"`, such as one written by a newer build, is kept and drawn as a foe. A creature's closing number, such as the 4 in "Goblin 4", is not a field: it is read from `label`.

`variant` works the same way: it is written only when it is not the default, and a value this version does not know is kept and drawn as the default. The values are ids from the object's own list in `src/core/variants.ts`:

| `typeId` | `variant` |
|---|---|
| `table`, `round_table` | absent is oak; `pine`, `cherry`, `ebony` |
| `banner` | absent is red; `blue`, `green`, `yellow`, `black`, `white` |
| `statue` | absent is stone; `marble`, `bronze`, `obsidian` |

Versions 0.7.1 and 0.8.0 keep the field too, and draw the default. An object's `variant` is not the `variant` of an edge, which names the kind of a door, a window or a fence.

**The order of the keys in `props` is fixed.**

- The five keys that `canonical()` knows come first: `locked`, `trapDC`, `label`, `linkedLevelId`, `linkedObjectId`.
- Every other key follows, `side` and `variant` included, sorted by name in plain code-unit order. So `Zed` comes before `alpha`, and every computer writes the same text.
- A value that is an object is sorted the same way. A list keeps its order, and the objects inside it are sorted too.
- Sorting goes 100 levels deep, and each object or list counts as one level. Anything deeper is kept in the order in which it arrived, so that a very deep value still loads.
- A key that is a whole number from 0 to 4294967294, such as `7` or `10`, is the exception. JavaScript always lists it first, in number order, so it is written ahead of `locked`. Keys such as `01`, `-1` and `1.5` are ordinary names.
- A key named `__proto__` is an ordinary name, and it is kept.

Version 0.7.1 and earlier wrote the unknown keys in the order in which they arrived, and lost a key named `__proto__`. A file with two or more unknown keys on one object may therefore list them in another order after its next save. This needs no `SCHEMA_VERSION` bump.

Only `props` keeps unknown keys. `canonical()` drops an unknown key on the map, a level, its lighting, a cell, an edge or an object.

## Rules that are easy to get wrong

1. **Walls live on edges, not in cells.** Edge `n` of cell (x, y) is the line between (x, y-1) and (x, y). Edge `w` is the line between (x-1, y) and (x, y). So `y` may equal `height` (the bottom border) and `x` may equal `width` (the right border). There is no `s` or `e` side: the south edge of a cell is the north edge of the cell below it.
2. **Doors are edges.** The catalog has door entries (door_wood, door_iron and so on) but they are stamps: placing one writes an edge. No door ever appears in `objects`.
3. **Floor next to empty space counts as a wall** for sight, movement and 3D, whether or not an edge was drawn there. In the wilderness settings this is what makes a cliff, a thicket or the edge of the map. A level with `lighting.openEdges: true` is different in two ways. Sight and light pass over empty squares until a drawn edge that stops them, or until the border of the map. Walk and Bird's-eye draw no wall there, only rock below the floor. The flat map lights no empty square. Print and Parchment draw such an edge as a drop, the mat sheet lists it as Drop, and Dress a room and Scatter treat it like a fence. A Player copy of such a level keeps a secret door as a wall when a drawn wall, door or window touches both of its ends along the outline. Movement does not change, because a square without floor cannot be stood on. The border of the map follows the same rule.
4. **Connectors link both ways.** A stair's `linkedObjectId` points at its partner and the partner points back. Allowed pairs: stairs_up with stairs_down, ladder with ladder, trapdoor with ladder, hatch with ladder, portal with portal, spiral_stairs with spiral_stairs, rope with rope.
5. **Saved shape is canonical.** `serialize()` writes keys in a fixed order and sorts edges by y, then x, then side. Save, load, save gives byte-identical text. Tests depend on this. `canonical()` also drops an edge that lies outside the level or has an unknown type, and keeps one edge for each position and side (the last one wins). It clamps an object's `w` and `h` to 1 to 20 and moves the object inside its level. It gives a repeated level or object id a new id. It keeps any positive `gridFeetPerCell`, and uses 5 only when the value is missing or not positive.
6. **Unknown ids are kept, not dropped.** An unknown setting, terrain or object type survives a load and a save, so a newer save is not damaged by an older build. Renderers draw a placeholder for a terrain or an object, and draw an unknown setting with Dungeon's look (`getSetting`). A setting id that every object inherits, such as `constructor`, is unknown too. Version 0.7.0 and earlier replaced an unknown setting with `dungeon`.
7. **The edge `variant` field holds both door and window types.** On a door it is one of `DOOR_VARIANTS`: `barred` (a grille: sight passes, movement does not, like `portcullis`), `curtain` (blocks sight and movement), and `archway` (no door: always passable and see-through, so `makeEdge` forces its state to `open`; a saved archway with state `closed` or `locked` loads as `open`, and the closed or locked state is discarded). On a window it is `null` (the plain window), `slit` (arrow slit) or `stained` (stained glass). It can also be `fence` (wooden fence), `railing` (iron railing) or `hedge`: a **fence** is a window edge that stands low and free, so sight passes and movement does not, as with every window. Ask `isFence(e)` where a fence is not a window, such as in a drawing, in a name, or for a wall that a secret door can hide in. Following rule 6, `makeEdge` keeps any other window value (a newer build's window type) and every renderer draws it as a plain window; a door type handed to a window becomes `null`, and a window type or a fence handed to a door becomes `wood`. These are new ids in an existing field, so there is no schema bump, and every save an older editor makes from its own content loads as before. Two cases load differently: a hand-edited door with variant `slit` or `stained` loads as a wood door (a window with one of those keeps it), and an archway that an older editor closed or locked loads as open. An older editor that meets a new door variant draws and walks it as a wood door (its variant is kept in the save, and an archway comes back as a door that can be closed). An older editor loads a `slit` or `stained` window as a plain window and loses the type when it saves. Versions 0.7.1 and 0.8.0 draw a fence as a plain window and keep it when they save. A **gate** is a door edge with the variant `gate` or `iron_gate` (`GATES` in `src/core/fences.ts`). It moves and locks as a door, and it never blocks sight. Versions up to 0.8.0 keep it and draw a wood door.
8. **Prebuilts are not stored.** Stamping a prebuilt writes ordinary cells, edges and objects. Nothing in a save says "this was a tavern prebuilt".

## Vocabulary

### Floors

stone, cobblestone, dirt, grass, wood_planks, water (difficult), mud (difficult), rubble (difficult), sand, snow, ice (difficult), marble, tile, carpet, brick, gravel, moss, swamp (difficult), shallows, basalt, ash, farmland, cave, leaves, straw.

### Settings

Each setting carries floors, wall and door colours, a parchment palette, lighting, first-person textures, an object shortlist and a generator. A new setting starts from an existing one (its `kin`) and overrides what differs. `group` sorts the New map dialog. A setting's `lighting` may also carry `tint`, three multipliers for red, green and blue light in first person (Dwarven landscape uses `[1.12, 0.96, 0.76]` for lamplit halls); without it, light is neutral. Setting data is not saved in maps, so none of this changes the save format.

| settingId | Name | Generator | Levels it can make |
|---|---|---|---|
| **Underground** | | | |
| dungeon | Dungeon | bsp_rooms | 1, 2, 3 |
| dwarven | Dwarven landscape | cellular_caves | 1, 2, 3 |
| cavern | Natural caverns | cellular_caves | 1, 2, 3 |
| icecave | Ice caverns | cellular_caves | 1, 2, 3 |
| grotto | Fungal grotto | cellular_caves | 1, 2, 3 |
| mine | Mine | cellular_caves | 1, 2, 3 |
| sewer | Sewers | bsp_rooms | 1, 2, 3 |
| crypt | Crypt and catacombs | bsp_rooms | 1, 2, 3 |
| lair | Dragon's lair | cellular_caves | 1, 2, 3 |
| **Buildings** | | | |
| castle | Castle keep | bsp_rooms | 1, 2, 3 |
| temple | Temple | bsp_rooms | 1, 2, 3 |
| tavern | Tavern and inn | bsp_rooms | 1, 2, 3 |
| tower | Wizard's tower | tower | 1 to 5 |
| arena | Arena | arena | 1, 2 |
| manor | Haunted manor | bsp_rooms | 1, 2, 3 |
| giants_hall | Giant's hall | bsp_rooms | 1, 2, 3 |
| prison | Prison | bsp_rooms | 1, 2, 3 |
| **Settlements** | | | |
| town | Common town | roads_and_lots | 1, 2, 3 |
| village | Merchant village | roads_and_lots | 1, 2, 3 |
| city | City | districts_grid | 1, 2, 3 |
| **Wilderness** | | | |
| elven | Elven landscape | noise_clearings | 1, 2 |
| forest | Deep forest | wilds | 1, 2 |
| jungle | Jungle | wilds | 1, 2 |
| swamp | Swamp | wilds | 1, 2 |
| desert | Desert | wilds | 1, 2 |
| tundra | Frozen tundra | wilds | 1, 2 |
| mountain | Mountain pass | wilds | 1, 2 |
| volcanic | Volcanic waste | wilds | 1, 2 |
| farmland | Farmland | wilds | 1, 2 |
| graveyard | Graveyard | wilds | 1, 2 |
| road | King's road | wilds | 1, 2 |
| river | River crossing | wilds | 1, 2 |
| ruins | Ancient ruins | wilds | 1, 2 |
| warcamp | War camp | wilds | 1, 2 |
| sky_island | Sky island | wilds | 1, 2 |
| fey_glade | Fey glade | wilds | 1, 2 |
| **Sea and shore** | | | |
| ship | Ship | hull_template | 3 |
| coast | Coast | wilds | 1, 2 |
| island | Lonely island | wilds | 1, 2 |
| cove | Pirate cove | cellular_caves | 1, 2, 3 |
| lighthouse | Lighthouse and sea cliffs | tower | 1 to 5 |
| sunken | Sunken ruins | bsp_rooms | 1, 2, 3 |

A setting's `generator` names its algorithm (`algo`) and the `params` that tune it. Shared generator code never compares setting ids: a setting asks for new behaviour with a param, and an unset param runs the old code and draws no extra random numbers, so older settings keep their maps. The settings of #96 (nine new settings) added these params:

| Param | Algorithm | What it does | Used by |
|---|---|---|---|
| `innerStart` | wilds | With no road, the player starts on the dry square nearest the middle, not at the west edge | Sky island, Fey glade |
| `voidTrail` | wilds | The floor a trail lays where it crosses empty space, so trails cross the gaps as bridges | Sky island (`wood_planks`) |
| `caveDecor` | wilds | The dressing of the caves under the map (`CAVE_DECOR`); unset means `cavern` | Sky island and Fey glade (`sky_cave`) |
| `startMinSide` | bsp_rooms | The first room is the one nearest the top-left corner with both sides at least this long, so its theme has room | Haunted manor, Prison and Sunken ruins (5), Giant's hall (8) |
| `distinctEnd` | bsp_rooms | If the preferred entrance is also the farthest room, use the next farthest for the end theme when it exists. Defaults to off. | Giant’s hall (bedchamber), Sunken ruins (shrine) |
| `upperStartTheme` | bsp_rooms | The first room's theme on every level after the first; unset means `startTheme` | Haunted manor (`landing`), Giant’s hall (`giant_hearth`) and Prison (`guard`), Sunken ruins (`cistern`) |
| `stairsNear` | bsp_rooms | `"start"`: the stairs between two levels stand in each level's first room, beside the grand stair in the manor's foyer or in the Sunken ruins' first room | Haunted manor, Sunken ruins |
| `setPieces` | any | Sparse keeps these objects and busy adds no extras. In wilds, a scatter entry for a set piece supplies it only if a site has not already placed one | Haunted manor (`grand_stair`), Pirate cove (`beached_hull`), Giant’s hall (table, bed and feast chairs) and Fey glade (throne, arch and ring), Lighthouse and Sunken ruins |
| `clearLandings` | any | After dressing, any blocking object that cuts the player start or a linked connector off is cleared from the route, whatever its category; `{ keep: [...] }` names objects never cleared, and a route can only go around them when the room is large enough. Giant’s hall relies on room size for its table. The cove's wreck goes through `scatterWhole`, which leaves the floor in one piece or, on a cove too small for that, closes off at most four squares and keeps every object, start and stairs out of them | Haunted manor (keeps `grand_stair`), Pirate cove (keeps `beached_hull`), Giant’s hall (keeps `giant_table`), Fey glade, Prison, Lighthouse and Sunken ruins |
| `clearLandings.revealSecrets` | any | When furniture clearance alone cannot connect a landing, replace hidden passages on a route to it with closed iron doors that open in Walk. An ordinary route takes priority. Defaults to off. If the passage opens a one-door cell that `jail_cell` locked, that cell's bars become closed, not locked. | Prison and Sunken ruins |
| `clearLandings.unlockLandingCells` | any | After the stairs are linked, leave the bars of a one-door `jail_cell` closed and openable if it contains the player start or a linked stair, ladder or hatch. Defaults to off. | Prison |
| `names` | tower | Ordered names for the floors below the top. Defaults to the Wizard's tower names. | Lighthouse |
| `topName` | tower | Names the highest floor of a tower with two or more floors. Defaults to Observatory. | Lighthouse |
| `floors` | tower | Ordered room terrains. The top of a multi-floor tower takes the fifth entry. | Lighthouse |
| `dress` | tower | Selects the room furnishings from `TOWER_DRESS`. When omitted the tower uses the wizard's furnishings. | Lighthouse (`beacon`) |
| `yard` | tower | Selects the yard furnishings. The default is a garden. | Lighthouse (`shore`) |
| `sea` | tower | Fills rows north of the tower with sea and a band of shallows when there is room. Defaults to off. | Lighthouse |
| `portal` | tower | Links the top floor and the ground with a portal. Defaults to on. | Lighthouse (off) |
| `openPlan` | tower | Builds a single round room per floor, fits the door and path on narrow maps and keeps the floor around upstairs furniture connected. Defaults to off. | Lighthouse |
| `reserveStairs` | bsp_rooms | Keeps space in the first room before furnishing for the `stairsNear` option. If its centre is occupied, the player starts elsewhere in that room. Defaults to off. | Sunken ruins |
| `openRoutes` | bsp_rooms | Places unlocked doors and checks that each solid furnishing leaves the room floor connected. Hidden passages still use the setting's reveal rule. Defaults to off. | Sunken ruins |
| `firstFloorPieces` | bsp_rooms | After dressing the first floor, tries to place each listed object missing from its rooms. Placement needs a free footprint. Defaults to an empty list. | Sunken ruins |

### Catalog (a star marks a light source)

- Doors (edge stamps): door_wood, door_iron, door_double, door_portcullis, door_secret, door_locked, door_barred, door_curtain, door_archway, door_gate
- Hazards: pit, spike_trap, pressure_plate, lava*, poison_gas, collapsing_floor, deep_water, chasm, web, bear_trap, fire*, arrow_trap, acid_pool, quicksand, thin_ice, glyph*, geyser, falling_rocks, brambles
- Furniture: table, chair, bench, bed, chest, barrel, crate, bookshelf, altar, throne, counter, market_stall, anvil, forge*, round_table, stool, desk, wardrobe, cupboard, fireplace*, cauldron, keg_rack, weapon_rack, armor_stand, workbench, bunk_bed, bedroll, sacks, urn, coffin, sarcophagus, lectern, alchemy_table, cage, pedestal, lever, shackles, treasure_pile
- Decor: rug, round_rug, banner, ritual_circle, bloodstain, bones, cobweb, flowers, lily_pads, rail_track, tracks
- Structures: well, fountain, statue, pillar, obelisk, gravestone, fence, hedge, palisade, bridge, signpost, tent, cart, hay_bale, trough, scarecrow, hitching_post, archery_target, training_dummy, ballista, mine_cart, ore_pile, totem, shrine*, basin
- Nature: tree, rocks, cliff_edge, pine_tree, dead_tree, palm_tree, bush, stump, log, boulder, stalagmite, crystal*, mushrooms*, reeds, cactus, ice_block, nest
- Light: torch*, brazier*, campfire*, lantern*, candles*, street_lamp*, bonfire*, chandelier*
- Ships and shore: mast, wheel, cannon, rigging, gangplank, hatch, rowboat, anchor, capstan, fishing_net
- Connectors: stairs_up, stairs_down, ladder, trapdoor, portal*, spiral_stairs, rope (hatch also connects)
- Creatures (humanoids, beasts, snakes, blobs, flyers and dragons): goblin, kobold, orc, skeleton, guard, ogre, hill_giant, hobgoblin, bugbear, gnoll, lizardfolk, zombie, ghoul, mummy, vampire, bandit, cultist, knight, scout, mage, commoner, veteran, troll, minotaur, stone_giant, frost_giant, fire_giant; then the beasts rat, wolf, brown_bear, giant_spider, dire_wolf, winter_wolf, mastiff, polar_bear, boar, giant_rat, swarm_of_rats, riding_horse, warhorse, lion, tiger, owlbear, crocodile; then the snakes and blobs giant_poisonous_snake, purple_worm, gelatinous_cube, giant_constrictor_snake, guardian_naga, spirit_naga, black_pudding, ochre_jelly, gray_ooze, shambling_mound, mimic; then the flyers stirge, giant_bat, bat, imp, fey_sprite, harpy, gargoyle, griffon, giant_eagle, roc; then the dragons pseudodragon, red_dragon_wyrmling, young_red_dragon, young_bronze_dragon, wyvern, adult_red_dragon, adult_black_dragon, adult_blue_dragon, adult_green_dragon, adult_white_dragon, adult_gold_dragon, adult_silver_dragon, ancient_red_dragon. Their catalog entries also carry `creature { shape, size, skin, garb, feat }`, and `sprite3d` carries `w` and `lift`. Those are vocabulary, never saved. Creatures block neither movement nor sight, and they stand in the markers' layer.
- Sewers: sluice_wheel, pump_cylinder, outfall_pipe, floor_grate, pipe_manifold, drain_mouth, channel_weir and sludge_vat (structures), silt_fan, refuse_heap, scum_patch and flotsam (decor). The wheel, the pump, the pipe, the manifold, the drain mouth and the vat block movement
- Crypts: burial_niches, ossuary_wall and sealed_slab (structures), open_sarcophagus, bier and censer (furniture), grave_goods (decor). All but the censer and the grave goods block movement
- Castle keep: battlement, battlement_corner, gate_winch, murder_hole and catapult (structures), banquet_table and arrow_barrel (furniture), signal_fire (light). All but the murder hole block movement
- Wizard's tower: orrery, crystal_ball*, magic_mirror, scroll_rack, specimen_tank* and unfinished_golem (furniture), star_map and book_stacks (decor). The star map and the book stacks do not block movement. The scroll rack also blocks sight
- Desert ruins: half_buried_wall, broken_column, buried_head, jackal_statue, stone_stele and dig_hoist (structures), sand_drift and pot_shards (decor). The six structures block movement
- For the ground of any setting: rubble_scatter and leaf_scatter (decor). Neither blocks movement
- Dragon's lair: dragon_eggs (nature), great_skull, coin_scatter and scorch_mark (decor)
- Haunted manor adds `portrait`, `dust_sheet`, `grand_stair`, `tall_clock`, `harpsichord` and `candelabra` (light). The grand stair is furniture. Use Stairs to link levels.
- Pirate cove adds `beached_hull`, `contraband`, `figurehead` and the `tide_pool` decal.
- Sky island adds `wind_bent_tree`, `floating_rock`, `mooring_post` and the `rope_bridge` decal.
- Giant's hall adds `giant_table`, `giant_chair`, `giant_bed`, `giant_tankard` and `giant_hearth` (light).
- Fey glade adds `moonbloom`, `wisp_light` (light), `living_arch`, `briar_throne` and the `toadstool_ring` decal.
- Prison adds `plank_cot`, `bucket`, `key_rack` and `stocks`.
- Lighthouse adds `great_lamp` (light), `signal_bell`, `lobster_pots` and `telescope` (the telescope belongs to the Wizard's tower too).
- Sunken ruins adds `coral`, `kelp`, `giant_clam` and `fallen_column`.
- Markers: npc, boss, objective, note_pin, monster_spawn, treasure, player_start

Each catalog entry also carries `footprint`, `blocksMovement`, `blocksSight`, `icon2d`, `sprite3d { kind: billboard | floor | edge | none, gen, height, w?, lift? }`, the settings it belongs to, and optionally `light { radius, color }` and `hint`, a short note the Object tool's tooltip adds after the name and size (the grand stair, the Wizard's tower pieces, the eight newer Sewers pieces and the Desert ruins pieces have one, such as "A sweeping staircase. Use Stairs to link levels."). The object search looks in it too. A few entries also carry `dmOnly: true`: the concealed traps (pit, spike_trap, pressure_plate, collapsing_floor, bear_trap, arrow_trap, glyph, poison_gas, falling_rocks, quicksand) and the DM markers, which are every marker but player_start (npc, boss, objective, note_pin, monster_spawn, treasure). `dmOnly` is catalog vocabulary only. It is never written to a save, `canonical()` does not know about it, and adding or moving it needs no schema bump. The Export dialog's Player copy option uses it through `playerView(level)`, which returns a copy of a level without those objects, without labels and cell notes, and with secret doors turned into plain walls.

### Prebuilts

A prebuilt is a short recipe in `src/core/library.ts`, built into ordinary map data when stamped. The generators place the same prebuilts as sites.

- Rooms: Bedroom, Tavern common room, Kitchen, Library, Smithy, Shrine, Throne room, Barracks, Storeroom, Guard post, Wizard's study, Alchemist's lab, Feast table, Hearth hall, Giant's bedchamber, Tower observatory, Tower library, Tower workshop
- Dungeon: Cell block, Treasure vault, Crypt chamber, Trapped corridor, Ritual chamber, Sewer junction, Chasm crossing, Dragon's hoard, Mausoleum, Hatchery, Bone pit, Sleeping hollow, Sluice pump house, Settling hall, Grated outfall, Thieves' hideout, Robbed crypt, Crypt chapel, Sealed crypt, Prison guardroom, Exercise yard, Solitary cells, Drowned shrine, Coral garden, Flooded gallery
- Buildings: Cottage, Shop, Stable, Barn, Chapel, Watchtower, Ruined house, Command tent, Foyer, Portrait gallery, Dust-sheeted parlour, Lamp room, Keeper's quarters, Cliff landing, Keep great hall, Keep gatehouse, Keep tower top
- Outdoors: Campsite, Stone circle, Graveyard plot, Market row, Well square, Fenced field, Fountain plaza, Walled garden, Drill yard, Road ambush, Ruined temple, Smugglers' cache, Wreck on the sand, Lookout ledge, Buried gateway, Buried colonnade, Dig site
- Nature: Cave mouth, Oasis, Pond, Lava vent, Frozen pond, Mine entrance, Fairy ring, Pier, Rope crossing, Wind shrine, Mooring, Fey court, Wisp pool, Moonlit ring

Recipe steps, separated by `;`, with x and y counted from the top-left of the prebuilt:

```
F x0 y0 x1 y1 terrain          fill floor ("@" = the map's own ground)
W x0 y0 x1 y1                  walls round a rectangle
L x y side len [type]          a run of wall (or window, secret) along one side
D x y side [variant] [state]   door on one side of a cell
N x y side                     window
S x y side                     secret door
X x y side                     gap: remove whatever is on that edge
typeId x y [rot] [words]       an object; words: "locked", "dc14", anything else is its label
```

Example, the 4 by 4 storeroom:

```
F 0 0 3 3 stone; W 0 0 3 3; D 1 3 s; crate 0 0; crate 1 0; crate 0 1; barrel 3 0; barrel 3 1; sacks 0 2; sacks 3 3
```

A prebuilt must not hold a connector (it would be left unlinked) and every object must sit on floor the recipe lays. `Library.validate()` checks both.

### Personal prebuilts

A prebuilt that the DM saves from an area of a map is not a recipe. It is the area itself, so that nothing is lost. The code is `src/core/personal.ts`. The editor keeps the library in the browser under the key `gridwalk.prebuilts`, as exactly this text (`src/editor/my-prebuilts.ts`). An area copied with Ctrl+C is the same text with one prebuilt in it.

This is **not part of a map**, and `SCHEMA_VERSION` does not cover it. The library and each prebuilt in it carry a `format` number of their own. The same text is in the browser's storage and in a prebuilts file (#44), whose name ends in `.prebuilts.json`. The editor knows such a file by its `kind`, not by its name.

```
Library {
  kind: "five-foot-step-prebuilts"
  format: 1
  prebuilts: PersonalPrebuilt[]
}

PersonalPrebuilt {
  format: 1
  id: string                   // "my_" and letters or digits; never the id of a built-in prebuilt
  name: string                 // 1 to 80 characters
  group: string                // a built-in group or "My prebuilts"
  w, h: number                 // in squares, 1 to 100
  floors: Cell[]               // each kind of floor in it once, with its note
  cells: (number | null)[][]   // cells[y][x] = a place in floors; null = empty space
  edges: Edge[]                // as in a map, counted from the top-left square; x may equal w and y may equal h
  objects: MapObject[]         // as in a map, without id; x and y may be negative when an object sticks out
}
```

- **Unknown floors, objects and window types are kept**, as in a map (rule 6). One kind of floor is refused: an id that every JavaScript object inherits, such as `constructor`, because a drawing table would answer to it. An unknown group is kept too, and shown under My prebuilts.
- **Stairs, ladders and other connectors are refused**, because their other end is on another level.
- **A damaged prebuilt is reported and the others load.** So is one with a higher `format`. Both are written back as they came, so an older editor does not destroy what a newer one saved. There is one exception, also for a higher `format`: a prebuilt with lists inside lists more than 100 deep is reported with `kept: false`, and the next write loses it. The DM can remove one that cannot be read (`removeUnread`).
- **The floor of one prebuilt is limited** to 2,000,000 characters, counted as a map writes it: once for each square, with its note. The stored form writes each kind of floor once, so without this limit a small file could make a map too large to save. A prebuilt of 100 by 100 squares can have about 130 characters of note on every square. A note that stands on one square only hardly counts.
- **The whole library is limited** to 1,000,000 characters of text. Up to 2,000,000 are still read, because a library can grow without a change by the DM when a version adds to every object. A longer text is refused before it is parsed.
- **Neither limit may be lowered**, because a library or a prebuilt over its limit is not read.
- **A name has at least one character that can be seen.** Control and format characters are taken out of it, except the two joiners that some scripts and emoji need.
- **A map and a library cannot be confused.** Whatever carries the `kind` above is never a map: `migrate()` refuses it, also when it has `levels` or a `schemaVersion`. `readLibrary()` refuses a map.
- **A library can grow to 1,000 prebuilts, and a file can hold 1,000** (`LIBRARY_MAX_COUNT`), so a file of the whole library can be added again. `readLibraryFile()` checks the number before it reads any of them, and refuses a file over it. A stored library with more, which only v0.8.0 could make, is still read. A file of all of it cannot be added again, and **Save all to a file** says so. This number may be raised, never lowered.
- **An added prebuilt never replaces one.** `joinLibraries()` compares name and content. The same prebuilt is skipped, and another one under a name in use gets a number. An `id` in use, or one that is not of the form above, such as the id of a built-in prebuilt, is replaced by a new one. When the library has no room for all, what fits is added.

To change the form, raise the `format` that changed and keep reading the old one.

## Generator options

`Generators.newMap(settingId, seed, options)` takes:

| Option | Values | Effect |
|---|---|---|
| levels | see the table above | How many levels to make |
| width, height | cells | Size of each level (the ship ignores it) |
| density | sparse, normal, busy | Thins out or adds to the dressing after the layout is made |
| hazards | none, normal, many | Removes or adds hazards after the layout is made |
| allConnectors | true | Sample maps only: make sure every connector type appears |

Same setting, seed and options always give the same map. `density` and `hazards` are applied on top of the finished layout, so at "normal" they change nothing and a seed made before they existed still gives its old map.

## Versions and migration

| Version | Change |
|---|---|
| 0 (unversioned) | Pre-release drafts: a single `level`, doors with a boolean `open` |
| 1 | `levels[]`, door `state` and `variant`, `gridFeetPerCell` |
| 2 | `map.seed`, `level.lighting.openSky` |

`migrate(raw, warnings?)` upgrades any older save one step at a time through `MIGRATIONS[n]` (n to n + 1), then runs `canonical()`. It throws a readable error for a file that is not a map or that comes from a newer schema.

**To change the schema:** bump `SCHEMA_VERSION`, add one `MIGRATIONS[old]` entry, never edit an old entry, add the field to `canonical()` and to the types in `src/core/types.ts`, and add a migration test.

**One exception: `level.lighting.openEdges` (issue #63, 2026-12-26).** This key was added without a new `SCHEMA_VERSION`, although it changes the shape of saved data. The owner accepted that on 2026-12-26. The key is written only when it is `true`, so a map without it saves the same bytes as before. Any other value is dropped on load. A new schema version would make versions up to 0.9.0 refuse the whole map. Without one, versions 0.8.0 and 0.9.0 open the map with walls and give no warning, and a save there loses the key and nothing else. That was checked on 2026-12-26 with the data core of both versions, on a generated map of each of the 42 settings with two levels asked for. A new variant of a window or a door would have survived an old save, but it would put one edge on every side of an outline and show as windows or doors in old versions. A new edge type would have been dropped as well. The exception is for this one key. It is no precedent for the next change.

**Adding content does not change the schema.** A new floor, object, setting or prebuilt is a new id. See "Adding content" in the roadmap.

## Edit operations

Every edit is a small before/after patch, so undo, redo and (later) multiplayer sync all use the same log. `L` is a level id, `a` is before, `b` is after, null means absent.

```
{ t: "cell",   L, x, y, a, b }
{ t: "edge",   L, x, y, side, a, b }
{ t: "obj",    L, id, idx, a, b }       // add: a = null; delete: b = null
{ t: "prop",   L | null, key, a, b }    // L = null targets the map; key may be dotted
{ t: "level",  id, idx, a, b }          // add, delete or replace a level
{ t: "order",  a: [ids], b: [ids] }     // reorder levels
{ t: "levels", a: [levels], b: [levels] }   // replace every level (generators)
```
