// The counting behind "twelve maps to choose from" (issue 405): what shape a finished Dungeon level has, and whether two levels look alike.
// It reads a level and nothing else: it never looks inside a generator, and it changes nothing. Walking follows buildNav and canStand (nav.ts).
import { CATALOG_BY_ID } from "./model";
import { buildNav, canStand, type Nav } from "./nav";
import type { Edge, Level } from "./types";

type ShapeId = "hub" | "long";

interface Square { x: number; y: number }

/** A doorway of the main room. Doors side by side on one wall are one way in; it is secret only when every one of them is. */
interface WayIn { secret: boolean; doors: { side: "n" | "w"; x: number; y: number }[] }

interface LevelShape {
  /** How many rooms there are, the corridors not counted. */
  rooms: number;
  /** The largest room, and by how many squares it is larger than the next one. */
  hall: { x: number; y: number; w: number; h: number; squares: number };
  lead: number;
  /** The ways into the main room that somebody can walk through. One that is not secret leads to another room, with every secret door shut. */
  ways: WayIn[];
  /** Squares of walking from the party's start to the farthest room, and the squares walked through. No secret door is used. */
  walk: number;
  route: Square[];
  /** Locked doors on that route. */
  locked: number;
  /** Rooms that furniture closes off: nobody gets in, also with every door and secret door open, or more than half of the free squares cannot be
      reached. The second also counts with secret doors shut, where the party would get in without the furniture. */
  closed: number;
  /** Rooms that are reached only through a secret door. */
  hidden: number;
  /** True when the party reaches the main room only through a secret door. */
  hallHidden: boolean;
  /** True when a secret door makes the walk to the farthest room shorter. */
  shortcut: boolean;
  /** The walk to the farthest room with the furniture taken away, to tell a long layout from a barrel in the way. */
  bareWalk: number;
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
/** The floor of the Dungeon setting's corridors. */
const CORRIDOR = "cobblestone";

/** The level as the party walks it: every door opens, locked ones too. A secret door stays a wall until somebody finds it. */
const walkNav = (L: Level, secretsOpen: boolean): Nav => buildNav({ ...L, edges: L.edges.filter((e) => e.type !== "door" && !(secretsOpen && e.type === "secret")) });

/** One step between neighbouring squares, as the Measure tool counts: a diagonal is one square, but only where no wall or object corner is cut. */
function step(nav: Nav, x: number, y: number, dx: number, dy: number): boolean {
  const straight = (ax: number, ay: number, bx: number, by: number) => canStand(nav, ax + 0.5, ay + 0.5) && canStand(nav, bx + 0.5, by + 0.5) && canStand(nav, (ax + bx) / 2 + 0.5, (ay + by) / 2 + 0.5);
  if (!dx || !dy) return straight(x, y, x + dx, y + dy);
  return straight(x, y, x + dx, y) && straight(x + dx, y, x + dx, y + dy) && straight(x, y, x, y + dy) && straight(x, y + dy, x + dx, y + dy);
}

/** The number of steps from one square to every other (-1: cannot get there), and the square each was reached from. No step goes onto a shut square. */
function walkFrom(nav: Nav, sx: number, sy: number, shut?: Set<number>) {
  const w = nav.w, dist = new Int32Array(w * nav.h).fill(-1), from = new Int32Array(w * nav.h).fill(-1), queue = [sy * w + sx];
  dist[queue[0]] = 0;
  for (let k = 0; k < queue.length; k++) {
    const c = queue[k], x = c % w, y = (c - x) / w;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy, n = ny * w + nx;
      if (nx < 0 || ny < 0 || nx >= w || ny >= nav.h || dist[n] >= 0 || shut?.has(n) || !step(nav, x, y, dx, dy)) continue;
      dist[n] = dist[c] + 1; from[n] = c; queue.push(n);
    }
  }
  return { dist, from };
}

