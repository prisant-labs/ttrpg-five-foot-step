// The player photo and its diorama.
// Part of the Bird's-eye page (src/birdseye/). Lifted from the one-script page prototypes/spike3d/index.html in R1.8 BE1; its code is the same apart from the import and export lines, the shared context S and the lines that S replaces.
import * as THREE from "three";
import { S } from "./context.js";
import { $, embedded, handSnapshot } from "./page.js";
import { POOL, canvas, renderer, sceneCalls, scene, sun } from "./renderer.js";
import { FX } from "./materials.js";
import { buildLevel } from "./build.js";
import { layout, state } from "./walk.js";
import { endLift, lifting } from "./lift.js";
import { flight, fly, flyFrame, limit, notice, orbitReason, stopFlight } from "./fly.js";
import { platform } from "../platform/index.js";

export let playerMap: Loose = null, photoWorld: Loose = null, dmWorld: Loose = null, shot: Loose = null, coverPending = false;
export let photoReason = "", buildMs = 0, lookMs = 0, captureCalls = 0;
S.rawCapture = null; S.observeRaw = false; S.failCapture = false;
const editorOnly = "For a player photo, open this map from the editor.";
let sourceReason = editorOnly;
const reopen = embedded ? "Refresh Bird’s-eye in the editor." : "Press New tab in the editor again.";
/** True once the map in the editor is not the one this page was handed. The page keeps its own copy, so a door that has since become secret would still be a door
    on a photo for the players. The editor takes the Player copy out of the hand-over at the first edit or change of map (retirePlayerCopy in ui.ts), and writes a new
    one when it hands a map over again. So the page looks when it hears of a write and before each photo, and what it has once seen stays true until it is loaded
    again. A hand-over it cannot read counts as changed. The time in the hand-over is left out: the same map handed over again is no change. */
