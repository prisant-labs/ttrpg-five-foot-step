// Keeps the rooms of a new map open. In a generated layout, barrels, chests and other furniture can close off a room, so that nobody can walk in.
// openShutRooms finds those rooms and moves the piece in the way to a good free square of the same room, or leaves it out when there is none.
// It draws no random number and makes no id, and it does not touch a map without such a room. Links with v=4 depend on it: the same levels must
// always give the same result, so a change to what it does needs a new link version (OPEN_ROOMS_VERSION in generators.ts).
import { CATALOG_BY_ID, effSize } from "./model";
import { buildNav, type Nav } from "./nav";
import type { Level, MapObject } from "./types";

/** A walled piece of a level: its squares and, in a room, the largest piece of furniture, which is never left out. A corridor has none. */
interface Region { squares: number[]; main: MapObject | null }
interface Floor { L: Level; region: Region[]; of: Int32Array; walls: Nav; nearDoor: Uint8Array }

/** A part of a room counts as shut from this many free squares on. A smaller one is the corner behind a crate. */
const AREA = 6;
/** The smallest room that somebody must be able to enter also when furniture fills it. A smaller one is a cupboard. */
const ROOM = 4;
/** How often a piece that may not be left out is moved, when it comes to stand in another way. Any other piece is moved once, and then left out. */
const MOVES = 4;
/** Barriers and parts of the building. They stay where they are. */
const BARRIERS = new Set(["cliff_edge", "fence", "hedge", "palisade", "battlement", "battlement_corner", "half_buried_wall", "snow_wall", "ossuary_wall", "burial_niches", "cave_column", "flowstone", "fireplace", "tent",
  "drain_mouth", "outfall_pipe", "pipe_manifold", "gate_winch", "sluice_wheel"]);
/** Pieces that a room is arranged around, like everything of four squares or more. They move only when nothing else opens the room, and are never left out. */
const FIXTURES = new Set(["pillar", "well", "obelisk", "basin", "throne", "briar_throne"]);
const WATER = new Set(["water", "swamp", "shallows"]);
const blocks = (o: MapObject) => CATALOG_BY_ID[o.typeId].blocksMovement;
const flat = (o: MapObject) => CATALOG_BY_ID[o.typeId].sprite3d.kind === "floor";
/** Trees, rocks and the like. They may close off a glade, as they do in a wood, but not a room. */
const wild = (o: MapObject) => CATALOG_BY_ID[o.typeId].category === "terrain";

function squaresOf(L: Level, o: MapObject): number[] {
  const [w, h] = effSize(o), out: number[] = [];
  for (let y = Math.max(0, o.y); y < Math.min(L.height, o.y + h); y++) for (let x = Math.max(0, o.x); x < Math.min(L.width, o.x + w); x++) out.push(y * L.width + x);
  return out;
}
/** The squares next to c with no wall and no drop in between. */
function beside(nav: Nav, c: number): number[] {
  const w = nav.w, x = c % w, y = (c - x) / w, out: number[] = [];
  if (y > 0 && !nav.bn[c]) out.push(c - w);
  if (y + 1 < nav.h && !nav.bn[c + w]) out.push(c + w);
  if (x > 0 && !nav.bw[y * (w + 1) + x]) out.push(c - 1);
  if (x + 1 < w && !nav.bw[y * (w + 1) + x + 1]) out.push(c + 1);
  return out;
}
/** The connected squares around c that ok allows, marked in seen. */
function spread(nav: Nav, c: number, seen: Uint8Array, ok: (c: number) => boolean): number[] {
  const out = [c];
  seen[c] = 1;
  for (let k = 0; k < out.length; k++) for (const n of beside(nav, out[k])) if (!seen[n] && nav.floor[n] && ok(n)) { seen[n] = 1; out.push(n); }
  return out;
}

