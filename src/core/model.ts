/* ======================================================================
   SECTION: MODEL
   Renderer-independent data. Nothing in this section touches the DOM or a
   canvas, so it ports straight to TypeScript in phase 2.
     - schema constants, terrain table, setting theme packs, object catalog
     - pure helpers (cells, edges, objects, distance)
     - canonical() / serialize() / migrate()
   ====================================================================== */

import type { CatalogEntry, Category, Cell, DoorState, Edge, EdgeSide, EdgeType, EraseMode, EraseTargets, GridMap, Level, MapObject, NearestEdge, Setting, Terrain } from "./types";

// A save of any age, as canonical() reads it: every field may be missing or the wrong type, and the code checks each one before it uses it.
type LooseSave = any;
// A save of an older schema version, as MIGRATIONS and migrate() read it. Its shape is not today's GridMap, and there is one shape per version.
type LooseOldSave = any;
// measureFeet turns its second argument into a number with unary plus and takes the default of 5 feet unless the result is positive, so callers may pass a number, a numeric string, null or nothing.
type LooseFeet = any;
// A setting row before the module adds `group` and `kin` to it (the block that follows the table does that).
type SettingSeed = Omit<Setting, "group" | "kin">;
// The part of a catalog entry that a row names for itself: entry() adds `gen`.
type SpriteSpec = Omit<CatalogEntry["sprite3d"], "gen">;
// A creature token's size letter.
type CreatureSize = NonNullable<CatalogEntry["creature"]>["size"];
// What setEdge reads from an edge to stamp. Type "none" clears the edge instead (Prebuilt edges use it).
type EdgeSpec = Partial<Omit<Edge, "type">> & { type: EdgeType | "none" };

const SCHEMA_VERSION = 2; // v2 adds map.seed (generator seed or null) and level.lighting.openSky (true, false, or null = setting default)
const GRID_FEET = 5;
const DEFAULT_SIZE = 30;
const MAX_SIZE = 200;
const VOID_BRUSH = "__void__"; // editor-only brush id, never written to a save

/* ---- Terrain table (cell.terrainId points here) ----------------------
   APPEND-ONLY: textureSet() in 05-raycaster.js seeds floor textures by position, so an insert would change old maps' first-person floors. */
const TERRAINS: Terrain[] = [
  { terrainId: "stone",       name: "Stone",       passable: true, difficult: false, color: "#8f949d", pattern: "flag", blend: 0 },
  { terrainId: "cobblestone", name: "Cobblestone", passable: true, difficult: false, color: "#a69f92", pattern: "cobble", blend: 0 },
  { terrainId: "dirt",        name: "Dirt",        passable: true, difficult: false, color: "#977650", pattern: "speck", blend: 2 },
  { terrainId: "grass",       name: "Grass",       passable: true, difficult: false, color: "#74a25a", pattern: "tuft", blend: 4 },
  { terrainId: "wood_planks", name: "Wood planks", passable: true, difficult: false, color: "#bd9159", pattern: "plank", blend: 0 },
  { terrainId: "water",       name: "Water",       passable: true, difficult: true,  color: "#5d9ad0", pattern: "wave", blend: 5 },
  { terrainId: "mud",         name: "Mud",         passable: true, difficult: true,  color: "#725a45", pattern: "blob", blend: 3 },
  { terrainId: "rubble",      name: "Rubble",      passable: true, difficult: true,  color: "#807b73", pattern: "rubble", blend: 1 },
  { terrainId: "sand",        name: "Sand",        passable: true, difficult: false, color: "#d9c58f", pattern: "speck", blend: 3 },
  { terrainId: "snow",        name: "Snow",        passable: true, difficult: false, color: "#e4ebf2", pattern: "speck", blend: 6 },
  { terrainId: "ice",         name: "Ice",         passable: true, difficult: true,  color: "#b5d9ea", pattern: "crack", blend: 1 },
  { terrainId: "marble",      name: "Marble",      passable: true, difficult: false, color: "#d6d2ca", pattern: "vein", blend: 0 },
  { terrainId: "tile",        name: "Tile",        passable: true, difficult: false, color: "#b7a288", pattern: "check", blend: 0 },
  { terrainId: "carpet",      name: "Carpet",      passable: true, difficult: false, color: "#96383d", pattern: "weave", blend: 0 },
  { terrainId: "brick",       name: "Brick",       passable: true, difficult: false, color: "#a06450", pattern: "brick", blend: 0 },
  { terrainId: "gravel",      name: "Gravel",      passable: true, difficult: false, color: "#a39d92", pattern: "gravel", blend: 2 },
  { terrainId: "moss",        name: "Moss",        passable: true, difficult: false, color: "#6c8c4e", pattern: "tuft", blend: 4 },
  { terrainId: "swamp",       name: "Swamp",       passable: true, difficult: true,  color: "#5b7150", pattern: "reed", blend: 5 },
  { terrainId: "shallows",    name: "Shallows",    passable: true, difficult: false, color: "#8cc2da", pattern: "wave", blend: 5 },
  { terrainId: "basalt",      name: "Basalt",      passable: true, difficult: false, color: "#4d4a50", pattern: "crack", blend: 1 },
  { terrainId: "ash",         name: "Ash",         passable: true, difficult: false, color: "#8b8682", pattern: "speck", blend: 2 },
  { terrainId: "farmland",    name: "Farmland",    passable: true, difficult: false, color: "#86603c", pattern: "furrow", blend: 3 },
  { terrainId: "cave",        name: "Cave floor",  passable: true, difficult: false, color: "#7b746c", pattern: "gravel", blend: 1 },
  { terrainId: "leaves",      name: "Leaf litter", passable: true, difficult: false, color: "#a5743a", pattern: "leaf", blend: 4 },
  { terrainId: "straw",       name: "Straw",       passable: true, difficult: false, color: "#d1b558", pattern: "straw", blend: 2 },
];
/* blend: soft terrains with a higher rank bleed over their neighbours in the 2D view; 0 = hard edge. */
const TERRAIN_BY_ID = Object.fromEntries(TERRAINS.map((t) => [t.terrainId, t]));

/* ---- Setting theme packs ---------------------------------------------
   A setting is one data entry. Adding a setting means adding an entry
   here; no other code changes. M1 uses: name, blurb, defaultTerrain,
   firstLevelName, floorPalette, wallPalette, canvas, objectPalette.
   lighting / textures3d / generator are read by M3 to M5.              */
// The table's rows are checked against SettingSeed (the satisfies below); the cast is double because each row's generator.params has its own exact shape, which Setting's Record<string, unknown> cannot be compared with.
const SETTINGS = [
  {
    settingId: "dungeon", name: "Dungeon", blurb: "Stone halls, cells and crypts.",
    defaultTerrain: "stone", firstLevelName: "Level 1",
    floorPalette: ["stone", "cobblestone", "dirt", "rubble", "water", "mud"],
    wallPalette: { wall: "#1b1c22", door: "#9a6a35" },
    canvas: { outside: "#0d0e12", empty: "#181a20", grid: "rgba(8,10,16,.34)" },
    parchment: { paper: "#e6dbc1", ink: "#33291f" },
    objectPalette: ["torch", "brazier", "chest", "barrel", "pit", "spike_trap", "stairs_down", "player_start"],
    lighting: { ambient: 0.35, fogColor: "#07080b", fogDensity: 0.14 },
    textures3d: {
      wall: { gen: "stone_block", colors: ["#6d7078", "#3d3f46"] },
      floor: { gen: "flagstone", colors: ["#5c5f66", "#3a3c42"] },
      ceiling: { gen: "rough", colors: ["#3a3b40", "#25262a"] },
    },
    generator: { algo: "bsp_rooms", params: { minRoom: 4, maxRoom: 9, corridor: 1 } },
  },
  {
    settingId: "ship", name: "Ship", blurb: "Main deck, below deck and hold.",
    defaultTerrain: "wood_planks", firstLevelName: "Main deck",
    floorPalette: ["wood_planks", "water"],
    wallPalette: { wall: "#3a2413", door: "#7d5226" },
    canvas: { outside: "#0c1a24", empty: "#16303f", grid: "rgba(20,12,4,.32)" },
    parchment: { paper: "#dfe0cf", ink: "#27313a" },
    objectPalette: ["mast", "wheel", "cannon", "rigging", "gangplank", "hatch", "barrel", "crate", "lantern", "player_start"],
    lighting: { ambient: 0.7, fogColor: "#8fb2c9", fogDensity: 0.05 },
    textures3d: {
      wall: { gen: "planks_v", colors: ["#7a5530", "#4b3119"] },
      floor: { gen: "planks_h", colors: ["#8a6238", "#5a3c1e"] },
      ceiling: { gen: "beams", colors: ["#5b3d20", "#33210f"] },
    },
    generator: { algo: "hull_template", params: { decks: ["Main deck", "Below deck", "Hold"], length: 26, beam: 9 } },
  },
  {
    settingId: "town", name: "Common town", blurb: "Homes, taverns, lanes and yards.",
    defaultTerrain: "dirt", firstLevelName: "Street level",
    floorPalette: ["dirt", "cobblestone", "grass", "wood_planks", "stone", "mud", "water"],
    wallPalette: { wall: "#33271d", door: "#8c5d2c" },
    canvas: { outside: "#11150f", empty: "#1c2319", grid: "rgba(14,12,6,.3)" },
    parchment: { paper: "#e9dcbc", ink: "#3a2c1c" },
    objectPalette: ["table", "chair", "bed", "barrel", "counter", "tree", "campfire", "lantern", "player_start"],
    lighting: { ambient: 0.8, fogColor: "#b8c4c9", fogDensity: 0.04 },
    textures3d: {
      wall: { gen: "timber_frame", colors: ["#c9b99a", "#5a4126"] },
      floor: { gen: "packed_dirt", colors: ["#7c6142", "#5d4830"] },
      ceiling: { gen: "sky", colors: ["#8db4d8", "#cfe0ee"] },
    },
    generator: { algo: "roads_and_lots", params: { roadWidth: 2, lotMin: 5, lotMax: 9, density: 0.6 } },
  },
  {
    settingId: "village", name: "Merchant village", blurb: "Market square, stalls and shops.",
    defaultTerrain: "cobblestone", firstLevelName: "Market level",
    floorPalette: ["cobblestone", "dirt", "grass", "wood_planks", "stone", "mud", "water"],
    wallPalette: { wall: "#3a2a1c", door: "#96622c" },
    canvas: { outside: "#14130f", empty: "#22201a", grid: "rgba(14,12,6,.3)" },
    parchment: { paper: "#ecdfc0", ink: "#3d2b18" },
    objectPalette: ["market_stall", "counter", "crate", "barrel", "table", "bench", "anvil", "lantern", "player_start"],
    lighting: { ambient: 0.85, fogColor: "#c9c2b0", fogDensity: 0.03 },
    textures3d: {
      wall: { gen: "timber_frame", colors: ["#d6c59f", "#6a4a28"] },
      floor: { gen: "cobble", colors: ["#8d867a", "#5f5a51"] },
      ceiling: { gen: "sky", colors: ["#9cc0df", "#dbe7f1"] },
    },
    generator: { algo: "roads_and_lots", params: { roadWidth: 3, lotMin: 4, lotMax: 7, density: 0.75, square: true } },
  },
  {
    settingId: "city", name: "City", blurb: "Districts, walls and street grids.",
    defaultTerrain: "cobblestone", firstLevelName: "Street level",
    floorPalette: ["cobblestone", "stone", "wood_planks", "dirt", "grass", "water", "rubble"],
    wallPalette: { wall: "#24252b", door: "#7f552a" },
    canvas: { outside: "#0f1014", empty: "#1b1c22", grid: "rgba(8,10,16,.32)" },
    parchment: { paper: "#e2d8c2", ink: "#2f2a26" },
    objectPalette: ["market_stall", "counter", "bookshelf", "throne", "altar", "brazier", "lantern", "stairs_up", "player_start"],
    lighting: { ambient: 0.75, fogColor: "#a9aeb8", fogDensity: 0.05 },
    textures3d: {
      wall: { gen: "brick", colors: ["#8a5a48", "#4d3a34"] },
      floor: { gen: "cobble", colors: ["#7f7b74", "#55524d"] },
      ceiling: { gen: "sky", colors: ["#87a6c4", "#c7d3df"] },
    },
    generator: { algo: "districts_grid", params: { blockMin: 6, blockMax: 10, avenue: 3, street: 2 } },
  },
  {
    settingId: "dwarven", name: "Dwarven landscape", blurb: "Carved halls, mines, forges, chasms.",
    defaultTerrain: "stone", firstLevelName: "Great hall",
    floorPalette: ["stone", "rubble", "dirt", "cobblestone", "water", "mud"],
    wallPalette: { wall: "#26201c", door: "#6d7178" },
    canvas: { outside: "#0c0b0b", empty: "#171513", grid: "rgba(10,8,6,.36)" },
    parchment: { paper: "#ddd0b6", ink: "#2e241c" },
    objectPalette: ["forge", "anvil", "brazier", "lava", "cliff_edge", "rocks", "throne", "ladder", "player_start"],
    // tint multiplies red, green and blue light in first person: lamplit halls read warm
    lighting: { ambient: 0.42, fogColor: "#24160a", fogDensity: 0.085, tint: [1.12, 0.96, 0.76] },
    textures3d: {
      wall: { gen: "dwarven_hall", colors: ["#7d6b58", "#3d3127"] },
      floor: { gen: "flagstone", colors: ["#5d564e", "#3a352f"] },
      ceiling: { gen: "vaulted", colors: ["#56493c", "#2a221b"] },
    },
    generator: { algo: "cellular_caves", params: { fill: 0.45, steps: 4, halls: 3 } },
  },
  {
    settingId: "elven", name: "Elven landscape", blurb: "Glades, tree platforms, rivers, ruins.",
    defaultTerrain: "grass", firstLevelName: "Forest floor",
    floorPalette: ["grass", "dirt", "water", "wood_planks", "stone", "mud", "rubble"],
    wallPalette: { wall: "#33402c", door: "#a98a55" },
    canvas: { outside: "#0b1610", empty: "#15251b", grid: "rgba(6,16,8,.3)" },
    parchment: { paper: "#e3e2c4", ink: "#2a3324" },
    objectPalette: ["tree", "rocks", "cliff_edge", "altar", "lantern", "campfire", "ladder", "portal", "player_start"],
    lighting: { ambient: 0.7, fogColor: "#b7d3bd", fogDensity: 0.06 },
    textures3d: {
      wall: { gen: "overgrown_stone", colors: ["#7c8a72", "#3f5a3a"] },
      floor: { gen: "forest_floor", colors: ["#5f8a4a", "#3f6634"] },
      ceiling: { gen: "canopy", colors: ["#3f7a45", "#9fd08c"] },
    },
    generator: { algo: "noise_clearings", params: { scale: 7, threshold: 0.48, paths: 3 } },
  },
] satisfies SettingSeed[] as unknown as Setting[];
/* ---- More settings ------------------------------------------------------
   Each one starts from an existing pack (its "kin") and overrides what differs,
   so a new landscape is mostly a data entry. `group` sorts the New map dialog. */
