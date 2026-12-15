// Typed facade over the generated core. This file IS hand-written: it is the schema v2 contract.
export interface Cell { terrainId: string; passable: boolean; difficult: boolean; note: string }
export type EdgeSide = "n" | "w";
export type EdgeType = "wall" | "door" | "window" | "secret";
export type DoorState = "closed" | "open" | "locked";
/** Edge "n" of cell (x,y) lies between (x,y-1) and (x,y); "w" lies between (x-1,y) and (x,y). */
export interface Edge { x: number; y: number; side: EdgeSide; type: EdgeType; state: DoorState | null; variant: string | null }
export interface ObjectProps { locked: boolean; trapDC: number | null; label: string; linkedLevelId: string | null; linkedObjectId: string | null;
  /** Creatures only. Absent means foe; any other stored value is drawn as a foe. */
  side?: "ally" | "neutral"; [extra: string]: unknown }
/** x,y = top-left cell of the occupied area; w,h are unrotated; 90/270 swaps them. */
export interface MapObject { id: string; typeId: string; x: number; y: number; rotation: number; w: number; h: number; props: ObjectProps }
export interface Lighting { ambient: number | null; fogColor: string | null; fogDensity: number | null; openSky: boolean | null }
export interface Level { id: string; name: string; elevation: number; width: number; height: number; cells: (Cell | null)[][]; edges: Edge[]; objects: MapObject[]; lighting: Lighting }
export interface GridMap { schemaVersion: number; id: string; name: string; settingId: string; gridFeetPerCell: number; seed: string | null; levels: Level[] }
export interface Terrain { terrainId: string; name: string; passable: boolean; difficult: boolean; color: string; pattern: string; blend: number }
export interface Setting { settingId: string; name: string; blurb: string; group: string; kin: string[]; defaultTerrain: string; firstLevelName: string; floorPalette: string[]; wallPalette: { wall: string; door: string };
  canvas: { outside: string; empty: string; grid: string }; parchment: { paper: string; ink: string }; objectPalette: string[]; lighting: { ambient: number; fogColor: string; fogDensity: number; tint?: [number, number, number] };
  textures3d: Record<"wall" | "floor" | "ceiling", { gen: string; colors: string[] }> & { sky?: string[] }; generator: { algo: string; params: Record<string, unknown> } }
export interface CatalogEntry { typeId: string; category: string; name: string; footprint: [number, number]; blocksMovement: boolean; blocksSight: boolean; icon2d: string;
  /** w is a creature billboard's width in cells and lift its hover height in walls; no other entry sets either. */
  sprite3d: { kind: "billboard" | "floor" | "edge" | "none"; gen: string; height: number; w?: number; lift?: number }; settings: string[]; placement?: "edge"; edge?: { type: EdgeType; variant: string | null; state: DoorState | null };
  connector?: boolean; light?: { radius: number; color: string };
  /** Concealed trap or DM marker: a player copy leaves it out. Catalog vocabulary only, never saved. */
  dmOnly?: boolean;
  /** A short note the Object tool's tooltip adds after the name and size, such as the grand stair's "Use Stairs to link levels". Catalog vocabulary only, never saved. */
  hint?: string;
  /** A creature token: a body shape drawn in one size (T, S, M, L, H, G), a skin and a garb colour, and one feature. Catalog vocabulary only, never saved. */
  creature?: { shape: string; size: "T" | "S" | "M" | "L" | "H" | "G"; skin: string; garb: string; feat: string } }
export type Op =
  | { t: "cell"; L: string; x: number; y: number; a: Cell | null; b: Cell | null }
  | { t: "edge"; L: string; x: number; y: number; side: EdgeSide; a: Edge | null; b: Edge | null }
  | { t: "obj"; L: string; id: string; idx: number | null; a: MapObject | null; b: MapObject | null }
  | { t: "prop"; L: string | null; key: string; a: unknown; b: unknown }
  | { t: "level"; id: string; idx: number | null; a: Level | null; b: Level | null }
  | { t: "order"; a: string[]; b: string[] }
  | { t: "levels"; a: Level[]; b: Level[] };
export interface HistoryApi { onApply: ((op: Op) => void) | null; begin(label?: string): void; exec(map: GridMap, op: Op): void; record(op: Op, label?: string): void; commit(): void; cancel(map: GridMap): void;
  undo(map: GridMap): string | null; redo(map: GridMap): string | null; clear(): void; canUndo(): boolean; canRedo(): boolean; sizes(): { undo: number; redo: number }; inTransaction(): boolean }
