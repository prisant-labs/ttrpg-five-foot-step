// Dress this room, and the scatter for a brush (issue #40). Pure functions: they read a map and return the objects to add, and the caller adds them as one
// history step. Nothing here changes the map, and nothing here touches the generators, so no seed or share link changes.
import { isFence } from "./fences";
import { CATALOG_BY_ID, effSize, getCell, getEdge, makeObject } from "./model";
import { buildNav } from "./nav";
import type { Cell, Edge, GridMap, Level, MapObject } from "./types";

type DressDensity = "sparse" | "normal" | "crowded";
interface RoomLimits {
  /** How far from the start square the room may reach, in squares. */
  radius?: number;
  /** The most squares a room may hold. */
  maxCells?: number;
}
interface Room { cells: { x: number; y: number }[]; cutOff: boolean }
interface DressOptions extends RoomLimits { density?: DressDensity }
interface Dressing { objects: MapObject[]; cutOff: boolean }

/** A part of a theme: which pieces, and where they belong. "table" means beside a table, facing it: no piece ever shares a square with another. */
interface DressRule {
  at: "wall" | "corner" | "middle" | "table" | "anywhere";
  /** One is drawn for each piece; a run along a wall draws one for the whole run. */
  ids: string[];
  /** About one piece for this many squares of floor at normal density. */
  every?: number; min?: number; max?: number;
  /** wall and corner: how many stand together. middle: how many make one stack. */
  group?: number;
  /** wall: empty squares between the pieces of a run. */
  gap?: number;
  /** wall: "far" is the middle of the wall farthest from the doors, "flank" both sides of that piece, "spread" as far apart as they go.
   *  middle: "rows" face the far wall with an aisle, "far-middle" stands just out from the far piece. */
  place?: "far" | "flank" | "spread" | "rows" | "far-middle";
  /** table: seats for each table. */
  seats?: number;
  /** The room wants only one: skip the rule when one of these is there already. */
  one?: boolean;
}
/** others: the same pieces and amounts in other places, for a theme whose places are fixed by the room. The seed picks one of the lists. */
interface DressTheme { id: string; name: string; rules: DressRule[]; others?: DressRule[][] }
interface ScatterKind { id: string; name: string; ids: string[]; /** Only on squares beside a wall, corners first. */ walls?: boolean }

const ALTAR: DressRule = { at: "wall", ids: ["altar"], every: 40, min: 1, max: 1, place: "far", one: true };
const PEWS: DressRule = { at: "middle", ids: ["bench"], every: 7, min: 2, max: 16, place: "rows" };
const FONT: DressRule = { at: "wall", ids: ["basin"], every: 60, max: 1 };
const candles = (place: "flank" | "spread"): DressRule => ({ at: "wall", ids: ["candles"], every: 30, min: 2, max: 2, place });
const statues = (place: "flank" | "spread"): DressRule => ({ at: "wall", ids: ["statue"], every: 25, min: 2, max: 4, place });
const braziers = (at: "corner" | "wall"): DressRule => ({ at, ids: ["brazier"], every: 16, min: 2, max: 4, place: at === "wall" ? "flank" : undefined });

