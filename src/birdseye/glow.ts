// The soft light round flames and lamps, and how much of a lamp's light reaches a square.
// Part of the Bird's-eye page (src/birdseye/).
import * as THREE from "three";
import { S } from "./context.js";
import { LIGHTS, WALL_H } from "./data.js";
import { castLight, lightGrid, seesThrough } from "./light.js";
import { FX, MOTION } from "./materials.js";
import { levelOwn } from "./release.js";
import { camera, scene } from "./renderer.js";
import { effSize } from "./worldstate.js";

/** How far the glow reaches round each flame or lamp, in cells. It sits where the object's light is (LIGHTS). Lights that are no flame (crystals, portals, mushrooms, lava) have none. */
const REACHES: Dict = { torch: 0.75, brazier: 1.05, campfire: 0.95, lantern: 0.75, forge: 0.8, fireplace: 0.9, fire: 0.9, candles: 0.5, street_lamp: 0.8, bonfire: 1.6, chandelier: 0.9, candelabra: 0.6, giant_hearth: 1.3, great_lamp: 1, signal_fire: 1.4 };
Object.setPrototypeOf(REACHES, null);

const VERT = `attribute vec4 at; attribute vec3 tint; attribute float seen; uniform float uTime; varying vec2 vAt; varying vec3 vTint;
void main() {
  vec4 c = modelViewMatrix * vec4(at.xyz, 1.0); float far = max(length(c.xyz), 0.001), pull = 1.0 - min(at.w, far * 0.5) / far; // toward the eye, so that the wall behind a torch does not cut the glow
  c.xyz *= pull; vAt = position.xy * 2.0; c.xy += vAt * at.w * pull;
  vTint = tint * seen * smoothstep(0.15, 0.9, far) * (0.93 + 0.07 * sin(uTime * 11.0 + at.x * 5.0) * sin(uTime * 7.3 + at.z * 3.0));
  gl_Position = projectionMatrix * c;
}`;
const FRAG = `varying vec2 vAt; varying vec3 vTint;
void main() {
  float d = 1.0 - min(1.0, length(vAt)), grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); // the grain hides the steps between so few shades
  gl_FragColor = vec4(max(vTint * d * d * (0.35 + 0.65 * d) + (grain - 0.5) / 255.0 * step(0.001, d), 0.0), 1.0);
}`;
let material: THREE.ShaderMaterial | null = null;
const glowMaterial = () => material || (material = new THREE.ShaderMaterial({ uniforms: { uTime: MOTION.time }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }));

