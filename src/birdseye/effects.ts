// Soft shadows, particles, flames and torch light.
// Part of the Bird's-eye page (src/birdseye/). Lifted from the one-script page prototypes/spike3d/index.html in R1.8 BE1; its code is the same apart from the import and export lines, the shared context S and the lines that S replaces.
import * as THREE from "three";
import { isFence } from "../core/fences.js";
import { S } from "./context.js";
import { $ } from "./page.js";
import { BLOCKS, CONNECTORS, HAZARDS, LIGHTS, T, TALL, TAU } from "./data.js";
import { offsetMat } from "./geometry.js";
import { castLight, lightGrid } from "./light.js";
import { litSquares } from "./glow.js";
import { levelOwn } from "./release.js";
import { LIGHT_UNITS, TUNE } from "./renderer.js";
import { beginPatch, patchChunk } from "./shaderpatch.js";
import { FX, MOTION, STILL_TIME, motionQuery, motionReduced, prng } from "./materials.js";
import { cellOf, effSize } from "./worldstate.js";
import { platform } from "../platform/index.js";
import type { PrefKey } from "../platform/types.js";

/* ---------------- soft shadows and particles ---------------- */
/* Soft contact shadows are baked: soft dark decals lie on the floor along every wall base, up the foot of every wall, and under every solid object.
   It needs no depth pass, so it works in three.js r128 and in software rendering, and it costs three extra draw calls per level.
   Where two walls meet, their decals overlap and the corner darkens by itself. */
