// The pins over markers that a wall hides, and the sign where the party begins (#179). They belong to the DM's overview only.
// Part of the Bird's-eye page (src/birdseye/).
import * as THREE from "three";
import { S } from "./context.js";
import { HEDGE_EDGE, LAYER, LOW_TOP, WALL_H } from "./data.js";
import { GEO } from "./geometry.js";
import { mat } from "./materials.js";
import { camera } from "./renderer.js";
import { effSize } from "./worldstate.js";

/* A marker is small and stands on the floor, so from the usual overview the wall in front of it often hides it. Such a marker gets a pin: a coloured head above the wall tops, on a thin stem that
   goes down to the marker. A marker in plain view normally gets none, so a pin means "look behind this". The test is a rough one: it takes every tall prop but the THIN ones for a block, so beside a pillar, a tree or some
   stairs a pin can stand over a marker of which more than half still shows, and a prop one square off on the diagonal can hide most of a marker that gets none.
   Secrets: loadMap adds the pins to the DM's world, and buildLevel does not know them. The player photo (photo.ts) builds its own world with buildLevel alone, so a photo can never hold a pin, not even for the
   party's start, the one marker that a Player copy keeps. Walking, the lift and the fly-through show none either (pinFrame's "off").
   Cost: two draw calls while any pin shows and none otherwise, and the sight test runs only when the camera has moved. */
/* What has to be in sight, as points [toward the camera, across the view, up] from the middle of the marker's square. A figure in a ring on the floor counts as hidden when half of its six points are: a head that only
   just clears a wall is a few pixels and easy to miss. A gem floats, and its middle decides. */
const FLOOR = [[0.37, 0, 0.08], [-0.37, 0, 0.08], [0, 0.37, 0.08], [0, -0.37, 0.08], [0, 0, 0.35], [0, 0, 0.6]], GEM = [[0, 0, 1]], LOW_GEM = [[0, 0, 0.7]], SIGN = FLOOR.slice(0, 4);
/** typeId: [the colour of the pin's head, the points above]. */
const PINNED: Dict = { npc: [0x3f86c6, FLOOR], boss: [0xa3283c, FLOOR], objective: [0xf2c94c, FLOOR], note_pin: [0xf2c94c, GEM], monster_spawn: [0xc0392b, GEM], treasure: [0xffd75e, LOW_GEM], player_start: [0x1f9d55, SIGN] };
const TIP = WALL_H + 0.1, FOOT = 0.1; // where a head's tip ends (just over the wall tops), and where its stem starts
const SIZE = 0.036, SMALL = 0.45, LARGE = 1.7; // a head grows with its distance from the camera, so it keeps about one size on screen (18 pixels wide in a view 760 pixels high), between these two scales
/** A prop at least this tall (in cells) hides a marker behind it as a wall does: a pillar or a bookcase, not a torch or a table. */
export const HIDES = 1.2;
/** Tall props that hide next to nothing: a post, a frame, bare branches, a cloth seen from its edge. They never raise a pin. Chosen by measuring the drawn models (2026-12-23): with a marker beside each of them, from 36 views round it,
    most of the marker still showed in at least 17 of every 20 pins they raised. */
export const THIN = new Set(["banner", "dead_tree", "great_lamp", "kelp", "ladder", "rigging", "stalagmite", "street_lamp"]);
const HEAD = (() => { // a map pin turned on a lathe: the tip at the origin, a round head, a dark dot on top. Unlit, with its shading in the vertex colours, so it reads the same over a dark or a bright room
  const g = new THREE.LatheGeometry([[0, 0], [0.13, 0.32], [0.34, 0.66], [0.42, 0.92], [0.38, 1.16], [0.2, 1.33], [0.2, 1.33], [0, 1.36]].map((p) => new THREE.Vector2(p[0], p[1])), 12);
  const y = g.attributes.position, col = new Float32Array(y.count * 3);
  for (let i = 0; i < y.count; i++) { const row = i % 8, v = row >= 6 ? 0.12 : 0.5 + 0.5 * Math.min(1, y.getY(i) / 1.16); col.fill(v, i * 3, i * 3 + 3); } // the lathe lists its points profile by profile; the last two of the eight are the dot
  g.setAttribute("color", new THREE.BufferAttribute(col, 3)); return g;
})();
const STEM = new THREE.CylinderGeometry(1, 1, 1, 5).translate(0, 0.5, 0);
const headMat = new THREE.MeshBasicMaterial({ vertexColors: true }), stemMat = new THREE.MeshBasicMaterial({ color: 0x14171c });
/** The sign on the floor where the party begins, turned the way the party faces. It lies flat, just under the markers' rings, and shows in the overview, the lift and the fly-through, but not while walking, where the walker stands on it.
    Like the pins it is no part of buildLevel, so the player photo looks as it did before the sign existed. */
