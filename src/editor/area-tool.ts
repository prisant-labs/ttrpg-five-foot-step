import { cutArea, eraseArea, leads, moveArea, pieceIsEmpty, stampArea, turnPiece, type Origin, type Piece, type Stamped } from "../core/area";
import { History } from "../core/history";
import { CATALOG_BY_ID, cellsEqual, clamp, edgeKey, edgesEqual, effSize, isAutoLabel } from "../core/model";
import { makePersonal, PERSONAL_MAX_SIDE, readPiece, writeLibrary } from "../core/personal";
import type { Cell, Level, MapObject, Op } from "../core/types";
import type { AreaClip, AreaTool, CellPos, Drag, EditorState, Hover, Selection } from "./types";

/* ======================================================================
   SECTION: AREA TOOL
   The Area half of the Select tool: mark a rectangle of squares, then move,
   turn, copy, cut, paste, duplicate or delete it as one thing. The ops come
   from src/core/area.ts, and each action is one undo step.

   While an area stays selected it floats. Every move, nudge and turn starts
   again from the map as it was before the first one (a Run), so that an area
   that passes over a room does not wipe it out, and four turns change nothing.
   Each step still takes back exactly one press, and the area floats on after it.
   ====================================================================== */

type AreaSelection = Extract<Selection, { kind: "area" }>;
type AreaDrag = Extract<Drag, { type: "mark" | "area" }>;
/** What the tool needs from the editor. toast and confirmBox are UI's. */
interface AreaKit {
  state: EditorState; level(): Level;
  /** After a change of the map. */
  changed(): void;
  /** How many ops were applied so far, so that a Run can tell whether anything else changed the map. */
  applied(): number;
  select(sel: Selection | null): void;
  /** Show the Select tool with Area on. */
  showArea(): void;
  /** The square in the middle of the window. */
  middle(): CellPos;
  /** holds: false once a banner is no longer true, and then it goes away. again: told before, so an error that is still on screen stays. */
  toast(message: string, kind?: "error" | "warn", holds?: () => boolean, again?: boolean): void;
  confirmBox(title: string, message: string, yes: string, onYes: () => void, loses?: boolean): void;
}
/** A floor note, and the square it was on. */
interface Note { text: string; at: string }
/** An area in one place. ops: what brings it there. under: what it lies on that the DM would miss (missed). notes: the floor notes that its own notes replaced. news: the message that names them, what was left out and which creatures got another number, or "". */
interface Laid { ops: Op[]; under: MapObject[]; notes: Note[]; leftOut: Stamped["leftOut"]; news: string }
/** The steps made with one floating area. ops: what they changed all together. make: the same for another place, asked for while the map is as it was before them.
    want: where the DM put it, which a turn at the map's edge may not reach. Each step makes a new Run and leaves the old one as it is, because Undo goes back to it. */
interface Run extends Laid { sel: AreaSelection; applied: number; turns: number; want: CellPos; pieces: Piece[]; stairs: MapObject[]; make(at: CellPos, turns: number): Laid }
/** The marked area on one side of a step. run: null when it was not floating. */
interface Side { sel: AreaSelection | null; run: Run | null }
interface AreaStep { levelId: string; undo: Side; redo: Side }

/** "Stairs down, 2 x Ladder". */
function nameList(objects: { typeId: string }[]): string {
  const n = new Map<string, number>();
  for (const o of objects) { const name = CATALOG_BY_ID[o.typeId]?.name || "Unknown object"; n.set(name, (n.get(name) || 0) + 1); }
  return [...n].map(([name, k]) => (k > 1 ? k + " x " : "") + name).join(", ");
}
/** "4 x 3 squares", or "1 square". */
const squares = (w: number, h: number) => (w * h === 1 ? "1 square" : w + " x " + h + " squares");
/** "A, B and C", with "and 4 more" for what is not listed. */
const andList = (names: string[], more: string) => { const all = more ? [...names, more] : names; return all.length > 1 ? all.slice(0, -1).join(", ") + " and " + all[all.length - 1] : all.join(""); };

/* ---- what the DM would miss ----
   An area replaces what it lands on. The DM sees that floor and furniture go, and expects it. Stairs, a creature, or a label somebody wrote is another matter. */
