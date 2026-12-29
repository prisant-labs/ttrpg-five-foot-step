// The frame loop.
// Part of the Bird's-eye page (src/birdseye/). Lifted from the one-script page prototypes/spike3d/index.html in R1.8 BE1; its code is the same apart from the import and export lines, the shared context S and the lines that S replaces.
import { S } from "./context.js";
import { platform } from "../platform/index.js";
import { $ } from "./page.js";
import { EYE } from "./data.js";
import { camera, canvas, renderer, sceneCalls } from "./renderer.js";
import { setDepthScale } from "./geometry.js";
import { FX } from "./materials.js";
import { stepBakes, updateFX } from "./effects.js";
import { releaseOutgoing } from "./build.js";
import { inkDraw } from "./ink.js";
import { standFrame } from "./standees.js";
import { pinFrame } from "./pins.js";
import { aimSun, hud, state, step, updateLights } from "./walk.js";
import { liftFrame, lifting, unsettle } from "./lift.js";
import { flight } from "./fly.js";
import { afterDioramaFrame, beforeDioramaFrame } from "./photo.js";
import { fitOpening } from "./view.js";

/* ---------------- frame loop ---------------- */
/** The camera's near plane. In the walk view it stays at 0.05. In the overview nothing on the map stands far above the highest visible level, so the near plane sits at half the camera's height above that level, less a 5-unit margin for what stands on it, kept between 0.05 and 40.
    A depth-buffer step is about d*d/(near*2^24) world units at distance d, so a near plane of 25 instead of 0.05 makes flat layers 0.002 apart resolve at every zoom (a step is 0.006 at distance 70 with 0.05).
    Measured in the escalation round of batch M5 (pitch 0.5 to 1.5): about 5.7 to 14.5 at distance 34, 9.5 to 22.5 at 50, 14 to 32.5 at 70 and 21 to 40 at 100 and 120. A low view (pitch 0.12) gets 0.05 to 4.7,
    and the stacking checks still lose nothing there.
    Until issue #179 only a map with rugs, bones or another piece that lies on other flat parts got this, because the walls' overlapping ends hid what it does on every other map. Those ends are cut now (walls.ts),
    and without it pits, hatches, the creatures' bases and the soft shadows flicker at far zoom on such a map. */
function fitNear() {
  let near = 0.05;
  if (state.mode !== "walk") { let top = -Infinity; for (const lv of S.world.levels) if (lv.group.visible) top = Math.max(top, lv.group.position.y); near = Math.min(40, Math.max(0.05, 0.5 * (camera.position.y - top - 5))); }
  near = Math.round(near * 20) / 20; // 0.05 steps: the matrix is rebuilt only when the camera has moved a little
  if (near === camera.near) return;
  camera.near = near; camera.updateProjectionMatrix(); setDepthScale(near / 0.05);
}
/** Doors swing, portcullises rise and curtains slide to the hinge side, each as far as it is open. */
function poseDoors() {
  for (const lv of S.world.levels) for (const d of lv.doors.values()) {
    if (d.port) d.pivot.position.y = d.open * 1.42; else if (d.slide) d.pivot.scale.x = 1 - 0.78 * d.open;
    else { d.pivot.rotation.y = -d.open * Math.PI / 2; if (d.pivot.userData.twin) d.pivot.userData.twin.rotation.y = d.open * Math.PI / 2; }
  }
}
/** The opening view of a map on a window narrower than it is high (a phone held upright): all the floor of the level that it opens on is in the picture,
    also the whole row when the levels lie side by side. It runs once for each map, at its first frame, when the level, the layout and the window's size are
    settled, and before the lift, which then rises to this view. After that the view is the DM's. Below the strip of controls at the top (none inside the editor),
    and clear of the editor's level button and the key hints at the foot. */
