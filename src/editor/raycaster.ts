import { CATALOG, CATALOG_BY_ID, SETTINGS, TERRAINS, castRay, clamp, effSize, flicker, getCell, getEdge, getSetting, locateObject, makeEdge } from "../core/model";
import { History } from "../core/history";
import { Render2D } from "./render2d";
import { Editor } from "./editor";
import { IO } from "./io";
import { platform } from "../platform/index";
import type { Edge, EdgeSide, GridMap, Level, MapObject, Op, Setting } from "../core/types";
import type { Painter, RaycasterApi, WalkStart } from "./types";

type Ctx = CanvasRenderingContext2D;
/** A seeded random stream: each call gives a number from 0 up to 1. */
type Rand = () => number;
/** A texture: one 32-bit pixel (ABGR) per texel. glow is set on a texture that has glowing texels, stored with alpha 200. */
type Tex = Uint32Array<ArrayBuffer> & { glow?: boolean };
/** The options a texture generator reads. GEN_OF and FLOOR_OF hold them as literals, and each generator reads the few it knows. */
interface GenOpts { rows?: number; cols?: number; offset?: number; band?: number; moss?: number; h?: number; beams?: number; n?: number; s?: number; d?: string; peb?: number; pr?: number; gn?: number; bed?: number; soil?: number; inlay?: string; rough?: number }
/** Draws one texture or sprite on the 64-unit grid. h is the High-only detail stream (null at 64 px, left out when a sprite is drawn straight into a context). */
type TexFn = (c: Ctx, h?: Rand | null) => void;
/** One generator of GEN: colours a and b, the texture's seeded stream r, options o, the detail stream h, and sf for a ceiling. */
type GenFn = (c: Ctx, a: string, b: string, r: Rand, o: GenOpts, h?: Rand | null, sf?: boolean) => void;
/** One ground kind of HI_NOISE: the High-only detail of GEN.noise. */
type NoiseFn = (c: Ctx, h: Rand, o: GenOpts, sf?: boolean) => void;
/** A glow layer: painted on its own canvas, then stored as texels with alpha 200. */
type GlowFn = (c: Ctx) => void;
/** The names of K, the sprite colours. The literal lacks the last four, which Object.assign adds right after it. */
type KName = "wood" | "woodD" | "woodL" | "stone" | "stoneD" | "iron" | "ironL" | "gold" | "red" | "cloth" | "green" | "greenD" | "fire" | "fireL" | "sand" | "clay" | "hay" | "dark";
/** The textures of one setting at one pixel size (textureSet). edge is indexed by edge code, floor by terrain id. */
interface TexSet { list: Tex[]; edge: number[]; floor: Record<string, number>; sky: string[] | null; ceil: number; ripple: Map<number, Tex[]> }
/** A standing figure in the level being drawn. sx and d are set for each frame before the sprite is drawn. */
interface Sprite { x: number; y: number; tex: Tex; w: number; h: number; lift: number; bright: boolean; d: number; sx?: number }
/** A flickering light's own samples of the light grid: which samples, how much each adds, and the swing. */
interface Flicker { amount: number; phase: number; idx: Int32Array; val: Float32Array }
/** A level prepared for drawing (prepareAt). rip is set right after the literal, so prepareAt's result always has it. */
interface Prepared {
  L: Level; w: number; h: number; ts: number; lr: number; set: TexSet; tex: Tex[]; floor: Int16Array; solid: Uint8Array; eN: Uint8Array; eW: Uint8Array;
  light: Float32Array; base: Float32Array; flick: Flicker[]; isStatic: boolean; sprites: Sprite[]; conn: Map<number, MapObject>; hazard: Map<number, MapObject>;
  sky: string[] | null; amb: number; tint: [number, number, number]; fog: [number, number, number]; dens: number; rip?: { idx: number; frames: Tex[] }[];
}
/** A door that is swinging, sliding or rising (startDoorAnim). o is how open it looks now. */
interface Anim { key: string; level: string; x: number; y: number; side: EdgeSide; opening: boolean; from: number; to: number; t0: number; code: number; o: number; away: number }
/** One leaf of a swinging door, as a segment in the world (leafSegs). */
interface LeafSeg { ax: number; ay: number; bx: number; by: number; u0: number; u1: number; code: number; fa: number; k: number }
/** The step controller for High (createStepper). */
interface Stepper { index: number; push(cost: number, now: number): number; reset(i: number): void; setLadder(next: number[], i: number): void }
interface StepperOpts { ladder: number[]; index?: number; budget?: number; dropAt?: number; window?: number; coolDown?: number; riseFactor?: number }
/** Normal's step rule (createLegacyStepper). */
interface LegacyStepper { index: number; push(cost: number): number }
/** The entry measurement at High: frames seen so far, and the costs taken after the warm-up. */
interface EntryMeasure { seen: number; costs: number[] }

/** The members of Raycaster that only tests and the page's own hooks read, on top of what the other modules read (RaycasterApi). */
interface RaycasterSelf extends RaycasterApi {
  __abPrep(): void;
  __abRows(rows: number): boolean;
  __ts(id: string, size: number): Record<string, number>;
  __sets64(): Record<string, string>;
  __sets128(): Record<string, string>;
  __noTexDetail(on: boolean): void;
  lightAt(x: number, y: number): number;
  doorAnims(): { key: string; opening: boolean; progress: number; away: number }[];
  pinRipple(n?: number | null): void;
  pinClock(ms?: number | null): void;
  stepper: (o: StepperOpts) => Stepper;
  legacyStepper: (o?: { ladder?: number[]; index?: number }) => LegacyStepper;
  entryRung(lad: number[], index: number, cost: number, budget?: number): number;
  ladderFor(level: string, viewH: number): number[];
  debug(): Record<string, unknown>;
  poke(o: Partial<{ x: number; y: number; a: number; pitch: number; vx: number; vy: number }>): unknown;
  canStand(x: number, y: number): boolean;
  renderOnce(): number;
  use(): void;
  interact(): void;
  doorAhead(): (Edge & { dist: number }) | null;
  hud(): { prompt: string; alert: string };
}

/* ======================================================================
   SECTION: RAYCASTER (first person)
   A software grid raycaster in the Wolfenstein tradition, with one change
   that matters for this data model: walls are thin planes on cell EDGES,
   not solid cells. Each ray steps cell to cell and tests the edge it
   crosses, so thin walls, doors, windows and portcullises all render and
   collide where the 2D editor shows them. Floor and ceiling are cast per
   pixel; objects are billboards (standing) or floor decals (flat).
   Everything is drawn into one pixel buffer; textures are generated in code.
   ====================================================================== */