const SETTING_GROUPS = ["Underground", "Buildings", "Settlements", "Wilderness", "Sea and shore"];
{
  const GROUP0: Record<string, string> = { dungeon: "Underground", ship: "Sea and shore", town: "Settlements", village: "Settlements", city: "Settlements", dwarven: "Underground", elven: "Wilderness" };
  for (const s of SETTINGS) { s.group = GROUP0[s.settingId]; s.kin = []; }
  const base = (id: string): Setting => JSON.parse(JSON.stringify(SETTINGS.find((s) => s.settingId === id)));
  const add = (id: string, name: string, blurb: string, group: string, from: string, o: Partial<Setting>) => { const b = base(from); SETTINGS.push(Object.assign(b, { settingId: id, name, blurb, group, kin: [from].concat(o.kin || []) }, o, { kin: [from].concat(o.kin || []) })); };
  const sky = (a: string, b: string) => ({ gen: "sky", colors: [a, b] });
  const wild = (p: Record<string, unknown>) => ({ algo: "wilds", params: p });

  // Underground
  add("cavern", "Natural caverns", "Winding caves, pools, stalagmites.", "Underground", "dwarven", {
    defaultTerrain: "cave", firstLevelName: "Upper caves", floorPalette: ["cave", "gravel", "rubble", "water", "shallows", "moss", "mud"],
    wallPalette: { wall: "#221f1c", door: "#7a5a34" }, objectPalette: ["stalagmite", "boulder", "rocks", "mushrooms", "crystal", "bones", "campfire", "rope", "player_start"],
    lighting: { ambient: 0.32, fogColor: "#0b0907", fogDensity: 0.12, tint: [1.04, 1, 0.92] }, // lantern light on pale limestone, black beyond it
    textures3d: { wall: { gen: "flowstone", colors: ["#8f826e", "#3a332c"] }, floor: { gen: "rough", colors: ["#5d564e", "#3a352f"] }, ceiling: { gen: "stalactites", colors: ["#4a423a", "#211d19"] } },
    generator: { algo: "cellular_caves", params: { fill: 0.44, steps: 4, halls: 0, floors: ["cave", "gravel", "rubble"], chasm: true, decor: "cavern", names: ["Upper caves", "Deep caves", "The underlake"] } } });
  add("icecave", "Ice caverns", "Frozen tunnels, slick floors, blue light.", "Underground", "dwarven", {
    defaultTerrain: "snow", firstLevelName: "Ice caves", floorPalette: ["snow", "ice", "cave", "gravel", "water", "shallows"],
    wallPalette: { wall: "#2c4656", door: "#6d7178" }, canvas: { outside: "#0a1218", empty: "#13212b", grid: "rgba(10,30,45,.3)" }, parchment: { paper: "#e3e9ea", ink: "#26323a" },
    objectPalette: ["ice_block", "stalagmite", "crystal", "thin_ice", "bones", "campfire", "rope", "player_start"],
    lighting: { ambient: 0.5, fogColor: "#b9d3e2", fogDensity: 0.07 },
    textures3d: { wall: { gen: "ice_wall", colors: ["#b9dcec", "#6d9cb8"] }, floor: { gen: "rough", colors: ["#d5e6ef", "#9dbccd"] }, ceiling: { gen: "rough", colors: ["#9cc0d4", "#5f8ba6"] } },
    generator: { algo: "cellular_caves", params: { fill: 0.43, steps: 4, halls: 0, floors: ["snow", "ice", "cave"], chasm: true, decor: "icecave", names: ["Ice caves", "The glacier's heart", "Frozen deep"] } } });
  add("grotto", "Fungal grotto", "Glowing mushrooms, moss and still pools.", "Underground", "dwarven", {
    defaultTerrain: "moss", firstLevelName: "Grotto", floorPalette: ["moss", "cave", "mud", "water", "shallows", "gravel"],
    wallPalette: { wall: "#1d2a22", door: "#7a5a34" }, canvas: { outside: "#08100c", empty: "#122019", grid: "rgba(6,20,12,.32)" }, parchment: { paper: "#dfe3c8", ink: "#27332a" },
    objectPalette: ["mushrooms", "crystal", "stalagmite", "reeds", "lily_pads", "web", "bones", "rope", "player_start"],
    lighting: { ambient: 0.26, fogColor: "#08191c", fogDensity: 0.1, tint: [0.82, 1, 1.08] }, // dark and cool, so the glowing fungus stands out
    textures3d: { wall: { gen: "fungal", colors: ["#4c5a50", "#212a26"] }, floor: { gen: "rough", colors: ["#4e6a44", "#2f4a30"] }, ceiling: { gen: "spores", colors: ["#262e2a", "#121815"] } },
    generator: { algo: "cellular_caves", params: { fill: 0.42, steps: 4, halls: 0, floors: ["moss", "cave", "mud"], chasm: false, decor: "grotto", names: ["Grotto", "Spore caves", "The mycelium"] } } });
  add("mine", "Mine", "Tunnels, rail tracks, ore and props.", "Underground", "dwarven", {
    defaultTerrain: "cave", firstLevelName: "Upper workings", floorPalette: ["cave", "gravel", "rubble", "dirt", "wood_planks", "water"],
    objectPalette: ["rail_track", "mine_cart", "ore_pile", "lantern", "crate", "barrel", "ladder", "falling_rocks", "player_start"],
    textures3d: { wall: { gen: "cave_rock", colors: ["#70614f", "#3d3329"] }, floor: { gen: "packed_dirt", colors: ["#6a5a48", "#44392d"] }, ceiling: { gen: "beams", colors: ["#4a3a26", "#241a10"] } },
    generator: { algo: "cellular_caves", params: { fill: 0.47, steps: 4, halls: 1, floors: ["cave", "rubble", "gravel"], chasm: true, decor: "mine", names: ["Upper workings", "Lower galleries", "The flooded level"] } } });
  add("sewer", "Sewers", "Brick tunnels, channels and cisterns.", "Underground", "dungeon", {
    defaultTerrain: "brick", firstLevelName: "Sewer level", floorPalette: ["brick", "cobblestone", "stone", "water", "shallows", "mud", "rubble"],
    wallPalette: { wall: "#1f1a18", door: "#6d7178" }, objectPalette: ["cobweb", "bones", "nest", "barrel", "crate", "lantern", "ladder", "poison_gas", "player_start"],
    lighting: { ambient: 0.3, fogColor: "#0a0c08", fogDensity: 0.15 },
    textures3d: { wall: { gen: "brick", colors: ["#6f5446", "#3a2c26"] }, floor: { gen: "cobble", colors: ["#6b635a", "#3f3a35"] }, ceiling: { gen: "brick", colors: ["#54413a", "#2a201c"] } },
    generator: { algo: "bsp_rooms", params: { minRoom: 4, maxRoom: 7, corridor: 1, floor: "brick", hall: "shallows", themes: ["cistern", "junction", "den", "store", "nest", "empty"], names: ["Sewer level", "Undercity", "The deep drains"] } } });
  add("crypt", "Crypt and catacombs", "Tombs, ossuaries and restless dead.", "Underground", "dungeon", {
    defaultTerrain: "stone", firstLevelName: "Crypt", floorPalette: ["stone", "marble", "cobblestone", "dirt", "rubble", "water"],
    objectPalette: ["sarcophagus", "coffin", "urn", "bones", "cobweb", "candles", "statue", "glyph", "player_start"],
    lighting: { ambient: 0.26, fogColor: "#06070a", fogDensity: 0.16 },
    generator: { algo: "bsp_rooms", params: { minRoom: 4, maxRoom: 8, corridor: 1, themes: ["tombs", "ossuary", "crypt", "shrine", "embalming", "tombs", "empty"], names: ["Crypt", "Catacombs", "The sealed vault"] } } });

  // Buildings
  add("castle", "Castle keep", "Great hall, barracks, armory, towers.", "Buildings", "dungeon", {
    kin: ["city"], defaultTerrain: "stone", firstLevelName: "Ground floor", floorPalette: ["stone", "carpet", "wood_planks", "marble", "cobblestone", "straw", "tile"],
    wallPalette: { wall: "#26272d", door: "#8a5c2c" }, objectPalette: ["throne", "banner", "weapon_rack", "armor_stand", "round_table", "bunk_bed", "fireplace", "pillar", "player_start"],
    lighting: { ambient: 0.5, fogColor: "#15161a", fogDensity: 0.08 },
    textures3d: { wall: { gen: "stone_block", colors: ["#8a8c92", "#55575e"] }, floor: { gen: "flagstone", colors: ["#6c6f76", "#44464c"] }, ceiling: { gen: "beams", colors: ["#5b4630", "#2c2116"] } },
    generator: { algo: "bsp_rooms", params: { minRoom: 5, maxRoom: 10, corridor: 1, hall: "stone", themes: ["barracks", "armory", "kitchen", "bedchamber", "chapel", "library", "store", "guard"], endTheme: "great_hall", safe: true, plainDoors: true, names: ["Ground floor", "Upper floor", "Battlements"] } } });
  add("temple", "Temple", "Nave, shrines, cloister and cells.", "Buildings", "dungeon", {
    kin: ["city"], defaultTerrain: "marble", firstLevelName: "Sanctuary", floorPalette: ["marble", "tile", "carpet", "stone", "grass", "water", "wood_planks"],
    wallPalette: { wall: "#35312c", door: "#9a6f34" }, canvas: { outside: "#12110f", empty: "#1f1d1a", grid: "rgba(20,16,10,.3)" },
    objectPalette: ["altar", "pillar", "statue", "basin", "candles", "bench", "lectern", "fountain", "player_start"],
    lighting: { ambient: 0.6, fogColor: "#2a251d", fogDensity: 0.06 },
    textures3d: { wall: { gen: "marble_wall", colors: ["#cfc9bd", "#8e877a"] }, floor: { gen: "flagstone", colors: ["#b9b3a7", "#7f796d"] }, ceiling: { gen: "carved_stone", colors: ["#a59f92", "#6a6458"] } },
    generator: { algo: "bsp_rooms", params: { minRoom: 5, maxRoom: 10, corridor: 1, floor: "marble", hall: "tile", themes: ["shrine", "library", "cloister", "cell", "cell", "reliquary", "chapel"], endTheme: "nave", safe: true, plainDoors: true, names: ["Sanctuary", "Undercroft", "Reliquary vault"] } } });
  add("tavern", "Tavern and inn", "Taproom, kitchen, rooms to let.", "Buildings", "town", {
    defaultTerrain: "wood_planks", firstLevelName: "Ground floor", floorPalette: ["wood_planks", "stone", "carpet", "straw", "tile", "dirt", "cobblestone"],
    objectPalette: ["counter", "keg_rack", "round_table", "stool", "fireplace", "bed", "candles", "barrel", "player_start"],
    lighting: { ambient: 0.6, fogColor: "#1c140c", fogDensity: 0.07 },
    textures3d: { wall: { gen: "timber_frame", colors: ["#c9b99a", "#5a4126"] }, floor: { gen: "planks_h", colors: ["#8a6238", "#5a3c1e"] }, ceiling: { gen: "beams", colors: ["#5b3d20", "#33210f"] } },
    generator: { algo: "bsp_rooms", params: { minRoom: 4, maxRoom: 8, corridor: 1, floor: "wood_planks", hall: "wood_planks", themes: ["kitchen", "bedchamber", "bedchamber", "store", "parlor", "bedchamber"], startTheme: "taproom", endTheme: "parlor", safe: true, plainDoors: true, names: ["Ground floor", "Cellar", "Smugglers' tunnel"] } } });
  add("tower", "Wizard's tower", "Round floors stacked on a spiral stair.", "Buildings", "dungeon", {
    kin: ["elven"], defaultTerrain: "tile", firstLevelName: "Ground floor", floorPalette: ["tile", "wood_planks", "marble", "carpet", "stone", "grass", "dirt"],
    wallPalette: { wall: "#2a2632", door: "#7d5a8c" }, canvas: { outside: "#0e0c14", empty: "#1a1724", grid: "rgba(14,10,24,.32)" }, parchment: { paper: "#e4dccb", ink: "#2d2638" },
    objectPalette: ["spiral_stairs", "bookshelf", "alchemy_table", "ritual_circle", "crystal", "lectern", "candles", "portal", "player_start"],
    lighting: { ambient: 0.55, fogColor: "#1a1626", fogDensity: 0.06 },
    textures3d: { wall: { gen: "stone_block", colors: ["#857f95", "#4a4458"] }, floor: { gen: "flagstone", colors: ["#7b6f63", "#4d443c"] }, ceiling: { gen: "beams", colors: ["#4a3a4a", "#261c28"] }, sky: ["#6f7fc0", "#c9c2e6"] },
    generator: { algo: "tower", params: { radius: 7 } } });
  add("arena", "Arena", "Sand pit, gates, stands and undercroft.", "Buildings", "city", {
    defaultTerrain: "sand", firstLevelName: "Arena floor", floorPalette: ["sand", "stone", "dirt", "cobblestone", "straw", "wood_planks", "brick"],
    objectPalette: ["pillar", "weapon_rack", "cage", "banner", "brazier", "bloodstain", "spike_trap", "training_dummy", "player_start"],
    textures3d: { wall: { gen: "sandstone", colors: ["#c9ab78", "#8a6f48"] }, floor: { gen: "packed_dirt", colors: ["#c9b27e", "#9a8458"] }, ceiling: sky("#86aed8", "#d8e6f2") },
    generator: { algo: "arena", params: {} } });

  // Wilderness
  const forestTex = { wall: { gen: "thicket", colors: ["#33502c", "#4a3320"] }, floor: { gen: "forest_floor", colors: ["#5f8a4a", "#3f6634"] }, ceiling: { gen: "canopy", colors: ["#3f7a45", "#9fd08c"] } };
  add("forest", "Deep forest", "Old trees, clearings, trails and a stream.", "Wilderness", "elven", {
    defaultTerrain: "grass", firstLevelName: "Forest floor", floorPalette: ["grass", "leaves", "moss", "dirt", "mud", "water", "shallows"],
    objectPalette: ["tree", "pine_tree", "bush", "stump", "log", "mushrooms", "campfire", "tent", "player_start"], textures3d: forestTex,
    generator: wild({ base: "grass", patches: [["leaves", 5, 0.56], ["moss", 4, 0.68], ["dirt", 6, 0.74]], rim: 2.5, water: "stream", trail: "dirt",
      sites: ["campsite", "stone_circle", "ruined_house", "cave_mouth", "mushroom_ring", "pond"], nSites: 4,
      flora: [["tree", 0.5], ["pine_tree", 0.18], ["bush", 0.12]], scatter: [["stump", 5], ["log", 4], ["rocks", 5], ["mushrooms", 5], ["flowers", 8]],
      hazards: [["bear_trap", 2], ["brambles", 3], ["web", 1]], spawns: ["Wolves", "Bandits", "Owlbear", "Giant spiders", "Dire boar"], notes: ["Claw marks", "Old snare", "Hollow tree", "Hunter's blind"] }) });
  add("jungle", "Jungle", "Dense growth, a wide river, lost stones.", "Wilderness", "elven", {
    defaultTerrain: "grass", firstLevelName: "Jungle floor", floorPalette: ["grass", "moss", "mud", "leaves", "water", "shallows", "stone"],
    canvas: { outside: "#07140c", empty: "#102016", grid: "rgba(4,18,8,.3)" }, lighting: { ambient: 0.6, fogColor: "#9fc9a4", fogDensity: 0.08 },
    objectPalette: ["palm_tree", "tree", "bush", "reeds", "totem", "boulder", "quicksand", "rope", "player_start"], textures3d: forestTex,
    generator: wild({ base: "grass", patches: [["moss", 4, 0.5], ["mud", 5, 0.66], ["leaves", 5, 0.72]], rim: 3, water: "river", riverWidth: 2, trail: "dirt",
      sites: ["ruin_temple", "stone_circle", "campsite", "pond", "cave_mouth"], nSites: 4,
      flora: [["palm_tree", 0.4], ["tree", 0.35], ["bush", 0.3]], scatter: [["totem", 2], ["boulder", 2], ["flowers", 10], ["log", 3], ["reeds", 8, "shore"]],
      hazards: [["quicksand", 2], ["brambles", 4], ["web", 2]], spawns: ["Panther", "Giant snake", "Hunters", "Great apes", "Carnivorous plant"], notes: ["Carved idol", "Vine bridge", "Strange drums"] }) });
  add("swamp", "Swamp", "Black pools, boardwalks and dead trees.", "Wilderness", "elven", {
    defaultTerrain: "mud", firstLevelName: "Marsh", floorPalette: ["grass", "mud", "swamp", "moss", "water", "shallows", "wood_planks"],
    wallPalette: { wall: "#2b3324", door: "#7a6a45" }, canvas: { outside: "#0b100b", empty: "#161d15", grid: "rgba(8,14,6,.32)" }, parchment: { paper: "#dcdcc0", ink: "#2c3226" },
    objectPalette: ["dead_tree", "reeds", "lily_pads", "log", "mushrooms", "quicksand", "poison_gas", "rowboat", "player_start"],
    lighting: { ambient: 0.5, fogColor: "#7d8f72", fogDensity: 0.11 },
    textures3d: { wall: { gen: "thicket", colors: ["#3a4a30", "#3a2e22"] }, floor: { gen: "packed_dirt", colors: ["#5a5a40", "#3a3a2a"] }, ceiling: sky("#8a9a86", "#c2ccb8") },
    generator: wild({ base: "grass", patches: [["mud", 4, 0.48], ["swamp", 5, 0.6], ["moss", 4, 0.72]], rim: 2, water: "pools", nPools: 7, trail: "wood_planks",
      sites: ["cottage", "stone_circle", "campsite", "dock", "mushroom_ring"], nSites: 3,
      flora: [["dead_tree", 0.22], ["tree", 0.12], ["bush", 0.15]], scatter: [["reeds", 16, "shore"], ["lily_pads", 10, "water"], ["log", 5], ["stump", 4], ["mushrooms", 6], ["bones", 3]],
      hazards: [["quicksand", 3], ["poison_gas", 2], ["web", 1]], spawns: ["Lizardfolk", "Giant toads", "Will-o'-wisp", "Marsh hag", "Crocodile"], notes: ["Sunken cart", "Bubbling mud", "Hanging charms"] }) });
  add("desert", "Desert", "Dunes, mesas, an oasis and buried ruins.", "Wilderness", "elven", {
    defaultTerrain: "sand", firstLevelName: "Desert", floorPalette: ["sand", "gravel", "dirt", "stone", "rubble", "shallows", "water"],
    wallPalette: { wall: "#5a4326", door: "#9a7440" }, canvas: { outside: "#1a140c", empty: "#2a2014", grid: "rgba(40,26,8,.26)" }, parchment: { paper: "#efe2bd", ink: "#4a361c" },
    objectPalette: ["cactus", "palm_tree", "boulder", "bones", "obelisk", "tent", "quicksand", "well", "player_start"],
    lighting: { ambient: 0.95, fogColor: "#e6d3a4", fogDensity: 0.04 },
    textures3d: { wall: { gen: "sandstone", colors: ["#cfa970", "#8f6c40"] }, floor: { gen: "packed_dirt", colors: ["#d6c08a", "#a8905c"] }, ceiling: sky("#7fb2e0", "#eadfc0") },
    generator: wild({ base: "sand", patches: [["gravel", 6, 0.66], ["dirt", 5, 0.76]], voids: 0.14, rim: 2, water: null, trail: "gravel",
      sites: ["oasis", "ruin_temple", "campsite", "stone_circle", "well_square"], nSites: 4,
      flora: [["cactus", 0.05], ["rocks", 0.04]], scatter: [["boulder", 3], ["bones", 5], ["dead_tree", 3], ["obelisk", 2]],
      hazards: [["quicksand", 3], ["pit", 1]], spawns: ["Gnolls", "Giant scorpion", "Mummy", "Nomads", "Dust mephits"], notes: ["Half-buried statue", "Mirage", "Dry well", "Caravan tracks"] }) });
  add("tundra", "Frozen tundra", "Snowfields, a frozen lake, bitter wind.", "Wilderness", "elven", {
    defaultTerrain: "snow", firstLevelName: "Tundra", floorPalette: ["snow", "ice", "gravel", "cave", "water", "shallows", "dirt"],
    wallPalette: { wall: "#34505f", door: "#8a6a45" }, canvas: { outside: "#0c141a", empty: "#182630", grid: "rgba(20,40,60,.22)" }, parchment: { paper: "#e8ecea", ink: "#2a343c" },
    objectPalette: ["pine_tree", "ice_block", "boulder", "thin_ice", "tent", "campfire", "bones", "log", "player_start"],
    lighting: { ambient: 0.9, fogColor: "#dfe9f0", fogDensity: 0.07 },
    textures3d: { wall: { gen: "ice_wall", colors: ["#cfe4ee", "#86aec4"] }, floor: { gen: "rough", colors: ["#e4ecf2", "#b9c9d4"] }, ceiling: sky("#a9c4da", "#eef3f6") },
    generator: wild({ base: "snow", patches: [["ice", 5, 0.68], ["gravel", 5, 0.76]], voids: 0.08, rim: 2, water: "pools", nPools: 2, poolTerrain: ["ice", "snow"], poolSize: 4, trail: "gravel",
      sites: ["campsite", "cave_mouth", "stone_circle", "cottage", "frozen_pond"], nSites: 4,
      flora: [["pine_tree", 0.25], ["dead_tree", 0.04], ["rocks", 0.04]], scatter: [["ice_block", 6], ["boulder", 3], ["log", 2], ["bones", 3]],
      hazards: [["thin_ice", 4, "ice"], ["chasm", 2], ["bear_trap", 1]], spawns: ["Winter wolves", "Yeti", "Ice trolls", "Frost giant scouts", "Mammoth"], notes: ["Frozen traveller", "Wind-carved arch", "Snow cairn"] }) });
  add("mountain", "Mountain pass", "Cliffs, a torrent, a narrow trail.", "Wilderness", "elven", {
    defaultTerrain: "gravel", firstLevelName: "The pass", floorPalette: ["gravel", "stone", "snow", "grass", "dirt", "water", "shallows"],
    wallPalette: { wall: "#3b3a38", door: "#8a6a45" }, canvas: { outside: "#0f1012", empty: "#1c1d20", grid: "rgba(10,10,14,.3)" }, parchment: { paper: "#e2ddcf", ink: "#33302b" },
    objectPalette: ["boulder", "pine_tree", "rocks", "cliff_edge", "falling_rocks", "chasm", "campfire", "rope", "player_start"],
    lighting: { ambient: 0.8, fogColor: "#c5ccd4", fogDensity: 0.06 },
    textures3d: { wall: { gen: "cliff", colors: ["#8a8782", "#55524d"] }, floor: { gen: "rough", colors: ["#8d877e", "#5f5a53"] }, ceiling: sky("#8fb0d0", "#dfe7ee") },
    generator: wild({ base: "gravel", patches: [["stone", 5, 0.6], ["snow", 5, 0.7], ["grass", 6, 0.74]], voids: 0.3, rim: 2.5, water: "river", riverWidth: 1, trail: "dirt", road: "dirt", roadWidth: 2,
      sites: ["cave_mouth", "campsite", "watchtower", "stone_circle", "mine_entrance"], nSites: 3,
      flora: [["pine_tree", 0.12], ["rocks", 0.07], ["bush", 0.04]], scatter: [["boulder", 6], ["dead_tree", 3], ["nest", 1]],
      hazards: [["falling_rocks", 4], ["chasm", 2]], spawns: ["Griffon", "Orc raiders", "Stone giant", "Harpies", "Wyvern"], notes: ["Rockslide", "Toll marker", "Eagle's nest"] }) });
  add("volcanic", "Volcanic waste", "Black rock, ash, vents and lava.", "Wilderness", "dwarven", {
    kin: ["elven"], defaultTerrain: "basalt", firstLevelName: "The caldera", floorPalette: ["basalt", "ash", "rubble", "cave", "gravel", "stone"],
    wallPalette: { wall: "#1a1516", door: "#6d7178" }, canvas: { outside: "#100909", empty: "#1c1112", grid: "rgba(0,0,0,.3)" }, parchment: { paper: "#e0d4c2", ink: "#3a2420" },
    objectPalette: ["lava", "fire", "geyser", "boulder", "rocks", "stalagmite", "bones", "crystal", "player_start"],
    lighting: { ambient: 0.5, fogColor: "#3a1a12", fogDensity: 0.09 },
    textures3d: { wall: { gen: "cliff", colors: ["#4a4046", "#221c1f"] }, floor: { gen: "rough", colors: ["#4d4a50", "#2c2a2e"] }, ceiling: sky("#6a3a2a", "#d08a50") },
    generator: wild({ base: "basalt", patches: [["ash", 5, 0.54], ["rubble", 4, 0.72]], voids: 0.18, rim: 2.5, water: "lava", nPools: 5, trail: "ash",
      sites: ["lava_vent", "ruin_temple", "stone_circle", "cave_mouth", "campsite"], nSites: 3,
      flora: [["dead_tree", 0.03], ["rocks", 0.07], ["stalagmite", 0.03]], scatter: [["boulder", 5], ["bones", 4], ["crystal", 3]],
      hazards: [["fire", 4], ["geyser", 3], ["falling_rocks", 2], ["chasm", 2]], spawns: ["Fire elemental", "Salamanders", "Magma mephits", "Azer smiths", "Hell hounds"], notes: ["Obsidian shards", "Sulphur vent", "Melted armor"] }) });
  add("farmland", "Farmland", "Fields, a barn, hedgerows and a lane.", "Wilderness", "town", {
    kin: ["elven"], defaultTerrain: "grass", firstLevelName: "The farm", floorPalette: ["grass", "farmland", "dirt", "straw", "wood_planks", "mud", "water"],
    objectPalette: ["hay_bale", "scarecrow", "fence", "cart", "trough", "sacks", "hedge", "well", "player_start"],
    textures3d: { wall: { gen: "timber_frame", colors: ["#c9b99a", "#5a4126"] }, floor: { gen: "forest_floor", colors: ["#6f9a52", "#4a7038"] }, ceiling: sky("#8db4d8", "#cfe0ee") },
    generator: wild({ base: "grass", patches: [["dirt", 6, 0.74]], rim: 0, water: "stream", road: "dirt", roadWidth: 2, trail: "dirt",
      sites: ["farm_field", "barn", "cottage", "farm_field", "stable", "garden", "pond"], nSites: 6,
      flora: [["tree", 0.06], ["bush", 0.05]], scatter: [["hay_bale", 6], ["fence", 6], ["cart", 1], ["trough", 1], ["flowers", 8], ["sacks", 2], ["signpost", 1, "road"]],
      hazards: [], spawns: ["Farmhands", "Wolves", "Goblin raiders", "Ankheg", "Scarecrow that moves"], notes: ["Trampled crops", "Missing livestock", "Fresh burrow"] }) });
  add("graveyard", "Graveyard", "Headstones, a chapel, mist and dead trees.", "Wilderness", "town", {
    kin: ["elven", "dungeon"], defaultTerrain: "grass", firstLevelName: "Graveyard", floorPalette: ["grass", "gravel", "dirt", "leaves", "stone", "marble", "mud"],
    wallPalette: { wall: "#26282a", door: "#6d7178" }, canvas: { outside: "#0b0d0d", empty: "#151919", grid: "rgba(6,10,10,.34)" }, parchment: { paper: "#dcdccc", ink: "#2a2c2a" },
    objectPalette: ["gravestone", "statue", "dead_tree", "coffin", "sarcophagus", "candles", "fence", "bones", "player_start"],
    lighting: { ambient: 0.42, fogColor: "#59635f", fogDensity: 0.13 },
    textures3d: { wall: { gen: "stone_block", colors: ["#7c7f80", "#484b4c"] }, floor: { gen: "forest_floor", colors: ["#4f6a48", "#34482f"] }, ceiling: sky("#3a4654", "#8c98a0") },
    generator: wild({ base: "grass", patches: [["dirt", 5, 0.66], ["leaves", 5, 0.75]], rim: 1.5, water: null, trail: "gravel",
      sites: ["graveyard_plot", "chapel", "mausoleum", "graveyard_plot", "ruined_house", "stone_circle"], nSites: 5,
      flora: [["dead_tree", 0.1], ["tree", 0.05], ["bush", 0.05]], scatter: [["gravestone", 20], ["statue", 3], ["bones", 4], ["candles", 4], ["obelisk", 2], ["fence", 6], ["flowers", 5]],
      hazards: [["pit", 3], ["brambles", 2]], spawns: ["Zombies", "Ghouls", "Grave robbers", "Ghost", "Skeletons"], notes: ["Fresh grave", "Open coffin", "Weeping statue"] }) });
  add("road", "King's road", "A forest road made for an ambush.", "Wilderness", "elven", {
    defaultTerrain: "grass", firstLevelName: "The road", floorPalette: ["grass", "dirt", "cobblestone", "leaves", "mud", "gravel", "water"],
    objectPalette: ["tree", "bush", "log", "cart", "signpost", "stump", "campfire", "bear_trap", "player_start"], textures3d: forestTex,
    generator: wild({ base: "grass", patches: [["leaves", 5, 0.6], ["dirt", 6, 0.74]], rim: 2, water: null, road: "dirt", roadWidth: 3, ambush: true, trail: "dirt",
      sites: ["campsite", "ruined_house", "well_square", "watchtower"], nSites: 2,
      flora: [["tree", 0.38], ["bush", 0.16], ["pine_tree", 0.08]], scatter: [["log", 4], ["stump", 4], ["rocks", 5], ["signpost", 2, "road"]],
      hazards: [["bear_trap", 2], ["pit", 1]], spawns: ["Bandits", "Highwaymen", "Goblins", "Road patrol", "Bandit captain"], notes: ["Wheel ruts", "Cut ropes", "Milestone"] }) });
  add("river", "River crossing", "A wide river, one bridge and a ford.", "Wilderness", "elven", {
    defaultTerrain: "grass", firstLevelName: "The crossing", floorPalette: ["grass", "dirt", "water", "shallows", "sand", "wood_planks", "gravel"],
    objectPalette: ["bridge", "reeds", "lily_pads", "rowboat", "rocks", "tree", "fishing_net", "deep_water", "player_start"], textures3d: forestTex,
    generator: wild({ base: "grass", patches: [["dirt", 6, 0.72], ["sand", 5, 0.78]], rim: 1.5, water: "river", riverWidth: 4, road: "dirt", roadWidth: 2, trail: "dirt",
      sites: ["campsite", "watchtower", "cottage", "dock"], nSites: 3,
      flora: [["tree", 0.25], ["bush", 0.15]], scatter: [["rocks", 6], ["reeds", 12, "shore"], ["lily_pads", 6, "water"], ["log", 3], ["rowboat", 1, "shore"], ["deep_water", 3, "water"]],
      hazards: [["bear_trap", 1]], spawns: ["Troll under the bridge", "Toll collectors", "Lizardfolk", "River spirit", "Giant frogs"], notes: ["Frayed rope", "Flood mark", "Ferry bell"] }) });
  add("ruins", "Ancient ruins", "Broken temples swallowed by green.", "Wilderness", "elven", {
    kin: ["dungeon"], defaultTerrain: "grass", firstLevelName: "The ruins", floorPalette: ["grass", "stone", "rubble", "moss", "marble", "dirt", "water"],
    objectPalette: ["pillar", "statue", "obelisk", "boulder", "altar", "tree", "collapsing_floor", "glyph", "player_start"],
    textures3d: { wall: { gen: "overgrown_stone", colors: ["#7c8a72", "#3f5a3a"] }, floor: { gen: "forest_floor", colors: ["#5f8a4a", "#3f6634"] }, ceiling: sky("#8db4d8", "#d5e4ee") },
    generator: wild({ base: "grass", patches: [["stone", 4, 0.56], ["rubble", 4, 0.68], ["moss", 4, 0.74]], rim: 2, water: null, trail: "stone",
      sites: ["ruin_temple", "ruined_house", "stone_circle", "fountain_plaza", "ruin_temple", "well_square"], nSites: 5,
      flora: [["tree", 0.15], ["bush", 0.15], ["dead_tree", 0.03]], scatter: [["pillar", 10], ["statue", 4], ["boulder", 3], ["obelisk", 3], ["flowers", 6]],
      hazards: [["collapsing_floor", 3], ["pit", 2], ["glyph", 2], ["web", 2]], spawns: ["Cultists", "Gargoyles", "Giant spiders", "Wraith", "Rival delvers"], notes: ["Worn inscription", "Toppled idol", "Hidden stair"] }) });
  add("warcamp", "War camp", "Tents, palisade, drill yard and command.", "Wilderness", "town", {
    defaultTerrain: "dirt", firstLevelName: "The camp", floorPalette: ["dirt", "grass", "mud", "straw", "wood_planks", "gravel", "stone"],
    objectPalette: ["tent", "palisade", "weapon_rack", "banner", "campfire", "training_dummy", "archery_target", "cart", "player_start"],
    textures3d: { wall: { gen: "planks_v", colors: ["#7a5c38", "#46311a"] }, floor: { gen: "packed_dirt", colors: ["#7c6142", "#5d4830"] }, ceiling: sky("#8db4d8", "#cfe0ee") },
    generator: wild({ base: "dirt", patches: [["grass", 6, 0.5], ["mud", 4, 0.72]], rim: 0, water: null, trail: "dirt", stockade: true,
      sites: ["war_tent", "campsite", "stable", "drill_yard", "campsite", "watchtower", "smithy"], nSites: 6,
      flora: [], scatter: [["tent", 5], ["weapon_rack", 4], ["barrel", 4], ["crate", 4], ["campfire", 2], ["banner", 6], ["cart", 2], ["hitching_post", 2], ["sacks", 3]],
      hazards: [], spawns: ["Sentries", "Soldiers at rest", "The captain", "War dogs", "Quartermaster"], notes: ["Battle plans", "Supply wagons", "Prisoner pen"] }) });

  // Sea and shore
  add("coast", "Coast", "Beach, surf, a pier and fishing huts.", "Sea and shore", "elven", {
    kin: ["ship"], defaultTerrain: "sand", firstLevelName: "The shore", floorPalette: ["sand", "grass", "shallows", "water", "wood_planks", "gravel", "dirt"],
    wallPalette: { wall: "#3a3328", door: "#8a6a45" }, canvas: { outside: "#0c1a24", empty: "#16303f", grid: "rgba(20,12,4,.26)" }, parchment: { paper: "#e9e3c8", ink: "#2f3a40" },
    objectPalette: ["rowboat", "fishing_net", "anchor", "palm_tree", "rocks", "crate", "barrel", "reeds", "player_start"],
    lighting: { ambient: 0.9, fogColor: "#bcd6e4", fogDensity: 0.04 },
    textures3d: { wall: { gen: "cliff", colors: ["#a39a84", "#6a6252"] }, floor: { gen: "packed_dirt", colors: ["#d6c08a", "#a8905c"] }, ceiling: sky("#7fb6e0", "#dceaf2") },
    generator: wild({ base: "grass", patches: [["sand", 6, 0.68]], rim: 0, water: "shore", trail: "dirt",
      sites: ["dock", "campsite", "cottage", "cave_mouth", "market_row"], nSites: 4,
      flora: [["palm_tree", 0.1], ["tree", 0.14], ["bush", 0.1]], scatter: [["rowboat", 2, "sand"], ["fishing_net", 3, "sand"], ["rocks", 8, "shore"], ["crate", 2], ["barrel", 2], ["anchor", 1, "sand"], ["log", 4, "sand"], ["boulder", 2]],
      hazards: [["quicksand", 1, "sand"], ["deep_water", 2, "water"]], spawns: ["Smugglers", "Giant crabs", "Sea raiders", "Pirates", "Merfolk envoy"], notes: ["Wreckage", "Tide pool", "Signal fire"] }) });
  add("island", "Lonely island", "Sand, palms, a wreck and buried gold.", "Sea and shore", "elven", {
    kin: ["ship"], defaultTerrain: "sand", firstLevelName: "The island", floorPalette: ["sand", "grass", "shallows", "water", "wood_planks", "gravel", "dirt"],
    wallPalette: { wall: "#3a3328", door: "#8a6a45" }, canvas: { outside: "#0c1a24", empty: "#16303f", grid: "rgba(20,12,4,.26)" }, parchment: { paper: "#e9e3c8", ink: "#2f3a40" },
    objectPalette: ["palm_tree", "rowboat", "treasure_pile", "boulder", "bones", "campfire", "crate", "anchor", "player_start"],
    lighting: { ambient: 0.95, fogColor: "#bcd6e4", fogDensity: 0.03 },
    textures3d: { wall: { gen: "cliff", colors: ["#a39a84", "#6a6252"] }, floor: { gen: "packed_dirt", colors: ["#d6c08a", "#a8905c"] }, ceiling: sky("#7fb6e0", "#dceaf2") },
    generator: wild({ base: "grass", patches: [["sand", 5, 0.62]], rim: 0, water: "island", trail: "sand",
      sites: ["campsite", "ruin_temple", "stone_circle", "dock", "cave_mouth"], nSites: 3,
      flora: [["palm_tree", 0.3], ["bush", 0.14]], scatter: [["boulder", 3], ["rocks", 6, "shore"], ["bones", 2], ["rowboat", 1, "sand"], ["crate", 2, "sand"], ["log", 3, "sand"], ["treasure_pile", 1], ["anchor", 1, "sand"]],
      hazards: [["quicksand", 1, "sand"], ["deep_water", 2, "water"]], spawns: ["Castaways", "Giant crabs", "Pirates", "Harpies", "Something in the surf"], notes: ["X marks the spot", "Message in a bottle", "Ship's figurehead"] }) });
  // #96 appends its add(...) calls here, after island.
  add("lair", "Dragon's lair", "Follow a trail of gold and scorched bone down into the dragon's hollow, deep underground.", "Underground", "dungeon", {
    kin: ["cavern", "volcanic"], defaultTerrain: "cave", firstLevelName: "Hoard cavern", floorPalette: ["cave", "basalt", "ash", "rubble", "gravel"],
    canvas: { outside: "#1d1212", empty: "#2f2020", grid: "rgba(32,14,9,.28)" }, parchment: { paper: "#ead9b9", ink: "#492f2b" },
    wallPalette: { wall: "#352723", door: "#775039" }, objectPalette: ["dragon_eggs", "great_skull", "treasure_pile", "bones", "lava", "fire", "rocks", "stalagmite", "torch", "chest", "player_start"],
    lighting: { ambient: 0.22, fogColor: "#140806", fogDensity: 0.09, tint: [1.1, 0.94, 0.86] },
    textures3d: { wall: { gen: "cave_rock", colors: ["#80645a", "#392927"] }, floor: { gen: "rough", colors: ["#64534c", "#372a29"] }, ceiling: { gen: "stalactites", colors: ["#56413a", "#271b1a"] } },
    generator: { algo: "cellular_caves", params: { fill: 0.42, steps: 4, halls: 0, floors: ["cave", "basalt", "ash"], chasm: true, decor: "lair", names: ["Hoard cavern", "Lower warrens", "Deep vents"] } } });
  add("manor", "Haunted manor", "A gilt portrait watches over a stair nobody climbs.", "Buildings", "town", {
    kin: ["crypt", "castle"], defaultTerrain: "wood_planks", firstLevelName: "Ground floor", floorPalette: ["wood_planks", "carpet", "marble", "tile", "stone"],
    wallPalette: { wall: "#493e48", door: "#78513d" }, objectPalette: ["portrait", "candelabra", "tall_clock", "dust_sheet", "harpsichord", "grand_stair", "cobweb", "chandelier", "wardrobe", "bookshelf", "bed", "fireplace", "coffin", "player_start"],
    lighting: { ambient: 0.3, fogColor: "#0c0c12", fogDensity: 0.07, tint: [0.9, 0.94, 1.08] },
    textures3d: { wall: { gen: "wallpaper", colors: ["#87737d", "#675762"] }, floor: { gen: "planks_h", colors: ["#967457", "#523e33"] }, ceiling: { gen: "planks_h", colors: ["#665347", "#423932"] } },
    generator: { algo: "bsp_rooms", params: { minRoom: 4, maxRoom: 9, corridor: 1, floor: "wood_planks", hall: "carpet", startTheme: "foyer", endTheme: "gallery",
      themes: ["gallery", "parlor", "dust_room", "dust_room", "bedchamber", "library", "kitchen", "nursery", "chapel"], safe: true, plainDoors: true, names: ["Ground floor", "Upper floor", "Attic"],
      startMinSide: 5, upperStartTheme: "landing", stairsNear: "start", setPieces: ["grand_stair"], clearLandings: { keep: ["grand_stair"] } } } });
  add("cove", "Pirate cove", "Follow the tide under the cliff to a smugglers' landing.", "Sea and shore", "ship", {
    kin: ["coast", "cavern"], defaultTerrain: "sand", firstLevelName: "Sea cave", floorPalette: ["sand", "cave", "shallows", "water", "wood_planks", "gravel"],
    wallPalette: { wall: "#394754", door: "#73533b" }, objectPalette: ["contraband", "figurehead", "rowboat", "beached_hull", "crate", "barrel", "keg_rack", "cannon", "anchor", "fishing_net", "rope", "lantern", "player_start"],
    lighting: { ambient: 0.35, fogColor: "#0d1a22", fogDensity: 0.06 },
    textures3d: { wall: { gen: "cliff", colors: ["#81888b", "#505960"] }, floor: { gen: "rough", colors: ["#b5a081", "#746752"] }, ceiling: { gen: "rough", colors: ["#626667", "#42494c"] } },
    generator: { algo: "cellular_caves", params: { fill: 0.44, steps: 4, halls: 0, floors: ["sand", "cave", "gravel"], chasm: false, decor: "cove", names: ["Sea cave", "Smugglers' tunnels", "The holdfast"], setPieces: ["beached_hull"], clearLandings: { keep: ["beached_hull"] } } } });
  add("sky_island", "Sky island", "Wind-bent trees and floating stones linked by plank trails high above the clouds.", "Wilderness", "elven", {
    kin: ["mountain"], defaultTerrain: "grass", firstLevelName: "High meadow", floorPalette: ["grass", "stone", "dirt", "moss", "rubble"],
    canvas: { outside: "#485f78", empty: "#afcbd9", grid: "rgba(23,40,55,.24)" }, wallPalette: { wall: "#676d75", door: "#836446" },
    objectPalette: ["wind_bent_tree", "floating_rock", "mooring_post", "boulder", "bush", "shrine", "obelisk", "campfire", "player_start"],
    lighting: { ambient: 0.95, fogColor: "#d8e6f2", fogDensity: 0.02 },
    textures3d: { wall: { gen: "cliff", colors: ["#9d9c99", "#686e7a"] }, floor: { gen: "rough", colors: ["#799662", "#536a46"] }, ceiling: sky("#82b7dd", "#e1edf6") },
    generator: wild({ base: "grass", patches: [["stone", 5, 0.62], ["moss", 4, 0.65], ["dirt", 5, 0.74]], rim: 4, voids: 0.12, water: "pools", nPools: 1, poolSize: 2, trail: "dirt", innerStart: true, voidTrail: "wood_planks",
      sites: ["sky_shrine", "stone_circle", "sky_mooring"], nSites: 2, flora: [["wind_bent_tree", 0.06], ["bush", 0.04], ["boulder", 0.025]], scatter: [["floating_rock", 4], ["mooring_post", 2]],
      spawns: ["Griffons", "Air elemental", "Cloud giant scouts"], notes: ["Clouds part below", "The wind shifts"], caveDecor: "sky_cave" }) });
  add("giants_hall", "Giant's hall", "Trunk-legged feast tables and a bed heaped with hides fill halls of huge stone slabs.", "Buildings", "dwarven", {
    kin: ["castle"], defaultTerrain: "stone", firstLevelName: "Great hall", floorPalette: ["stone", "wood_planks", "straw", "carpet", "rubble"],
    objectPalette: ["giant_tankard", "giant_chair", "barrel", "giant_table", "giant_bed", "giant_hearth", "bones", "chest", "weapon_rack", "brazier", "player_start"],
    lighting: { ambient: 0.4, fogColor: "#1a120a", fogDensity: 0.04, tint: [1.06, 0.97, 0.89] },
    textures3d: { wall: { gen: "giant_block", colors: ["#897968", "#64594e"] }, floor: { gen: "flagstone", colors: ["#898071", "#61584f"] }, ceiling: { gen: "beams", colors: ["#745640", "#4a3526"] } },
    generator: { algo: "bsp_rooms", params: { minRoom: 6, maxRoom: 14, corridor: 1, floor: "stone", hall: "stone", startTheme: "giant_feast", upperStartTheme: "giant_hearth", startMinSide: 8, distinctEnd: true, endTheme: "giant_sleep",
      themes: ["giant_hearth", "store", "armory", "giant_feast"], plainDoors: true, names: ["Great hall", "Upper hall", "Undercroft"], setPieces: ["giant_table", "giant_bed", "giant_chair"], clearLandings: { keep: ["giant_table"] } } } });
  add("fey_glade", "Fey glade", "Glowing flowers carpet a twilight glade around pools, a toadstool ring and a briar throne.", "Wilderness", "elven", {
    kin: ["forest"], defaultTerrain: "moss", firstLevelName: "Moonlit glade", floorPalette: ["moss", "grass", "leaves", "shallows", "water"],
    objectPalette: ["moonbloom", "wisp_light", "mushrooms", "living_arch", "briar_throne", "obelisk", "flowers", "lily_pads", "tree", "stump", "player_start"],
    lighting: { ambient: 0.55, fogColor: "#1b2a3a", fogDensity: 0.03, tint: [1.02, 0.92, 1.08] },
    textures3d: { wall: { gen: "thicket", colors: ["#606e61", "#404d40"] }, floor: { gen: "forest_floor", colors: ["#76825d", "#53644b"] }, ceiling: { gen: "canopy", colors: ["#606d66", "#39464c"] }, sky: ["#41415e", "#9994aa"] },
    generator: wild({ base: "moss", patches: [["grass", 7, 0.64], ["leaves", 6, 0.7]], rim: 2.5, water: "pools", nPools: 3, poolTerrain: ["water", "shallows"], trail: "moss", innerStart: true,
      sites: ["fey_glade_court", "fey_glade_ring", "mushroom_ring", "stone_circle"], nSites: 3, flora: [["moonbloom", 0.12], ["flowers", 0.009], ["mushrooms", 0.005], ["tree", 0.035]],
      setPieces: ["briar_throne", "living_arch", "toadstool_ring"], scatter: [["toadstool_ring", 0.25], ["briar_throne", 0.25], ["wisp_light", 2], ["obelisk", 1]], spawns: ["Pixies", "Sprites", "Dryad", "Satyr revellers"], notes: ["A ring of footprints", "Music beyond the trees"], caveDecor: "sky_cave", clearLandings: { keep: [] } }) });
  add("prison", "Prison", "Straw-lined cells have barred doors. A one-door cell locks unless stairs, a ladder or a hatch stand in it.", "Buildings", "castle", {
    kin: ["dungeon"], defaultTerrain: "stone", firstLevelName: "Cell block", floorPalette: ["stone", "straw", "dirt", "cobblestone", "mud"],
    objectPalette: ["plank_cot", "bucket", "key_rack", "stocks", "shackles", "bedroll", "cage", "table", "chair", "torch", "weapon_rack", "lever", "player_start"],
    lighting: { ambient: 0.25, fogColor: "#0a0a0a", fogDensity: 0.08 },
    textures3d: { wall: { gen: "stone_block", colors: ["#737778", "#4e5150"] }, floor: { gen: "flagstone", colors: ["#818380", "#525651"] }, ceiling: { gen: "flagstone", colors: ["#595b58", "#373a37"] } },
    generator: { algo: "bsp_rooms", params: { minRoom: 3, maxRoom: 7, corridor: 1, floor: "stone", hall: "stone", startMinSide: 5, startTheme: "interrogation", upperStartTheme: "guard", endTheme: "jail_cell",
      themes: ["jail_cell", "jail_cell", "jail_cell", "jail_cell", "guard", "exercise_yard", "store", "guard"], safe: true, names: ["Cell block", "Lower cells", "The oubliette"], clearLandings: { keep: [], revealSecrets: true, unlockLandingCells: true } } } });
  add("lighthouse", "Lighthouse and sea cliffs", "A whitewashed tower overlooks lobster pots and a bell on the rocky shore.", "Sea and shore", "town", {
    kin: ["tower", "coast"], defaultTerrain: "grass", firstLevelName: "Store room", floorPalette: ["grass", "stone", "sand", "cobblestone", "shallows", "water"],
    parchment: { paper: "#e9e3c8", ink: "#2f3a40" }, wallPalette: { wall: "#878c86", door: "#80634a" },
    objectPalette: ["great_lamp", "signal_bell", "lobster_pots", "telescope", "spiral_stairs", "barrel", "crate", "sacks", "chest", "anchor", "rowboat", "fishing_net", "rope", "lantern", "bed", "desk", "player_start"],
    lighting: { ambient: 0.8, fogColor: "#aab8c4", fogDensity: 0.03 },
    textures3d: { wall: { gen: "stone_block", colors: ["#d8d7c9", "#aeb4ac"] }, floor: { gen: "flagstone", colors: ["#919797", "#666f71"] }, ceiling: { gen: "planks_h", colors: ["#917554", "#675442"] }, sky: ["#88a9c0", "#e4e5d7"] },
    generator: { algo: "tower", params: { radius: 5, openPlan: true, names: ["Store room", "Keeper's quarters", "Oil store", "Watch room"], topName: "Lamp room",
      floors: ["stone", "wood_planks", "stone", "wood_planks", "stone"], dress: "beacon", yard: "shore", sea: true, portal: false,
      setPieces: ["great_lamp", "telescope", "signal_bell", "lobster_pots", "bed", "desk", "chair", "rowboat", "fishing_net"], clearLandings: { keep: ["great_lamp"] } } } });
  add("sunken", "Sunken ruins", "Marble rims edge the shallows. Coral and kelp grow beside fallen columns in teal mist.", "Sea and shore", "temple", {
    kin: ["ruins"], defaultTerrain: "shallows", firstLevelName: "Flooded halls", floorPalette: ["shallows", "marble", "sand", "water", "moss", "rubble"],
    parchment: { paper: "#dce5d8", ink: "#294444" }, wallPalette: { wall: "#4e716b", door: "#765d48" },
    objectPalette: ["coral", "kelp", "giant_clam", "fallen_column", "statue", "pillar", "deep_water", "lily_pads", "reeds", "chest", "urn", "player_start"],
    lighting: { ambient: 0.35, fogColor: "#0f3a3e", fogDensity: 0.12, tint: [0.87, 1.05, 1.04] },
    textures3d: { wall: { gen: "overgrown_stone", colors: ["#788b80", "#4b655b"] }, floor: { gen: "flagstone", colors: ["#b2b6a6", "#7c9087"] }, ceiling: { gen: "rough", colors: ["#658f83", "#345e59"] } },
    generator: { algo: "bsp_rooms", params: { minRoom: 4, maxRoom: 9, corridor: 1, floor: "marble", hall: "shallows", startMinSide: 5, distinctEnd: true,
      startTheme: "flooded_hall", upperStartTheme: "cistern", endTheme: "drowned_shrine", themes: ["flooded_hall", "drowned_shrine", "cistern", "tombs", "flooded_hall", "pool"],
      stairsNear: "start", reserveStairs: true, openRoutes: true, firstFloorPieces: ["fallen_column", "giant_clam", "kelp", "coral"],
      setPieces: ["giant_clam", "statue", "fallen_column", "coral", "kelp"], clearLandings: { keep: ["giant_clam", "statue", "fallen_column"], revealSecrets: true },
      names: ["Flooded halls", "Drowned vaults", "The deep cistern"] } } });
}
const SETTING_BY_ID = Object.fromEntries(SETTINGS.map((s) => [s.settingId, s]));
const getSetting = (id: string): Setting => SETTING_BY_ID[id] || SETTINGS[0];

