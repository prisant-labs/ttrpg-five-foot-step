import { CATALOG_BY_ID, cellsEqual, clampObject, clone, creatureLabel, edgeKey, edgesEqual, edgeValid, effSize, eraseTargets, getCell, getEdge, inBounds, isAutoLabel, isConnector, makeEdge, publicNumbers, setEdge, uid } from "./model";
import type { Cell, Edge, EdgeSide, GridMap, Level, MapObject, Op } from "./types";

/* ======================================================================
   SECTION: AREA (a rectangle of one level, cut out and stamped)
   A piece is a rectangle of a level as plain data: every floor square, every
   edge and every object, whole, counted from the piece's top-left square. The
   recipe language of the prebuilts cannot hold one: it has no window types,
   floor notes, resized objects or extra props.

   Nothing here changes a map or keeps a state. eraseArea, stampArea and
   moveArea give back ops for the map as it is now. The caller runs them in one
   transaction of the History, so that one Undo takes them back.

   To move or turn an area, call moveArea. An eraseArea and then a stampArea is
   a cut and a paste: the creatures are new ones, and can get other numbers,
   unless the stamp is told where they came from (Origin).

   One rule says which objects belong to an area: any that covers at least one
   of its squares, so an object can stick out past the piece. Every function
   here shares it. With a narrower rule, an object across the
   border would stay behind, and a stamp in the same place would delete it.
   ====================================================================== */

/** Any two opposite corner squares of an area, both inside it. */
interface Rect { x0: number; y0: number; x1: number; y1: number }
/** An object of a piece. It gets an id when it is stamped. */
type PieceObject = Omit<MapObject, "id">;
/** cells[y][x], where null is empty space and leaves the square under it alone. Edges run to x = w (side "w") and y = h (side "n"): the right and bottom border. */
interface Piece { w: number; h: number; cells: (Cell | null)[][]; edges: Edge[]; objects: PieceObject[] }
/** ids: the objects of the piece, now on the level. removed: the objects that stood in the way, and the stairs of a moved area. leftOut: objects of the piece that would stick out past the level. */
interface Stamped { ops: Op[]; ids: string[]; removed: MapObject[]; leftOut: PieceObject[] }
/** What a stamp of cut objects needs to bring the same ones back. ids: theirs, in the order of piece.objects. list: every id on the level before the cut, in the order of its list. */
interface Origin { ids: string[]; list: string[] }

const byPlace = (a: Edge, b: Edge): number => a.y - b.y || a.x - b.x || (a.side < b.side ? -1 : a.side > b.side ? 1 : 0);

/** The rectangle in reading order and inside the level, or null when no square of it is. */
function clip(level: Level, r: Rect): Rect | null {
  const x0 = Math.max(0, Math.min(r.x0, r.x1)), x1 = Math.min(level.width - 1, Math.max(r.x0, r.x1));
  const y0 = Math.max(0, Math.min(r.y0, r.y1)), y1 = Math.min(level.height - 1, Math.max(r.y0, r.y1));
  return x0 <= x1 && y0 <= y1 ? { x0, y0, x1, y1 } : null;
}
/** Whether an object covers a square that `has` accepts. */
function covers(o: PieceObject, has: (x: number, y: number) => boolean): boolean {
  const [w, h] = effSize(o);
  for (let y = o.y; y < o.y + h; y++) for (let x = o.x; x < o.x + w; x++) if (has(x, y)) return true;
  return false;
}
/** Whether it leads to another object. A linked object of an unknown type is a newer build's connector. */
const leads = (o: MapObject): boolean => isConnector(o) || !!o.props.linkedObjectId || !!o.props.linkedLevelId;
/** The objects that belong to an area. */
const within = (level: Level, r: Rect): MapObject[] => level.objects.filter((o) => covers(o, (x, y) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1));
/** Whether the loader of maps would leave the object where it is. One that is larger than the level may stick out, from the first row or column. */
function fits(level: Level, o: MapObject): boolean { const c = clampObject(level, Object.assign({}, o)); return c.x === o.x && c.y === o.y; }
/** The same kind of object in the same place. */
const twins = (a: MapObject, b: MapObject): boolean => a.typeId === b.typeId && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && a.rotation === b.rotation;
/** Two objects are twins exactly when these are equal. A stamp looks thousands of objects up by it. */
const twinKey = (o: MapObject): string => [o.typeId, o.x, o.y, o.w, o.h, o.rotation].join("|");
const labelKey = (o: MapObject): string => typeof o.props.label + "|" + o.props.label;
/** Every edge position of a w by h area, its right and bottom border too. */
function eachEdge(w: number, h: number, fn: (x: number, y: number, side: EdgeSide) => void) {
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) { if (x < w) fn(x, y, "n"); if (y < h) fn(x, y, "w"); }
}

