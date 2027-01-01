import { fenceBoxes, GATE_AT, isFence, isGate, lowName } from "../core/fences";
import { variantOf } from "../core/variants";
import { CATALOG, CATALOG_BY_ID, SETTINGS, TERRAINS, castRay, clamp, effSize, flicker, getCell, getEdge, getSetting, locateObject, makeEdge } from "../core/model";
import { History } from "../core/history";
import { Render2D } from "./render2d";
import { Editor } from "./editor";
import { IO } from "./io";
import { platform } from "../platform/index";
import type { Edge, EdgeSide, GridMap, Level, MapObject, ObjectProps, Op, Setting } from "../core/types";
import type { Painter, RaycasterApi, WalkStart } from "./types";
import type { Ctx, KName, Prepared, Rand, Tex, TexFn, TexSet } from "./fp-shared";
import { BLOCKS, E_ARCH, E_BARRED, E_CURTAIN, E_DOUBLE, E_FENCE, E_GATE, E_IRON, E_LOCKED, E_OPEN, E_PORT, E_SECRET, E_SLIT, E_STAINED, E_WALL, E_WINDOW, E_WOOD, FIRE, FLICKER, FOV, IS_DOOR, RADIUS, RES, RIPPLE_IDS, RIPPLE_N, T, WALL_H, mixc } from "./fp-shared";
import { P, W, H, anims, animOpen, animP, applyLight, fade, leafNear, leafPx, lv, reduceMotion, render, allocFrame, setClockPin, setCtx, setFade, setFocal, setLv, setReduceMotionOn, setRipplePin, setTNow, setViewSize } from "./fp-render";
import { PAPER_SPRITES, SPRITES, paintSprite, pg } from "./sprites";

