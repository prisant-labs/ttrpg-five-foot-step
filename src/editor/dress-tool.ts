import { DRESS_THEMES, OPEN_RADIUS, SCATTER_KINDS, canHold, dressRoom, roomAt, scatterDecor, type Room } from "../core/dress";
import { History } from "../core/history";
import { clone, effSize, getCell, inBounds } from "../core/model";
import type { EdgeSide, Level, MapObject, Op } from "../core/types";
import type { CellPos, Drag, DressTool, EditorState, Hover, Overlay } from "./types";

/* ======================================================================
   SECTION: DRESS A ROOM AND SCATTER (issue #40)
   Two choices of the Object tool. Dress a room: a click fills the room under
   the pointer with the pieces of a theme. Scatter: a drag sprinkles small
   things. What goes where is worked out in src/core/dress.ts; here it becomes
   one undo step, and the DM is told what was done, or why nothing was.
   ====================================================================== */

type ScatterDrag = Extract<Drag, { type: "scatter" }>;
/** What the tool needs from the editor. toast is UI's. */
interface DressKit { state: EditorState; level(): Level; changed(): void; toast(message: string, kind?: "error" | "warn", holds?: () => boolean): void }
/** A dressing on the map: the square that was clicked, the theme, and when. ids: the theme of each piece that it and the dressings right before it added.
 *  next: a seed that gives another arrangement, when there is one. */
interface Dressed { levelId: string; at: CellPos; themeId: string; ids: Map<string, string>; time: number; next?: string }

/** The second press of a double click does not fill the room again. */
const TWICE_MS = 700;

const newSeed = () => String(Math.random()).slice(2);
const look = (o: MapObject) => o.typeId + " " + o.x + "," + o.y;
const covers = (o: MapObject, c: CellPos) => { const [w, h] = effSize(o); return c.x >= o.x && c.y >= o.y && c.x < o.x + w && c.y < o.y + h; };

/** The edges round a set of squares, for its outline. */
function outline(cells: CellPos[]): { x: number; y: number; side: EdgeSide }[] {
  const has = new Set(cells.map((c) => c.x + "," + c.y)), out: { x: number; y: number; side: EdgeSide }[] = [];
  for (const { x, y } of cells) {
    if (!has.has(x + "," + (y - 1))) out.push({ x, y, side: "n" });
    if (!has.has(x + "," + (y + 1))) out.push({ x, y: y + 1, side: "n" });
    if (!has.has((x - 1) + "," + y)) out.push({ x, y, side: "w" });
    if (!has.has((x + 1) + "," + y)) out.push({ x: x + 1, y, side: "w" });
  }
  return out;
}

