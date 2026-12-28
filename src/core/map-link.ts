import { FENCES } from "./fences";
import { canonical, CATALOG_BY_ID, DOOR_VARIANTS, EDGE_TYPES, effSize, getSetting, makeCell, makeEdge, MAX_SIZE, migrate, objectLayer, playerView, SCHEMA_VERSION, SETTING_BY_ID, TERRAIN_BY_ID, uid, WINDOW_VARIANTS } from "./model";
import type { Cell, Edge, GridMap, Level, Lighting, MapObject } from "./types";
import { variantOf } from "./variants";

/* ======================================================================
   SECTION: MAP LINK (a share link that carries a whole map, issue #81)
   The seed links of generators.ts carry only what a generator needs. A map
   link carries the map itself, so it also works for a map that was drawn or
   edited by hand. The text after the "#" is "map=1." and then the base64url
   form of the zlib deflate of a compact JSON form (docs/SCHEMA.md, "Map
   links"). 1 is the version of the link's own form. The JSON also carries
   the schemaVersion of the map, so migrate() can upgrade an old link. zlib
   ends in a checksum, so a link that was changed or cut on the way is
   refused or opens as the same map, and never opens as another one.

   A link is written by whoever sent it, so nothing in it is trusted.
   unpackMap and decodeMapLink never throw: they give back a reason in plain
   words, and they build nothing larger than the limits below allow.
   ====================================================================== */

const MAP_LINK_VERSION = 1;
/** For the Share dialog: an address longer than this may not go through some chat apps in one message. */
const MAP_LINK_WARN_CHARS = 2_000;
/** For the Share dialog: a map whose address is longer than this gets no packed link. */
const MAP_LINK_MAX_CHARS = 32_000;
/** The longest link text that is read, without its "#", and so the longest that is written. */
const MAP_LINK_READ_MAX_CHARS = 100_000;
/** The most bytes a link may inflate to. */
const MAP_LINK_MAX_BYTES = 2_000_000;
const MAP_LINK_MAX_LEVELS = 20;
const MAP_LINK_MAX_OBJECTS = 10_000;
/** The most walls, doors and windows on one level. A link costs a click and can be very short, and a level with far more of them freezes the editor
    while it draws. A generated level of 100 by 100 squares has under 4,000. */
const MAP_LINK_MAX_EDGES = 10_000;
/** The most pieces that give light on one level. Each one costs a drawing of its own, and zoom, undo and redo draw them all again. With 600 on a level,
    zoomed in three times in the built editor (headless), those steps froze it for up to 1.7 seconds in WebKit, 0.9 in Chromium and 0.9 in
    Firefox. The most found on a level of a generated map is 495, a volcano of 200 by 200 squares, and 152 at 100 by 100. */
const MAP_LINK_MAX_LIGHTS = 600;
/** The most pieces with a label on one level. The editor places each label clear of the others and of every piece, so the time grows with the labels
    times the pieces. With 500 among 10,000 pieces on one square, opening, an edit, zoom, undo or redo froze the built editor for up to 1.7 seconds in
    Firefox, 1.0 in WebKit and 0.6 in Chromium, and with 2,000 for 4.5 seconds in Firefox. A move of the mouse over the map took up to 0.6 seconds.
    The most on a level of the samples, the prebuilt rooms, dressed rooms and generated maps is 17. A players' link has no labels. */
const MAP_LINK_MAX_LABELS = 500;
/** The most lists and objects inside one another in a value whose form this module does not know, such as a prop that a later version adds. Copying a
    value that nests thousands deep fails in one browser and works in another, so this gives the same answer in all of them. */
const MAP_LINK_MAX_DEPTH = 100;
/** The most secret doors on one level. What players see of a secret door beside a fence takes long to find out: 500 took up to 0.6 seconds and 2,000 took
    7. In generated maps the most on a level was 10. */
const MAP_LINK_MAX_SECRETS = 500;
/** The most characters of the map a link stands for, as the editor saves it (JSON). A link writes each kind of square and wall only once, so without
    this a short link could stand for a map that fills the browser's storage, which holds about 5,000,000 characters, and stops autosave. */
const MAP_LINK_MAX_SAVED = 4_500_000;

/** The text of a link, without the "#", or why there is none. */
type MapLinkEncoded = { ok: true; text: string } | { ok: false; reason: string };
/** The map a link stands for, with the warnings that opening a file would give, or why the link cannot be opened. */
type MapLinkDecoded = { ok: true; map: GridMap; warnings: string[] } | { ok: false; reason: string };
/** A value from a link: it may be of any type, and the code checks it before it uses it. */
type LooseLinked = any;

const DAMAGED = "the link is damaged or was cut off";
const NEWER = "the link was made by a newer version of Five Foot Step";
const TOO_LARGE = "the map is too large for a link";
const TOO_DEEP = "the map holds a value that is nested too deeply for a link";

/* ---- The compact form -------------------------------------------------
   [1, schemaVersion, name, settingId, gridFeetPerCell, seed, levels]
   level:  [name, elevation, width, height, lighting, floors, runs, edges, objects]
   lighting: [ambient, fogColor, fogDensity, openSky], then an object with any further key
   floors: [[terrainId, passable, difficult, note]], each kind of square once, 1 for true and 0 for false
   runs:   [floor, count, floor, count, ...] row by row, floor -1 for no floor
   edges:  [[type, state, variant, steps]], one entry for each kind of edge. An edge's place is (y * (width + 1) + x) * 2,
           plus 1 for a "w" edge. steps holds the first place and then the step from each place to the next.
   object: [typeId, x, y, quarter turns, w, h], then its props that are not the default. linkedLevelId is the number of
           the level and linkedObjectId is [level, object]: a link carries no ids.
   ----------------------------------------------------------------------- */