const isMissed = (o: MapObject) => leads(o) || !!o.props.label.trim() || !!CATALOG_BY_ID[o.typeId]?.creature;
/** "goblins", "dire wolves", "swarms of rats". */
function several(name: string): string {
  const s = name.toLowerCase();
  if (s.endsWith("folk")) return s;
  return s.startsWith("swarm of ") ? "swarms" + s.slice(5) : s.endsWith("wolf") ? s.slice(0, -1) + "ves" : s.replace(/([^aeiou])y$/, "$1ie") + "s";
}
const short = (text: string) => (text.length > 24 ? text.slice(0, 23).trim() + "…" : text);
/** The floor notes that are gone after the ops. A note that stays, or that the area moves or brings along again, is not gone. */
function lostNotes(ops: Op[]): Note[] {
  const read = (cell: Cell | null) => cell?.note.replace(/\s+/g, " ").trim() || "", old: Note[] = [], now: string[] = [];
  for (const op of ops) if (op.t === "cell" && read(op.a) !== read(op.b)) { if (read(op.a)) old.push({ text: read(op.a), at: op.x + "," + op.y }); now.push(read(op.b)); }
  return old.filter(({ text }) => { const i = now.indexOf(text); if (i >= 0) now.splice(i, 1); return i < 0; });
}
/** Their names: the stairs, then up to three of the others, such as "Ladder, Grik the Sly, 3 goblins and 4 more". What the DM named goes first and by that name. Other creatures go by kind.
    The notes come after them: two by what they say, or one and the number of the others. */
function missedNames(objects: MapObject[], notes: Note[]): string {
  const stairs = objects.filter(leads), groups = new Map<string, { own: boolean; n: number; one: string; many(n: number): string }>();
  for (const o of objects) {
    if (leads(o)) continue;
    const label = o.props.label.trim(), own = !!label && !isAutoLabel(o.typeId, label), kind = CATALOG_BY_ID[o.typeId]?.name, name = own ? short(label) : label || kind;
    const key = own ? "own " + label : o.typeId, g = groups.get(key);
    if (g) g.n++; else groups.set(key, { own, n: 1, one: name, many: (n) => (own ? n + " x " + name : n + " " + several(kind)) });
  }
  const said = new Map<string, number>();
  for (const { text } of notes) said.set(text, (said.get(text) || 0) + 1);
  const note = [...said].map(([text, n]) => (n > 1 ? n + " notes" : "the note") + " “" + short(text) + "”");
  if (note.length > 2) note.splice(1, note.length, notes.length - said.get(notes[0].text)! + " other notes");
  const list = [...groups.values()].sort((a, b) => Number(b.own) - Number(a.own)), more = list.slice(3).reduce((n, g) => n + g.n, 0);
  return andList([...(stairs.length ? [nameList(stairs)] : []), ...list.slice(0, 3).map((g) => (g.n > 1 ? g.many(g.n) : g.one)), ...note], more ? more + " more" : "");
}
const like = (o: MapObject) => o.typeId + JSON.stringify(o.props);
/** What a move or a stamp takes away that the DM would miss. Not what the area brings along again: a copy of a room, laid over that room, has the same chest. own: the area's own stairs, which the question has named. */
function missed({ removed, ops }: Stamped, own: MapObject[] = []): MapObject[] {
  const mine = new Set(own.map((o) => o.id)), brought = ops.flatMap((op) => (op.t === "obj" && op.b && !op.a ? [like(op.b)] : []));
  return removed.filter((o) => {
    if (mine.has(o.id) || !isMissed(o)) return false;
    const i = brought.indexOf(like(o));
    if (i >= 0) brought.splice(i, 1);
    return i < 0;
  });
}
const idsOf = (objects: MapObject[]) => objects.map((o) => o.id).join();
/** Whether the message about one place is true of the other as well. */
const sameNews = (a: Laid, b: Laid) => a.news === b.news && idsOf(a.under) === idsOf(b.under) && JSON.stringify(a.notes) === JSON.stringify(b.notes);
/** "Goblin 1 is now Goblin 4, because the old number is taken." copy: the one with the old number is not gone. */
function renamedSay(renamed: [string, string][], copy: boolean): string {
  const more = renamed.length - 3;
  return (copy ? "In the copy, " : "") + andList(renamed.slice(0, 3).map(([was, is]) => was + " is now " + is), more > 0 ? more + " more have new numbers" : "") + ", because the old " + (renamed.length > 1 ? "ones are" : "number is") + "\u00a0taken.";
}
/** own: the area's own stairs. numbers: the sentence about new numbers, or "". One message for it all: a second one would take the first one's place. */
function laidBy(made: Stamped, own: MapObject[], numbers: string): Laid {
  const { ops, leftOut } = made, under = missed(made, own), notes = lostNotes(ops), gone = under.length + notes.length;
  const news = [leftOut.length ? "Left out, because the level ends there: " + nameList(leftOut) + "." : "", gone ? "Removed where the area landed: " + missedNames(under, notes) + ". Undo brings " + (gone === 1 ? "it" : "them") + "\u00a0back." : "", numbers];
  return { ops, under, notes, leftOut, news: news.filter(Boolean).join(" ") };
}

