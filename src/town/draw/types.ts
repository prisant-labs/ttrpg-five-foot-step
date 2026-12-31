// The shared types of the town's drawing code. Types only: this file has no code.
import type { ObjectModel, Scene, Tree } from '../core/scene'
import type { Crop, Point, RoadKind, Shape, Steps, StyleId, View, WallKind, WaterStroke } from '../core/types'

/** What everything here draws on: a canvas on the page, or one that is never on the screen. */
export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
/** Red, green and blue, each 0 to 255. They become text only at the last moment. */
export type Rgb = readonly number[]
/** x and y in feet of the map, and the feet above the ground. */
export type Point3 = [x: number, y: number, z: number]

/** The part of the map a picture shows. `dpr` is how many pixels of the picture one CSS pixel takes. */
export interface DrawView extends View {
  dpr: number
  /** A picture that is made once, such as a thumbnail: it is painted in one go and leaves nothing behind in the shelves of stamps. */
  single?: boolean
}

/** What stands on the map. A whole scene has it, and so has a scene of the few things in the hand. */
export type Standing = Pick<Scene, 'over' | 'buildings' | 'objects' | 'trees' | 'shrubs' | 'walls' | 'crossings'>
/** What a crown is drawn from. */
export type Crown = Pick<Tree, 'x' | 'y' | 'r' | 'kind' | 'v'> & Partial<Pick<Tree, 'id' | 'wood' | 'lit'>>

/** A picture to lay over another: `size` is how many pixels of the other picture one of its pixels covers, and `pad` its margin in its own pixels. */
export interface Layer { cv: OffscreenCanvas; op: GlobalCompositeOperation; alpha: number; pad: number; size: number }

// ---- the pens ----------------------------------------------------------------------------------------------------------
export interface PrismMore {
  /** The upper ring, when it differs from the lower one: smaller for a dome, two points for a ridge, one for a spire. */
  top?: Point[]
  round?: boolean
  planks?: boolean
  /** The colour of the hoops of a barrel. */
  band?: Rgb | null
  /** Hollow, as a boat is. */
  open?: boolean
}
/** The pen that a style gives. It draws solids that are already in feet of the map. */
export interface StylePen {
  prism(base: Point[], z0: number, z1: number, col: Rgb, more: PrismMore): void
  pole(p: Point3, q: Point3, w: number, col: Rgb, log?: boolean): void
  /** `casts`: 0 when a line of two points throws no shadow. */
  piece(pts: Point3[], col: Rgb, casts: number): void
  ball(x: number, y: number, z: number, r: number, col: Rgb): void
  dot(x: number, y: number, z: number, r: number, col: Rgb): void
  ground(ring: Point[], col: Rgb, alpha: number, z: number): void
  loop(ring: Point[], w: number, col: Rgb, z: number): void
  water(ring: Point[], z: number, deep: boolean): void
  foam(x: number, y: number, r: number): void
  /** `dir` is the direction of the wheel's face, and `up` is 1 for a wheel that is seen from its side. */
  wheel(at: Point, dir: Point, R: number, w: number, col: Rgb, up: number): void
  glow(x: number, y: number, z: number, r: number): void
}
/** What an object is drawn with, in the object's own feet: u along its length, v along its depth, z up. objects.ts explains each one. */
export interface ObjectPen {
  /** The object's own stream of random numbers. */
  r(): number
  W(u: number, v: number): Point
  box(u: number, v: number, l: number, d: number, z0: number, z1: number, col: Rgb, ang?: number, planks?: boolean): void
  drum(u: number, v: number, R: number, z0: number, z1: number, col: Rgb, band?: Rgb | null): void
  cone(u: number, v: number, R: number, z0: number, z1: number, col: Rgb): void
  pyramid(u: number, v: number, l: number, d: number, z0: number, z1: number, col: Rgb): void
  gable(u: number, v: number, l: number, d: number, z0: number, z1: number, col: Rgb, ang?: number): void
  dome(u: number, v: number, R: number, z0: number, z1: number, col: Rgb): void
  mound(u: number, v: number, ru: number, rv: number, h: number, col: Rgb): void
  rock(u: number, v: number, s: number, h: number, col: Rgb): void
  hull(rim: Point3[], keel: Point3[], col: Rgb): void
  pole(p: Point3, q: Point3, w: number, col: Rgb): void
  log(u0: number, u1: number, v: number, z: number, R: number, col: Rgb): void
  sheet(pts: Point3[], col: Rgb, casts?: number): void
  board(at: Point3, l: number, h: number, ang: number, col: Rgb): void
  ball(u: number, v: number, z: number, R: number, col: Rgb): void
  dot(u: number, v: number, z: number, R: number, col: Rgb): void
  flat(pts: Point[], col: Rgb, alpha?: number, z?: number): void
  disc(u: number, v: number, R: number, col: Rgb, alpha?: number, z?: number): void
  ring(u: number, v: number, R: number, w: number, col: Rgb, z?: number): void
  water(u: number, v: number, R: number, z: number, deep?: boolean): void
  foam(u: number, v: number, R: number): void
  spray(u: number, v: number, z: number, R: number): void
  glow(u: number, v: number, z: number, R: number): void
  deck(u: number, v: number, l: number, d: number, z: number, col: Rgb): void
  battlements(u: number, v: number, l: number, d: number, z: number, col: Rgb): void
  arch(u: number, v: number, w: number, h: number, col: Rgb): void
  drumSide(u: number, v: number, R: number, w: number, col: Rgb): void
  wheelUp(u: number, v: number, R: number, w: number, col: Rgb): void
}
/** Draws one kind of object. L and D are its length and depth in its own feet, before it is made larger or smaller. */
export type DrawObject = (k: ObjectPen, o: Pick<ObjectModel, 'colour'>, L: number, D: number) => void

