// Loading maps, the test hook (window.Spike) and the hand-off from the editor.
// Part of the Bird's-eye page (src/birdseye/). Lifted from the one-script page prototypes/spike3d/index.html in R1.8 BE1; its code is the same apart from the import and export lines, the shared context S and the lines that S replaces.
import * as THREE from "three";
import { S } from "./context.js";
import { $, embedded, handSnapshot, toMap } from "./page.js";
import { LIGHTS } from "./data.js";
import { LIGHT_UNITS, POOL, SHADOW, TUNE, applyTune, renderer, sceneCalls } from "./renderer.js";
import { FX, MOTION } from "./materials.js";
import { PROPS, kit } from "./models.js";
import { FLOATING, setFX, setReduced } from "./effects.js";
import { INK, PARCHMENT, inkDraw, inkOn, inkPair } from "./ink.js";
import { BASE_TOP, TILT_CAP, creatureInfo, loadPictures, readCreatures, standNow } from "./standees.js";
import { loadMap } from "./build.js";
import { PATCHES } from "./shaderpatch.js";
import { platform } from "../platform/index.js";
import { canStand, doorAhead, interact, layout, setMode, state } from "./walk.js";
import { LIFT_S, endLift, leaveLift, lifting, startLift } from "./lift.js";
import { flight, fly, stopFlight } from "./fly.js";
import { buildMs, captureCalls, lookMs, miniature, photoReason, photoWorld, readPlayer, takePhoto } from "./photo.js";
import { fps, frame } from "./frame.js";
import { takeKeys } from "./input.js";
import { POSTFX, setPostfx } from "./postfx.js";

/* ---------------- loading ---------------- */
function accept(data?: Loose, source?: Loose, creatures?: Loose) {
  // LIBRARY_KIND of src/core/model.ts, written out: this page does not load the editor's core.
  if (data && data.kind === "five-foot-step-prebuilts") { need("That file holds prebuilts, not a map", "To add them to your own, go back to the map in the editor, choose File, then Open, and pick this\u00a0file."); return; }
  if (!data || !Array.isArray(data.levels) || !data.levels.length || !Array.isArray(data.levels[0].cells)) { need("That file is not a Five Foot Step map", "Expected the JSON the editor saves: an object with a levels array. " + (source || "")); return; }
  try { loadMap(data, creatures); } catch (e: Loose) { need("Could not build that map", e.message); }
}
function need(title?: Loose, text?: Loose) { window.early.keydown = null; endLift(); $("card").hidden = false; $("cardTitle").textContent = title; $("cardText").textContent = text; }
function loadSample(id?: Loose) { fetch("maps/" + id + ".json").then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }).then((d) => { accept(d); takeKeys(); }).catch(() => need("Load a map", "The built-in samples could not be fetched here. Save a map from the Five Foot Step editor and load the JSON file.")); }
$("selMap").onchange = (ev: Loose) => { if (ev.target.value) loadSample(ev.target.value); ev.target.blur(); };
// Open and drop go through the platform: the picker starts inside the click, and a drop anywhere on the window opens the map (an id the page does not have names the whole window).
const arrived = (file?: Loose) => { let d = null; if (!("failed" in file)) { try { d = JSON.parse(file.text); } catch (e) { d = null; } } accept(d, file.name); takeKeys(); };
$("bLoad").onclick = $("cardBtn").onclick = () => { platform.files.open().then((file) => { if (file) arrived(file); }); };
platform.files.watchArrivals({ dropZone: "window", arrive: arrived });
// THREE and renderer are for the browser tests: three.js is no longer a global, and their pixel probes and renderer hooks need it (e2e/birdseye-lib/no-external.cjs).
window.Spike = { THREE, get renderer() { return renderer; }, state, setMode, interact, get world() { return S.world; }, canStand: (x?: Loose, z?: Loose) => canStand(S.world.levels[state.level].nav, x, z), doorAhead: () => { const d = doorAhead(); return d ? { state: d.d.e.state, variant: d.d.e.variant, dist: d.dist } : null; }, info: () => ({ fps, calls: sceneCalls(), shadowCalls: SHADOW.calls, tris: renderer.info.render.triangles, level: state.level, mode: state.mode, x: state.P.x, z: state.P.z, y: state.P.y, pointShadows: POOL.filter((l) => l.castShadow && l.shadow.autoUpdate).length }) };
window.Spike.shadow = SHADOW; // { split, calls }: the point-light shadow split (renderer.ts) can be switched off to measure it
window.Spike.shaderPatches = () => JSON.parse(JSON.stringify(PATCHES)); // the shader chunk patches that applied, for e2e/birdseye-effects.cjs (V-4)
window.Spike.fly = { get on() { return !!flight; }, start: () => { if (!flight) fly(); }, stop: stopFlight,
  at(t: Loose) { if (flight) { flight.t = t; flight.hold = true; } }, get tour() { return flight; }, get path() { return flight && flight.path; } };