/** The rooms of a level: the pieces of floor with no wall or door inside them, without the corridors (mostly cobblestone). */
function roomsOf(L: Level) {
  const nav = buildNav({ ...L, objects: [], edges: L.edges.map((e) => (e.type === "door" ? { ...e, state: "closed" as const } : e)) });
  const w = nav.w, seen = new Uint8Array(w * nav.h), rooms: number[][] = [];
  for (let s = 0; s < seen.length; s++) {
    if (!nav.floor[s] || seen[s]) continue;
    const cells = [s]; seen[s] = 1;
    for (let k = 0; k < cells.length; k++) {
      const c = cells[k], x = c % w, y = (c - x) / w;
      const next: [boolean, number][] = [[y > 0 && !nav.bn[c], c - w], [y + 1 < nav.h && !nav.bn[c + w], c + w], [x > 0 && !nav.bw[y * (w + 1) + x], c - 1], [x + 1 < w && !nav.bw[y * (w + 1) + x + 1], c + 1]];
      for (const [open, n] of next) if (open && nav.floor[n] && !seen[n]) { seen[n] = 1; cells.push(n); }
    }
    if (cells.filter((c) => L.cells[Math.floor(c / w)][c % w]!.terrainId === CORRIDOR).length * 2 <= cells.length) rooms.push(cells);
  }
  return rooms;
}

const edgeKey = (side: string, x: number, y: number) => side + x + "," + y;

/** The doorways on the border of the main room, grouped into ways in. A secret door counts when the squares on both sides of it can be reached.
    Any other door counts only when somebody can walk through it and on to another room, with every secret door shut and without coming back
    through the main room: a corridor that only leads back, or that furniture blocks further down, is no way in. */
function waysInto(L: Level, hall: number[], others: number[][], known: Nav, reached: Int32Array): WayIn[] {
  const w = L.width, inside = new Set(hall), edges = new Map<string, Edge>(L.edges.map((e) => [edgeKey(e.side, e.x, e.y), e]));
  const leadsOn = (from: number) => { const { dist } = walkFrom(known, from % w, Math.floor(from / w), inside); return others.some((cells) => cells.some((c) => dist[c] >= 0)); };
  const doors: { side: "n" | "w"; x: number; y: number; secret: boolean }[] = [];
  for (const c of hall) {
    const x = c % w, y = (c - x) / w;
    for (const [side, ex, ey, nx, ny] of [["n", x, y, x, y - 1], ["n", x, y + 1, x, y + 1], ["w", x, y, x - 1, y], ["w", x + 1, y, x + 1, y]] as const) {
      const n = ny * w + nx, e = edges.get(edgeKey(side, ex, ey));
      if (!e || (e.type !== "door" && e.type !== "secret") || nx < 0 || ny < 0 || nx >= w || ny >= L.height || inside.has(n) || reached[c] < 0) continue;
      const open = e.type === "secret" ? reached[n] >= 0 : step(known, x, y, nx - x, ny - y) && leadsOn(n); // furniture in the doorway: nobody gets through
      if (open) doors.push({ side, x: ex, y: ey, secret: e.type === "secret" });
    }
  }
  const beside = (a: (typeof doors)[number], b: (typeof doors)[number]) => a.side === b.side && (a.side === "n" ? a.y === b.y && Math.abs(a.x - b.x) === 1 : a.x === b.x && Math.abs(a.y - b.y) === 1);
  const groups: (typeof doors)[] = [];
  for (const d of doors.sort((a, b) => a.y - b.y || a.x - b.x)) {
    const group = groups.find((g) => g.some((o) => beside(o, d)));
    if (group) group.push(d); else groups.push([d]);
  }
  return groups.map((g) => ({ secret: g.every((d) => d.secret), doors: g.map(({ side, x, y }) => ({ side, x, y })) }));
}