const DRESS_THEMES: DressTheme[] = [
  { id: "storeroom", name: "Storeroom", rules: [
    { at: "corner", ids: ["crate", "barrel", "crate", "sacks"], every: 5, min: 3, max: 20, group: 4 },
    { at: "wall", ids: ["keg_rack"], every: 30, max: 3, group: 2 },
    { at: "wall", ids: ["barrel", "crate", "sacks"], every: 11, max: 14, group: 3 },
    { at: "middle", ids: ["crate", "crate", "barrel"], every: 14, max: 16, group: 4 },
    { at: "wall", ids: ["cupboard"], every: 40, max: 2 },
    { at: "anywhere", ids: ["sacks"], every: 40, max: 2 },
    { at: "corner", ids: ["cobweb"], every: 40, max: 2 },
  ] },
  { id: "crypt", name: "Crypt", rules: [
    { at: "wall", ids: ["sarcophagus"], every: 12, min: 1, max: 5, group: 5, gap: 1, place: "far" },
    { at: "middle", ids: ["bier", "open_sarcophagus"], every: 50, min: 1, max: 2 },
    { at: "corner", ids: ["urn"], every: 14, min: 1, max: 6, group: 2 },
    { at: "corner", ids: ["cobweb"], every: 14, min: 1, max: 4 },
    { at: "wall", ids: ["burial_niches", "ossuary_wall"], every: 14, min: 1, max: 6, group: 3 },
    { at: "wall", ids: ["candles"], every: 22, min: 1, max: 4, place: "spread" },
    { at: "anywhere", ids: ["bones", "bones", "grave_goods"], every: 12, min: 1, max: 10 },
  ] },
  { id: "barracks", name: "Barracks", rules: [
    { at: "wall", ids: ["bunk_bed"], every: 10, min: 1, max: 12, group: 4, gap: 1 },
    { at: "corner", ids: ["armor_stand"], every: 30, max: 3 },
    { at: "corner", ids: ["barrel"], every: 40, max: 2 },
    { at: "wall", ids: ["weapon_rack"], every: 30, min: 1, max: 3 },
    { at: "middle", ids: ["table"], every: 28, max: 4 },
    { at: "table", ids: ["stool"], seats: 4 },
    { at: "wall", ids: ["chest"], every: 12, min: 1, max: 8, group: 2, gap: 1 },
    { at: "wall", ids: ["torch"], every: 24, min: 1, max: 4, place: "spread" },
  ] },
  { id: "abandoned", name: "Abandoned", rules: [
    { at: "corner", ids: ["cobweb"], every: 24, min: 2, max: 4 },
    { at: "corner", ids: ["rocks", "rocks", "crate"], every: 11, min: 1, max: 9, group: 3 },
    { at: "wall", ids: ["dust_sheet"], every: 22, min: 1, max: 3 },
    { at: "middle", ids: ["table"], every: 40, max: 2 },
    { at: "anywhere", ids: ["chair", "stool"], every: 16, min: 1, max: 5 },
    { at: "anywhere", ids: ["cobweb", "bones", "rocks", "tracks", "mushrooms", "bones"], every: 6, min: 2, max: 30 },
    { at: "anywhere", ids: ["rubble_scatter", "rubble_scatter", "leaf_scatter"], every: 14, min: 1, max: 12 },
  ] },
  { id: "kitchen", name: "Kitchen", rules: [
    { at: "wall", ids: ["fireplace"], every: 30, min: 1, max: 1, place: "far", one: true },
    { at: "wall", ids: ["cauldron"], every: 30, min: 1, max: 2, place: "flank" },
    { at: "wall", ids: ["cupboard"], every: 12, min: 1, max: 6, group: 3 },
    { at: "middle", ids: ["table"], every: 18, min: 1, max: 4 },
    { at: "table", ids: ["stool"], seats: 2 },
    { at: "corner", ids: ["sacks", "barrel", "sacks"], every: 9, min: 2, max: 10, group: 3 },
    { at: "wall", ids: ["workbench"], every: 35, max: 2 },
  ] },
  { id: "library", name: "Library", rules: [
    { at: "wall", ids: ["bookshelf"], every: 5, min: 2, max: 30, group: 4 },
    { at: "middle", ids: ["desk"], every: 22, min: 1, max: 6 },
    { at: "table", ids: ["chair"], seats: 1 },
    { at: "wall", ids: ["lectern"], every: 40, min: 1, max: 2 },
    { at: "corner", ids: ["candles"], every: 20, min: 1, max: 4 },
    { at: "anywhere", ids: ["stool"], every: 30, max: 2 },
  ] },
  { id: "tavern", name: "Tavern", rules: [
    { at: "wall", ids: ["counter"], every: 40, min: 1, max: 1, place: "far", one: true },
    { at: "wall", ids: ["keg_rack"], every: 30, min: 1, max: 2, place: "flank" },
    { at: "wall", ids: ["fireplace"], every: 60, min: 1, max: 1, one: true },
    { at: "middle", ids: ["round_table"], every: 24, min: 1, max: 8 },
    { at: "table", ids: ["stool"], seats: 3 },
    { at: "corner", ids: ["barrel"], every: 20, min: 1, max: 6, group: 3 },
    { at: "wall", ids: ["bench"], every: 30, max: 3 },
    { at: "wall", ids: ["candles"], every: 30, min: 1, max: 4, place: "spread" },
  ] },
  { id: "temple", name: "Temple", rules: [ALTAR, candles("flank"), statues("flank"), PEWS, braziers("corner"), FONT], others: [
    [ALTAR, statues("flank"), PEWS, braziers("corner"), candles("spread"), FONT],
    [ALTAR, braziers("wall"), candles("flank"), PEWS, statues("spread"), FONT],
  ] },
  { id: "armory", name: "Armory", rules: [
    { at: "corner", ids: ["crate", "barrel"], every: 14, min: 1, max: 8, group: 3 },
    { at: "wall", ids: ["weapon_rack"], every: 9, min: 1, max: 12, group: 3 },
    { at: "wall", ids: ["armor_stand"], every: 10, min: 1, max: 10, group: 4, gap: 1 },
    { at: "middle", ids: ["workbench"], every: 40, min: 1, max: 2 },
    { at: "middle", ids: ["training_dummy"], every: 30, max: 3 },
    { at: "wall", ids: ["anvil"], every: 60, max: 1 },
    { at: "wall", ids: ["torch"], every: 30, min: 1, max: 4, place: "spread" },
  ] },
  { id: "bedroom", name: "Bedroom", rules: [
    { at: "wall", ids: ["bed"], every: 30, min: 1, max: 1, place: "far", one: true },
    { at: "wall", ids: ["candles"], every: 40, min: 1, max: 2, place: "flank" },
    { at: "middle", ids: ["round_rug"], every: 30, min: 1, max: 1, one: true },
    { at: "wall", ids: ["wardrobe"], every: 40, min: 1, max: 1 },
    { at: "wall", ids: ["desk"], every: 40, min: 1, max: 1, one: true },
    { at: "table", ids: ["chair"], seats: 1 },
    { at: "wall", ids: ["chest"], every: 30, min: 1, max: 2 },
    { at: "wall", ids: ["cupboard"], every: 50, max: 1 },
  ] },
  { id: "smithy", name: "Smithy", rules: [
    { at: "wall", ids: ["forge"], every: 60, min: 1, max: 1, place: "far", one: true },
    { at: "middle", ids: ["anvil"], every: 40, min: 1, max: 2, place: "far-middle" },
    { at: "wall", ids: ["trough"], every: 50, min: 1, max: 1, place: "flank" },
    { at: "corner", ids: ["ore_pile", "ore_pile", "crate"], every: 12, min: 1, max: 9, group: 3 },
    { at: "corner", ids: ["barrel"], every: 35, max: 3 },
    { at: "wall", ids: ["workbench"], every: 25, min: 1, max: 3 },
    { at: "wall", ids: ["weapon_rack"], every: 25, min: 1, max: 3 },
  ] },
  { id: "laboratory", name: "Laboratory", rules: [
    { at: "corner", ids: ["cage"], every: 30, max: 3 },
    { at: "corner", ids: ["crystal"], every: 40, min: 1, max: 2 },
    { at: "wall", ids: ["alchemy_table"], every: 14, min: 1, max: 5, group: 2, gap: 1 },
    { at: "middle", ids: ["ritual_circle"], every: 40, min: 1, max: 1, one: true },
    { at: "wall", ids: ["bookshelf"], every: 22, min: 1, max: 4, group: 2 },
    { at: "wall", ids: ["cauldron"], every: 30, min: 1, max: 2 },
    { at: "wall", ids: ["cupboard"], every: 25, min: 1, max: 3, group: 2 },
    { at: "wall", ids: ["candles"], every: 25, min: 1, max: 4, place: "spread" },
  ] },
];

