import { FENCES } from "./fences";
import { canonical, CATALOG_BY_ID, DOOR_VARIANTS, EDGE_TYPES, effSize, getSetting, makeEdge, MAX_SIZE, migrate, objectLayer, playerView, SCHEMA_VERSION, SETTING_BY_ID, TERRAIN_BY_ID, uid, WINDOW_VARIANTS } from "./model";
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
   refused, and never opens as another map.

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
/** The most pieces that give light on one level. Each one costs a drawing of its own: 10,000 froze the editor for 2 to 3 seconds. Of 225 generated maps of
    100 by 100 squares, busy and with many hazards, the most on a level was 152 (a volcano). With 1,000 of them, 9,000 other pieces and 10,000 windows on one
    level, the longest freeze on opening and on an edit was about 1 second in Chromium, Firefox and WebKit. */
const MAP_LINK_MAX_LIGHTS = 1_000;
/** The most secret doors on one level. What players see of a secret door beside a fence takes long to find out: 500 took up to 0.6 seconds and 2,000 took
    7. In the same 225 maps the most on a level was 10. */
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
  // Object.fromEntries defines every key, so "__proto__" stays an ordinary key. The four known keys come last, so no further key replaces one.
  return { ...Object.fromEntries(Object.entries(v[4] || {})), ambient: v[0], fogColor: v[1], fogDensity: v[2], openSky: v[3] } as Lighting;
}

function readObject(a: unknown, id: string, levelIds: string[], objectIds: string[][]): MapObject {
  need(isList(a, 6) && typeof a[0] === "string" && a.slice(1, 6).every((n) => Number.isFinite(n)) && (a[6] === undefined || isRecord(a[6])));
  need(!isTaken(a[0]), "the map has an object with a name that no object can have");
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

/** The pieces whose drawing hides what lies under them on the map. Measured in the four map styles with a trapdoor, a ladder and a chest under each
    square: at most about a third of one still shows (the giant bed's edges; elsewhere under 31 in 100). A new piece that is as solid belongs here. */
const COVERS = new Set([
  "alchemy_table", "altar", "banquet_table", "battlement_corner", "bed", "bridge", "bunk_bed", "burial_niches", "crystal_ball", "cupboard", "desk",
  "dragon_eggs", "fireplace", "forge", "giant_bed", "giant_hearth", "hatch", "market_stall", "murder_hole", "open_sarcophagus", "ossuary_wall", "rug",
  "sarcophagus", "scroll_rack", "sealed_slab", "signal_fire", "specimen_tank", "stairs_down", "stairs_up", "star_map", "table", "tent", "throne",
  "tree", "unfinished_golem", "workbench",
]);
/** A ladder is narrow, so these hide it too, and nothing larger: on at least one of their squares, under 10 in 100 of a ladder still shows. */
const HIDES_LADDER = new Set(["bedroll", "coffin", "gangplank", "plank_cot", "rowboat"]);
/** The pieces of a level that lie hidden: every square of one is under a piece in COVERS (for a ladder, or in HIDES_LADDER) that is drawn after it (a later layer, or later in the same
    layer). The four corners of a piece of 3 by 3 squares or more do not count as covered. A piece that gives light is never hidden, because its light
    shows. A players' link leaves these pieces out: give this the level as playerView() makes it, with creatures off, to count them. */
function coveredPieces(level: Level): MapObject[] {
  const under = new Set<string>(), overLadder = new Set<string>(), hidden: MapObject[] = [];
  const drawn = level.objects.map((o, i): [MapObject, number] => [o, objectLayer(o) * 1e6 + i]).sort((a, b) => b[1] - a[1]); // the top one first
  for (const [o] of drawn) {
    const [w, h] = effSize(o), squares: [number, number][] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) squares.push([x, y]);
    const light = Object.hasOwn(CATALOG_BY_ID, o.typeId) && CATALOG_BY_ID[o.typeId].light;
    if (!light && squares.every(([x, y]) => { const at = o.x + x + "," + (o.y + y); return under.has(at) || (o.typeId === "ladder" && overLadder.has(at)); })) hidden.push(o);
    const covers = COVERS.has(o.typeId) ? under : HIDES_LADDER.has(o.typeId) ? overLadder : null;
    if (covers) for (const [x, y] of squares) if (!(w > 2 && h > 2 && (x === 0 || x === w - 1) && (y === 0 || y === h - 1))) covers.add(o.x + x + "," + (o.y + y));
  }
  return hidden;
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
  const ground = getSetting(settingId).defaultTerrain, seen = playerView(source, { creatures: false }), hidden = new Set(coveredPieces(seen));
  const level: Level = {
    id: uid("lvl"), name: "Level 1", elevation: 0, width: seen.width, height: seen.height,
    // A square that nobody can enter draws as a cross, and never with the mark for difficult ground.
    cells: seen.cells.map((row) => row.map((c) => c && { terrainId: Object.hasOwn(TERRAIN_BY_ID, c.terrainId) ? c.terrainId : ground, passable: c.passable, difficult: c.passable && c.difficult, note: "" })),
    edges: seen.edges.map(playerEdge),
    // A door is an edge. An object with a door's id, which only a file changed by hand holds, is left out, because its name would say "secret".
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

export { coveredPieces, COVERS, HIDES_LADDER, decodeMapLink, encodeMapLink, isMapLink, linkPlayerCopy, MAP_LINK_MAX_BYTES, MAP_LINK_MAX_CHARS, MAP_LINK_MAX_EDGES, MAP_LINK_MAX_LEVELS, MAP_LINK_MAX_LIGHTS, MAP_LINK_MAX_OBJECTS, MAP_LINK_MAX_SAVED, MAP_LINK_MAX_SECRETS, MAP_LINK_READ_MAX_CHARS, MAP_LINK_VERSION, MAP_LINK_WARN_CHARS, mapLinksSupported, packMap, playerLighting, unpackMap };
export type { MapLinkDecoded, MapLinkEncoded };