/** A copy of an area, or null when the rectangle lies off the level. ids: its objects, in the order of piece.objects. Stairs, ladders and other ways between
    levels are not in it, because a copy would lead nowhere: leftOut lists them, so that the editor can say so. */
function cutArea(level: Level, rect: Rect): { piece: Piece; ids: string[]; leftOut: MapObject[] } | null {
  const r = clip(level, rect);
  if (!r) return null;
  const { x0, y0, x1, y1 } = r, w = x1 - x0 + 1, h = y1 - y0 + 1, piece: Piece = { w, h, cells: [], edges: [], objects: [] }, ids: string[] = [], leftOut: MapObject[] = [];
  for (let y = y0; y <= y1; y++) piece.cells.push(clone(level.cells[y].slice(x0, x1 + 1)));
  eachEdge(w, h, (x, y, side) => { const e = getEdge(level, x0 + x, y0 + y, side); if (e) piece.edges.push(Object.assign({}, e, { x, y })); });
  piece.edges.sort(byPlace);
  for (const o of within(level, r)) {
    if (leads(o)) { leftOut.push(clone(o)); continue; }
    const { id, ...q } = clone(o);
    q.x -= x0; q.y -= y0; piece.objects.push(q); ids.push(id);
  }
  return { piece, ids, leftOut };
}
const pieceIsEmpty = (p: Piece): boolean => !p.edges.length && !p.objects.length && p.cells.every((row) => row.every((c) => !c));

/** One quarter turn clockwise. Four of them give the same piece back. */
function turnPiece(p: Piece): Piece {
  const cells: (Cell | null)[][] = [];
  for (let y = 0; y < p.w; y++) { const row: (Cell | null)[] = []; for (let x = 0; x < p.h; x++) row.push(clone(p.cells[p.h - 1 - x][y])); cells.push(row); }
  const edges = p.edges.map((e): Edge => Object.assign({}, e, e.side === "n" ? { x: p.h - e.y, y: e.x, side: "w" as const } : { x: p.h - e.y - 1, y: e.x, side: "n" as const })).sort(byPlace);
  const objects = p.objects.map((o) => { const [, eh] = effSize(o), q = clone(o); q.x = p.h - o.y - eh; q.y = o.x; q.rotation = (o.rotation + 90) % 360; return q; });
  return { w: p.h, h: p.w, cells, edges, objects };
}

/** Deletes objects as ops. It follows the lists as the ops will change them, because a delete carries the object's place in the list at that moment. */
function remover(map: GridMap, ops: Op[]) {
  const lists = new Map(map.levels.map((L) => [L.id, L.objects.slice()]));
  return (level: Level, id: string) => {
    const list = lists.get(level.id)!, o = list.find((q) => q.id === id)!;
    if (o.props.linkedObjectId) for (const [L, others] of lists) { // the other end of the stairs must not point at nothing
      const i = others.findIndex((q) => q.id === o.props.linkedObjectId), a = others[i];
      if (!a || a.props.linkedObjectId !== id) continue;
      const b = clone(a); b.props.linkedLevelId = null; b.props.linkedObjectId = null;
      ops.push({ t: "obj", L, id: a.id, idx: null, a: clone(a), b }); others[i] = b;
    }
    const idx = list.findIndex((q) => q.id === id);
    ops.push({ t: "obj", L: level.id, id, idx, a: clone(list[idx]), b: null }); list.splice(idx, 1);
  };
}