function frameOpening(w: number, h: number) {
  if (!w || !h) return; // not on screen yet
  S.world.unframed = false;
  const row = state.explode > 1, levels = S.world.levels, end = levels[levels.length - 1].group.position, gp = levels[state.level].group.position, k = row ? 1.75 : 1;
  const points: number[][] = [];
  for (const lv of row ? levels : [levels[state.level]]) lv.L.cells.forEach((line: Loose[], z: number) => {
    const first = line.findIndex(Boolean);
    let past = line.length; while (past && !line[past - 1]) past--;
    const p = lv.group.position;
    if (first >= 0) for (const x of [first, past]) points.push([p.x + x, p.y, z], [p.x + x, p.y, z + 1]); // the ends of each line of squares hold all the others between them
  });
  const off = row ? end.x / 2 : gp.x, under = 1 - 2 * Math.max(0.09 * h, $("bar").offsetHeight + 8) / h;
  const fit = fitOpening(points, { x: state.target.x + off, y: row ? end.y / 2 : gp.y, z: state.target.z, dist: state.dist * k, yaw: state.yaw, pitch: state.pitch }, w / h, camera.fov, { left: -0.92, right: 0.92, bottom: -0.82, top: under });
  if (!fit) return;
  state.target.x = fit.x - off; state.target.z = fit.z; state.dist = fit.dist / k;
}
export let last = performance.now(), fps = 60, frames = 0;
/** The editor's Preferences switch "Show speed readings" (gridwalk.readings, off unless set): frames each second, draw calls and triangles under the level's name. */
const readReadings = () => { try { return JSON.parse(platform.prefs.get("gridwalk.readings")!) === "on"; } catch (e) { return false; } };
let readings = readReadings();
platform.prefs.onChangedElsewhere((key) => { if (key === "gridwalk.readings" || key === null) readings = readReadings(); });
export function frame(now?: Loose) {
  requestAnimationFrame(frame);
  // While the page is zoomed, inside the editor the editor's page, two fingers move and zoom that page, or nobody could zoom it back from here. Read each time, because a listener on the editor would outlive this page.
  try { canvas.style.touchAction = window.parent.visualViewport!.scale > 1.01 ? "pinch-zoom" : ""; } catch (e) { /* a page from elsewhere holds this one */ }
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now; fps += (1 / dt - fps) * 0.06; frames++;
  const w = canvas.clientWidth, h = canvas.clientHeight, pr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr)) { renderer.setPixelRatio(pr); renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); }
  if (!S.world) return;
  if (S.world.unframed) frameOpening(w, h);
  for (const lv of S.world.levels) for (const d of lv.doors.values()) { // under Reduce motion doors are there at once
    if (FX.reduced) d.open = d.target; else if (d.open !== d.target) d.open += Math.sign(d.target - d.open) * Math.min(Math.abs(d.target - d.open), dt * 2.6);
  }
  beforeDioramaFrame(now);
  poseDoors(); // after the player photo has put its own world in place, so its doors stand as the DM's do
  if (state.mode === "walk") { step(dt); const P = state.P; camera.position.set(P.x, P.y + EYE, P.z); camera.rotation.order = "YXZ"; camera.rotation.set(P.pitch, -P.a - Math.PI / 2, 0); }
  else { // orbit the chosen level; when exploded, frame the whole row
    const gp = S.world.levels[state.level].group.position, row = state.explode > 1, last = S.world.levels[S.world.levels.length - 1].group.position, dist = state.dist * (row ? 1.75 : 1);
    const tx = state.target.x + (row ? last.x / 2 : gp.x), tz = state.target.z, cy = row ? last.y / 2 : gp.y;
    if (!(lifting && liftFrame(now, tx, cy, tz, dist))) { camera.position.set(tx + dist * Math.cos(state.pitch) * Math.cos(state.yaw), cy + dist * Math.sin(state.pitch), tz + dist * Math.cos(state.pitch) * Math.sin(state.yaw)); camera.lookAt(tx, cy, tz); } }
  standFrame();
  pinFrame(lifting || flight);
  fitNear();
  if (state.mode !== "walk") aimSun();
  updateLights(now / 1000); updateFX(now / 1000); stepBakes(); hud(now);
  inkDraw(); releaseOutgoing();
  unsettle(now); if (lifting && lifting.t === null) lifting.t = 0; // the lift's clock starts after its first frame is drawn (hidden), so the shader compile there costs it nothing
  if (frames % 12 === 0) { const lv = S.world.levels[state.level], i = renderer.info.render; $("info").textContent = S.world.map.name + "\n" + lv.L.name + " (" + (lv.L.elevation >= 0 ? "+" : "") + lv.L.elevation + " ft)" + (readings ? "  ·  " + Math.round(fps) + " fps  ·  " + sceneCalls() + " draws  ·  " + Math.round(i.triangles / 1000) + "k tris" : ""); }
  afterDioramaFrame();
}