/** Locked doors that a route goes through. A diagonal step passes the edges on both sides of its corner. */
function lockedOn(L: Level, route: Square[]): number {
  const locked = new Set(L.edges.filter((e) => e.type === "door" && e.state === "locked").map((e) => edgeKey(e.side, e.x, e.y))), passed = new Set<string>();
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i];
    const crossed = [];
    if (a.x !== b.x) for (const y of [a.y, b.y]) crossed.push(edgeKey("w", Math.max(a.x, b.x), y));
    if (a.y !== b.y) for (const x of [a.x, b.x]) crossed.push(edgeKey("n", x, Math.max(a.y, b.y)));
    for (const k of crossed) if (locked.has(k)) passed.add(k);
  }
  return passed.size;
}

/** The distance to each room: the steps to its nearest square, or -1 when nobody gets there. */
const roomDistances = (rooms: number[][], dist: Int32Array) => rooms.map((cells) => cells.reduce((best, c) => (dist[c] >= 0 && (best < 0 || dist[c] < best) ? dist[c] : best), -1));

/** Count one level. Null when it has no room or no party start, so it has no shape to speak of. */
function measureShape(L: Level): LevelShape | null {
  const rooms = roomsOf(L), start = L.objects.find((o) => o.typeId === "player_start");
  if (!rooms.length || !start) return null;
  const w = L.width, bySize = rooms.slice().sort((a, b) => b.length - a.length), main = bySize[0];
  const xs = main.map((c) => c % w), ys = main.map((c) => Math.floor(c / w));
  const hall = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs) + 1, h: Math.max(...ys) - Math.min(...ys) + 1, squares: main.length };

  const shutNav = walkNav(L, false), known = walkFrom(shutNav, start.x, start.y), every = walkFrom(walkNav(L, true), start.x, start.y);
  const dist = roomDistances(rooms, known.dist), distAll = roomDistances(rooms, every.dist);
  const walk = Math.max(0, ...dist), far = dist.indexOf(walk), route: Square[] = [];
  if (far >= 0) for (let c = rooms[far].find((c) => known.dist[c] === walk)!; c >= 0; c = known.from[c]) route.unshift({ x: c % w, y: Math.floor(c / w) });
  const bare = walkFrom(walkNav(unfurnished(L), false), start.x, start.y), distBare = roomDistances(rooms, bare.dist);
  /** Whether furniture cuts off more than half of the squares of a room that somebody could stand on. */
  const mostly = (cells: number[], dist: Int32Array) => cells.filter((c) => dist[c] >= 0).length * 2 < cells.filter((c) => canStand(shutNav, (c % w) + 0.5, Math.floor(c / w) + 0.5)).length;

  return {
    rooms: rooms.length, hall, lead: main.length - (bySize[1] ? bySize[1].length : 0), ways: waysInto(L, main, rooms.filter((cells) => cells !== main), shutNav, every.dist),
    walk, route, locked: lockedOn(L, route),
    closed: rooms.filter((cells, i) => distAll[i] < 0 || mostly(cells, every.dist) || (distBare[i] >= 0 && mostly(cells, known.dist))).length,
    hidden: dist.filter((d, i) => d < 0 && distBare[i] < 0 && distAll[i] >= 0).length,
    hallHidden: dist[rooms.indexOf(main)] < 0,
    shortcut: far >= 0 && distAll[far] < walk,
    bareWalk: Math.max(0, ...distBare),
  };
}

/** The level with its furniture taken away. The stairs and the party's start stay: they are part of the layout. */
const unfurnished = (L: Level): Level => ({ ...L, objects: L.objects.filter((o) => o.typeId === "player_start" || CATALOG_BY_ID[o.typeId]?.connector) });

/** The ways into the main room that players can see. A secret door is not one. */
const openWays = (m: LevelShape): number => m.ways.filter((way) => !way.secret).length;

/* ---------------- alike layouts ---------------- */

/** A level's floor, cut to the rectangle that holds it, and where that rectangle lies on the level. */
interface Layout { w: number; h: number; x: number; y: number; width: number; height: number; floor: Uint8Array; at: number[] }