/* ---- Object catalog ---------------------------------------------------
   CatalogEntry: { typeId, category, name, footprint:[w,h], blocksMovement,
     blocksSight, icon2d, sprite3d:{kind,gen,height}, settings[],
     placement?:"edge", edge?:{type,variant,state}, connector?:true,
     dmOnly?:true, creature?:{shape,size,skin,garb,feat} }
   dmOnly marks a concealed trap or a DM marker that a player copy leaves out
   (see playerView). It is catalog vocabulary only and is never saved.
   creature is a token's recipe: a body shape (Render2D.kit.FIGS) in one size,
   two colours and one feature. A token's side (foe, ally or neutral) is
   props.side on the object, written only when it is not "foe".
   icon2d is a key into Render2D icons. sprite3d is consumed by M3.
   settings: ["*"] means every setting.                                   */
const ALL: string[] = ["*"];
const INDOOR: string[] = ["dungeon", "town", "village", "city", "dwarven", "elven"];
const SETTLED: string[] = ["town", "village", "city"];
const bb = (height: number): SpriteSpec => ({ kind: "billboard", height });
const flat = (): SpriteSpec => ({ kind: "floor", height: 0 });
function entry(typeId: string, category: string, name: string, w: number, h: number, blocksMovement: boolean, blocksSight: boolean, sprite: SpriteSpec, settings?: string[], extra?: Partial<CatalogEntry>): CatalogEntry {
  return Object.assign({
    typeId, category, name, footprint: [w, h], blocksMovement, blocksSight,
    icon2d: typeId, sprite3d: Object.assign({ gen: typeId }, sprite), settings: settings || ALL,
  }, extra || {});
}
/** Creature size letter: squares a side, and height in walls (the wall is 1). */
const SIZES: Record<CreatureSize, [number, number]> = { T: [1, 0.2], S: [1, 0.45], M: [1, 0.75], L: [2, 1], H: [3, 1.3], G: [4, 1.6] };
/** How tall each body shape stands for its size: a wolf is lower than a man of the same size. */
const SHAPE_H: Record<string, number> = { humanoid: 1, beast: 0.6, snake: 0.7, flyer: 0.8, blob: 0.5, dragon: 0.7 };
/** How wide each shape's drawing is for its height: the first-person billboard is this many times as wide as it is tall. */
const SHAPE_W: Record<string, number> = { humanoid: 0.9, beast: 1.6, snake: 1, flyer: 1.6, blob: 1.3, dragon: 1.8 };
/** A creature row. hf and wf replace the shape's height and width factors for one row. 1.5 is the raycaster's WALL_H. */
const cr = (typeId: string, name: string, size: CreatureSize, shape: string, skin: string, garb: string, feat: string, hf?: number, wf?: number): CatalogEntry => {
  const [n, hgt] = SIZES[size], height = hgt * (hf || SHAPE_H[shape]);
  return entry(typeId, "creature", name, n, n, false, false,
    { kind: "billboard", height, w: height * 1.5 * (wf || SHAPE_W[shape]), lift: shape === "flyer" ? 0.25 : 0 }, ALL,
    { creature: { shape, size, skin, garb, feat } });
};
const SEE_THROUGH_DOORS: (string | null)[] = ["portcullis", "barred", "archway"]; // closed, these still let sight through (edgeBlocksSight)
const door = (typeId: string, name: string, type: EdgeType, variant: string | null, state: DoorState | null): CatalogEntry =>
  entry(typeId, "door", name, 1, 1, state !== "open", type !== "window" && !SEE_THROUGH_DOORS.includes(variant), { kind: "edge", height: 1 }, ALL,
    { placement: "edge", edge: { type, variant, state } });