export const FLOATING = new Set(["note_pin", "monster_spawn", "treasure"]); // these markers hover above the floor as gems, so they get no contact shadow
// #96 lane C (nine new settings)
["floating_rock", "wisp_light"].forEach((id) => FLOATING.add(id));
// #46 lane B (objects for existing settings)
[].forEach((id) => FLOATING.add(id));
let aoTex: Loose = null;
function aoTextures() {
  if (aoTex) return aoTex;
  const edge = document.createElement("canvas"); edge.width = 4; edge.height = 128; let c = edge.getContext("2d")!;
  for (let y = 0; y < 128; y++) { const v = 1 - y / 127; c.fillStyle = "rgba(0,0,0," + (0.62 * Math.pow(1 - v, 2.2)).toFixed(3) + ")"; c.fillRect(0, y, 4, 1); }
  const blob = document.createElement("canvas"); blob.width = blob.height = 64; c = blob.getContext("2d")!; const id = c.createImageData(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const dx = (x + 0.5) / 32 - 1, dy = (y + 0.5) / 32 - 1, n = Math.pow(Math.pow(Math.abs(dx), 4) + Math.pow(Math.abs(dy), 4), 0.25), t = Math.min(1, Math.max(0, (n - 0.3) / 0.7)); id.data[(y * 64 + x) * 4 + 3] = Math.round(255 * 0.6 * (1 - t * t * (3 - 2 * t))); }
  c.putImageData(id, 0, 0);
  const mk = (cv?: Loose) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; };
  // forceSinglePass: since the three.js upgrade a see-through two-sided material is drawn twice (back faces, then front) unless it says otherwise, and a flat black decal gains nothing from that (#341)
  const DECAL = (t?: Loose): THREE.MeshBasicMaterialParameters => ({ map: t, color: 0x000000, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mm = (t?: Loose) => offsetMat(new THREE.MeshBasicMaterial(DECAL(t)));
  const lit = (m: Loose) => { const l = offsetMat(m); l.vertexColors = true; return l; }; // the new look: each corner of a patch says how dark it is there
  const e = mk(edge), b = mk(blob); aoTex = { edge: mm(e), blob: mm(b), edgeLit: lit(new THREE.MeshBasicMaterial(DECAL(e))), blobLit: lit(new THREE.MeshBasicMaterial(DECAL(b))) };
  return aoTex;
}
/** With the new look the patches know where the lamps are: none lies under a lamp or a flame, whose own light would fill it, and near a lamp that can see the square the others are fainter. They are also a little lighter everywhere. */
const SOFT = 0.8, FILL = 0.75;
export function buildAO(L?: Loose, edges?: Loose, fresh = false) {
  const grp = new THREE.Group(), w = L.width, h = L.height, D = 0.62, VH = 0.8, Y = 0.006, off = T / 2 + 0.004, M = aoTextures();
  const flo: Loose = [], uvf: Loose = [], wal: Loose = [], uvw: Loose = [], blo: Loose = [], uvb: Loose = [], shf: Loose = [], shw: Loose = [], shb: Loose = [];
  const lit = fresh ? litSquares(L, edges) : null, shade = (x: number, y: number) => SOFT * (1 - FILL * Math.min(1, 1.4 * lit![y * w + x]));
  /** How dark a corner of square (x, y) is, on the side of the square (nx, ny): halfway between the two where no wall is between them, so that the shade runs on from square to square. */
  const half = (x: number, y: number, nx: number, ny: number) => { const s = shade(x, y); return !cellOf(L, nx, ny) || edges.has(Math.max(x, nx) + "," + Math.max(y, ny) + "," + (nx === x ? "n" : "w")) ? s : (s + shade(nx, ny)) / 2; };
  const shaded = (list: Loose, a: number, b: number, c: number, d: number) => { for (const v of [a, b, c, a, c, d]) list.push(1, 1, 1, v); };
  const quad = (pos?: Loose, uv?: Loose, a?: Loose, b?: Loose, c?: Loose, d?: Loose) => { for (const i of [a, b, c, a, c, d]) { pos.push(i[0], i[1], i[2]); uv.push(i[3], i[4]); } };
  const walled = (x?: Loose, y?: Loose, side?: Loose) => { const e = edges.get(x + "," + y + "," + side); return !!e && (e.type === "wall" || e.type === "window" || e.type === "secret") && !isFence(e); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!L.cells[y][x]) continue;
    if (lit) for (const side of [[x, y, "n"], [x, y + 1, "n"], [x, y, "w"], [x + 1, y, "w"]]) if (walled(side[0], side[1], side[2])) { const [a, b] = side[2] === "n" ? [half(x, y, x - 1, y), half(x, y, x + 1, y)] : [half(x, y, x, y - 1), half(x, y, x, y + 1)]; shaded(shf, a, b, b, a); shaded(shw, a, b, b, a); }
    // [wall is on this side, floor quad from the wall inward, wall-face quad rising from the floor]
    if (walled(x, y, "n")) { quad(flo, uvf, [x, Y, y, 0, 0], [x + 1, Y, y, 1, 0], [x + 1, Y, y + D, 1, 1], [x, Y, y + D, 0, 1]); quad(wal, uvw, [x, 0, y + off, 0, 0], [x + 1, 0, y + off, 1, 0], [x + 1, VH, y + off, 1, 1], [x, VH, y + off, 0, 1]); }
    if (walled(x, y + 1, "n")) { quad(flo, uvf, [x, Y, y + 1, 0, 0], [x + 1, Y, y + 1, 1, 0], [x + 1, Y, y + 1 - D, 1, 1], [x, Y, y + 1 - D, 0, 1]); quad(wal, uvw, [x, 0, y + 1 - off, 0, 0], [x + 1, 0, y + 1 - off, 1, 0], [x + 1, VH, y + 1 - off, 1, 1], [x, VH, y + 1 - off, 0, 1]); }
    if (walled(x, y, "w")) { quad(flo, uvf, [x, Y, y, 0, 0], [x, Y, y + 1, 1, 0], [x + D, Y, y + 1, 1, 1], [x + D, Y, y, 0, 1]); quad(wal, uvw, [x + off, 0, y, 0, 0], [x + off, 0, y + 1, 1, 0], [x + off, VH, y + 1, 1, 1], [x + off, VH, y, 0, 1]); }
    if (walled(x + 1, y, "w")) { quad(flo, uvf, [x + 1, Y, y, 0, 0], [x + 1, Y, y + 1, 1, 0], [x + 1 - D, Y, y + 1, 1, 1], [x + 1 - D, Y, y, 0, 1]); quad(wal, uvw, [x + 1 - off, 0, y, 0, 0], [x + 1 - off, 0, y + 1, 1, 0], [x + 1 - off, VH, y + 1, 1, 1], [x + 1 - off, VH, y, 0, 1]); }
  }
  for (const o of L.objects) {
    const t = o.typeId; if (HAZARDS.has(t) || CONNECTORS.has(t) || FLOATING.has(t) || !(BLOCKS.has(t) || (TALL[t] || 0) >= 0.25) || (fresh && LIGHTS[t])) continue;
    const [ew, eh] = effSize(o), cx = o.x + ew / 2 + 0.03, cz = o.y + eh / 2 + 0.03, pad = BLOCKS.has(t) ? 0.3 : -0.1, hx = ew / 2 + pad, hz = eh / 2 + pad, yy = Y + 0.002;
    if (lit) { const at = (x: number, y: number) => (cellOf(L, x, y) ? shade(x, y) : SOFT), x1 = o.x + ew - 1, y1 = o.y + eh - 1; shaded(shb, at(o.x, o.y), at(x1, o.y), at(x1, y1), at(o.x, y1)); }
    quad(blo, uvb, [cx - hx, yy, cz - hz, 0, 0], [cx + hx, yy, cz - hz, 1, 0], [cx + hx, yy, cz + hz, 1, 1], [cx - hx, yy, cz + hz, 0, 1]);
  }
  const mkMesh = (pos?: Loose, uv?: Loose, m?: Loose, wall?: Loose, sh?: Loose) => { if (!pos.length) return; const geo = levelOwn(new THREE.BufferGeometry()); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); if (lit) geo.setAttribute("color", new THREE.Float32BufferAttribute(sh, 4)); const me = new THREE.Mesh(geo, m); me.renderOrder = 2; me.frustumCulled = false; if (wall) me.userData.aoWall = true; grp.add(me); };
  const E = lit ? M.edgeLit : M.edge; mkMesh(flo, uvf, E, false, shf); mkMesh(wal, uvw, E, true, shw); mkMesh(blo, uvb, lit ? M.blobLit : M.blob, false, shb); // the shadow up the foot of the walls rises with the walls in the lift (#100)
  grp.visible = FX.ao;
  return grp;
}
/* Baked light (#98 part 3): each level with a light source paints the editor's Tactical light into its floors, as a light map, in the overview only. */
export const BAKE_P = 8, BAKE_GAIN = 7; // texels per cell (a wall face sits half a texel from a cell edge, so bilinear filtering cannot carry light past it); the gain for floors not in the table
/* The light map's gain per floor, fitted so the pool adds as much brightness as the Tactical map's pool (a 15 by 15 test room per floor); BAKE_GAIN for any other floor. */
export const BAKE_GAINS: Dict = { stone: 6, cobblestone: 6.9, dirt: 6.5, grass: 6.5, wood_planks: 6.4, mud: 8.5, rubble: 6.5, tile: 6, gravel: 5, swamp: 8.5, basalt: 11, ash: 6, farmland: 7.5 };
Object.setPrototypeOf(BAKE_GAINS, null); // a file can name any word as a kind, so no table looked up by kind has a prototype
const RAYS = Array.from({ length: 180 }, (_, i) => { const a = i / 180 * TAU + 0.0123; return [Math.cos(a), Math.sin(a)]; }); // the directions of a source's rays, as in lightPolygon
const rgbaOf = (n?: Loose, a?: Loose) => "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
/* The light is painted at most BAKE_STEP sources at a time. A level with no more than that, such as every level of the sample maps, is painted at once, as it always was. A more crowded one is painted a step a frame while the overview shows it
   (stepBakes), so that opening it, or a door on it, does not hold the page still for the whole of it. Until it is done its floors have no baked light, or the light from before the door moved. The step is a count and not a time, so what a
   frame shows never depends on the machine's speed. It is large because painting is cheap beside drawing the frames between two steps: without a graphics card, 4,000 lava squares and torches took 0.2 s and 4,000 bonfires 0.4 to 0.5 s, while
   one frame of such a level took 0.4 to 1.8 s. With steps of 1,000 the light of 8,000 sources came after 7 s, with 4,000 after 2 s (2026-12-23). */
