// Types only: no runtime code, and no `declare const` or `declare function` (src/core/index.ts re-exports this file beside the four modules, so a
// value declaration here would collide with the real one). The map (schema v2), the ops, the core tables' row shapes and the core objects' shapes.
// Taken from the hand-written gridwalk-core.d.ts in R1.6 T0; T11 deleted that file, so this is the TypeScript form of the schema v2 contract.
// Change a shape here only together with SCHEMA_VERSION and a migration (AGENTS.md rule 2).

export interface Cell { terrainId: string; passable: boolean; difficult: boolean; note: string }
export type EdgeSide = "n" | "w";
export type EdgeType = "wall" | "door" | "window" | "secret";
export type DoorState = "closed" | "open" | "locked";
/** Edge "n" of cell (x,y) lies between (x,y-1) and (x,y); "w" lies between (x-1,y) and (x,y). */
export interface Edge { x: number; y: number; side: EdgeSide; type: EdgeType; state: DoorState | null; variant: string | null }
export interface ObjectProps { locked: boolean; trapDC: number | null; label: string; linkedLevelId: string | null; linkedObjectId: string | null;
  /** Creatures only. Absent means foe; any other stored value is drawn as a foe. */
  side?: "ally" | "neutral";
  /** The colour or material the DM chose, an id from VARIANTS (src/core/variants.ts). Absent means the default; any value that is not in the object's list is drawn as the default. */
  variant?: string; [extra: string]: unknown }
/** x,y = top-left cell of the occupied area; w,h are unrotated; 90/270 swaps them. */
export interface MapObject { id: string; typeId: string; x: number; y: number; rotation: number; w: number; h: number; props: ObjectProps }
export interface Lighting { ambient: number | null; fogColor: string | null; fogDensity: number | null; openSky: boolean | null; /** true: no wall where floor meets empty space, but a drop. Left out of a save when it is off, and null after it was turned off (setProp). */ openEdges?: true | null }
export interface Level { id: string; name: string; elevation: number; width: number; height: number; cells: (Cell | null)[][]; edges: Edge[]; objects: MapObject[]; lighting: Lighting }
export interface GridMap { schemaVersion: number; id: string; name: string; settingId: string; gridFeetPerCell: number; seed: string | null; levels: Level[] }

/* ---- table rows (TERRAINS, SETTINGS, CATALOG, CATEGORIES) ---- */
export interface Terrain { terrainId: string; name: string; passable: boolean; difficult: boolean; color: string; pattern: string; blend: number }
export interface Setting { settingId: string; name: string; blurb: string; group: string; kin: string[]; defaultTerrain: string; firstLevelName: string; floorPalette: string[]; wallPalette: { wall: string; door: string };
  canvas: { outside: string; empty: string; grid: string }; parchment: { paper: string; ink: string }; objectPalette: string[]; lighting: { ambient: number; fogColor: string; fogDensity: number; tint?: [number, number, number] };
  textures3d: Record<"wall" | "floor" | "ceiling", { gen: string; colors: string[] }> & { sky?: string[] }; generator: { algo: string; params: Record<string, unknown> };
  /** Sound beds that Walk plays anywhere in this setting. "sea": also under a ceiling, and never below half. "dry": no drips under a ceiling. A table row, never saved. */
  ambience?: ("sea" | "dry")[] }
/** A creature token's look: a body shape drawn in one size (T, S, M, L, H, G), a skin and a garb colour, and one feature. */
export interface CreatureLook { shape: string; size: "T" | "S" | "M" | "L" | "H" | "G"; skin: string; garb: string; feat: string }
export interface CatalogEntry { typeId: string; category: string; name: string; footprint: [number, number]; blocksMovement: boolean; blocksSight: boolean; icon2d: string;
  /** w is a creature billboard's width in cells and lift its hover height in walls; no other entry sets either. */
  sprite3d: { kind: "billboard" | "floor" | "edge" | "none"; gen: string; height: number; w?: number; lift?: number }; settings: string[]; placement?: "edge"; edge?: { type: EdgeType; variant: string | null; state: DoorState | null };
  connector?: boolean; light?: { radius: number; color: string };
  /** Concealed trap or DM marker: a player copy leaves it out. Catalog vocabulary only, never saved. */
  dmOnly?: boolean;
  /** A short note the Object tool's tooltip adds after the name and size, such as the grand stair's "Use Stairs to link levels". Catalog vocabulary only, never saved. */
  hint?: string;
  /** A creature token. Catalog vocabulary only, never saved. */
  creature?: CreatureLook }
/** A row of CATEGORIES: the catalog's groups, in display order. */
export interface Category { id: string; name: string }

/* ---- the ops (src/core/history.js) ---- */
export type Op =
  | { t: "cell"; L: string; x: number; y: number; a: Cell | null; b: Cell | null }
  | { t: "edge"; L: string; x: number; y: number; side: EdgeSide; a: Edge | null; b: Edge | null }
  | { t: "obj"; L: string; id: string; idx: number | null; a: MapObject | null; b: MapObject | null }
  | { t: "prop"; L: string | null; key: string; a: unknown; b: unknown }
  | { t: "level"; id: string; idx: number | null; a: Level | null; b: Level | null }
  | { t: "order"; a: string[]; b: string[] }
  | { t: "levels"; a: Level[]; b: Level[] };