const CATALOG: CatalogEntry[] = [
  // Doors: stamps that write an edge, they are never stored as objects.
  door("door_wood", "Wood door", "door", "wood", "closed"),
  door("door_iron", "Iron door", "door", "iron", "closed"),
  door("door_double", "Double door", "door", "double", "closed"),
  door("door_portcullis", "Portcullis", "door", "portcullis", "closed"),
  door("door_secret", "Secret door", "secret", null, null),
  door("door_locked", "Locked door", "door", "wood", "locked"),
  door("door_barred", "Barred door", "door", "barred", "closed"),
  door("door_curtain", "Curtain", "door", "curtain", "closed"),
  door("door_archway", "Archway", "door", "archway", "open"),
  // Hazards
  entry("pit", "hazard", "Pit", 1, 1, false, false, flat(), ALL, { dmOnly: true }),
  entry("spike_trap", "hazard", "Spike trap", 1, 1, false, false, flat(), ALL, { dmOnly: true }),
  entry("pressure_plate", "hazard", "Pressure plate", 1, 1, false, false, flat(), ALL, { dmOnly: true }),
  entry("lava", "hazard", "Lava", 1, 1, false, false, flat(), ALL, { light: { radius: 2, color: "#ff5a1e" } }),
  entry("poison_gas", "hazard", "Poison gas", 1, 1, false, false, bb(0.9), ALL, { dmOnly: true }),
  entry("collapsing_floor", "hazard", "Collapsing floor", 1, 1, false, false, flat(), ALL, { dmOnly: true }),
  entry("deep_water", "hazard", "Deep water", 1, 1, false, false, flat()),
  // Furniture
  entry("table", "furniture", "Table", 2, 1, true, false, bb(0.4)),
  entry("chair", "furniture", "Chair", 1, 1, false, false, bb(0.45)),
  entry("bench", "furniture", "Bench", 2, 1, false, false, bb(0.3)),
  entry("bed", "furniture", "Bed", 1, 2, true, false, bb(0.35)),
  entry("chest", "furniture", "Chest", 1, 1, true, false, bb(0.35)),
  entry("barrel", "furniture", "Barrel", 1, 1, true, false, bb(0.5)),
  entry("crate", "furniture", "Crate", 1, 1, true, false, bb(0.5)),
  entry("bookshelf", "furniture", "Bookshelf", 2, 1, true, true, bb(0.95), INDOOR),
  entry("altar", "furniture", "Altar", 2, 1, true, false, bb(0.5), ["dungeon", "town", "city", "dwarven", "elven"]),
  entry("throne", "furniture", "Throne", 1, 1, true, false, bb(0.85), ["dungeon", "city", "dwarven", "elven"]),
  entry("counter", "furniture", "Counter", 3, 1, true, false, bb(0.45), SETTLED),
  entry("market_stall", "furniture", "Market stall", 2, 2, true, true, bb(0.9), SETTLED),
  entry("anvil", "furniture", "Anvil", 1, 1, true, false, bb(0.4), ["town", "village", "city", "dwarven"]),
  entry("forge", "furniture", "Forge", 2, 2, true, false, bb(0.7), ["town", "village", "city", "dwarven"], { light: { radius: 3, color: "#ff8a3a" } }),
  // Terrain features (objects; cell terrain is the TERRAINS table)
  entry("tree", "terrain", "Tree", 1, 1, true, true, bb(1.0), ["town", "village", "city", "elven"]),
  entry("rocks", "terrain", "Rocks", 1, 1, true, false, bb(0.45), ["dungeon", "town", "village", "dwarven", "elven"]),
  entry("cliff_edge", "terrain", "Cliff edge", 2, 1, true, false, flat(), ["town", "dwarven", "elven"]),
  // Light
  entry("torch", "light", "Torch", 1, 1, false, false, bb(0.7), ALL, { light: { radius: 4, color: "#ffb45a" } }),
  entry("brazier", "light", "Brazier", 1, 1, true, false, bb(0.55), ALL, { light: { radius: 4, color: "#ffb45a" } }),
  entry("campfire", "light", "Campfire", 1, 1, false, false, bb(0.4), ["dungeon", "town", "village", "dwarven", "elven"], { light: { radius: 4, color: "#ffa64d" } }),
  entry("lantern", "light", "Lantern", 1, 1, false, false, bb(0.6), ALL, { light: { radius: 6, color: "#ffd98a" } }),
  // Ship
  entry("mast", "ship", "Mast", 1, 1, true, true, bb(1.0), ["ship"]),
  entry("wheel", "ship", "Ship's wheel", 1, 1, true, false, bb(0.6), ["ship"]),
  entry("cannon", "ship", "Cannon", 1, 2, true, false, bb(0.4), ["ship"]),
  entry("rigging", "ship", "Rigging", 2, 2, false, false, bb(1.0), ["ship"]),
  entry("gangplank", "ship", "Gangplank", 1, 3, false, false, flat(), ["ship"]),
  entry("hatch", "ship", "Hatch", 1, 1, false, false, flat(), ["ship"], { connector: true }),
  // Connectors (linking between levels is wired up in M2)
  entry("stairs_up", "connector", "Stairs up", 1, 2, false, false, bb(0.5), ALL, { connector: true }),
  entry("stairs_down", "connector", "Stairs down", 1, 2, false, false, flat(), ALL, { connector: true }),
  entry("ladder", "connector", "Ladder", 1, 1, false, false, bb(1.0), ALL, { connector: true }),
  entry("trapdoor", "connector", "Trapdoor", 1, 1, false, false, flat(), ALL, { connector: true }),
  entry("portal", "connector", "Portal", 1, 1, false, false, bb(0.95), ALL, { connector: true, light: { radius: 2, color: "#a070ff" } }),
  // ---- Expansion: more furniture
  entry("round_table", "furniture", "Round table", 2, 2, true, false, bb(0.4), INDOOR),
  entry("stool", "furniture", "Stool", 1, 1, false, false, bb(0.28)),
  entry("desk", "furniture", "Desk", 2, 1, true, false, bb(0.45), INDOOR),
  entry("wardrobe", "furniture", "Wardrobe", 2, 1, true, true, bb(0.95), INDOOR),
  entry("cupboard", "furniture", "Cupboard", 1, 1, true, false, bb(0.85), INDOOR),
  entry("fireplace", "furniture", "Fireplace", 2, 1, true, false, bb(0.85), INDOOR, { light: { radius: 4, color: "#ff9a4a" } }),
  entry("cauldron", "furniture", "Cauldron", 1, 1, true, false, bb(0.45)),
  entry("keg_rack", "furniture", "Keg rack", 2, 1, true, false, bb(0.6), INDOOR),
  entry("weapon_rack", "furniture", "Weapon rack", 2, 1, true, false, bb(0.7)),
  entry("armor_stand", "furniture", "Armor stand", 1, 1, true, false, bb(0.85)),
  entry("workbench", "furniture", "Workbench", 2, 1, true, false, bb(0.45)),
  entry("bunk_bed", "furniture", "Bunk bed", 1, 2, true, false, bb(0.8), INDOOR),
  entry("bedroll", "furniture", "Bedroll", 1, 2, false, false, flat()),
  entry("sacks", "furniture", "Sacks", 1, 1, true, false, bb(0.4)),
  entry("urn", "furniture", "Urn", 1, 1, true, false, bb(0.5)),
  entry("coffin", "furniture", "Coffin", 1, 2, true, false, bb(0.3), ["dungeon", "town", "city"]),
  entry("sarcophagus", "furniture", "Sarcophagus", 1, 2, true, false, bb(0.45), ["dungeon", "city", "dwarven", "elven"]),
  entry("lectern", "furniture", "Lectern", 1, 1, true, false, bb(0.6), INDOOR),
  entry("alchemy_table", "furniture", "Alchemy table", 2, 1, true, false, bb(0.6), INDOOR),
  entry("cage", "furniture", "Cage", 1, 1, true, false, bb(0.85)),
  entry("pedestal", "furniture", "Pedestal", 1, 1, true, false, bb(0.5)),
  entry("lever", "furniture", "Lever", 1, 1, false, false, bb(0.45)),
  entry("shackles", "furniture", "Shackles", 1, 1, false, false, flat(), ["dungeon", "city", "dwarven", "ship"]),
  entry("treasure_pile", "furniture", "Treasure pile", 1, 1, false, false, bb(0.3)),
  // Decor: flat things underfoot and on walls
  entry("rug", "decor", "Rug", 2, 3, false, false, flat(), INDOOR),
  entry("round_rug", "decor", "Round rug", 2, 2, false, false, flat(), INDOOR),
  entry("banner", "decor", "Banner", 1, 1, false, false, bb(1.0)),
  entry("ritual_circle", "decor", "Ritual circle", 2, 2, false, false, flat()),
  entry("bloodstain", "decor", "Bloodstain", 1, 1, false, false, flat()),
  entry("bones", "decor", "Bones", 1, 1, false, false, flat()),
  entry("cobweb", "decor", "Cobweb", 1, 1, false, false, flat()),
  entry("flowers", "decor", "Flowers", 1, 1, false, false, flat()),
  entry("lily_pads", "decor", "Lily pads", 1, 1, false, false, flat()),
  entry("rail_track", "decor", "Rail track", 1, 2, false, false, flat(), ["dwarven", "dungeon", "town"]),
  entry("tracks", "decor", "Footprints", 1, 2, false, false, flat()),
  // Structures
  entry("well", "structure", "Well", 1, 1, true, false, bb(0.5)),
  entry("fountain", "structure", "Fountain", 2, 2, true, false, bb(0.6)),
  entry("statue", "structure", "Statue", 1, 1, true, false, bb(1.0)),
  entry("pillar", "structure", "Pillar", 1, 1, true, true, bb(1.0)),
  entry("obelisk", "structure", "Standing stone", 1, 1, true, false, bb(1.0)),
  entry("gravestone", "structure", "Gravestone", 1, 1, true, false, bb(0.45)),
  entry("fence", "structure", "Fence", 2, 1, true, false, bb(0.4)),
  entry("hedge", "structure", "Hedge", 2, 1, true, false, bb(0.55)),
  entry("palisade", "structure", "Palisade", 2, 1, true, true, bb(1.0)),
  entry("bridge", "structure", "Plank bridge", 1, 3, false, false, flat()),
  entry("signpost", "structure", "Signpost", 1, 1, false, false, bb(0.75)),
  entry("tent", "structure", "Tent", 2, 2, true, true, bb(0.8)),
  entry("cart", "structure", "Cart", 2, 3, true, false, bb(0.55)),
  entry("hay_bale", "structure", "Hay bale", 1, 1, true, false, bb(0.45)),
  entry("trough", "structure", "Trough", 2, 1, true, false, bb(0.3)),
  entry("scarecrow", "structure", "Scarecrow", 1, 1, true, false, bb(0.9)),
  entry("hitching_post", "structure", "Hitching post", 2, 1, true, false, bb(0.4)),
  entry("archery_target", "structure", "Archery target", 1, 1, true, false, bb(0.7)),
  entry("training_dummy", "structure", "Training dummy", 1, 1, true, false, bb(0.8)),
  entry("ballista", "structure", "Ballista", 2, 2, true, false, bb(0.55)),
  entry("mine_cart", "structure", "Mine cart", 1, 1, true, false, bb(0.45), ["dwarven", "dungeon", "town"]),
  entry("ore_pile", "structure", "Ore pile", 1, 1, true, false, bb(0.35), ["dwarven", "dungeon", "town"]),
  entry("totem", "structure", "Totem", 1, 1, true, false, bb(1.0)),
  entry("shrine", "structure", "Wayside shrine", 1, 1, true, false, bb(0.7), ALL, { light: { radius: 2, color: "#ffd98a" } }),
  entry("basin", "structure", "Basin", 1, 1, true, false, bb(0.45)),
  // More nature
  entry("pine_tree", "terrain", "Pine tree", 1, 1, true, true, bb(1.0)),
  entry("dead_tree", "terrain", "Dead tree", 1, 1, true, false, bb(1.0)),
  entry("palm_tree", "terrain", "Palm tree", 1, 1, true, false, bb(1.0)),
  entry("bush", "terrain", "Bush", 1, 1, false, false, bb(0.4)),
  entry("stump", "terrain", "Stump", 1, 1, true, false, bb(0.25)),
  entry("log", "terrain", "Fallen log", 2, 1, true, false, bb(0.25)),
  entry("boulder", "terrain", "Boulder", 2, 2, true, true, bb(0.9)),
  entry("stalagmite", "terrain", "Stalagmite", 1, 1, true, false, bb(0.8)),
  entry("crystal", "terrain", "Crystal", 1, 1, true, false, bb(0.7), ALL, { light: { radius: 3, color: "#7fd6ff" } }),
  entry("mushrooms", "terrain", "Giant mushrooms", 1, 1, false, false, bb(0.5), ALL, { light: { radius: 2, color: "#8fe8b0" } }),
  entry("reeds", "terrain", "Reeds", 1, 1, false, false, bb(0.5)),
  entry("cactus", "terrain", "Cactus", 1, 1, true, false, bb(0.75)),
  entry("ice_block", "terrain", "Ice block", 1, 1, true, false, bb(0.8)),
  entry("nest", "terrain", "Nest", 1, 1, false, false, bb(0.2)),
  // More hazards
  entry("chasm", "hazard", "Chasm", 1, 2, false, false, flat()),
  entry("web", "hazard", "Spider web", 1, 1, false, false, flat()),
  entry("bear_trap", "hazard", "Bear trap", 1, 1, false, false, flat(), ALL, { dmOnly: true }),
  entry("fire", "hazard", "Fire", 1, 1, false, false, bb(0.6), ALL, { light: { radius: 3, color: "#ff8a3a" } }),
  entry("arrow_trap", "hazard", "Arrow trap", 1, 1, false, false, flat(), ALL, { dmOnly: true }),
  entry("acid_pool", "hazard", "Acid pool", 1, 1, false, false, flat()),
  entry("quicksand", "hazard", "Quicksand", 1, 1, false, false, flat(), ALL, { dmOnly: true }),
  entry("thin_ice", "hazard", "Thin ice", 1, 1, false, false, flat()),
  entry("glyph", "hazard", "Warding glyph", 1, 1, false, false, flat(), ALL, { dmOnly: true, light: { radius: 1.5, color: "#ff5fd0" } }),
  entry("geyser", "hazard", "Geyser", 1, 1, false, false, bb(0.7)),
  entry("falling_rocks", "hazard", "Falling rocks", 1, 1, false, false, flat(), ALL, { dmOnly: true }),
  entry("brambles", "hazard", "Brambles", 1, 1, false, false, flat()),
  // More light
  entry("candles", "light", "Candles", 1, 1, false, false, bb(0.55), ALL, { light: { radius: 3, color: "#ffd98a" } }),
  entry("street_lamp", "light", "Lamp post", 1, 1, true, false, bb(1.0), ALL, { light: { radius: 6, color: "#ffd98a" } }),
  entry("bonfire", "light", "Bonfire", 2, 2, true, false, bb(0.7), ALL, { light: { radius: 7, color: "#ff9a3a" } }),
  entry("chandelier", "light", "Chandelier", 2, 2, false, false, { kind: "none", height: 0 }, INDOOR, { light: { radius: 6, color: "#ffd98a" } }),
  // More for ships and shores
  entry("rowboat", "ship", "Rowboat", 1, 3, true, false, bb(0.3), ALL),
  entry("anchor", "ship", "Anchor", 1, 1, true, false, bb(0.6), ALL),
  entry("capstan", "ship", "Capstan", 1, 1, true, false, bb(0.5), ["ship"]),
  entry("fishing_net", "ship", "Fishing net", 2, 2, false, false, flat(), ALL),
  // More connectors
  entry("spiral_stairs", "connector", "Spiral stairs", 1, 1, false, false, bb(1.0), ALL, { connector: true }),
  entry("rope", "connector", "Climbing rope", 1, 1, false, false, bb(1.0), ALL, { connector: true }),
  // Markers
  entry("npc", "marker", "NPC", 1, 1, false, false, bb(0.3)),
  entry("boss", "marker", "Boss", 1, 1, false, false, bb(0.3), ALL, { dmOnly: true }),
  entry("objective", "marker", "Objective", 1, 1, false, false, bb(0.3)),
  entry("note_pin", "marker", "Note pin", 1, 1, false, false, bb(0.3), ALL, { dmOnly: true }),
  entry("monster_spawn", "marker", "Monster spawn", 1, 1, false, false, bb(0.3), ALL, { dmOnly: true }),
  entry("treasure", "marker", "Treasure", 1, 1, false, false, bb(0.3)),
  entry("player_start", "marker", "Player start", 1, 1, false, false, { kind: "none", height: 0 }),
  // Rows go directly above a lane's own end marker; none above player_start (docs/ROADMAP.md, Adding content).
  // ---- #96 new settings: append above the end marker
  entry("dragon_eggs", "terrain", "Dragon eggs", 1, 1, false, false, bb(0.25), ["lair"]),
  entry("great_skull", "decor", "Great skull", 2, 2, false, false, bb(0.5), ["lair"]),
  entry("coin_scatter", "decor", "Scattered coins", 1, 1, false, false, flat(), ["lair"]),
  entry("scorch_mark", "decor", "Scorch mark", 2, 2, false, false, flat(), ["lair"]),
  entry("portrait", "decor", "Portrait", 1, 1, false, false, bb(0.6), ["manor"]),
  entry("dust_sheet", "furniture", "Sheeted furniture", 2, 1, true, false, bb(0.4), ["manor"]),
  entry("grand_stair", "furniture", "Grand stair", 3, 2, true, false, bb(0.8), ["manor"], { hint: "A sweeping staircase. Use Stairs to link levels." }),
  entry("tall_clock", "furniture", "Tall clock", 1, 1, true, false, bb(0.9), ["manor"]),
  entry("harpsichord", "furniture", "Harpsichord", 2, 1, true, false, bb(0.4), ["manor"]),
  entry("candelabra", "light", "Candelabra", 1, 1, false, false, bb(0.6), ["manor"], { light: { radius: 4, color: "#ffd98a" } }),
  entry("beached_hull", "ship", "Beached ship", 4, 2, true, false, bb(0.7), ["cove"]),
  entry("contraband", "furniture", "Smuggled goods", 1, 1, true, false, bb(0.45), ["cove"]),
  entry("figurehead", "ship", "Figurehead", 1, 1, false, false, bb(0.7), ["cove"]),
  entry("tide_pool", "terrain", "Tide pool", 1, 1, false, false, flat(), ["cove"]),
  entry("wind_bent_tree", "terrain", "Wind-bent tree", 1, 1, true, false, bb(0.9), ["sky_island"]),
  entry("floating_rock", "terrain", "Floating rock", 1, 1, false, false, bb(0.4), ["sky_island"]),
  entry("mooring_post", "ship", "Mooring post", 1, 1, false, false, bb(0.5), ["sky_island"]),
  entry("rope_bridge", "terrain", "Rope bridge", 1, 1, false, false, flat(), ["sky_island"]),
  entry("giant_table", "furniture", "Giant's table", 4, 2, true, false, { ...bb(0.9), w: 3.6 }, ["giants_hall"]),
  entry("giant_chair", "furniture", "Giant's chair", 2, 2, true, false, bb(1), ["giants_hall"]),
  entry("giant_bed", "furniture", "Giant's bed", 3, 4, true, false, { ...bb(0.5), w: 2.8 }, ["giants_hall"]),
  entry("giant_tankard", "furniture", "Giant's tankard", 1, 1, true, false, bb(0.55), ["giants_hall"]),
  entry("giant_hearth", "furniture", "Giant's hearth", 3, 1, true, false, { ...bb(1), w: 2.8 }, ["giants_hall"], { light: { radius: 4, color: "#ff9a4a" } }),
  entry("moonbloom", "terrain", "Glowing flowers", 1, 1, false, false, bb(0.2), ["fey_glade"]),
  entry("wisp_light", "light", "Will-o'-wisp", 1, 1, false, false, bb(0.3), ["fey_glade"], { light: { radius: 3, color: "#acd9ff" } }),
  entry("living_arch", "terrain", "Living arch", 2, 1, false, false, bb(1), ["fey_glade"]),
  entry("briar_throne", "terrain", "Briar throne", 1, 1, true, false, bb(0.8), ["fey_glade"]),
  entry("toadstool_ring", "terrain", "Toadstool ring", 3, 3, false, false, flat(), ["fey_glade"]),
  entry("plank_cot", "furniture", "Plank cot", 1, 2, false, false, bb(0.25), ["prison"]),
  entry("bucket", "furniture", "Bucket", 1, 1, false, false, bb(0.2), ["prison"]),
  entry("key_rack", "furniture", "Key rack", 1, 1, false, false, bb(0.6), ["prison"]),
  entry("stocks", "furniture", "Stocks", 2, 1, true, false, bb(0.5), ["prison"]),
  entry("great_lamp", "light", "Great lamp", 2, 2, true, false, { ...bb(0.8), w: 2 }, ["lighthouse"], { light: { radius: 6, color: "#ffdc8e" } }),
  entry("signal_bell", "structure", "Signal bell", 1, 1, false, false, bb(0.7), ["lighthouse"]),
  entry("lobster_pots", "decor", "Lobster pots", 1, 1, false, false, bb(0.3), ["lighthouse"]),
  entry("telescope", "furniture", "Telescope", 1, 1, false, false, bb(0.6), ["lighthouse"]),
  entry("coral", "terrain", "Coral", 1, 1, false, false, bb(0.4), ["sunken"]),
  entry("kelp", "terrain", "Kelp", 1, 1, false, false, bb(0.9), ["sunken"]),
  entry("giant_clam", "terrain", "Giant clam", 1, 1, true, false, bb(0.35), ["sunken"]),
  entry("fallen_column", "structure", "Fallen column", 2, 1, true, false, { ...bb(0.45), w: 2 }, ["sunken"]),
  // ---- end #96
  // ---- #46 objects for existing settings: append above the end marker
  entry("sluice_wheel", "structure", "Sluice wheel", 1, 1, true, false, bb(0.6), ["sewer"]),
  entry("pump_cylinder", "structure", "Pump cylinder", 1, 2, true, false, bb(0.8), ["sewer"]),
  entry("outfall_pipe", "structure", "Outfall pipe", 2, 1, true, false, bb(0.5), ["sewer"]),
  entry("silt_fan", "decor", "Silt fan", 2, 2, false, false, flat(), ["sewer"]),
  // ---- end #46
  // Creatures (#37): new ids at the end, so no index above moves
  cr("goblin", "Goblin", "S", "humanoid", "#86a03c", "#6b4a2c", "ears"),
  cr("kobold", "Kobold", "S", "humanoid", "#a5553a", "#6b5a3a", "horns"),
  cr("orc", "Orc", "M", "humanoid", "#7d8f6a", "#5a3c2c", "tusks"),
  cr("skeleton", "Skeleton", "M", "humanoid", "#ddd5bf", "#ddd5bf", "bones"),
  cr("guard", "Guard", "M", "humanoid", "#d2a27c", "#7a8590", "spear"),
  cr("ogre", "Ogre", "L", "humanoid", "#b59a6c", "#5e6a40", "club", 0, 1), // wf 1: the club reaches x -30 of the +-32 a width factor of 1 allows
  cr("hill_giant", "Hill giant", "H", "humanoid", "#c49a6c", "#7a6a4a", "club", 0, 1),
  cr("hobgoblin", "Hobgoblin", "M", "humanoid", "#c0643a", "#3e4a5e", "sword"),
  cr("bugbear", "Bugbear", "M", "humanoid", "#9a7040", "#4a3a2a", "club"),
  cr("gnoll", "Gnoll", "M", "humanoid", "#b0905a", "#5a4630", "snout"),
  cr("lizardfolk", "Lizardfolk", "M", "humanoid", "#5f8a5a", "#6b5a3a", "spear"),
  cr("zombie", "Zombie", "M", "humanoid", "#8a9a7a", "#5d5246", "reach"),
  cr("ghoul", "Ghoul", "M", "humanoid", "#a3a58a", "#4a4a44", "claws"),
  cr("mummy", "Mummy", "M", "humanoid", "#cfc3a0", "#b8ab88", "wraps"),
  cr("vampire", "Vampire", "M", "humanoid", "#e6ddd0", "#3e2c44", "cape"),
  cr("bandit", "Bandit", "M", "humanoid", "#c99a74", "#5a4a3a", "hood"),
  cr("cultist", "Cultist", "M", "humanoid", "#c99a74", "#6a1f2a", "robe"),
  cr("knight", "Knight", "M", "humanoid", "#d2a27c", "#9aa3ad", "shield"),
  cr("scout", "Scout", "M", "humanoid", "#c99a74", "#4f6a3a", "bow"),
  cr("mage", "Mage", "M", "humanoid", "#d8ab82", "#3a4f8a", "staff"),
  cr("commoner", "Commoner", "M", "humanoid", "#d2a27c", "#8a7a5a", ""),
  cr("veteran", "Veteran", "M", "humanoid", "#c08a64", "#6a5a4a", "axe"),
  cr("troll", "Troll", "L", "humanoid", "#5f7f4f", "#4a3d2a", "claws"),
  cr("minotaur", "Minotaur", "L", "humanoid", "#6a4a32", "#5a3a2a", "horns"),
  cr("stone_giant", "Stone giant", "H", "humanoid", "#8e9096", "#6d6a64", "rock"),
  cr("frost_giant", "Frost giant", "H", "humanoid", "#b8cede", "#6a7f96", "axe"),
  cr("fire_giant", "Fire giant", "H", "humanoid", "#5a4f4c", "#a8423a", "sword"),
  cr("rat", "Rat", "T", "beast", "#7a6a5e", "#a89a8a", "rat"),
  cr("wolf", "Wolf", "M", "beast", "#7d7f86", "#b8b2a6", ""),
  cr("brown_bear", "Brown bear", "L", "beast", "#6b4a2e", "#8a6a48", "bear"),
  cr("giant_spider", "Giant spider", "L", "beast", "#3e3838", "#8a2a2a", "spider"),
  cr("dire_wolf", "Dire wolf", "L", "beast", "#5a5c63", "#9a958a", ""),
  cr("winter_wolf", "Winter wolf", "L", "beast", "#dfe6ea", "#b8c6cf", ""),
  cr("mastiff", "Mastiff", "M", "beast", "#a07a4e", "#d0b48c", ""),
  cr("polar_bear", "Polar bear", "L", "beast", "#e8e4d8", "#c8c2b2", "bear"),
  cr("boar", "Boar", "M", "beast", "#6a5040", "#4a3a30", "tusks"),
  cr("giant_rat", "Giant rat", "S", "beast", "#7a6a5e", "#a89a8a", "rat"),
  cr("swarm_of_rats", "Swarm of rats", "M", "beast", "#6e6258", "#a89a8a", "swarm"),
  cr("riding_horse", "Riding horse", "L", "beast", "#8a5a34", "#3a2a1c", "hooves", 0.95),
  cr("warhorse", "Warhorse", "L", "beast", "#5a4a40", "#8a2f3d", "hooves", 0.95),
  cr("lion", "Lion", "L", "beast", "#c8963c", "#8a5a24", "mane"),
  cr("tiger", "Tiger", "L", "beast", "#d0802c", "#3a2a20", "stripes"),
  cr("owlbear", "Owlbear", "L", "beast", "#7a5a3a", "#c8a878", "beak"),
  cr("crocodile", "Crocodile", "L", "beast", "#4f6a3a", "#a8a878", "jaws", 0, 2),
  cr("giant_poisonous_snake", "Giant poisonous snake", "M", "snake", "#5a7a3a", "#c8c088", ""),
  cr("purple_worm", "Purple worm", "G", "snake", "#6a3a7a", "#a87ab8", "worm"),
  cr("gelatinous_cube", "Gelatinous cube", "L", "blob", "#7fd6b0", "#b8f0d8", "cube", 0.9, 1),
  cr("giant_constrictor_snake", "Giant constrictor snake", "H", "snake", "#7a6a3a", "#c8b078", ""),
  cr("guardian_naga", "Guardian naga", "L", "snake", "#c8a040", "#7a5a20", "naga"),
  cr("spirit_naga", "Spirit naga", "L", "snake", "#3e4a5a", "#8a96a8", "naga"),
  cr("black_pudding", "Black pudding", "L", "blob", "#3d3944", "#5a5664", ""),
  cr("ochre_jelly", "Ochre jelly", "L", "blob", "#c8902a", "#e6b860", ""),
  cr("gray_ooze", "Gray ooze", "M", "blob", "#8a8c90", "#b0b2b6", ""),
  cr("shambling_mound", "Shambling mound", "L", "blob", "#4a6a3a", "#6a8a4a", "vines"),
  cr("mimic", "Mimic", "M", "blob", "#a9773f", "#e8e0cc", "chest"),
  cr("stirge", "Stirge", "T", "flyer", "#8a3a3a", "#5a2a2a", "nose"),
  cr("giant_bat", "Giant bat", "L", "flyer", "#4a3a3a", "#5a4048", "bat"),
  cr("bat", "Bat", "T", "flyer", "#4a3a3a", "#3a2a2e", "bat"),
  cr("imp", "Imp", "T", "flyer", "#a8332a", "#6a2422", "horns"),
  cr("fey_sprite", "Sprite", "T", "flyer", "#e0c8a8", "#9ad0e0", "fey"),
  cr("harpy", "Harpy", "M", "flyer", "#c9a07a", "#8a6a4a", "face"),
  cr("gargoyle", "Gargoyle", "M", "flyer", "#7a7f86", "#5a5f66", "horns"),
  cr("griffon", "Griffon", "L", "flyer", "#b8863c", "#e6dfce", "beak"),
  cr("giant_eagle", "Giant eagle", "L", "flyer", "#6a4a2a", "#e8e4d8", "beak"),
  cr("roc", "Roc", "G", "flyer", "#8a6a4a", "#d8c8a8", "beak"),
  cr("pseudodragon", "Pseudodragon", "T", "dragon", "#b07a4a", "#d8b080", "crest"),
  cr("red_dragon_wyrmling", "Red dragon wyrmling", "M", "dragon", "#b23a2a", "#e6a050", "horns"),
  cr("young_red_dragon", "Young red dragon", "L", "dragon", "#b23a2a", "#e6a050", "horns"),
  cr("young_bronze_dragon", "Young bronze dragon", "L", "dragon", "#a8783a", "#d0a868", "crest"),
  cr("wyvern", "Wyvern", "L", "dragon", "#6a5a3a", "#8a7a58", "stinger"),
  cr("adult_red_dragon", "Adult red dragon", "H", "dragon", "#b23a2a", "#e6a050", "horns"),
  cr("adult_black_dragon", "Adult black dragon", "H", "dragon", "#3e3e48", "#6a6a5a", "horns"),
  cr("adult_blue_dragon", "Adult blue dragon", "H", "dragon", "#2f5fa8", "#8ab0d8", "frill"),
  cr("adult_green_dragon", "Adult green dragon", "H", "dragon", "#3a7a3a", "#a8c878", "horns"),
  cr("adult_white_dragon", "Adult white dragon", "H", "dragon", "#dfe6ea", "#b8c6cf", "spikes"),
  cr("adult_gold_dragon", "Adult gold dragon", "H", "dragon", "#d8a83a", "#f0d890", "crest"),
  cr("adult_silver_dragon", "Adult silver dragon", "H", "dragon", "#c0c6ce", "#e8ecf0", "crest"),
  cr("ancient_red_dragon", "Ancient red dragon", "G", "dragon", "#b23a2a", "#e6a050", "horns"),
];
const CATALOG_BY_ID = Object.fromEntries(CATALOG.map((e) => [e.typeId, e]));
const CATEGORIES: Category[] = [
  { id: "door", name: "Doors" }, { id: "hazard", name: "Hazards" }, { id: "furniture", name: "Furniture" },
  { id: "decor", name: "Decor" }, { id: "structure", name: "Structures" },
  { id: "terrain", name: "Nature" }, { id: "light", name: "Light" }, { id: "ship", name: "Ships and shore" },
  { id: "connector", name: "Connectors" }, { id: "creature", name: "Creatures" }, { id: "marker", name: "Markers" },
];
/** What a connector usually pairs with on the other level. */
const COUNTERPART: Record<string, string> = { stairs_up: "stairs_down", stairs_down: "stairs_up", ladder: "ladder", trapdoor: "ladder", hatch: "ladder", portal: "portal", spiral_stairs: "spiral_stairs", rope: "rope" };
const isConnector = (o: MapObject | null): boolean => !!(o && CATALOG_BY_ID[o.typeId] && CATALOG_BY_ID[o.typeId].connector);
const DOOR_VARIANTS: string[] = ["wood", "iron", "double", "portcullis", "barred", "curtain", "archway"];
/** Window types live in the edge's variant field. null is the plain window. makeEdge keeps an unknown window type (a newer build's), so it survives a load and save; it draws as a plain window. */
const WINDOW_VARIANTS: string[] = ["slit", "stained"];
const DOOR_STATES: DoorState[] = ["closed", "open", "locked"];
const EDGE_TYPES: EdgeType[] = ["wall", "door", "window", "secret"];

