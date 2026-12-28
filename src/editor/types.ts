// Types only: no runtime code. The shared surface of the phase 1 editor's modules (stage R1.6 T0): one interface per object that another file
// calls (Editor, Render2D, Raycaster, UI, IO, Bus, TOOLS), with every member that another file reads, typed from the member's definition as it is.
// It describes the code; it does not design a better API. The conventions for converting a file (T1 to T10), what counts as a suppression, how to
// name a loose type and the ledger's format are in docs/TESTING.md, "Converting a file to TypeScript".
//
// How a converted file uses it: the module that defines an object types it with an interface of its own that extends the shared one and adds the
// members only that file uses, e.g. `interface EditorSelf extends EditorApi { ... }` and `const Editor: EditorSelf = (() => { ... })();`. A file that
// imports the object sees the shared interface through src/editor/<module>.d.ts while the module is still .js, and the module's own type once it is .ts.
//
// Measured at c09ba2d from the code (src/editor/*.js, every `Object.member` read in a file other than the one that defines Object): 108 members.
// Editor 48 (45 read by ui.js), IO 22, Raycaster 16, Render2D 11, UI 9, Bus 1, TOOLS 1 (an array: find). Editor.state and Render2D.kit count once each
// and their fields are typed in full below, because ui.js and io.js read state through aliases (`const S = () => Editor.state`, `const st = Editor.state`)
// and the raycaster reads the kit through `const KIT = Render2D.kit`.
import type {
  Cell, CreatureLook, Edge, EdgeSide, EdgeType, EraseMode, EraseTargets, GeneratorsApi, GenOptions, GridMap, HistoryApi, Level, LibraryApi,
  LinkParams, MapObject, NearestEdge, ObjectProps, Op, Prebuilt, Setting,
} from "../core/types";
import type * as ModelModule from "../core/model";
import type { NamedCreatures } from "../core/model";
import type { Piece } from "../core/area";
import type { PersonalPrebuilt } from "../core/personal";
import type { DressDensity } from "../core/dress";

/* ====================================================================== Bus (src/editor/editor.js) */

/** Every event the editor emits. No emit passes data: listeners take none. */
export type BusEvent = "change" | "hover" | "map" | "mode" | "selection" | "tool" | "view";
export interface BusApi {
  on(evt: BusEvent, fn: (data?: unknown) => void): void;
  emit(evt: BusEvent, data?: unknown): void;
  /** Run fn, and tell nobody what it does: for a change that is taken back before it returns (IO, textNow). */
  hush<T>(fn: () => T): T;
}

/* ====================================================================== TOOLS (src/editor/editor.js) */

export type ToolId = "select" | "measure" | "erase" | "brush" | "room" | "wall" | "door" | "object" | "prefab";
/** A row of TOOLS. keys: [keys, what it does] pairs for the line along the bottom. */
export interface Tool { id: ToolId; name: string; key: string; hint: string; keys: [string, string][] }

/* ====================================================================== Editor (src/editor/editor.js) */

/** A cell position on the current level. */
export interface CellPos { x: number; y: number }
/** A point in CSS or device pixels. */
export interface Point { x: number; y: number }
/** A rectangle of cells, corners included. */
export interface CellRect { x0: number; y0: number; x1: number; y1: number }
export type Selection = { kind: "object"; ids: string[] } | { kind: "edge"; x: number; y: number; side: EdgeSide } | { kind: "cell"; x: number; y: number }
  /** Squares marked with the Select tool's Area choice, corners included. */
  | ({ kind: "area" } & CellRect);
/** What the Select tool would act on at the pointer (hitTest). */
export type HitTarget =
  | { kind: "handle"; which: "rotate" | "resize"; id: string }
  | { kind: "edge"; x: number; y: number; side: EdgeSide }
  | { kind: "object"; id: string }
  | { kind: "cell"; x: number; y: number };
