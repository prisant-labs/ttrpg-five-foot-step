import { CATALOG, CATALOG_BY_ID, COUNTERPART, GRID_FEET, MAX_SIZE, SETTING_BY_ID, TERRAIN_BY_ID, VOID_BRUSH, catalogFor, cellsEqual, clamp, clampObject, clone, creatureLabel, edgeValid, edgesEqual, effSize, eraseIsEmpty, eraseTargetAt, eraseTargets, fenceNear, findObject, getCell, getEdge, getSetting, inBounds, isAutoLabel, levelBelow, locateObject, makeCell, makeEdge, makeLevel, makeObject, nearestEdge, objectAt, uid } from "../core/model";
import { variantsOf } from "../core/variants";
import { stampArea, type Piece } from "../core/area";
import { gateFor, isGate } from "../core/fences";
import { History } from "../core/history";
import { Generators } from "../core/generators";
import { Render2D } from "./render2d";
import { Raycaster } from "./raycaster";
import { UI } from "./ui";
import { createAreaTool, nameList, renamedSay, roomFor } from "./area-tool";
import { createDressTool } from "./dress-tool";
import { MyPrebuilts } from "./my-prebuilts";
import type { BusApi, BusEvent, CellPos, CellRect, ClipboardPayload, Drag, EditorApi, EditorState, HitTarget, Hover, MeasureLine, ObjectMode, Overlay, Point, Scene, Selection, Tool, ToolId, WalkStart, GhostObject, PrefabGhost, Dirty, LevelCache } from "./types";
import type { Cell, DoorState, Edge, EdgeSide, EdgeType, EraseTargets, GenOptions, GridMap, Level, MapObject, NearestEdge, Op } from "../core/types";

// What putEdge takes: an edge's type, and its state and variant when it has them. A catalog door's `edge` and a prebuilt's edge both fit.
interface EdgeSpec { type: EdgeType; state?: DoorState | null; variant?: string | null }
// A position on a cell edge. A wall run builds these without a distance, so they are not NearestEdge.
type EdgePos = Pick<Edge, "x" | "y" | "side">;
// The drags the helpers below take, by the tool that made them.
type WallDrag = Extract<Drag, { type: "wall" }>;
type EraseDrag = Extract<Drag, { type: "erase" }>;
// cancelDrag reads `before` before it knows which drag it holds; only move, rotate and resize have one.
type DragWithBefore = Drag & { before?: MapObject[] };
// A drag from a handle also remembers where it was pressed.
type HandleDrag = Extract<Drag, { type: "rotate" | "resize" }> & { px: number; py: number };
// Members of the editor that only this file and the test hooks read, beside the shared EditorApi.
interface EditorSelf extends EditorApi {
  levelById(id: string): Level | null;
  changed(): void;
  centerOn(x: number, y: number): void;
  stampPrefab(): boolean;
  badge(): { x: number; y: number; id: string } | null;
  rotateObject(id: string, dir: number): boolean;
  turnObject(id: string, rotation: number): void;
  putEdge(x: number, y: number, side: EdgeSide, edge: EdgeSpec | null | undefined): void;
  addObject(o: MapObject): string;
  removeObject(id: string): void;
  dirtyAll(): void;
}

/* ======================================================================
   SECTION: EDITOR
   Editor state, tools and pointer input. All map changes go through
   History ops. View-only settings (zoom, style, grid, light, ghost) live
   here and are never written into the map.
   ====================================================================== */
const Bus: BusApi = (() => {
  const subs: Record<string, ((data?: unknown) => void)[]> = {}; let quiet = false;
  return {
    on(evt: BusEvent, fn: (data?: unknown) => void) { (subs[evt] = subs[evt] || []).push(fn); },
    emit(evt: BusEvent, data?: unknown) { if (!quiet) (subs[evt] || []).forEach((fn) => fn(data)); },
    hush(fn) { quiet = true; try { return fn(); } finally { quiet = false; } },
  };
})();

/* The order is Select, Measure, Erase (on the map's top left), then Brush, Room, Wall, Door, Object, Prebuilt (the rail). Shortcuts go by key, not by position.
   hint: one sentence, for tooltips and the status bar. keys: the same, as [keys, what it does] pairs for the line along the bottom,
   which draws each "+"-joined part of the keys as a key-cap. Check a pair against the pointer handlers before adding it. */
const TOOLS: Tool[] = [
  { id: "select", name: "Select", key: "V", hint: "Click to select, drag to move, drag empty space to box-select. Shift+click adds. Handles resize and rotate.",
    keys: [["Click", "select"], ["Drag", "move"], ["Drag empty", "box-select"], ["Shift+click", "add"]] },
  { id: "measure", name: "Measure", key: "T", hint: "Drag to measure a distance. Shift+drag measures a radius. Esc\u00a0clears.",
    keys: [["Drag", "a distance"], ["Shift+drag", "a radius"], ["Esc", "clear"]] },
  { id: "erase", name: "Erase", key: "X", hint: "Click to remove one thing. Drag to erase an\u00a0area.",
    keys: [["Click", "one thing"], ["Drag", "an area"]] },
  { id: "brush", name: "Brush", key: "B", hint: "Drag to paint floor. Shift+drag fills a rectangle. Alt+drag\u00a0erases.",
    keys: [["Drag", "paint"], ["Shift+drag", "rectangle"], ["Alt+drag", "erase"]] },
  { id: "room", name: "Room", key: "M", hint: "Drag a rectangle to get floor with walls around it.",
    keys: [["Drag", "a rectangle"]] },
  { id: "wall", name: "Wall", key: "W", hint: "Click an edge, or drag along a grid line. Alt+drag\u00a0erases.",
    keys: [["Click edge", "add a wall"], ["Drag", "along the grid"], ["Alt+drag", "erase"]] },
  { id: "door", name: "Door", key: "D", hint: "Click the line between two squares to place the door. Alt+click removes it.",
    keys: [["Click edge", "place or open"], ["Alt+click", "remove"]] },
  { id: "object", name: "Object", key: "O", hint: "Click to place. R rotates before placing, and the turn arrow beside the object you just placed turns it (Shift+click turns it the other way). Alt+click\u00a0removes.",
    keys: [["Click", "place"], ["R", "rotate"], ["Alt+click", "remove"]] },
  { id: "prefab", name: "Prebuilt", key: "P", hint: "Click to stamp a ready-made room or scene. R turns it. Everything it lays down stays\u00a0editable.",
    keys: [["Click", "stamp"], ["R", "turn"]] },
];