function packLevel(L: Level, levelAt: Map<string, number>, objectAt: Map<string, [number, number]>): unknown[] {
  const { ambient, fogColor, fogDensity, openSky } = L.lighting;
  const lighting: unknown[] = [ambient, fogColor, fogDensity, openSky];
  const more = Object.entries(L.lighting).filter(([k]) => !["ambient", "fogColor", "fogDensity", "openSky"].includes(k));
  if (more.length) lighting.push(Object.fromEntries(more));

  const floors: unknown[] = [], numbers = new Map<string, number>(), runs: number[] = [];
  let last = -2, count = 0;
  for (const row of L.cells) for (const c of row) {
    let n = -1;
    if (c) {
      const floor = [c.terrainId, c.passable ? 1 : 0, c.difficult ? 1 : 0, c.note], key = JSON.stringify(floor);
      if (!numbers.has(key)) numbers.set(key, floors.push(floor) - 1);
      n = numbers.get(key)!;
    }
    if (n === last) count++;
    else { if (count) runs.push(last, count); last = n; count = 1; }
  }
  runs.push(last, count);

  const kinds = new Map<string, number[]>();
  for (const e of L.edges) {
    const key = JSON.stringify([e.type, e.state, e.variant]), place = (e.y * (L.width + 1) + e.x) * 2 + (e.side === "n" ? 0 : 1);
    const places = kinds.get(key);
    if (places) places.push(place); else kinds.set(key, [place]);
  }
  const edges = [...kinds].map(([key, places]) => { places.sort((a, b) => a - b); return [...(JSON.parse(key) as unknown[]), places.map((p, i) => (i ? p - places[i - 1] : p))]; });

  const objects = L.objects.map((o) => {
    const props: [string, unknown][] = [];
    for (const [k, v] of Object.entries(o.props)) {
      if (k === "locked") { if (v) props.push([k, v]); }
      else if (k === "trapDC") { if (v !== null) props.push([k, v]); }
      else if (k === "label") { if (v) props.push([k, v]); }
      // A stair whose other end is gone leads nowhere, so its link is left out.
      else if (k === "linkedLevelId") { const at = levelAt.get(v as string); if (at !== undefined) props.push([k, at]); }
      else if (k === "linkedObjectId") { const at = objectAt.get(v as string); if (at) props.push([k, at]); }
      else props.push([k, v]);
    }
    const out: unknown[] = [o.typeId, o.x, o.y, o.rotation / 90, o.w, o.h];
    if (props.length) out.push(Object.fromEntries(props));
    return out;
  });
  return [L.name, L.elevation, L.width, L.height, lighting, floors, runs, edges, objects];
}

/** A map in the compact form. It writes what it is given: give it a canonical map (encodeMapLink does). */
function packMap(map: GridMap): unknown[] {
  const levelAt = new Map<string, number>(), objectAt = new Map<string, [number, number]>();
  map.levels.forEach((L, i) => { levelAt.set(L.id, i); L.objects.forEach((o, j) => objectAt.set(o.id, [i, j])); });
  return [MAP_LINK_VERSION, map.schemaVersion, map.name, map.settingId, map.gridFeetPerCell, map.seed, map.levels.map((L) => packLevel(L, levelAt, objectAt))];
}

/* ---- Reading the compact form ----------------------------------------- */
class Refusal extends Error {}
function need(ok: unknown, reason: string = DAMAGED): asserts ok { if (!ok) throw new Refusal(reason); }
const isList = (v: unknown, atLeast = 0): v is LooseLinked[] => Array.isArray(v) && v.length >= atLeast;
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isWhole = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
/** A floor or object id that a drawing table would answer to without having it, such as "constructor". */
const isTaken = (id: string): boolean => id in Object.prototype;
const textOrNull = (v: unknown): v is string | null => v === null || typeof v === "string";
/** Refuses values that nest deeper than MAP_LINK_MAX_DEPTH. It goes down one level at a time without calling itself, so no browser's stack decides. */
function needShallow(values: unknown[]): void {
  let inside = values;
  for (let depth = 0; ; depth++) {
    inside = inside.filter((v) => v !== null && typeof v === "object");
    if (!inside.length) return;
    need(depth < MAP_LINK_MAX_DEPTH, TOO_DEEP);
    inside = inside.flatMap((v) => Object.values(v as object));
  }
}

/** What is left of MAP_LINK_MAX_SAVED, shared by all the levels of one link. It is spent before anything is built, and only by what the saved map is
    sure to hold: at least 5 characters for a square without a floor, 59 and the floor's name and note for one with a floor, and 60 and its texts for
    a wall, door or window. So it never refuses a map that would fit. openPacked then measures the finished map. */
interface Budget { left: number }
function spend(budget: Budget, characters: number): void {
  budget.left -= characters;
  need(budget.left >= 0, TOO_LARGE);
}

function readCells(floors: unknown, runs: unknown, width: number, height: number, budget: Budget): (Cell | null)[][] {
  need(isList(floors) && isList(runs));
  const kinds: Cell[] = floors.map((f) => {
    need(isList(f, 4) && typeof f[0] === "string" && typeof f[3] === "string");
    need(!isTaken(f[0]), "the map has a floor with a name that no floor can have");
    return { terrainId: f[0], passable: !!f[1], difficult: !!f[2], note: f[3] };
  });
  const flat: (Cell | null)[] = [], size = width * height;
  for (let i = 0; i < runs.length; i += 2) {
    const n = runs[i], count = runs[i + 1];
    need(isWhole(n, -1, kinds.length - 1) && isWhole(count, 1, size - flat.length));
    const kind = n < 0 ? null : kinds[n];
    spend(budget, count * (kind ? 59 + kind.terrainId.length + kind.note.length : 5));
    for (let k = 0; k < count; k++) flat.push(kind && { ...kind });
  }
  need(flat.length === size);
  return Array.from({ length: height }, (_, y) => flat.slice(y * width, (y + 1) * width));
}

