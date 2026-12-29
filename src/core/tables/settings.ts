import type { Setting } from "../types";

// A setting row before the module adds `group` and `kin` to it (the block that follows the table does that).
type SettingSeed = Omit<Setting, "group" | "kin">;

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
    lighting: { ambient: 0.9, fogColor: "#bcd6e4", fogDensity: 0.04 }, ambience: ["sea"],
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
    lighting: { ambient: 0.35, fogColor: "#0d1a22", fogDensity: 0.06 }, ambience: ["sea"],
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
    lighting: { ambient: 0.8, fogColor: "#aab8c4", fogDensity: 0.03 }, ambience: ["sea", "dry"],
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

export { SETTINGS, SETTING_GROUPS };
