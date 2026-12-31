// Ink: with the editor's Parchment style, the overview is drawn like the inked 2D map.
// Part of the Bird's-eye page (src/birdseye/). Lifted from the one-script page prototypes/spike3d/index.html in R1.8 BE1; its code is the same apart from the import and export lines, the shared context S and the lines that S replaces.
import * as THREE from "three";
import { S } from "./context.js";
import { WALL_H } from "./data.js";
import { camera, renderer, scene } from "./renderer.js";
import { INK_MARK, LOOK, mix, tex } from "./materials.js";
import { drawScene } from "./postfx.js";
import { platform } from "../platform/index.js";
import type { PrefKey } from "../platform/types.js";

/* ---------------- ink (#99): with the editor's Parchment style, the overview is drawn like the inked 2D map ---------------- */
/* The editor keeps its Style in browser storage (gridwalk.style, JSON-encoded). With "parchment", the overview is drawn into an offscreen picture with its
   depth, and one full-screen pass mutes every colour toward the paper the way the 2D style does (col() in src/editor/render2d.js), lays the 2D style's
   paper tile under it (anchored to the floor, so it pans and zooms with the map), and draws ink where the depth breaks or bends. Walk keeps today's look.
   Any other style, or none, never reaches this code: inkDraw() then makes main's own single render call. */
