import { clone, setEdge } from "./model";
import type { GridMap, HistoryApi, Op } from "./gridwalk-core";
type Step = { label: string; ops: Op[] };
/* ======================================================================
   SECTION: HISTORY (undo / redo)
   Op-based: every change is a small { before, after } patch, grouped into
   transactions (one brush stroke = one undo step). Ops are plain JSON, so
   the same log can drive a store reducer in phase 2.

   Op shapes (L = level id, a = before, b = after, null = absent):
     { t:"cell",   L, x, y, a, b }
     { t:"edge",   L, x, y, side, a, b }
     { t:"obj",    L, id, idx, a, b }      add: a=null, delete: b=null
     { t:"prop",   L|null, key, a, b }     L=null targets the map; key may be dotted
     { t:"level",  id, idx, a, b }         add / delete / replace a whole level
     { t:"order",  a:[ids], b:[ids] }      reorder levels
     { t:"levels", a:[levels], b:[levels] } replace every level (generators)
   ====================================================================== */
function createHistory(): HistoryApi {
  const LIMIT = 400;
  let undoStack: Step[] = [], redoStack: Step[] = [], tx: Step | null = null;

  function applyOp(map: any, op: any, forward: boolean) {
    const v = forward ? op.b : op.a;
    const level: any = op.L ? map.levels.find((l: any) => l.id === op.L) : null;
    if (op.L && !level) return;
    switch (op.t) {
      case "cell":
        level.cells[op.y][op.x] = v ? Object.assign({}, v) : null;
        break;
      case "edge":
        setEdge(level, op.x, op.y, op.side, v);
        break;
      case "obj": {
        const i = level.objects.findIndex((o: any) => o.id === op.id);
        if (v) {
          if (i >= 0) level.objects[i] = clone(v);
          else level.objects.splice(Math.min(op.idx == null ? level.objects.length : op.idx, level.objects.length), 0, clone(v));
        } else if (i >= 0) level.objects.splice(i, 1);
        break;
      }
      case "prop": {
        let target: any = level || map;
        const path = op.key.split(".");
        for (let i = 0; i < path.length - 1; i++) target = target[path[i]];
        target[path[path.length - 1]] = clone(v);
        break;
      }
      case "level": {
        const i = map.levels.findIndex((l: any) => l.id === op.id);
        if (v && i >= 0) map.levels[i] = clone(v);
        else if (v) map.levels.splice(Math.min(op.idx == null ? map.levels.length : op.idx, map.levels.length), 0, clone(v));
        else if (i >= 0) map.levels.splice(i, 1);
        break;
      }
      case "order":
        map.levels.sort((p: any, q: any) => v.indexOf(p.id) - v.indexOf(q.id));
        break;
      case "levels":
        map.levels = clone(v);
        break;
    }
    if (api.onApply) api.onApply(op);
  }

  const api: HistoryApi = {
    onApply: null, // optional listener(op): the editor uses it to know what to redraw
    /** Open a transaction. Ops executed until commit() become one undo step. */
    begin(label?: string) { if (tx) api.commit(); tx = { label: label || "Edit", ops: [] }; },
    /** Apply an op now and record it (in the open transaction, or as its own step). */
    exec(map: GridMap, op: Op) { applyOp(map, op, true); api.record(op); },
    /** Record an op that has already been applied (used after a live drag). */
    record(op: Op, label?: string) {
      if (tx) tx.ops.push(op);
      else { undoStack.push({ label: label || "Edit", ops: [op] }); redoStack = []; trim(); }
    },
    commit() {
      if (tx && tx.ops.length) { undoStack.push(tx); redoStack = []; trim(); }
      tx = null;
    },
    /** Abandon the open transaction and roll its ops back. */
    cancel(map: GridMap) {
      if (!tx) return;
      for (let i = tx.ops.length - 1; i >= 0; i--) applyOp(map, tx.ops[i], false);
      tx = null;
    },
    undo(map: GridMap) {
      if (tx) api.commit();
      const step = undoStack.pop();
      if (!step) return null;
      for (let i = step.ops.length - 1; i >= 0; i--) applyOp(map, step.ops[i], false);
      redoStack.push(step);
      return step.label;
    },
    redo(map: GridMap) {
      if (tx) api.commit();
      const step = redoStack.pop();
      if (!step) return null;
      for (const op of step.ops) applyOp(map, op, true);
      undoStack.push(step);
      return step.label;
    },
    clear() { undoStack = []; redoStack = []; tx = null; },
    canUndo: () => undoStack.length > 0 || !!(tx && tx.ops.length),
    canRedo: () => redoStack.length > 0,
    sizes: () => ({ undo: undoStack.length, redo: redoStack.length }),
    inTransaction: () => !!tx,
  };
  function trim() { if (undoStack.length > LIMIT) undoStack.splice(0, undoStack.length - LIMIT); }
  return api;
}
const History = createHistory();
export { createHistory, History };