export function buildStarts(lv?: Loose) {
  const list = lv.L.objects.filter((o?: Loose) => o.typeId === "player_start"); if (!list.length) return null;
  const g = new THREE.Group();
  for (const o of list) {
    const [ew, eh] = effSize(o), one = new THREE.Group(); one.position.set(o.x + ew / 2, LAYER.start, o.y + eh / 2); one.rotation.y = -o.rotation * Math.PI / 180; g.add(one);
    for (const [geo, col] of [[GEO.startRim, 0x1d2a22], [GEO.startDisc, 0x1f9d55], [GEO.startArrow, 0xf6f2e8]]) { const m = new THREE.Mesh(geo, mat(col, { flat: true, emissive: 0.25 })); m.position.set(-0.5, 0, -0.5); m.receiveShadow = true; one.add(m); }
  }
  g.userData.start = true; lv.group.add(g); return g;
}
/** The pins of one level of the DM's world, added to its group, all hidden until pinFrame shows them. Null when the level has no marker. */
export function buildPins(lv?: Loose) {
  const at: Loose = [];
  for (const o of lv.L.objects) { const p = Object.hasOwn(PINNED, o.typeId) && PINNED[o.typeId]; if (p) { const [ew, eh] = effSize(o); at.push({ id: o.id, typeId: o.typeId, x: o.x + ew / 2, z: o.y + eh / 2, col: new THREE.Color(p[0]), points: p[1] }); } }
  if (!at.length) return null;
  const mk = (geo?: Loose, m?: Loose) => { const im = new THREE.InstancedMesh(geo, m, at.length); im.count = 0; im.visible = false; im.frustumCulled = false; im.castShadow = im.receiveShadow = false; im.userData.pin = true; lv.group.add(im); return im; };
  const heads = mk(HEAD, headMat), stems = mk(STEM, stemMat);
  heads.setColorAt(0, at[0].col); // makes the colour buffer now, so the first frame that shows a pin does not change the shader
  return { at, heads, stems, shown: [] as Loose[] };
}
/** True when a wall, a window, a closed door, a hedge or a tall prop of the level stands between the point (x, z) at height y and the camera at (cx, cy, cz), all in the level's own cells. Allocates nothing. */
function hidden(nav?: Loose, x?: Loose, y?: Loose, z?: Loose, cx?: Loose, cy?: Loose, cz?: Loose) {
  const w = nav.w, h = nav.h, len = Math.hypot(cx - x, cz - z), rise = cy - y;
  if (len < 1e-6 || rise <= 0) return false; // straight overhead
  const dx = (cx - x) / len, dz = (cz - z) / len, slope = rise / len, reach = Math.min(len, (WALL_H - y) / slope); // further along than this the line of sight has passed over every wall top
  let ix = Math.floor(x), iz = Math.floor(z);
  const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, tdx = dx ? Math.abs(1 / dx) : 1e9, tdz = dz ? Math.abs(1 / dz) : 1e9;
  let tx = dx ? (dx > 0 ? ix + 1 - x : x - ix) * tdx : 1e9, tz = dz ? (dz > 0 ? iz + 1 - z : z - iz) * tdz : 1e9;
  for (let i = 0; i < 400; i++) {
    const vert = tx < tz, t = vert ? tx : tz;
    if (t >= reach || ix < 0 || iz < 0 || ix >= w || iz >= h) return false;
    const edge = vert ? nav.bw[iz * (w + 1) + (sx > 0 ? ix + 1 : ix)] : nav.bn[(sz > 0 ? iz + 1 : iz) * w + ix];
    if (edge === 1 || (edge === HEDGE_EDGE && y + t * slope < LOW_TOP[edge])) return true; // the line of sight passes over a hedge higher than its top, and through a fence or a railing anywhere
    if (vert) { ix += sx; tx += tdx; } else { iz += sz; tz += tdz; }
    if (ix < 0 || iz < 0 || ix >= w || iz >= h) return false;
    const top = nav.hides[iz * w + ix];
    if (top) { const px = ix + 0.5 - x, pz = iz + 0.5 - z, near = px * dx + pz * dz; if (Math.abs(px * dz - pz * dx) < 0.42 && y + near * slope < top) return true; } // the line passes through the middle part of the prop's square, below its top
  }
  return false;
}
/** Whether half of a marker's points or more are hidden. */
function lost(nav?: Loose, a?: Loose, cx?: Loose, cy?: Loose, cz?: Loose) {
  const len = Math.hypot(cx - a.x, cz - a.z) || 1, ux = (cx - a.x) / len, uz = (cz - a.z) / len; let n = 0;
  for (const p of a.points) if (hidden(nav, a.x + ux * p[0] - uz * p[1], p[2], a.z + uz * p[0] + ux * p[1], cx, cy, cz)) n++;
  return n * 2 >= a.points.length;
}
const seen = { world: null as Loose, mode: "", x: 0, y: 0, z: 0, level: -1, row: false, off: true };
const _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Quaternion();
/** Each frame, after the camera is placed: shows a pin for every marker that is out of the camera's sight. Stacked, only the chosen level has pins, because a pin of a level below would stick out through the floor
    above it; side by side, every level has them. off is true while the view is not a still overview (the lift, the fly-through). */