const SCATTER_KINDS: ScatterKind[] = [
  { id: "bones", name: "Bones", ids: ["bones"] },
  { id: "rubble", name: "Rubble", ids: ["rubble_scatter"] },
  { id: "leaves", name: "Leaves", ids: ["leaf_scatter"] },
  { id: "cobwebs", name: "Cobwebs", ids: ["cobweb"], walls: true },
  { id: "flowers", name: "Flowers", ids: ["flowers"] },
  { id: "blood", name: "Bloodstains", ids: ["bloodstain"] },
  { id: "mushrooms", name: "Mushrooms", ids: ["mushrooms"] },
  { id: "tracks", name: "Footprints", ids: ["tracks"] },
  { id: "coins", name: "Coins", ids: ["coin_scatter"] },
  { id: "plants", name: "Undergrowth", ids: ["bush", "reeds", "flowers"] },
];

// A place with walls all round is taken whole up to this many squares. One that is larger, or that ends at bare rock or at the map's edge and holds more than
// OPEN_MAX_CELLS (a cave, a street, a forest), counts as open ground, and only the part near the click is taken.
const HALL_MAX_CELLS = 1600;
/** How far from the click open ground is taken, in squares. A little under ten, so that the round patch has no single squares sticking out of it. */
const OPEN_RADIUS = 9.7;
const OPEN_MAX_CELLS = 400;
const DRESS_FACTOR: Record<DressDensity, number> = { sparse: 0.5, normal: 1, crowded: 1.7 };
const SCATTER_RATE: Record<DressDensity, number> = { sparse: 0.08, normal: 0.16, crowded: 0.3 };
/** Nothing is set down in these: a crate standing in a pool reads as a mistake. */
const WET = new Set(["water", "swamp", "shallows"]);
/** Whether something can be set down on a square of floor. */
const canHold = (c: Cell): boolean => c.passable && !WET.has(c.terrainId);
const TABLES = new Set(["table", "round_table", "desk", "workbench", "alchemy_table", "counter"]);
const SEATS = new Set(["chair", "stool", "bench", "throne", "giant_chair"]);
// North, east, south, west. A side's number is also the quarter turns that put a piece's back against it.
const STEP: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** The edge on one side of a square. */
function sideEdge(L: Level, x: number, y: number, s: number): Edge | null {
  return s === 0 ? getEdge(L, x, y, "n") : s === 1 ? getEdge(L, x + 1, y, "w") : s === 2 ? getEdge(L, x, y + 1, "n") : getEdge(L, x, y, "w");
}
const isDoor = (e: Edge | null): boolean => !!e && (e.type === "door" || e.type === "secret");

/** The floor squares of the room around (x, y): a flood fill that stops at every wall, window, fence and door, open archways included.
 *  An open cave has no such edge to stop at, so it ends at the limits and says it was cut off. With no limits given, a walled hall is taken whole, however
 *  long it is, and open ground is cut off near (x, y). */
function roomAt(level: Level, x: number, y: number, limits: RoomLimits = {}): Room {
  if (limits.radius === undefined && limits.maxCells === undefined) {
    const whole = flood(level, x, y, Infinity, HALL_MAX_CELLS);
    if (!whole.cutOff && (whole.cells.length <= OPEN_MAX_CELLS || walled(level, whole))) return whole;
  }
  return flood(level, x, y, limits.radius ?? OPEN_RADIUS, limits.maxCells ?? OPEN_MAX_CELLS);
}
/** Whether nearly all of a room's border is walls, windows and doors. */
function walled(level: Level, room: Room): boolean {
  let edges = 0, bare = 0;
  for (const c of room.cells) for (let s = 0; s < 4; s++) { if (sideEdge(level, c.x, c.y, s)) edges++; else if (!getCell(level, c.x + STEP[s][0], c.y + STEP[s][1])) bare++; }
  return bare * 10 <= edges;
}
function flood(level: Level, x: number, y: number, radius: number, max: number): Room {
  if (!getCell(level, x, y) || max < 1) return { cells: [], cutOff: false };
  const cells = [{ x, y }], seen = new Set<number>([y * level.width + x]);
  let cutOff = false;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    for (let s = 0; s < 4; s++) {
      const nx = c.x + STEP[s][0], ny = c.y + STEP[s][1];
      if (!getCell(level, nx, ny) || sideEdge(level, c.x, c.y, s) || seen.has(ny * level.width + nx)) continue;
      if (cells.length >= max || (nx - x) ** 2 + (ny - y) ** 2 > radius ** 2) { cutOff = true; continue; }
      seen.add(ny * level.width + nx); cells.push({ x: nx, y: ny });
    }
  }
  cells.sort((a, b) => a.y - b.y || a.x - b.x);
  return { cells, cutOff };
}