/** Ops that empty an area. As with the Erase tool, a wall on the border stays when floor outside the area still needs it. Unlike cutArea, this takes the
    stairs too, and frees the other end of each. */
function eraseArea(map: GridMap, level: Level, rect: Rect): Op[] {
  const r = clip(level, rect), ops: Op[] = [];
  if (!r) return ops;
  const remove = remover(map, ops), gone = eraseTargets(level, r, "all");
  for (const o of within(level, r)) remove(level, o.id);
  for (const { x, y, side } of gone.edges) ops.push({ t: "edge", L: level.id, x, y, side, a: clone(getEdge(level, x, y, side)), b: null });
  for (const { x, y } of gone.cells) ops.push({ t: "cell", L: level.id, x, y, a: clone(getCell(level, x, y)), b: null });
  return ops;
}

/** Gives a creature that comes with a piece another number when the level already has its label, or shows the players that number for a creature the DM named.
    Any other label stays. This is the rule for a copy: a creature that moves keeps its label (moveArea). back: a creature that was cut comes back, and only a label
    that is on the level by now counts as taken: the number a named creature shows may well be the one that the cut set free. Gives each change as [old label, new label]. */
function renumber(level: Level, kept: MapObject[], coming: MapObject[], back: boolean): [string, string][] {
  const key = (typeId: string, label: string) => typeId + "|" + label, labels = new Set(kept.map((o) => key(o.typeId, o.props.label))), taken = new Set(labels), out: [string, string][] = [];
  for (const [o, n] of publicNumbers({ objects: kept })) if (n) taken.add(key(o.typeId, CATALOG_BY_ID[o.typeId].name + " " + n));
  const clashes = (o: MapObject) => isAutoLabel(o.typeId, o.props.label) && (back ? labels : taken).has(key(o.typeId, o.props.label)), changed = coming.filter(clashes);
  const stay = coming.filter((o) => !clashes(o)), after = Object.assign({}, level, { objects: [...kept, ...stay] }), next = new Map<string, number>(); // creatureLabel reads every creature, so it is asked once for each type
  for (const o of stay) taken.add(key(o.typeId, o.props.label));
  for (const o of changed) {
    const name = CATALOG_BY_ID[o.typeId].name + " "; let n = next.get(o.typeId) ?? Number(creatureLabel(after, o.typeId).slice(name.length));
    if (!Number.isSafeInteger(n)) n = 1; // one more than such a number is the same number: take the first free one
    while (taken.has(key(o.typeId, name + n))) n++;
    out.push([o.props.label, name + n]); o.props.label = name + n; next.set(o.typeId, n + 1);
  }
  return out;
}

/** Whether a piece laid at `at` puts floor on a square of the level. */
const floorOf = (level: Level, piece: Piece, at: { x: number; y: number }) => (x: number, y: number): boolean => inBounds(level, x, y) && !!piece.cells[y - at.y]?.[x - at.x];
/** The floor and the edges of a stamp, as ops. */
function layFloor(level: Level, piece: Piece, at: { x: number; y: number }): Op[] {
  const ops: Op[] = [], L = level.id, laid = floorOf(level, piece, at);
  for (let y = at.y; y < at.y + piece.h; y++) for (let x = at.x; x < at.x + piece.w; x++) {
    if (!laid(x, y)) continue;
    const a = clone(getCell(level, x, y)), b = clone(piece.cells[y - at.y][x - at.x])!;
    if (a && !b.note) b.note = a.note;
    if (!cellsEqual(a, b)) ops.push({ t: "cell", L, x, y, a, b });
  }
  const edges = new Map(piece.edges.map((e) => [edgeKey(e.x, e.y, e.side), e]));
  eachEdge(piece.w, piece.h, (px, py, side) => {
    const x = px + at.x, y = py + at.y, e = edges.get(edgeKey(px, py, side));
    if (!edgeValid(level, x, y, side)) return;
    if (!e) {
      const [ox, oy] = side === "n" ? [x, y - 1] : [x - 1, y], here = laid(x, y), there = laid(ox, oy);
      if (!here && !there) return;
      if (!(here && there) && (here ? getCell(level, ox, oy) : getCell(level, x, y))) return;
    }
    const a = clone(getEdge(level, x, y, side)), b = e ? makeEdge(x, y, side, e.type, e.state, e.variant) : null;
    if (!edgesEqual(a, b)) ops.push({ t: "edge", L, x, y, side, a, b });
  });
  return ops;
}

