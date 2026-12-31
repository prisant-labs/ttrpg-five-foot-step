// The detailed surfaces: stone, slabs, cobbles, boards, timber and plaster, ceilings and door leaves.
// Part of the Bird's-eye page (src/birdseye/).
import * as THREE from "three";
import { patchChunk, beginPatch } from "./shaderpatch.js";
import { prng } from "./materials.js";

/* How it works. A wall is one box, and a floor is one flat sheet, so the graphics card works out for each pixel which stone or board it lies on, from its place on the map (in cells, on its own level).
   That gives each stone its own tone, a rounded edge and a dark joint, with no picture that repeats and no seam where two pieces of wall meet.
   Fine detail that is worked out per pixel crawls when the camera moves, so nothing here is sharper than a pixel:
   - a joint is as soft as the pixel is wide (sfW), and where a pixel covers a good part of a stone, the joint fades to the shade that joints and stones have together;
   - grain, fibres and blotches come from one picture (grainTexture) that the card keeps in smaller and smaller sizes, so far away it is even by itself. It holds the slopes of the grain too, which then level out in the same way.
   The colours are the map's own: `a` for the stone, board or plaster and `b` for what is darker in it. */

/** The kinds, by the number the shader knows them by. */
const KIND = { blocks: 1, timber: 2, slabs: 3, cobble: 4, planks: 5, rock: 6, leaf: 7, iron: 8 };
export type SurfaceKind = keyof typeof KIND;

let grain: THREE.DataTexture | null = null;
/** One tiling picture of rough ground. Red and green: how steep it is along x and y. Blue: how high. Alpha: large soft blotches. */
function grainTexture() {
  if (grain) return grain;
  const N = 256, r = prng(4711), data = new Uint8Array(N * N * 4);
  /** Soft noise that tiles: a grid of n by n random numbers, blended between them, for several n. */
  const layers = (list: [number, number][]) => {
    const out = new Float32Array(N * N);
    for (const [n, weight] of list) {
      const g = Float32Array.from({ length: n * n }, () => r() * 2 - 1), at = new Int32Array(N), to = new Int32Array(N), k = new Float32Array(N);
      for (let i = 0; i < N; i++) { const f = i / N * n, t = f - Math.floor(f); at[i] = Math.floor(f); to[i] = (at[i] + 1) % n; k[i] = t * t * (3 - 2 * t); }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const p = g[at[y] * n + at[x]], q = g[at[y] * n + to[x]], u = g[to[y] * n + at[x]], v = g[to[y] * n + to[x]], top = p + (q - p) * k[x], low = u + (v - u) * k[x];
        out[y * N + x] += (top + (low - top) * k[y]) * weight;
      }
    }
    return out;
  };
  const high = layers([[8, 0.5], [16, 0.42], [32, 0.36], [64, 0.3], [128, 0.2]]), blotch = layers([[3, 0.7], [7, 0.5], [15, 0.3], [31, 0.15]]);
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(127.5 + 127.5 * v)));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, dx = high[y * N + (x + 1) % N] - high[y * N + (x + N - 1) % N], dy = high[(y + 1) % N * N + x] - high[(y + N - 1) % N * N + x];
    data[i * 4] = byte(dx * 1.6); data[i * 4 + 1] = byte(dy * 1.6); data[i * 4 + 2] = byte(high[i] * 0.8); data[i * 4 + 3] = byte(blotch[i] * 0.9);
  }
  grain = new THREE.DataTexture(data, N, N, THREE.RGBAFormat); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.minFilter = THREE.LinearMipmapLinearFilter; grain.magFilter = THREE.LinearFilter;
  grain.generateMipmaps = true; grain.needsUpdate = true; return grain;
}