export const PARCHMENT: Dict = { dungeon: "e6dbc133291f", ship: "dfe0cf27313a", town: "e9dcbc3a2c1c", village: "ecdfc03d2b18", city: "e2d8c22f2a26", dwarven: "ddd0b62e241c", elven: "e3e2c42a3324", cavern: "ddd0b62e241c", icecave: "e3e9ea26323a", grotto: "dfe3c827332a", mine: "ddd0b62e241c", sewer: "e6dbc133291f", crypt: "e6dbc133291f", castle: "e6dbc133291f", temple: "e6dbc133291f", tavern: "e9dcbc3a2c1c", tower: "e4dccb2d2638", arena: "e2d8c22f2a26", forest: "e3e2c42a3324", jungle: "e3e2c42a3324", swamp: "dcdcc02c3226", desert: "efe2bd4a361c", tundra: "e8ecea2a343c", mountain: "e2ddcf33302b", volcanic: "e0d4c23a2420", farmland: "e9dcbc3a2c1c", graveyard: "dcdccc2a2c2a", road: "e3e2c42a3324", river: "e3e2c42a3324", ruins: "e3e2c42a3324", warcamp: "e9dcbc3a2c1c", coast: "e9e3c82f3a40", island: "e9e3c82f3a40", lair: "ead9b9492f2b", manor: "e9dcbc3a2c1c", cove: "dfe0cf27313a", sky_island: "e3e2c42a3324", giants_hall: "ddd0b62e241c", fey_glade: "e3e2c42a3324", prison: "e6dbc133291f", lighthouse: "e9e3c82f3a40", sunken: "dce5d8294444" }, PARCHMENT_DEFAULT = "e9dfc6" + "33291f"; // paper then ink, each setting's pair from legacy/01-model.js; any other setting gets the 2D style's own fallback (tests/viewer-parchment.test.ts keeps the table in step)
function styleNow() { try { return JSON.parse(platform.prefs.get("gridwalk.style")!); } catch (e) { return null; } }
export const INK: Dict = { style: styleNow(), force: new URLSearchParams(location.search).get("ink"), ok: renderer.capabilities.isWebGL2 || !!renderer.extensions.get("WEBGL_depth_texture"), rt: null, pass: null, v: new THREE.Vector3(), papers: new Map(), bg: new THREE.Color(), size: new THREE.Vector2(), sw: 1, applied: false, world: null, pairFor: null, wallTone: 0.3 }; // ?ink=1 or ?ink=0 overrides the style (tests); never stored
/** Is the editor's Parchment style chosen? */
const parchment = () => (INK.force != null ? INK.force !== "0" : INK.style === "parchment");
/** Parchment draws from the plain surfaces: the grain and joints of the detailed ones would be ink lines all over. True when the levels on show were built for the other kind of style. */
export function wrongSurfaces() { return LOOK.detailed === parchment(); }
LOOK.detailed = !parchment();
export function inkOn() { return INK.ok && !!S.world && S.state.mode !== "walk" && parchment(); }
export function inkPair() { const id = S.world && S.world.map.settingId, p = (Object.hasOwn(PARCHMENT, id) && PARCHMENT[id]) || PARCHMENT_DEFAULT; return ["#" + p.slice(0, 6), "#" + p.slice(6)]; }
platform.prefs.onChangedElsewhere((key) => { if (key === "gridwalk.style" || key === null) INK.style = styleNow(); }); // the editor's Style changed in another tab
/** The 2D style's paper tile (paperTile in src/editor/render2d.js), from the same seed: soft stains, fibres and grain on the paper colour. */
function paperTex(hex?: Loose) {
  let t = INK.papers.get(hex); if (t) return t;
  const S = 256, cv = document.createElement("canvas"); cv.width = cv.height = S; const c = cv.getContext("2d")!;
  c.fillStyle = hex; c.fillRect(0, 0, S, S);
  let seed = 7; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
  const wrap = (fn?: Loose) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { c.save(); c.translate(ox, oy); fn(); c.restore(); } };
  for (let i = 0; i < 26; i++) { const x = rnd() * S, y = rnd() * S, r = 20 + rnd() * 60, dark = rnd() < 0.6, a = 0.03 + rnd() * 0.05; wrap(() => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, dark ? "rgba(120,90,50," + a + ")" : "rgba(255,250,235," + a * 1.4 + ")"); g.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); }); }
  c.lineWidth = 0.6;
  for (let i = 0; i < 260; i++) { const x = rnd() * S, y = rnd() * S, a = rnd() * Math.PI, l = 3 + rnd() * 9, al = 0.05 + rnd() * 0.09, light = rnd() < 0.4; wrap(() => { c.strokeStyle = light ? "rgba(255,252,240," + al + ")" : "rgba(90,70,40," + al + ")"; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }); }
  const img = c.getImageData(0, 0, S, S), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n * 0.9; }
  c.putImageData(img, 0, 0);
  t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; INK.papers.set(hex, t); return t;
}
const INK_VS = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const INK_FS = [
  "uniform sampler2D tCol, tDep, tPaper; uniform vec2 px; uniform float lvY[8]; uniform int lvN; uniform float near, far, planeY, wallH, wid; uniform vec3 paper, ink, camPos; uniform mat4 ray; varying vec2 vUv;",
  "const float FLO = 0.001, DYK = 3.0, ZK = 5e-5, LO = 0.0015, HI = 0.004, TILE = 10.0, ALPHA = 0.9, WASH = 0.65, TOP = 0.9, GRAIN = 0.7;", // line threshold and full strength, paper repeat in cells, line strength, floor wash, wall-top ink, paper strength
  "float inv(float d) { return (far - d * (far - near)) / (near * far); }", // 1/z from the depth buffer: it changes linearly across a flat face, so its second difference is 0 there
  "float wAt(vec2 o) { return inv(texture2D(tDep, vUv + o).x); }",
  "void main() {",
  "  vec4 s = texture2D(tCol, vUv); vec3 c = linearToOutputTexel(vec4(s.rgb, 1.0)).rgb;", // the target is read back as linear light; this pass mixes in sRGB numbers, as it did in r128 (paper, ink and the paper tile are sRGB numbers too), and writes them to the canvas unchanged
  "  float d0 = texture2D(tDep, vUv).x, w0 = inv(d0), bg = step(1.0, d0);",
  "  vec2 ox = vec2(px.x * wid, 0.0), oy = vec2(0.0, px.y * wid);",
  "  float e = (abs(wAt(-ox) + wAt(ox) - 2.0 * w0) + abs(wAt(-oy) + wAt(oy) - 2.0 * w0)) / w0;", // a break or a bend in the surface, relative to its distance
  "  float g = dot(c, vec3(0.3, 0.59, 0.11));",
  "  c = mix(c, mix(mix(c, vec3(g), 0.42), paper, 0.3), 1.0 - bg);", // the 2D style's col(): toward grey, then toward the paper (the paper itself is left alone)
  "  vec3 dir = far * (ray * vec4(vUv * 2.0 - 1.0, -1.0, 0.0)).xyz;", // from the camera to the far plane, built from the camera's axes: the projection's inverse cancels to a 2e-4 error at the far plane, which showed as floor missing the wash
  "  float y = camPos.y + dir.y / (w0 * far);", // the height of the surface this pixel shows
  "  float dy = 2.0 * 5.96e-8 * abs(dir.y) / (far * near * w0 * w0), tf = max(FLO, max(DYK * dy, ZK / w0)), tt = max(0.02, dy);", // a floor is within FLO of the level (a rug at 0.002 and a pit at 0.012 keep their own colour); far views widen that by DYK times the height error of two 24-bit depth steps, and by ZK for each cell of distance, a measured floor error that stays when the near plane is pushed out
  "  vec2 pxz = camPos.xz + dir.xz / (w0 * far), ed = abs(pxz - floor(pxz + 0.5));", "  float onEdge = 1.0 - step(0.075 + min(3.0 * dy, 0.2), min(ed.x, ed.y));", // walls lie on cell edges and are 0.12 thick: only a surface within 0.075 of a grid line is a wall top (the stairs' landing and a tree crown also reach 1.8, but not along a grid line)
  "  float flo = 0.0, top = 0.0;", "  for (int i = 0; i < 8; i++) { if (i >= lvN) break; flo = max(flo, 1.0 - step(tf, abs(y - lvY[i]))); top = max(top, 1.0 - step(tt, abs(y - lvY[i] - wallH))); }", "  flo *= (1.0 - bg) * step(0.999, s.a); top *= (1.0 - bg) * onEdge;", // a floor or a wall top of any level on show. Alpha below 1 marks a part that is no floor, however near to it (noWash in materials.ts)
  "  c = mix(c, mix(paper, vec3(1.0, 0.984, 0.933), 0.5), flo * WASH);", // floors: the 2D style's wash over the paper, keeping a tint of the floor and its light
  "  float t = (planeY - camPos.y) / min(dir.y, -1e-4);",
  "  c *= mix(vec3(1.0), texture2D(tPaper, (camPos.xz + dir.xz * t) / TILE).rgb / paper, GRAIN * clamp(1.5 - t * length(dir) / 120.0, 0.3, 1.0));", // the paper tile, where this pixel's ray meets the level's floor
  "  c = mix(c, ink, top * TOP);", // wall tops: the 2D style's ink walls
  "  c = mix(c, ink, smoothstep(LO, HI, e) * ALPHA);",
  "  gl_FragColor = vec4(c, 1.0);",
  "}"].join("\n");
