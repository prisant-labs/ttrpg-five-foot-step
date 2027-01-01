/* ======================================================================
   SECTION: MODEL
   Renderer-independent data. Nothing in this section touches the DOM or a
   canvas, so it ports straight to TypeScript in phase 2.
     - schema constants, terrain table, setting theme packs, object catalog
     - pure helpers (cells, edges, objects, distance)
     - canonical() / serialize() / migrate()
   ====================================================================== */

import { FENCES, isFence, isGate, isLow } from "./fences";
import { CATALOG } from "./tables/catalog";
import { SETTINGS, SETTING_GROUPS } from "./tables/settings";
import { TERRAINS } from "./tables/terrains";
import type { CatalogEntry, Category, Cell, DoorState, Edge, EdgeSide, EdgeType, EraseMode, EraseTargets, GridMap, Level, MapObject, NearestEdge, Setting, Terrain } from "./types";

// A save of any age, as canonical() reads it: every field may be missing or the wrong type, and the code checks each one before it uses it.
type LooseSave = any;
// A save of an older schema version, as MIGRATIONS and migrate() read it. Its shape is not today's GridMap, and there is one shape per version.
type LooseOldSave = any;
// measureFeet turns its second argument into a number with unary plus and takes the default of 5 feet unless the result is positive, so callers may pass a number, a numeric string, null or nothing.
type LooseFeet = any;
// What setEdge reads from an edge to stamp. Type "none" clears the edge instead (Prebuilt edges use it).
type EdgeSpec = Partial<Omit<Edge, "type">> & { type: EdgeType | "none" };

const SCHEMA_VERSION = 2; // v2 adds map.seed (generator seed or null) and level.lighting.openSky (true, false, or null = setting default)
const GRID_FEET = 5;
const DEFAULT_SIZE = 30;
const MAX_SIZE = 200;
const VOID_BRUSH = "__void__"; // editor-only brush id, never written to a save

/** The floors by id. Like the two tables below, it has no prototype, so a name every object inherits ("constructor", "toString") is an unknown floor like any other. */
const TERRAIN_BY_ID: Record<string, Terrain> = Object.assign(Object.create(null), Object.fromEntries(TERRAINS.map((t) => [t.terrainId, t])));

/** The settings by id. The table has no prototype, so a name every object inherits ("constructor", "toString") is an unknown setting like any other. */
const SETTING_BY_ID: Record<string, Setting> = Object.assign(Object.create(null), Object.fromEntries(SETTINGS.map((s) => [s.settingId, s])));
/** The setting to draw and generate with. An unknown id (a newer version's setting) gives Dungeon; the map keeps its own id. */
const getSetting = (id: string): Setting => SETTING_BY_ID[id] || SETTINGS[0];

