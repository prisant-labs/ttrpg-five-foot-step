// Words that a game master may type for a piece or a room whose name, tooltip and setting do not hold them. The two searches of the
// library find them by the start of a word, so "ruins" also answers "ruin". They are shown nowhere.

const ROWS: [words: string, pieces: string, rooms: string][] = [
  ["ruins ruined", "half_buried_wall broken_column buried_head sand_drift jackal_statue stone_stele dig_hoist pot_shards", "desert_gate desert_court desert_dig"],
  ["excavation archaeology", "dig_hoist pot_shards", "desert_dig"],
  ["pyramids tombs egyptian", "jackal_statue stone_stele buried_head", "desert_gate desert_court"],
  ["tombs", "sarcophagus open_sarcophagus", "crypt_chamber mausoleum robbed_crypt crypt_chapel sealed_crypt"],
  ["trash garbage rubbish debris junk", "refuse_heap flotsam", ""],
  ["sewage", "scum_patch sludge_vat drain_mouth refuse_heap", "sewer_cistern sewer_outfall"],
  ["fungi fungus mushrooms", "shelf_fungus puffballs mushrooms", "cave_grove"],
  ["moss", "glow_lichen", ""],
  ["spiders webs", "egg_sacs cocoon cobweb web giant_spider", "cave_hollow"],
  ["caves underdark", "shelf_fungus glow_lichen puffballs cave_column flowstone rimstone_pool egg_sacs cocoon", "cave_grove cave_gallery cave_hollow"],
  ["winter snow ice arctic", "snow_house snow_wall snow_drift ice_hole sled hide_rack frozen_figure woodpile", "winter_camp winter_lake winter_cache"],
  ["igloo", "", "winter_camp"],
  ["traveler corpse", "frozen_figure", ""], // "traveller" with one l, as Americans write it
];

/** The words of each piece (by its type) and of each room (by its id), each word led by a space. */
const SEARCH_WORDS: { pieces: Record<string, string>; rooms: Record<string, string> } = { pieces: {}, rooms: {} };
for (const [words, pieces, rooms] of ROWS) {
  for (const [ids, to] of [[pieces, SEARCH_WORDS.pieces], [rooms, SEARCH_WORDS.rooms]] as const) {
    for (const id of ids.split(" ").filter(Boolean)) to[id] = (to[id] || "") + " " + words;
  }
}

export { SEARCH_WORDS };