const VERT_HEAD = `
#ifdef SF_WALL
attribute vec4 wallCut;
#endif
varying vec2 vSf; varying vec3 vSfT; varying vec3 vSfB;
flat varying vec3 vSfId; // x: tells one wall from the next, y: 1 on top of a wall, z: how wide a door leaf is`;
/* Where the pixel is on its surface, in cells. A wall's boxes and a floor are placed in the level's own cells, so the level may stand anywhere (side by side, or rising in the lift). A door leaf is measured from its own hinge edge, so its boards swing with it. */
const VERT = `#include <uv_vertex>
{
  vec3 sfT = vec3(1.0, 0.0, 0.0), sfB = vec3(0.0, 1.0, 0.0), sfN = abs(normal);
  vSfId = vec3(0.0);
#if defined(SF_WALL)
  vec3 sfP = (instanceMatrix * vec4(position, 1.0)).xyz;
  if (sfN.y > 0.5) { bool z = wallCut.z > 0.5; vSf = z ? sfP.zx : sfP.xz; sfT = z ? vec3(0.0, 0.0, 1.0) : sfT; sfB = z ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0); vSfId = vec3(floor((z ? sfP.x : sfP.z) + 0.5) + (z ? 71.0 : 0.0), 1.0, 0.0); }
  else if (sfN.x > 0.5) { vSf = sfP.zy; sfT = vec3(0.0, 0.0, 1.0); vSfId.x = floor(sfP.x * 4.0 + 0.5) + 512.0; }
  else { vSf = sfP.xy; vSfId.x = floor(sfP.z * 4.0 + 0.5); }
#elif defined(SF_LEAF)
  vec3 sfP = (position + 0.5) * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
  vSfId.z = length(modelMatrix[0].xyz);
  if (sfN.x > 0.5) { vSf = sfP.zy; sfT = vec3(0.0, 0.0, 1.0); } else if (sfN.y > 0.5) { vSf = sfP.xz; sfB = vec3(0.0, 0.0, 1.0); } else vSf = sfP.xy;
#else
  vSf = position.xz; sfB = vec3(0.0, 0.0, 1.0);
#endif
  vSfT = normalize(normalMatrix * sfT); vSfB = normalize(normalMatrix * sfB);
}`;

