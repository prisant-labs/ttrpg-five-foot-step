import { CATALOG_BY_ID, DEFAULT_SIZE, SETTINGS, TERRAIN_BY_ID, canonical, clamp, clampObject, clone, edgeKey, edgeValid, effSize, getCell, getEdge, getSetting, inBounds, makeCell, makeLevel, makeObject, setEdge } from "./model";
import { Library } from "./library";
import { buildNav, type Nav } from "./nav";
import { openShutRooms } from "./open-rooms";
import type { CatalogEntry, Cell, Density, DoorState, Edge, EdgeSide, EdgeType, GenOptions, GeneratorsApi, GridMap, HazardLevel, Level, LinkDecoded, LinkParams, MapObject, ObjectProps, SampleMap, Setting } from "./types";

// The seeded stream every generator draws from: r, int, pick, chance and shuffle consume it, id names things from it.
interface Stream { r(): number; int(lo: number, hi: number): number; pick<T>(arr: T[]): T; chance(p: number): boolean; id(p: string): string; shuffle<T>(arr: T[]): T[] }
type Pred = (x: number, y: number) => boolean;
// A seat of a feast table: x, y and the chair's rotation.
type Seat = [number, number, number];
// A side name with the neighbour cell on that side: "n", "s", "w" or "e", then its x and y.
type SideStep = [string, number, number];
/** An edge as the builder's calls take it: a type, and for a door its variant and state. "none" clears the edge. */
interface EdgeDef { type: EdgeType | "none"; variant?: string | null; state?: DoorState | null }
interface Rect { x0: number; y0: number; x1: number; y1: number }
interface Room extends Rect { cx: number; cy: number; id: number }
/** What stamp returns: the prebuilt's id and the area it covers. */
interface StampArea extends Rect { id: string }
/** A building's rectangle with its door and the test for its cells. */
interface Building extends Rect { face: string; kind: string; door: number[]; here: Pred }
/** A feast table with its chairs, set up by the giant_feast theme and checked by fitFeast. */
interface Feast { room: Rect; table: MapObject; chairs: MapObject[] }
/** An object's props as a call passes them: any subset of the usual ones. */
type PropsIn = Partial<ObjectProps>;
/** The drawing kit over one level (see builder). The optional members are set by the theme that needs them. */
interface Builder {
  L: Level; w: number; h: number;
  floor: Pred; terrain(x: number, y: number): string;
  set(x: number, y: number, t: string): void; clear(x: number, y: number): void; fill(x0: number, y0: number, x1: number, y1: number, t: string): void;
  free(x: number, y: number, ww?: number, hh?: number): boolean; reserve(x: number, y: number): void; release(x: number, y: number): void; reserved: Pred;
  stamp(id: string, x0: number, y0: number, rot?: number, ground?: string): StampArea | null;
  put(typeId: string, x: number, y: number, rot?: number, props?: PropsIn | null, force?: boolean): MapObject | null;
  edge(x: number, y: number, side: EdgeSide, def: EdgeDef | null): void; hasEdge(x: number, y: number, side: EdgeSide): boolean;
  sideEdge(x: number, y: number, s: string, def: EdgeDef | null): void; rectWalls(x0: number, y0: number, x1: number, y1: number, def?: EdgeDef): void;
  wallOffEmpty(): void; cells(pred?: Pred | null): [number, number][];
  scatter(typeId: string, n: number, pred?: Pred | null, props?: PropsIn | (() => PropsIn)): number;
  stairSpots?: [number, number][]; stairZone?: Pred; feasts?: Feast[]; lockedCells?: { room: Rect; bar: Edge }[]; cellBars?: Map<string, Edge[]>; pulledIn?: boolean;
}
/** The levels a generator returns. A settlement's list also carries the street level and the map size, for repair to stack on. */
type Builders = Builder[] & { stack?: { street: Builder; w: number; h: number } };
/** The themes of ROOMS take (builder, room, test for the room's cells, stream); giant_hearth is also called without the stream. */
interface Rooms { [theme: string]: (b: Builder, r: Room, here: Pred, g: Stream) => void; giant_hearth(b: Builder, r: Room, here: Pred): void }
type CaveDecorFn = (b: Builder, g: Stream, cave: Pred, first?: boolean, labels?: string[]) => void;
type DressFn = (b: Builder, room: Pred) => void;
type RankFn = (x: number, y: number) => number | null;
/** A rectangle bspLevel splits: a and b are its halves and rooms the rooms inside, all set once it is split. */
interface Region { x: number; y: number; w: number; h: number; rooms: Room[]; a?: Region; b?: Region }
type RegionIn = Pick<Region, "x" | "y" | "w" | "h"> & Partial<Region>;

/* The params of each generator, read from setting.generator.params (a Record<string, unknown>). Each is the shape the settings in model.ts write. */
interface BspParams { minRoom: number; maxRoom: number; corridor?: number; floor?: string; hall?: string; themes?: string[]; startTheme?: string; upperStartTheme?: string; endTheme?: string; names?: string[]; plainDoors?: boolean; openRoutes?: boolean;
  reserveStairs?: boolean; startMinSide?: number; distinctEnd?: boolean; firstFloorPieces?: string[]; safe?: boolean; stairsNear?: string }
interface CaveParams { fill: number; steps: number; halls: number; floors?: string[]; chasm?: boolean; decor?: string; firstHall?: string; names?: string[] }
interface WildsParams { base: string; patches?: [string, number, number][]; rim?: number; voids?: number; water?: string; riverWidth?: number; poolTerrain?: [string, string]; nPools?: number; poolSize?: number; road?: string; roadWidth?: number;
  sites?: string[]; nSites?: number; voidTrail?: string; trail?: string; innerStart?: boolean; stockade?: boolean; ambush?: boolean; flora?: [string, number][]; scatter?: [string, number, string][]; setPieces?: string[];
  hazards?: [string, number, string][]; spawns?: string[]; notes?: string[]; caveDecor?: string }
interface TowerParams { radius?: number; openPlan?: boolean; names?: string[]; floors?: string[]; topName?: string; sea?: boolean; yard?: string; dress?: string; portal?: boolean }
interface RoadsParams { roadWidth: number; square?: boolean; density: number; lotMin: number; lotMax: number }
interface CityParams { blockMin: number; blockMax: number; street: number; avenue: number }
interface ForestParams { scale: number; threshold: number; paths: number }
interface ShipParams { length: number; beam: number; decks: string[] }
interface ClearLandings { keep?: string[]; revealSecrets?: boolean; unlockLandingCells?: boolean }
// The dispatch table passes the one params value to whichever algorithm a setting names, and each algorithm takes its own interface above.
type LooseGenParams = any;
type Algo = (g: Stream, setting: Setting, p: LooseGenParams, o: GenOptions) => Builders;
// The checks in linkProblem and recoverLink take untrusted params: any value, and a number may arrive as a numeric string.
type LooseLinkInput = any;
/** What Generators holds beyond GeneratorsApi. */
interface GeneratorsSelf extends GeneratorsApi { hashStr(s: string): number }

/* ======================================================================
   SECTION: GENERATORS
   Seeded starter layouts. A setting names its algorithm and parameters in
   setting.generator, so a new setting reuses an algorithm with a data entry.
   Every random choice, and every id, comes from one seeded stream: the same
   seed and setting always produce byte-identical levels. Output is ordinary
   map data built with the model helpers, so it stays fully editable.
   ====================================================================== */