/** How far the objects of a piece stick out past it, on each side. */
function overhang(piece: Piece) {
  const out = { left: 0, top: 0, right: 0, bottom: 0 };
  for (const o of piece.objects) {
    const [w, h] = effSize(o);
    out.left = Math.max(out.left, -o.x); out.top = Math.max(out.top, -o.y); out.right = Math.max(out.right, o.x + w - piece.w); out.bottom = Math.max(out.bottom, o.y + h - piece.h);
  }
  return out;
}
/** Whether an object covers a square of the w by h rectangle at `at`. */
function covered(o: MapObject, at: CellPos, w: number, h: number): boolean {
  const [ow, oh] = effSize(o);
  return o.x < at.x + w && o.x + ow > at.x && o.y < at.y + h && o.y + oh > at.y;
}
/** The place nearest to `want` where the piece and everything that sticks out of it is on the level, or null when there is none. */
function roomFor(level: Level, piece: Piece, want: CellPos): CellPos | null {
  const o = overhang(piece), x1 = level.width - piece.w - o.right, y1 = level.height - piece.h - o.bottom;
  return x1 < o.left || y1 < o.top ? null : { x: clamp(want.x, o.left, x1), y: clamp(want.y, o.top, y1) };
}

const inverse = (op: Op): Op => Object.assign({}, op, { a: op.b, b: op.a }) as Op;
/** One step that takes back `old` and does `next`. A square, an edge or an object that both touch gets one op, or none when it ends as it is now, so that a held arrow key does not fill the history. */
function follow(old: Op[], next: Op[]): Op[] {
  const places = new Map<string, Op>(), out: Op[] = [];
  const times = (ops: Op[]) => { const n = new Map<string, number>(); for (const op of ops) if (op.t === "obj") n.set(op.id, (n.get(op.id) || 0) + (op.a && op.b ? 1 : 2)); return n; };
  const was = times(old), will = times(next), alone = (id: string) => was.get(id) === 1 && will.get(id) === 1; // only moved, both times: its place in the list does not change
  for (const op of [...old.slice().reverse().map(inverse), ...next]) {
    if (op.t === "obj" && !alone(op.id)) { out.push(op); continue; }
    const k = op.t === "obj" ? op.id : op.t === "cell" ? op.x + "," + op.y : op.t === "edge" ? edgeKey(op.x, op.y, op.side) + "|" : "", prev = places.get(k);
    places.set(k, prev ? Object.assign({}, prev, { b: op.b }) as Op : op);
  }
  for (const op of places.values()) if (op.t === "cell" ? !cellsEqual(op.a, op.b) : op.t === "edge" ? !edgesEqual(op.a, op.b) : op.t === "obj" && JSON.stringify(op.a) !== JSON.stringify(op.b)) out.push(op);
  return out;
}

