// The shared types of the town core. Types only: this file has no code.
// Every size is in feet, x east and y south. Angles are degrees: 0 points east and 90 points south.

export type Point = [number, number];
/** [x0, y0, x1, y1] in feet. */
export type Box = [number, number, number, number];

// ---- the kinds, as named in the file ---------------------------------------------------------------------------------
export type StyleId = "painted" | "ink" | "storybook";
export type RoadKind = "path" | "lane" | "highway" | "street";
export type WaterKind = "brook" | "stream" | "river" | "wide";
export type BuildingKind = "cottage" | "house" | "shop" | "inn" | "tavern" | "hall" | "temple" | "smithy" | "mill" | "barn" | "granary" | "shed" | "tower" | "ruin";
export type BuildingUse = "house" | "shop" | "inn" | "tavern" | "hall" | "smithy" | "mill" | "barn" | "granary" | "shed" | "tower" | "ruin";
export type Roof = "tile" | "slate" | "shingle" | "thatch" | "none";
export type DoorSide = "n" | "e" | "s" | "w";
export type Crop = "wheat" | "barley" | "flax" | "beans" | "veg" | "herbs" | "fallow" | "pasture" | "meadow" | "orchard" | "square" | "yard";
export type Ground = "rows" | "grass" | "paved";
export type FieldEdge = "none" | "hedge" | "fence" | "wall";
export type WoodMix = "broadleaf" | "mixed" | "conifer";
export type WallKind = "town" | "stone" | "palisade" | "fence" | "hedge";
export type CrossingChoice = "bridge" | "ford";
/** The id of a row of OBJECTS in catalog.ts. loadTown refuses an id that has no row. */
export type ObjectKind = string;

// ---- shapes of woods and fields ----------------------------------------------------------------------------------------
export interface RectShape { type: "rect"; x: number; y: number; length: number; depth: number; angle: number }
export interface CircleShape { type: "circle"; x: number; y: number; radius: number }
export interface PolyShape { type: "poly"; points: Point[] }
export interface FreeShape { type: "free"; points: Point[] }
export interface BrushShape { type: "brush"; line: Point[]; width: number }
/** A shape with an outline. */
export type AreaShape = RectShape | CircleShape | PolyShape | FreeShape;
export type Shape = AreaShape | BrushShape;

/** Anything a building, an object or a trace picture is placed with: a middle, a size and an angle. */
export interface Rect { x: number; y: number; length: number; depth: number; angle: number }

// ---- the entries of each list ------------------------------------------------------------------------------------------
// `locked`, `closed` and `hidden` are switches: only `true` turns one on. loadTown takes out anything else but true and false, and never refuses a town for it.
// The interface writes `locked`, and moveItems and removeItems pass a locked thing over.
// `straight` is a switch too: the line runs straight from point to point, with sharp corners. Without it, the line is a curve through its points.
export interface Road { id: string; kind: RoadKind; line: Point[]; straight?: boolean; width?: number; crossing?: CrossingChoice; locked?: boolean }
export interface WaterStroke { id: string; op: "add" | "erase"; line: Point[]; straight?: boolean; width: number; closed?: boolean; locked?: boolean }
export interface Building { id: string; kind: BuildingKind; x: number; y: number; length: number; depth: number; angle: number; roof: Roof; storeys: number; door: DoorSide; locked?: boolean }
export interface Wood { id: string; shape: Shape; op: "add" | "erase"; conifer: number; locked?: boolean }
export interface Field { id: string; shape: Shape; crop: Crop; edge: FieldEdge; rows: number; locked?: boolean }
export interface Wall { id: string; kind: WallKind; line: Point[]; locked?: boolean }
export interface TownObject { id: string; kind: ObjectKind; x: number; y: number; angle: number; scale: number; colour?: number; locked?: boolean }
/** A name either belongs to a thing (`of` is its id, and it has no place of its own) or stands at x, y. */
export interface TownName { id: string; text: string; of?: string; x?: number; y?: number; locked?: boolean }
/** A picture to trace. src is a data: address, so that the town stays one file. */
export interface Trace { id: string; name?: string; src: string; x: number; y: number; length: number; depth: number; angle: number; opacity: number; locked?: boolean; hidden?: boolean }

// ---- the document ------------------------------------------------------------------------------------------------------
export interface TownLists {
  roads: Road;
  waters: WaterStroke;
  buildings: Building;
  woods: Wood;
  fields: Field;
  walls: Wall;
  objects: TownObject;
  names: TownName;
  traces: Trace;
}
export type ListName = keyof TownLists;
export type TownEntry = TownLists[ListName];
/** The town's own settings, which store.set() can change. */
export interface TownSettings {
  name: string;
  style: StyleId;
  /** [width, height] in feet. */
  size: Point;
  /** What sort of place it is: 'town', 'village' or 'city'. It decides what the panels offer first, and never what is on the map. A town without it is a
   *  common town, and so is one with a word that this version does not know. That word is kept. */
  setting?: string;
}
/** `nextId` is the number that the next new id gets. It only goes up, so that an id is never given twice, also after saving and opening again. A town
 *  that nobody has added to or removed from yet, such as a new or a generated one, has none, and the store then begins after the highest id in it. */
export type TownDocument = TownSettings & { format: string; version: number; nextId?: number } & { [L in ListName]: TownLists[L][] };

// ---- handles ----------------------------------------------------------------------------------------------------------
/** CSS pixels per foot, the feet at the top-left corner, and the size in CSS pixels. */
export interface View { scale: number; originX: number; originY: number; width: number; height: number }
export interface Handle {
  role: "turn" | "corner" | "point" | "add";
  i: number;
  x: number;
  y: number;
  /** The angle to draw the handle and its cursor at. */
  turn: number;
  /** For "turn": where its short stem leaves the edge. */
  stem?: Point;
  /** For "point": it is one of the two ends of a line. */
  end?: boolean;
  /** For a freehand shape: how far, in CSS pixels, the handle was moved from its own point to sit on the drawn outline. */
  off?: Point;
}
export interface DragKeys { shift?: boolean; alt?: boolean }
/** What a drag gives: the changed item as it would be at this screen point. Nothing is stored. */
export type Drag<T> = (sx: number, sy: number, keys?: DragKeys) => T;

/** A job of small steps that gives a result at its end. */
export type Steps<T> = Generator<undefined, T, undefined>;