/** Ops that lay a copy of a piece down with its top-left square at `at`, the way the editor stamps a prebuilt: objects that cover the new floor go first, then
    floor, edges and objects come. Parts off the level are left out.
    An object that sticks out past the piece removes nothing there: the DM sees the piece's outline before the stamp, and does not expect a loss outside it.
    The square under an empty square of the piece stays as it is, and a note stays when the new floor has none of its own.
    An old edge goes where the piece has none, unless it is on the outline of the new floor with other floor behind it: then it is a neighbour's wall too.
    An object that the stamp would delete and lay again stays, with its id, its label and its place in the level's list, so a stamp in the area's own place
    changes no number that players see.
    origin: the piece was cut out, and its objects are nowhere on the map. They come back as the same ones: with their ids, with their labels unless another
    creature has one by now (renumber), and on their own level at their places in its list, so that players see the numbers they saw before the cut.
    renamed: the labels that changed, as [old, new]. */
function stampArea(map: GridMap, level: Level, piece: Piece, at: { x: number; y: number }, origin?: Origin): Stamped & { renamed: [string, string][] } {
  const ops: Op[] = [], leftOut: PieceObject[] = [], coming: MapObject[] = [], L = level.id, laid = floorOf(level, piece, at);
  piece.objects.forEach((q, i) => {
    const o: MapObject = Object.assign({ id: origin ? origin.ids[i] : uid("obj") }, clone(q)); o.x += at.x; o.y += at.y;
    if (fits(level, o)) coming.push(o); else leftOut.push(clone(q));
  });
  const stays = new Map<MapObject, MapObject>(), fresh = new Set(coming); // an object on the level, and the one of the piece that it is
  const pair = (among: MapObject[], keyOf: (o: MapObject) => string) => { // each object of the piece takes the first one on the level with its key that is still free
    const free = new Map<string, MapObject[]>();
    for (const o of among) if (!stays.has(o) && !leads(o)) { const k = keyOf(o), same = free.get(k); if (same) same.push(o); else free.set(k, [o]); }
    for (const same of free.values()) same.reverse(); // pop() then takes the first
    for (const c of fresh) { const o = free.get(keyOf(c))?.pop(); if (o) { stays.set(o, c); fresh.delete(c); } }
  };
  pair(level.objects, (o) => twinKey(o) + "|" + labelKey(o));
  // The same object in the same place goes too. It may stand over empty space, where no new floor covers it, and a second stamp would double it.
  const places = new Set(coming.map(twinKey)), inTheWay = level.objects.filter((o) => !stays.has(o) && (places.has(twinKey(o)) || covers(o, laid)));
  // A creature that the piece brings back to another square, unless a creature that stays has its number as well: then it is a copy (renumber).
  const going = new Set(inTheWay), held = new Set(level.objects.flatMap((o) => (!going.has(o) && isAutoLabel(o.typeId, o.props.label) ? [o.typeId + "|" + o.props.label] : [])));
  pair(inTheWay.filter((o) => !!CATALOG_BY_ID[o.typeId]?.creature && !held.has(o.typeId + "|" + o.props.label)), (o) => o.typeId + "|" + labelKey(o));
  const remove = remover(map, ops), removed = inTheWay.filter((o) => !stays.has(o)).map((o) => clone(o));
  for (const o of removed) remove(level, o.id);
  ops.push(...layFloor(level, piece, at));
  for (const [o, c] of stays) { c.id = o.id; if (JSON.stringify(o) !== JSON.stringify(c)) ops.push({ t: "obj", L, id: o.id, idx: null, a: clone(o), b: c }); }
  const goneIds = new Set(removed.map((o) => o.id)), kept = level.objects.filter((o) => !goneIds.has(o.id)), added = [...fresh];
  const renamed = renumber(level, kept, added, !!origin), place = new Map(origin?.list.map((id, i) => [id, i])); let idx = 0, next = 0;
  const add = () => { const o = added[next++]; ops.push({ t: "obj", L, id: o.id, idx: idx++, a: null, b: o }); };
  for (const o of kept) { while (next < added.length && place.get(added[next].id)! < place.get(o.id)!) add(); idx++; } // before the first one that stood behind it. A copy has no place, so it goes last
  while (next < added.length) add();
  return { ops, ids: coming.map((o) => o.id), removed, leftOut, renamed };
}

