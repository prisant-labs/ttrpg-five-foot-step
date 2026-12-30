// Materials, the motion preference, the water and lava shaders and the floor kinds.
// Part of the Bird's-eye page (src/birdseye/). Lifted from the one-script page prototypes/spike3d/index.html in R1.8 BE1; its code is the same apart from the import and export lines, the shared context S and the lines that S replaces.
import * as THREE from "three";
import { S } from "./context.js";
import { patchChunk, beginPatch } from "./shaderpatch.js";
import { platform } from "../platform/index.js";
import type { PrefKey } from "../platform/types.js";

/* Effects: soft contact shadows and particles, each switchable with a button (the bar is hidden inside the editor, so the keys O and P do the same). Preferences are browser settings (URL ?shadows=0 or ?particles=0 wins over the saved choice). */
function pref(k?: Loose, d?: Loose) { const q = new URLSearchParams(location.search).get(k); if (q != null) return q !== "0"; try { const v = platform.prefs.get(("gridwalk.b3d." + k) as PrefKey); if (v != null) return v === "1"; } catch (e) { /* storage blocked: use the default */ } return d; }
export const FX: Dict = { ao: pref("shadows", true), particles: pref("particles", true), light: pref("light", true), look: pref("look", false) /* the new look (surfaces.ts, glow.ts) */, reduced: false };
/** want: should the levels be built with the new look? ink.ts adds that Parchment keeps today's. fresh: how the levels on show were built (build.ts). */
export const LOOK = { fresh: false, want: (): boolean => FX.look };
export const motionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
// The editor keeps its Reduce motion setting in browser storage ("on", "off", or absent to follow the system) and this page shares its origin, so read it from there.
export function motionReduced() { let own = null; try { own = JSON.parse(platform.prefs.get("gridwalk.reduceMotion")!); } catch (e) { /* storage blocked or unreadable: follow the system */ } return own === "on" ? true : own === "off" ? false : !!(motionQuery && motionQuery.matches); }
FX.reduced = motionReduced();
S.flameSink = [];
const mats = new Map();
export function mat(color?: Loose, o?: Loose) { o = o || {}; const k = color + "|" + (o.emissive || 0) + "|" + (o.opacity || 1) + "|" + (o.r != null ? o.r : "") + "|" + (o.m || 0) + "|" + (o.facet ? 1 : 0) + "|" + (o.ds ? 1 : 0) + (o.moving ? "|" + o.moving : "") + (o.lambert ? "|lambert" : "") + (o.noWash ? "|noWash" : ""); let m = mats.get(k); if (!m && o.lambert) { m = new THREE.MeshLambertMaterial({ color: new THREE.Color(color), emissive: o.emissive ? new THREE.Color(color) : 0x000000, emissiveIntensity: o.emissive || 0 }); mats.set(k, m); } /* lambert: the cheapest lit material, for big flat parts (the creature bases and pawns). Since three r151 it is lit per pixel, not per vertex, so it costs more than it did under r128 and looks smoother near a point light */ if (!m) { m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: o.r != null ? o.r : 0.85, metalness: o.m != null ? o.m : 0.02, flatShading: !!o.facet, side: o.ds ? THREE.DoubleSide : THREE.FrontSide, emissive: o.emissive ? new THREE.Color(color) : 0x000000, emissiveIntensity: o.emissive || 0, transparent: !!o.opacity, opacity: o.opacity || 1 }); if (o.moving) moving(m, o.moving); if (o.noWash) noWash(m); mats.set(k, m); } return m; } // { moving: "water" | "lava" } gives the part its own material that ripples or glows (see moving)

/* The Parchment ink (ink.ts) knows floor by its height alone, and far away a flat piece just above the floor is within its margin. A part made with { noWash: true } says that it is no floor: while the ink draws
   its own picture, INK_MARK is 0 and the part writes alpha 0 there. Everything else writes 1, and see-through things drawn over the part leave it below 1. At any other time INK_MARK is 1, as for every opaque part. */
export const INK_MARK = { value: 1 };
function noWash(m?: Loose) {
  m.customProgramCacheKey = () => "no-wash";
  m.onBeforeCompile = (sh?: Loose) => {
    beginPatch("no-wash", 2); sh.uniforms.inkMark = INK_MARK;
    sh.fragmentShader = patchChunk(sh.fragmentShader, "#include <common>", "#include <common>\nuniform float inkMark;", "no-wash");
    sh.fragmentShader = patchChunk(sh.fragmentShader, "#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.a = inkMark;", "no-wash");
  };
}

