// Constants, the per-setting tables, the names and the flat-layer heights.
// Part of the Bird's-eye page (src/birdseye/). Lifted from the one-script page prototypes/spike3d/index.html in R1.8 BE1; its code is the same apart from the import and export lines, the shared context S and the lines that S replaces.

export const WALL_H = 1.8, T = 0.12, EYE = 1.12, RADIUS = 0.22, FT = 1 / 5, TAU = Math.PI * 2;
/** What the edge tables of a level (nav.bn and nav.bw) hold: 0 for nothing, 1 for a wall, a window or a closed door, and one of these for a fence (#55). All but 0 stop a walker. Only the hedge hides what is behind it: one looks through rails and bars. */
export const FENCE_EDGE = 2, HEDGE_EDGE = 3;
/** By those numbers: how high the top of a fence stands, and half its thickness, in cells. The sizes are those of fenceBoxes (src/core/fences.ts), and the hedge's top is where most of its leaves end. */
export const LOW_TOP = [0, 0, 0.86, 0.86], LOW_HALF = [0, 0, 0.05, 0.15];
export const SETTINGS: Dict = { // the look each setting brings; ids match the editor's setting packs
  dungeon: { wall: ["#6d7078", "#3d3f46"], door: "#9a6a35", sky: null, fog: "#07080b", dens: 0.09, amb: 0.32 },
  ship: { wall: ["#7a5530", "#4b3119"], door: "#7d5226", sky: null, fog: "#8fb2c9", dens: 0.02, amb: 0.7 },
  town: { wall: ["#c9b99a", "#5a4126"], door: "#8c5d2c", sky: "#9cc0df", fog: "#b8c4c9", dens: 0.012, amb: 0.85 },
  village: { wall: ["#d6c59f", "#6a4a28"], door: "#96622c", sky: "#9cc0df", fog: "#c9c2b0", dens: 0.01, amb: 0.9 },
  city: { wall: ["#8a5a48", "#4d3a34"], door: "#7f552a", sky: "#87a6c4", fog: "#a9aeb8", dens: 0.014, amb: 0.8 },
  dwarven: { wall: ["#6b6259", "#3b342e"], door: "#6d7178", sky: null, fog: "#0b0806", dens: 0.08, amb: 0.28 },
  lair: { wall: ["#80645a", "#392927"], door: "#775039", sky: null, fog: "#140806", dens: 0.09, amb: 0.22 },
  manor: { wall: ["#87737d", "#675762"], door: "#78513d", sky: null, fog: "#0c0c12", dens: 0.07, amb: 0.3 },
  cove: { wall: ["#81888b", "#505960"], door: "#73533b", sky: null, fog: "#0d1a22", dens: 0.06, amb: 0.35 },
  sky_island: { wall: ["#9d9c99", "#686e7a"], door: "#836446", sky: "#82b7dd", fog: "#d8e6f2", dens: 0.02, amb: 0.95 },
  giants_hall: { wall: ["#897968", "#64594e"], door: "#775638", sky: null, fog: "#1a120a", dens: 0.04, amb: 0.4 },
  fey_glade: { wall: ["#606e61", "#404d40"], door: "#795c42", sky: "#697687", fog: "#1b2a3a", dens: 0.03, amb: 0.55 },
  prison: { wall: ["#737778", "#4e5150"], door: "#535153", sky: null, fog: "#0a0a0a", dens: 0.08, amb: 0.25 },
  lighthouse: { wall: ["#d8d7c9", "#aeb4ac"], door: "#80634a", sky: "#93aec0", fog: "#aab8c4", dens: 0.03, amb: 0.8 },
  sunken: { wall: ["#788b80", "#4b655b"], door: "#765d48", sky: null, fog: "#0f3a3e", dens: 0.12, amb: 0.35 },
  elven: { wall: ["#7c8a72", "#3f5a3a"], door: "#a98a55", sky: "#a9d2c0", fog: "#b7d3bd", dens: 0.018, amb: 0.75 },
};
export const TERRAIN: Dict = {"stone": "#8f949d", "cobblestone": "#a69f92", "dirt": "#977650", "grass": "#74a25a", "wood_planks": "#bd9159", "water": "#5d9ad0", "mud": "#725a45", "rubble": "#807b73", "sand": "#d9c58f", "snow": "#e4ebf2", "ice": "#b5d9ea", "marble": "#d6d2ca", "tile": "#b7a288", "carpet": "#96383d", "brick": "#a06450", "gravel": "#a39d92", "moss": "#6c8c4e", "swamp": "#5b7150", "shallows": "#8cc2da", "basalt": "#4d4a50", "ash": "#8b8682", "farmland": "#86603c", "cave": "#7b746c", "leaves": "#a5743a", "straw": "#d1b558"};
Object.setPrototypeOf(TERRAIN, null); // a file can name any word as a kind, so no table looked up by kind has a prototype
// #96 lane C (nine new settings)
Object.assign(TERRAIN, {});
// #46 lane B (objects for existing settings)
Object.assign(TERRAIN, {});
export const C = { wood: 0xa9773f, woodD: 0x6b4622, woodL: 0xcb9d5f, stone: 0x9ea3aa, stoneD: 0x6d727a, iron: 0x474c55, metal: 0x868d97, gold: 0xe6b53c, red: 0xa8424a, cloth: 0xece5d3, green: 0x3f8f4d, greenD: 0x2f7a3d, greenL: 0x57ab63, sand: 0xc9c2b2, dark: 0x0b0b0e, rope: 0xd2c193, bookBlue: 0x3f6fa8, bookGold: 0xd7a544, bookPurple: 0x7b4fa0, shelfBack: 0x2a1a0c };
// Tone ramps from the shading kit (_local/designs/2026-12-12-art-taste/source/palette.json): highlight, lit, base, shade, deep.
export const RAMP = { wood: [0xddc4a4, 0xc39c6c, 0xa9773f, 0x795a3d, 0x513d2d], stone: [0xd8d6cf, 0xbbbbb7, 0x9ea3aa, 0x727783, 0x4d4f5a], gold: [0xf5dda3, 0xeec86a, 0xe6b53c, 0xa2833b, 0x6b572c] };
export const LIGHTS: Dict = { torch: [4, 0xffb45a, 1.1], brazier: [4, 0xffb45a, 0.8], campfire: [4, 0xffa64d, 0.4], lantern: [6, 0xffd98a, 1.2], forge: [3, 0xff8a3a, 0.7], lava: [2, 0xff5a1e, 0.2], portal: [2, 0xa070ff, 0.9], fireplace: [4, 0xff9a4a, 0.45], shrine: [2, 0xffd98a, 0.8999999999999999], crystal: [3, 0x7fd6ff, 0.8999999999999999], mushrooms: [2, 0x8fe8b0, 0.7], fire: [3, 0xff8a3a, 0.8], glyph: [1.5, 0xff5fd0, 0.5], candles: [3, 0xffd98a, 0.75], street_lamp: [6, 0xffd98a, 1.2], bonfire: [7, 0xff9a3a, 0.8999999999999999], chandelier: [6, 0xffd98a, 1.45] };
Object.setPrototypeOf(LIGHTS, null);
// #96 lane C (nine new settings)
Object.assign(LIGHTS, { candelabra: [4, 0xffd98a, 0.87], giant_hearth: [4, 0xff9a4a, 0.5], wisp_light: [3, 0xacd9ff, 0.66], great_lamp: [6, 0xffdc8e, 0.7] });
// #46 lane B (objects for existing settings)
Object.assign(LIGHTS, { signal_fire: [6, 0xff9a3a, 1.55], crystal_ball: [2, 0xb9a5ff, 0.95], specimen_tank: [2, 0x5fe0c0, 0.75] });
// #46 cave pack
Object.assign(LIGHTS, { shelf_fungus: [2, 0xcfee68, 0.8], glow_lichen: [2, 0x38e6c8, 0.3] });
export const BLOCKS = new Set(["table", "bed", "chest", "barrel", "crate", "bookshelf", "altar", "throne", "counter", "market_stall", "anvil", "forge", "tree", "rocks", "cliff_edge", "brazier", "mast", "wheel", "cannon", "round_table", "desk", "wardrobe", "cupboard", "fireplace", "cauldron", "keg_rack", "weapon_rack", "armor_stand", "workbench", "bunk_bed", "sacks", "urn", "coffin", "sarcophagus", "lectern", "alchemy_table", "cage", "pedestal", "well", "fountain", "statue", "pillar", "obelisk", "gravestone", "fence", "hedge", "palisade", "tent", "cart", "hay_bale", "trough", "scarecrow", "hitching_post", "archery_target", "training_dummy", "ballista", "mine_cart", "ore_pile", "totem", "shrine", "basin", "pine_tree", "dead_tree", "palm_tree", "stump", "log", "boulder", "stalagmite", "crystal", "cactus", "ice_block", "street_lamp", "bonfire", "rowboat", "anchor", "capstan"]);
// #96 lane C (nine new settings)
["dust_sheet", "grand_stair", "tall_clock", "harpsichord", "beached_hull", "contraband", "wind_bent_tree", "giant_table", "giant_chair", "giant_bed", "giant_tankard", "giant_hearth", "briar_throne", "stocks", "great_lamp", "giant_clam", "fallen_column"].forEach((id) => BLOCKS.add(id)); // the great skull is scenery you can walk past or through, so it cannot seal a passage (it blocks nothing in the editor either)
// #46 lane B (objects for existing settings)
["sluice_wheel", "pump_cylinder", "outfall_pipe", "burial_niches", "ossuary_wall", "open_sarcophagus", "bier", "sealed_slab", "battlement", "battlement_corner", "banquet_table", "gate_winch", "arrow_barrel", "catapult", "signal_fire", "orrery", "crystal_ball", "magic_mirror", "scroll_rack", "specimen_tank", "unfinished_golem"].forEach((id) => BLOCKS.add(id));
// #46 sewer pack
["pipe_manifold", "drain_mouth", "sludge_vat"].forEach((id) => BLOCKS.add(id));
// #46 desert pack
["half_buried_wall", "broken_column", "buried_head", "jackal_statue", "stone_stele", "dig_hoist"].forEach((id) => BLOCKS.add(id));
// #46 cave pack
["shelf_fungus", "cave_column", "flowstone", "cocoon"].forEach((id) => BLOCKS.add(id));
// #46 winter pack
["snow_house", "snow_wall", "sled", "hide_rack", "frozen_figure", "woodpile"].forEach((id) => BLOCKS.add(id));
export const CONNECTORS = new Set(["hatch", "stairs_up", "stairs_down", "ladder", "trapdoor", "portal", "spiral_stairs", "rope"]);
export const HAZARDS = new Set(["pit", "spike_trap", "pressure_plate", "lava", "poison_gas", "collapsing_floor", "deep_water", "chasm", "web", "bear_trap", "fire", "arrow_trap", "acid_pool", "quicksand", "thin_ice", "glyph", "geyser", "falling_rocks", "brambles"]);
// The main colour of each hazard (chosen as the colour appears on screen; the viewer converts them from sRGB). Every hazard has a model now, and most models take their main colour from here (the chasm, fire, arrow trap and glyph model use their own shades to match their 2D icons and lights), so a hazard still reads as its own thing at a glance; the stand-in box that used these colours is only a safety net.
export const HAZ_TINT: Dict = { chasm: 0x4b4660, web: 0xe9e6dc, bear_trap: 0x8f969f, fire: 0xf28a2e, arrow_trap: 0xb98a5e, acid_pool: 0x9fe048, glyph: 0x9b80ff, falling_rocks: 0xa39c91, brambles: 0x4f7d3c, quicksand: 0xdcbc6a, thin_ice: 0xc4e8f6, geyser: 0x86c8ea };
export const TALL: Dict = {"poison_gas": 0.9, "table": 0.4, "chair": 0.45, "bench": 0.3, "bed": 0.35, "chest": 0.35, "barrel": 0.5, "crate": 0.5, "bookshelf": 0.95, "altar": 0.5, "throne": 0.85, "counter": 0.45, "market_stall": 0.9, "anvil": 0.4, "forge": 0.7, "tree": 1, "rocks": 0.45, "torch": 0.7, "brazier": 0.55, "campfire": 0.4, "lantern": 0.6, "mast": 1, "wheel": 0.6, "cannon": 0.4, "rigging": 1, "stairs_up": 0.5, "ladder": 1, "portal": 0.95, "round_table": 0.4, "stool": 0.28, "desk": 0.45, "wardrobe": 0.95, "cupboard": 0.85, "fireplace": 0.85, "cauldron": 0.45, "keg_rack": 0.6, "weapon_rack": 0.7, "armor_stand": 0.85, "workbench": 0.45, "bunk_bed": 0.8, "sacks": 0.4, "urn": 0.5, "coffin": 0.3, "sarcophagus": 0.45, "lectern": 0.6, "alchemy_table": 0.6, "cage": 0.85, "pedestal": 0.5, "lever": 0.45, "treasure_pile": 0.3, "banner": 1, "well": 0.5, "fountain": 0.6, "statue": 1, "pillar": 1, "obelisk": 1, "gravestone": 0.45, "fence": 0.4, "hedge": 0.55, "palisade": 1, "signpost": 0.75, "tent": 0.8, "cart": 0.55, "hay_bale": 0.45, "trough": 0.3, "scarecrow": 0.9, "hitching_post": 0.4, "archery_target": 0.7, "training_dummy": 0.8, "ballista": 0.55, "mine_cart": 0.45, "ore_pile": 0.35, "totem": 1, "shrine": 0.7, "basin": 0.45, "pine_tree": 1, "dead_tree": 1, "palm_tree": 1, "bush": 0.4, "stump": 0.25, "log": 0.25, "boulder": 0.9, "stalagmite": 0.8, "crystal": 0.7, "mushrooms": 0.5, "reeds": 0.5, "cactus": 0.75, "ice_block": 0.8, "nest": 0.2, "fire": 0.6, "geyser": 0.7, "candles": 0.55, "street_lamp": 1, "bonfire": 0.7, "rowboat": 0.3, "anchor": 0.6, "capstan": 0.5, "spiral_stairs": 1, "rope": 1, "npc": 0.3, "boss": 0.3, "objective": 0.3, "note_pin": 0.3, "monster_spawn": 0.3, "treasure": 0.3}; // height of every standing object type, for types this spike has no model for
Object.setPrototypeOf(TALL, null);
// #96 lane C (nine new settings)
Object.assign(TALL, { dragon_eggs: 0.25, great_skull: 0.5, portrait: 0.6, dust_sheet: 0.4, grand_stair: 0.8, tall_clock: 0.9, harpsichord: 0.4, candelabra: 0.6, beached_hull: 0.7, contraband: 0.45, figurehead: 0.7, wind_bent_tree: 0.9, floating_rock: 0.4, mooring_post: 0.5, giant_table: 0.9, giant_chair: 1, giant_bed: 0.5, giant_tankard: 0.55, giant_hearth: 1, moonbloom: 0.2, wisp_light: 0.3, living_arch: 1, briar_throne: 0.8, plank_cot: 0.25, bucket: 0.2, key_rack: 0.6, stocks: 0.5, great_lamp: 0.8, signal_bell: 0.7, lobster_pots: 0.3, telescope: 0.6, coral: 0.4, kelp: 0.9, giant_clam: 0.35, fallen_column: 0.45 });
// #46 lane B (objects for existing settings)
Object.assign(TALL, { sluice_wheel: 0.6, pump_cylinder: 0.8, outfall_pipe: 0.5, burial_niches: 0.95, ossuary_wall: 0.85, open_sarcophagus: 0.5, bier: 0.45, censer: 0.75, sealed_slab: 0.95, grave_goods: 0.35, battlement: 0.6, battlement_corner: 0.6, banquet_table: 0.55, gate_winch: 0.6, arrow_barrel: 0.65, catapult: 0.8, signal_fire: 0.95, orrery: 0.75, crystal_ball: 0.6, magic_mirror: 0.95, scroll_rack: 0.95, specimen_tank: 0.85, book_stacks: 0.35, unfinished_golem: 0.55, rubble_scatter: 0.15 });
// #46 sewer pack
Object.assign(TALL, { pipe_manifold: 0.7, refuse_heap: 0.3, drain_mouth: 0.7, sludge_vat: 0.45 });
// #46 desert pack
Object.assign(TALL, { half_buried_wall: 0.5, broken_column: 0.55, buried_head: 0.7, jackal_statue: 0.8, stone_stele: 0.8, dig_hoist: 0.85 });
// #46 cave pack
Object.assign(TALL, { shelf_fungus: 0.6, puffballs: 0.3, cave_column: 1, flowstone: 0.8, egg_sacs: 0.4, cocoon: 0.5 });
// #46 winter pack
Object.assign(TALL, { snow_house: 0.7, snow_wall: 0.45, sled: 0.3, hide_rack: 0.7, frozen_figure: 0.8, woodpile: 0.4 });
export const NAMES: Dict = { stairs_up: "Stairs up", stairs_down: "Stairs down", spiral_stairs: "Spiral stairs", ladder: "Ladder", rope: "Climbing rope", trapdoor: "Trapdoor", hatch: "Hatch", portal: "Portal", pit: "Pit", spike_trap: "Spike trap", pressure_plate: "Pressure plate", lava: "Lava", poison_gas: "Poison gas", collapsing_floor: "Collapsing floor", deep_water: "Deep water", chasm: "Chasm", web: "Spider web", bear_trap: "Bear trap", fire: "Fire", arrow_trap: "Arrow trap", acid_pool: "Acid pool", quicksand: "Quicksand", thin_ice: "Thin ice", glyph: "Warding glyph", geyser: "Geyser", falling_rocks: "Falling rocks", brambles: "Brambles" };