window.Spike.photo = { take: takePhoto, miniature, observeRaw(on: Loose) { S.observeRaw = on; S.rawCapture = null; }, get raw() { return S.rawCapture; },
  get reason() { return photoReason; }, failNext() { S.failCapture = true; }, get cached() { return !!photoWorld; },
  get stats() { return { buildMs, lookMs, captureCalls, ...renderer.info.memory }; },
  bake(level: Loose, player: Loose) { const b = (player ? photoWorld : S.world)?.levels[level]?.bake; if (!b) return undefined; const cv = document.createElement("canvas"); cv.width = b.w; cv.height = b.h; cv.getContext("2d")!.putImageData(new ImageData(Uint8ClampedArray.from(b.tex.image.data as Uint8Array), b.w, b.h), 0, 0); return cv.toDataURL(); } };
// Test hooks for the screenshot script: switch effects and read particle state without clicking.
// The lift's test hooks: play(view) starts it on the loaded map from an editor view { ox, oy, zoom }; at(t) pins its clock at t seconds; skip() ends it.
// The floor check's hooks (test/every-object.cjs): the lowest point of one object's model built alone, in cells above its floor (null
// with no model), and whether it hovers on purpose. A flame built here joins flameSink, the flicker list, so call it after any screenshot.
window.Spike.tune = { table: TUNE, apply: applyTune }; // the re-tune table (renderer.ts), for scripts that try numbers without a rebuild
window.Spike.postfx = { get on() { return POSTFX.on; }, get ready() { return POSTFX.ready; }, get composerFrames() { return POSTFX.composerFrames; }, get plainFrames() { return POSTFX.plainFrames; }, set: (on: boolean) => setPostfx(!!on) }; // the add-on effect composer seam (postfx.ts), off by default; set(true) loads the chunk and resolves when it is ready
window.Spike.lowest = (id?: Loose, w?: Loose, h?: Loose) => {
  if (!PROPS[id]) return null;
  const g = new THREE.Group(), v = new THREE.Vector3(); PROPS[id](kit(g), w, h); g.updateMatrixWorld(true);
  let lo = Infinity; g.traverse((m: Loose) => { if (m.isMesh) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) lo = Math.min(lo, v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).y); } });
  return lo;
};
window.Spike.floating = (id?: Loose) => FLOATING.has(id);
window.Spike.lift = { get on() { return !!lifting; }, get t() { return lifting ? lifting.t : null; }, get back() { return !!(lifting && lifting.back); }, leave: (v?: Loose) => leaveLift(v), play: (v?: Loose) => { if (v) S.liftView = v; startLift(); }, at: (t?: Loose) => { if (lifting) { lifting.t = t; lifting.hold = true; } }, skip: () => endLift(), S: LIFT_S };
// The creature standees' test hooks: info() lists the types handed over (in cells), now is the overview's lean and turn of the last frame, levels() gives each level's standee meshes and contact shadows.
window.Spike.stand = { now: standNow, TILT_CAP, BASE_TOP, info: () => (creatureInfo ? [...creatureInfo.entries()].map(([id, e]) => ({ id, w: e.w, h: e.h, lift: e.lift, tiny: e.tiny, picture: !!e.mat })) : null), levels: () => S.world.levels.map((lv?: Loose) => (lv.stand ? { types: lv.stand.types.map((t?: Loose) => ({ id: t.info.id, im: t.im, n: t.n, xz: t.xz, info: t.info })), shadow: lv.stand.shadow, bases: lv.stand.bases } : null)) };
// The pins over hidden markers (pins.ts): each level's marker count and the ids of the markers that have a pin in the last frame drawn, or null for a level with no marker (and for every level of the player photo).
window.Spike.pins = () => S.world.levels.map((lv?: Loose) => (lv.pins ? { markers: lv.pins.at.length, shown: lv.pins.shown.slice(), drawn: lv.pins.heads.visible ? lv.pins.heads.count : 0 } : null));
// The party's start (pins.ts): for each level, null without one, else whether its sign shows and the signs' places and turns.
window.Spike.starts = () => S.world.levels.map((lv?: Loose) => (lv.starts ? { visible: lv.starts.visible, at: lv.starts.children.map((c?: Loose) => [c.position.x, c.position.z, c.rotation.y]) } : null));
window.Spike.fx = { get light() { return FX.light; }, setLight: (on?: Loose) => setFX("light", on), get look() { return FX.look; }, setLook: (on?: Loose) => setFX("look", on), table: () => LIGHTS, rays: (i?: Loose) => S.world.levels[i].bake && S.world.levels[i].bake.rays(), bake: () => S.world.levels.map((lv?: Loose) => (lv.bake ? { w: lv.bake.w, h: lv.bake.h, pending: lv.bake.pending, drawMs: +lv.bake.ms.toFixed(2), buildMs: +lv.bake.buildMs.toFixed(2), on: lv.floorMats.some((m?: Loose) => !!m.lightMap && m.lightMapIntensity > 0) } : null)),
  get shadows() { return FX.ao; }, get particles() { return FX.particles; }, get reduced() { return FX.reduced; }, setShadows: (on?: Loose) => setFX("ao", on), setParticles: (on?: Loose) => setFX("particles", on), setReduced: (on?: Loose) => setReduced(!!on),
  get clock() { return MOTION.time.value; }, // the time that water, lava and smoke are drawn at: moves every frame, or stays at STILL_TIME under Reduce motion
  lights: () => POOL.map((l) => l.intensity / LIGHT_UNITS), // the pooled torch lights' brightness this frame: they flicker with motion on and hold at the mean under Reduce motion
  floors: () => { const lv = S.world.levels[state.level]; const o: Dict = Object.create(null); for (const c of lv.group.children) if (c.userData.terrain) o[c.userData.terrain] = Object.prototype.hasOwnProperty.call(c.material, "customProgramCacheKey") ? c.material.customProgramCacheKey() : "still"; return o; }, // each floor terrain's material: "still" or "moving-<kind>"
  smoke: () => { const lv = S.world.levels[state.level]; const s = lv.parts && lv.parts.group.children.find((c?: Loose) => c.geometry.attributes.puff); if (!s) return null; const p = s.geometry.attributes.position; return [p.count, p.getX(0), p.getY(0), p.getZ(0)]; },
  sample: () => { const lv = S.world.levels[state.level]; if (!lv.parts) return null; const p = lv.parts.group.children[0].geometry.attributes.position; return [p.getX(0), p.getY(0), p.getZ(0)]; } };