const FRAG_HEAD = `
uniform sampler2D sfGrain; uniform vec3 sfA; uniform vec3 sfC;
varying vec2 vSf; varying vec3 vSfT; varying vec3 vSfB; flat varying vec3 vSfId;
vec2 sfW; vec2 sfDx; vec2 sfDy; // how much of the surface one pixel covers, along and across
float sfHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** The grain at p, scale times as fine. Which of the picture's sizes to read is worked out here, from sfDx and sfDy: p jumps from stone to stone, and the card would take the jump for distance.
    It is one plain read. Reads that the card sharpens for slanted surfaces look the same here, and without a graphics card they made a frame take up to 1.7 times as long (2026-12-31). */
vec4 sfTex(vec2 p, vec2 scale) { vec2 dx = sfDx * scale, dy = sfDy * scale; return textureLod(sfGrain, p * scale, 8.0 + 0.5 * log2(max(sqrt(dot(dx, dx) * dot(dy, dy)), 1e-9))) * 2.0 - 1.0; }
/** One direction of a stone that is size long: 1 on it and 0 in the joint, gap to each side. slope: how the edge falls away, over bevel. */
float sfRun(float x, float size, float gap, float bevel, float w, out float slope) {
  float near = min(x, size - x) - gap, far = smoothstep(0.3, 0.9, w / size);
  slope = (x < size * 0.5 ? 1.0 : -1.0) * (1.0 - smoothstep(-0.2 * bevel, bevel, near)) * bevel / (bevel + w) * (1.0 - far);
  return mix(clamp(near / max(w, 0.002) + 0.5, 0.0, 1.0), 1.0 - 2.0 * gap / size, far);
}
/** 1 inside a strip half wide on each side of its middle, d from it; slope as in sfRun. */
float sfStrip(float d, float half_, float w, out float slope) {
  float near = half_ - abs(d); slope = -sign(d) * (1.0 - smoothstep(0.0, 0.016, near)) * step(0.0, near) * 0.016 / (0.016 + w);
  return clamp(near / max(w, 0.002) + 0.5, 0.0, 1.0);
}
vec3 sfCol; vec2 sfSlope; float sfRough;
/** Stone at p. id tells one stone from another. tone: how unlike two stones are. rough: how strong the grain is. */
void sfStone(vec2 p, vec2 id, float tone, float rough) {
  float h = sfHash(id), k = sfHash(id + 19.7); vec2 at = p + vec2(h, k) * 7.0;
  vec4 fine = sfTex(at, vec2(1.6)), wide = sfTex(at, vec2(0.45));
  sfCol = mix(sfA, sfC, h * tone) * (1.0 + 0.2 * (k - 0.5) + 0.36 * wide.a + 0.2 * fine.b) * (1.0 + (sfHash(id + 5.3) - 0.5) * vec3(0.1, 0.0, -0.1));
  float pit = smoothstep(0.38, 0.62, -fine.b); sfCol *= 1.0 - 0.3 * pit; // small dark pits
  sfSlope = (fine.xy * 0.5 + wide.xy * 0.4) * rough; sfRough = 0.86 + 0.12 * fine.b;
}
/** A board at p, its fibres along x. */
void sfWood(vec2 p, vec2 id, vec3 light, vec3 dark, float tone) {
  float h = sfHash(id), k = sfHash(id + 7.9); vec2 at = p + vec2(h, k) * 5.0;
  vec4 broad = sfTex(at, vec2(0.16, 1.1)), fine = sfTex(at, vec2(0.22, 3.6));
  float fibre = 0.5 * broad.b + 0.5 * fine.b, streak = smoothstep(0.12, 0.6, -fibre);
  sfCol = mix(light, dark, clamp(h * tone + 0.4 * streak, 0.0, 1.0)) * (1.0 + 0.16 * (k - 0.5) + 0.42 * fibre + 0.12 * broad.a);
  sfSlope = vec2(0.0, fine.y * 0.55 + broad.y * 0.3); sfRough = 0.78 - 0.1 * fibre;
}
/** Where two stones or boards meet, d from the line on each side, both take their middle tone within a pixel of it. A pixel on the line would otherwise jump from the one's tone to the other's with the smallest move of the camera. */
void sfMeet(vec2 d, float tone) { vec2 near = clamp(1.0 - d / max(sfW, 1e-5), 0.0, 1.0); sfCol = mix(sfCol, mix(sfA, sfC, 0.5 * tone), max(near.x, near.y)); }
/** The joint round a stone: on is 1 on the stone. Its colour is the map's darker one, darkened. */
void sfJoint(float on, vec2 edge, float strength, vec3 col) { sfCol = mix(col, sfCol, on); sfSlope = sfSlope * on + edge * strength; sfRough = mix(1.0, sfRough, on); }
void sfSurface() {
  sfDx = dFdx(vSf); sfDy = dFdy(vSf); sfW = vec2(length(vec2(sfDx.x, sfDy.x)), length(vec2(sfDx.y, sfDy.y)));
  vec2 p = vSf, e = vec2(0.0); float on = 1.0, sx, sy;
  vec2 wob = vec2(0.0); if (max(sfW.x, sfW.y) < 0.012) wob = sfTex(p, vec2(0.6)).ab * (0.004 - 0.33 * max(sfW.x, sfW.y)); // no edge is quite straight. Farther away the bend is less than a pixel, so it fades out and costs nothing
#if SF_KIND == 1
  float row = vSfId.y > 0.5 ? 0.0 : floor((p.y + wob.y) / 0.25); vec2 q = vec2(p.x + wob.x + (mod(row, 2.0) < 0.5 ? 0.0 : 0.25), p.y + wob.y - row * 0.25);
  float col = floor(q.x / 0.5); q.x -= col * 0.5;
  sfStone(p, vec2(col, row + vSfId.x * 13.0), 0.42, 1.0); sfMeet(vec2(min(q.x, 0.5 - q.x), vSfId.y > 0.5 ? 1.0 : min(q.y, 0.25 - q.y)), 0.42);
  on = sfRun(q.x, 0.5, 0.012, 0.03, sfW.x, sx); sy = 0.0;
  if (vSfId.y < 0.5) on *= sfRun(q.y, 0.25, 0.012, 0.03, sfW.y, sy);
  sfJoint(on, vec2(sx, sy), 0.95, sfC * 0.42);
#elif SF_KIND == 2
  if (vSfId.y > 0.5) { sfWood(p, vec2(vSfId.x, 3.0), sfC * 1.12, sfC * 0.6, 0.3); }
  else {
    vec4 fine = sfTex(p + vSfId.x * 0.37, vec2(1.3)), wide = sfTex(p + vSfId.x * 0.61, vec2(0.35)); float cell = floor(p.x * 2.0), lift = step(0.9, p.y);
    vec3 plaster = sfA * (1.0 + 0.1 * (sfHash(vec2(cell + lift * 31.0, vSfId.x)) - 0.5) + 0.2 * wide.a + 0.08 * fine.b); vec2 ps = fine.xy * 0.16 + wide.xy * 0.2;
    float post = floor(p.x + 0.5), s1, s2, s3, s4, s5;
    float m1 = sfStrip(p.x - post, 0.08, sfW.x, s1), m2 = sfStrip(p.x - floor(p.x) - 0.5, 0.045, sfW.x, s2);
    float r1 = sfStrip(p.y - 0.93, 0.06, sfW.y, s3), r2 = sfStrip(p.y, 0.08, sfW.y, s4), r3 = sfStrip(p.y - 1.8, 0.08, sfW.y, s5);
    float up = max(m1, m2), side = max(r1, max(r2, r3)), wood = max(up, side), shade = 1.0;
    // the plaster lies a little behind the timber, so it is darker along its edge
    float dist = min(min(abs(p.x - post) - 0.08, abs(p.x - floor(p.x) - 0.5) - 0.045), min(abs(p.y - 0.93) - 0.06, min(p.y - 0.08, 1.72 - p.y)));
    shade = mix(0.62, 1.0, smoothstep(0.0, 0.035 + max(sfW.x, sfW.y), dist));
    if (m1 >= m2) sfWood(p.yx, vec2(post, vSfId.x), sfC * 1.12, sfC * 0.6, 0.3); else sfWood(p.yx, vec2(floor(p.x) + 0.5, vSfId.x), sfC * 1.12, sfC * 0.6, 0.3);
    vec3 cu = sfCol; vec2 su = sfSlope.yx - vec2(-(m1 >= m2 ? s1 : s2), 0.0) * 0.9; float ru = sfRough;
    sfWood(p, vec2(floor(p.y + 0.5) + 40.0, vSfId.x), sfC * 1.12, sfC * 0.6, 0.3);
    vec3 cs = sfCol; vec2 ss = sfSlope + vec2(0.0, r1 > 0.5 ? s3 : r2 > 0.5 ? s4 : s5) * 0.9;
    float seam = 1.0 - 0.5 * side * smoothstep(0.012 + sfW.x, 0.0, max(0.0, min(abs(abs(p.x - post) - 0.08), abs(abs(p.x - floor(p.x) - 0.5) - 0.045)))) ; // where a rail runs into a post
    vec3 wc = mix(cs, cu, up) * seam; vec2 ws = mix(ss, su, up);
    sfCol = mix(plaster * shade, wc, wood); sfSlope = mix(ps, ws, wood); sfRough = mix(0.95, ru, wood);
  }
#elif SF_KIND == 3
  vec2 cell = floor(p), q = p - cell + wob; q = clamp(q, 0.0, 1.0);
  sfStone(p, cell, 0.34, 0.9); sfMeet(min(p - cell, 1.0 - p + cell), 0.34);
  on = sfRun(q.x, 1.0, 0.012, 0.034, sfW.x, sx) * sfRun(q.y, 1.0, 0.012, 0.034, sfW.y, sy);
  sfJoint(on, vec2(sx, sy), 0.85, sfC * 0.42);
#elif SF_KIND == 4
  float row = floor(p.y * 4.0), odd = mod(row, 2.0) * 0.125, col = floor((p.x + odd) * 4.0); vec2 id = vec2(col, row);
  vec2 q = vec2(p.x + odd, p.y) - (id + 0.5) * 0.25, hs = vec2(0.106, 0.103) + vec2(sfHash(id + 2.1), sfHash(id + 8.4)) * 0.014; q += wob * 0.8;
  float w = max(sfW.x, sfW.y), far = smoothstep(0.35, 1.0, w * 4.0), rad = 0.06 + 0.035 * sfHash(id + 4.2);
  vec2 c = abs(q) - hs + rad; float near = rad - length(max(c, 0.0)) - min(max(c.x, c.y), 0.0); // from the edge of the stone inward
  vec2 dir = c.x > 0.0 && c.y > 0.0 ? normalize(c + 1e-4) : c.x > c.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  sfStone(p, id + 300.0, 0.5, 0.8); sfMeet(0.125 - abs(vec2(p.x + odd, p.y) - (id + 0.5) * 0.25), 0.5);
  on = mix(clamp(near / max(w, 0.002) + 0.5, 0.0, 1.0), 0.78, far);
  e = -sign(q) * dir * (1.0 - smoothstep(0.0, 0.055, near)) * (1.0 - far) * 0.055 / (0.055 + w);
  sfJoint(on, e, 1.0, sfC * 0.5);
#elif SF_KIND == 5
  float row = floor(p.y * 4.0), off = sfHash(vec2(row, 3.3)) * 2.0, col = floor((p.x + off) * 0.5); vec2 q = vec2(p.x + off - col * 2.0, p.y - row * 0.25);
  sfWood(p, vec2(col, row + vSfId.x * 9.0), sfA, sfC, 0.5); sfMeet(min(q, vec2(2.0, 0.25) - q), 0.5);
  on = sfRun(q.x, 2.0, 0.005, 0.012, sfW.x, sx) * sfRun(q.y, 0.25, 0.006, 0.016, sfW.y, sy);
  sfJoint(on, vec2(sx, sy), 0.8, sfC * 0.3);
#elif SF_KIND == 6
  float row = floor(p.y + 0.5); vec2 q = vec2(p.x + mod(row, 2.0) * 0.5, p.y + 0.5 - row); float col = floor(q.x); q.x -= col; q = clamp(q + wob * 1.6, 0.0, 1.0);
  sfStone(p, vec2(col, row) + 90.0, 0.45, 1.0); sfMeet(min(q, 1.0 - q), 0.45);
  on = sfRun(q.x, 1.0, 0.01, 0.05, sfW.x, sx) * sfRun(q.y, 1.0, 0.01, 0.05, sfW.y, sy);
  sfJoint(on, vec2(sx, sy), 0.9, sfC * 0.6);
#elif SF_KIND == 7
  float wide = vSfId.z / max(1.0, floor(vSfId.z / 0.19 + 0.5)), col = floor(p.x / wide);
  sfWood(p.yx, vec2(col, 60.0), sfA, sfC, 0.45); sfSlope = sfSlope.yx;
  on = sfRun(p.x - col * wide, wide, 0.005, 0.014, sfW.x, sx);
  sfJoint(on, vec2(sx, 0.0), 0.9, sfC * 0.35);
#else
  // an iron door: two plates in a riveted frame
  vec2 size = vec2(vSfId.z, 1.5), q = min(p, size - p); vec4 fine = sfTex(p, vec2(1.1)), wide = sfTex(p, vec2(0.4));
  float frame = min(q.x, min(q.y, abs(p.y - 0.75) + 0.02)), plate = clamp((frame - 0.075) / max(max(sfW.x, sfW.y), 0.002) + 0.5, 0.0, 1.0);
  sfCol = mix(sfA, sfC, 0.25 * plate) * (1.0 + 0.22 * wide.a + 0.1 * fine.b); sfSlope = fine.xy * 0.06 + wide.xy * 0.1; sfRough = 0.62 + 0.15 * wide.a;
  float lip = 1.0 - smoothstep(0.0, 0.012 + sfW.x, abs(frame - 0.075)); sfCol *= 1.0 - 0.5 * lip;
  bool across = q.y < q.x || abs(p.y - 0.75) < q.x; vec2 r = across ? vec2(p.x, abs(p.y - 0.75) < 0.06 ? p.y - 0.75 : q.y - 0.037) : vec2(p.y, q.x - 0.037);
  r.x = (fract(r.x / 0.126 + 0.5) - 0.5) * 0.126; float rivet = length(r), see = 0.014 / (0.014 + max(sfW.x, sfW.y));
  if (frame < 0.075) { sfCol *= 1.0 + 0.25 * see * (1.0 - smoothstep(0.01, 0.017, rivet)) - 0.45 * see * smoothstep(0.008, 0.016, rivet) * (1.0 - smoothstep(0.016, 0.026, rivet)); vec2 n = r / 0.016 * (1.0 - smoothstep(0.012, 0.017, rivet)) * see * 0.9; sfSlope -= across ? n : n.yx; }
#endif
}`;