/** The catalog by id, without a prototype as above: a file can name any word as a kind of object. */
const CATALOG_BY_ID: Record<string, CatalogEntry> = Object.assign(Object.create(null), Object.fromEntries(CATALOG.map((e) => [e.typeId, e])));
const CATEGORIES: Category[] = [
  { id: "door", name: "Doors" }, { id: "hazard", name: "Hazards" }, { id: "furniture", name: "Furniture" },
  { id: "decor", name: "Decor" }, { id: "structure", name: "Structures" },
  { id: "terrain", name: "Nature" }, { id: "light", name: "Light" }, { id: "ship", name: "Ships and shore" },
  { id: "connector", name: "Connectors" }, { id: "creature", name: "Creatures" }, { id: "marker", name: "Markers" },
];
/** What a connector usually pairs with on the other level. */
const COUNTERPART: Record<string, string> = { stairs_up: "stairs_down", stairs_down: "stairs_up", ladder: "ladder", trapdoor: "ladder", hatch: "ladder", portal: "portal", spiral_stairs: "spiral_stairs", rope: "rope" };
const isConnector = (o: MapObject | null): boolean => !!(o && CATALOG_BY_ID[o.typeId] && CATALOG_BY_ID[o.typeId].connector);
const DOOR_VARIANTS: string[] = ["wood", "iron", "double", "portcullis", "barred", "curtain", "archway", "gate", "iron_gate"];
/** Window types live in the edge's variant field. null is the plain window. makeEdge keeps an unknown window type (a newer build's), so it survives a load and save; it draws as a plain window.
    Fences (fences.ts) are window types too, and have a list of their own because they do not look like windows. */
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
  a.passable === b.passable && a.difficult === b.difficult && a.note === b.note && sameExtras(a, b, CELL_KEYS));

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
    const e = withExtras(makeEdge(x, y, side, edge.type, edge.state, edge.variant), edge, EDGE_KEYS);
    level.edges.push(e); m.set(k, e);
  } else m.delete(k);
  return prev;
}
function makeEdge(x: number, y: number, side: EdgeSide, type: EdgeType, state?: DoorState | null, variant?: string | null): Edge {
  const isDoor = type === "door";
  return {
    x, y, side, type,
    // An archway has no door to shut, so it is always open. A window or fence type given to a door falls back to a wood door.
    state: isDoor ? (variant === "archway" ? "open" : DOOR_STATES.includes(state!) ? state! : "closed") : null,
    variant: isDoor ? (WINDOW_VARIANTS.includes(variant!) || (!!variant && Object.hasOwn(FENCES, variant)) ? "wood" : variant || "wood") : type === "window" && typeof variant === "string" && variant && !DOOR_VARIANTS.includes(variant) ? variant : null,
  };
}
const edgesEqual = (a: Edge | null, b: Edge | null): boolean => (!a && !b) || (!!a && !!b && a.type === b.type && a.state === b.state && a.variant === b.variant && sameExtras(a, b, EDGE_KEYS));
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
const edgeBlocksSight = (e: Edge | null): boolean => !!e && (e.type === "wall" || e.type === "secret" || (e.type === "door" && e.state !== "open" && e.variant !== "portcullis" && e.variant !== "barred" && !isGate(e)));
const edgeBlocksMove = (e: Edge | null): boolean => !!e && (e.type !== "door" || e.state !== "open");
/** Walk a ray (dx,dy normalised) through the grid; returns how far it gets before a sight-blocking edge or empty space. On a level with open edges empty space lets it pass, and only the border of the map ends it: nothing beyond it can be lit. */
function castRay(level: Level, ox: number, oy: number, dx: number, dy: number, maxDist: number): number {
  let cx = Math.floor(ox), cy = Math.floor(oy);
  if (!getCell(level, cx, cy)) return 0;
  const over = level.lighting?.openEdges === true, sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
  const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity, tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  let tx = dx !== 0 ? (dx > 0 ? cx + 1 - ox : ox - cx) * tdx : Infinity;
  let ty = dy !== 0 ? (dy > 0 ? cy + 1 - oy : oy - cy) * tdy : Infinity;
  for (let i = 0; i < 80; i++) {
    if (tx < ty) {
      if (tx >= maxDist) return maxDist;
      if (edgeBlocksSight(getEdge(level, sx > 0 ? cx + 1 : cx, cy, "w")) || (over ? cx + sx < 0 || cx + sx >= level.width : !getCell(level, cx + sx, cy))) return tx;
      cx += sx; tx += tdx;
    } else {
      if (ty >= maxDist) return maxDist;
      if (edgeBlocksSight(getEdge(level, cx, sy > 0 ? cy + 1 : cy, "n")) || (over ? cy + sy < 0 || cy + sy >= level.height : !getCell(level, cx, cy + sy))) return ty;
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
/** Flat pieces that are part of the ground, as a pool or a drift is. They lie in the layer of the hazards, so that a trap or thin ice laid on one of them
    lies on top of it. objectLayer is what the picture, a click (objectAt) and a players' link all read, so the three agree. They also fill any size they are given. */
const GROUND_PIECES: ReadonlySet<string> = new Set(["glow_lichen", "rimstone_pool", "snow_drift", "ice_hole"]);
const objectLayer = (o: MapObject): 0 | 1 | 2 => {
  const e = CATALOG_BY_ID[o.typeId];
  return !e ? 1 : e.category === "hazard" || GROUND_PIECES.has(e.typeId) ? 0 : e.category === "marker" || e.creature ? 2 : 1;
};
/** The automatic label for the next creature of a type: its name and one more than the highest number among that type's automatic labels
    on the level (plus any not yet placed, in `more`). It never fills a gap, so two creatures in one fight never share a number.
    A number in a name the DM wrote does not count ("Locker 41", "Goblin 07"): the next label would carry it on, plus one, to the players.
    The number players see for such a creature does count (publicNumbers): if the next one took it, only the named creature would get a new number, which points at it. */
function creatureLabel(level: Level, typeId: string, more?: MapObject[]): string {
  const e = CATALOG_BY_ID[typeId], mine = level.objects.concat(more || []).filter((o) => o.typeId === typeId); let top = 0;
  for (const n of publicNumbers({ objects: mine }).values()) top = Math.max(top, n || 0);
  for (const o of mine) {
    const label = (o.props && o.props.label) || "";
    if (label.startsWith(e.name + " ") && /^[1-9]\d*$/.test(label.slice(e.name.length + 1))) top = Math.max(top, +label.slice(e.name.length + 1));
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

/** How many levels of lists and objects in an unknown value canonical() sorts. Sorting calls itself once for each level, so without a stop a very
    deep value ends in a stack overflow, and a file that opened before would no longer open. Anything deeper is kept as it arrived. */
const SORT_DEPTH = 100;
/** A copy of a value with the keys of every plain object sorted by code unit, down to SORT_DEPTH, so that every computer writes the same text.
    Arrays keep their order. Object.fromEntries defines each key, so "__proto__" stays an ordinary key. JavaScript itself lists whole-number keys first. */
function sortKeys(v: unknown, depth: number): unknown {
  if (depth > SORT_DEPTH || !v || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map((x) => sortKeys(x, depth + 1));
  if (Object.getPrototypeOf(v) !== Object.prototype) return v;
  return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys((v as Record<string, unknown>)[k], depth + 1)]));
}
// Include optional and retired names even when they are absent from the output.
const MAP_KEYS = new Set(["schemaVersion", "id", "name", "settingId", "gridFeetPerCell", "seed", "levels", "level"]);
const LEVEL_KEYS = new Set(["id", "name", "elevation", "width", "height", "cells", "edges", "objects", "lighting"]);
const LIGHT_KEYS = new Set(["ambient", "fogColor", "fogDensity", "openSky", "openEdges"]);
const CELL_KEYS = new Set(["terrainId", "passable", "difficult", "note"]);
const EDGE_KEYS = new Set(["x", "y", "side", "type", "state", "variant", "open"]);
const OBJECT_KEYS = new Set(["id", "typeId", "x", "y", "rotation", "w", "h", "props"]);
const PROP_KEYS = new Set(["locked", "trapDC", "label", "linkedLevelId", "linkedObjectId"]);

// Bird's-eye wraps player levels in a spread of the original map. Carry the audience through
// withoutCovered's shallow copy so canonical also strips the map's own extras. JSON cannot set this flag.
const PLAYER_LEVEL = Symbol("Player copy");

function withExtras<T extends object>(known: T, source: object, keys: Set<string>): T {
  if (!source || typeof source !== "object" || (Array.isArray(source) && keys !== PROP_KEYS)) return known;
  const extra = Object.keys(source).filter((k) => !keys.has(k)).sort();
  for (const k of extra) {
    // Define an own property even for "__proto__".
    Object.defineProperty(known, k, { value: sortKeys((source as Record<string, unknown>)[k], 1), writable: true, enumerable: true, configurable: true });
  }
  return known;
}
function sameExtras(a: object, b: object, keys: Set<string>): boolean {
  const hasExtras = (value: object) => Object.keys(value).some((k) => !keys.has(k));
  if (!hasExtras(a) && !hasExtras(b)) return true;
  return JSON.stringify(withExtras({}, a, keys)) === JSON.stringify(withExtras({}, b, keys));
}
// Count without allocating a keys array for each of up to 120,000 cells.
function fieldCount(value: object): number {
  let count = 0;
  for (const _key in value) count++;
  return count;
}
function savedCell(c: LooseSave): Cell | null {
  if (!c || typeof c !== "object" || typeof c.terrainId !== "string") return null;
  // Avoid the terrain lookup and sorting on the common path through a full map.
  if (typeof c.passable === "boolean" && typeof c.difficult === "boolean" && typeof c.note === "string" && fieldCount(c) === CELL_KEYS.size) {
    return { terrainId: c.terrainId, passable: c.passable, difficult: c.difficult, note: c.note };
  }
  const t = TERRAIN_BY_ID[c.terrainId];
  return withExtras({
    terrainId: c.terrainId,
    passable: typeof c.passable === "boolean" ? c.passable : t?.passable ?? true,
    difficult: typeof c.difficult === "boolean" ? c.difficult : t?.difficult ?? false,
    note: typeof c.note === "string" ? c.note : "",
  }, c, CELL_KEYS);
}
function canonical(m: LooseSave, warnings?: string[]): GridMap {
  const warn = (msg: string) => { if (warnings) warnings.push(msg); };
  const str = <D extends string | null>(v: unknown, d: D): string | D => (typeof v === "string" ? v : d);
  const int = (v: LooseSave, d: number): number => (Number.isFinite(+v) && v !== null && v !== "" ? Math.round(+v) : d);
  const numOrNull = (v: LooseSave): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(+v) ? null : +v);
  // An unknown setting is kept, like an unknown floor or object: a newer version made this map, and replacing the id would lose its setting at the next save.
  const settingId = str(m.settingId, "") || SETTINGS[0].settingId;
  if (m.settingId && typeof m.settingId !== "string") warn("The setting is not a name, using Dungeon.");
  if (!SETTING_BY_ID[settingId]) warn('Unknown setting "' + settingId + '" kept. The map looks like a dungeon in this version.');
  const out: GridMap = {
    schemaVersion: SCHEMA_VERSION,
    id: str(m.id, "") || uid("map"),
    name: str(m.name, "") || "Untitled map",
    settingId,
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
        ...(L.lighting && L.lighting.openEdges === true ? { openEdges: true as const } : {}), // written only when it is on, so a map without it saves as it always did
      },
    };
    withExtras(level.lighting, L.lighting, LIGHT_KEYS);
    for (let y = 0; y < height; y++) {
      const src = Array.isArray(L.cells) && Array.isArray(L.cells[y]) ? L.cells[y] : [];
      const row: (Cell | null)[] = new Array(width);
      for (let x = 0; x < width; x++) {
        row[x] = savedCell(src[x]);
      }
      level.cells.push(row);
    }
    const edgeSeen = new Map<string, Edge>();
    for (const e of Array.isArray(L.edges) ? L.edges : []) {
      if (!e || !EDGE_TYPES.includes(e.type)) continue; // "none" and unknown types are simply absent
      const x = int(e.x, -1), y = int(e.y, -1);
      if (!edgeValid(level, x, y, e.side)) { warn("Dropped an edge outside the level."); continue; }
      edgeSeen.set(edgeKey(x, y, e.side), withExtras(makeEdge(x, y, e.side, e.type, e.state, str(e.variant, null)), e, EDGE_KEYS));
    }
    level.edges = [...edgeSeen.values()].sort((a, b) => a.y - b.y || a.x - b.x || (a.side < b.side ? -1 : a.side > b.side ? 1 : 0));
    for (const o of Array.isArray(L.objects) ? L.objects : []) {
      if (!o || typeof o.typeId !== "string") continue;
      const ce = knownType(o.typeId);
      if (!ce) warn('Unknown object type "' + o.typeId + '" kept as a placeholder.');
      const p = o.props && typeof o.props === "object" ? o.props : {};
      const obj: MapObject = {
        id: freshId(o.id, "obj"), typeId: o.typeId,
        x: int(o.x, 0), y: int(o.y, 0),
        rotation: ((Math.round(int(o.rotation, 0) / 90) * 90) % 360 + 360) % 360,
        w: clamp(int(o.w, ce ? ce.footprint[0] : 1), 1, 20), h: clamp(int(o.h, ce ? ce.footprint[1] : 1), 1, 20),
        props: withExtras({ // known keys first, then any extra keys kept for forward compatibility
          locked: !!p.locked, trapDC: numOrNull(p.trapDC), label: str(p.label, ""),
          linkedLevelId: str(p.linkedLevelId, null), linkedObjectId: str(p.linkedObjectId, null),
        }, p, PROP_KEYS),
      };
      level.objects.push(withExtras(clampObject(level, obj), o, OBJECT_KEYS));
    }
    out.levels.push(withExtras(level, L, LEVEL_KEYS));
  }
  return levels.some((L: LooseSave) => L[PLAYER_LEVEL]) ? out : withExtras(out, m, MAP_KEYS);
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
/** The mark of a library of prebuilts (personal.ts). Whatever carries it is never a map, also when it has levels. */
const LIBRARY_KIND = "five-foot-step-prebuilts";
function migrate(raw: unknown, warnings?: string[]): GridMap {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("This file is not a map: expected a JSON object.");
  if ((raw as { kind?: unknown }).kind === LIBRARY_KIND) throw new Error("This file holds prebuilts, not a\u00a0map.");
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

/* ---- What players see of a creature (the Player copy and the paper standees) ---- */
/** What a creature the DM named shows players: a new number, or nothing at all. A browser preference, never map data. */
type NamedCreatures = "number" | "nothing";

/** The catalog entry of a type this build knows, or undefined. An object's own name such as "constructor" is not a type. */
const knownType = (typeId: string) => (Object.prototype.hasOwnProperty.call(CATALOG_BY_ID, typeId) ? CATALOG_BY_ID[typeId] : undefined);
/** The number in a label that players may read as it stands: the creature's own name, one space and 1 to 99 with no leading zero ("Goblin 3").
    0 for any other label, which counts as a name the DM gave: "Goblin 0", "Goblin 07", "Goblin 4729" and, on a goblin, "Ogre 3".
    isAutoLabel is wider, on purpose: it decides which labels a paste renumbers on the DM's own map. */
function autoNumber(typeId: string, label: string): number {
  const e = knownType(typeId);
  if (!e || !e.creature || !label.startsWith(e.name + " ")) return 0;
  const rest = label.slice(e.name.length + 1);
  return /^[1-9]\d?$/.test(rest) ? Number(rest) : 0;
}
/** The number players see for the creatures of a level: the same on a Player copy, its printed pages and its standees, and the same
    each time for the same level. An automatic label keeps its number. A creature the DM named takes the lowest number no automatic label of its own
    type on the level uses, in the level's object order, never a digit of its label; with named "nothing" it takes none (null). A creature with no label takes a number in the same way when the DM named one of its type,
    or the named one would be the only one with a number. Otherwise it is not listed.
    Each type counts on its own, as automatic labels do: a lone "Ogre 4" beside "Wolf 1" would show that the DM named the ogre. */
function publicNumbers(level: Pick<Level, "objects">, named?: NamedCreatures): Map<MapObject, number | null> {
  const out = new Map<MapObject, number | null>(), used = new Map<string, Set<number>>();
  const labelOf = (o: MapObject) => (o.props && o.props.label) || "";
  const usedBy = (typeId: string) => { let s = used.get(typeId); if (!s) used.set(typeId, s = new Set()); return s; };
  const hasNamed = new Set<string>(); // the types with a creature that gets a new number because the DM named it
  for (const o of level.objects) { const n = autoNumber(o.typeId, labelOf(o)); usedBy(o.typeId).add(n); if (!n && named !== "nothing" && labelOf(o).trim()) hasNamed.add(o.typeId); }
  for (const o of level.objects) {
    const e = knownType(o.typeId), label = labelOf(o);
    if (!e || !e.creature || !(label.trim() || hasNamed.has(o.typeId))) continue;
    let n = autoNumber(o.typeId, label);
    if (!n && named !== "nothing") { const taken = usedBy(o.typeId); n = 1; while (taken.has(n)) n++; taken.add(n); }
    out.set(o, n || null);
  }
  return out;
}

/** How many of the two squares beside an edge have floor. 1 is the outline of a floor, which counts as a wall whether one is drawn or not. */
const floorSides = (L: Level, x: number, y: number, side: EdgeSide): number => Number(!!getCell(L, x, y)) + Number(!!(side === "n" ? getCell(L, x, y - 1) : getCell(L, x - 1, y)));
/** Whether a drawn wall touches one end of an edge, looking along its line past any doors, windows and secret doors, and no further than a fence, which stands in no wall. end 0 is the left or upper end, 1 the other.
    counts, when given, says which walls count. gone holds the edges that are not in the picture: the look ends there. */
function wallAtEnd(L: Level, e: Edge, end: 0 | 1, counts?: (wall: Edge) => boolean, gone?: Set<Edge>): boolean {
  for (let at: Edge | null = e; at;) {
    const north: boolean = at.side === "n", x: number = at.x + (north ? end : 0), y: number = at.y + (north ? 0 : end), self: Edge = at;
    if (([[x - 1, y, "n"], [x, y, "n"], [x, y - 1, "w"], [x, y, "w"]] as [number, number, EdgeSide][]).some(([ex, ey, side]) => { const o = getEdge(L, ex, ey, side); return o !== self && o?.type === "wall" && (!counts || counts(o)); })) return true;
    at = north ? getEdge(L, end ? x : x - 1, y, "n") : getEdge(L, x, end ? y : y - 1, "w");
    if (at && (gone?.has(at) || isLow(at))) return false;
  }
  return false;
}
/** The kind of fence that stands on an edge or touches one of its ends, or null. One in the edge's own line counts first. Where only another gate touches it, that gate names the kind: an iron one a railing, a wooden one a
     wooden fence. A gate takes its kind from this, and leaves this fence behind when it is taken away. */
function fenceNear(L: Level, x: number, y: number, side: EdgeSide): string | null {
  const n = side === "n", [dx, dy] = n ? [1, 0] : [0, 1];
  const at: [number, number, EdgeSide][] = [[x, y, side], [x - dx, y - dy, side], [x + dx, y + dy, side]];
  for (const [vx, vy] of [[x, y], [x + dx, y + dy]]) at.push(n ? [vx, vy - 1, "w"] : [vx - 1, vy, "n"], n ? [vx, vy, "w"] : [vx, vy, "n"]);
  const found = at.map(([ex, ey, s]) => getEdge(L, ex, ey, s)), fence = found.find(isFence), gate = found.slice(1).find(isGate); // the first one is the edge itself
  return fence ? fence.variant : gate ? (gate.variant === "iron_gate" ? "railing" : "fence") : null;
}
/** Whether the outline of a floor is drawn at one end of an edge of it: a wall, a door or a window of an outline touches that end, also round the corner. A secret door says nothing itself,
    because the copy may leave it out too, so the outline is followed past it. A ring of secret doors only is drawn all round.
    A work list, not recursion: a long row of secret doors would overflow the stack. */
function outlineAtEnd(L: Level, e: Edge, end: 0 | 1): boolean {
  const seen = new Set([e]), work: [Edge, 0 | 1][] = [[e, end]];
  for (let next = work.pop(); next; next = work.pop()) {
    const [at, atEnd] = next, x = at.x + (at.side === "n" ? atEnd : 0), y = at.y + (at.side === "n" ? 0 : atEnd);
    for (const [ex, ey, side] of [[x - 1, y, "n"], [x, y, "n"], [x, y - 1, "w"], [x, y, "w"]] as [number, number, EdgeSide][]) {
      const o = getEdge(L, ex, ey, side); if (!o || o === at || floorSides(L, ex, ey, side) !== 1) continue;
      if (o.type !== "secret" || seen.has(o)) return true;
      seen.add(o); work.push([o, ex === x && ey === y ? 1 : 0]);
    }
  }
  return false;
}
/** Whether a secret door on the outline of a floor stands in a drawn wall. From the door the outline is followed both ways, past doors, windows and other secret doors,
    to the first edge that says so: a wall, or an edge with nothing drawn. A way also ends, with no answer, where the outline turns into another part of the floor (a corridor
    meets a room there, and may be drawn in another way) or meets a wall across the floor. One edge with nothing drawn is a no. With no answer from either way, there must be an edge
    on the other side of the floor, and one of three things. The outline is drawn at both ends of the door, by doors or windows too: this holds for every door of a fully drawn outline, so
    that none leaves a gap there. Or a wall of an outline touches one end. Or drawn walls touch both ends and one of them runs on in the door's own line, where leaving the door out would
    show a gap; this one can still make the door the only wall of its outline. A wall across the floor alone is not enough, or that would happen beside every such wall. */
function inDrawnWall(L: Level, e: Edge): boolean {
  type V = [number, number];
  const plus = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1]], minus = (a: V): V => [-a[0], -a[1]], floor = (c: V) => !!getCell(L, c[0], c[1]);
  /** The edge of square c that a step along q crosses to enter it. */
  const entry = (c: V, q: V) => (q[0] ? getEdge(L, q[0] > 0 ? c[0] : c[0] + 1, c[1], "w") : getEdge(L, c[0], q[1] > 0 ? c[1] : c[1] + 1, "n"));
  const into: V = e.side === "n" ? [0, 1] : [1, 0], low = floor([e.x, e.y]), home: V = low ? [e.x, e.y] : plus([e.x, e.y], minus(into)), inward = low ? into : minus(into);
  const along: V = [inward[1], inward[0]]; let wall = false;
  for (const way of [along, minus(along)]) {
    let c = home, q = inward, d = way, at: Edge | null = e;
    do {
      const next = plus(c, d);
      if (!floor(next)) { const turn = d; d = q; q = minus(turn); } // round the corner of its own square
      else if (entry(c, minus(d)) || floor(plus(next, minus(q)))) break;
      else c = next;
      at = entry(c, q);
      if (!at) return false;
      if (at.type === "wall") { wall = true; break; }
    } while (at !== e);
  }
  if (wall) return true;
  let c = home; while (!entry(c, minus(inward)) && floor(plus(c, inward))) c = plus(c, inward);
  if (!entry(c, minus(inward))) return false;
  if (outlineAtEnd(L, e, 0) && outlineAtEnd(L, e, 1)) return true;
  const outline = (w: Edge) => floorSides(L, w.x, w.y, w.side) === 1, inLine = (w: Edge) => w.side === e.side;
  return ([0, 1] as const).some((end) => wallAtEnd(L, e, end, outline) || (wallAtEnd(L, e, end, inLine) && wallAtEnd(L, e, end ? 0 : 1)));
}
/** The secret doors a Player copy leaves out, because a wall drawn there would be the only one in the picture and show where the door is: those on the outline of a floor
    that has no drawn wall there, such as one painted with the Brush, and those with no floor on either side that stand in no line of walls. Nothing opens: floor beside empty space is a wall already. With open edges (Lighting.openEdges) the drop is open there, as beside it.
    With open edges a door with the outline drawn at both its ends stays, by a door or a window too: left out, it would be a gap one square wide in that line, right where the door is.
    Where a fence or a gate is beside the door, fencedSecrets has the last word. */