/** The options a texture generator reads. GEN_OF and FLOOR_OF hold them as literals, and each generator reads the few it knows. */
interface GenOpts { rows?: number; cols?: number; offset?: number; band?: number; moss?: number; h?: number; beams?: number; n?: number; s?: number; d?: string; peb?: number; pr?: number; gn?: number; bed?: number; soil?: number; inlay?: string; rough?: number; crack?: number }
/** One generator of GEN: colours a and b, the texture's seeded stream r, options o, the detail stream h, and sf for a ceiling. */
type GenFn = (c: Ctx, a: string, b: string, r: Rand, o: GenOpts, h?: Rand | null, sf?: boolean) => void;
/** One ground kind of HI_NOISE: the High-only detail of GEN.noise. */
type NoiseFn = (c: Ctx, h: Rand, o: GenOpts, sf?: boolean) => void;
/** A glow layer: painted on its own canvas, then stored as texels with alpha 200. */
type GlowFn = (c: Ctx) => void;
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
  const TEX_SIZE = { normal: 64, high: 128 }, LIGHT_RES = { normal: 2, high: 4 };
  let hiTexFailed = false; // set once if 128 px textures could not be made; High then uses 64 px textures for the rest of the page session
  let active = false, map: GridMap = null!, levelIndex = 0, texSets = new Map<string, TexSet>(); // map: set by enter() before anything reads it
  // The walked level is known by its id. Levels can move in the list or go away (an edit, undo or redo while walking), so levelIndex
  // is only where that id was last found; reconcile() finds it again after every edit. stale: an edit touched the walked level since it was prepared.
  let levelId: string | null = null, stale = false; // levelId: set by loadLevel(), together with lv
  // Motion state lives out here, not in lv, so the prepare() rebuild after a door toggle does not drop it.
  let wrap: HTMLDivElement | null = null, cv: HTMLCanvasElement | null = null, hudTop: HTMLDivElement = null!, hudPrompt: HTMLDivElement | null = null, mini: HTMLCanvasElement = null!, miniBase: HTMLCanvasElement | null = null; // hudTop, hudPrompt, mini: set by build()
  let resIdx = 2; // resIdx: the step of the ladder below that the view is drawn at
  const keys: Record<string, boolean> = {};
  let locked = false, passDoors = false, ghost = false, releasing = false, hudMouse: HTMLDivElement | null = null, raf = 0, last = 0, fps = 60, dragLook: { x: number; y: number } | null = null, alertUntil = 0, lastHazard: MapObject | null = null, note = "", noteUntil = 0, hudAlert: HTMLDivElement | null = null; // hudAlert: set by build()
  // Mouse look: "drag" (hold a button on the view and drag; no capture; the default since 2026-12-11) or "lock" (the pointer is captured). A browser
  // preference (gridwalk.fpMouse) that the Walk bar sets, never map data. looked: a drag has turned the view since this walk began.
  let mouseMode: "drag" | "lock" = "drag", looked = false, hudHelp: HTMLDivElement = null!; // hudHelp: set by build(), just before applyMouseText() reads it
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
  // The versions of the timber wall's plaster crack (GenOpts.crack): down the left panel, none, low on the right panel, and high on the right panel.
  const CRACKS: ([number, number, number, number, number] | null)[] = [[8, 14, 8, 3, 12], null, [38, 6, 30, 2, 9], [48, 8, 8, 2, 8]];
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
        const ck = CRACKS[o.crack || 0]; // where the crack starts, how far that may move, and its steps
        if (ck) {
          let cx = q2(ck[0] + h() * ck[1]), cy = ck[2]; c.strokeStyle = "rgba(0,0,0,.14)"; c.lineWidth = 0.5; c.beginPath(); c.moveTo(cx, cy);
          for (let i = 0; i < ck[3]; i++) { cx += (h() - 0.5) * 4; cy += ck[4]; c.lineTo(cx, cy); }
          c.stroke();
        }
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
  function genTex(spec: string, colors: string[], seed: number, soft?: boolean, crack?: number): TexFn { // soft: a ceiling, which takes the High-only detail in a broad, faint form (#45 part 2)
    const [kind, o] = GEN_OF[spec] || ["noise", {}], r = prng(seed);
    return (c, h) => GEN[kind](c, colors[0], colors[1], r, crack ? { ...o, crack } : o, h, soft);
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
  /** A texture at half size: each texel is the mean of the four it covers. A texel stays see-through unless at least two of the four are drawn, and glows when at least two glow,
      so the holes in a gate keep their size and a far fungus still glows. */
  function halve(t: Tex): Tex {
    const S = Math.sqrt(t.length), h = S >> 1, out: Tex = new Uint32Array(h * h), glows = !!t.glow; if (glows) out.glow = true;
    for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) { // no array and no closure for a texel: High makes these copies while the view waits
      const i = y * 2 * S + x * 2, p = t[i], q = t[i + 1], u = t[i + S], v = t[i + S + 1];
      if (!glows && (p & q & u & v) < 0) { // all four drawn, which is nearly every texel: add red and blue in one number
        const rb = (p & 0xff00ff) + (q & 0xff00ff) + (u & 0xff00ff) + (v & 0xff00ff), gs = (p & 0xff00) + (q & 0xff00) + (u & 0xff00) + (v & 0xff00);
        out[y * h + x] = (0xff000000 | ((rb >>> 2) & 0xff00ff) | ((gs >>> 2) & 0xff00)) >>> 0; continue;
      }
      let n = 0, r = 0, g = 0, b = 0, gn = 0, gr = 0, gg = 0, gb = 0;
      for (let k = 0; k < 4; k++) {
        const c = k === 0 ? p : k === 1 ? q : k === 2 ? u : v, a = c >>> 24; if (a < 128) continue;
        const cr = c & 255, cg = (c >> 8) & 255, cb = (c >> 16) & 255;
        n++; r += cr; g += cg; b += cb; if (glows && a === 200) { gn++; gr += cr; gg += cg; gb += cb; }
      }
      // a texel half on a glow is dimmer (the rest counts at 0.4, as rock in a dim cave), so far fungus does not look larger
      out[y * h + x] = gn > 1 ? ((200 << 24) | (((gb + (b - gb) * 0.4) / n) << 16) | (((gg + (g - gg) * 0.4) / n) << 8) | ((gr + (r - gr) * 0.4) / n)) >>> 0 : n > 1 ? ((255 << 24) | ((b / n) << 16) | ((g / n) << 8) | (r / n)) >>> 0 : 0;
    }
    return out;
  }
  const smallOf = new WeakMap<Tex, Tex[]>(); // the smaller copies of a texture, made once: [itself, half size, quarter size]
  function shrink(t: Tex): Tex[] { let s = smallOf.get(t); if (!s) { const half = halve(t); s = [t, half, halve(half)]; smallOf.set(t, s); } return s; }
  // The stamped floors of the level prepared last. A door or an Undo prepares the whole level again, and a stamp and its copies cost much to make. The key is the square and
  // all of the object, and `under` must be the very texture it was stamped on. Each prepare() keeps only what it used, so the map never outgrows one level.
  let stamps = new Map<string, { under: Tex; tex: Tex }>();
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
    s = { list, edge: [] as number[], floor: Object.create(null), sky: t3.ceiling.gen === "sky" ? t3.ceiling.colors : null } as TexSet; // ceil and ripple are set below, before anything reads them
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
        for (let x = 4; x < T; x += 12) { c.fillStyle = "rgba(0,0,0,.18)"; c.fillRect(x + 3, 0, 1, T); c.fillStyle = "rgba(255,255,255,.1)"; c.fillRect(x + 1, 0, 1, T); } // the shade is a whole unit wide: at half a unit it came and went on far gates (#180)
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
        c.fillStyle = "rgba(255,255,255,.07)"; for (let x = 1; x < T; x += 4) c.fillRect(x, T - 5, 2, 1); // a whole unit high and faint: at half a unit the hem flickered as the player walked up to it (#180)
        c.restore();
      }
    }, 8, 42);
    s.edge[E_ARCH] = add((c, h) => { // a stone arch: the opening is clear to the floor
      wall2(c, h);
      if (h) { // High: a narrow stone frame round the opening, wedge stones in the arch and courses in the jambs. The joints run from the opening to the frame's outer edge and stop
        // there: a line that ended in the open wall read as a crack (#180). Drawn before the cut, so the opening stays clear.
        c.save();
        c.strokeStyle = "rgba(255,255,255,.1)"; c.lineWidth = 2.5; c.beginPath(); c.moveTo(8.25, T); c.lineTo(8.25, 26); c.arc(32, 26, 23.75, Math.PI, 0); c.lineTo(55.75, T); c.stroke(); // no dark line round it: that flickered as the player moved
        c.strokeStyle = "rgba(0,0,0,.16)"; c.lineWidth = 1;
        for (let k = 1; k < 10; k++) {
          if (k === 5) continue;
          const an = Math.PI * (1 + k / 10), cs = Math.cos(an), sn = Math.sin(an);
          c.beginPath(); c.moveTo(32 + 21.5 * cs, 26 + 21.5 * sn); c.lineTo(32 + 25 * cs, 26 + 25 * sn); c.stroke();
        }
        // The courses fall on the wall's own rows of blocks. A wall with no rows (timber, rock, trees) has a course every 8 units.
        const [kind, o] = GEN_OF[t3.wall.gen] || ["noise", {}], rows = kind === "blocks" ? o.rows || 4 : kind === "hall" ? 3 : 8;
        c.fillStyle = "rgba(0,0,0,.16)";
        for (let k = 1; k < rows; k++) { const y = q2(k * T / rows - 0.5); if (y > 27) { c.fillRect(7, y, 4, 1); c.fillRect(53, y, 4, 1); } }
        c.restore();
      }
      const arch = (c2: Ctx) => { c2.beginPath(); c2.moveTo(11, T); c2.lineTo(11, 26); c2.arc(32, 26, 21, Math.PI, 0); c2.lineTo(53, T); c2.closePath(); };
      cut(c, arch);
      c.save(); arch(c); c.strokeStyle = "rgba(0,0,0,.5)"; c.lineWidth = 3; c.stroke(); c.restore();
      c.save(); c.beginPath(); c.arc(32, 26, 22.5, Math.PI * 1.05, Math.PI * 1.95); c.strokeStyle = "rgba(255,255,255,.18)"; c.lineWidth = 1; c.stroke(); c.restore();
      c.fillStyle = "rgba(0,0,0,.3)"; c.fillRect(31, 1, 2, 4); // the keystone's joint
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
    // High: every wall cell shares one texture, so a crack in the plaster showed again on every cell (#180). A timber wall gets a version for each entry of CRACKS, alike but for the crack.
    if (size > T && t3.wall.gen === "timber_frame") s.cracks = CRACKS.map((_, i) => (i ? add(genTex(t3.wall.gen, t3.wall.colors, 11, false, i), 14, 1, wallGlow) : s!.edge[E_WALL]));
    texSets.set(key, s);
    return s;
  }

  const FULLBRIGHT: Record<string, number> = { torch: 1, brazier: 1, campfire: 1, lantern: 1, portal: 1, forge: 1, note_pin: 1, monster_spawn: 1, treasure: 1, fire: 1, candles: 1, street_lamp: 1, bonfire: 1, crystal: 1, mushrooms: 1, fireplace: 1, shrine: 1, npc: 1, boss: 1, objective: 1 };
  Object.setPrototypeOf(FULLBRIGHT, null); // a file can name any word as a kind, so no table looked up by kind has a prototype
  const FLOAT: Record<string, number> = { note_pin: 0.5, monster_spawn: 0.45, treasure: 0.45, npc: 0.45, boss: 0.45, objective: 0.45 };
  Object.setPrototypeOf(FLOAT, null);
  // One pair of lines per lane; a lane edits only its own.
  // #96 lane C (nine new settings)
  Object.assign(FULLBRIGHT, { candelabra: 1, giant_hearth: 1, moonbloom: 1, wisp_light: 1, great_lamp: 1 });
  Object.assign(FLOAT, { floating_rock: 0.4, wisp_light: 0.5 });
  Object.assign(FLICKER, { giant_hearth: FIRE, candelabra: FIRE }); // lit objects flicker like the other fires
  // #46 lane B (objects for existing settings)
  Object.assign(FULLBRIGHT, { signal_fire: 1, crystal_ball: 1, specimen_tank: 1 });
  Object.assign(FULLBRIGHT, { shelf_fungus: 1 }); // the cave pack
  Object.assign(FLOAT, {});
  Object.assign(FLICKER, { signal_fire: FIRE });
  const spriteTex = new Map<string, Tex>(); // keyed by type, choice of colour and pixel size
  function spriteFor(o: { typeId: string; props?: Partial<ObjectProps> }, size?: number): Tex {
    const typeId = SPRITES[o.typeId] ? o.typeId : "unknown", v = variantOf(o), S = size || T, key = typeId + (v ? "~" + v.id : "") + "@" + S;
    let t = spriteTex.get(key);
    if (!t) { t = texFrom(paintSprite(SPRITES[typeId], v), 8, typeId.length * 13, null, S); spriteTex.set(key, t); }
    return t;
  }

  /** The surface of a fence, one square of it to a texture. The wood's and the iron's grain runs along a rail; an upright piece turns it. */
  const FENCE_FACES: Record<string, TexFn> = {
    fence(c) { const r = prng(41); c.fillStyle = "#a37a4b"; c.fillRect(0, 0, T, T); for (let y = 0; y < T; y += 2) { c.fillStyle = r() < 0.5 ? "rgba(58,34,12," + (0.08 + r() * 0.24) + ")" : "rgba(255,226,178," + (0.05 + r() * 0.14) + ")"; c.fillRect(0, y, T, 1 + r()); } },
    railing(c) { const r = prng(43); c.fillStyle = "#59616c"; c.fillRect(0, 0, T, T); for (let i = 0; i < 40; i++) { c.fillStyle = r() < 0.5 ? "rgba(0,0,0,.16)" : "rgba(255,255,255,.12)"; c.fillRect(r() * T, r() * T, 5 + r() * 14, 1); } },
    lock(c) { c.fillStyle = "#c9a227"; c.fillRect(0, 0, T, T); }, // on a locked gate
    hedge(c) { leafFace(c, 47, ["#1f4d27", "#2a6433", "#367a41", "#458b4e"], 620); },
    rock(c, h) { genTex("cliff", ["#8a8782", "#55524d"], 11)(c, h); }, // no fence: the rock under an open edge (rim, in prepareAt)
    hedge_top(c) { leafFace(c, 53, ["#275f30", "#33773d", "#43894c", "#549b5b"], 620); },
  };
  /** Leaves in four greens, the darkest first, over a dark ground. A leaf that crosses the border is drawn again on the other side, so the texture joins itself. */
  function leafFace(c: Ctx, seed: number, greens: string[], n: number) {
    const r = prng(seed); c.fillStyle = "#17391d"; c.fillRect(0, 0, T, T);
    for (let i = 0; i < n; i++) {
      const x = r() * T, y = r() * T, a = r() * Math.PI, l = 1.4 + r() * 1.3; c.fillStyle = greens[Math.min(3, (i * 4 / n + r() * 1.2) | 0)];
      for (const ox of [-T, 0, T]) for (const oy of [-T, 0, T]) if (x + ox > -4 && x + ox < T + 4 && y + oy > -4 && y + oy < T + 4) { c.beginPath(); c.ellipse(x + ox, y + oy, l, l * 0.55, a, 0, 7); c.fill(); }
    }
  }
  /** Settings whose walls are not fit for the rock under an open edge: built of timber, papered, or trees. They get plain rock there, and any other setting its own wall. A ship keeps its planks, which make its hull. */
  const NO_ROCK = new Set(["timber_frame", "planks_v", "wallpaper", "thicket"]);
  const fenceTexs = new Map<string, Tex>(); // keyed by name and pixel size
  function fenceTex(name: string, size: number): Tex {
    const key = name + "@" + size; let t = fenceTexs.get(key);
    if (!t) { t = texFrom(FENCE_FACES[name], 10, 40 + name.length, null, size, name === "rock"); fenceTexs.set(key, t); }
    return t;
  }

  /* ---------------- level preparation ---------------- */
  function edgeCode(e: Pick<Edge, "type" | "state" | "variant">) {
    if (e.type === "wall") return E_WALL;
    if (e.type === "secret") return E_SECRET;
    if (isFence(e)) return E_FENCE;
    if (e.type === "window") return e.variant === "slit" ? E_SLIT : e.variant === "stained" ? E_STAINED : E_WINDOW;
    if (e.variant === "archway") return E_ARCH; // always open, but it has a stone frame to draw
    if (e.state === "open") return E_OPEN;
    if (isGate(e)) return e.state === "locked" ? E_FENCE : E_GATE;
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
      light: new Float32Array(w * LR * h * LR), base: new Float32Array(w * LR * h * LR), flick: [], isStatic: false, sprites: [], fences: [], conn: new Map(), hazard: new Map(), rim: -1,
      sky: (L.lighting.openSky != null ? L.lighting.openSky : !!ts.sky) ? (ts.sky || setting.textures3d.sky || ["#86aed4", "#d3e2ee"]) : null,
      amb: L.lighting.ambient != null ? L.lighting.ambient : setting.lighting.ambient, tint: setting.lighting.tint || [1, 1, 1],
      fog: Render2D.rgbOf(L.lighting.fogColor || setting.lighting.fogColor), dens: L.lighting.fogDensity != null ? L.lighting.fogDensity : setting.lighting.fogDensity };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = L.cells[y][x]; if (c) v.floor[y * w + x] = ts.floor[c.terrainId] != null ? ts.floor[c.terrainId] : ts.floor.stone; }
    for (const e of L.edges) { if (e.side === "n") v.eN[e.y * w + e.x] = edgeCode(e); else v.eW[e.y * (w + 1) + e.x] = edgeCode(e); }
    v.rip = []; for (const [idx, frames] of ts.ripple) if (v.floor.includes(idx)) v.rip.push({ idx, frames });
    const isFloor = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && v.floor[y * w + x] >= 0, open = L.lighting.openEdges === true;
    if (!open) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // floor that meets empty space gets an implicit wall, unless the level has open edges
      if (!isFloor(x, y)) continue;
      if (!isFloor(x, y - 1) && !v.eN[y * w + x]) v.eN[y * w + x] = E_WALL;
      if (!isFloor(x, y + 1) && !v.eN[(y + 1) * w + x]) v.eN[(y + 1) * w + x] = E_WALL;
      if (!isFloor(x - 1, y) && !v.eW[y * (w + 1) + x]) v.eW[y * (w + 1) + x] = E_WALL;
      if (!isFloor(x + 1, y) && !v.eW[y * (w + 1) + x + 1]) v.eW[y * (w + 1) + x + 1] = E_WALL;
    }
    const dc = document.createElement("canvas"); dc.width = dc.height = TS; const dctx = dc.getContext("2d", { willReadFrequently: true })!; // a canvas just made always has a 2d context
    const before = stamps; stamps = new Map();
    for (const o of L.objects) {
      const en = CATALOG_BY_ID[o.typeId], [ew, eh] = effSize(o), kind = en ? en.sprite3d.kind : "billboard";
      for (let y = o.y; y < o.y + eh; y++) for (let x = o.x; x < o.x + ew; x++) {
        if (!isFloor(x, y)) continue;
        const i = y * w + x;
        if (en && en.blocksMovement) v.solid[i] = 1;
        if (en && en.connector) v.conn.set(i, o);
        if (en && en.category === "hazard") v.hazard.set(i, o);
        if (kind === "floor") { // stamp the 2D icon onto this cell's floor texture, unless the last prepare() made this very stamp
          const under = v.tex[v.floor[i]], key = x + "," + y + JSON.stringify(o);
          let hit = before.get(key);
          if (hit?.under !== under) {
            const base = new ImageData(new Uint8ClampedArray(under.buffer.slice(0)), TS, TS);
            dctx.setTransform(1, 0, 0, 1, 0, 0); dctx.putImageData(base, 0, 0); dctx.setTransform(TS, 0, 0, TS, -x * TS, -y * TS); // one map cell fills the TS x TS texture
            Render2D.stamp(dctx, o);
            hit = { under, tex: new Uint32Array(dctx.getImageData(0, 0, TS, TS).data.buffer.slice(0)) };
          }
          stamps.set(key, hit); v.tex.push(hit.tex); v.floor[i] = v.tex.length - 1;
        }
      }
      if (kind === "billboard") {
        const s3 = en && en.sprite3d, hw = (s3 && s3.height) || 0.5, hgt = hw * WALL_H, wd = Math.max(0.45, Math.min(2.4, (ew + eh) / 2 * 0.92));
        let sw = Math.min(wd, hgt * 1.6 + 0.4), sh = FLOAT[o.typeId] ? 0.4 : hgt, lift = FLOAT[o.typeId] || 0;
        if (s3 && s3.w) { // a creature (#37): the width follows the drawing, a flyer hovers, and a giant under a ceiling is scaled down evenly to fit it (a wall is 1)
          sw = s3.w; lift = s3.lift || lift;
          if (!v.sky && hw + lift > 1) { const f = 1 / (hw + lift); sw *= f; sh *= f; lift *= f; }
        }
        v.sprites.push({ x: o.x + ew / 2, y: o.y + eh / 2, tex: spriteFor(o, TS), w: sw, h: sh, lift, bright: !!FULLBRIGHT[o.typeId], d: 0 });
      }
      const li = en && en.light;
      if (li) { // bake this light into the sub-cell light map, blocked by walls
        const lx = o.x + ew / 2 + 0.013, ly = o.y + eh / 2 + 0.017, r = li.radius, lw = w * LR;
        const amt = FLICKER[o.typeId] || 0, fi: number[] | null = amt ? [] : null, fv: number[] | null = amt ? [] : null; // a flickering light keeps its own samples instead of going into the base
        for (let sy = Math.max(0, Math.floor((ly - r) * LR)); sy < Math.min(h * LR, Math.ceil((ly + r) * LR)); sy++) for (let sx = Math.max(0, Math.floor((lx - r) * LR)); sx < Math.min(lw, Math.ceil((lx + r) * LR)); sx++) {
          const px = (sx + 0.5) / LR, py = (sy + 0.5) / LR, dx = px - lx, dy = py - ly, d = Math.hypot(dx, dy);
          if (d >= r || (!open && !isFloor(px | 0, py | 0))) continue; // with open edges the air over a drop is lit as well: the rock and the walls across it read their light there
          if (d > 0.3 && castRay(L, lx, ly, dx / d, dy / d, d) < d - 0.36) continue;
          const val = Math.pow(1 - d / r, 1.4) * 0.85;
          if (fi) { fi.push(sy * lw + sx); fv!.push(val); } else v.base[sy * lw + sx] += val;
        }
        if (fi && fi.length) v.flick.push({ amount: amt, phase: Math.imul(o.x + 1, 73856093) ^ Math.imul(o.y + 1, 19349663), idx: Int32Array.from(fi), val: Float32Array.from(fv!) });
      }
    }
    const faces = new Map<string, number>(); // where each fence texture stands in v.tex
    const face = (name: string) => { let i = faces.get(name); if (i == null) { i = v.tex.push(fenceTex(name, TS)) - 1; faces.set(name, i); } return i; };
    for (const b of fenceBoxes(L.edges)) v.fences.push({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, z0: b.z0 * WALL_H, z1: b.z1 * WALL_H, up: b.up, side: face(b.kind), top: face(b.kind === "hedge" ? "hedge_top" : b.kind), gate: b.gate && { n: b.gate.side === "n", ei: b.gate.side === "n" ? b.gate.y * w + b.gate.x : b.gate.y * (w + 1) + b.gate.x, x: b.gate.x + (b.gate.side === "n" ? GATE_AT : 0), y: b.gate.y + (b.gate.side === "n" ? 0 : GATE_AT), open: b.gate.state === "open" } });
    if (open) v.rim = NO_ROCK.has(setting.textures3d.wall.gen) && setting.settingId !== "ship" ? face("rock") : ts.edge[E_WALL];
    if (TS > T) { // High: smaller copies of what this level draws, for far walls and floors (farMix). A texture it does not draw keeps its place in the list
      const used = new Set<number>([ts.ceil, ...ts.edge.filter((i) => i != null), ...(ts.cracks || []), ...v.floor, ...faces.values()]);
      v.rip = v.rip.filter((r) => used.has(r.idx)); // a floor wholly under flat objects is not drawn
      v.small = [0, 1, 2].map((q) => v.tex.map((t, i) => (used.has(i) ? shrink(t)[q] : t)));
      v.ripSmall = [0, 1, 2].map((q) => v.rip!.map((r) => r.frames.map((f) => shrink(f)[q])));
    }
    applyLight(v);
    return v;
  }

  /* ---------------- door animation ---------------- */
  // The edit and the collision change at once (History op). This only changes how the door is drawn for DOOR_MS: a wood, iron, double or barred door swings on its
  // hinge away from the player (drawLeaves), a curtain draws aside, a portcullis rises. A ray through the open part passes.
  const animKey = (levelId: string, e: Pick<Edge, "x" | "y" | "side">) => levelId + ":" + e.x + "," + e.y + e.side;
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
    if (fade > 0 && !entry) setFade(Math.max(0, fade - dt * 2.5)); // held while High measures on entry (entry is only ever set at High)
  }
  /** G: walk through walls, doors and empty space. Turning it off inside a wall moves the player to the nearest open floor, or they would be stuck. */
  function toggleGhost() {
    if (!ghost) { ghost = true; say("Walking through walls. Press G to stop."); return; }
    ghost = false;
    if (canStand(P.x, P.y)) { say("Walls block you again."); return; }
    const best = openFloorFromHere();
    if (!best) { ghost = true; say("No open floor on this level to step back\u00a0onto."); return; }
    P.x = best.x; P.y = best.y; P.vx = P.vy = 0;
    say("Walls block you again. You stepped back onto open\u00a0floor.");
  }
  /** The nearest open square the walker can walk to from their own, through objects but across no edge that blocks them, so a statue against a wall does not put them in the
      room behind it. Without one, the nearest open square anywhere; null when the level has none. */
  function openFloorFromHere() {
    const w = lv!.w, floor = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < lv!.h && lv!.floor[y * w + x] >= 0;
    const sx = Math.floor(P.x), sy = Math.floor(P.y), queue: [number, number][] = floor(sx, sy) ? [[sx, sy]] : [], seen = new Set([sy * w + sx]);
    for (let i = 0; i < queue.length; i++) { // nearest first; south before the others, which is behind a walker who faces north
      const [x, y] = queue[i];
      if (canStand(x + 0.5, y + 0.5)) return { x: x + 0.5, y: y + 0.5 };
      for (const [nx, ny, edge] of [[x, y + 1, lv!.eN[(y + 1) * w + x]], [x - 1, y, lv!.eW[y * (w + 1) + x]], [x + 1, y, lv!.eW[y * (w + 1) + x + 1]], [x, y - 1, lv!.eN[y * w + x]]]) {
        if (!blocks(edge) && floor(nx, ny) && !seen.has(ny * w + nx)) { seen.add(ny * w + nx); queue.push([nx, ny]); }
      }
    }
    return nearestOpenFloor();
  }
  /** A walker who cannot stand where they were put (an object that blocks is on the square) would answer no movement key: move them to openFloorFromHere(). */
  function stepOffBlocked() {
    if (canStand(P.x, P.y)) return;
    const s = openFloorFromHere();
    if (s) { P.x = s.x; P.y = s.y; }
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
    setViewSize(!adapt && pinRows ? pinRows : ladder[resIdx], aspect);
    // Pitch is kept in rows, so on High a step change scales it with the height; otherwise the view would tilt, and a jump to a much smaller
    // step could leave the horizon off the screen. Normal leaves the pitch alone, exactly as before High existed (fp-ab checks this).
    if (detail === "high" && oldH && H !== oldH) P.pitch *= H / oldH;
    cv!.width = W; cv!.height = H;
    allocFrame();
    setFocal();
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
  const doorName = (e: Pick<Edge, "type" | "variant">) => (lowName(e).toLowerCase() || (e.variant === "portcullis" ? "portcullis" : e.variant === "curtain" ? "curtain" : e.variant + " door"));
  function say(text: string) { note = text; noteUntil = performance.now() + 1800; }
  /** Open or close the door ahead. It is a real map edit: it goes through History, so Undo in the editor reverses it. */
  function useDoor(hit: { e: Edge; dist: number }) {
    const e = hit.e;
    if (!levelLive()) return; // never record an edit against a level that is gone or was replaced (interact() reconciles first)
    if (e.state === "locked") { say("Locked " + doorName(e) + ". Unlock it in the\u00a0editor."); return; }
    // Too near along the look, or, for a look from the side, too near to the line itself: a door that closes on you holds you fast.
    if (e.state === "open" && (hit.dist < RADIUS + 0.12 || Math.abs(e.side === "n" ? P.y - e.y : P.x - e.x) < RADIUS)) { say("Step clear of the doorway to close\u00a0it."); return; }
    const opening = e.state !== "open", next = makeEdge(e.x, e.y, e.side, "door", opening ? "open" : "closed", e.variant);
    History.exec(map, { t: "edge", L: lv!.L.id, x: e.x, y: e.y, side: e.side, a: { ...e }, b: { ...e, ...next } });
    IO.noteChange();
    startDoorAnim(lv!.L.id, e, opening);
    setLv(prepare(lv!.L)); stale = false; // edges, light through the doorway and the minimap all follow the new state
    try { miniBase = Render2D.renderToCanvas(map, lv!.L, Math.max(3, Math.round(160 / Math.max(lv!.w, lv!.h))), { labels: false, showLight: false }); } catch (err) { /* minimap is optional */ }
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
      hudAlert!.hidden = false; alertUntil = performance.now() + 2600; setFade(Math.max(fade, 0.35));
    }
    lastHazard = o;
    if (!hudAlert!.hidden && performance.now() > alertUntil) hudAlert!.hidden = true;
  }
  function connectorHere() { return lv!.conn.get(Math.floor(P.y) * lv!.w + Math.floor(P.x)) || null; }
  function updateHud() {
    const L = lv!.L, o = connectorHere();
    hudTop.textContent = L.name + "  ·  " + Math.floor(P.x) + ", " + Math.floor(P.y) + (readings ? "  ·  " + Math.round(fps) + " fps" : "") + (ghost ? "  ·  walking through walls" : passDoors ? "  ·  walking through doors" : "");
    let msg = "";
    const d = doorAhead();
    if (performance.now() < noteUntil) msg = note;
    else if (d) msg = d.e.state === "locked" ? "Locked " + doorName(d.e) : "E  " + (d.e.state === "open" ? "Close " : "Open ") + doorName(d.e);
    else if (o) {
      const name = (CATALOG_BY_ID[o.typeId] || { name: "Connector" }).name, loc = o.props.linkedObjectId ? locateObject(map, o.props.linkedObjectId) : null;
      msg = loc ? "E  " + name + " to " + loc.level.name : name + ": not linked to another level\u00a0yet";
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
    stepOffBlocked(); // something may stand on the other end of the stairs
    P.vx = P.vy = 0; setFade(1);
    Editor.setLevel(levelIndex, true); // the level button on the view names the level being walked
  }
  /** The level button or the Levels panel while walking: walk on level i instead. Stay on the same spot when it has floor there (stairs usually line up),
      otherwise stand at start, which the editor picks with walkStart() on that level. */
  function goToLevel(i: number, start?: WalkStart | null) {
    if (!active || !map.levels[i]) return false;
    if (i === levelIndex) return true;
    loadLevel(i);
    if (!canStand(P.x, P.y) && start) { P.x = start.x; P.y = start.y; P.a = start.angle || 0; }
    stepOffBlocked(); // an object may cover that level's Player start
    P.vx = P.vy = 0; lastHazard = null; setFade(1);
    return true;
  }
  function loadLevel(i: number) {
    levelIndex = i; levelId = map.levels[i].id; stale = false; ambLevel = null; setLv(prepare(map.levels[i]));
    try { miniBase = Render2D.renderToCanvas(map, map.levels[i], Math.max(3, Math.round(160 / Math.max(lv!.w, lv!.h))), { labels: false, showLight: false }); } catch (e) { miniBase = null; }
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
      if (!canStand(P.x, P.y)) { const s = openFloorFromHere(); if (!s) return -2; P.x = s.x; P.y = s.y; P.vx = P.vy = 0; lastHazard = null; }
    }
    return i;
  }
  function frame(now: number) {
    if (!active) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now; setTNow(now);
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
    if (detail === "high" && !loweredSaid && dropped) { loweredSaid = true; say("High detail lowered to " + ladder[resIdx] + " rows to keep it\u00a0smooth"); }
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
    if (entry) setFade(1);
  }

  /* ---------------- input and lifecycle ---------------- */
  function hold(k: string, down: boolean) { if (k === "q") keys.q_turn = down; else keys[k] = down; }
  /** Let go of every key: the window that lost the keyboard does not hear of a release. */
  function dropKeys() { for (const k of Object.keys(keys)) keys[k] = false; }
  function onKey(ev: KeyboardEvent, down: boolean) {
    if (!active) return;
    const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    if (ev.ctrlKey || ev.metaKey) { if (!down) hold(k, false); return; } // a browser or editor shortcut; but a key let go is let go, also with Ctrl down
    ev.stopPropagation(); // the editor's shortcuts must not fire while walking
    if (down && (k === "Escape" || k === "Tab")) { ev.preventDefault(); if (!ev.repeat) exit(); return; } // a held key does one thing: the Esc that closed a window here, or the Tab that started Walk, does not go on to leave it
    if (down && k === "e" && !ev.repeat) interact();
    if (down && k === "f" && !ev.repeat) passDoors = !passDoors;
    if (down && k === "g" && !ev.repeat) toggleGhost();
    if (down && k === "m" && !ev.repeat) toggleMouse();
    hold(k, down);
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
    if (mouseMode === "drag") { say("Hold and drag is on: drag on the view to look. Mouse lock is in the bar at the\u00a0bottom."); return; }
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
    hudMouse.innerHTML = (mouseMode === "drag" ? "Drag on the view to look\u00a0around" : "Click the view to look around with the\u00a0mouse") + "<small>or turn with the \u2190 \u2192 arrow\u00a0keys</small>";
    hudHelp.textContent = "Shift\u00a0run \u00b7 \u2190\u00a0\u2192\u00a0turn \u00b7 F\u00a0through\u00a0doors \u00b7 G\u00a0through\u00a0walls" + (mouseMode === "drag" ? "" : " \u00b7 M\u00a0mouse look off and\u00a0on"); // each key stays on one line with what it does
  }
  function requestLock() { if (!platform.pointerLock.supported) return; try { const p = cv!.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* drag to look still works */ } }
  function build() {
    const stage = document.getElementById("stage");
    wrap = document.createElement("div"); wrap.id = "fpWrap"; wrap.hidden = true;
    wrap.innerHTML = '<canvas id="fp" aria-label="First person view"></canvas><div id="fpTop"></div><canvas id="fpMini" width="170" height="170" aria-label="Minimap"></canvas><div id="fpCross"></div><div id="fpAlert" hidden></div><div id="fpPrompt" hidden></div><div id="fpMouse" hidden></div><div id="fpHelp"></div>'; // the bar on the map (ui.js) shows WASD, E, Esc and ?; fpHelp has the rest
    stage!.append(wrap);
    cv = wrap.querySelector("#fp") as HTMLCanvasElement; applySmooth(); setCtx(cv.getContext("2d")!); hudTop = wrap.querySelector("#fpTop") as HTMLDivElement; hudPrompt = wrap.querySelector("#fpPrompt") as HTMLDivElement; hudAlert = wrap.querySelector("#fpAlert") as HTMLDivElement; hudMouse = wrap.querySelector("#fpMouse") as HTMLDivElement; mini = wrap.querySelector("#fpMini") as HTMLCanvasElement;
    hudHelp = wrap.querySelector("#fpHelp") as HTMLDivElement; applyMouseText();
    cv.addEventListener("mousedown", (ev) => { if (!locked) { if (mouseMode === "lock") requestLock(); dragLook = ev; } });
    window.addEventListener("mouseup", () => { dragLook = null; });
    // One finger that drags looks around, as a held mouse button does. A tap does nothing: the mouse press that browsers make of it is called off here.
    // It is the first finger on the view, not the first on the glass: a thumb may rest on the panel or a bar.
    let from: PointerEvent | null = null;
    for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel"] as const) cv.addEventListener(type, (ev) => {
      if (ev.pointerType !== "touch") return;
      if (type === "pointerdown") { ev.preventDefault(); if (!from || ev.isPrimary) from = ev; }
      else if (from?.pointerId !== ev.pointerId) return;
      else if (type !== "pointermove") from = dragLook = null;
      else if (dragLook) onMouseMove(ev); else if (Math.hypot(ev.x - from.x, ev.y - from.y) > 8) dragLook = ev;
    });
    window.addEventListener("mousemove", onMouseMove);
    document.addEventListener("pointerlockchange", onLockChange);
    window.addEventListener("resize", () => { if (active) setResolution(); });
  }
  /* ---- Sound in Walk: quiet beds made with the Web Audio API. A browser preference (gridwalk.ambience), off by default, never in the map and never part of a drawn frame.
     Nothing is created until Walk starts with the preference on. The noise comes from a local seeded generator. ---- */
  const AMB_FIRE = new Set(["torch", "brazier", "campfire", "forge", "fireplace", "fire", "bonfire", "lava"]), AMB_WATER = new Set(["water", "shallows"]);
  AMB_FIRE.add("giant_hearth"); // the Giant's hall hearth crackles like the other fires
  AMB_FIRE.add("signal_fire"); // #46 lane B
  const AMB_MIX: Record<string, number> = { drip: 0.5, wind: 0.4, sea: 0.45, fire: 0.6 }, AMB_MASTER = 0.5;
  let ambOn = false, ambVol = 0.5, ambCtx: AudioContext | null = null, ambNodes: { master: GainNode; g: Record<string, GainNode>; buf: AudioBuffer } | null = null, ambTimer: number | ReturnType<typeof setInterval> = 0, ambOff: number | ReturnType<typeof setTimeout> = 0, ambLevel: Prepared | null = null, ambFires: { x: number; y: number }[] = [], ambSeed = 0x5eed1234;
  function ambRnd() { ambSeed = (ambSeed + 0x6d2b79f5) | 0; let t = Math.imul(ambSeed ^ (ambSeed >>> 15), 1 | ambSeed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  /** What each bed should be doing, 0 to 1: drips under a ceiling (not in a setting whose data says dry), wind under open sky, the sea near water or in a setting whose data lists it, crackling near fire (nothing beyond 6 cells). Works with sound off. */
  function ambTargets() {
    const z: Record<string, number> = { drip: 0, wind: 0, sea: 0, fire: 0 };
    if (!active || !lv) return z;
    const open = !!lv.sky, beds = getSetting(map.settingId).ambience, coast = !!beds?.includes("sea");
    if (open) z.wind = 1; else if (!beds?.includes("dry")) z.drip = 1;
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
      setTNow(performance.now()); anims.length = 0;
      loadLevel(index);
      P.x = start.x; P.y = start.y; P.a = start.angle || 0; P.pitch = 0; P.vx = P.vy = 0; setFade(0.6); looked = false;
      stepOffBlocked(); // the start may be a square that was clicked because of the object on it
      dropKeys();
      wrap!.hidden = false; active = true;
      ambResume();
      startSteps(); setResolution();
      window.addEventListener("keydown", kd, true); window.addEventListener("keyup", ku, true); window.addEventListener("blur", dropKeys);
      if (mouseMode === "lock") requestLock();
      last = performance.now(); raf = requestAnimationFrame(frame);
      return true;
    } catch (e) { active = false; if (wrap) wrap.hidden = true; if (window.console) console.error(e); return false; }
  }
  function exit() {
    if (!active) return;
    active = false; cancelAnimationFrame(raf);
    window.removeEventListener("keydown", kd, true); window.removeEventListener("keyup", ku, true); window.removeEventListener("blur", dropKeys);
    if (document.pointerLockElement === cv) { locked = false; try { document.exitPointerLock(); } catch (e) { /* ignore */ } }
    locked = false; wrap!.hidden = true; ambQuiet();
    setLv(null); ambLevel = null; texSets.clear(); // the pictures of a level are many megabytes: the next walk makes its own
    const i = map.levels.findIndex((l) => l.id === levelId); // the walked level may have moved or gone: never hand the editor a stale index
    stamps.clear();
    Editor.leaveFirstPerson(i >= 0 ? { levelIndex: i, x: P.x, y: P.y } : null);
  }

  /** A sprite as a canvas, for the catalog and for tests: 64 px (Normal) unless size asks for 128 (High), whatever the detail level. */
  function spriteCanvas(typeId: string, size?: number, props?: Partial<ObjectProps>) { const S = size || T, cv = document.createElement("canvas"); cv.width = cv.height = S; cv.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(spriteFor({ typeId, props }, S).buffer.slice(0)), S, S), 0, 0); return cv; }
  /** A sprite drawn fresh into a context, pw by ph pixels from its top left (the standee sheet, #37). The texture is square and a creature's drawing is squeezed across it
      (see sprite3d.w), so width and height scale apart: the panel's own shape undoes the squeeze. Nothing is cached. */
  function drawSprite(c: Ctx, typeId: string, pw: number, ph: number) { c.save(); c.scale(pw / T, ph / T); (PAPER_SPRITES[typeId] || SPRITES[typeId] || SPRITES.unknown)(c, null); c.restore(); }
  /** Reduce motion on: flicker holds at its mean and doors snap. The UI calls this at start-up and when the setting changes. */
  function setReduceMotion(on: boolean) { setReduceMotionOn(!!on); if (reduceMotion) anims.length = 0; if (lv) { lv.isStatic = false; applyLight(lv); } }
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
  /** Speed readings: the top line also says the frames each second. Off unless Preferences turns it on. */
  let readings = false;
  function setReadings(on: boolean) { readings = !!on; }
  function applySmooth() { if (cv) cv.style.imageRendering = smooth ? "auto" : "pixelated"; }
  /** Test hook: the light sample at a map position, as last computed (each drawn frame recomputes it, and turning reduced motion on or off recomputes it at once). */
  function lightAt(x: number, y: number) { if (!lv || x < 0 || y < 0 || x >= lv.w || y >= lv.h) return 0; const LR = lv.lr; return lv.light[((y * LR) | 0) * lv.w * LR + ((x * LR) | 0)]; }
  /** Test hook: hold the water ripple on one frame (0 is the plain texture), or pass null to follow the frame time again. Reduce motion still wins. */
  function pinRipple(n?: number | null) { setRipplePin(n == null ? -1 : Math.max(0, Math.min(RIPPLE_N - 1, n | 0))); }
  /** Test hook: hold the clock that torch flicker and the ripple read at one time in ms (door animations keep the real clock), or pass null to follow the frame time again. Screenshots that must match between runs pin it. */
  function pinClock(ms?: number | null) { setClockPin(ms == null ? -1 : Math.max(0, +ms || 0)); if (lv) lv.isStatic = false; }
  /** Test hook: the door animations still running, with progress from 0 to 1 and, for a swinging door, the side its leaf turns to (away: +1 south or east, -1 north or west). */
  function doorAnims() { const now = performance.now(); return anims.filter((a) => animP(a, now) < 1).map((a) => ({ key: a.key, opening: a.opening, progress: +animP(a, now).toFixed(3), away: a.away })); }
  // Test hooks: only scripts/fp-ab.cjs calls these two (freeze the entry fade; pin Normal's row count by RES for a build that has no setDetail()).
  const __abPrep = () => { setFade(0); };
  const __abRows = (rows: number) => { if (typeof RES !== "undefined" && RES.indexOf(rows) >= 0) { resIdx = RES.indexOf(rows); setResolution(); return true; } return false; };
  // Test hooks for e2e/editor-fp-detail.cjs (X-9, High-texture parity): they hash textures and draw nothing. __ts hashes the textures of one setting at one size (FNV-1a over
  // the pixels, per edge, floor and ceiling texture); __sets64 hashes every setting's 64 px set, ripple frames included; __noTexDetail(true) clears the texture cache and forces the
  // High-only detail stream off for the textures made from then on, which is what Normal and the 128 px fallback get. A build made by minifying keeps these names, so the check runs on the Vite build too.
  const __hash = (u: Uint32Array) => { let h = 2166136261 >>> 0; for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619) >>> 0; return h; };
  const __ts = (id: string, size: number) => { const s = textureSet(getSetting(id), size), e = (n: number) => __hash(s.list[s.edge[n]]); return { wall: e(E_WALL), wood: e(E_WOOD), iron: e(E_IRON), double: e(E_DOUBLE), port: e(E_PORT), window: e(E_WINDOW), arch: e(E_ARCH), stained: e(E_STAINED), curtain: e(E_CURTAIN), stone: __hash(s.list[s.floor.stone]), planks: __hash(s.list[s.floor.wood_planks]), ceil: __hash(s.list[s.ceil]), cobble: __hash(s.list[s.floor.cobblestone]), water: __hash(s.list[s.floor.water]), grass: __hash(s.list[s.floor.grass]) }; };
  const __sets64 = () => { const out: Record<string, string> = {}; for (const st of SETTINGS) { const s = textureSet(st, 64), rip: string[] = []; for (const fr of s.ripple.values()) rip.push(fr.map((u) => __hash(u).toString(16)).join(".")); out[st.settingId] = s.list.map((t) => __hash(t).toString(16) + (t.glow ? "g" : "")).join(" ") + " | " + rip.join(" "); } return out; };
  const __sets128 = () => { const out: Record<string, string> = {}; for (const st of SETTINGS) { const s = textureSet(st, 128), rip: string[] = []; for (const fr of s.ripple.values()) rip.push(fr.map((u) => __hash(u).toString(16)).join(".")); out[st.settingId] = s.list.map((t) => __hash(t).toString(16) + (t.glow ? "g" : "")).join(" ") + " | " + rip.join(" "); } return out; };
  const __noTexDetail = (on: boolean) => { noTexDetail = !!on; texSets.clear(); };
  return { enter, exit, __abPrep, __abRows, __ts, __sets64, __sets128, __noTexDetail, setReduceMotion, setDetail, setSmooth, setReadings, setAmbience, lightAt, doorAnims, pinRipple, pinClock, spriteCanvas, drawSprite, hasSprite: (typeId: string) => !!SPRITES[typeId], isActive: () => active,
    setMouseMode, releaseMouse, goToLevel, noteOp, reconcile, walked: () => (active && lv ? { id: levelId!, name: lv.L.name } : null),
    stepper: createStepper, legacyStepper: createLegacyStepper, entryRung, ladderFor, // pure step logic, for tests
    debug: () => ({ W, H, fps, x: P.x, y: P.y, a: P.a, level: levelIndex, levelId, stale, sprites: lv ? lv.sprites.length : 0, locked, mouse: mouseMode, ghost, passDoors, detail, adapt, smooth, ladder: ladder.slice(), rows: pinRows, fade, measuring: !!entry, ambience: { on: ambOn, state: ambCtx ? ambCtx.state : "none", beds: ambTargets() },
      texSize: active && lv ? lv.ts : texSizeNow(), lightRes: active && lv ? lv.lr : lightResNow(), leaves: { px: leafPx, near: leafNear } }), poke: (o: Partial<typeof P>) => Object.assign(P, o), canStand: (x: number, y: number) => canStand(x, y), renderOnce: () => { const t = performance.now(); setTNow(t); render(); return performance.now() - t; }, use: () => useConnector(), interact: () => interact(), doorAhead: () => { const d = doorAhead(); return d ? Object.assign({ dist: d.dist }, d.e) : null; }, hud: () => ({ prompt: hudPrompt!.hidden ? "" : hudPrompt!.textContent, alert: hudAlert!.hidden ? "" : hudAlert!.textContent }) };
})();

export { Raycaster };