/** Catalog entries offered for a setting: entry.settings match, or listed in the setting's objectPalette. */
function catalogFor(settingId: string, showAll?: boolean): CatalogEntry[] {
  const s = getSetting(settingId);
  const ids = [s.settingId].concat(s.kin || []);
  return CATALOG.filter((e) => showAll || e.settings.includes("*") || ids.some((id) => e.settings.includes(id)) || s.objectPalette.includes(e.typeId));
}

/* ---- Small utilities -------------------------------------------------- */
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const clone = <T>(v: T): T => (v == null ? v : JSON.parse(JSON.stringify(v)));
function uid(prefix: string): string {
  let r = "";
  try {
    const a = new Uint32Array(2); crypto.getRandomValues(a);
    r = a[0].toString(36) + a[1].toString(36);
  } catch (e) { r = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2); }
  return prefix + "_" + r.slice(0, 10);
}

/* ---- Factories -------------------------------------------------------- */
function makeCell(terrainId: string, note?: string): Cell {
  const t = TERRAIN_BY_ID[terrainId] || { passable: true, difficult: false };
  return { terrainId, passable: t.passable, difficult: t.difficult, note: note || "" };
}
function makeLevel(o?: { name?: string; elevation?: number; width?: number; height?: number }): Level {
  o = o || {};
  const width = o.width || DEFAULT_SIZE, height = o.height || DEFAULT_SIZE;
  const cells: (Cell | null)[][] = [];
  for (let y = 0; y < height; y++) cells.push(new Array(width).fill(null));
  return {
    id: uid("lvl"), name: o.name || "Level 1", elevation: o.elevation || 0, width, height,
    cells, edges: [], objects: [],
    lighting: { ambient: null, fogColor: null, fogDensity: null, openSky: null },
  };
}
function makeMap(o?: { name?: string; settingId?: string; width?: number; height?: number; seed?: string }): GridMap {
  o = o || {};
  const s = getSetting(o.settingId!);
  return {
    schemaVersion: SCHEMA_VERSION, id: uid("map"), name: o.name || "Untitled map",
    settingId: s.settingId, gridFeetPerCell: GRID_FEET, seed: o.seed || null,
    levels: [makeLevel({ name: s.firstLevelName, width: o.width, height: o.height })],
  };
}
function makeObject(typeId: string, x: number, y: number, rotation?: number): MapObject {
  const e = CATALOG_BY_ID[typeId];
  return {
    id: uid("obj"), typeId, x, y, rotation: rotation || 0,
    w: e ? e.footprint[0] : 1, h: e ? e.footprint[1] : 1,
    props: { locked: false, trapDC: null, label: "", linkedLevelId: null, linkedObjectId: null },
  };
}