function bareSecrets(level: Level): Set<Edge> {
  const open = level.lighting.openEdges === true;
  return new Set(level.edges.filter((e) => {
    const sides = e.type === "secret" ? floorSides(level, e.x, e.y, e.side) : 2;
    return sides === 1 ? !inDrawnWall(level, e) && !(open && outlineAtEnd(level, e, 0) && outlineAtEnd(level, e, 1)) : sides === 0 && !(wallAtEnd(level, e, 0) && wallAtEnd(level, e, 1));
  }));
}
/** What stands at one end of a secret door, looked for past other secret doors, ordinary doors and gates, in line and round corners. A gate or a door says nothing about the line it stands in: what comes after it does.
    drawn: an edge that is no secret door touches that end. outline: such an edge runs along the outline of a floor. wall: a wall touches that end, with no door or gate between. built: a wall, a plain window or an ordinary door does. walled: a wall or a plain window comes there, because a window is part of a wall.
    low: a fence or a gate does. fence: the kind of the nearest one, by how well it fits: [0] a fence in the door's own line, [1] a fence round a corner, [2] and [3] the same for a gate, which names the kind as in fenceNear.
    inLine: a wall goes on in the door's own line, with nothing but secret doors and windows between, and no other wall, window or door turns or crosses before it. Where one does, a building has its corner there, and the door stands outside of it.
    across: the door's own line ends, after any secret doors in it, at a line that runs straight across it. turn: that line runs to one side only, -1 up or left, 1 down or right; else 0.
    doors: the secret doors that touch that end themselves. A work list, not recursion, as in outlineAtEnd. */