const Generators: GeneratorsSelf = (() => {
  function hashStr(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
  function stream(seedStr: string): Stream {
    let a = hashStr(seedStr), n = 0;
    const r = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const tag = hashStr(seedStr).toString(36);
    const g: Stream = { r, int: (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)), pick: (arr) => arr[Math.floor(r() * arr.length)], chance: (p) => r() < p, id: (p) => p + "_" + tag + "_" + (n++).toString(36),
      shuffle(arr) { const o = arr.slice(); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; } };
    return g;
  }
  const WALL: EdgeDef = { type: "wall" }, DOOR = (variant?: string, state?: DoorState): EdgeDef => ({ type: "door", variant: variant || "wood", state: state || "closed" });

  /** Small drawing kit over one level. Tracks which cells hold an object so decor does not pile up. */
  function builder(g: Stream, name: string, elevation: number, w: number, h: number): Builder {
    const L = makeLevel({ name, elevation, width: w, height: h }); L.id = g.id("lvl");
    const occ = new Set<string>(), key = (x: number, y: number) => x + "," + y;
    const b: Builder = {
      L, w, h,
      floor: (x, y) => !!getCell(L, x, y),
      // A cell that is not there has no terrain: the type says string because every caller asks about a floor cell or compares the answer.
      terrain: (x, y) => (getCell(L, x, y) || {} as Cell).terrainId,
      set(x, y, t) { if (inBounds(L, x, y)) L.cells[y][x] = makeCell(t); },
      clear(x, y) { if (inBounds(L, x, y)) L.cells[y][x] = null; },
      fill(x0, y0, x1, y1, t) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) b.set(x, y, t); },
      free(x, y, ww, hh) { for (let j = y; j < y + (hh || 1); j++) for (let i = x; i < x + (ww || 1); i++) if (!b.floor(i, j) || occ.has(key(i, j))) return false; return true; },
      reserve(x, y) { occ.add(key(x, y)); },
      release(x, y) { occ.delete(key(x, y)); },
      reserved: (x, y) => occ.has(key(x, y)),
      /** Lay a prebuilt with its top-left cell at (x0, y0). Returns its area, or null when it does not fit. */
      stamp(id, x0, y0, rot, ground) {
        const pf = Library.get(id, rot, ground);
        if (!pf || x0 < 0 || y0 < 0 || x0 + pf.w > w || y0 + pf.h > h) return null;
        for (let y = 0; y < pf.h; y++) for (let x = 0; x < pf.w; x++) if (occ.has(key(x0 + x, y0 + y))) return null;
        for (let y = 0; y < pf.h; y++) for (let x = 0; x < pf.w; x++) if (pf.cells[y][x]) b.set(x0 + x, y0 + y, pf.cells[y][x]!);
        for (const e of pf.edges) b.edge(x0 + e.x, y0 + e.y, e.side, e.type === "none" ? null : e);
        for (const q of pf.objects) b.put(q.typeId, q.x + x0, q.y + y0, q.rotation, clone(q.props), true);
        for (let y = 0; y < pf.h; y++) for (let x = 0; x < pf.w; x++) occ.add(key(x0 + x, y0 + y));
        return { id, x0, y0, x1: x0 + pf.w - 1, y1: y0 + pf.h - 1 };
      },
      put(typeId, x, y, rot, props, force) {
        const o = makeObject(typeId, x, y, rot || 0); o.id = g.id("obj");
        const [ew, eh] = effSize(o);
        if (!force && (x < 0 || y < 0 || x + ew > w || y + eh > h || !b.free(x, y, ew, eh))) return null;
        clampObject(L, o); Object.assign(o.props, props || {}); L.objects.push(o);
        for (let j = o.y; j < o.y + eh; j++) for (let i = o.x; i < o.x + ew; i++) occ.add(key(i, j));
        return o;
      },
      edge(x, y, side, def) { if (edgeValid(L, x, y, side)) setEdge(L, x, y, side, def); },
      hasEdge: (x, y, side) => !!getEdge(L, x, y, side),
      /** Edge on one side of a cell: "n","s","w","e". */
      sideEdge(x, y, s, def) { if (s === "n") b.edge(x, y, "n", def); else if (s === "s") b.edge(x, y + 1, "n", def); else if (s === "w") b.edge(x, y, "w", def); else b.edge(x + 1, y, "w", def); },
      rectWalls(x0, y0, x1, y1, def) { for (let x = x0; x <= x1; x++) { b.edge(x, y0, "n", def || WALL); b.edge(x, y1 + 1, "n", def || WALL); } for (let y = y0; y <= y1; y++) { b.edge(x0, y, "w", def || WALL); b.edge(x1 + 1, y, "w", def || WALL); } },
      /** Wall every edge between floor and empty space. */
      wallOffEmpty() { wallOffEmpty(L); },
      cells(pred) { const out: [number, number][] = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (b.free(x, y) && (!pred || pred(x, y))) out.push([x, y]); return out; },
      /** Drop up to n objects on random free cells that satisfy pred. */
      scatter(typeId, n, pred, props) { const cs = g.shuffle(b.cells(pred)); let k = 0; for (const [x, y] of cs) { if (k >= n) break; if (b.put(typeId, x, y, g.int(0, 3) * 90, typeof props === "function" ? props() : props)) k++; } return k; },
    };
    return b;
  }
  function wallOffEmpty(level: Level): void {
    for (let y = 0; y < level.height; y++) for (let x = 0; x < level.width; x++) {
      if (!level.cells[y][x]) continue;
      if (!getCell(level, x, y - 1) && !getEdge(level, x, y, "n")) setEdge(level, x, y, "n", WALL);
      if (!getCell(level, x, y + 1) && !getEdge(level, x, y + 1, "n")) setEdge(level, x, y + 1, "n", WALL);
      if (!getCell(level, x - 1, y) && !getEdge(level, x, y, "w")) setEdge(level, x, y, "w", WALL);
      if (!getCell(level, x + 1, y) && !getEdge(level, x + 1, y, "w")) setEdge(level, x + 1, y, "w", WALL);
    }
  }
  function linkPair(A: Builder, a: MapObject, B: Builder, b: MapObject) { a.props.linkedLevelId = B.L.id; a.props.linkedObjectId = b.id; b.props.linkedLevelId = A.L.id; b.props.linkedObjectId = a.id; }
  /** Place a linked connector pair, preferring the same cell on both levels. Returns true when placed. */
  function connect(g: Stream, upper: Builder, lower: Builder, topType: string, bottomType: string, pred?: (b: Builder, x: number, y: number) => boolean): boolean {
    const fh = (t: string) => CATALOG_BY_ID[t].footprint;
    const ok = (b: Builder, t: string, x: number, y: number) => b.free(x, y, fh(t)[0], fh(t)[1]) && (!pred || pred(b, x, y));
    const cs = g.shuffle(upper.cells((x, y) => ok(upper, topType, x, y)));
    let spot = cs.find(([x, y]) => ok(lower, bottomType, x, y)), spot2 = spot;
    if (!spot) { spot = cs[0]; spot2 = g.shuffle(lower.cells((x, y) => ok(lower, bottomType, x, y)))[0]; }
    if (!spot || !spot2) return false;
    const a = upper.put(topType, spot[0], spot[1], 0), bb = lower.put(bottomType, spot2[0], spot2[1], 0);
    if (!a || !bb) return false;
    linkPair(upper, a, lower, bb);
    return true;
  }
  const PAIRS = [["stairs_down", "stairs_up"], ["trapdoor", "ladder"], ["hatch", "ladder"], ["portal", "portal"], ["ladder", "ladder"], ["spiral_stairs", "spiral_stairs"], ["rope", "rope"]];
  /** Make sure a map uses every connector type at least once (used by the sample maps). */
  function ensureAllConnectors(g: Stream, bs: Builder[]) {
    const have = new Set<string>(); for (const b of bs) for (const o of b.L.objects) if (o.props.linkedObjectId) have.add(o.typeId);
    let i = 0;
    for (const [top, bottom] of PAIRS) {
      if (have.has(top) && have.has(bottom)) continue;
      const u = i % (bs.length - 1), lo = top === "portal" ? bs.length - 1 : u + 1; i++;
      if (connect(g, bs[top === "portal" ? 0 : u], bs[lo], top, bottom)) { have.add(top); have.add(bottom); }
    }
  }
  const dcOf = (g: Stream) => () => ({ trapDC: g.int(11, 16) });

  /** Keep two 1-by-2 spots in room r free for the linked stairs, lowest rank first, so dressing the room cannot leave the stairs
   *  no space. Record as b.stairZone where connect() may put stairs (generator.params.stairsNear): squares ranked no worse than
   *  cap, or than the worst spot kept. connect() picks any free square of that zone, not only a kept spot, so with a cap of
   *  Infinity the stairs can stand anywhere in the room. rank(x, y) is null where stairs should not stand. algoBsp frees the
   *  spots before it links the levels. */
  function keepStairSpots(b: Builder, r: Rect, rank: RankFn, cap: number) {
    const spots: [number, number, number][] = [];
    for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x <= r.x1; x++) { const k = rank(x, y); if (k !== null && b.free(x, y, 1, 2)) spots.push([x, y, k]); }
    spots.sort((p, q) => p[2] - q[2] || p[1] - q[1] || p[0] - q[0]);
    b.stairSpots = [];
    let worst = -Infinity;
    for (const [x, y, k] of spots) if (b.stairSpots.length < 4 && b.free(x, y, 1, 2)) { b.reserve(x, y); b.reserve(x, y + 1); b.stairSpots.push([x, y], [x, y + 1]); worst = k; }
    const limit = b.stairSpots.length ? Math.max(worst, cap) : Infinity;
    b.stairZone = (x, y) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y + 1 <= r.y1 && rank(x, y) !== null && rank(x, y)! <= limit;
  }

  // Try the full footprint in both orientations. A doorway or the arrival square may occupy the first choice.
  function furnishRoom(b: Builder, room: Rect, id: string): MapObject | null {
    const [w, h] = CATALOG_BY_ID[id].footprint;
    for (const turn of w === h ? [0] : [0, 90]) {
      const width = turn ? h : w, height = turn ? w : h;
      for (let y = room.y0; y + height - 1 <= room.y1; y++)
        for (let x = room.x0; x + width - 1 <= room.x1; x++)
          if (b.free(x, y, width, height)) {
            const placed = b.put(id, x, y, turn);
            if (placed) return placed;
          }
    }
    return null;
  }

  function feastSeats(x: number, y: number, turn: number) {
    const seats: Seat[] = turn ? [[x, y - 2, 180], [x, y + 4, 0]] : [[x - 2, y, 90], [x + 4, y, 270]];
    for (const offset of [0, 2, 1]) seats.push(...(turn
      ? [[x - 2, y + offset, 90], [x + 2, y + offset, 270]]
      : [[x + offset, y - 2, 180], [x + offset, y + 2, 0]]) as Seat[]);
    return seats;
  }
  const seatsOverlap = (a: Seat, b: Seat) => Math.abs(a[0] - b[0]) < 2 && Math.abs(a[1] - b[1]) < 2;

  // Check the finished room: stairs, tankards, busy dressing and landing clearance come after the feast.
  // Reuse its placed objects and IDs. A usable arrangement returns before any object is moved.
  function fitFeast(b: Builder, { room, table, chairs: placedChairs }: Feast) {
    const chairs = placedChairs.filter(o => b.L.objects.includes(o));
    const inside = (x: number, y: number) => x >= room.x0 && x <= room.x1 && y >= room.y0 && y <= room.y1;
    const dressing = b.L.objects.filter(o => inside(o.x, o.y) && (o.typeId === "giant_tankard" || o.typeId === "monster_spawn"));
    const stride = room.x1 - room.x0 + 3, at = (x: number, y: number) => (y - room.y0 + 1) * stride + x - room.x0 + 1;
    const floor = new Uint8Array(stride * (room.y1 - room.y0 + 3)), occupied = floor.slice(), entries = new Set<number>();
    // The one-square border stops the flood at room walls, including rooms clipped on tiny maps.
    for (let y = room.y0; y <= room.y1; y++) for (let x = room.x0; x <= room.x1; x++) {
      if (b.floor(x, y)) floor[at(x, y)] = 1;
      else occupied[at(x, y)] = 1;
    }
    for (const edge of b.L.edges) if (edge.type === "door") {
      const { x, y, side } = edge;
      const nx = x - Number(side === "w"), ny = y - Number(side === "n");
      if (inside(x, y) !== inside(nx, ny)) entries.add(inside(x, y) ? at(x, y) : at(nx, ny));
    }
    for (const o of b.L.objects) {
      if (o === table || chairs.includes(o)) continue;
      const [w, h] = effSize(o);
      if ((o.typeId === "player_start" || o.props.linkedObjectId) && inside(o.x, o.y)) entries.add(at(o.x, o.y));
      for (let y = o.y; y < o.y + h; y++) for (let x = o.x; x < o.x + w; x++) if (inside(x, y)) {
        occupied[at(x, y)] = 1;
        if (CATALOG_BY_ID[o.typeId].blocksMovement) floor[at(x, y)] = 0;
      }
    }
    for (const k of entries) occupied[k] = 1;
    function fits(x: number, y: number, w: number, h: number) {
      if (!inside(x, y) || !inside(x + w - 1, y + h - 1)) return false;
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (occupied[at(i, j)]) return false;
      return true;
    }
    function walkable(x: number, y: number, turn: number, seats: number[][]) {
      const open = floor.slice(), w = turn ? 2 : 4, h = turn ? 4 : 2;
      for (let j = y; j < y + h; j++) open.fill(0, at(x, j), at(x, j) + w);
      for (const [cx, cy] of seats) for (const j of [cy, cy + 1]) open.fill(0, at(cx, j), at(cx, j) + 2);
      const start = entries.values().next().value!;
      if (!open[start]) return false;
      const queue = [start]; open[start] = 2;
      for (let i = 0; i < queue.length; i++) {
        const k = queue[i];
        for (const n of [k - 1, k + 1, k - stride, k + stride]) if (open[n] === 1) { open[n] = 2; queue.push(n); }
      }
      for (const k of entries) if (open[k] !== 2) return false;
      for (let i = x; i < x + w; i++) if (open[at(i, y - 1)] === 2 || open[at(i, y + h)] === 2) return true;
      for (let j = y; j < y + h; j++) if (open[at(x - 1, j)] === 2 || open[at(x + w, j)] === 2) return true;
      return false;
    }
    if (walkable(table.x, table.y, table.rotation, chairs.map(o => [o.x, o.y]))) return;
    // A tankard or spawn marker can take the last seat in a six-by-six room. When necessary,
    // lay those one-square feast props around the new furniture and check the route after each tankard.
    function placeDressing(x: number, y: number, w: number, h: number, seats: Seat[], turn: number) {
      const reserved = new Set<number>(), result: [MapObject, number, number][] = [], movedBlockers: number[] = [];
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) reserved.add(at(i, j));
      for (const [cx, cy] of seats) for (let j = cy; j < cy + 2; j++) for (let i = cx; i < cx + 2; i++) reserved.add(at(i, j));
      for (const obj of dressing) {
        const blocks = CATALOG_BY_ID[obj.typeId].blocksMovement;
        const trySpot = (px: number, py: number) => {
          const k = at(px, py);
          if (occupied[k] || reserved.has(k)) return false;
          if (blocks) {
            floor[k] = 0;
            if (!walkable(x, y, turn, seats)) { floor[k] = 1; return false; }
            movedBlockers.push(k);
          }
          reserved.add(k); result.push([obj, px, py]);
          return true;
        };
        if (trySpot(obj.x, obj.y)) continue;
        let fitted = false;
        for (let py = room.y0; py <= room.y1 && !fitted; py++) for (let px = room.x0; px <= room.x1; px++)
          if (trySpot(px, py)) { fitted = true; break; }
        if (!fitted) break;
      }
      for (const k of movedBlockers) floor[k] = 1;
      return result.length === dressing.length ? result : null;
    }
    // Try the full chair count first, then one chair, then the table alone. Prefer end seats.
    for (let count = chairs.length; count >= 0; count--) for (const moveDressing of [false, true]) {
      for (const o of dressing) {
        occupied[at(o.x, o.y)] = Number(!moveDressing || entries.has(at(o.x, o.y)));
        floor[at(o.x, o.y)] = Number(moveDressing || !CATALOG_BY_ID[o.typeId].blocksMovement);
      }
      for (const turn of [0, 90]) {
        const w = turn ? 2 : 4, h = turn ? 4 : 2;
        for (let y = room.y0; y + h - 1 <= room.y1; y++) for (let x = room.x0; x + w - 1 <= room.x1; x++) {
          if (!fits(x, y, w, h)) continue;
          const slots = feastSeats(x, y, turn).filter(([cx, cy]) => fits(cx, cy, 2, 2));
          const groups: Seat[][] = [];
          if (count === 0) groups.push([]);
          for (const [index, seat] of slots.entries()) {
            if (count === 1) groups.push([seat]);
            if (count === 2) for (const other of slots.slice(index + 1))
              if (!seatsOverlap(seat, other)) groups.push([seat, other]);
          }
          for (const seats of groups) {
            if (!walkable(x, y, turn, seats)) continue;
            const positions = moveDressing ? placeDressing(x, y, w, h, seats, turn) : [];
            if (!positions) continue;
            for (const [obj, px, py] of positions) { obj.x = px; obj.y = py; }
            Object.assign(table, { x, y, rotation: turn });
            seats.forEach(([x, y, rotation], i) => Object.assign(chairs[i], { x, y, rotation }));
            const dropped = chairs.slice(count);
            b.L.objects = b.L.objects.filter(o => !dropped.includes(o));
            return;
          }
        }
      }
    }
    b.L.objects = b.L.objects.filter(o => o !== table && !chairs.includes(o));
  }

  /* ---------------- room themes shared by the built settings ---------------- */
  const ROOMS: Rooms = {
    foyer(b, r, here) {
      // The broad stair stands against a wall, its foot to the room: the north wall first, as near the middle as fits, then
      // the south, east and west walls. An arrival standing where it fits steps aside to the free square nearest the middle,
      // and a torch standing there goes.
      const start = b.L.objects.find((o) => o.typeId === "player_start" && here(o.x, o.y)), torches = b.L.objects.filter((o) => o.typeId === "torch" && here(o.x, o.y));
      for (const o of torches.concat(start || [])) b.release(o.x, o.y);
      const along = (lo: number, hi: number, mid: number) => { const out: number[] = []; for (let v = lo; v <= hi; v++) out.push(v); return out.sort((p, q) => Math.abs(p + 1 - mid) - Math.abs(q + 1 - mid) || p - q); };
      const tries = along(r.x0, r.x1 - 2, r.cx).map((x) => [x, r.y0, 0]).concat(along(r.x0, r.x1 - 2, r.cx).map((x) => [x, r.y1 - 1, 180]),
        along(r.y0, r.y1 - 2, r.cy).map((y) => [r.x1 - 1, y, 90]), along(r.y0, r.y1 - 2, r.cy).map((y) => [r.x0, y, 270]));
      let stair: MapObject | null = null;
      for (const [x, y, rot] of tries) if (b.free(x, y, rot % 180 ? 2 : 3, rot % 180 ? 3 : 2) && (stair = b.put("grand_stair", x, y, rot))) break;
      const lost = torches.filter((o) => !b.free(o.x, o.y));
      if (lost.length) b.L.objects = b.L.objects.filter((o) => !lost.includes(o));
      for (const o of torches) if (!lost.includes(o)) b.reserve(o.x, o.y);
      // The real stairs go beside it: touching first, then a square away, and in front of its foot only after its sides.
      const [sw, sh] = stair ? effSize(stair) : [0, 0], s = stair && { x0: stair.x, y0: stair.y, x1: stair.x + sw - 1, y1: stair.y + sh - 1 };
      keepStairSpots(b, r, s ? (x, y) => {
        const d = Math.max(0, s.x0 - x, x - s.x1) + Math.max(0, s.y0 - y - 1, y - s.y1);
        if (d > 2) return null;
        // stair is set whenever s is, and this rank function is used only when s is.
        const front = stair!.rotation === 0 ? y > s.y1 : stair!.rotation === 180 ? y + 1 < s.y0 : stair!.rotation === 90 ? x < s.x0 : x > s.x1;
        return d * 2 + (front ? 1 : 0);
      } : (x, y) => Math.abs(x - r.cx) + Math.abs(y - r.cy), 3);
      if (start) {
        const c = b.free(start.x, start.y) ? [start.x, start.y] : near(b, r.cx, r.cy, (x, y) => here(x, y) && b.free(x, y)) || near(b, r.cx, r.cy, b.free);
        if (c) { start.x = c[0]; start.y = c[1]; }
        b.reserve(start.x, start.y);
      }
      b.scatter("chandelier", 1, here); b.scatter("portrait", 2, here); b.scatter("candelabra", 1, here);
    },
    landing(b, r, here) {
      // The upper floors' first room: the stairs from below and the stairs up both stand somewhere in it, on spots kept by its
      // middle or on any other free square of the room. No second grand stair.
      keepStairSpots(b, r, (x, y) => Math.abs(x - r.cx) + Math.abs(y - r.cy), Infinity);
      b.scatter("portrait", 2, here); b.scatter("candelabra", 1, here); b.scatter("cobweb", 1, here);
    },
    gallery(b, r, here, g) {
      b.scatter("portrait", 3, here); b.scatter("statue", 1, here); b.scatter("cobweb", 2, here);
      b.scatter("monster_spawn", 1, here, { label: g.pick(["Ghost", "Specter"]) });
    },
    dust_room(b, r, here) {
      b.scatter("dust_sheet", 2, here); b.scatter("cobweb", 2, here);
      b.scatter("monster_spawn", 1, here, { label: "Restless spirit" });
    },
    nursery(b, r, here) {
      b.scatter("bed", 1, here); b.scatter("chest", 1, here); b.scatter("tall_clock", 1, here);
    },
    great_hall(b, r, here, g) { for (let y = r.y0 + 1; y <= r.y1; y++) b.set(r.cx, y, "carpet"); b.put("throne", r.cx, r.y0, 180); b.put("banner", r.x0, r.y0); b.put("banner", r.x1, r.y0); for (const [x, y] of [[r.x0 + 1, r.cy - 1], [r.x1 - 1, r.cy - 1], [r.x0 + 1, r.cy + 1], [r.x1 - 1, r.cy + 1]]) b.put("pillar", x, y); b.scatter("brazier", 2, here); b.scatter("npc", 1, here, { label: g.pick(["The lord", "Steward", "Castellan"]) }); b.scatter("monster_spawn", 1, here, { label: "Household guard" }); },
    barracks(b, r, here, g) { b.scatter("bunk_bed", g.int(2, 4), here); b.scatter("chest", 2, here); b.scatter("weapon_rack", 1, here); b.scatter("table", 1, here); b.scatter("stool", 2, here); b.scatter("monster_spawn", 1, here, { label: g.pick(["Off-duty guards", "Sergeant", "Recruits"]) }); },
    armory(b, r, here) { b.scatter("weapon_rack", 3, here); b.scatter("armor_stand", 3, here); b.scatter("crate", 2, here); b.scatter("training_dummy", 1, here); },
    kitchen(b, r, here, g) { b.put("fireplace", r.x0, r.y0); b.scatter("cauldron", 1, here); b.scatter("table", 1, here); b.scatter("sacks", 2, here); b.scatter("barrel", 2, here); b.scatter("cupboard", 1, here); b.scatter("npc", 1, here, { label: g.pick(["Cook", "Scullion", "Kitchen boy"]) }); },
    bedchamber(b, r, here) { b.put("round_rug", r.cx - 1, r.cy - 1); b.scatter("bed", 1, here); b.scatter("wardrobe", 1, here); b.scatter("chest", 1, here); b.scatter("desk", 1, here); b.scatter("candles", 1, here); },
    chapel(b, r, here) { b.put("altar", r.cx - 1, r.y0); b.scatter("bench", 4, here); b.scatter("candles", 2, here); b.scatter("statue", 1, here); b.scatter("basin", 1, here); },
    library(b, r, here) { b.scatter("bookshelf", 4, here); b.scatter("desk", 1, here); b.scatter("lectern", 1, here); b.scatter("stool", 1, here); b.scatter("candles", 1, here); },
    nave(b, r, here, g) { for (let y = r.y0 + 1; y <= r.y1; y++) b.set(r.cx, y, "carpet"); b.put("altar", r.cx - 1, r.y0); for (const [x, y] of [[r.x0 + 1, r.cy - 1], [r.x1 - 1, r.cy - 1], [r.x0 + 1, r.cy + 1], [r.x1 - 1, r.cy + 1]]) b.put("pillar", x, y); b.scatter("bench", 6, (x, y) => here(x, y) && x !== r.cx); b.scatter("statue", 2, here); b.scatter("basin", 1, here); b.scatter("candles", 2, here); b.scatter("npc", 1, here, { label: g.pick(["High priest", "Acolyte", "Pilgrim"]) }); },
    cloister(b, r, here) { for (let y = r.cy - 1; y <= r.cy + 1; y++) for (let x = r.cx - 1; x <= r.cx + 1; x++) if (here(x, y)) b.set(x, y, "grass"); b.put("fountain", r.cx - 1, r.cy - 1) || b.put("basin", r.cx, r.cy); b.scatter("hedge", 2, here); b.scatter("bench", 2, here); b.scatter("flowers", 3, here); },
    cell(b, r, here) { b.scatter("bed", 1, here); b.scatter("desk", 1, here); b.scatter("chest", 1, here); b.scatter("candles", 1, here); },
    reliquary(b, r, here, g) { b.scatter("pedestal", 3, here); b.scatter("treasure_pile", 1, here); b.scatter("chest", 1, here, { locked: true }); b.scatter("glyph", 1, here, { trapDC: g.int(13, 17) }); b.scatter("candles", 2, here); b.scatter("treasure", 1, here, { label: "Relic" }); },
    cistern(b, r, here, g) { for (let y = r.cy - 2; y <= r.cy + 2; y++) for (let x = r.cx - 2; x <= r.cx + 2; x++) if (here(x, y) && b.free(x, y)) b.set(x, y, Math.max(Math.abs(x - r.cx), Math.abs(y - r.cy)) > 1 ? "shallows" : "water"); b.scatter("rocks", 1, here); b.scatter("monster_spawn", 1, here, { label: g.pick(["Otyugh", "Grey ooze", "Giant crocodile"]) }); },
    junction(b, r, here) { for (let y = r.y0; y <= r.y1; y++) if (b.free(r.cx, y)) b.set(r.cx, y, "water"); for (let x = r.x0; x <= r.x1; x++) if (b.free(x, r.cy)) b.set(x, r.cy, "water"); b.scatter("cobweb", 2, here); b.scatter("bones", 2, here); },
    nest(b, r, here, g) { b.scatter("nest", 2, here); b.scatter("bones", 3, here); b.scatter("cobweb", 2, here); b.scatter("web", 2, here, { trapDC: g.int(11, 14) }); b.scatter("monster_spawn", 1, here, { label: g.pick(["Giant rats", "Rat swarm", "Carrion crawler", "Wererats"]) }); },
    tombs(b, r, here, g) { b.scatter("sarcophagus", g.int(2, 4), here); b.scatter("urn", 3, here); b.scatter("candles", 2, here); b.scatter("cobweb", 2, here); b.scatter("monster_spawn", 1, here, { label: g.pick(["Skeletons", "Mummy", "Wight", "Shadows"]) }); },
    ossuary(b, r, here) { b.scatter("bones", 6, here); b.scatter("urn", 3, here); b.scatter("coffin", 3, here); b.scatter("cobweb", 3, here); },
    embalming(b, r, here) { b.scatter("table", 1, here); b.scatter("alchemy_table", 1, here); b.scatter("cauldron", 1, here); b.scatter("urn", 4, here); b.scatter("coffin", 2, here); },
    taproom(b, r, here, g) { b.put("counter", r.x0, r.y0); b.scatter("keg_rack", 1, here); b.scatter("fireplace", 1, here); b.scatter("round_table", 2, here); b.scatter("stool", 6, here); b.scatter("candles", 1, here); b.scatter("npc", 1, here, { label: "Barkeep" }); b.scatter("monster_spawn", 1, here, { label: g.pick(["Rowdy patrons", "Off-duty soldiers", "A hooded stranger"]) }); },
    parlor(b, r, here) { b.put("round_rug", r.cx - 1, r.cy - 1); b.scatter("round_table", 1, here); b.scatter("chair", 3, here); b.scatter("fireplace", 1, here); b.scatter("bookshelf", 1, here); b.scatter("candles", 1, here); },
    giant_feast(b, r, here, g) {
      // On the ground floor only the arrival room is a feast hall. On upper floors it is a side-room theme.
      if (b.L.objects.some(o => o.typeId === "player_start" && !here(o.x, o.y))) return ROOMS.giant_hearth(b, r, here);
      // Seat two if the room allows it. Prefer a pair at the short ends when both arrangements fit.
      let best: { x: number; y: number; turn: number; seats: Seat[]; endCount: number } | null = null;
      for (const turn of [0, 90]) {
        const width = turn ? 2 : 4, height = turn ? 4 : 2;
        for (let y = r.y0; y + height - 1 <= r.y1; y++) for (let x = r.x0; x + width - 1 <= r.x1; x++) {
          if (!b.free(x, y, width, height)) continue;
          const seats: Seat[] = []; let endCount = 0;
          for (const [i,seat] of feastSeats(x,y,turn).entries()) {
            const [cx,cy] = seat;
            if (!here(cx,cy) || !here(cx+1,cy+1) || !b.free(cx,cy,2,2) || seats.some(a => seatsOverlap(a,seat))) continue;
            seats.push(seat);
            if (i < 2) endCount++;
            if (seats.length === 2) break;
          }
          if (!best || seats.length > best.seats.length || (seats.length === best.seats.length && endCount > best.endCount))
            best = { x, y, turn, seats, endCount };
        }
      }
      if (best) {
        // The search above checked that the table and each seat are free squares inside the room, so put does not refuse them.
        const table = b.put("giant_table", best.x, best.y, best.turn)!;
        const chairs = best.seats.map(([x,y,turn]) => b.put("giant_chair", x, y, turn)!);
        (b.feasts ??= []).push({ room: r, table, chairs });
      }
      b.scatter("giant_tankard", 2, here);
      b.scatter("monster_spawn", 1, here, { label: g.pick(["Stone giant", "Ogre servants"]) });
    },
    giant_hearth(b, r, here) {
      furnishRoom(b, r, "giant_hearth"); b.scatter("bones", 1, here);
      b.scatter("monster_spawn", 1, here, { label: "Hill giant" });
    },
    giant_sleep(b, r, here) {
      furnishRoom(b, r, "giant_bed"); b.scatter("chest", 1, here); b.scatter("treasure_pile", 1, here);
    },
    jail_cell(b, r) {
      // Each edge belongs to its north or west cell boundary. Retain any secret passage.
      const openings = b.L.edges.filter(e => (e.type === "door" || e.type === "secret") && (e.side === "n"
        ? (e.y === r.y0 || e.y === r.y1 + 1) && e.x >= r.x0 && e.x <= r.x1
        : (e.x === r.x0 || e.x === r.x1 + 1) && e.y >= r.y0 && e.y <= r.y1));
      const doors = openings.filter(e => e.type === "door");
      for (const e of doors) b.edge(e.x, e.y, e.side, DOOR("barred", doors.length === 1 ? "locked" : "closed"));
      // A revealed passage can turn this dead end into a through room after the stairs are placed.
      if (doors.length === 1) {
        (b.lockedCells ??= []).push({ room: r, bar: doors[0] });
        for (const e of openings.filter(e => e.type === "secret")) {
          const key = edgeKey(e.x, e.y, e.side);
          b.cellBars ??= new Map();
          b.cellBars.set(key, [...(b.cellBars.get(key) || []), doors[0]]);
        }
      }
      b.fill(r.x0, r.y0, r.x1, r.y1, "straw");
      furnishRoom(b, r, "plank_cot"); furnishRoom(b, r, "bucket"); furnishRoom(b, r, "shackles");
    },
    exercise_yard(b, r, here) {
      b.fill(r.x0, r.y0, r.x1, r.y1, "dirt"); furnishRoom(b, r, "stocks"); furnishRoom(b, r, "well");
      b.scatter("monster_spawn", 1, here, { label: "Prisoners" });
    },
    interrogation(b, r, here, g) {
      furnishRoom(b, r, "stocks"); furnishRoom(b, r, "table"); b.scatter("chair", 2, here); b.scatter("shackles", 1, here);
      b.scatter("key_rack", 1, here); b.scatter("brazier", 1, here);
      b.scatter("npc", 1, here, { label: g.pick(["Warden", "Escaped prisoner"]) });
    },
    flooded_hall(b, r, here, g) {
      b.fill(r.x0 + 1, r.y0 + 1, r.x1 - 1, r.y1 - 1, "shallows");
      if (r.x1 - r.x0 >= 4 && r.y1 - r.y0 >= 4) {
        // Put the pool near the middle without taking the party's square or space kept for stairs.
        const interior = b.cells((x, y) => x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1);
        const distance = ([x, y]: [number, number]) => Math.abs(x - r.cx) + Math.abs(y - r.cy);
        const center = interior.sort((a, b) => distance(a) - distance(b))[0];
        if (center) { b.set(...center, "water"); b.put("deep_water", ...center); }
      }
      furnishRoom(b, r, "fallen_column"); b.scatter("coral", 2, here); b.scatter("kelp", 3, here);
      b.scatter("monster_spawn", 1, here, { label: g.pick(["Merrow", "Sahuagin", "Giant crab", "Water elemental"]) });
    },
    drowned_shrine(b, r, here) {
      if (b.L.objects.some(o => o.typeId === "giant_clam")) { b.scatter("kelp", 2, here); return; }
      if (furnishRoom(b, r, "giant_clam")) { furnishRoom(b, r, "statue"); furnishRoom(b, r, "basin"); }
    },
  };
  /** A rough round patch of one terrain with a rim of another. */
  function pool(b: Builder, g: Stream, cx: number, cy: number, r: number, core: string, rim: string, ok?: Pred) {
    for (let y = cy - r - 1; y <= cy + r + 1; y++) for (let x = cx - r - 1; x <= cx + r + 1; x++) {
      if (!b.free(x, y) || (ok && !ok(x, y))) continue;
      const d = Math.hypot(x - cx, y - cy) + g.r() * 0.8;
      if (d <= r - 1) b.set(x, y, core); else if (d <= r) b.set(x, y, rim);
    }
  }
  /** One large blocking typeId on a random free cell that passes pred, placed so it cuts no landing off. A setting that lists
   *  it in clearLandings.keep relies on this, because clearLandings then clears a route around it and never through it.
   *  1. The spot b.scatter(typeId, 1, pred) takes, with the same draws, when it leaves the floor in one piece.
   *  2. Otherwise, with no more draws, the first candidate in b.scatter's order that leaves it in one piece in some rotation.
   *  3. Otherwise the spot that closes off the fewest squares, at most spare of them. Those squares stay empty: no stairs, start
   *     or object lands where the party cannot reach. Returns the object, or null when no spot qualifies. */
  function scatterWhole(b: Builder, g: Stream, typeId: string, pred: Pred, spare: number): MapObject | null {
    const start = b.L.objects.find((o) => o.typeId === "player_start");
    // The floor squares that a footprint would leave apart from the start's piece of floor, or from the largest piece on a level
    // with no start. Pieces join through doors and open edges, as clearLandings walks.
    const apart = (x0: number, y0: number, ew: number, eh: number) => {
      const under = (x: number, y: number) => x >= x0 && x < x0 + ew && y >= y0 && y < y0 + eh, piece = new Int32Array(b.w * b.h).fill(-1), sizes: number[] = [];
      const open = (x: number, y: number, side: EdgeSide) => { const e = getEdge(b.L, x, y, side); return !e || e.type === "door"; };
      for (let y1 = 0; y1 < b.h; y1++) for (let x1 = 0; x1 < b.w; x1++) {
        if (piece[y1 * b.w + x1] >= 0 || !b.floor(x1, y1) || under(x1, y1)) continue;
        const k = sizes.length, st: [number, number][] = [[x1, y1]]; sizes.push(0); piece[y1 * b.w + x1] = k;
        while (st.length) {
          const [x, y] = st.pop()!; sizes[k]++;
          for (const [nx, ny, ex, ey, side] of [[x + 1, y, x + 1, y, "w"], [x - 1, y, x, y, "w"], [x, y + 1, x, y + 1, "n"], [x, y - 1, x, y, "n"]] as [number, number, number, number, EdgeSide][]) {
            if (!inBounds(b.L, nx, ny) || piece[ny * b.w + nx] >= 0 || !b.floor(nx, ny) || under(nx, ny) || !open(ex, ey, side)) continue;
            piece[ny * b.w + nx] = k; st.push([nx, ny]);
          }
        }
      }
      const main = start ? piece[start.y * b.w + start.x] : sizes.indexOf(Math.max(...sizes)), out: [number, number][] = [];
      for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (piece[y * b.w + x] >= 0 && piece[y * b.w + x] !== main) out.push([x, y]);
      return out;
    };
    const cs = g.shuffle(b.cells(pred));
    for (const [x, y] of cs) {
      const o = b.put(typeId, x, y, g.int(0, 3) * 90);
      if (!o) continue;
      const [ew, eh] = effSize(o);
      if (!apart(o.x, o.y, ew, eh).length) return o;
      b.L.objects.pop();
      for (let j = o.y; j < o.y + eh; j++) for (let i = o.x; i < o.x + ew; i++) b.release(i, j);
      break;
    }
    let best: { x: number; y: number; rot: number; cut: [number, number][] } | null = null;
    for (const [x, y] of cs) {
      for (const rot of [0, 90, 180, 270]) {
        const [ew, eh] = effSize(makeObject(typeId, x, y, rot));
        if (x + ew > b.w || y + eh > b.h || !b.free(x, y, ew, eh)) continue;
        const cut = apart(x, y, ew, eh);
        if (!best || cut.length < best.cut.length) best = { x, y, rot, cut };
      }
      if (best && !best.cut.length) break;
    }
    if (!best || best.cut.length > (spare || 0)) return null;
    for (const [x, y] of best.cut) b.reserve(x, y);
    return b.put(typeId, best.x, best.y, best.rot);
  }
  const CAVE_DECOR: Record<string, CaveDecorFn> = {
    lair(b, g, cave, first) {
      if (first) {
        const site = g.shuffle(b.cells(cave)).find(([x, y]) => {
          if (!b.free(x, y, 9, 7)) return false;
          for (let j = y; j < y + 7; j++) for (let i = x; i < x + 9; i++) if (!cave(i, j)) return false;
          return true;
        });
        if (site) b.stamp("dragon_lair", site[0], site[1]);
        else b.scatter("treasure_pile", 2, cave);
      }
      for (const [x, y] of g.shuffle(b.cells(cave)).slice(0, g.int(1, 2))) {
        pool(b, g, x, y, 3, "basalt", "ash", cave);
        b.scatter("lava", 2, (i, j) => Math.hypot(i - x, j - y) <= 2 && b.terrain(i, j) === "basalt");
      }
      b.scatter("dragon_eggs", 3, cave); b.scatter("great_skull", 1, cave);
      b.scatter("coin_scatter", 4, cave); b.scatter("scorch_mark", 2, cave); b.scatter("bones", 3, cave);
      b.scatter("torch", 3, cave); b.scatter("falling_rocks", 2, cave, dcOf(g)); b.scatter("pit", 1, cave, dcOf(g));
      for (const label of ["Young red dragon", "Kobold servants", "Dragon cultists"]) b.scatter("monster_spawn", 1, cave, { label });
    },
    cove(b, g, cave, first) {
      // Keep the squares around the player start clear for good, so nothing scattered here or later boxes the party in.
      const start = b.L.objects.find((o) => o.typeId === "player_start");
      if (start) for (let j = start.y - 1; j <= start.y + 1; j++) for (let i = start.x - 1; i <= start.x + 1; i++) if (b.free(i, j)) b.reserve(i, j);
      // The tide leaves bands of beach and shingle; there is exposed rock farther inland.
      // Broad patches also avoid blending the edge of every isolated pebble cell when drawing the map.
      const coastNoise = noise2(g);
      for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
        if (!b.floor(x, y)) continue;
        const shore = y / b.h + 0.32 * coastNoise(x / 9, y / 9, 1);
        b.set(x, y, shore > 0.59 ? "sand" : shore > 0.48 ? "gravel" : "cave");
      }
      if (first && b.w >= 14 && b.h >= 14) {
        // The first free bank inland from the south. Leave occupied cells and their approaches dry.
        const inlets = [];
        for (let x = 3; x < b.w - 4; x++) {
          let y = b.h - 1;
          while (y > 1 && !b.floor(x, y)) y--;
          // Reach into the bank far enough to moor the pier when that much open cave exists.
          while (y > b.h - 7 && b.free(x - 1, y - 2, 4, 2)) y--;
          if (y < b.h / 2 || !b.free(x - 1, y - 1, 4, 2)) continue;
          let clear = true;
          for (let j = y; j < b.h && clear; j++) for (let i = x - 1; i <= x + 2; i++) if (b.reserved(i, j)) clear = false;
          if (clear) inlets.push([x, y]);
        }
        if (inlets.length) {
          const deep = inlets.filter(([, y]) => y <= b.h - 7);
          const [x, y] = g.pick(deep.length ? deep : inlets);
          for (let j = y; j < b.h; j++) for (let i = x - 1; i <= x + 2; i++) b.set(i, j, i === x || i === x + 1 ? "water" : "shallows");
          // The dock is one of the library's prebuilts.
          const pier = Library.get("dock", 0)!;
          // Start on the bank, with the pier pointing out into the channel.
          if (b.free(x - 1, y - 1, pier.w, pier.h)) b.stamp("dock", x - 1, y - 1);
        }
      }
      const beach = (x: number, y: number) => cave(x, y) && !WET[b.terrain(x, y)];
      const wetBy = (x: number, y: number) => { for (let j = y - 2; j <= y + 2; j++) for (let i = x - 2; i <= x + 2; i++) if (WET[b.terrain(i, j)]) return true; return false; };
      // The wreck lies on dry sand by the water when the level has a channel, and anywhere on the beach when it has none. It
      // never cuts a landing off (scatterWhole), so clearLandings keeps it and clears a route around it instead.
      scatterWhole(b, g, "beached_hull", (x, y) => beach(x, y) && b.terrain(x, y) === "sand" && wetBy(x, y), 0) || scatterWhole(b, g, "beached_hull", beach, 4);
      b.scatter("rowboat", 1, beach); b.scatter("figurehead", 1, beach);
      b.scatter("contraband", 3, beach); b.scatter("crate", 3, beach); b.scatter("barrel", 3, beach);
      b.scatter("lantern", 4, beach); b.scatter("tide_pool", 3, beach);
      for (const label of ["Smugglers", "Pirate captain", "Merrow", "Sahuagin raiders"]) b.scatter("monster_spawn", 1, beach, { label });
    },
    sky_cave(b, g, cave) {
      CAVE_DECOR.cavern(b, g, cave, false, ["Bats", "Giant spiders", "Troglodytes", "Darkmantles", "Cave bear"]);
    },
    cavern(b, g, cave, first, labels) {
      for (const [x, y] of g.shuffle(b.cells(cave)).slice(0, 3)) pool(b, g, x, y, g.int(2, 3), "water", "shallows", cave);
      const dry = (x: number, y: number) => cave(x, y) && b.terrain(x, y) !== "water";
      b.scatter("stalagmite", 14, dry); b.scatter("rocks", 6, dry); b.scatter("boulder", 2, dry); b.scatter("mushrooms", 6, dry); b.scatter("crystal", 4, dry); b.scatter("torch", 3, dry); b.scatter("campfire", 1, dry);
      b.scatter("bones", 3, dry); b.scatter("cobweb", 3, dry); b.scatter("nest", 1, dry); b.scatter("treasure", 1, dry);
      b.scatter("falling_rocks", 2, dry, dcOf(g)); b.scatter("web", 2, dry, dcOf(g)); b.scatter("pit", 1, dry, dcOf(g));
      b.scatter("monster_spawn", 3, dry, () => ({ label: g.pick(labels || ["Bats", "Cave fisher", "Troglodytes", "Darkmantles", "Cave bear"]) })); b.scatter("note_pin", 1, dry, { label: g.pick(["Dripping echo", "Old campfire", "Scratched arrows"]) });
    },
    icecave(b, g, cave) {
      for (const [x, y] of g.shuffle(b.cells(cave)).slice(0, 4)) pool(b, g, x, y, g.int(2, 4), "ice", "ice", cave);
      const ice = (x: number, y: number) => cave(x, y) && b.terrain(x, y) === "ice";
      b.scatter("ice_block", 8, cave); b.scatter("stalagmite", 8, cave); b.scatter("crystal", 5, cave); b.scatter("campfire", 1, cave); b.scatter("bones", 2, cave); b.scatter("treasure", 1, cave);
      b.scatter("thin_ice", 3, ice, dcOf(g)); b.scatter("chasm", 1, cave, dcOf(g));
      b.scatter("monster_spawn", 3, cave, () => ({ label: g.pick(["Ice mephits", "Yeti", "Winter wolves", "Frozen dead"]) })); b.scatter("note_pin", 1, cave, { label: g.pick(["Shape in the ice", "Frozen waterfall", "Blue glow"]) });
    },
    grotto(b, g, cave) {
      for (const [x, y] of g.shuffle(b.cells(cave)).slice(0, 3)) pool(b, g, x, y, g.int(2, 3), "water", "shallows", cave);
      const dry = (x: number, y: number) => cave(x, y) && b.terrain(x, y) !== "water" && b.terrain(x, y) !== "shallows";
      b.scatter("mushrooms", 22, dry); b.scatter("reeds", 6, (x, y) => b.terrain(x, y) === "shallows"); b.scatter("lily_pads", 4, (x, y) => b.terrain(x, y) === "water"); b.scatter("crystal", 3, dry); b.scatter("stalagmite", 6, dry); b.scatter("bones", 2, dry); b.scatter("treasure", 1, dry);
      b.scatter("web", 2, dry, dcOf(g)); b.scatter("poison_gas", 1, dry, () => ({ trapDC: g.int(11, 15), label: "Spore cloud" }));
      b.scatter("monster_spawn", 3, dry, () => ({ label: g.pick(["Myconids", "Violet fungus", "Giant toad", "Shriekers"]) })); b.scatter("note_pin", 1, dry, { label: g.pick(["Humming spores", "Glowing pool", "Rotting log"]) });
    },
    mine(b, g, cave) {
      const y = clamp(g.int(Math.floor(b.h * 0.35), Math.floor(b.h * 0.65)), 2, b.h - 3);
      for (let x = 2; x < b.w - 2; x++) { if (!b.floor(x, y)) b.set(x, y, "cave"); if (!b.floor(x, y + 1)) b.set(x, y + 1, "cave"); } // the main gallery, with a rail line
      for (let x = 2; x + 1 < b.w - 2; x += 2) b.put("rail_track", x, y, 90);
      const dry = (x: number, yy: number) => cave(x, yy) && yy !== y;
      b.scatter("mine_cart", 3, (x, yy) => yy === y + 1 && b.floor(x, yy)); b.scatter("ore_pile", 8, dry); b.scatter("crate", 3, dry); b.scatter("barrel", 2, dry); b.scatter("lantern", 6, dry); b.scatter("rocks", 5, dry); b.scatter("treasure", 1, dry);
      b.scatter("falling_rocks", 3, dry, dcOf(g)); b.scatter("pit", 1, dry, dcOf(g));
      b.scatter("monster_spawn", 3, dry, () => ({ label: g.pick(["Kobolds", "Rust monster", "Giant spiders", "Lost miners"]) })); b.scatter("note_pin", 1, dry, { label: g.pick(["Collapsed shaft", "Rich vein", "Abandoned tools"]) });
    },
  };

  /* ---------------- wilderness: ground, water, a road, sites, then flora ---------------- */
  /** Smooth value noise from integer hashing only, so every browser gives the same numbers. */
  function noise2(g: Stream) {
    const s = g.int(1, 99999);
    const v = (x: number, y: number, k: number) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s + k * 7919, 2246822519); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
    return (x: number, y: number, k: number) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), t = fy * fy * (3 - 2 * fy); return (v(xi, yi, k) * (1 - u) + v(xi + 1, yi, k) * u) * (1 - t) + (v(xi, yi + 1, k) * (1 - u) + v(xi + 1, yi + 1, k) * u) * t; };
  }
  const WET: Record<string, number> = { water: 1, shallows: 1 };
  function algoWilds(g: Stream, setting: Setting, p: WildsParams, o: GenOptions): Builders {
    const w = o.width || DEFAULT_SIZE, h = o.height || DEFAULT_SIZE, b = builder(g, setting.firstLevelName, 0, w, h), nz = noise2(g), base = p.base, K = (x: number, y: number) => x + "," + y;
    b.L.lighting.openSky = true;
    const wet = (x: number, y: number) => !!WET[b.terrain(x, y)], dry = (x: number, y: number) => b.floor(x, y) && !wet(x, y), path: Set<string> & { mid?: [number, number]; horiz?: boolean; rw?: number } = new Set(), lava: [number, number][] = [];
    // 1. ground in noisy bands
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let t = base; (p.patches || []).forEach(([id, sc, th], i) => { if (nz(x / sc, y / sc, i + 1) > th) t = id; }); b.set(x, y, t); }
    // 2. a ragged edge and outcrops; empty space reads as cliff, thicket or rock
    if (p.rim || p.voids) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
      if ((p.rim && edge < p.rim * (0.4 + nz(x / 4, y / 4, 20) * 1.2)) || (p.voids && edge > 0 && nz(x / 6, y / 6, 21) > 0.78 - p.voids * 0.6)) b.clear(x, y);
    }
    // 3. water
    let riverVertical: boolean | null = null, shoreSide: "s" | "e" | "n" | "w" | null = null;
    if (p.water === "river" || p.water === "stream") {
      const stream = p.water === "stream", rw = stream ? 1 : p.riverWidth || 2, vert = riverVertical = g.chance(0.5), span = vert ? w : h, len = vert ? h : w;
      let c = g.int(Math.floor(span * 0.3), Math.floor(span * 0.65));
      for (let i = 0; i < len; i++) {
        if (i % 2 === 0) c = clamp(c + g.int(-1, 1), 3, span - 4 - rw);
        for (let k = (rw >= 3 ? -1 : 0); k < rw + (rw >= 3 ? 1 : 0); k++) { const x = vert ? c + k : i, y = vert ? i : c + k; b.set(x, y, stream || k < 0 || k >= rw ? "shallows" : "water"); }
      }
    } else if (p.water === "pools" || p.water === "lava") {
      const [core, rim] = p.poolTerrain || ["water", "shallows"];
      for (let i = 0; i < (p.nPools || 3); i++) {
        const cx = g.int(4, w - 5), cy = g.int(4, h - 5), r = g.int(2, p.poolSize || 3);
        if (p.water === "lava") { for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if (b.floor(x, y) && Math.hypot(x - cx, y - cy) + g.r() * 0.9 <= r - 0.6) lava.push([x, y]); }
        else pool(b, g, cx, cy, r, core, rim);
      }
    } else if (p.water === "shore") {
      shoreSide = g.pick(["s", "e", "n", "w"]);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const d = shoreSide === "s" ? h - 1 - y : shoreSide === "n" ? y : shoreSide === "e" ? w - 1 - x : x, wob = nz((shoreSide === "s" || shoreSide === "n" ? x : y) / 5, 0.5, 30) * 3.5;
        if (d < 3 + wob) b.set(x, y, "water"); else if (d < 5 + wob) b.set(x, y, "shallows"); else if (d < 8.5 + wob) b.set(x, y, "sand");
      }
    } else if (p.water === "island") {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const d = Math.hypot((x - (w - 1) / 2) / (w / 2), (y - (h - 1) / 2) / (h / 2)) + (nz(x / 5, y / 5, 30) - 0.5) * 0.36;
        if (d > 0.9) b.set(x, y, "water"); else if (d > 0.8) b.set(x, y, "shallows"); else if (d > 0.66) b.set(x, y, "sand");
      }
    }
    // 4. a road from edge to edge, bridging any river it meets
    let start: [number, number] | null = null;
    if (p.road) {
      const horiz = riverVertical !== false, span = horiz ? h : w, len = horiz ? w : h, rw = p.roadWidth || 2;
      let c = g.int(Math.floor(span * 0.38), Math.floor(span * 0.6));
      for (let i = 0; i < len; i++) {
        if (i > 2 && i % 4 === 0) c = clamp(c + g.int(-1, 1), 3, span - 4 - rw);
        for (let k = 0; k < rw; k++) { const x = horiz ? i : c + k, y = horiz ? c + k : i; b.set(x, y, wet(x, y) ? "wood_planks" : p.road); path.add(K(x, y)); }
        if (i === 1) start = horiz ? [i, c] : [c, i];
        if (i === (len >> 1)) path.mid = horiz ? [i, c] : [c, i];
      }
      path.horiz = horiz; path.rw = rw;
    }
    // 5. sites: prebuilts dropped on clear ground
    const sites: StampArea[] = [], order = g.shuffle(p.sites || []);
    for (let tries = 0, si = 0; tries < 240 && sites.length < (p.nSites || 0); tries++) {
      const id = order[si % order.length], dock = id === "dock";
      const rot = dock && shoreSide ? { s: 0, w: 1, n: 2, e: 3 }[shoreSide] : g.int(0, 3), pf = Library.get(id, rot, base)!;
      if (pf.w + 4 > w || pf.h + 4 > h) { si++; continue; }
      const x0 = g.int(2, w - pf.w - 2), y0 = g.int(2, h - pf.h - 2);
      if (sites.some((q) => x0 <= q.x1 + 2 && x0 + pf.w - 1 >= q.x0 - 2 && y0 <= q.y1 + 2 && y0 + pf.h - 1 >= q.y0 - 2)) continue;
      let wetN = 0, bad = false;
      for (let y = y0 - 1; y <= y0 + pf.h && !bad; y++) for (let x = x0 - 1; x <= x0 + pf.w; x++) { if (path.has(K(x, y))) { bad = true; break; } if (wet(x, y)) wetN++; }
      const area = (pf.w + 2) * (pf.h + 2);
      if (bad || (dock ? wetN < area * 0.35 || wetN > area * 0.85 : wetN > 0)) { if (dock && tries % 12 === 11) si++; continue; }
      for (let y = y0 - 1; y <= y0 + pf.h; y++) for (let x = x0 - 1; x <= x0 + pf.w; x++) if (inBounds(b.L, x, y) && !b.floor(x, y)) b.set(x, y, base);
      const placed = b.stamp(id, x0, y0, rot, base);
      if (placed) { sites.push(placed); si++; }
    }
    // 6. trails join the sites to each other and to the way in
    const walk = (ax: number, ay: number, bx: number, by: number) => {
      let x = ax, y = ay; const stepTo = () => { if (!inBounds(b.L, x, y) || b.reserved(x, y)) return; if (!b.floor(x, y)) b.set(x, y, p.voidTrail || p.trail || base); else if (b.terrain(x, y) === "water") b.set(x, y, "wood_planks"); else if (!wet(x, y) && p.trail) b.set(x, y, p.trail); path.add(K(x, y)); };
      const xFirst = g.chance(0.5), goX = () => { while (x !== bx) { x += Math.sign(bx - x); stepTo(); } }, goY = () => { while (y !== by) { y += Math.sign(by - y); stepTo(); } };
      stepTo(); if (xFirst) { goX(); goY(); } else { goY(); goX(); }
    };
    const gate = (q: Rect) => { const cx = (q.x0 + q.x1) >> 1, cy = (q.y0 + q.y1) >> 1; return [[cx, q.y1 + 1], [cx, q.y0 - 1], [q.x0 - 1, cy], [q.x1 + 1, cy]].filter(([x, y]) => inBounds(b.L, x, y)); };
    if (!start && p.innerStart) {
      let nearest = Infinity;
      for (const [x, y] of b.cells(dry)) {
        const distance = (2 * x - w + 1) ** 2 + (2 * y - h + 1) ** 2;
        if (distance < nearest) { nearest = distance; start = [x, y]; }
      }
    }
    if (!start) { const ys = []; for (let y = 3; y < h - 3; y++) if (dry(1, y) || !b.floor(1, y)) ys.push(y); const y = ys.length ? g.pick(ys) : h >> 1; start = [1, y]; if (!b.floor(1, y)) b.set(1, y, base); if (!b.floor(0, y)) b.set(0, y, base); }
    let from: number[] = start;
    if (!sites.length) walk(start[0], start[1], w >> 1, h >> 1);
    for (const q of sites) { const gs = gate(q), to = gs.reduce((best, c) => (Math.abs(c[0] - from[0]) + Math.abs(c[1] - from[1]) < Math.abs(best[0] - from[0]) + Math.abs(best[1] - from[1]) ? c : best), gs[0]); walk(from[0], from[1], to[0], to[1]); from = to; }
    // 7. drop whatever cannot be reached from the way in
    const seen = new Set<string>(), st = [start];
    while (st.length) { const [x, y] = st.pop()!, k = K(x, y); if (seen.has(k) || !b.floor(x, y)) continue; seen.add(k); st.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]); }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (b.floor(x, y) && !seen.has(K(x, y)) && !b.reserved(x, y)) b.clear(x, y);
    b.put("player_start", start[0], start[1], 90, null, true); b.reserve(start[0], start[1]);
    // 8. extras that belong to one kind of place
    if (p.stockade) { b.rectWalls(1, 1, w - 2, h - 2); b.edge(1, start[1], "w", DOOR("double", "open")); b.reserve(1, start[1]); }
    if (p.ambush && path.mid) {
      const [mx, my] = path.mid, hz = path.horiz, rw = path.rw!;
      b.put("log", hz ? mx : my, hz ? my : mx, hz ? 90 : 0); if (rw > 2) b.put("rocks", hz ? mx : my + 2, hz ? my + 2 : mx);
      b.put("cart", hz ? mx + 3 : my, hz ? my : mx + 3, hz ? 90 : 0);
      b.put("bear_trap", hz ? mx - 3 : my + 1, hz ? my + 1 : mx - 3, 0, { trapDC: g.int(12, 15) });
      b.put("monster_spawn", hz ? mx - 1 : my - 2, hz ? my - 2 : mx - 1, 0, { label: "Archers in the trees" }, true); b.put("monster_spawn", hz ? mx + 1 : my + rw + 1, hz ? my + rw + 1 : mx + 1, 0, { label: "Bandits" }, true);
    }
    for (const [x, y] of lava) if (!path.has(K(x, y))) b.put("lava", x, y);
    // 9. flora grows in drifts, never on a path
    const flora = p.flora || [];
    if (flora.length) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!dry(x, y) || !b.free(x, y) || path.has(K(x, y))) continue;
      const n = nz(x / 7, y / 7, 40), f = n > 0.6 ? 1 : n > 0.45 ? 0.45 : 0.08; let roll = g.r();
      for (const [typeId, dens] of flora) { if (roll < dens * f) { b.put(typeId, x, y, g.int(0, 3) * 90); break; } roll -= dens * f; }
    }
    // 10. scatter, hazards, encounters
    const near = (x: number, y: number, fn: Pred) => fn(x + 1, y) || fn(x - 1, y) || fn(x, y + 1) || fn(x, y - 1), onPath = (x: number, y: number) => path.has(K(x, y));
    const where: Record<string, Pred> = { water: wet, shore: (x, y) => b.terrain(x, y) === "shallows" || (dry(x, y) && near(x, y, wet)), sand: (x, y) => b.terrain(x, y) === "sand", ice: (x, y) => b.terrain(x, y) === "ice", road: (x, y) => dry(x, y) && !onPath(x, y) && near(x, y, onPath) };
    const open = (x: number, y: number) => dry(x, y) && !onPath(x, y), scale = (w * h) / 900;
    for (const [typeId, n, at] of p.scatter || []) {
      // A stamped site can already supply a piece listed as a one-off in the scatter.
      if (p.setPieces?.includes(typeId) && b.L.objects.some(o => o.typeId === typeId)) continue;
      b.scatter(typeId, Math.max(1, Math.round(n * scale)), where[at] || open);
    }
    for (const [typeId, n, at] of p.hazards || []) b.scatter(typeId, Math.max(1, Math.round(n * scale)), where[at] || dry, dcOf(g));
    b.scatter("monster_spawn", 3, open, () => ({ label: g.pick(p.spawns || ["Wolves"]) })); b.scatter("note_pin", 2, open, () => ({ label: g.pick(p.notes || ["Tracks"]) })); b.scatter("treasure", 1, open);
    const bs: Builders = [b];
    if ((o.levels || 1) >= 2) { // caves under the map, entered near the cave mouth when there is one
      const cave = caveLevel(g, { fill: 0.45, steps: 4, halls: 0, floors: ["cave", "gravel", "rubble"], chasm: false, decor: p.caveDecor || "cavern" }, "Caves below", -15, w, h, false);
      const m = sites.find((q) => q.id === "cave_mouth");
      (m && connect(g, b, cave, "stairs_down", "stairs_up", (bb: Builder, x: number, y: number) => bb !== b || (x >= m.x0 - 2 && x <= m.x1 + 2 && y >= m.y0 - 2 && y <= m.y1 + 2))) || connect(g, b, cave, "stairs_down", "stairs_up", (bb, x, y) => bb !== b || open(x, y));
      connect(g, b, cave, "rope", "rope", (bb, x, y) => bb !== b || open(x, y));
      bs.push(cave);
    }
    return bs;
  }

  const TOWER_DRESS: Record<string, (g: Stream, onlyFloor: boolean) => DressFn[]> = {
    beacon(g, onlyFloor) {
      // Check all four squares of the optical assembly. The door and spiral stairs already occupy their squares.
      const lamp = (b: Builder, room: Pred) => b.scatter("great_lamp", 1, (x, y) =>
        room(x, y) && room(x + 1, y) && room(x, y + 1) && room(x + 1, y + 1));
      return [
        (b, room) => {
          if (onlyFloor) lamp(b, room);
          b.scatter("lobster_pots", 2, room); b.scatter("barrel", 2, room);
          b.scatter("npc", 1, room, { label: "Lighthouse keeper" });
        },
        (b, room) => {
          // Scan both short ends first. At rotation zero a chair has its back on the north edge.
          for (const [x, y] of b.cells(room)) {
            if (!room(x + 1, y) || !b.free(x, y, 2, 1)) continue;
            const seat = ([[x - 1, y, 270], [x + 2, y, 90], [x, y - 1, 0], [x, y + 1, 180]] as Seat[])
              .find(([sx, sy]) => room(sx, sy) && b.free(sx, sy));
            if (!seat) continue;
            if (!b.put("desk", x, y)) continue;
            b.put("chair", ...seat); break;
          }
          b.scatter("bed", 1, (x, y) => room(x, y) && room(x + 1, y) && room(x, y + 1));
        },
        (b, room) => { b.scatter("barrel", 4, room); b.scatter("lantern", 1, room); },
        (b, room) => { b.scatter("lantern", 1, room); b.scatter("note_pin", 1, room, { label: "Sails on the horizon" }); },
        (b, room) => { lamp(b, room); b.scatter("telescope", 1, room); },
      ];
    },
  };
  /* ---------------- wizard's tower: round floors on a spiral stair ---------------- */
  function algoTower(g: Stream, setting: Setting, p: TowerParams, o: GenOptions): Builders {
    const n = clamp(o.levels || 3, 1, 5), w = o.width || DEFAULT_SIZE, h = o.height || DEFAULT_SIZE, R = clamp(p.radius || 7, p.openPlan ? 2 : 4, Math.floor(Math.min(w, h) / 2) - 3), cx = w >> 1, cy = p.openPlan ? Math.min(h >> 1, h - R - 2) : h >> 1, bs: Builder[] = [];
    const inside = (x: number, y: number) => Math.hypot(x - cx, y - cy) <= R + 0.3, names = p.names || ["Ground floor", "Library", "Laboratory", "Bedchamber", "Observatory"], floors = p.floors || ["tile", "wood_planks", "tile", "carpet", "marble"];
    for (let i = 0; i < n; i++) {
      const top = n > 1 && i === n - 1, b = builder(g, top ? (p.topName || "Observatory") : names[i], i * 10, w, h);
      if (i === 0) { b.fill(0, 0, w - 1, h - 1, "grass"); b.L.lighting.openSky = true; }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x, y)) b.set(x, y, floors[top ? 4 : i]);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x, y)) for (const [s, nx, ny] of [["n", x, y - 1], ["s", x, y + 1], ["w", x - 1, y], ["e", x + 1, y]] as SideStep[]) {
        if (inside(nx, ny)) continue;
        if (i === 0) b.sideEdge(x, y, s, WALL); else if ((x === cx && (s === "n" || s === "s")) || (y === cy && (s === "w" || s === "e"))) b.sideEdge(x, y, s, { type: "window" });
      }
      if (!p.openPlan) {
        const off = g.pick([-3, 3]), at = g.pick([-2, 2]); // one inner wall with a door, turned a quarter each floor
        if (i % 2) { for (let y = cy - R; y <= cy + R; y++) if (inside(cx + off, y) && inside(cx + off - 1, y)) b.edge(cx + off, y, "w", y === cy + at ? DOOR("wood") : WALL); b.reserve(cx + off, cy + at); b.reserve(cx + off - 1, cy + at); }
        else { for (let x = cx - R; x <= cx + R; x++) if (inside(x, cy + off) && inside(x, cy + off - 1)) b.edge(x, cy + off, "n", x === cx + at ? DOOR("wood") : WALL); b.reserve(cx + at, cy + off); b.reserve(cx + at, cy + off - 1); }
        b.reserve(cx, cy); b.reserve(cx - 1, cy); b.reserve(cx + 1, cy); b.reserve(cx, cy + 1); b.reserve(cx - 1, cy + 1);
      }
      if (p.openPlan && i > 0) {
        const room = { id: 2, x0: Math.max(0, cx - R), y0: Math.max(0, cy - R), x1: Math.min(w - 1, cx + R), y1: Math.min(h - 1, cy + R) };
        const region = b.L.cells.map(row => row.map(cell => cell ? room.id : 0));
        protectRoomRoutes(b, region, [room]);
      }
      bs.push(b);
    }
    const g0 = bs[0], yard = (x: number, y: number) => !inside(x, y) && g0.terrain(x, y) === "grass";
    g0.sideEdge(cx, cy + R, "s", DOOR("double")); g0.reserve(cx, cy + R);
    for (let y = cy + R + 1; y < h; y++) { g0.set(cx, y, "dirt"); g0.reserve(cx, y); }
    g0.put("player_start", cx, Math.min(h - 1, cy + R + 3), 0, null, true);
    if (p.sea) for (let y = 0; y < cy - R; y++) g0.fill(0, y, w - 1, y, y === cy - R - 1 ? "shallows" : "water");
    if (p.yard === "shore") {
      g0.scatter("signal_bell", 1, yard); g0.scatter("lobster_pots", 2, yard);
      const placeInYard = (id: string) => {
        const [w, h] = CATALOG_BY_ID[id].footprint;
        for (const [x, y] of g.shuffle(g0.cells(yard))) {
          const rotation = g.int(0, 3) * 90, [width, height] = effSize({ w, h, rotation });
          let fits = true;
          for (let j = y; fits && j < y + height; j++)
            for (let i = x; i < x + width; i++) if (!yard(i, j)) { fits = false; break; }
          if (fits && g0.put(id, x, y, rotation)) return;
        }
      };
      placeInYard("rowboat");
      g0.scatter("rocks", 3, yard); g0.scatter("bush", 4, yard); placeInYard("fishing_net");
      g0.scatter("monster_spawn", 1, yard, { label: g.pick(["Harpies", "Merfolk"]) });
      g0.scatter("note_pin", 1, yard, { label: g.pick(["Gulls wheel overhead", "Wreck on the rocks below"]) });
    } else {
      g0.scatter("tree", Math.round(w * h * 0.03), yard); g0.scatter("bush", 6, yard); g0.scatter("flowers", 6, yard); g0.scatter("rocks", 3, yard); g0.put("street_lamp", cx + 1, Math.min(h - 1, cy + R + 2)); g0.scatter("note_pin", 1, yard, { label: g.pick(["Scorched grass", "Strange lights at night", "A raven watches"]) });
    }
    for (let i = 0; i + 1 < n; i++) { const sx = i % 2 ? cx - 1 : cx, a = bs[i].put("spiral_stairs", sx, cy, 0, null, true)!, c2 = bs[i + 1].put("spiral_stairs", sx, cy, 0, null, true)!; linkPair(bs[i], a, bs[i + 1], c2); }
    const dress: DressFn[] = p.dress ? TOWER_DRESS[p.dress](g, n === 1) : [
      (b, r) => { b.scatter("statue", 2, r); b.scatter("bench", 2, r); b.scatter("armor_stand", 2, r); b.scatter("candles", 2, r); b.scatter("npc", 1, r, { label: g.pick(["Apprentice", "Golem doorman", "Talking raven"]) }); },
      (b, r) => { b.scatter("bookshelf", 6, r); b.scatter("desk", 1, r); b.scatter("lectern", 1, r); b.scatter("stool", 2, r); b.scatter("candles", 2, r); b.scatter("round_rug", 1, r); },
      (b, r) => { b.scatter("alchemy_table", 2, r); b.scatter("cauldron", 1, r); b.scatter("cupboard", 2, r); b.scatter("workbench", 1, r); b.scatter("cage", 1, r); b.scatter("crystal", 2, r); b.scatter("acid_pool", 1, r, dcOf(g)); b.scatter("monster_spawn", 1, r, { label: g.pick(["Homunculus", "Escaped experiment", "Animated broom"]) }); },
      (b, r) => { b.scatter("bed", 1, r); b.scatter("wardrobe", 1, r); b.scatter("desk", 1, r); b.scatter("rug", 1, r); b.scatter("chest", 1, r, { locked: true, trapDC: g.int(13, 17) }); b.scatter("candles", 2, r); b.scatter("treasure", 1, r); },
      (b, r) => { b.scatter("ritual_circle", 1, r); b.scatter("crystal", 3, r); b.scatter("pedestal", 2, r); b.scatter("glyph", 2, r, dcOf(g)); b.scatter("candles", 3, r); b.scatter("boss", 1, r, { label: "The wizard" }); },
    ];
    bs.forEach((b, i) => dress[n > 1 && i === n - 1 ? 4 : Math.min(i, 3)](b, (x, y) => inside(x, y)));
    if (n > 1 && p.portal !== false) connect(g, bs[n - 1], bs[0], "portal", "portal", (bb, x, y) => inside(x, y));
    return bs.reverse();
  }

  /* ---------------- arena: a sand pit ringed by stands ---------------- */
  function algoArena(g: Stream, setting: Setting, p: Record<string, unknown>, o: GenOptions): Builders {
    const w = o.width || DEFAULT_SIZE, h = o.height || DEFAULT_SIZE, b = builder(g, "Arena floor", 0, w, h), cx = (w - 1) / 2, cy = (h - 1) / 2, rx = Math.max(4, w / 2 - 5.5), ry = Math.max(4, h / 2 - 5.5);
    b.L.lighting.openSky = true;
    const pit = (x: number, y: number) => Math.hypot((x - cx) / rx, (y - cy) / ry) <= 1, stand = (x: number, y: number) => inBounds(b.L, x, y) && !pit(x, y) && Math.hypot((x - cx) / (rx + 3.3), (y - cy) / (ry + 3.3)) <= 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (pit(x, y)) b.set(x, y, "sand"); else if (stand(x, y)) b.set(x, y, "stone"); }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (pit(x, y)) for (const [s, nx, ny] of [["n", x, y - 1], ["s", x, y + 1], ["w", x - 1, y], ["e", x + 1, y]] as SideStep[]) if (!pit(nx, ny)) b.sideEdge(x, y, s, WALL);
    const mx = Math.round(cx), my = Math.round(cy); let xl = mx, xr = mx, yt = my, yb = my;
    while (pit(xl - 1, my)) xl--; while (pit(xr + 1, my)) xr++; while (pit(mx, yt - 1)) yt--; while (pit(mx, yb + 1)) yb++;
    b.sideEdge(xl, my, "w", DOOR("portcullis")); b.sideEdge(xr, my, "e", DOOR("portcullis")); b.sideEdge(mx, yt, "n", DOOR("portcullis")); b.sideEdge(mx, yb, "s", DOOR("portcullis", "open"));
    for (const [x, y] of [[xl, my], [xr, my], [mx, yt], [mx, yb], [xl - 1, my], [xr + 1, my], [mx, yt - 1], [mx, yb + 1]]) b.reserve(x, y);
    b.put("player_start", mx, yb + 1, 0, null, true);
    b.put("cage", xl - 2, my); b.put("monster_spawn", xl - 1, my, 0, { label: g.pick(["Lions", "Dire wolves", "Giant scorpion"]) }, true);
    b.put("cage", xr + 2, my); b.put("monster_spawn", xr + 1, my, 0, { label: g.pick(["Ogre", "Minotaur", "Owlbear"]) }, true);
    b.put("monster_spawn", mx, yt - 1, 0, { label: g.pick(["Gladiators", "The champion's retinue"]) }, true);
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.put("pillar", Math.round(cx + dx * rx * 0.45), Math.round(cy + dy * ry * 0.45));
    b.put("objective", mx, my, 0, { label: "Champion's prize" }); b.put("boss", mx, my - 2, 0, { label: "The champion" });
    b.scatter("weapon_rack", 2, pit); b.scatter("bloodstain", 5, pit); b.scatter("bones", 3, pit); b.scatter("spike_trap", 2, pit, dcOf(g)); b.scatter("fire", 2, pit, dcOf(g));
    b.put("throne", mx, Math.max(0, yt - 3), 0) && b.put("npc", mx + 1, Math.max(0, yt - 3), 0, { label: "Arena master" });
    b.scatter("bench", Math.round((w + h) * 0.3), stand); b.scatter("banner", 8, stand); b.scatter("brazier", 6, stand); b.scatter("monster_spawn", 1, stand, { label: "The crowd" });
    const bs: Builders = [b];
    if ((o.levels || 1) >= 2) {
      const under = bspLevel(g, { minRoom: 3, maxRoom: 6, corridor: 1, themes: ["cell", "store", "armory", "nest", "barracks", "empty"], endTheme: "guard" }, "Undercroft", -10, w, h, false);
      connect(g, b, under, "trapdoor", "ladder", (bb, x, y) => bb !== b || pit(x, y)); connect(g, b, under, "stairs_down", "stairs_up", (bb, x, y) => bb !== b || stand(x, y));
      bs.push(under);
    }
    return bs;
  }

  /** Optional knobs laid over any generator. The defaults change nothing, so an old seed still gives its old map. */
  function applyOptions(g: Stream, setting: Setting, bs: Builder[], o: GenOptions) {
    const dens = o.density || "normal", haz = o.hazards || "normal";
    if (dens === "normal" && haz === "normal") return;
    const cat = (q: MapObject) => CATALOG_BY_ID[q.typeId] || {} as Partial<CatalogEntry>;
    // setPieces: objects a generator places once on purpose, such as the manor's grand stair. Sparse keeps them; busy adds no more.
    const pieces = (setting.generator && setting.generator.params || {}).setPieces as string[] | undefined, piece = (id: string) => !!pieces && pieces.includes(id);
    for (const b of bs) {
      const L = b.L;
      if (dens === "sparse") L.objects = L.objects.filter((q) => { const en = cat(q); return en.connector || en.light || en.category === "hazard" || en.category === "marker" || piece(q.typeId) || g.chance(0.45); });
      if (haz === "none") L.objects = L.objects.filter((q) => cat(q).category !== "hazard");
      if (dens === "busy") {
        const picks = setting.objectPalette.filter((id) => { const en = CATALOG_BY_ID[id]; return en && !en.connector && !en.light && en.category !== "marker" && en.category !== "hazard" && en.placement !== "edge" && !piece(id); });
        if (picks.length) for (let i = 0, n = Math.round(L.width * L.height / 55); i < n; i++) b.scatter(g.pick(picks), 1);
      }
      if (haz === "many") {
        const types = [...new Set(L.objects.filter((q) => cat(q).category === "hazard").map((q) => q.typeId))];
        if (!types.length) types.push("pit", "spike_trap");
        for (let i = 0, n = Math.max(3, Math.round(L.width * L.height / 110)); i < n; i++) b.scatter(g.pick(types), 1, null, dcOf(g));
      }
    }
  }

  /* ---------------- dungeon: BSP rooms and corridors ---------------- */
  // Keep a room's free floor connected as blockers are placed. Corridors and door squares stay clear.
  // The same check applies to larger pieces and to extra busy-density furniture placed later.
  function protectRoomRoutes(b: Builder, region: number[][], rooms: (Rect & { id: number })[]) {
    const put = b.put, solid = new Uint8Array(b.w * b.h);
    b.put = (id: string, x: number, y: number, rot?: number, props?: PropsIn | null, force?: boolean) => {
      if (!CATALOG_BY_ID[id].blocksMovement) return put(id, x, y, rot, props, force);
      const room = rooms[(region[y]?.[x] || 0) - 2];
      const [width, height] = CATALOG_BY_ID[id].footprint;
      const [w, h] = rot! % 180 ? [height, width] : [width, height];
      if (!room || x + w - 1 > room.x1 || y + h - 1 > room.y1 || !b.free(x, y, w, h)) return null;
      const free = new Set<number>();
      for (let j = room.y0; j <= room.y1; j++) for (let i = room.x0; i <= room.x1; i++) {
        const at = j * b.w + i;
        if (region[j][i] === room.id && !solid[at] && !(i >= x && i < x + w && j >= y && j < y + h)) free.add(at);
      }
      if (!free.size) return null;
      const stack = [free.values().next().value!]; free.delete(stack[0]);
      while (stack.length) {
        const at = stack.pop()!, i = at % b.w;
        for (const n of [i > room.x0 ? at - 1 : -1, i < room.x1 ? at + 1 : -1, at - b.w, at + b.w])
          if (free.delete(n)) stack.push(n);
      }
      if (free.size) return null;
      const obj = put(id, x, y, rot, props, force);
      if (obj) for (let j = y; j < y + h; j++) solid.fill(1, j * b.w + x, j * b.w + x + w);
      return obj;
    };
  }
  function bspLevel(g: Stream, p: BspParams, name: string, elevation: number, w: number, h: number, first: boolean): Builder {
    const b = builder(g, name, elevation, w, h), region: number[][] = [], rooms: Room[] = [], doors = new Map<string, number>();
    for (let y = 0; y < h; y++) region.push(new Array(w).fill(0));
    const split = (r: RegionIn, depth: number): Region => {
      const canH = r.h >= p.minRoom * 2 + 5, canV = r.w >= p.minRoom * 2 + 5;
      if (depth >= 4 || (!canH && !canV) || (depth > 1 && g.chance(0.12))) {
        const rw = g.int(p.minRoom, Math.min(p.maxRoom, r.w - 2)), rh = g.int(p.minRoom, Math.min(p.maxRoom, r.h - 2));
        const room = { x0: r.x + 1 + g.int(0, r.w - 2 - rw), y0: r.y + 1 + g.int(0, r.h - 2 - rh), id: rooms.length + 2 } as Room;
        room.x1 = room.x0 + rw - 1; room.y1 = room.y0 + rh - 1; room.cx = (room.x0 + room.x1) >> 1; room.cy = (room.y0 + room.y1) >> 1;
        rooms.push(room); r.rooms = [room]; return r as Region;
      }
      const horiz = canH && (!canV || (r.h > r.w ? true : r.w > r.h ? false : g.chance(0.5)));
      if (horiz) { const k = g.int(p.minRoom + 2, r.h - p.minRoom - 3); r.a = split({ x: r.x, y: r.y, w: r.w, h: k }, depth + 1); r.b = split({ x: r.x, y: r.y + k, w: r.w, h: r.h - k }, depth + 1); }
      else { const k = g.int(p.minRoom + 2, r.w - p.minRoom - 3); r.a = split({ x: r.x, y: r.y, w: k, h: r.h }, depth + 1); r.b = split({ x: r.x + k, y: r.y, w: r.w - k, h: r.h }, depth + 1); }
      r.rooms = r.a.rooms.concat(r.b.rooms); return r as Region;
    };
    const root = split({ x: 0, y: 0, w, h }, 0);
    for (const r of rooms) for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) { b.set(x, y, p.floor || "stone"); region[y][x] = r.id; }
    const step = (x: number, y: number, nx: number, ny: number) => { // carve one corridor step; a change of region along the path becomes a doorway
      const from = region[y][x];
      if (!region[ny][nx]) { region[ny][nx] = 1; b.set(nx, ny, p.hall || "cobblestone"); }
      const to = region[ny][nx];
      if (from !== to) doors.set(nx !== x ? edgeKey(Math.max(x, nx), y, "w") : edgeKey(x, Math.max(y, ny), "n"), 1);
    };
    const tunnel = (A: Room, B: Room) => {
      let x = A.cx, y = A.cy; const xFirst = g.chance(0.5);
      const goX = () => { while (x !== B.cx) { const nx = x + Math.sign(B.cx - x); step(x, y, nx, y); x = nx; } }, goY = () => { while (y !== B.cy) { const ny = y + Math.sign(B.cy - y); step(x, y, x, ny); y = ny; } };
      if (xFirst) { goX(); goY(); } else { goY(); goX(); }
    };
    const join = (n: Region) => { if (!n.a) return; join(n.a); join(n.b!); let best: { A: Room; B: Room; d: number } | null = null; for (const A of n.a.rooms) for (const B of n.b!.rooms) { const d = Math.abs(A.cx - B.cx) + Math.abs(A.cy - B.cy); if (!best || d < best.d) best = { A, B, d }; } tunnel(best!.A, best!.B); };
    join(root);
    if (rooms.length > 3) tunnel(rooms[0], rooms[rooms.length - 1]); // one loop so the layout is not a pure tree
    b.wallOffEmpty();
    const kinds = (): EdgeDef => { const k = g.r(); if (p.plainDoors) return k < 0.8 ? DOOR("wood") : k < 0.92 ? DOOR("wood", "locked") : DOOR("double"); return k < 0.62 ? DOOR("wood") : k < 0.74 ? DOOR("iron") : k < 0.84 ? DOOR("wood", p.openRoutes ? "closed" : "locked") : k < 0.9 ? DOOR("double") : k < 0.95 ? DOOR("portcullis") : { type: "secret" }; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // walls between different regions, doors where a corridor crossed
      const a = region[y][x];
      if (!a) continue;
      if (x + 1 < w && region[y][x + 1] && region[y][x + 1] !== a) b.edge(x + 1, y, "w", doors.has(edgeKey(x + 1, y, "w")) ? kinds() : WALL);
      if (y + 1 < h && region[y + 1][x] && region[y + 1][x] !== a) b.edge(x, y + 1, "n", doors.has(edgeKey(x, y + 1, "n")) ? kinds() : WALL);
    }
    // keep doorways clear, then dress the rooms
    for (const k of doors.keys()) { const [x, y, s] = k.split(","); b.reserve(+x, +y); b.reserve(s === "w" ? +x - 1 : +x, s === "n" ? +y - 1 : +y); }
    const inRoom = (r: Room) => (x: number, y: number) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1, corridor = (x: number, y: number) => region[y][x] === 1;
    // startMinSide: the first room is the first in order with both sides at least that long, so it has room for its theme.
    const order = rooms.slice().sort((A, B) => (A.cx + A.cy) - (B.cx + B.cy)), start = (p.startMinSide && order.find((r) => Math.min(r.x1 - r.x0, r.y1 - r.y0) + 1 >= p.startMinSide!)) || order[0];
    // A large feast room may be the farthest room too. Leave a separate bedchamber when another room exists.
    const last = order[order.length - 1], end = p.distinctEnd && last === start && order.length > 1 ? order[order.length - 2] : last;
    if (first) {
      const arrival = b.put("player_start", start.cx, start.cy, 90);
      if (!arrival && p.reserveStairs) furnishRoom(b, start, "player_start");
    }
    if (p.openRoutes) protectRoomRoutes(b, region, rooms);
    if (p.reserveStairs) keepStairSpots(b, start, (x, y) => Math.abs(x - start.cx) + Math.abs(y - start.cy), Infinity);
    rooms.forEach((r) => {
      if (g.chance(0.8)) b.put("torch", r.x0, r.y0); if (g.chance(0.5)) b.put("torch", r.x1, r.y1);
      const theme = r === start ? ((!first && p.upperStartTheme) || p.startTheme || "entry") : r === end ? (p.endTheme || "vault") : g.pick(p.themes || ["guard", "store", "crypt", "pool", "den", "shrine", "empty"]);
      const here = inRoom(r);
      if (theme === "guard") { b.put("table", r.cx - 1, r.cy); b.put("chair", r.cx - 1, r.cy - 1); b.put("chair", r.cx, r.cy + 1, 180); b.scatter("bed", 2, here); b.scatter("monster_spawn", 1, here, { label: g.pick(["2 guards", "Sentry", "Patrol"]) }); }
      else if (theme === "store") { b.scatter("barrel", g.int(2, 4), here); b.scatter("crate", g.int(2, 4), here); if (g.chance(0.5)) b.scatter("chest", 1, here, { locked: true }); }
      else if (theme === "crypt") { b.put("altar", r.cx - 1, r.cy); b.scatter("brazier", 2, here); b.scatter("spike_trap", 1, here, dcOf(g)); b.scatter("monster_spawn", 1, here, { label: g.pick(["Skeletons", "Wight", "Ghouls"]) }); }
      else if (theme === "pool") { for (let y = r.cy - 1; y <= r.cy + 1; y++) for (let x = r.cx - 1; x <= r.cx + 1; x++) if (here(x, y)) b.set(x, y, "water"); b.put("deep_water", r.cx, r.cy); b.scatter("rocks", 2, here); }
      else if (theme === "den") { for (let i = 0; i < 6; i++) { const x = g.int(r.x0, r.x1), y = g.int(r.y0, r.y1); b.set(x, y, g.pick(["rubble", "dirt", "mud"])); } b.scatter("campfire", 1, here); b.scatter("monster_spawn", 1, here, { label: g.pick(["Goblins", "Ooze", "Giant rats", "Bandits"]) }); }
      else if (theme === "shrine") { b.put("altar", r.cx - 1, r.y0); b.scatter("bookshelf", 1, here); b.scatter("bench", 2, here); }
      else if (theme === "vault") { b.put("chest", r.cx, r.cy, 0, { locked: true, trapDC: g.int(13, 17), label: "Hoard" }); b.put("treasure", r.cx + 1, r.cy); b.scatter("brazier", 2, here); b.put("throne", r.cx, r.y0, 180); }
      else if (ROOMS[theme]) ROOMS[theme](b, r, here, g);
    });
    if (first && p.firstFloorPieces) for (const id of p.firstFloorPieces) {
      if (!b.L.objects.some(o => o.typeId === id)) b.scatter(id, 1, (x, y) => region[y][x] >= 2);
    }
    if (p.safe) { b.scatter("candles", 3, corridor); b.scatter("note_pin", 1, corridor, { label: g.pick(["Muffled voices", "Draught under a door", "Worn floorboards"]) }); return b; }
    b.scatter("pressure_plate", 2, corridor, () => ({ trapDC: g.int(11, 16), label: g.pick(["Dart trap", "Alarm", "Falling net"]) }));
    b.scatter("pit", 1, corridor, dcOf(g)); b.scatter("collapsing_floor", 1, corridor, dcOf(g)); if (g.chance(0.5)) b.scatter("poison_gas", 1, corridor, dcOf(g));
    b.scatter("note_pin", 1, corridor, { label: g.pick(["Dripping water", "Scratches", "Old bloodstain", "Cold draft"]) });
    return b;
  }
  function algoBsp(g: Stream, setting: Setting, p: BspParams, o: GenOptions): Builders {
    const n = clamp(o.levels || 1, 1, 4), bs: Builder[] = [];
    for (let i = 0; i < n; i++) bs.push(bspLevel(g, p, (p.names && p.names[i]) || "Level " + (i + 1), -10 * i, o.width || DEFAULT_SIZE, o.height || DEFAULT_SIZE, i === 0));
    // stairsNear "start": the stairs stand in each level's first room, where its theme kept spots (keepStairSpots): beside the
    // grand stair in the Haunted manor's foyer. If the level that gets the stairs up has no free square left there, only the
    // stairs down keep the rule. If the level that gets the stairs down has none, both ends go on any free square.
    const besideStart = p.stairsNear === "start" && ((bb: Builder, x: number, y: number) => !bb.stairZone || bb.stairZone(x, y));
    if (besideStart) for (const b of bs) for (const [x, y] of b.stairSpots || []) b.release(x, y);
    for (let i = 0; i + 1 < n; i++) {
      (besideStart && (connect(g, bs[i], bs[i + 1], "stairs_down", "stairs_up", besideStart) || connect(g, bs[i], bs[i + 1], "stairs_down", "stairs_up", (bb, x, y) => bb !== bs[i] || besideStart(bb, x, y)))) || connect(g, bs[i], bs[i + 1], "stairs_down", "stairs_up");
      connect(g, bs[i], bs[i + 1], i % 2 ? "hatch" : "trapdoor", "ladder");
    }
    if (n === 1) { const c = besideStart && g.shuffle(bs[0].cells((x, y) => bs[0].free(x, y, 1, 2) && besideStart(bs[0], x, y)))[0]; (c && bs[0].put("stairs_down", c[0], c[1])) || bs[0].scatter("stairs_down", 1); }
    return bs;
  }

  /* ---------------- dwarven: cellular caves with carved halls ---------------- */
  function caveLevel(g: Stream, p: CaveParams, name: string, elevation: number, w: number, h: number, first: boolean): Builder {
    const b = builder(g, name, elevation, w, h);
    let grid: number[][] = []; for (let y = 0; y < h; y++) { const row: number[] = []; for (let x = 0; x < w; x++) row.push(x < 1 || y < 1 || x >= w - 1 || y >= h - 1 || g.chance(p.fill) ? 1 : 0); grid.push(row); }
    for (let s = 0; s < p.steps; s++) {
      grid = grid.map((row, y) => row.map((_, x) => { let n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) n += (grid[y + dy] && grid[y + dy][x + dx] !== undefined ? grid[y + dy][x + dx] : 1); return n >= 5 ? 1 : 0; }));
    }
    const halls: Rect[] = [];
    for (let i = 0; i < p.halls; i++) { // carved rectangular halls
      const hw = g.int(6, 9), hh = g.int(5, 7), x0 = g.int(2, w - hw - 2), y0 = g.int(2, h - hh - 2);
      if (halls.some((q) => x0 <= q.x1 + 2 && x0 + hw >= q.x0 - 2 && y0 <= q.y1 + 2 && y0 + hh >= q.y0 - 2)) continue;
      // On a map less than 8 squares tall a hall can run off the top or bottom, which used to crash the carving below. Only
      // those maps pull the hall back inside the edge and set b.pulledIn. The check comes after every random
      // draw, so maps that worked keep their layout, including those whose halls run off a side, which is harmless.
      if (y0 < 0 || y0 + hh > h) { b.pulledIn = true; halls.push({ x0: Math.max(x0, 1), y0: Math.max(y0, 1), x1: Math.min(x0 + hw - 1, w - 2), y1: Math.min(y0 + hh - 1, h - 2) }); continue; }
      halls.push({ x0, y0, x1: x0 + hw - 1, y1: y0 + hh - 1 });
    }
    const fl = p.floors || ["stone", "rubble", "dirt"];
    const inHall = (x: number, y: number) => halls.find((q) => x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1);
    for (const q of halls) for (let y = q.y0; y <= q.y1; y++) for (let x = q.x0; x <= q.x1; x++) grid[y][x] = 0;
    // a chasm cuts across the caves; one bridge crosses it
    const vertical = g.chance(0.5), chasm = new Set<string>(); let c = g.int(8, (vertical ? w : h) - 9);
    for (let i = 0; i < (vertical ? h : w); i++) { c = clamp(c + g.int(-1, 1), 3, (vertical ? w : h) - 5); for (let k = 0; k < 2; k++) { const x = vertical ? c + k : i, y = vertical ? i : c + k; if (!inHall(x, y)) chasm.add(x + "," + y); } }
    if (p.chasm === false) chasm.clear();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!grid[y][x] && !chasm.has(x + "," + y)) b.set(x, y, inHall(x, y) ? "cobblestone" : g.chance(0.1) ? fl[1] : g.chance(0.06) ? fl[2] : fl[0]);
    const mid = g.int(6, (vertical ? h : w) - 7); let bridge: number[] | null = null;
    for (const k of chasm) { const [x, y] = k.split(",").map(Number); if ((vertical ? y : x) === mid) { b.set(x, y, "wood_planks"); bridge = [x, y]; } }
    if (bridge) for (let d = -3; d <= 4; d++) { const x = vertical ? bridge[0] + d : bridge[0], y = vertical ? bridge[1] : bridge[1] + d; if (inBounds(b.L, x, y) && !b.floor(x, y)) b.set(x, y, "stone"); }
    // keep only what can be reached from the first hall (or the biggest cave)
    const seen = new Set<string>(), flood = (sx: number, sy: number) => { const out: [number, number][] = [], st: [number, number][] = [[sx, sy]]; while (st.length) { const [x, y] = st.pop()!, k = x + "," + y; if (seen.has(k) || !b.floor(x, y)) continue; seen.add(k); out.push([x, y]); st.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]); } return out; };
    let best: [number, number][] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (b.floor(x, y) && !seen.has(x + "," + y)) { const reg = flood(x, y); if (reg.length > best.length) best = reg; }
    const keep = new Set(best.map(([x, y]) => x + "," + y));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (b.floor(x, y) && !keep.has(x + "," + y)) b.clear(x, y);
    const live = halls.filter((q) => b.floor(q.x0 + 1, q.y0 + 1));
    for (const q of live) { // hall walls, with a doorway wherever the cave floor touches a side
      const sides: [number, number, string, boolean][] = [];
      for (let x = q.x0; x <= q.x1; x++) { sides.push([x, q.y0, "n", b.floor(x, q.y0 - 1)], [x, q.y1, "s", b.floor(x, q.y1 + 1)]); }
      for (let y = q.y0; y <= q.y1; y++) { sides.push([q.x0, y, "w", b.floor(q.x0 - 1, y)], [q.x1, y, "e", b.floor(q.x1 + 1, y)]); }
      for (const [x, y, s] of sides) b.sideEdge(x, y, s, WALL);
      const open = g.shuffle(sides.filter((s) => s[3])).slice(0, 2);
      for (const [x, y, s] of open) { b.sideEdge(x, y, s, DOOR(g.pick(["iron", "double", "iron"]), "closed")); b.reserve(x, y); }
      const here = (x: number, y: number) => x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1;
      if (first && b.pulledIn && q === live[0] && !b.put("player_start", (q.x0 + q.x1) >> 1, q.y1)) { const c = b.cells(here)[0]; if (c) b.put("player_start", c[0], c[1]); }
      b.put("brazier", q.x0, q.y0); b.put("brazier", q.x1, q.y1);
      const kind = q === live[0] ? (p.firstHall || "throne") : g.pick(["forge", "store", "hall"]);
      if (kind === "forge") { b.put("forge", q.x0 + 2, q.y0 + 1); b.put("anvil", q.x0 + 4, q.y0 + 2); b.scatter("barrel", 2, here); b.scatter("crate", 2, here); }
      else if (kind === "store") { b.scatter("crate", 4, here); b.scatter("barrel", 3, here); b.scatter("chest", 1, here, { locked: true }); }
      else if (kind === "throne") { b.put("throne", (q.x0 + q.x1) >> 1, q.y0, 180); b.put("table", ((q.x0 + q.x1) >> 1) - 1, q.y1 - 1); b.scatter("bench", 2, here); if (first) b.put("player_start", (q.x0 + q.x1) >> 1, q.y1); }
      else { b.put("table", q.x0 + 2, q.y0 + 2); b.scatter("bench", 2, here); b.scatter("bookshelf", 1, here); }
    }
    const cave = (x: number, y: number) => !inHall(x, y) && b.terrain(x, y) !== "wood_planks";
    if (first && !b.L.objects.some((o) => o.typeId === "player_start")) b.scatter("player_start", 1, cave);
    for (const k of chasm) { const [x, y] = k.split(",").map(Number); const ex = vertical ? x - 1 : x, ey = vertical ? y : y - 1; if (g.chance(0.3) && b.free(ex, ey) && cave(ex, ey) && !b.floor(x, y)) b.put("cliff_edge", ex, ey, vertical ? 90 : 0, null, false); }
    if (p.decor) { CAVE_DECOR[p.decor](b, g, cave, first); return b; }
    const lavaAt = g.shuffle(b.cells(cave))[0];
    if (lavaAt) for (let i = 0; i < 5; i++) b.put("lava", lavaAt[0] + g.int(-1, 1), lavaAt[1] + g.int(-1, 1));
    b.scatter("rocks", 9, cave); b.scatter("torch", 5, cave); b.scatter("monster_spawn", 3, cave, () => ({ label: g.pick(["Kobolds", "Cave bear", "Duergar", "Rust monster"]) }));
    b.scatter("pit", 1, cave, dcOf(g)); b.scatter("treasure", 1, cave); b.scatter("note_pin", 1, cave, { label: g.pick(["Old mine cart", "Glittering vein", "Bones"]) });
    return b;
  }
  function algoCaves(g: Stream, setting: Setting, p: CaveParams, o: GenOptions): Builders {
    const n = clamp(o.levels || 1, 1, 3), names = p.names || ["Great hall", "Mines", "Deep roads"], bs: Builder[] = [];
    for (let i = 0; i < n; i++) bs.push(caveLevel(g, p, names[i], -15 * i, o.width || DEFAULT_SIZE, o.height || DEFAULT_SIZE, i === 0));
    // Only maps that used to crash: make sure the first level has a start, on any free floor.
    if (bs.some((b) => b.pulledIn) && !bs[0].L.objects.some((o) => o.typeId === "player_start")) bs[0].scatter("player_start", 1);
    for (let i = 0; i + 1 < n; i++) { connect(g, bs[i], bs[i + 1], "stairs_down", "stairs_up"); connect(g, bs[i], bs[i + 1], "ladder", "ladder"); }
    if (n === 1) bs[0].scatter("ladder", 1);
    return bs;
  }

  /* ---------------- buildings (town, village, city) ---------------- */
  function building(g: Stream, b: Builder, r: Rect, face: string, kind: string, floor?: string | null, doorAt?: number[]): Building {
    b.fill(r.x0, r.y0, r.x1, r.y1, floor || "wood_planks"); b.rectWalls(r.x0, r.y0, r.x1, r.y1);
    const along = face === "n" || face === "s", dPos = along ? g.int(r.x0 + 1, r.x1 - 1) : g.int(r.y0 + 1, r.y1 - 1);
    const dx = doorAt ? doorAt[0] : along ? dPos : face === "w" ? r.x0 : r.x1, dy = doorAt ? doorAt[1] : along ? (face === "n" ? r.y0 : r.y1) : dPos;
    b.sideEdge(dx, dy, face, DOOR(kind === "tavern" ? "double" : "wood", kind === "house" && g.chance(0.25) ? "locked" : "closed")); b.reserve(dx, dy);
    for (const s of ["n", "s", "w", "e"]) { // a window or two on the other walls
      if (s === face) continue;
      const horiz = s === "n" || s === "s", lo = horiz ? r.x0 + 1 : r.y0 + 1, hi = horiz ? r.x1 - 1 : r.y1 - 1;
      if (hi >= lo && g.chance(0.75)) { const k = g.int(lo, hi); b.sideEdge(horiz ? k : s === "w" ? r.x0 : r.x1, horiz ? (s === "n" ? r.y0 : r.y1) : k, s, { type: "window" }); }
    }
    const here = (x: number, y: number) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;
    if (kind === "tavern") { b.put("counter", r.x0, r.y0); b.scatter("table", 3, here); b.scatter("chair", 5, here); b.scatter("barrel", 2, here); b.scatter("lantern", 1, here); }
    else if (kind === "smithy") { b.put("forge", r.x0, r.y0); b.scatter("anvil", 1, here); b.scatter("barrel", 1, here); b.scatter("crate", 2, here); }
    else if (kind === "shop") { b.put("counter", r.x0, r.y0 + 1); b.scatter("crate", 3, here); b.scatter("barrel", 2, here); b.scatter("bookshelf", 1, here); b.scatter("chest", 1, here, { locked: true }); }
    else if (kind === "temple") { b.put("altar", ((r.x0 + r.x1) >> 1) - 1, r.y0); b.scatter("bench", 4, here); b.scatter("brazier", 2, here); }
    else if (kind === "house") { b.scatter("bed", g.int(1, 2), here); b.scatter("table", 1, here); b.scatter("chair", 2, here); b.scatter("chest", 1, here); if (g.chance(0.5)) b.scatter("bookshelf", 1, here); }
    return Object.assign({ face, kind, door: [dx, dy], here }, r);
  }
  /** Cellars under, and upper floors over, some of the buildings of a street level. */
  function stackLevels(g: Stream, street: Builder, builds: Building[], n: number, w: number, h: number, noCellar?: boolean): Builders {
    const bs: Builders = [street];
    bs.stack = { street, w, h };
    if (n >= 2 && !noCellar) {
      const cellar = builder(g, "Cellars", -10, w, h); cellar.L.lighting.openSky = false;
      const some = builds.filter((q, i) => i % 2 === 0 || q.kind === "tavern").slice(0, 7);
      for (const q of some) {
        cellar.fill(q.x0, q.y0, q.x1, q.y1, "stone"); cellar.rectWalls(q.x0, q.y0, q.x1, q.y1);
        const here = (x: number, y: number) => x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1;
        cellar.scatter("barrel", g.int(2, 4), here); cellar.scatter("crate", g.int(1, 3), here); if (g.chance(0.4)) cellar.scatter("chest", 1, here, { locked: true });
        cellar.scatter("lantern", 1, here);
        connect(g, street, cellar, g.chance(0.5) ? "stairs_down" : "trapdoor", "stairs_up", (bb, x, y) => here(x, y) && here(x, y + 1));
      }
      for (let i = 0; i + 1 < some.length; i += 2) { // a smugglers' tunnel joins neighbouring cellars
        const A = some[i], B = some[i + 1]; let x = (A.x0 + A.x1) >> 1, y = (A.y0 + A.y1) >> 1; const tx = (B.x0 + B.x1) >> 1, ty = (B.y0 + B.y1) >> 1;
        while (x !== tx) { x += Math.sign(tx - x); if (!cellar.floor(x, y)) cellar.set(x, y, "dirt"); } while (y !== ty) { y += Math.sign(ty - y); if (!cellar.floor(x, y)) cellar.set(x, y, "dirt"); }
      }
      for (const q of some) for (let y = q.y0; y <= q.y1; y++) for (let x = q.x0; x <= q.x1; x++) { // doors where a tunnel breaks into a cellar wall
        for (const [s, nx, ny] of [["n", x, y - 1], ["s", x, y + 1], ["w", x - 1, y], ["e", x + 1, y]] as SideStep[]) if (cellar.terrain(nx, ny) === "dirt") cellar.sideEdge(x, y, s, { type: "secret" });
      }
      cellar.wallOffEmpty(); if (some.length) bs.push(cellar);
    }
    if (n >= 3) {
      const up = builder(g, "Upper floors", 10, w, h), some = builds.filter((q) => q.x1 - q.x0 >= 3 && q.y1 - q.y0 >= 3).slice(0, 8);
      for (const q of some) {
        up.fill(q.x0, q.y0, q.x1, q.y1, "wood_planks"); up.rectWalls(q.x0, q.y0, q.x1, q.y1);
        up.sideEdge(q.x0 + 1, q.y0, "n", { type: "window" }); up.sideEdge(q.x1 - 1, q.y1, "s", { type: "window" });
        const here = (x: number, y: number) => x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1;
        up.scatter("bed", g.int(1, 3), here); up.scatter("chest", 1, here); up.scatter("table", 1, here); up.scatter("chair", 1, here); up.scatter("lantern", 1, here);
        connect(g, up, street, "stairs_down", "stairs_up", (bb, x, y) => here(x, y) && here(x, y + 1));
      }
      if (some.length) bs.unshift(up);
    }
    return bs;
  }

  /* ---------------- town and merchant village: roads and lots ---------------- */
  function algoRoads(g: Stream, setting: Setting, p: RoadsParams, o: GenOptions): Builders {
    const w = o.width || DEFAULT_SIZE, h = o.height || DEFAULT_SIZE, b = builder(g, setting.firstLevelName, 0, w, h), road = p.square ? "cobblestone" : "dirt", rw = p.roadWidth, builds: Building[] = [];
    b.fill(0, 0, w - 1, h - 1, "grass");
    const ry = g.int(Math.floor(h * 0.4), Math.floor(h * 0.55)), rx = g.int(Math.floor(w * 0.4), Math.floor(w * 0.55)), isRoad = (x: number, y: number) => b.terrain(x, y) === road || b.terrain(x, y) === "cobblestone";
    let jog = 0; for (let x = 0; x < w; x++) { if (x > 3 && x % 9 === 0) jog = clamp(jog + g.int(-1, 1), -1, 1); for (let k = 0; k < rw; k++) b.set(x, ry + jog + k, road); if (x % 9 === 0) for (let k = -1; k <= rw; k++) b.set(x, ry + jog + k, road); }
    for (let y = 0; y < h; y++) for (let k = 0; k < rw; k++) b.set(rx + k, y, road);
    const lane = g.int(4, rx - 6); for (let y = 0; y < ry; y++) b.set(lane, y, "dirt");
    if (p.square) { const s = 4; b.fill(rx - s, ry - s, rx + rw + s - 1, ry + rw + s - 1, "cobblestone"); }
    const clearFor = (r: Rect) => { for (let y = r.y0 - 1; y <= r.y1 + 1; y++) for (let x = r.x0 - 1; x <= r.x1 + 1; x++) if (!inBounds(b.L, x, y) || b.terrain(x, y) !== "grass" || !b.free(x, y)) return false; return true; };
    const kinds = g.shuffle(["tavern", "smithy", "shop", "shop", "temple", "house", "house", "house", "house", "house", "house", "house"]); let ki = 0;
    // lots: fit buildings wherever a rectangle of grass sits one step back from a road, door toward the road
    const want = Math.round(5 + p.density * 9);
    for (let tries = 0; tries < 500 && builds.length < want; tries++) {
      const bw = g.int(p.lotMin, p.lotMax), bh = g.int(4, 6), lx = g.int(1, w - bw - 1), ly = g.int(1, h - bh - 1), r = { x0: lx, y0: ly, x1: lx + bw - 1, y1: ly + bh - 1 };
      if (!clearFor(r)) continue;
      const fronts: [string, number, number, number, number][] = [];
      for (let x = r.x0 + 1; x <= r.x1 - 1; x++) { if (isRoad(x, r.y0 - 2)) fronts.push(["n", x, r.y0, x, r.y0 - 1]); if (isRoad(x, r.y1 + 2)) fronts.push(["s", x, r.y1, x, r.y1 + 1]); }
      for (let y = r.y0 + 1; y <= r.y1 - 1; y++) { if (isRoad(r.x0 - 2, y)) fronts.push(["w", r.x0, y, r.x0 - 1, y]); if (isRoad(r.x1 + 2, y)) fronts.push(["e", r.x1, y, r.x1 + 1, y]); }
      if (!fronts.length) continue;
      const [face, dx, dy, px, py] = g.pick(fronts);
      builds.push(building(g, b, r, face, kinds[ki++ % kinds.length], null, [dx, dy]));
      b.set(px, py, "dirt"); b.reserve(px, py);
    }
    const grass = (x: number, y: number) => b.terrain(x, y) === "grass", onRoad = (x: number, y: number) => isRoad(x, y);
    if (p.square) { // the market
      const sq = (x: number, y: number) => Math.abs(x - rx) <= 5 && Math.abs(y - ry) <= 5 && b.terrain(x, y) === "cobblestone" && !(x >= rx && x < rx + rw) && !(y >= ry - 1 && y < ry + rw + 1);
      for (let i = 0; i < 6; i++) { const c = g.shuffle(b.cells((x, y) => sq(x, y) && sq(x + 1, y + 1) && b.free(x, y, 2, 2)))[0]; if (c) b.put("market_stall", c[0], c[1], g.int(0, 3) * 90); }
      b.scatter("crate", 4, sq); b.scatter("barrel", 3, sq); b.scatter("bench", 2, sq); b.scatter("note_pin", 1, sq, { label: "Market day" }); b.scatter("monster_spawn", 1, sq, { label: "Pickpocket" });
    }
    b.put("player_start", 1, ry, 90) || b.scatter("player_start", 1, onRoad);
    b.scatter("tree", Math.round(w * h * 0.035), grass); b.scatter("rocks", 4, grass); b.scatter("lantern", 5, onRoad); b.scatter("campfire", 1, grass);
    const pond = g.shuffle(b.cells(grass))[0]; if (pond) for (let y = pond[1]; y < pond[1] + 3; y++) for (let x = pond[0]; x < pond[0] + 4; x++) if (b.free(x, y) && grass(x, y)) b.set(x, y, "water");
    b.scatter("note_pin", 1, onRoad, { label: g.pick(["Notice board", "Well", "Stocks"]) });
    return stackLevels(g, b, builds, clamp(o.levels || 1, 1, 3), w, h);
  }

  /* ---------------- city: districts and a street grid ---------------- */
  function algoCity(g: Stream, setting: Setting, p: CityParams, o: GenOptions): Builders {
    const w = o.width || DEFAULT_SIZE, h = o.height || DEFAULT_SIZE, b = builder(g, setting.firstLevelName, 0, w, h), builds: Building[] = [];
    b.fill(0, 0, w - 1, h - 1, "cobblestone");
    const cuts = (len: number) => { const out: [number, number][] = []; let at = g.int(1, 2); while (at < len - p.blockMin) { const size = g.int(p.blockMin, p.blockMax), st = out.length % 2 ? p.street : g.chance(0.4) ? p.avenue : p.street; if (at + size > len - 1) break; out.push([at, at + size - 1]); at += size + st; } return out; };
    const xs = cuts(w), ys = cuts(h), plaza = [g.int(0, xs.length - 1), g.int(0, ys.length - 1)], kinds = g.shuffle(["tavern", "shop", "shop", "temple", "smithy", "house", "house", "house", "shop", "house", "house", "tavern", "house", "house"]); let ki = 0;
    xs.forEach(([x0, x1], i) => ys.forEach(([y0, y1], j) => {
      if (i === plaza[0] && j === plaza[1]) { // the open square
        const cx = (x0 + x1) >> 1, cy = (y0 + y1) >> 1;
        b.fill(cx - 1, cy - 1, cx, cy, "water"); // force is true, so put returns the object.
        b.put("deep_water", cx - 1, cy - 1, 0, null, true)!.w = 2; b.L.objects[b.L.objects.length - 1].h = 2;
        const sq = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
        for (let k = 0; k < 3; k++) { const c = g.shuffle(b.cells((x, y) => sq(x, y) && sq(x + 1, y + 1) && b.free(x, y, 2, 2)))[0]; if (c) b.put("market_stall", c[0], c[1]); }
        b.scatter("bench", 3, sq); b.scatter("lantern", 2, sq); b.put("player_start", x0, cy, 90) || b.scatter("player_start", 1, sq);
        return;
      }
      // split the block into two to four buildings that share walls
      const wide = x1 - x0 >= y1 - y0, parts: Rect[] = [];
      const cutAt = wide ? g.int(x0 + 2, x1 - 3) : g.int(y0 + 2, y1 - 3);
      if (wide) parts.push({ x0, y0, x1: cutAt, y1 }, { x0: cutAt + 1, y0, x1, y1 }); else parts.push({ x0, y0, x1, y1: cutAt }, { x0, y0: cutAt + 1, x1, y1 });
      const fin: Rect[] = [];
      for (const q of parts) { const long = wide ? q.y1 - q.y0 : q.x1 - q.x0; if (long >= 6 && g.chance(0.6)) { const m = wide ? g.int(q.y0 + 2, q.y1 - 3) : g.int(q.x0 + 2, q.x1 - 3); if (wide) fin.push({ x0: q.x0, y0: q.y0, x1: q.x1, y1: m }, { x0: q.x0, y0: m + 1, x1: q.x1, y1: q.y1 }); else fin.push({ x0: q.x0, y0: q.y0, x1: m, y1: q.y1 }, { x0: m + 1, y0: q.y0, x1: q.x1, y1: q.y1 }); } else fin.push(q); }
      for (const q of fin) { // the door faces whichever block edge this building touches
        const faces: string[] = []; if (q.y0 === y0) faces.push("n"); if (q.y1 === y1) faces.push("s"); if (q.x0 === x0) faces.push("w"); if (q.x1 === x1) faces.push("e");
        const usable = faces.filter((f) => (f === "n" || f === "s" ? q.x1 - q.x0 >= 2 : q.y1 - q.y0 >= 2));
        if (!usable.length) { b.fill(q.x0, q.y0, q.x1, q.y1, "stone"); b.rectWalls(q.x0, q.y0, q.x1, q.y1); continue; }
        builds.push(building(g, b, q, g.pick(usable), kinds[ki++ % kinds.length], g.chance(0.5) ? "stone" : "wood_planks"));
      }
    }));
    const street = (x: number, y: number) => b.terrain(x, y) === "cobblestone" && !b.hasEdge(x, y, "n") && !b.hasEdge(x, y, "w");
    if (!b.L.objects.some((q) => q.typeId === "player_start")) b.scatter("player_start", 1, street);
    b.scatter("lantern", 8, street); b.scatter("barrel", 4, street); b.scatter("crate", 4, street); b.scatter("tree", 5, street);
    b.scatter("monster_spawn", 2, street, () => ({ label: g.pick(["City watch", "Cutpurse", "Stray dogs"]) })); b.scatter("note_pin", 2, street, () => ({ label: g.pick(["Sewer grate", "Guild sign", "Fountain coins"]) }));
    return stackLevels(g, b, builds, clamp(o.levels || 1, 1, 3), w, h);
  }

  /* ---------------- elven: noise clearings and winding paths ---------------- */
  function algoForest(g: Stream, setting: Setting, p: ForestParams, o: GenOptions): Builders {
    const w = o.width || DEFAULT_SIZE, h = o.height || DEFAULT_SIZE, b = builder(g, setting.firstLevelName, 0, w, h), sc = p.scale;
    const lat: number[][] = []; for (let j = 0; j <= Math.ceil(h / sc) + 1; j++) { const row: number[] = []; for (let i = 0; i <= Math.ceil(w / sc) + 1; i++) row.push(g.r()); lat.push(row); }
    const sm = (t: number) => t * t * (3 - 2 * t), noise = (x: number, y: number) => { const fx = x / sc, fy = y / sc, i = Math.floor(fx), j = Math.floor(fy), u = sm(fx - i), v = sm(fy - j); return (lat[j][i] * (1 - u) + lat[j][i + 1] * u) * (1 - v) + (lat[j + 1][i] * (1 - u) + lat[j + 1][i + 1] * u) * v; };
    b.fill(0, 0, w - 1, h - 1, "grass");
    let rxv = g.int(Math.floor(w * 0.55), Math.floor(w * 0.75)); const river: number[] = [];
    for (let y = 0; y < h; y++) { rxv = clamp(rxv + g.int(-1, 1), 3, w - 5); river.push(rxv); b.set(rxv, y, "water"); b.set(rxv + 1, y, "water"); if (g.chance(0.35)) b.set(rxv - 1, y, "mud"); }
    const glades: [number, number][] = []; for (let i = 0; i < 40 && glades.length < 4; i++) { const x = g.int(3, w - 4), y = g.int(3, h - 4); if (noise(x, y) < p.threshold && b.terrain(x, y) === "grass" && !glades.some((q) => Math.abs(q[0] - x) + Math.abs(q[1] - y) < 9)) glades.push([x, y]); }
    while (glades.length < 3) glades.push([g.int(3, w - 4), g.int(3, h - 4)]);
    const path = (A: number[], B: number[]) => { let [x, y] = A; for (let i = 0; i < 200 && (x !== B[0] || y !== B[1]); i++) { const wander = g.chance(0.3); if ((wander ? g.chance(0.5) : Math.abs(B[0] - x) > Math.abs(B[1] - y)) && x !== B[0]) x += wander && g.chance(0.3) ? g.int(-1, 1) : Math.sign(B[0] - x); else if (y !== B[1]) y += Math.sign(B[1] - y); else x += Math.sign(B[0] - x); x = clamp(x, 1, w - 2); y = clamp(y, 1, h - 2); b.set(x, y, b.terrain(x, y) === "water" ? "wood_planks" : "dirt"); } };
    for (let i = 0; i < Math.max(p.paths, glades.length - 1); i++) path(glades[i % glades.length], glades[(i + 1) % glades.length]);
    path(glades[0], [0, glades[0][1]]);
    // ruins: a broken stone room with gaps in its walls
    const ru = { x0: clamp(glades[1][0] - 3, 1, w - 8), y0: clamp(glades[1][1] - 2, 1, h - 7) } as Rect; ru.x1 = ru.x0 + 5; ru.y1 = ru.y0 + 4;
    for (let y = ru.y0; y <= ru.y1; y++) for (let x = ru.x0; x <= ru.x1; x++) if (b.terrain(x, y) !== "water") b.set(x, y, g.chance(0.2) ? "rubble" : "cobblestone");
    for (let x = ru.x0; x <= ru.x1; x++) { if (g.chance(0.6)) b.edge(x, ru.y0, "n", WALL); if (g.chance(0.6)) b.edge(x, ru.y1 + 1, "n", WALL); }
    for (let y = ru.y0; y <= ru.y1; y++) { if (g.chance(0.6)) b.edge(ru.x0, y, "w", WALL); if (g.chance(0.6)) b.edge(ru.x1 + 1, y, "w", g.chance(0.2) ? { type: "window" } : WALL); }
    b.put("altar", ru.x0 + 2, ru.y0 + 1); b.put("portal", ru.x0 + 1, ru.y1 - 1); b.put("treasure", ru.x1 - 1, ru.y0 + 1);
    // a platform in the trees
    const pf = { x0: clamp(glades[2][0] - 1, 1, w - 6), y0: clamp(glades[2][1] - 1, 1, h - 6) };
    for (let y = pf.y0; y < pf.y0 + 4; y++) for (let x = pf.x0; x < pf.x0 + 4; x++) if (b.terrain(x, y) !== "water") b.set(x, y, "wood_planks");
    b.put("ladder", pf.x0 + 1, pf.y0 + 1); b.put("lantern", pf.x0, pf.y0); b.put("bench", pf.x0 + 1, pf.y0 + 3);
    b.put("campfire", glades[0][0], glades[0][1]); b.put("player_start", glades[0][0] - 1, glades[0][1], 90) || b.scatter("player_start", 1, (x, y) => b.terrain(x, y) === "dirt");
    b.put("bench", glades[0][0] + 1, glades[0][1] + 1); b.put("lantern", glades[0][0], glades[0][1] - 2);
    const wild = (x: number, y: number) => b.terrain(x, y) === "grass";
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const n = noise(x, y); if (wild(x, y) && b.free(x, y) && !glades.some((q) => Math.abs(q[0] - x) < 3 && Math.abs(q[1] - y) < 3) && g.chance(n > p.threshold + 0.12 ? 0.5 : n > p.threshold ? 0.16 : 0.02)) b.put("tree", x, y, g.int(0, 3) * 90); }
    b.scatter("rocks", 8, wild); b.scatter("monster_spawn", 3, wild, () => ({ label: g.pick(["Dryad", "Wolves", "Giant spider", "Owlbear"]) })); b.scatter("note_pin", 2, wild, () => ({ label: g.pick(["Fairy ring", "Standing stone", "Old shrine"]) }));
    for (const y of [g.int(2, h - 3)]) b.put("deep_water", river[y], y, 0, null, true);
    const bs: Builder[] = [b];
    if ((o.levels || 1) >= 2) { // canopy walkways above the forest floor
      const up = builder(g, "Canopy", 15, w, h), spots: number[][] = [[pf.x0, pf.y0], [clamp(glades[0][0] + 3, 1, w - 6), clamp(glades[0][1] - 5, 1, h - 6)], [clamp(glades[1][0] - 5, 1, w - 6), clamp(glades[1][1] + 4, 1, h - 6)]];
      for (const [x0, y0] of spots) { up.fill(x0, y0, x0 + 3, y0 + 3, "wood_planks"); up.put("lantern", x0, y0); }
      for (let i = 0; i + 1 < spots.length; i++) { let [x, y] = [spots[i][0] + 1, spots[i][1] + 1]; const [tx, ty] = [spots[i + 1][0] + 1, spots[i + 1][1] + 1]; while (x !== tx) { x += Math.sign(tx - x); if (!up.floor(x, y)) up.set(x, y, "wood_planks"); } while (y !== ty) { y += Math.sign(ty - y); if (!up.floor(x, y)) up.set(x, y, "wood_planks"); } }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (up.floor(x, y)) for (const [s, nx, ny] of [["n", x, y - 1], ["s", x, y + 1], ["w", x - 1, y], ["e", x + 1, y]] as SideStep[]) if (!up.floor(nx, ny)) up.sideEdge(x, y, s, { type: "window" }); // rope rails you can see through
      const lad = b.L.objects.find((q) => q.typeId === "ladder"), top = lad && up.put("trapdoor", lad.x, lad.y);
      if (top) linkPair(up, top, b, lad!); else if (!lad) connect(g, up, b, "trapdoor", "ladder"); // no room for the ladder: this used to crash
      up.scatter("chest", 1); up.scatter("bench", 2); up.scatter("bed", 2);
      bs.unshift(up);
    }
    return bs;
  }

  /* ---------------- ship: a hull template per deck ---------------- */
  function algoShip(g: Stream, setting: Setting, p: ShipParams, o: GenOptions): Builders {
    const w = 30, h = 15, len = clamp(g.int(p.length - 3, p.length), 18, 27), beam = g.chance(0.5) ? p.beam : p.beam - 2, x0 = Math.floor((w - len) / 2), cy = 7, names = p.decks;
    const half = (i: number, inset: number) => { const full = (beam - 1) / 2 - inset, bow = len - 1 - i; return Math.max(0, i < 2 ? full - 1 : bow < 5 ? Math.round(full * (bow + 1) / 6) : full); };
    const hull = (b: Builder, inset: number, floor: string) => { const cells: [number, number][] = []; for (let i = inset; i < len - inset * 2; i++) { const hw = half(i, inset); for (let y = cy - hw; y <= cy + hw; y++) { b.set(x0 + i, y, floor); cells.push([x0 + i, y]); } } return cells; };
    const inHull = (b: Builder) => (x: number, y: number) => b.terrain(x, y) === "wood_planks";
    // main deck: open to the sky, a see-through rail all round, sea beyond
    const A = builder(g, names[0], 0, w, h); A.fill(0, 0, w - 1, h - 1, "water"); A.L.lighting.openSky = true;
    const deck = hull(A, 0, "wood_planks"), isDeck = inHull(A);
    for (const [x, y] of deck) for (const [s, nx, ny] of [["n", x, y - 1], ["s", x, y + 1], ["w", x - 1, y], ["e", x + 1, y]] as SideStep[]) if (!isDeck(nx, ny)) A.sideEdge(x, y, s, { type: "window" });
    const gx = x0 + Math.floor(len * 0.45), gyTop = cy - half(gx - x0, 0);
    A.edge(gx, gyTop, "n", null); A.put("gangplank", gx, gyTop - 3, 0, null, true);
    const cab = { x0: x0 + 1, x1: x0 + 4, y0: cy - half(2, 0) + 1, y1: cy + half(2, 0) - 1 }; // captain's cabin at the stern
    A.rectWalls(cab.x0, cab.y0, cab.x1, cab.y1); A.edge(cab.x1 + 1, cy, "w", DOOR("wood", "closed")); A.edge(cab.x0, cy, "w", { type: "window" });
    A.put("bed", cab.x0, cab.y0); A.put("table", cab.x0 + 1, cab.y1); A.put("chest", cab.x1, cab.y0, 0, { locked: true, label: "Captain's chest" }); A.put("lantern", cab.x1, cab.y1);
    A.put("wheel", cab.x1 + 2, cy); A.reserve(cab.x1 + 1, cy);
    const masts = [x0 + Math.floor(len * 0.36), x0 + Math.floor(len * 0.62)]; for (const mx of masts) { A.put("mast", mx, cy); A.put("rigging", mx - 1, cy + 1); }
    for (let i = 7; i < len - 6; i += 3) { const x = x0 + i, hw = half(i, 0); if (x === gx) continue; A.put("cannon", x, cy - hw, 0); A.put("cannon", x, cy + hw - 1, 180); }
    A.put("player_start", gx, gyTop, 180, null, true);
    A.scatter("barrel", 3, isDeck); A.scatter("crate", 2, isDeck); A.scatter("lantern", 2, isDeck);
    // below deck: crew quarters, galley, gun ports
    const B = builder(g, names[1], -10, w, h), low = hull(B, 0, "wood_planks"), isLow = inHull(B); B.wallOffEmpty();
    const bulk = x0 + Math.floor(len * 0.3); for (const [x, y] of low) if (x === bulk) B.edge(x, y, "w", y === cy ? DOOR("wood", "closed") : WALL);
    const bulk2 = x0 + Math.floor(len * 0.68); for (const [x, y] of low) if (x === bulk2) B.edge(x, y, "w", y === cy ? DOOR("wood", "open") : WALL);
    B.reserve(bulk, cy); B.reserve(bulk - 1, cy); B.reserve(bulk2, cy); B.reserve(bulk2 - 1, cy);
    const aft = (x: number, y: number) => isLow(x, y) && x < bulk, midS = (x: number, y: number) => isLow(x, y) && x >= bulk && x < bulk2, fore = (x: number, y: number) => isLow(x, y) && x >= bulk2;
    B.scatter("bed", 4, aft); B.scatter("chest", 2, aft); B.scatter("table", 2, midS); B.scatter("bench", 3, midS); B.scatter("barrel", 2, midS); B.scatter("lantern", 2, midS);
    for (let i = Math.floor(len * 0.36); i < Math.floor(len * 0.64); i += 3) { const x = x0 + i, hw = half(i, 0); if (B.put("cannon", x, cy - hw, 0)) B.edge(x, cy - hw, "n", { type: "window" }); if (B.put("cannon", x, cy + hw - 1, 180)) B.edge(x, cy + hw + 1, "n", { type: "window" }); }
    B.scatter("counter", 1, fore); B.scatter("barrel", 3, fore); B.scatter("crate", 2, fore); B.scatter("monster_spawn", 1, midS, { label: g.pick(["Crew", "Stowaway", "Bosun"]) });
    // hold: cargo, bilge water, the brig
    const C = builder(g, names[2], -20, w, h), bot = hull(C, 1, "wood_planks"), isHold = inHull(C); C.wallOffEmpty();
    for (const [x, y] of bot) if (g.chance(0.08)) C.set(x, y, "water");
    const brig = { x0: x0 + len - 9, x1: x0 + len - 7, y0: cy - 1, y1: cy + 1 }; C.rectWalls(brig.x0, brig.y0, brig.x1, brig.y1); C.edge(brig.x0, cy, "w", DOOR("portcullis", "closed")); C.reserve(brig.x0 - 1, cy);
    C.put("monster_spawn", brig.x0 + 1, cy, 0, { label: "Prisoner" });
    const cargo = (x: number, y: number) => C.terrain(x, y) === "wood_planks" && !(x >= brig.x0 - 1 && x <= brig.x1 && y >= brig.y0 && y <= brig.y1);
    // decks are joined by stairs aft, a hatch amidships and a trapdoor forward
    const midShip = (b: Builder, x: number, y: number) => Math.abs(x - (x0 + len / 2)) < 4 && Math.abs(y - cy) <= 1, aftShip = (b: Builder, x: number, y: number) => x > cab.x1 + 2 && x < x0 + len * 0.36 && Math.abs(y - cy) <= 2, foreShip = (b: Builder, x: number, y: number) => x > x0 + len * 0.66 && x < x0 + len - 5 && Math.abs(y - cy) <= 1;
    connect(g, A, B, "stairs_down", "stairs_up", aftShip); connect(g, A, B, "hatch", "ladder", midShip);
    connect(g, B, C, "stairs_down", "stairs_up", foreShip) || connect(g, B, C, "stairs_down", "stairs_up"); connect(g, B, C, "trapdoor", "ladder", midShip) || connect(g, B, C, "trapdoor", "ladder");
    C.scatter("crate", g.int(7, 10), cargo); C.scatter("barrel", g.int(6, 9), cargo); C.scatter("chest", 2, cargo, { locked: true }); C.scatter("lantern", 2, cargo); C.scatter("treasure", 1, cargo); C.scatter("note_pin", 1, cargo, { label: g.pick(["Rats", "Leak", "Contraband"]) });
    void isHold;
    return [A, B, C];
  }

  /* ---------------- repairs for maps too small for their generator ----------------
     They run after every random draw, and each acts only when the finished map breaks a rule, so a map that keeps the rules is unchanged. */
  /** The cell nearest (x0, y0) that passes ok, in a fixed order, or null. */
  function near(b: Builder, x0: number, y0: number, ok: Pred): [number, number] | null {
    for (let d = 0; d < b.w + b.h; d++) for (let y = y0 - d; y <= y0 + d; y++) for (let x = x0 - d; x <= x0 + d; x++) if (Math.max(Math.abs(x - x0), Math.abs(y - y0)) === d && inBounds(b.L, x, y) && ok(x, y)) return [x, y];
    return null;
  }
  /** A 4 by 4 house on the clearest wall-free patch of a street level, for levels to stack on. */
  function house(g: Stream, b: Builder): Building | null {
    const s = b.L.objects.find((q) => q.typeId === "player_start"); let best: { cost: number; x0: number; y0: number } | null = null;
    for (let y0 = 0; y0 + 4 <= b.h; y0++) for (let x0 = 0; x0 + 4 <= b.w; x0++) {
      let cost = s && s.x >= x0 && s.x < x0 + 4 && s.y >= y0 && s.y < y0 + 4 ? 50 : 0;
      for (let y = y0; y <= y0 + 4; y++) for (let x = x0; x <= x0 + 4; x++) {
        if ((x < x0 + 4 && b.hasEdge(x, y, "n")) || (y < y0 + 4 && b.hasEdge(x, y, "w")) || (x < x0 + 4 && y < y0 + 4 && !b.floor(x, y))) cost = 1e9;
        else if (x < x0 + 4 && y < y0 + 4 && b.reserved(x, y)) cost++;
      }
      if (cost < 1e9 && (!best || cost < best.cost)) best = { cost, x0, y0 };
    }
    if (!best) return null;
    const { x0, y0 } = best, r = { x0, y0, x1: x0 + 3, y1: y0 + 3 }, dx = x0 + 1.5 - (b.w - 1) / 2, dy = y0 + 1.5 - (b.h - 1) / 2;
    b.L.objects = b.L.objects.filter((q) => {
      const [ew, eh] = effSize(q);
      if (q === s || q.x > r.x1 || q.x + ew <= x0 || q.y > r.y1 || q.y + eh <= y0) return true;
      for (let y = q.y; y < q.y + eh; y++) for (let x = q.x; x < q.x + ew; x++) b.release(x, y);
      return false;
    });
    return building(g, b, r, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "w" : "e") : dy > 0 ? "n" : "s", "bare");
  }
  /** Returns true when it built the house, or had to find a place for the player start. Both look at where the objects stand, so the same
      seed can then get another floor plan at another density or hazard level. Every such pair of options gives the same answer here. */
  function repair(g: Stream, p: { floors?: string[] }, o: GenOptions, bs: Builders): boolean {
    // a settlement with no building to stack its cellar or upper floor on gets one house for them
    // st is undefined for a map that is not a settlement; n is 0 then, and the code below reads st only when n is 2 or more.
    const st = bs.stack!, n = st ? clamp(o.levels || 1, 1, 3) : 0, low = n >= 2 && !bs.some((b) => b.L.elevation < 0), high = n >= 3 && !bs.some((b) => b.L.elevation > 0), q = (low || high) && house(g, st.street);
    if (q) { // the stairs go in first, then the furniture
      const more = stackLevels(g, st.street, [q], high ? 3 : 2, st.w, st.h, !low), s = st.street, tie = (a: Builder, c: Builder) => a.L.objects.some((t) => t.props.linkedLevelId === c.L.id) || connect(g, a, c, "trapdoor", "ladder", (bb, x, y) => q.here(x, y));
      if (low) { bs.push(more[more.length - 1]); tie(s, bs[bs.length - 1]); }
      if (high) { bs.unshift(more[0]); tie(bs[0], s); }
      s.scatter("bed", 1, q.here); s.scatter("table", 1, q.here); s.scatter("chair", 2, q.here); s.scatter("chest", 1, q.here);
    }
    // no player start: the free cell nearest the middle of the ground level, dry if there is one; a level with no room for it gets a chamber carved
    const noStart = !bs.some((b) => b.L.objects.some((q) => q.typeId === "player_start"));
    if (noStart) {
      const b = bs.find((q) => q.L.elevation === 0) || bs[0], cx = b.w >> 1, cy = b.h >> 1, rx = (b.w - 2) / 2, ry = (b.h - 2) / 2;
      let c = near(b, cx, cy, (x, y) => b.free(x, y) && !TERRAIN_BY_ID[b.terrain(x, y)].difficult) || near(b, cx, cy, b.free), dug = !c;
      if (dug) for (let y = 1; y < b.h - 1; y++) for (let x = 1; x < b.w - 1; x++) if (!b.floor(x, y) && Math.hypot((x - (b.w - 1) / 2) / rx, (y - (b.h - 1) / 2) / ry) <= 1) b.set(x, y, (p.floors || ["stone"])[0]);
      c = c || near(b, cx, cy, b.free);
      if (c) { b.put("player_start", c[0], c[1]); const below = bs[bs.indexOf(b) + 1]; if (dug && below) connect(g, b, below, "stairs_down", "stairs_up") || connect(g, b, below, "ladder", "ladder"); }
    }
    // an object left off the floor moves to the nearest free cell, or goes
    for (const b of bs) if (b.L.objects.some((q) => q.typeId !== "gangplank" && !b.floor(q.x, q.y))) b.L.objects = b.L.objects.filter((q) => {
      if (q.typeId === "gangplank" || b.floor(q.x, q.y)) return true;
      const [ew, eh] = effSize(q), c = near(b, q.x, q.y, (x, y) => b.free(x, y, ew, eh));
      if (c) { q.x = c[0]; q.y = c[1]; for (let y = q.y; y < q.y + eh; y++) for (let x = q.x; x < q.x + ew; x++) b.reserve(x, y); }
      return !!c;
    });
    return !!q || noStart;
  }

  const ALGOS: Record<string, Algo> = { bsp_rooms: algoBsp, cellular_caves: algoCaves, roads_and_lots: algoRoads, districts_grid: algoCity, noise_clearings: algoForest, hull_template: algoShip, wilds: algoWilds, tower: algoTower, arena: algoArena };
  /** A setting with generator.params.clearLandings: a furnished room can leave a landing in a pocket between a table and the hearth.
   *  Keep every reachable landing as dressed. Only clear blocking objects, of any kind, from a route that was cut off, and never
   *  an object named in keep: the route goes around it.
   *  Returns true when it looked for secret doors to reveal. Which ones it opens depends on the furniture in the way, so those doors, and
   *  the barred doors that go with them, can then differ between densities. */
  function clearLandings(b: Builder, { keep = [], revealSecrets, unlockLandingCells }: ClearLandings): boolean {
    const objects = b.L.objects, anchors = objects.filter(o => o.typeId === "player_start" || CATALOG_BY_ID[o.typeId].connector);
    if (unlockLandingCells) for (const { room, bar } of b.lockedCells || []) {
      const inside = anchors.some(o => (o.typeId === "player_start" || o.props.linkedObjectId) &&
        o.x >= room.x0 && o.x <= room.x1 && o.y >= room.y0 && o.y <= room.y1);
      if (inside) b.edge(bar.x, bar.y, bar.side, DOOR("barred", "closed"));
    }
    if (anchors.length < 2) return false;
    const index = (x: number, y: number) => y * b.w + x, solid = new Map<number, MapObject>();
    for (const o of objects) if (CATALOG_BY_ID[o.typeId].blocksMovement) {
      const [w, h] = effSize(o);
      for (let y = o.y; y < o.y + h; y++) for (let x = o.x; x < o.x + w; x++) solid.set(index(x, y), o);
    }
    const start = index(anchors[0].x, anchors[0].y);
    function paths(allowFurniture: boolean, allowSecrets?: boolean) {
      const parent = new Map([[start, start]]), queue = [start];
      for (let i = 0; i < queue.length; i++) {
        const at = queue[i], x = at % b.w, y = Math.floor(at / b.w);
        for (const [dx, dy] of [[1,0], [-1,0], [0,1], [0,-1]]) {
          const nx = x + dx, ny = y + dy, next = index(nx, ny);
          if (parent.has(next) || !b.floor(nx, ny) || (solid.has(next) && (!allowFurniture || keep.includes(solid.get(next)!.typeId)))) continue;
          const edge = getEdge(b.L, Math.max(x,nx), Math.max(y,ny), dx ? "w" : "n");
          if (edge && edge.type !== "door" && !(allowSecrets && edge.type === "secret")) continue;
          parent.set(next, at); queue.push(next);
        }
      }
      return parent;
    }
    const open = paths(false), cutOff = anchors.map(o => index(o.x,o.y)).filter(i => !open.has(i));
    if (!cutOff.length) return false;
    const ordinary = paths(true), remove = new Set<MapObject>();
    // Reveal a passage only when even an unfurnished level has no ordinary route to this landing.
    const hidden = revealSecrets && cutOff.some(i => !ordinary.has(i)) ? paths(true, true) : null;
    for (let i of cutOff) {
      const through = ordinary.has(i) || !hidden ? ordinary : hidden;
      while (through.has(i) && !open.has(i)) {
        if (solid.has(i)) remove.add(solid.get(i)!);
        const previous = through.get(i)!;
        if (through === hidden) {
          const x = Math.max(i % b.w, previous % b.w), y = Math.floor(Math.max(i, previous) / b.w);
          const side = i % b.w === previous % b.w ? "n" : "w";
          if (getEdge(b.L, x, y, side)?.type === "secret") {
            b.edge(x, y, side, DOOR("iron", "closed"));
            for (const bar of b.cellBars?.get(edgeKey(x, y, side)) || []) b.edge(bar.x, bar.y, bar.side, DOOR("barred", "closed"));
          }
        }
        i = previous;
      }
    }
    b.L.objects = objects.filter(o => !remove.has(o));
    return !!hidden;
  }
  /* ---------------- stranded floors (issue #174) ----------------
     A party should be able to walk from the start to every level. This runs after every random draw and after clearLandings, and draws
     no random number. It changes only a broken map, one with a level the walk below never reaches, so every other map stays
     byte-identical. Doors and secret doors both count as ways through. On a broken map it takes one step at a time:
       1. open a route: remove the ordinary furniture on the cheapest way to a connector that is already there;
       2. or else add a linked pair of stairs, or a ladder pair. A floor of solid rock first gets a 3 by 3 chamber;
       3. or else dig one more square, when every density would dig it too: on a level whose floor plan has no dry square to spare, or
          beside a player start that is walled into a place with none. Only when that digs nothing, a square with a connector on it
          counts as taken too, so a level whose one dry square went to a ladder gets another.
     Last, on a floor it has just reached where the party can stand on only a square or two, it clears a way to more room.
     It never removes what isKept names, never opens a wall and never puts a connector on water or on another object. */
  /** What a game master would miss: hazards, markers, creatures, connectors, anything of four squares or more, anything given a label,
      a lock or a trap, whatever a setting's clearLandings keeps, and the loot, set pieces and ways across a gap named here.
      Everything else is furniture and dressing. */
  const KEPT_CATEGORIES = ["hazard", "marker", "creature"];
  const KEPT_PIECES = [
    "chest", "treasure_pile", "coin_scatter", "contraband",
    "throne", "briar_throne", "altar", "shrine", "sarcophagus", "statue", "fallen_column", "lever", "signal_bell", "telescope",
    "giant_clam", "obelisk", "totem", "well", "rowboat", "giant_hearth", "living_arch", "dragon_eggs", "figurehead", "mast", "wheel",
    "gangplank", "bridge", "rope_bridge",
  ];
  function isKept(o: MapObject): boolean {
    const e = CATALOG_BY_ID[o.typeId], [w, h] = effSize(o);
    return !!e.connector || KEPT_CATEGORIES.includes(e.category) || KEPT_PIECES.includes(o.typeId) || w * h >= 4 || !!(o.props.label || o.props.trapDC || o.props.locked)
      || SETTINGS.some((s) => (s.generator?.params?.clearLandings as ClearLandings | undefined)?.keep?.includes(o.typeId));
  }
  /** The squares of a level that an object stands on, as indexes into the level's grid. */
  function squaresOf(b: Builder, o: Pick<MapObject, "x" | "y" | "w" | "h" | "rotation">): number[] {
    const [w, h] = effSize(o), out: number[] = [];
    for (let y = o.y; y < o.y + h; y++) for (let x = o.x; x < o.x + w; x++) if (inBounds(b.L, x, y)) out.push(y * b.w + x);
    return out;
  }
  /** The objects on each square of a level. */
  function standing(b: Builder): MapObject[][] {
    const on: MapObject[][] = Array.from({ length: b.w * b.h }, () => []);
    for (const o of b.L.objects) for (const c of squaresOf(b, o)) on[c].push(o);
    return on;
  }
  const blocks = (o: MapObject) => CATALOG_BY_ID[o.typeId].blocksMovement;
  /** The squares that stay shut after all the furniture is cleared away. */
  const keptShut = (b: Builder) => Uint8Array.from(standing(b), (on) => (on.some((o) => blocks(o) && isKept(o)) ? 1 : 0));
  /** The squares next to c with no wall and no drop in between. */
  function beside(nav: Nav, c: number): number[] {
    const x = c % nav.w, y = (c - x) / nav.w, out: number[] = [];
    if (!nav.bn[c] && y > 0) out.push(c - nav.w);
    if (!nav.bn[c + nav.w] && y + 1 < nav.h) out.push(c + nav.w);
    if (!nav.bw[y * (nav.w + 1) + x] && x > 0) out.push(c - 1);
    if (!nav.bw[y * (nav.w + 1) + x + 1] && x + 1 < nav.w) out.push(c + 1);
    return out;
  }
  /** 1 for every square walkable from the starts. */
  function flood(nav: Nav, starts: number[], shut: Uint8Array): Uint8Array {
    const seen = new Uint8Array(nav.w * nav.h), queue = starts.slice();
    for (let k = 0; k < queue.length; k++) {
      const c = queue[k];
      if (seen[c] || !nav.floor[c] || shut[c]) continue;
      seen[c] = 1;
      queue.push(...beside(nav, c));
    }
    return seen;
  }
  /** The walk from the player start through every door and linked connector: the levels it reaches, and where it goes on each. */
  function walkLevels(bs: Builders) {
    const navs = bs.map((b) => buildNav({ ...b.L, edges: b.L.edges.filter((e) => e.type !== "door" && e.type !== "secret") }));
    const region: Uint8Array[] = bs.map((b) => new Uint8Array(b.w * b.h)), arrivals: number[][] = bs.map(() => []), reached = new Set<number>();
    const at = new Map<string, { i: number; o: MapObject }>(), work: number[] = [], used = new Set<string>();
    bs.forEach((b, i) => { for (const o of b.L.objects) at.set(o.id, { i, o }); });
    const arrive = (i: number, o: MapObject) => { arrivals[i].push(...squaresOf(bs[i], o)); reached.add(i); work.push(i); };
    bs.forEach((b, i) => { for (const o of b.L.objects) if (o.typeId === "player_start" && !reached.size) arrive(i, o); });
    while (work.length) {
      const i = work.pop()!;
      region[i] = flood(navs[i], arrivals[i], navs[i].solid);
      for (const o of bs[i].L.objects) {
        const to = at.get(o.props.linkedObjectId || "");
        if (to && !used.has(to.o.id) && squaresOf(bs[i], o).some((c) => region[i][c])) { used.add(to.o.id); arrive(to.i, to.o); }
      }
    }
    return { navs, region, arrivals, reached, at };
  }
  type Walk = ReturnType<typeof walkLevels>;
  /** The way from the squares in from to one in to that crosses the fewest furnished squares, never a shut one. */
  function cheapestRoute(nav: Nav, shut: Uint8Array, from: number[], to: number[]): { cost: number; steps: number[] } | null {
    const dist = new Float64Array(nav.w * nav.h).fill(Infinity), prev = new Int32Array(nav.w * nav.h).fill(-1), goal = new Set(to), buckets: number[][] = [[], []];
    for (const c of from) if (nav.floor[c] && !shut[c]) { dist[c] = nav.solid[c]; buckets[nav.solid[c]].push(c); }
    for (let d = 0; d < buckets.length; d++) for (let k = 0; k < buckets[d].length; k++) {
      const c = buckets[d][k];
      if (dist[c] !== d) continue;
      if (goal.has(c)) { const steps: number[] = []; for (let s = c; s >= 0; s = prev[s]) steps.push(s); return { cost: d, steps }; }
      for (const m of beside(nav, c)) {
        const next = d + nav.solid[m];
        if (nav.floor[m] && !shut[m] && next < dist[m]) { dist[m] = next; prev[m] = c; (buckets[next] ||= []).push(m); }
      }
    }
    return null;
  }
  /** Remove the furniture between the walk and a connector that leads on to a level it has not reached. */
  function openRoute(bs: Builders, walk: Walk): boolean {
    let best: { cost: number; steps: number[]; i: number } | null = null;
    for (let u = 0; u < bs.length; u++) {
      if (walk.reached.has(u)) continue;
      for (const o of bs[u].L.objects) {
        const near = walk.at.get(o.props.linkedObjectId || "");
        if (!near || !walk.reached.has(near.i)) continue;
        const walked = walk.region[near.i], from = walk.arrivals[near.i].concat(Array.from(walked.keys()).filter((c) => walked[c]));
        const found = cheapestRoute(walk.navs[near.i], keptShut(bs[near.i]), from, squaresOf(bs[near.i], near.o));
        if (found && (!best || found.cost < best.cost)) best = { ...found, i: near.i };
      }
    }
    if (!best) return false;
    const b = bs[best.i], on = standing(b), remove = new Set(best.steps.flatMap((c) => on[c].filter(blocks)));
    b.L.objects = b.L.objects.filter((o) => !remove.has(o));
    return remove.size > 0;
  }
  /** How many squares of a flood are walkable. */
  const sizeOf = (piece: Uint8Array) => piece.reduce((n, v) => n + v, 0);
  /** The separate walkable pieces of a level. */
  function pieces(nav: Nav, shut: Uint8Array): Uint8Array[] {
    const done = new Uint8Array(nav.w * nav.h), out: Uint8Array[] = [];
    for (let c = 0; c < done.length; c++) {
      if (done[c] || !nav.floor[c] || shut[c]) continue;
      const piece = flood(nav, [c], shut);
      piece.forEach((v, i) => { if (v) done[i] = 1; });
      out.push(piece);
    }
    return out;
  }
  /** The squares walkable from the starts or, when that is none, the largest walkable piece of the level. */
  function pocket(nav: Nav, starts: number[], shut: Uint8Array): Uint8Array {
    const near = flood(nav, starts, shut);
    return near.includes(1) ? near : pieces(nav, shut).reduce((best, p) => (sizeOf(p) > sizeOf(best) ? p : best), near);
  }
  /** On a level where the party can stand on only a square or two, remove the ordinary furniture on the cheapest way to a piece of
      six squares or more, or to the largest piece there is. With no other piece, it takes one more square from the furniture. */
  function openLanding(b: Builder, nav: Nav, region: Uint8Array, arrivals: number[]): boolean {
    if (sizeOf(region) > 2) return false;
    const shut = keptShut(b), roam = flood(nav, arrivals, shut), others = pieces(nav, nav.solid).filter((p) => p.some((v, c) => !!v && !!roam[c] && !region[c]));
    const enough = Math.min(6, Math.max(0, ...others.map(sizeOf))), room = others.filter((p) => sizeOf(p) >= enough);
    const goal = Array.from(roam.keys()).filter((c) => roam[c] && !region[c] && (!room.length || room.some((p) => p[c])));
    const found = cheapestRoute(nav, shut, arrivals, goal), on = standing(b), remove = new Set(found?.steps.flatMap((c) => on[c].filter(blocks)));
    b.L.objects = b.L.objects.filter((o) => !remove.has(o));
    return remove.size > 0;
  }
  const isWet = (b: Builder, c: number) => !!WET[b.terrain(c % b.w, Math.floor(c / b.w))];
  interface Spot { x: number; y: number; over: MapObject[] }
  /** Where a connector of this type fits inside mask: dry ground, no edge across it and nothing kept under it. over is what it would remove. */
  function linkSpots(b: Builder, mask: Uint8Array, typeId: string): Spot[] {
    const [w, h] = CATALOG_BY_ID[typeId].footprint, on = standing(b), out: Spot[] = [];
    for (let y = 0; y + h <= b.h; y++) for (let x = 0; x + w <= b.w; x++) {
      const squares = squaresOf(b, { x, y, w, h, rotation: 0 });
      if (!squares.every((c) => mask[c] && !isWet(b, c)) || (h > 1 && b.hasEdge(x, y + 1, "n"))) continue;
      const over = [...new Set(squares.flatMap((c) => on[c]))];
      if (!over.some(isKept)) out.push({ x, y, over });
    }
    return out;
  }
  /** The spots that remove the least, and how much that is. */
  function cheapest(spots: Spot[]): { cost: number; spots: Spot[] } {
    const cost = Math.min(...spots.map((s) => s.over.length));
    return { cost, spots: spots.filter((s) => s.over.length === cost) };
  }
  /** Join level A, which the walk reaches, to level B with a new pair, inside the two masks. It takes the pair that removes the
      least, stairs before a ladder, with its two ends as close together as they can be. */
  function placeLink(A: Builder, maskA: Uint8Array, B: Builder, maskB: Uint8Array): boolean {
    const down = A.L.elevation > B.L.elevation;
    let best: { cost: number; tA: string; tB: string; a: Spot[]; b: Spot[] } | null = null;
    for (const [top, bottom] of [["stairs_down", "stairs_up"], ["ladder", "ladder"]]) {
      const tA = down ? top : bottom, tB = down ? bottom : top, a = cheapest(linkSpots(A, maskA, tA)), b = cheapest(linkSpots(B, maskB, tB));
      if (a.spots.length && b.spots.length && (!best || a.cost + b.cost < best.cost)) best = { cost: a.cost + b.cost, tA, tB, a: a.spots, b: b.spots };
    }
    if (!best) return false;
    let p = best.a[0], q = best.b[0], gap = Infinity;
    for (const s of best.a) {
      for (const t of best.b) { const d = Math.abs(s.x - t.x) + Math.abs(s.y - t.y); if (d < gap) { gap = d; p = s; q = t; } }
      if (!gap) break;
    }
    const lay = (b: Builder, typeId: string, s: Spot) => { b.L.objects = b.L.objects.filter((o) => !s.over.includes(o)); return b.put(typeId, s.x, s.y, 0, null, true)!; };
    linkPair(A, lay(A, best.tA, p), B, lay(B, best.tB, q));
    return true;
  }
  /** The two kinds of dig. "more" is tried only when no level can have a "first" one. */
  type Dig = "first" | "more";
  type MayDig = (kind: Dig) => boolean;
  /** Give a level with no dry square to spare one more, beside its largest piece of floor and with no wall between. A level that has one,
      but not where the player start can walk to, gets it beside the start's own piece. Whether and where comes from the floor plan and
      the player start alone, never from the furniture. A "more" dig counts the squares under connectors as taken too, so there the
      connectors have a say. mayDig has the last word. */
  function digSquare(b: Builder, nav: Nav, floorOf: string, kind: Dig, mayDig: MayDig): boolean {
    const start = b.L.objects.find((o) => o.typeId === "player_start"), under = start ? squaresOf(b, start) : [], open = new Uint8Array(nav.floor.length);
    const taken = kind === "more" ? under.concat(b.L.objects.filter((o) => CATALOG_BY_ID[o.typeId].connector).flatMap((o) => squaresOf(b, o))) : under;
    const spare = (squares: Uint8Array) => squares.some((v, c) => !!v && !isWet(b, c) && !taken.includes(c));
    const piece = spare(nav.floor) ? flood(nav, under, open) : pocket(nav, [], open);
    if (spare(piece)) return false;
    for (let c = 0; c < piece.length; c++) {
      if (!piece[c]) continue;
      const x = c % b.w, y = (c - x) / b.w;
      for (const [nx, ny, ex, ey, side] of [[x + 1, y, x + 1, y, "w"], [x - 1, y, x, y, "w"], [x, y + 1, x, y + 1, "n"], [x, y - 1, x, y, "n"]] as [number, number, number, number, EdgeSide][]) {
        if (!inBounds(b.L, nx, ny) || b.floor(nx, ny) || b.hasEdge(ex, ey, side)) continue;
        if (!mayDig(kind)) return false;
        b.set(nx, ny, isWet(b, c) ? floorOf : b.terrain(x, y));
        return true;
      }
    }
    return false;
  }
  /** One change that brings a level the walk has not reached closer, trying the nearest such level first. */
  function addLink(bs: Builders, walk: Walk, floorOf: string, mayDig: MayDig): boolean {
    const pairs: [number, number][] = [];
    for (let u = 0; u < bs.length; u++) if (!walk.reached.has(u)) for (const r of walk.reached) pairs.push([u, r]);
    pairs.sort(([u, r], [v, s]) => Math.abs(u - r) - Math.abs(v - s) || u - v || r - s);
    // the two ends of a new link: A the walk reaches, B it does not. now: the squares each end has as the map stands.
    // cleared: those A would have with the furniture gone, and any square of B
    const ends = ([u, r]: [number, number]) => {
      const A = bs[r], B = bs[u], linked = B.L.objects.filter((o) => o.props.linkedObjectId).flatMap((o) => squaresOf(B, o));
      return { A, B, navB: walk.navs[u], now: [walk.region[r], pocket(walk.navs[u], linked, walk.navs[u].solid)],
        cleared: [flood(walk.navs[r], walk.arrivals[r], keptShut(A)), pocket(walk.navs[u], linked, keptShut(B))] };
    };
    for (const pair of pairs) {
      const { A, B, navB, now, cleared } = ends(pair);
      if (!B.L.cells.some((row) => row.some(Boolean))) { // solid rock: carve a chamber, and link it on the next pass
        const cx = clamp(B.w >> 1, 1, B.w - 2), cy = clamp(B.h >> 1, 1, B.h - 2);
        B.fill(cx - 1, cy - 1, cx + 1, cy + 1, floorOf);
        return true;
      }
      // A link with a cleared near end goes in first and a later pass clears the way to it. The far end keeps to where the party can walk
      // on B as it stands, if it can. Any square of B is taken before one is dug.
      if (placeLink(A, now[0], B, now[1]) || placeLink(A, cleared[0], B, now[1]) || placeLink(A, cleared[0], B, cleared[1]) || placeLink(A, cleared[0], B, navB.floor)) return true;
    }
    return (["first", "more"] as Dig[]).some((kind) => pairs.some(([u, r]) => digSquare(bs[r], walk.navs[r], floorOf, kind, mayDig) || digSquare(bs[u], walk.navs[u], floorOf, kind, mayDig)));
  }
  /** Returns true when it changed the map. */
  function linkStranded(bs: Builders, floorOf: string, mayDig: MayDig): boolean {
    let changed = false, walk = walkLevels(bs);
    const before = walk.reached;
    for (let pass = 0; pass < 40; pass++) { // each pass makes one change, and a map is broken in only a few ways
      if (!walk.reached.size || walk.reached.size === bs.length || !(openRoute(bs, walk) || addLink(bs, walk, floorOf, mayDig))) break;
      changed = true;
      walk = walkLevels(bs);
    }
    // only the floors this repair reached: a floor the party could already walk to stays as it was made
    bs.forEach((b, i) => { while (walk.reached.has(i) && !before.has(i) && openLanding(b, walk.navs[i], walk.region[i], walk.arrivals[i])) walk = walkLevels(bs); });
    return changed;
  }
  /** A seed should have one floor plan at every density and hazard level, but furniture decides which of the nine maps are broken.
      True when all nine, each digging as it needs to, end with the same floors: only then does any of them dig. most is the
      furthest kind of dig they may try. */
  function digsAgree(settingId: string, seed: string, opts: GenOptions, most: Dig): boolean {
    const plans = new Set<string>();
    for (const density of LINK_DENSITIES as Density[]) for (const hazards of LINK_HAZARDS as HazardLevel[])
      plans.add(JSON.stringify(build(settingId, seed, { ...opts, density, hazards }, most)!.bs.map((b) => b.L.cells)));
    return plans.size === 1;
  }
  /** Whether a setting names a generator this file has. The New map dialog asks before it generates. */
  const hasGenerator = (settingId: string): boolean => { const g = getSetting(settingId).generator; return !!(g && ALGOS[g.algo]); };
  type PlanVaries = "" | "doors" | "floors";
  /** What seeds the stream of a map. Every id the generator makes carries the hash of it. */
  const streamKey = (settingId: string, seed: string, levels: number) => settingId + "|" + seed + "|" + levels;
  /** Moves the furniture that closes off a room, or leaves it out (open-rooms.ts). True when it changed the map. */
  const openUp = (bs: Builders): boolean => openShutRooms(bs.map((b) => b.L), isKept);
  /** Build levels for a setting from a seed. Returns { seed, levels } with deterministic ids, or null. repaired is true when
      linkStranded changed the map, which decodeLink asks about. planVaries says what in the floor plan another density or hazard level may
      change, which recoverLink asks about: nothing (""), only the doors clearLandings reveals, or anything. All nine pairs give the same
      answer. digFreely is for digsAgree: it digs up to that kind and asks nobody. */
  function build(settingId: string, seed: string | number, opts?: GenOptions, digFreely?: Dig) {
    const setting = getSetting(settingId), algo = ALGOS[setting.generator && setting.generator.algo];
    if (!algo) return null;
    seed = String(seed == null || seed === "" ? "gridwalk" : seed);
    const g = stream(streamKey(setting.settingId, seed, (opts && opts.levels) || 1));
    const bs = algo(g, setting, setting.generator.params || {}, opts || {});
    applyOptions(g, setting, bs, opts || {});
    if (opts && opts.allConnectors && bs.length > 1) ensureAllConnectors(g, bs);
    let planVaries: PlanVaries = repair(g, setting.generator.params || {}, opts || {}, bs) ? "floors" : "";
    const landings = (setting.generator.params || {}).clearLandings as ClearLandings | undefined;
    if (landings) for (const b of bs) {
      if (clearLandings(b, landings)) planVaries ||= "doors";
      if (b.feasts) for (const feast of b.feasts) fitFeast(b, feast);
    }
    const floorOf = (setting.generator.params as { floors?: string[] } | undefined)?.floors?.[0] || (setting.generator.algo === "wilds" ? "cave" : "stone");
    // "more" also needs the nine to agree on "first" alone: it may add to what those digs do, never take the place of one
    const agree = (most: Dig) => digsAgree(settingId, String(seed), opts || {}, most);
    const mayDig: MayDig = (kind) => (digFreely ? kind === "first" || digFreely === "more" : agree("first") && (kind === "first" || agree("more")));
    const repaired = bs.length > 1 && linkStranded(bs, floorOf, mayDig);
    if (opts && opts.openRooms && !digFreely) openUp(bs); // last, after every random draw
    return { g, seed, bs, repaired, planVaries };
  }
  function run(settingId: string, seed: string | number, opts?: GenOptions) {
    const made = build(settingId, seed, opts);
    if (!made) return null;
    const map = canonical({ id: "tmp", name: "tmp", settingId: getSetting(settingId).settingId, seed: made.seed, levels: made.bs.map((b) => b.L) });
    return { seed: made.seed, levels: map.levels };
  }
  /** A whole new map from a generator. Throws an error with a plain message when the setting names no generator this file knows. */
  function newMap(settingId: string, seed: string | number, opts?: GenOptions, name?: string): GridMap {
    const made = build(settingId, seed, opts), setting = getSetting(settingId);
    if (!made) throw new Error("The " + setting.name + " setting has no map generator");
    return mapOf(made, setting, name);
  }
  const mapOf = (made: NonNullable<ReturnType<typeof build>>, setting: Setting, name?: string): GridMap =>
    canonical({ id: made.g.id("map"), name: name || setting.name + " " + made.seed, settingId: setting.settingId, seed: made.seed, levels: made.bs.map((b) => b.L) });
  const SAMPLES: SampleMap[] = [
    { id: "dungeon", name: "The Sunken Keep", blurb: "Dungeon, 3 levels", settingId: "dungeon", seed: "sunken-keep", opts: { levels: 3, allConnectors: true } },
    { id: "ship", name: "The Gilded Gull", blurb: "Ship, 3 decks", settingId: "ship", seed: "gilded-gull", opts: { levels: 3, allConnectors: true } },
    { id: "village", name: "Millbrook Market", blurb: "Merchant village, 3 levels", settingId: "village", seed: "millbrook", opts: { levels: 3, allConnectors: true } },
    { id: "forest", name: "Thornwood Hollow", blurb: "Deep forest with caves below", settingId: "forest", seed: "thornwood", opts: { levels: 2 } },
    { id: "tower", name: "The Leaning Spire", blurb: "Wizard's tower, 4 floors", settingId: "tower", seed: "leaning-spire", opts: { levels: 4 } },
    { id: "castle", name: "Greywatch Keep", blurb: "Castle keep, 2 floors", settingId: "castle", seed: "greywatch", opts: { levels: 2 } },
    { id: "crypt", name: "The Hollow Tombs", blurb: "Crypt and catacombs, 2 levels", settingId: "crypt", seed: "hollow-tombs", opts: { levels: 2 } },
    { id: "swamp", name: "Blackmire", blurb: "Swamp with boardwalks", settingId: "swamp", seed: "blackmire", opts: { levels: 1 } },
    { id: "desert", name: "The Sunken Oasis", blurb: "Desert with ruins", settingId: "desert", seed: "sunken-oasis", opts: { levels: 1 } },
    { id: "tundra", name: "Frostfang Reach", blurb: "Frozen tundra", settingId: "tundra", seed: "frostfang", opts: { levels: 1 } },
    { id: "coast", name: "Saltwind Cove", blurb: "Coast with a pier", settingId: "coast", seed: "saltwind", opts: { levels: 1 } },
    { id: "road", name: "Ambush on the King's Road", blurb: "Forest road ambush", settingId: "road", seed: "kings-road", opts: { levels: 1 } },
    { id: "arena", name: "The Red Sands", blurb: "Arena with undercroft", settingId: "arena", seed: "red-sands", opts: { levels: 2 } },
    { id: "volcanic", name: "Emberfall Caldera", blurb: "Volcanic waste", settingId: "volcanic", seed: "emberfall", opts: { levels: 1 } },
    { id: "graveyard", name: "St. Orrin's Rest", blurb: "Graveyard at night", settingId: "graveyard", seed: "st-orrin", opts: { levels: 1 } },
  ];
  function sample(id: string): GridMap { const s = SAMPLES.find((q) => q.id === id) || SAMPLES[0]; return newMap(s.settingId, s.seed, s.opts, s.name); }
  /** How many levels a setting's generator can make. */
  const levelChoices = (settingId: string): number[] => ({ bsp_rooms: [1, 2, 3], cellular_caves: [1, 2, 3], roads_and_lots: [1, 2, 3], districts_grid: [1, 2, 3], noise_clearings: [1, 2], hull_template: [3], wilds: [1, 2], tower: [1, 2, 3, 4, 5], arena: [1, 2] }[getSetting(settingId).generator?.algo as "wilds"] || [1]);
  /** The level count a setting's generator makes when nobody asks for one. */
  const defaultLevels = (settingId: string): number => ({ hull_template: 3, tower: 3 }[getSetting(settingId).generator?.algo as "tower"] || 1);

  /* ---------------- share links ----------------
     A link carries the setting, the seed and the generator options, never the map. Opening it regenerates the map, so a link
     is only honest while the generators give the same output for the same inputs. */
  /** Bump this whenever an intended change alters what an existing seed generates (the same change that needs `npm run fingerprints:update`).
      A link made under an older number still opens, with a warning that the map may differ. 2: small maps that broke a rule are repaired (issue #38).
      3: a map with a level the party could not reach is repaired (issue #174). A version 2 link to any other map still matches (decodeLink);
      the next bump ends that, so take that rule out then. */
  const GENERATOR_VERSION = 3;
  /** The version of a link to a map made with openRooms. Every other link keeps GENERATOR_VERSION and opens the map it always did, so the version is
      what tells the two apart, and an editor from before openRooms warns that the map may differ. The next bump of either takes a number above both. */
  const OPEN_ROOMS_VERSION = 4;
  const LINK_KEYS = ["v", "s", "seed", "w", "h", "l", "d", "z"], LINK_DENSITIES = ["sparse", "normal", "busy"], LINK_HAZARDS = ["none", "normal", "many"];
  const LINK_MIN_SIZE = 5, LINK_MAX_SIZE = 100, LINK_MAX_SEED = 64;
  const isWholeNumber = (v: unknown) => typeof v === "number" ? Number.isInteger(v) : /^\d+$/.test(String(v));
  /** The one rule for what a link may carry. Returns null when the params are fine, or a plain-language reason. */
  function linkProblem(p: LooseLinkInput): string | null {
    if (!p || typeof p !== "object") return "no settings in the link";
    if (typeof p.settingId !== "string" || !SETTINGS.some((s) => s.settingId === p.settingId)) return "unknown setting";
    if (!hasGenerator(p.settingId)) return "the setting has no map generator";
    if (typeof p.seed !== "string" || p.seed === "") return "empty seed";
    if (p.seed.length > LINK_MAX_SEED) return "seed longer than " + LINK_MAX_SEED + " characters";
    // Half of a surrogate pair cannot be percent-encoded, so encodeLink could never write such a seed back out. Found by tests/share-link-fuzz.test.ts.
    if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(p.seed)) return "seed contains a broken character";
    for (const [key, name] of [["width", "width"], ["height", "height"]] as ["width" | "height", string][]) if (!isWholeNumber(p[key]) || +p[key] < LINK_MIN_SIZE || +p[key] > LINK_MAX_SIZE) return name + " must be a whole number from " + LINK_MIN_SIZE + " to " + LINK_MAX_SIZE;
    if (!isWholeNumber(p.levels) || !levelChoices(p.settingId).includes(+p.levels)) return "level count not available for this setting";
    if (!LINK_DENSITIES.includes(p.density)) return "unknown object density";
    if (!LINK_HAZARDS.includes(p.hazards)) return "unknown hazard level";
    return null;
  }
  /** Link params -> the text after the "#". Returns null when the params could not be decoded again, so no path can emit a bad link. */
  function encodeLink(p: LinkParams): string | null {
    if (linkProblem(p)) return null;
    try {
      const vals: Record<string, string | number> = { v: p.openRooms ? OPEN_ROOMS_VERSION : GENERATOR_VERSION, s: p.settingId, seed: p.seed, w: +p.width, h: +p.height, l: +p.levels, d: p.density, z: p.hazards };
      return LINK_KEYS.map((k) => k + "=" + encodeURIComponent(String(vals[k]))).join("&");
    } catch (e) { return null; } // a lone surrogate in the seed cannot be encoded
  }
  const refused = (reason: string): LinkDecoded => ({ ok: false, reason });
  /** Said of a link that was cut short or broken on the way. */
  const LINK_DAMAGED = "it arrived damaged or incomplete, so ask for it to be sent\u00a0again";
  /** How many marks are taken from the end of a refused link. An app adds a few, and each one costs another read. */
  const LINK_MAX_MARKS = 16;
  /** text without the one mark at its end, written as it is or percent-encoded, or null when it ends in none. A mark is a character that is
      no letter and no number. A "=" stays, because it is the link's own: after it, a value was cut off. So does a "%" that stands alone, which
      is what is left of a percent code that was cut. */
  function withoutLastMark(text: string): string | null {
    const codes = /(?:%[0-9A-Fa-f]{2}){1,4}$/.exec(text.slice(-12));
    if (!codes) {
      const last = /[^\p{L}\p{N}%=]$/u.exec(text);
      return last && text.slice(0, last.index);
    }
    for (let at = codes[0].length - 3; at >= 0; at -= 3) { // the fewest codes that make one character
      let ch: string;
      try { ch = decodeURIComponent(codes[0].slice(at)); } catch (e) { continue; }
      return /^[^\p{L}\p{N}%]$/u.test(ch) ? text.slice(0, at - codes[0].length) : null;
    }
    return null;
  }
  /** True when a refused link stops short: it has the first keys of a link and not the rest, or its last value or key is only the start of one. */
  function wasCut(text: string): boolean {
    const parts = text.split("&"), last = parts.pop()!, eq = last.indexOf("=");
    if (parts.some((p) => p.indexOf("=") < 1)) return false;
    const keys = parts.map((p) => p.slice(0, p.indexOf("="))).concat(eq > 0 ? [last.slice(0, eq)] : []).filter((k) => LINK_KEYS.includes(k));
    if (!keys.length || keys.some((k, i) => k !== LINK_KEYS[i])) return keys.length === LINK_KEYS.length && cutWord(last, eq);
    if (eq < 0) return (LINK_KEYS[keys.length] || "").startsWith(last);
    return keys.length < LINK_KEYS.length || cutWord(last, eq);
  }
  /** True when the value of this part is the beginning of a word that its key takes. */
  function cutWord(part: string, eq: number): boolean {
    const key = part.slice(0, eq), value = part.slice(eq + 1);
    const words = key === "d" ? LINK_DENSITIES : key === "z" ? LINK_HAZARDS : key === "s" ? SETTINGS.map((s) => s.settingId) : [];
    return !words.includes(value) && words.some((w) => w.startsWith(value));
  }
  /** Link text (with or without the "#") -> { ok: true, params, versionMatches } or { ok: false, reason }. The text comes from whoever wrote the link, so it is only ever read as data.
      A chat app or a mail program can take a full stop, a bracket or a quote that follows a link for a part of it. A map link does not mind
      (map-link.ts reads its letters up to the first one it never has). A link of this kind is read as it stands first, because a seed can
      end in such a mark, and only a refused one is read again without them. That counts only when the word of s, d or z is then at the end:
      a number or a seed there may have been cut short, and the shorter one would open another map. */
  function decodeLink(text: string): LinkDecoded {
    let raw = String(text == null ? "" : text);
    if (raw[0] === "#") raw = raw.slice(1);
    const asSent = readLink(raw);
    if (asSent.ok) return asSent;
    for (let i = 0; i < LINK_MAX_MARKS; i++) {
      const shorter = withoutLastMark(raw);
      if (shorter === null) break;
      raw = shorter;
      const again = readLink(raw);
      if (again.ok) return /(?:^|&)[sdz]=[^&]*$/.test(raw) ? again : refused(LINK_DAMAGED);
    }
    return wasCut(raw) ? refused(LINK_DAMAGED) : asSent;
  }
  /** decodeLink for one text, without its "#". */
  function readLink(raw: string): LinkDecoded {
    const bad = refused;
    if (!raw) return bad("the link is empty");
    const got: Record<string, string> = {};
    for (const part of raw.split("&")) {
      const eq = part.indexOf("=");
      if (eq < 1) return bad("this is not a Five Foot Step share link");
      const key = part.slice(0, eq);
      if (!LINK_KEYS.includes(key)) continue; // unknown keys from a newer version are ignored
      if (Object.prototype.hasOwnProperty.call(got, key)) return bad("the link repeats “" + key + "”");
      try { got[key] = decodeURIComponent(part.slice(eq + 1)); } catch (e) { return bad(LINK_DAMAGED); }
    }
    for (const k of LINK_KEYS) if (!Object.prototype.hasOwnProperty.call(got, k)) return bad("the link is missing “" + k + "”");
    const params: LinkParams = { settingId: got.s, seed: got.seed, width: /^\d+$/.test(got.w) ? +got.w : NaN, height: /^\d+$/.test(got.h) ? +got.h : NaN, levels: /^\d+$/.test(got.l) ? +got.l : NaN, density: got.d as Density, hazards: got.z as HazardLevel };
    const why = linkProblem(params);
    if (why) return bad(why);
    if (got.v === String(OPEN_ROOMS_VERSION)) params.openRooms = true;
    // A version 2 link differs only where linkStranded acts, and only building the map tells. A getter, so it is built only for a caller that asks.
    const matches = () => !!params.openRooms || got.v === String(GENERATOR_VERSION) || (GENERATOR_VERSION === 3 && got.v === "2" && !build(params.settingId, params.seed, params)!.repaired);
    return { ok: true, params, get versionMatches() { return matches(); } };
  }
  /** The map a link stands for. */
  function mapFromLink(p: LinkParams): GridMap {
    return newMap(p.settingId, p.seed, { levels: p.levels, width: p.width, height: p.height, density: p.density, hazards: p.hazards, openRooms: p.openRooms });
  }
  /** What a map is compared on: everything except its id and name, which differ by design (a renamed map, or a generated layer laid over an older map). */
  const shapeOf = (map: GridMap) => { const c = canonical(map); c.id = ""; c.name = ""; return JSON.stringify(c); };
  /** True when these params regenerate exactly this map. */
  function linkReproduces(p: LinkParams, map: GridMap): boolean {
    if (linkProblem(p) || !map || map.settingId !== p.settingId || map.seed !== p.seed) return false;
    try { return shapeOf(mapFromLink(p)) === shapeOf(map); } catch (e) { return false; }
  }
  /** The floor plan of a map: sizes, floors and edges, with no objects. With looseDoors, a secret door and the doors clearLandings can put
      in its place or beside it count as the same. */
  const planOf = (map: GridMap, looseDoors: boolean) => JSON.stringify(canonical(map).levels.map((L) => [L.width, L.height, L.cells,
    L.edges.map((e) => (looseDoors && (e.type === "secret" || (e.type === "door" && e.state !== "open" && (e.variant === "iron" || e.variant === "barred"))) ? [e.x, e.y, e.side] : e))]));
  /** True when every level and object id is one the generator makes for this setting, seed and level count. No other count makes the same ids,
      and what a person adds in the editor gets an id of another kind, so a map with anything added is ruled out before one is built. */
  function idsFit(map: GridMap, levels: number): boolean {
    const tag = "_" + hashStr(streamKey(map.settingId, map.seed!, levels)).toString(36) + "_";
    return map.levels.every((L) => String(L.id).startsWith("lvl" + tag) && L.objects.every((o) => String(o.id).startsWith("obj" + tag)));
  }
  /** These params, without openRooms where it makes no difference. The plain link is the one to share then: every version of the editor opens it
      without a warning. */
  function simplestParams(p: LinkParams): LinkParams {
    const { openRooms, ...plain } = p;
    if (!openRooms) return p;
    try { return openUp(build(p.settingId, p.seed, plain)!.bs) ? p : plain; } catch (e) { return p; }
  }
  /** True when furniture that the generator placed still closes off a room of this map in a way that openRooms repairs: the map was then made
      without it. It looks only at the generator's own pieces, so a barrel that a person added in a doorway says nothing (one of its own that was
      moved there does), and it leaves out a piece that this version does not know. It changes nothing. */
  function hasShutRooms(map: GridMap): boolean {
    const levels = canonical(map).levels;
    for (const L of levels) L.objects = L.objects.filter((o) => CATALOG_BY_ID[o.typeId] && /^obj_[0-9a-z]+_[0-9a-z]+$/.test(o.id));
    return openShutRooms(levels, isKept);
  }
  /** Params that regenerate this exact map, or null. Tries the size of level 1, the level count that the ids name, and the nine density and
      hazard pairs. The first pair also gives the floor plan. Nearly always all nine share it, so a map with another plan is ruled out at
      once. They need not share it where the repairs of a small map look at the objects: a small town gets a house for its cellar where the
      fewest objects stand. build says so in planVaries, and then each pair is tried.
      Pure: it uses only the seeded stream, never Math.random or the clock. */
  function recoverLink(map: GridMap): LinkParams | null {
    if (!map || typeof map.seed !== "string" || !map.seed || !Array.isArray(map.levels) || !map.levels.length || !map.levels[0]) return null;
    const L = map.levels[0], base: Omit<LinkParams, "levels"> = { settingId: map.settingId, seed: map.seed, width: L.width, height: L.height, density: "normal", hazards: "normal" };
    if (!SETTINGS.some((q) => q.settingId === map.settingId) || linkProblem(Object.assign({}, base, { levels: levelChoices(map.settingId)[0] }))) return null; // out of range: no link could carry it
    const levels = levelChoices(map.settingId).find((n) => idsFit(map, n));
    if (!levels) return null;
    try {
      const plain = build(map.settingId, map.seed, { ...base, levels })!, loose = plain.planVaries === "doors";
      if (plain.planVaries !== "floors" && planOf(mapOf(plain, getSetting(map.settingId)), loose) !== planOf(map, loose)) return null;
    } catch (e) { /* this pair cannot be built: another one may */ }
    const wanted = shapeOf(map);
    for (const density of ["normal", "sparse", "busy"] as Density[]) for (const hazards of ["normal", "none", "many"] as HazardLevel[]) {
      const p = Object.assign({}, base, { levels, density, hazards });
      try {
        const made = build(p.settingId, p.seed, p)!, same = () => shapeOf(mapOf(made, getSetting(p.settingId))) === wanted;
        if (same()) return p; // also where openRooms makes the same map: then the plain params say it all
        if (openUp(made.bs) && same()) return { ...p, openRooms: true };
      } catch (e) { /* this pair cannot be built: another one may */ }
    }
    return null;
  }

  return { run, newMap, hasGenerator, sample, SAMPLES, wallOffEmpty, levelChoices, defaultLevels, hashStr, GENERATOR_VERSION, OPEN_ROOMS_VERSION, KEPT_PIECES, hasShutRooms, simplestParams, linkProblem, encodeLink, decodeLink, mapFromLink, recoverLink, linkReproduces };
})();

export { Generators };