function readEdges(list: unknown, width: number, height: number, budget: Budget): Edge[] {
  need(isList(list));
  const out: Edge[] = [], places = (width + 1) * (height + 1) * 2;
  let secrets = 0;
  for (const group of list) {
    need(isList(group, 4));
    const [type, state, variant, steps] = group;
    need(EDGE_TYPES.includes(type) && textOrNull(state) && textOrNull(variant) && isList(steps) && out.length + steps.length <= places);
    need(out.length + steps.length <= MAP_LINK_MAX_EDGES, "a level of the map has more than " + MAP_LINK_MAX_EDGES + " walls, doors and windows");
    if (type === "secret") need((secrets += steps.length) <= MAP_LINK_MAX_SECRETS, "a level of the map has more than " + MAP_LINK_MAX_SECRETS + " secret doors");
    spend(budget, steps.length * (60 + (state?.length || 0) + (variant?.length || 0)));
    let place = 0;
    for (const step of steps) {
      need(Number.isInteger(step));
      place += step;
      need(isWhole(place, 0, places - 1));
      const side = place % 2 ? "w" : "n", square = Math.floor(place / 2), x = square % (width + 1), y = Math.floor(square / (width + 1));
      need(side === "n" ? x < width : y < height);
      out.push({ x, y, side, type, state: state as Edge["state"], variant });
    }
  }
  return out;
}

function readLighting(v: unknown): Lighting {
  need(isList(v, 4) && (v[4] === undefined || isRecord(v[4])));
  needShallow([...v.slice(0, 4), ...Object.values(v[4] || {})]);
  // Object.fromEntries defines every key, so "__proto__" stays an ordinary key. The four known keys come last, so no further key replaces one.
  return { ...Object.fromEntries(Object.entries(v[4] || {})), ambient: v[0], fogColor: v[1], fogDensity: v[2], openSky: v[3] } as Lighting;
}

function readObject(a: unknown, id: string, levelIds: string[], objectIds: string[][]): MapObject {
  need(isList(a, 6) && typeof a[0] === "string" && a.slice(1, 6).every((n) => Number.isFinite(n)) && (a[6] === undefined || isRecord(a[6])));
  need(!isTaken(a[0]), "the map has an object with a name that no object can have");
  needShallow(Object.values(a[6] || {}));
  const props = Object.entries(a[6] || {}).map(([k, v]): [string, unknown] => {
    if (k === "linkedLevelId") { need(isWhole(v, 0, levelIds.length - 1)); return [k, levelIds[v]]; }
    if (k === "linkedObjectId") {
      need(isList(v, 2) && isWhole(v[0], 0, objectIds.length - 1) && isWhole(v[1], 0, objectIds[v[0]].length - 1));
      return [k, objectIds[v[0]][v[1]]];
    }
    return [k, v];
  });
  return { id, typeId: a[0], x: a[1], y: a[2], rotation: a[3] * 90, w: a[4], h: a[5], props: Object.fromEntries(props) as MapObject["props"] };
}

function readMap(data: unknown): unknown {
  need(isList(data, 1));
  need(data[0] === MAP_LINK_VERSION, NEWER);
  need(data.length >= 7);
  const [, schemaVersion, name, settingId, gridFeetPerCell, seed, levels] = data;
  need(isWhole(schemaVersion, 2, Number.MAX_SAFE_INTEGER));
  need(schemaVersion <= SCHEMA_VERSION, NEWER);
  need(isList(levels, 1));
  need(levels.length <= MAP_LINK_MAX_LEVELS, "the map has more than " + MAP_LINK_MAX_LEVELS + " levels");
  needShallow([name, settingId, gridFeetPerCell, seed]);
  // Every id first, because a stair may lead to a level or an object that comes later.
  let objectCount = 0;
  const objectIds: string[][] = levels.map((L) => {
    need(isList(L, 9) && isList(L[8]));
    objectCount += L[8].length;
    need(objectCount <= MAP_LINK_MAX_OBJECTS, "the map has more than " + MAP_LINK_MAX_OBJECTS + " objects");
    return L[8].map(() => uid("obj"));
  });
  const levelIds = levels.map(() => uid("lvl")), budget: Budget = { left: MAP_LINK_MAX_SAVED };
  const read = (levels as LooseLinked[][]).map((L, i) => {
    const [levelName, elevation, width, height, lighting, floors, runs, edges, objects] = L;
    const lights = (objects as LooseLinked[]).filter((a) => isList(a) && Object.hasOwn(CATALOG_BY_ID, a[0]) && CATALOG_BY_ID[a[0]].light).length;
    need(lights <= MAP_LINK_MAX_LIGHTS, "a level of the map has more than " + MAP_LINK_MAX_LIGHTS + " pieces that give light");
    const labels = (objects as LooseLinked[]).filter((a) => isList(a) && isRecord(a[6]) && typeof a[6].label === "string" && a[6].label !== "").length;
    need(labels <= MAP_LINK_MAX_LABELS, "a level of the map has more than " + MAP_LINK_MAX_LABELS + " pieces with a label");
    needShallow([levelName, elevation]);
    need(isWhole(width, 1, MAX_SIZE) && isWhole(height, 1, MAX_SIZE), "the map has a level that is larger than " + MAX_SIZE + " squares, or has no size");
    return {
      id: levelIds[i], name: levelName, elevation, width, height,
      cells: readCells(floors, runs, width, height, budget),
      edges: readEdges(edges, width, height, budget),
      objects: (objects as unknown[]).map((a, j) => readObject(a, objectIds[i][j], levelIds, objectIds)),
      lighting: readLighting(lighting),
    };
  });
  return { schemaVersion, id: uid("map"), name, settingId, gridFeetPerCell, seed, levels: read };
}