/** The pointer over the map: its cell, its position in cells (wx, wy) and in CSS pixels (px, py), and the nearest edge. */
export interface Hover { cx: number; cy: number; wx: number; wy: number; px: number; py: number; inside: boolean; edge: NearestEdge | null }
/** A drag in progress, by the tool that started it. */
export type Drag =
  | { type: "pan"; px: number; py: number; ox: number; oy: number }
  | { type: "paint"; lastX: number; lastY: number; erase: boolean }
  | { type: "rect"; mode: "paint" | "room"; x0: number; y0: number; x1: number; y1: number; erase: boolean }
  | { type: "wall"; wx0: number; wy0: number; start: NearestEdge | null; edges: Pick<Edge, "x" | "y" | "side">[]; erase: boolean }
  | { type: "erase"; x0: number; y0: number; x1: number; y1: number; hit: { wx: number; wy: number }; px: number; py: number; moved: boolean }
  | { type: "marquee"; x0: number; y0: number; x1: number; y1: number; cell: HitTarget | null; add: boolean; moved: boolean }
  | { type: "move"; ids: string[]; startCx: number; startCy: number; before: MapObject[]; moved: boolean }
  | { type: "rotate" | "resize"; ids: string[]; before: MapObject[]; cx: number; cy: number; moved: boolean }
  | { type: "measure" }
  /** Marking an area. wx, wy: the press, in cells. Only the selection changes. */
  | { type: "mark"; wx: number; wy: number }
  /** Moving the marked area. The map changes when the button goes up; until then `piece` is drawn at `at`. */
  | { type: "area"; startCx: number; startCy: number; at: CellPos; piece: Piece }
  /** A stroke of the scatter brush: its squares so far, and the pointer's last one. The map changes when the button goes up. */
  | { type: "scatter"; cells: Map<number, CellPos>; x: number; y: number; erase: boolean };
/** The Measure tool's line. Editor state only: never saved, never in History, never exported. */
export interface MeasureLine { levelId: string; x0: number; y0: number; x1: number; y1: number; radius: boolean }
/** What Copy puts on the clipboard (and what Paste accepts from another tab, so a pasted payload is checked before use). */
export interface ClipboardPayload { gridwalkClipboard: 1; x0: number; y0: number; objects: MapObject[] }
/** The area copied last: its text on the system clipboard, and where it was. */
export interface AreaClip { piece: Piece; text: string; levelId: string; x: number; y: number }
/** The Select tool's Area choice (area-tool.ts). Everything that changes the map is one undo step. */
export interface AreaTool {
  /** The marked area, or null. */
  current(): Extract<Selection, { kind: "area" }> | null;
  press(h: Hover, fresh: boolean): Extract<Drag, { type: "mark" | "area" }>;
  pull(d: Extract<Drag, { type: "mark" | "area" }>, h: Hover): void;
  drop(d: Extract<Drag, { type: "mark" | "area" }>): void;
  over(h: Hover | null): boolean;
  /** Text for the system clipboard, and what was copied in words. Null after a message. */
  copy(): { text: string; say: string } | null;
  /** Asks first when stairs would go. taken runs once the area is cut. */
  cut(taken: (copied: { text: string; say: string }) => void): void;
  /** text: what the system clipboard holds, which may come from anybody. None means the area copied here. True when it is there and nothing was said yet. */
  paste(text?: string): boolean;
  duplicate(): void;
  remove(): void;
  turn(): void;
  nudge(dx: number, dy: number): void;
  markAll(): void;
  /** The marked area as a prebuilt without a name yet, and the stairs that are not in it. Null after a message. */
  toSave(): { prebuilt: PersonalPrebuilt; leftOut: MapObject[] } | null;
  noteOp(op: Op): void;
  afterHistory(dir: "undo" | "redo"): void;
}
/** What the Object tool does: place one object at a click, dress a whole room, or scatter small things along a drag. */
export type ObjectMode = "one" | "dress" | "scatter";
/** Dress a room and Scatter (dress-tool.ts). Everything that changes the map is one undo step. */
export interface DressTool {
  /** Whether the newest step on the map is a dressing of this level, which `again` can replace. */
  last(): boolean;
  /** Dress the room under the pointer. */
  fill(h: Hover): void;
  /** Another arrangement in place of the last one. */
  again(): void;
  start(h: Hover, erase: boolean): Extract<Drag, { type: "scatter" }>;
  pull(d: Extract<Drag, { type: "scatter" }>, h: Hover): void;
  drop(d: Extract<Drag, { type: "scatter" }>): void;
  /** Add what a press would do to the overlay: the room's outline, or the brush and its stroke. */
  show(ov: Overlay, h: Hover | null, d: Extract<Drag, { type: "scatter" }> | null, alt: boolean): void;
}
/** The Wall tool's choice: an edge type it draws, or erase. */
export type WallType = "wall" | "window" | "fence" | "secret" | "erase";
/** Where a walk starts: a position in cells and a facing in radians. */
export interface WalkStart { x: number; y: number; angle: number }