function layoutOf(L: Level): Layout {
  const squares: Square[] = [];
  L.cells.forEach((row, y) => row.forEach((cell, x) => { if (cell) squares.push({ x, y }); }));
  const x = squares.reduce((low, s) => Math.min(low, s.x), L.width), y = squares.reduce((low, s) => Math.min(low, s.y), L.height);
  const w = squares.reduce((high, s) => Math.max(high, s.x - x + 1), 0), h = squares.reduce((high, s) => Math.max(high, s.y - y + 1), 0);
  const floor = new Uint8Array(w * h), at: number[] = [];
  for (const s of squares) { floor[(s.y - y) * w + s.x - x] = 1; at.push(s.x - x, s.y - y); }
  return { w, h, x, y, width: L.width, height: L.height, floor, at };
}

/** How alike two layouts are: the floor squares in both, over the floor squares in either, at the best of the four turns and their mirrorings.
    Each turn is tried twice: with the floors laid middle on middle, so that a layout that only sits elsewhere still counts, and with the maps laid
    middle on middle, so that squares that are in the same place count. */
function layoutOverlap(a: Layout, b: Layout): number {
  const na = a.at.length / 2, nb = b.at.length / 2;
  let best = 0;
  for (let t = 0; t < 8; t++) {
    const turned = t & 1, w = turned ? b.h : b.w, h = turned ? b.w : b.h;
    const width = turned ? b.height : b.width, height = turned ? b.width : b.height, bx = turned ? b.y : b.x, by = turned ? b.x : b.y;
    const x0 = t & 2 ? width - bx - w : bx, y0 = t & 4 ? height - by - h : by;
    const across = new Set([Math.floor((a.w - w) / 2), Math.ceil((a.w - w) / 2), Math.floor((a.width - width) / 2) + x0 - a.x]);
    const down = new Set([Math.floor((a.h - h) / 2), Math.ceil((a.h - h) / 2), Math.floor((a.height - height) / 2) + y0 - a.y]);
    for (const dx of across) for (const dy of down) {
      let both = 0;
      for (let i = 0; i < b.at.length; i += 2) {
        let u = turned ? b.at[i + 1] : b.at[i], v = turned ? b.at[i] : b.at[i + 1];
        if (t & 2) u = w - 1 - u;
        if (t & 4) v = h - 1 - v;
        const x = u + dx, y = v + dy;
        if (x >= 0 && y >= 0 && x < a.w && y < a.h && a.floor[y * a.w + x]) both++;
      }
      if (na + nb > both) best = Math.max(best, both / (na + nb - both));
    }
  }
  return best;
}

/* ---------------- choosing twelve ---------------- */

/** Twelve maps at a time, no two sharing more than this part of their floor, and a search that gives up after this many maps. */
const SHAPE_COUNT = 12, SHAPE_OVERLAP = 0.6, SHAPE_TRIES = 1200;
/** The main room is larger than the next room by at least 4 squares, and by at least one in this many of its own squares, so that a large main
    room is not one that is hardly larger than the next. */
const LEAD = 4, LEAD_ONE_IN = 10;
/** A search gives up after this many maps when none could be offered and furniture closed off a room on at least this part of them. That is
    so on a large Dungeon with busy objects, where each try is slow and the full number of tries would take a slow tablet minutes. */
const GIVE_UP_AT = 100, GIVE_UP_PART = 0.99;
/** Furniture is named as the trouble only when a map with a closed room would fit without its furniture. So many of them are looked at. */
const UNFURNISHED_LOOKS = 40;
/** "Many ways in" starts at three: two is the common case. For the first tries only four or more are shown, then three will do. */
const WAYS = 3, BETTER_WAYS = 4, PATIENCE = 300;
/** "A long walk" is long for this size of map: among the longest tenth of the maps seen so far that could be offered. The first few are
    only looked at, so that the tenth means something. */