/** The compact form back to a map with fresh ids. The result still has to go through migrate(), which gives it the saved shape. */
function unpackMap(data: unknown): { ok: true; map: unknown } | { ok: false; reason: string } {
  try { return { ok: true, map: readMap(data) }; } catch (e) { return { ok: false, reason: e instanceof Refusal ? e.message : DAMAGED }; }
}
/** The compact form to the map as the editor gets it. The writer reads its own link this way too, so that no link is written that cannot be opened.
    It can throw: call it inside a try. */
function openPacked(data: unknown): MapLinkDecoded {
  const packed = unpackMap(data);
  if (!packed.ok) return packed;
  const warnings: string[] = [];
  const map = migrate(packed.map, warnings);
  need(JSON.stringify(map).length <= MAP_LINK_MAX_SAVED, TOO_LARGE);
  return { ok: true, map, warnings: [...new Set(warnings)] };
}

/* ---- The players' link ------------------------------------------------ */
const HEX_COLOUR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
/** The level settings players get, each by its name and only in its own form: two numbers, true or false for the sky, a colour as "#" and hexadecimal
    digits, and openEdges when it is true. No other key and no other text goes through, so a setting that a later version adds is named here or left out. */
function playerLighting(lighting: Lighting): Lighting {
  const { ambient, fogColor, fogDensity, openSky, openEdges } = lighting as Lighting & { openEdges?: unknown };
  const number = (v: unknown): number | null => (Number.isFinite(v) ? v as number : null);
  return {
    ambient: number(ambient), fogColor: typeof fogColor === "string" && HEX_COLOUR.test(fogColor) ? fogColor : null,
    fogDensity: number(fogDensity), openSky: typeof openSky === "boolean" ? openSky : null, ...(openEdges === true ? { openEdges } : {}),
  };
}
/** A door, window or fence kind that this version knows, or the plain one. */
function playerEdge(e: Edge): Edge {
  const v = e.variant || "";
  const known = e.type === "door" ? (DOOR_VARIANTS.includes(v) ? v : "wood") : WINDOW_VARIANTS.includes(v) || Object.hasOwn(FENCES, v) ? v : null;
  return makeEdge(e.x, e.y, e.side, e.type, e.state, known);
}

/* What lies under another piece stays out of a players' link. The core cannot draw, so it does not ask how much of it shows: a piece hides what is under
   it, also one that a later version adds, unless it is named here. Leaving out too much is a small loss, and carrying what the game master hid is not.
   The figures were measured in the four map styles at 40 pixels a square, with every visible piece under every other one. */
/** The pieces that hide nothing when they lie on something alone. Under tracks every piece still showed at least 217 pixels, and under a cobweb 238 (a lever
    draws about 300 in all). Under a crate, a rug or a table a lever shows none. Two of these on one square do hide, because many together left 0 pixels. */
const SEE_THROUGH = new Set(["cobweb", "tracks"]);
/** How a piece is drawn when it has another size than usual, measured in the four styles at up to 20 squares a side and in every turn. fills: every square of it
    holds at least 60 pixels of it. long: the same while it is one square deep. first and middle: it stays as small as one square, in its first square or in
    the middle. In an even number of squares the middle lies across several, which each hold little of it, so a middle piece of such a size is not known.
    The other pieces do neither, or fill some sizes only. They and the pieces that a later version adds are treated with care: see coverage().
    A fills or long entry also hides at least half of each such square over empty space, or the link would put a floor where the picture shows none. Some
    entries are older than that limit and hide less. scripts/measure-resized.mjs measures all this again, and scripts/measure-resized.kinds.json names those
    older entries and says why each other kind has no entry. */
const RESIZED = new Map(Object.entries({
  fills: "alchemy_table altar bed bedroll bier bookshelf bridge bunk_bed burial_niches cage cart chair chest crate cupboard deep_water desk fallen_column fireplace fishing_net forge gangplank "
    + "gravestone hatch hay_bale hedge lava lectern market_stall mine_cart open_sarcophagus ossuary_wall pedestal pillar rail_track rigging rug sarcophagus sludge_vat stairs_down stairs_up statue "
    + "table tent thin_ice throne trapdoor trough wardrobe workbench",
  long: "banquet_table bench catapult counter fence gate_winch giant_hearth log palisade scroll_rack unfinished_golem well",
  first: "acid_pool banner bloodstain bones book_stacks brambles bush candles censer cobweb coral egg_sacs floor_grate flotsam flowers geyser grave_goods kelp leaf_scatter lever lily_pads lobster_pots "
    + "murder_hole mushrooms pot_shards puffballs reeds refuse_heap rope rubble_scatter scum_patch shackles signal_bell signpost telescope",
  middle: "campfire fire player_start spiral_stairs stool torch web",
}).flatMap(([how, ids]) => ids.split(" ").map((id): [string, string] => [id, how])));

/** The one piece that draws nothing that can be seen in one square of its usual size: the ring of toadstools, in its middle (4 to 17 pixels). */
const HOLLOW = "toadstool_ring";

/** The squares where a piece is drawn, also those past the level. usual: it is drawn there as in its usual size. known: false where nobody knows which of
    its squares hold something of it. */
interface Drawn { x: number; y: number; w: number; h: number; usual: boolean; known: boolean }
function drawnSquares(o: MapObject, footprint: [number, number]): Drawn {
  const [w, h] = effSize(o), whole = { x: o.x, y: o.y, w, h }, how = RESIZED.get(o.typeId);
  if (o.w === footprint[0] && o.h === footprint[1]) return { ...whole, usual: true, known: true };
  if (how === "first") return { x: o.x + (o.rotation === 90 || o.rotation === 180 ? w - 1 : 0), y: o.y + (o.rotation >= 180 ? h - 1 : 0), w: 1, h: 1, usual: true, known: true };
  if (how === "middle" && w % 2 && h % 2) return { x: o.x + (w - 1) / 2, y: o.y + (h - 1) / 2, w: 1, h: 1, usual: true, known: true };
  return { ...whole, usual: false, known: how === "fills" || (how === "long" && o.h === 1) };
}