let changed = false;
function mapChanged() {
  if (!changed) try {
    const now = JSON.parse(platform.birdseye.handoff.read()!);
    changed = now.json !== handSnapshot.json || now.player !== handSnapshot.player;
  } catch (e) { changed = true; }
  return changed;
}
if (handSnapshot) platform.birdseye.handoff.onChangedElsewhere(mapChanged);
export function readPlayer(hand?: Loose, map?: Loose) {
  sourceReason = "This hand-over has no Player copy. " + reopen;
  if (hand.player === null) sourceReason = "This map is too large for a player photo in this browser. Use Export with the Player copy.";
  if (!hand.player) return;
  sourceReason = "The Player copy does not match this map. " + reopen;
  try {
    const copy = JSON.parse(hand.player);
    if (copy.levels.length !== map.levels.length || !copy.levels.every((lv?: Loose, i?: Loose) => typeof lv.id === "string" && lv.id === map.levels[i].id)) return;
    playerMap = copy; sourceReason = "";
  } catch (e) { /* the DM can still use the overview */ }
}
function photoProblem() {
  return orbitReason() || (!playerMap ? sourceReason : mapChanged() ? "The map in the editor has changed since this view opened. " + reopen : "") || (S.sideBySide ? "The photo shows one level, as the Player copy does. Switch Levels to Stacked." : "");
}
function refusePhoto(reason?: Loose) { photoReason = reason; notice(reason); }
function swapRoot(next?: Loose) {
  scene.remove(S.world.root); S.world = next; scene.add(S.world.root);
  sun.shadow.needsUpdate = true;
  for (const light of POOL) if (light.shadow.map) light.shadow.needsUpdate = true;
  layout();
}
function restoreWorld() {
  if (dmWorld) { swapRoot(dmWorld); dmWorld = null; }
  if (S.world) S.flameSink = S.world.levels[S.world.levels.length - 1].flames;
}
function disposePhotoWorld() {
  const shared = new Set(), owned = new Set<Loose>();
  S.world.root.traverse((o?: Loose) => {
    if (o.geometry) { shared.add(o.geometry); shared.add(o.geometry.userData.tileSource); }
    if (o.material) shared.add(o.material);
  });
  photoWorld.root.traverse((o?: Loose) => {
    if (o.isInstancedMesh) o.dispose(); // r128 keeps the instance matrix and colours on the mesh
    if (o.shadow) o.shadow.dispose(); // releases a light's own render targets, if allocated
    if (o.material && !shared.has(o.material)) owned.add(o.material);
    const g = o.geometry;
    if (!g || shared.has(g)) return;
    if (g.userData.tileSource) {
      // A tile owns its bounding sphere and vertex bindings. Its index and attributes belong to the source.
      g.setIndex(null);
      for (const name of Object.keys(g.attributes)) g.deleteAttribute(name);
    }
    owned.add(g);
  });
  for (const resource of owned) resource.dispose();
  for (const lv of photoWorld.levels) if (lv.bake) lv.bake.tex.dispose();
}
function resetDiorama() {
  restoreWorld(); stopFlight();
  if (shot) shot = null;
  if (photoWorld) disposePhotoWorld();
  photoWorld = null; playerMap = null; sourceReason = editorOnly; S.rawCapture = null;
}
S.resetDiorama = resetDiorama;
function copyPivot(dest?: Loose, src?: Loose) {
  dest.position.copy(src.position); dest.rotation.copy(src.rotation);
}
function preparePhoto() {
  const reason = photoProblem();
  if (reason) { shot = null; refusePhoto(reason); return; }
  if (!photoWorld) {
    const start = performance.now(), root = new THREE.Group(), set = S.world.set;
    const levels = playerMap.levels.map((level?: Loose) => buildLevel(playerMap, level, set));
    for (const lv of levels) root.add(lv.group);
    photoWorld = { map: playerMap, root, set, levels }; buildMs = performance.now() - start;
  }
  for (const [i, lv] of photoWorld.levels.entries()) {
    for (const [key, d] of lv.doors) {
      const src = S.world.levels[i].doors.get(key);
      if (!src) continue;
      if (src.e.state !== d.e.state && lv.bake) lv.bake.dirty = true;
      d.e.state = src.e.state; d.target = src.target; d.open = src.open;
      copyPivot(d.pivot, src.pivot);
      if (d.pivot.userData.twin && src.pivot.userData.twin) copyPivot(d.pivot.userData.twin, src.pivot.userData.twin);
    }
    lv.ao.visible = FX.ao;
    if (lv.parts) { lv.parts.group.visible = FX.particles; lv.parts.at = null; }
  }
  shot.level = state.level; shot.pending = false;
  const cover = $("photoCover");
  cover.style.transition = "none"; cover.style.background = FX.reduced ? "#0d1114" : "white"; cover.style.opacity = "1"; coverPending = true;
  dmWorld = S.world; swapRoot(photoWorld);
  for (const [i, lv] of S.world.levels.entries()) lv.group.visible = i === state.level;
  if (S.failCapture) { S.failCapture = false; throw new Error("Photo capture interrupted"); }
}
export function beforeDioramaFrame(now?: Loose) {
  if (dmWorld) { restoreWorld(); shot = null; refusePhoto("Could not take the photo. Try again."); }
  if (flight) flyFrame(now);
  if (shot && shot.pending) {
    try { preparePhoto(); }
    catch (e) { shot = null; restoreWorld(); refusePhoto("Could not take the photo. Try again."); }
  }
}
export function takePhoto() {
  if (shot) { notice("Already saving a photo…"); return; }
  stopFlight();
  const reason = photoProblem();
  if (reason) { refusePhoto(reason); return; }
  if (lifting) endLift();
  photoReason = ""; S.rawCapture = null; shot = { pending: true, level: 0 };
  notice("Saving photo…", true);
}
/** Separable box filter, clamped at the picture edges. The vertical pass blends and grades
    in place, so only the source pixels and one horizontal blur buffer accompany the canvas. */