interface Beside { drawn: boolean; outline: boolean; wall: boolean; built: boolean; walled: boolean; inLine: boolean; across: boolean; turn: -1 | 0 | 1; low: boolean; fence: (string | null)[]; doors: Edge[] }
function besideSecret(L: Level, e: Edge, end: 0 | 1): Beside {
  const out: Beside = { drawn: false, outline: false, wall: false, built: false, walled: false, inLine: false, across: false, turn: 0, low: false, fence: [null, null, null, null], doors: [] };
  const seen = new Set([e]), work: [Edge, 0 | 1, boolean, boolean][] = [[e, end, true, true]]; // an edge, its far end, whether the way there ran straight, and whether it met no door or gate
  for (let i = 0; i < work.length; i++) {
    const [at, atEnd, straight, close] = work[i], x = at.x + (at.side === "n" ? atEnd : 0), y = at.y + (at.side === "n" ? 0 : atEnd);
    for (const [ex, ey, side] of [[x - 1, y, "n"], [x, y, "n"], [x, y - 1, "w"], [x, y, "w"]] as [number, number, EdgeSide][]) {
      const o = getEdge(L, ex, ey, side); if (!o || seen.has(o)) continue;
      seen.add(o); const line = straight && side === e.side;
      if (o.type !== "secret") { out.drawn = true; if (at === e && floorSides(L, ex, ey, side) === 1) out.outline = true; } else if (at === e) out.doors.push(o);
      if (isLow(o)) { out.low = true; out.fence[(isGate(o) ? 2 : 0) + (line ? 0 : 1)] ||= isFence(o) ? o.variant : o.variant === "iron_gate" ? "railing" : "fence"; if (isFence(o)) continue; }
      if (close && o.type !== "secret" && !isLow(o)) out.built = true;
      if (o.type === "wall" || o.type === "window") { out.walled = true; if (o.type === "wall" && close) out.wall = true; }
      else work.push([o, ex === x && ey === y ? 1 : 0, line, close && o.type === "secret"]);
    }
  }
  const n = e.side === "n", step = end ? 1 : -1;
  for (let i = step, row = true; ; i += step) { // row: only secret doors so far
    const x = e.x + (n ? i : 0), y = e.y + (n ? 0 : i), vx = n && !end ? x + 1 : x, vy = !n && !end ? y + 1 : y; // the next edge in line, and the corner of the squares before it
    const o = getEdge(L, x, y, e.side), turns = n ? [getEdge(L, vx, vy - 1, "w"), getEdge(L, vx, vy, "w")] : [getEdge(L, vx - 1, vy, "n"), getEdge(L, vx, vy, "n")];
    if (row && (turns.some(Boolean) || o?.type !== "secret")) { out.across = turns.every(Boolean); out.turn = out.across || !turns.some(Boolean) ? 0 : turns[0] ? -1 : 1; row = false; }
    if (turns.some((t) => t && !isLow(t))) return out;
    if (o && (o.type === "secret" || (o.type === "window" && !isLow(o)))) continue;
    out.inLine = o?.type === "wall"; return out;
  }
}
/** The other side of the room or pen that lies beside an edge: the first edge drawn straight across its floor, or null. way: which side of the edge to look at, as Beside.turn. */
function facing(L: Level, e: Edge, way: -1 | 0 | 1): Edge | null {
  const n = e.side === "n";
  for (let i = way; way; i += way) {
    const back = way < 0 ? i : i - 1, o = getEdge(L, e.x + (n ? 0 : i), e.y + (n ? i : 0), e.side); // back: the square to cross to reach that edge
    if (!getCell(L, e.x + (n ? 0 : back), e.y + (n ? back : 0))) return null;
    if (o && o.type !== "secret") return o;
  }
  return null;
}
/** What a Player copy draws for each secret door that has a fence or a gate beside it: the kind of fence, "wall", or null for nothing. A secret door that is not in the answer has none beside it, and bareSecrets alone decides.
    A piece of wall in a fence, a piece of fence in a wall, or a gap in either would show where the door is. Beside means at one of its ends, past other secret doors, ordinary doors and gates (besideSecret). In this order:
    1. Nothing: bareSecrets leaves the door out, so it does not divide two squares of floor, and the drawing goes on at one of its ends at most, where another secret door that gets a piece counts as drawn. The fence simply ends there, and no gap shows.
       On the outline of a floor, one of the two ends must also be drawn along the outline. Fences that only cross the floor, such as those between the stalls of a stable, leave the outline undrawn, and a piece at the back of one stall would show the door.
    2. A wall, because the door stands in a wall. Walls or windows come at both of its ends. Or a wall goes on in its own line. Or a wall touches one end, and at the other no fence comes. Or a wall,
       a window or a door touches one end, and at the other comes a fence that is not in the door's own line. That fence may run straight across: the wall between two cells with a railing in front. Or it turns to one side only, and then the other side
       of what it closes off tells (facing): the side wall of a porch faces a wall, the side of a pen faces a fence. Where nothing is drawn there, only a wall at the first end makes it a wall. So a fence or a gate beside the wall of a building changes nothing in that wall.
    3. A piece of fence: all that is left. A fence in the door's own line gives the kind first, then one round a corner, then a gate. This is also the last square of a fence before a building, whether it meets the side of it or runs on in line with its front. */
