import { FENCES } from "./fences";
import { canonical, DOOR_STATES, DOOR_VARIANTS, EDGE_TYPES, getSetting, makeEdge, MAX_SIZE, migrate, playerView, SCHEMA_VERSION, SETTING_BY_ID, TERRAIN_BY_ID, uid, WINDOW_VARIANTS } from "./model";
import type { Cell, Edge, GridMap, Level, Lighting, MapObject } from "./types";
import { variantOf } from "./variants";

/* ======================================================================
   SECTION: MAP LINK (a share link that carries a whole map, issue #81)
   The seed links of generators.ts carry only what a generator needs. A map
   link carries the map itself, so it also works for a map that was drawn or
   edited by hand. The text after the "#" is "map=1." and then the base64url
   form of the raw deflate of a compact JSON form (docs/SCHEMA.md, "Map
   links"). 1 is the version of the link's own form. The JSON also carries
   the schemaVersion of the map, so migrate() can upgrade an old link.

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
/** The most characters of floor names, notes and wall kinds in the map a link stands for, counted once for every square and edge that has them.
    The link writes each only once, so without this a short link could stand for a map too large to hold. */
const MAP_LINK_MAX_TEXT = 20_000_000;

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

/** What is left of MAP_LINK_MAX_TEXT, shared by all the levels of one link. */
interface Budget { text: number }
function spend(budget: Budget, characters: number): void {
  budget.text -= characters;
  need(budget.text >= 0, TOO_LARGE);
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
    if (kind) spend(budget, count * (kind.terrainId.length + kind.note.length));
    for (let k = 0; k < count; k++) flat.push(kind && { ...kind });
  }
  need(flat.length === size);
  return Array.from({ length: height }, (_, y) => flat.slice(y * width, (y + 1) * width));
}

