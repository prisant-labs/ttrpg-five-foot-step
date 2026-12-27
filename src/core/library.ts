import type { EdgeSide, EdgeType, LibraryApi, Prebuilt, PrebuiltDef, Level } from "./types";
import { CATALOG_BY_ID, clone, edgeValid, effSize, makeCell, makeLevel, makeObject, setEdge } from "./model";

/* ======================================================================
   SECTION: LIBRARY (prebuilt rooms and scenes)
   A prebuilt is a short recipe, not stored geometry: it is built into
   ordinary cells, edges and objects when stamped, so everything stays
   editable and saves need no new schema. The generators place the same
   prebuilts as sites, and the editor's Prebuilt tool stamps them by hand.

   Recipe steps, separated by ";" (x, y from the top-left of the prebuilt):
     F x0 y0 x1 y1 terrain     fill floor ("@" = the map's own ground)
     W x0 y0 x1 y1             walls round a rectangle
     L x y side len [type]     a run of wall (or window, secret) along one side
     D x y side [variant] [state]   door on one side of a cell
     N x y side                window        S x y side   secret door
     X x y side                gap: remove whatever is on that edge
     typeId x y [rot] [words]  an object; words: "locked", "dc14", else its label
   ====================================================================== */
// What a recipe step sets on an edge: its type, and for a door its variant and state.
type EdgePatch = { type: EdgeType | "none"; variant?: string; state?: string };
const Library: LibraryApi = (() => {
  const P = (id: string, name: string, group: string, w: number, h: number, ops: string): PrebuiltDef => ({ id, name, group, w, h, ops });
  const GROUPS: string[] = ["Rooms", "Dungeon", "Buildings", "Outdoors", "Nature"];
  // The round floor of the three tower rooms, 8 by 8, with its wall and a double door in the south
  const ROUND = (floor: string) => "F 2 0 5 7 " + floor + "; F 1 1 6 6 " + floor + "; F 0 2 7 5 " + floor + "; L 2 0 n 4; L 1 1 n 1; L 6 1 n 1; L 0 2 n 1; L 7 2 n 1; L 2 7 s 4; L 1 6 s 1; L 6 6 s 1; L 0 5 s 1; L 7 5 s 1; L 0 2 w 4; L 1 1 w 1; L 1 6 w 1; L 2 0 w 1; L 2 7 w 1; L 7 2 e 4; L 6 1 e 1; L 6 6 e 1; L 5 0 e 1; L 5 7 e 1; D 3 7 s double; D 4 7 s double; ";
  // The three sewer rooms, 7 by 6, on the plan of pump_house: a channel in columns 2 and 3 with a brick crossing, a door in the west and a gap north and south
  const CHANNEL = "F 0 0 6 5 brick; F 2 0 3 5 water; F 2 3 3 3 brick; W 0 0 6 5; D 0 3 w iron; X 2 0 n; X 3 0 n; X 2 5 s; X 3 5 s; ";
  // The three desert rooms, 9 by 7: sand with a paved way down the middle, walls, and a gap of three squares in the middle of the north and south sides
  const DESERT = "F 0 0 8 6 sand; F 3 0 5 6 stone; W 0 0 8 6; X 3 0 n; X 4 0 n; X 5 0 n; X 3 6 s; X 4 6 s; X 5 6 s; ";
  // The three cave rooms, 8 by 8: rock walls, a gravel way from west to east, and an opening of two squares at each end of it
  const CAVE = "F 0 0 7 7 cave; F 0 3 7 4 gravel; W 0 0 7 7; X 0 3 w; X 0 4 w; X 7 3 e; X 7 4 e; ";
  // The frozen cache, 7 by 6: walls, snow with a patch of bare ice, and a door in the south. The camp and the lake have no walls
  const CACHE = "F 0 0 6 5 snow; F 2 2 4 3 ice; W 0 0 6 5; D 3 5 s; ";
  const PREFABS: PrebuiltDef[] = [
    // ---- Rooms
    P("bedroom", "Bedroom", "Rooms", 5, 4, "F 0 0 4 3 wood_planks; W 0 0 4 3; D 2 3 s; N 2 0 n; bed 0 0; wardrobe 3 0; chest 0 3; rug 1 1 90; candles 4 3"),
    P("tavern_hall", "Tavern common room", "Rooms", 9, 7, "F 0 0 8 6 wood_planks; W 0 0 8 6; D 4 6 s double; N 1 6 s; N 7 6 s; N 0 3 w; counter 0 0; keg_rack 4 0; fireplace 7 0; npc 1 1 0 Barkeep; round_table 1 2; stool 0 2; stool 3 3; stool 1 4; round_table 5 3; stool 7 3; stool 4 4; stool 5 5; stool 6 2; barrel 8 2"),
    P("kitchen", "Kitchen", "Rooms", 5, 5, "F 0 0 4 4 stone; W 0 0 4 4; D 2 4 s; N 4 2 e; fireplace 0 0; cauldron 2 0; cupboard 4 0; table 1 2; stool 3 2; sacks 0 3; sacks 0 4; barrel 4 3; barrel 4 4"),
    P("library", "Library", "Rooms", 7, 5, "F 0 0 6 4 wood_planks; W 0 0 6 4; D 3 4 s; N 0 2 w; bookshelf 0 0; bookshelf 2 0; bookshelf 4 0; bookshelf 6 1 90; desk 1 2; stool 1 3; round_rug 3 2; lectern 5 3; candles 0 4; candles 6 4"),
    P("smithy", "Smithy", "Rooms", 6, 5, "F 0 0 5 4 stone; W 0 0 5 4; D 3 4 s double; N 5 2 e; forge 0 0; anvil 2 2; workbench 3 0; barrel 5 0; weapon_rack 0 3 90; trough 4 3; crate 5 4"),
    P("shrine_room", "Shrine", "Rooms", 5, 7, "F 0 0 4 6 marble; F 2 1 2 6 carpet; W 0 0 4 6; D 2 6 s double; altar 1 0; candles 0 0; statue 4 0; brazier 0 2; brazier 4 2; bench 0 3; bench 3 3; bench 0 5; bench 3 5; basin 4 6"),
    P("throne_room", "Throne room", "Rooms", 9, 9, "F 0 0 8 8 stone; F 4 1 4 8 carpet; W 0 0 8 8; D 4 8 s double; throne 4 0; brazier 3 0; brazier 5 0; banner 0 0; banner 8 0; banner 0 4; banner 8 4; pillar 2 2; pillar 6 2; pillar 2 5; pillar 6 5; npc 4 1 0 The ruler; monster_spawn 3 7 0 Royal guard"),
    P("barracks", "Barracks", "Rooms", 7, 5, "F 0 0 6 4 stone; W 0 0 6 4; D 3 4 s; bunk_bed 0 0; bunk_bed 2 0; bunk_bed 4 0; bunk_bed 6 0; chest 1 1; chest 5 1; weapon_rack 0 3; table 4 3; stool 4 2; stool 6 3"),
    P("storeroom", "Storeroom", "Rooms", 4, 4, "F 0 0 3 3 stone; W 0 0 3 3; D 1 3 s; crate 0 0; crate 1 0; crate 0 1; barrel 3 0; barrel 3 1; sacks 0 2; sacks 3 3"),
    P("guard_post", "Guard post", "Rooms", 4, 4, "F 0 0 3 3 stone; W 0 0 3 3; D 1 3 s; D 3 1 e; N 0 1 w; weapon_rack 0 0; stool 2 0; lever 3 0; table 1 1; stool 2 2; brazier 0 3; monster_spawn 3 3 0 Guards"),
    P("wizard_study", "Wizard's study", "Rooms", 6, 6, "F 0 0 5 5 wood_planks; W 0 0 5 5; D 3 5 s; N 0 2 w; N 5 2 e; bookshelf 0 0; bookshelf 2 0; desk 4 0; stool 4 1; ritual_circle 2 2; candles 0 3; lectern 5 3; crystal 0 5; candles 5 5"),
    P("alchemist", "Alchemist's lab", "Rooms", 5, 5, "F 0 0 4 4 tile; W 0 0 4 4; D 2 4 s; N 0 2 w; alchemy_table 0 0; alchemy_table 3 0; candles 0 2; cauldron 2 2; cupboard 4 2; cupboard 4 3; bookshelf 0 3 90; acid_pool 1 3 0 dc12 Spill; cage 4 4"),
    // ---- Dungeon
    P("prison", "Cell block", "Dungeon", 7, 5, "F 0 0 6 4 stone; W 0 0 6 4; L 0 2 n 6; L 2 0 w 2; L 4 0 w 2; L 6 0 w 2; D 0 2 n portcullis; D 2 2 n portcullis; D 4 2 n portcullis locked; D 0 3 w iron; bedroll 0 0; shackles 1 0; monster_spawn 2 0 0 Prisoner; shackles 3 0; bones 2 1; bedroll 5 0; lever 6 0; table 5 3; stool 5 4; torch 3 4"),
    P("vault", "Treasure vault", "Dungeon", 5, 5, "F 0 0 4 4 stone; W 0 0 4 4; D 2 4 s iron locked; chest 0 0 0 locked; chest 4 0 0 locked; treasure_pile 2 0; treasure_pile 1 1; treasure_pile 3 1; treasure 2 1; pedestal 2 2; arrow_trap 0 3 0 dc14; pressure_plate 2 3 0 dc15"),
    P("crypt_chamber", "Crypt chamber", "Dungeon", 7, 5, "F 0 0 6 4 stone; W 0 0 6 4; D 3 4 s iron; urn 0 0; sarcophagus 1 0; sarcophagus 3 0; sarcophagus 5 0; urn 6 0; coffin 0 2; coffin 6 2; bones 2 2; monster_spawn 3 2 0 Restless dead; candles 2 3; candles 4 3; cobweb 0 4 270; cobweb 6 4 180"),
    P("trap_corridor", "Trapped corridor", "Dungeon", 9, 1, "F 0 0 8 0 stone; L 0 0 n 9; L 0 0 s 9; pressure_plate 2 0 0 dc13; arrow_trap 4 0 0 dc14; pit 6 0 0 dc12; glyph 8 0 0 dc15"),
    P("ritual_chamber", "Ritual chamber", "Dungeon", 7, 7, "F 0 0 6 6 stone; W 0 0 6 6; D 3 6 s double; pillar 0 0; pillar 6 0; pillar 0 6; pillar 6 6; altar 2 0; boss 3 1 0 Cult leader; candles 1 1; candles 5 1; ritual_circle 2 2; bloodstain 4 3; monster_spawn 4 4 0 Cultists; candles 1 5; candles 5 5"),
    P("sewer_junction", "Sewer junction", "Dungeon", 7, 7, "F 0 0 6 6 brick; F 3 0 3 6 water; F 0 3 6 3 water; F 1 3 1 3 wood_planks; F 5 3 5 3 wood_planks; F 3 1 3 1 wood_planks; F 3 5 3 5 wood_planks; W 0 0 6 6; X 3 0 n; X 3 6 s; X 0 3 w; X 6 3 e; cobweb 0 0; barrel 6 0; nest 0 6; bones 6 6; poison_gas 5 5 0 dc12"),
    P("pit_bridge", "Chasm crossing", "Dungeon", 5, 7, "F 0 0 4 6 stone; W 0 0 4 6; X 2 0 n; X 2 6 s; chasm 0 3 90; chasm 3 3 90; bridge 2 2; torch 0 0; torch 4 6"),
    P("dragon_lair", "Dragon's hoard", "Dungeon", 9, 7, "F 0 0 8 6 cave; stalagmite 0 0; stalagmite 8 0; stalagmite 0 6; stalagmite 8 6; bones 1 1; crystal 7 1; treasure_pile 3 2; treasure_pile 4 2; chest 5 2 0 locked; treasure_pile 4 3; treasure_pile 5 3; treasure_pile 3 4; boss 4 4 0 The dragon; fire 1 5 0 dc13; bones 7 5"),
    P("mausoleum", "Mausoleum", "Dungeon", 5, 5, "F 0 0 4 4 marble; W 0 0 4 4; D 2 4 s iron locked; urn 0 0; sarcophagus 2 0; urn 4 0; statue 0 2; monster_spawn 2 2 0 Wight; statue 4 2; bones 3 3; candles 0 4; candles 4 4"),
    // ---- Buildings
    P("cottage", "Cottage", "Buildings", 6, 5, "F 0 0 5 4 wood_planks; W 0 0 5 4; D 2 4 s; N 0 2 w; N 5 2 e; N 3 0 n; bed 0 0; chest 1 0; fireplace 4 0; round_rug 1 2; table 3 2; stool 3 3; stool 5 3; cupboard 0 4"),
    P("shop", "Shop", "Buildings", 6, 5, "F 0 0 5 4 wood_planks; W 0 0 5 4; D 2 4 s; N 4 4 s; cupboard 0 0; npc 1 0 0 Shopkeeper; cupboard 2 0; barrel 4 0; crate 5 0; counter 0 1; crate 5 1; sacks 5 3; chest 5 4 0 locked"),
    P("stable", "Stable", "Buildings", 7, 5, "F 0 0 6 4 straw; W 0 0 6 4; X 1 4 s; X 2 4 s; X 4 4 s; X 5 4 s; L 2 0 w 3 window; L 4 0 w 3 window; L 6 0 w 3 window; trough 0 0; trough 2 0; trough 4 0; hay_bale 6 0; hay_bale 6 1; sacks 6 2; npc 6 4 0 Stable hand"),
    P("barn", "Barn", "Buildings", 7, 6, "F 0 0 6 5 straw; W 0 0 6 5; D 3 5 s double; N 0 2 w; N 6 2 e; hay_bale 0 0; hay_bale 1 0; hay_bale 0 1; hay_bale 5 0; hay_bale 6 0; cart 2 1; barrel 0 3; trough 0 4 90; sacks 6 4; crate 5 5; sacks 6 5"),
    P("chapel", "Chapel", "Buildings", 6, 9, "F 0 0 5 8 stone; F 2 1 3 8 carpet; W 0 0 5 8; D 2 8 s double; N 0 2 w; N 0 5 w; N 5 2 e; N 5 5 e; statue 0 0; candles 1 0; altar 2 0; candles 4 0; statue 5 0; bench 0 3; bench 4 3; bench 0 5; bench 4 5; bench 0 7; bench 4 7; basin 5 8"),
    P("watchtower", "Watchtower", "Buildings", 4, 4, "F 0 0 3 3 stone; W 0 0 3 3; D 1 3 s iron; N 0 1 w; N 3 1 e; N 1 0 n; brazier 0 0; weapon_rack 2 0; stool 1 2; table 2 2; barrel 0 3; monster_spawn 3 3 0 Lookout"),
    P("ruined_house", "Ruined house", "Buildings", 6, 5, "F 0 0 5 4 rubble; F 1 1 4 3 stone; L 0 0 n 4; L 0 0 w 3; L 5 2 e 3; L 2 4 s 4; cobweb 0 0; rocks 5 0; table 1 1; bones 3 2; chest 4 3 0 locked; brambles 0 4 0 dc10"),
    P("war_tent", "Command tent", "Buildings", 6, 5, "F 0 0 5 4 @; F 0 0 5 3 straw; W 0 0 5 3; X 2 3 s; X 3 3 s; banner 0 0; candles 2 0; boss 3 0 0 The commander; banner 5 0; stool 1 1; table 2 1 0 Battle map; stool 4 1; bedroll 5 1; weapon_rack 0 3; chest 5 3 0 locked War chest; banner 0 4; brazier 1 4; brazier 4 4; banner 5 4"),
    // ---- Outdoors
    P("campsite", "Campsite", "Outdoors", 5, 5, "F 0 0 4 4 @; tent 0 0; tent 3 0; campfire 2 2; bedroll 0 3; log 1 3; log 3 3 90; sacks 4 3; crate 4 4"),
    P("stone_circle", "Stone circle", "Outdoors", 7, 7, "F 0 0 6 6 @; obelisk 3 0; obelisk 5 1; obelisk 6 3; obelisk 5 5; obelisk 3 6; obelisk 1 5; obelisk 0 3; obelisk 1 1; ritual_circle 2 2; note_pin 4 4 0 Old magic"),
    P("graveyard_plot", "Graveyard plot", "Outdoors", 7, 6, "F 0 0 6 5 @; fence 0 0; fence 2 0; fence 4 0; statue 6 0; gravestone 1 1; gravestone 3 1; gravestone 5 1; gravestone 1 3; gravestone 3 3; gravestone 5 3; flowers 2 4; candles 4 4; fence 0 5; fence 4 5; dead_tree 6 5"),
    P("market_row", "Market row", "Outdoors", 8, 4, "F 0 0 7 3 cobblestone; market_stall 0 0; crate 2 0; market_stall 3 0; barrel 5 1; market_stall 6 0; npc 4 2 0 Merchant; street_lamp 0 3; crate 2 3; sacks 5 3; bench 6 3"),
    P("well_square", "Well square", "Outdoors", 5, 5, "F 0 0 4 4 cobblestone; street_lamp 0 0; bench 1 0; flowers 4 0; well 2 2; signpost 0 4; bench 2 4; street_lamp 4 4"),
    P("farm_field", "Fenced field", "Outdoors", 8, 6, "F 0 0 7 5 farmland; fence 0 0; fence 2 0; fence 4 0; fence 6 0; scarecrow 4 2; sacks 0 3; hay_bale 7 3; fence 0 5; fence 2 5; fence 6 5"),
    P("fountain_plaza", "Fountain plaza", "Outdoors", 6, 6, "F 0 0 5 5 tile; hedge 0 0; flowers 2 0; hedge 4 0; bench 0 2 90; fountain 2 2; bench 5 2 90; hedge 0 5; street_lamp 2 5; flowers 3 5; hedge 4 5"),
    P("garden", "Walled garden", "Outdoors", 6, 6, "F 0 0 5 5 grass; hedge 0 0; hedge 2 0; hedge 4 0; hedge 0 1 90; hedge 0 3 90; hedge 5 1 90; hedge 5 3 90; hedge 0 5; hedge 4 5; flowers 1 1; bench 3 1; statue 2 2; bush 1 3; tree 3 3; flowers 1 4; flowers 4 4"),
    P("drill_yard", "Drill yard", "Outdoors", 7, 5, "F 0 0 6 4 dirt; weapon_rack 0 0; fence 2 0; fence 4 0; hay_bale 6 0; training_dummy 1 1; training_dummy 3 1; training_dummy 5 1; archery_target 0 4; archery_target 3 4; archery_target 6 4"),
    P("bandit_ambush", "Road ambush", "Outdoors", 9, 5, "F 0 0 8 4 @; F 0 1 8 3 dirt; tree 0 0; bush 1 0; monster_spawn 2 0 0 Archers; log 4 1 90; rocks 4 3; cart 6 1 90; bear_trap 2 2 0 dc13; crate 7 3; monster_spawn 3 4 0 Bandits; bush 5 4; tree 7 4"),
    P("ruin_temple", "Ruined temple", "Outdoors", 9, 7, "F 0 0 8 6 rubble; F 1 1 7 5 stone; F 3 1 5 5 marble; L 0 0 n 5; L 0 0 w 4; L 8 3 e 4; L 4 6 s 5; pillar 1 1; altar 3 1; pillar 7 1; collapsing_floor 2 2 0 dc13; statue 4 3; treasure 5 3 0 Offering; bones 2 4; boulder 6 4; pillar 1 5; monster_spawn 4 5 0 Guardians; rocks 0 6"),
    // ---- Nature
    P("cave_mouth", "Cave mouth", "Nature", 5, 4, "F 0 0 4 3 cave; boulder 0 0; boulder 3 0; note_pin 2 1 0 Cave mouth; bones 1 2; rocks 4 2; rocks 0 3; torch 3 3"),
    P("oasis", "Oasis", "Nature", 7, 6, "F 0 0 6 5 sand; F 2 1 4 4 shallows; F 1 2 1 3 shallows; F 5 2 5 3 shallows; F 3 2 3 3 water; palm_tree 0 0; reeds 1 1; palm_tree 6 1; bush 0 3; lily_pads 3 3; rocks 6 4; reeds 5 4; palm_tree 1 5; palm_tree 5 5"),
    P("pond", "Pond", "Nature", 6, 5, "F 0 0 5 4 @; F 1 1 4 3 shallows; F 2 1 3 3 water; flowers 4 0; rocks 5 0; reeds 0 1; lily_pads 3 1; lily_pads 2 2; reeds 5 3; log 0 4"),
    P("lava_vent", "Lava vent", "Nature", 5, 5, "F 0 0 4 4 basalt; F 1 1 3 3 ash; rocks 0 0; stalagmite 4 0; lava 2 1; lava 1 2; lava 2 2; lava 3 2; lava 2 3; geyser 4 2 0 dc13; fire 0 4 0 dc12; rocks 4 4"),
    P("frozen_pond", "Frozen pond", "Nature", 6, 5, "F 0 0 5 4 snow; F 1 1 4 3 ice; ice_block 0 0; pine_tree 5 0; thin_ice 3 1 0 dc13; thin_ice 2 2 0 dc13; bones 4 3; log 0 4; ice_block 5 4"),
    P("mine_entrance", "Mine entrance", "Nature", 5, 5, "F 0 0 4 4 cave; ore_pile 0 0; rail_track 2 0; ore_pile 4 0; ore_pile 0 1; note_pin 3 1 0 Mine adit; rail_track 2 2; lantern 1 3; crate 4 3; signpost 0 4; mine_cart 2 4; barrel 4 4"),
    P("mushroom_ring", "Fairy ring", "Nature", 5, 5, "F 0 0 4 4 moss; flowers 0 0; mushrooms 2 0; mushrooms 1 1; mushrooms 3 1; mushrooms 0 2; note_pin 2 2 0 Fairy ring; mushrooms 4 2; mushrooms 1 3; mushrooms 3 3; mushrooms 2 4; flowers 4 4"),
    P("dock", "Pier", "Nature", 4, 8, "F 0 0 3 7 water; F 1 0 2 5 wood_planks; crate 1 0; rowboat 3 1; rowboat 0 2; lantern 2 5; crate 1 5; fishing_net 2 6"),
    // Rows go directly above a lane's own end marker; none above dock.
    // ---- #96 new settings: append above the end marker
    P("lair_hatchery", "Hatchery", "Dungeon", 5, 5, "F 0 0 4 4 cave; F 1 1 3 3 ash; dragon_eggs 1 1; nest 3 2; dragon_eggs 2 3; bones 0 4"),
    P("lair_bone_pit", "Bone pit", "Dungeon", 6, 5, "F 0 0 5 4 cave; F 1 1 4 3 rubble; great_skull 1 1; scorch_mark 4 0; bones 3 3; bones 0 4"),
    P("lair_hollow", "Sleeping hollow", "Dungeon", 7, 6, "F 0 0 6 5 cave; F 1 1 5 4 basalt; scorch_mark 1 1; treasure_pile 5 2; coin_scatter 4 3; boss 3 2 0 Dragon; coin_scatter 2 4"),
    P("manor_foyer", "Foyer", "Buildings", 8, 6, "F 0 0 7 5 marble; F 3 1 4 5 carpet; W 0 0 7 5; D 3 5 s double; grand_stair 2 0; portrait 0 2; tall_clock 7 0; chandelier 5 3; candelabra 1 4"),
    P("manor_gallery", "Portrait gallery", "Buildings", 9, 4, "F 0 0 8 3 wood_planks; F 1 1 7 2 carpet; W 0 0 8 3; D 0 2 w; D 8 2 e; portrait 1 0; portrait 4 0; portrait 7 0; statue 8 0; candelabra 2 3; cobweb 0 0"),
    P("manor_parlour", "Dust-sheeted parlour", "Buildings", 6, 5, "F 0 0 5 4 wood_planks; W 0 0 5 4; D 3 4 s; N 4 0 n; harpsichord 0 0; dust_sheet 0 2; dust_sheet 4 2; candelabra 5 0; cobweb 2 0; monster_spawn 3 1 0 Poltergeist"),
    P("cove_cache", "Smugglers' cache", "Outdoors", 5, 4, "F 0 0 4 3 cave; F 1 1 4 3 sand; contraband 0 0; crate 1 0; barrel 0 1; chest 4 0 0 locked; lantern 3 2; monster_spawn 2 3 0 Smugglers"),
    P("cove_wreck", "Wreck on the sand", "Outdoors", 7, 5, "F 0 0 6 4 sand; F 0 4 6 4 shallows; beached_hull 1 1; figurehead 5 2; tide_pool 1 3; anchor 6 0"),
    P("cove_lookout", "Lookout ledge", "Outdoors", 4, 4, "F 0 0 3 3 gravel; F 0 0 2 1 cave; cannon 0 0; barrel 3 0; lantern 0 3; monster_spawn 2 2 0 Pirate captain"),
    P("sky_crossing", "Rope crossing", "Nature", 7, 3, "F 0 0 0 2 stone; F 6 0 6 2 stone; F 1 1 5 1 wood_planks; mooring_post 0 0; mooring_post 6 2; rope_bridge 1 1 90; rope_bridge 2 1 90; rope_bridge 3 1 90; rope_bridge 4 1 90; rope_bridge 5 1 90"),
    P("sky_shrine", "Wind shrine", "Nature", 5, 5, "F 0 0 4 4 moss; F 1 1 3 3 stone; shrine 2 1; wind_bent_tree 0 0; floating_rock 4 2; mooring_post 0 4"),
    P("sky_mooring", "Mooring", "Nature", 4, 4, "F 0 0 3 3 grass; F 0 2 3 3 wood_planks; mooring_post 0 3; mooring_post 3 3; floating_rock 2 0; wind_bent_tree 0 0"),
    P("giants_hall_feast", "Feast table", "Rooms", 9, 6, "F 0 0 8 5 wood_planks; W 0 0 8 5; D 4 5 s wood; giant_table 2 2; giant_chair 0 2 90; giant_chair 6 2 270; giant_tankard 2 1; giant_tankard 5 4"),
    P("giants_hall_hearth", "Hearth hall", "Rooms", 7, 5, "F 0 0 6 4 stone; W 0 0 6 4; D 3 4 s wood; giant_hearth 2 0; giant_chair 0 2; bones 5 2; giant_tankard 4 3"),
    P("giants_hall_bedroom", "Giant's bedchamber", "Rooms", 7, 7, "F 0 0 6 6 straw; W 0 0 6 6; D 5 6 s wood; giant_bed 1 1; chest 5 2; treasure_pile 4 0"),
    P("fey_glade_court", "Fey court", "Nature", 7, 7, "F 0 0 6 6 moss; F 2 2 4 4 leaves; toadstool_ring 2 2; living_arch 2 5; briar_throne 3 1; moonbloom 1 4; moonbloom 5 4; obelisk 0 1; obelisk 6 1"),
    P("fey_glade_pool", "Wisp pool", "Nature", 6, 5, "F 0 0 5 4 grass; F 1 1 4 3 shallows; F 2 2 3 2 water; wisp_light 2 2; moonbloom 1 0; moonbloom 4 4; living_arch 3 0"),
    P("fey_glade_ring", "Moonlit ring", "Nature", 5, 5, "F 0 0 4 4 moss; toadstool_ring 1 1; moonbloom 0 0; moonbloom 4 4; wisp_light 0 3"),
    P("prison_guardroom", "Prison guardroom", "Dungeon", 6, 5, "F 0 0 5 4 stone; W 0 0 5 4; D 2 4 s iron; key_rack 0 1; table 2 1; chair 2 2; weapon_rack 4 0; monster_spawn 4 3 0 Guards"),
    P("prison_yard", "Exercise yard", "Dungeon", 8, 6, "F 0 0 7 5 dirt; W 0 0 7 5; D 3 5 s barred locked; stocks 1 1; well 5 1; monster_spawn 4 4 0 Prisoners"),
    P("prison_solitary", "Solitary cells", "Dungeon", 7, 3, "F 0 0 6 2 stone; W 0 0 6 2; W 1 0 1 0; W 3 0 3 0; W 5 0 5 0; D 1 0 s barred locked; D 3 0 s barred locked; D 5 0 s barred locked; D 3 2 s iron; bucket 1 0; shackles 3 0; bucket 5 0; key_rack 0 2"),
    P("lighthouse_lamp", "Lamp room", "Buildings", 5, 5, "F 0 0 4 4 stone; W 0 0 4 4; D 2 4 s double; N 2 0 n; N 4 2 e; great_lamp 1 1; telescope 4 1; lantern 0 4"),
    P("lighthouse_quarters", "Keeper's quarters", "Buildings", 6, 5, "F 0 0 5 4 wood_planks; W 0 0 5 4; D 2 4 s wood; N 2 0 n; bed 0 1; desk 3 0; chair 2 0 270; lantern 5 2"),
    P("lighthouse_landing", "Cliff landing", "Buildings", 6, 4, "F 0 0 5 3 stone; F 0 0 5 0 water; F 0 1 5 1 shallows; rowboat 0 0 90; lobster_pots 3 1; lobster_pots 4 1; signal_bell 5 3"),
    P("sunken_shrine", "Drowned shrine", "Dungeon", 7, 6, "F 0 0 6 5 marble; W 0 0 6 5; D 3 5 s iron; F 1 1 5 3 shallows; statue 3 0; giant_clam 3 2; basin 1 1; coral 5 1; kelp 0 3"),
    P("sunken_garden", "Coral garden", "Dungeon", 6, 6, "F 0 0 5 5 shallows; F 1 2 4 3 water; coral 1 1; coral 2 2; coral 4 3; kelp 4 4; kelp 0 2; giant_clam 2 4"),
    P("sunken_gallery", "Flooded gallery", "Dungeon", 9, 4, "F 0 0 8 3 marble; F 1 1 7 2 shallows; W 0 0 8 3; D 0 2 w iron; D 8 2 e iron; pillar 1 0; fallen_column 3 0; pillar 7 0; kelp 2 2; coral 6 2"),
    // ---- end #96
    // ---- #46 objects for existing settings: append above the end marker
    P("pump_house", "Sluice pump house", "Dungeon", 7, 6, "F 0 0 6 5 brick; F 2 0 3 5 water; F 2 3 3 3 brick; W 0 0 6 5; D 0 3 w iron; X 2 0 n; X 3 0 n; X 2 5 s; X 3 5 s; outfall_pipe 0 1; silt_fan 2 1; sluice_wheel 5 3; pump_cylinder 5 1; lantern 6 2"),
    P("robbed_crypt", "Robbed crypt", "Dungeon", 7, 5, "F 0 0 6 4 stone; W 0 0 6 4; D 3 4 s iron open; sarcophagus 1 0; open_sarcophagus 3 0; sarcophagus 5 0; grave_goods 2 2; monster_spawn 4 2 0 The robbed dead; bloodstain 3 3; bones 5 3; sacks 6 3 0 Dropped loot; grave_goods 5 4; lantern 1 3; cobweb 0 0"),
    P("crypt_chapel", "Crypt chapel", "Dungeon", 7, 7, "F 0 0 6 6 stone; F 3 1 3 6 carpet; W 0 0 6 6; D 3 6 s double; burial_niches 0 0; statue 3 0; burial_niches 5 0; censer 2 1; bier 3 2; censer 4 1; candles 2 3; candles 4 3; grave_goods 3 4; bench 0 4; npc 5 4 0 The last mourner; bench 0 5; bench 5 5"),
    P("sealed_crypt", "Sealed crypt", "Dungeon", 9, 5, "F 0 0 8 4 stone; W 0 0 8 4; D 0 2 w iron; L 6 0 w 5; ossuary_wall 0 0; ossuary_wall 2 0; ossuary_wall 4 0; candles 5 1; note_pin 4 1 0 The wax is fresh; sealed_slab 5 2 90; censer 5 3; burial_niches 0 4 180; burial_niches 2 4 180; burial_niches 4 4 180; bones 6 1; open_sarcophagus 8 1; monster_spawn 7 2 0 What was shut in; tracks 7 3 90; urn 8 0"),
    P("keep_great_hall", "Keep great hall", "Buildings", 10, 10, "F 0 0 9 9 stone; F 4 1 5 9 carpet; W 0 0 9 9; D 4 9 s double; D 5 9 s double; N 0 2 w; N 0 7 w; N 9 2 e; N 9 7 e; banner 2 0; throne 4 0; throne 5 0; banner 7 0; brazier 0 0; brazier 9 0; banquet_table 3 2; npc 7 2 0 The castellan; fireplace 0 4 270; pillar 1 2; pillar 8 2; banquet_table 2 4 90; banquet_table 7 4 90; bench 1 4 90; bench 1 6 90; bench 8 4 90; bench 8 6 90; chandelier 4 5; monster_spawn 9 8 0 Household guard"),
    P("keep_gatehouse", "Keep gatehouse", "Buildings", 9, 7, "F 0 0 8 6 stone; F 3 0 5 6 cobblestone; W 0 0 8 6; L 3 0 w 7; L 6 0 w 7; D 3 0 n portcullis; D 4 0 n portcullis; D 5 0 n portcullis; D 3 6 s portcullis; D 4 6 s portcullis; D 5 6 s portcullis; D 3 3 w wood open; D 6 3 w wood open; N 0 1 w; N 0 4 w; N 8 1 e; N 8 4 e; N 1 6 s; N 7 6 s; murder_hole 4 2; murder_hole 4 4; gate_winch 0 0; arrow_barrel 2 0; table 0 2; stool 0 3; weapon_rack 0 6; monster_spawn 2 4 0 Gate guard; gate_winch 7 6; arrow_barrel 6 0; bunk_bed 8 0; lever 8 3; brazier 6 6"),
    P("keep_tower_top", "Keep tower top", "Buildings", 8, 8, "F 0 0 7 7 stone; battlement_corner 0 0; battlement 1 0; battlement 2 0; battlement 3 0; battlement 4 0; battlement 5 0; battlement 6 0; battlement_corner 7 0 90; battlement 7 1 90; battlement 7 2 90; battlement 7 3 90; battlement 7 4 90; battlement 7 5 90; battlement 7 6 90; battlement_corner 7 7 180; battlement 1 7 180; battlement 2 7 180; battlement 3 7 180; battlement 4 7 180; battlement 5 7 180; battlement 6 7 180; battlement_corner 0 7 270; battlement 0 1 270; battlement 0 2 270; battlement 0 3 270; battlement 0 4 270; battlement 0 5 270; battlement 0 6 270; W 1 5 2 6; D 2 5 e wood open; lantern 1 5; catapult 3 2; signal_fire 6 1; arrow_barrel 1 1; arrow_barrel 6 4; rocks 5 3; monster_spawn 4 5 0 Lookouts"),
    P("tower_observatory", "Tower observatory", "Rooms", 8, 8, ROUND("marble") + "N 3 0 n; N 4 0 n; N 0 3 w; N 0 4 w; N 7 4 e; star_map 2 2; orrery 3 3; magic_mirror 2 0; crystal_ball 5 0; candles 1 1; telescope 6 1; book_stacks 1 6; lectern 6 6; stool 0 5; npc 6 4 0 The stargazer; book_stacks 2 7"),
    P("tower_library", "Tower library", "Rooms", 8, 8, ROUND("wood_planks") + "N 0 4 w; N 7 2 e; bookshelf 2 0; bookshelf 4 0; scroll_rack 0 2 270; scroll_rack 7 4 90; candles 1 1; book_stacks 6 1; round_rug 3 3; desk 3 3 180; chair 3 2; lectern 5 4; book_stacks 2 4; scroll_rack 1 6 180; book_stacks 6 6; stool 0 5; candles 5 7; monster_spawn 5 5 0 Books that bite"),
    P("tower_workshop", "Tower workshop", "Rooms", 8, 8, ROUND("tile") + "N 0 4 w; N 7 4 e; specimen_tank 2 0; workbench 3 0; specimen_tank 5 0; candles 1 1; cupboard 6 1; unfinished_golem 3 3; alchemy_table 0 2 270; cauldron 0 5; cage 1 6; glyph 5 3 0 dc14; book_stacks 6 6; monster_spawn 5 5 0 A finished golem; stool 2 5"),
    P("sewer_cistern", "Settling hall", "Dungeon", 7, 6, CHANNEL + "sludge_vat 0 0; pipe_manifold 4 0; scum_patch 2 1; scum_patch 3 4; floor_grate 5 2; sludge_vat 5 4"),
    P("sewer_outfall", "Grated outfall", "Dungeon", 7, 6, CHANNEL + "drain_mouth 0 1 270; channel_weir 2 1; flotsam 3 2; flotsam 2 4; floor_grate 5 2"),
    P("sewer_hideout", "Thieves' hideout", "Dungeon", 7, 6, CHANNEL + "refuse_heap 0 0; bedroll 4 0; bedroll 5 0; lantern 6 1; floor_grate 1 4; refuse_heap 4 5; crate 6 4; crate 6 5; crate 5 5"),
    P("desert_gate", "Buried gateway", "Outdoors", 9, 7, DESERT + "sand_drift 0 0; stone_stele 1 0; sand_drift 6 0; half_buried_wall 0 3; jackal_statue 2 3; jackal_statue 6 3; half_buried_wall 7 3; sand_drift 0 4 90; pot_shards 1 5; sand_drift 6 5 180"),
    P("desert_court", "Buried colonnade", "Outdoors", 9, 7, DESERT + "buried_head 0 0; broken_column 2 1; broken_column 6 1; broken_column 2 3; broken_column 6 3; broken_column 2 5; broken_column 6 5; sand_drift 7 0; pot_shards 8 2; sand_drift 0 3; pot_shards 7 4; pot_shards 1 6; sand_drift 7 6 180"),
    P("desert_dig", "Dig site", "Outdoors", 9, 7, DESERT + "F 0 1 2 4 dirt; F 6 2 7 4 gravel; half_buried_wall 0 0; tent 7 0; dig_hoist 0 2; pot_shards 2 4; crate 8 3; pot_shards 6 3; pot_shards 7 3; crate 7 6; crate 8 6; sand_drift 0 6; sand_drift 6 5"),
    P("cave_grove", "Fungus grove", "Dungeon", 8, 8, CAVE + "shelf_fungus 1 0; shelf_fungus 5 0; glow_lichen 2 1; puffballs 6 1; cave_column 1 2; puffballs 5 2; puffballs 1 5; glow_lichen 3 5; cave_column 6 5; puffballs 0 6; shelf_fungus 2 7 180; shelf_fungus 6 7 180"),
    P("cave_gallery", "Dripping gallery", "Dungeon", 8, 8, CAVE + "flowstone 1 0; flowstone 5 0; rimstone_pool 3 1; cave_column 1 2; cave_column 6 2; cave_column 1 5; cave_column 6 5; rimstone_pool 0 6; chasm 5 6 90; flowstone 2 7 180"),
    P("cave_hollow", "Webbed hollow", "Dungeon", 8, 8, CAVE + "egg_sacs 0 0; cocoon 2 0; web 4 1; egg_sacs 6 1; cocoon 7 1; web 1 2; monster_spawn 5 2 0 Spiders; cocoon 0 5; web 5 5; egg_sacs 1 6; egg_sacs 4 7; cocoon 6 7"),
    P("winter_camp", "Snowbound camp", "Outdoors", 9, 8, "F 0 0 8 7 snow; F 3 2 5 7 gravel; snow_house 0 0; woodpile 2 0; snow_house 7 0; snow_wall 0 3 270; campfire 4 3; snow_wall 8 3 90; sled 1 4; snow_drift 6 6"),
    P("winter_lake", "Fishing lake", "Outdoors", 9, 7, "F 0 0 8 6 snow; F 1 0 7 5 ice; sled 1 2 180; ice_hole 3 2; thin_ice 6 1 0 dc12; thin_ice 7 2 0 dc12; ice_hole 5 4; snow_drift 0 6; snow_drift 6 6 180"),
    P("winter_cache", "Frozen cache", "Outdoors", 7, 6, CACHE + "hide_rack 0 0; frozen_figure 3 0; hide_rack 5 0; woodpile 0 2 270; woodpile 6 2 90; snow_drift 0 5"),
    // ---- end #46
  ];
  const BY_ID: Record<string, PrebuiltDef> = Object.fromEntries(PREFABS.map((p) => [p.id, p]));
  const cache = new Map<string, Prebuilt>();

  function parse(def: PrebuiltDef, ground: string): Prebuilt {
    const cells: (string | null)[][] = []; for (let y = 0; y < def.h; y++) cells.push(new Array(def.w).fill(null));
    const edges = new Map<string, Prebuilt["edges"][number]>(), objects: Prebuilt["objects"] = [];
    const setE = (x: number, y: number, s: string, e: EdgePatch) => { const k: [number, number, EdgeSide] = s === "n" ? [x, y, "n"] : s === "s" ? [x, y + 1, "n"] : s === "w" ? [x, y, "w"] : [x + 1, y, "w"]; edges.set(k.join(","), Object.assign({ x: k[0], y: k[1], side: k[2], state: null, variant: null }, e)); };
    for (const raw of def.ops.split(";")) {
      const t = raw.trim().split(/\s+/), n = (i: number) => Number(t[i]);
      if (!t[0]) continue;
      if (t[0] === "F") { for (let y = n(2); y <= n(4); y++) for (let x = n(1); x <= n(3); x++) cells[y][x] = t[5] === "@" ? ground : t[5]; }
      else if (t[0] === "W") { for (let x = n(1); x <= n(3); x++) { setE(x, n(2), "n", { type: "wall" }); setE(x, n(4), "s", { type: "wall" }); } for (let y = n(2); y <= n(4); y++) { setE(n(1), y, "w", { type: "wall" }); setE(n(3), y, "e", { type: "wall" }); } }
      else if (t[0] === "L") { const along = t[3] === "n" || t[3] === "s"; for (let i = 0; i < n(4); i++) setE(n(1) + (along ? i : 0), n(2) + (along ? 0 : i), t[3], { type: (t[5] || "wall") as EdgeType }); }
      else if (t[0] === "D") setE(n(1), n(2), t[3], { type: "door", variant: t[4] || "wood", state: t[5] || "closed" });
      else if (t[0] === "N") setE(n(1), n(2), t[3], { type: "window" });
      else if (t[0] === "S") setE(n(1), n(2), t[3], { type: "secret" });
      else if (t[0] === "X") setE(n(1), n(2), t[3], { type: "none" });
      else {
        if (!CATALOG_BY_ID[t[0]]) throw new Error("Prebuilt " + def.id + ": unknown step " + t[0]);
        const o = makeObject(t[0], n(1), n(2), n(3) || 0); o.id = "";
        for (const w of t.slice(4)) { if (w === "locked") o.props.locked = true; else if (/^dc\d+$/.test(w)) o.props.trapDC = Number(w.slice(2)); else o.props.label = (o.props.label ? o.props.label + " " : "") + w; }
        objects.push(o);
      }
    }
    return { id: def.id, name: def.name, w: def.w, h: def.h, cells, edges: [...edges.values()], objects };
  }
  /** One quarter turn clockwise. */
  function turn(pf: Prebuilt): Prebuilt {
    const H = pf.h, W = pf.w, cells: (string | null)[][] = [];
    for (let y = 0; y < W; y++) { const row: (string | null)[] = []; for (let x = 0; x < H; x++) row.push(pf.cells[H - 1 - x][y]); cells.push(row); }
    const edges = pf.edges.map((e) => Object.assign({}, e, e.side === "n" ? { x: H - e.y, y: e.x, side: "w" } : { x: H - e.y - 1, y: e.x, side: "n" }));
    const objects = pf.objects.map((o) => { const [, eh] = effSize(o), q = clone(o); q.x = H - o.y - eh; q.y = o.x; q.rotation = (o.rotation + 90) % 360; return q; });
    return { id: pf.id, name: pf.name, w: H, h: W, cells, edges, objects };
  }
  /** A prebuilt, built and turned: { w, h, cells[y][x] (terrain id or null), edges[], objects[] }. rot = quarter turns. */
  function get(id: string, rot?: number, ground?: string): Prebuilt | null {
    const def = BY_ID[id];
    if (!def) return null;
    rot = (((rot || 0) % 4) + 4) % 4; ground = ground || "stone";
    const key = id + "|" + rot + "|" + ground;
    if (!cache.has(key)) { let pf = parse(def, ground); for (let i = 0; i < rot; i++) pf = turn(pf); cache.set(key, pf); }
    return cache.get(key)!;
  }
  /** A stand-alone level holding one prebuilt (thumbnails, previews). */
  function toLevel(pf: Prebuilt): Level {
    const L = makeLevel({ name: pf.name, width: pf.w, height: pf.h });
    for (let y = 0; y < pf.h; y++) for (let x = 0; x < pf.w; x++) if (pf.cells[y][x]) L.cells[y][x] = makeCell(pf.cells[y][x]!);
    for (const e of pf.edges) if (e.type !== "none" && edgeValid(L, e.x, e.y, e.side)) setEdge(L, e.x, e.y, e.side, e);
    pf.objects.forEach((o, i) => { const q = clone(o); q.id = "pf" + i; L.objects.push(q); });
    return L;
  }
  /** Problems in the recipes, as text. Used by the self-check and the tests. */
  function validate(): string[] {
    const out: string[] = [];
    for (const def of PREFABS) {
      let pf: Prebuilt; try { pf = get(def.id, 0, "grass")!; } catch (e) { out.push((e as Error).message); continue; }
      const used = new Set<string>();
      for (const o of pf.objects) {
        const [ew, eh] = effSize(o), en = CATALOG_BY_ID[o.typeId];
        for (let y = o.y; y < o.y + eh; y++) for (let x = o.x; x < o.x + ew; x++) {
          if (x < 0 || y < 0 || x >= pf.w || y >= pf.h || !pf.cells[y][x]) out.push(def.id + ": " + o.typeId + " is off the floor at " + x + "," + y);
          else if (en.sprite3d.kind !== "floor") { if (used.has(x + "," + y)) out.push(def.id + ": two standing objects share " + x + "," + y); used.add(x + "," + y); }
        }
        if (en.connector) out.push(def.id + ": holds a connector, which would be left unlinked");
      }
      for (const e of pf.edges) if (e.x < 0 || e.y < 0 || e.x > pf.w || e.y > pf.h) out.push(def.id + ": an edge is outside the prebuilt");
    }
    return out;
  }
  return { PREFABS, GROUPS, BY_ID, get, toLevel, validate };
})();

export { Library };
