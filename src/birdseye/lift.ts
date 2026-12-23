// The plan-to-3D lift.
// Part of the Bird's-eye page (src/birdseye/). Lifted from the one-script page prototypes/spike3d/index.html in R1.8 BE1; its code is the same apart from the import and export lines, the shared context S and the lines that S replaces.
import { S } from "./context.js";
import { embedded } from "./page.js";
import { camera, canvas, scene } from "./renderer.js";
import { FX } from "./materials.js";
import { INK } from "./ink.js";
import { state } from "./walk.js";

/* ---------------- the plan-to-3D lift (#100) ---------------- */
/* Opened from the editor's Map view, the overview starts as the plan the DM was looking at: a camera straight above the same centre at the same scale,
   north up, with the walls and objects pressed flat. It fades in over the editor's map; then the camera turns and tilts to the usual overview while
   the walls grow up from their edges and the objects pop up. Nothing is rebuilt and nothing is made: the lift sets scale.y on the level groups' own
   children (lv.rise) and places the camera, and when it ends every scale goes back to exactly 1 and the camera to main's own code, so every later frame
   is main's. Any press, wheel or key skips to the end. Under Reduce motion it never starts, and switching Reduce motion on ends it. */
export const LIFT_S = 1.2, BACK_S = 0.45, FLAT = 0.05, SINK = 0.25, FADE = 0.25; // FLAT: the height walls and objects start at, as a share of their own (never 0: a matrix with no height breaks the lighting). BACK_S: the way back, the same motion played backwards. SINK: in the plan, each other level lies this far under the one before it, deeper than anything pressed flat stands. FADE: seconds of the lift in which the 3D view fades in
S.liftView = (() => { const m = /[?&]lift=([^&,]+),([^&,]+),([^&,]+)(&|$)/.exec(location.search), v = m ? [+m[1], +m[2], +m[3]] : null; return embedded && v && v.every(Number.isFinite) && v[2] > 0 ? { ox: v[0], oy: v[1], zoom: v[2] } : null; })(); // the editor's view: where its map's top left corner is (CSS px) and px per cell
export let lifting: Loose = null;
Object.defineProperty(S, "lifting", { get: () => lifting, configurable: true, enumerable: true }); // live: the old page's one variable, read by other modules as S.lifting. { t: seconds into the lift (null before its first frame is drawn), prev: the last frame's time, from: the plan pose, hold: the clock is pinned (tests), back: playing backwards to the plan }
const ramp = (a?: Loose, b?: Loose, t?: Loose) => Math.min(1, Math.max(0, (t - a) / (b - a)));
export const easeOut = (x?: Loose) => 1 - (1 - x) * (1 - x) * (1 - x), easeBoth = (x?: Loose) => x * x * x * (x * (6 * x - 15) + 10), popOut = (x?: Loose) => { const c = 1.6; x -= 1; return 1 + (c + 1) * x * x * x + c * x * x; };
function liftSet(sw?: Loose, sp?: Loose) { INK.sw = sw; for (const lv of S.world.levels) { for (const o of lv.rise.walls) o.scale.y = sw; for (const o of lv.rise.props) o.scale.y = sp; } }
/** The other levels on show (the ones under this level when stacked, all of them side by side) lie just under this level's floor in the plan (a level
    above it, just over), one SINK further per level, and settle to their own heights as the walls grow (s from 0 to 1). Then the plan matches the
    editor, which draws the level below at the same scale as this one. The heights are put back right after each draw (unsettle),
    so between draws, and for every line of main's code that reads them, each level stands where main put it, at its own size. */
let settled = false, drawn = 0, gap = 0, fade: Animation | null = null; // each level keeps its own place in lv.own while it is moved. drawn: the time of the last frame. gap: ms from one frame to the next, evened out. fade: the way back's own fade
function settle(s?: Loose) {
  const cy = S.world.levels[state.level].group.position.y, f = lifting.from; settled = true;
  for (let i = 0; i < S.world.levels.length; i++) { const lv = S.world.levels[i], k = Math.abs(i - state.level), p = lv.group.position; (lv.own ||= p.clone()).copy(p); if (k && lv.group.visible) {
    const sink = Math.sign(p.y - cy) * SINK * k, y0 = cy + sink, grow = Math.max(0.01, 1 - (1 - s) * sink / f.d); p.y = y0 + (p.y - y0) * s; // a level above starts just above, so none passes through this one
    p.x = f.x + (p.x - f.x) * grow; p.z = f.z + (p.z - f.z) * grow; lv.group.scale.set(grow, 1, grow); // a level further down looks smaller (36 px off at a stage corner at the closest zoom), so it is drawn larger about the camera's centre until the walls have grown (#178)
  } }
}
export function unsettle(now: number) { if (settled) for (const lv of S.world.levels) { lv.group.position.copy(lv.own); lv.group.scale.set(1, 1, 1); } settled = false; gap += (Math.min(250, now - drawn) - gap) * 0.3; drawn = now; }
/** Ends the rise in the overview at full height. A way back ends hidden instead, because the editor already shows its map. */
export function endLift() { const back = lifting && lifting.back; if (lifting && S.world) { liftSet(1, 1); scene.updateMatrixWorld(); } lifting = null; fade?.cancel(); canvas.style.opacity = back ? "0" : ""; if (!back) document.documentElement.classList.remove("lift"); }
S.endLift = endLift; // updateMatrixWorld: a press that ends the lift then picks against full heights
export function startLift() { if (S.liftView && !FX.reduced && S.world && state.mode !== "walk") { lifting = { t: null, prev: null, from: null, hold: false, back: false }; liftSet(FLAT, FLAT); } else endLift(); }
/** The editor is going back to its map ({ type: "gridwalk:leave", view }): the page turns see-through again and plays the lift backwards to the editor's
    plan, fading out at the end, while the editor keeps the frame on show (and out of the way of the mouse) for a moment. In Walk, under Reduce motion,
    or without a usable view, it just turns see-through at once, so the map shows straight away. The editor may send the message again with a new view
    (the wheel turned meanwhile): the way back then ends there. The browser itself runs the fade, so it finishes in time even when few frames are drawn (#178). On a slow machine it starts earlier, to last
    two and a half frames (0.3 s at most), because a fade shorter than a frame looks like a cut. */