function floorOf(L: Level): Floor {
  const walls = buildNav({ ...L, objects: [], edges: L.edges.map((e) => (e.type === "door" ? { ...e, state: "closed" as const } : e)) });
  const size = walls.w * walls.h, of = new Int32Array(size).fill(-1), seen = new Uint8Array(size), region: Region[] = [], nearDoor = new Uint8Array(size);
  for (let c = 0; c < size; c++) {
    if (!walls.floor[c] || seen[c]) continue;
    const squares = spread(walls, c, seen, () => true);
    for (const s of squares) of[s] = region.length;
    region.push({ squares, main: null });
  }
  /** A room is two squares wide or more in most places, and a corridor is not. */
  const wide = (r: number) => {
    const { squares } = region[r], roomy = new Set<number>();
    for (const c of squares) if (c % L.width + 1 < L.width) { const four = [c, c + 1, c + L.width, c + L.width + 1]; if (four.every((q) => of[q] === r)) for (const q of four) roomy.add(q); }
    return roomy.size * 2 >= squares.length;
  };
  const area = (o: MapObject) => o.w * o.h;
  for (const o of L.objects) {
    const r = blocks(o) && !wild(o) ? region[of[o.y * L.width + o.x]] : null;
    if (r && (!r.main || area(o) > area(r.main))) r.main = o;
  }
  region.forEach((r, i) => { if (r.main && !wide(i)) r.main = null; });
  for (const e of L.edges) if (e.type === "door" || e.type === "secret") for (const [x, y] of [[e.x, e.y], e.side === "n" ? [e.x, e.y - 1] : [e.x - 1, e.y]]) if (x >= 0 && y >= 0 && x < L.width && y < L.height) nearDoor[y * L.width + x] = 1;
  return { L, region, of, walls, nearDoor };
}

/** Opens the rooms and the large parts of rooms that furniture closes off, on every level the party walks to. Changes the levels in place, and
    returns true when it changed anything. kept says which pieces may be moved but never left out. */
