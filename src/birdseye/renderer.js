// The WebGL renderer, the scene, the camera and the lights.
// Part of the Bird's-eye page (src/birdseye/). Lifted from the one-script page prototypes/spike3d/index.html in R1.8 BE1; its code is the same apart from the import and export lines, the shared context S and the lines that S replaces.
import * as THREE from "three";
import { S } from "./context.js";
import { $ } from "./page.js";

 // the height of a slab that starts at base and ends at top, rounded so it is the number that was written before the table existed

/* ---------------- renderer and shared assets ---------------- */
export const canvas = $("gl"), renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; // r182 deprecated PCFSoftShadowMap: PCFShadowMap is soft there too
export const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(70, 1, 0.05, 300);
/* Light units. r128 (useLegacyLights, the default then) multiplied every light by PI inside the shader; r155 removed that, so each intensity written in r128 terms is scaled by PI here. Plain port: the point lights
   keep their r128 distance and decay numbers, though the falloff curve itself changed (r128: pow(1 - d / distance, decay); now 1 / d^decay with a smooth cut at distance), so they look different until tuned. */
export const LIGHT_UNITS = Math.PI;
export const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.4 * LIGHT_UNITS), sun = new THREE.DirectionalLight(0xfff2dd, 0.8 * LIGHT_UNITS);
export const fill = new THREE.DirectionalLight(0x8fa8d8, 0.22 * LIGHT_UNITS); scene.add(fill, fill.target);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); scene.add(hemi, sun, sun.target);
export const POOL = [0, 1, 2, 3, 4, 5].map((i) => { const l = new THREE.PointLight(0xffb45a, 0, 7, 1.6); l.castShadow = i < 2; l.shadow.mapSize.set(512, 512); l.shadow.bias = -0.004; scene.add(l); return l; });
export const REACH = 1.5; // a pooled light reaches this many times its object's light radius (PointLight.distance, which is also its shadow camera's far plane)
export const hand = new THREE.PointLight(0xffd9a8, 0, 6, 1.8); scene.add(hand);
/* Point-light shadows see the parts one by one. A shadow-casting point light renders six cube faces, and r128 culls each caster against each face as a whole.
   A batched tile is one caster, so a torch drew every part of a tile in every face that the tile touched: over ten times the triangles of unbatched parts on the forest map.
   The parts near a light (see batchProps) therefore stay in the scene, hidden. For the point lights' passes they are shown and the tiles stop casting; for the
   sun's pass and the camera it is the other way round. The sun's pass runs first and the point lights' second, inside the one shadowMap.render call.
   Only the current level's lights are pooled, so only its parts switch. Another level shows only while travelling between levels, and its tiles cast whole. */
let pointPass = false;
function pointCasters(on) { if (pointPass === on || !S.world) return; pointPass = on; const lv = S.world.levels[S.state.level]; for (const m of lv.near) m.visible = on; for (const m of lv.tiles) m.castShadow = !on; }
/** The draw calls the shadow passes made in the frame so far. r128 reset renderer.info after the shadow passes, so its "calls" never held them; current three resets before, so they are in "calls" now.
    sceneCalls() takes them out again, so the number means what it meant in r128 (the camera's draws) and the every-object limit and the draw-call proof compare like with like. */
export const SHADOW = { split: true, calls: 0 };
export function sceneCalls() { return renderer.info.render.calls - SHADOW.calls; }
{ const sm = renderer.shadowMap, draw = sm.render;
  sm.render = function (lights, sc, cam) {
    const info = renderer.info, before = info.autoReset ? 0 : info.render.calls; if (info.autoReset) SHADOW.calls = 0;
    try {
      const pts = SHADOW.split ? lights.filter((l) => l.isPointLight && (l.shadow.autoUpdate || l.shadow.needsUpdate)) : []; // idle lights skip their pass anyway (updateLights)
      if (!pts.length) return draw.call(this, lights, sc, cam);
      draw.call(this, lights.filter((l) => !l.isPointLight), sc, cam);
      pointCasters(true); try { draw.call(this, pts, sc, cam); } finally { pointCasters(false); }
    } finally { SHADOW.calls += info.render.calls - before; }
  }; }