/** Gives a material the detailed surface of a kind, in the colours a and b ("#rrggbb" or "rgb(r,g,b)"). wall: it is drawn on the cut boxes of the walls. */
export function surface(m: THREE.MeshStandardMaterial, kind: SurfaceKind, a: string, b: string, wall = false) {
  const name = "surface-" + kind, uniforms = { sfGrain: { value: grainTexture() }, sfA: { value: new THREE.Color(a) }, sfC: { value: new THREE.Color(b) } };
  m.map = null; m.customProgramCacheKey = () => name + (wall ? "-wall" : "");
  m.onBeforeCompile = (sh) => {
    beginPatch(name, 6); Object.assign(sh.uniforms, uniforms);
    const defs = "#define SF_KIND " + KIND[kind] + (wall ? "\n#define SF_WALL" : KIND[kind] > 6 ? "\n#define SF_LEAF" : "");
    sh.vertexShader = patchChunk(sh.vertexShader, "#include <common>", "#include <common>\n" + defs + VERT_HEAD, name);
    sh.vertexShader = patchChunk(sh.vertexShader, "#include <uv_vertex>", VERT, name);
    sh.fragmentShader = patchChunk(sh.fragmentShader, "#include <common>", "#include <common>\n" + defs + FRAG_HEAD, name);
    sh.fragmentShader = patchChunk(sh.fragmentShader, "#include <map_fragment>", "sfSurface(); diffuseColor.rgb = max(sfCol, 0.0);", name);
    sh.fragmentShader = patchChunk(sh.fragmentShader, "#include <roughnessmap_fragment>", "float roughnessFactor = clamp(sfRough, 0.2, 1.0);", name);
    sh.fragmentShader = patchChunk(sh.fragmentShader, "#include <normal_fragment_maps>", "normal = normalize(normal - vSfT * sfSlope.x - vSfB * sfSlope.y);", name);
  };
  return m;
}