const BAKE_STEP = 4000;
/** The level's light, drawn exactly as the Tactical map draws it, on black, BAKE_P texels per cell. Null for a level with no light source.
    Only the pixel array is kept, because three uploads from it, again after a lost graphics context too. The canvas it is painted on lasts as long as the painting does: every painting starts from black. */
export function bakeLight(L?: Loose, edges?: Loose) {
  const src = L.objects.filter((o?: Loose) => LIGHTS[o.typeId]);
  if (!src.length) return null;
  const W = L.width * BAKE_P, H = L.height * BAKE_P, centre = (o?: Loose) => { const [ew, eh] = effSize(o); return [o.x + ew / 2 + 0.013, o.y + eh / 2 + 0.017]; }; // lightCentre
  const data = new Uint8Array(W * H * 4), tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat); tex.generateMipmaps = false; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.channel = 1; /* the light map reads the second UV set, "uv1" (r151 renamed uv2) */ tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true; // the pixels go up as an array, not as the canvas: uploading a canvas stalled the first frame back in the overview by about 26 to 78 ms (SwiftShader), reading it back costs a few ms
  let c: Loose = null, grid: Loose = null, at = 0; // the canvas and the light grid of the painting under way, and how many sources are on it
  const cast = (G?: Loose, x?: Loose, y?: Loose, r?: Loose) => RAYS.map(([dx, dy]) => castLight(G, x, y, dx, dy, r));
  const bake = { tex, w: W, h: H, dirty: false, pending: false, ms: 0, rays: () => { const G = lightGrid(L, edges); return src.map((o?: Loose) => { const [x, y] = centre(o), r = LIGHTS[o.typeId][0]; return { id: o.id, x, y, r, d: cast(G, x, y, r) }; }); },
    /** Paints the light anew: all of it now on a level with few sources, else from the next frames on. */
    draw() { c = grid = null; at = 0; this.ms = 0; this.dirty = false; this.pending = true; if (src.length <= BAKE_STEP) this.step(src.length); },
    /** Completes the light now: the player photo is one frame and cannot wait. */
    finish() { if (this.dirty) this.draw(); if (this.pending) this.step(src.length); },
    /** Paints the next n sources, and after the last one hands the light over to the floors. */
    step(n: number) {
      const t0 = performance.now();
      if (!c) {
        const cv = document.createElement("canvas"); cv.width = W; cv.height = H; c = cv.getContext("2d", { willReadFrequently: true })!; grid = lightGrid(L, edges);
        c.fillStyle = "#000"; c.fillRect(0, 0, W, H); c.setTransform(BAKE_P, 0, 0, BAKE_P, 0, 0);
      }
      for (const end = Math.min(src.length, at + n); at < end; at++) {
        const o = src[at], li = LIGHTS[o.typeId], r = li[0], [lx, ly] = centre(o);
        if (!cellOf(L, Math.floor(lx), Math.floor(ly))) continue; // lightPolygon returns null there
        c.save(); c.beginPath(); cast(grid, lx, ly, r).forEach((d, i) => { const [dx, dy] = RAYS[i]; if (i) c.lineTo(lx + dx * d, ly + dy * d); else c.moveTo(lx + dx * d, ly + dy * d); });
        c.closePath(); c.clip();
        const g = c.createRadialGradient(lx, ly, 0, lx, ly, r); g.addColorStop(0, rgbaOf(li[1], 0.34)); g.addColorStop(0.5, rgbaOf(li[1], 0.34 * 0.42)); g.addColorStop(1, rgbaOf(li[1], 0));
        c.globalCompositeOperation = "lighter"; c.fillStyle = g; c.fillRect(lx - r, ly - r, r * 2, r * 2); c.restore();
      }
      if (at >= src.length) {
        c.fillStyle = "#000"; for (const o of L.objects) if (o.typeId === "lava") { const [ew, eh] = effSize(o); c.fillRect(o.x, o.y, ew, eh); } // the floor under a lava top shows only in the seams between tops; many overlapping lava lights clip it to white there, so it stays unlit, as on main
        data.set(c.getImageData(0, 0, W, H).data); tex.needsUpdate = true; c.canvas.width = c.canvas.height = 0; c = grid = null; this.pending = false;
      }
      this.ms += performance.now() - t0;
    } };
  bake.draw();
  return bake;
}
/** Each frame of the overview: goes on with the light of a crowded level that is on show, the chosen level first. The lift and Walk do not wait for it. */
export function stepBakes() {
  if (!FX.light || S.state.mode === "walk" || S.lifting) return;
  const todo = (lv?: Loose) => lv.bake && lv.bake.pending && lv.group.visible, cur = S.world.levels[S.state.level], lv = todo(cur) ? cur : S.world.levels.find(todo);
  if (lv) lv.bake.step(BAKE_STEP);
}
/** The overview shows each level's baked light on its floors; walking, the six pooled torch lights light the floor instead, so the baked light is off there (no pool is counted twice).
    In the overview the light map stays on the floors and L turns only its strength to 0: taking the map off needs another shader, and the first press held the page still while it was compiled (#184). */