/** The object createHistory() returns; `History` (the editor's one instance) has this type too. */
export interface HistoryApi { onApply: ((op: Op) => void) | null; onScreen: (() => string | null) | null; begin(label?: string): void; exec(map: GridMap, op: Op): void; record(op: Op, label?: string): void; commit(): boolean; cancel(map: GridMap): void;
  undo(map: GridMap): string | null; redo(map: GridMap): string | null; shown(levelId: string): void; leadsTo(map: GridMap, current: string): string | null; tentative<T>(map: GridMap, change: () => void, read: () => T): T | null; clear(): void; newest(): Op | null; undone(op: Op): boolean; canUndo(): boolean; canRedo(): boolean; sizes(): { undo: number; redo: number }; inTransaction(): boolean }

/* ---- generators (src/core/generators.js) ---- */
export type Density = "sparse" | "normal" | "busy";
export type HazardLevel = "none" | "normal" | "many";
/** density and hazards are laid over the finished layout; left at "normal" they change nothing, so old seeds keep their maps. */
export interface GenOptions { levels?: number; width?: number; height?: number; allConnectors?: boolean; density?: Density; hazards?: HazardLevel;
  /** Move furniture that closes off a room out of the way (open-rooms.ts). Left out, a seed gives the map it always gave; the editor asks for it for new maps. */
  openRooms?: boolean }
/** Everything a share link carries: the setting, the seed and the generator options. Width and height are the size of level 1, from 5 to 100. */
export interface LinkParams { settingId: string; seed: string; width: number; height: number; levels: number; density: Density; hazards: HazardLevel;
  /** True for a map made with openRooms, which the link says with its version. Absent otherwise. */
  openRooms?: boolean }
export type LinkDecoded = { ok: true; params: LinkParams; versionMatches: boolean } | { ok: false; reason: string };
/** A row of Generators.SAMPLES. */
export interface SampleMap { id: string; name: string; blurb: string; settingId: string; seed: string; opts: GenOptions }
/** The shape of `Generators`. */
export interface GeneratorsApi {
  run(settingId: string, seed: string | number, opts?: GenOptions): { seed: string; levels: Level[] } | null;
  /** Throws when the setting names no generator: ask hasGenerator first. */
  newMap(settingId: string, seed: string | number, opts?: GenOptions, name?: string): GridMap;
  hasGenerator(settingId: string): boolean;
  sample(id: string): GridMap;
  SAMPLES: SampleMap[];
  levelChoices(settingId: string): number[];
  defaultLevels(settingId: string): number;
  wallOffEmpty(level: Level): void;
  /** Bumped when an intended change alters what an existing seed generates. A link made under another number still opens, with a warning. */
  GENERATOR_VERSION: number;
  /** The version in a link to a map made with openRooms. */
  OPEN_ROOMS_VERSION: number;
  /** True when furniture from the generator closes off a room of this map in a way that openRooms repairs, so the map was made without it. */
  hasShutRooms(map: GridMap): boolean;
  /** These params, without openRooms where both give the same map. */
  simplestParams(params: LinkParams): LinkParams;
  /** Catalog ids the stranded-floor repair never removes, on top of the kinds it always keeps. */
  KEPT_PIECES: readonly string[];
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
}

/* ---- prebuilts (src/core/library.js) ---- */
/** A prebuilt room or scene, built and turned. cells hold a terrain id, or null for "leave this cell alone". An edge of type "none" clears that edge. */
export interface Prebuilt { id: string; name: string; w: number; h: number; cells: (string | null)[][]; edges: (Omit<Edge, "type"> & { type: EdgeType | "none" })[]; objects: MapObject[] }
/** A row of Library.PREFABS: the recipe a prebuilt is built from. */
export interface PrebuiltDef { id: string; name: string; group: string; w: number; h: number; ops: string }
/** The shape of `Library`. */
export interface LibraryApi {
  PREFABS: PrebuiltDef[]; GROUPS: string[]; BY_ID: Record<string, PrebuiltDef>;
  /** rot = quarter turns clockwise; ground = the terrain used where a recipe says "@". */
  get(id: string, rot?: number, ground?: string): Prebuilt | null;
  toLevel(pf: Prebuilt): Level;
  validate(): string[];
}

/* ---- the model's helpers that return shapes (src/core/model.js) ---- */
/** The Erase tool's choices: everything, floor only, walls and doors, objects only. */
export type EraseMode = "all" | "floor" | "walls" | "objects";
/** What an erase removes. Only things that exist are listed; the level itself is never changed. */
export interface EraseTargets { cells: { x: number; y: number }[]; edges: { x: number; y: number; side: EdgeSide }[]; objects: string[] }
/** What nearestEdge returns: the edge position closest to a point, and how far away it is in cells. */
export type NearestEdge = Pick<Edge, "x" | "y" | "side"> & { dist: number };