export function pinFrame(off?: Loose) {
  const cp = camera.position, st = S.state, row = st.explode > 1; off = !!off || st.mode === "walk";
  if (seen.world === S.world && seen.mode === st.mode && seen.off === off && seen.level === st.level && seen.row === row && (off || (seen.x === cp.x && seen.y === cp.y && seen.z === cp.z))) return;
  seen.world = S.world; seen.mode = st.mode; seen.off = off; seen.level = st.level; seen.row = row; seen.x = cp.x; seen.y = cp.y; seen.z = cp.z;
  for (let l = 0; l < S.world.levels.length; l++) {
    const lv = S.world.levels[l], P = lv.pins; if (lv.starts) lv.starts.visible = st.mode !== "walk"; if (!P) continue; // the player photo's levels have none
    const gp = lv.group.position, cx = cp.x - gp.x, cy = cp.y - gp.y, cz = cp.z - gp.z; let n = 0;
    P.shown.length = 0;
    if (!off && (row || l === st.level)) for (const a of P.at) {
      if (!lost(lv.nav, a, cx, cy, cz)) continue;
      const s = Math.min(LARGE, Math.max(SMALL, SIZE * Math.hypot(cx - a.x, cy - TIP, cz - a.z))), r = 0.045 * s;
      P.heads.setMatrixAt(n, _m.compose(_p.set(a.x, TIP, a.z), _q, _s.set(s, s, s))); P.heads.setColorAt(n, a.col);
      P.stems.setMatrixAt(n, _m.compose(_p.set(a.x, FOOT, a.z), _q, _s.set(r, TIP + 0.2 * s - FOOT, r)));
      n++; P.shown.push(a.id);
    }
    P.heads.count = P.stems.count = n; P.heads.visible = P.stems.visible = n > 0;
    if (n) P.heads.instanceMatrix.needsUpdate = P.stems.instanceMatrix.needsUpdate = P.heads.instanceColor.needsUpdate = true;
  }
}