/**
 * The editor's state. View-only settings live here and are never written into the map. ui.js writes styleId directly at start-up.
 * map and levelId are null in the literal and set by setMap, which start() (src/editor/io.js) calls before anything reads them; no reader checks
 * for null, so they are typed as set.
 */
export interface EditorState {
  map: GridMap; levelIndex: number; levelId: string; mode: "2d" | "fp";
  tool: ToolId; terrainId: string; brushSize: number; wallType: WallType;
  /** null (plain), "slit" or "stained"; used when wallType is "window". */
  windowVariant: string | null;
  /** One of FENCES (src/core/fences.ts); used when wallType is "fence". */
  fenceVariant: string;
  doorTypeId: string; objectTypeId: string; placeRotation: number; prefabId: string; prefabRot: number;
  /** The colour or material that the next objects placed get, by the id of their set (src/core/variants.ts). A set that is not here gets the default. */
  variants: Record<string, string>;
  eraseMode: EraseMode;
  objectMode: ObjectMode; dressThemeId: string; scatterKindId: string;
  /** How full, for a dressed room and for the scatter brush. */
  dressDensity: DressDensity;
  /** The scatter brush, in squares a side. */
  scatterSize: number;
  /** The seed for the next dressing or stroke, when a test wants a certain one. Empty: a new one each time. */
  dressSeed: string;
  /** The Select tool marks an area of squares, not objects. */
  selectArea: boolean;
  /** The object the Object tool just placed, which shows the rotate badge. Never saved, never in History. */
  justPlaced: { id: string; levelId: string; t: number } | null;
  badgeHover: boolean;
  selection: Selection | null;
  hover: Hover | null; hoverTarget: HitTarget | null; anchor: CellPos | null; drag: Drag | null;
  measure: MeasureLine | null;
  /** CSS pixels; zoom = pixels per cell. */
  view: { ox: number; oy: number; zoom: number };
  styleId: string; showGrid: boolean; showLight: boolean; showGhost: boolean;
  spaceDown: boolean; altDown: boolean; zooming: boolean; clipboard: ClipboardPayload | null;
  /** One of the two clipboards is null: the last copy counts. */
  areaClip: AreaClip | null;
  /** Recently picked catalog type ids, newest first, at most six. */
  recent: string[];
}