function fencedSecrets(level: Level, bare: Set<Edge>): Map<Edge, string | null> {
  const out = new Map<Edge, string | null>(); if (!level.edges.some(isLow)) return out;
  const near = new Map<Edge, [Beside, Beside]>(), left = new Set<Edge>(), sides = (e: Edge) => floorSides(level, e.x, e.y, e.side);
  for (const e of level.edges) {
    if (e.type !== "secret") continue;
    const a = besideSecret(level, e, 0), b = besideSecret(level, e, 1); if (!a.low && !b.low) continue;
    near.set(e, [a, b]); if (bare.has(e)) left.add(e);
  }
  const stays = (d: Edge) => !left.has(d) && (near.has(d) || !bare.has(d));
  for (let before = -1; before !== left.size;) { // a door that gets a piece is itself something drawn beside the next one
    before = left.size;
    for (const e of left) { const ends = near.get(e)!; if (ends.every((end) => end.drawn || end.doors.some(stays)) && (sides(e) !== 1 || ends.some((end) => end.outline || end.doors.some((d) => stays(d) && sides(d) === 1)))) left.delete(e); }
  }
  /** Whether a wall at end a decides, whatever comes at end b. */
  const holds = (e: Edge, a: Beside, b: Beside) => {
    if (a.inLine || (a.wall && !b.low)) return true;
    if (!a.built || !b.low || b.fence[0] || b.fence[2]) return false;
    const other = facing(level, e, b.turn);
    return other ? !isLow(other) : a.wall || b.across;
  };
  for (const [e, [a, b]] of near) out.set(e, left.has(e) ? null : (a.walled && b.walled) || holds(e, a, b) || holds(e, b, a) ? "wall" : [0, 1, 2, 3].map((fit) => a.fence[fit] || b.fence[fit]).find(Boolean)!);
  return out;
}
/** How many secret doors a Player copy still shows as a wall that stands alone: between two squares of floor, with no drawn wall at either end. Leaving such a door out would open the way.
    A secret door beside it that the copy leaves out, or draws as a piece of fence, joins it to nothing. A secret door with a fence or a gate beside it is drawn as a piece of that fence, or it stands in a wall (fencedSecrets).
    So it counts only as a piece of wall that touches nothing at all, because the secret doors between it and that wall are left out. */