function createDressTool(kit: DressKit): DressTool {
  const { state, level } = kit;
  // The dressing that each step left behind, by the step's first op. The newest step's is the one that Another arrangement replaces: any other change
  // is a newer step, and Undo and Redo bring the right one back by themselves.
  const steps = new WeakMap<Op, Dressed>();
  const newest = (): Dressed | undefined => { const op = History.newest(); return op ? steps.get(op) : undefined; };
  const last = (): Dressed | null => { const d = newest(); return d && d.levelId === state.levelId ? d : null; };
  /** The dressing that the note along the bottom is about. The note goes away as soon as R would do something else, or a message says that nothing was added. */
  let noted: Dressed | null = null;
  /** A banner, which is about the map as it is now: it goes away with the next step. */
  const warn = (message: string) => { const op = History.newest(); kit.toast(message, "warn", () => History.newest() === op); };
  const refuse = (message: string) => { noted = null; warn(message); };
  const theme = () => DRESS_THEMES.find((t) => t.id === state.dressThemeId) || DRESS_THEMES[0];
  const kind = () => SCATTER_KINDS.find((k) => k.id === state.scatterKindId) || SCATTER_KINDS[0];
  const takeSeed = () => { const s = state.dressSeed || newSeed(); state.dressSeed = ""; return s; };

  /** Take some objects off the level and put others on it, as one undo step. */
  function commit(label: string, off: MapObject[], on: MapObject[], dressedAt?: CellPos) {
    const L = level(), ids = new Map(newest()?.ids), ops: Op[] = [], exec = (op: Op) => { ops.push(op); History.exec(state.map, op); };
    History.begin(label);
    for (const o of off) exec({ t: "obj", L: L.id, id: o.id, idx: L.objects.indexOf(o), a: clone(o), b: null });
    for (const o of on) exec({ t: "obj", L: L.id, id: o.id, idx: L.objects.length, a: null, b: clone(o) });
    if (!History.commit()) return;
    if (dressedAt) {
      for (const o of off) ids.delete(o.id);
      for (const o of on) ids.set(o.id, theme().id);
      steps.set(ops[0], { levelId: L.id, at: dressedAt, themeId: theme().id, ids, time: performance.now() });
    }
    kit.changed();
  }

  /* ---- dress a room ---- */
  let seen: { op: Op | null; level: Level; room: Room; edges: Overlay["edges"]; at: CellPos } | null = null;
  /** The room under the pointer. It is kept while the pointer stays in it and the map stays as it is; in an open cave it goes along with the pointer. */
  function roomUnder(h: CellPos) {
    const L = level(), op = History.newest();
    if (!seen || seen.op !== op || seen.level !== L || (seen.room.cutOff ? seen.at.x !== h.x || seen.at.y !== h.y : !seen.room.cells.some((c) => c.x === h.x && c.y === h.y))) {
      const room = roomAt(L, h.x, h.y);
      seen = { op, level: L, room, edges: outline(room.cells), at: { x: h.x, y: h.y } };
    }
    return seen;
  }
  function whyNothing(room: Room): string {
    const L = level(), holds = room.cells.filter((c) => canHold(getCell(L, c.x, c.y)!)), here = L.objects.filter((o) => room.cells.some((c) => covers(o, c)));
    if (!holds.length) return "Nothing can stand on this floor. It is water, a swamp, or a place that nobody can\u00a0walk.";
    if (holds.every((c) => here.some((o) => covers(o, c)))) return "Something stands on every square of this room already, so nothing was\u00a0added.";
    if (here.some((o) => theme().rules.some((r) => r.ids.includes(o.typeId)))) return "This room already has its share of " + theme().name.toLowerCase() + " things, so nothing was\u00a0added.";
    return "Nothing was added. More things here would block a door or a way\u00a0through.";
  }
  /** The words that offer R, when the room has another arrangement. */
  function offer(seed: string): string {
    const d = last()!;
    d.next = other(d, tries(seed + "/next"), 0)?.seed;
    return d.next ? " R\u00a0tries another\u00a0arrangement." : "";
  }
  function say(n: number, seed: string) {
    const d = noted = last();
    kit.toast(theme().name + ": " + n + (n === 1 ? " thing" : " things") + " added." + offer(seed), undefined, () => noted === d && last() === d && state.mode === "2d" && state.tool === "object" && state.objectMode === "dress" && !state.selection);
  }
  function fill(h: Hover) {
    const L = level(), at = { x: h.cx, y: h.cy };
    if (!getCell(L, at.x, at.y)) { refuse("There is no floor here. Click inside a\u00a0room."); return; }
    const before = last(), { room } = roomUnder(at), same = !!before && room.cells.some((c) => c.x === before.at.x && c.y === before.at.y);
    if (same && performance.now() - before!.time < TWICE_MS) return;
    const seed = takeSeed(), { objects, cutOff } = dressRoom(state.map, L.id, at.x, at.y, theme().id, seed, { density: state.dressDensity });
    if (!objects.length) { refuse(whyNothing(room) + (same ? offer(seed) : "")); return; }
    commit("Dress a room", [], objects, at);
    say(objects.length, seed);
    if (cutOff) warn("This place is open or very large, so only the part within " + Math.ceil(OPEN_RADIUS) * state.map.gridFeetPerCell + " feet of your click was filled. Click farther on to fill\u00a0more.");
  }
  const tries = (seed: string) => Array.from({ length: 12 }, (_, k) => seed + "/" + k);
  /** Another arrangement for a dressing: what goes, and what comes. It is the first try in which enough of the things moved, or else the one that differs most.
   *  When a room was clicked more than once, the pieces of all of those clicks go. On open ground, those of the patch around the last click go, and the rest stays. */
  function other(old: Dressed, seeds: string[], enough = 0.25): { seed: string; off: MapObject[]; on: MapObject[] } | null {
    const L = level(), has = new Set(roomAt(L, old.at.x, old.at.y).cells.map((c) => c.x + "," + c.y));
    const inside = (o: MapObject) => { const [w, h] = effSize(o); for (let y = o.y; y < o.y + h; y++) for (let x = o.x; x < o.x + w; x++) if (!has.has(x + "," + y)) return false; return true; };
    const off = L.objects.filter((o) => old.ids.get(o.id) === old.themeId && inside(o)), was = new Set(off.map(look));
    const without = { ...state.map, levels: state.map.levels.map((l) => (l === L ? { ...L, objects: L.objects.filter((o) => !off.includes(o)) } : l)) };
    let best: { seed: string; off: MapObject[]; on: MapObject[] } | null = null, most = 0;
    for (const seed of seeds.slice(0, Math.max(3, Math.ceil(2400 / has.size)))) { // a large hall takes longer for each try
      const on = dressRoom(without, L.id, old.at.x, old.at.y, theme().id, seed, { density: state.dressDensity }).objects;
      const stay = on.filter((o) => was.has(look(o))).length, size = Math.max(on.length, off.length), moved = (size - stay) / size;
      if (on.length && moved > most) { best = { seed, off, on }; most = moved; }
      if (most && most >= enough) break;
    }
    return best;
  }
  /** Put a new arrangement in place of the last one: a step of its own, so that Undo goes back to the arrangement before it. */
  function again() {
    const old = last();
    if (!old) { refuse("Click a room first. Another arrangement replaces the last one, while nothing else has\u00a0changed."); return; }
    const seed = takeSeed(), got = other(old, tries(seed)) || (old.next ? other(old, [old.next]) : null);
    if (!got) { refuse("Nothing else fits this room, so it stays as it\u00a0is."); return; }
    commit("Another arrangement", got.off, got.on, old.at);
    say(got.on.length, seed);
  }

  /* ---- scatter ---- */
  function brush(d: ScatterDrag, x: number, y: number) {
    const L = level(), n = state.scatterSize, off = Math.floor((n - 1) / 2);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const c = { x: x - off + i, y: y - off + j }; if (inBounds(L, c.x, c.y)) d.cells.set(c.y * L.width + c.x, c); }
  }
  function start(h: Hover, erase: boolean): ScatterDrag {
    const d: ScatterDrag = { type: "scatter", cells: new Map(), x: h.cx, y: h.cy, erase };
    brush(d, h.cx, h.cy);
    return d;
  }
  function pull(d: ScatterDrag, h: Hover) { // a fast drag leaves no gaps
    const n = Math.max(Math.abs(h.cx - d.x), Math.abs(h.cy - d.y));
    for (let i = 1; i <= n; i++) brush(d, Math.round(d.x + (h.cx - d.x) * i / n), Math.round(d.y + (h.cy - d.y) * i / n));
    d.x = h.cx; d.y = h.cy;
  }
  /** The stroke is over: scatter once over all of its squares, or with Alt take what is scattered there away. */
  function drop(d: ScatterDrag) {
    const L = level(), k = kind(), cells = [...d.cells.values()], name = k.name.toLowerCase();
    const same = L.objects.filter((o) => k.ids.includes(o.typeId) && cells.some((c) => covers(o, c)));
    if (d.erase) { commit("Take away " + name, same, []); return; }
    const on = scatterDecor(state.map, L.id, cells, k.id, takeSeed(), state.dressDensity);
    if (on.length) { commit("Scatter " + name, [], on); return; }
    const floor = cells.filter((c) => { const q = getCell(L, c.x, c.y); return q && canHold(q); });
    if (!cells.length) return;
    warn(!floor.length ? "Nothing was scattered. There is no floor here that can hold\u00a0it." : same.length ? "These squares already have their share of\u00a0" + name + "."
      : floor.every((c) => L.objects.some((o) => covers(o, c))) ? "Nothing was scattered. Something stands on every one of these\u00a0squares." : k.walls ? k.name + " hang on walls. Drag along a\u00a0wall." : "Nothing was scattered. There is no room for " + name + "\u00a0here.");
  }

  return {
    last: () => !!last(), fill, again, start, pull, drop,
    show(ov, h, d, alt) {
      const n = state.scatterSize, off = Math.floor((n - 1) / 2);
      if (state.objectMode === "scatter") {
        if (d) ov.squares = { cells: [...d.cells.values()].filter((c) => getCell(level(), c.x, c.y)), erase: d.erase }; // bare rock takes nothing
        if (h) ov.brush = { x: h.cx - off, y: h.cy - off, n, erase: d ? d.erase : alt };
      } else if (h && !d && h.inside && getCell(level(), h.cx, h.cy)) {
        const r = roomUnder({ x: h.cx, y: h.cy }), fresh = last();
        ov.edges = r.edges;
        if (!fresh || !r.room.cells.some((c) => c.x === fresh.at.x && c.y === fresh.at.y)) ov.squares = { cells: r.room.cells, erase: false }; // no tint over a room that was just dressed: the DM is looking at it
      }
    },
  };
}

export { createDressTool };