/** Ops that move an area: its top-left square goes to `at`, after `turns` quarter turns clockwise. The map changes as with eraseArea and then stampArea, but the
    objects are the same ones: each keeps its id, its label and its place in the level's list. The number players see for a creature the DM named depends on both the
    labels and that list (publicNumbers), so it stays too, for every creature on the level. Only a creature that is gone, because it stood in the way or would stick
    out past the level, frees its number, as it does when the DM deletes it. An area that stays where it is gives no ops, and keeps its stairs too.
    leftOut has the objects as they are on the level. */
function moveArea(map: GridMap, level: Level, rect: Rect, at: { x: number; y: number }, turns = 0): Stamped {
  const r = clip(level, rect), ops: Op[] = [], L = level.id;
  if (!r) return { ops, ids: [], removed: [], leftOut: [] };
  const area = within(level, r), own = area.filter((o) => !leads(o)), quarters = ((turns % 4) + 4) % 4; // own is in the order of piece.objects
  if (at.x === r.x0 && at.y === r.y0 && !quarters) return { ops, ids: own.map((o) => o.id), removed: [], leftOut: [] };
  let { piece } = cutArea(level, r)!;
  for (let i = 0; i < quarters; i++) piece = turnPiece(piece);
  const moved = own.map((o, i) => { const { x, y, rotation } = piece.objects[i]; return Object.assign(clone(o), { x: x + at.x, y: y + at.y, rotation }); }), coming = moved.filter((o) => fits(level, o));
  const laid = floorOf(level, piece, at), comes = new Set(coming.map((o) => o.id)), mine = new Set(own), others = new Set(area);
  const removed = level.objects.filter((o) => !mine.has(o) && (others.has(o) || covers(o, laid) || coming.some((c) => twins(o, c)))).map((o) => clone(o)), leftOut = own.filter((o) => !comes.has(o.id)).map((o) => clone(o));
  const remove = remover(map, ops), gone = new Set([...removed, ...leftOut].map((o) => o.id));
  for (const o of level.objects) if (gone.has(o.id)) remove(level, o.id);

  // The stamp has to see the level without the area. A square or an edge that both halves change gets one op.
  const bare: Level = Object.assign({}, level, { cells: level.cells.map((row) => row.slice()), edges: level.edges.slice() }), changes = new Map<string, Op>();
  const note = (op: Op) => { if (op.t !== "cell" && op.t !== "edge") return; const k = op.t === "edge" ? edgeKey(op.x, op.y, op.side) : op.x + "," + op.y, was = changes.get(k); changes.set(k, (was ? Object.assign({}, was, { b: op.b }) : op) as Op); };
  for (const op of eraseArea(map, level, r)) { note(op); if (op.t === "cell") bare.cells[op.y][op.x] = null; else if (op.t === "edge") setEdge(bare, op.x, op.y, op.side, null); }
  for (const op of layFloor(bare, piece, at)) note(op);
  for (const op of changes.values()) if (!(op.t === "cell" ? cellsEqual(op.a, op.b) : op.t === "edge" && edgesEqual(op.a, op.b))) ops.push(op);

  own.forEach((o, i) => { const b = moved[i]; if (comes.has(o.id) && (o.x !== b.x || o.y !== b.y || o.rotation !== b.rotation)) ops.push({ t: "obj", L, id: o.id, idx: null, a: clone(o), b }); });
  return { ops, ids: coming.map((o) => o.id), removed, leftOut };
}

export { cutArea, eraseArea, leads, moveArea, pieceIsEmpty, stampArea, turnPiece };
export type { Origin, Piece, Stamped };
