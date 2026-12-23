// The WebGL renderer, the scene, the camera and the lights.
// Part of the Bird's-eye page (src/birdseye/). Lifted from the one-script page prototypes/spike3d/index.html in R1.8 BE1; its code is the same apart from the import and export lines, the shared context S and the lines that S replaces.
import * as THREE from "three";
import { S } from "./context.js";
import { $, embedded, toMap } from "./page.js";

 // the height of a slab that starts at base and ends at top, rounded so it is the number that was written before the table existed

/* ---------------- renderer and shared assets ---------------- */
export const canvas = $("gl"), renderer = start();
/** Without WebGL the page cannot run at all, so it says how to get back to the map (#178), and the error stops the modules after this one. */
function start() {
  try { return new THREE.WebGLRenderer({ canvas, antialias: true }); } catch (e) {
    const button = $("cardBtn");
    window.early.keydown = null; document.documentElement.classList.toggle("lift", window.early.left); // the page must not show a map behind it that does not answer
    canvas.hidden = $("bar").hidden = true; $("card").hidden = false; $("cardTitle").textContent = "This browser cannot show\u00a03D";
    $("cardText").textContent = "Bird’s-eye needs 3D drawing (WebGL), which is missing or switched off here. Your map is safe. " + (embedded ? "Press Esc or this button to go back to\u00a0it." : "Close this tab to go back to\u00a0it.");
    button.textContent = "Back to the\u00a0map"; button.hidden = !embedded; button.onclick = toMap;
    if (embedded) window.addEventListener("keydown", (ev) => { if (ev.key === "Escape") toMap(); });
    throw e;
  }
}
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; // r182 deprecated PCFSoftShadowMap: PCFShadowMap is soft there too
export const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(70, 1, 0.05, 300);
/* Light units. r128 (useLegacyLights, the default then) multiplied every light by PI inside the shader; r155 removed that, so each intensity written in r128 terms is scaled by PI here. */
export const LIGHT_UNITS = Math.PI;
/** Light colours. r128 took a light's hex number as it stands (a linear colour); current three reads it as sRGB and converts it, which makes every light colour darker and more saturated. Setting the number as a linear colour gives the colour r128 drew. */
export const rawColor = (color?: Loose, hex?: Loose) => color.setHex(hex, THREE.LinearSRGBColorSpace);
/* The tuning table: the numbers that make the page on the current three.js look like the r128 page (R1.8 BE2, re-tune). Each gain multiplies the r128 number the page has always used, so 1 means the old number in the new units.
   The gains and the point-light decay were fitted to the fifteen b3d-ab pictures (mean colour difference from the r128 page: about 3.6 before, 0.4 after). The shadow numbers were tried too; none beat the values written here, so they stay neutral.
   The light colours are not gains: they are the r128 hex numbers, set as linear colours (see rawColor), because current three would otherwise convert them and draw them darker and more saturated.
   The page's own test hook window.Spike.tune holds this object and applyTune, so a script can try values without a rebuild. Two values do not follow
   the table live: TUNE.smoke is read when the smoke material is made, and TUNE.bake when a light map is next attached, so reload the map after changing them.
   Point lights: r128 faded a light as pow(1 - d / distance, decay); now it is 1 / d^decay with a smooth cut at distance, so the curve is matched by the decay number (1.05 is the closest) and a gain. */