function loneSecrets(level: Level): number {
  const gone = bareSecrets(level), fenced = fencedSecrets(level, gone);
  for (const [e, look] of fenced) if (look === "wall") gone.delete(e); else gone.add(e);
  const wall = (e: Edge, end: 0 | 1) => wallAtEnd(level, e, end, undefined, gone);
  const touched = (e: Edge) => [besideSecret(level, e, 0), besideSecret(level, e, 1)].some((end) => end.drawn || end.doors.some((d) => (fenced.has(d) ? fenced.get(d) : !gone.has(d))));
  return level.edges.filter((e) => e.type === "secret" && floorSides(level, e.x, e.y, e.side) === 2 && (fenced.has(e) ? fenced.get(e) === "wall" && !touched(e) : !wall(e, 0) && !wall(e, 1))).length;
}
/** A copy of a level that is safe to show players: no concealed traps or DM markers (catalog dmOnly),
    no object of a type this build does not know (a newer save could hold a hidden creature or trap), no DM labels or cell notes, and secret doors
    drawn as plain wall, or left out where that would be the only wall (bareSecrets; loneSecrets counts those that must stay), or drawn as a piece of the fence they stand in (fencedSecrets). Creatures are left out unless opts.creatures is true. A kept creature keeps its automatic label ("Goblin 3"); one the DM
    named shows the same form with the number publicNumbers gives it, so it does not stand out, or nothing with opts.named "nothing". Never changes the level it is given. */