/** What the pieces of a level hide, for a level as playerView() makes it. hidden: the pieces that the link leaves out. marks: 1 for each square whose marks
    for "nobody can enter" and difficult ground are not told, and 2 where that is so of difficult ground alone. floors: 1 for each square where nothing shows
    whether it has a floor, 2 for each one where only the kind of its floor is hidden, and 3 for each one under a piece whose drawing nobody knows. There,
    empty space that is joined to empty space beside the piece is told, because the picture shows where the floor ends: in about 20,000 such squares that were
    measured, a floor changed at least 100 pixels in its best style. An empty square that floors, walls or the border of the level close in is not told.
    Squares are counted row by row. */
interface Coverage { hidden: MapObject[]; marks: Uint8Array; floors: Uint8Array }
/** forPicture: for the Player copy of the mat sheet and the Photo, not for a link. There a stool of an even size stays unless a hedge touches it. */
function coverage(level: Level, forPicture = false): Coverage {
  const { width, height } = level, size = width * height;
  // Of the pieces kept so far, the top one first: whether a square is under one that hides, and how many are over it (2 means 2 or more).
  const covered = new Uint8Array(size), over = new Uint8Array(size), floors = new Uint8Array(size), beside = new Uint8Array(size), hidden: MapObject[] = [];
  const alone = new Array<Drawn | undefined>(size); // the piece that hides each square, where it is the only one there
  const squaresOf = (x0: number, y0: number, w: number, h: number): number[] => {
    const out: number[] = [];
    for (let y = Math.max(0, y0); y < Math.min(height, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(width, x0 + w); x++) out.push(y * width + x);
    return out;
  };
  // The mark for difficult ground is a small triangle at the top right of its square. An open door or a hedge on the north or the east side can cover it.
  for (const e of level.edges) if ((e.type === "door" && e.state === "open") || e.variant === "hedge") for (const at of squaresOf(e.side === "n" ? e.x : e.x - 1, e.y, 1, 1)) beside[at] = 2;
  const drawn = level.objects.map((o, i): [MapObject, number] => [o, objectLayer(o) * 1e6 + i]).sort((a, b) => b[1] - a[1]);
  for (const [o] of drawn) {
    // A kind that the catalog does not have is skipped: playerView() takes it out. An object with a door's id, which only a file changed by hand holds, is
    // drawn as a box, so it covers as any piece does. linkPlayerCopy leaves it out of the link, and it is never named among the hidden pieces.
    const entry = Object.hasOwn(CATALOG_BY_ID, o.typeId) ? CATALOG_BY_ID[o.typeId] : null;
    if (!entry) continue;
    const on = drawnSquares(o, entry.footprint);
    let squares = squaresOf(on.x, on.y, on.w, on.h);
    // The ring of toadstools in its usual size neither shows in its middle square nor hides what is there. The square is found by its place, because a
    // ring can reach past the border of the level.
    if (o.typeId === HOLLOW && on.usual) squares = squares.filter((at) => at % width !== o.x + 1 || Math.floor(at / width) !== o.y + 1);
    const bare = squares.filter((at) => !covered[at]).length;
    // A piece that was made smaller can be drawn past its squares, over the mark for difficult ground beside it. The mark is not told there, also when the
    // piece is left out: not telling a hidden thing comes first. A cross is larger. It is told, because it shows beside all but a few small pieces.
    if (o.w < entry.footprint[0] || o.h < entry.footprint[1]) for (const at of squaresOf(on.x - 1, on.y - 1, on.w + 2, on.h + 2)) beside[at] = 2;
    // Of a piece whose drawing nobody knows, a square past the level counts as covered. So one that is larger than its level is left out. A stool of an even
    // size is so small on the corner between its middle squares that four hedges which cross there hid it, so a link leaves it out always.
    const hedged = () => level.edges.some((e) => e.variant === "hedge" && e.x >= on.x && e.x <= on.x + on.w && e.y >= on.y && e.y <= on.y + on.h);
    const left = !bare || (!on.known && (bare < on.w * on.h || (o.typeId === "stool" && (!forPicture || hedged()))));
    if (left && entry.placement !== "edge") hidden.push(o);
    // A piece that is left out adds nothing from here on, so nothing in the link tells that it was there. There are two exceptions, and a player could
    // notice either. One is the marks above. The other is a piece that is left out although it may be drawn on a bare square of the level: what lies
    // under those squares may be hidden by it alone, so it still hides.
    if (left && (!bare || SEE_THROUGH.has(o.typeId))) continue;
    for (const at of squares) {
      if (over[at]) { covered[at] = 1; over[at] = 2; floors[at] = 1; alone[at] = undefined; } // two pieces can cover each other's edges, as two rugs do that overlap
      else {
        over[at] = 1;
        if (SEE_THROUGH.has(o.typeId)) continue;
        covered[at] = 1;
        if (on.usual) alone[at] = on; else floors[at] = on.known ? 1 : 3; // a bridge of 3 squares wide showed no floor at its ends
      }
    }
  }
  // Under one piece alone, of its usual size, the floor showed at the edge of the piece and nowhere else. A wall, empty space or the end of the level hides
  // that edge. One open side is enough. With nothing standing round that side, a change of floor still showed at least 48 pixels in its best style. With
  // several pieces round it, as little as 10 were seen, and the link still tells the kind.
  const edges = new Set(level.edges.map((e) => e.x + "," + e.y + e.side));
  alone.forEach((o, at) => {
    if (!o) return;
    const { w, h } = o, x = at % width, y = Math.floor(at / width);
    const outer = [[x === o.x, x - 1, y, x + "," + y + "w"], [x === o.x + w - 1, x + 1, y, x + 1 + "," + y + "w"], [y === o.y, x, y - 1, x + "," + y + "n"], [y === o.y + h - 1, x, y + 1, x + "," + (y + 1) + "n"]]
      .filter((side) => side[0]) as [boolean, number, number, string][];
    const open = outer.some(([, nx, ny, edge]) => !edges.has(edge) && nx >= 0 && ny >= 0 && nx < width && ny < height && (level.cells[ny][nx] || floors[ny * width + nx] % 2 === 1));
    if (!outer.length) floors[at] = 1; else if (!open && level.cells[y][x]) floors[at] = 2;
  });
  return { hidden, marks: covered.map((c, at) => c || beside[at]), floors };
}
/** The pieces that a players' link leaves out because they lie under others, for a dialog that says how many: give it the level as playerView() makes it, with
    creatures off. A piece is left out when every square of it lies under a piece that is drawn after it (a later layer, or later in the same layer), or under
    several between them. The middle square of the ring of toadstools does not count. Of a piece that has another size than usual, the squares count where it
    is drawn. Where nobody knows that, it is left out when any square of it lies under another piece or past the level, and it is named here too. A piece that
    draws on no square of the level is named as well. A piece that gives light is no exception. An object with a door's id is never named. */
const coveredPieces = (level: Level): MapObject[] => coverage(level).hidden;
/* The mat sheet and the Photo are for people who look at them, so they keep more than a link does: a small piece does not hide a larger one from them. */
/** The small pieces. Each counts so only in its usual size, one square. */
const SMALL = new Set(["torch", "candles", "lever", "lantern"]);
/** The kinds that still show at least a quarter of themselves with the four small pieces together on every square of them, in every map style and turn, at 40
    pixels a square. Measured on 2026-12-28 with software drawing: the least of these showed 26 percent. For comparison, a hatch under a rug shows 8 to 14
    percent. With each of the four in all four turns, sixteen pieces on a square, the least showed 11 percent, and 6 percent at 160 pixels a square, so none of
    these is ever wholly hidden by them. The kinds that are not here showed less than a quarter, or are the small pieces themselves, or come in a later
    version. A small piece hides those, as in a link. */
const SHOWS_ROUND_SMALL = new Set(("acid_pool alchemy_table altar anchor archery_target arrow_barrel ballista banner banquet_table barrel basin battlement battlement_corner "
  + "beached_hull bed bedroll bench bier bonfire book_stacks bookshelf boulder brambles brazier briar_throne bridge broken_column bucket bunk_bed "
  + "burial_niches buried_head bush cage campfire candelabra cannon capstan cart catapult cauldron cave_column censer chair chandelier "
  + "channel_weir chasm chest cliff_edge cobweb cocoon coffin coin_scatter contraband coral counter crate crystal crystal_ball cupboard dead_tree "
  + "deep_water desk dig_hoist dragon_eggs drain_mouth dust_sheet egg_sacs fallen_column fence figurehead fire fireplace fishing_net "
  + "floating_rock floor_grate flotsam flowers flowstone forge fountain frozen_figure gangplank gate_winch geyser giant_bed giant_chair "
  + "giant_clam giant_hearth giant_table giant_tankard glow_lichen grand_stair grave_goods gravestone great_lamp great_skull half_buried_wall "
  + "harpsichord hatch hay_bale hedge hide_rack hitching_post ice_block ice_hole jackal_statue keg_rack kelp key_rack ladder lava leaf_scatter "
  + "lectern lily_pads living_arch lobster_pots log magic_mirror market_stall mast mine_cart moonbloom mooring_post murder_hole mushrooms nest "
  + "obelisk open_sarcophagus ore_pile orrery ossuary_wall outfall_pipe palisade palm_tree pedestal pillar pine_tree pipe_manifold plank_cot "
  + "player_start portal portrait pot_shards puffballs pump_cylinder rail_track reeds refuse_heap rigging rimstone_pool ritual_circle rocks rope "
  + "rope_bridge round_rug round_table rowboat rubble_scatter rug sacks sand_drift sarcophagus scorch_mark scroll_rack scum_patch sealed_slab "
  + "shackles shelf_fungus shrine signal_bell signal_fire silt_fan sled sludge_vat sluice_wheel snow_drift snow_house snow_wall specimen_tank "
  + "spiral_stairs stairs_down stairs_up stalagmite star_map statue stocks stone_stele stump table tall_clock telescope tent thin_ice throne "
  + "tide_pool toadstool_ring totem tracks trapdoor treasure_pile tree trough unfinished_golem urn wardrobe weapon_rack web well wheel "
  + "wind_bent_tree wisp_light woodpile workbench").split(" "));
/** The level without the pieces that lie hidden, for a picture or a list for players that is not a link: the Player copy of the mat sheet and of a Bird's-eye
    Photo. Give it the level as playerView() makes it, with creatures off. It goes by squares as coveredPieces() does, with two differences. A torch, candles,
    a lever or a lantern does not hide a kind of SHOWS_ROUND_SMALL that has at least its usual size. And a stool of an even size with nothing on it stays.
    A resized piece whose drawing nobody knows is still left out when a larger piece lies on part of it. An object with a door's id, which only a file changed
    by hand holds, stays. Never changes the level it is given. */
function withoutCovered(level: Level): Level {
  const small = (o: MapObject) => SMALL.has(o.typeId) && o.w === 1 && o.h === 1;
  const all = new Set(coverage(level, true).hidden), underLarger = new Set(coverage({ ...level, objects: level.objects.filter((o) => !small(o)) }, true).hidden);
  const seenRound = (o: MapObject) => SHOWS_ROUND_SMALL.has(o.typeId) && o.w >= CATALOG_BY_ID[o.typeId].footprint[0] && o.h >= CATALOG_BY_ID[o.typeId].footprint[1];
  return { ...level, objects: level.objects.filter((o) => !(seenRound(o) ? underLarger : all).has(o)) };
}

/** The floor of a players' link. A mark that a piece hides becomes the floor's own value. A floor that is hidden becomes the one that shows nearest to it, on
    this side of any wall. So the link does not carry what a piece hides, and looks as if the floor beside the piece went on under it. A hidden square is
    empty only where no floor on this side of a wall reaches it and empty space does: pieces stand on a floor, also at the end of one. But a piece of another
    size can reach past the floor while its drawing stays small. There the empty squares stay empty (3 in floors), or two caves would get a passage between them.
    A floor right beside such a square stays a floor, or a small room that lies wholly under the piece would be gone: the end of a floor shows both sides of it.
    Known limit: this holds under one piece. A square of such a room with a second piece on it has 1 in floors, and can lose its floor (docs/SCHEMA.md).
    A place that walls close on every side takes the nearest floor behind a wall. A place that no floor reaches at all takes the floor of the setting. */
function playerCells(level: Level, { marks, floors }: Coverage, ground: string): (Cell | null)[][] {
  const { width, height } = level, walls = new Set(level.edges.map((e) => e.x + "," + e.y + e.side));
  /** The floor of each square: null for none, and undefined while it is not known. */
  const kinds: (string | null | undefined)[] = level.cells.flat().map((c, at) => (floors[at] ? undefined : c && (Object.hasOwn(TERRAIN_BY_ID, c.terrainId) ? c.terrainId : ground)));
  /** The hidden squares that have a floor for certain, so empty space never spreads over them. */
  const kept = new Set([...kinds.keys()].filter((at) => floors[at] === 2));
  /** through: also past walls. empty: spread the empty space, not the floors. shown: only over empty squares that the picture shows, and keep the floors beside them. */
  const spread = (through: boolean, empty: boolean, shown = false): void => {
    const from = [...kinds.keys()].filter((at) => (empty ? kinds[at] === null : typeof kinds[at] === "string"));
    for (const at of from) { // it grows while it runs
      const x = at % width, y = Math.floor(at / width);
      for (const [nx, ny, wall] of [[x, y - 1, x + "," + y + "n"], [x - 1, y, x + "," + y + "w"], [x + 1, y, x + 1 + "," + y + "w"], [x, y + 1, x + "," + (y + 1) + "n"]] as const) {
        const next = ny * width + nx;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || kinds[next] !== undefined || (!through && walls.has(wall)) || (kept.has(next) && kinds[at] === null)) continue;
        if (shown && (floors[next] !== 3 || level.cells[ny][nx])) { if (floors[next] === 3) kept.add(next); continue; }
        kinds[next] = kinds[at];
        from.push(next);
      }
    }
  };
  if (floors.some(Boolean)) { spread(false, true, true); spread(false, false); spread(false, true); spread(true, false); }
  return level.cells.map((row, y) => row.map((c, x) => {
    const at = y * width + x, kind = kinds[at] === undefined ? ground : kinds[at];
    if (kind === null) return null;
    const usual = makeCell(kind), passable = (c && marks[at] !== 1 ? c : usual).passable, difficult = (c && !marks[at] ? c : usual).difficult;
    // A square that nobody can enter draws as a cross, and never with the mark for difficult ground.
    return { terrainId: kind, passable, difficult: passable && difficult, note: "" };
  }));
}