const Editor: EditorSelf = (() => {
  const state: EditorState = {
    map: null!, levelIndex: 0, levelId: null!, mode: "2d",
    tool: "brush", terrainId: "stone", brushSize: 1, wallType: "wall", windowVariant: null, fenceVariant: "fence", // windowVariant: null (plain), "slit" or "stained"; used when wallType is "window"
    doorTypeId: "door_wood", objectTypeId: "table", placeRotation: 0, prefabId: "campsite", prefabRot: 0, variants: {},
    objectMode: "one", dressThemeId: "storeroom", scatterKindId: "bones", dressDensity: "normal", scatterSize: 3, dressSeed: "", // the Object tool's Dress a room and Scatter
    eraseMode: "all",  // the Erase tool's drag: "all" | "floor" | "walls" | "objects" (see eraseTargets in the model)
    justPlaced: null,  // {id,levelId,t}: the object the Object tool just placed, which shows the rotate badge. Editor state only: never saved, never in History.
    badgeHover: false, // the pointer is over the rotate badge
    selectArea: false, // the Select tool marks an area of squares, not objects
    selection: null,   // {kind:"object",ids:[]} | {kind:"edge",x,y,side} | {kind:"cell",x,y} | {kind:"area",x0,y0,x1,y1}
    hover: null, hoverTarget: null, anchor: null, drag: null,
    measure: null,     // {levelId,x0,y0,x1,y1,radius}: the Measure tool's line. Editor state only: never saved, never in History, never exported.
    view: { ox: 40, oy: 40, zoom: 24 }, // CSS px; zoom = px per cell
    styleId: "tactical", showGrid: true, showLight: true, showGhost: true,
    spaceDown: false, altDown: false, zooming: false, clipboard: null, areaClip: null, recent: [],
  };
  const ZOOM_MIN = 5, ZOOM_MAX = 128;
  let canvas: HTMLCanvasElement | null = null, ctx: CanvasRenderingContext2D | null = null, cache: LevelCache | null = null, dpr = 1, cssW = 0, cssH = 0, rafPending = false, needsFit = true;
  let dirty: Dirty = "all", zoomAnim: { px: number; py: number; target: number; last: number } | null = null, settleTimer: ReturnType<typeof setTimeout> | null = null;
  const pointers = new Map<number, Point>();
  // The Object tool's last press that put something down, so the second press of a double click does not put another one on top of it. A press with another turn, or 0.7 seconds after the first, does.
  const TWICE_MS = 700, TWICE_PX = 4;
  let putDown: { id: string; px: number; py: number; t: number } | null = null;
  let putDoor: { id: string; x: number; y: number; side: EdgeSide; px: number; py: number; t: number; step: Op | null } | null = null; // the last door that a press put down, opened, closed or took away (id "")
  const twice = (last: { px: number; py: number; t: number }, h: Hover, samePlace: boolean) => performance.now() - last.t < TWICE_MS && (samePlace || Math.hypot(h.px - last.px, h.py - last.py) <= TWICE_PX);
  // The same for the Prebuilts tool's last stamp, as long as it is still the newest step. t is when it was done, because a large one takes a moment.
  let stamped: { what: string; x: number; y: number; px: number; py: number; t: number; step: Op | null } | null = null;
  // A door, an object, a prebuilt or a dressed room is there at the press. A finger does it when it lifts, because the first finger of a pinch comes down like any other. This is the press that waits for that.
  const TAP_PX = 12;
  let tap: Hover | null = null, slid = false; // slid: the finger went further than a tremble
  const finger = (ev: PointerEvent) => ev.pointerType === "touch";
  /** How far apart two places on the screen are, in CSS pixels. */
  const apart = (a: { px: number; py: number }, b: { px: number; py: number }) => Math.hypot(a.px - b.px, a.py - b.py);
  /** The state before the press, for a second finger to put back what was selected and measured. */
  let atPress: EditorState | null = null;
  let pinch: { dist: number; mx: number; my: number } | null = null;
  const reducedMotion = () => { try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } };

  const level = () => state.map.levels[state.levelIndex];
  const levelById = (id: string) => state.map.levels.find((l) => l.id === id) || null;
  const selIds = () => (state.selection && state.selection.kind === "object" ? state.selection.ids : []);

  /* ---- what to repaint in the cached level layer ---- */
  function dirtyRect(x0: number, y0: number, x1: number, y1: number) {
    if (dirty === "all") return;
    if (!dirty) dirty = { x0, y0, x1, y1 }; else { dirty.x0 = Math.min(dirty.x0, x0); dirty.y0 = Math.min(dirty.y0, y0); dirty.x1 = Math.max(dirty.x1, x1); dirty.y1 = Math.max(dirty.y1, y1); }
  }
  const dirtyObj = (o: MapObject) => { const [w, h] = effSize(o); dirtyRect(o.x - 1, o.y - 1, o.x + w, o.y + h); };
  const dirtyAll = () => { dirty = "all"; };
  let applied = 0; // how many ops were applied so far, for edit()
  History.onApply = (op) => {
    applied++;
    area.noteOp(op);
    if (!state.map) return;
    if (state.mode === "fp") Raycaster.noteOp(op); // the walker reloads its level if this touched it (syncWalk)
    const cur = state.map.levels[state.levelIndex];
    if (op.t === "cell") { if (cur && op.L === cur.id) dirtyRect(op.x, op.y, op.x, op.y); }
    else if (op.t === "edge") { if (cur && op.L === cur.id) dirtyRect(op.x - 1, op.y - 1, op.x, op.y); }
    else if (op.t === "obj") { if (cur && op.L === cur.id) { if (op.a) dirtyObj(op.a); if (op.b) dirtyObj(op.b); } }
    else dirtyAll();
  };

  History.onScreen = () => state.levelId;

  /* ---- drawing / notifications ---- */
  function invalidate() {
    if (rafPending || !canvas) return;
    rafPending = true;
    requestAnimationFrame((now: number) => { rafPending = false; stepZoom(now); draw(); });
  }
  function draw() {
    if (!ctx || !state.map || state.mode !== "2d") return;
    const sc = scene();
    cache!.present(ctx, canvas!.width, canvas!.height, sc, dirty, state.zooming);
    if (!state.zooming || dirty) dirty = null;
    Render2D.drawOverlay(ctx, canvas!.width, canvas!.height, sc);
  }
  function fixLevelIndex() {
    if (state.measure && state.measure.levelId !== state.levelId) state.measure = null; // adding, copying or removing a level moves the current level
    const i = state.map.levels.findIndex((l) => l.id === state.levelId);
    if (i >= 0) { if (i !== state.levelIndex) { state.levelIndex = i; dirtyAll(); } }
    else {
      state.levelIndex = clamp(state.levelIndex, 0, state.map.levels.length - 1);
      state.levelId = level().id; state.selection = null; dirtyAll(); Bus.emit("selection");
    }
    syncWalk();
  }
  let historyStep: "undo" | "redo" | null = null; // "undo" or "redo" while one is being applied, for syncWalk's message
  /** While walking, after any edit, undo or redo (fixLevelIndex runs after each): the walker finds its level again by id
      (Raycaster.reconcile), and the editor's current level, which the level button names, follows the walker. If the walked level is gone,
      or changed and has no floor left, Walk ends here, before the walker takes any more input, with a message that says why. */
  function syncWalk() {
    if (state.mode !== "fp" || !Raycaster.isActive()) return;
    const was = Raycaster.walked(), i = Raycaster.reconcile();
    if (i >= 0) {
      if (i !== state.levelIndex) { state.levelIndex = i; state.levelId = state.map.levels[i].id; state.selection = null; state.anchor = null; state.hoverTarget = null; dirtyAll(); Bus.emit("selection"); }
      return;
    }
    const back = historyStep === "undo" ? "Redo" : "Undo";
    Raycaster.exit();
    UI.toast(i === -1 ? was!.name + ", the level you were walking, is no longer on the map, so Walk went back to the Map view. " + back + " brings it back."
      : was!.name + " has no floor left to stand on, so Walk went back to the Map view. " + back + " brings the floor back.", "warn");
  }
  /** Run something that may turn out to change nothing, such as a stroke over floor that is already there. Only a real change counts as one: the others would mark the map as unsaved, and keep it. */
  function edit(fn: () => void) { const n = applied; fn(); if (applied !== n) changed(); else invalidate(); }
  /** Call after any map mutation. */
  function changed() { fixLevelIndex(); History.shown(state.levelId); validateSelection(); invalidate(); Bus.emit("change"); }

  function handles() {
    const s = state.selection;
    if (state.tool !== "select" || !s || s.kind !== "object" || s.ids.length !== 1) return null;
    const o = findObject(level(), s.ids[0]);
    if (!o) return null;
    const [ew, eh] = effSize(o), v = state.view, x0 = v.ox + o.x * v.zoom, y0 = v.oy + o.y * v.zoom, x1 = x0 + ew * v.zoom, y1 = y0 + eh * v.zoom;
    return { resize: { x: x1 + 4, y: y1 + 4 }, stem: { x: (x0 + x1) / 2, y: y0 - 3 }, rotate: { x: (x0 + x1) / 2, y: y0 - 24 }, o };
  }
  /* ---- the rotate badge: a small turn-arrow just outside the top-right corner of the object the Object tool just placed ---- */
  const BADGE_MS = 8000, BADGE_R = 10, BADGE_HIT = 10; // the click area is the drawn disc, so it takes no more of the map than it shows
  let badgeTimer: ReturnType<typeof setTimeout> | null = null;
  function clearJustPlaced() {
    if (badgeTimer) { clearTimeout(badgeTimer); badgeTimer = null; }
    if (!state.justPlaced && !state.badgeHover) return;
    state.justPlaced = null; state.badgeHover = false;
    if (canvas) { updateCursor(); invalidate(); }
  }
  function setJustPlaced(id: string) {
    if (badgeTimer) clearTimeout(badgeTimer);
    state.justPlaced = { id, levelId: state.levelId, t: Date.now() };
    badgeTimer = setTimeout(clearJustPlaced, BADGE_MS);
  }
  /** Where the badge sits, in CSS pixels, or null when there is none to show. A creature always stands upright, so a turn would draw nothing: it gets no badge. */
  function badge() {
    const j = state.justPlaced;
    if (!j || state.tool !== "object" || state.objectMode !== "one" || state.mode !== "2d" || j.levelId !== state.levelId || Date.now() - j.t > BADGE_MS) return null;
    const o = findObject(level(), j.id), e = o && CATALOG_BY_ID[o.typeId];
    if (!o || (e && e.creature)) return null;
    const [ew, eh] = effSize(o), v = state.view, r = BADGE_R + 2;
    // the footprint's rectangle on screen: a badge for an object panned out of sight would turn something the DM cannot see
    const sx = v.ox + o.x * v.zoom, sy = v.oy + o.y * v.zoom;
    if (sx + ew * v.zoom < 0 || sx > cssW || sy + eh * v.zoom < 0 || sy > cssH) return null;
    // anchored to the longer side, so a turn (which swaps the sides) never moves the badge
    const side = Math.max(o.w, o.h);
    // 12 px from the corner is where the DM clicks to place on the next square. Up to 24 px a square the badge stands off that square, up to 44 off its middle; further in, 12 px is only its corner.
    const out = v.zoom < 44 ? Math.min(v.zoom + 8, 32) : 12;
    const x = clamp(v.ox + (o.x + side) * v.zoom + out, r, Math.max(r, cssW - r)), y = clamp(v.oy + o.y * v.zoom - out, r, Math.max(r, cssH - r));
    return { x, y: corner.w && x > cssW - corner.w - r && y > cssH - corner.h - r ? cssH - corner.h - r : y, id: o.id }; // never under the zoom buttons
  }
  // Alt+click removes, so the badge is out of the way while Alt is held
  // A finger reaches further, as far as the arrow is nearer than the middle of the square under it: there a tap means the square.
  const FINGER_HIT = 22;
  const overBadge = (h: Hover, ev: PointerEvent) => {
    const b = !ev.altKey && h && badge(), d = b ? Math.hypot(h.px - b.x, h.py - b.y) : 99;
    return d <= BADGE_HIT || (finger(ev) && d <= FINGER_HIT && d < Math.hypot(h.wx - h.cx - 0.5, h.wy - h.cy - 0.5) * state.view.zoom);
  };
  /* ---- turning at the map's edge ----
     A turn that would leave the map pushes the object inwards. Where it stood is kept, so that turning it back puts it there again.
     Editor state only: never saved, never in History. */
  const pushed = new Map<string, Map<string, { x: number; y: number; step: number }>>(); // by object, then by where a push left it, so that Undo finds it again
  const spot = (o: MapObject) => o.x + "," + o.y + "," + o.rotation;
  /** Where a turn of o starts from: where it stood before the push, while it is still where the push left it. */
  const turnFrom = (o: MapObject) => { const p = pushed.get(o.id)?.get(spot(o)); return p && p.step <= History.sizes().undo ? p : { x: o.x, y: o.y }; }; // Undo to before the push: it has not happened
  /** After a turn, inside its undo step. A turn that pushed nothing clears what an undone push left for the same spot. */
  function keepFrom(o: MapObject, from: { x: number; y: number }) {
    if (o.x === from.x && o.y === from.y) { pushed.get(o.id)?.delete(spot(o)); return; }
    if (!pushed.has(o.id)) pushed.set(o.id, new Map());
    pushed.get(o.id)!.set(spot(o), { x: from.x, y: from.y, step: History.sizes().undo });
  }
  /** Turn one object on the current level to a rotation. The caller opens the undo step. */
  function turnTo(id: string, rotation: number) {
    const L = level(), o = findObject(L, id);
    if (!o || o.rotation === rotation) return;
    const from = turnFrom(o);
    if (execObjOn(L, id, (q: MapObject) => { q.rotation = rotation; q.x = from.x; q.y = from.y; })) keepFrom(findObject(L, id)!, from);
  }
  /** One quarter turn (dir 1 clockwise, -1 the other way). The caller opens the undo step. */
  function quarterTurn(id: string, dir: number) { const o = findObject(level(), id); if (o) turnTo(id, (o.rotation + (dir < 0 ? 270 : 90)) % 360); }
  /** Turn one object to a rotation as one undo step: the Rotation list. */
  function turnObject(id: string, rotation: number) { edit(() => inTx("Rotate", () => turnTo(id, rotation))); }
  /** Turn one object a quarter turn (dir 1 clockwise, -1 the other way) as one undo step. */
  function rotateObject(id: string, dir: number) {
    const L = level();
    if (!findObject(L, id)) return false;
    inTx("Rotate", () => quarterTurn(id, dir));
    changed();
    return true;
  }
  function scene(): Scene {
    const L = level(), h = state.hover, d = state.drag;
    const ov: Overlay = { selection: state.selection, anchor: state.anchor };
    if (state.measure && state.measure.levelId === L.id) ov.measure = state.measure;
    const bg = badge();
    if (bg) ov.badge = { x: bg.x * dpr, y: bg.y * dpr, r: BADGE_R * dpr, hover: state.badgeHover && !state.altDown };
    const hd = handles();
    if (hd) { const k = (p: Point) => ({ x: p.x * dpr, y: p.y * dpr }); ov.handles = { resize: k(hd.resize), stem: k(hd.stem), rotate: k(hd.rotate) }; }
    if (d && d.type === "rect") ov.rect = { x0: Math.min(d.x0, d.x1), y0: Math.min(d.y0, d.y1), x1: Math.max(d.x0, d.x1), y1: Math.max(d.y0, d.y1), erase: d.erase };
    else if (d && d.type === "marquee") { if (d.moved) ov.marquee = { x0: Math.min(d.x0, d.x1), y0: Math.min(d.y0, d.y1), x1: Math.max(d.x0, d.x1), y1: Math.max(d.y0, d.y1) }; }
    else if (d && d.type === "wall") { ov.edges = d.edges; ov.erase = d.erase; if (!d.erase) ov.edgeGhosts = d.edges.map((e) => makeEdge(e.x, e.y, e.side, wallEdge().type, null, wallEdge().variant)); }
    else if (d && d.type === "area") { const s = area.current(); if (s && (d.at.x !== s.x0 || d.at.y !== s.y0)) ov.prefab = pieceGhost(d.piece, d.at); }
    else if (d && d.type === "erase") { ov.eraseTargets = eraseDragTargets(L, d); if (d.moved) ov.eraseTargets.rect = eraseRect(d); }
    else if (d && d.type === "scatter") dress.show(ov, h, d, d.erase);
    else if (h && !d) {
      const alt = state.altDown;
      if (state.tool === "brush" && h.inside) {
        const off = Math.floor((state.brushSize - 1) / 2);
        ov.brush = { x: h.cx - off, y: h.cy - off, n: state.brushSize, erase: alt || state.terrainId === VOID_BRUSH };
      } else if (state.tool === "room" && h.inside) ov.brush = { x: h.cx, y: h.cy, n: 1, erase: false };
      else if ((state.tool === "wall" || state.tool === "door") && h.edge) {
        ov.edges = [h.edge]; ov.erase = alt || (state.tool === "wall" && state.wallType === "erase");
        if (!ov.erase) { // preview the real thing, not just a line
          const def: EdgeSpec = state.tool === "door" ? doorEdge(h.edge.x, h.edge.y, h.edge.side) : wallEdge();
          ov.edgeGhosts = [makeEdge(h.edge.x, h.edge.y, h.edge.side, def.type, def.state, def.variant)];
        }
      } else if (state.tool === "object" && state.objectMode !== "one" && !(alt && state.objectMode === "dress")) dress.show(ov, h, null, alt);
      else if (state.tool === "object" && h.inside) {
        if (alt) { const o = objectAt(L, h.cx, h.cy); if (o) ov.eraseObject = o.id; } else if (!state.badgeHover) ov.ghost = ghostPlacement();
      } else if (state.tool === "prefab" && h.inside) ov.prefab = prefabGhost();
      else if (state.tool === "erase") ov.eraseTargets = eraseTargetAt(L, { wx: h.wx, wy: h.wy });  else if (state.tool === "select" && state.hoverTarget && state.hoverTarget.kind !== "cell" && state.hoverTarget.kind !== "handle") ov.hoverTarget = state.hoverTarget;
    }
    const round = state.zooming ? (v: number) => v : Math.round;
    return {
      map: state.map, level: L, pxPerCell: state.view.zoom * dpr, originX: round(state.view.ox * dpr), originY: round(state.view.oy * dpr),
      dpr, styleId: state.styleId, showGrid: state.showGrid, showLight: state.showLight, below: state.showGhost ? levelBelow(state.map, L) : null, overlay: ov,
      safeTop: Math.round(insetTop * dpr), // device pixels under the level button; overlay labels keep below it
      safeCorner: { w: Math.round(corner.w * dpr), h: Math.round(corner.h * dpr) },
    };
  }

  /* ---- view ---- */
  function resize() {
    if (!canvas) return;
    const r = canvas.getBoundingClientRect();
    cssW = r.width; cssH = r.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = Math.max(1, Math.round(cssW * dpr)), hh = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== w || canvas.height !== hh) { canvas.width = w; canvas.height = hh; }
    if (needsFit && cssW > 50 && cssH > 50 && state.map) fitView();
    invalidate();
  }
  function fitView() {
    if (!state.map || cssW < 50 || cssH < 50) { needsFit = true; return; }
    needsFit = false; zoomAnim = null;
    // top: room for the level button (setInsetTop), so a fitted map starts below it, with room above the top row for an
    // object's rotate handle (24 px up, 9 px to click). With no inset this is the old centring.
    // left: room for Select, Measure and Erase (setInsetLeft), the same way.
    const L = level(), pad = 28, top = insetTop ? Math.max(pad, insetTop + 34) : pad, left = insetLeft ? Math.max(pad, insetLeft + 12) : pad;
    const fit = (right: number, bottom: number) => {
      const z = clamp(Math.min((cssW - left - right) / L.width, (cssH - top - bottom) / L.height), ZOOM_MIN, ZOOM_MAX);
      return { z, ox: left + Math.round((cssW - left - right - L.width * z) / 2), oy: top + Math.round((cssH - top - bottom - L.height * z) / 2) };
    };
    // Only a map that would reach under the zoom buttons (setCorner) makes room for them, beside or below, whichever keeps it larger.
    let f = fit(pad, pad);
    if (f.ox + L.width * f.z > cssW - corner.w && f.oy + L.height * f.z > cssH - corner.h) {
      const beside = fit(Math.max(pad, corner.w), pad), below = fit(pad, Math.max(pad, corner.h));
      f = beside.z > below.z ? beside : below;
    }
    state.view.zoom = f.z; state.view.ox = f.ox; state.view.oy = f.oy;
    invalidate(); Bus.emit("view");
  }
  /** The level button covers this many CSS pixels at the top of the canvas. Fitting the map and the Measure label keep clear of it. */
  let insetTop = 0;
  function setInsetTop(px: number) { insetTop = Math.max(0, Math.round(px) || 0); invalidate(); }
  /** Select, Measure and Erase cover this many CSS pixels at the left of the canvas. A fitted map starts to their right. */
  let insetLeft = 0;
  function setInsetLeft(px: number) { insetLeft = Math.max(0, Math.round(px) || 0); invalidate(); }
  /** The box the zoom buttons take in the map's lower right corner, in CSS px from the right and bottom edges (0 with none). A fitted map, the rotate arrow and the Measure label keep clear of it. */
  let corner = { w: 0, h: 0 };
  function setCorner(w: number, h: number) { corner = { w: Math.max(0, Math.round(w) || 0), h: Math.max(0, Math.round(h) || 0) }; invalidate(); }
  function centerOn(x: number, y: number) { state.view.ox = cssW / 2 - x * state.view.zoom; state.view.oy = cssH / 2 - y * state.view.zoom; invalidate(); }
  function markZooming() {
    state.zooming = true; clearTimeout(settleTimer!);
    settleTimer = setTimeout(() => { state.zooming = false; invalidate(); }, 140); // repaint sharp once the zoom settles
  }
  function applyZoom(px: number, py: number, z: number) {
    const v = state.view; z = clamp(z, ZOOM_MIN, ZOOM_MAX);
    v.ox = px - (px - v.ox) / v.zoom * z; v.oy = py - (py - v.oy) / v.zoom * z; v.zoom = z;
    markZooming(); invalidate(); Bus.emit("view");
  }
  /** Ease toward a zoom level around a fixed screen point. */
  function zoomTo(px: number, py: number, target: number) {
    target = clamp(target, ZOOM_MIN, ZOOM_MAX);
    if (reducedMotion()) { applyZoom(px, py, target); return; }
    zoomAnim = { px, py, target, last: performance.now() }; invalidate();
  }
  function stepZoom(now: number) {
    const a = zoomAnim;
    if (!a) return;
    const dt = Math.min(64, Math.max(1, now - a.last)); a.last = now;
    let z = state.view.zoom + (a.target - state.view.zoom) * (1 - Math.exp(-dt / 50));
    if (Math.abs(a.target - z) < a.target * 0.004) { z = a.target; zoomAnim = null; }
    applyZoom(a.px, a.py, z);
  }
  const zoomBy = (factor: number) => zoomTo(cssW / 2, cssH / 2, (zoomAnim ? zoomAnim.target : state.view.zoom) * factor);
  const toWorld = (px: number, py: number) => ({ wx: (px - state.view.ox) / state.view.zoom, wy: (py - state.view.oy) / state.view.zoom });

  /* ---- map lifecycle ---- */
  function setMap(map: GridMap) {
    if (state.mode === "fp") Raycaster.exit();
    state.map = map; state.levelIndex = Math.max(0, map.levels.findIndex((l) => l.objects.some((o) => o.typeId === "player_start"))); state.levelId = map.levels[state.levelIndex].id; state.selection = null; state.drag = null; tap = null; state.anchor = null; state.hover = null; state.hoverTarget = null; state.measure = null; clearJustPlaced();
    pushed.clear(); // the same file opened again has the same ids
    History.clear(); dirtyAll();
    syncPaletteToSetting(true); // the chosen object stays, as on a setting change (owner, 2026-12-11)
    needsFit = true;
    Bus.emit("map");
    fitView();
    invalidate();
  }
  /** The floor goes to the setting's own. The chosen object stays, on a setting change and when a map opens, because the library
      lists every object in every setting; only an unknown id, or a door id, falls back to one the setting offers. */
  function syncPaletteToSetting(keepObject: boolean) {
    const s = getSetting(state.map.settingId);
    state.terrainId = s.defaultTerrain;
    const cur = CATALOG_BY_ID[state.objectTypeId];
    if (keepObject && cur && cur.placement !== "edge") return;
    const offered = catalogFor(s.settingId).filter((e) => e.placement !== "edge");
    if (!offered.some((e) => e.typeId === state.objectTypeId)) state.objectTypeId = (offered[0] || CATALOG[6]).typeId;
  }
  function setSetting(settingId: string) {
    if (!SETTING_BY_ID[settingId] || settingId === state.map.settingId) return;
    History.exec(state.map, { t: "prop", L: null, key: "settingId", a: state.map.settingId, b: settingId });
    syncPaletteToSetting(true);
    Bus.emit("tool"); changed();
  }
  /** Make level i the current one. What belonged to the other level goes: the selection, the measure line, the place to walk from. */
  function openLevel(i: number) {
    state.levelIndex = i; state.levelId = level().id; state.selection = null; state.anchor = null; state.hoverTarget = null; state.measure = null; clearJustPlaced(); dirtyAll();
    Bus.emit("selection");
  }
  function setLevel(i: number, keepView?: boolean) {
    if (i < 0 || i >= state.map.levels.length) return;
    cancelDrag();
    const same = state.map.levels[i].width === level().width && state.map.levels[i].height === level().height;
    openLevel(i); Bus.emit("map");
    if (!keepView && !same) fitView();
    invalidate();
  }

  /* ---- mutations (all through History) ---- */
  function paintCell(x: number, y: number, erase: boolean) {
    const L = level();
    if (!inBounds(L, x, y)) return;
    const cur = L.cells[y][x];
    const next = erase || state.terrainId === VOID_BRUSH ? null : makeCell(state.terrainId, cur ? cur.note : "");
    if (cellsEqual(cur, next)) return;
    History.exec(state.map, { t: "cell", L: L.id, x, y, a: cur ? Object.assign({}, cur) : null, b: next });
  }
  function stamp(cx: number, cy: number, erase: boolean) {
    const n = state.brushSize, off = Math.floor((n - 1) / 2);
    for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) paintCell(cx - off + dx, cy - off + dy, erase);
  }
  function stampLine(x0: number, y0: number, x1: number, y1: number, erase: boolean) { // Bresenham, so fast drags leave no gaps
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy, x = x0, y = y0;
    for (let guard = 0; guard < 2000; guard++) {
      stamp(x, y, erase);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
    }
  }
  /** The edge that the Wall tool draws. A fence is saved as a kind of window (src/core/fences.ts). */
  const wallEdge = (): EdgeSpec => (state.wallType === "fence" ? { type: "window", variant: state.fenceVariant } : { type: state.wallType as EdgeType, variant: state.windowVariant });
  /** The edge that the Door tool puts here. A gate is of the fence it stands in: iron in a railing, wooden in any other, and the gate that stands here already stays the kind it is. */
  function doorEdge(x: number, y: number, side: EdgeSide): EdgeSpec {
    const def: EdgeSpec = (CATALOG_BY_ID[state.doorTypeId] || CATALOG_BY_ID.door_wood).edge!, cur = getEdge(level(), x, y, side);
    return !isGate(def as Edge) ? def : { ...def, variant: isGate(cur) ? cur!.variant : gateFor(fenceNear(level(), x, y, side)) };
  }
  /** What stays when a door is taken away: nothing, or the fence that a gate stood in. */
  const leftBehind = (x: number, y: number, side: EdgeSide): EdgeSpec | null => { const kind = isGate(getEdge(level(), x, y, side)) && fenceNear(level(), x, y, side); return kind ? { type: "window", variant: kind } : null; };
  /** A press of the Door tool, or the tap of a finger. moved: that finger slid here, so it places a door but opens and closes none. */
  function pressDoor({ x, y, side }: EdgePos, h: Hover, erase: boolean, moved: boolean) {
    const id = erase ? "" : state.doorTypeId, def = doorEdge(x, y, side), cur = getEdge(level(), x, y, side), again = !!putDoor && putDoor.id === id && putDoor.x === x && putDoor.y === y && putDoor.side === side && putDoor.step === History.newest() && twice(putDoor, h, true);
    if (again || (!erase && moved && def.state === "closed" && cur && cur.type === "door" && cur.variant === def.variant)) return; // the second press of a double click does nothing, so with Alt it leaves the fence of a gate
    // A click on a closed door of the chosen kind opens it, and the next one closes it.
    const opens = !erase && !!cur && cur.state === "closed" && edgesEqual(cur, makeEdge(x, y, side, def.type, def.state, def.variant));
    History.begin(erase ? "Remove door" : opens ? "Open door" : "Place door");
    putEdge(x, y, side, erase ? leftBehind(x, y, side) : opens ? { ...def, state: "open" } : def);
    if (History.commit()) changed();
    putDoor = { id, x, y, side, px: h.px, py: h.py, t: performance.now(), step: History.newest() };
  }
  function putEdge(x: number, y: number, side: EdgeSide, edge: EdgeSpec | null | undefined) {
    const L = level();
    if (!edgeValid(L, x, y, side)) return;
    const cur = getEdge(L, x, y, side);
    const next = edge ? makeEdge(x, y, side, edge.type, edge.state, edge.variant) : null;
    if (edgesEqual(cur, next)) return;
    History.exec(state.map, { t: "edge", L: L.id, x, y, side, a: cur ? Object.assign({}, cur) : null, b: next });
  }
  function addObjectTo(L: Level, o: MapObject) {
    clampObject(L, o);
    History.exec(state.map, { t: "obj", L: L.id, id: o.id, idx: L.objects.length, a: null, b: clone(o) });
    return o.id;
  }
  const addObject = (o: MapObject) => addObjectTo(level(), o);
  /** Change an object on any level through a mutator; no-op changes are not recorded. */
  function execObjOn(L: Level, id: string, mutate: (o: MapObject) => void) {
    const o = L && findObject(L, id);
    if (!o) return false;
    const b = clone(o); mutate(b); clampObject(L, b);
    if (JSON.stringify(b) === JSON.stringify(o)) return false;
    History.exec(state.map, { t: "obj", L: L.id, id, idx: null, a: clone(o), b });
    return true;
  }
  function updateObject(id: string, mutate: (o: MapObject) => void) {
    const L = level(), o = findObject(L, id), was = o && [o.x, o.y, o.w, o.h].join();
    if (!execObjOn(L, id, mutate)) return;
    const n = findObject(L, id)!;
    if ([n.x, n.y, n.w, n.h].join() !== was) pushed.delete(id); // moved or resized by hand
    changed();
  }
  const clearLink = (x: MapObject) => { x.props.linkedLevelId = null; x.props.linkedObjectId = null; };
  /** Break a connector's link on both ends. Call inside a transaction. */
  function unlinkRaw(L: Level, o: MapObject) {
    const pid = o.props.linkedObjectId;
    if (pid) { const loc = locateObject(state.map, pid); if (loc && loc.object.props.linkedObjectId === o.id) execObjOn(loc.level, pid, clearLink); }
    execObjOn(L, o.id, clearLink);
  }
  function inTx(label: string, fn: () => unknown) { const own = !History.inTransaction(); if (own) History.begin(label); fn(); if (own) History.commit(); }
  function removeObject(id: string) {
    const L = level(), i = L.objects.findIndex((o) => o.id === id);
    if (i < 0) return;
    inTx("Delete object", () => {
      if (L.objects[i].props.linkedObjectId) unlinkRaw(L, L.objects[i]);
      const j = L.objects.findIndex((o) => o.id === id);
      History.exec(state.map, { t: "obj", L: L.id, id, idx: j, a: clone(L.objects[j]), b: null });
    });
  }
  /** Every object of the current level that has this id, in one undo step. */
  function setVariant(ids: string[], variant: string) {
    edit(() => inTx("Change look", () => ids.forEach((id) => execObjOn(level(), id, (o) => { if (variant) o.props.variant = variant; else delete o.props.variant; }))));
  }
  function updateCell(x: number, y: number, mutate: (c: Cell) => void) {
    const L = level(), cur = getCell(L, x, y);
    if (!cur) return;
    const b = Object.assign({}, cur); mutate(b);
    if (cellsEqual(cur, b)) return;
    History.exec(state.map, { t: "cell", L: L.id, x, y, a: Object.assign({}, cur), b });
    changed();
  }
  function updateEdge(x: number, y: number, side: EdgeSide, mutate: (e: Edge) => void) {
    const cur = getEdge(level(), x, y, side);
    if (!cur) return;
    const b = Object.assign({}, cur); mutate(b);
    edit(() => putEdge(x, y, side, b));
  }
  /** Set a property on the map (levelId = null) or on a level. */
  function setProp(levelId: string | null, key: string, value: unknown) {
    const target = levelId ? levelById(levelId) : state.map;
    if (!target) return;
    let cur: unknown = target; for (const k of key.split(".")) cur = cur == null ? undefined : (cur as Record<string, unknown>)[k];
    if (JSON.stringify(cur) === JSON.stringify(value)) return;
    History.exec(state.map, { t: "prop", L: levelId, key, a: clone(cur === undefined ? null : cur), b: clone(value) });
    changed();
  }
  function fillRect(x0: number, y0: number, x1: number, y1: number, erase: boolean) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) paintCell(x, y, erase); }
  function buildRoom(x0: number, y0: number, x1: number, y1: number) {
    const L = level(), wall: EdgeSpec = { type: "wall" };
    fillRect(x0, y0, x1, y1, false);
    for (let x = x0; x <= x1; x++) { if (!getEdge(L, x, y0, "n")) putEdge(x, y0, "n", wall); if (!getEdge(L, x, y1 + 1, "n")) putEdge(x, y1 + 1, "n", wall); }
    for (let y = y0; y <= y1; y++) { if (!getEdge(L, x0, y, "w")) putEdge(x0, y, "w", wall); if (!getEdge(L, x1 + 1, y, "w")) putEdge(x1 + 1, y, "w", wall); }
  }
  /** Remove what an eraseTargets / eraseTargetAt list names, as one undo step. Objects first (removeObject unlinks a connector's partner), then edges, then floor. */
  function applyErase(t: EraseTargets) {
    if (eraseIsEmpty(t)) return false;
    inTx("Erase", () => {
      for (const id of t.objects) removeObject(id);
      for (const e of t.edges) putEdge(e.x, e.y, e.side, null);
      for (const c of t.cells) paintCell(c.x, c.y, true);
    });
    return true;
  }
  const eraseRect = (d: CellRect): CellRect => ({ x0: Math.min(d.x0, d.x1), y0: Math.min(d.y0, d.y1), x1: Math.max(d.x0, d.x1), y1: Math.max(d.y0, d.y1) });
  /** A press that never travelled past the drag threshold is a click: the topmost thing under the pointer. Otherwise the rectangle, under the chosen mode. */
  const eraseDragTargets = (L: Level, d: EraseDrag): EraseTargets => (d.moved ? eraseTargets(L, eraseRect(d), state.eraseMode) : eraseTargetAt(L, d.hit));
  function fillEmptyCells() {
    const L = level(), terrainId = getSetting(state.map.settingId).defaultTerrain;
    edit(() => {
      History.begin("Fill empty squares");
      for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) if (!L.cells[y][x]) History.exec(state.map, { t: "cell", L: L.id, x, y, a: null, b: makeCell(terrainId) });
      History.commit();
    });
  }

  /* ---- levels ---- */
  function freshLevelCopy(src: Level, name: string) {
    const copy = clone(src); copy.id = uid("lvl"); copy.name = name;
    for (const o of copy.objects) { o.id = uid("obj"); clearLink(o); }
    return copy;
  }
  function addLevel() {
    const L = level(), lowest = Math.min(...state.map.levels.map((l) => l.elevation));
    const n = makeLevel({ name: "Level " + (state.map.levels.length + 1), elevation: lowest - 10, width: L.width, height: L.height });
    History.exec(state.map, { t: "level", id: n.id, idx: state.map.levels.length, a: null, b: n });
    state.levelId = n.id; state.selection = null; changed(); Bus.emit("map"); // a square picked before would stay picked on the new level. While walking, syncWalk keeps the current level on the walker's instead
    return n.name;
  }
  function duplicateLevel() {
    const L = level(), copy = freshLevelCopy(L, L.name + " copy");
    History.exec(state.map, { t: "level", id: copy.id, idx: state.levelIndex + 1, a: null, b: copy });
    state.levelId = copy.id; state.selection = null; changed(); Bus.emit("map"); // as in addLevel: Delete would erase the picked square from the copy
    return copy.name;
  }
  function deleteLevel() {
    if (state.map.levels.length < 2) return false;
    const L = level(), idx = state.levelIndex;
    History.begin("Delete level");
    for (const other of state.map.levels) if (other !== L) for (const o of other.objects.slice()) if (o.props.linkedLevelId === L.id) execObjOn(other, o.id, clearLink);
    History.exec(state.map, { t: "level", id: L.id, idx, a: clone(L), b: null });
    History.commit();
    state.levelIndex = Math.max(0, idx - 1); state.levelId = level().id; state.selection = null;
    changed(); Bus.emit("map");
    return true;
  }
  function moveLevel(dir: number) {
    const ids = state.map.levels.map((l) => l.id), i = state.levelIndex, j = i + dir;
    if (j < 0 || j >= ids.length) return;
    const next = ids.slice(); [next[i], next[j]] = [next[j], next[i]];
    History.exec(state.map, { t: "order", a: ids, b: next });
    changed(); Bus.emit("map");
  }
  function resizeLevel(w: number, h: number) {
    const L = level(); w = clamp(Math.round(w), 1, MAX_SIZE); h = clamp(Math.round(h), 1, MAX_SIZE);
    if (w === L.width && h === L.height) return;
    const b = clone(L); b.width = w; b.height = h;
    b.cells = []; for (let y = 0; y < h; y++) { const row = []; for (let x = 0; x < w; x++) row.push(y < L.height && x < L.width && L.cells[y][x] ? Object.assign({}, L.cells[y][x]) : null); b.cells.push(row); }
    b.edges = b.edges.filter((e) => edgeValid(b, e.x, e.y, e.side));
    const gone = new Set(b.objects.filter((o) => o.x >= w || o.y >= h).map((o) => o.id)), loose = (o: MapObject) => !!o.props.linkedObjectId && gone.has(o.props.linkedObjectId); // led to stairs that go
    b.objects = b.objects.filter((o) => !gone.has(o.id)).map((o) => clampObject(b, o));
    b.objects.filter(loose).forEach(clearLink);
    History.begin("Resize level");
    for (const other of state.map.levels) if (other !== L) for (const o of other.objects.filter(loose)) execObjOn(other, o.id, clearLink);
    History.exec(state.map, { t: "level", id: L.id, idx: state.levelIndex, a: clone(L), b });
    History.commit();
    changed(); Bus.emit("map"); fitView();
  }

  /* ---- connectors ---- */
  function linkObjects(aId: string, bId: string) {
    const A = locateObject(state.map, aId), B = locateObject(state.map, bId);
    if (!A || !B || aId === bId) return;
    History.begin("Link connectors");
    unlinkRaw(A.level, A.object); unlinkRaw(B.level, findObject(B.level, bId)!);
    execObjOn(A.level, aId, (x: MapObject) => { x.props.linkedLevelId = B.level.id; x.props.linkedObjectId = bId; });
    execObjOn(B.level, bId, (x: MapObject) => { x.props.linkedLevelId = A.level.id; x.props.linkedObjectId = aId; });
    History.commit(); changed();
  }
  function unlinkObject(id: string) {
    const A = locateObject(state.map, id);
    if (!A) return;
    History.begin("Unlink connector"); unlinkRaw(A.level, A.object); History.commit(); changed();
  }
  /** Place the matching connector at the same cell on another level and link the pair. */
  function createCounterpart(id: string, targetLevelId: string) {
    const A = locateObject(state.map, id), T = levelById(targetLevelId);
    if (!A || !T || T === A.level) return null;
    const o = makeObject(COUNTERPART[A.object.typeId] || A.object.typeId, A.object.x, A.object.y, A.object.rotation);
    History.begin("Create linked connector");
    unlinkRaw(A.level, A.object);
    addObjectTo(T, o);
    execObjOn(A.level, id, (x: MapObject) => { x.props.linkedLevelId = T.id; x.props.linkedObjectId = o.id; });
    execObjOn(T, o.id, (x: MapObject) => { x.props.linkedLevelId = A.level.id; x.props.linkedObjectId = id; });
    History.commit(); changed();
    return o.id;
  }
  function gotoObject(id: string) {
    const loc = locateObject(state.map, id);
    if (!loc) return;
    setLevel(state.map.levels.indexOf(loc.level));
    if (state.tool !== "select") { state.tool = "select"; Bus.emit("tool"); }
    select({ kind: "object", ids: [id] });
  }

  /* ---- generators ---- */
  function generate(seed: string | number, opts?: GenOptions) {
    const made = Generators.run(state.map.settingId, seed, opts);
    if (!made) return false;
    History.begin("Generate layout");
    History.exec(state.map, { t: "prop", L: null, key: "seed", a: state.map.seed || null, b: made.seed });
    History.exec(state.map, { t: "levels", a: clone(state.map.levels), b: made.levels });
    History.commit();
    state.levelIndex = 0; state.levelId = level().id; state.selection = null;
    changed(); Bus.emit("map"); fitView();
    return true;
  }

  /* ---- selection and commands ---- */
  function select(sel: Selection | null) {
    const mode = !!sel && (sel.kind === "area") !== state.selectArea; // something else picked a selection of the other kind, such as Go to the other end
    if (mode) state.selectArea = !state.selectArea;
    state.selection = sel; invalidate(); Bus.emit("selection");
    if (mode) { updateCursor(); Bus.emit("tool"); }
  }
  function setSelectArea(on: boolean) {
    if (state.selectArea === on) return;
    cancelDrag();
    state.selectArea = on; state.selection = null; state.hoverTarget = null;
    updateCursor(); invalidate(); Bus.emit("selection"); Bus.emit("tool");
  }
  const area = createAreaTool({
    state, level, changed, select, applied: () => applied,
    showArea: () => { if (state.tool !== "select") setTool("select"); setSelectArea(true); },
    middle: () => { const w = toWorld(cssW / 2, cssH / 2); return { x: Math.floor(w.wx), y: Math.floor(w.wy) }; },
    toast: (message, kind, holds, again) => UI.toast(message, kind, holds, again),
    confirmBox: (title, message, yes, onYes, loses) => UI.confirmBox(title, message, yes, onYes, loses),
  });
  const dress = createDressTool({ state, level, changed, toast: (message, kind, holds) => UI.toast(message, kind, holds) });
  /** What a click of the Object tool does. */
  function setObjectMode(mode: ObjectMode) { cancelDrag(); clearJustPlaced(); setOption("objectMode", mode); }
  function validateSelection() {
    const s = state.selection, L = level();
    if (!s) return;
    let gone = false;
    if (s.kind === "object") { const ids = s.ids.filter((id) => findObject(L, id)); if (ids.length !== s.ids.length) { s.ids = ids; gone = true; } if (!ids.length) state.selection = null; }
    else if (s.kind === "edge" && !getEdge(L, s.x, s.y, s.side)) { state.selection = null; gone = true; } else if (s.kind === "cell" && !inBounds(L, s.x, s.y)) { state.selection = null; gone = true; }
    else if (s.kind === "area" && (s.x1 >= L.width || s.y1 >= L.height)) { // the level shrank
      state.selection = s.x0 < L.width && s.y0 < L.height ? Object.assign({}, s, { x1: Math.min(s.x1, L.width - 1), y1: Math.min(s.y1, L.height - 1) }) : null; gone = true;
    }
    if (gone) Bus.emit("selection");
  }
  function setTool(id: string) {
    if (!TOOLS.some((t) => t.id === id)) return;
    cancelDrag();
    state.tool = id as ToolId; state.hoverTarget = null; state.measure = null; clearJustPlaced();
    if (id !== "select" && state.selection) { state.selection = null; Bus.emit("selection"); }
    updateCursor(); invalidate(); Bus.emit("tool");
  }
  function setOption<K extends keyof EditorState>(key: K, value: EditorState[K]) { state[key] = value; invalidate(); Bus.emit("tool"); }
  function pickCatalog(typeId: string) {
    const e = CATALOG_BY_ID[typeId];
    if (!e) return;
    state.recent = [typeId, ...state.recent.filter((t) => t !== typeId)].slice(0, 6);
    if (e.placement === "edge") { state.doorTypeId = typeId; setTool("door"); } else { state.objectTypeId = typeId; state.placeRotation = 0; state.objectMode = "one"; setTool("object"); }
  }
  function rotate() {
    if (area.current()) { area.turn(); return; }
    const ids = selIds();
    if (ids.length) { inTx("Rotate", () => ids.forEach((id) => quarterTurn(id, 1))); changed(); }
    else if (state.tool === "object" && state.objectMode !== "one") { if (state.objectMode === "dress") dress.again(); }
    else if (state.tool === "object") { state.placeRotation = (state.placeRotation + 90) % 360; invalidate(); Bus.emit("tool"); }
    else if (state.tool === "prefab") { state.prefabRot = (state.prefabRot + 1) % 4; invalidate(); Bus.emit("tool"); }
  }
  function deleteSelection() {
    const s = state.selection;
    if (!s) return;
    if (s.kind === "area") { area.remove(); return; }
    edit(() => {
      if (s.kind === "object") inTx("Delete", () => s.ids.slice().forEach(removeObject));
      else if (s.kind === "edge") putEdge(s.x, s.y, s.side, leftBehind(s.x, s.y, s.side));
      else if (s.kind === "cell") { const L = level(), cur = getCell(L, s.x, s.y); if (cur) History.exec(state.map, { t: "cell", L: L.id, x: s.x, y: s.y, a: Object.assign({}, cur), b: null }); }
    });
  }
  /** The objects that were cut last, and the level they stood on. */
  let cutFrom: { clip: ClipboardPayload; levelId: string } | null = null;
  function copySelection(cut?: boolean) {
    const L = level(), objs = selIds().map((id) => findObject(L, id)).filter(Boolean) as MapObject[];
    if (!objs.length) return null;
    state.clipboard = { gridwalkClipboard: 1, x0: Math.min(...objs.map((o) => o.x)), y0: Math.min(...objs.map((o) => o.y)), objects: clone(objs) }; state.areaClip = null;
    cutFrom = cut ? { clip: state.clipboard, levelId: L.id } : null;
    return JSON.stringify(state.clipboard);
  }
  /** Whether a paste brings back what was cut here, and not a copy: the same rule as for an area (area-tool.ts, originOf). While none of it is on the map, it comes back as itself. */
  function bringsBack(src: ClipboardPayload): boolean {
    if (!cutFrom || (src !== cutFrom.clip && JSON.stringify(src) !== JSON.stringify(cutFrom.clip))) return false;
    const { levels } = state.map, ids = new Set(src.objects.map((o) => o.id)), { levelId } = cutFrom;
    return levels.some((l) => l.id === levelId) && !levels.some((l) => l.objects.some((o) => ids.has(o.id)));
  }
  /** Paste objects at the hovered cell, or one cell down-right of where they were copied. With no payload, an area that was copied last goes first. */
  function paste(payload?: ClipboardPayload | null, nudge1?: boolean) {
    if (!payload && state.areaClip) return area.paste();
    const src = payload || state.clipboard, L = level(), h = state.hover;
    if (!src || !Array.isArray(src.objects) || !src.objects.length) return false;
    const ax = !nudge1 && h && h.inside ? h.cx : src.x0 + 1, ay = !nudge1 && h && h.inside ? h.cy : src.y0 + 1, ids: string[] = [];
    // A creature that was cut keeps its number, unless another one has that label by now.
    const back = bringsBack(src), free = (o: MapObject) => !L.objects.some((q) => q.typeId === o.typeId && q.props.label === o.props.label), kept = back ? src.objects.filter((o) => isAutoLabel(o.typeId, o.props.label) && free(o)) : [], renamed: [string, string][] = [];
    History.begin("Paste");
    for (const o of src.objects) {
      if (typeof o.typeId !== "string") continue;
      const n = makeObject(o.typeId, 0, 0, o.rotation);
      n.w = o.w || n.w; n.h = o.h || n.h; n.x = (o.x - src.x0) + ax; n.y = (o.y - src.y0) + ay;
      n.props = Object.assign(n.props, clone(o.props || {})); clearLink(n);
      if (back) { n.id = o.id; pushed.delete(n.id); }
      if (isAutoLabel(n.typeId, n.props.label) && !(kept.includes(o) && free(o))) n.props.label = creatureLabel(L, n.typeId, kept); // "Goblin 3" copied is "Goblin 4": never two with one number. A label the DM wrote is copied as it is.
      if (back && n.props.label !== o.props.label) renamed.push([o.props.label, n.props.label]);
      ids.push(addObjectTo(L, n));
    }
    History.commit();
    if (state.tool !== "select" || state.selectArea) { state.tool = "select"; state.selectArea = false; updateCursor(); Bus.emit("tool"); }
    state.selection = ids.length ? { kind: "object", ids } : null;
    Bus.emit("selection"); changed();
    if (renamed.length) { const op = History.newest(); UI.toast(renamedSay(renamed, false), "warn", () => History.newest() === op); } // as after a paste of an area: it goes away with the next step
    return ids.length > 0;
  }
  function duplicateSelection() { if (area.current()) area.duplicate(); else if (copySelection()) paste(null, true); }
  function selectAll() {
    if (tap || state.selectArea) cancelDrag();
    if (state.tool !== "select") { state.tool = "select"; Bus.emit("tool"); }
    if (state.selectArea) { area.markAll(); return; }
    const ids = level().objects.map((o) => o.id);
    select(ids.length ? { kind: "object", ids } : null);
  }
  function nudge(dx: number, dy: number) {
    if (area.current()) { area.nudge(dx, dy); return; }
    const ids = selIds();
    ids.forEach((id) => pushed.delete(id)); // moved by hand: it turns about its new place
    if (ids.length) edit(() => inTx("Nudge", () => ids.forEach((id) => execObjOn(level(), id, (o) => { o.x += dx; o.y += dy; }))));
    else { state.view.ox -= dx * state.view.zoom * 2; state.view.oy -= dy * state.view.zoom * 2; invalidate(); }
  }
  function undo() { stepHistory("undo"); }
  function redo() { stepHistory("redo"); }
  function stepHistory(dir: "undo" | "redo") {
    const preview = ["rect", "wall", "erase", "mark", "area", "scatter"].includes(state.drag?.type ?? ""); // these show what letting go would do, and change nothing until then
    const drag = cancelDrag(); clearJustPlaced();
    if (drag && (drag.back || preview)) return; // taking the drag back is all this press does: a step too would lose two things to one Undo
    historyStep = dir;
    try { const was = level(), at = state.levelIndex; if (History[dir](state.map) !== null) { syncAfterHistory(dir, was, at); area.afterHistory(dir); } } finally { historyStep = null; }
  }
  /** Show the level that the step belongs to (History.leadsTo). While walking, the walker stays on its level instead (syncWalk). */
  function followHistory(current: string) {
    const goal = state.mode === "fp" ? null : History.leadsTo(state.map, current);
    if (goal) openLevel(state.map.levels.findIndex((l) => l.id === goal));
  }
  /** was and at: the level on screen before the step, and its place in the list. */
  function syncAfterHistory(dir: "undo" | "redo", was: Level, at: number) {
    const walking = state.mode === "fp";
    followHistory(was.id);
    if (!TERRAIN_BY_ID[state.terrainId] && state.terrainId !== VOID_BRUSH) state.terrainId = getSetting(state.map.settingId).defaultTerrain;
    fixLevelIndex(); // first: the "tool" listeners redraw the bar, which reads the current level, and an undone Add level may have removed it
    if (walking) followHistory(state.levelId); // the step ended Walk, so the map is on screen now
    dirtyAll(); Bus.emit("tool"); changed(); Bus.emit("map");
    const L = level();
    if (state.mode === "fp" || L.id === was.id) return;
    if (L.width !== was.width || L.height !== was.height) fitView(); // as when the DM picks the level in the list
    // A whole layout that was replaced can bring a level of the same name to the same place: the DM is still where they were.
    if (state.levelIndex !== at || L.name !== was.name || levelById(was.id)) UI.toast((dir === "undo" ? "Undo" : "Redo") + " took you to " + L.name + ".");
  }
  /** Drop the drag in progress and put back what it had changed. False when there was none; back says that something on the map was put back. */
  function cancelDrag() {
    const waited = tap;
    tap = atPress = null;
    if (waited) { state.hover = null; invalidate(); return { back: true }; } // the preview under a finger: nothing was placed yet
    const d: DragWithBefore | null = state.drag;
    if (!d) return false;
    let back = false; // something is put back, and the text of the map with it
    if (d.before) { const L = level(); for (const b of d.before) { const o = findObject(L, b.id); if (o && JSON.stringify(o) !== JSON.stringify(b)) { back = true; dirtyObj(o); Object.assign(o, clone(b)); dirtyObj(o); } } }
    if (d.type === "mark") select(null);
    state.drag = null; updateCursor();
    const n = applied;
    edit(() => { if (History.inTransaction()) History.cancel(state.map); });
    if (back) changed();
    return { back: back || applied !== n };
  }
  /** Esc: cancel a drag first, then clear a measurement, then clear the selection. Returns true if it did something. */
  function escape() {
    if (state.measure) { state.drag = null; state.measure = null; updateCursor(); invalidate(); return true; }
    if (cancelDrag()) return true;
    if (state.selection) { select(null); return true; }
    if (state.justPlaced) { clearJustPlaced(); updateCursor(); invalidate(); return true; }
    return false;
  }
  function ghostPlacement(): GhostObject | null {
    const e = CATALOG_BY_ID[state.objectTypeId], L = level(), h = state.hover;
    if (!e || !h) return null;
    const o: GhostObject = { typeId: e.typeId, rotation: state.placeRotation, w: e.footprint[0], h: e.footprint[1], x: 0, y: 0 }, variant = state.variants[variantsOf(e.typeId)?.id ?? ""];
    if (variant) o.props = { variant };
    const [ew, eh] = effSize(o);
    o.x = clamp(Math.round(h.wx - ew / 2), 0, Math.max(0, L.width - ew));
    o.y = clamp(Math.round(h.wy - eh / 2), 0, Math.max(0, L.height - eh));
    return o;
  }

  /* ---- prebuilts ---- */
  const ghostCache = new Map<string, HTMLCanvasElement>();
  const pieceGhosts = new WeakMap<Piece, { look: string; img: HTMLCanvasElement; pad: number }>(); // by the piece itself: a prebuilt that is read again is drawn again
  /** A picture of a piece at a place: an area on the move, or one of the DM's own prebuilts under the pointer. */
  function pieceGhost(piece: Piece, at: CellPos): PrefabGhost {
    const look = state.map.settingId + "|" + state.styleId; let g = pieceGhosts.get(piece);
    if (!g || g.look !== look) {
      const { level: lv, pad } = MyPrebuilts.pieceLevel(piece), px = clamp(Math.floor(2400 / Math.max(lv.width, lv.height)), 8, 40); // a large area is drawn smaller, not on a canvas of its full size
      g = { look, pad, img: Render2D.renderToCanvas({ settingId: state.map.settingId, gridFeetPerCell: GRID_FEET, levels: [lv] }, lv, px, { styleId: state.styleId, labels: false, showLight: false }) };
      // An empty square of a piece leaves the map under it alone, so the picture shows the map there too. The rim keeps the walls whole.
      const c = g.img.getContext("2d")!, m = pad + (Render2D.STYLES[state.styleId]?.sketch ? 1 : 0), rim = Math.ceil(px * 0.14);
      const filled = (x: number, y: number) => !!piece.cells[y]?.[x] || piece.objects.some((o) => { const [w, h] = effSize(o); return x >= o.x && x < o.x + w && y >= o.y && y < o.y + h; });
      c.setTransform(1, 0, 0, 1, 0, 0);
      for (let y = -m; y < piece.h + m; y++) for (let x = -m; x < piece.w + m; x++) if (!filled(x, y)) {
        const l = filled(x - 1, y) ? rim : 0, t = filled(x, y - 1) ? rim : 0;
        c.clearRect((x + m) * px + l, (y + m) * px + t, px - l - (filled(x + 1, y) ? rim : 0), px - t - (filled(x, y + 1) ? rim : 0));
      }
      pieceGhosts.set(piece, g);
    }
    return { x: at.x, y: at.y, w: piece.w, h: piece.h, img: g.img, margin: g.pad + (Render2D.STYLES[state.styleId]?.sketch ? 1 : 0) };
  }
  /** Where the prebuilt under the cursor would land, with a rendered preview of it. */
  function prefabGhost(): PrefabGhost | null {
    const h = state.hover, L = level(), ground = getSetting(state.map.settingId).defaultTerrain, pf = MyPrebuilts.find(state.prefabId, state.prefabRot, ground);
    if (!h || !pf) return null;
    const x = clamp(Math.round(h.wx - pf.w / 2), 0, Math.max(0, L.width - pf.w)), y = clamp(Math.round(h.wy - pf.h / 2), 0, Math.max(0, L.height - pf.h));
    if (pf.piece) return Object.assign(pieceGhost(pf.piece, roomFor(L, pf.piece, { x, y }) || { x, y }), { pf });
    const key = [pf.id, state.prefabRot, state.map.settingId, state.styleId].join("|");
    let img = ghostCache.get(key);
    if (!img) {
      if (ghostCache.size > 24) ghostCache.clear();
      const lv = MyPrebuilts.levelOf(pf);
      img = Render2D.renderToCanvas({ settingId: state.map.settingId, gridFeetPerCell: GRID_FEET, levels: [lv] }, lv, 40, { styleId: state.styleId, labels: false, showLight: false });
      ghostCache.set(key, img);
    }
    return { x, y, w: pf.w, h: pf.h, img, margin: Render2D.STYLES[state.styleId] && Render2D.STYLES[state.styleId].sketch ? 1 : 0, pf };
  }
  function pickPrefab(id: string) {
    if (!MyPrebuilts.find(id)) return;
    state.prefabId = id; state.prefabRot = 0; setTool("prefab");
  }
  /** Stamp the chosen prebuilt: floor, walls and objects, as one undo step. Whatever stood in its way is removed first. */
  function stampPrefab() {
    const gp = prefabGhost(), L = level();
    if (!gp || !gp.pf) return false;
    if (gp.pf.piece) {
      const { piece, name } = gp.pf, { ops, leftOut } = stampArea(state.map, L, piece, gp);
      edit(() => inTx("Place " + name, () => ops.forEach((op) => History.exec(state.map, op))));
      if (piece.w > L.width || piece.h > L.height) UI.toast("This level is smaller than " + name + ", so a part of it was left\u00a0out.", "warn");
      else if (leftOut.length) UI.toast("Left out, because the level ends there: " + nameList(leftOut) + ".", "warn");
      return true;
    }
    const pf = gp.pf, x0 = gp.x, y0 = gp.y, covered = (x: number, y: number) => { const px = x - x0, py = y - y0; return px >= 0 && py >= 0 && px < pf.w && py < pf.h && !!pf.cells[py][px]; };
    History.begin("Place " + pf.name);
    for (const o of L.objects.slice()) { const [ew, eh] = effSize(o); let hit = false; for (let y = o.y; y < o.y + eh && !hit; y++) for (let x = o.x; x < o.x + ew; x++) if (covered(x, y)) { hit = true; break; } if (hit) removeObject(o.id); }
    for (let y = 0; y < pf.h; y++) for (let x = 0; x < pf.w; x++) {
      const X = x0 + x, Y = y0 + y;
      if (!pf.cells[y][x] || !inBounds(L, X, Y)) continue;
      const cur = L.cells[Y][X], next = makeCell(pf.cells[y][x]!, cur ? cur.note : "");
      if (!cellsEqual(cur, next)) History.exec(state.map, { t: "cell", L: L.id, x: X, y: Y, a: cur ? Object.assign({}, cur) : null, b: next });
    }
    for (const e of pf.edges) putEdge(x0 + e.x, y0 + e.y, e.side, e.type === "none" ? null : (e as Edge));
    for (const q of pf.objects) {
      const [ew, eh] = effSize(q);
      if (q.x + x0 < 0 || q.y + y0 < 0 || q.x + x0 + ew > L.width || q.y + y0 + eh > L.height) continue;
      const o = makeObject(q.typeId, q.x + x0, q.y + y0, q.rotation); Object.assign(o.props, clone(q.props)); addObject(o);
    }
    if (History.commit()) { dirtyRect(x0 - 2, y0 - 2, x0 + pf.w + 2, y0 + pf.h + 2); changed(); }
    return true;
  }

  /* ---- first person ---- */
  /** Where a walk starts: a given cell, the selected cell, the player start, the last click, or any floor. */
  function walkStart(cell?: CellPos | null): WalkStart | null {
    const L = level(), s = state.selection, ok = (x: number, y: number) => !!getCell(L, x, y);
    if (cell && ok(cell.x, cell.y)) return { x: cell.x + 0.5, y: cell.y + 0.5, angle: -Math.PI / 2 };
    if (s && s.kind === "cell" && ok(s.x, s.y)) return { x: s.x + 0.5, y: s.y + 0.5, angle: -Math.PI / 2 };
    const ps = L.objects.find((o) => o.typeId === "player_start");
    if (ps && ok(ps.x, ps.y)) return { x: ps.x + 0.5, y: ps.y + 0.5, angle: (ps.rotation - 90) * Math.PI / 180 };
    if (state.anchor && ok(state.anchor.x, state.anchor.y)) return { x: state.anchor.x + 0.5, y: state.anchor.y + 0.5, angle: -Math.PI / 2 };
    for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) if (ok(x, y) && !(objectAt(L, x, y) && (CATALOG_BY_ID[objectAt(L, x, y)!.typeId] || {}).blocksMovement)) return { x: x + 0.5, y: y + 0.5, angle: 0 };
    return null;
  }
  function enterFirstPerson(cell?: CellPos | null) {
    cancelDrag();
    const start = walkStart(cell);
    if (!start) return "Paint some floor first: there is nowhere to stand on this level.";
    if (!Raycaster.enter(state.map, state.levelIndex, start)) return "First person could not start in this browser.";
    state.mode = "fp"; clearJustPlaced(); Bus.emit("mode");
    return null;
  }
  /** Called by the raycaster when the walk ends: show the editor where the player stood. */
  function leaveFirstPerson(at: { levelIndex: number; x: number; y: number } | null) {
    state.mode = "2d";
    if (at) {
      if (at.levelIndex !== state.levelIndex) setLevel(at.levelIndex, true);
      if (state.view.zoom < 20) state.view.zoom = 28;
      centerOn(at.x, at.y); state.anchor = { x: Math.floor(at.x), y: Math.floor(at.y) }; dirtyAll();
    }
    Bus.emit("mode"); resize(); invalidate();
  }

  /* ---- pointer input ---- */
  const pos = (ev: MouseEvent): Point => { const r = canvas!.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
  function updateHover(p: Point) {
    const L = level(), w = toWorld(p.x, p.y), cx = Math.floor(w.wx), cy = Math.floor(w.wy);
    state.hover = { cx, cy, wx: w.wx, wy: w.wy, px: p.x, py: p.y, inside: inBounds(L, cx, cy), edge: nearestEdge(L, w.wx, w.wy) };
    return state.hover;
  }
  /** An object this small on the screen is one that a press inside moves: the selected one, whose resize handle reaches 4 pixels into it, and another one, whose middle the handles of the selected one can cover. */
  const SMALL_PX = 16, SMALL_BESIDE_PX = 24;
  /** What the Select tool would act on at the pointer: a handle, an edge, an object or a cell. A finger also reaches the turn handle from around it, where nothing else is. */
  function hitTest(h: Hover, touch = false): HitTarget | null {
    const L = level(), hd = handles(), o = objectAt(L, h.cx, h.cy);
    const turn = (reach: number): HitTarget | null => hd && Math.hypot(h.px - hd.rotate.x, h.py - hd.rotate.y) <= reach ? { kind: "handle", which: "rotate", id: hd.o.id } : null;
    if (hd) {
      const small = (x: MapObject, px: number) => { const [w, d] = effSize(x); return Math.min(w, d) * state.view.zoom < px && h.cx >= x.x && h.cx < x.x + w && h.cy >= x.y && h.cy < x.y + d; };
      if (!small(hd.o, SMALL_PX) && !(o && o !== hd.o && small(o, SMALL_BESIDE_PX))) {
        const t = turn(9); if (t) return t;
        if (Math.abs(h.px - hd.resize.x) <= 8 && Math.abs(h.py - hd.resize.y) <= 8) return { kind: "handle", which: "resize", id: hd.o.id };
      }
    }
    const e = h.edge && h.edge.dist < 0.17 ? getEdge(L, h.edge.x, h.edge.y, h.edge.side) : null;
    if (e) return { kind: "edge", x: e.x, y: e.y, side: e.side };
    if (o) return { kind: "object", id: o.id };
    return touch && turn(FINGER_HIT) || (h.inside ? { kind: "cell", x: h.cx, y: h.cy } : null);
  }
  function updateCursor() {
    if (!canvas) return;
    const d = state.drag, t = state.hoverTarget;
    let cur = "crosshair";
    if (d && d.type === "pan") cur = "grabbing"; else if (state.spaceDown) cur = "grab";
    else if (state.tool === "object" && state.badgeHover && !state.altDown) cur = "pointer";
    else if (state.tool === "select" && state.selectArea) cur = d && d.type === "area" ? "grabbing" : !d && area.over(state.hover) ? "move" : "crosshair";
    else if (state.tool === "select") cur = d && (d.type === "move" || d.type === "rotate") ? "grabbing" : d && d.type === "resize" ? "nwse-resize" : !t ? "default" : t.kind === "handle" ? (t.which === "resize" ? "nwse-resize" : "grab") : t.kind === "object" ? "move" : t.kind === "edge" ? "pointer" : "default";
    canvas.style.cursor = cur;
  }
  function wallRun(L: Level, d: WallDrag, wx: number, wy: number) {
    const dx = wx - d.wx0, dy = wy - d.wy0;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 0.3) return d.start ? [d.start] : [];
    const out: EdgePos[] = [];
    if (Math.abs(dx) >= Math.abs(dy)) { // horizontal run along the grid line nearest the press point
      const y = clamp(Math.round(d.wy0), 0, L.height), a = clamp(Math.floor(d.wx0), 0, L.width - 1), b = clamp(Math.floor(wx), 0, L.width - 1);
      for (let x = Math.min(a, b); x <= Math.max(a, b); x++) out.push({ x, y, side: "n" });
    } else {
      const x = clamp(Math.round(d.wx0), 0, L.width), a = clamp(Math.floor(d.wy0), 0, L.height - 1), b = clamp(Math.floor(wy), 0, L.height - 1);
      for (let y = Math.min(a, b); y <= Math.max(a, b); y++) out.push({ x, y, side: "w" });
    }
    return out;
  }
  /** Live-edit helper for drags: change objects in place and repaint just their surroundings. */
  function liveEdit(ids: string[], fn: (o: MapObject) => void) {
    const L = level(); let any = false;
    for (const id of ids) { const o = findObject(L, id); if (!o) continue; const key = o.x + "," + o.y + "," + o.w + "," + o.h + "," + o.rotation; dirtyObj(o); fn(o); const k2 = o.x + "," + o.y + "," + o.w + "," + o.h + "," + o.rotation; dirtyObj(o); if (key !== k2) any = true; }
    return any;
  }

  /** Where the first two fingers are: how far apart, and the point between them. */
  function twoFingers() {
    const [a, b] = [...pointers.values()];
    return { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }
  /** Takes back what a press began, with what was selected and measured, and where Walk would start, before it: for a second finger, and for a touch that the system takes away. */
  function callOff() {
    const was = atPress;
    cancelDrag();
    if (was) { state.measure = was.measure; state.anchor = was.anchor; invalidate(); if (state.selection !== was.selection) { select(was.selection); validateSelection(); } }
  }
  function onDown(ev: PointerEvent) {
    if (!state.map || state.mode !== "2d") return;
    try { canvas!.setPointerCapture(ev.pointerId); } catch (e) { /* not fatal */ }
    const p = pos(ev);
    pointers.set(ev.pointerId, p);
    if (pointers.size === 2) { // two fingers: pan + pinch zoom
      callOff(); zoomAnim = null; // a zoom button that still eases would pull against the fingers
      state.hover = null; // no preview of something that will not be placed
      pinch = twoFingers();
      return;
    }
    if (pointers.size > 2) return;
    atPress = { ...state };
    state.altDown = ev.altKey;
    if (ev.button === 1 || ev.button === 2 || (ev.button === 0 && state.spaceDown)) {
      zoomAnim = null;
      state.drag = { type: "pan", px: p.x, py: p.y, ox: state.view.ox, oy: state.view.oy };
      updateCursor(); ev.preventDefault(); return;
    }
    if (ev.button !== 0) return;
    const h = updateHover(p);
    if (finger(ev) && /door|prefab|object[od]/.test(state.tool + state.objectMode)) { tap = h; slid = false; onMove(ev); } // Objects with "one" or "dress"; "scatter" draws a stroke. onMove shows the preview
    else press(ev, h);
  }
  /** What the tool does at h: when the button or the pen goes down, or a finger. For the tools of `tap`, when that finger lifts. */
  function press(ev: PointerEvent, h: Hover) {
    const L = level(), erase = ev.altKey;
    if (state.tool === "object" && overBadge(h, ev)) { // a click on the badge turns the object and never places one; Shift turns it the other way
      const id = state.justPlaced!.id;
      if (rotateObject(id, ev.shiftKey ? -1 : 1)) setJustPlaced(id);
      state.badgeHover = overBadge(h, ev); updateCursor(); invalidate(); Bus.emit("hover"); return;
    }
    clearJustPlaced();
    if (h.inside) state.anchor = { x: h.cx, y: h.cy };
    switch (state.tool) {
      case "brush":
        History.begin(erase ? "Erase floor" : "Paint floor");
        if (ev.shiftKey) { const x = clamp(h.cx, 0, L.width - 1), y = clamp(h.cy, 0, L.height - 1); state.drag = { type: "rect", mode: "paint", x0: x, y0: y, x1: x, y1: y, erase }; }
        else { state.drag = { type: "paint", lastX: h.cx, lastY: h.cy, erase }; edit(() => stamp(h.cx, h.cy, erase)); }
        break;
      case "room": {
        const x = clamp(h.cx, 0, L.width - 1), y = clamp(h.cy, 0, L.height - 1);
        state.drag = { type: "rect", mode: "room", x0: x, y0: y, x1: x, y1: y, erase: false };
        break;
      }
      case "wall":
        state.drag = { type: "wall", wx0: h.wx, wy0: h.wy, start: h.edge, edges: h.edge ? [h.edge] : [], erase: erase || state.wallType === "erase" };
        break;
      case "door":
        if (h.edge) pressDoor(h.edge, h, erase, ev.type === "pointerup" && slid);
        break;
      case "object":
        if (state.objectMode === "scatter") state.drag = dress.start(h, erase);
        else if (erase) { const o = objectAt(L, h.cx, h.cy); if (o) { removeObject(o.id); changed(); } } else if (state.objectMode === "dress") { dress.fill(h); }
        else if (h.inside) {
          const g = ghostPlacement(), last = putDown && findObject(L, putDown.id), now = performance.now(), creature = !!g && !!CATALOG_BY_ID[g.typeId]?.creature;
          if (g && last && last.typeId === g.typeId && last.rotation === g.rotation && twice(putDown!, h, last.x === g.x && last.y === g.y)) {
            if (!creature) setJustPlaced(last.id); // the press took its rotate badge away
          } else if (g) {
            const n = makeObject(g.typeId, g.x, g.y, g.rotation); Object.assign(n.props, g.props);
            if (creature) n.props.label = creatureLabel(L, g.typeId); // the label is part of the placing op, so one undo removes both
            addObject(n); changed(); putDown = { id: n.id, px: h.px, py: h.py, t: now };
            if (!creature) setJustPlaced(n.id);
          }
        }
        break;
      case "prefab": {
        const g = h.inside ? prefabGhost() : null, what = [state.prefabId, state.prefabRot, L.id].join();
        if (!g || (stamped && stamped.what === what && stamped.step === History.newest() && twice(stamped, h, stamped.x === g.x && stamped.y === g.y))) break;
        stampPrefab(); stamped = { what, x: g.x, y: g.y, px: h.px, py: h.py, t: performance.now(), step: History.newest() };
        break;
      }
      case "measure": {
        const x = clamp(h.cx, 0, L.width - 1), y = clamp(h.cy, 0, L.height - 1);
        state.measure = { levelId: L.id, x0: x, y0: y, x1: x, y1: y, radius: ev.shiftKey };
        state.drag = { type: "measure" };
        break;
      }
      case "erase": { // nothing changes until the button goes up, so Esc mid-drag leaves the map alone
        const x = clamp(h.cx, 0, L.width - 1), y = clamp(h.cy, 0, L.height - 1);
        state.drag = { type: "erase", x0: x, y0: y, x1: x, y1: y, hit: { wx: h.wx, wy: h.wy }, px: h.px, py: h.py, moved: false };
        break;
      }
      case "select": {
        if (state.selectArea) { state.drag = area.press(h, ev.shiftKey); break; }
        const hit = hitTest(h, finger(ev)), ids = selIds();
        if (hit && hit.kind === "handle") {
          const o = findObject(L, hit.id)!, [ew, eh] = effSize(o);
          const press: HandleDrag = { type: hit.which, ids: [o.id], before: [clone(o)], cx: o.x + ew / 2, cy: o.y + eh / 2, moved: false, px: h.px, py: h.py };
          state.drag = press;
        } else if (hit && hit.kind === "edge") select(hit);
        else if (hit && hit.kind === "object") {
          if (ev.shiftKey) { const next = ids.includes(hit.id) ? ids.filter((i) => i !== hit.id) : [...ids, hit.id]; select(next.length ? { kind: "object", ids: next } : null); }
          else {
            const moving = ids.includes(hit.id) ? ids.slice() : [hit.id];
            if (!ids.includes(hit.id)) select({ kind: "object", ids: moving });
            state.drag = { type: "move", ids: moving, startCx: h.cx, startCy: h.cy, before: moving.map((id) => clone(findObject(L, id)!)), moved: false };
          }
        } else state.drag = { type: "marquee", x0: h.wx, y0: h.wy, x1: h.wx, y1: h.wy, cell: hit, add: ev.shiftKey, moved: false };
        break;
      }
    }
    updateCursor(); invalidate(); Bus.emit("hover");
  }

  const HANDLE_SLOP = 4; // CSS px
  /** True once the pointer has left the press on a handle. The handles sit outside the object, so without this a twitch of the hand resized or turned it. After that the drag stays live, also back at the start. */
  const pulled = (d: HandleDrag, h: Hover) => (d.moved = d.moved || apart(h, d) >= HANDLE_SLOP);

  function onMove(ev: PointerEvent) {
    if (!state.map || state.mode !== "2d") return;
    const p = pos(ev);
    if (pointers.has(ev.pointerId)) pointers.set(ev.pointerId, p);
    if (pinch) { // set while two fingers or more are down
      const was = pinch; pinch = twoFingers();
      state.view.ox += pinch.mx - was.mx; state.view.oy += pinch.my - was.my;
      applyZoom(pinch.mx, pinch.my, state.view.zoom * pinch.dist / was.dist); return;
    }
    state.altDown = ev.altKey;
    const d = state.drag, L = level();
    if (d && d.type === "pan") { state.view.ox = d.ox + (p.x - d.px); state.view.oy = d.oy + (p.y - d.py); invalidate(); return; }
    if (finger(ev) && !d && !tap) return; // the finger that stays after a pinch, or one that was called off
    let h = updateHover(p);
    if (tap) { // the preview is under the finger: a tremble leaves it where it is, and past that it goes along and lands where the finger lifts
      if (!slid && apart(h, tap) <= TAP_PX) h = state.hover = tap;
      else if (/objectd/.test(state.tool + state.objectMode) || overBadge(tap, ev)) tap = state.hover = null; // a room and the turn arrow take a tap only
      else {
        clearJustPlaced(); slid = true; tap = h;
        if (document.elementFromPoint(ev.clientX, ev.clientY) !== canvas) state.hover = null; // over the panel, a bar or a button on the map: no preview, and nothing is placed there
      }
    }
    if (d) {
      if (d.type === "paint") {
        if (h.cx !== d.lastX || h.cy !== d.lastY) { edit(() => stampLine(d.lastX, d.lastY, h.cx, h.cy, d.erase)); d.lastX = h.cx; d.lastY = h.cy; }
      } else if (d.type === "rect") { d.x1 = clamp(h.cx, 0, L.width - 1); d.y1 = clamp(h.cy, 0, L.height - 1); }
      else if (d.type === "erase") { // a wobble of a few pixels is still a click, even across a wall line; past that it is a drag
        d.x1 = clamp(h.cx, 0, L.width - 1); d.y1 = clamp(h.cy, 0, L.height - 1);
        if (!d.moved && apart(h, d) > Math.max(6, 0.3 * state.view.zoom)) d.moved = true;
      }
      else if (d.type === "measure") { const m = state.measure; if (m) { m.x1 = clamp(h.cx, 0, L.width - 1); m.y1 = clamp(h.cy, 0, L.height - 1); m.radius = ev.shiftKey; } }
      else if (d.type === "wall") d.edges = wallRun(L, d, h.wx, h.wy);
      else if (d.type === "mark" || d.type === "area") area.pull(d, h);
      else if (d.type === "scatter") dress.pull(d, h);
      else if (d.type === "marquee") { d.x1 = h.wx; d.y1 = h.wy; if (Math.hypot(d.x1 - d.x0, d.y1 - d.y0) > 0.25) d.moved = true; }
      else if (d.type === "move") {
        let dx = h.cx - d.startCx, dy = h.cy - d.startCy; // clamp the whole group, so it keeps its shape at the border
        for (const b of d.before) { const [ew, eh] = effSize(b); dx = clamp(dx, -b.x, L.width - ew - b.x); dy = clamp(dy, -b.y, L.height - eh - b.y); }
        if (liveEdit(d.ids, (o) => { const b = d.before.find((q) => q.id === o.id)!; o.x = b.x + dx; o.y = b.y + dy; })) { d.moved = true; Bus.emit("change"); }
      } else if (d.type === "rotate" && pulled(d as HandleDrag, h)) {
        const deg = Math.atan2(h.wx - d.cx, -(h.wy - d.cy)) * 180 / Math.PI, rot = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
        const from = turnFrom(d.before[0]);
        if (liveEdit(d.ids, (o) => { o.rotation = rot; o.x = from.x; o.y = from.y; clampObject(L, o); })) Bus.emit("change");
      } else if (d.type === "resize" && pulled(d as HandleDrag, h)) {
        if (liveEdit(d.ids, (o) => {
          const ew = clamp(h.cx - o.x + 1, 1, Math.min(20, L.width - o.x)), eh = clamp(h.cy - o.y + 1, 1, Math.min(20, L.height - o.y));
          if (o.rotation % 180) { o.h = ew; o.w = eh; } else { o.w = ew; o.h = eh; }
        })) Bus.emit("change");
      }
    } else if (state.tool === "object") {
      const on = overBadge(h, ev);
      if (on !== state.badgeHover) { state.badgeHover = on; updateCursor(); }
    } else if (state.tool === "select" && state.selectArea) updateCursor();
    else if (state.tool === "select") {
      const t = hitTest(h), a = state.hoverTarget;
      if (JSON.stringify(t) !== JSON.stringify(a)) { state.hoverTarget = t; updateCursor(); }
    }
    invalidate(); Bus.emit("hover");
  }

  function onUp(ev: PointerEvent) {
    pointers.delete(ev.pointerId);
    try { canvas!.releasePointerCapture(ev.pointerId); } catch (e) { /* not fatal */ }
    if (pinch) { pinch = pointers.size < 2 ? null : twoFingers(); return; } // a third finger lifted: the two that stay go on from where they are
    if (tap) { const at = tap; tap = null; if (ev.type === "pointerup" && state.hover) press(ev, at); return; }
    const d = state.drag, L = state.map ? level() : null;
    if (!d || !L) return;
    if (ev.type === "pointercancel" && d.type !== "pan") { callOff(); return; } // the system took the touch away, for a gesture of its own or a resting palm: half a stroke changes nothing
    state.drag = null;
    if (d.type === "measure") { const m = state.measure; if (m && m.x0 === m.x1 && m.y0 === m.y1) state.measure = null; } // a plain click measures nothing: clear it
    else if (d.type === "erase") { if (applyErase(eraseDragTargets(L, d))) changed(); }
    else if (d.type === "paint") { if (History.commit()) changed(); } else if (d.type === "rect") {
      const x0 = Math.min(d.x0, d.x1), y0 = Math.min(d.y0, d.y1), x1 = Math.max(d.x0, d.x1), y1 = Math.max(d.y0, d.y1);
      if (d.mode === "room") { History.begin("Build room"); buildRoom(x0, y0, x1, y1); } else fillRect(x0, y0, x1, y1, d.erase);
      if (History.commit()) changed();
    } else if (d.type === "wall") {
      History.begin(d.erase ? "Erase walls" : "Draw walls");
      const def = d.erase ? null : wallEdge();
      for (const e of d.edges) putEdge(e.x, e.y, e.side, def);
      if (History.commit()) changed();
    } else if (d.type === "move" || d.type === "rotate" || d.type === "resize") {
      const ops: Op[] = [];
      for (const b of d.before) { const o = findObject(L, b.id); if (o && JSON.stringify(o) !== JSON.stringify(b)) ops.push({ t: "obj", L: L.id, id: o.id, idx: null, a: b, b: clone(o) }); }
      if (ops.length) {
        History.begin(d.type === "move" ? "Move" : d.type === "rotate" ? "Rotate" : "Resize"); ops.forEach((op) => History.record(op));
        if (d.type === "rotate") { const o = findObject(L, d.before[0].id); if (o) keepFrom(o, turnFrom(d.before[0])); }
        else d.ids.forEach((id) => pushed.delete(id));
        History.commit();
        changed();
      }
    } else if (d.type === "mark" || d.type === "area") area.drop(d); else if (d.type === "scatter") dress.drop(d);
    else if (d.type === "marquee") {
      if (!d.moved) select(d.cell && d.cell.kind === "cell" ? d.cell : null);
      else {
        const x0 = Math.min(d.x0, d.x1), y0 = Math.min(d.y0, d.y1), x1 = Math.max(d.x0, d.x1), y1 = Math.max(d.y0, d.y1);
        const hit = L.objects.filter((o) => { const [ew, eh] = effSize(o); return o.x < x1 && o.x + ew > x0 && o.y < y1 && o.y + eh > y0; }).map((o) => o.id);
        const ids = d.add ? [...new Set([...selIds(), ...hit])] : hit;
        select(ids.length ? { kind: "object", ids } : null);
      }
    }
    updateCursor(); invalidate(); Bus.emit("hover");
  }

  function onWheel(ev: WheelEvent) {
    ev.preventDefault();
    if (state.mode !== "2d") return;
    const p = pos(ev), unit = ev.deltaMode === 1 ? 32 : 1; // line-mode wheels report small deltas
    zoomTo(p.x, p.y, (zoomAnim ? zoomAnim.target : state.view.zoom) * Math.exp(-ev.deltaY * unit * 0.0015));
  }

  function init(canvasEl: HTMLCanvasElement) {
    canvas = canvasEl; ctx = canvas.getContext("2d"); cache = Render2D.createCache();
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("pointerleave", () => { if (!state.drag) { state.hover = null; state.hoverTarget = null; state.badgeHover = false; updateCursor(); invalidate(); Bus.emit("hover"); } });
    window.addEventListener("pointerdown", () => tap && cancelDrag(), true); // a second finger, also on a button that lies on the map: the first one no longer places
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("contextmenu", (ev) => ev.preventDefault());
    // On Linux, letting go of the middle button also pastes the text selected last, wherever the keyboard is. On the map that button only moves the view, so that one paste is turned away. (No mouseup comes here: onDown cancels it.)
    let panned = false;
    canvas.addEventListener("pointerup", (ev) => { if (ev.button === 1) { panned = true; setTimeout(() => { panned = false; }, 0); } });
    window.addEventListener("paste", (ev) => { if (panned) { ev.preventDefault(); ev.stopImmediatePropagation(); } }, true);
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(resize).observe(canvas.parentElement!);
    window.addEventListener("resize", resize);
    resize();
  }

  return {
    state, area, setSelectArea, dress, setObjectMode, level, levelById, selIds, init, invalidate, changed, resize, fitView, setInsetTop, setInsetLeft, setCorner, centerOn, zoomBy, setMap, setSetting, setLevel,
    setTool, setOption, pickCatalog, pickPrefab, stampPrefab, select, rotate, deleteSelection, duplicateSelection, copySelection, paste, selectAll, nudge, undo, redo, escape,
    badge, rotateObject, turnObject, updateObject, setVariant, updateCell, updateEdge, setProp, fillEmptyCells, updateCursor, putEdge, addObject, removeObject,
    addLevel, duplicateLevel, deleteLevel, moveLevel, resizeLevel, linkObjects, unlinkObject, createCounterpart, gotoObject, generate,
    enterFirstPerson, leaveFirstPerson, walkStart, syncWalk, dirtyAll: () => { dirtyAll(); invalidate(); },
  };
})();

export { Bus, Editor, TOOLS };
