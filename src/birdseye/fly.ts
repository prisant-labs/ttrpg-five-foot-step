// The fly-through.
// Part of the Bird's-eye page (src/birdseye/). Lifted from the one-script page prototypes/spike3d/index.html in R1.8 BE1; its code is the same apart from the import and export lines, the shared context S and the lines that S replaces.
import * as THREE from "three";
import { isFence } from "../core/fences.js";
import { S } from "./context.js";
import { $ } from "./page.js";
import { TAU } from "./data.js";
import { FX } from "./materials.js";
import { state } from "./walk.js";
import { easeBoth, endLift, lifting } from "./lift.js";

 // before the page's own handlers, so the press acts on the final view

/* ---------------- Bird's-eye fly-through and player photo ---------------- */
export let flight: Loose = null, noticeTimer: Loose = 0;
export function notice(message?: Loose, persistent = false) {
  clearTimeout(noticeTimer);
  $("dioramaStatus").textContent = message;
  if (!persistent && message) noticeTimer = setTimeout(() => { $("dioramaStatus").textContent = ""; }, 2500);
}
export function stopFlight() {
  if (!flight) return;
  flight = null;
  $("bFly").setAttribute("aria-pressed", "false");
  notice("");
}
export function orbitReason() {
  if (!S.world) return "Open a map first.";
  if (state.mode === "walk") return "Switch to Overview first.";
  return "";
}
const signedTurn = (angle?: Loose) => Math.atan2(Math.sin(angle), Math.cos(angle));
export const limit = (n?: Loose, lo?: Loose, hi?: Loose) => Math.min(hi, Math.max(lo, n));

/** Label each connected floor once. Walking collision also counts props and lets open doors through,
    so room membership uses floor and the actual map edges instead. */