window.Spike.ink = { get on() { return inkOn(); }, get sw() { return INK.sw; }, get style() { return INK.style; }, pair: () => inkPair(), get webgl2() { return renderer.capabilities.isWebGL2; }, get target() { return INK.rt ? { w: INK.rt.width, h: INK.rt.height, samples: INK.rt.samples || 0, depthType: INK.rt.depthTexture.type } : null; }, table: () => PARCHMENT, draw: inkDraw }; // test hook; draw is one whole frame, as frame() makes it
// Inside the editor (?embed=1): let Esc in the overview hand control back. (The bar is hidden near the top, before the three.js check.)
if (embedded) {
  window.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && state.mode !== "walk" && window.parent !== window) toMap(); });
}
function fromEditor() {
  if (!/[?&]from=editor(&|$)/.test(location.search)) return false;
  const handoff = handSnapshot;
  if (!handoff || !handoff.json) { need("No map from the editor", "Press 3D in the editor to open its map here, or load a saved map file."); return true; }
  let data = null; try { data = JSON.parse(handoff.json); } catch (e) { data = null; }
  if (!$("selMap").querySelector('option[value=""]')) $("selMap").prepend(new Option("From the editor", ""));
  $("selMap").value = "";
  const open = (cr?: Loose) => {
    if (window.early.left) return; // the editor went back to its map while this page was loading (#178): it is about to be removed
    accept(data, "(from the editor)", cr);
    if (S.world && S.world.map === data) readPlayer(handoff, data);
    if (S.world && Number.isInteger(handoff.level) && handoff.level >= 0 && handoff.level < S.world.levels.length) { state.level = handoff.level; layout(); }
    takeKeys(); startLift(); // only a first open from the Map view carries &lift= (Refresh and New tab do not)
  };
  const cr = readCreatures(handoff.creatures); // a map with creatures waits for their pictures to decode (a few milliseconds); any other map opens at once, as it always did
  if (cr) loadPictures(cr).then(() => open(cr)); else open(null);
  return true;
}
if (!fromEditor()) loadSample("sunken-keep");
requestAnimationFrame(frame);