/** One level of a map as a players' link carries it: what the Player copy picture of that level shows, and no text of the game master's.
    Everything is built anew from what is known, so a field that this does not name stays behind. Never changes the map it is given.
    It throws an Error in plain words for a level that is not there and for a map that cannot be read, so call it inside a try. */
function linkPlayerCopy(map: GridMap, levelIndex: number): GridMap {
  let whole: GridMap;
  try { whole = canonical(map); } catch (e) { throw new Error("The map holds something that a link cannot carry."); }
  const source = whole.levels[levelIndex];
  if (!source) throw new Error("This map has no level with the number " + levelIndex + ".");
  const settingId = SETTING_BY_ID[whole.settingId] ? whole.settingId : "dungeon";
  // playerView() takes long over thousands of secret doors beside fences. A map with so many gets no link anyway.
  if (source.edges.filter((e) => e.type === "secret").length > MAP_LINK_MAX_SECRETS) throw new Error("This level has more than " + MAP_LINK_MAX_SECRETS + " secret doors, which is too many for a link.");
  const seen = playerView(source, { creatures: false }), cover = coverage(seen), hidden = new Set(cover.hidden);
  const level: Level = {
    id: uid("lvl"), name: "Level 1", elevation: 0, width: seen.width, height: seen.height,
    cells: playerCells(seen, cover, getSetting(settingId).defaultTerrain),
    edges: seen.edges.map(playerEdge),
    // A door is an edge. An object with a door's id, which only a file changed by hand holds, is left out, because its name would say "secret". What lies
    // under the box that the picture draws for it is left out too (coverage).
    objects: seen.objects.filter((o) => !hidden.has(o) && CATALOG_BY_ID[o.typeId].placement !== "edge").map((o) => {
      const variant = variantOf(o);
      const props: MapObject["props"] = { locked: false, trapDC: null, label: "", linkedLevelId: null, linkedObjectId: null };
      if (variant) props.variant = variant.id;
      return { id: uid("obj"), typeId: o.typeId, x: o.x, y: o.y, rotation: o.rotation, w: o.w, h: o.h, props };
    }),
    lighting: playerLighting(seen.lighting),
  };
  return { schemaVersion: SCHEMA_VERSION, id: uid("map"), name: "Shared map", settingId, gridFeetPerCell: whole.gridFeetPerCell, seed: null, levels: [level] };
}

