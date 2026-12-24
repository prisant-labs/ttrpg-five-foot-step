import { CATALOG_BY_ID, cellsEqual, clone, creatureLabel, edgeKey, edgesEqual, edgeValid, effSize, eraseTargets, getCell, getEdge, inBounds, isAutoLabel, isConnector, makeEdge, publicNumbers, uid } from "./model";
import type { Cell, Edge, EdgeSide, GridMap, Level, MapObject, Op } from "./types";

/* ======================================================================
   SECTION: AREA (a rectangle of one level, cut out and stamped)
   A piece is a rectangle of a level as plain data: every floor square, every
   edge and every object, whole, counted from the piece's top-left square. The
   recipe language of the prebuilts cannot hold one: it has no window types,
   floor notes, resized objects or extra props.

   Nothing here changes a map or keeps a state. eraseArea and stampArea give
   back ops for the map as it is now. The caller runs them in one transaction
   of the History, so that one Undo takes them back.

   One rule says which objects belong to an area: any that covers at least one
   of its squares, so an object can stick out past the piece. cutArea,
   eraseArea and stampArea share it. With a narrower rule, an object across the
   border would stay behind, and a stamp in the same place would delete it.
   ====================================================================== */

/** Any two opposite corner squares of an area, both inside it. */
interface Rect { x0: number; y0: number; x1: number; y1: number }
/** An object of a piece. It gets an id when it is stamped. */
type PieceObject = Omit<MapObject, "id">;
/** cells[y][x], where null is empty space and leaves the square under it alone. Edges run to x = w (side "w") and y = h (side "n"): the right and bottom border. */
interface Piece { w: number; h: number; cells: (Cell | null)[][]; edges: Edge[]; objects: PieceObject[] }
/** ids: the new objects. removed: the objects that stood in the way. leftOut: objects of the piece that would stick out past the level. */
interface Stamped { ops: Op[]; ids: string[]; removed: MapObject[]; leftOut: PieceObject[] }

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
/** Every edge position of a w by h area, its right and bottom border too. */
function eachEdge(w: number, h: number, fn: (x: number, y: number, side: EdgeSide) => void) {
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) { if (x < w) fn(x, y, "n"); if (y < h) fn(x, y, "w"); }
}

/** A copy of an area, or null when the rectangle lies off the level. Stairs, ladders and other ways between levels are not in it, because a copy
    would lead nowhere: leftOut lists them, so that the editor can say so. */
function cutArea(level: Level, rect: Rect): { piece: Piece; leftOut: MapObject[] } | null {
  const r = clip(level, rect);
  if (!r) return null;
  const { x0, y0, x1, y1 } = r, w = x1 - x0 + 1, h = y1 - y0 + 1, piece: Piece = { w, h, cells: [], edges: [], objects: [] }, leftOut: MapObject[] = [];
  for (let y = y0; y <= y1; y++) piece.cells.push(clone(level.cells[y].slice(x0, x1 + 1)));
  eachEdge(w, h, (x, y, side) => { const e = getEdge(level, x0 + x, y0 + y, side); if (e) piece.edges.push(Object.assign({}, e, { x, y })); });
  piece.edges.sort(byPlace);
  for (const o of level.objects) {
    if (!covers(o, (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1)) continue;
    if (isConnector(o) || o.props.linkedObjectId || o.props.linkedLevelId) { leftOut.push(clone(o)); continue; } // a linked object of an unknown type is a newer build's connector
    const { id: _, ...q } = clone(o);
    q.x -= x0; q.y -= y0; piece.objects.push(q);
  }
  return { piece, leftOut };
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
  for (const o of level.objects) if (covers(o, (x, y) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1)) remove(level, o.id);
  for (const { x, y, side } of gone.edges) ops.push({ t: "edge", L: level.id, x, y, side, a: clone(getEdge(level, x, y, side)), b: null });
  for (const { x, y } of gone.cells) ops.push({ t: "cell", L: level.id, x, y, a: clone(getCell(level, x, y)), b: null });
  return ops;
}

/** Gives a creature another number when the level already has its label, or shows the players that number for a creature the DM named. Any other label
    stays, so a piece stamped back where it came from is the same as before. */
function renumber(level: Level, kept: MapObject[], coming: MapObject[]) {
  const key = (typeId: string, label: string) => typeId + "|" + label, taken = new Set(kept.map((o) => key(o.typeId, o.props.label)));
  for (const [o, n] of publicNumbers({ objects: kept })) if (n) taken.add(key(o.typeId, CATALOG_BY_ID[o.typeId].name + " " + n));
  const clashes = (o: MapObject) => isAutoLabel(o.typeId, o.props.label) && taken.has(key(o.typeId, o.props.label)), changed = coming.filter(clashes);
  const after = Object.assign({}, level, { objects: [...kept, ...coming.filter((o) => !clashes(o))] }), next = new Map<string, number>(); // creatureLabel reads every creature, so it is asked once for each type
  for (const o of changed) {
    const name = CATALOG_BY_ID[o.typeId].name + " ", n = next.get(o.typeId) ?? Number(creatureLabel(after, o.typeId).slice(name.length));
    o.props.label = name + n; next.set(o.typeId, n + 1);
  }
}

/** Ops that lay a piece down with its top-left square at `at`, the way the editor stamps a prebuilt: objects that cover the new floor go first, then floor,
    edges and objects come. Parts off the level are left out.
    An object that sticks out past the piece removes nothing there: the DM sees the piece's outline before the stamp, and does not expect a loss outside it.
    The square under an empty square of the piece stays as it is, and a note stays when the new floor has none of its own.
    An old edge goes where the piece has none, unless it is on the outline of the new floor with other floor behind it: then it is a neighbour's wall too. */
function stampArea(map: GridMap, level: Level, piece: Piece, at: { x: number; y: number }): Stamped {
  const ops: Op[] = [], removed: MapObject[] = [], leftOut: PieceObject[] = [], coming: MapObject[] = [], L = level.id;
  const laid = (x: number, y: number): boolean => inBounds(level, x, y) && !!piece.cells[y - at.y]?.[x - at.x];
  for (const q of piece.objects) {
    const o: MapObject = Object.assign({ id: uid("obj") }, clone(q)), [w, h] = effSize(o); o.x += at.x; o.y += at.y;
    if (o.x < 0 || o.y < 0 || o.x + w > level.width || o.y + h > level.height) leftOut.push(clone(q)); else coming.push(o);
  }
  const remove = remover(map, ops);
  // The same object in the same place goes too. It may stand over empty space, where no new floor covers it, and a second stamp would double it.
  const twin = (o: MapObject) => coming.some((c) => c.typeId === o.typeId && c.x === o.x && c.y === o.y && c.w === o.w && c.h === o.h && c.rotation === o.rotation);
  for (const o of level.objects) if (covers(o, laid) || twin(o)) { removed.push(clone(o)); remove(level, o.id); }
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
  const goneIds = new Set(removed.map((o) => o.id)), kept = level.objects.filter((o) => !goneIds.has(o.id));
  renumber(level, kept, coming);
  coming.forEach((o, i) => ops.push({ t: "obj", L, id: o.id, idx: kept.length + i, a: null, b: o }));
  return { ops, ids: coming.map((o) => o.id), removed, leftOut };
}

export { cutArea, eraseArea, pieceIsEmpty, stampArea, turnPiece };
export type { Piece };
