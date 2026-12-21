// Typed facade over the core modules. This file IS hand-written: it is the schema v2 contract. Since R1.6 T0 its types live in ./types
// (re-exported below, so the names the tests import are unchanged); the value declarations stay here until T11 (types complete) deletes this file.
import type { CatalogEntry, Cell, DoorState, Edge, EdgeSide, EdgeType, EraseMode, EraseTargets, GeneratorsApi, GridMap, HistoryApi, Level, LibraryApi, MapObject, Setting, Terrain } from "./types";
export type { CatalogEntry, Cell, Density, DoorState, Edge, EdgeSide, EdgeType, EraseMode, EraseTargets, GenOptions, GridMap, HazardLevel, HistoryApi, Level, Lighting, LinkDecoded, LinkParams, MapObject, ObjectProps, Op, Prebuilt, PrebuiltDef, Setting, Terrain } from "./types";
export declare const SCHEMA_VERSION: number, GRID_FEET: number, DEFAULT_SIZE: number, MAX_SIZE: number;
export declare const TERRAINS: Terrain[], TERRAIN_BY_ID: Record<string, Terrain>, SETTINGS: Setting[], SETTING_BY_ID: Record<string, Setting>, SETTING_GROUPS: string[];
export declare const Library: LibraryApi;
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
// edge.type is required: setEdge passes it to makeEdge, and type "none" clears the edge (Prebuilt edges use it). Matches model.ts (R1.6 T3).
export declare function setEdge(level: Level, x: number, y: number, side: EdgeSide, edge: (Partial<Omit<Edge, "type">> & { type: EdgeType | "none" }) | null): Edge | null;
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
export declare const ERASE_MODES: EraseMode[];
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
export declare const Generators: GeneratorsApi;