/* ---- Cells ------------------------------------------------------------ */
const inBounds = (level: Level, x: number, y: number): boolean => x >= 0 && y >= 0 && x < level.width && y < level.height;
const getCell = (level: Level, x: number, y: number): Cell | null => (inBounds(level, x, y) ? level.cells[y][x] : null);
const cellsEqual = (a: Cell | null, b: Cell | null): boolean => (!a && !b) || (!!a && !!b && a.terrainId === b.terrainId &&
  a.passable === b.passable && a.difficult === b.difficult && a.note === b.note);

/* ---- Edges ------------------------------------------------------------
   Edge "n" of cell (x,y) is the line between (x,y-1) and (x,y).
   Edge "w" of cell (x,y) is the line between (x-1,y) and (x,y).
   y may equal level.height (for "n") and x may equal level.width (for "w")
   so the far borders are addressable. level.edges is the saved, sparse list;
   a per-level lookup index is kept beside it for speed.                    */
const edgeKey = (x: number, y: number, side: EdgeSide): string => x + "," + y + "," + side;
const edgeValid = (level: Level, x: number, y: number, side: EdgeSide): boolean => (side === "n"
  ? x >= 0 && x < level.width && y >= 0 && y <= level.height
  : side === "w" && x >= 0 && x <= level.width && y >= 0 && y < level.height);