export interface EditorApi {
  state: EditorState;
  area: AreaTool;
  /** Switch the Select tool between objects and an area. What was selected is let go. */
  setSelectArea(on: boolean): void;
  dress: DressTool;
  setObjectMode(mode: ObjectMode): void;
  /** The current level. */
  level(): Level;
  /** The ids of the selected objects, or none. */
  selIds(): string[];
  init(canvasEl: HTMLCanvasElement): void;
  invalidate(): void;
  resize(): void;
  fitView(): void;
  /** CSS pixels the level button covers at the top of the canvas. */
  setInsetTop(px: number): void;
  /** CSS pixels Select, Measure and Erase cover at the left of the canvas. */
  setInsetLeft(px: number): void;
  /** The box the zoom buttons take in the map's lower right corner (width and height from that corner). */
  setCorner(w: number, h: number): void;
  zoomBy(factor: number): void;
  setMap(map: GridMap): void;
  setSetting(settingId: string): void;
  setLevel(i: number, keepView?: boolean): void;
  /** Ignores an id that is not in TOOLS. */
  setTool(id: string): void;
  /** Writes one state field, then redraws and emits "tool". */
  setOption<K extends keyof EditorState>(key: K, value: EditorState[K]): void;
  pickCatalog(typeId: string): void;
  pickPrefab(id: string): void;
  select(sel: Selection | null): void;
  rotate(): void;
  deleteSelection(): void;
  duplicateSelection(): void;
  /** The clipboard as JSON text, or null when nothing is selected. cut: the caller deletes the objects next, and the next paste brings the same ones back. */
  copySelection(cut?: boolean): string | null;
  /** payload: objects copied in another tab (untrusted, checked before use); none means the editor's own clipboard. True when something was pasted. */
  paste(payload?: ClipboardPayload | null, nudge1?: boolean): boolean;
  selectAll(): void;
  nudge(dx: number, dy: number): void;
  undo(): void;
  redo(): void;
  /** Esc: cancel a drag, then a measurement, then the selection. True if it did something. */
  escape(): boolean;
  updateObject(id: string, mutate: (o: MapObject) => void): void;
  /** Give objects of the current level a colour or material ("" for the default), as one undo step. */
  setVariant(ids: string[], variant: string): void;
  updateCell(x: number, y: number, mutate: (c: Cell) => void): void;
  updateEdge(x: number, y: number, side: EdgeSide, mutate: (e: Edge) => void): void;
  /** Set a property on the map (levelId null) or on a level. key may be a dotted path, such as "lighting.openSky". */
  setProp(levelId: string | null, key: string, value: unknown): void;
  fillEmptyCells(): void;
  updateCursor(): void;
  /** Returns the new level's name. */
  addLevel(): string;
  /** Returns the copy's name. */
  duplicateLevel(): string;
  /** False when the map has only one level. */
  deleteLevel(): boolean;
  /** dir: -1 up the list, 1 down. */
  moveLevel(dir: number): void;
  resizeLevel(w: number, h: number): void;
  linkObjects(aId: string, bId: string): void;
  unlinkObject(id: string): void;
  /** The new connector's id, or null. */
  createCounterpart(id: string, targetLevelId: string): string | null;
  gotoObject(id: string): void;
  /** False when the generator made nothing. */
  generate(seed: string | number, opts?: GenOptions): boolean;
  /** A message saying why first person could not start, or null when it started. */
  enterFirstPerson(cell?: CellPos | null): string | null;
  /** Called by the raycaster when the walk ends, with where the player stood (null when the walked level is gone). */
  leaveFirstPerson(at: { levelIndex: number; x: number; y: number } | null): void;
  walkStart(cell?: CellPos | null): WalkStart | null;
  syncWalk(): void;
}

/* ====================================================================== Render2D (src/editor/render2d.js) */