/** The same small generator the map generators use (mulberry32 over an FNV hash), kept here because theirs is private and must not be disturbed. */
function stream(seedStr: string) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) h = Math.imul(h ^ seedStr.charCodeAt(i), 16777619);
  const tag = (h >>> 0).toString(36);
  let a = h >>> 0;
  const r = (): number => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = <T>(list: T[]): T => list[Math.floor(r() * list.length)];
  const shuffle = <T>(list: T[]): T[] => { const o = list.slice(); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };
  return { r, pick, shuffle, tag };
}
/** Ids from the seed, stepping over any the map already uses, so a second room dressed with the same seed cannot clash. */
function idMaker(map: GridMap, tag: string): () => string {
  const used = new Set<string>();
  for (const L of map.levels) for (const o of L.objects) used.add(o.id);
  let n = 0;
  return () => { let id: string; do { id = "obj_" + tag + "_" + (n++).toString(36); } while (used.has(id)); return id; };
}
function levelOf(map: GridMap, levelId: string): Level {
  const L = map.levels.find((l) => l.id === levelId);
  if (!L) throw new Error("No level " + levelId);
  return L;
}
/** Every square an object covers, as an index into the level. */
function covered(L: Level, o: MapObject): number[] {
  const [w, h] = effSize(o), out: number[] = [];
  for (let y = o.y; y < o.y + h; y++) for (let x = o.x; x < o.x + w; x++) if (x >= 0 && y >= 0 && x < L.width && y < L.height) out.push(y * L.width + x);
  return out;
}
/** A cobweb is drawn in the north-west corner of its square: turn it into the corner the walls make. */
function cornerTurn(walls: number): number {
  const has = (s: number) => (walls & (1 << s)) !== 0;
  for (let s = 0; s < 4; s++) if (has(s) && has((s + 3) % 4)) return s * 90;
  for (let s = 0; s < 4; s++) if (has(s)) return s * 90;
  return 0;
}

interface Spot { x: number; y: number; w: number; h: number; rot: number }

/** The pieces that dress the room around (x, y) in a theme. Only empty floor is filled; the map is not changed. What stands there already counts toward
 *  the theme's share, so dressing a room twice does not pile things up.
 *  The same map, level, room, theme, seed and density give the same objects. Unless the room was cut off, any square of it gives that same result. */