export interface Glow { mesh: THREE.Mesh; at: number[]; seen: THREE.InstancedBufferAttribute; next: number; passN: Uint8Array; passW: Uint8Array }
/** The glows of one level, or null without a flame. lit holds, for each object with flames, the flames that its model drew (kit.flame: a cone, then a ball, for each). */
export function buildGlow(L: Loose, edges: Map<string, Loose>, lit: [Loose, Loose[]][]): Glow | null {
  const at: number[] = [], tint: number[] = [], c = new THREE.Color(), v = new THREE.Vector3(), w = L.width, h = L.height;
  const add = (x: number, y: number, z: number, r: number, col: number) => { at.push(x, y, z, r); c.setHex(col, THREE.LinearSRGBColorSpace); tint.push(c.r, c.g * 0.82, c.b * 0.62); };
  for (const o of L.objects) if (REACHES[o.typeId]) { const [ew, eh] = effSize(o), li = LIGHTS[o.typeId]; add(o.x + ew / 2, li[2], o.y + eh / 2, REACHES[o.typeId], li[1]); }
  for (const [o, flames] of lit) if (!REACHES[o.typeId]) for (let i = 1; i < flames.length; i += 2) { const m = flames[i].m; v.setFromMatrixPosition(m.matrixWorld); add(v.x, v.y, v.z, Math.min(0.9, m.scale.x / 0.42 * 9), 0xffd98a); } // a candle on an altar, a desk: as large as its flame says
  if (!at.length) return null;
  const quad = new THREE.PlaneGeometry(1, 1), geo = levelOwn(new THREE.InstancedBufferGeometry()) as THREE.InstancedBufferGeometry, n = at.length / 4, seen = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(-1), 1);
  geo.index = quad.index; geo.setAttribute("position", quad.attributes.position); geo.setAttribute("at", new THREE.InstancedBufferAttribute(Float32Array.from(at), 4)); geo.setAttribute("tint", new THREE.InstancedBufferAttribute(Float32Array.from(tint), 3)); geo.setAttribute("seen", seen); geo.instanceCount = n;
  const mesh = new THREE.Mesh(geo, glowMaterial()); mesh.frustumCulled = false; mesh.renderOrder = 4;
  const passN = new Uint8Array(w * (h + 1)), passW = new Uint8Array((w + 1) * h); // the edges that one sees through while they are shut: glass, bars
  for (const e of edges.values()) if (seesThrough({ ...e, state: "closed" })) { if (e.side === "n") passN[e.y * w + e.x] = 1; else passW[e.y * (w + 1) + e.x] = 1; }
  return { mesh, at, seen, next: 0, passN, passW };
}
/** Does nothing stand between a flame at (x, y, z) and the eye at (ex, ey, ez)? Goes from the flame along the squares, until it is there or above the walls. */
function inSight(nav: Loose, g: Glow, x: number, y: number, z: number, ex: number, ey: number, ez: number) {
  const dx = ex - x, dz = ez - z, D = Math.hypot(dx, dz), far = ey > WALL_H ? D * (WALL_H - y) / (ey - y) : D; if (D < 1e-4) return true;
  const ux = dx / D, uz = dz / D, sx = ux > 0 ? 1 : -1, sz = uz > 0 ? 1 : -1, kx = ux ? Math.abs(1 / ux) : 1e9, kz = uz ? Math.abs(1 / uz) : 1e9, w = nav.w;
  let cx = Math.floor(x), cz = Math.floor(z), tx = (ux > 0 ? cx + 1 - x : x - cx) * kx, tz = (uz > 0 ? cz + 1 - z : z - cz) * kz;
  for (let i = 0; i < 90 && Math.min(tx, tz) < far; i++) {
    if (cx < 0 || cz < 0 || cx >= w || cz >= nav.h) return true;
    if (tx < tz) { const e = cz * (w + 1) + (sx > 0 ? cx + 1 : cx); if (nav.bw[e] === 1 && !g.passW[e]) return false; cx += sx; tx += kx; }
    else { const e = (sz > 0 ? cz + 1 : cz) * w + cx; if (nav.bn[e] === 1 && !g.passN[e]) return false; cz += sz; tz += kz; }
  }
  return true;
}
/** How many glows look for the eye in one frame, at most. A level with more takes turns, but one that has not looked yet never waits: the player photo is one frame. */
const LOOKS = 400;
/** Each frame: how much of every glow the eye sees. Three rays, so that a glow comes round a corner bit by bit. While the lift plays it is there at once, so that the lift ends on the picture that stays. By daylight and from above it is fainter. */
export function glowFrame() {
  const walk = S.state.mode === "walk", fog = scene.fog as THREE.FogExp2 | null;
  for (const lv of S.world.levels) {
    const g: Glow | null = lv.glow; if (!g || !lv.group.visible) continue;
    const p = lv.group.position, ex = camera.position.x - p.x, ey = camera.position.y - p.y, ez = camera.position.z - p.z, n = g.at.length / 4, a = g.seen.array, base = walk ? (lv.open ? 0.35 : 0.62) : 0.45;
    for (let k = 0; k < n && (k < LOOKS || a[g.next] < 0); k++) {
      const i = g.next; g.next = (i + 1) % n;
      const x = g.at[i * 4], y = g.at[i * 4 + 1], z = g.at[i * 4 + 2], D = Math.hypot(ex - x, ez - z) || 1, sx = (ez - z) / D * 0.2, sz = (x - ex) / D * 0.2;
      let see = 0; for (const s of [0, 1, -1]) if (inSight(lv.nav, g, x + s * sx, Math.min(y, WALL_H - 0.02), z + s * sz, ex, ey, ez)) see++; else if (!s) break; // the flame itself is out of sight
      const want = see / 3 * base * (fog ? Math.exp(-((fog.density * D) ** 2)) : 1);
      a[i] = a[i] < 0 || FX.reduced || S.lifting || n > LOOKS ? want : a[i] + (want - a[i]) * 0.2;
    }
    g.seen.needsUpdate = true;
  }
}

/** For each square of a level, how brightly its lamps light it: 0 for not at all, 1 beside a flame. A wall between them stops the light. */
export function litSquares(L: Loose, edges: Map<string, Loose>) {
  const w = L.width, h = L.height, out = new Float32Array(w * h), src = L.objects.filter((o: Loose) => LIGHTS[o.typeId]); if (!src.length) return out;
  const G = lightGrid(L, edges);
  for (const o of src) {
    const [ew, eh] = effSize(o), lx = o.x + ew / 2 + 0.013, ly = o.y + eh / 2 + 0.017, r = LIGHTS[o.typeId][0];
    for (let y = Math.max(0, Math.floor(ly - r)); y < Math.min(h, ly + r); y++) for (let x = Math.max(0, Math.floor(lx - r)); x < Math.min(w, lx + r); x++) {
      const dx = x + 0.5 - lx, dy = y + 0.5 - ly, d = Math.hypot(dx, dy); if (d >= r || out[y * w + x] >= 1) continue;
      if (d < 0.6 || castLight(G, lx, ly, dx / d, dy / d, d) >= d - 0.01) out[y * w + x] = Math.min(1, out[y * w + x] + 1 - d / r);
    }
  }
  return out;
}