export function openShutRooms(levels: Level[], kept: (o: MapObject) => boolean): boolean {
  const starts = levels.flatMap((L, i) => L.objects.filter((o) => o.typeId === "player_start").map((o) => ({ i, o })));
  if (!starts.length) return false;
  const floors = levels.map(floorOf), at = new Map<string, { i: number; o: MapObject }>(), moves = new Map<MapObject, number>(), stuck = new Set<MapObject>();
  levels.forEach((L, i) => { for (const o of L.objects) at.set(o.id, { i, o }); });
  let changed = false;

  /** How many objects that do not lie flat stand on each square: a piece with something on it or under it stays with it. */
  const crowd = levels.map((L) => {
    const n = new Uint8Array(L.width * L.height);
    for (const o of L.objects) if (!flat(o)) for (const c of squaresOf(L, o)) n[c]++;
    return n;
  });
  const stays = (i: number, o: MapObject): boolean => {
    const e = CATALOG_BY_ID[o.typeId];
    return !!e.connector || !!o.props.linkedObjectId || ["door", "hazard", "marker", "creature", "ship"].includes(e.category) || BARRIERS.has(o.typeId) || o.w * o.h > 6
      || stuck.has(o) || squaresOf(levels[i], o).some((c) => crowd[i][c] > 1);
  };
  const mains = new Set(floors.flatMap((f) => f.region.map((r) => r.main))), fixture = (o: MapObject) => FIXTURES.has(o.typeId) || o.w * o.h >= 4, needed = (o: MapObject) => kept(o) || mains.has(o) || fixture(o);
  /** The squares of the connectors that lead to another level. A party must get to them, however small the corner they stand in. */
  const links = levels.map((L) => { const n = new Uint8Array(L.width * L.height); for (const o of L.objects) if (o.props.linkedObjectId) for (const c of squaresOf(L, o)) n[c] = 1; return n; });
  /** How much a game master would mind this piece being moved. */
  const price = (o: MapObject) => (fixture(o) ? 40 : kept(o) && o.typeId !== "chest" ? 12 : mains.has(o) ? 6 : o.w * o.h * 2 - 1);

  for (const secrets of [false, true]) { // first with every secret door shut, then for the rooms behind the secret doors
    const navs = levels.map((L) => buildNav({ ...L, edges: L.edges.filter((e) => e.type !== "door" && !(secrets && e.type === "secret")) }));
    /** The squares the party walks to, over every linked connector. solid gives the shut squares of a level. */
    const walk = (solid: Uint8Array[]) => {
      const seen = navs.map((n) => new Uint8Array(n.w * n.h)), work = starts.slice(), used = new Set<MapObject>();
      while (work.length) {
        const { i, o } = work.pop()!;
        for (const c of squaresOf(levels[i], o)) if (navs[i].floor[c] && !solid[i][c] && !seen[i][c]) spread(navs[i], c, seen[i], (n) => !solid[i][n]);
        for (const p of levels[i].objects) {
          const to = p.props.linkedObjectId ? at.get(p.props.linkedObjectId) : undefined;
          if (to && !used.has(to.o) && squaresOf(levels[i], p).some((c) => seen[i][c])) { used.add(to.o); work.push(to); }
        }
      }
      return seen;
    };
    for (let pass = 0; pass < 100; pass++) { // it ends by itself: every pass but the last moves, leaves out or gives up on a piece, and each piece allows that a few times
      /** Shut squares that no repair opens. The second one is for a part of a room: there trees and rocks stay too. */
      const fixed = levels.map((L, i) => { const s = new Uint8Array(L.width * L.height); for (const o of L.objects) if (blocks(o) && stays(i, o)) for (const c of squaresOf(L, o)) s[c] = 1; return s; });
      const fixedWild = levels.map((L, i) => { const s = fixed[i].slice(); for (const o of L.objects) if (blocks(o) && wild(o)) for (const c of squaresOf(L, o)) s[c] = 1; return s; });
      const reached = walk(navs.map((n) => n.solid)), could = walk(fixed);
      let did = false;
      floors.forEach((f, i) => {
        const nav = navs[i], done = new Uint8Array(nav.w * nav.h);
        for (const { squares } of f.region) {
          const free = squares.filter((c) => could[i][c] && !nav.solid[c]), got = free.filter((c) => reached[i][c]).length;
          if (got === free.length && (got || squares.length < ROOM)) continue;
          if (!got) { // nobody gets in
            if (!free.length && squares.length < ROOM) continue;
            did = clearWay(i, reached[i], fixed[i], squares.filter((c) => could[i][c])) || did;
            continue;
          }
          const parts: number[][] = [];
          for (const c of free) if (!done[c] && !reached[i][c]) parts.push(spread(nav, c, done, (n) => f.of[n] === f.of[c] && !nav.solid[n] && !reached[i][n]));
          parts.sort((a, b) => b.length - a.length || a[0] - b[0]);
          if (got * 2 < free.length && parts.length) did = clearWay(i, reached[i], fixed[i], parts[0]) || did;
          else for (const part of parts) if (part.length >= AREA || part.some((c) => links[i][c])) did = clearWay(i, reached[i], fixedWild[i], part) || did;
        }
      });
      if (!did) break;
    }

    /** Clear the way from the squares in from to one in to that disturbs the least, and find the pieces on it another place. */
    function clearWay(i: number, from: Uint8Array, shut: Uint8Array, to: number[]): boolean {
      const L = levels[i], nav = navs[i];
      if (!to.length) return false;
      const on = new Map<number, MapObject[]>();
      for (const o of L.objects) if (blocks(o)) for (const c of squaresOf(L, o)) on.set(c, (on.get(c) || []).concat(o));
      const cost = (c: number) => (on.get(c) || []).reduce((n, o) => n + price(o), 0);
      const route = cheapestWay(nav, shut, from, new Set(to), cost), pieces = [...new Set((route || []).flatMap((c) => on.get(c) || []))];
      if (!route || !pieces.length) return false; // no way at all, or one that an earlier step has opened
      const way = new Set(route), before = pieces.map((o) => [o, o.x, o.y] as const), left: MapObject[] = [];
      const set = (o: MapObject, v: 0 | 1) => { for (const c of squaresOf(L, o)) { nav.solid[c] = v; crowd[i][c] += v ? 1 : -1; } };
      pieces.sort((a, b) => Number(needed(b)) - Number(needed(a)) || b.w * b.h - a.w * a.h);
      for (const o of pieces) set(o, 0);
      for (const o of pieces) {
        const spot = (moves.get(o) || 0) >= (needed(o) ? MOVES : 1) ? null : placeFor(floors[i], nav, crowd[i], way, o, needed(o));
        if (spot) { o.x = spot.x; o.y = spot.y; set(o, 1); }
        else if (!needed(o)) left.push(o);
        else { // nowhere to go, and it may not be left out: put all back, and the next pass looks for a way round it
          for (const [q, x, y] of before) { if (q !== o && q.x === x && q.y === y) continue; if (q !== o) set(q, 0); q.x = x; q.y = y; }
          for (const q of pieces) set(q, 1);
          stuck.add(o);
          return true;
        }
      }
      for (const o of pieces) moves.set(o, (moves.get(o) || 0) + 1);
      L.objects = L.objects.filter((o) => !left.includes(o));
      changed = true;
      return true;
    }
  }
  return changed;
}