const edgeIndexes = new WeakMap<Level, Map<string, Edge>>();
function edgeIndex(level: Level): Map<string, Edge> {
  let m = edgeIndexes.get(level);
  if (!m) {
    m = new Map();
    for (const e of level.edges) m.set(edgeKey(e.x, e.y, e.side), e);
    edgeIndexes.set(level, m);
  }
  return m;
}
const getEdge = (level: Level, x: number, y: number, side: EdgeSide): Edge | null => edgeIndex(level).get(edgeKey(x, y, side)) || null;
/** Set or clear (edge = null) one edge. Returns the previous edge or null. */
function setEdge(level: Level, x: number, y: number, side: EdgeSide, edge: EdgeSpec | null): Edge | null {
  const m = edgeIndex(level), k = edgeKey(x, y, side), prev = m.get(k) || null;
  if (prev) level.edges.splice(level.edges.indexOf(prev), 1);
  if (edge && edge.type !== "none") {
    const e = makeEdge(x, y, side, edge.type, edge.state, edge.variant);
    level.edges.push(e); m.set(k, e);
  } else m.delete(k);
  return prev;
}
function makeEdge(x: number, y: number, side: EdgeSide, type: EdgeType, state?: DoorState | null, variant?: string | null): Edge {
  const isDoor = type === "door";
  return {
    x, y, side, type,
    // An archway has no door to shut, so it is always open. A window type given to a door falls back to a wood door.
    state: isDoor ? (variant === "archway" ? "open" : DOOR_STATES.includes(state!) ? state! : "closed") : null,
    variant: isDoor ? (WINDOW_VARIANTS.includes(variant!) ? "wood" : variant || "wood") : type === "window" && typeof variant === "string" && variant && !DOOR_VARIANTS.includes(variant) ? variant : null,
  };
}
const edgesEqual = (a: Edge | null, b: Edge | null): boolean => (!a && !b) || (!!a && !!b && a.type === b.type && a.state === b.state && a.variant === b.variant);
/** Edge closest to a world point (cell units), or null outside the level. */
function nearestEdge(level: Level, wx: number, wy: number): NearestEdge | null {
  const cx = Math.floor(wx), cy = Math.floor(wy);
  if (cx < -1 || cy < -1 || cx > level.width || cy > level.height) return null;
  const fx = wx - cx, fy = wy - cy;
  const cands = ([
    { x: cx, y: cy, side: "n", dist: fy }, { x: cx, y: cy + 1, side: "n", dist: 1 - fy },
    { x: cx, y: cy, side: "w", dist: fx }, { x: cx + 1, y: cy, side: "w", dist: 1 - fx },
  ] as NearestEdge[]).filter((c) => edgeValid(level, c.x, c.y, c.side)).sort((a, b) => a.dist - b.dist);
  return cands[0] || null;
}

/* ---- Sight and movement across edges (shared by 2D lighting and the raycaster) ---- */
const edgeBlocksSight = (e: Edge | null): boolean => !!e && (e.type === "wall" || e.type === "secret" || (e.type === "door" && e.state !== "open" && e.variant !== "portcullis" && e.variant !== "barred"));
const edgeBlocksMove = (e: Edge | null): boolean => !!e && (e.type !== "door" || e.state !== "open");
/** Walk a ray (dx,dy normalised) through the grid; returns how far it gets before a sight-blocking edge or empty space. */
function castRay(level: Level, ox: number, oy: number, dx: number, dy: number, maxDist: number): number {
  let cx = Math.floor(ox), cy = Math.floor(oy);
  if (!getCell(level, cx, cy)) return 0;
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
  const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity, tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  let tx = dx !== 0 ? (dx > 0 ? cx + 1 - ox : ox - cx) * tdx : Infinity;
  let ty = dy !== 0 ? (dy > 0 ? cy + 1 - oy : oy - cy) * tdy : Infinity;
  for (let i = 0; i < 80; i++) {
    if (tx < ty) {
      if (tx >= maxDist) return maxDist;
      if (edgeBlocksSight(getEdge(level, sx > 0 ? cx + 1 : cx, cy, "w")) || !getCell(level, cx + sx, cy)) return tx;
      cx += sx; tx += tdx;
    } else {
      if (ty >= maxDist) return maxDist;
      if (edgeBlocksSight(getEdge(level, cx, sy > 0 ? cy + 1 : cy, "n")) || !getCell(level, cx, cy + sy)) return ty;
      cy += sy; ty += tdy;
    }
  }
  return maxDist;
}
/** A hash of two integers to a number in [0, 1). Integer arithmetic only, so it gives the same value on every machine. */
function hash01(i: number, seed: number): number {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(seed | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const FLICKER_OCTAVES: [number, number, number][] = [[3.0, 0.5, 0x1b873593], [6.5, 0.3, 0x2c1b3c6d], [11.0, 0.2, 0x297a2d39]]; // [steps per second, weight, seed]; weights sum to 1
/**
 * A smooth, deterministic flicker for a fire-like light. Returns a brightness multiplier in [1 - amount, 1 + amount] for time t in seconds.
 * Three octaves of value noise, each interpolated with a smoothstep between hashed lattice points. `phase` is any integer; lights with
 * different phases flicker out of step. Amount 0 gives exactly 1. Uses no random source and no clock, so a frame can be reproduced from t alone.
 */
function flicker(t: number, phase: number, amount: number): number {
  if (!amount) return 1;
  let v = 0;
  for (const [freq, weight, seed] of FLICKER_OCTAVES) {
    const x = t * freq, i = Math.floor(x), f = x - i, k = f * f * (3 - 2 * f), s = seed ^ (phase | 0);
    v += weight * ((hash01(i, s) * (1 - k) + hash01(i + 1, s) * k) * 2 - 1);
  }
  return 1 + amount * Math.max(-1, Math.min(1, v));
}
/** The level directly below: highest elevation that is lower than this one. */
function levelBelow(map: GridMap, level: Level): Level | null {
  let best: Level | null = null;
  for (const L of map.levels) if (L !== level && L.elevation < level.elevation && (!best || L.elevation > best.elevation)) best = L;
  return best;
}
/** Find an object anywhere in the map. */
function locateObject(map: GridMap, id: string): { level: Level; object: MapObject } | null {
  for (const L of map.levels) { const o = L.objects.find((x) => x.id === id); if (o) return { level: L, object: o }; }
  return null;
}

/* ---- Objects ---------------------------------------------------------- */
/** Occupied size in cells after rotation (w,h are stored unrotated). */
const effSize = (o: Pick<MapObject, "w" | "h" | "rotation">): [number, number] => ((o.rotation % 180) !== 0 ? [o.h, o.w] : [o.w, o.h]);
const objectLayer = (o: MapObject): 0 | 1 | 2 => {
  const e = CATALOG_BY_ID[o.typeId];
  return !e ? 1 : e.category === "hazard" ? 0 : e.category === "marker" || e.creature ? 2 : 1;
};
/** The automatic label for the next creature of a type: its name and one more than the highest closing number among that type
    on the level (plus any not yet placed, in `more`). It never fills a gap, so two creatures in one fight never share a number. */
function creatureLabel(level: Level, typeId: string, more?: MapObject[]): string {
  const e = CATALOG_BY_ID[typeId]; let top = 0;
  for (const o of level.objects.concat(more || [])) {
    const n = o.typeId === typeId && /(\d+)\s*$/.exec((o.props && o.props.label) || "");
    if (n) top = Math.max(top, +n[1]);
  }
  return e.name + " " + (top + 1);
}
/** True when a label is the automatic form for a creature type: its name, a space and digits. */
const isAutoLabel = (typeId: string, label: string): boolean => { const e = CATALOG_BY_ID[typeId]; return !!(e && e.creature && new RegExp("^" + e.name + " \\d+$").test(label || "")); };
const findObject = (level: Level, id: string): MapObject | null => level.objects.find((o) => o.id === id) || null;
/** Topmost object covering a cell (highest layer, then latest in array). */
function objectAt(level: Level, cx: number, cy: number): MapObject | null {
  let best: MapObject | null = null, bestRank = -1;
  level.objects.forEach((o, i) => {
    const [w, h] = effSize(o);
    if (cx >= o.x && cy >= o.y && cx < o.x + w && cy < o.y + h) {
      const rank = objectLayer(o) * 1e6 + i;
      if (rank > bestRank) { best = o; bestRank = rank; }
    }
  });
  return best;
}
function clampObject(level: Level, o: MapObject): MapObject {
  const [w, h] = effSize(o);
  o.x = clamp(o.x, 0, Math.max(0, level.width - w));
  o.y = clamp(o.y, 0, Math.max(0, level.height - h));
  return o;
}

/* ---- Distance (simple 5 ft per step, diagonals count as one step) ------ */
const feetBetween = (map: GridMap, ax: number, ay: number, bx: number, by: number): number => Math.max(Math.abs(ax - bx), Math.abs(ay - by)) * (map.gridFeetPerCell || GRID_FEET);

/* ---- Measure tool: distance in squares and feet --------------------------
   One rule today: every square counts the same, diagonals included (the larger
   of the two side lengths). The rule name is a parameter so that another rule
   (alternating 5 and 10 feet, or straight-line distance) can be added here
   later without touching the editor or the drawing code.                    */
const MEASURE_RULES: Record<string, (dx: number, dy: number) => number> = {
  everySquare: (dx, dy) => Math.max(dx, dy),
};
const DEFAULT_MEASURE_RULE = "everySquare";
/** Squares between two cells (the number of steps from one to the other). */
function measureSquares(x0: number, y0: number, x1: number, y1: number, rule?: string): number {
  const f = MEASURE_RULES[rule!] || MEASURE_RULES[DEFAULT_MEASURE_RULE];
  return f(Math.abs(x1 - x0), Math.abs(y1 - y0));
}
/** Feet for a number of squares. Pass the map's gridFeetPerCell, or leave it out for 5. */
function measureFeet(squares: number, feetPerCell?: LooseFeet): number {
  return squares * (Number.isFinite(+feetPerCell) && +feetPerCell > 0 ? +feetPerCell : GRID_FEET);
}
/** The cells within r squares of (cx, cy), under the same rule, kept inside a width x height map. Rows run top to bottom. */
function radiusCells(cx: number, cy: number, r: number, width: number, height: number, rule?: string): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      if (measureSquares(cx, cy, x, y, rule) <= r) out.push({ x, y });
    }
  }
  return out;
}