/* Heights of the flat parts that lie on the floor, in cell units above it (floor cells are at 0 and water terrain sits at -0.04). Every flat part reads its height from this table.
   Before it existed each model picked its own, and one pair (a web and a deep-water top) flickered against each other in the batch M4 review. Two flat surfaces in the same cell
   draw in the order of their heights, so a part a DM expects on top goes higher. A new flat part takes a free value at least 0.002 from every other entry. That gap holds at every zoom
   because the overview moves the camera's near plane out (see fitNear): a depth-buffer step is about distance squared over (near times 2^24), which is 0.006 at distance 70 with a near
   plane of 0.05 but about 0.00001 with the near plane of 14 to 32 that such an overview uses there. Without that, a 0.002 gap held only up to a distance of about 34 and decals stacked on each other lost pixels
   at the default zoom of a large map. The walk camera keeps its near plane of 0.05 and is never more than a few cells from what it looks at. The older values (everything that is not marked
   M5) are what the models drew at before the table existed: do not change them, or every map that holds one draws differently. Several names share a value because their parts belong to
   different objects, and one object's own parts never overlap. The soft shadow decals and the chandelier's ring use a polygon offset instead of a height. The offset is scaled with the near
   plane (see offsetMat), so it reaches as far in depth as it does with the near plane at 0.05; it does not promise to beat every flat part at every zoom. Checked in batch M5's
   escalation round: the ring shows on a rug and on a round rug at distances 8, 23, 70 and 120. */