function inkSetup() {
  renderer.getDrawingBufferSize(INK.size); const w = INK.size.x, h = INK.size.y;
  if (INK.rt && INK.rt.width === w && INK.rt.height === h) return;
  inkRelease();
  const rt = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, stencilBuffer: false }); // one sample: the ink lines lie over nearly every edge, so 4 samples changed little and cost a fifth of the frame in SwiftShader
  rt.texture.colorSpace = THREE.SRGBColorSpace; // the scene is drawn into an sRGB target (stored encoded, read back linear), so its programs match the canvas's
  rt.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); // 24 bits, like the canvas (three's default here is 16, which would make flat layers fight)
  INK.rt = rt;
  if (!INK.pass) {
    const u = { tCol: { value: null }, tDep: { value: null }, tPaper: { value: null }, px: { value: new THREE.Vector2() }, near: { value: 1 }, far: { value: 300 }, planeY: { value: 0 }, wallH: { value: WALL_H }, lvY: { value: [0, 0, 0, 0, 0, 0, 0, 0] }, lvN: { value: 0 }, wid: { value: 1 },
      paper: { value: new THREE.Color() }, ink: { value: new THREE.Color() }, camPos: { value: new THREE.Vector3() }, ray: { value: new THREE.Matrix4() } };
    const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: INK_VS, fragmentShader: INK_FS, depthTest: false, depthWrite: false });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false;
    const sc: Loose = new THREE.Scene(); sc.add(q); sc.__quad = true;
    INK.pass = { u, scene: sc, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), paperHex: null };
  }
  const u = INK.pass.u; u.tCol.value = rt.texture; u.tDep.value = rt.depthTexture; u.px.value.set(1 / w, 1 / h);
}
/** The offscreen picture is released when ink turns off (Walk, another style), so it holds no memory then. */
function inkRelease() { if (INK.rt) { INK.rt.depthTexture.dispose(); INK.rt.dispose(); INK.rt = null; } }
/** One overview frame in ink: the scene into the offscreen picture (paper behind it), then the full-screen pass onto the canvas. Draw calls add up. */
function inkFrame() {
  inkSetup();
  const P = INK.pass, u = P.u;
  if (INK.pairFor !== S.world) { INK.pairFor = S.world; const [paper, ink] = inkPair(); INK.bg.set(paper); u.paper.value.setStyle(paper, THREE.LinearSRGBColorSpace); u.ink.value.setStyle(ink, THREE.LinearSRGBColorSpace); /* the uniforms hold the hex numbers as they are (no linear conversion); the background is a real colour */ if (P.paperHex !== paper) { u.tPaper.value = paperTex(paper); P.paperHex = paper; } } // once for each map, so a frame allocates nothing
  const bg = scene.background; scene.background = INK.bg;
  INK_MARK.value = 0; renderer.setRenderTarget(INK.rt); renderer.render(scene, camera); renderer.setRenderTarget(null); INK_MARK.value = 1; // the marks are for this picture only: the canvas has an alpha channel too, and stays opaque
  scene.background = bg;
  u.near.value = camera.near; u.far.value = camera.far; u.camPos.value.setFromMatrixPosition(camera.matrixWorld);
  const pm = camera.projectionMatrix.elements; u.ray.value.copy(camera.matrixWorld).scale(INK.v.set(1 / pm[0], 1 / pm[5], 1)); u.planeY.value = S.world.levels[S.state.level].group.position.y; u.wallH.value = WALL_H * INK.sw; // the lift scales the walls
  let n = 0; for (const lv of S.world.levels) if (lv.group.visible && n < 8) u.lvY.value[n++] = lv.group.position.y; u.lvN.value = n;
  u.wid.value = renderer.getPixelRatio();
  const ar = renderer.info.autoReset, ac = renderer.autoClear; renderer.info.autoReset = false; renderer.autoClear = false;
  renderer.render(P.scene, P.cam);
  renderer.info.autoReset = ar; renderer.autoClear = ac;
}
function hexMix(a?: Loose, b?: Loose, t?: Loose) { return "#" + mix(a, b, t).match(/\d+/g)!.map((v) => (+v).toString(16).padStart(2, "0")).join(""); } // the walls' two colours as "#rrggbb"; tex() seeds its pattern with the length of its colours, so "rgb(r,g,b)" would move the pattern
/** With ink, the walls' faces take the paper's tone (the same blocks or timber pattern, faint, so the light still shapes them); without, their own texture again. */
function inkApply(on?: Loose) {
  INK.applied = on; INK.world = S.world;
  { const root = document.documentElement, [pp, ii] = inkPair(); root.classList.toggle("ink-on", !!(on && S.world)); root.style.setProperty("--ink-paper", pp); root.style.setProperty("--ink-ink", ii); } // the key hints follow the ink
  if (!S.world) return;
  const [paper] = inkPair(), set = S.world.set, kind = S.world.map.settingId === "town" || S.world.map.settingId === "village" ? "timber" : "blocks";
  for (const lv of S.world.levels) { const m = lv.wallMat; if (!m.userData.own) m.userData.own = m.map; m.map = on ? tex(kind, hexMix(paper, set.wall[0], INK.wallTone), hexMix(paper, set.wall[1], Math.min(1, INK.wallTone + 0.2)), 1, 1.8) : m.userData.own; }
}
/** The frame's one draw: main's own call unless ink is on. */
export function inkDraw() { const on = inkOn(); if (on !== !!INK.applied || INK.world !== S.world) inkApply(on); if (on) inkFrame(); else { if (INK.rt) inkRelease(); drawScene(); } }