// ---- a style -----------------------------------------------------------------------------------------------------------
/** The letters and colours of the names on the map. */
export interface Lettering { ink: string; halo: string; water: string; waterHalo: string; road: string; roadHalo: string; font: string; weight: string | number; lean?: number }
/** The light version of a style's colours, for a stroke or a shape while it is drawn. */
export interface DraftLook {
  bank: string
  sand: string
  water: string
  land: string
  wood: string
  edge(kind: RoadKind): string
  body(kind: RoadKind): string
  pattern?(c: Ctx, kind: RoadKind, view: DrawView): CanvasPattern
  field(crop: Crop): string
  wall(kind: WallKind): string
}
export interface Style {
  id: StyleId
  /** The colour of what lies outside the map. */
  PAPER: string
  TYPE: Lettering
  DRAFT: DraftLook
  /** In a style where things lean up the map: how far up a point one foot above the ground is drawn. */
  LEAN?: number
  paint(c: Ctx, scene: Scene, view: DrawView): Steps<void>
  layers(scene: Standing, view: DrawView): Layer[]
}

// ---- what is being drawn at this moment ----------------------------------------------------------------------------------
/** A stroke or a shape in the hand. A line is `clicked` when its points were clicked one by one, and `done` when it is finished and only being moved. */
export type Draft =
  | ({ kind: 'road'; road: RoadKind; width?: number } & DraftLine)
  | ({ kind: 'water'; op: WaterStroke['op']; width: number; closed?: boolean } & DraftLine)
  | ({ kind: 'wall'; wall: WallKind } & DraftLine)
  | { kind: 'field'; shape: Shape | null; crop: Crop; points?: undefined }
  | { kind: 'wood'; shape: Shape | null; op: 'add' | 'erase'; points?: undefined }
interface DraftLine { points: Point[]; straight?: boolean; clicked?: boolean; done?: boolean }

/** A name as it is drawn: a small picture with its place on the map (x, y in feet) and the CSS pixels from there to its corner. */
export interface NamePicture { id: string; of?: string; text: string; x: number; y: number; dx: number; dy: number; w: number; h: number; cv: OffscreenCanvas }

/** A run of a line, with the feet along the road where it starts. A line that is no road has no `s`. */
export interface LineRun { line: Point[]; s?: number }
/** The numbers of one square of the map: h(n) is the same number in 0..1 every time. */
export type CellNumbers = (n: number) => number
/** Points to draw through, or the points of a solid. Only as many numbers of each point are read as the drawing needs. */
export type Path = readonly (readonly number[])[]