/** The way that disturbs the least, as squares, or null when there is none. */
function cheapestWay(nav: Nav, shut: Uint8Array, from: Uint8Array, to: Set<number>, cost: (c: number) => number): number[] | null {
  const dist = new Float64Array(from.length).fill(Infinity), prev = new Int32Array(from.length).fill(-1), buckets: number[][] = [[]];
  for (let c = 0; c < from.length; c++) if (from[c] && !shut[c]) { dist[c] = 0; buckets[0].push(c); }
  for (let d = 0; d < buckets.length; d++) for (let k = 0; k < (buckets[d] || []).length; k++) {
    const c = buckets[d][k];
    if (dist[c] !== d) continue;
    if (to.has(c)) { const out: number[] = []; for (let s = c; s >= 0; s = prev[s]) out.push(s); return out; }
    for (const n of beside(nav, c)) {
      if (!nav.floor[n] || shut[n]) continue;
      const next = d + (nav.solid[n] ? cost(n) : 0);
      if (next < dist[n]) { dist[n] = next; prev[n] = c; (buckets[next] ||= []).push(n); }
    }
  }
  return null;
}

/** The best free place for a piece in its own room: against the same walls when it stood against one, else against any wall, and near where it
    was. Never on another floor, beside a door, on another object or on the way just cleared, and never where it would cut the free squares around it apart.
    A corridor often has no such place. With elsewhere, a piece that may not be left out then goes to the nearest room that has one, on dry floor. */
function placeFor(f: Floor, nav: Nav, crowd: Uint8Array, way: Set<number>, o: MapObject, elsewhere: boolean): { x: number; y: number } | null {
  const { L, of, walls, nearDoor } = f, W = L.width, [w, h] = effSize(o), home = of[o.y * W + o.x], terrain = L.cells[o.y]?.[o.x]?.terrainId;
  if (home < 0) return null;
  const taken = new Uint8Array(W * L.height); // by what lies flat: a trap or a stair, but not a rug
  for (const q of L.objects) if (q !== o && flat(q) && CATALOG_BY_ID[q.typeId].category !== "decor") for (const c of squaresOf(L, q)) taken[c] = 1;
  /** Which sides of the piece have a wall behind them, as bits. */
  const backs = (x: number, y: number) => {
    let n = 1, s = 1, west = 1, east = 1;
    for (let i = x; i < x + w; i++) { n &= walls.bn[y * W + i]; s &= walls.bn[(y + h) * W + i]; }
    for (let j = y; j < y + h; j++) { west &= walls.bw[j * (W + 1) + x]; east &= walls.bw[j * (W + 1) + x + w]; }
    return [n, s, west, east];
  };
  const was = backs(o.x, o.y), hadWall = was.includes(1);
  let best: { x: number; y: number } | null = null, least = Infinity;
  const look = (c: number, room: number) => {
    const x = c % W, y = (c - x) / W, far = Math.abs(x - o.x) + Math.abs(y - o.y);
    if (far >= least || x + w > W || y + h > L.height) return;
    let fits = true;
    for (let j = y; j < y + h && fits; j++) for (let i = x; i < x + w && fits; i++) {
      const q = j * W + i;
      fits = of[q] === room && !nav.solid[q] && !crowd[q] && !taken[q] && !way.has(q) && !nearDoor[q] && (room === home ? L.cells[j][i]!.terrainId === terrain : L.cells[j][i]!.passable && !WATER.has(L.cells[j][i]!.terrainId))
        && !(i > x && walls.bw[j * (W + 1) + i]) && !(j > y && walls.bn[q]);
    }
    if (!fits) return;
    const now = backs(x, y), lost = was.filter((v, k) => v && !now[k]).length, score = far + (hadWall ? lost * 8 : now.includes(1) ? 0 : 4);
    if (score < least && staysOpen(nav, x, y, w, h)) { least = score; best = { x, y }; }
  };
  for (const c of f.region[home].squares) look(c, home);
  if (!best && elsewhere) for (let c = 0; c < of.length; c++) if (of[c] >= 0 && of[c] !== home) look(c, of[c]);
  return best;
}

/** True when the free squares next to this rectangle still reach one another around it. */
function staysOpen(nav: Nav, x: number, y: number, w: number, h: number): boolean {
  const W = nav.w, inside = (c: number) => { const i = c % W, j = (c - i) / W; return i >= x && i < x + w && j >= y && j < y + h; };
  const ring = (c: number) => { const i = c % W, j = (c - i) / W; return i >= x - 1 && i <= x + w && j >= y - 1 && j <= y + h && !inside(c) && !nav.solid[c]; };
  const next: number[] = [];
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) for (const n of beside(nav, j * W + i)) if (ring(n)) next.push(n);
  if (!next.length) return false; // it would stand in a hole of its own
  const seen = new Set([next[0]]), queue = [next[0]];
  for (let k = 0; k < queue.length; k++) for (const n of beside(nav, queue[k])) if (!seen.has(n) && ring(n)) { seen.add(n); queue.push(n); }
  return next.every((c) => seen.has(c));
}