/* ---- The link text ---------------------------------------------------- */
/** Whether this browser can write and read map links (Safari has been able to since version 16.4). */
function mapLinksSupported(): boolean {
  try { new CompressionStream("deflate"); new DecompressionStream("deflate"); return true; } catch (e) { return false; }
}
/** What an app or a mail program can put anywhere into a link: spaces, line breaks and characters that nobody sees, also in their % form. */
const INVISIBLE = /[\s\u00AD\u200B-\u200F\u2060\uFEFF]|%(?:09|0A|0D|20|C2%A[0D]|E2%80%8[B-F]|E2%81%A0|EF%BB%BF)/gi;
/** The start of a link, also behind a bracket, a quote or a star. The word may have capital letters, because a phone gives it one at the start of a text. */
const START = /^[<>()[\]{}"'*_~`|\u2018-\u201F\u00AB\u2039]*#?map(?:=|%3D)/i;
/** Whether link text, with or without the "#", says that it is a map link. It does not say that the link can be opened. It looks at the first 200
    characters only, so the length of the text does not matter. */
const isMapLink = (text: string): boolean => START.test(text.slice(0, 200).replace(INVISIBLE, ""));
/** The version and the letters of a link as a chat app or a mail program may have passed it on, or null. The letters are read from the front and end at the
    first character that a link never has, such as "&", a full stop or a bracket, so what follows a link does not matter. "-" and "_" are part of it.
    Every pattern here starts at one place, so the time grows with the length and no faster. */
function linkParts(text: string): { version: string; letters: string } | null {
  const plain = text.replace(INVISIBLE, ""), start = START.exec(plain);
  const found = start && /^(\d+)\.([A-Za-z0-9_-]*)/.exec(plain.slice(start[0].length));
  return found && { version: found[1], letters: found[2] };
}

/** Runs bytes through a compression stream, `step` bytes at a time, or gives null as soon as more than `most` bytes have come out. A link is read in
    small pieces, so a few bytes that would inflate to gigabytes are stopped long before they fill the memory. Writing takes large ones, to be quick. */
async function through(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream, most: number, step: number): Promise<Uint8Array<ArrayBuffer> | null> {
  let at = 0;
  const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(c) { if (at >= bytes.length) c.close(); else c.enqueue(bytes.subarray(at, (at += step))); },
  });
  const reader = source.pipeThrough(stream).getReader(), pieces: Uint8Array[] = [];
  let length = 0;
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    length += next.value.length;
    if (length > most) { await reader.cancel().catch(() => {}); return null; }
    pieces.push(next.value);
  }
  const out = new Uint8Array(length);
  let end = 0;
  for (const p of pieces) { out.set(p, end); end += p.length; }
  return out;
}