/* Moving water and lava, #98 part 2. Both are drawn by the fragment shader alone, from the world position of each pixel and one shared clock, so they add no geometry and no
   image file, and every flat layer keeps the height it has in LAYER (the depth rules of batch M5 are untouched). Water: a slow shimmer of light and dark bands with pale glints, on the
   water terrain and on a deep water top; the shallows and swamp terrains move in a fainter and a slower, murkier way (see RIPPLE). Lava: dark crust drifting over a glow that brightens and dims, with yellow hot spots; the emissive colour is kept. Under Reduce motion the clock
   is held at STILL_TIME (see updateFX), so the pattern is painted once and never changes: a frame is then the same every time. */
export const STILL_TIME = 6.5; // the one pose that Reduce motion shows: particles, the three liquid floors, deep water and lava all use it
export const MOTION = { time: { value: STILL_TIME } }; // seconds; updateFX moves it every frame unless Reduce motion is on
const FLOW_VERT = (s?: Loose, fx?: Loose) => patchChunk(patchChunk(s, "#include <common>", "#include <common>\nvarying vec2 vFlow;", fx), "#include <begin_vertex>", "#include <begin_vertex>\n#ifdef USE_INSTANCING\n  vFlow = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xz;\n#else\n  vFlow = (modelMatrix * vec4(transformed, 1.0)).xz;\n#endif", fx);
const FLOW_FRAG_HEAD = "uniform float uTime;\nvarying vec2 vFlow;\n";
const WATER_FRAG = FLOW_FRAG_HEAD + "float waterRipple(vec2 p, float t) {\n  float a = sin(p.x * 3.3 + t * 0.55 + sin(p.y * 2.1 - t * 0.35) * 1.4);\n  float b = sin(p.y * 3.9 - t * 0.48 + sin(p.x * 2.6 + t * 0.3) * 1.2);\n  float c = sin((p.x + p.y) * 5.1 + t * 0.7);\n  return (a * b + 0.35 * c) / 1.35;\n}\n";
const LAVA_FRAG = FLOW_FRAG_HEAD + "float lavaFlow(vec2 p, float t) {\n  vec2 q = p * 2.2 + vec2(t * 0.10, -t * 0.07);\n  q += 0.6 * vec2(sin(q.y * 1.7 + t * 0.25), sin(q.x * 1.5 - t * 0.2));\n  float a = sin(q.x * 1.9) * sin(q.y * 1.7), b = sin((q.x + q.y) * 1.3 + t * 0.15);\n  return clamp(0.5 + 0.35 * a + 0.25 * b, 0.0, 1.0);\n}\n";
/* The three liquid floors that first person ripples (RIPPLE_IDS in src/editor/raycaster.js) all move here too, each in its own way. Shallows run the water's own pattern at the same
   speed and place, so its bands carry on across a shore line, but fainter and with dimmer glints. Swamp runs it at under half the speed and on wider bands, with faint glints and a slow
   dark mottling that averages out, so it reads as still, murky water. Each kind is one material per level, as before, so it adds no draw call. */
