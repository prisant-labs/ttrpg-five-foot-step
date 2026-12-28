// State, modes, lighting, and walking with the raycaster's grid collision.
// Part of the Bird's-eye page (src/birdseye/). Lifted from the one-script page prototypes/spike3d/index.html in R1.8 BE1; its code is the same apart from the import and export lines, the shared context S and the lines that S replaces.
import * as THREE from "three";
import { S } from "./context.js";
import { platform } from "../platform/index.js";
import { $, toLevel } from "./page.js";
import { lowName } from "../core/fences.js";
import { FENCE_EDGE, NAMES, RADIUS, WALL_H } from "./data.js";
import { LIGHT_UNITS, POOL, REACH, TUNE, camera, canvas, fill, hand, hemi, rawColor, scene, sun } from "./renderer.js";
import { HANG_CUE } from "./geometry.js";
import { FX } from "./materials.js";
import { effSize } from "./worldstate.js";
import { applyBake } from "./effects.js";

/* ---------------- state, modes, lighting ---------------- */
export const state: Loose = { mode: "over", level: 0, explode: S.sideBySide ? 3 : 1, yaw: -0.7, pitch: 0.9, dist: 34, target: new THREE.Vector3(), P: { x: 0, z: 0, a: 0, pitch: 0, vx: 0, vz: 0, y: 0 }, travel: null, locked: false, keys: {}, lastHazard: null, alertUntil: 0, note: "", noteUntil: 0 };
S.state = state;
/** Key light: above and toward the top left of the camera's view (palette.json, light.model); a cool dim fill comes from the other side. Walking keeps the fixed light. */
export function aimSun() {
  const cur = S.world.levels[state.level], L = cur.L, gx = cur.group.position.x, cx = gx + L.width / 2, cz = L.height / 2, a = state.mode === "walk" ? Math.atan2(-9, -14) : state.yaw + 1.1;
  sun.position.set(cx + 16.6 * Math.cos(a), cur.group.position.y + 30, cz + 16.6 * Math.sin(a));
  fill.visible = state.mode !== "walk"; fill.position.set(cx - 16.6 * Math.cos(a), cur.group.position.y + 12, cz - 16.6 * Math.sin(a)); fill.target.position.set(cx, cur.group.position.y, cz);
}
export function layout() {
  const walk = state.mode === "walk", set = S.world.set;
  const spread = !walk && state.explode > 1, widest = Math.max(...S.world.levels.map((q?: Loose) => q.L.width));
  // overview: stacked shows the chosen level and everything under it (a cutaway); exploded lays the levels out in a descending row
  S.world.levels.forEach((lv?: Loose, i?: Loose) => { lv.group.position.set(spread ? i * (widest + 3) : 0, lv.baseY * (spread ? 2 : 1), 0); lv.group.visible = walk ? i === state.level : spread || i >= state.level; if (lv.ceiling) lv.ceiling.visible = walk; if (lv.parts) lv.parts.ceil.value = walk && lv.ceiling ? WALL_H - 0.05 : 1e3; });
  applyBake(walk);
  HANG_CUE.visible = !walk; // the shadow ring under a chandelier belongs to the overview only
  const cur = S.world.levels[state.level], sky = cur.open && (set.sky || "#86aed4");
  scene.background = new THREE.Color(walk ? (sky || set.fog) : "#0d1114");
  scene.fog = walk ? new THREE.FogExp2(new THREE.Color(sky ? set.fog : set.fog).getHex(), set.dens) : null;
  const amb = walk ? (cur.open ? 0.95 : set.amb * 0.55) : 0.75;
  hemi.intensity = amb * LIGHT_UNITS * TUNE.hemi; rawColor(hemi.color, walk && !cur.open ? 0x8d97b3 : 0xffffff);
  sun.intensity = (walk ? (cur.open ? 0.85 : 0) : 0.75) * LIGHT_UNITS * TUNE.sun; sun.visible = sun.intensity > 0;
  const L = cur.L, gx = cur.group.position.x; sun.target.position.set(gx + L.width / 2, cur.group.position.y, L.height / 2); aimSun();
  const s = Math.max(L.width, L.height) * (spread ? 2.6 : 0.8); Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 90 }); sun.shadow.camera.updateProjectionMatrix();
  [...$("levels").children].forEach((b, i) => b.classList.toggle("on", i === state.level));
  $("bOver").classList.toggle("on", !walk); $("bWalk").classList.toggle("on", walk); $("cross").hidden = !walk; $("bExplode").hidden = walk;
  $("help").textContent = walk ? "WASD move · mouse look (click the view) · Shift run · E doors and stairs · Tab overview · O soft shadows · P particles" : "Drag to orbit · wheel or pinch to zoom · right-drag to pan · Tab to walk · O soft shadows · P particles · L light";
}
export function setMode(m?: Loose) { state.mode = m; if (m === "walk") spawn(); else if (platform.pointerLock.supported && document.pointerLockElement === canvas) document.exitPointerLock(); layout(); }
S.setMode = setMode;
export function spawn() {
  const lv = S.world.levels[state.level], L = lv.L, ps = L.objects.find((o?: Loose) => o.typeId === "player_start"), P = state.P;
  let at = ps ? { x: ps.x + 0.5, z: ps.y + 0.5, a: (ps.rotation - 90) * Math.PI / 180 } : null;
  if (!at || !canStand(lv.nav, at.x, at.z)) { at = null; for (let y = 0; y < L.height && !at; y++) for (let x = 0; x < L.width; x++) if (canStand(lv.nav, x + 0.5, y + 0.5)) { at = { x: x + 0.5, z: y + 0.5, a: 0 }; break; } }
  if (!at) return;
  P.x = at.x; P.z = at.z; P.a = at.a; P.pitch = 0; P.vx = P.vz = 0; P.y = lv.baseY; state.travel = null;
}
export function updateLights(t?: Loose) {
  const walk = state.mode === "walk", lv = S.world.levels[state.level], P = state.P;
  const ref = walk ? [P.x, P.z] : [state.target.x, state.target.z];
  const near = walk ? lv.lights.map((l?: Loose) => ({ l, d: Math.hypot(l.x - ref[0], l.z - ref[1]) })).sort((a?: Loose, b?: Loose) => a.d - b.d).slice(0, POOL.length) : [];
  // A light at intensity 0 adds nothing to the picture, so it skips its shadow pass (six cube faces for these): in the overview all of them are off.
  // The flicker swings between 0.8 and 1.0 around its mean of 0.9. Under Reduce motion it holds at that mean, as first person holds its flicker at the mean (setReduceMotion in src/editor/raycaster.js).
  POOL.forEach((pl, i) => { const n = near[i]; if (!n) { pl.intensity = 0; pl.shadow.autoUpdate = false; return; } const l = n.l; pl.position.set(l.x, lv.group.position.y + l.y, l.z); rawColor(pl.color, l.color); pl.distance = l.r * REACH; pl.intensity = 1.25 * (FX.reduced ? 0.9 : 0.9 + 0.1 * Math.sin(t * 11 + l.seed) * Math.sin(t * 7.3 + l.seed * 2)) * Math.max(0, 1 - n.d / 22) * LIGHT_UNITS * TUNE.pool; pl.shadow.autoUpdate = pl.intensity > 0; });
  hand.intensity = (walk && !lv.open ? 0.55 : 0) * LIGHT_UNITS * TUNE.hand; hand.position.copy(camera.position);
}