export function miniature(img?: Loose) {
  const { width: w, height: h, data } = img;
  const radius = Math.max(1, Math.round(h * 0.015)), span = 2 * radius + 1, row = w * 4;
  const tmp = new Uint8ClampedArray(data.length);
  for (let y = 0; y < h; y++) for (let c = 0; c < 3; c++) {
    const base = y * row + c;
    let sum = 0;
    for (let j = -radius; j <= radius; j++) sum += data[base + limit(j, 0, w - 1) * 4];
    for (let x = 0; x < w; x++) {
      tmp[base + x * 4] = sum / span;
      sum += data[base + Math.min(w - 1, x + radius + 1) * 4] - data[base + Math.max(0, x - radius) * 4];
    }
  }
  const sums = new Int32Array(w * 3);
  for (let j = -radius; j <= radius; j++) {
    const start = limit(j, 0, h - 1) * row;
    for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) sums[x * 3 + c] += tmp[start + 4 * x + c];
  }
  for (let y = 0; y < h; y++) {
    const blend = limit((Math.abs(y / Math.max(1, h - 1) - 0.5) - 0.15) / 0.35, 0, 1);
    const add = Math.min(h - 1, y + radius + 1) * row, drop = Math.max(0, y - radius) * row;
    for (let x = 0; x < w; x++) {
      const i = y * row + x * 4, s = x * 3;
      const r = data[i] + (sums[s] / span - data[i]) * blend;
      const g = data[i + 1] + (sums[s + 1] / span - data[i + 1]) * blend;
      const b = data[i + 2] + (sums[s + 2] / span - data[i + 2]) * blend;
      const grey = 0.299 * r + 0.587 * g + 0.114 * b;
      data[i] = ((r - grey) * 1.25 + grey - 128) * 1.08 + 128;
      data[i + 1] = ((g - grey) * 1.25 + grey - 128) * 1.08 + 128;
      data[i + 2] = ((b - grey) * 1.25 + grey - 128) * 1.08 + 128;
      for (let c = 0; c < 3; c++) sums[s + c] += tmp[add + x * 4 + c] - tmp[drop + x * 4 + c];
    }
  }
  return img;
}
function savePhoto(job?: Loose, picture?: Loose, ctx?: Loose) {
  if (job !== shot) { picture.width = 0; return; }
  try {
    if (S.observeRaw) S.rawCapture = picture.toDataURL();
    const start = performance.now();
    ctx.putImageData(miniature(ctx.getImageData(0, 0, picture.width, picture.height)), 0, 0);
    lookMs = performance.now() - start;
    picture.toBlob((blob?: Loose) => {
      picture.width = 0;
      if (job !== shot) return;
      shot = null;
      if (!blob) { refusePhoto("Could not save the photo."); return; }
      blob.arrayBuffer().then((bytes?: Loose) => platform.files.save({ suggestedName: "handout-birdseye-level-" + (job.level + 1) + ".png", mime: "image/png", data: new Uint8Array(bytes) }))
        .then((out?: Loose) => {
          if (out.status === "saved") notice("Photo saved");
          else if (out.status === "cancelled") notice("Photo not saved");
          else refusePhoto("Could not save the photo.");
        })
        .catch(() => refusePhoto("Could not save the photo."));
    }, "image/png");
  } catch (e) { picture.width = 0; shot = null; refusePhoto("Could not save the photo."); }
}
export function afterDioramaFrame() {
  if (dmWorld) {
    try {
      const picture = document.createElement("canvas");
      picture.width = canvas.width; picture.height = canvas.height;
      const ctx = picture.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(canvas, 0, 0);
      captureCalls = sceneCalls();
      setTimeout(savePhoto, 0, shot, picture, ctx);
    } catch (e) { shot = null; refusePhoto("Could not copy the photo."); }
    finally { restoreWorld(); }
  } else if (coverPending) {
    coverPending = false;
    const cover = $("photoCover");
    if (cover) { cover.style.transition = FX.reduced ? "none" : "opacity 250ms"; cover.style.opacity = "0"; }
  }
}
$("bPhoto").onclick = takePhoto; $("bFly").onclick = fly;
for (const type of ["pointerdown", "wheel", "keydown"]) window.addEventListener(type, (e: Loose) => {
  if (flight && !(e.target.closest?.("#bFly") && (type === "pointerdown" || (type === "keydown" && (e.key === "Enter" || e.key === " "))))) stopFlight();
}, true);
document.addEventListener("visibilitychange", () => { if (document.hidden) stopFlight(); });
window.addEventListener("drop", stopFlight, true);
S.onDiorama = (type?: Loose) => {
  if (type === "gridwalk:fly") fly();
  else if (type === "gridwalk:photo") takePhoto();
  else {
    stopFlight();
    if (type === "gridwalk:leave") shot = null;
  }
};