const RIPPLE: Dict = {
  water: "  float rp = waterRipple(vFlow, uTime);\n  diffuseColor.rgb *= 1.0 + 0.09 * rp;\n  diffuseColor.rgb += vec3(0.16, 0.22, 0.26) * smoothstep(0.6, 0.95, rp);",
  shallows: "  float rp = waterRipple(vFlow, uTime);\n  diffuseColor.rgb *= 1.0 + 0.06 * rp;\n  diffuseColor.rgb += vec3(0.09, 0.12, 0.14) * smoothstep(0.65, 0.95, rp);",
  swamp: "  float rp = waterRipple(vFlow * 0.8, uTime * 0.45);\n  diffuseColor.rgb *= (1.0 + 0.1 * rp) * (1.0 + 0.08 * sin(vFlow.x * 0.9 + uTime * 0.12) * sin(vFlow.y * 1.1 - uTime * 0.1));\n  diffuseColor.rgb += vec3(0.05, 0.07, 0.04) * smoothstep(0.7, 0.98, rp);",
};
export const RIPPLE_IDS = new Set(Object.keys(RIPPLE)); // the terrain ids whose floor moves, as in first person
export function moving(m?: Loose, kind?: Loose) {
  const water = kind !== "lava"; // water, shallows or swamp
  m.customProgramCacheKey = () => "moving-" + kind;
  m.onBeforeCompile = (sh?: Loose) => {
    const fx = "moving-" + kind; beginPatch(fx, 4);
    sh.uniforms.uTime = MOTION.time; sh.vertexShader = FLOW_VERT(sh.vertexShader, fx);
    sh.fragmentShader = patchChunk(sh.fragmentShader, "#include <common>", "#include <common>\n" + (water ? WATER_FRAG : LAVA_FRAG), fx);
    if (water) sh.fragmentShader = patchChunk(sh.fragmentShader, "#include <map_fragment>", "#include <map_fragment>\n" + RIPPLE[kind], fx);
    else sh.fragmentShader = patchChunk(sh.fragmentShader, "#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n  float lf = lavaFlow(vFlow, uTime);\n  diffuseColor.rgb *= mix(0.6, 1.0, lf);\n  totalEmissiveRadiance *= mix(0.7, 1.3, lf) * (1.0 + 0.1 * sin(uTime * 0.9 + vFlow.x * 0.35 + vFlow.y * 0.2));\n  totalEmissiveRadiance += vec3(0.5, 0.25, 0.02) * smoothstep(0.72, 1.0, lf);", fx);
  };
  return m;
}
/** The three parts of "#rrggbb", or of the "rgb(r,g,b)" that mix() gives, so that a mixed colour can be mixed again. */
function rgb(h?: Loose): number[] { return h[0] !== "#" ? h.match(/\d+/g).map(Number) : [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
export function mix(a?: Loose, b?: Loose, t?: Loose) { const p = rgb(a), q = rgb(b); return "rgb(" + p.map((v, i) => Math.round(v + (q[i] - v) * t)).join(",") + ")"; }
export function prng(seed?: Loose) { let s = seed | 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1000003) / 1000003; }; }
/** Procedural textures, drawn to a canvas. kind picks the pattern, a and b are its two colours. "plain" is "noise" without the blotches of b: one colour with a fine grain, for the floors that have no pattern. Its name is as long as "noise", because the length seeds the grain. */
const texCache = new Map();
export function tex(kind?: Loose, a?: Loose, b?: Loose, repX?: Loose, repY?: Loose) {
  const key = [kind, a, b, repX, repY].join("|"); let t = texCache.get(key);
  if (t) return t;
  const S = 128, cv = document.createElement("canvas"); cv.width = cv.height = S; const c = cv.getContext("2d")!, r = prng(key.length * 31 + kind.length);
  c.fillStyle = b; c.fillRect(0, 0, S, S);
  if (kind === "blocks") { for (let y = 0; y < 4; y++) for (let x = -1; x < 2; x++) { const off = (y % 2) * 32; c.fillStyle = mix(a, b, r() * 0.4); c.fillRect(x * 64 + off + 2, y * 32 + 2, 60, 28); c.fillStyle = "rgba(255,255,255,.08)"; c.fillRect(x * 64 + off + 2, y * 32 + 2, 60, 3); } }
  else if (kind === "slabs") { for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { c.fillStyle = mix(a, b, r() * 0.3); c.fillRect(x * 64 + 2, y * 64 + 2, 60, 60); c.fillStyle = "rgba(255,255,255,.08)"; c.fillRect(x * 64 + 2, y * 64 + 2, 60, 3); } }
  else if (kind === "planks") { for (let i = 0; i < 8; i++) { c.fillStyle = mix(a, b, r() * 0.45); c.fillRect(0, i * 16, S, 15); c.fillStyle = "rgba(0,0,0,.3)"; c.fillRect((r() * S) | 0, i * 16, 2, 15); } }
  else if (kind === "cobble") { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { c.fillStyle = mix(a, b, r() * 0.45); c.beginPath(); c.ellipse(x * 16 + 8 + r() * 3, y * 16 + 8 + r() * 3, 6.5, 6, r() * 3, 0, 7); c.fill(); } }
  else if (kind === "timber") { c.fillStyle = a; c.fillRect(0, 0, S, S); c.fillStyle = b; c.fillRect(0, 0, S, 9); c.fillRect(0, S - 10, S, 10); c.fillRect(0, 0, 9, S); c.fillRect(S - 9, 0, 9, S); c.fillRect(59, 0, 10, S); }
  else { c.fillStyle = a; c.fillRect(0, 0, S, S); for (let i = 0; i < 260; i++) { const shade = r(); c.fillStyle = kind === "plain" ? a : mix(a, b, shade); c.globalAlpha = 0.5; const s = 2 + r() * 7; c.fillRect(r() * S, r() * S, s, s); } c.globalAlpha = 1; }
  const d = c.getImageData(0, 0, S, S), p = d.data; for (let i = 0; i < p.length; i += 4) { const n = (r() - 0.5) * 16; p[i] += n; p[i + 1] += n; p[i + 2] += n; } c.putImageData(d, 0, 0);
  t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repX || 1, repY || 1); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; texCache.set(key, t); return t;
}
export const FLOOR_KIND: Dict = { stone: "slabs", cobblestone: "cobble", wood_planks: "planks" };
Object.setPrototypeOf(FLOOR_KIND, null); // a file can name any word as a kind, so no table looked up by kind has a prototype