export type Density = "sparse" | "normal" | "busy";
export type HazardLevel = "none" | "normal" | "many";
/** density and hazards are laid over the finished layout; left at "normal" they change nothing, so old seeds keep their maps. */
export interface GenOptions { levels?: number; width?: number; height?: number; allConnectors?: boolean; density?: Density; hazards?: HazardLevel }
/** A prebuilt room or scene, built and turned. cells hold a terrain id, or null for "leave this cell alone". An edge of type "none" clears that edge. */
export interface Prebuilt { id: string; name: string; w: number; h: number; cells: (string | null)[][]; edges: (Omit<Edge, "type"> & { type: EdgeType | "none" })[]; objects: MapObject[] }
export interface PrebuiltDef { id: string; name: string; group: string; w: number; h: number; ops: string }
export declare const SCHEMA_VERSION: number, GRID_FEET: number, DEFAULT_SIZE: number, MAX_SIZE: number;
export declare const TERRAINS: Terrain[], TERRAIN_BY_ID: Record<string, Terrain>, SETTINGS: Setting[], SETTING_BY_ID: Record<string, Setting>, SETTING_GROUPS: string[];
export declare const Library: {
  PREFABS: PrebuiltDef[]; GROUPS: string[]; BY_ID: Record<string, PrebuiltDef>;
  /** rot = quarter turns clockwise; ground = the terrain used where a recipe says "@". */
  get(id: string, rot?: number, ground?: string): Prebuilt | null;
  toLevel(pf: Prebuilt): Level;
  validate(): string[];
};
export declare const CATALOG: CatalogEntry[], CATALOG_BY_ID: Record<string, CatalogEntry>, CATEGORIES: { id: string; name: string }[], COUNTERPART: Record<string, string>;
export declare function getSetting(id: string): Setting;
export declare function catalogFor(settingId: string, showAll?: boolean): CatalogEntry[];
export declare function makeCell(terrainId: string, note?: string): Cell;
export declare function makeLevel(o?: { name?: string; elevation?: number; width?: number; height?: number }): Level;
export declare function makeMap(o?: { name?: string; settingId?: string; width?: number; height?: number; seed?: string }): GridMap;
export declare function makeObject(typeId: string, x: number, y: number, rotation?: number): MapObject;
/** Door variants a map may use. Window types live in the same Edge.variant field; null is the plain window. */
export declare const DOOR_VARIANTS: string[];
export declare const WINDOW_VARIANTS: string[];
export declare const DOOR_STATES: DoorState[];
export declare function makeEdge(x: number, y: number, side: EdgeSide, type: EdgeType, state?: DoorState | null, variant?: string | null): Edge;
export declare function inBounds(level: Level, x: number, y: number): boolean;
export declare function getCell(level: Level, x: number, y: number): Cell | null;
export declare function getEdge(level: Level, x: number, y: number, side: EdgeSide): Edge | null;
export declare function setEdge(level: Level, x: number, y: number, side: EdgeSide, edge: Partial<Edge> | null): Edge | null;
export declare function edgeValid(level: Level, x: number, y: number, side: EdgeSide): boolean;
export declare function edgeKey(x: number, y: number, side: EdgeSide): string;
export declare function nearestEdge(level: Level, wx: number, wy: number): (Pick<Edge, "x" | "y" | "side"> & { dist: number }) | null;
export declare function effSize(o: Pick<MapObject, "w" | "h" | "rotation">): [number, number];
export declare function objectAt(level: Level, cx: number, cy: number): MapObject | null;
export declare function objectLayer(o: MapObject): 0 | 1 | 2;
export declare function findObject(level: Level, id: string): MapObject | null;
export declare function clampObject(level: Level, o: MapObject): MapObject;
export declare function feetBetween(map: GridMap, ax: number, ay: number, bx: number, by: number): number;
/** Squares between two cells. Every square counts the same, diagonals included. `rule` names the counting rule; leave it out for the default. */
export declare function measureSquares(x0: number, y0: number, x1: number, y1: number, rule?: string): number;
/** Feet for a number of squares; `feetPerCell` is the map's gridFeetPerCell (5 when left out). */
export declare function measureFeet(squares: number, feetPerCell?: number): number;
/** The cells within `r` squares of (cx, cy), kept inside a width x height map. */
export declare function radiusCells(cx: number, cy: number, r: number, width: number, height: number, rule?: string): { x: number; y: number }[];
/** The Erase tool's choices: everything, floor only, walls and doors, objects only. */
export type EraseMode = "all" | "floor" | "walls" | "objects";
export declare const ERASE_MODES: EraseMode[];
/** What an erase removes. Only things that exist are listed; the level itself is never changed. */
export interface EraseTargets { cells: { x: number; y: number }[]; edges: { x: number; y: number; side: EdgeSide }[]; objects: string[] }
/** What erasing a rectangle of cells removes under one mode. Corners may come in any order and are kept inside the level. */
export declare function eraseTargets(level: Level, rect: { x0: number; y0: number; x1: number; y1: number }, mode: EraseMode): EraseTargets;
/** What one Erase click at a pointer position (cell units) removes: an object, else a nearby edge, else the floor. */
export declare function eraseTargetAt(level: Level, hit: { wx: number; wy: number }): EraseTargets;
export declare function eraseIsEmpty(t: EraseTargets | null | undefined): boolean;
export declare function canonical(m: unknown, warnings?: string[]): GridMap;
export declare function serialize(map: GridMap): GridMap;
export declare function migrate(raw: unknown, warnings?: string[]): GridMap;
export declare function roundTripOk(map: GridMap): boolean;
/** A copy of the level that is safe to show players: no dmOnly objects, labels or notes, secret doors as walls. Creatures are left out unless
    opts.creatures is true; a kept creature keeps an automatic label ("Goblin 3") and a DM-written label is cut to its closing number. Never mutates its input. */