export const LAYER = {
  rug: 0.002,         // M5 rug (2 by 3): red border, gold line, red field and gold diamond share this height, because their outlines never overlap. Lowest, so everything stacks on it
  hangRing: 0.004,    // chandelier: the translucent ring on the floor under it
  roundRug: 0.006,    // M5 round rug: above the rug, so a round rug laid on a rug shows
  dashes: 0.008,      // falling rocks: the dashed ring
  quickRim: 0.008,    // quicksand: top of the dark rim
  acidRim: 0.01, glyphDisc: 0.01, collapse: 0.01, // acid pool rim, glyph disc, collapsing floor slab
  pit: 0.012, chasmPit: 0.012, netCords: 0.012, iceFrame: 0.012, glyphRing: 0.012, // pit slab, chasm pit, net cords, thin ice frame, centre of the glyph's lit ring (a torus)
  stairDark: 0.014, collapseCracks: 0.014, // the dark well of the stairs down, the cracks in a collapsing floor
  deepWater: 0.016, quickTop: 0.016, // deep water top, quicksand's pale top
  netEdge: 0.018,     // fishing net: the rope round its edge
  chasmDeep: 0.02, quickSwirl: 0.02, // chasm: the darkest part of the pit, quicksand's spiral
  glyphRune: 0.022, iceSlab: 0.022, spikeTrap: 0.022, // glyph rune, thin ice top, spike trap plate
  lava: 0.024, iceCracks: 0.024, stairSteps: 0.024, // lava top, the cracks in thin ice, the lit treads of the stairs down
  web: 0.026, acidPool: 0.026, // spider web strands, acid pool's bright top
  railTie: 0.028,     // M5 rail track: top of the sleepers (the rails stand on them)
  ritual: 0.03,       // M5 ritual circle: the rings, the star and the centre dot
  plate: 0.032,       // pressure plate: top of its base (the raised inner plate is LAYER.plateInner)
  tracks: 0.034,      // M5 footprints
  blood: 0.036,       // M5 bloodstain
  cobweb: 0.038,      // M5 cobweb strands
  lilyPad: 0.04,      // M5 lily pads and their blossom (over water terrain and over a deep water top)
  plateInner: 0.042,  // pressure plate: the raised inner plate
  hatch: 0.045,       // hatch and trapdoor: top of the board
  bones: 0.048,       // M5 bones: where the lowest of the bones rests. They are lying shafts and a skull, not flat, and they sit above every decal so bones in blood or a web show whole
  hatchPlanks: 0.065, // hatch: the planks on its board
  scorch: 0.031,      // #96 scorch mark: the soot patch, just above a ritual circle
  starMap: 0.001,     // #46 star map: below the rug, because nothing lower is free and everything a DM lays on it has to show. Half the usual gap. On a graphics card it holds in the overview, because the near plane moves out (fitNear), and in Walk to roughly 24 squares. Without one (3D drawn in software) the floor shows through in the overview of a large map, about 60 squares away. A polygon offset stops that, but then the star map also covers a rug that lies on it, so it has none
  grate: 0.012,       // #46 floor grate: the black drop under its bars. It shares the pit's height, because the two never share a square
  grateBars: 0.016,   // #46 floor grate: the tops of the bars that run one way
  grateTop: 0.02,     // #46 floor grate: the tops of the cross bar and of the stone frame. The whole grate stays under a warding glyph's rune (0.022), webs, stains and tracks, so those show whole on it. A net or a rug laid on a grate does not
  drift: 0.003,       // #46 sand drift: its dark lee edge, the pale sand and the ripples share one height, because their outlines never overlap. The drift and the shards lie under every hazard's surface (the lowest are the rims of quicksand and falling rocks at 0.008) and every decal, so those show whole on them. A rug laid on a drift is under it, and a round rug covers it
  shards: 0.005,      // #46 pot shards: the pieces and the black zigzags cut into them, which share one height the same way, over a drift that shares their square
  rimstone: 0.0045,   // #46 rimstone pools: the rims, the water and the spills, side by side at one height. It is their own, because a DM can lay them on any other flat piece; every step of 0.001 below the rims is taken, so it lies between two. Every hazard's surface and every decal lies above it
  lichen: 0.007,      // #46 glowing lichen: its crust and its pale hearts at one height, its own, over a pool, pot shards and a round rug that share its square. Every hazard's surface and every decal lies above it
  snowDrift: 0.0035,  // #46 snow drift: its white top and its blue lee side, side by side at one height. It is its own, half way between the sand drift and a chandelier's ring, because every step of 0.001 below the hazards is taken. Every hazard's surface and every decal lies above it
  iceHole: 0.0055,    // #46 ice hole: the water, the rim of chipped ice and the fish, side by side at one height, its own, over a snow drift, a sand drift, pot shards and a rug that share its square. Every hazard's surface and every decal lies above it
  coins: 0.05,        // #96 coin scatter: where the lowest coins rest, above every decal
  leaves: 0.055,      // #40 fallen leaves: their middles, above a creature's soft shadow and below its base disc. Their edges curl up to 0.03 higher, which is still under the top of that disc (0.088)
  start: 0.068,       // the sign where the party begins (#179): just under the rings, so a marker on the same square shows on it
  marker: 0.072,      // M5 npc, boss and objective: the flat ring each stands in. Above every decal and a hatch's planks, so a marker on a bloodstain or a hatch still shows
  creatureShadow: 0.052, // creature standee (#37): the soft contact shadow under it, above every decal up to the bones (0.048) and below the planks (0.065) and the markers
  creatureBase: 0.058,   // creature standee: the bottom of its base disc in the side colour (the disc is 0.03 thick, so its top, BASE_TOP, is 0.088 and the picture stands on that)
};
export const lift = (top?: Loose, base?: Loose) => Math.round((top - base) * 1e6) / 1e6;