/** Calls off a climb: the walker is back where he took the stairs, on the level that he was leaving. */
export function stopClimb() {
  const tr = state.travel;
  if (!tr) return;
  state.travel = null; Object.assign(state.P, { x: tr.from.x, z: tr.from.z, y: tr.from.y, vx: 0, vz: 0 }); layout();
}

/* ---------------- walking: same grid collision as the raycaster ---------------- */
export function canStand(nav?: Loose, x?: Loose, y?: Loose) {
  const cx = Math.floor(x), cy = Math.floor(y), w = nav.w, ok = (a?: Loose, b?: Loose) => a >= 0 && b >= 0 && a < w && b < nav.h && nav.floor[b * w + a] && !nav.solid[b * w + a];
  if (!ok(cx, cy)) return false;
  const fx = x - cx, fy = y - cy, r = RADIUS, Lf = fx < r, Rt = fx > 1 - r, Up = fy < r, Dn = fy > 1 - r;
  if (Lf && (nav.bw[cy * (w + 1) + cx] || !ok(cx - 1, cy))) return false;
  if (Rt && (nav.bw[cy * (w + 1) + cx + 1] || !ok(cx + 1, cy))) return false;
  if (Up && (nav.bn[cy * w + cx] || !ok(cx, cy - 1))) return false;
  if (Dn && (nav.bn[(cy + 1) * w + cx] || !ok(cx, cy + 1))) return false;
  const corner = (sx?: Loose, sy?: Loose, dx?: Loose, dy?: Loose) => { const nx = cx + sx, ny = cy + sy, vx = sx < 0 ? cx : cx + 1, vy = sy < 0 ? cy : cy + 1, a = ny >= 0 && ny < nav.h ? nav.bw[ny * (w + 1) + vx] : 1, b = nx >= 0 && nx < w ? nav.bn[vy * w + nx] : 1; return (a || b || !ok(nx, ny)) && Math.hypot(dx, dy) < r; };
  return !((Lf && Up && corner(-1, -1, fx, fy)) || (Rt && Up && corner(1, -1, 1 - fx, fy)) || (Lf && Dn && corner(-1, 1, fx, 1 - fy)) || (Rt && Dn && corner(1, 1, 1 - fx, 1 - fy)));
}
export function doorAhead() {
  const lv = S.world.levels[state.level], P = state.P, dx = Math.cos(P.a), dy = Math.sin(P.a);
  let cx = Math.floor(P.x), cy = Math.floor(P.z);
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, tdx = dx ? Math.abs(1 / dx) : 1e9, tdy = dy ? Math.abs(1 / dy) : 1e9;
  let tx = dx ? (dx > 0 ? cx + 1 - P.x : P.x - cx) * tdx : 1e9, ty = dy ? (dy > 0 ? cy + 1 - P.z : P.z - cy) * tdy : 1e9;
  for (let i = 0; i < 3; i++) {
    const vert = tx < ty, t = vert ? tx : ty; if (t > 1.4) return null;
    const key = vert ? (sx > 0 ? cx + 1 : cx) + "," + cy + ",w" : cx + "," + (sy > 0 ? cy + 1 : cy) + ",n", d = lv.doors.get(key);
    if (d) return { d, dist: t };
    if (vert ? lv.nav.bw[cy * (lv.nav.w + 1) + (sx > 0 ? cx + 1 : cx)] : lv.nav.bn[(sy > 0 ? cy + 1 : cy) * lv.nav.w + cx]) return null;
    if (vert) { cx += sx; tx += tdx; } else { cy += sy; ty += tdy; }
  }
  return null;
}
const doorName = (e?: Loose) => (lowName(e).toLowerCase() || (e.variant === "portcullis" || e.variant === "curtain" ? e.variant : e.variant + " door"));
const say = (s?: Loose) => { state.note = s; state.noteUntil = performance.now() + 1800; };
export function interact() {
  const lv = S.world.levels[state.level], hit = doorAhead();
  if (hit) {
    const d = hit.d;
    if (d.e.state === "locked") { say("Locked " + doorName(d.e) + "."); return; }
    // Too near along the look, or, for a look from the side, too near to the line itself: a door that closes on you holds you fast.
    if (d.target && (hit.dist < RADIUS + 0.12 || Math.abs(d.e.side === "n" ? state.P.z - d.e.y : state.P.x - d.e.x) < RADIUS)) { say("Step clear of the doorway to close it."); return; }
    d.target = d.target ? 0 : 1; d.e.state = d.target ? "open" : "closed";
    (d.e.side === "n" ? lv.nav.bn : lv.nav.bw)[d.idx] = d.target ? 0 : d.low ? FENCE_EDGE : 1; if (lv.bake) lv.bake.dirty = true; return;
  }
  const o = lv.nav.conn.get(Math.floor(state.P.z) * lv.nav.w + Math.floor(state.P.x));
  if (!o || !o.props.linkedObjectId) return;
  for (let i = 0; i < S.world.levels.length; i++) { const t = S.world.levels[i].L.objects.find((q?: Loose) => q.id === o.props.linkedObjectId); if (!t) continue; const [ew, eh] = effSize(t); // fly the camera through the floors to the other end
    state.travel = { t: 0, from: { x: state.P.x, z: state.P.z, y: state.P.y }, to: { x: t.x + ew / 2, z: t.y + eh / 2, y: S.world.levels[i].baseY }, level: i }; S.world.levels[i].group.visible = true; return; }
}
export function step(dt?: Loose) {
  const P = state.P, K = state.keys, lv = S.world.levels[state.level];
  if (state.travel) { const tr = state.travel; tr.t = FX.reduced ? 1 : Math.min(1, tr.t + dt / 0.9); const e = tr.t * tr.t * (3 - 2 * tr.t); P.x = tr.from.x + (tr.to.x - tr.from.x) * e; P.z = tr.from.z + (tr.to.z - tr.from.z) * e; P.y = tr.from.y + (tr.to.y - tr.from.y) * e; if (tr.t >= 1) { state.level = tr.level; state.travel = null; if (!canStand(S.world.levels[state.level].nav, P.x, P.z)) { P.x = Math.floor(P.x) + 0.5; P.z = Math.floor(P.z) + 0.5; } P.vx = P.vz = 0; layout(); toLevel(S.world.levels[state.level].L.id); } return; }
  P.a += ((K.ArrowRight ? 1 : 0) - (K.ArrowLeft ? 1 : 0)) * 2.4 * dt;
  const f = (K.w || K.ArrowUp ? 1 : 0) - (K.s || K.ArrowDown ? 1 : 0), s = (K.d ? 1 : 0) - (K.a ? 1 : 0), sp = K.Shift ? 5.6 : 3.3, ca = Math.cos(P.a), sa = Math.sin(P.a);
  let tx = ca * f - sa * s, tz = sa * f + ca * s; const m = Math.hypot(tx, tz); if (m) { tx = tx / m * sp; tz = tz / m * sp; }
  const k = 1 - Math.exp(-dt * 14); P.vx += (tx - P.vx) * k; P.vz += (tz - P.vz) * k;
  const n = Math.max(1, Math.ceil(Math.hypot(P.vx, P.vz) * dt / 0.1));
  for (let i = 0; i < n; i++) { const nx = P.x + P.vx * dt / n, nz = P.z + P.vz * dt / n; if (canStand(lv.nav, nx, P.z)) P.x = nx; else P.vx = 0; if (canStand(lv.nav, P.x, nz)) P.z = nz; else P.vz = 0; }
  P.y = lv.baseY;
}
export function hud(now?: Loose) {
  const lv = S.world.levels[state.level], P = state.P, walk = state.mode === "walk";
  let msg = "";
  if (walk && !state.travel) {
    const d = doorAhead(), o = lv.nav.conn.get(Math.floor(P.z) * lv.nav.w + Math.floor(P.x));
    if (now < state.noteUntil) msg = state.note;
    else if (d) msg = d.d.e.state === "locked" ? "Locked " + doorName(d.d.e) : "E  " + (d.d.target ? "Close " : "Open ") + doorName(d.d.e);
    else if (o) { let to = null; for (const q of S.world.levels) if (q.L.objects.some((x?: Loose) => x.id === o.props.linkedObjectId)) to = q.L.name; msg = to ? "E  " + NAMES[o.typeId] + " to " + to : NAMES[o.typeId] + ": not linked"; }
    const hz = lv.nav.hazard.get(Math.floor(P.z) * lv.nav.w + Math.floor(P.x)) || null;
    if (hz && hz !== state.lastHazard) { $("alert").textContent = (hz.props.label || NAMES[hz.typeId]) + (hz.props.trapDC != null ? "  ·  DC " + hz.props.trapDC : "") + "  ·  hazard"; $("alert").hidden = false; state.alertUntil = now + 2600; }
    state.lastHazard = hz;
  }
  if (!$("alert").hidden && (now > state.alertUntil || !walk)) $("alert").hidden = true;
  $("prompt").textContent = msg; $("prompt").hidden = !msg;
}