export declare function playerView(level: Level, opts?: { creatures?: boolean }): Level;
/** The automatic label for the next creature of a type: its name and one more than the highest closing number among that type on the level (and in `more`). */
export declare function creatureLabel(level: Level, typeId: string, more?: MapObject[]): string;
/** True when the label is a creature's automatic form: its catalog name, a space and digits. */
export declare function isAutoLabel(typeId: string, label: string): boolean;
export declare function edgeBlocksSight(e: Edge | null): boolean;
export declare function edgeBlocksMove(e: Edge | null): boolean;
export declare function castRay(level: Level, ox: number, oy: number, dx: number, dy: number, maxDist: number): number;
/** A smooth, deterministic flicker multiplier in [1 - amount, 1 + amount] for time t in seconds. Exactly 1 when amount is 0. Different integer phases flicker out of step. */
export declare function flicker(t: number, phase: number, amount: number): number;
export declare function levelBelow(map: GridMap, level: Level): Level | null;
export declare function locateObject(map: GridMap, id: string): { level: Level; object: MapObject } | null;
export declare function isConnector(o: MapObject | null): boolean;
export declare function clamp(v: number, lo: number, hi: number): number;
export declare function clone<T>(v: T): T;
export declare function uid(prefix: string): string;
export declare function createHistory(): HistoryApi;
/** Everything a share link carries: the setting, the seed and the generator options. Width and height are the size of level 1, from 5 to 100. */
export interface LinkParams { settingId: string; seed: string; width: number; height: number; levels: number; density: Density; hazards: HazardLevel }
export type LinkDecoded = { ok: true; params: LinkParams; versionMatches: boolean } | { ok: false; reason: string };
export declare const Generators: {
  run(settingId: string, seed: string | number, opts?: GenOptions): { seed: string; levels: Level[] } | null;
  newMap(settingId: string, seed: string | number, opts?: GenOptions, name?: string): GridMap;
  sample(id: string): GridMap;
  SAMPLES: { id: string; name: string; blurb: string; settingId: string; seed: string; opts: GenOptions }[];
  levelChoices(settingId: string): number[];
  defaultLevels(settingId: string): number;
  wallOffEmpty(level: Level): void;
  /** Bumped when an intended change alters what an existing seed generates. A link made under another number still opens, with a warning. */
  GENERATOR_VERSION: number;
  /** A plain-language reason these params cannot go in a link, or null when they can. */
  linkProblem(params: Partial<LinkParams> | null | undefined): string | null;
  /** The text after the "#" for these params, or null when they are not valid for a link. Every non-null result decodes. */
  encodeLink(params: LinkParams): string | null;
  /** Reads link text, with or without the leading "#". The text is untrusted: only ever show it as text. */
  decodeLink(text: string): LinkDecoded;
  /** The map a decoded link stands for. */
  mapFromLink(params: LinkParams): GridMap;
  /** Params that regenerate exactly this map (ignoring only its id and name), or null when none do. */
  recoverLink(map: GridMap): LinkParams | null;
  /** True when these params regenerate exactly this map (ignoring only its id and name). */
  linkReproduces(params: LinkParams, map: GridMap): boolean;
};