function dressRoom(map: GridMap, levelId: string, x: number, y: number, themeId: string, seed: string | number, opts: DressOptions = {}): Dressing {
  const L = levelOf(map, levelId), theme = DRESS_THEMES.find((t) => t.id === themeId);
  if (!theme) throw new Error("No theme " + themeId);
  const room = roomAt(L, x, y, opts), W = L.width;
  if (!room.cells.length) return { objects: [], cutOff: false };
  const density = opts.density || "normal", factor = DRESS_FACTOR[density];
  const g = stream(JSON.stringify(["dress", String(seed), themeId, levelId, room.cells[0]])), nextId = idMaker(map, g.tag);
  const idx = room.cells.map((c) => c.y * W + c.x), inRoom = new Set(idx);
  /** The index of a square, or -1 off the level: plain arithmetic would wrap to the next row. */
  const at = (px: number, py: number) => px >= 0 && py >= 0 && px < W && py < L.height ? py * W + px : -1;

  // Walk rules: the project's own, with every door and secret door treated as one that can be opened.
  const nav = buildNav({ ...L, edges: L.edges.filter((e) => !isDoor(e)) });
  for (const c of room.cells) if (!getCell(L, c.x, c.y)!.passable) nav.solid[c.y * W + c.x] = 1; // a way over a chasm is no way
  const taken = new Set<number>(), held: MapObject[] = [];
  for (const o of L.objects) { const at = covered(L, o).filter((i) => inRoom.has(i)); if (at.length) { held.push(o); for (const i of at) taken.add(i); } }

  const walls = new Map<number, number>(), windows = new Map<number, number>(), fences = new Map<number, number>(), doorCells = new Set<number>(), keepClear = new Set<number>(), doors: [number, number][] = [];
  const drops = L.lighting.openEdges === true; // with open edges, floor beside empty space with nothing drawn is a drop, which counts as low, as a fence does
  for (const c of room.cells) {
    const i = c.y * W + c.x;
    let w = 0, win = 0, low = 0;
    for (let s = 0; s < 4; s++) {
      const e = sideEdge(L, c.x, c.y, s), nx = c.x + STEP[s][0], ny = c.y + STEP[s][1];
      if (isDoor(e)) {
        doorCells.add(i); doors.push([c.x, c.y]);
        const ahead = at(c.x - STEP[s][0], c.y - STEP[s][1]);
        if (inRoom.has(ahead)) keepClear.add(ahead); // the square straight in from the door
      } else if (e || !getCell(L, nx, ny)) { const drop = drops && !e; w |= 1 << s; if (e?.type === "window" || drop) win |= 1 << s; if (isFence(e) || drop) low |= 1 << s; } // a barrel stands well against a fence, and a bookcase does not
      else if (!inRoom.has(ny * W + nx)) keepClear.add(i); // a cut-off cave goes on past here
    }
    walls.set(i, w); windows.set(i, win); fences.set(i, low);
  }
  /** The walls beside a square that a cobweb can hang in: a fence is too low, and a drop has nothing to hang it on. */
  const webWalls = (i: number) => walls.get(i)! & ~fences.get(i)!;
  for (const o of held) if (CATALOG_BY_ID[o.typeId]?.connector) for (const i of covered(L, o)) for (const [dx, dy] of STEP) {
    const n = at((i % W) + dx, Math.floor(i / W) + dy);
    if (inRoom.has(n)) keepClear.add(n);
  }

  const xs = room.cells.map((c) => c.x), ys = room.cells.map((c) => c.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const fromDoor = (px: number, py: number) => doors.length ? Math.min(...doors.map(([dx, dy]) => Math.abs(px - dx) + Math.abs(py - dy))) : 0;
  /** The walls, farthest from the doors first: where the altar, the fireplace or the bed goes. */
  const farthest = [0, 1, 2, 3].map((s) => { const at = room.cells.filter((c) => walls.get(c.y * W + c.x)! & (1 << s)); return { s, d: at.length ? at.reduce((n, c) => n + fromDoor(c.x, c.y), 0) / at.length : -1 }; })
    .sort((a, b) => b.d - a.d || a.s - b.s);
  const sides = farthest.map((q) => q.s), alike = farthest.filter((q) => q.d >= 0 && q.d >= farthest[0].d * 0.95).map((q) => q.s);
  /** The wall the room faces. It follows the focal piece when that had to go on another one. */
  let far = sides[0];

  const objects: MapObject[] = [], solid = new Set<number>();
  let focus: Spot | null = null;

  const neighbours = (i: number): number[] => { // the squares one step away, by the walk rules
    const cx = i % W, cy = Math.floor(i / W), out: number[] = [];
    if (!nav.bn[i]) out.push(i - W);
    if (!nav.bw[cy * (W + 1) + cx + 1]) out.push(i + 1);
    if (!nav.bn[i + W]) out.push(i + W);
    if (!nav.bw[cy * (W + 1) + cx]) out.push(i - 1);
    return out.filter((n) => inRoom.has(n) && !nav.solid[n]);
  };
  /** True when filling these squares leaves every square beside them still joined, so no way between two doors or stairs is lost. */
  const keepsRoutes = (at: number[]): boolean => {
    for (const i of at) nav.solid[i] = 1;
    const around = new Set<number>(at.flatMap(neighbours));
    let ok = true;
    if (around.size > 1) {
      const first = around.values().next().value!, seen = new Set<number>([first]), stack = [first];
      let left = around.size - 1;
      while (stack.length && left) for (const n of neighbours(stack.pop()!)) if (!seen.has(n)) { seen.add(n); stack.push(n); if (around.has(n)) left--; }
      ok = !left;
    }
    for (const i of at) nav.solid[i] = 0;
    return ok;
  };
  const squares = (s: Spot): number[] => { const out: number[] = []; for (let j = s.y; j < s.y + s.h; j++) for (let i = s.x; i < s.x + s.w; i++) out.push(j * W + i); return out; };
  const spot = (id: string, px: number, py: number, rot: number): Spot => {
    const [fw, fh] = CATALOG_BY_ID[id].footprint;
    return { x: px, y: py, w: rot % 180 ? fh : fw, h: rot % 180 ? fw : fh, rot };
  };
  const fits = (id: string, s: Spot): boolean => {
    const e = CATALOG_BY_ID[id], flat = e.sprite3d.kind === "floor";
    if (s.x < 0 || s.y < 0 || s.x + s.w > W || s.y + s.h > L.height) return false;
    for (const i of squares(s)) {
      const cx = i % W, cy = Math.floor(i / W), cell = getCell(L, cx, cy);
      if (!inRoom.has(i) || taken.has(i) || !canHold(cell!)) return false;
      if ((doorCells.has(i) && !flat) || (e.blocksMovement && keepClear.has(i))) return false;
      if ((cx + 1 < s.x + s.w && sideEdge(L, cx, cy, 1)) || (cy + 1 < s.y + s.h && sideEdge(L, cx, cy, 2))) return false; // never across a wall
    }
    return true;
  };
  const put = (id: string, s: Spot): boolean => {
    if (!fits(id, s)) return false;
    const blocks = CATALOG_BY_ID[id].blocksMovement, at = squares(s);
    if (blocks && !keepsRoutes(at)) return false;
    const o = makeObject(id, s.x, s.y, s.rot); o.id = nextId(); objects.push(o);
    for (const i of at) { taken.add(i); if (blocks) { nav.solid[i] = 1; solid.add(i); } }
    return true;
  };
  /** Does a piece in this spot stand with its whole back against the wall on side s? Nothing tall goes in front of a window. */
  const backed = (id: string, s: Spot, side: number): boolean => {
    const e = CATALOG_BY_ID[id], tall = e.blocksSight || (e.sprite3d.kind === "billboard" && e.sprite3d.height >= 0.8);
    return squares(s).every((i) => {
      const back = side === 0 ? Math.floor(i / W) === s.y : side === 1 ? i % W === s.x + s.w - 1 : side === 2 ? Math.floor(i / W) === s.y + s.h - 1 : i % W === s.x;
      return !back || (!!(walls.get(i)! & (1 << side)) && !(tall && windows.get(i)! & (1 << side)));
    });
  };
  const wallSpots = (id: string, sides = [0, 1, 2, 3]): (Spot & { side: number })[] => {
    const out: (Spot & { side: number })[] = [];
    for (const side of sides) for (const c of room.cells) {
      const s = spot(id, c.x, c.y, side * 90);
      if (fits(id, s) && backed(id, s, side)) out.push({ ...s, side });
    }
    return out;
  };
  /** How far along its wall a spot's middle is from the middle of the room, and how far the wall is from the far end of the room. */
  const offCentre = (s: Spot, side: number) => side % 2 ? Math.abs(s.y + s.h / 2 - (y0 + y1 + 1) / 2) : Math.abs(s.x + s.w / 2 - (x0 + x1 + 1) / 2);
  const offWall = (s: Spot, side: number) => side === 0 ? s.y - y0 : side === 1 ? x1 + 1 - s.x - s.w : side === 2 ? y1 + 1 - s.y - s.h : s.x - x0;
  /** The next spot along the same wall: dir +1 is east or south. */
  const along = (id: string, s: Spot, side: number, gap: number, dir: number): Spot => {
    const step = dir * ((side % 2 ? s.h : s.w) + gap);
    return spot(id, side % 2 ? s.x : s.x + step, side % 2 ? s.y + step : s.y, side * 90);
  };
  const byScore = <T>(list: T[], score: (t: T) => number): T[] => list.map((t) => ({ t, k: score(t) })).sort((a, b) => b.k - a.k).map((p) => p.t);

  function onWall(rule: DressRule, n: number): void {
    const gap = rule.gap || 0, group = rule.group || 1;
    if (rule.place === "far") {
      const id = g.pick(rule.ids);
      let first: Spot | undefined;
      // Among walls about as far from the doors the seed chooses, unless some of these pieces stand there already: the rest joins them.
      const order = held.some((o) => rule.ids.includes(o.typeId)) ? sides : [...g.shuffle(alike), ...sides.filter((s) => !alike.includes(s))];
      for (const side of order) {
        first = byScore(wallSpots(id, [side]), (s) => -offWall(s, side) * 100 - offCentre(s, side) + g.r() * 0.4).find((s) => put(id, s));
        if (first) { far = side; break; }
      }
      if (!first) return;
      focus = first;
      let left = n - 1;
      for (let k = 1; left > 0 && k < group; k++) for (const dir of [-1, 1]) {
        let s: Spot = first;
        for (let j = 0; j < k; j++) s = along(id, s, far, gap, dir);
        if (left > 0 && backed(id, s, far) && put(id, s)) left--;
      }
      return;
    }
    if (rule.place === "flank") {
      // In pairs out from the focal piece, along its wall; with no focal piece the rule falls through to a plain wall.
      const f: Spot | null = focus;
      if (f) {
        let left = n;
        const id = g.pick(rule.ids), size = spot(id, 0, 0, far * 90), len = far % 2 ? size.h : size.w;
        const begin = far % 2 ? f.y : f.x, end = begin + (far % 2 ? f.h : f.w);
        for (let d = 0; d < 4 && left > 0; d++) for (const at of [begin - len - d, end + d]) {
          const [px, py] = far % 2 ? [far === 1 ? f.x + f.w - size.w : f.x, at] : [at, far === 2 ? f.y + f.h - size.h : f.y];
          const s = spot(id, px, py, far * 90);
          if (left > 0 && backed(id, s, far) && put(id, s)) left--;
        }
        return;
      }
    }
    const mine: Spot[] = [];
    let left = n;
    for (let guard = 0; left > 0 && guard < n; guard++) {
      // With a gap, a second run keeps as clear of the first as the pieces in a run keep of each other.
      const id = g.pick(rule.ids), spots = wallSpots(id).filter((s) => !gap || !mine.some((m) => s.x <= m.x + m.w && m.x <= s.x + s.w && s.y <= m.y + m.h && m.y <= s.y + s.h));
      let best: { run: (Spot & { side: number })[]; k: number } | null = null;
      for (const s of g.shuffle(spots)) {
        const run = [s];
        while (run.length < Math.min(group, left)) {
          const next = along(id, run[run.length - 1], s.side, gap, 1);
          if (!fits(id, next) || !backed(id, next, s.side)) break;
          run.push({ ...next, side: s.side });
        }
        const ends = [run[0], run[run.length - 1]], corner = ends.some((e) => squares(e).some((i) => { const w = walls.get(i)!; return !!(w & (s.side % 2 ? 0b0101 : 0b1010)); }));
        const apart = mine.length ? Math.min(...mine.map((m) => Math.abs(m.x - s.x) + Math.abs(m.y - s.y))) : 0;
        const k = rule.place === "spread" ? apart + (mine.length ? 0 : fromDoor(s.x, s.y) * 0.3) + g.r() * 2 : run.length * 10 + (corner ? 4 : 0) + g.r() * 6;
        if (!best || k > best.k) best = { run, k };
      }
      if (!best) return;
      let placed = 0;
      for (const s of best.run) if (put(id, s)) { placed++; mine.push(s); }
      // The chosen run would block a way through: try one piece somewhere else.
      if (!placed && put(id, g.pick(spots))) placed = 1;
      left -= placed;
    }
  }

  function inCorner(rule: DressRule, n: number): void {
    const group = rule.group || 1;
    let left = n;
    const corners = (id: string): Spot[] => {
      const out: Spot[] = [];
      for (const c of room.cells) {
        const s = spot(id, c.x, c.y, 0);
        if (!fits(id, s)) continue;
        const meets = squares(s).some((i) => { const w = id === "cobweb" ? webWalls(i) : walls.get(i)!; return !!(w & 0b0101) && !!(w & 0b1010); });
        if (meets) out.push(id === "cobweb" ? { ...s, rot: cornerTurn(webWalls(c.y * W + c.x)) } : s);
      }
      return out;
    };
    while (left > 0) {
      const id = g.pick(rule.ids);
      // Away from the doors first, so a pile is never the first thing a party trips over.
      const first = byScore(corners(id), (s) => fromDoor(s.x, s.y) + g.r() * 8).find((s) => put(id, s));
      if (!first) return;
      left--;
      const pile = squares(first);
      for (let k = 1; k < group && left > 0; k++) {
        const next = g.pick(rule.ids);
        const beside = g.shuffle(pile.flatMap((i) => STEP.map(([dx, dy], s) => sideEdge(L, i % W, Math.floor(i / W), s) ? -1 : at((i % W) + dx, Math.floor(i / W) + dy)))).filter((i) => !!walls.get(i));
        const grown = beside.find((i) => put(next, spot(next, i % W, Math.floor(i / W), 0)));
        if (grown === undefined) break;
        pile.push(grown); left--;
      }
    }
  }

  /** Open floor with a walkway left round it: off the walls, and not shoulder to shoulder with another solid piece. */
  const open = (id: string, s: Spot): boolean => {
    if (!fits(id, s) || squares(s).some((i) => !!walls.get(i))) return false;
    if (!CATALOG_BY_ID[id].blocksMovement) return true;
    for (let j = s.y - 1; j <= s.y + s.h; j++) for (let i = s.x - 1; i <= s.x + s.w; i++) if (i >= 0 && i < W && solid.has(j * W + i)) return false;
    return true;
  };
  /** The free spot whose middle is nearest (tx, ty), if one is near enough to look meant. */
  const nearest = (id: string, rot: number, tx: number, ty: number): Spot | null => {
    let best: Spot | null = null, least = 3.5;
    for (const c of room.cells) {
      const s = spot(id, c.x, c.y, rot), d = Math.abs(s.x + s.w / 2 - tx) + Math.abs(s.y + s.h / 2 - ty) + g.r() * 0.2;
      if (d < least && open(id, s)) { best = s; least = d; }
    }
    return best;
  };

  function inMiddle(rule: DressRule, n: number): void {
    const wide = x1 - x0 + 1, tall = y1 - y0 + 1, cx = x0 + wide / 2, cy = y0 + tall / 2, group = rule.group || 1;
    if (rule.place === "rows") {
      // Rows facing the focal wall, two abreast with an aisle between them.
      const id = g.pick(rule.ids), len = far % 2 ? tall : wide, deep = far % 2 ? wide : tall, size = CATALOG_BY_ID[id].footprint[0];
      let left = n - (n % 2); // in pairs, so no bench sits alone across the aisle
      const beside = (s: Spot) => held.some((o) => { // a bench right before or behind this one, from another row that was set out before
        const [w, h] = effSize(o);
        return rule.ids.includes(o.typeId) && (far % 2 ? Math.abs(o.x - s.x) === 1 && o.y < s.y + s.h && s.y < o.y + h : Math.abs(o.y - s.y) === 1 && o.x < s.x + s.w && s.x < o.x + w);
      });
      for (let back = deep > 6 && g.r() < 0.5 ? 3 : 2; back < deep - 1 && left > 0; back += 2) for (let off = 0; off * (size + 1) < len / 2 && left > 0; off++) for (const dir of [-1, 1]) {
        // The aisle is one square wide in an odd width and two in an even one, so the two sides stay mirrored.
        const lead = dir < 0 ? Math.floor(len / 2) - (1 - (len % 2)) - size - off * (size + 1) : Math.floor(len / 2) + 1 + off * (size + 1);
        const out = far === 2 || far === 1 ? deep - 1 - back : back;
        const s = far % 2 ? spot(id, x0 + out, y0 + lead, far * 90) : spot(id, x0 + lead, y0 + out, far * 90);
        if (left > 0 && !beside(s) && put(id, s)) left--;
      }
      return;
    }
    if (rule.place === "far-middle") {
      const id = g.pick(rule.ids), f: Spot | null = focus;
      for (let k = 0; k < n; k++) {
        const tx = f ? f.x + f.w / 2 - STEP[far][0] * 2 + k * 2 * (far % 2 ? 0 : 1) : cx, ty = f ? f.y + f.h / 2 - STEP[far][1] * 2 + k * 2 * (far % 2) : cy;
        const s = nearest(id, far * 90, tx, ty);
        if (s) put(id, s);
      }
      return;
    }
    // An even grid: as many columns and rows as fill out without a ragged last row.
    const stacks = Math.ceil(n / group);
    let cols = 1, rows = 1, score = -1;
    for (let c = 1; c <= stacks; c++) {
      const r = Math.floor(stacks / c), k = c * r * 100 - Math.abs(c / r - wide / tall);
      if (k > score) { score = k; cols = c; rows = r; }
    }
    let left = n;
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols && left > 0; col++) {
      const id = g.pick(rule.ids), s = nearest(id, wide >= tall ? 0 : 90, x0 + wide * (col + 0.5) / cols, y0 + tall * (row + 0.5) / rows);
      if (!s || !put(id, s)) continue;
      left--;
      for (let k = 1; k < group && left > 0; k++) { // a stack is a block of two by two
        const next = g.pick(rule.ids);
        if (put(next, spot(next, s.x + (k % 2), s.y + Math.floor(k / 2), 0))) left--;
      }
    }
  }

  function atTables(rule: DressRule): void {
    const seats = Math.max(1, (rule.seats || 2) + (density === "sparse" ? -Math.floor((rule.seats || 2) / 2) : density === "crowded" && (rule.seats || 2) > 1 ? 1 : 0));
    for (const t of held.concat(objects).filter((o) => TABLES.has(o.typeId))) {
      const [tw, th] = effSize(t), id = g.pick(rule.ids);
      if (held.includes(t) && held.some((o) => { // a table that has its seats keeps them as they are
        const [w, h] = effSize(o), dx = Math.max(t.x - o.x - w, o.x - t.x - tw), dy = Math.max(t.y - o.y - h, o.y - t.y - th);
        return SEATS.has(o.typeId) && Math.max(dx, dy) === 0 && Math.min(dx, dy) < 0;
      })) continue;
      // One list for each side, the long sides first; seats are then dealt side by side so the table is evenly ringed.
      const sides = (tw >= th ? [0, 2, 3, 1] : [3, 1, 0, 2]).map((s) => {
        const len = s % 2 ? th : tw;
        return Array.from({ length: len }, (_, k) => spot(id, s % 2 ? (s === 1 ? t.x + tw : t.x - 1) : t.x + k, s % 2 ? t.y + k : (s === 2 ? t.y + th : t.y - 1), s * 90));
      });
      let left = seats;
      for (let k = 0; k < 4 && left > 0; k++) for (const side of sides) {
        const s = side[k];
        // A seat across a wall from its table would be in another nook.
        if (left > 0 && s && !sideEdge(L, s.x, s.y, (s.rot / 90 + 2) % 4) && put(id, s)) left--;
      }
    }
  }

  function anywhere(rule: DressRule, n: number): void {
    const mine: number[] = [];
    for (let k = 0; k < n; k++) {
      const id = g.pick(rule.ids);
      const gapTo = (i: number) => mine.reduce((d, m) => Math.min(d, Math.abs((m % W) - (i % W)) + Math.abs(Math.floor(m / W) - Math.floor(i / W))), 3);
      for (const i of byScore(idx, (i) => gapTo(i) * 2 + (walls.get(i) ? 1.5 : 0) + g.r() * 3)) {
        const rot = id === "cobweb" ? cornerTurn(webWalls(i)) : Math.floor(g.r() * 4) * 90;
        if ((id !== "cobweb" || webWalls(i)) && put(id, spot(id, i % W, Math.floor(i / W), rot))) { mine.push(i); break; }
      }
    }
  }

  const counted = new Set<MapObject>();
  for (const rule of theme.others ? g.pick([theme.rules, ...theme.others]) : theme.rules) {
    const there = rule.one && held.concat(objects).find((o) => rule.ids.includes(o.typeId));
    if (there) { // an altar that stands against a wall is the focal piece, whoever put it there
      const side = there.rotation / 90, s = spot(there.typeId, there.x, there.y, there.rotation);
      if (rule.place === "far" && squares(s).every((i) => inRoom.has(i)) && backed(there.typeId, s, side)) { focus = s; far = side; }
      continue;
    }
    if (rule.at === "table") { atTables(rule); continue; }
    // The caps follow the amount too, or a big hall would hold as much at Sparse as at Normal. A room still wants only one altar.
    const max = Math.max(rule.min || 0, Math.ceil((rule.max ?? Infinity) * (rule.one ? 1 : factor)));
    const share = Math.min(max, Math.max(rule.min || 0, Math.round(room.cells.length / rule.every! * factor)));
    const have = held.filter((o) => rule.ids.includes(o.typeId) && !counted.has(o)).slice(0, share), n = share - have.length;
    for (const o of have) counted.add(o);
    if (!n) continue;
    if (rule.at === "wall") onWall(rule, n);
    else if (rule.at === "corner") inCorner(rule, n);
    else if (rule.at === "middle") inMiddle(rule, n);
    else anywhere(rule, n);
  }
  return { objects, cutOff: room.cutOff };
}