function toBase64url(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const fromBase64url = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0));

/** The text after the "#" for this map, as the game master has it. For players, give it linkPlayerCopy(map, level). Every text it gives can be read back. */
async function encodeMapLink(map: GridMap): Promise<MapLinkEncoded> {
  const no = (reason: string): MapLinkEncoded => ({ ok: false, reason });
  if (!mapLinksSupported()) return no("this browser cannot make map links");
  try {
    const packed = packMap(canonical(map));
    const readable = openPacked(packed); // the reader's limits are the writer's limits, so no link is written that cannot be opened
    if (!readable.ok) return no(readable.reason);
    const bytes = new TextEncoder().encode(JSON.stringify(packed));
    if (bytes.length > MAP_LINK_MAX_BYTES) return no(TOO_LARGE);
    const small = await through(bytes, new CompressionStream("deflate"), MAP_LINK_MAX_BYTES, 65536);
    const text = small && "map=" + MAP_LINK_VERSION + "." + toBase64url(small);
    if (!text || text.length > MAP_LINK_READ_MAX_CHARS) return no(TOO_LARGE);
    return { ok: true, text };
  } catch (e) { return no(e instanceof Refusal ? e.message : "the map holds something that a link cannot carry"); }
}

/** Link text, with or without the "#", to the map it stands for. The text comes from whoever wrote the link, so it is only ever read as data. */
async function decodeMapLink(text: string): Promise<MapLinkDecoded> {
  try {
    need(typeof text === "string" && isMapLink(text), "this is not a Five Foot Step map link");
    need(text.length - (text.startsWith("#") ? 1 : 0) <= MAP_LINK_READ_MAX_CHARS, "the link is too long");
    const found = linkParts(text);
    need(found);
    need(Number(found.version) <= MAP_LINK_VERSION, NEWER);
    need(found.version === String(MAP_LINK_VERSION));
    need(found.letters && found.letters.length % 4 !== 1);
    need(mapLinksSupported(), "this browser is too old to open a map link, so ask for the map file instead");
    const bytes = await through(fromBase64url(found.letters), new DecompressionStream("deflate"), MAP_LINK_MAX_BYTES, 1024);
    need(bytes, TOO_LARGE);
    return openPacked(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  } catch (e) { return { ok: false, reason: e instanceof Refusal ? e.message : DAMAGED }; }
}

export { coveredPieces, decodeMapLink, encodeMapLink, isMapLink, linkPlayerCopy, MAP_LINK_MAX_BYTES, MAP_LINK_MAX_CHARS, MAP_LINK_MAX_DEPTH, MAP_LINK_MAX_EDGES, MAP_LINK_MAX_LABELS, MAP_LINK_MAX_LEVELS, MAP_LINK_MAX_LIGHTS, MAP_LINK_MAX_OBJECTS, MAP_LINK_MAX_SAVED, MAP_LINK_MAX_SECRETS, MAP_LINK_READ_MAX_CHARS, MAP_LINK_VERSION, MAP_LINK_WARN_CHARS, mapLinksSupported, packMap, playerLighting, RESIZED, SEE_THROUGH, unpackMap, withoutCovered };
export type { MapLinkDecoded, MapLinkEncoded };