const Raycaster: RaycasterSelf = (() => {
  // T is the 64-unit design grid every drawing below uses. The pixel size of the texture buffers (TS) and the light samples per square (LR) depend on
  // the detail level; each prepared level stores both (lv.ts, lv.lr), and everything that samples a texture or the light grid reads them from there.
  const T = 64, WALL_H = 1.5, EYE = 0.92, FOV = 72 * Math.PI / 180, RADIUS = 0.22, RES = [220, 300, 380, 460];
  const TEX_SIZE = { normal: 64, high: 128 }, LIGHT_RES = { normal: 2, high: 4 };
  let hiTexFailed = false; // set once if 128 px textures could not be made; High then uses 64 px textures for the rest of the page session
  // edge codes: what a ray or the player meets on a cell edge
  const E_WALL = 1, E_WINDOW = 2, E_WOOD = 3, E_IRON = 4, E_DOUBLE = 5, E_PORT = 6, E_SECRET = 7, E_OPEN = 8, E_LOCKED = 10;
  const E_BARRED = 11, E_CURTAIN = 12, E_ARCH = 13, E_SLIT = 14, E_STAINED = 15; // added after the first ten so their numbers never moved
  // indexed by edge code; the last five are barred door, curtain, archway, arrow slit, stained glass
  const OPAQUE = [0, 1, 0, 1, 1, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0], BLOCKS = [0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 0, 1, 1], IS_DOOR = [0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0];
  // Fire-like lights flicker; the amount is the brightness swing either side of normal. Render-only, never saved. Unlisted lights hold steady.
  const FIRE = 0.18, FLICKER: Record<string, number> = { torch: FIRE, brazier: FIRE, campfire: FIRE, fireplace: FIRE, bonfire: FIRE, fire: FIRE, candles: FIRE, chandelier: FIRE, forge: FIRE, lava: 0.06 };
  const DOOR_MS = 250; // how long a door takes to swing, slide or rise
  // A wood, iron, double or barred door swings on a hinge while it opens or closes (see drawLeaves), away from the player, hinged at the end where the 2D map draws
  // the hinge. Once open it is not drawn, as before. SWING is indexed by edge code. PULL: the hinge slides this far in as the leaf turns, so a leaf near 90 degrees
  // never lies exactly on a wall line beside the doorway. FADE: the last part of the turn, as a share of 90 degrees, over which the leaf dithers away.
  const SWING = [0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0], PULL = 0.05, FADE = 0.3;
  // Water, shallows and swamp ripple: RIPPLE_N prebuilt frames of each texture (frame 0 is the plain texture), one chosen by the frame time. Ice does not ripple.
  const RIPPLE_N = 6, RIPPLE_MS = 190, RIPPLE_IDS = ["water", "shallows", "swamp"];
  let active = false, map: GridMap = null!, levelIndex = 0, lv: Prepared | null = null, texSets = new Map<string, TexSet>(); // map: set by enter() before anything reads it
  // The walked level is known by its id. Levels can move in the list or go away (an edit, undo or redo while walking), so levelIndex
  // is only where that id was last found; reconcile() finds it again after every edit. stale: an edit touched the walked level since it was prepared.
  let levelId: string | null = null, stale = false; // levelId: set by loadLevel(), together with lv
  // Motion state lives out here, not in lv, so the prepare() rebuild after a door toggle does not drop it.
  let reduceMotion = false, tNow = 0; // tNow: the time of the current frame in ms (the rAF timestamp); flicker and door animation both read it
  const anims: Anim[] = [], animN = new Map<number, Anim>(), animW = new Map<number, Anim>(); // door animations; animN and animW index the ones on the level being drawn by edge number
  let aU = 0, aV = 0; // out-values of animHit()
  let ripplePin = -1, clockPin = -1; // test hooks: a ripple frame to hold (0 is the plain texture) or -1; a time in ms to hold the flicker and ripple clock at, or -1
  let leafPx = 0, leafNear = Infinity; // what the door leaves drew in the last frame: pixels, and the nearest depth among them (read through debug())
  let wrap: HTMLDivElement | null = null, cv: HTMLCanvasElement | null = null, ctx: Ctx = null!, hudTop: HTMLDivElement = null!, hudPrompt: HTMLDivElement | null = null, mini: HTMLCanvasElement = null!, miniBase: HTMLCanvasElement | null = null; // ctx, hudTop, hudPrompt, mini: set by build()
  let W = 0, H = 0, img: ImageData = null!, pix: Uint32Array = null!, depth: Float32Array = null!, focal = 1, resIdx = 2; // img, pix, depth: set by setResolution(), which enter() runs before the first frame // resIdx: the step of the ladder below that the view is drawn at
  const P = { x: 0, y: 0, a: 0, pitch: 0, vx: 0, vy: 0 };
  const keys: Record<string, boolean> = {};
  let locked = false, passDoors = false, ghost = false, releasing = false, hudMouse: HTMLDivElement | null = null, raf = 0, last = 0, fps = 60, dragLook: { x: number; y: number } | null = null, fade = 0, alertUntil = 0, lastHazard: MapObject | null = null, note = "", noteUntil = 0, hudAlert: HTMLDivElement | null = null; // hudAlert: set by build()
  // Mouse look: "drag" (hold a button on the view and drag; no capture; the default since 2026-12-11) or "lock" (the pointer is captured). A browser
  // preference (gridwalk.fpMouse) that the Walk bar sets, never map data. looked: a drag has turned the view since this walk began.
  let mouseMode: "drag" | "lock" = "drag", looked = false, hudHelp: HTMLDivElement = null!; // hudHelp: set by build(), just before applyMouseText() reads it
  const mixc = (a: string, b: string, t: number) => Render2D.mix(a, b, t);
  function prng(seed: number): Rand { let s = (seed | 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1000003) / 1000003; }; }

  /* ---------------- detail level and resolution steps ----------------
     The view is drawn at a number of rows from a ladder of steps and stretched to fit the screen. Normal uses RES, the four
     steps first person has always had, draws exactly what it always drew at each of them, and moves between them with the
     original rule (legacyStepper), so a given computer settles on the same step as before High existed. High adds bigger steps
     up to the view's height in CSS pixels. With adaptation on, entering first person at High times a few frames while the view
     is dark and jumps to the best step predicted to fit the budget; after that the stepper moves one step at a time. */
  const RES_HIGH = [220, 300, 380, 460, 540, 640, 720], FULL_MAX = 1440, START_ROWS = { normal: 380, high: 460 };
  // BUDGET: ms per drawn frame that entry measurement aims for (leaves room to copy the picture to the screen within 16.7 ms).
  // DROP: a step down only when the typical frame is over 13 ms, the threshold first person has always used, so High never settles below
  // the step the original rule would keep. RISE: a step up must be predicted to fit in this share of the budget, well clear of DROP.
  const BUDGET = 10, DROP = 13, RISE = 0.75;
  let noTexDetail = false; // test hook only (__noTexDetail): forces the High-only texture detail stream off, as Normal and the 128 px fallback get it
  let detail: "normal" | "high" = "high", adapt = true, pinRows = 0, smooth = false, ladder = RES, stepper: Stepper | null = null, entry: EntryMeasure | null = null, loweredSaid = false;
  const median = (a: number[]) => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
  /** The ladder for a detail level. High: RES_HIGH below the view's height, then the height itself (rounded, at most FULL_MAX, at least the first step). */
  function ladderFor(level: string, viewH: number) {
    if (level !== "high") return RES;
    const full = Math.max(RES[0], Math.min(FULL_MAX, Math.round(viewH) || 0));
    return RES_HIGH.filter((r) => r < full).concat(full);
  }
  /** The index of the highest step at or below rows, or 0. */
  const stepAtOrBelow = (lad: number[], rows: number) => { let i = 0; while (i + 1 < lad.length && lad[i + 1] <= rows) i++; return i; };
  /** Entry measurement: the highest step whose predicted cost fits in the budget, or the lowest step if none does.
      Cost follows pixel count, so a step's cost is predicted as cost * (its rows / the current rows) squared. */
  function entryRung(lad: number[], index: number, cost: number, budget = BUDGET) {
    let best = 0;
    for (let i = 0; i < lad.length; i++) if (cost * (lad[i] / lad[index]) ** 2 <= budget) best = i;
    return best;
  }
  /** The step controller, a pure function of the frame costs it is fed (no DOM, no clock of its own), so tests can drive it with made-up costs.
      push(costMs, nowMs) returns the new step index when it moves one step, or -1. It acts only on a full window of costs and clears the window after
      any move. Down: the median cost is over dropAt. Up: the next step's predicted cost fits in riseFactor * budget, and coolDown ms have passed since the
      last drop, so it does not flip back and forth. */
  function createStepper({ ladder: lad, index = 0, budget = BUDGET, dropAt = DROP, window: size = 30, coolDown = 5000, riseFactor = RISE }: StepperOpts): Stepper {
    const costs: number[] = []; let lastDrop = -Infinity;
    const fit = (i: number) => Math.max(0, Math.min(lad.length - 1, i | 0));
    const st: Stepper = {
      index: fit(index),
      push(cost, now) {
        costs.push(cost); if (costs.length > size) costs.shift();
        if (costs.length < size) return -1;
        const m = median(costs), i = st.index;
        if (m > dropAt) { if (i === 0) return -1; st.index = i - 1; lastDrop = now; costs.length = 0; return st.index; }
        if (i < lad.length - 1 && now - lastDrop >= coolDown && m * (lad[i + 1] / lad[i]) ** 2 <= riseFactor * budget) { st.index = i + 1; costs.length = 0; return st.index; }
        return -1;
      },
      reset(i) { st.index = fit(i); costs.length = 0; },
      setLadder(next, i) { lad = next; st.reset(i); }, // a window resize changes High's top step; the last drop time is kept
    };
    return st;
  }
  /** Normal's step rule, exactly as first person always had it: down one step after 26 frames in a row over 13 ms, up one step after
      241 frames in a row under 5 ms. Pure, like createStepper. One instance lives for the page, so the step carries over between entries. */
  function createLegacyStepper({ ladder: lad = RES, index = 2 }: { ladder?: number[]; index?: number } = {}): LegacyStepper {
    let slow = 0, fast = 0;
    const st: LegacyStepper = {
      index: Math.max(0, Math.min(lad.length - 1, index | 0)),
      push(cost) {
        if (cost > 13) { slow++; fast = 0; } else if (cost < 5) { fast++; slow = 0; } else { slow = 0; fast = 0; }
        if (slow > 25 && st.index > 0) { st.index--; slow = 0; return st.index; }
        if (fast > 240 && st.index < lad.length - 1) { st.index++; fast = 0; return st.index; }
        return -1;
      },
    };
    return st;
  }
  const normalSteps = createLegacyStepper();

  /* ---------------- procedural textures ---------------- */
  /** One texture, size x size pixels (default T). The drawing is made on the 64-unit grid and the context is scaled to the real size,
      so a 128 px texture is the same picture with cleaner edges and finer noise, plus the High-only detail a drawing function adds when it is given a second argument (#45). */
  function texFrom(draw: TexFn, amt: number, seed: number, glow: GlowFn | null | undefined, size?: number, detail?: boolean): Tex {
    if (noTexDetail) detail = false;
    const S = size || T, k = S / T;
    const c0 = document.createElement("canvas"); c0.width = c0.height = S;
    const c = c0.getContext("2d", { willReadFrequently: true })!; // a canvas just made always has a 2d context
    if (k !== 1) c.scale(k, k);
    // High-only detail (#45): a drawing function that takes a second argument gets a stream of its own, derived from the texture's seed, at
    // 128 px and null at 64 px. The detail never reads the base stream, so the base picture is the same at both sizes.
    draw(c, detail && k !== 1 ? prng((seed || 5) * 7919 + 104729) : null);
    const d = c.getImageData(0, 0, S, S), p = d.data, r = prng(seed || 5);
    if (amt) for (let i = 0; i < p.length; i += 4) { if (!p[i + 3]) continue; const n = (r() - 0.5) * amt; p[i] += n; p[i + 1] += n; p[i + 2] += n; }
    if (glow) { // glowing texels: painted on their own layer, stored with alpha 200
      const g0 = document.createElement("canvas"); g0.width = g0.height = S;
      const gc = g0.getContext("2d", { willReadFrequently: true })!; if (k !== 1) gc.scale(k, k); glow(gc);
      const q = gc.getImageData(0, 0, S, S).data;
      for (let i = 0; i < p.length; i += 4) if (q[i + 3] >= 128 && p[i + 3] >= 128) { p[i] = q[i]; p[i + 1] = q[i + 1]; p[i + 2] = q[i + 2]; p[i + 3] = 200; }
    }
    const out: Tex = new Uint32Array(d.data.buffer.slice(0));
    if (glow) out.glow = true;
    return out;
  }
  /* High-only detail (#45). Every helper below is called only when a drawing function was given a detail stream `h`, which happens at 128 px
     only. Most of it draws on the 64-unit grid T in half-unit steps (one pixel at 128 px); strokes (cracks, knots, arch lines) antialias, and a few marks sit off the grid. Grain, sheen and rivet marks are a whole unit (2 px) wide, because a one-pixel mark blinks as the camera moves.
     Contrast stays low because the raycaster has no mipmaps, and 1 px lines with high contrast would sparkle at a distance: alpha about .3 or less
     on stone, wood and cloth (mostly under .2; the chipped corner is .5 of the joint colour, a shade darker than the stone), and up to .4 on the metal fittings (brass, iron, bronze), where the mark is only a lighter or
     darker shade of the same metal. Tones are the texture's own colours darkened or lightened, plus the brass and iron the doors already use. */
  const q2 = (v: number) => Math.round(v * 2) / 2;
  /** n grain lines of one unit across and a few units long, inside the rectangle, along its long axis (vert: up and down). */
  const hiLines = (c: Ctx, h: Rand, x: number, y: number, w: number, hh: number, n: number, col: string, vert?: boolean) => {
    c.fillStyle = col;
    for (let i = 0; i < n; i++) {
      if (vert) { const len = Math.min(hh, 5 + h() * hh * 0.7); c.fillRect(q2(x + h() * (w - 1)), q2(y + h() * (hh - len)), 1, len); }
      else { const len = Math.min(w, 5 + h() * w * 0.7); c.fillRect(q2(x + h() * (w - len)), q2(y + h() * (hh - 1)), len, 1); }
    }
  };
  /** A half-unit edge light on the top and left of a rectangle and edge shade on the bottom and right, inside it. */
  const hiBevel = (c: Ctx, x: number, y: number, w: number, hh: number, la: number, da: number) => {
    c.fillStyle = "rgba(255,255,255," + la + ")"; c.fillRect(x, y, w, 0.5); c.fillRect(x, y, 0.5, hh);
    c.fillStyle = "rgba(0,0,0," + da + ")"; c.fillRect(x, y + hh - 0.5, w, 0.5); c.fillRect(x + w - 0.5, y, 0.5, hh);
  };
  /** A nail head or rivet: a one-unit dark dot, centred on x, y. It has no glint: a half-unit glint is one texel and blinks as the camera moves. */
  const hiRivet = (c: Ctx, x: number, y: number) => {
    c.fillStyle = "rgba(0,0,0,.3)"; c.fillRect(x - 0.5, y - 0.5, 1, 1);
  };
  /* Part 2 (#45) helpers for the cave, forest, cobble, water and ceiling generators. They follow the same rules: a mark is a whole unit wide or broader, alpha is low
     (0.16 or less; on ceilings, which are seen at grazing angles where a thin mark would blink, 0.1 or less, except 0.14 on the vault's joints), and a mark takes only black, white or the texture's own colours. */
  /** n one-unit specks, dark with alpha da and light with alpha la, inside the rectangle. */
  const hiGrit = (c: Ctx, h: Rand, x: number, y: number, w: number, hh: number, n: number, da: number, la: number) => {
    for (let i = 0; i < n; i++) { c.fillStyle = h() < 0.55 ? "rgba(0,0,0," + da + ")" : "rgba(255,255,255," + la + ")"; c.fillRect(q2(x + h() * (w - 1)), q2(y + h() * (hh - 1)), 1, 1); }
  };
  /** n soft blots of two to six units, dark or light: broad, so they survive minification. */
  const hiBlots = (c: Ctx, h: Rand, n: number, al: number, big?: number) => {
    for (let i = 0; i < n; i++) { c.fillStyle = (h() < 0.5 ? "rgba(0,0,0," : "rgba(255,255,255,") + al + ")"; c.beginPath(); c.ellipse(3 + h() * (T - 6), 3 + h() * (T - 6), 1 + h() * (big || 2), 1 + h() * (big || 2) * 0.7, h() * 3, 0, 7); c.fill(); }
  };
  /** A dome over the ellipse at cx, cy: lit toward the upper left, shaded toward the edge. */
  const hiDome = (c: Ctx, cx: number, cy: number, rx: number, ry: number, rot: number, la: number, da: number) => {
    const g = c.createRadialGradient(cx - rx * 0.35, cy - ry * 0.4, 0, cx, cy, Math.max(rx, ry) * 1.15);
    g.addColorStop(0, "rgba(255,255,255," + la + ")"); g.addColorStop(0.55, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(0,0,0," + da + ")");
    c.fillStyle = g; c.beginPath(); c.ellipse(cx, cy, rx, ry, rot, 0, 7); c.fill();
  };
  /** A one-unit wavy line from x, y, l long, bulging by bump. */
  const hiWave = (c: Ctx, x: number, y: number, l: number, bump: number, col: string) => { c.strokeStyle = col; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + l / 2, y - bump, x + l, y); c.stroke(); };
  /** Detail for GEN.noise, by its option d (grit when there is none). sf: a ceiling, which keeps to a few broad, faint marks. */
  type NoiseName = "grit" | "blades" | "clumps" | "leaves" | "straw" | "sand" | "snow" | "mud";
  const HI_NOISE: Record<NoiseName, NoiseFn> = {
    grit(c, h, o, sf) {
      hiGrit(c, h, 0, 0, T, T, sf ? 24 : (o.gn || 70), sf ? 0.06 : 0.1, sf ? 0.04 : 0.07); hiBlots(c, h, sf ? 8 : 6, 0.05);
      for (let i = sf ? 0 : (o.peb || 0); i > 0; i--) { const pr = (o.pr || 1) + h() * (o.pr || 1) * 0.8; hiDome(c, 3 + h() * (T - 6), 3 + h() * (T - 6), pr + 0.5, pr, h() * 3, 0.1, 0.14); }
    },
    blades(c, h) { for (let i = 0; i < 60; i++) { c.fillStyle = h() < 0.5 ? "rgba(0,0,0,.12)" : "rgba(255,255,255,.09)"; c.fillRect(q2(h() * (T - 1)), q2(h() * (T - 5)), 1, 3 + ((h() * 3) | 0)); } hiBlots(c, h, 6, 0.05); },
    clumps(c, h) { hiBlots(c, h, 26, 0.07, 3); hiGrit(c, h, 0, 0, T, T, 40, 0.08, 0.06); },
    leaves(c, h) {
      for (let i = 0; i < 46; i++) {
        const x = 3 + h() * (T - 6), y = 3 + h() * (T - 6), an = h() * 3, dx = Math.cos(an) * 2, dy = Math.sin(an) * 2;
        c.fillStyle = h() < 0.5 ? "rgba(0,0,0,.12)" : "rgba(255,255,255,.09)"; c.beginPath(); c.ellipse(x, y, 2.2, 1.1, an, 0, 7); c.fill();
        c.strokeStyle = "rgba(0,0,0,.1)"; c.lineWidth = 1; c.beginPath(); c.moveTo(x - dx, y - dy); c.lineTo(x + dx, y + dy); c.stroke();
      }
    },
    straw(c, h) {
      for (let i = 0; i < 40; i++) { const x = 3 + h() * (T - 6), y = 3 + h() * (T - 6), an = h() * 3.14, l = 3 + h() * 3; c.strokeStyle = h() < 0.5 ? "rgba(0,0,0,.11)" : "rgba(255,255,255,.11)"; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(an) * l, y + Math.sin(an) * l); c.stroke(); }
      hiGrit(c, h, 0, 0, T, T, 24, 0.07, 0.05);
    },
    sand(c, h) { for (let i = 0; i < 7; i++) { const x = 2 + h() * (T - 32), y = 4 + h() * (T - 9), l = 14 + h() * 14, bp = 1.5 + h() * 1.5; hiWave(c, x, y, l, bp, "rgba(0,0,0,.07)"); hiWave(c, x, y + 1, l, bp, "rgba(255,255,255,.08)"); } hiGrit(c, h, 0, 0, T, T, 40, 0.07, 0.06); },
    snow(c, h) { for (let i = 0; i < 8; i++) { c.fillStyle = "rgba(0,0,0,.05)"; c.beginPath(); c.ellipse(4 + h() * (T - 8), 4 + h() * (T - 8), 4 + h() * 5, 1.5 + h() * 1.5, 0, 0, 7); c.fill(); } hiGrit(c, h, 0, 0, T, T, 34, 0.07, 0.05); },
    mud(c, h) {
      for (let i = 0; i < 6; i++) { c.fillStyle = "rgba(255,255,255,.06)"; c.fillRect(q2(h() * (T - 14)), q2(h() * (T - 1)), 8 + h() * 6, 1); }
      for (let i = 0; i < 8; i++) { c.fillStyle = "rgba(0,0,0,.1)"; c.beginPath(); c.ellipse(3 + h() * (T - 6), 3 + h() * (T - 6), 1.5, 1, h() * 3, 0, 7); c.fill(); }
      hiGrit(c, h, 0, 0, T, T, 36, 0.09, 0.05);
    },
  };
  type GenName = "paper" | "blocks" | "hall" | "vaulted" | "fungal" | "spores" | "flowstone" | "stalactites" | "planks" | "timber" | "noise" | "cobble" | "trunks" | "strata" | "water";
  const GEN: Record<GenName, GenFn> = {
    paper(c, a, b, r, o, h) {
      c.fillStyle = a; c.fillRect(0, 0, T, T);
      for (let x = 0; x < T; x += 16) {
        c.fillStyle = mixc(a, b, 0.24 + r() * 0.07); c.fillRect(x, 0, 6, 41);
        for (const y of [10,28]) pg(c, mixc(a, b, 0.36), [x+9,y, x+12,y-4, x+15,y, x+12,y+4]);
      }
      c.fillStyle = mixc(b, "#42332f", 0.65); c.fillRect(0, 40, T, 24);
      for (let x = 0; x < T; x += 32) {
        c.fillStyle = mixc(b, "#514034", 0.75); c.fillRect(x+3, 45, 26, 16);
      }
      c.fillStyle = mixc(a, b, 0.7); c.fillRect(0, 40, T, 3);
      if (h) {
        c.save(); hiLines(c, h, 1, 0, 62, 39, 24, "rgba(255,255,255,.075)", true);
        hiLines(c, h, 1, 45, 62, 16, 12, "rgba(0,0,0,.12)", false); c.restore();
      }
    },
    blocks(c, a, b, r, o, h, sf) {
      const rows = o.rows || 4, cols = o.cols || 2, bh = T / rows, bw = T / cols;
      c.fillStyle = b; c.fillRect(0, 0, T, T);
      for (let y = 0; y < rows; y++) for (let x = -1; x < cols; x++) {
        const off = (y % 2) * (o.offset == null ? bw / 2 : o.offset);
        c.fillStyle = mixc(a, b, r() * 0.4); c.fillRect(x * bw + off + 1, y * bh + 1, bw - 2, bh - 2);
        c.fillStyle = "rgba(255,255,255,.09)"; c.fillRect(x * bw + off + 1, y * bh + 1, bw - 2, 2);
        c.fillStyle = "rgba(0,0,0,.12)"; c.fillRect(x * bw + off + 1, y * bh + bh - 3, bw - 2, 2);
      }
      if (h) { // mortar grain and a recessed joint, a lit and a shaded edge on every block, stone grain, hairline cracks and chipped corners
        c.save();
        for (let y = 0; y < rows; y++) for (let x = -1; x < cols; x++) {
          const off = (y % 2) * (o.offset == null ? bw / 2 : o.offset), bx = x * bw + off + 1, by = y * bh + 1, w = bw - 2, hh = bh - 2;
          if (sf) { c.fillStyle = "rgba(0,0,0,.08)"; c.fillRect(bx - 1, by - 1, w + 2, 1); c.fillRect(bx - 1, by, 1, hh); c.fillStyle = "rgba(255,255,255,.04)"; c.fillRect(bx + 1, by + hh - 1, w - 2, 1); continue; } // a ceiling: one-unit joints and a faint lit edge, none of the half-unit marks
          c.fillStyle = "rgba(0,0,0,.12)"; c.fillRect(bx - 1, by - 1, w + 2, 0.5); c.fillRect(bx - 1, by, 0.5, hh); // the middle of the joint, half a unit
          c.fillStyle = "rgba(255,255,255,.08)"; c.fillRect(bx, by + 2, 0.5, hh - 4);
          c.fillStyle = "rgba(0,0,0,.1)"; c.fillRect(bx + w - 0.5, by + 2, 0.5, hh - 4);
          for (let i = 0; i < 2; i++) { c.fillStyle = h() < 0.5 ? "rgba(0,0,0,.14)" : "rgba(255,255,255,.08)"; c.fillRect(q2(bx + h() * w), by - 2 + ((h() * 3) | 0) * 0.5, 1, 0.5); }
          for (let i = 2 + ((h() * 3) | 0); i > 0; i--) { c.fillStyle = h() < 0.6 ? "rgba(0,0,0,.1)" : "rgba(255,255,255,.07)"; c.fillRect(q2(bx + 2 + h() * Math.max(0, w - 5)), q2(by + 2 + h() * Math.max(0, hh - 5)), 0.5 + ((h() * 3) | 0) * 0.5, 0.5 + ((h() * 2) | 0) * 0.5); }
          if (h() < 0.2) { // a hairline crack in three steps down the face
            let cx = q2(bx + 2 + h() * Math.max(0, w - 4)), cy = by + 1;
            c.strokeStyle = "rgba(0,0,0,.18)"; c.lineWidth = 0.5; c.beginPath(); c.moveTo(cx, cy);
            for (let i = 0; i < 3; i++) { cx += (h() - 0.5) * 3; cy += (hh - 2) / 3; c.lineTo(cx, cy); }
            c.stroke();
          }
          if (h() < 0.3) { c.globalAlpha = 0.5; c.fillStyle = b; c.fillRect(h() < 0.5 ? bx : bx + w - 1, h() < 0.5 ? by : by + hh - 1, 1, 1); c.globalAlpha = 1; } // a chipped corner shows the joint colour
        }
        c.restore();
      }
      if (o.moss) for (let i = 0; i < 50; i++) { c.fillStyle = "rgba(70,120,60," + (0.2 + r() * 0.4) + ")"; c.fillRect(r() * T, T - r() * r() * T, 3 + r() * 5, 2 + r() * 4); }
      if (o.band) { c.fillStyle = "rgba(0,0,0,.25)"; c.fillRect(0, 26, T, 2); c.fillRect(0, 36, T, 2); c.fillStyle = "rgba(255,255,255,.08)"; for (let x = 4; x < T; x += 12) c.fillRect(x, 29, 6, 6); }
    },
    hall(c, a, b, r, o, h) { // carved hall: tall dressed blocks, a carved rune band, bronze inlay lines
      GEN.blocks(c, a, b, r, { rows: 3, cols: 1 }, h);
      c.fillStyle = "rgba(0,0,0,.4)"; c.fillRect(0, 21, T, 22);
      c.fillStyle = mixc(a, "#ffffff", 0.06); c.fillRect(0, 23, T, 18);
      c.fillStyle = o.inlay || "#b8863b"; c.fillRect(0, 22, T, 1); c.fillRect(0, 41, T, 1);
      c.fillStyle = "rgba(255,220,150,.25)"; c.fillRect(0, 21, T, 1);
      c.strokeStyle = "rgba(22,15,9,.8)"; c.lineWidth = 2; c.lineCap = "square";
      for (let x = 3; x < T; x += 15) { // one angular rune per slot, picked from the seeded stream
        const k = (r() * 4) | 0; c.beginPath();
        c.moveTo(x + 5, 26); c.lineTo(x + 5, 38);
        if (k === 0) { c.moveTo(x + 5, 27); c.lineTo(x + 10, 31); c.lineTo(x + 5, 35); }
        else if (k === 1) { c.moveTo(x, 27); c.lineTo(x + 10, 37); c.moveTo(x + 10, 27); c.lineTo(x, 37); }
        else if (k === 2) { c.moveTo(x + 5, 27); c.lineTo(x + 10, 30); c.moveTo(x + 5, 31); c.lineTo(x, 34); }
        else { c.moveTo(x + 1, 27); c.lineTo(x + 9, 27); c.moveTo(x + 1, 37); c.lineTo(x + 9, 37); }
        c.stroke();
      }
      if (h) { // the band is cut in: a shadow under its top lip, a lit lower lip, bronze that catches light, and a stud every eight units
        c.save();
        c.fillStyle = "rgba(0,0,0,.15)"; c.fillRect(0, 23, T, 2);
        c.fillStyle = "rgba(255,230,170,.08)"; c.fillRect(0, 40.5, T, 0.5);
        c.fillStyle = "rgba(255,230,170,.3)"; c.fillRect(0, 22, T, 0.5); c.fillRect(0, 41, T, 0.5);
        c.fillStyle = "rgba(0,0,0,.25)"; c.fillRect(0, 22.5, T, 0.5); c.fillRect(0, 41.5, T, 0.5);
        for (let x = 4; x < T; x += 8) for (const y of [22.5, 41.5]) {
          c.fillStyle = "rgba(255,230,170,.4)"; c.fillRect(x - 0.5, y - 1, 1.5, 1.5);
          c.fillStyle = "rgba(0,0,0,.3)"; c.fillRect(x + 0.5, y, 0.5, 0.5);
        }
        c.restore();
      }
    },
    vaulted(c, a, b, r, o, h, sf) { // ribbed stone vault seen from below
      GEN.blocks(c, a, b, r, { rows: 2, cols: 2, offset: 0 }, h, sf);
      c.fillStyle = b; c.fillRect(0, 0, T, 7); c.fillRect(0, 0, 7, T);
      c.fillStyle = "rgba(255,255,255,.1)"; c.fillRect(0, 7, T, 1); c.fillRect(7, 0, 1, T);
      c.fillStyle = "rgba(0,0,0,.35)"; c.fillRect(0, 6, T, 1); c.fillRect(6, 0, 1, T);
      if (h) { // the ribs are rounded (a lit crown, a shaded underside) and built of wedge stones with a joint between each; a vault is seen at grazing angles, so every mark is a whole unit
        c.save();
        c.fillStyle = "rgba(255,255,255,.07)"; c.fillRect(0, 3, T, 1); c.fillRect(3, 0, 1, T);
        c.fillStyle = "rgba(0,0,0,.1)"; c.fillRect(0, 5, T, 1); c.fillRect(5, 0, 1, T);
        c.fillStyle = "rgba(0,0,0,.14)";
        for (let x = 3 + h() * 8; x < T; x += 10 + h() * 8) c.fillRect(q2(x), 0, 1, 6);
        for (let y = 10 + h() * 8; y < T; y += 10 + h() * 8) c.fillRect(0, q2(y), 6, 1);
        c.restore();
      }
    },
    fungal(c, a, b, r, o, h) { // damp cave rock with moss runs
      GEN.strata(c, a, b, r, { n: 7, rough: 1 }, h);
      for (let i = 0; i < 70; i++) { c.fillStyle = "rgba(60,110,70," + (0.18 + r() * 0.35) + ")"; c.fillRect(r() * T, T - r() * r() * T, 2 + r() * 6, 2 + r() * 4); }
      if (h) { // moss specks gathered low on the wall, and a few drops of damp
        c.save();
        for (let i = 0; i < 40; i++) { c.fillStyle = "rgba(60,110,70,.16)"; c.fillRect(q2(h() * (T - 3)), q2(T - 1 - h() * h() * (T - 1)), 1 + ((h() * 3) | 0), 1); }
        for (let i = 0; i < 10; i++) { c.fillStyle = "rgba(255,255,255,.1)"; c.fillRect(q2(h() * (T - 1)), q2(h() * (T - 1)), 1, 1); }
        c.restore();
      }
    },
    spores(c, a, b, r, o, h) { // low cave roof, dark and damp
      GEN.noise(c, a, b, r, { n: 130, s: 6 });
      for (let i = 0; i < 30; i++) { c.fillStyle = "rgba(50,90,60," + (0.15 + r() * 0.3) + ")"; c.fillRect(r() * T, r() * T, 2 + r() * 5, 2 + r() * 5); }
      if (h) { c.save(); HI_NOISE.grit(c, h, {}, true); for (let i = 0; i < 6; i++) { c.fillStyle = "rgba(50,90,60,.08)"; c.beginPath(); c.ellipse(3 + h() * (T - 6), 3 + h() * (T - 6), 2 + h() * 3, 1.5 + h() * 2, h() * 3, 0, 7); c.fill(); } c.restore(); } // a roof: a few faint specks and damp patches
    },
    flowstone(c, a, b, r, o, h) { // limestone curtains that taper and wander down the wall, over darker rock
      c.fillStyle = mixc(b, "#000000", 0.25); c.fillRect(0, 0, T, T);
      for (let i = 0; i < 70; i++) { c.fillStyle = mixc(b, a, r() * 0.35); const sz = 2 + r() * 5; c.fillRect(r() * T, T * 0.45 + r() * T * 0.55, sz, sz * 0.7); }
      const st: [number, number, number][] = [], drape = (x0: number, w0: number, len: number, col: string) => { // one curtain, drawn in short steps so it narrows and drifts
        let x = x0;
        for (let y = 0; y < len; y += 3) {
          const k = y / len, w = Math.max(1.5, w0 * (1 - 0.65 * k * k));
          x += (r() - 0.5) * 1.2; st.push([x + (w0 - w) / 2, y, w]);
          for (const dx of [0, -T]) { // drawn twice so the texture tiles from cell to cell
            c.fillStyle = col; c.fillRect(x + dx + (w0 - w) / 2, y, w, 3);
            c.fillStyle = "rgba(255,250,235,.1)"; c.fillRect(x + dx + (w0 - w) / 2, y, 1, 3);
            c.fillStyle = "rgba(0,0,0,.2)"; c.fillRect(x + dx + (w0 + w) / 2 - 1, y, 1, 3);
          }
        }
      };
      for (let x = 0; x < T;) { const w = 4 + ((r() * 7) | 0); drape(x, w, T * (0.4 + r() * 0.55), mixc(a, b, 0.1 + r() * 0.5)); x += w - 1 + ((r() * 3) | 0); }
      for (let i = 0; i < 4; i++) drape(r() * T, 3 + ((r() * 3) | 0), T * (0.2 + r() * 0.3), mixc(a, "#ffffff", 0.06 + r() * 0.08));
      c.fillStyle = mixc(a, b, 0.2); c.fillRect(0, 0, T, 4); c.fillStyle = "rgba(0,0,0,.25)"; c.fillRect(0, 4, T, 1); // the ledge the curtains hang from
      for (let i = 0; i < 10; i++) { c.fillStyle = "rgba(255,244,220," + (0.2 + r() * 0.25) + ")"; c.fillRect(r() * T, r() * T, 1, 1); }
      if (h) { // every curtain is fluted (a lit ridge down its middle and a groove beside it), the ledge has a lit lip, and the rock below is gritty
        c.save();
        for (const [x, y, w] of st) for (const dx of [0, -T]) {
          c.fillStyle = "rgba(255,250,235,.1)"; c.fillRect(q2(x + dx + w / 2 - 0.5), y, 1, 3);
          if (w > 5) { c.fillStyle = "rgba(0,0,0,.1)"; c.fillRect(q2(x + dx + w * 0.25 - 0.5), y, 1, 3); }
        }
        c.fillStyle = "rgba(255,250,235,.08)"; c.fillRect(0, 3, T, 1);
        hiGrit(c, h, 0, T * 0.45, T, T * 0.55, 26, 0.1, 0.06);
        c.restore();
      }
    },
    stalactites(c, a, b, r, o, h) { // cave roof from below: rough rock with the rounded bases of stalactites
      GEN.noise(c, a, b, r, { n: 120, s: 6 });
      const sc = [];
      for (let i = 0; i < 9; i++) {
        const rr = 1.5 + r() * r() * 5, x = rr + 2 + r() * (T - 2 * rr - 4), y = rr + 2 + r() * (T - 2 * rr - 4); sc.push([x, y, rr]);
        c.fillStyle = "rgba(0,0,0,.35)"; c.beginPath(); c.arc(x + 1, y + 1, rr + 1, 0, 7); c.fill();
        c.fillStyle = mixc(a, b, 0.25); c.beginPath(); c.arc(x, y, rr, 0, 7); c.fill();
        c.fillStyle = mixc(a, "#ffffff", 0.1); c.beginPath(); c.arc(x - rr * 0.25, y - rr * 0.25, rr * 0.4, 0, 7); c.fill();
      }
      if (h) { // a roof: each stalactite base is a faint dome with a growth ring, and a few specks of grit
        c.save(); HI_NOISE.grit(c, h, {}, true);
        for (const [x, y, rr] of sc) { hiDome(c, x, y, rr, rr, 0, 0.08, 0.1); if (rr > 3) { c.strokeStyle = "rgba(0,0,0,.06)"; c.lineWidth = 1; c.beginPath(); c.arc(x, y, rr * 0.55, 0, 7); c.stroke(); } }
        c.restore();
      }
    },
    planks(c, a, b, r, o, h, sf) {
      const n = o.n || 4, pw = T / n;
      for (let i = 0; i < n; i++) { c.fillStyle = mixc(a, b, r() * 0.45); if (o.h) c.fillRect(0, i * pw, T, pw); else c.fillRect(i * pw, 0, pw, T); c.fillStyle = "rgba(0,0,0,.35)"; if (o.h) c.fillRect(0, i * pw, T, 1); else c.fillRect(i * pw, 0, 1, T); }
      c.fillStyle = "rgba(0,0,0,.3)"; for (let i = 0; i < n; i++) { const j = (r() * T) | 0; if (o.h) c.fillRect(j, i * pw, 1, pw); else c.fillRect(i * pw, j, pw, 1); }
      if (o.beams) { c.fillStyle = b; c.fillRect(0, 0, T, 7); c.fillRect(0, 30, T, 7); }
      if (h) {
        c.save();
        if (o.soil) { // ploughed rows: a lit crest and a shaded furrow along each row, and clods
          for (let i = 0; i < n; i++) {
            const p0 = i * pw;
            c.fillStyle = "rgba(255,255,255,.07)"; c.fillRect(0, p0 + 1.5, T, 0.5);
            c.fillStyle = "rgba(0,0,0,.1)"; c.fillRect(0, p0 + pw - 1, T, 0.5);
            hiLines(c, h, 0, p0 + 2, T, pw - 4, 2, "rgba(0,0,0,.08)");
            for (let k = 0; k < 7; k++) { c.fillStyle = h() < 0.6 ? "rgba(0,0,0,.1)" : "rgba(255,255,255,.08)"; c.fillRect(q2(h() * (T - 1.5)), q2(p0 + 2 + h() * (pw - 5)), 1 + ((h() * 2) | 0) * 0.5, 0.5 + ((h() * 2) | 0) * 0.5); }
          }
        } else {
          const vert = !o.h;
          for (let i = 0; i < n; i++) {
            const p0 = i * pw, bx = vert ? p0 : 0, by = vert ? 0 : p0, bw = vert ? pw : T, bh = vert ? T : pw;
            // a lit and a shaded edge at the seam, then wood grain along the board and, now and then, a knot
            c.fillStyle = sf ? "rgba(0,0,0,.06)" : "rgba(0,0,0,.1)"; if (vert) c.fillRect(p0 + 1, 0, 1, T); else c.fillRect(0, p0 + 1, T, 1);
            c.fillStyle = sf ? "rgba(255,255,255,.04)" : "rgba(255,255,255,.07)"; if (vert) c.fillRect(p0 + 2, 0, 1, T); else c.fillRect(0, p0 + 2, T, 1);
            hiLines(c, h, bx, by + (vert ? 0 : 2), bw - (vert ? 2 : 0), bh - (vert ? 0 : 3), sf ? 0 : 4 + ((h() * 3) | 0), "rgba(0,0,0,.12)", vert);
            hiLines(c, h, bx, by + (vert ? 0 : 2), bw - (vert ? 2 : 0), bh - (vert ? 0 : 3), sf ? 0 : 2, "rgba(255,255,255,.07)", vert);
            if (!sf && h() < 0.4) { // a ceiling has no knots or nail heads: they would blink at grazing angles
              const kx = vert ? p0 + 3 + h() * (pw - 6) : 8 + h() * (T - 16), ky = vert ? 8 + h() * (T - 16) : p0 + 3 + h() * (pw - 6);
              c.fillStyle = "rgba(0,0,0,.2)"; c.beginPath(); c.ellipse(kx, ky, vert ? 0.9 : 1.5, vert ? 1.5 : 0.9, 0, 0, 7); c.fill();
              c.strokeStyle = "rgba(0,0,0,.1)"; c.lineWidth = 0.5; c.beginPath(); c.ellipse(kx, ky, vert ? 1.7 : 2.8, vert ? 2.8 : 1.7, 0, 0, 7); c.stroke();
            }
            if (!sf) for (const e of [2.5, T - 2.5]) hiRivet(c, vert ? p0 + pw / 2 : e, vert ? e : p0 + pw / 2); // a nail head at each end of the board
          }
          if (o.beams) for (const y0 of [0, 30]) { // the beams are rounded: a lit crown and a shaded underside, in broad two-unit bands
            c.fillStyle = "rgba(255,255,255,.06)"; c.fillRect(0, y0 + 1, T, 2); c.fillStyle = "rgba(0,0,0,.1)"; c.fillRect(0, y0 + 5, T, 2);
          }
        }
        c.restore();
      }
    },
    timber(c, a, b, r, o, h) {
      c.fillStyle = a; c.fillRect(0, 0, T, T); c.fillStyle = b;
      c.fillRect(0, 0, T, 5); c.fillRect(0, T - 6, T, 6); c.fillRect(0, 0, 5, T); c.fillRect(T - 5, 0, 5, T); c.fillRect(29, 0, 6, T);
      c.strokeStyle = b; c.lineWidth = 5; c.beginPath(); c.moveTo(5, T - 6); c.lineTo(29, 6); c.moveTo(T - 5, T - 6); c.lineTo(35, 6); c.stroke();
      if (h) { // grain along every beam, a peg at each joint, and specks and one hairline crack in the plaster
        c.save();
        for (const col of ["rgba(0,0,0,.16)", "rgba(255,255,255,.07)"]) {
          const n = col.charAt(5) === "0" ? 3 : 1;
          hiLines(c, h, 0, 0, T, 5, n, col); hiLines(c, h, 0, T - 6, T, 6, n + 1, col);
          hiLines(c, h, 0, 0, 5, T, n, col, true); hiLines(c, h, T - 5, 0, 5, T, n, col, true); hiLines(c, h, 29, 0, 6, T, n, col, true);
        }
        for (const [x, y] of [[2.5, 2.5], [T - 2.5, 2.5], [2.5, T - 3], [T - 2.5, T - 3], [32, 2.5], [32, T - 3], [6.9, 53.8], [27.1, 10.2], [57.1, 53.8], [36.9, 10.2]]) hiRivet(c, x, y);
        for (let i = 0; i < 16; i++) { c.fillStyle = h() < 0.6 ? "rgba(0,0,0,.07)" : "rgba(255,255,255,.06)"; c.fillRect(q2(5 + h() * 22), q2(5 + h() * 52), 0.5 + ((h() * 2) | 0) * 0.5, 0.5); }
        let cx = q2(8 + h() * 14), cy = 8; c.strokeStyle = "rgba(0,0,0,.14)"; c.lineWidth = 0.5; c.beginPath(); c.moveTo(cx, cy);
        for (let i = 0; i < 3; i++) { cx += (h() - 0.5) * 4; cy += 12; c.lineTo(cx, cy); }
        c.stroke();
        c.restore();
      }
    },
    noise(c, a, b, r, o, h, sf) {
      c.fillStyle = a; c.fillRect(0, 0, T, T);
      for (let i = 0; i < (o.n || 80); i++) { c.fillStyle = mixc(a, b, r()); c.globalAlpha = 0.55; const s = 1 + r() * (o.s || 5); c.fillRect(r() * T, r() * T, s, s); }
      c.globalAlpha = 1;
      if (h) { c.save(); HI_NOISE[(o.d || "grit") as NoiseName](c, h, o, sf); c.restore(); } // fine grit, or the kind of ground o.d names
    },
    cobble(c, a, b, r, o, h) {
      c.fillStyle = b; c.fillRect(0, 0, T, T);
      const st = [];
      for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
        c.fillStyle = mixc(a, b, r() * 0.45); c.beginPath();
        const cx = x * 13 + 6 + r() * 3, cy = y * 13 + 6 + r() * 3, rx = 5 + r() * 1.5, ry = 4.6 + r() * 1.5, rot = r() * 3;
        c.ellipse(cx, cy, rx, ry, rot, 0, 7); c.fill(); st.push([cx, cy, rx, ry, rot]);
      }
      if (h) { // each stone is a dome with a shadowed joint around it, and grains on top; gravel has smaller shading and more grains
        c.save();
        const gv = o.d === "gravel";
        for (const [cx, cy, rx, ry, rot] of st) {
          if (!gv) { c.strokeStyle = "rgba(0,0,0,.12)"; c.lineWidth = 1; c.beginPath(); c.ellipse(cx, cy, rx + 0.5, ry + 0.5, rot, 0, 7); c.stroke(); }
          hiDome(c, cx, cy, rx, ry, rot, gv ? 0.08 : 0.14, gv ? 0.12 : 0.2);
        }
        hiGrit(c, h, 0, 0, T, T, gv ? 90 : 36, 0.1, 0.07);
        c.restore();
      }
    },
    trunks(c, a, b, r, o, h) { // a wall of forest: dark leaves with trunks in front
      c.fillStyle = mixc(a, "#000000", 0.35); c.fillRect(0, 0, T, T);
      for (let i = 0; i < 90; i++) { c.fillStyle = mixc(a, r() < 0.5 ? "#000000" : "#9fd08c", r() * 0.4); c.globalAlpha = 0.7; const s = 3 + r() * 7; c.fillRect(r() * T, r() * T * 0.8, s, s); }
      c.globalAlpha = 1;
      const tk: [number, number][] = [];
      for (let x = 2; x < T; x += 12 + ((r() * 8) | 0)) { const w = 4 + ((r() * 5) | 0); c.fillStyle = b; c.fillRect(x, 0, w, T); c.fillStyle = "rgba(255,255,255,.1)"; c.fillRect(x, 0, 1, T); c.fillStyle = "rgba(0,0,0,.25)"; c.fillRect(x + w - 1, 0, 1, T); tk.push([x, w]); }
      c.fillStyle = mixc(a, "#000000", 0.5); c.fillRect(0, T - 6, T, 6);
      if (h) { // leaf dapples between the trunks, bark grooves and now and then a knot on each trunk, and litter on the ground
        c.save();
        const onTrunk = (x: number) => tk.some(([tx, tw]) => x > tx - 2 && x < tx + tw + 1);
        for (let i = 0; i < 44; i++) { const x = q2(h() * (T - 3)), y = q2(h() * T * 0.78); c.fillStyle = h() < 0.5 ? "rgba(0,0,0,.1)" : "rgba(159,208,140,.09)"; if (!onTrunk(x)) c.fillRect(x, y, 2, 2); }
        for (const [x, w] of tk) {
          for (let i = 1 + ((w / 3) | 0); i > 0; i--) { const len = 8 + h() * 16; c.fillStyle = "rgba(0,0,0,.14)"; c.fillRect(q2(x + 1 + h() * (w - 3)), q2(h() * (T - 6 - len)), 1, len); }
          if (h() < 0.5) { c.fillStyle = "rgba(0,0,0,.14)"; c.beginPath(); c.ellipse(x + w / 2, 6 + h() * (T - 20), 1, 1.6, 0, 0, 7); c.fill(); }
        }
        hiGrit(c, h, 0, T - 6, T, 6, 18, 0.14, 0.1);
        c.restore();
      }
    },
    strata(c, a, b, r, o, h) { // layered rock
      const n = o.n || 7, lay = [], crk = []; let y = 0;
      for (let i = 0; i < n + 2 && y < T; i++) { const lh = T / n * (0.6 + r() * 0.8); c.fillStyle = mixc(a, b, r()); c.fillRect(0, y, T, lh + 1); c.fillStyle = "rgba(0,0,0,.2)"; c.fillRect(0, y, T, 1); lay.push([y, lh]); y += lh; }
      for (let i = 0; i < (o.rough ? 60 : 24); i++) { c.fillStyle = r() < 0.5 ? "rgba(0,0,0,.18)" : "rgba(255,255,255,.08)"; const s = 2 + r() * 6; c.fillRect(r() * T, r() * T, s, s * 0.6); }
      c.strokeStyle = "rgba(0,0,0,.3)"; c.lineWidth = 1; for (let i = 0; i < 4; i++) { let x = r() * T, yy = 0; const pl = [[x, yy]]; c.beginPath(); c.moveTo(x, yy); while (yy < T) { x += (r() - 0.5) * 10; yy += 6 + r() * 10; c.lineTo(x, yy); pl.push([x, yy]); } c.stroke(); crk.push(pl); }
      if (h) { // a lit lip under each bedding line, faint bedding inside the layers, a lit side on every crack, and pits and grit in the face
        c.save();
        for (const [ly, lh] of lay) {
          c.fillStyle = "rgba(255,255,255,.07)"; c.fillRect(0, ly + 1, T, 1);
          for (let i = 0; i < 2; i++) { const l = 8 + h() * 14; c.fillStyle = h() < 0.6 ? "rgba(0,0,0,.08)" : "rgba(255,255,255,.07)"; c.fillRect(q2(h() * (T - l)), q2(ly + 2 + h() * Math.max(0, lh - 3)), l, 1); }
        }
        c.strokeStyle = "rgba(255,255,255,.08)"; c.lineWidth = 1;
        for (const pl of crk) { c.beginPath(); pl.forEach(([px, py], j) => (j ? c.lineTo(px + 1, py) : c.moveTo(px + 1, py))); c.stroke(); }
        for (let i = o.rough ? 16 : 8; i > 0; i--) { const px = 3 + h() * (T - 6), py = 3 + h() * (T - 6); c.fillStyle = "rgba(0,0,0,.12)"; c.beginPath(); c.ellipse(px, py, 1.5, 1, 0, 0, 7); c.fill(); c.fillStyle = "rgba(255,255,255,.08)"; c.fillRect(q2(px - 1), q2(py + 1), 2, 1); }
        hiGrit(c, h, 0, 0, T, T, o.rough ? 60 : 36, 0.1, 0.07);
        c.restore();
      }
    },
    water(c, a, b, r, o, h) {
      c.fillStyle = a; c.fillRect(0, 0, T, T); c.strokeStyle = b; c.lineWidth = 1.5; c.globalAlpha = 0.6;
      const wv = [];
      for (let i = 0; i < 9; i++) { const x = r() * T, y = r() * T; wv.push([x, y]); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 6, y - 4, x + 12, y); c.quadraticCurveTo(x + 18, y + 4, x + 24, y); c.stroke(); }
      c.globalAlpha = 1;
      if (h) { // water: a lit crest and a shaded underside on every ripple (the ripple frames carry them along); ice: cracks and frost; swamp: murk and duckweed
        c.save();
        if (o.d === "ice") {
          for (let i = 0; i < 4; i++) {
            let x = h() * T, y = 0; const pl = [[x, y]]; while (y < T) { x += (h() - 0.5) * 8; y += 5 + h() * 8; pl.push([x, y]); }
            for (const [col, dx] of [["rgba(0,0,0,.1)", 1], ["rgba(255,255,255,.14)", 0]] as [string, number][]) { c.strokeStyle = col; c.lineWidth = 1; c.beginPath(); pl.forEach(([px, py], j) => (j ? c.lineTo(px + dx, py) : c.moveTo(px + dx, py))); c.stroke(); }
          }
          hiGrit(c, h, 0, 0, T, T, 30, 0.06, 0.1); hiBlots(c, h, 8, 0.05, 4);
        } else {
          for (const [x, y] of wv) for (const [dy, col] of [[-1.5, "rgba(255,255,255,.1)"], [2, "rgba(0,0,0,.1)"]] as [number, string][]) {
            c.strokeStyle = col; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y + dy); c.quadraticCurveTo(x + 6, y - 4 + dy, x + 12, y + dy); c.quadraticCurveTo(x + 18, y + 4 + dy, x + 24, y + dy); c.stroke();
          }
          hiBlots(c, h, 6, 0.05, 4);
          if (o.d === "swamp") {
            for (let i = 0; i < 10; i++) { c.fillStyle = "rgba(0,0,0,.12)"; c.beginPath(); c.ellipse(3 + h() * (T - 6), 3 + h() * (T - 6), 2 + h() * 2, 1.5 + h(), h() * 3, 0, 7); c.fill(); }
            for (let i = 0; i < 12; i++) { const x = h() * (T - 4), y = h() * (T - 4); c.fillStyle = "rgba(159,208,140,.12)"; for (let k = 0; k < 3; k++) c.fillRect(q2(x + h() * 3), q2(y + h() * 3), 1, 1); }
          } else if (o.bed) for (let i = 0; i < 8; i++) hiDome(c, 3 + h() * (T - 6), 3 + h() * (T - 6), 1.8, 1.4, h() * 3, 0.06, 0.1);
          else hiGrit(c, h, 0, 0, T, T, 14, 0.05, 0.08);
        }
        c.restore();
      }
    },
  };
  const GEN_OF: Record<string, [GenName, GenOpts]> = { // setting.textures3d gen names -> generator and options
    giant_block: ["blocks", { rows: 2, cols: 1, offset: 32 }],
    wallpaper: ["paper", {}],
    stone_block: ["blocks", { rows: 4, cols: 2 }], brick: ["blocks", { rows: 8, cols: 4 }], carved_stone: ["blocks", { rows: 2, cols: 1, band: 1 }], overgrown_stone: ["blocks", { rows: 4, cols: 2, moss: 1 }],
    timber_frame: ["timber", {}], planks_v: ["planks", {}], planks_h: ["planks", { h: 1 }], beams: ["planks", { h: 1, beams: 1 }], flagstone: ["blocks", { rows: 2, cols: 2, offset: 0 }],
    rough: ["noise", { n: 110, s: 6 }], packed_dirt: ["noise", { n: 90, s: 4 }], forest_floor: ["noise", { n: 150, s: 3 }], canopy: ["noise", { n: 170, s: 7 }], cobble: ["cobble", {}], sky: ["noise", {}],
    thicket: ["trunks", {}], cliff: ["strata", {}], sandstone: ["strata", { n: 5 }], ice_wall: ["blocks", { rows: 3, cols: 2 }], cave_rock: ["strata", { n: 9, rough: 1 }], fungal: ["fungal", {}], spores: ["spores", {}], flowstone: ["flowstone", {}], stalactites: ["stalactites", {}], dwarven_hall: ["hall", {}], vaulted: ["vaulted", {}], marble_wall: ["blocks", { rows: 2, cols: 1, band: 1 }],
  };
  const FLOOR_OF: Record<string, [GenName, GenOpts]> = { stone: ["blocks", { rows: 2, cols: 2, offset: 0 }], cobblestone: ["cobble", {}], dirt: ["noise", { n: 90, s: 4, peb: 4 }], grass: ["noise", { n: 170, s: 3, d: "blades" }], wood_planks: ["planks", { h: 1 }], water: ["water", {}], mud: ["noise", { n: 60, s: 8, d: "mud" }], rubble: ["noise", { n: 45, s: 10, peb: 12, pr: 2.5 }],
    sand: ["noise", { n: 120, s: 3, d: "sand" }], snow: ["noise", { n: 60, s: 5, d: "snow" }], ice: ["water", { d: "ice" }], marble: ["blocks", { rows: 1, cols: 1, offset: 0 }], tile: ["blocks", { rows: 4, cols: 4, offset: 0 }], carpet: ["noise", { n: 200, s: 2, gn: 110 }],
    brick: ["blocks", { rows: 8, cols: 4 }], gravel: ["cobble", { d: "gravel" }], moss: ["noise", { n: 170, s: 3, d: "clumps" }], swamp: ["water", { d: "swamp" }], shallows: ["water", { bed: 1 }], basalt: ["blocks", { rows: 2, cols: 2, offset: 0 }], ash: ["noise", { n: 100, s: 4, gn: 90 }],
    farmland: ["planks", { h: 1, n: 5, soil: 1 }], cave: ["noise", { n: 110, s: 6, peb: 6 }], leaves: ["noise", { n: 190, s: 4, d: "leaves" }], straw: ["noise", { n: 200, s: 3, d: "straw" }] };
  const GLOW: Record<string, (c: Ctx, r: Rand) => void> = { // glow layers drawn over some wall and ceiling textures
    fungal(c, r) { // clusters of shelf fungus: a bright cap edge over a softer body
      for (let k = 0; k < 4; k++) {
        const x0 = 6 + r() * 50, y0 = 12 + r() * 44, hue = r() < 0.7 ? ["#7ff2cf", "#3fae95"] : ["#c3a2ff", "#7c5fc4"];
        for (let i = 0; i < 2 + ((r() * 3) | 0); i++) {
          const x = x0 + (r() - 0.5) * 12, y = y0 + i * 4 + r() * 2, w = 3 + r() * 4;
          c.fillStyle = hue[1]; c.fillRect(x - w, y, w * 2, 2);
          c.fillStyle = hue[0]; c.fillRect(x - w + 1, y - 1, w * 2 - 2, 1);
        }
      }
      for (let i = 0; i < 10; i++) { c.fillStyle = r() < 0.75 ? "#8ff7d8" : "#d2b8ff"; c.fillRect(r() * T, r() * T, 1, 1); }
    },
    spores(c, r) { // glowing spore specks and a few hanging threads
      for (let i = 0; i < 22; i++) { c.fillStyle = r() < 0.75 ? "#8ff7d8" : "#c9adff"; const s = r() < 0.2 ? 2 : 1; c.fillRect(r() * T, r() * T, s, s); }
    },
  };
  const glowOf = (spec: string, seed: number): GlowFn | null => { if (!GLOW[spec]) return null; const r = prng(seed + 101); return (c) => GLOW[spec](c, r); };
  function genTex(spec: string, colors: string[], seed: number, soft?: boolean): TexFn { // soft: a ceiling, which takes the High-only detail in a broad, faint form (#45 part 2)
    const [kind, o] = GEN_OF[spec] || ["noise", {}], r = prng(seed);
    return (c, h) => GEN[kind](c, colors[0], colors[1], r, o, h, soft);
  }
  /** RIPPLE_N frames of a water texture: frame 0 is the texture itself, the others shift its rows and columns by a wave that moves from frame to frame. The shifts wrap,
      so the tile still joins its neighbours, and they are whole texels, so no per-pixel trigonometry happens while drawing. */
  function rippleFrames(base: Tex, S: number) {
    const frames = [base], A = 1.1 * S / T, TAU = Math.PI * 2;
    for (let k = 1; k < RIPPLE_N; k++) {
      const ph = TAU * k / RIPPLE_N, out = new Uint32Array(S * S), shx = new Int32Array(S), shy = new Int32Array(S);
      for (let i = 0; i < S; i++) { // each shift is the wave at this phase minus the wave at phase 0, so frame 0 has none and the loop closes
        shx[i] = Math.round(A * (Math.sin(TAU * 2 * i / S + ph) - Math.sin(TAU * 2 * i / S)));
        shy[i] = Math.round(A * (Math.sin(TAU * 3 * i / S - ph) - Math.sin(TAU * 3 * i / S)));
      }
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) out[y * S + x] = base[((y + shy[x] + S) % S) * S + ((x + shx[y] + S) % S)];
      frames.push(out);
    }
    return frames;
  }
  /** All textures for one setting at one pixel size: index 0 wall, 1 ceiling, 2.. doors and windows, then one floor per terrain.
      Every call builds fresh drawing closures, because several textures share one seeded stream (wall, window, secret door). */
  function textureSet(setting: Setting, size: number): TexSet {
    const key = setting.settingId + "@" + size;
    let s = texSets.get(key);
    if (s) return s;
    const t3 = setting.textures3d, wallDraw = genTex(t3.wall.gen, t3.wall.colors, 11), doorC = setting.wallPalette.door, doorD = mixc(doorC, "#000000", 0.45);
    const woodDoor = (c: Ctx, h?: Rand | null) => {
      GEN.planks(c, mixc(doorC, "#ffffff", 0.12), doorD, prng(3), { n: 4 }, h); c.fillStyle = "#2b2d33"; c.fillRect(0, 8, T, 4); c.fillRect(0, 50, T, 4); c.fillRect(0, 0, 2, T); c.fillRect(T - 2, 0, 2, T); c.fillStyle = "#c9a23a"; c.fillRect(50, 30, 5, 6);
      if (h) { // High: the iron straps are bevelled and riveted, the lock plate has a keyhole, and the foot of the door is scuffed
        c.save();
        hiBevel(c, 0, 8, T, 4, 0.16, 0.28); hiBevel(c, 0, 50, T, 4, 0.16, 0.28);
        for (let x = 4; x < T; x += 8) { hiRivet(c, x, 10); hiRivet(c, x, 52); }
        hiBevel(c, 50, 30, 5, 6, 0.3, 0.3); c.fillStyle = "rgba(0,0,0,.4)"; c.fillRect(51.5, 31.5, 2, 3);
        for (let i = 0; i < 9; i++) { c.fillStyle = "rgba(0,0,0,.1)"; c.fillRect(q2(2 + h() * 58), q2(56 + h() * 7), 1 + ((h() * 3) | 0) * 0.5, 0.5); }
        c.restore();
      }
    };
    const list: Tex[] = [], add = (draw: TexFn, amt: number, seed: number, glow?: GlowFn | null) => list.push(texFrom(draw, amt, seed, glow, size, true)) - 1;
    s = { list, edge: [] as number[], floor: {}, sky: t3.ceiling.gen === "sky" ? t3.ceiling.colors : null } as TexSet; // ceil and ripple are set below, before anything reads them
    const wallGlow = glowOf(t3.wall.gen, 11);
    s.edge[E_WALL] = add(wallDraw, 14, 1, wallGlow);
    s.ceil = add(t3.ceiling.gen === "sky" ? genTex("beams", [mixc(t3.wall.colors[1], "#ffffff", 0.15), t3.wall.colors[1]], 17, true) : genTex(t3.ceiling.gen, t3.ceiling.colors, 17, true), 12, 2, t3.ceiling.gen === "sky" ? null : glowOf(t3.ceiling.gen, 17));
    s.edge[E_WINDOW] = add((c, h) => {
      wallDraw(c, h); c.fillStyle = "#3a2c1c"; c.fillRect(13, 14, 38, 34); c.clearRect(16, 17, 32, 28); c.fillRect(31, 17, 2, 28); c.fillRect(16, 30, 32, 2);
      if (h) { // High: grain in the frame, a lit outer edge, a shaded inner edge, and a sill (all on the frame, never in the opening)
        c.save();
        const dk = "rgba(0,0,0,.18)";
        hiLines(c, h, 13, 14, 38, 3, 2, dk); hiLines(c, h, 13, 45, 38, 3, 2, dk); hiLines(c, h, 13, 17, 3, 28, 2, dk, true); hiLines(c, h, 48, 17, 3, 28, 2, dk, true); hiLines(c, h, 31, 17, 2, 28, 1, dk, true); hiLines(c, h, 16, 30, 32, 2, 1, dk);
        hiBevel(c, 13, 14, 38, 34, 0.14, 0.2); hiBevel(c, 31, 17, 2, 28, 0.12, 0.2); hiBevel(c, 16, 30, 32, 2, 0.12, 0.2);
        c.fillStyle = "rgba(0,0,0,.2)"; c.fillRect(16, 16.5, 32, 0.5); c.fillStyle = "rgba(255,255,255,.14)"; c.fillRect(16, 45, 32, 0.5);
        c.fillStyle = "rgba(255,255,255,.14)"; c.fillRect(11, 48, 42, 0.5); c.fillStyle = "rgba(0,0,0,.12)"; c.fillRect(11, 48.5, 42, 0.5);
        c.restore();
      }
    }, 10, 3);
    s.edge[E_WOOD] = add(woodDoor, 10, 4);
    s.edge[E_IRON] = add((c, h) => {
      c.fillStyle = "#6f7680"; c.fillRect(0, 0, T, T); c.fillStyle = "#4c525b"; c.fillRect(0, 0, T, 3); c.fillRect(0, 30, T, 3); c.fillRect(0, T - 3, T, 3); c.fillStyle = "#2f3339"; for (let y = 8; y < T; y += 16) for (let x = 6; x < T; x += 13) c.fillRect(x, y, 3, 3); c.fillStyle = "#c9a23a"; c.fillRect(50, 34, 5, 7);
      if (h) { // High: brushed streaks in the plate, bevelled straps, domed rivets, a worn foot
        c.save();
        hiLines(c, h, 0, 3, T, 27, 10, "rgba(255,255,255,.05)"); hiLines(c, h, 0, 33, T, 28, 10, "rgba(0,0,0,.06)");
        hiBevel(c, 0, 0, T, 3, 0.2, 0.25); hiBevel(c, 0, 30, T, 3, 0.2, 0.25); hiBevel(c, 0, T - 3, T, 3, 0.2, 0.25);
        for (let y = 8; y < T; y += 16) for (let x = 6; x < T; x += 13) { hiBevel(c, x, y, 3, 3, 0.22, 0); c.fillStyle = "rgba(255,255,255,.2)"; c.fillRect(x + 1, y + 1, 1, 1); }
        hiBevel(c, 50, 34, 5, 7, 0.3, 0.3);
        for (let i = 0; i < 8; i++) { c.fillStyle = "rgba(0,0,0,.1)"; c.fillRect(q2(2 + h() * 58), q2(55 + h() * 6), 1 + ((h() * 3) | 0) * 0.5, 0.5); }
        c.restore();
      }
    }, 12, 5);
    s.edge[E_DOUBLE] = add((c, h) => {
      woodDoor(c, h); c.fillStyle = "#17181c"; c.fillRect(31, 0, 2, T); c.fillStyle = "#c9a23a"; c.fillRect(24, 30, 4, 6); c.fillRect(36, 30, 4, 6);
      if (h) { c.save(); c.fillStyle = "rgba(255,255,255,.1)"; c.fillRect(30.5, 0, 0.5, T); c.fillRect(33, 0, 0.5, T); hiBevel(c, 24, 30, 4, 6, 0.3, 0.3); hiBevel(c, 36, 30, 4, 6, 0.3, 0.3); c.restore(); } // the seam is a shadowed gap between two leaves, and each leaf has a brass pull
    }, 10, 6);
    s.edge[E_PORT] = add((c, h) => {
      c.fillStyle = "#3d4148"; for (let x = 4; x < T; x += 12) c.fillRect(x, 0, 4, T); for (let y = 6; y < T; y += 18) c.fillRect(0, y, T, 3); c.fillStyle = "#6d737c"; for (let x = 4; x < T; x += 12) c.fillRect(x, 0, 1, T);
      if (h) { // High: each bar is rounded (a shaded far edge), the cross bars are bevelled, the crossings are riveted, and the iron is pitted; the gaps stay clear
        c.save();
        for (let x = 4; x < T; x += 12) { c.fillStyle = "rgba(0,0,0,.3)"; c.fillRect(x + 3.5, 0, 0.5, T); c.fillStyle = "rgba(255,255,255,.1)"; c.fillRect(x + 1, 0, 1, T); }
        for (let y = 6; y < T; y += 18) { hiBevel(c, 0, y, T, 3, 0.14, 0.28); for (let x = 4; x < T; x += 12) hiRivet(c, x + 2, y + 1.5); }
        for (let i = 0; i < 14; i++) { c.fillStyle = "rgba(0,0,0,.12)"; c.fillRect(q2(4 + ((h() * 5) | 0) * 12 + 0.5 + h() * 2.5), q2(h() * (T - 1)), 0.5, 0.5 + ((h() * 3) | 0) * 0.5); }
        c.restore();
      }
    }, 8, 7);
    s.edge[E_SECRET] = add((c, h) => {
      wallDraw(c, h); c.strokeStyle = "rgba(0,0,0,.28)"; c.lineWidth = 1; c.strokeRect(12.5, 6.5, 40, 57);
      if (h) { c.save(); c.strokeStyle = "rgba(255,255,255,.07)"; c.lineWidth = 0.5; c.strokeRect(13.25, 7.25, 38.5, 55.5); c.restore(); } // the leaf sits a hair proud of the wall
    }, 14, 1, wallGlow);
    s.edge[E_LOCKED] = add((c, h) => {
      woodDoor(c, h); c.fillStyle = "#2b2d33"; c.fillRect(22, 24, 20, 18); c.fillStyle = "#c9a23a"; c.fillRect(27, 28, 10, 10); c.fillStyle = "#17181c"; c.fillRect(31, 31, 2, 5);
      if (h) { c.save(); hiBevel(c, 22, 24, 20, 18, 0.16, 0.28); hiBevel(c, 27, 28, 10, 10, 0.3, 0.3); for (const [x, y] of [[24.5, 26.5], [39.5, 26.5], [24.5, 39.5], [39.5, 39.5]]) hiRivet(c, x, y); c.restore(); } // a bevelled plate, a bevelled brass lock, a rivet at each plate corner
    }, 10, 8);
    for (const t of TERRAINS) {
      const [kind, o] = FLOOR_OF[t.terrainId] || ["noise", {}], r = prng(t.terrainId.length * 7 + 3);
      const a = t.color, b = kind === "water" ? mixc(a, "#ffffff", 0.55) : mixc(a, "#000000", 0.4);
      s.floor[t.terrainId] = add((c, h) => GEN[kind](c, a, b, r, o, h), 12, 20 + list.length);
    }
    s.ripple = new Map(); // texture index -> its RIPPLE_N frames, built here once (frame 0 is the very texture the floor uses)
    for (const id of RIPPLE_IDS) if (s.floor[id] != null) s.ripple.set(s.floor[id], rippleFrames(list[s.floor[id]], size));
    // Added after every texture above on purpose: the floors take their noise seed from list.length, and the wall closure shares one stream.
    // The new ones draw from their own seeds, so no existing texture changes.
    const wall2 = genTex(t3.wall.gen, t3.wall.colors, 13);
    const cut = (c: Ctx, path: (c: Ctx) => void) => { c.save(); c.globalCompositeOperation = "destination-out"; c.fillStyle = "#000"; path(c); c.fill(); c.restore(); };
    s.edge[E_BARRED] = add((c, h) => { // a grille of iron bars: the gaps between them are see-through
      c.fillStyle = "#4a4f58"; c.fillRect(0, 0, 3, T); c.fillRect(T - 3, 0, 3, T); for (let x = 7; x < T - 4; x += 8) c.fillRect(x, 0, 3, T);
      c.fillRect(0, 4, T, 5); c.fillRect(0, 30, T, 4); c.fillRect(0, T - 8, T, 5);
      c.fillStyle = "#858c97"; for (let x = 7; x < T - 4; x += 8) c.fillRect(x, 0, 1, T); c.fillRect(0, 4, T, 1); c.fillRect(0, 30, T, 1); c.fillRect(0, T - 8, T, 1);
      c.fillStyle = "#c9a23a"; c.fillRect(50, 36, 5, 6);
      if (h) { // High: each bar is rounded (a shaded far edge, between the straps), the straps are bevelled and riveted where a bar crosses; the gaps stay clear
        c.save();
        const bars = [0, T - 3]; for (let x = 7; x < T - 4; x += 8) bars.push(x);
        c.fillStyle = "rgba(0,0,0,.28)"; for (const x of bars) for (const [y0, y1] of [[0, 4], [9, 30], [34, T - 8], [T - 3, T]]) c.fillRect(x + 2.5, y0, 0.5, y1 - y0);
        hiBevel(c, 0, 4, T, 5, 0.2, 0.28); hiBevel(c, 0, 30, T, 4, 0.2, 0.28); hiBevel(c, 0, T - 8, T, 5, 0.2, 0.28);
        for (const x of bars) for (const y of [6.5, 32, T - 5.5]) hiRivet(c, x + 1.5, y);
        c.fillStyle = "rgba(0,0,0,.12)"; for (let i = 0; i < 10; i++) c.fillRect(q2(bars[(h() * bars.length) | 0] + 0.5 + h() * 1.5), q2(9 + h() * 21), 0.5, 0.5 + ((h() * 3) | 0) * 0.5);
        c.restore();
      }
    }, 8, 41);
    s.edge[E_CURTAIN] = add((c, h) => { // cloth in deep folds, hung from a brass rod
      c.fillStyle = "#8a2f3d"; c.fillRect(0, 0, T, T);
      for (let x = 0; x < T; x++) { c.fillStyle = "rgba(0,0,0," + (0.3 + 0.3 * Math.sin(x * 0.7)).toFixed(3) + ")"; c.fillRect(x, 0, 1, T); }
      c.fillStyle = "rgba(255,255,255,.1)"; for (let x = 3; x < T; x += 9) c.fillRect(x, 8, 1, T - 14);
      c.fillStyle = "#5a1b27"; c.fillRect(0, T - 6, T, 6); c.fillStyle = "#c9a23a"; c.fillRect(0, 0, T, 7); c.fillStyle = "#f0d27a"; c.fillRect(0, 1, T, 1); c.fillStyle = "#7f6118"; c.fillRect(0, 6, T, 1);
      if (h) { // High: a sheen on each fold's crest and a crease in each trough (where the base shading peaks), a shadow under the rod, rings on the rod, a stitched hem
        c.save();
        for (let k = 0; k < 8; k++) {
          c.fillStyle = "rgba(255,255,255,.07)"; c.fillRect(Math.round(6.732 + k * 8.976), 8, 1, T - 14);
          c.fillStyle = "rgba(0,0,0,.09)"; c.fillRect(Math.round(2.244 + k * 8.976), 8, 1, T - 14);
        }
        c.fillStyle = "rgba(0,0,0,.18)"; c.fillRect(0, 7, T, 1);
        for (let x = 6; x < T; x += 12) { c.fillStyle = "rgba(0,0,0,.3)"; c.fillRect(x, 0, 1.5, 7); c.fillStyle = "rgba(255,255,255,.2)"; c.fillRect(x - 1, 2, 1, 4); }
        c.fillStyle = "rgba(255,255,255,.14)"; for (let x = 1; x < T; x += 4) c.fillRect(x, T - 5, 2, 0.5);
        c.restore();
      }
    }, 8, 42);
    s.edge[E_ARCH] = add((c, h) => { // a stone arch: the opening is clear to the floor
      wall2(c, h);
      if (h) { // High: the arch is built of wedge stones and the jambs of courses; drawn before the cut, so the opening stays clear
        c.save(); c.strokeStyle = "rgba(0,0,0,.22)"; c.lineWidth = 0.5;
        for (let k = 1; k < 10; k++) {
          if (k === 5) continue;
          const an = Math.PI * (1 + k / 10), cs = Math.cos(an), sn = Math.sin(an);
          c.beginPath(); c.moveTo(32 + 21.5 * cs, 26 + 21.5 * sn); c.lineTo(32 + 29 * cs, 26 + 29 * sn); c.stroke();
        }
        c.fillStyle = "rgba(0,0,0,.2)";
        for (let y = 33 + h() * 4; y < T; y += 9 + h() * 3) { c.fillRect(5, q2(y), 6, 0.5); c.fillRect(53, q2(y), 6, 0.5); }
        c.restore();
      }
      const arch = (c2: Ctx) => { c2.beginPath(); c2.moveTo(11, T); c2.lineTo(11, 26); c2.arc(32, 26, 21, Math.PI, 0); c2.lineTo(53, T); c2.closePath(); };
      cut(c, arch);
      c.save(); arch(c); c.strokeStyle = "rgba(0,0,0,.5)"; c.lineWidth = 3; c.stroke(); c.restore();
      c.save(); c.beginPath(); c.arc(32, 26, 22.5, Math.PI * 1.05, Math.PI * 1.95); c.strokeStyle = "rgba(255,255,255,.18)"; c.lineWidth = 1; c.stroke(); c.restore();
      c.fillStyle = "rgba(0,0,0,.3)"; c.fillRect(31, 1, 2, 4); // the keystone's joint
      if (h) { c.save(); c.beginPath(); c.arc(32, 26, 24.5, Math.PI * 1.05, Math.PI * 1.95); c.strokeStyle = "rgba(0,0,0,.14)"; c.lineWidth = 0.5; c.stroke(); c.restore(); } // a moulding under the arch
    }, 12, 43);
    s.edge[E_SLIT] = add((c, h) => { // a narrow slit: a thin see-through sliver
      wall2(c, h);
      if (h) { // High: the opening is splayed (a dressed edge each side), with a lintel line and a lit sill; all outside the opening
        c.save();
        c.fillStyle = "rgba(0,0,0,.14)"; c.fillRect(26.5, 12, 0.5, 36); c.fillRect(37, 12, 0.5, 36); c.fillRect(26.5, 10.5, 11, 0.5);
        c.fillStyle = "rgba(255,255,255,.16)"; c.fillRect(26.5, 48.5, 11, 0.5); c.fillStyle = "rgba(0,0,0,.12)"; c.fillRect(26.5, 49.5, 11, 0.5);
        c.restore();
      }
      cut(c, (c2) => { c2.beginPath(); c2.rect(29.5, 12, 5, 36); });
      c.fillStyle = "rgba(0,0,0,.45)"; c.fillRect(28, 12, 1.5, 36); c.fillRect(34.5, 12, 1.5, 36); c.fillStyle = "rgba(255,255,255,.14)"; c.fillRect(28, 11, 8, 1);
    }, 12, 44);
    s.edge[E_STAINED] = add((c, h) => { // coloured panes held by lead lines in a wooden frame; the glass is translucent, so it is drawn solid (light still passes, as for a plain window)
      wall2(c, h);
      c.fillStyle = "#3a2c1c"; c.fillRect(11, 8, 42, 46);
      const cols = ["#c8453f", "#3f78c4", "#e0b43c", "#3f9a58", "#8c4fb0"];
      for (let ry = 0; ry < 3; ry++) for (let rx = 0; rx < 3; rx++) { c.fillStyle = cols[(rx * 2 + ry * 3) % 5]; c.fillRect(14 + rx * 13, 11 + ry * 14, 11, 12); c.fillStyle = "rgba(255,255,255,.25)"; c.fillRect(14 + rx * 13, 11 + ry * 14, 11, 1); }
      if (h) { // High: grain in the frame, a sheen on the lead between the panes, and on each pane a shaded edge, a glint and a bubble
        c.save();
        const dk = "rgba(0,0,0,.2)";
        hiLines(c, h, 11, 8, 42, 3, 2, dk); hiLines(c, h, 11, 51, 42, 3, 2, dk); hiLines(c, h, 11, 8, 3, 46, 2, dk, true); hiLines(c, h, 51, 8, 2, 46, 1, dk, true);
        c.fillStyle = "rgba(255,255,255,.1)"; c.fillRect(26, 11, 1, 40); c.fillRect(39, 11, 1, 40); c.fillRect(14, 24, 37, 1); c.fillRect(14, 38, 37, 1);
        for (let ry = 0; ry < 3; ry++) for (let rx = 0; rx < 3; rx++) {
          const px = 14 + rx * 13, py = 11 + ry * 14;
          c.fillStyle = "rgba(0,0,0,.2)"; c.fillRect(px, py + 11.5, 11, 0.5); c.fillRect(px + 10.5, py + 1, 0.5, 11);
          c.strokeStyle = "rgba(255,255,255,.12)"; c.lineWidth = 1; c.beginPath(); c.moveTo(px + 2 + h() * 2, py + 8); c.lineTo(px + 6 + h() * 2, py + 3); c.stroke();
          c.fillStyle = "rgba(255,255,255,.2)"; c.fillRect(q2(px + 2 + h() * 6), q2(py + 4 + h() * 5), 1, 1);
        }
        c.restore();
      }
    }, 8, 45);
    texSets.set(key, s);
    return s;
  }

  /* ---------------- billboard sprites (front views, 64 x 64, ground at the bottom) ---------------- */
  const K = { wood: "#a9773f", woodD: "#6b4622", woodL: "#cb9d5f", stone: "#9ea3aa", stoneD: "#6d727a", iron: "#474c55", ironL: "#868d97", gold: "#e6b53c", red: "#a8424a", cloth: "#ece5d3", green: "#3f8f4d", greenD: "#2f7a3d", fire: "#ff8a2a", fireL: "#ffe07a" } as Record<KName, string>; // sand, clay, hay and dark follow in the Object.assign below
  const box = (c: Ctx, x: number, y: number, w: number, h: number, k: string) => { c.fillStyle = k; c.fillRect(x, y, w, h); c.fillStyle = "rgba(255,255,255,.16)"; c.fillRect(x, y, w, Math.min(2, h)); c.fillStyle = "rgba(0,0,0,.22)"; c.fillRect(x + w - 2, y, 2, h); c.fillRect(x, y + h - 1, w, 1); };
  const orb = (c: Ctx, x: number, y: number, r: number, k: string) => { c.fillStyle = k; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
  const fire = (c: Ctx, x: number, y: number, s: number) => { c.fillStyle = K.fire; c.beginPath(); c.moveTo(x - s, y); c.quadraticCurveTo(x - s * 1.2, y - s * 1.2, x, y - s * 2.4); c.quadraticCurveTo(x + s * 1.2, y - s * 1.2, x + s, y); c.fill(); c.fillStyle = K.fireL; c.beginPath(); c.moveTo(x - s * 0.5, y); c.quadraticCurveTo(x - s * 0.6, y - s * 0.7, x, y - s * 1.4); c.quadraticCurveTo(x + s * 0.6, y - s * 0.7, x + s * 0.5, y); c.fill(); };
  Object.assign(K, { sand: "#c9c2b2", clay: "#b0683c", hay: "#d4b85a", dark: "#34363d" });
  const pg = (c: Ctx, k: string, p: number[]) => { c.fillStyle = k; c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); c.fill(); };
  const ln = (c: Ctx, k: string, w: number, p: number[]) => { c.strokeStyle = k; c.lineWidth = w; c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); };
  /* Shading kit (#95) for sprites: the map icons' ramps (Render2D.kit), with light from above and a little left. Draw on the 64-unit grid T: at High,
     texFrom scales the context, so the same calls draw twice the size. Same arguments as box, orb and pg; f is the form (0 flat, 1 ball, 2 curved face; add 4 for a sunk part, lit from the other side).
     kCyl is an upright cylinder, lit from the left; call kGround last for anything that stands on the floor. */
  const KIT = Render2D.kit, kb = (c: Ctx, f: number, x: number, y: number, w: number, h: number, k: string, b: (pass: number) => void, lx?: number, ly?: number) => KIT.body(c, b, f, x, y, w, h, k, lx || 0.4, ly || 0.92, T, 1.1, true);
  const kRect = (c: Ctx, x: number, y: number, w: number, h: number) => () => { c.beginPath(); c.rect(x, y, w, h); };
  const kBox = (c: Ctx, x: number, y: number, w: number, h: number, k: string, f?: number) => kb(c, f || 0, x, y, w, h, k, kRect(c, x, y, w, h));
  const kCyl = (c: Ctx, x: number, y: number, w: number, h: number, k: string) => kb(c, 3, x, y, w, h, k, kRect(c, x, y, w, h), 0.97, 0.24);
  const kOrb = (c: Ctx, x: number, y: number, r: number, k: string, f?: number) => kb(c, f == null ? 1 : f, x - r, y - r, r * 2, r * 2, k, () => { c.beginPath(); c.arc(x, y, r, 0, 7); });
  const kPg = (c: Ctx, k: string, p: number[], f?: number) => { const [x, y, w, h] = KIT.bbox(p); kb(c, f || 0, x, y, w, h, k, () => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); }); };
  const kGround = (c: Ctx) => KIT.ground(c, T);
  const SPRITES: Record<string, TexFn> = {
    table(c) { kBox(c, 4, 6, 56, 12, K.wood); kBox(c, 8, 18, 6, 46, K.woodD); kBox(c, 50, 18, 6, 46, K.woodD); kGround(c); },
    chair(c) { kBox(c, 18, 2, 28, 34, K.woodD); kBox(c, 16, 34, 32, 8, K.wood); kBox(c, 17, 42, 5, 22, K.woodD); kBox(c, 42, 42, 5, 22, K.woodD); kGround(c); },
    bench(c) { kBox(c, 2, 20, 60, 12, K.wood); kBox(c, 6, 32, 6, 32, K.woodD); kBox(c, 52, 32, 6, 32, K.woodD); kGround(c); },
    bed(c) { kBox(c, 2, 4, 10, 60, K.woodD); kBox(c, 10, 30, 52, 22, K.red); kBox(c, 12, 22, 18, 10, K.cloth); kBox(c, 56, 40, 6, 24, K.woodD); kBox(c, 10, 52, 50, 6, K.woodD); kGround(c); },
    chest(c) { kBox(c, 6, 20, 52, 44, K.wood); kBox(c, 6, 20, 52, 14, K.woodL, 2); kBox(c, 14, 20, 5, 44, K.iron); kBox(c, 45, 20, 5, 44, K.iron); kBox(c, 28, 30, 8, 10, K.gold); kGround(c); },
    barrel(c) { kCyl(c, 12, 4, 40, 60, K.wood); c.fillStyle = "rgba(40,24,10,.4)"; for (let x = 20; x < 50; x += 8) c.fillRect(x, 4, 1, 60); kCyl(c, 11, 14, 42, 4, K.iron); kCyl(c, 11, 48, 42, 4, K.iron); kGround(c); },
    crate(c) { kBox(c, 6, 8, 52, 56, K.woodL); c.strokeStyle = K.woodD; c.lineWidth = 4; c.strokeRect(8, 10, 48, 52); c.beginPath(); c.moveTo(8, 10); c.lineTo(56, 62); c.moveTo(56, 10); c.lineTo(8, 62); c.stroke(); kGround(c); },
    bookshelf(c) { kBox(c, 2, 0, 60, 64, K.woodD); const ks = [K.red, "#3f6fa8", K.green, K.gold, "#7b4fa0"]; let i = 0; for (let y = 4; y < 60; y += 15) { c.fillStyle = "#2a1a0c"; c.fillRect(5, y, 54, 12); for (let x = 6; x < 56; x += 5) { c.fillStyle = ks[i++ % 5]; c.fillRect(x, y + 2 + (i % 3), 4, 10 - (i % 3)); } } kGround(c); },
    altar(c) { kBox(c, 4, 22, 56, 42, K.stone); kBox(c, 0, 16, 64, 8, K.stoneD); kBox(c, 22, 16, 20, 34, K.red); kCyl(c, 30, 4, 4, 12, K.cloth); fire(c, 32, 5, 2.4); kGround(c); },
    throne(c) { kBox(c, 14, 0, 36, 44, K.gold); kBox(c, 19, 5, 26, 30, K.red); kBox(c, 10, 36, 44, 10, K.red); kBox(c, 8, 28, 8, 36, K.gold); kBox(c, 48, 28, 8, 36, K.gold); kGround(c); },
    counter(c) { kBox(c, 0, 10, 64, 54, K.wood); kBox(c, 0, 4, 64, 8, K.woodL); c.fillStyle = K.woodD; for (let x = 15; x < 64; x += 16) c.fillRect(x, 12, 1, 52); kGround(c); },
    market_stall(c) { box(c, 4, 18, 4, 46, K.woodD); box(c, 56, 18, 4, 46, K.woodD); for (let x = 0; x < 64; x += 8) { c.fillStyle = (x / 8) % 2 ? K.cloth : K.red; c.fillRect(x, 0, 8, 18); } c.fillStyle = "rgba(0,0,0,.2)"; c.fillRect(0, 15, 64, 3); kBox(c, 4, 40, 56, 24, K.wood); kGround(c); },
    anvil(c) { kPg(c, K.iron, [6, 14, 58, 14, 58, 28, 44, 28, 44, 44, 52, 44, 52, 64, 12, 64, 12, 44, 20, 44, 20, 28, 6, 28]); c.fillStyle = K.ironL; c.fillRect(6, 14, 52, 3); kGround(c); },
    forge(c) { kBox(c, 2, 8, 60, 56, K.stoneD); kBox(c, 10, 0, 44, 10, K.stone); kGround(c); c.fillStyle = "#1c100a"; c.fillRect(16, 26, 32, 30); fire(c, 32, 56, 9); },
    tree(c) { kCyl(c, 27, 34, 10, 30, K.woodD); kOrb(c, 20, 26, 16, K.greenD); kOrb(c, 44, 26, 15, K.green); kOrb(c, 32, 14, 16, "#57ab63"); kGround(c); },
    rocks(c) { kPg(c, K.stoneD, [4, 64, 14, 26, 34, 18, 46, 64], 2); kPg(c, K.stone, [30, 64, 42, 34, 56, 40, 62, 64], 2); kGround(c); },
    torch(c) { box(c, 29, 26, 6, 38, K.woodD); fire(c, 32, 28, 8); },
    brazier(c) { kCyl(c, 29, 30, 6, 34, K.iron); kBox(c, 22, 60, 20, 4, K.iron); kPg(c, K.iron, [12, 18, 52, 18, 42, 32, 22, 32], 2); fire(c, 32, 19, 9); kGround(c); },
    campfire(c) { c.strokeStyle = K.woodD; c.lineWidth = 7; c.beginPath(); c.moveTo(8, 62); c.lineTo(56, 44); c.moveTo(56, 62); c.lineTo(8, 44); c.stroke(); fire(c, 32, 52, 12); },
    lantern(c) { kCyl(c, 30, 26, 4, 38, K.iron); kBox(c, 22, 60, 20, 4, K.iron); box(c, 22, 4, 20, 22, K.fireL); c.strokeStyle = K.iron; c.lineWidth = 2; c.strokeRect(22, 4, 20, 22); c.beginPath(); c.moveTo(32, 4); c.lineTo(32, 26); c.stroke(); kGround(c); },
    mast(c) { kCyl(c, 25, 0, 14, 64, K.wood); c.fillStyle = K.iron; c.fillRect(24, 14, 16, 3); c.fillRect(24, 46, 16, 3); kGround(c); },
    wheel(c) { kCyl(c, 29, 34, 6, 30, K.woodD); c.strokeStyle = K.wood; c.lineWidth = 5; c.beginPath(); c.arc(32, 24, 18, 0, 7); c.stroke(); c.lineWidth = 2.5; c.strokeStyle = K.woodD; for (let i = 0; i < 8; i++) { c.beginPath(); c.moveTo(32, 24); c.lineTo(32 + Math.cos(i * 0.785) * 23, 24 + Math.sin(i * 0.785) * 23); c.stroke(); } kOrb(c, 32, 24, 4, K.gold); kGround(c); },
    cannon(c) { kBox(c, 6, 22, 52, 16, K.iron, 2); kBox(c, 2, 20, 8, 20, "#25282e"); kBox(c, 16, 36, 34, 14, K.wood); kOrb(c, 20, 54, 10, K.woodD, 0); kOrb(c, 46, 54, 10, K.woodD, 0); kGround(c); },
    rigging(c) { c.strokeStyle = "#d2c193"; c.lineWidth = 1.5; for (let i = 0; i <= 64; i += 8) { c.beginPath(); c.moveTo(i, 0); c.lineTo(32 + (i - 32) * 1.6, 64); c.moveTo(0, i); c.lineTo(64, i); c.stroke(); } },
    stairs_up(c) { for (let i = 0; i < 6; i++) kBox(c, i * 10, 54 - i * 10, 64 - i * 10, 10, mixc("#d2cbbb", "#fffdf4", i / 5)); kGround(c); },
    ladder(c) { kBox(c, 16, 0, 6, 64, K.woodD); kBox(c, 42, 0, 6, 64, K.woodD); for (let y = 6; y < 64; y += 11) kBox(c, 20, y, 24, 4, K.wood); },
    portal(c) { for (let i = 0; i < 5; i++) { c.strokeStyle = ["#5a2fa8", "#8b55d6", "#b58cff", "#e0d0ff", "#f4eaff"][i]; c.lineWidth = 5 - i * 0.6; c.beginPath(); c.ellipse(32, 34, 22 - i * 4.5, 30 - i * 6, 0, 0, 7); c.stroke(); } },
    poison_gas(c) { c.globalAlpha = 0.5; orb(c, 20, 44, 16, "#7cc45a"); orb(c, 42, 38, 18, "#a0d977"); orb(c, 30, 22, 14, "#63ad47"); c.globalAlpha = 1; },
    note_pin(c) { c.fillStyle = "#f2c94c"; c.beginPath(); c.moveTo(22, 26); c.lineTo(42, 26); c.lineTo(32, 56); c.fill(); orb(c, 32, 22, 14, "#f2c94c"); orb(c, 32, 22, 5, "#17181c"); },
    monster_spawn(c) { c.fillStyle = "#c0392b"; c.beginPath(); c.moveTo(12, 6); c.lineTo(26, 18); c.lineTo(14, 28); c.moveTo(52, 6); c.lineTo(38, 18); c.lineTo(50, 28); c.fill(); orb(c, 32, 32, 19, "#c0392b"); orb(c, 25, 29, 4, "#f6f2e8"); orb(c, 39, 29, 4, "#f6f2e8"); },
    treasure(c) { c.fillStyle = "#f2c94c"; c.beginPath(); c.moveTo(20, 14); c.lineTo(44, 14); c.lineTo(56, 28); c.lineTo(32, 58); c.lineTo(8, 28); c.fill(); c.fillStyle = "rgba(255,255,255,.4)"; c.beginPath(); c.moveTo(20, 14); c.lineTo(32, 28); c.lineTo(8, 28); c.fill(); },
    round_table(c) { kBox(c, 2, 6, 60, 10, K.wood); kCyl(c, 26, 16, 12, 40, K.woodD); kBox(c, 14, 56, 36, 8, K.woodD); kGround(c); },
    stool(c) { kBox(c, 12, 6, 40, 14, K.wood); kBox(c, 16, 20, 6, 44, K.woodD); kBox(c, 42, 20, 6, 44, K.woodD); kGround(c); },
    desk(c) { kBox(c, 2, 8, 60, 10, K.wood); kBox(c, 4, 18, 18, 46, K.woodD); kBox(c, 54, 18, 6, 46, K.woodD); kBox(c, 30, 1, 14, 7, K.cloth); kGround(c); },
    wardrobe(c) { kBox(c, 4, 0, 56, 64, K.woodD); c.fillStyle = "#2a1a0c"; c.fillRect(31, 4, 2, 56); box(c, 24, 30, 4, 8, K.gold); box(c, 36, 30, 4, 8, K.gold); kGround(c); },
    cupboard(c) { kBox(c, 6, 0, 52, 64, K.wood); const ks = ["#6fa8e0", "#d06f6f", "#8fd08a", K.gold]; let i = 0; for (let y = 6; y < 60; y += 20) { c.fillStyle = "#2a1a0c"; c.fillRect(10, y, 44, 14); for (let x = 16; x < 50; x += 11) orb(c, x, y + 9, 4, ks[i++ % 4]); } kGround(c); },
    fireplace(c) { kBox(c, 0, 0, 64, 64, K.stone); kBox(c, 0, 0, 64, 10, K.stoneD); kGround(c); c.fillStyle = "#1c100a"; c.fillRect(14, 24, 36, 40); fire(c, 32, 62, 11); },
    cauldron(c) { kOrb(c, 32, 40, 22, "#3d424b", 3); kBox(c, 10, 20, 44, 6, "#25282e"); c.fillStyle = "#5fae5a"; c.fillRect(14, 22, 36, 3); box(c, 14, 58, 6, 6, K.iron); box(c, 44, 58, 6, 6, K.iron); kGround(c); },
    keg_rack(c) { kBox(c, 0, 48, 64, 16, K.woodD); for (const x of [17, 47]) { kOrb(c, x, 28, 16, K.wood); c.strokeStyle = K.woodD; c.lineWidth = 2; c.beginPath(); c.arc(x, 28, 10, 0, 7); c.stroke(); orb(c, x, 36, 3, K.ironL); } kGround(c); },
    weapon_rack(c) { kBox(c, 4, 10, 4, 54, K.woodD); kBox(c, 56, 10, 4, 54, K.woodD); for (const x of [16, 27, 38, 49]) { box(c, x, 0, 3, 46, K.ironL); box(c, x - 3, 44, 9, 3, K.gold); } kBox(c, 2, 12, 60, 5, K.woodD); kBox(c, 2, 50, 60, 6, K.woodD); kGround(c); },
    armor_stand(c) { box(c, 30, 36, 4, 28, K.woodD); kBox(c, 20, 60, 24, 4, K.woodD); kBox(c, 16, 16, 32, 26, K.ironL); kBox(c, 8, 16, 10, 12, K.ironL); kBox(c, 46, 16, 10, 12, K.ironL); kOrb(c, 32, 9, 8, K.iron); kGround(c); },
    workbench(c) { kBox(c, 0, 10, 64, 10, K.wood); kBox(c, 4, 20, 6, 44, K.woodD); kBox(c, 54, 20, 6, 44, K.woodD); kBox(c, 10, 40, 44, 4, K.woodD); kBox(c, 14, 4, 14, 6, K.ironL); box(c, 40, 2, 4, 8, K.woodD); kGround(c); },
    bunk_bed(c) { kBox(c, 2, 0, 6, 64, K.woodD); kBox(c, 56, 0, 6, 64, K.woodD); kBox(c, 8, 12, 48, 10, "#5a7fa8"); kBox(c, 8, 42, 48, 10, "#5a7fa8"); kBox(c, 8, 22, 48, 4, K.woodD); kBox(c, 8, 52, 48, 4, K.woodD); kBox(c, 10, 6, 14, 7, K.cloth); kBox(c, 10, 36, 14, 7, K.cloth); kGround(c); },
    sacks(c) { kOrb(c, 20, 46, 17, K.sand); kOrb(c, 44, 48, 16, K.sand); kOrb(c, 32, 26, 15, K.sand); box(c, 29, 8, 6, 6, K.woodD); },
    urn(c) { kBox(c, 24, 58, 16, 6, K.clay); kOrb(c, 32, 40, 18, K.clay, 3); kCyl(c, 24, 12, 16, 12, K.clay); kBox(c, 20, 8, 24, 5, "#7a4020"); kGround(c); },
    coffin(c) { kBox(c, 2, 30, 60, 34, K.woodD); kBox(c, 2, 26, 60, 6, K.wood, 2); c.fillStyle = K.woodL; c.fillRect(30, 36, 4, 20); c.fillRect(24, 42, 16, 4); kGround(c); },
    sarcophagus(c) { kBox(c, 2, 24, 60, 40, K.stone); kBox(c, 0, 16, 64, 10, K.stoneD, 2); kBox(c, 12, 8, 40, 8, K.sand); },
    lectern(c) { kCyl(c, 28, 26, 8, 38, K.woodD); kBox(c, 18, 60, 28, 4, K.woodD); kPg(c, K.wood, [12, 26, 52, 14, 52, 22, 12, 34], 2); pg(c, K.cloth, [18, 20, 46, 11, 46, 16, 18, 25]); kGround(c); },
    alchemy_table(c) { kBox(c, 0, 26, 64, 8, K.wood); kBox(c, 4, 34, 6, 30, K.woodD); kBox(c, 54, 34, 6, 30, K.woodD); for (const [x, r, k] of [[14, 8, "#6fd08a"], [34, 6, "#d06fb8"], [52, 9, "#6fa8e0"]] as [number, number, string][]) { box(c, x - 2, 26 - r * 2 - 8, 4, 10, "#cfe8f2"); kOrb(c, x, 26 - r, r, k); } kGround(c); },
    cage(c) { box(c, 4, 2, 56, 6, K.iron); box(c, 4, 58, 56, 6, K.iron); for (let x = 6; x < 58; x += 9) box(c, x, 8, 3, 50, K.ironL); },
    pedestal(c) { kBox(c, 14, 54, 36, 10, K.stoneD); kBox(c, 20, 14, 24, 40, K.stone, 2); kBox(c, 14, 6, 36, 10, K.stone); },
    lever(c) { kBox(c, 18, 48, 28, 16, K.iron); ln(c, K.woodD, 5, [32, 50, 46, 14]); kOrb(c, 46, 12, 7, K.red); kGround(c); },
    treasure_pile(c) { kPg(c, "#eebf45", [2, 64, 32, 14, 62, 64], 1); for (const [x, y] of [[26, 34], [38, 44], [20, 54], [46, 56], [32, 24]]) orb(c, x, y, 3, "#ffe391"); orb(c, 24, 46, 4, "#d9435a"); orb(c, 42, 36, 3, "#6fa8e0"); },
    banner(c) { kCyl(c, 30, 0, 4, 64, K.woodD); kPg(c, K.red, [34, 4, 60, 4, 60, 44, 47, 36, 34, 44], 2); kOrb(c, 47, 18, 5, K.gold, 0); kGround(c); },
    well(c) { kCyl(c, 8, 36, 48, 28, K.stone); kBox(c, 6, 32, 52, 6, K.stoneD); kCyl(c, 10, 4, 4, 30, K.woodD); kCyl(c, 50, 4, 4, 30, K.woodD); kBox(c, 6, 0, 52, 6, K.wood, 2); c.fillStyle = "#d2c193"; c.fillRect(31, 6, 2, 20); kBox(c, 27, 24, 10, 8, K.woodD); kGround(c); },
    fountain(c) { kCyl(c, 0, 44, 64, 20, K.stone); kBox(c, 0, 40, 64, 6, K.stoneD); c.fillStyle = "#8fc8ea"; c.fillRect(4, 41, 56, 3); kCyl(c, 27, 14, 10, 28, K.stone); kBox(c, 18, 10, 28, 6, K.stoneD); c.strokeStyle = "#bfe4f7"; c.lineWidth = 2; c.beginPath(); c.moveTo(30, 10); c.quadraticCurveTo(16, 6, 12, 40); c.moveTo(34, 10); c.quadraticCurveTo(48, 6, 52, 40); c.stroke(); },
    statue(c) { kBox(c, 14, 50, 36, 14, K.stoneD); kCyl(c, 24, 22, 16, 28, K.stone); kCyl(c, 16, 24, 8, 18, K.stone); kCyl(c, 40, 24, 8, 18, K.stone); kOrb(c, 32, 14, 8, K.stone); kGround(c); },
    pillar(c) { kCyl(c, 14, 0, 36, 64, K.stone); kBox(c, 8, 0, 48, 7, K.stoneD); kBox(c, 8, 57, 48, 7, K.stoneD); c.fillStyle = "rgba(0,0,0,.14)"; for (let x = 20; x < 46; x += 8) c.fillRect(x, 7, 2, 50); kGround(c); },
    obelisk(c) { kPg(c, K.stone, [18, 64, 24, 10, 32, 0, 42, 12, 48, 64], 2); kPg(c, K.stoneD, [32, 0, 42, 12, 48, 64, 34, 64]); c.fillStyle = "rgba(0,0,0,.3)"; c.fillRect(24, 24, 7, 2); c.fillRect(24, 34, 7, 2); c.fillRect(26, 44, 2, 8); kGround(c); },
    gravestone(c) { kb(c, 2, 14, 6, 36, 58, K.stone, () => { c.beginPath(); c.moveTo(14, 64); c.lineTo(14, 24); c.arc(32, 24, 18, Math.PI, 0); c.lineTo(50, 64); c.closePath(); }); c.fillStyle = K.stoneD; c.fillRect(30, 18, 4, 24); c.fillRect(22, 26, 20, 4); c.fillRect(46, 24, 4, 40); },
    fence(c) { for (const x of [4, 29, 54]) kBox(c, x, 6, 6, 58, K.woodD); kBox(c, 0, 18, 64, 6, K.wood); kBox(c, 0, 40, 64, 6, K.wood); kGround(c); },
    hedge(c) { kBox(c, 0, 14, 64, 50, K.greenD); for (let i = 0; i < 5; i++) kOrb(c, 6 + i * 13, 14, 9, i % 2 ? K.green : "#57ab63"); c.fillStyle = "rgba(255,255,255,.1)"; for (let i = 0; i < 20; i++) c.fillRect((i * 37) % 60, 20 + (i * 23) % 40, 3, 3); kGround(c); },
    palisade(c) { for (let x = 0; x < 64; x += 13) { kCyl(c, x, 8, 12, 56, "#5a3a1a"); kPg(c, "#5a3a1a", [x, 8, x + 6, 0, x + 12, 8], 3); } c.fillStyle = K.iron; c.fillRect(0, 28, 64, 3); kGround(c); },
    signpost(c) { kCyl(c, 29, 10, 6, 54, K.woodD); kPg(c, K.wood, [12, 6, 50, 6, 60, 14, 50, 22, 12, 22]); kGround(c); },
    tent(c) { kPg(c, "#d6cfbd", [0, 64, 32, 2, 64, 64]); kPg(c, "#b4ae9d", [32, 2, 64, 64, 40, 64]); pg(c, "#3a2c1c", [24, 64, 32, 30, 40, 64]); kGround(c); },
    cart(c) { kBox(c, 4, 18, 56, 22, K.wood); c.fillStyle = K.woodD; for (let x = 4; x < 60; x += 11) c.fillRect(x, 18, 2, 22); kOrb(c, 16, 50, 13, K.woodD, 0); kOrb(c, 48, 50, 13, K.woodD, 0); kOrb(c, 16, 50, 4, K.ironL); kOrb(c, 48, 50, 4, K.ironL); kGround(c); },
    hay_bale(c) { kBox(c, 2, 14, 60, 50, K.hay, 2); c.fillStyle = "#8a6c24"; c.fillRect(18, 14, 3, 50); c.fillRect(43, 14, 3, 50); },
    trough(c) { kBox(c, 2, 30, 60, 24, K.woodD); c.fillStyle = "#5d9ad0"; c.fillRect(6, 30, 52, 5); kBox(c, 6, 54, 6, 10, K.woodD); kBox(c, 52, 54, 6, 10, K.woodD); kGround(c); },
    scarecrow(c) { kCyl(c, 30, 14, 4, 50, K.woodD); kBox(c, 6, 24, 52, 4, K.woodD, 2); kCyl(c, 20, 22, 24, 22, K.red); kOrb(c, 32, 13, 8, K.hay); kPg(c, "#8a6c24", [20, 8, 44, 8, 32, 0]); kGround(c); },
    hitching_post(c) { kCyl(c, 8, 20, 6, 44, K.woodD); kCyl(c, 50, 20, 6, 44, K.woodD); kBox(c, 4, 22, 56, 6, K.wood, 2); kGround(c); },
    archery_target(c) { ln(c, K.woodD, 4, [14, 64, 26, 30]); ln(c, K.woodD, 4, [50, 64, 38, 30]); kOrb(c, 32, 26, 24, "#faf4e2", 0); orb(c, 32, 26, 17, K.red); orb(c, 32, 26, 10, K.cloth); orb(c, 32, 26, 4, K.gold); kGround(c); },
    training_dummy(c) { kCyl(c, 29, 30, 6, 34, K.woodD); kBox(c, 22, 60, 20, 4, K.woodD); kBox(c, 6, 24, 52, 6, K.wood, 2); kCyl(c, 20, 18, 24, 26, K.hay); kOrb(c, 32, 10, 9, K.hay); orb(c, 32, 30, 4, K.red); kGround(c); },
    ballista(c) { kBox(c, 8, 40, 48, 8, K.wood, 2); kOrb(c, 16, 54, 10, K.woodD, 0); kOrb(c, 48, 54, 10, K.woodD, 0); c.strokeStyle = K.woodD; c.lineWidth = 5; c.beginPath(); c.moveTo(6, 10); c.quadraticCurveTo(32, 34, 58, 10); c.stroke(); kCyl(c, 30, 8, 4, 34, K.ironL); kGround(c); },
    mine_cart(c) { for (const [x, r, k] of [[22, 7, K.stoneD], [36, 9, K.stone], [46, 6, K.stoneD]] as [number, number, string][]) orb(c, x, 16, r, k); orb(c, 34, 10, 2, K.gold); kPg(c, K.iron, [4, 18, 60, 18, 52, 50, 12, 50]); c.fillStyle = K.ironL; c.fillRect(4, 18, 56, 4); orb(c, 18, 56, 8, "#25282e"); orb(c, 46, 56, 8, "#25282e"); kGround(c); },
    ore_pile(c) { kPg(c, K.dark, [2, 64, 18, 30, 34, 22, 50, 36, 62, 64]); kPg(c, "#5a5d66", [18, 30, 34, 22, 30, 44]); orb(c, 24, 50, 3, K.gold); orb(c, 40, 42, 3, K.gold); orb(c, 48, 56, 2.5, K.gold); kGround(c); },
    totem(c) { kCyl(c, 22, 0, 20, 64, K.woodD); kBox(c, 6, 14, 52, 8, K.wood); for (const y of [8, 44]) { orb(c, 27, y, 3, K.cloth); orb(c, 37, y, 3, K.cloth); } c.fillStyle = K.red; c.fillRect(26, 30, 12, 4); kGround(c); },
    shrine(c) { kBox(c, 20, 36, 24, 28, K.stone); kBox(c, 14, 12, 36, 24, K.stoneD); kPg(c, K.stone, [10, 14, 32, 0, 54, 14]); c.fillStyle = "#1c100a"; c.fillRect(24, 18, 16, 16); fire(c, 32, 33, 4); },
    basin(c) { kCyl(c, 26, 34, 12, 24, K.stone); kBox(c, 18, 58, 28, 6, K.stoneD); kPg(c, KIT.ramp(K.stone)[1], [6, 16, 58, 16, 48, 34, 16, 34], 2); c.fillStyle = "#8fc8ea"; c.fillRect(8, 16, 48, 4); },
    pine_tree(c) { kCyl(c, 28, 48, 8, 16, K.woodD); kPg(c, "#1f5c2c", [6, 52, 32, 20, 58, 52], 0); kPg(c, "#2a7038", [12, 36, 32, 8, 52, 36], 0); kPg(c, "#36864a", [18, 20, 32, 0, 46, 20], 0); kGround(c); },
    dead_tree(c) { kCyl(c, 28, 30, 8, 34, K.woodD); ln(c, K.woodD, 5, [32, 36, 12, 12]); ln(c, K.woodD, 5, [32, 30, 52, 8]); ln(c, K.woodD, 3, [20, 22, 8, 24]); ln(c, K.woodD, 3, [44, 18, 58, 22]); ln(c, K.woodD, 3, [32, 30, 30, 4]); kGround(c); },
    palm_tree(c) { c.strokeStyle = K.woodD; c.lineWidth = 7; c.beginPath(); c.moveTo(28, 64); c.quadraticCurveTo(26, 40, 34, 22); c.stroke(); const A = [], B = []; for (let i = 0; i <= 24; i++) { const u = i / 24, v = 1 - u, x = v * v * 28 + 2 * u * v * 26 + u * u * 34, y = v * v * 64 + 2 * u * v * 40 + u * u * 22, dx = 2 * v * -2 + 2 * u * 8, dy = 2 * v * -24 + 2 * u * -18, n = 3.5 / Math.hypot(dx, dy); A.push([x - dy * n, y + dx * n]); B.push([x + dy * n, y - dx * n]); } c.save(); c.globalCompositeOperation = "source-atop"; kPg(c, K.woodD, A.concat(B.reverse()).flat(), 3); c.restore(); c.strokeStyle = K.green; c.lineWidth = 6; c.lineCap = "round"; for (const [ax, ay, bx, by] of [[16, 6, 4, 26], [52, 8, 62, 30], [18, 20, 10, 44], [50, 22, 58, 46], [34, 8, 34, 2]]) { c.beginPath(); c.moveTo(34, 22); c.quadraticCurveTo(ax, ay, bx, by); c.stroke(); } c.lineCap = "butt"; kGround(c); },
    bush(c) { kOrb(c, 18, 48, 16, "#2b7038"); kOrb(c, 44, 46, 18, "#3a8647"); kOrb(c, 32, 34, 16, "#4fa05b"); kGround(c); },
    stump(c) { kCyl(c, 14, 24, 36, 40, K.woodD); kBox(c, 12, 20, 40, 8, K.woodL); kGround(c); },
    log(c) { kBox(c, 2, 30, 60, 34, K.woodD, 2); kOrb(c, 12, 47, 15, K.woodL, 0); orb(c, 12, 47, 7, K.wood); kGround(c); },
    boulder(c) { kPg(c, K.stoneD, [0, 64, 6, 24, 26, 4, 50, 10, 64, 40, 64, 64]); kPg(c, K.stone, [6, 24, 26, 4, 50, 10, 36, 34, 14, 38]); kGround(c); },
    stalagmite(c) { kPg(c, K.stoneD, [10, 64, 30, 4, 50, 64], 2); kPg(c, K.stone, [10, 64, 30, 4, 28, 64], 2); kPg(c, K.stoneD, [40, 64, 52, 34, 62, 64], 2); },
    crystal(c) { pg(c, "#7fd6ff", [22, 64, 16, 26, 28, 4, 40, 26, 36, 64]); pg(c, "#c5f0ff", [16, 26, 28, 4, 28, 64, 22, 64]); pg(c, "#5fb4e0", [38, 64, 42, 36, 52, 24, 58, 40, 54, 64]); pg(c, "#9fe0ff", [4, 64, 6, 44, 14, 36, 18, 64]); },
    mushrooms(c) { box(c, 20, 30, 8, 34, K.cloth); c.fillStyle = K.red; c.beginPath(); c.arc(24, 30, 20, Math.PI, 0); c.fill(); orb(c, 16, 22, 3, K.cloth); orb(c, 28, 16, 3, K.cloth); orb(c, 35, 25, 2, K.cloth); box(c, 46, 44, 6, 20, K.cloth); c.fillStyle = "#8b55d6"; c.beginPath(); c.arc(49, 44, 12, Math.PI, 0); c.fill(); },
    reeds(c) { let i = 0; for (const x of [10, 20, 30, 40, 52]) { const tx = x + (i % 2 ? 4 : -4), ty = 14 + (i++ % 3) * 6; ln(c, K.green, 2.5, [x, 64, tx, ty]); kCyl(c, tx - 2, ty - 8, 5, 12, "#7a4f1c"); } kGround(c); },
    cactus(c) { kCyl(c, 24, 6, 16, 58, K.green); kCyl(c, 6, 24, 10, 22, K.green); kBox(c, 6, 40, 22, 8, K.green, 2); kCyl(c, 48, 14, 10, 22, K.green); kBox(c, 38, 30, 20, 8, K.green, 2); kOrb(c, 32, 6, 4, "#f5a6c8"); kGround(c); },
    ice_block(c) { kPg(c, "#c0e6f6", [6, 64, 4, 20, 22, 6, 52, 10, 60, 30, 58, 64], 2); pg(c, "#eaf7ff", [4, 20, 22, 6, 52, 10, 30, 26]); ln(c, "#ffffff", 1.5, [30, 26, 32, 64]); },
    nest(c) { c.fillStyle = "#7a4f1c"; c.beginPath(); c.ellipse(32, 54, 28, 10, 0, 0, 7); c.fill(); c.fillStyle = "#b07a34"; c.beginPath(); c.ellipse(32, 50, 22, 6, 0, 0, 7); c.fill(); kOrb(c, 24, 46, 6, K.cloth); kOrb(c, 34, 44, 6, K.cloth); kOrb(c, 42, 47, 5, K.cloth); },
    fire(c) { fire(c, 16, 64, 8); fire(c, 48, 64, 9); fire(c, 32, 64, 16); },
    geyser(c) { kb(c, 0, 6, 55, 52, 10, K.stone, () => { c.beginPath(); c.ellipse(32, 60, 26, 5, 0, 0, 7); }); kGround(c); c.globalAlpha = 0.75; c.fillStyle = "#eaf6ff"; c.fillRect(26, 12, 12, 48); orb(c, 22, 12, 10, "#ffffff"); orb(c, 42, 10, 11, "#ffffff"); orb(c, 32, 6, 8, "#ffffff"); c.globalAlpha = 1; },
    candles(c) { kBox(c, 14, 54, 36, 10, K.iron); for (const [x, hh] of [[18, 24], [30, 34], [42, 20]]) { kCyl(c, x, 54 - hh, 6, hh, K.cloth); fire(c, x + 3, 54 - hh, 3); } },
    street_lamp(c) { kCyl(c, 29, 14, 6, 50, K.iron); kBox(c, 22, 60, 20, 4, K.iron); box(c, 20, 0, 24, 16, K.fireL); c.strokeStyle = K.iron; c.lineWidth = 2; c.strokeRect(21, 1, 22, 14); kGround(c); },
    bonfire(c) { ln(c, K.woodD, 8, [4, 64, 44, 40]); ln(c, K.woodD, 8, [60, 64, 20, 40]); ln(c, K.woodD, 8, [32, 64, 32, 38]); fire(c, 18, 60, 9); fire(c, 46, 60, 9); fire(c, 32, 58, 18); },
    rowboat(c) { kPg(c, K.wood, [0, 26, 64, 26, 54, 60, 10, 60], 2); c.fillStyle = K.woodL; c.fillRect(0, 26, 64, 5); c.fillStyle = K.woodD; c.fillRect(8, 42, 48, 2); kGround(c); },
    anchor(c) { c.strokeStyle = K.iron; c.lineWidth = 4; c.beginPath(); c.arc(32, 8, 6, 0, 7); c.stroke(); c.lineWidth = 6; c.beginPath(); c.moveTo(32, 14); c.lineTo(32, 58); c.moveTo(20, 24); c.lineTo(44, 24); c.stroke(); c.beginPath(); c.arc(32, 38, 22, 0.35, Math.PI - 0.35); c.stroke(); },
    capstan(c) { kCyl(c, 22, 20, 20, 44, K.wood); kBox(c, 16, 56, 32, 8, K.woodD); kBox(c, 0, 24, 64, 6, K.woodD, 2); kBox(c, 18, 14, 28, 8, K.woodD); kGround(c); },
    spiral_stairs(c) { for (let i = 0; i < 7; i++) box(c, i % 2 ? 4 : 34, 56 - i * 9, 26, 6, mixc("#9ea3aa", "#e6e2d6", i / 6)); kCyl(c, 28, 0, 8, 64, K.stoneD); kGround(c); },
    rope(c) { c.strokeStyle = "#d4b85a"; c.lineWidth = 5; c.beginPath(); c.moveTo(32, 0); c.quadraticCurveTo(36, 28, 32, 54); c.stroke(); kOrb(c, 33, 20, 5, "#a08530"); kOrb(c, 33, 40, 5, "#a08530"); c.lineWidth = 4; c.beginPath(); c.ellipse(32, 58, 14, 4, 0, 0, 7); c.stroke(); },
    npc(c) { orb(c, 32, 32, 24, "#3f86c6"); orb(c, 32, 24, 8, K.cloth); pg(c, K.cloth, [18, 48, 22, 34, 42, 34, 46, 48]); },
    boss(c) { orb(c, 32, 32, 26, "#5a1620"); pg(c, "#f2c94c", [16, 44, 14, 20, 24, 32, 32, 14, 40, 32, 50, 20, 48, 44]); },
    objective(c) { orb(c, 32, 32, 26, "#2b2d38"); const p = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 8 : 20; p.push(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } pg(c, "#f2c94c", p); },
    unknown(c) { box(c, 14, 14, 36, 36, "#c44fb5"); },
    // Rows go directly above a lane's own end marker.
    // ---- #96 new settings: append above the end marker
    dragon_eggs(c) {
      kPg(c, K.woodD, [3,46, 22,39, 40,40, 61,47, 52,62, 12,62]);
      for (const [x, y, r] of [[24, 34, 20], [40, 39, 16]]) {
        c.save(); c.translate(x, y); c.scale(0.34, 1); kOrb(c, 0, 0, r, "#83bab0");
        pg(c, "#466960", [-6,-8, 1,-6, -3,-1]); pg(c, "#466960", [3,3, 8,4, 6,9]); c.restore();
      }
      kGround(c);
    },
    great_skull(c) {
      kPg(c, "#c3ad8c", [22,36, 9,25, 4,3, 4,33, 17,48]);
      kPg(c, "#c3ad8c", [42,36, 55,25, 60,3, 60,33, 47,48]);
      kPg(c, K.cloth, [17,29, 27,19, 39,19, 48,30, 46,45, 39,48, 37,62, 26,62, 24,48, 17,43]);
      pg(c, K.woodD, [19,32, 29,37, 23,45]); pg(c, K.woodD, [45,32, 35,37, 41,45]);
      pg(c, K.woodD, [32,49, 35,57, 29,57]); kGround(c);
    },
    portrait(c) {
      kBox(c, 8, 5, 48, 56, K.gold); kBox(c, 13, 10, 38, 45, "#323042");
      kPg(c, "#68536b", [16,51, 20,40, 30,34, 41,38, 49,51]);
      kOrb(c, 32, 25, 9, "#c6a48b"); pg(c, "#443642", [22,26, 22,18, 29,13, 39,17, 42,27, 36,20, 28,20]);
      c.fillStyle = "#57404b"; c.fillRect(26,24,3,2); c.fillRect(34,24,3,2); c.fillRect(30,30,4,1);
    },
    dust_sheet(c) {
      kPg(c, K.cloth, [2,59, 7,29, 15,22, 21,8, 36,7, 42,27, 54,28, 62,57, 48,54, 34,62, 17,54]);
      c.save(); c.translate(T/2,0); c.scale(0.43,1);
      pg(c, "#c1baa9", [-6,17, 5,27, 0,51, -4,40]); c.restore();
      pg(c, "#b7af9f", [7,56, 14,29, 19,23, 15,50]); pg(c, "#b7af9f", [38,18, 43,32, 47,52, 41,44]);
      kGround(c);
    },
    grand_stair(c) {
      for (let i = 0; i < 5; i++) kBox(c, 16-i*3, 16+i*8, 32+i*6, 10, i%2 ? K.wood : K.woodL);
      kPg(c, K.woodD, [2,43, 15,3, 18,4, 7,48, 7,61, 3,61]);
      kPg(c, K.woodD, [62,43, 49,3, 46,4, 57,48, 57,61, 61,61]);
      for (const x of [5,59]) {
        c.save(); c.translate(x,43); c.scale(0.52,1); kOrb(c, 0, 0, 4, K.gold); c.restore();
      }
      kGround(c);
    },
    tall_clock(c) {
      kBox(c, 19, 13, 26, 47, K.woodD); kBox(c, 16, 5, 32, 25, K.wood); kOrb(c, 32, 17, 10, K.cloth);
      pg(c, K.iron, [31,9, 33,10, 33,16, 39,18, 38,20, 30,18]); kBox(c, 31, 31, 2, 15, K.gold);
      kOrb(c, 32, 48, 5, K.gold); kBox(c, 16, 58, 32, 5, K.wood); kGround(c);
    },
    harpsichord(c) {
      for (const x of [6,46,55]) {
        c.save(); c.translate(x,0); c.scale(0.43,1); kCyl(c, -3, 37, 6, 24, K.woodD); c.restore();
      }
      kPg(c, K.woodD, [2,24, 18,8, 31,17, 39,23, 60,26, 58,42, 3,42]);
      kBox(c, 5, 31, 50, 7, K.cloth);
      for (let i = 0; i < 9; i++) kBox(c, 7+i*5, 31, 1.5, 4, K.iron); kGround(c);
    },
    candelabra(c) {
      kBox(c, 20, 57, 24, 5, K.gold); kCyl(c, 29, 22, 6, 36, K.gold);
      kPg(c, K.gold, [7,26, 13,26, 15,33, 31,39, 48,33, 51,26, 57,26, 53,38, 32,46, 11,38]);
      for (const [x,y] of [[10,26],[32,19],[54,26]]) {
        kBox(c, x-3, y-8, 6, 10, K.cloth); pg(c, K.fireL, [x-3,y-8, x-4,y-13, x+1,y-20, x+4,y-13, x+2,y-8]);
      } kGround(c);
    },
    beached_hull(c) {
      kPg(c, K.woodD, [1,27, 16,38, 47,37, 63,23, 58,48, 44,58, 17,56, 6,46]);
      pg(c, K.woodL, [4,31, 18,41, 45,41, 60,29, 57,35, 45,45, 16,44]);
      c.save(); c.translate(T/2,0); c.scale(0.5,1);
      kPg(c, K.wood, [-11,38, -7,17, -3,4, 1,9, 6,3, 2,22, -3,38]); c.restore(); kGround(c);
    },
    contraband(c) {
      kBox(c, 5, 28, 32, 31, K.wood); kBox(c, 31, 12, 27, 46, K.woodD);
      kPg(c, "#497d79", [4,28, 29,24, 34,14, 57,12, 48,32, 43,48, 23,40, 10,45]); kGround(c);
    },
    figurehead(c) {
      kBox(c, 16, 54, 32, 8, K.woodD);
      kPg(c, K.wood, [16,54, 23,36, 13,29, 10,18, 24,26, 34,27, 49,34, 43,41, 34,39, 38,54]);
      kOrb(c, 31, 16, 10, K.woodL); kPg(c, K.gold, [20,14, 22,6, 30,4, 37,7, 45,14, 32,11]); kGround(c);
    },
    wind_bent_tree(c) {
      kPg(c, K.woodD, [8,62, 16,47, 23,29, 36,16, 42,18, 32,35, 24,52, 23,60]);
      kPg(c, K.greenD, [8,32, 18,16, 32,7, 46,5, 63,9, 50,15, 62,19, 46,23, 54,27, 31,30, 20,38]);
      pg(c, "#688d61", [18,23, 34,10, 53,9, 41,16]); kGround(c);
    },
    floating_rock(c) {
      kPg(c, K.stoneD, [3,24, 17,10, 41,6, 60,20, 54,38, 34,57, 16,45]);
      pg(c, "#bdc7d0", [5,24, 19,12, 40,8, 53,17, 28,29]); pg(c, "#8999a5", [28,30, 54,19, 46,36, 34,52]);
    },
    mooring_post(c) {
      kCyl(c, 21, 10, 22, 51, K.woodD);
      for (const y of [24,30,36]) kBox(c, 16, y, 32, 5, "#c5ad81"); kGround(c);
    },
    giant_table(c) {
      c.save(); c.translate(T / 2, 0); c.scale(0.375, 1);
      for (const x of [-64, 43]) kCyl(c, x, 26, 19, 38, K.woodD);
      kBox(c, -71, 21, 142, 13, K.wood); kBox(c, -75, 13, 150, 11, K.woodL);
      kBox(c, -56, 44, 112, 5, K.woodD); c.restore();
      kGround(c);
    },
    giant_chair(c) {
      for (const x of [12,45]) kBox(c, x, 41, 7, 23, K.woodD);
      kPg(c, K.woodD, [12,40, 9,7, 31,2, 54,7, 51,40]);
      for (const x of [17,29,41]) kBox(c, x, 11, 6, 25, K.woodL);
      kBox(c, 9, 36, 46, 10, K.wood);
      kGround(c);
    },
    giant_bed(c) {
      c.save(); c.translate(T / 2, 0); c.scale(0.268, 1);
      for (const x of [-96, 84]) kBox(c, x, 29, 13, 35, K.woodD);
      kBox(c, -103, 25, 206, 23, K.wood); kBox(c, -95, 13, 39, 15, K.cloth, 2);
      kPg(c, "#a88a69", [-52,16, 91,14, 100,38, 78,48, 54,39, 22,52, 3,42, -26,48, -48,38], 2); c.restore();
      kGround(c);
    },
    giant_tankard(c) {
      kPg(c, K.iron, [43,18, 58,19, 62,27, 60,42, 52,48, 42,47, 43,40, 52,39, 55,27, 43,26]);
      kCyl(c, 6, 11, 40, 51, K.wood); for (const y of [14,49]) kBox(c, 7, y, 38, 6, K.iron);
      kBox(c, 6, 9, 40, 7, K.cloth, 2);
      kGround(c);
    },
    giant_hearth(c) {
      c.save(); c.translate(T / 2, 0); c.scale(1.5 / 2.8, 1);
      kBox(c, -55, 8, 110, 56, K.stoneD);
      kBox(c, -43, 20, 86, 44, "#332c29"); kBox(c, -58, 1, 116, 13, K.stone);
      for (const x of [-53,40]) kBox(c, x, 14, 13, 50, K.stone);
      kBox(c, -40, 56, 80, 8, K.iron);
      for (const [x,r] of [[-23,10],[-7,15],[12,12],[29,8]]) fire(c, x, 56, r);
      c.restore(); kGround(c);
    },
    moonbloom(c) {
      c.save(); c.translate(T / 2, 0); c.scale(0.34, 1);
      for (const [x,y] of [[-27,31],[0,17],[26,30]]) {
        kCyl(c, x-2, y, 5, 64-y, K.green);
        for (const [dx,dy] of [[-7,0],[5,-5],[4,6]]) kOrb(c, x+dx, y+dy, 8, "#e3d7ff");
        orb(c, x, y+1, 4, "#ffde95");
      } c.restore();
      kGround(c);
    },
    wisp_light(c) {
      // A floating billboard is only 0.4 cell high. Keep its bright core round at the drawn width.
      c.save(); c.translate(T / 2, 0); c.scale(0.4 / 0.92, 1); c.translate(-T / 2, 0);
      pg(c, "#74bef0", [19,44, 29,29, 41,19, 49,5, 46,30, 52,45, 44,53, 25,55]);
      orb(c, 33, 43, 12, "#c1edff"); orb(c, 32, 43, 6, "#f8ffff");
      c.restore();
    },
    living_arch(c) {
      kCyl(c, 3, 24, 11, 40, K.woodD); kCyl(c, 50, 24, 11, 40, K.woodD);
      kPg(c, K.wood, [3,35, 8,17, 23,6, 42,5, 56,16, 61,36, 51,29, 45,18, 31,14, 19,20, 12,33]);
      for (const [x,y] of [[12,20],[24,10],[40,9],[51,18]]) kOrb(c, x, y, 7, K.green);
      kGround(c);
    },
    briar_throne(c) {
      kPg(c, K.woodD, [10,64, 17,43, 5,13, 21,23, 31,3, 41,22, 59,11, 48,45, 54,64, 44,64, 37,49, 24,49, 18,64]);
      kBox(c, 14, 38, 37, 10, K.wood);
      for (const [x,y] of [[14,24],[31,16],[48,26]]) kOrb(c, x, y, 5, K.red);
      kGround(c);
    },
    plank_cot(c) {
      c.save(); c.translate(T / 2, 0); c.scale(0.375, 1);
      for (const x of [-62,52]) kBox(c, x, 33, 9, 31, K.woodD);
      kBox(c, -68, 26, 136, 15, K.wood); kBox(c, -60, 14, 33, 14, "#bba98b", 2);
      kBox(c, -25, 23, 89, 5, K.woodL); c.restore();
      kGround(c);
    },
    bucket(c) {
      c.save(); c.translate(T / 2, 0); c.scale(0.34, 1);
      ln(c, K.iron, 4, [-21,32, -16,12, 0,4, 15,11, 21,33]);
      kCyl(c, -24, 25, 48, 37, K.wood); kBox(c, -23, 30, 46, 5, K.iron);
      kBox(c, -22, 54, 44, 4, K.iron); c.restore();
      kGround(c);
    },
    key_rack(c) {
      kBox(c, 28, 21, 8, 43, K.woodD); kBox(c, 7, 8, 50, 20, K.wood);
      ln(c, K.gold, 4, [24,18, 18,23, 18,33, 25,39, 36,37, 41,28, 37,20, 24,18]);
      ln(c, K.gold, 5, [30,37, 42,52, 47,47]);
      kGround(c);
    },
    stocks(c) {
      c.save(); c.translate(T / 2, 0); c.scale(0.55, 1);
      for (const x of [-44,35]) kBox(c, x, 7, 9, 57, K.woodD);
      kBox(c, -48, 13, 96, 30, K.wood);
      for (const [x,r] of [[-29,5],[0,10],[29,5]]) orb(c, x, 28, r, "#312722");
      c.restore();
      kGround(c);
    },
    great_lamp(c) {
      c.save(); c.translate(T / 2, 0); c.scale(0.6, 1);
      kCyl(c,-50,53,100,11,K.iron); kCyl(c,-38,39,76,15,K.gold); kCyl(c,-31,6,62,35,"#ffe6a0");
      for (const y of [8,15,23,31,38]) kBox(c,-34,y,68,2,K.gold);
      for (const x of [-39,34]) kBox(c,x,5,5,40,K.iron);
      kCyl(c,-42,0,84,6,K.gold); c.restore(); kGround(c);
    },
    signal_bell(c) {
      for (const x of [7,52]) kBox(c,x,6,5,58,K.woodD);
      kBox(c,4,3,56,7,K.wood); kOrb(c,32,48,4,K.iron);
      kPg(c,K.gold,[26,11,38,11,43,19,45,34,52,44,12,44,19,35,21,20],2); kGround(c);
    },
    lobster_pots(c) {
      c.save(); c.translate(T / 2,0); c.scale(0.49,1);
      for (const [x,y] of [[-59,26],[-8,10]]) {
        kBox(c,x,y,63,36,K.wood,2); kOrb(c,x+31,y+17,11,K.woodD,4);
        for (const dx of [8,51]) kBox(c,x+dx,y,4,36,K.woodL);
      }
      c.restore(); kGround(c);
    },
    telescope(c) {
      for (const x of [12,32,52]) kPg(c,K.wood,[29,26,35,26,x+3,64,x-2,64]);
      kPg(c,K.gold,[6,32,47,7,54,18,12,41],2); kPg(c,K.iron,[39,9,52,1,61,16,48,24]); kGround(c);
    },
    coral(c) {
      const stem = "#ea806a", tip = "#ffaf88";
      kPg(c,stem,[26,64,31,43,23,32,21,20,28,28,35,32,39,16,45,6,43,23,38,39,41,50,36,64],2);
      for (const [x,y,u,v] of [[27,35,16,27],[16,28,12,14],[17,25,21,16],[34,45,45,35],[45,36,52,19],[48,29,58,25],[39,23,34,12],[43,13,49,4]]) {
        kPg(c,stem,[x-3,y+2,x+3,y+2,u+2,v,u-2,v],2); kOrb(c,u,v,3,tip);
      }
      kGround(c);
    },
    kelp(c) {
      for (const [x,y,dx,col] of [[9,12,10,"#447d4d"],[29,0,13,"#609958"],[51,7,-11,"#367357"]] as [number, number, number, string][])
        kPg(c,col,[30,64,x,44,x+dx,25,x,y,x+dx+8,22,x+8,44,38,63],2);
      kGround(c);
    },
    giant_clam(c) {
      c.save(); c.translate(T/2,0); c.scale(0.57,1);
      kPg(c,"#b48d9e",[-50,28,-42,9,-21,4,0,8,19,2,40,8,50,26,25,46,-24,46],2);
      for (const x of [-35,-15,14,36]) kPg(c,"#e3beb2",[0,44,x-3,11,x+2,12]);
      kOrb(c,0,37,12,"#fff3dc"); kPg(c,"#996c87",[-50,38,-19,49,16,48,49,36,34,58,6,64,-27,59],2);
      c.restore(); kGround(c);
    },
    fallen_column(c) {
      c.save(); c.translate(T / 2, 0); c.scale(0.3375, 1);
      // The flutes follow the shaft to a splintered break. Their scallops continue around the cut face.
      kPg(c,K.stone,[-76,12, 67,0, 62,10, 82,8, 73,20, 90,24, 77,34, 86,44, 68,48, 74,54, -73,63],2);
      for (const [y,end] of [[20,65],[33,77],[47,76],[57,65]]) {
        kPg(c,K.stoneD,[-70,y, end,y-10, end-5,y-7, -70,y+4]);
        kPg(c,"#c4c7c9",[-70,y-1, end-2,y-11, end,y-10, -70,y+1]);
      }
      const face = [];
      for (let i = 0; i < 48; i++) {
        const angle = i * Math.PI / 24, rad = i % 4 === 2 ? 0.86 : 1;
        face.push(-68 + 23 * rad * Math.cos(angle), 37 + 26 * rad * Math.sin(angle));
      }
      kPg(c,"#c3c5c6",face,2);
      kPg(c,K.stoneD,[-80,27,-70,32,-68,38,-58,45,-70,40,-73,34]);
      c.restore(); kGround(c);
    },
    // ---- end #96
    // ---- #46 objects for existing settings: append above the end marker
    sluice_wheel(c) {
      const R = KIT.ramp("#dc503d"), arc = (a: number, b: number, w: number, k: string, r?: number) => { c.beginPath(); c.arc(32, 24, r || 20, a, b); c.strokeStyle = k; c.lineWidth = w; c.stroke(); };
      kBox(c, 17, 54, 30, 10, K.iron); kBox(c, 24, 47, 16, 8, K.ironL); orb(c, 21, 59, 1.6, K.ironL); orb(c, 43, 59, 1.6, K.ironL);
      kCyl(c, 29, 30, 6, 22, K.ironL);
      for (let i = 0; i < 3; i++) { const a = 0.35 + i * Math.PI / 3, dx = Math.cos(a) * 20, dy = Math.sin(a) * 20, nx = -Math.sin(a) * 1.9, ny = Math.cos(a) * 1.9; kPg(c, "#dc503d", [32 - dx + nx, 24 - dy + ny, 32 + dx + nx, 24 + dy + ny, 32 + dx - nx, 24 + dy - ny, 32 - dx - nx, 24 - dy - ny]); }
      arc(0, 7, 9.6, R[3]); arc(0.75 * Math.PI, 1.75 * Math.PI, 6.6, R[1]); arc(-0.25 * Math.PI, 0.75 * Math.PI, 6.6, R[2]); arc(1.05 * Math.PI, 1.5 * Math.PI, 1.8, R[0], 21.6);
      kOrb(c, 32, 24, 6.5, K.gold); kOrb(c, 32, 24, 2.6, KIT.ramp(K.gold)[3], 0); kGround(c);
    },
    pump_cylinder(c) {
      const vd = "#5a9c86";
      kBox(c, 7, 58, 40, 6, K.ironL); orb(c, 11, 61, 1.5, K.iron); orb(c, 43, 61, 1.5, K.iron);
      kBox(c, 2, 35, 12, 7, vd); kBox(c, 1, 32, 4, 12, K.iron);
      kCyl(c, 13, 20, 26, 38, vd); ln(c, "#cf8a55", 2.2, [16.5, 28, 16.5, 50]); orb(c, 30, 42, 2, "#8fc9b0"); orb(c, 24, 33, 1.5, "#8fc9b0");
      kCyl(c, 11, 23, 30, 5, K.ironL); kCyl(c, 11, 50, 30, 5, K.ironL);
      for (const x of [15, 22, 29, 36]) { orb(c, x, 25.5, 1.1, K.iron); orb(c, x, 52.5, 1.1, K.iron); }
      kCyl(c, 15, 15, 22, 7, "#6aa893"); kCyl(c, 27, 6, 6, 12, K.iron);
      kPg(c, K.ironL, [5, 6, 9, 1, 60, 13, 58, 18]);
      kOrb(c, 30, 9, 3.4, K.gold); kOrb(c, 8, 4, 4.6, K.woodD); kGround(c);
    },
    outfall_pipe(c) {
      const t = (x: number) => 22 - 0.257 * (x - 2), b = (x: number) => 53 + 0.178 * (x - 2);
      kPg(c, K.clay, [2, 22, 37, 13, 47, 17, 47, 61, 2, 53], 2);
      for (const x of [13, 25]) kPg(c, K.clay, [x, t(x) - 2, x + 4, t(x + 4) - 2, x + 4, b(x + 4) + 2, x, b(x) + 2]);
      ln(c, "#663c29", 2.5, [9, 21, 17, 32, 12, 36, 21, 46]); pg(c, "#2a1a12", [10, 19.6, 17, 18, 14, 24]);
      pg(c, "#5e8c34", [29, 53, 45, 56, 50, 64, 36, 64, 27, 60]); pg(c, "#27414d", [49, 56, 57, 58, 62, 64, 50, 64]);
      kOrb(c, 39, 39, 23, K.clay, 0); kOrb(c, 39, 39, 19.5, K.clay);
      orb(c, 40, 40, 13.5, "#251c19"); orb(c, 43, 43, 8, "#0d0908");
      c.beginPath(); c.arc(40, 40, 14, 0.9 * Math.PI, 1.55 * Math.PI); c.strokeStyle = KIT.ramp(K.clay)[0]; c.lineWidth = 2; c.stroke(); kGround(c);
    },
    // ---- end #46
  };
  /* Creatures (#37): the body shape's drawing from Render2D.kit.FIGS, drawn on the 64-unit grid T like every sprite, so it is correct at 64 and 128 px.
     The drawing is squeezed across by a = height / width of the billboard (see sprite3d.w), so that stretching the square texture to the billboard gives it back its true
     proportions; a figure must stay within +-32 / a units of the centre line. A flyer hovers, so it skips the ground contact. */
  const spritePainter = (c: Ctx): Painter => ({
    box: (x, y, w, h, k, f) => kBox(c, x, y, w, h, k, f),
    cyl: (x, y, w, h, k) => kb(c, 2, x, y, w, h, k, () => KIT.roundPath(c, x, y, w, h, Math.min(w, h) / 2), 0.97, 0.24),
    orb: (x, y, r, k) => kOrb(c, x, y, r, k),
    pg: (p, k, f) => kPg(c, k, p, f),
    bar(x1, y1, x2, y2, w, k) { // a slanted limb or shaft: a round-capped stroke, with a lit edge on the lamp side and a shaded one away from it
      const dx = x2 - x1, dy = y2 - y1, n = Math.hypot(dx, dy) || 1; let nx = -dy / n, ny = dx / n;
      if (nx * -0.4 + ny * -0.92 < 0) { nx = -nx; ny = -ny; }
      const R = KIT.ramp(k), line = (o: number, lw: number, s: string) => { c.strokeStyle = s; c.lineWidth = lw; c.beginPath(); c.moveTo(x1 + nx * o, y1 + ny * o); c.lineTo(x2 + nx * o, y2 + ny * o); c.stroke(); };
      c.save(); c.lineCap = "round"; line(0, w + 1.6, R[4]); line(0, w, k); line(-w * 0.24, w * 0.34, R[3]); line(w * 0.2, w * 0.3, R[0]); c.restore();
    },
    dot: (x, y, r, k) => orb(c, x, y, r, k),
  });
  for (const e of CATALOG) if (e.creature) SPRITES[e.typeId] = (c) => {
    const a = e.sprite3d.height * WALL_H / e.sprite3d.w!; // a creature's sprite3d always has w
    c.save(); c.translate(T / 2, 0); c.scale(a, 1);
    KIT.FIGS[e.creature!.shape](spritePainter(c), e.creature!); // the loop only reaches entries that have a creature
    c.restore(); if (e.creature!.shape !== "flyer") kGround(c);
  };
  const FULLBRIGHT: Record<string, number> = { torch: 1, brazier: 1, campfire: 1, lantern: 1, portal: 1, forge: 1, note_pin: 1, monster_spawn: 1, treasure: 1, fire: 1, candles: 1, street_lamp: 1, bonfire: 1, crystal: 1, mushrooms: 1, fireplace: 1, shrine: 1, npc: 1, boss: 1, objective: 1 };
  const FLOAT: Record<string, number> = { note_pin: 0.5, monster_spawn: 0.45, treasure: 0.45, npc: 0.45, boss: 0.45, objective: 0.45 };
  // One pair of lines per lane; a lane edits only its own.
  // #96 lane C (nine new settings)
  Object.assign(FULLBRIGHT, { candelabra: 1, giant_hearth: 1, moonbloom: 1, wisp_light: 1, great_lamp: 1 });
  Object.assign(FLOAT, { floating_rock: 0.4, wisp_light: 0.5 });
  Object.assign(FLICKER, { giant_hearth: FIRE, candelabra: FIRE }); // lit objects flicker like the other fires
  // #46 lane B (objects for existing settings)
  Object.assign(FULLBRIGHT, {});
  Object.assign(FLOAT, {});
  const spriteTex = new Map<string, Tex>(); // keyed by type and pixel size
  function spriteFor(typeId: string, size?: number): Tex {
    const S = size || T, key = typeId + "@" + S;
    let t = spriteTex.get(key);
    if (!t) { t = texFrom(SPRITES[typeId] || SPRITES.unknown, 8, typeId.length * 13, null, S); spriteTex.set(key, t); }
    return t;
  }

  /* ---------------- level preparation ---------------- */
  function edgeCode(e: Pick<Edge, "type" | "state" | "variant">) {
    if (e.type === "wall") return E_WALL;
    if (e.type === "secret") return E_SECRET;
    if (e.type === "window") return e.variant === "slit" ? E_SLIT : e.variant === "stained" ? E_STAINED : E_WINDOW;
    if (e.variant === "archway") return E_ARCH; // always open, but it has a stone frame to draw
    if (e.state === "open") return E_OPEN;
    if (e.variant === "portcullis") return E_PORT;
    if (e.variant === "barred") return E_BARRED;
    if (e.variant === "curtain") return E_CURTAIN;
    if (e.state === "locked") return E_LOCKED;
    return e.variant === "iron" ? E_IRON : e.variant === "double" ? E_DOUBLE : E_WOOD;
  }
  /** The texture size and light resolution the current detail level asks for. */
  const texSizeNow = () => (hiTexFailed ? T : TEX_SIZE[detail]);
  const lightResNow = () => LIGHT_RES[detail];
  /** Build a level for drawing at the current detail level. If the 128 px textures cannot be made, warn once and use 64 px ones from then on. */
  function prepare(L: Level) {
    const TS = texSizeNow(), LR = lightResNow();
    if (TS === T) return prepareAt(L, T, LR);
    try { return prepareAt(L, TS, LR); } catch (e) {
      hiTexFailed = true;
      if (window.console) console.warn("First person: 128 px textures could not be made, using 64 px textures instead.", e);
      return prepareAt(L, T, LR);
    }
  }
  /** Build a level with textures of TS pixels and LR light samples per square in each direction. */
  function prepareAt(L: Level, TS: number, LR: number): Prepared {
    const setting = getSetting(map.settingId), w = L.width, h = L.height, ts = textureSet(setting, TS);
    const v: Prepared = { L, w, h, ts: TS, lr: LR, set: ts, tex: ts.list.slice(), floor: new Int16Array(w * h).fill(-1), solid: new Uint8Array(w * h), eN: new Uint8Array(w * (h + 1)), eW: new Uint8Array((w + 1) * h),
      light: new Float32Array(w * LR * h * LR), base: new Float32Array(w * LR * h * LR), flick: [], isStatic: false, sprites: [], conn: new Map(), hazard: new Map(),
      sky: (L.lighting.openSky != null ? L.lighting.openSky : !!ts.sky) ? (ts.sky || setting.textures3d.sky || ["#86aed4", "#d3e2ee"]) : null,
      amb: L.lighting.ambient != null ? L.lighting.ambient : setting.lighting.ambient, tint: setting.lighting.tint || [1, 1, 1],
      fog: Render2D.rgbOf(L.lighting.fogColor || setting.lighting.fogColor), dens: L.lighting.fogDensity != null ? L.lighting.fogDensity : setting.lighting.fogDensity };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = L.cells[y][x]; if (c) v.floor[y * w + x] = ts.floor[c.terrainId] != null ? ts.floor[c.terrainId] : ts.floor.stone; }
    for (const e of L.edges) { if (e.side === "n") v.eN[e.y * w + e.x] = edgeCode(e); else v.eW[e.y * (w + 1) + e.x] = edgeCode(e); }
    v.rip = []; for (const [idx, frames] of ts.ripple) if (v.floor.includes(idx)) v.rip.push({ idx, frames });
    const isFloor = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && v.floor[y * w + x] >= 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // floor that meets empty space gets an implicit wall
      if (!isFloor(x, y)) continue;
      if (!isFloor(x, y - 1) && !v.eN[y * w + x]) v.eN[y * w + x] = E_WALL;
      if (!isFloor(x, y + 1) && !v.eN[(y + 1) * w + x]) v.eN[(y + 1) * w + x] = E_WALL;
      if (!isFloor(x - 1, y) && !v.eW[y * (w + 1) + x]) v.eW[y * (w + 1) + x] = E_WALL;
      if (!isFloor(x + 1, y) && !v.eW[y * (w + 1) + x + 1]) v.eW[y * (w + 1) + x + 1] = E_WALL;
    }
    const dc = document.createElement("canvas"); dc.width = dc.height = TS; const dctx = dc.getContext("2d", { willReadFrequently: true })!; // a canvas just made always has a 2d context
    for (const o of L.objects) {
      const en = CATALOG_BY_ID[o.typeId], [ew, eh] = effSize(o), kind = en ? en.sprite3d.kind : "billboard";
      for (let y = o.y; y < o.y + eh; y++) for (let x = o.x; x < o.x + ew; x++) {
        if (!isFloor(x, y)) continue;
        const i = y * w + x;
        if (en && en.blocksMovement) v.solid[i] = 1;
        if (en && en.connector) v.conn.set(i, o);
        if (en && en.category === "hazard") v.hazard.set(i, o);
        if (kind === "floor") { // stamp the 2D icon onto this cell's floor texture
          const base = new ImageData(new Uint8ClampedArray(v.tex[v.floor[i]].buffer.slice(0)), TS, TS);
          dctx.setTransform(1, 0, 0, 1, 0, 0); dctx.putImageData(base, 0, 0); dctx.setTransform(TS, 0, 0, TS, -x * TS, -y * TS); // one map cell fills the TS x TS texture
          Render2D.stamp(dctx, o);
          v.tex.push(new Uint32Array(dctx.getImageData(0, 0, TS, TS).data.buffer.slice(0))); v.floor[i] = v.tex.length - 1;
        }
      }
      if (kind === "billboard") {
        const s3 = en && en.sprite3d, hw = (s3 && s3.height) || 0.5, hgt = hw * WALL_H, wd = Math.max(0.45, Math.min(2.4, (ew + eh) / 2 * 0.92));
        let sw = Math.min(wd, hgt * 1.6 + 0.4), sh = FLOAT[o.typeId] ? 0.4 : hgt, lift = FLOAT[o.typeId] || 0;
        if (s3 && s3.w) { // a creature (#37): the width follows the drawing, a flyer hovers, and a giant under a ceiling is scaled down evenly to fit it (a wall is 1)
          sw = s3.w; lift = s3.lift || lift;
          if (!v.sky && hw + lift > 1) { const f = 1 / (hw + lift); sw *= f; sh *= f; lift *= f; }
        }
        v.sprites.push({ x: o.x + ew / 2, y: o.y + eh / 2, tex: spriteFor(SPRITES[o.typeId] ? o.typeId : "unknown", TS), w: sw, h: sh, lift, bright: !!FULLBRIGHT[o.typeId], d: 0 });
      }
      const li = en && en.light;
      if (li) { // bake this light into the sub-cell light map, blocked by walls
        const lx = o.x + ew / 2 + 0.013, ly = o.y + eh / 2 + 0.017, r = li.radius, lw = w * LR;
        const amt = FLICKER[o.typeId] || 0, fi: number[] | null = amt ? [] : null, fv: number[] | null = amt ? [] : null; // a flickering light keeps its own samples instead of going into the base
        for (let sy = Math.max(0, Math.floor((ly - r) * LR)); sy < Math.min(h * LR, Math.ceil((ly + r) * LR)); sy++) for (let sx = Math.max(0, Math.floor((lx - r) * LR)); sx < Math.min(lw, Math.ceil((lx + r) * LR)); sx++) {
          const px = (sx + 0.5) / LR, py = (sy + 0.5) / LR, dx = px - lx, dy = py - ly, d = Math.hypot(dx, dy);
          if (d >= r || !isFloor(px | 0, py | 0)) continue;
          if (d > 0.3 && castRay(L, lx, ly, dx / d, dy / d, d) < d - 0.36) continue;
          const val = Math.pow(1 - d / r, 1.4) * 0.85;
          if (fi) { fi.push(sy * lw + sx); fv!.push(val); } else v.base[sy * lw + sx] += val;
        }
        if (fi && fi.length) v.flick.push({ amount: amt, phase: Math.imul(o.x + 1, 73856093) ^ Math.imul(o.y + 1, 19349663), idx: Int32Array.from(fi), val: Float32Array.from(fv!) });
      }
    }
    applyLight(v);
    return v;
  }
  /** Rebuild the light the renderer reads: the steady base plus each flickering light times its flicker at the current frame time. Cheap enough to run every frame. */
  function applyLight(v: Prepared) {
    if (reduceMotion) { if (v.isStatic) return; v.isStatic = true; } else v.isStatic = false;
    const L = v.light, t = (clockPin >= 0 ? clockPin : tNow) / 1000;
    L.set(v.base);
    for (const f of v.flick) {
      const m = reduceMotion ? 1 : flicker(t, f.phase, f.amount), idx = f.idx, val = f.val;
      for (let i = 0; i < idx.length; i++) L[idx[i]] += val[i] * m;
    }
  }

  /* ---------------- door animation ---------------- */
  // The edit and the collision change at once (History op). This only changes how the door is drawn for DOOR_MS: a wood, iron, double or barred door swings on its
  // hinge away from the player (drawLeaves), a curtain draws aside, a portcullis rises. A ray through the open part passes.
  const easeDoor = (p: number) => p * p * (3 - 2 * p);
  const animKey = (levelId: string, e: Pick<Edge, "x" | "y" | "side">) => levelId + ":" + e.x + "," + e.y + e.side;
  const animP = (a: Anim, now: number) => clamp((now - a.t0) / DOOR_MS, 0, 1);
  const animOpen = (a: Anim, now: number) => a.from + (a.to - a.from) * easeDoor(animP(a, now)); // how open the door looks: 0 closed, 1 open
  // Time bases: frames read tNow (the rAF timestamp) and this reads performance.now() (the same clock). A toggle between frames can get a t0 a hair
  // later than the next frame's tNow, so that frame may show progress 0 (animP clamps it); the difference is under one frame and invisible.
  function startDoorAnim(levelId: string, e: Edge, opening: boolean) {
    if (reduceMotion) return;
    const key = animKey(levelId, e), old = anims.findIndex((a) => a.key === key), now = performance.now();
    const from = old >= 0 ? animOpen(anims[old], now) : opening ? 0 : 1; // flipping a door mid-motion starts from where it looks to be
    // away: the side a swinging leaf turns to, +1 south of a north edge or east of a west edge, -1 the other way. It is the side the player is not on, chosen now and
    // kept for this swing; a door flipped mid-swing keeps the side it was already on.
    const away = old >= 0 ? anims[old].away : (e.side === "n" ? P.y < e.y : P.x < e.x) ? 1 : -1;
    if (old >= 0) anims.splice(old, 1);
    anims.push({ key, level: levelId, x: e.x, y: e.y, side: e.side, opening, from, to: opening ? 1 : 0, t0: now, code: edgeCode({ type: "door", state: "closed", variant: e.variant }), o: from, away });
  }
  /** Before drawing: drop finished animations and index the live ones on this level by edge number. */
  function prepareAnims() {
    animN.clear(); animW.clear();
    for (let i = anims.length - 1; i >= 0; i--) if (animP(anims[i], tNow) >= 1) anims.splice(i, 1);
    for (const a of anims) {
      if (a.level !== lv!.L.id) continue;
      a.o = animOpen(a, tNow);
      if (a.side === "n") animN.set(a.y * lv!.w + a.x, a); else animW.set(a.y * (lv!.w + 1) + a.x, a);
    }
    return animN.size + animW.size;
  }
  /** What a ray meets on an animating door at fraction s along the edge: the door's edge code if the panel is there, 0 if the ray passes. Sets aU (texture column) and aV (texture rows to shift down). */
  function animHit(a: Anim, s: number) {
    const o = a.o; aU = s; aV = 0;
    if (SWING[a.code]) return 0; // a swinging door is not on the edge while it turns: drawLeaves draws its leaves
    if (a.code === E_PORT) { aV = o * lv!.ts; return o >= 1 ? 0 : a.code; } // the panel rises: its texture and its lower edge move up together
    if (s < o) return 0; // a curtain slides toward the far end; the texture moves with it
    aU = s - o; return a.code;
  }

  /* ---------------- movement ---------------- */
  const standable = (x: number, y: number) => x >= 0 && y >= 0 && x < lv!.w && y < lv!.h && lv!.floor[y * lv!.w + x] >= 0 && !lv!.solid[y * lv!.w + x];
  const blocks = (code: number) => BLOCKS[code] && !(passDoors && IS_DOOR[code]);
  function canStand(x: number, y: number) {
    if (ghost) return x >= 0.05 && y >= 0.05 && x <= lv!.w - 0.05 && y <= lv!.h - 0.05; // walking through walls: anywhere inside the level, empty space included
    const cx = Math.floor(x), cy = Math.floor(y), w = lv!.w;
    if (!standable(cx, cy)) return false;
    const fx = x - cx, fy = y - cy, r = RADIUS;
    const L = fx < r, Rr = fx > 1 - r, U = fy < r, D = fy > 1 - r;
    if (L && (blocks(lv!.eW[cy * (w + 1) + cx]) || !standable(cx - 1, cy))) return false;
    if (Rr && (blocks(lv!.eW[cy * (w + 1) + cx + 1]) || !standable(cx + 1, cy))) return false;
    if (U && (blocks(lv!.eN[cy * w + cx]) || !standable(cx, cy - 1))) return false;
    if (D && (blocks(lv!.eN[(cy + 1) * w + cx]) || !standable(cx, cy + 1))) return false;
    // wall ends at the four corners of the cell
    const corner = (sx: number, sy: number, dx: number, dy: number) => {
      const nx = cx + sx, ny = cy + sy, vx = sx < 0 ? cx : cx + 1, vy = sy < 0 ? cy : cy + 1;
      const a = nx >= 0 && nx <= w - 1 && ny >= 0 && ny < lv!.h ? lv!.eW[ny * (w + 1) + vx] : 1, b = ny >= 0 && ny <= lv!.h - 1 && nx >= 0 && nx < w ? lv!.eN[vy * w + nx] : 1;
      return (blocks(a) || blocks(b) || !standable(nx, ny)) && Math.hypot(dx, dy) < r;
    };
    if (L && U && corner(-1, -1, fx, fy)) return false;
    if (Rr && U && corner(1, -1, 1 - fx, fy)) return false;
    if (L && D && corner(-1, 1, fx, 1 - fy)) return false;
    if (Rr && D && corner(1, 1, 1 - fx, 1 - fy)) return false;
    return true;
  }
  function update(dt: number) {
    const turn = (keys.ArrowRight || keys.e_turn ? 1 : 0) - (keys.ArrowLeft || keys.q_turn ? 1 : 0);
    P.a += turn * 2.4 * dt;
    const f = (keys.w || keys.ArrowUp ? 1 : 0) - (keys.s || keys.ArrowDown ? 1 : 0), s = (keys.d ? 1 : 0) - (keys.a ? 1 : 0);
    const speed = keys.Shift ? 5.6 : 3.3, ca = Math.cos(P.a), sa = Math.sin(P.a);
    let tx = (ca * f - sa * s), ty = (sa * f + ca * s); const m = Math.hypot(tx, ty);
    if (m > 0) { tx = tx / m * speed; ty = ty / m * speed; }
    const k = 1 - Math.exp(-dt * 14); // ease in and out so starts and stops feel smooth
    P.vx += (tx - P.vx) * k; P.vy += (ty - P.vy) * k;
    const steps = Math.max(1, Math.ceil(Math.hypot(P.vx, P.vy) * dt / 0.1));
    for (let i = 0; i < steps; i++) { // small steps, each axis on its own, so the player slides along walls
      const nx = P.x + P.vx * dt / steps, ny = P.y + P.vy * dt / steps;
      if (canStand(nx, P.y)) P.x = nx; else P.vx = 0;
      if (canStand(P.x, ny)) P.y = ny; else P.vy = 0;
    }
    if (fade > 0 && !entry) fade = Math.max(0, fade - dt * 2.5); // held while High measures on entry (entry is only ever set at High)
  }
  /** G: walk through walls, doors and empty space. Turning it off inside a wall moves the player to the nearest open floor, or they would be stuck. */
  function toggleGhost() {
    if (!ghost) { ghost = true; say("Walking through walls. Press G to stop."); return; }
    ghost = false;
    if (canStand(P.x, P.y)) { say("Walls block you again."); return; }
    const best = nearestOpenFloor();
    if (!best) { ghost = true; say("No open floor on this level to step back onto."); return; }
    P.x = best.x; P.y = best.y; P.vx = P.vy = 0;
    say("Walls block you again. You stepped back onto open floor.");
  }
  /** The centre of the nearest square the player can stand on, or null if the level has none. */
  function nearestOpenFloor() {
    let best: { x: number; y: number } | null = null, bd = Infinity;
    for (let y = 0; y < lv!.h; y++) for (let x = 0; x < lv!.w; x++) {
      const d = (x + 0.5 - P.x) ** 2 + (y + 0.5 - P.y) ** 2;
      if (d < bd && canStand(x + 0.5, y + 0.5)) { bd = d; best = { x: x + 0.5, y: y + 0.5 }; }
    }
    return best;
  }

  /* ---------------- rendering ---------------- */
  function setResolution() {
    const r = wrap!.getBoundingClientRect(), aspect = clamp(r.width / Math.max(1, r.height), 0.5, 2.6);
    const next = ladderFor(detail, r.height); // High's top step follows the view's height, so a resize can change the ladder
    if (next.join() !== ladder.join()) { resIdx = stepAtOrBelow(next, ladder[resIdx]); ladder = next; if (stepper) stepper.setLadder(ladder, resIdx); }
    const oldH = H;
    H = !adapt && pinRows ? pinRows : ladder[resIdx]; W = Math.round(H * aspect / 2) * 2;
    // Pitch is kept in rows, so on High a step change scales it with the height; otherwise the view would tilt, and a jump to a much smaller
    // step could leave the horizon off the screen. Normal leaves the pitch alone, exactly as before High existed (fp-ab checks this).
    if (detail === "high" && oldH && H !== oldH) P.pitch *= H / oldH;
    cv!.width = W; cv!.height = H;
    img = ctx.createImageData(W, H); pix = new Uint32Array(img.data.buffer); depth = new Float32Array(W * H);
    focal = (W / 2) / Math.tan(FOV / 2);
  }
  function render() {
    const { w, h, floor, tex, light, eN, eW } = lv!, TS = lv!.ts, LR = lv!.lr, lw = w * LR;
    applyLight(lv!); const nAnim = prepareAnims();
    const dirX = Math.cos(P.a), dirY = Math.sin(P.a), rgtX = -dirY, rgtY = dirX;
    const horizon = Math.round(H / 2 + P.pitch), amb = lv!.amb * 0.85, dens = lv!.dens * 0.75;
    const fr = lv!.fog[0], fg = lv!.fog[1], fb = lv!.fog[2], tr = lv!.tint[0], tg = lv!.tint[1], tb = lv!.tint[2];
    depth.fill(Infinity); leafPx = 0; leafNear = Infinity;
    let ftex = tex; // the floor textures for this frame: water-like floors take their ripple frame (frame 0 is the plain texture, so the array is left alone then)
    if (lv!.rip!.length) { const rf = rippleNow(); if (rf) { ftex = tex.slice(); for (const r of lv!.rip!) ftex[r.idx] = r.frames[rf]; } }
    const ceil = tex[lv!.set.ceil], sky = lv!.sky ? [Render2D.rgbOf(lv!.sky[0]), Render2D.rgbOf(lv!.sky[1])] : null;
    // floor and ceiling, one screen row at a time
    for (let y = 0; y < H; y++) {
      const isFloor = y > horizon, p = isFloor ? y - horizon : horizon - y, row = y * W;
      if (!isFloor && sky) { const t = clamp(y / Math.max(1, horizon), 0, 1), c = 0xff000000 | ((sky[0][2] + (sky[1][2] - sky[0][2]) * t) << 16) | ((sky[0][1] + (sky[1][1] - sky[0][1]) * t) << 8) | (sky[0][0] + (sky[1][0] - sky[0][0]) * t); pix.fill(c, row, row + W); continue; }
      if (p < 1) { pix.fill(0xff000000 | (fb << 16) | (fg << 8) | fr, row, row + W); continue; }
      const dist = (isFloor ? EYE : WALL_H - EYE) * focal / p, fogK = 1 - Math.exp(-dens * dist), inv = 1 - fogK, torch = 0.75 / (1 + dist * dist * 0.22);
      const ar = fr * fogK, ag = fg * fogK, ab = fb * fogK;
      let fx = P.x + dist * (dirX + rgtX * (0.5 - W / 2) / focal), fy = P.y + dist * (dirY + rgtY * (0.5 - W / 2) / focal);
      const sxp = dist * rgtX / focal, syp = dist * rgtY / focal;
      for (let x = 0; x < W; x++, fx += sxp, fy += syp) {
        const cx = fx | 0, cy = fy | 0;
        let ti = -1;
        if (fx >= 0 && fy >= 0 && cx < w && cy < h) ti = floor[cy * w + cx];
        if (ti < 0) { pix[row + x] = 0xff000000 | (ab << 16) | (ag << 8) | ar; continue; }
        const t = isFloor ? ftex[ti] : ceil, c = t[(((fy - cy) * TS) | 0) * TS + (((fx - cx) * TS) | 0)];
        let m = amb + torch + light[((fy * LR) | 0) * lw + ((fx * LR) | 0)]; if (m > 1.15) m = 1.15;
        m = m * inv * 256; let mr = (m * tr) | 0, mg = (m * tg) | 0, mb = (m * tb) | 0;
        if (t.glow && c >>> 24 === 200) mr = mg = mb = (inv * 256) | 0;
        let r = (((c & 255) * mr) >> 8) + ar, g = ((((c >> 8) & 255) * mg) >> 8) + ag, b = ((((c >> 16) & 255) * mb) >> 8) + ab;
        if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255;
        pix[row + x] = 0xff000000 | (b << 16) | (g << 8) | r;
      }
    }
    // walls: one ray per column; see-through edges are remembered and drawn back to front
    const hitT = [0, 0, 0, 0, 0], hitU = [0, 0, 0, 0, 0], hitC = [0, 0, 0, 0, 0], hitS = [0, 0, 0, 0, 0], hitV = [0, 0, 0, 0, 0];
    for (let x = 0; x < W; x++) {
      const camX = (x + 0.5 - W / 2) / focal, rdx = dirX + rgtX * camX, rdy = dirY + rgtY * camX;
      let cx = Math.floor(P.x), cy = Math.floor(P.y), n = 0;
      const stX = rdx > 0 ? 1 : -1, stY = rdy > 0 ? 1 : -1, dX = rdx !== 0 ? Math.abs(1 / rdx) : 1e30, dY = rdy !== 0 ? Math.abs(1 / rdy) : 1e30;
      let tX = rdx !== 0 ? (rdx > 0 ? cx + 1 - P.x : P.x - cx) * dX : 1e30, tY = rdy !== 0 ? (rdy > 0 ? cy + 1 - P.y : P.y - cy) * dY : 1e30;
      for (let i = 0; i < 96; i++) {
        let code, t, u, side, ei, av = 0;
        if (tX < tY) { t = tX; side = 0; ei = cy * (w + 1) + (stX > 0 ? cx + 1 : cx); code = eW[ei]; u = P.y + t * rdy; cx += stX; tX += dX; } else { t = tY; side = 1; ei = (stY > 0 ? cy + 1 : cy) * w + cx; code = eN[ei]; u = P.x + t * rdx; cy += stY; tY += dY; }
        let hu = u - Math.floor(u);
        if (nAnim) { const a = (side ? animN : animW).get(ei); if (a) { code = animHit(a, hu); hu = aU; av = aV; } } // an animating door overrides what the edge says
        if (code && code !== E_OPEN && code !== 9) { if (n < 5) { hitT[n] = t; hitU[n] = hu; hitV[n] = av; hitC[n] = code; hitS[n] = side; n++; } if (OPAQUE[code] || n >= 5) break; }
        if (cx < 0 || cy < 0 || cx >= w || cy >= h) break;
      }
      for (let k = n - 1; k >= 0; k--) {
        const t = Math.max(0.02, hitT[k]), tx = tex[lv!.set.edge[hitC[k]]], u = (hitU[k] * TS) | 0;
        const top = horizon - (WALL_H - EYE) * focal / t, bot = horizon + EYE * focal / t, y0 = Math.max(0, Math.ceil(top)), y1 = Math.min(H - 1, Math.floor(bot));
        const lx = P.x + rdx * (t - 0.04), ly = P.y + rdy * (t - 0.04);
        let m = amb + 0.75 / (1 + t * t * 0.22) + (lx >= 0 && ly >= 0 && lx < w && ly < h ? light[((ly * LR) | 0) * lw + ((lx * LR) | 0)] : 0);
        if (m > 1.15) m = 1.15; if (hitS[k]) m *= 0.84;
        const fogK = 1 - Math.exp(-dens * t), ar = fr * fogK, ag = fg * fogK, ab = fb * fogK; m = m * (1 - fogK) * 256; const mr = (m * tr) | 0, mg = (m * tg) | 0, mb = (m * tb) | 0, me = ((1 - fogK) * 256) | 0;
        const stepV = TS / (bot - top), vOff = hitV[k]; let v = (y0 - top) * stepV;
        for (let y = y0, idx = y0 * W + x; y <= y1; y++, idx += W, v += stepV) {
          let vi = (v + vOff) | 0; if (vi >= TS) { if (vOff > 0) break; vi = TS - 1; } // a rising portcullis has nothing below its lifted edge
          const c = tx[vi * TS + u];
          if (c >>> 24 < 128) continue;
          const gl = tx.glow && c >>> 24 === 200;
          let r = (((c & 255) * (gl ? me : mr)) >> 8) + ar, g = ((((c >> 8) & 255) * (gl ? me : mg)) >> 8) + ag, b = ((((c >> 16) & 255) * (gl ? me : mb)) >> 8) + ab;
          if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255;
          pix[idx] = 0xff000000 | (b << 16) | (g << 8) | r; depth[idx] = t;
        }
      }
    }
    if (nAnim) drawLeaves(dirX, dirY, rgtX, rgtY, horizon, amb, dens); // swinging door leaves, which write the depth the billboards test
    // billboards, far to near, tested against the wall depth per pixel (which a swinging leaf also writes)
    const det = 1 / (rgtX * dirY - dirX * rgtY);
    for (const s of lv!.sprites) { const dx = s.x - P.x, dy = s.y - P.y; s.d = det * (-rgtY * dx + rgtX * dy); s.sx = det * (dirY * dx - dirX * dy); }
    lv!.sprites.sort((a, b) => b.d - a.d);
    for (const s of lv!.sprites) {
      if (s.d < 0.15) continue;
      const scr = W / 2 + s.sx! / s.d * focal, sw = s.w * focal / s.d, sh = s.h * focal / s.d, base = horizon + (EYE - s.lift * WALL_H) * focal / s.d, top = base - sh;
      const x0 = Math.max(0, Math.ceil(scr - sw / 2)), x1 = Math.min(W - 1, Math.floor(scr + sw / 2)), y0 = Math.max(0, Math.ceil(top)), y1 = Math.min(H - 1, Math.floor(base));
      if (x0 > x1 || y0 > y1) continue;
      let m = s.bright ? 1 : amb + 0.75 / (1 + s.d * s.d * 0.22) + (light[((s.y * LR) | 0) * lw + ((s.x * LR) | 0)] || 0); if (m > 1.15) m = 1.15;
      const fogK = 1 - Math.exp(-dens * s.d), ar = fr * fogK, ag = fg * fogK, ab = fb * fogK; m = m * (1 - fogK) * 256; const mr = (m * tr) | 0, mg = (m * tg) | 0, mb = (m * tb) | 0;
      for (let x = x0; x <= x1; x++) {
        const u = Math.min(TS - 1, ((x - (scr - sw / 2)) / sw * TS) | 0);
        for (let y = y0, idx = y0 * W + x; y <= y1; y++, idx += W) {
          if (depth[idx] < s.d) continue;
          const c = s.tex[Math.min(TS - 1, ((y - top) / sh * TS) | 0) * TS + u];
          if (c >>> 24 < 128) continue;
          let r = (((c & 255) * mr) >> 8) + ar, g = ((((c >> 8) & 255) * mg) >> 8) + ag, b = ((((c >> 16) & 255) * mb) >> 8) + ab;
          if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255;
          pix[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
        }
      }
    }
    if (fade > 0) { const k = (256 * (1 - fade)) | 0; for (let i = 0; i < pix.length; i++) { const c = pix[i]; pix[i] = 0xff000000 | ((((c >> 16) & 255) * k >> 8) << 16) | ((((c >> 8) & 255) * k >> 8) << 8) | ((c & 255) * k >> 8); } }
    ctx.putImageData(img, 0, 0);
  }
  /** The frame time picks the ripple frame; Reduce motion holds frame 0, which is the plain texture. */
  const rippleNow = () => (reduceMotion ? 0 : ripplePin >= 0 ? ripplePin : Math.floor((clockPin >= 0 ? clockPin : tNow) / RIPPLE_MS) % RIPPLE_N);
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((n) => (n + 0.5) / 16); // 4 by 4 ordered dither thresholds, for a leaf fading out or in
  /** Add the leaf or leaves of one swinging door as segments in the world. a.o is how open it looks (0 closed, 1 open) and a.away the side it turns to. A single
      door hinges at the start of its edge (the west end of a north edge, the north end of a west edge, where the 2D map draws the hinge) and a double door at both
      ends. The hinge slides in by up to PULL as the door opens. At o = 0 a leaf is the whole edge, as the wall pass draws it. Each segment carries its opacity:
      solid until the last FADE of the turn, then down to nothing at 90 degrees, so a door that finishes opening dithers away and one that starts closing dithers in. */
  function leafSegs(out: LeafSeg[], a: Anim) {
    const x = a.x, y = a.y, n = a.side === "n", o = a.o, code = a.code, th = o * Math.PI / 2, c = Math.cos(th), s = Math.sin(th), h = PULL * s, sn = a.away * s;
    const dbl = code === E_DOUBLE, Lf = dbl ? 0.5 - h : 1 - h, fa = Math.min(1, (1 - o) / FADE);
    if (fa <= 0) return;
    const add = (hs: number, dir: number, u0: number, u1: number) => { // hs: the hinge's place along the edge; along is the edge's own axis, across the other one
      const al = hs + dir * Lf * c, ax = n ? x + hs : x, ay = n ? y : y + hs, bx = n ? x + al : x + Lf * sn, by = n ? y + Lf * sn : y + al;
      out.push({ ax, ay, bx, by, u0, u1, code, fa, k: Math.abs(by - ay) / (Math.hypot(bx - ax, by - ay) || 1) });
    };
    add(h, 1, 0, dbl ? 0.5 : 1);
    if (dbl) add(1 - h, -1, 1, 0.5);
  }
  /** Draw the leaves of the doors swinging now, after the walls and before the billboards. Only a door that is animating has leaves; an open door is not drawn.
      Each leaf is a thin textured quad: per screen column the ray meets its segment, and the strip is drawn as the wall pass draws an edge, with the same light and fog
      and a side shade that follows the leaf's direction. A pixel is drawn only where no wall is nearer, and it writes its depth, so the billboards that follow sort
      against the leaf exactly as they sort against walls. Transparent texels (a barred door's gaps) and dithered-out pixels are skipped. It never touches collision, sight or light. */
  function drawLeaves(dirX: number, dirY: number, rgtX: number, rgtY: number, horizon: number, amb: number, dens: number) {
    const segs: LeafSeg[] = [], w = lv!.w, TS = lv!.ts, LR = lv!.lr, lw = w * LR, light = lv!.light, tex = lv!.tex;
    for (const m of [animN, animW]) for (const a of m.values()) if (SWING[a.code]) leafSegs(segs, a);
    if (!segs.length) return;
    const fr = lv!.fog[0], fg = lv!.fog[1], fb = lv!.fog[2], tr = lv!.tint[0], tg = lv!.tint[1], tb = lv!.tint[2], NEAR = 0.02;
    for (const sg of segs) {
      const dxA = sg.ax - P.x, dyA = sg.ay - P.y, dxB = sg.bx - P.x, dyB = sg.by - P.y, fa = sg.fa;
      let dA = dxA * dirX + dyA * dirY, lA = dxA * rgtX + dyA * rgtY, dB = dxB * dirX + dyB * dirY, lB = dxB * rgtX + dyB * rgtY;
      if (dA < NEAR && dB < NEAR) continue; // behind the viewer
      if (dA < NEAR) { const k = (NEAR - dA) / (dB - dA); lA += (lB - lA) * k; dA = NEAR; } else if (dB < NEAR) { const k = (NEAR - dB) / (dA - dB); lB += (lA - lB) * k; dB = NEAR; }
      const xa = W / 2 + lA / dA * focal, xb = W / 2 + lB / dB * focal, x0 = Math.max(0, Math.floor(Math.min(xa, xb)) - 1), x1 = Math.min(W - 1, Math.ceil(Math.max(xa, xb)) + 1);
      if (x0 > x1) continue; // off to the side
      const ex = sg.bx - sg.ax, ey = sg.by - sg.ay, wx = sg.ax - P.x, wy = sg.ay - P.y, tx = tex[lv!.set.edge[sg.code]], shade = 0.84 + 0.16 * sg.k;
      for (let x = x0; x <= x1; x++) {
        const camX = (x + 0.5 - W / 2) / focal, rdx = dirX + rgtX * camX, rdy = dirY + rgtY * camX, den = rdx * ey - rdy * ex;
        if (den > -1e-9 && den < 1e-9) continue;
        const t = (wx * ey - wy * ex) / den, u = (wx * rdy - wy * rdx) / den;
        if (t < NEAR || u < 0 || u >= 1) continue;
        const ui = Math.min(TS - 1, Math.max(0, ((sg.u0 + (sg.u1 - sg.u0) * u) * TS) | 0));
        const top = horizon - (WALL_H - EYE) * focal / t, bot = horizon + EYE * focal / t, y0 = Math.max(0, Math.ceil(top)), y1 = Math.min(H - 1, Math.floor(bot));
        const lx = P.x + rdx * (t - 0.04), ly = P.y + rdy * (t - 0.04);
        let m = amb + 0.75 / (1 + t * t * 0.22) + (lx >= 0 && ly >= 0 && lx < w && ly < lv!.h ? light[((ly * LR) | 0) * lw + ((lx * LR) | 0)] : 0);
        if (m > 1.15) m = 1.15; m *= shade;
        const fogK = 1 - Math.exp(-dens * t), ar = fr * fogK, ag = fg * fogK, ab = fb * fogK; m = m * (1 - fogK) * 256; const mr = (m * tr) | 0, mg = (m * tg) | 0, mb = (m * tb) | 0;
        const stepV = TS / (bot - top); let v = (y0 - top) * stepV, drew = 0;
        for (let y = y0, idx = y0 * W + x; y <= y1; y++, idx += W, v += stepV) {
          if (fa < 1 && fa <= BAYER[(x & 3) | ((y & 3) << 2)]) continue;
          if (depth[idx] < t) continue;
          const c = tx[Math.min(TS - 1, v | 0) * TS + ui];
          if (c >>> 24 < 128) continue;
          let r = (((c & 255) * mr) >> 8) + ar, g = ((((c >> 8) & 255) * mg) >> 8) + ag, b = ((((c >> 16) & 255) * mb) >> 8) + ab;
          if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255;
          pix[idx] = 0xff000000 | (b << 16) | (g << 8) | r; depth[idx] = t; drew++;
        }
        if (drew) { leafPx += drew; if (t < leafNear) leafNear = t; }
      }
    }
  }
  function drawMinimap() {
    const c = mini.getContext("2d")!, S = mini.width, k = S / Math.max(lv!.w, lv!.h);
    c.clearRect(0, 0, S, S);
    if (miniBase) c.drawImage(miniBase, 0, 0, miniBase.width, miniBase.height, 0, 0, lv!.w * k, lv!.h * k);
    const px = P.x * k, py = P.y * k;
    c.fillStyle = "rgba(67,217,232,.25)"; c.beginPath(); c.moveTo(px, py); c.arc(px, py, 26, P.a - FOV / 2, P.a + FOV / 2); c.closePath(); c.fill();
    c.fillStyle = "#43d9e8"; c.strokeStyle = "#06222a"; c.lineWidth = 1.5; c.beginPath();
    c.moveTo(px + Math.cos(P.a) * 7, py + Math.sin(P.a) * 7); c.lineTo(px + Math.cos(P.a + 2.5) * 5, py + Math.sin(P.a + 2.5) * 5); c.lineTo(px + Math.cos(P.a - 2.5) * 5, py + Math.sin(P.a - 2.5) * 5); c.closePath(); c.fill(); c.stroke();
  }
  /** The connector under the player, if any. */
  /** The door on the first edge the player is facing, within arm's reach. */
  function doorAhead() {
    const dx = Math.cos(P.a), dy = Math.sin(P.a), L = lv!.L;
    let cx = Math.floor(P.x), cy = Math.floor(P.y);
    const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, tdx = dx ? Math.abs(1 / dx) : 1e9, tdy = dy ? Math.abs(1 / dy) : 1e9;
    let tx = dx ? (dx > 0 ? cx + 1 - P.x : P.x - cx) * tdx : 1e9, ty = dy ? (dy > 0 ? cy + 1 - P.y : P.y - cy) * tdy : 1e9;
    for (let i = 0; i < 3; i++) {
      const vert = tx < ty, t = vert ? tx : ty;
      if (t > 1.35) return null;
      const e = vert ? getEdge(L, sx > 0 ? cx + 1 : cx, cy, "w") : getEdge(L, cx, sy > 0 ? cy + 1 : cy, "n");
      if (e && !(e.type === "door" && e.variant === "archway")) return e.type === "door" ? { e, dist: t } : null; // an archway has nothing to open: look past it
      if (vert) { cx += sx; tx += tdx; } else { cy += sy; ty += tdy; }
      if (!getCell(L, cx, cy)) return null;
    }
    return null;
  }
  const doorName = (e: Pick<Edge, "variant">) => (e.variant === "portcullis" ? "portcullis" : e.variant === "curtain" ? "curtain" : e.variant + " door");
  function say(text: string) { note = text; noteUntil = performance.now() + 1800; }
  /** Open or close the door ahead. It is a real map edit: it goes through History, so Undo in the editor reverses it. */
  function useDoor(hit: { e: Edge; dist: number }) {
    const e = hit.e;
    if (!levelLive()) return; // never record an edit against a level that is gone or was replaced (interact() reconciles first)
    if (e.state === "locked") { say("Locked " + doorName(e) + ". Unlock it in the editor."); return; }
    if (e.state === "open" && hit.dist < RADIUS + 0.12) { say("Step clear of the doorway to close it."); return; }
    const opening = e.state !== "open", next = makeEdge(e.x, e.y, e.side, "door", opening ? "open" : "closed", e.variant);
    History.exec(map, { t: "edge", L: lv!.L.id, x: e.x, y: e.y, side: e.side, a: Object.assign({}, e), b: next });
    IO.noteChange();
    startDoorAnim(lv!.L.id, e, opening);
    lv = prepare(lv!.L); stale = false; // edges, light through the doorway and the minimap all follow the new state
    try { miniBase = Render2D.renderToCanvas(map, lv.L, Math.max(3, Math.round(160 / Math.max(lv.w, lv.h))), { labels: false, showLight: false }); } catch (err) { /* minimap is optional */ }
  }
  /** E: a door ahead, else the stairs underfoot. If an edit since the last frame left the walker behind, catch up first (the editor may end the walk). */
  function interact() {
    if (!levelLive()) { Editor.syncWalk(); if (!active || !levelLive()) return; }
    const d = doorAhead(); if (d) useDoor(d); else useConnector();
  }
  /** The prepared level is the live level object with the walked id, and no edit has touched it since. */
  const levelLive = () => !!lv && !stale && map.levels[levelIndex] === lv.L && lv.L.id === levelId;
  /** Stepping onto a hazard announces it once, with its trap DC if it has one. */
  function checkHazard() {
    const o = lv!.hazard.get(Math.floor(P.y) * lv!.w + Math.floor(P.x)) || null;
    if (o && o !== lastHazard) {
      const en = CATALOG_BY_ID[o.typeId];
      hudAlert!.textContent = (o.props.label || en.name) + (o.props.trapDC != null ? "  \u00b7  DC " + o.props.trapDC : "") + "  \u00b7  hazard";
      hudAlert!.hidden = false; alertUntil = performance.now() + 2600; fade = Math.max(fade, 0.35);
    }
    lastHazard = o;
    if (!hudAlert!.hidden && performance.now() > alertUntil) hudAlert!.hidden = true;
  }
  function connectorHere() { return lv!.conn.get(Math.floor(P.y) * lv!.w + Math.floor(P.x)) || null; }
  function updateHud() {
    const L = lv!.L, o = connectorHere();
    hudTop.textContent = L.name + "  ·  " + Math.floor(P.x) + ", " + Math.floor(P.y) + "  ·  " + Math.round(fps) + " fps" + (ghost ? "  ·  walking through walls" : passDoors ? "  ·  walking through doors" : "");
    let msg = "";
    const d = doorAhead();
    if (performance.now() < noteUntil) msg = note;
    else if (d) msg = d.e.state === "locked" ? "Locked " + doorName(d.e) : "E  " + (d.e.state === "open" ? "Close " : "Open ") + doorName(d.e);
    else if (o) {
      const name = (CATALOG_BY_ID[o.typeId] || { name: "Connector" }).name, loc = o.props.linkedObjectId ? locateObject(map, o.props.linkedObjectId) : null;
      msg = loc ? "E  " + name + " to " + loc.level.name : name + ": not linked to another level yet";
    }
    checkHazard();
    hudPrompt!.textContent = msg; hudPrompt!.hidden = !msg;
    hudMouse!.hidden = locked || !!dragLook || (mouseMode === "drag" && looked); // follows the pointer lock itself, not a timer
  }
  function useConnector() {
    const o = connectorHere(), loc = o && o.props.linkedObjectId ? locateObject(map, o.props.linkedObjectId) : null;
    if (!loc) return;
    const [ew, eh] = effSize(loc.object);
    loadLevel(map.levels.indexOf(loc.level));
    P.x = loc.object.x + ew / 2; P.y = loc.object.y + eh / 2;
    if (!canStand(P.x, P.y)) { P.x = loc.object.x + 0.5; P.y = loc.object.y + 0.5; }
    P.vx = P.vy = 0; fade = 1;
    Editor.setLevel(levelIndex, true); // the level button on the view names the level being walked
  }
  /** The level button or the Levels panel while walking: walk on level i instead. Stay on the same spot when it has floor there (stairs usually line up),
      otherwise stand at start, which the editor picks with walkStart() on that level. */
  function goToLevel(i: number, start?: WalkStart | null) {
    if (!active || !map.levels[i]) return false;
    if (i === levelIndex) return true;
    loadLevel(i);
    if (!canStand(P.x, P.y) && start) { P.x = start.x; P.y = start.y; P.a = start.angle || 0; }
    P.vx = P.vy = 0; lastHazard = null; fade = 1;
    return true;
  }
  function loadLevel(i: number) {
    levelIndex = i; levelId = map.levels[i].id; stale = false; lv = prepare(map.levels[i]);
    try { miniBase = Render2D.renderToCanvas(map, map.levels[i], Math.max(3, Math.round(160 / Math.max(lv.w, lv.h))), { labels: false, showLight: false }); } catch (e) { miniBase = null; }
  }
  /** The editor's History listener passes every applied op here while walking. An op that can change what the walked level looks like
      or how it collides marks it stale: an op on it, its replacement or removal, a new set of levels, or a map property (the setting). */
  function noteOp(op: Op & { L?: string | null }) {
    if (!active) return;
    if (op.L ? op.L === levelId : op.t === "level" ? op.id === levelId : op.t !== "order") stale = true;
  }
  /** After an edit, undo or redo while walking (Editor.syncWalk calls this from changed()): find the walked level again by its id.
      Returns its index, -1 if it is gone, or -2 if it changed and has no floor left to stand on. A level that only moved in the list
      keeps its picture. One that changed is prepared again; the player stays put if they can stand there, else steps to the nearest open floor. */
  function reconcile() {
    if (!active) return levelIndex;
    const i = map.levels.findIndex((l) => l.id === levelId);
    if (i < 0) return -1;
    levelIndex = i;
    if (stale || lv!.L !== map.levels[i]) {
      loadLevel(i);
      if (!canStand(P.x, P.y)) { const s = nearestOpenFloor(); if (!s) return -2; P.x = s.x; P.y = s.y; P.vx = P.vy = 0; lastHazard = null; }
    }
    return i;
  }
  function frame(now: number) {
    if (!active) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now; tNow = now;
    update(dt);
    const t0 = performance.now();
    render();
    const cost = performance.now() - t0;
    fps += (1 / dt - fps) * 0.08;
    if (adapt) adaptTo(cost, now);
    drawMinimap(); updateHud();
  }
  /** Keep the frame rate up. Only frames drawn by frame() come here; renderOnce() never does, so tests that time frames do not move the step. */
  function adaptTo(cost: number, now: number) {
    if (detail === "normal") { const n = normalSteps.push(cost); if (n >= 0 && n !== resIdx) { resIdx = n; setResolution(); } return; }
    let next: number;
    const fromEntry = !!entry;
    if (entry) { // entry measurement, while the view is held dark: skip 3 warm-up frames, take the median of the next 8, jump to the step that fits
      if (++entry.seen <= 3) return;
      entry.costs.push(cost);
      if (entry.costs.length < 8) return;
      next = entryRung(ladder, resIdx, median(entry.costs)); entry = null; stepper!.reset(next);
    } else next = stepper!.push(cost, now);
    if (next < 0) return;
    const dropped = next < resIdx && !fromEntry;
    if (next !== resIdx) { resIdx = next; setResolution(); }
    // The note follows only a real drop while walking. Entry measurement picks a size during the fade and lowers nothing the DM saw.
    if (detail === "high" && !loweredSaid && dropped) { loweredSaid = true; say("High detail lowered to " + ladder[resIdx] + " rows to keep it smooth"); }
  }
  /** Pick the starting step for the detail level. Needs the view on screen, for its height.
      Normal with adaptation: the step its rule reached earlier in this page, as before High existed (380 rows at first).
      High with adaptation: start at 460 rows and measure, with the view held dark so the jump to the measured step is not seen. */
  function startSteps() {
    ladder = ladderFor(detail, wrap!.getBoundingClientRect().height);
    if (detail === "normal") {
      if (pinRows && adapt) normalSteps.index = stepAtOrBelow(ladder, pinRows);
      resIdx = adapt ? normalSteps.index : stepAtOrBelow(ladder, pinRows || START_ROWS.normal);
      stepper = null; entry = null; return;
    }
    resIdx = stepAtOrBelow(ladder, pinRows || START_ROWS[detail]);
    stepper = adapt ? createStepper({ ladder, index: resIdx }) : null;
    entry = adapt && !pinRows ? { seen: 0, costs: [] } : null; // with adapt and rows both given, start at those rows and let the stepper move from there
    if (entry) fade = 1;
  }

  /* ---------------- input and lifecycle ---------------- */
  function onKey(ev: KeyboardEvent, down: boolean) {
    if (!active) return;
    const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    if (ev.ctrlKey || ev.metaKey) return;
    ev.stopPropagation(); // the editor's shortcuts must not fire while walking
    if (down && (k === "Escape" || k === "Tab")) { ev.preventDefault(); exit(); return; }
    if (down && k === "e" && !ev.repeat) interact();
    if (down && k === "f" && !ev.repeat) passDoors = !passDoors;
    if (down && k === "g" && !ev.repeat) toggleGhost();
    if (down && k === "m" && !ev.repeat) toggleMouse();
    if (k === "q") keys.q_turn = down; else keys[k] = down;
    if (["w", "a", "s", "d", "q", "e", "f", "g", "m", " ", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Shift"].includes(k)) ev.preventDefault();
  }
  const kd = (ev: KeyboardEvent) => onKey(ev, true), ku = (ev: KeyboardEvent) => onKey(ev, false);
  function onMouseMove(ev: MouseEvent) {
    if (!active) return;
    let dx = 0, dy = 0;
    if (locked) { dx = ev.movementX || 0; dy = ev.movementY || 0; } else if (dragLook) { dx = ev.clientX - dragLook.x; dy = ev.clientY - dragLook.y; dragLook = { x: ev.clientX, y: ev.clientY }; looked = true; } else return;
    P.a += dx * 0.0026; P.pitch = clamp(P.pitch - dy * 0.35 * (H / 320), -H * 0.38, H * 0.38);
  }
  function onLockChange() {
    const now = document.pointerLockElement === cv, freed = releasing; releasing = false;
    if (locked && !now && active && !freed) { locked = false; exit(); return; } // the browser uses Esc to release the pointer: treat it as "back to the editor"
    locked = now;
  }
  /** M: turn mouse look off (the cursor comes back and first person stays open) or on again. Hold and drag never captures the pointer. */
  function toggleMouse() {
    if (mouseMode === "drag") { say("Hold and drag is on: drag on the view to look. Mouse lock is in the bar at the bottom."); return; }
    if (!locked) { requestLock(); return; }
    releaseMouse();
  }
  /** Give the pointer back without leaving first person (M, the ? key, or a switch to Hold and drag). */
  function releaseMouse() {
    if (!locked || document.pointerLockElement !== cv) return;
    releasing = true;
    try { document.exitPointerLock(); } catch (e) { releasing = false; }
  }
  /** The mouse mode, from the Walk bar or the saved preference. It takes effect at once; Mouse lock captures the pointer at the next click on the view. */
  function setMouseMode(m: string) {
    mouseMode = m === "lock" ? "lock" : "drag";
    applyMouseText();
    if (mouseMode === "drag") releaseMouse();
  }
  function applyMouseText() {
    if (!hudMouse) return;
    hudMouse.innerHTML = (mouseMode === "drag" ? "Hold the mouse button on the view and drag to look around" : "Click the view to look around with the mouse") + "<small>or turn with the \u2190 \u2192 arrow keys</small>";
    hudHelp.textContent = "Shift run \u00b7 \u2190 \u2192 turn \u00b7 F through doors \u00b7 G through walls" + (mouseMode === "drag" ? "" : " \u00b7 M mouse look off and on");
  }
  function requestLock() { if (!platform.pointerLock.supported) return; try { const p = cv!.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* drag to look still works */ } }
  function build() {
    const stage = document.getElementById("stage");
    wrap = document.createElement("div"); wrap.id = "fpWrap"; wrap.hidden = true;
    wrap.innerHTML = '<canvas id="fp" aria-label="First person view"></canvas><div id="fpTop"></div><canvas id="fpMini" width="170" height="170" aria-label="Minimap"></canvas><div id="fpCross"></div><div id="fpAlert" hidden></div><div id="fpPrompt" hidden></div><div id="fpMouse" hidden></div><div id="fpHelp"></div>'; // the bar on the map (ui.js) shows WASD, E, Esc and ?; fpHelp has the rest
    stage!.append(wrap);
    cv = wrap.querySelector("#fp") as HTMLCanvasElement; applySmooth(); ctx = cv.getContext("2d")!; hudTop = wrap.querySelector("#fpTop") as HTMLDivElement; hudPrompt = wrap.querySelector("#fpPrompt") as HTMLDivElement; hudAlert = wrap.querySelector("#fpAlert") as HTMLDivElement; hudMouse = wrap.querySelector("#fpMouse") as HTMLDivElement; mini = wrap.querySelector("#fpMini") as HTMLCanvasElement;
    hudHelp = wrap.querySelector("#fpHelp") as HTMLDivElement; applyMouseText();
    cv.addEventListener("mousedown", (ev) => { if (!locked) { if (mouseMode === "lock") requestLock(); dragLook = { x: ev.clientX, y: ev.clientY }; } });
    window.addEventListener("mouseup", () => { dragLook = null; });
    window.addEventListener("mousemove", onMouseMove);
    document.addEventListener("pointerlockchange", onLockChange);
    window.addEventListener("resize", () => { if (active) setResolution(); });
  }
  /* ---- Sound in Walk: quiet beds made with the Web Audio API. A browser preference (gridwalk.ambience), off by default, never in the map and never part of a drawn frame.
     Nothing is created until Walk starts with the preference on. The noise comes from a local seeded generator. ---- */
  const AMB_FIRE = new Set(["torch", "brazier", "campfire", "forge", "fireplace", "fire", "bonfire", "lava"]), AMB_WATER = new Set(["water", "shallows"]);
  AMB_FIRE.add("giant_hearth"); // the Giant's hall hearth crackles like the other fires
  const AMB_MIX: Record<string, number> = { drip: 0.5, wind: 0.4, sea: 0.45, fire: 0.6 }, AMB_MASTER = 0.5;
  let ambOn = false, ambVol = 0.5, ambCtx: AudioContext | null = null, ambNodes: { master: GainNode; g: Record<string, GainNode>; buf: AudioBuffer } | null = null, ambTimer: number | ReturnType<typeof setInterval> = 0, ambOff: number | ReturnType<typeof setTimeout> = 0, ambLevel: Prepared | null = null, ambFires: { x: number; y: number }[] = [], ambSeed = 0x5eed1234;
  function ambRnd() { ambSeed = (ambSeed + 0x6d2b79f5) | 0; let t = Math.imul(ambSeed ^ (ambSeed >>> 15), 1 | ambSeed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  /** What each bed should be doing, 0 to 1: drips under a ceiling, wind under open sky, the sea near water or on a coast, crackling near fire (nothing beyond 6 cells). Works with sound off. */
  function ambTargets() {
    const z: Record<string, number> = { drip: 0, wind: 0, sea: 0, fire: 0 };
    if (!active || !lv) return z;
    const open = !!lv.sky, coast = ["coast", "cove"].includes(map.settingId);
    if (open) z.wind = 1; else z.drip = 1;
    if (open || coast) {
      let dw = 99;
      for (let y = Math.max(0, Math.floor(P.y) - 5); y <= Math.min(lv.h - 1, Math.floor(P.y) + 5); y++) for (let x = Math.max(0, Math.floor(P.x) - 5); x <= Math.min(lv.w - 1, Math.floor(P.x) + 5); x++) {
        const c = lv.L.cells[y][x];
        if (c && AMB_WATER.has(c.terrainId)) dw = Math.min(dw, Math.hypot(x + 0.5 - P.x, y + 0.5 - P.y));
      }
      z.sea = Math.max(coast ? 0.5 : 0, dw < 5 ? Math.min(1, (1 - dw / 5) * 1.25) : 0);
    }
    if (ambLevel !== lv) { ambLevel = lv; ambFires = lv.L.objects.filter((o) => AMB_FIRE.has(o.typeId)).map((o) => { const [ew, eh] = effSize(o); return { x: o.x + ew / 2, y: o.y + eh / 2 }; }); }
    let df = 99;
    for (const f of ambFires) df = Math.min(df, Math.hypot(f.x - P.x, f.y - P.y));
    z.fire = df < 6 ? 1 - df / 6 : 0;
    for (const k in z) z[k] = Math.round(z[k] * 1000) / 1000;
    return z;
  }
  function ambBuild() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    const c = new AC(), sr = c.sampleRate, buf = c.createBuffer(1, sr * 2, sr), d = buf.getChannelData(0);
    ambCtx = c;
    for (let i = 0; i < d.length; i++) d[i] = ambRnd() * 2 - 1; // one noise buffer, made once; every bed and burst plays a slice of it
    const master = c.createGain(); master.gain.value = 0; master.connect(c.destination);
    const g: Record<string, GainNode> = {}, mk = (k: string) => { g[k] = c.createGain(); g[k].gain.value = 0; g[k].connect(master); return g[k]; };
    const loop = (type: BiquadFilterType, freq: number, q: number, out: AudioNode) => { const s = c.createBufferSource(), f = c.createBiquadFilter(); s.buffer = buf; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; s.connect(f); f.connect(out); s.start(0, ambRnd() * 1.5); return f; };
    const swell = (hz: number, base: number, depth: number, out: AudioNode) => { const sw = c.createGain(), o = c.createOscillator(), og = c.createGain(); sw.gain.value = base; sw.connect(out); o.frequency.value = hz; og.gain.value = depth; o.connect(og); og.connect(sw.gain); o.start(); return sw; };
    loop("lowpass", 140, 0.7, mk("drip")); // room tone under the drips
    loop("lowpass", 500, 0.9, swell(0.07, 0.65, 0.35, mk("wind")));
    loop("lowpass", 900, 0.6, swell(0.11, 0.5, 0.45, mk("sea")));
    const hiss = c.createGain(); hiss.gain.value = 0.08; hiss.connect(mk("fire")); loop("bandpass", 600, 0.5, hiss);
    ambNodes = { master, g, buf };
    return true;
  }
  /** One short filtered noise burst: a drip, or a crackle. */
  function ambBurst(out: AudioNode, when: number, type: BiquadFilterType, freq: number, q: number, dur: number, peak: number) {
    // ambCtx is set: ambBurst is only called from ambTick, which runs while the context exists
    const c = ambCtx!, s = c.createBufferSource(), f = c.createBiquadFilter(), e = c.createGain();
    s.buffer = ambNodes!.buf; f.type = type; f.frequency.value = freq; f.Q.value = q;
    e.gain.setValueAtTime(0, when); e.gain.linearRampToValueAtTime(peak, when + 0.002); e.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    s.connect(f); f.connect(e); e.connect(out); s.start(when, ambRnd() * 1.5, dur + 0.05); s.stop(when + dur + 0.05);
  }
  /** A few times a second, not every frame: move each bed toward its target (smoothed, so nothing clicks) and sprinkle new drips and crackles. */
  function ambTick() {
    if (!ambNodes || !active) return;
    // ambBuild() sets ambCtx and ambNodes together, so ambCtx is set once ambNodes is
    const t = ambTargets(), c = ambCtx!, g = ambNodes.g;
    for (const k in g) g[k].gain.setTargetAtTime(t[k] * AMB_MIX[k], c.currentTime, 0.4);
    if (c.state !== "running") return;
    const now = c.currentTime;
    if (t.drip > 0.05 && ambRnd() < 0.2) ambBurst(g.drip, now + ambRnd() * 0.25, "bandpass", 1500 + ambRnd() * 2500, 8, 0.045, 0.9);
    if (t.fire > 0.03 && ambRnd() < 0.25 + t.fire * 0.5) for (let n = 1 + (ambRnd() < t.fire * 0.5 ? 1 : 0); n > 0; n--) ambBurst(g.fire, now + ambRnd() * 0.25, "highpass", 1200 + ambRnd() * 2000, 0.7, 0.01 + ambRnd() * 0.03, 0.5 + ambRnd() * 0.5);
  }
  /** Start or continue sound. Only when the preference is on, Walk is open and the page is showing. Walk starts from a key press or click, which browsers accept as a gesture. */
  function ambResume() {
    if (!ambOn || !active || document.hidden) return;
    clearTimeout(ambOff);
    try {
      if (!ambCtx && !ambBuild()) return;
      if (ambCtx!.state !== "running") { const p = ambCtx!.resume(); if (p && p.catch) p.catch(() => {}); }
      ambNodes!.master.gain.setTargetAtTime(ambVol * AMB_MASTER, ambCtx!.currentTime, 0.15);
      ambTick(); clearInterval(ambTimer); ambTimer = setInterval(ambTick, 250);
    } catch (e) { if (window.console) console.warn("Sound could not start.", e); }
  }
  /** Fade out, then suspend, so leaving Walk or hiding the page costs nothing. */
  function ambQuiet() {
    clearInterval(ambTimer); ambTimer = 0; clearTimeout(ambOff);
    if (!ambCtx) return;
    try { ambNodes!.master.gain.setTargetAtTime(0, ambCtx.currentTime, 0.08); ambOff = setTimeout(() => { try { ambCtx!.suspend(); } catch (e) { /* ignore */ } }, 350); } catch (e) { /* ignore */ }
  }
  /** The UI calls this at start-up and when the preference changes. on: sound in Walk; volume: 0 to 100. */
  function setAmbience(on: boolean, volume?: number | string | null) {
    if (volume != null) ambVol = Math.max(0, Math.min(100, Number(volume) || 0)) / 100;
    ambOn = !!on;
    if (active) { if (ambOn) ambResume(); else ambQuiet(); }
  }
  document.addEventListener("visibilitychange", () => { if (!active) return; if (document.hidden) ambQuiet(); else ambResume(); });
  function enter(m: GridMap, index: number, start: WalkStart) {
    try {
      if (!wrap) build();
      map = m; texSets = new Map(); // textures follow the map's current setting
      tNow = performance.now(); anims.length = 0;
      loadLevel(index);
      P.x = start.x; P.y = start.y; P.a = start.angle || 0; P.pitch = 0; P.vx = P.vy = 0; fade = 0.6; looked = false;
      for (const k of Object.keys(keys)) keys[k] = false;
      wrap!.hidden = false; active = true;
      ambResume();
      startSteps(); setResolution();
      window.addEventListener("keydown", kd, true); window.addEventListener("keyup", ku, true);
      if (mouseMode === "lock") requestLock();
      last = performance.now(); raf = requestAnimationFrame(frame);
      return true;
    } catch (e) { active = false; if (wrap) wrap.hidden = true; if (window.console) console.error(e); return false; }
  }
  function exit() {
    if (!active) return;
    active = false; cancelAnimationFrame(raf);
    window.removeEventListener("keydown", kd, true); window.removeEventListener("keyup", ku, true);
    if (document.pointerLockElement === cv) { locked = false; try { document.exitPointerLock(); } catch (e) { /* ignore */ } }
    locked = false; wrap!.hidden = true; ambQuiet();
    const i = map.levels.findIndex((l) => l.id === levelId); // the walked level may have moved or gone: never hand the editor a stale index
    Editor.leaveFirstPerson(i >= 0 ? { levelIndex: i, x: P.x, y: P.y } : null);
  }

  /** A sprite as a canvas, for the catalog and for tests: 64 px (Normal) unless size asks for 128 (High), whatever the detail level. */
  function spriteCanvas(typeId: string, size?: number) { const S = size || T, cv = document.createElement("canvas"); cv.width = cv.height = S; cv.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(spriteFor(SPRITES[typeId] ? typeId : "unknown", S).buffer.slice(0)), S, S), 0, 0); return cv; }
  /** A sprite drawn fresh into a context, pw by ph pixels from its top left (the standee sheet, #37). The texture is square and a creature's drawing is squeezed across it
      (see sprite3d.w), so width and height scale apart: the panel's own shape undoes the squeeze. Nothing is cached. */
  function drawSprite(c: Ctx, typeId: string, pw: number, ph: number) { c.save(); c.scale(pw / T, ph / T); (SPRITES[typeId] || SPRITES.unknown)(c, null); c.restore(); }
  /** Reduce motion on: flicker holds at its mean and doors snap. The UI calls this at start-up and when the setting changes. */
  function setReduceMotion(on: boolean) { reduceMotion = !!on; if (reduceMotion) anims.length = 0; if (lv) { lv.isStatic = false; applyLight(lv); } }
  /** First-person detail: "normal" (today's four steps) or "high". opts.adapt (default true) lets the step follow the frame cost; opts.rows pins an
      exact row count and turns adaptation off unless opts.adapt says otherwise. The UI calls this at start-up and when the setting changes; tests pin
      rows so screenshots do not depend on machine speed. It applies at once in first person, otherwise at the next entry, and lasts until called again. */
  function setDetail(level: string, opts?: { adapt?: boolean; rows?: number }) {
    const o = opts || {};
    detail = level === "normal" ? "normal" : "high";
    // @ts-expect-error o.rows may be undefined; undefined > 0 is false, so Math.round never sees it
    pinRows = o.rows > 0 ? Math.round(o.rows) : 0;
    adapt = o.adapt != null ? !!o.adapt : !pinRows;
    if (active) {
      // Textures and light resolution belong to the detail level, so a level change rebuilds the level being walked. The player stays where they are.
      if (lv && (lv.ts !== texSizeNow() || lv.lr !== lightResNow())) loadLevel(levelIndex);
      startSteps(); setResolution();
    }
  }
  /** Smooth scaling: blend the stretched pixels (image-rendering auto) instead of keeping them crisp (pixelated, the default). */
  function setSmooth(on: boolean) { smooth = !!on; applySmooth(); }
  function applySmooth() { if (cv) cv.style.imageRendering = smooth ? "auto" : "pixelated"; }
  /** Test hook: the light sample at a map position, as last computed (each drawn frame recomputes it, and turning reduced motion on or off recomputes it at once). */
  function lightAt(x: number, y: number) { if (!lv || x < 0 || y < 0 || x >= lv.w || y >= lv.h) return 0; const LR = lv.lr; return lv.light[((y * LR) | 0) * lv.w * LR + ((x * LR) | 0)]; }
  /** Test hook: hold the water ripple on one frame (0 is the plain texture), or pass null to follow the frame time again. Reduce motion still wins. */
  function pinRipple(n?: number | null) { ripplePin = n == null ? -1 : Math.max(0, Math.min(RIPPLE_N - 1, n | 0)); }
  /** Test hook: hold the clock that torch flicker and the ripple read at one time in ms (door animations keep the real clock), or pass null to follow the frame time again. Screenshots that must match between runs pin it. */
  function pinClock(ms?: number | null) { clockPin = ms == null ? -1 : Math.max(0, +ms || 0); if (lv) lv.isStatic = false; }
  /** Test hook: the door animations still running, with progress from 0 to 1 and, for a swinging door, the side its leaf turns to (away: +1 south or east, -1 north or west). */
  function doorAnims() { const now = performance.now(); return anims.filter((a) => animP(a, now) < 1).map((a) => ({ key: a.key, opening: a.opening, progress: +animP(a, now).toFixed(3), away: a.away })); }
  // Test hooks: only scripts/fp-ab.cjs calls these two (freeze the entry fade; pin Normal's row count by RES for a build that has no setDetail()).
  const __abPrep = () => { fade = 0; };
  const __abRows = (rows: number) => { if (typeof RES !== "undefined" && RES.indexOf(rows) >= 0) { resIdx = RES.indexOf(rows); setResolution(); return true; } return false; };
  // Test hooks for e2e/editor-fp-detail.cjs (X-9, High-texture parity): they hash textures and draw nothing. __ts hashes the textures of one setting at one size (FNV-1a over
  // the pixels, per edge, floor and ceiling texture); __sets64 hashes every setting's 64 px set, ripple frames included; __noTexDetail(true) clears the texture cache and forces the
  // High-only detail stream off for the textures made from then on, which is what Normal and the 128 px fallback get. A build made by minifying keeps these names, so the check runs on the Vite build too.
  const __hash = (u: Uint32Array) => { let h = 2166136261 >>> 0; for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619) >>> 0; return h; };
  const __ts = (id: string, size: number) => { const s = textureSet(getSetting(id), size), e = (n: number) => __hash(s.list[s.edge[n]]); return { wall: e(E_WALL), wood: e(E_WOOD), iron: e(E_IRON), double: e(E_DOUBLE), port: e(E_PORT), window: e(E_WINDOW), arch: e(E_ARCH), stained: e(E_STAINED), curtain: e(E_CURTAIN), stone: __hash(s.list[s.floor.stone]), planks: __hash(s.list[s.floor.wood_planks]), ceil: __hash(s.list[s.ceil]), cobble: __hash(s.list[s.floor.cobblestone]), water: __hash(s.list[s.floor.water]), grass: __hash(s.list[s.floor.grass]) }; };
  const __sets64 = () => { const out: Record<string, string> = {}; for (const st of SETTINGS) { const s = textureSet(st, 64), rip: string[] = []; for (const fr of s.ripple.values()) rip.push(fr.map((u) => __hash(u).toString(16)).join(".")); out[st.settingId] = s.list.map((t) => __hash(t).toString(16) + (t.glow ? "g" : "")).join(" ") + " | " + rip.join(" "); } return out; };
  const __sets128 = () => { const out: Record<string, string> = {}; for (const st of SETTINGS) { const s = textureSet(st, 128), rip: string[] = []; for (const fr of s.ripple.values()) rip.push(fr.map((u) => __hash(u).toString(16)).join(".")); out[st.settingId] = s.list.map((t) => __hash(t).toString(16) + (t.glow ? "g" : "")).join(" ") + " | " + rip.join(" "); } return out; };
  const __noTexDetail = (on: boolean) => { noTexDetail = !!on; texSets.clear(); };
  return { enter, exit, __abPrep, __abRows, __ts, __sets64, __sets128, __noTexDetail, setReduceMotion, setDetail, setSmooth, setAmbience, lightAt, doorAnims, pinRipple, pinClock, spriteCanvas, drawSprite, hasSprite: (typeId: string) => !!SPRITES[typeId], isActive: () => active,
    setMouseMode, releaseMouse, goToLevel, noteOp, reconcile, walked: () => (active && lv ? { id: levelId!, name: lv.L.name } : null),
    stepper: createStepper, legacyStepper: createLegacyStepper, entryRung, ladderFor, // pure step logic, for tests
    debug: () => ({ W, H, fps, x: P.x, y: P.y, a: P.a, level: levelIndex, levelId, stale, sprites: lv ? lv.sprites.length : 0, locked, mouse: mouseMode, ghost, passDoors, detail, adapt, smooth, ladder: ladder.slice(), rows: pinRows, fade, measuring: !!entry, ambience: { on: ambOn, state: ambCtx ? ambCtx.state : "none", beds: ambTargets() },
      texSize: active && lv ? lv.ts : texSizeNow(), lightRes: active && lv ? lv.lr : lightResNow(), leaves: { px: leafPx, near: leafNear } }), poke: (o: Partial<typeof P>) => Object.assign(P, o), canStand: (x: number, y: number) => canStand(x, y), renderOnce: () => { const t = performance.now(); tNow = t; render(); return performance.now() - t; }, use: () => useConnector(), interact: () => interact(), doorAhead: () => { const d = doorAhead(); return d ? Object.assign({ dist: d.dist }, d.e) : null; }, hud: () => ({ prompt: hudPrompt!.hidden ? "" : hudPrompt!.textContent, alert: hudAlert!.hidden ? "" : hudAlert!.textContent }) };
})();

export { Raycaster };