export const TUNE = {
  hemi: 1.04, sun: 1.02, fill: 0.95, pool: 1.15, hand: 1.15, bake: 1, // gain on the hemisphere light, the sun, the cool fill, the six pooled torch lights, the walker's hand light and the baked light on the floors
  poolDecay: 1.05, handDecay: 1.05, // PointLight.decay of the pooled lights and the hand light (r128 used 1.6 and 1.8 on a different curve; 1.05 draws the r128 curve closest)
  sunBias: 0, sunNormalBias: 0, sunRadius: 1, poolBias: -0.004, // shadow bias, normal bias and blur radius of the sun's map, and the bias of the pooled lights' maps
  sunColor: 0xfff2dd, fillColor: 0x8fa8d8, // the sun's colour and the cool fill's (read as linear colours, see rawColor)
  handColor: 0xffd9a8, // the hand light's colour (the pooled lights take their object's own colour in updateLights)
  ground: 0x444444, // the hemisphere light's ground colour
  smoke: 0xb4b0aa, // the smoke sprites' colour, read as a linear colour (see smokeMaterial)
};
export const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 0.4 * LIGHT_UNITS * TUNE.hemi), sun = new THREE.DirectionalLight(0xffffff, 0.8 * LIGHT_UNITS * TUNE.sun);
export const fill = new THREE.DirectionalLight(0xffffff, 0.22 * LIGHT_UNITS * TUNE.fill); rawColor(fill.color, TUNE.fillColor); scene.add(fill, fill.target);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); scene.add(hemi, sun, sun.target);
export const POOL = [0, 1, 2, 3, 4, 5].map((i) => { const l = new THREE.PointLight(0xffffff, 0, 7, TUNE.poolDecay); l.castShadow = i < 2; l.shadow.mapSize.set(512, 512); l.shadow.bias = TUNE.poolBias; scene.add(l); return l; });
export const REACH = 1.5; // a pooled light reaches this many times its object's light radius (PointLight.distance, which is also its shadow camera's far plane)
export const hand = new THREE.PointLight(0xffffff, 0, 6, TUNE.handDecay); scene.add(hand);
/** Puts the tuning numbers that are not read every frame onto the lights. The gains in layout() and updateLights() (walk.ts) are read when those run, so a script that changes TUNE calls this and then setMode. */
export function applyTune() {
  fill.intensity = 0.22 * LIGHT_UNITS * TUNE.fill; rawColor(hemi.groundColor, TUNE.ground); rawColor(sun.color, TUNE.sunColor); rawColor(fill.color, TUNE.fillColor); rawColor(hand.color, TUNE.handColor);
  sun.shadow.bias = TUNE.sunBias; sun.shadow.normalBias = TUNE.sunNormalBias; sun.shadow.radius = TUNE.sunRadius;
  for (const l of POOL) { l.decay = TUNE.poolDecay; l.shadow.bias = TUNE.poolBias; } hand.decay = TUNE.handDecay;
}
applyTune();
/* Point-light shadows see the parts one by one. A shadow-casting point light renders six cube faces, and r128 culls each caster against each face as a whole.
   A batched tile is one caster, so a torch drew every part of a tile in every face that the tile touched: over ten times the triangles of unbatched parts on the forest map.
   The parts near a light (see batchProps) therefore stay in the scene, hidden. For the point lights' passes they are shown and the tiles stop casting; for the
   sun's pass and the camera it is the other way round. The sun's pass runs first and the point lights' second, inside the one shadowMap.render call.
   Only the current level's lights are pooled, so only its parts switch. Another level shows only while travelling between levels, and its tiles cast whole. */
let pointPass = false;
function pointCasters(on?: Loose) { if (pointPass === on || !S.world) return; pointPass = on; const lv = S.world.levels[S.state.level]; for (const m of lv.near) m.visible = on; for (const m of lv.tiles) m.castShadow = !on; }
/** The draw calls the shadow passes made in the frame so far. r128 reset renderer.info after the shadow passes, so its "calls" never held them; current three resets before, so they are in "calls" now.
    sceneCalls() takes them out again, so the number means what it meant in r128 (the camera's draws) and the every-object limit and the draw-call proof compare like with like. */
export const SHADOW = { split: true, calls: 0 };
export function sceneCalls() { return renderer.info.render.calls - SHADOW.calls; }
{ const sm = renderer.shadowMap, draw = sm.render;
  sm.render = function (lights, sc, cam) {
    const info = renderer.info, before = info.autoReset ? 0 : info.render.calls; if (info.autoReset) SHADOW.calls = 0;
    try {
      const pts = SHADOW.split ? lights.filter((l: Loose) => l.isPointLight && (l.shadow.autoUpdate || l.shadow.needsUpdate)) : []; // idle lights skip their pass anyway (updateLights)
      if (!pts.length) return draw.call(this, lights, sc, cam);
      draw.call(this, lights.filter((l: Loose) => !l.isPointLight), sc, cam);
      pointCasters(true); try { draw.call(this, pts, sc, cam); } finally { pointCasters(false); }
    } finally { SHADOW.calls += info.render.calls - before; }
  }; }