function playerView(level: Level, opts?: { creatures?: boolean; named?: NamedCreatures }): Level {
  const objects: MapObject[] = [], keep = !!(opts && opts.creatures), numbers = publicNumbers(level, opts && opts.named);
  for (const o of level.objects) {
    const ce = knownType(o.typeId);
    if (!ce || ce.dmOnly || (ce.creature && !keep)) continue;
    let label = "";
    const n = ce.creature && numbers.get(o);
    if (n) label = ce.name + " " + n;
    const { id, typeId, x, y, rotation, w, h } = o;
    const { locked, trapDC, linkedLevelId, linkedObjectId, side } = o.props;
    const props: MapObject["props"] = { locked, trapDC, label, linkedLevelId, linkedObjectId };
    if (side === "ally" || side === "neutral") props.side = side;
    if (typeof o.props.variant === "string") props.variant = o.props.variant;
    objects.push({ id, typeId, x, y, rotation, w, h, props });
  }
  const bare = bareSecrets(level), fenced = fencedSecrets(level, bare), edges: Edge[] = [];
  for (const e of level.edges) {
    if (e.type !== "secret") {
      const { x, y, side, type, state, variant } = e;
      edges.push({ x, y, side, type, state, variant });
      continue;
    }
    const look = fenced.has(e) ? fenced.get(e) : bare.has(e) ? null : "wall";
    if (look) edges.push(look === "wall" ? makeEdge(e.x, e.y, e.side, "wall") : makeEdge(e.x, e.y, e.side, "window", null, look));
  }
  const cells = level.cells.map((row) => row.map((c) => (c ? { terrainId: c.terrainId, passable: c.passable, difficult: c.difficult, note: "" } : c)));
  const { id, name, elevation, width, height } = level;
  const { ambient, fogColor, fogDensity, openSky, openEdges } = level.lighting;
  const lighting = { ambient, fogColor, fogDensity, openSky, ...(openEdges === true ? { openEdges } : {}) };
  const view = { id, name, elevation, width, height, cells, edges, objects, lighting, [PLAYER_LEVEL]: true };
  return view;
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
  edgeBlocksSight, edgeBlocksMove, castRay, flicker, levelBelow, locateObject, isConnector, COUNTERPART, playerView, loneSecrets, publicNumbers, creatureLabel, isAutoLabel,
};

export { fenceNear, canonical, castRay, CATALOG, CATALOG_BY_ID, catalogFor, CATEGORIES, cellsEqual, clamp, clampObject, clone, COUNTERPART, creatureLabel, DEFAULT_SIZE, DOOR_STATES, DOOR_VARIANTS, EDGE_TYPES, edgeBlocksMove, edgeBlocksSight, edgeKey, edgesEqual, edgeValid, effSize, ERASE_MODES, eraseIsEmpty, eraseTargetAt, eraseTargets, feetBetween, findObject, flicker, getCell, getEdge, getSetting, GRID_FEET, GROUND_PIECES, inBounds, isAutoLabel, isConnector, LIBRARY_KIND, levelBelow, locateObject, loneSecrets, makeCell, makeEdge, makeLevel, makeMap, makeObject, MAX_SIZE, measureFeet, measureSquares, migrate, Model, nearestEdge, objectAt, objectLayer, playerView, publicNumbers, radiusCells, roundTripOk, SCHEMA_VERSION, serialize, setEdge, SETTING_BY_ID, SETTING_GROUPS, SETTINGS, TERRAIN_BY_ID, TERRAINS, uid, VOID_BRUSH, WINDOW_VARIANTS };
export type { NamedCreatures };