function readEdges(list: unknown, width: number, height: number, budget: Budget): Edge[] {
  need(isList(list));
  const out: Edge[] = [], places = (width + 1) * (height + 1) * 2;
  for (const group of list) {
    need(isList(group, 4));
    const [type, state, variant, steps] = group;
    need(EDGE_TYPES.includes(type) && textOrNull(state) && textOrNull(variant) && isList(steps) && out.length + steps.length <= places);
    spend(budget, steps.length * ((state?.length || 0) + (variant?.length || 0)));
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
  const levelIds = levels.map(() => uid("lvl")), budget: Budget = { text: MAP_LINK_MAX_TEXT };
  const read = (levels as LooseLinked[][]).map((L, i) => {
    const [levelName, elevation, width, height, lighting, floors, runs, edges, objects] = L;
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

/* ---- The players' link ------------------------------------------------ */
const HEX_COLOUR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
/** The level settings players get: numbers, true, false and null as they are, and a colour only as "#" and hexadecimal digits. No other text goes through. */
function playerLighting(lighting: Lighting): Lighting {
  const kept = Object.entries(lighting).filter(([k, v]) => k !== "fogColor" && (v === null || typeof v === "boolean" || Number.isFinite(v)));
  const fogColor = typeof lighting.fogColor === "string" && HEX_COLOUR.test(lighting.fogColor) ? lighting.fogColor : null;
  return { ...Object.fromEntries(kept), fogColor } as Lighting;
}
/** A door, window or fence kind that this version knows, or the plain one. */
function playerEdge(e: Edge): Edge {
  const v = e.variant || "";
  const known = e.type === "door" ? (DOOR_VARIANTS.includes(v) ? v : "wood") : WINDOW_VARIANTS.includes(v) || Object.hasOwn(FENCES, v) ? v : null;
  return makeEdge(e.x, e.y, e.side, e.type, e.state, known);
}
/** One level of a map as a players' link may carry it: nothing that the Player copy picture of that level does not show.
    Everything is built anew from what is known, so a field that this does not name stays behind. Never changes the map it is given. */
function linkPlayerCopy(map: GridMap, levelIndex: number): GridMap {
  const whole = canonical(map), source = whole.levels[levelIndex];
  if (!source) throw new Error("This map has no level with the number " + levelIndex + ".");
  const settingId = SETTING_BY_ID[whole.settingId] ? whole.settingId : "dungeon";
  const ground = getSetting(settingId).defaultTerrain, seen = playerView(source, { creatures: false });
  const level: Level = {
    id: uid("lvl"), name: "Level 1", elevation: 0, width: seen.width, height: seen.height,
    cells: seen.cells.map((row) => row.map((c) => c && { terrainId: Object.hasOwn(TERRAIN_BY_ID, c.terrainId) ? c.terrainId : ground, passable: c.passable, difficult: c.difficult, note: "" })),
    edges: seen.edges.map(playerEdge),
    objects: seen.objects.map((o) => {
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
  try { new CompressionStream("deflate-raw"); new DecompressionStream("deflate-raw"); return true; } catch (e) { return false; }
}
/** Whether link text, with or without the "#", says that it is a map link. It does not say that the link can be opened. */
const isMapLink = (text: string): boolean => /^#?map=/.test(text);

/** Runs bytes through a compression stream, or gives null as soon as more than `most` bytes have come out.
    The bytes go in a small piece at a time, so a few bytes that would inflate to gigabytes are stopped long before they fill the memory. */
async function through(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream, most: number): Promise<Uint8Array<ArrayBuffer> | null> {
  let at = 0;
  const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(c) { if (at >= bytes.length) c.close(); else c.enqueue(bytes.subarray(at, (at += 1024))); },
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
    const readable = unpackMap(packed); // the reader's limits are the writer's limits, so no link is written that cannot be opened
    if (!readable.ok) return no(readable.reason);
    const bytes = new TextEncoder().encode(JSON.stringify(packed));
    if (bytes.length > MAP_LINK_MAX_BYTES) return no(TOO_LARGE);
    const small = await through(bytes, new CompressionStream("deflate-raw"), MAP_LINK_MAX_BYTES);
    const text = small && "map=" + MAP_LINK_VERSION + "." + toBase64url(small);
    if (!text || text.length > MAP_LINK_READ_MAX_CHARS) return no(TOO_LARGE);
    return { ok: true, text };
  } catch (e) { return no("the map holds something that a link cannot carry"); }
}

/** Link text, with or without the "#", to the map it stands for. The text comes from whoever wrote the link, so it is only ever read as data. */
async function decodeMapLink(text: string): Promise<MapLinkDecoded> {
  try {
    need(typeof text === "string" && isMapLink(text), "this is not a Five Foot Step map link");
    need(text.length - (text.startsWith("#") ? 1 : 0) <= MAP_LINK_READ_MAX_CHARS, "the link is too long");
    const found = /^#?map=(\d+)\.(.*)$/s.exec(text);
    need(found);
    need(found[1] === String(MAP_LINK_VERSION), NEWER);
    need(/^[A-Za-z0-9_-]+$/.test(found[2]) && found[2].length % 4 !== 1);
    need(mapLinksSupported(), "this browser is too old to open a map link, so ask for the map file instead");
    const bytes = await through(fromBase64url(found[2]), new DecompressionStream("deflate-raw"), MAP_LINK_MAX_BYTES);
    need(bytes, TOO_LARGE);
    const packed = unpackMap(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
    if (!packed.ok) return packed;
    const warnings: string[] = [];
    const map = migrate(packed.map, warnings);
    return { ok: true, map, warnings: [...new Set(warnings)] };
  } catch (e) { return { ok: false, reason: e instanceof Refusal ? e.message : DAMAGED }; }
}

export { decodeMapLink, encodeMapLink, isMapLink, linkPlayerCopy, MAP_LINK_MAX_BYTES, MAP_LINK_MAX_CHARS, MAP_LINK_MAX_LEVELS, MAP_LINK_MAX_OBJECTS, MAP_LINK_MAX_TEXT, MAP_LINK_READ_MAX_CHARS, MAP_LINK_VERSION, MAP_LINK_WARN_CHARS, mapLinksSupported, packMap, unpackMap };
export type { MapLinkDecoded, MapLinkEncoded };