function tourRooms(lv?: Loose) {
  const { w, h, floor } = lv.nav, n = w * h;
  const north = new Uint8Array(w * (h + 1)), west = new Uint8Array((w + 1) * h);
  for (const e of lv.L.edges) {
    if (isFence(e) || (e.type === "door" && e.variant === "archway")) continue; // a fence parts a yard, not two rooms: the tour looks over it
    if (e.side === "n") north[e.y * w + e.x] = 1;
    else west[e.y * (w + 1) + e.x] = 1;
  }
  const ids = new Int32Array(n), queue = new Int32Array(n), rooms = [];
  let id = 0, floorCount = 0, left = w, right = 0, top = h, bottom = 0;
  for (let start = 0; start < n; start++) {
    if (!floor[start] || ids[start]) continue;
    let head = 0, tail = 0, sx = 0, sz = 0;
    id++;
    const visit = (i?: Loose) => { if (floor[i] && !ids[i]) { ids[i] = id; queue[tail++] = i; } };
    visit(start);
    while (head < tail) {
      const i = queue[head++], x = i % w, z = Math.floor(i / w);
      sx += x; sz += z;
      left = Math.min(left, x); right = Math.max(right, x + 1);
      top = Math.min(top, z); bottom = Math.max(bottom, z + 1);
      if (x && !west[z * (w + 1) + x]) visit(i - 1);
      if (x + 1 < w && !west[z * (w + 1) + x + 1]) visit(i + 1);
      if (z && !north[i]) visit(i - w);
      if (z + 1 < h && !north[i + w]) visit(i + w);
    }
    floorCount += tail;
    if (tail < 4) continue;
    let closest = start, best = Infinity;
    for (let j = 0; j < tail; j++) {
      const i = queue[j], d = (i % w - sx / tail) ** 2 + (Math.floor(i / w) - sz / tail) ** 2;
      if (d < best || (d === best && i < closest)) { best = d; closest = i; }
    }
    rooms.push({ id, count: tail, x: closest % w + 0.5, z: Math.floor(closest / w) + 0.5 });
  }
  rooms.sort((a, b) => b.count - a.count || a.id - b.id);
  const remaining = rooms.slice(0, 16), order = [];
  const start = lv.L.objects.find((o?: Loose) => o.typeId === "player_start");
  let x = state.target.x, z = state.target.z;
  while (remaining.length) {
    let pick = 0, best = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const r = remaining[i];
      if (!order.length && start && ids[start.y * w + start.x] === r.id) { pick = i; break; }
      const d = (r.x - x) ** 2 + (r.z - z) ** 2;
      if (d < best) { pick = i; best = d; }
    }
    const room = remaining.splice(pick, 1)[0]; order.push(room); x = room.x; z = room.z;
  }
  const links = new Map();
  for (const { e } of lv.doors.values()) {
    const i = e.y * w + e.x;
    if (e.x >= w || e.y >= h || (e.side === "n" ? !e.y : !e.x)) continue;
    const a = ids[i], b = ids[i - (e.side === "n" ? w : 1)], key = [Math.min(a,b), Math.max(a,b)].join(",");
    if (a && b && a !== b && !links.has(key)) links.set(key, new THREE.Vector3(e.x + (e.side === "n" ? 0.5 : 0), 0, e.y + (e.side === "w" ? 0.5 : 0)));
  }
  return { floorCount, total: rooms.length, order, links, left, right, top, bottom };
}
function makeTour(lv?: Loose) {
  const { floorCount, total, order, links, left, right, top, bottom } = tourRooms(lv);
  if (!floorCount) return null;
  const glide = 1.5, ease = 0.75;
  const maxLength = (60 - glide - ease) * 6;
  let curve: Loose, length: Loose;
  while (order.length >= 2) {
    const points = [];
    for (const [i, room] of order.entries()) {
      if (i) {
        const a = order[i - 1].id, b = room.id, door = links.get([Math.min(a,b), Math.max(a,b)].join(","));
        if (door) points.push(door);
      }
      points.push(new THREE.Vector3(room.x, 0, room.z));
    }
    curve = new THREE.CatmullRomCurve3(points);
    curve.arcLengthDivisions = Math.max(200, points.length * 64);
    length = curve.getLength();
    if (length <= maxLength) break;
    order.pop();
  }
  const lap = order.length < 2;
  if (lap) length = Math.min(Math.min(right - left, bottom - top) * 0.25 * TAU, maxLength);
  const duration = limit(length / 2 + glide + ease, lap ? 13 : 8, 60);
  const speed = length / (duration - glide - ease);
  const steps = Math.max(lap ? 32 : 2, Math.ceil(length * 4)), path = new Float64Array((steps + 1) * 3);
  const point = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, j = i * 3;
    if (lap) { path[j] = (left + right) / 2 + length / TAU * Math.cos(t * TAU); path[j + 1] = (top + bottom) / 2 + length / TAU * Math.sin(t * TAU); }
    else { curve.getPointAt(t, point); path[j] = point.x; path[j + 1] = point.z; }
  }
  const cap = 0.6 * length / (steps * speed);
  for (let i = 0; i <= steps; i++) {
    const j = i * 3, a = Math.max(0, j - 3), b = Math.min(steps * 3, j + 3);
    const desired = Math.atan2(path[a + 1] - path[b + 1], path[a] - path[b]);
    path[j + 2] = i ? path[j - 1] + limit(signedTurn(desired - path[j - 1]), -cap, cap) : desired;
  }
  return { path, steps, rooms: order, dropped: total - order.length, lap, duration, speed, length, glide, ease };
}
export function fly() {
  if (flight) { stopFlight(); return; }
  const reason = orbitReason() || (S.sideBySide ? "Switch Levels to Stacked to fly." : FX.reduced ? "Fly through is off while Reduce motion is on." : "");
  if (reason) { notice(reason); return; }
  if (lifting) endLift();
  const tour = makeTour(S.world.levels[state.level]);
  if (!tour) { notice("This level has no floor to fly over."); return; }
  flight = { ...tour, t: 0, prev: null, hold: false, x: state.target.x, z: state.target.z, yaw: state.yaw, pitch: state.pitch, dist: state.dist };
  $("bFly").setAttribute("aria-pressed", "true");
  notice("Any key or click stops the fly-through" + (tour.dropped ? " · " + tour.dropped + " rooms skipped" : ""), true);
}
/** The path is already evenly spaced. Read just two samples and write the existing orbit pose. */
export function flyFrame(now?: Loose) {
  const f = flight;
  if (FX.reduced) { stopFlight(); return; }
  if (!f.hold && f.prev !== null) f.t += limit((now - f.prev) / 1000, 0, 0.1);
  f.prev = now;
  if (f.t >= f.duration) {
    state.target.x = f.x; state.target.z = f.z; state.yaw = f.yaw; state.pitch = f.pitch; state.dist = f.dist;
    stopFlight(); return;
  }
  const end = f.duration - f.glide, t = Math.min(f.t, end), rest = end - t, e = f.ease;
  const travel = t < e ? t * t / (2 * e) : rest < e ? end - e - rest * rest / (2 * e) : t - e / 2;
  const sample = limit(travel / (end - e) * f.steps, 0, f.steps);
  const i = Math.min(Math.floor(sample), f.steps - 1), j = 3 * i, k = sample - i, p = f.path;
  const blend = easeBoth(limit(Math.min(f.t, f.duration - f.t) / f.glide, 0, 1));
  const x = p[j] + (p[j + 3] - p[j]) * k, z = p[j + 1] + (p[j + 4] - p[j + 1]) * k;
  const yaw = p[j + 2] + (p[j + 5] - p[j + 2]) * k;
  state.target.x = f.x + (x - f.x) * blend; state.target.z = f.z + (z - f.z) * blend;
  state.yaw = blend === 1 ? yaw : f.yaw + signedTurn(yaw - f.yaw) * blend;
  state.pitch = f.pitch + (1.05 - f.pitch) * blend; state.dist = f.dist + (8 - f.dist) * blend;
}