/** The map fields drawing reads. Previews pass a small map of one level ({ settingId, gridFeetPerCell, levels }); the editor passes the whole map. */
export type RenderMap = Pick<GridMap, "settingId" | "gridFeetPerCell" | "levels"> & Partial<Pick<GridMap, "id" | "name">>;
/** A style's colours (STYLES[id].palette(setting)). The Print style leaves out the three optional ones. */
export interface Palette { outside: string; empty: string; grid: string; gridEmpty?: string; wall: string; wallHalo?: string; door: string; border?: string; ink: string; paper: string }
/** A row of STYLES: Tactical, Parchment, Painted, Print. */
export interface MapStyle { name: string; sketch?: boolean; paint?: boolean; print?: boolean; palette(s: Setting): Palette }
/** An object's 2D icon, drawn in cell units into a w x h box. */
export type IconFn = (c: CanvasRenderingContext2D, w: number, h: number) => void;
/** The object the Object tool would place under the pointer (ghostPlacement). */
export interface GhostObject { typeId: string; rotation: number; w: number; h: number; x: number; y: number; props?: Partial<ObjectProps> }
/** A prebuilt as findPrebuilt gives it. piece is there for one the DM saved. */
export type AnyPrebuilt = Prebuilt & { piece?: Piece };
/** The prebuilt the Prebuilt tool would stamp under the pointer, with its rendered preview (prefabGhost). */
export interface PrefabGhost { x: number; y: number; w: number; h: number; img: HTMLCanvasElement; margin: number; pf?: AnyPrebuilt }
/** What the editor draws over the map: every field is optional, and the previews pass {}. Built by scene() in editor.js. */
export interface Overlay {
  selection?: Selection | null; anchor?: CellPos | null; measure?: MeasureLine;
  badge?: { x: number; y: number; r: number; hover: boolean };
  handles?: { resize: Point; stem: Point; rotate: Point };
  rect?: CellRect & { erase: boolean }; marquee?: CellRect;
  edges?: Pick<Edge, "x" | "y" | "side">[]; erase?: boolean; edgeGhosts?: Edge[];
  eraseTargets?: EraseTargets & { rect?: CellRect };
  brush?: { x: number; y: number; n: number; erase: boolean };
  /** Squares with a light tint: the room a click would dress, or the scatter brush's stroke. */
  squares?: { cells: Iterable<CellPos>; erase: boolean };
  eraseObject?: string; ghost?: GhostObject | null; prefab?: PrefabGhost | null; hoverTarget?: HitTarget;
  /** Read by drawOverlay; nothing sets it at c09ba2d. */
  linkLine?: Point;
}
/** One frame's worth of drawing input, in device pixels (scene() in editor.js, and the previews). */
export interface Scene {
  map: RenderMap; level: Level; pxPerCell: number; originX: number; originY: number; dpr?: number; styleId: string; showGrid: boolean; showLight?: boolean;
  /** The level below, drawn faintly (the Ghost option). */
  below?: Level | null;
  overlay: Overlay;
  /** Device pixels under the level button; overlay labels keep below it. */
  safeTop?: number;
  /** The box under the zoom buttons, in device pixels from the lower right corner; the Measure label keeps out of it. */
  safeCorner?: { w: number; h: number };
}
/** The region to repaint in the cached level layer: a rectangle of cells, "all", or nothing. */
export type Dirty = CellRect | "all" | null;
/** The editor's cached level layer (createCache). */
export interface LevelCache { present(c: CanvasRenderingContext2D, W: number, H: number, scene: Scene, dirty: Dirty, zooming: boolean): void; reset(): void }
/** wholeTokens: the picture is a file and ends where the level does, so a creature ring on an outer square is drawn a little smaller and a label there is kept inside. */
export interface RenderOptions { styleId?: string; dpr?: number; showGrid?: boolean; showLight?: boolean; labels?: boolean; wholeTokens?: boolean }
/** What thumb() draws: a catalog entry, or a bare edge ({ placement: "edge", edge: { type, variant } }) for the Wall and Door pickers. */
export type ThumbEntry = CatalogEntryLike | { placement: "edge"; edge: { type: EdgeType; variant?: string | null; state?: Edge["state"] } };
type CatalogEntryLike = { typeId: string; footprint: [number, number]; placement?: "edge"; edge?: { type: EdgeType; variant: string | null; state: Edge["state"] } };
/** The drawing calls a creature figure makes, in its own units. The map (mapPainter) and the first-person sprites (spritePainter in raycaster.js) each supply one. k is a colour; f is a form flag. */
export interface Painter {
  box(x: number, y: number, w: number, h: number, k: string, f?: number): void;
  cyl(x: number, y: number, w: number, h: number, k: string): void;
  orb(x: number, y: number, r: number, k: string): void;
  pg(points: number[], k: string, f?: number): void;
  bar(x1: number, y1: number, x2: number, y2: number, w: number, k: string): void;
  dot(x: number, y: number, r: number, k: string): void;
  /** Set for a paper standee, which leaves out marks that would sit on its fold line. */
  paper?: boolean;
  /** The pen's colour on a Parchment or Print map, which pales every other colour. A mark that must stay dark there is drawn in it. Not set in Tactical, Painted, Walk and on standees. */
  ink?: string;
}
/** A creature body shape's drawing (Render2D.kit.FIGS), and how its token crops it: [scale, cx, cy]. */
export interface CreatureFigure { (P: Painter, cr: CreatureLook): void; crop: [number, number, number] }
/** The shading kit (#95) shared with the first-person sprites: the members other files read. */
export interface ShadingKit {
  /** Five tones from one base colour: highlight, lit, base, shade, deep. */
  ramp(k: string): string[];
  /** [x, y, w, h] of a flat list of points. */
  bbox(p: number[]): [number, number, number, number];
  /** One shaded body. build draws the shape's path. f: form flags; u: 1 on the map, T on a sprite; ow: inner outline width. */
  body(c: CanvasRenderingContext2D, build: (pass: number) => void, f: number, x: number, y: number, w: number, h: number, k: string, lx: number, ly: number, u: number, ow: number, atop?: boolean): void;
  /** Sprite ground contact: darken the bottom of what is drawn so far. */
  ground(c: CanvasRenderingContext2D, u: number): void;
  roundPath(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void;
  FIGS: Record<string, CreatureFigure>;
  /** Each body shape's features, by name (FEATS[shape][feat]). io.js reads only whether a feature exists; render2d.ts narrows the value to its own drawing function. */
  FEATS: Record<string, Record<string, unknown>>;
  /** A creature's figure, clipped to its disc and centred in a w x h box. Throws if the figure throws. */
  figure(c: CanvasRenderingContext2D, cr: CreatureLook, w: number, h: number): void;
  /** How many figures have thrown since the page loaded. */
  figFails(): number;
}
export interface Render2DApi {
  /** Direct, uncached draw of a whole scene (previews, export, tests). */
  draw(c: CanvasRenderingContext2D, W: number, H: number, scene: Scene): void;
  drawOverlay(c: CanvasRenderingContext2D, W: number, H: number, scene: Scene): void;
  createCache(): LevelCache;
  /** One level on a new canvas at a chosen scale (PNG export, minimap, previews). */
  renderToCanvas(map: RenderMap, level: Level, pxPerCell: number, opts?: RenderOptions): HTMLCanvasElement;
  /** One catalog entry or edge into a small canvas (always Tactical). props: those of the object whose choice of colour it shows. */
  thumb(canvas: HTMLCanvasElement, entry: ThumbEntry, settingId: string, props?: Partial<ObjectProps>): void;
  /** An object top-down into any context (the raycaster's floor decals). */
  stamp(c: CanvasRenderingContext2D, o: MapObject): void;
  STYLES: Record<string, MapStyle>;
  /** Keyed by CatalogEntry.icon2d. */
  ICONS: Record<string, IconFn>;
  /** Blend two "#rrggbb" colours: t = 0 gives a, 1 gives b. */
  mix(a: string, b: string, t: number): string;
  /** "#rrggbb" to [r, g, b]. */
  rgbOf(hex: string): [number, number, number];
  kit: ShadingKit;
}

/* ====================================================================== Raycaster (src/editor/raycaster.js) */

export interface RaycasterApi {
  /** Start first person on level `index` of map `m`. False when it could not start in this browser. */
  enter(m: GridMap, index: number, start: WalkStart): boolean;
  exit(): void;
  isActive(): boolean;
  /** The level being walked, or null when not walking. */
  walked(): { id: string; name: string } | null;
  /** Walk to level i, at start when the player cannot stand where they are. False when not walking or there is no such level. */
  goToLevel(i: number, start?: WalkStart | null): boolean;
  /** The History listener passes every applied op here while walking. */
  noteOp(op: Op): void;
  /** The walked level's index, -1 if it is gone, or -2 if it changed and has no floor left. */
  reconcile(): number;
  releaseMouse(): void;
  /** "lock" captures the pointer; anything else is "drag". */
  setMouseMode(m: string): void;
  setReduceMotion(on: boolean): void;
  /** "normal", or anything else for "high". opts.rows pins a row count; opts.adapt lets the step follow the frame cost. */
  setDetail(level: string, opts?: { adapt?: boolean; rows?: number }): void;
  setSmooth(on: boolean): void;
  /** Preferences: whether the top line also says the frames each second. */
  setReadings(on: boolean): void;
  /** volume: 0 to 100, as a number or the text of a range input; null or left out keeps the volume. */
  setAmbience(on: boolean, volume?: number | string | null): void;
  /** A sprite as a canvas: 64 px unless size asks for 128. */
  spriteCanvas(typeId: string, size?: number, props?: Partial<ObjectProps>): HTMLCanvasElement;
  /** A sprite drawn fresh into a context, pw by ph pixels from its top left. */
  drawSprite(c: CanvasRenderingContext2D, typeId: string, pw: number, ph: number): void;
  hasSprite(typeId: string): boolean;
}

/* ====================================================================== UI (src/editor/ui.js) */

export interface UIApi {
  init(): void;
  /** Hand the keyboard to the map (does nothing while a dialog is open or while walking). */
  focusMap(): void;
  /** "error" and "warn" show a banner; anything else flashes in the status bar. */
  /** holds: the message goes away as soon as this is false. */
  toast(message: string, kind?: "error" | "warn", holds?: () => boolean, again?: boolean): void;
  /** replaceAnyway: the DM already agreed to lose the open map's unsaved changes, so do not ask again. */
  openNewMap(firstRun?: boolean, replaceAnyway?: boolean): void;
  /** Fallback when the browser will not download: show text to copy. */
  openTextDump(title: string, message: string, text: string): void;
  openImage(title: string, message: string, url: string): void;
  /** Add the prebuilts of one or more files to the DM's own, with one message. The map stays as it is. unused: files of the same drop that hold no prebuilts. */
  addPrebuilts(files: { name: string; text: string }[], unused?: string[]): void;
  /** onNo: called when the DM says no, by any route (Cancel, Esc, a click outside). */
  confirmBox(title: string, message: string, yes: string, onYes: () => void, loses?: boolean, onNo?: () => void): () => void;
  /** Ask before something replaces a map the browser could not keep a copy of (IO.whenSafe calls its ask). what starts the sentence: "The shared map". */
  askToReplace(what: string, yes: string, onYes: () => void): () => void;
  /** IO calls this each time its unsaved-changes flag changes. */
  setSaveStatus(text: string, warn?: boolean): void;
  /** The panel's field with the keyboard in it, when the DM typed there and the map has not heard of it. Null for an emptied field, and for a level's width or height, which could cut the level. */
  typing(): HTMLInputElement | HTMLTextAreaElement | null;
  /** Let that field tell the map its text, as it does when it is left. It still counts as not told. */
  tell(field: HTMLInputElement | HTMLTextAreaElement): void;
  /** The share-link parameters of the last generation, tied to the current map; null forgets them. */
  rememberGen(params: Partial<LinkParams> | null): void;
}

/* ====================================================================== IO (src/editor/io.js) */

export type PaperId = "letter" | "a4";
/** A sheet's size in print pixels (300 per inch). */
export interface PaperSheet { w: number; h: number }
export interface ExportPngOptions { pxPerCell: number; styleId: string; showGrid: boolean; labels: boolean; player: boolean; creatures: boolean; named?: NamedCreatures }
export interface SelfCheckResult { name: string; ok: boolean; detail: string }
/** One standee to print: a creature type, its side and the number on its tabs, or null for bare tabs. */
export interface StandeeItem { typeId: string; side: "foe" | "ally" | "neutral"; number: number | null }
/** A standee's size in inches: base n squares wide, panels pw by ph, strip w by h. */
export interface StandeeSize { n: number; pw: number; ph: number; w: number; h: number }
/** A standee placed on a page, in inches from the sheet's top left. */
export interface PlacedStandee extends StandeeSize { item: StandeeItem; x: number; y: number }
/** One printed page of a mat sheet: which section, whether it shows the grid, and the legend lines it holds. */
export interface MatPage { section: number; grid: boolean; top: number; offset: number; end: number }
/** How a level is cut into mat sheets. No other file reads a section; io.ts narrows `sections` to its own type. */
export interface MatLayout { sheet: PaperSheet; cell: number; sections: unknown[]; pages: MatPage[]; count: number }
/** paper: "letter" or "a4" (PaperId). Every IO function that takes one falls back to Letter for any other text, and the UI passes a select's value, so it is typed as text. */
export interface IOApi {
  save(): Promise<void>;
  /** Why the platform could not save a file, as a sentence. */
  whyNoFile(reason: "no-route" | "host-failed" | "blocked"): string;
  exportPng(o: ExportPngOptions): void;
  /** Mark the map as changed (schedules an autosave). */
  noteChange(): void;
  pickFile(replaceAnyway?: boolean): void;
  /** Write any waiting edit to the autosave now. False when the browser refused it, so the open map's unsaved changes are nowhere but on screen: ask before replacing the map. */
  flushAutosave(force?: boolean): boolean;
  /** Call this before anything replaces the open map. go runs once the browser has a copy of the DM's changes: at once, or after a short wait for a save on its way. ask runs when it has none. */
  whenSafe(go: () => void, ask: () => void, force?: boolean, wanted?: () => boolean): void;
  /** Load a map from JSON text. False (after a toast) when it cannot be read. how: a pasted map is kept from the start, a file from its first edit. */
  loadText(text: string, source?: string, how?: "file" | "pasted"): boolean;
  /** Say how the map on screen came here, right after Editor.setMap: a map that exists nowhere else is kept at once. */
  mapArrived(how: "starter" | "link" | "blank" | "sample" | "restored"): void;
  /** Open one of the earlier maps, by its id. Asks first when the open map cannot be kept. */
  openEarlier(id: string, replaceAnyway?: boolean, wanted?: () => boolean): Promise<void>;
  /** What becomes of the open map when another replaces it: kept under Earlier maps, unchanged (nothing in it to lose), or lost unless it is saved to a file. */
  openMapFate(): "kept" | "unchanged" | "lost";
  /** The DM agreed to go on without keeping the open map. */
  letGo(): void;
  markClean(label?: string): void;
  /** The autosaved map's name and text, or null. */
  peekAutosave(): { name: string; raw: string } | null;
  /** Open the map in the autosave, or the newer text of it that the browser keeps. It closes the dialog it was chosen in; wanted: see whenSafe. */
  restoreAutosave(wanted?: () => boolean): Promise<void>;
  selfCheck(): SelfCheckResult[];
  toJSON(map: GridMap): string;
  /** "<name>.battlemap.json". Reads only map.name. */
  fileName(map: Pick<GridMap, "name">): string;
  isDirty(): boolean;
  clearPrintPages(): void;
  /** Show the canvases as full sheets and open the print dialog. */
  printPages(pages: HTMLCanvasElement[], paper: string): Promise<void>;
  /** Save canvases as base-1.png, base-2.png. True, false (no download route) or null (declined). */
  savePages(pages: HTMLCanvasElement[], base: string, first?: number): Promise<boolean | null>;
  /** counts maps a creature type id to how many to print. */
  standeeItems(level: Level, counts: Record<string, number>, named?: NamedCreatures): StandeeItem[];
  /** Pages of placed standees, tallest first; none when there are no items. */
  standeeLayout(items: StandeeItem[], paper: string): PlacedStandee[][];
  standeePages(items: StandeeItem[], paper: string): HTMLCanvasElement[];
  /** Spreadsheet-style column letters: 0 is A, 26 is AA. */
  colName(index: number): string;
  /** The level as a mat sheet shows it: the player copy, or the level without its creatures. */
  matLevel(level: Level, player: boolean): Level;
  matLayout(level: Level, paper: string): MatLayout;
  /** A level's mat sheets: how many, how they are laid out, and a function that draws page i. */
  matPages(map: GridMap, levelIndex: number, player: boolean, paper: string): { count: number; layout: MatLayout; draw(i: number): HTMLCanvasElement };
}
/** What a republish carries across (window.claude.hot), and what start() takes. */
export interface SavedState { map?: unknown }

/* ====================================================================== the page's globals */

/** The hosted viewer's download route (window.claude.use("downloads")). */
export interface HostDownloads { save(file: { filename: string; data: Blob | string }): Promise<unknown> }
/** The hosted viewer's live-reload hooks (window.claude.hot). */
export interface HotReload { ready?(start: (saved: SavedState) => void): void; data?: SavedState; snapshot?(take: () => SavedState): void }
/** window.claude: present only inside a hosted viewer. */
export interface HostBridge { use?(capability: "downloads"): HostDownloads | null | Promise<HostDownloads | null>; hot?: HotReload }
/** window.Gridwalk: the test hook that main.js builds and the e2e scripts read. */
export interface GridwalkHook {
  Model: typeof ModelModule.Model; History: HistoryApi; Editor: EditorApi; Render2D: Render2DApi; Raycaster: RaycasterApi; Generators: GeneratorsApi;
  UI: UIApi; IO: IOApi; Library: LibraryApi;
}
declare global {
  interface Window {
    Gridwalk: GridwalkHook;
    claude?: HostBridge;
    /** Older Safari's name for AudioContext (raycaster.js). */
    webkitAudioContext?: typeof globalThis.AudioContext;
  }
}