export function applyBake(walk?: Loose) {
  for (const lv of S.world.levels) {
    if (!lv.bake) continue;
    const on = !walk && FX.light; if (on && lv.bake.dirty) lv.bake.draw();
    for (const m of lv.floorMats) { const want = walk ? null : lv.bake.tex; if (m.lightMap !== want) { m.lightMap = want; m.needsUpdate = true; } m.lightMapIntensity = on ? (m.userData.bakeGain || BAKE_GAIN) * LIGHT_UNITS * TUNE.bake : 0; }
  }
}
let dotTex: Loose = null;
function dotTexture() {
  if (dotTex) return dotTex;
  const cv = document.createElement("canvas"); cv.width = cv.height = 32; const c = cv.getContext("2d")!, g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.35, "rgba(255,255,255,.55)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(0, 0, 32, 32);
  dotTex = new THREE.CanvasTexture(cv); return dotTex;
}
export const EMBERS: Dict = { brazier: [0.66, 22], campfire: [0.24, 16], torch: [1.1, 8], forge: [0.7, 12], fire: [0.2, 14], fireplace: [0.3, 8], bonfire: [0.6, 24] }; // typeId: [flame height, ember count]
Object.setPrototypeOf(EMBERS, null);
export const SMOKE: Dict = { torch: 8, brazier: 11, campfire: 14, forge: 9, fire: 8, bonfire: 18 }; // typeId: wisps of smoke (a subset of EMBERS: the smoke leaves from the same point as the embers)
Object.setPrototypeOf(SMOKE, null);
// #46 lane B (objects for existing settings)
Object.assign(EMBERS, { signal_fire: [1.04, 22] }); Object.assign(SMOKE, { signal_fire: 18 }); // it burns to be seen far off, so it smokes as much as a bonfire
/** One thin smoke particle sheet: grey puffs that widen and fade as they rise. Each point carries [fade, size factor] in the attribute "puff"; the fade is applied to the sprite's alpha. */
function smokeMaterial(ceil?: Loose) {
  const m = new THREE.PointsMaterial({ size: 0.4, map: dotTexture(), transparent: true, depthWrite: false }); m.color.setHex(TUNE.smoke, THREE.LinearSRGBColorSpace); // r128 took this number as it stands and encoded it on output, so it drew lighter than the hex says; the same number as a linear colour draws the same now
  // uCeil: walking under a ceiling, every part of a puff fades out before it reaches the ceiling, so smoke gathers softly under it. A point sprite is a flat square at one depth,
  // so the ceiling cuts any part of it that stands above the ceiling along a straight line. Each fragment therefore works out its own height: the sprite's world size is
  // size * puff.y / projectionMatrix[1][1] (its pixel size is size * puff.y * scale / depth, and scale is half the screen height), a fragment sits (1 - 2 * gl_PointCoord.y) half
  // sizes above the centre along the camera's up axis, and modelViewMatrix[1][1] is how much of that axis points up in the world (the particle group is only moved, never turned, and
  // three does not set viewMatrix for a PointsMaterial). Fading whole puffs by their centre left a faint line.
  m.customProgramCacheKey = () => "smoke";
  m.onBeforeCompile = (sh) => {
    beginPatch("smoke", 4); sh.uniforms.uCeil = ceil; sh.vertexShader = patchChunk(patchChunk(sh.vertexShader, "void main() {", "attribute vec2 puff;\nuniform float uCeil;\nvarying float vFade;\nvarying float vRoom;\nvarying float vHalf;\nvoid main() {\n  vFade = puff.x;\n  vRoom = uCeil - position.y;\n  vHalf = 0.5 * size * puff.y / projectionMatrix[1][1] * modelViewMatrix[1][1];", "smoke"), "gl_PointSize = size;", "gl_PointSize = size * puff.y;", "smoke");
    sh.fragmentShader = patchChunk(patchChunk(sh.fragmentShader, "void main() {", "varying float vFade;\nvarying float vRoom;\nvarying float vHalf;\nvoid main() {", "smoke"), "#include <alphatest_fragment>", "diffuseColor.a *= vFade * clamp((vRoom - (1.0 - 2.0 * gl_PointCoord.y) * vHalf) / 0.25, 0.0, 1.0);\n#include <alphatest_fragment>", "smoke");
  };
  return m;
}
/** Embers rise from fires and fade; dust motes hang in the light around every light source; a thin smoke rises from the same fires (SMOKE). Frozen in place under Reduce motion. */
export function buildParticles(emit?: Loose, lights?: Loose) {
  const ceil = { value: 1e3 }; // local height where smoke has faded out; 1e3 means no ceiling (layout sets it while walking)
  if (!emit.length && !lights.length) return null;
  const r = prng(emit.length * 7 + lights.length * 3 + 5), E: Loose = [], Dd: Loose = [], S: Loose = [], rs = prng(emit.length * 13 + 101); // smoke has its own random stream, so embers and dust fall where they always did
  for (const e of emit) for (let i = 0; i < e.n; i++) E.push({ x: e.x + (r() - 0.5) * 0.2, y: e.y, z: e.z + (r() - 0.5) * 0.2, off: r(), sp: 0.16 + r() * 0.2, rise: 0.9 + r() * 1.1, dx: (r() - 0.5) * 0.55, dz: (r() - 0.5) * 0.55, ph: r() * 6.28 });
  for (const l of lights) for (let i = 0; i < 14; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * Math.min(l.r, 1.8); Dd.push({ x: l.x + Math.cos(a) * d, y: 0.2 + r() * 1.3, z: l.z + Math.sin(a) * d, off: r() * 6.28, sp: 0.25 + r() * 0.3 }); }
  const grp = new THREE.Group(), mk = (n?: Loose, size?: Loose, additive?: Loose) => {
    const geo = levelOwn(new THREE.BufferGeometry()); geo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    const p = new THREE.Points(geo, levelOwn(new THREE.PointsMaterial({ size, map: dotTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor /* AdditiveBlending, but the alpha stays as it was, so an ember over a part with noWash leaves its mark */ }))); p.frustumCulled = false; grp.add(p); return p;
  };
  const em = E.length ? mk(E.length, 0.1) : null, du = Dd.length ? mk(Dd.length, 0.085) : null;
  for (const e of emit) for (let i = 0; i < (e.smoke || 0); i++) S.push({ x: e.x + (rs() - 0.5) * 0.08, y: e.y + 0.12, z: e.z + (rs() - 0.5) * 0.08, off: rs(), sp: 0.07 + rs() * 0.05, rise: 1.3 + rs() * 1.0, dx: (rs() - 0.5) * 0.5, dz: (rs() - 0.5) * 0.5, ph: rs() * 6.28 });
  let sm = null;
  if (S.length) { // drawn after the embers and the dust (children 0 and 1), with ordinary blending: grey over the floor, not light added to it
    const geo = levelOwn(new THREE.BufferGeometry()); geo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(S.length * 3), 3)); geo.setAttribute("puff", new THREE.Float32BufferAttribute(new Float32Array(S.length * 2), 2));
    sm = new THREE.Points(geo, levelOwn(smokeMaterial(ceil))); sm.frustumCulled = false; sm.renderOrder = 3; grp.add(sm); // renderOrder 3: after the soft-shadow decals (2), so shadows do not darken smoke in front of them
  }
  const api = { group: grp, at: null, ceil, update(t: Loose) {
    this.at = t;
    if (sm) { const P = sm.geometry.attributes.position, F = sm.geometry.attributes.puff; S.forEach((s?: Loose, i?: Loose) => { const p = (t * s.sp + s.off) % 1, sway = Math.sin(t * 0.8 + s.ph + p * 4) * 0.07 * (0.3 + p); P.setXYZ(i, s.x + s.dx * p + sway, s.y + s.rise * p, s.z + s.dz * p + Math.cos(t * 0.7 + s.ph) * 0.05 * p); F.setXY(i, Math.min(1, p * 5) * Math.pow(1 - p, 1.1) * 0.9, 0.9 + 2.2 * p); }); P.needsUpdate = F.needsUpdate = true; }
    if (em) { const P = em.geometry.attributes.position, Cc = em.geometry.attributes.color; E.forEach((e?: Loose, i?: Loose) => { const p = (t * e.sp + e.off) % 1, f = Math.min(1, p * 6) * Math.pow(1 - p, 1.2); P.setXYZ(i, e.x + e.dx * p + Math.sin(t * 2.1 + e.ph) * 0.05 * p, e.y + e.rise * p, e.z + e.dz * p + Math.cos(t * 1.7 + e.ph) * 0.05 * p); Cc.setXYZ(i, f, f * (0.75 - 0.5 * p), f * (0.25 - 0.2 * p)); }); P.needsUpdate = Cc.needsUpdate = true; }
    if (du) { const P = du.geometry.attributes.position, Cc = du.geometry.attributes.color; Dd.forEach((d?: Loose, i?: Loose) => { const tw = 0.15 + 0.3 * (0.5 + 0.5 * Math.sin(t * 0.6 + d.off * 3)); P.setXYZ(i, d.x + Math.sin(t * d.sp + d.off) * 0.18, d.y + Math.sin(t * d.sp * 0.7 + d.off * 2) * 0.12, d.z + Math.cos(t * d.sp * 0.8 + d.off) * 0.18); Cc.setXYZ(i, tw, tw * 0.93, tw * 0.78); }); P.needsUpdate = Cc.needsUpdate = true; }
  } };
  grp.visible = FX.particles; api.update(STILL_TIME);
  return api;
}
/** Per frame: flames flicker and particles drift, the liquid floors and lava move, unless Reduce motion is on (then flames hold still, and particles, liquids and lava freeze at one pose). The torch lights' flicker is in updateLights, which holds it at its mean under Reduce motion. */
export function updateFX(t?: Loose) {
  MOTION.time.value = FX.reduced ? STILL_TIME : t;
  for (const lv of S.world.levels) {
    if (!lv.group.visible) continue;
    for (const f of lv.flames) { if (FX.reduced) f.m.scale.copy(f.s0); else f.m.scale.set(f.s0.x * (1 + 0.1 * Math.sin(t * 13 + f.seed)), f.s0.y * (1 + 0.16 * Math.sin(t * 9 + f.seed * 1.7) * Math.sin(t * 5.3 + f.seed)), f.s0.z * (1 + 0.1 * Math.sin(t * 11 + f.seed))); }
    if (lv.parts && FX.particles) { const tt = FX.reduced ? STILL_TIME : t; if (lv.parts.at !== tt) lv.parts.update(tt); }
  }
}
export function setFX(k?: Loose, on?: Loose) {
  FX[k] = !!on; try { platform.prefs.set(("gridwalk.b3d." + (k === "ao" ? "shadows" : k)) as PrefKey, on ? "1" : "0"); } catch (e) { /* storage blocked: the choice lasts for this visit */ }
  if (k === "look") { syncFX(); return; } // the next frame builds the map anew (frame.ts)
  if (k === "light") { if (S.world) applyBake(S.state.mode === "walk"); syncFX(); return; }
  if (S.world) for (const lv of S.world.levels) { if (k === "ao") lv.ao.visible = FX.ao; else if (lv.parts) { lv.parts.group.visible = FX.particles; lv.parts.at = null; } }
  syncFX();
}
export function syncFX() {
  $("bAO").setAttribute("aria-pressed", String(FX.ao)); $("bFX").setAttribute("aria-pressed", String(FX.particles)); $("bLT").setAttribute("aria-pressed", String(FX.light)); $("bLK").setAttribute("aria-pressed", String(FX.look));
  $("bFX").title = FX.reduced ? "Particles hold still because Reduce motion is on" : "Embers and smoke above fires, and dust motes in the light";
}
/** Reduce motion went on or off while the page was open, by the system or by the editor's setting (standees.ts). On also ends a rise or a way back that is playing. */
export function setReduced(on = motionReduced()) { FX.reduced = on; if (on && S.lifting) S.endLift(); if (S.world) for (const lv of S.world.levels) if (lv.parts) lv.parts.at = null; syncFX(); }
if (motionQuery) motionQuery.addEventListener("change", () => setReduced());
