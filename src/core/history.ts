import { clone, setEdge } from "./model";
import type { GridMap, HistoryApi, Level, Op } from "./types";

// An op as applyOp reads it: every kind but "order" and "levels" names a level in L, and the code reads op.L before it looks at op.t.
type OpWithLevel = Op & { L?: string | null };
// One undo step: a label and the ops it covers. from and to are the ids of the level on screen before and after it. They are never saved,
// and a step without them still works.
interface Step { label: string; ops: Op[]; from?: string | null; to?: string | null }
// applyOp picks op.a or op.b before it looks at op.t, so the value has a different shape in each case of the switch (a cell, an edge, an object, a level, a list of levels or ids, or any value for "prop").
type LooseOpValue = any;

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
  let fresh: Step | null = null; // the newest step, until shown() says which level was on screen after it
  let last: { step: Step; goal: string | null | undefined } | null = null; // what undo or redo just did, for leadsTo
  const takenBack = new WeakSet<Op>(); // the first op of each step that Undo took back and Redo has not put back, for undone
  const newStep = (label?: string): Step => ({ label: label || "Edit", ops: [], from: api.onScreen ? api.onScreen() : null });
  const push = (step: Step) => { undoStack.push(step); redoStack = []; fresh = step; trim(); };

  function applyOp(map: GridMap, op: OpWithLevel, forward: boolean) {
    const v: LooseOpValue = forward ? op.b : op.a;
    const level: Level | null | undefined = op.L ? map.levels.find((l) => l.id === op.L) : null;
    if (op.L && !level) return;
    switch (op.t) {
      case "cell":
        level!.cells[op.y][op.x] = v ? Object.assign({}, v) : null;
        break;
      case "edge":
        setEdge(level!, op.x, op.y, op.side, v);
        break;
      case "obj": {
        const i = level!.objects.findIndex((o) => o.id === op.id);
        if (v) {
          if (i >= 0) level!.objects[i] = clone(v);
          else level!.objects.splice(Math.min(op.idx == null ? level!.objects.length : op.idx, level!.objects.length), 0, clone(v));
        } else if (i >= 0) level!.objects.splice(i, 1);
        break;
      }
      case "prop": {
        let target = (level || map) as unknown as Record<string, unknown>;
        const path = op.key.split(".");
        for (let i = 0; i < path.length - 1; i++) target = target[path[i]] as Record<string, unknown>;
        target[path[path.length - 1]] = clone(v);
        break;
      }
      case "level": {
        const i = map.levels.findIndex((l) => l.id === op.id);
        if (v && i >= 0) map.levels[i] = clone(v);
        else if (v) map.levels.splice(Math.min(op.idx == null ? map.levels.length : op.idx, map.levels.length), 0, clone(v));
        else if (i >= 0) map.levels.splice(i, 1);
        break;
      }
      case "order":
        map.levels.sort((p, q) => v.indexOf(p.id) - v.indexOf(q.id));
        break;
      case "levels":
        map.levels = clone(v);
        break;
    }
    if (api.onApply) api.onApply(op);
  }

  const api: HistoryApi = {
    onApply: null, // optional listener(op): the editor uses it to know what to redraw
    onScreen: null, // optional: the id of the level on screen, which each step remembers
    /** Open a transaction. Ops executed until commit() become one undo step. */
    begin(label) { if (tx) api.commit(); tx = newStep(label); },
    /** Apply an op now and record it (in the open transaction, or as its own step). */
    exec(map, op) { applyOp(map, op, true); api.record(op); },
    /** Record an op that has already been applied (used after a live drag). */
    record(op, label) {
      if (tx) tx.ops.push(op);
      else { const step = newStep(label); step.ops.push(op); push(step); }
    },
    /** Close the transaction. True when it became an undo step: with no op in it, it is dropped. */
    commit() {
      const step = !!tx && tx.ops.length > 0;
      if (step) push(tx!);
      tx = null;
      return step;
    },
    /** Abandon the open transaction and roll its ops back. */
    cancel(map) {
      if (!tx) return;
      for (let i = tx.ops.length - 1; i >= 0; i--) applyOp(map, tx.ops[i], false);
      tx = null;
    },
    undo(map) {
      if (tx) api.commit();
      const step = undoStack.pop();
      last = null;
      if (!step) return null;
      for (let i = step.ops.length - 1; i >= 0; i--) applyOp(map, step.ops[i], false);
      redoStack.push(step); takenBack.add(step.ops[0]); fresh = null; last = { step, goal: step.from };
      return step.label;
    },
    redo(map) {
      if (tx) api.commit();
      const step = redoStack.pop();
      last = null;
      if (!step) return null;
      for (const op of step.ops) applyOp(map, op, true);
      undoStack.push(step); takenBack.delete(step.ops[0]); fresh = null; last = { step, goal: step.to || step.from };
      return step.label;
    },
    /** The level on screen now that an action is over. The step it made remembers it, for Redo. */
    shown(levelId) { if (fresh) { fresh.to = levelId; fresh = null; } },
    /** After undo() or redo(): the level to show, when the step changed a level other than current, or the list of levels. Null to stay. */
    leadsTo(map, current) {
      if (!last) return null;
      const touched: string[] = [];
      let list = false;
      for (const op of last.step.ops) {
        if (op.t === "order" || op.t === "levels" || (op.t === "level" && !(op.a && op.b))) list = true;
        else if (op.t === "level") touched.push(op.id);
        else if (op.L) touched.push(op.L);
      }
      if (!list && touched.every((id) => id === current)) return null;
      let goal = last.goal;
      if (!list && !(goal && touched.includes(goal))) goal = touched[0]; // a step that does not know its level, or never changed it
      return goal && goal !== current && map.levels.some((l) => l.id === goal) ? goal : null;
    },
    clear() { undoStack = []; redoStack = []; tx = null; fresh = null; last = null; },
    /** What read() gives while change() counts. The step is taken back before anybody sees it, so the map, Undo and Redo stay as they were, and onApply hears
        nothing: whoever counts ops there would take the step for an edit. Null when change() makes no step, and in the middle of a transaction. */
    tentative(map, change, read) {
      if (tx) return null;
      const undo = undoStack.slice(), redo = redoStack, newest = undo[undo.length - 1], wasFresh = fresh, listener = api.onApply;
      api.onApply = null;
      try { change(); return undoStack[undoStack.length - 1] === newest ? null : read(); } finally {
        while (undoStack.length && undoStack[undoStack.length - 1] !== newest) { const { ops } = undoStack.pop()!; for (let i = ops.length - 1; i >= 0; i--) applyOp(map, ops[i], false); }
        undoStack = undo; redoStack = redo; fresh = wasFresh; api.onApply = listener;
      }
    },
    /** The first op of the step that Undo would take back, or null. It tells one step from another, for whoever keeps something beside a step. */
    newest: () => (undoStack.length ? undoStack[undoStack.length - 1].ops[0] : null),
    /** Whether Undo has taken back the step that starts with this op, and Redo has not put it back. It stays true after a new edit has ended any
        chance of Redo. A step too old to be undone is still in the map, so it is false for it. */
    undone: (op) => takenBack.has(op),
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