function createAreaTool(kit: AreaKit): AreaTool {
  const { state, level } = kit;
  let run: Run | null = null;
  // The area before and after each step, by the step's first op: Undo and Redo hand the same op back (noteOp), and the outline goes along.
  // So does the run: without it, the next move would take away what the area was standing on.
  const steps = new WeakMap<Op, AreaStep>();
  let met: AreaStep | null = null;
  /** Where the objects of a clip came from that was cut, not copied. */
  const cuts = new WeakMap<AreaClip, Origin>();

  const current = (): AreaSelection | null => (state.selection?.kind === "area" ? state.selection : null);
  const rectAt = (at: CellPos, p: Piece): AreaSelection => ({ kind: "area", x0: at.x, y0: at.y, x1: at.x + p.w - 1, y1: at.y + p.h - 1 });
  /** The area that is afloat after the newest step. */
  const afloat = () => { const op = History.newest(); return op && steps.get(op)?.redo.run; };
  /** A banner about the map as it is now: it goes away with the next step. about: it is the news of this area, so it stays while the area moves on and the news is
      the same (make tells one area from another: all of its runs share it). With an arrow key held down, the DM would not see it otherwise. */
  function warn(message: string, about?: Run, again?: boolean) {
    const op = History.newest();
    kit.toast(message, "warn", () => { if (History.newest() === op) return true; const now = about && afloat(); return !!now && now.make === about.make && sameNews(now, about); }, again);
  }
  /** A message, not a question: it would come up in the middle of a drag or a held arrow key. */
  const tellNews = (r: Run | null, again?: boolean) => { if (r?.news) warn(r.news, r, again); };
  /** The run of the selected area, or null when something else has changed the map or the selection since. */
  const floating = (): Run | null => (run && run.sel === current() && run.applied === kit.applied() ? run : null);
  function runOf(sel: AreaSelection): Run {
    const now = floating();
    if (now) return now;
    const { piece, leftOut } = cutArea(level(), sel)!;
    return (run = { sel, applied: kit.applied(), ops: [], under: [], notes: [], leftOut: [], news: "", turns: 0, want: { x: sel.x0, y: sel.y0 }, pieces: [piece], stairs: leftOut, make: (at, turns) => laidBy(moveArea(state.map, level(), sel, at, turns), leftOut, "") });
  }
  /** The run's piece after so many quarter turns. */
  function turned(r: Run, turns: number): Piece {
    const t = ((turns % 4) + 4) % 4;
    for (let i = r.pieces.length; i <= t; i++) r.pieces.push(turnPiece(r.pieces[i - 1]));
    return r.pieces[t];
  }
  /** Select the area of one side of a step. If it was floating there, it floats on. */
  function show({ sel, run: r }: Side) {
    kit.select(sel);
    run = r && Object.assign({}, r, { applied: kit.applied() });
  }
  /** Do the ops as one undo step, and leave the area as `to` says. from: its run before the step. */
  function commit(label: string, ops: Op[], from: Run | null, to: Run | null) {
    const undo = { sel: current(), run: from }, redo = { sel: to && to.sel, run: to };
    if (ops.length) { // none for an empty area: only the outline moves
      History.begin(label);
      for (const op of ops) History.exec(state.map, op);
      History.commit();
      steps.set(ops[0], { levelId: state.levelId, undo, redo });
      state.selection = redo.sel;
      kit.changed();
    }
    show(redo);
  }
  /** Move the area on from where it is. to: its next place and turn. */
  function shift(label: string, to: (r: Run) => { want: CellPos; turns: number }, agreed = false) {
    const sel = current();
    if (!sel) return;
    const r = runOf(sel), { want, turns } = to(r), piece = turned(r, turns), at = roomFor(level(), piece, want);
    if (!at) { warn("There is no room to " + (label === "Turn area" ? "turn" : "move") + " this area on this\u00a0level."); return; }
    if (at.x === sel.x0 && at.y === sel.y0 && turns === r.turns) return;
    const own = agreed ? [] : r.stairs.filter((o) => level().objects.some((q) => q.id === o.id)); // still there, so this step would remove them
    if (own.length) {
      askStairs(own, label === "Turn area" ? "Turn the area without its\u00a0stairs?" : "Move the area without its\u00a0stairs?", label === "Turn area" ? "Turn it" : "Move it", () => { if (run === r && current() === sel) shift(label, to, true); });
      return;
    }
    let made: Laid;
    if (r.ops.length) { // back to the map before the run, to work out the ops for the new place, and forth again
      History.begin(label);
      for (let i = r.ops.length - 1; i >= 0; i--) History.exec(state.map, inverse(r.ops[i]));
      try { made = r.make(at, turns); } finally { History.cancel(state.map); }
    } else made = r.make(at, turns);
    const next: Run = Object.assign({}, r, made, { sel: rectAt(at, piece), turns, want: label === "Turn area" ? r.want : at });
    commit(label, follow(r.ops, made.ops), r, next);
    if (!sameNews(next, r)) tellNews(next);
  }
  /** Stairs and ladders lead to another level, so an area leaves them behind. Never without a word. */
  function askStairs(stairs: MapObject[], title: string, yes: string, go: () => void) {
    const one = stairs.length === 1;
    kit.confirmBox(title, (one ? "This leads" : "These lead") + " to another level and cannot go along: " + nameList(stairs) + ". " + (one ? "It" : "They") + " will be removed. Undo brings " + (one ? "it" : "them") + "\u00a0back.", yes, go, true);
  }

  /** What a copy of the area holds, checked by the core's own reader, or null after a message. */
  function take(what: "copied" | "saved") {
    const sel = current(), got = sel && cutArea(level(), sel);
    if (!got) return null;
    const { piece, leftOut } = got, nothing = "Nothing was " + what + ". ";
    if (pieceIsEmpty(piece)) { warn(nothing + (leftOut.length ? "Stairs and ladders lead to another level, so they stay where they\u00a0are." : "This area is\u00a0empty.")); return null; }
    if (piece.w > PERSONAL_MAX_SIDE || piece.h > PERSONAL_MAX_SIDE) { warn(nothing + "This area is " + piece.w + " by " + piece.h + " squares, and " + PERSONAL_MAX_SIDE + " by " + PERSONAL_MAX_SIDE + " is the\u00a0most."); return null; }
    const made = makePersonal(piece, "Area");
    if (!made.ok) { warn(nothing + made.reason); return null; }
    return { prebuilt: made.prebuilt, leftOut };
  }
  function copy() {
    const got = take("copied");
    if (!got) return null;
    const { x0, y0 } = current()!, { prebuilt, leftOut } = got, clip: AreaClip = { piece: prebuilt, text: writeLibrary({ prebuilts: [prebuilt], unread: [] }), levelId: state.levelId, x: x0, y: y0 };
    state.areaClip = clip; state.clipboard = null;
    return { text: clip.text, say: squares(prebuilt.w, prebuilt.h) + (leftOut.length ? ", without the stairs" : "") };
  }
  /** Empty the area. False when nothing was in it. */
  function erase(label: string): boolean {
    const sel = current();
    if (!sel) return false;
    const stairs = cutArea(level(), sel)!.leftOut, ops = eraseArea(state.map, level(), sel);
    commit(label, ops, floating(), null);
    if (stairs.length && label === "Delete area") warn("Deleted the area and its stairs. Undo brings them\u00a0back."); // "Players now see…" would write over a passing note
    return ops.length > 0;
  }
  function cut(taken: (copied: { text: string; say: string }) => void) {
    const sel = current(), stairs = sel && cutArea(level(), sel)!.leftOut;
    const go = () => {
      const copied = current() === sel && copy(), L = level();
      if (!copied) return;
      cuts.set(state.areaClip!, { ids: cutArea(L, sel!)!.ids, list: L.objects.map((o) => o.id) });
      erase("Cut area"); taken(copied);
    };
    if (stairs?.length) askStairs(stairs, "Cut the area without its\u00a0stairs?", "Cut it", go); else if (sel) go();
  }
  /** Where a clip was cut from, while its objects are nowhere on the map: a paste then brings the same ones back. After that, or when Undo has brought them back, a paste is a copy. On another map it always is. */
  function originOf(clip: AreaClip): Origin | undefined {
    const from = cuts.get(clip), { levels } = state.map, ids = new Set(from?.ids);
    return levels.some((L) => L.id === clip.levelId) && !levels.some((L) => L.objects.some((o) => ids.has(o.id))) ? from : undefined;
  }

  /** Lay a copy down and select it, so that it can be moved on at once. False after a message: it did not fit, or not all of it did. origin: it is what was cut (originOf). tell: name the creatures that get another number. */
  function lay(label: string, piece: Piece, want: CellPos, origin?: Origin, tell?: boolean): boolean {
    const L = level();
    if (piece.w > L.width || piece.h > L.height) { warn("Nothing was pasted. The copied area is " + piece.w + " by " + piece.h + " squares, and this level is " + L.width + " by\u00a0" + L.height + "."); return false; }
    const at = roomFor(L, piece, want) || { x: clamp(want.x, 0, L.width - piece.w), y: clamp(want.y, 0, L.height - piece.h) };
    const put = (p: Piece, to: CellPos) => { const made = stampArea(state.map, level(), p, to, origin); return laidBy(made, [], tell && made.renamed.length ? renamedSay(made.renamed, !origin) : ""); };
    const r: Run = Object.assign(put(piece, at), { sel: rectAt(at, piece), applied: 0, turns: 0, want: at, pieces: [piece], stairs: [], make: (to: CellPos, turns: number) => put(turned(r, turns), to) });
    kit.showArea();
    commit(label, r.ops, floating(), r);
    tellNews(r);
    return !r.leftOut.length;
  }
  function paste(text?: string): boolean {
    const own = state.areaClip, h = state.hover;
    let piece: Piece, at: CellPos | null = null, origin: Origin | undefined, tell = true;
    if (text !== undefined && text !== own?.text) {
      const r = readPiece(text); // it may come from anybody
      if (!r.ok) { warn("Nothing was pasted. " + r.reason); return false; }
      piece = r.piece;
    } else if (own) { const by = own.levelId === state.levelId ? 1 : 0; piece = own.piece; at = { x: own.x + by, y: own.y + by }; origin = originOf(own); tell = cuts.has(own); } // another level: the same place, so that floors line up
    else return false;
    if (h && h.inside) at = { x: h.cx, y: h.cy };
    if (!at) { const m = kit.middle(); at = { x: m.x - Math.floor(piece.w / 2), y: m.y - Math.floor(piece.h / 2) }; }
    return lay("Paste area", piece, at, origin, tell);
  }
  /** A copy beside the area, on the first side with room for it: to the right, below, to the left, above. Not over stairs that stick out of the area: a duplicate leaves the area's own where they are. */
  function duplicate() {
    const sel = current(), got = take("copied");
    if (!sel || !got) return;
    const { w, h } = got.prebuilt, L = level();
    const at = [{ x: sel.x1 + 1, y: sel.y0 }, { x: sel.x0, y: sel.y1 + 1 }, { x: sel.x0 - w, y: sel.y0 }, { x: sel.x0, y: sel.y0 - h }].find((p) => { const q = roomFor(L, got.prebuilt, p); return q && q.x === p.x && q.y === p.y && !got.leftOut.some((o) => covered(o, p, w, h)); });
    if (!at) { warn("There is no room beside this area. Copy it, then paste it where you want\u00a0it."); return; }
    if (lay("Duplicate area", got.prebuilt, at) && got.leftOut.length) kit.toast("Duplicated without the stairs.");
  }

  /* ---- the pointer ---- */
  const over = (h: Hover | null): boolean => { const s = current(); return !!s && !!h && h.cx >= s.x0 && h.cx <= s.x1 && h.cy >= s.y0 && h.cy <= s.y1; };
  /** A press inside the area takes hold of it. Anywhere else, or with Shift, it starts a new one. */
  function press(h: Hover, fresh: boolean): AreaDrag {
    const sel = current();
    if (sel && over(h) && !fresh) return { type: "area", startCx: h.cx, startCy: h.cy, at: { x: sel.x0, y: sel.y0 }, piece: turned(runOf(sel), runOf(sel).turns) };
    if (sel) kit.select(null);
    return { type: "mark", wx: h.wx, wy: h.wy };
  }
  function pull(d: AreaDrag, h: Hover) {
    const L = level(), sel = current();
    if (d.type === "area") { if (sel) d.at = roomFor(L, d.piece, { x: sel.x0 + h.cx - d.startCx, y: sel.y0 + h.cy - d.startCy }) || d.at; return; }
    if (!sel && Math.hypot(h.wx - d.wx, h.wy - d.wy) <= 0.25) return; // a click marks nothing
    const x = (v: number) => clamp(Math.floor(v), 0, L.width - 1), y = (v: number) => clamp(Math.floor(v), 0, L.height - 1);
    state.selection = { kind: "area", x0: Math.min(x(d.wx), x(h.wx)), y0: Math.min(y(d.wy), y(h.wy)), x1: Math.max(x(d.wx), x(h.wx)), y1: Math.max(y(d.wy), y(h.wy)) };
  }
  function drop(d: AreaDrag) {
    if (d.type === "mark") { if (current()) kit.select(state.selection); return; }
    shift("Move area", (r) => ({ want: d.at, turns: r.turns }));
  }

  return {
    current, press, pull, drop, over, copy, cut, paste, duplicate,
    remove: () => { erase("Delete area"); },
    turn: () => shift("Turn area", (r) => ({ want: r.want, turns: (r.turns + 1) % 4 })),
    nudge: (dx, dy) => { const s = current(); if (s) shift("Move area", (r) => ({ want: { x: s.x0 + dx, y: s.y0 + dy }, turns: r.turns })); },
    markAll: () => { const L = level(); kit.select({ kind: "area", x0: 0, y0: 0, x1: L.width - 1, y1: L.height - 1 }); },
    toSave: () => take("saved"),
    noteOp: (op) => { met = steps.get(op) || met; },
    afterHistory: (dir) => {
      const s = met; met = null;
      if (s && s.levelId === state.levelId && state.tool === "select" && state.selectArea) { show(s[dir]); tellNews(s[dir].run, true); } // each time: whoever presses Undo wants to know whether it is back
    },
  };
}

export { createAreaTool, nameList, overhang, renamedSay, roomFor, squares };