/** Small decor for the squares a brush painted. One piece to a square at most, spread out, and painting the same squares again adds nothing
 *  once they hold their share. None of it stops the party. The order the squares were painted in does not matter. */
function scatterDecor(map: GridMap, levelId: string, cells: { x: number; y: number }[], kindId: string, seed: string | number, density: DressDensity = "normal"): MapObject[] {
  const L = levelOf(map, levelId), kind = SCATTER_KINDS.find((k) => k.id === kindId), W = L.width;
  if (!kind) throw new Error("No scatter kind " + kindId);
  const painted = [...new Set(cells.filter((c) => getCell(L, c.x, c.y)).map((c) => c.y * W + c.x))].sort((a, b) => a - b);
  const taken = new Set<number>(), same = new Set<number>();
  for (const o of L.objects) for (const i of covered(L, o)) { taken.add(i); if (kind.ids.includes(o.typeId)) same.add(i); }
  const drops = L.lighting.openEdges === true; // a cobweb cannot hang at a drop
  const wallsAt = (i: number) => [0, 1, 2, 3].reduce((w, s) => {
    const cx = i % W, cy = Math.floor(i / W), e = sideEdge(L, cx, cy, s);
    return isDoor(e) || isFence(e) || (!e && (drops || getCell(L, cx + STEP[s][0], cy + STEP[s][1]))) ? w : w | (1 << s);
  }, 0);
  const g = stream(JSON.stringify(["scatter", String(seed), kindId, density, levelId, painted])), nextId = idMaker(map, g.tag);
  const floor = painted.filter((i) => canHold(getCell(L, i % W, Math.floor(i / W))!));
  let free = g.shuffle(floor.filter((i) => !taken.has(i)));
  if (kind.walls) {
    const corner = (i: number) => { const w = wallsAt(i); return !!(w & 0b0101) && !!(w & 0b1010); };
    free = free.filter(wallsAt).sort((a, b) => Number(corner(b)) - Number(corner(a)));
  }
  const have = floor.filter((i) => same.has(i)).length;
  // A dab of the brush still leaves something.
  let want = Math.max(have ? 0 : 1, Math.round(floor.length * SCATTER_RATE[density]) - have);
  const out: MapObject[] = [];
  /** Footprints are two squares long: both must be painted and empty, with no wall between them. */
  const hasRoom = (o: MapObject): boolean => {
    const [w, h] = effSize(o), at = covered(L, o);
    return w * h === 1 || (at.length === w * h && at.every((n) => !taken.has(n) && floor.includes(n)) && !sideEdge(L, o.x, o.y, w > h ? 1 : 2));
  };
  const crowded = (i: number) => [i - W, i + W, ...(i % W ? [i - 1] : []), ...(i % W < W - 1 ? [i + 1] : [])].some((n) => same.has(n));
  // Pieces with no neighbour of their kind first; only if the share still is not met do two lie side by side.
  for (const loose of [false, true]) for (const i of free) {
    if (!want) break;
    if (same.has(i) || (!loose && crowded(i))) continue;
    let id = g.pick(kind.ids);
    // Nothing stands in a doorway; flat decor may lie there.
    if (CATALOG_BY_ID[id].sprite3d.kind !== "floor" && [0, 1, 2, 3].some((s) => isDoor(sideEdge(L, i % W, Math.floor(i / W), s)))) {
      const lies = kind.ids.find((k) => CATALOG_BY_ID[k].sprite3d.kind === "floor");
      if (!lies) continue;
      id = lies;
    }
    const o = makeObject(id, i % W, Math.floor(i / W), id === "cobweb" ? cornerTurn(wallsAt(i)) : Math.floor(g.r() * 4) * 90);
    if (!hasRoom(o)) { // the other way round, so that a later stroke finds no place that this one missed
      o.rotation = (o.rotation + 90) % 360;
      if (!hasRoom(o)) continue;
    }
    o.id = nextId(); out.push(o); want--;
    for (const n of covered(L, o)) { taken.add(n); same.add(n); }
  }
  return out;
}

export { DRESS_THEMES, OPEN_RADIUS, SCATTER_KINDS, canHold, dressRoom, roomAt, scatterDecor };
export type { DressDensity, Room };