const SAMPLE_USABLE = 30, SAMPLE_MOST = 600, LONG_PART = 0.9;
/** The walk has to come from the layout: with the furniture taken away it may be at most about an eighth shorter. */
const DETOUR = 1.15;

/** Whether a level may be offered at all for a shape. */
function fitsShape(shape: ShapeId, m: LevelShape): boolean {
  if (m.rooms < 2 || m.closed) return false;
  if (shape === "hub") return !m.hallHidden && m.lead >= LEAD && m.lead * LEAD_ONE_IN >= m.hall.squares && openWays(m) >= WAYS;
  // Every room must be reachable without finding a secret door, so that "the farthest room" means one thing, and no secret door may shorten the walk.
  return !m.hidden && !m.shortcut && m.walk <= m.bareWalk * DETOUR;
}

interface Waiting<T> { item: T; m: LevelShape; layout: Layout; value: number }

/** One search for one shape. Give it a level for every map that is tried; it hands back the ones to show now, in the order to show them.
    What it hands back never changes afterwards, so a picture on screen never moves. */
function shapePick<T>(shape: ShapeId) {
  const shown: Layout[] = [];
  const walks: number[] = []; // of every map that could be offered for a long walk, shortest first
  let waiting: Waiting<T>[] = [], tries = 0, bar = shape === "hub" ? BETTER_WAYS : Infinity;
  let shut = 0, fits = 0, gaveUp = false; // maps with a closed room, and maps that could be offered
  let looks = 0, freed = false; // freed: one of the closed maps would fit without its furniture
  const done = () => gaveUp || shown.length >= SHAPE_COUNT || tries >= SHAPE_TRIES;
  /** The waiting maps that reach the bar, best first, leaving out near-doubles of what is shown. */
  function release() {
    const out: { item: T; m: LevelShape }[] = [];
    for (const c of waiting.filter((q) => q.value >= bar).sort((a, b) => b.value - a.value)) {
      if (shown.length >= SHAPE_COUNT) break;
      if (shown.some((other) => layoutOverlap(other, c.layout) > SHAPE_OVERLAP || layoutOverlap(c.layout, other) > SHAPE_OVERLAP)) continue;
      shown.push(c.layout); out.push({ item: c.item, m: c.m });
    }
    waiting = waiting.filter((q) => q.value < bar);
    return out;
  }
  return {
    get done() { return done(); },
    get tries() { return tries; },
    /** True when furniture closed off a room on most of the maps tried, and taking it away can give this shape: fewer objects may then help. */
    get furniture() { return freed && shut * 2 > tries; },
    add(L: Level, item: T): { item: T; m: LevelShape }[] {
      if (done()) return [];
      tries++;
      const m = measureShape(L);
      if (m && m.rooms > 1 && m.closed) {
        shut++;
        if (!freed && looks < UNFURNISHED_LOOKS) { looks++; freed = fitsShape(shape, measureShape(unfurnished(L))!); }
      }
      if (m && fitsShape(shape, m)) {
        fits++;
        waiting.push({ item, m, layout: layoutOf(L), value: shape === "hub" ? openWays(m) : m.walk });
        if (shape === "long") { const at = walks.findIndex((walk) => walk > m.walk); walks.splice(at < 0 ? walks.length : at, 0, m.walk); }
      }
      if (tries === GIVE_UP_AT && !fits && shut >= tries * GIVE_UP_PART) gaveUp = true;
      if (shape === "hub") {
        if (tries === PATIENCE) bar = WAYS;
      } else if (walks.length >= SAMPLE_USABLE) bar = walks[Math.floor((walks.length - 1) * LONG_PART)];
      else if (tries >= SAMPLE_MOST) bar = 0; // hardly any map of this size can be offered: "among the longest" says nothing, so every one is shown
      return release();
    },
  };
}

export { SHAPE_COUNT, SHAPE_OVERLAP, SHAPE_TRIES, fitsShape, layoutOf, layoutOverlap, measureShape, openWays, shapePick };
export type { LevelShape, ShapeId };
