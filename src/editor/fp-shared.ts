import { Render2D } from "./render2d";
import type { EdgeSide, Level, MapObject } from "../core/types";

type Ctx = CanvasRenderingContext2D;
/** A seeded random stream: each call gives a number from 0 up to 1. */
type Rand = () => number;
/** A texture: one 32-bit pixel (ABGR) per texel. glow is set on a texture that has glowing texels, stored with alpha 200. */
type Tex = Uint32Array<ArrayBuffer> & { glow?: boolean };
/** Draws one texture or sprite on the 64-unit grid. h is the High-only detail stream (null at 64 px, left out when a sprite is drawn straight into a context). */
type TexFn = (c: Ctx, h?: Rand | null) => void;
/** The names of K, the sprite colours. The literal lacks the last four, which Object.assign adds right after it. */
type KName = "wood" | "woodD" | "woodL" | "stone" | "stoneD" | "iron" | "ironL" | "gold" | "red" | "cloth" | "green" | "greenD" | "fire" | "fireL" | "sand" | "clay" | "hay" | "dark";
/** The textures of one setting at one pixel size (textureSet). edge is indexed by edge code, floor by terrain id. */
interface TexSet { list: Tex[]; edge: number[]; floor: Record<string, number>; sky: string[] | null; ceil: number; ripple: Map<number, Tex[]>; /** High only: the versions of a timber wall, which differ in their plaster crack alone. A wall cell takes one by its place on the map (crackAt). */ cracks?: number[] }
/** A standing figure in the level being drawn. sx and d are set for each frame before the sprite is drawn. */
interface Sprite { x: number; y: number; tex: Tex; w: number; h: number; lift: number; bright: boolean; d: number; sx?: number }
/** A flickering light's own samples of the light grid: which samples, how much each adds, and the swing. */
interface Flicker { amount: number; phase: number; idx: Int32Array; val: Float32Array }
/** One solid piece of a fence (fenceBoxes in src/core/fences.ts), its heights in squares. side and top are the textures of its faces. */
interface FencePiece { x0: number; y0: number; x1: number; y1: number; z0: number; z1: number; up: boolean; side: number; top: number; /** The leaf of a gate: its edge's number, and the point it turns on. */ gate?: { n: boolean; ei: number; x: number; y: number; open: boolean } }
/** A level prepared for drawing (prepareAt). rip is set right after the literal, so prepareAt's result always has it. */
interface Prepared {
  L: Level; w: number; h: number; ts: number; lr: number; set: TexSet; tex: Tex[]; floor: Int16Array; solid: Uint8Array; eN: Uint8Array; eW: Uint8Array;
  light: Float32Array; base: Float32Array; flick: Flicker[]; isStatic: boolean; sprites: Sprite[]; fences: FencePiece[]; conn: Map<number, MapObject>; hazard: Map<number, MapObject>;
  sky: string[] | null; amb: number; tint: [number, number, number]; fog: [number, number, number]; dens: number; rip?: { idx: number; frames: Tex[] }[];
  /** High only (left out at 64 px): smaller copies of the textures this level draws, for far walls and floors. small[1] holds half-size copies and small[2] quarter-size ones, each
      indexed like tex; small[0] is tex itself. ripSmall holds the copies of the ripple frames the same way: ripSmall[step][n] are the frames of rip[n]. */
  small?: Tex[][]; ripSmall?: Tex[][][];
  /** The texture of the rock under the land's edges on a level with open edges (openEdges in Lighting), or -1 on any other level, where floor that meets empty space has a wall. */
  rim: number;
}
/** A door that is swinging, sliding or rising (startDoorAnim). o is how open it looks now. */
interface Anim { key: string; level: string; x: number; y: number; side: EdgeSide; opening: boolean; from: number; to: number; t0: number; code: number; o: number; away: number }
/** One leaf of a swinging door, as a segment in the world (leafSegs). */
interface LeafSeg { ax: number; ay: number; bx: number; by: number; u0: number; u1: number; code: number; fa: number; k: number }

  // T is the 64-unit design grid every drawing below uses. The pixel size of the texture buffers (TS) and the light samples per square (LR) depend on
  // the detail level; each prepared level stores both (lv.ts, lv.lr), and everything that samples a texture or the light grid reads them from there.
  const T = 64, WALL_H = 1.5, EYE = 0.92, FOV = 72 * Math.PI / 180, RADIUS = 0.22, RES = [220, 300, 380, 460];
  const DROP = 1.5; // how far down the rock under an open edge shows, in squares, before it is lost in the fog (drawRim)
  // edge codes: what a ray or the player meets on a cell edge
  const E_WALL = 1, E_WINDOW = 2, E_WOOD = 3, E_IRON = 4, E_DOUBLE = 5, E_PORT = 6, E_SECRET = 7, E_OPEN = 8, E_LOCKED = 10;
  const E_BARRED = 11, E_CURTAIN = 12, E_ARCH = 13, E_SLIT = 14, E_STAINED = 15; // added after the first ten so their numbers never moved
  const E_FENCE = 9; // a fence, railing or hedge: it stops the player, and the ray of a column passes it (see drawFences)
  const E_GATE = 16; // a closed gate: as a fence, but it is a door to F. A locked gate is E_FENCE
  // indexed by edge code; the last five are barred door, curtain, archway, arrow slit, stained glass
  const OPAQUE = [0, 1, 0, 1, 1, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0], BLOCKS = [0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 1], IS_DOOR = [0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 1];
  // Fire-like lights flicker; the amount is the brightness swing either side of normal. Render-only, never saved. Unlisted lights hold steady.
  const FIRE = 0.18, FLICKER: Record<string, number> = { torch: FIRE, brazier: FIRE, campfire: FIRE, fireplace: FIRE, bonfire: FIRE, fire: FIRE, candles: FIRE, chandelier: FIRE, forge: FIRE, lava: 0.06 };
  Object.setPrototypeOf(FLICKER, null); // a file can name any word as a kind of object
  const DOOR_MS = 250; // how long a door takes to swing, slide or rise
  // A wood, iron, double or barred door swings on a hinge while it opens or closes (see drawLeaves), away from the player, hinged at the end where the 2D map draws
  // the hinge. Once open it is not drawn, as before. SWING is indexed by edge code. PULL: the hinge slides this far in as the leaf turns, so a leaf near 90 degrees
  // never lies exactly on a wall line beside the doorway. FADE: the last part of the turn, as a share of 90 degrees, over which the leaf dithers away.
  const SWING = [0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0], PULL = 0.05, FADE = 0.3;
  // Water, shallows and swamp ripple: RIPPLE_N prebuilt frames of each texture (frame 0 is the plain texture), one chosen by the frame time. Ice does not ripple.
  const RIPPLE_N = 6, RIPPLE_MS = 190, RIPPLE_IDS = ["water", "shallows", "swamp"];
  // At High a texture has more texels than a far wall or floor has pixels, and picking one texel per pixel then makes it sparkle as the player moves. farMix() says which copies
  // of it to draw from, for r, the texels that one pixel covers. The answer is in sixteenths: 0 is the texture itself, 16 its half-size copy, 32 its quarter-size copy, and a number
  // between them mixes two neighbours. A copy is mixed in slowly, because a whole wall lies at one distance and would change in one step (#180).
  const farMix = (r: number) => (r <= 1 ? 0 : r < 2 ? ((r - 1) * 16) | 0 : r < 4 ? 16 + (((r - 2) * 8) | 0) : 32);
  // Which version of a timber wall a cell takes: along is its place along the wall, across the wall's own line. No version stands beside itself.
  const CRACK_ROW = [0, 1, 2, 1, 3, 1, 0, 3, 1, 2, 1, 0, 1, 3, 2, 1], crackAt = (along: number, across: number) => CRACK_ROW[(along + 5 * across) & 15];
  const mixc = (a: string, b: string, t: number) => Render2D.mix(a, b, t);

export type { Ctx, KName, Prepared, Rand, Tex, TexFn, TexSet, Anim, LeafSeg };
export { BLOCKS, DOOR_MS, DROP, E_ARCH, E_BARRED, E_CURTAIN, E_DOUBLE, E_FENCE, E_GATE, E_IRON, E_LOCKED, E_OPEN, E_PORT, E_SECRET, E_SLIT, E_STAINED, E_WALL, E_WINDOW, E_WOOD, EYE, FADE, FIRE, FLICKER, FOV, IS_DOOR, OPAQUE, PULL, RADIUS, RES, RIPPLE_IDS, RIPPLE_MS, RIPPLE_N, SWING, T, WALL_H, crackAt, farMix, mixc };