export function leaveLift(v?: Loose) {
  const ok = v && [v.ox, v.oy, v.zoom].every(Number.isFinite) && v.zoom > 0, play = S.world && ok && !FX.reduced && state.mode !== "walk", again = lifting && lifting.back, t = lifting ? lifting.t || 0 : LIFT_S, st = canvas.style;
  window.early.left = true;
  if (!play) { fade?.cancel(); st.opacity = "0"; }
  document.documentElement.classList.add("lift");
  if (!play) { lifting = null; return; }
  S.liftView = { ox: v.ox, oy: v.oy, zoom: v.zoom };
  if (again) { lifting.from = null; return; }
  const now = performance.now(), slow = Math.max(0, gap - 20), full = t * BACK_S / LIFT_S * 1000 + Math.min(50, slow), last = Math.max(Math.min(full, FADE * BACK_S / LIFT_S * 1000), Math.min(300, 2.5 * gap));
  lifting = { t, prev: drawn - 1.5 * slow, from: null, hold: false, back: true }; // from the last frame's time, because the message has waited for that frame. A slow machine also shows each frame late, so there the motion runs ahead of the fade
  const f = fade = canvas.animate({ opacity: [Math.min(1, t / FADE), 0] }, { duration: last, delay: Math.max(0, full - last), fill: "backwards" }); st.opacity = "0"; // the fade holds the view solid until it starts, so the class above, whose own rule hides the canvas, never makes it blink
  f.startTime = Math.min(now, Math.max(drawn, now - 200)); // the same clock as the way back. Without this the browser starts it a frame or two late
}
/** The camera straight above the editor's centre, at the editor's scale (a cell on the floor covers zoom CSS pixels), with north up. Pitch stays a hair under
    straight down because lookAt has no up direction there. The tilt is a perspective skew, not a shortening: at 0.02 radians it moved the plan's edges by about 5.8 px at the top and bottom of a 1250 by 822 stage (up to 20 px on 2500 by 1300), at any zoom. At 1e-4 radians the measured worst error is 0.05 to 0.10 px. */
function planPose() {
  const v = S.liftView, W = canvas.clientWidth, H = canvas.clientHeight, gp = S.world.levels[state.level].group.position;
  return { x: gp.x + (W / 2 - v.ox) / v.zoom, y: gp.y, z: (H / 2 - v.oy) / v.zoom, d: H / (2 * Math.tan(camera.fov * Math.PI / 360) * v.zoom), yaw: Math.PI / 2, pitch: Math.PI / 2 - 1e-4 };
}
/** One frame of the lift: places the camera between the plan and the overview's own pose (tx, ty, tz, dist), and sets the heights and the fade.
    Returns false once the lift is over; the caller then places the camera exactly as main does. */
export function liftFrame(now?: Loose, tx?: Loose, ty?: Loose, tz?: Loose, dist?: Loose) {
  const L = lifting;
  // the lift's own clock: real time between frames, at most 0.1 s a frame (the frame loop's own step stops at 0.05 s, which would stretch the lift on a slow machine). The way back takes up to 0.25 s a frame, because the editor removes the page after 0.55 s
  if (L.t !== null && !L.hold && L.prev !== null) L.t = Math.max(0, L.t + (L.back ? -LIFT_S / BACK_S : 1) * Math.min(L.back ? 0.25 : 0.1, Math.max(0, (now - L.prev) / 1000))); // backwards it stops at the plan
  L.prev = now;
  if (!L.from) L.from = planPose();
  if (L.t >= LIFT_S && !L.back) { endLift(); return false; }
  const t = Math.max(0, L.t || 0);
  const f = lifting.from, e = easeBoth(ramp(0.15, LIFT_S, t)), turn = Math.atan2(Math.sin(state.yaw - f.yaw), Math.cos(state.yaw - f.yaw)); // the shorter way round
  const x = f.x + (tx - f.x) * e, y = f.y + (ty - f.y) * e, z = f.z + (tz - f.z) * e, d = f.d * Math.pow(dist / f.d, e), yaw = f.yaw + turn * e, pitch = f.pitch + (state.pitch - f.pitch) * e;
  camera.position.set(x + d * Math.cos(pitch) * Math.cos(yaw), y + d * Math.sin(pitch), z + d * Math.cos(pitch) * Math.sin(yaw)); camera.lookAt(x, y, z);
  const sw = easeOut(ramp(0.2, 0.85, t));
  liftSet(FLAT + (1 - FLAT) * sw, FLAT + (1 - FLAT) * popOut(ramp(0.45, 1.05, t)));
  settle(sw);
  if (!L.back) canvas.style.opacity = L.t === null ? "0" : String(ramp(0, FADE, t));
  return true;
}
for (const type of ["pointerdown", "wheel", "keydown"]) window.addEventListener(type, () => { if (lifting && !lifting.back) endLift(); }, true);