/* ---- Erase tool: what an erase removes ------------------------------------
   Pure functions: they list what to remove and never change the level. The
   editor applies the list through History, so one erase is one undo step.
   Modes, for a rectangle of cells:
     all      cells, objects whose anchor (top-left) cell is inside, and edges
              left with no floor on either side
     floor    cells, and edges left with no floor on either side
     walls    every edge inside the rectangle or on its border
     objects  objects whose anchor cell is inside
   "Edges inside or on the border" are the n edges at x0..x1, y0..y1+1 and the
   w edges at x0..x1+1, y0..y1: every edge that touches a cell of the rectangle.
   An edge with floor on one side stays when floor is erased, because it is
   still that floor's wall. One with empty space on both sides is removed, so
   no wall floats in empty space.                                            */
const ERASE_MODES: EraseMode[] = ["all", "floor", "walls", "objects"];
const ERASE_EDGE_REACH = 0.2; // a click this close to an edge (in cells) picks the edge
const eraseNothing = (): EraseTargets => ({ cells: [], edges: [], objects: [] });
/** What an erase of a rectangle of cells removes: { cells: [{x,y}], edges: [{x,y,side}], objects: [ids] }. Only things that exist are listed. */
function eraseTargets(level: Level, rect: { x0: number; y0: number; x1: number; y1: number }, mode: EraseMode): EraseTargets {
  const out = eraseNothing();
  if (!level || !rect) return out;
  if (!ERASE_MODES.includes(mode)) mode = "all";
  const x0 = Math.max(0, Math.min(rect.x0, rect.x1)), x1 = Math.min(level.width - 1, Math.max(rect.x0, rect.x1));
  const y0 = Math.max(0, Math.min(rect.y0, rect.y1)), y1 = Math.min(level.height - 1, Math.max(rect.y0, rect.y1));
  if (!(x0 <= x1 && y0 <= y1)) return out;
  const inRect = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  const takeCells = mode === "all" || mode === "floor";
  if (takeCells) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (level.cells[y][x]) out.cells.push({ x, y });
  if (mode !== "objects") {
    const floorAfter = (x: number, y: number) => !!getCell(level, x, y) && !(takeCells && inRect(x, y));
    const touches = (e: Edge) => (e.side === "n" ? e.x >= x0 && e.x <= x1 && e.y >= y0 && e.y <= y1 + 1 : e.x >= x0 && e.x <= x1 + 1 && e.y >= y0 && e.y <= y1);
    for (const e of level.edges) {
      if (!touches(e)) continue;
      if (mode === "walls") { out.edges.push({ x: e.x, y: e.y, side: e.side }); continue; }
      const [ax, ay] = e.side === "n" ? [e.x, e.y - 1] : [e.x - 1, e.y]; // the cell on the other side from (e.x, e.y)
      if (!floorAfter(ax, ay) && !floorAfter(e.x, e.y)) out.edges.push({ x: e.x, y: e.y, side: e.side });
    }
    out.edges.sort((a, b) => a.y - b.y || a.x - b.x || (a.side < b.side ? -1 : a.side > b.side ? 1 : 0));
  }
  if (mode === "all" || mode === "objects") for (const o of level.objects) if (inRect(o.x, o.y)) out.objects.push(o.id);
  return out;
}
/**
 * What one click of the Erase tool removes: the topmost thing under the pointer. hit = { wx, wy } is the pointer in cell units
 * (3.5, 3.5 is the middle of cell 3, 3). An object comes first, then the closest wall, door, window or secret door within
 * ERASE_EDGE_REACH of the pointer, then the floor. Removing a floor cell follows the "floor" rule, so a wall that would be
 * left in empty space goes with it.
 */
function eraseTargetAt(level: Level, hit: { wx: number; wy: number }): EraseTargets {
  if (!level || !hit || !Number.isFinite(hit.wx) || !Number.isFinite(hit.wy)) return eraseNothing();
  const x = Math.floor(hit.wx), y = Math.floor(hit.wy), fx = hit.wx - x, fy = hit.wy - y;
  const o = inBounds(level, x, y) ? objectAt(level, x, y) : null;
  if (o) return { cells: [], edges: [], objects: [o.id] };
  const near = ([
    { x, y, side: "n", dist: fy }, { x, y: y + 1, side: "n", dist: 1 - fy },
    { x, y, side: "w", dist: fx }, { x: x + 1, y, side: "w", dist: 1 - fx },
  ] as NearestEdge[]).filter((c) => c.dist <= ERASE_EDGE_REACH && edgeValid(level, c.x, c.y, c.side) && getEdge(level, c.x, c.y, c.side)).sort((a, b) => a.dist - b.dist);
  if (near.length) return { cells: [], edges: [{ x: near[0].x, y: near[0].y, side: near[0].side }], objects: [] };
  if (getCell(level, x, y)) return eraseTargets(level, { x0: x, y0: y, x1: x, y1: y }, "floor");
  return eraseNothing();
}
const eraseIsEmpty = (t: EraseTargets | null | undefined): boolean => !t || (!t.cells.length && !t.edges.length && !t.objects.length);

/* ---- canonical(): one function defines the saved shape -----------------
   Used by serialize() (in-memory map to plain JSON) and by migrate() (after
   version upgrades). It fills defaults, drops invalid entries and fixes key
   order, so save -> load -> save is byte-identical.                        */
function canonical(m: LooseSave, warnings?: string[]): GridMap {
  const warn = (msg: string) => { if (warnings) warnings.push(msg); };
  const str = <D extends string | null>(v: unknown, d: D): string | D => (typeof v === "string" ? v : d);
  const int = (v: LooseSave, d: number): number => (Number.isFinite(+v) && v !== null && v !== "" ? Math.round(+v) : d);
  const numOrNull = (v: LooseSave): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(+v) ? null : +v);
  if (m.settingId && !SETTING_BY_ID[m.settingId]) warn('Unknown setting "' + m.settingId + '", using Dungeon.');
  const out: GridMap = {
    schemaVersion: SCHEMA_VERSION,
    id: str(m.id, "") || uid("map"),
    name: str(m.name, "") || "Untitled map",
    settingId: SETTING_BY_ID[m.settingId] ? m.settingId : SETTINGS[0].settingId,
    gridFeetPerCell: Number.isFinite(+m.gridFeetPerCell) && +m.gridFeetPerCell > 0 ? +m.gridFeetPerCell : GRID_FEET,
    seed: typeof m.seed === "string" && m.seed ? m.seed : null,
    levels: [],
  };
  const seenIds = new Set();
  const freshId = (id: unknown, prefix: string): string => {
    let v = str(id, "");
    if (!v || seenIds.has(v)) v = uid(prefix);
    seenIds.add(v); return v;
  };
  const levels = Array.isArray(m.levels) && m.levels.length ? m.levels : [makeLevel({ name: getSetting(out.settingId).firstLevelName })];
  for (const L of levels) {
    const width = clamp(int(L.width, DEFAULT_SIZE), 1, MAX_SIZE), height = clamp(int(L.height, DEFAULT_SIZE), 1, MAX_SIZE);
    const level: Level = {
      id: freshId(L.id, "lvl"), name: str(L.name, "") || "Level", elevation: Number.isFinite(+L.elevation) ? +L.elevation : 0,
      width, height, cells: [], edges: [], objects: [],
      lighting: {
        ambient: numOrNull(L.lighting && L.lighting.ambient),
        fogColor: L.lighting && typeof L.lighting.fogColor === "string" ? L.lighting.fogColor : null,
        fogDensity: numOrNull(L.lighting && L.lighting.fogDensity),
        openSky: L.lighting && typeof L.lighting.openSky === "boolean" ? L.lighting.openSky : null,
      },
    };
    for (let y = 0; y < height; y++) {
      const src = Array.isArray(L.cells) && Array.isArray(L.cells[y]) ? L.cells[y] : [];
      const row: (Cell | null)[] = [];
      for (let x = 0; x < width; x++) {
        const c = src[x];
        if (!c || typeof c !== "object" || typeof c.terrainId !== "string") { row.push(null); continue; }
        const t = TERRAIN_BY_ID[c.terrainId] || { passable: true, difficult: false };
        row.push({
          terrainId: c.terrainId,
          passable: typeof c.passable === "boolean" ? c.passable : t.passable,
          difficult: typeof c.difficult === "boolean" ? c.difficult : t.difficult,
          note: str(c.note, ""),
        });
      }
      level.cells.push(row);
    }
    const edgeSeen = new Map<string, Edge>();
    for (const e of Array.isArray(L.edges) ? L.edges : []) {
      if (!e || !EDGE_TYPES.includes(e.type)) continue; // "none" and unknown types are simply absent
      const x = int(e.x, -1), y = int(e.y, -1);
      if (!edgeValid(level, x, y, e.side)) { warn("Dropped an edge outside the level."); continue; }
      edgeSeen.set(edgeKey(x, y, e.side), makeEdge(x, y, e.side, e.type, e.state, str(e.variant, null)));
    }
    level.edges = [...edgeSeen.values()].sort((a, b) => a.y - b.y || a.x - b.x || (a.side < b.side ? -1 : a.side > b.side ? 1 : 0));
    for (const o of Array.isArray(L.objects) ? L.objects : []) {
      if (!o || typeof o.typeId !== "string") continue;
      const ce = CATALOG_BY_ID[o.typeId];
      if (!ce) warn('Unknown object type "' + o.typeId + '" kept as a placeholder.');
      const p = o.props && typeof o.props === "object" ? o.props : {};
      const obj: MapObject = {
        id: freshId(o.id, "obj"), typeId: o.typeId,
        x: int(o.x, 0), y: int(o.y, 0),
        rotation: ((Math.round(int(o.rotation, 0) / 90) * 90) % 360 + 360) % 360,
        w: clamp(int(o.w, ce ? ce.footprint[0] : 1), 1, 20), h: clamp(int(o.h, ce ? ce.footprint[1] : 1), 1, 20),
        props: Object.assign({ // known keys first, then any extra keys kept for forward compatibility
          locked: !!p.locked, trapDC: numOrNull(p.trapDC), label: str(p.label, ""),
          linkedLevelId: str(p.linkedLevelId, null), linkedObjectId: str(p.linkedObjectId, null),
        }, Object.fromEntries(Object.entries(p).filter(([k]) => !["locked", "trapDC", "label", "linkedLevelId", "linkedObjectId"].includes(k)))),
      };
      level.objects.push(clampObject(level, obj));
    }
    out.levels.push(level);
  }
  return out;
}

/** In-memory map -> plain canonical object ready for JSON.stringify. */
const serialize = (map: GridMap): GridMap => canonical(map);

/* ---- migrate(): keeps older saves loading ------------------------------
   MIGRATIONS[n] upgrades a raw save from schema n to n + 1. Add one entry
   per schema bump; never edit an old one.                                 */
const MIGRATIONS: Record<number, (m: LooseOldSave) => LooseOldSave> = {
  // v0 = unversioned pre-release drafts: a single `level`, doors with a boolean `open`.
  0: (m) => {
    if (!Array.isArray(m.levels) && m.level) { m.levels = [m.level]; delete m.level; }
    for (const L of m.levels || []) {
      for (const e of L.edges || []) {
        if (e && e.type === "door" && e.state == null) e.state = e.open ? "open" : "closed";
        if (e) delete e.open;
      }
    }
    if (m.gridFeetPerCell == null) m.gridFeetPerCell = GRID_FEET;
    return m;
  },
  // v1 -> v2: maps remember the seed of their generated layout (hand-built maps have none),
  // and each level can say whether it is open to the sky in first person.
  1: (m) => {
    if (m.seed === undefined) m.seed = null;
    for (const L of m.levels || []) { L.lighting = L.lighting || {}; if (L.lighting.openSky === undefined) L.lighting.openSky = null; }
    return m;
  },
};
function migrate(raw: unknown, warnings?: string[]): GridMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("This file is not a map: expected a JSON object.");
  let m: LooseOldSave = clone(raw);
  let v = Number.isInteger(m.schemaVersion) ? m.schemaVersion : 0;
  if (v > SCHEMA_VERSION) throw new Error("This map uses schema v" + v + ", but this build only understands up to v" + SCHEMA_VERSION + ". Open it in a newer build.");
  if (v === 0 && !m.levels && !m.level) throw new Error("This file is not a map: it has no levels.");
  while (v < SCHEMA_VERSION) {
    m = MIGRATIONS[v](m); v += 1; m.schemaVersion = v;
    if (warnings) warnings.push("Upgraded save from schema v" + (v - 1) + " to v" + v + ".");
  }
  return canonical(m, warnings);
}

/** A copy of a level that is safe to show players: no concealed traps or DM markers (catalog dmOnly),
    no DM labels or cell notes, and secret doors drawn as plain wall. Creatures are left out unless opts.creatures is true; a kept
    creature keeps its automatic label ("Goblin 3"), and a label the DM wrote is cut to its closing number. Never changes the level it is given. */
function playerView(level: Level, opts?: { creatures?: boolean }): Level {
  const objects: MapObject[] = [], keep = !!(opts && opts.creatures);
  for (const o of level.objects) {
    const ce = CATALOG_BY_ID[o.typeId];
    if (ce && (ce.dmOnly || (ce.creature && !keep))) continue;
    let label = "";
    if (ce && ce.creature) {
      const s = (o.props && o.props.label) || "", n = /(\d+)\s*$/.exec(s);
      label = isAutoLabel(o.typeId, s) ? s : n ? n[1] : "";
    }
    objects.push(Object.assign({}, o, { props: Object.assign({}, o.props, { label }) }));
  }
  const edges = level.edges.map((e) => (e.type === "secret" ? makeEdge(e.x, e.y, e.side, "wall") : Object.assign({}, e)));
  const cells = level.cells.map((row) => row.map((c) => (c ? Object.assign({}, c, { note: "" }) : c)));
  return Object.assign({}, level, { cells, edges, objects });
}

/** Round-trip check: serialize -> JSON -> migrate -> serialize must be identical. */
function roundTripOk(map: GridMap): boolean {
  const a = JSON.stringify(serialize(map));
  const b = JSON.stringify(serialize(migrate(JSON.parse(a))));
  return a === b;
}

const Model = {
  SCHEMA_VERSION, GRID_FEET, TERRAINS, TERRAIN_BY_ID, SETTINGS, SETTING_BY_ID, CATALOG, CATALOG_BY_ID, CATEGORIES,
  getSetting, catalogFor, makeCell, makeLevel, makeMap, makeObject, inBounds, getCell, getEdge, setEdge,
  nearestEdge, edgeValid, effSize, objectAt, findObject, clampObject, feetBetween, measureSquares, measureFeet, radiusCells, ERASE_MODES, eraseTargets, eraseTargetAt, eraseIsEmpty, canonical, serialize, migrate, roundTripOk,
  edgeBlocksSight, edgeBlocksMove, castRay, flicker, levelBelow, locateObject, isConnector, COUNTERPART, playerView, creatureLabel, isAutoLabel,
};

export { canonical, castRay, CATALOG, CATALOG_BY_ID, catalogFor, CATEGORIES, cellsEqual, clamp, clampObject, clone, COUNTERPART, creatureLabel, DEFAULT_SIZE, DOOR_STATES, DOOR_VARIANTS, EDGE_TYPES, edgeBlocksMove, edgeBlocksSight, edgeKey, edgesEqual, edgeValid, effSize, ERASE_MODES, eraseIsEmpty, eraseTargetAt, eraseTargets, feetBetween, findObject, flicker, getCell, getEdge, getSetting, GRID_FEET, inBounds, isAutoLabel, isConnector, levelBelow, locateObject, makeCell, makeEdge, makeLevel, makeMap, makeObject, MAX_SIZE, measureFeet, measureSquares, migrate, Model, nearestEdge, objectAt, objectLayer, playerView, radiusCells, roundTripOk, SCHEMA_VERSION, serialize, setEdge, SETTING_BY_ID, SETTING_GROUPS, SETTINGS, TERRAIN_BY_ID, TERRAINS, uid, VOID_BRUSH, WINDOW_VARIANTS };
