// Shared geometry: the GEO table and the shape helpers.
// Part of the Bird's-eye page (src/birdseye/). Lifted from the one-script page prototypes/spike3d/index.html in R1.8 BE1; its code is the same apart from the import and export lines, the shared context S and the lines that S replaces.
import * as THREE from "three";
import { GATE_AT, gateLeaf } from "../core/fences.js";
import { C, TAU, WALL_H } from "./data.js";

export const GEO: Dict = { box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(1, 1, 1, 14), cone: new THREE.ConeGeometry(1, 1, 10), ball: new THREE.SphereGeometry(1, 14, 10), rock: new THREE.IcosahedronGeometry(1, 0), ring: new THREE.TorusGeometry(1, 0.12, 8, 24), gem: new THREE.OctahedronGeometry(1, 0) };
GEO.hoop = new THREE.TorusGeometry(1, 0.06, 6, 24).rotateX(Math.PI / 2); // thin flat band for barrel hoops and rims
GEO.lowcyl = new THREE.CylinderGeometry(1, 1, 1, 8); GEO.lowball = new THREE.SphereGeometry(1, 8, 6); GEO.lowhoop = new THREE.TorusGeometry(1, 0.06, 4, 14).rotateX(Math.PI / 2); // a third of the triangles, for small parts of the furniture models (many of them can share a map)
GEO.halfX = new THREE.CylinderGeometry(1, 1, 1, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2); // half cylinder lying along x, dome up: chest lids
GEO.lowhalfX = new THREE.CylinderGeometry(1, 1, 1, 8, 1, false, 0, Math.PI).rotateZ(Math.PI / 2); // GEO.halfX with half the sides, for a part that many pieces repeat (gravestone tops)
GEO.band = new THREE.TorusGeometry(1, 0.3, 5, 12).rotateX(Math.PI / 2); // flat chunky ring: shackle cuffs
GEO.arrow = (() => { const sh = new THREE.Shape(); [[-0.5, -0.5], [0.25, -0.5], [0.5, 0], [0.25, 0.5], [-0.5, 0.5]].forEach((p, i) => (i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]))); return new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5); })(); // signpost board: a pentagon one unit long and tall, one thick, pointing +x, face toward +z
GEO.prism = (() => { const sh = new THREE.Shape(); [[-0.5, 0], [0.5, 0], [0, 1]].forEach((p, i) => (i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]))); return new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5); })(); // triangle one wide and one tall, one thick, base on y = 0: tent ends
/* Coffin: the icon's six-sided outline (narrow head, wide shoulders a little way down, tapering to the feet) as a prism one unit tall, one wide and one long, head toward -z. Body and lid share it. */
GEO.coffin = (() => { const sh = new THREE.Shape(); [[-0.18, 0.5], [0.18, 0.5], [0.34, 0.22], [0.18, -0.5], [-0.18, -0.5], [-0.34, 0.22]].forEach((p, i) => (i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]))); return new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false }).rotateX(-Math.PI / 2); })();
/* Nature models, batch M3: forest, swamp, jungle and cave maps place these by the hundred, so their geometries are the cheapest that still read. */
/** A closed cone of radius 1 and height 1 (base at y = -0.5, tip at +0.5) with n sides and as few triangles as it can have: n for the sides and n - 2 for the base.
 *  three.js's own ConeGeometry keeps a degenerate triangle per side, so it costs 3n. */
function pointed(n?: Loose) {
  const pos: Loose = [], nor: Loose = [], ring = (i?: Loose) => [Math.cos(i / n * TAU), -0.5, Math.sin(i / n * TAU)];
  const tri = (a?: Loose, b?: Loose, c?: Loose, na?: Loose, nb?: Loose, nc?: Loose, want?: Loose) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if (f[0] * want[0] + f[1] * want[1] + f[2] * want[2] < 0) { [b, c, nb, nc] = [c, b, nc, nb]; } pos.push(...a, ...b, ...c); nor.push(...na, ...nb, ...nc); };
  const side = (i?: Loose) => { const m = (i + 0.5) / n * TAU, nm = [Math.cos(m) / Math.SQRT2, Math.SQRT1_2, Math.sin(m) / Math.SQRT2]; return nm; };
  for (let i = 0; i < n; i++) { const a = ring(i), b = ring(i + 1), nm = side(i), na = [Math.cos(i / n * TAU) / Math.SQRT2, Math.SQRT1_2, Math.sin(i / n * TAU) / Math.SQRT2], nb = [Math.cos((i + 1) / n * TAU) / Math.SQRT2, Math.SQRT1_2, Math.sin((i + 1) / n * TAU) / Math.SQRT2]; tri([0, 0.5, 0], a, b, nm, na, nb, nm); }
  for (let i = 1; i < n - 1; i++) tri(ring(0), ring(i), ring(i + 1), [0, -1, 0], [0, -1, 0], [0, -1, 0], [0, -1, 0]);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); return g;
}
GEO.lowcone = pointed(7); // 12 triangles: pine tiers, trunks, stalagmites (kit spike)
GEO.pyr = pointed(4); // 6 triangles: a four-sided spike for thin parts (kit spike with { thin: true })
GEO.disc = new THREE.CircleGeometry(1, 8); // 8 triangles, one-sided, faces +z: the cut end of a log, the top of a stump
GEO.dome = new THREE.SphereGeometry(1, 7, 2, 0, Math.PI * 2, 0, Math.PI / 2); // 21 triangles: a faceted half ball for mushroom caps and the top of a cactus
GEO.leaf = (() => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0.4, 0, -0.5, 0.4, 0, 0.5, 1, 0, 0], 3)); g.setIndex([0, 2, 1, 1, 2, 3]); g.computeVertexNormals(); return g; })(); // two triangles: a flat kite one long (+x) and one wide, widest at 0.4, for palm fronds; use it with { ds: true }
/* Lights, shore pieces and hazards, batch M4. Hazards are flat and many (thin ice, webs, brambles), so these geometries are the cheapest that still read. */
/** A flat outline (points [x, z] in cell units) extruded one unit up, so a part scales it to its height. A second outline cuts a hole through it. */
function prism(pts?: Loose, hole?: Loose) {
  const sh = new THREE.Shape(pts.map((p?: Loose) => new THREE.Vector2(p[0], -p[1])));
  if (hole) sh.holes.push(new THREE.Path(hole.map((p?: Loose) => new THREE.Vector2(p[0], -p[1]))));
  return new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false }).rotateX(-Math.PI / 2);
}
/** Flat ribbons of width wd along polylines of [x, z] points, lying at y = 0 and facing up: web strands, net cords, cracks, runes. Use with { ds: true, flat: true }. */
function strips(lines?: Loose, wd?: Loose) {
  const pos = [], nor = [];
  for (const l of lines) for (let i = 0; i + 1 < l.length; i++) {
    const dx = l[i + 1][0] - l[i][0], dz = l[i + 1][1] - l[i][1], n = Math.hypot(dx, dz) || 1, ox = -dz / n * wd / 2, oz = dx / n * wd / 2;
    const a = [l[i][0] + ox, 0, l[i][1] + oz], b = [l[i][0] - ox, 0, l[i][1] - oz], c = [l[i + 1][0] - ox, 0, l[i + 1][1] - oz], d = [l[i + 1][0] + ox, 0, l[i + 1][1] + oz];
    for (const p of [a, d, c, a, c, b]) { pos.push(p[0], 0, p[2]); nor.push(0, 1, 0); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); return g;
}
/** n copies of a geometry around a circle of radius 1 (scaled by the part's own scale), each squashed to width sx and height sy with its middle at yc: one part for a ring of teeth, stones or flames. */
function ringOf(geo?: Loose, n?: Loose, sx?: Loose, sy?: Loose, yc?: Loose) {
  const src = (geo.index ? geo.toNonIndexed() : geo).attributes.position, pos = []; // indexed shapes (box, cyl, ball, cone) are expanded first, or the triangles come out wrong
  for (let i = 0; i < n; i++) { const a = i / n * TAU + 0.2, cx = Math.cos(a), cz = Math.sin(a); for (let v = 0; v < src.count; v++) pos.push(cx + src.getX(v) * sx, yc + src.getY(v) * sy, cz + src.getZ(v) * sx); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
/** Three-sided canes (radius r) along 3D polylines, with a thorn at the middle of every segment: the bramble tangle in one part. Use with { ds: true }. */
function canes(paths?: Loose, r?: Loose) {
  const pos = [], sub = (a?: Loose, b?: Loose) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a?: Loose, b?: Loose) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a?: Loose) => { const n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
  let s = 0;
  for (const p of paths) for (let i = 0; i + 1 < p.length; i++, s++) {
    const a = p[i], b = p[i + 1], d = unit(sub(b, a)), u = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = unit(cross(d, u));
    const ring = (c?: Loose) => [0, 1, 2].map((q) => { const t = q / 3 * TAU; return [c[0] + (u[0] * Math.cos(t) + v[0] * Math.sin(t)) * r, c[1] + (u[1] * Math.cos(t) + v[1] * Math.sin(t)) * r, c[2] + (u[2] * Math.cos(t) + v[2] * Math.sin(t)) * r]; });
    const ra = ring(a), rb = ring(b);
    for (let q = 0; q < 3; q++) { const q2 = (q + 1) % 3; pos.push(...ra[q], ...rb[q], ...rb[q2], ...ra[q], ...rb[q2], ...ra[q2]); }
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], dir = s % 2 ? u : [-u[0], -u[1], -u[2]], tip = [m[0] + dir[0] * 0.07, m[1] + dir[1] * 0.07 + 0.03, m[2] + dir[2] * 0.07];
    const base = [[m[0] - d[0] * 0.025, m[1] - d[1] * 0.025, m[2] - d[2] * 0.025], [m[0] + d[0] * 0.025 + v[0] * 0.02, m[1] + d[1] * 0.025 + v[1] * 0.02, m[2] + d[2] * 0.025 + v[2] * 0.02], [m[0] + d[0] * 0.025 - v[0] * 0.02, m[1] + d[1] * 0.025 - v[1] * 0.02, m[2] + d[2] * 0.025 - v[2] * 0.02]];
    for (let q = 0; q < 3; q++) pos.push(...base[q], ...base[(q + 1) % 3], ...tip);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
/* Rowboat (one cell wide, three long, the icon's outline): the hull is a ring of planks around a hole, the floor fills the hole. */
const ROW_OUT = [[0.5, 0.05], [0.84, 0.66], [0.82, 2.58], [0.5, 2.95], [0.18, 2.58], [0.16, 0.66]], ROW_IN = [[0.5, 0.3], [0.72, 0.8], [0.7, 2.5], [0.5, 2.7], [0.3, 2.5], [0.28, 0.8]];
GEO.rowhull = prism(ROW_OUT, ROW_IN); GEO.rowfloor = prism(ROW_IN);
/* Chasm (one cell wide, two long, the icon's ragged outline): a stone lip around a dark pit. The lip is kept inside the two cells, so two chasms end to end meet without a lip across the join. */
const CHASM = [[0.42, 0.02], [0.72, 0.28], [0.6, 0.64], [0.84, 1.04], [0.62, 1.48], [0.66, 1.98], [0.36, 1.72], [0.22, 1.2], [0.4, 0.84], [0.2, 0.4]];
const fromMid = (pts?: Loose, sx?: Loose, sz?: Loose) => { const cx = pts.reduce((a?: Loose, p?: Loose) => a + p[0], 0) / pts.length, cz = pts.reduce((a?: Loose, p?: Loose) => a + p[1], 0) / pts.length; return pts.map((p?: Loose) => [cx + (p[0] - cx) * sx, cz + (p[1] - cz) * sz]); };
const grow = (pts?: Loose, d?: Loose) => { // the outline pushed outward by d along its corner normals, kept inside the two cells (z from 0 to 2)
  let area = 0; pts.forEach((p?: Loose, i?: Loose) => { const q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; });
  const sgn = area > 0 ? 1 : -1, nrm = (u?: Loose, v?: Loose) => { const dx = v[0] - u[0], dz = v[1] - u[1], l = Math.hypot(dx, dz) || 1; return [dz / l * sgn, -dx / l * sgn]; };
  return pts.map((p?: Loose, i?: Loose) => { const n1 = nrm(pts[(i + pts.length - 1) % pts.length], p), n2 = nrm(p, pts[(i + 1) % pts.length]); let mx = n1[0] + n2[0], mz = n1[1] + n2[1]; const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml; const k = d / Math.max(0.7, n1[0] * mx + n1[1] * mz); return [p[0] + mx * k, Math.min(2, Math.max(0, p[1] + mz * k))]; });
};
GEO.chasmLip = prism(grow(CHASM, 0.14), CHASM); GEO.chasmPit = prism(CHASM); GEO.chasmDeep = prism(fromMid(CHASM, 0.62, 0.9));
GEO.link = new THREE.TorusGeometry(1, 0.15, 4, 10); // a vertical ring in the xy plane, 80 triangles: the anchor's ring
GEO.arc = new THREE.TorusGeometry(1, 0.12, 4, 8, Math.PI).rotateZ(Math.PI); // the lower half of a ring in the xy plane, 64 triangles: the anchor's arms
GEO.teeth = ringOf(GEO.pyr, 10, 0.3, 0.12, 0.06); // ten small spikes round a circle: the bear trap's jaws
GEO.stones = ringOf(GEO.rock, 8, 0.2, 0.14, 0.07); // eight stones round a circle: the bonfire's ring
GEO.wicks = ringOf(GEO.pyr, 6, 0.1, 0.13, 0.065); // six flame tips round a circle: the chandelier's candles
GEO.hangRing = new THREE.RingGeometry(0.42, 0.58, 24).rotateX(-Math.PI / 2); // a flat ring facing up, 48 triangles: the shadow ring under a chandelier
// The chandelier's hoop casts no shadow (see PROPS.chandelier), so a translucent ring on the floor under it shows from the overview that it hangs. Black at 0.3, like the soft contact shadows,
// so it darkens any floor; it casts nothing and is never batched (it is transparent). layout() shows it only in the overview: walking, the chandelier's own light sits at the hoop and lights the floor under it.
/* Polygon offsets are counted in depth-buffer steps, and the size of a step in world units grows with the square of the distance and shrinks with the near plane. The overview pushes the near plane out (see
   fitNear), which makes a step far smaller, so the offsets below are multiplied by the same factor to pull the same distance in world units as before. */
let depthScale = 1;
const OFFSET_MATS: Loose = [];
export function offsetMat(m?: Loose) { OFFSET_MATS.push([m, m.polygonOffsetUnits]); m.polygonOffsetUnits *= depthScale; return m; }
export function setDepthScale(k?: Loose) { depthScale = k; for (const [m, u] of OFFSET_MATS) m.polygonOffsetUnits = u * k; }
export const HANG_CUE = offsetMat(new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
GEO.web = strips((() => { const L = [], P = (a?: Loose, r?: Loose) => [0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r]; for (let i = 0; i < 8; i++) L.push([P(i * TAU / 8 + 0.2, 0.02), P(i * TAU / 8 + 0.2, 0.46)]); for (const r of [0.16, 0.3, 0.42]) { const ring = []; for (let i = 0; i <= 8; i++) ring.push(P(i * TAU / 8 + 0.2, r)); L.push(ring); } return L; })(), 0.035); // eight spokes and three rings: 64 triangles
GEO.net = strips((() => { const L = [], a = 0.12, b = 1.88; for (let c = -1.76; c <= 1.77; c += 0.3) { let x0 = Math.max(a, a + c), x1 = Math.min(b, b + c); if (x1 > x0) L.push([[x0, x0 - c], [x1, x1 - c]]); const e = c + 2; x0 = Math.max(a, e - b); x1 = Math.min(b, e - a); if (x1 > x0) L.push([[x0, e - x0], [x1, e - x1]]); } return L; })(), 0.035); // diagonal cords both ways across the 2 by 2 net
GEO.netEdge = strips([[[0.12, 0.12], [1.88, 0.12], [1.88, 1.88], [0.12, 1.88], [0.12, 0.12]]], 0.06); // the rope round its edge
GEO.swirl = strips([(() => { const L = []; for (let a = 0; a < 15; a += 0.5) L.push([0.5 + Math.cos(a) * (0.02 + a * 0.024), 0.5 + Math.sin(a) * (0.02 + a * 0.024)]); return L; })()], 0.03); // the icon's spiral, 29 segments
GEO.cracks = strips([[[0.5, 0.5], [0.2, 0.3], [0.12, 0.14]], [[0.5, 0.5], [0.78, 0.36], [0.9, 0.4]], [[0.5, 0.5], [0.56, 0.8], [0.44, 0.92]], [[0.2, 0.3], [0.14, 0.5]]], 0.03);
GEO.rune = strips([[[0.5, 0.2], [0.76, 0.65], [0.24, 0.65], [0.5, 0.2]], [[0.5, 0.3], [0.5, 0.7]], [[0.38, 0.44], [0.62, 0.44]]], 0.035);
GEO.dashes = strips((() => { const L = []; for (let i = 0; i < 12; i++) { const a = i * TAU / 12, seg = []; for (let j = 0; j <= 2; j++) { const t = a + j * 0.2; seg.push([0.5 + Math.cos(t) * 0.4, 0.5 + Math.sin(t) * 0.4]); } L.push(seg); } return L; })(), 0.04); // a dashed ring
GEO.canes = canes([[[0.12, 0.02, 0.3], [0.28, 0.26, 0.26], [0.5, 0.3, 0.42], [0.62, 0.05, 0.5]], [[0.14, 0.02, 0.7], [0.3, 0.2, 0.56], [0.55, 0.32, 0.62], [0.86, 0.03, 0.64]], [[0.3, 0.02, 0.12], [0.44, 0.28, 0.36], [0.34, 0.24, 0.62], [0.5, 0.03, 0.88]], [[0.72, 0.02, 0.14], [0.62, 0.26, 0.38], [0.72, 0.3, 0.6], [0.64, 0.03, 0.86]], [[0.88, 0.03, 0.34], [0.7, 0.22, 0.46], [0.46, 0.34, 0.5], [0.36, 0.04, 0.46]]], 0.018);
/* Rugs, decals and markers, batch M5. Flat decals take their heights from LAYER; most of these repeat across a map (bones, flowers, webs, lily pads, footprints), so each is a few dozen triangles. */
/** Several copies of geometries merged into one: each entry is [geometry, x, y, z, sx, sy, sz, turn about y]. The result is not indexed, so its faces are flat shaded. */
function compose(list?: Loose) {
  const pos = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), p = new THREE.Vector3(), s = new THREE.Vector3();
  for (const [geo, x, y, z, sx, sy, sz, ry] of list) {
    const src = (geo.index ? geo.toNonIndexed() : geo).attributes.position; m.compose(p.set(x, y, z), q.setFromEuler(e.set(0, ry || 0, 0)), s.set(sx, sy, sz));
    for (let i = 0; i < src.count; i++) { v.fromBufferAttribute(src, i).applyMatrix4(m); pos.push(v.x, v.y, v.z); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
/** A flat filled outline (points [x, z] in cell units, optionally with holes) at y = 0 facing up: one panel of a rug. A part sets its height with its y (see LAYER). */
function flatShape(pts?: Loose, ...holes: Loose[]) {
  const sh = new THREE.Shape(pts.map((p?: Loose) => new THREE.Vector2(p[0], -p[1])));
  for (const hole of holes) sh.holes.push(new THREE.Path(hole.map((p?: Loose) => new THREE.Vector2(p[0], -p[1]))));
  return new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2);
}
const rectPts = (x0?: Loose, z0?: Loose, x1?: Loose, z1?: Loose) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const circPts = (cx?: Loose, cz?: Loose, r?: Loose, n?: Loose) => Array.from({ length: n }, (_, i) => [cx + Math.cos(i / n * TAU) * r, cz + Math.sin(i / n * TAU) * r]);
/** Lumpy flat discs [x, z, r] lying at y = 0 and facing up: a stain in one part. */
function blobs(list?: Loose, n?: Loose) {
  const pos: Loose = [], nor: Loose = [];
  list.forEach(([cx, cz, r]: Loose, k?: Loose) => {
    const P = (i?: Loose) => { const a = i / n * TAU, rr = r * (1 + 0.16 * Math.sin(a * 3 + k * 2.1) + 0.08 * Math.sin(a * 5 + k)); return [cx + Math.cos(a) * rr, cz + Math.sin(a) * rr]; };
    for (let i = 0; i < n; i++) { const a = P(i), b = P(i + 1); pos.push(cx, 0, cz, b[0], 0, b[1], a[0], 0, a[1]); nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0); }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); return g;
}
const rugs = new Map();
/** The four panels of a rug, as [geometry, colour]: border, gold line, field with a diamond cut out, gold diamond (the icon's). Their outlines never overlap, so all four lie at one height. */
export function rugPanels(w?: Loose, h?: Loose, round?: Loose) {
  const key = w + "x" + h + (round ? "r" : ""); let r = rugs.get(key); if (r) return r;
  if (round) { const m = Math.min(w, h), cx = w / 2, cz = h / 2, c = (rad?: Loose) => circPts(cx, cz, rad, 20); r = [[flatShape(c(m / 2 - 0.12), c(m / 2 - 0.24)), 0x3f5f92], [flatShape(c(m / 2 - 0.24), c(m / 2 - 0.31)), C.gold], [flatShape(c(m / 2 - 0.31), c(0.2)), 0x4f6fa0], [flatShape(c(0.2)), C.red]]; }
  else { const dia = [[w / 2, h / 2 - h * 0.16], [w / 2 + w * 0.16, h / 2], [w / 2, h / 2 + h * 0.16], [w / 2 - w * 0.16, h / 2]], q = (d?: Loose) => rectPts(d, d, w - d, h - d); r = [[flatShape(q(0.12), q(0.22)), 0x7f2f37], [flatShape(q(0.22), q(0.27)), C.gold], [flatShape(q(0.27), dia), C.red], [flatShape(dia), C.gold]]; }
  rugs.set(key, r); return r;
}
{ // the ritual circle (2 by 2): a heavy outer ring, a lighter inner ring, the five-pointed star between its points, and a dot in the middle
  const ring = (r?: Loose, n?: Loose) => { const l = []; for (let i = 0; i <= n; i++) l.push([1 + Math.cos(i / n * TAU) * r, 1 + Math.sin(i / n * TAU) * r]); return l; };
  const st2 = []; for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i * 2 % 5) / 5 * TAU, b = -Math.PI / 2 + ((i + 1) * 2 % 5) / 5 * TAU; st2.push([[1 + Math.cos(a) * 0.78, 1 + Math.sin(a) * 0.78], [1 + Math.cos(b) * 0.78, 1 + Math.sin(b) * 0.78]]); }
  GEO.ritualOuter = strips([ring(0.9, 28)], 0.09); GEO.ritualInner = strips([ring(0.78, 28), ...st2], 0.05);
  GEO.ritualDot = new THREE.CircleGeometry(0.07, 8).rotateX(-Math.PI / 2).translate(1, 0, 1);
}
GEO.blood = blobs([[0.5, 0.52, 0.23], [0.31, 0.4, 0.12], [0.68, 0.64, 0.11], [0.71, 0.33, 0.06], [0.27, 0.71, 0.05]], 8); // the icon's five splashes: 40 triangles
GEO.scorch = blobs([[0.5, 0.5, 0.34], [0.27, 0.42, 0.15], [0.2, 0.62, 0.1], [0.72, 0.6, 0.13], [0.62, 0.25, 0.08]], 8); // #96 scorch mark: a sooty centre and trailing smudges over a 1 by 1 square, stretched to the footprint
// #46 star map: the constellations of the icon. The list is a copy of STAR_LINES in src/editor/render2d.ts, because this page imports nothing from the editor; tests/pack-wizards-tower.test.ts holds the two equal.
const STAR_LINES = [[0.75, 1.5, 1.15, 0.95, 1.75, 1.1, 2.2, 0.7], [2.75, 0.85, 3.2, 1.35, 3.0, 1.95], [0.65, 2.2, 1.2, 2.7, 0.95, 3.2, 1.7, 3.3], [2.4, 3.35, 2.75, 2.8, 3.35, 2.6]];
{ // #46 star map
  const oct = (r: number) => Array.from({ length: 8 }, (_, i) => { const a = Math.PI / 8 + i * Math.PI / 4; return [2 + Math.cos(a) * r, 2 + Math.sin(a) * r]; }), gold: Loose = [], pale: Loose = [];
  for (const l of STAR_LINES) for (let i = 0; i < l.length; i += 2) {
    const r = i % 4 ? 0.06 : 0.09, x = l[i], z = l[i + 1]; pale.push([[x, z - r], [x + r, z], [x, z + r], [x - r, z]]);
    if (i + 2 < l.length) { const dx = l[i + 2] - x, dz = l[i + 3] - z, n = Math.hypot(dx, dz), ux = dx / n, uz = dz / n, p = 0.13, q = n - 0.13, o = 0.014; gold.push([[x + ux * p - uz * o, z + uz * p + ux * o], [x + ux * q - uz * o, z + uz * q + ux * o], [x + ux * q + uz * o, z + uz * q - ux * o], [x + ux * p + uz * o, z + uz * p - ux * o]]); }
  }
  const field = new THREE.Shape(oct(1.9).map((p: Loose) => new THREE.Vector2(p[0], -p[1]))); for (const h of [...gold, ...pale]) field.holes.push(new THREE.Path(h.map((p: Loose) => new THREE.Vector2(p[0], -p[1]))));
  GEO.starField = new THREE.ShapeGeometry(field).rotateX(-Math.PI / 2);
  GEO.starGold = compose([[flatShape(oct(1.98), oct(1.9)), 0, 0, 0, 1, 1, 1], ...[...gold, ...pale].map((p: Loose) => [flatShape(p), 0, 0, 0, 1, 1, 1])]);
}
// #46 the silt fan: two low mounds, a wide dry one and a wet one in front of the pipe's mouth. Seen from above each is a rounded triangle that points at the mouth, as the icon's fan does. The light shows their slopes, and the rims dip under the water, so no part is a flat plate
const siltHeap = (cx: number, cz: number, r: number, top: number) => {
  const n = 28, pos = [cx, top, cz], idx: number[] = [];
  for (let j = 1; j <= 5; j++) for (let i = 0; i < n; i++) {
    const a = i / n * TAU, t = a - 3.58, q = j / 5, out = r * q * (0.85 + 0.12 * Math.cos(t) + 0.07 * Math.cos(3 * t) + 0.02 * Math.cos(7 * t)), m = (j - 1) * n + 1, k = m + i, l = m + (i + 1) % n;
    pos.push(cx + out * Math.cos(a), -0.06 + (top + 0.06) * (1 - q * q) * (1 + 0.12 * q * Math.cos(5 * t)), cz + out * Math.sin(a));
    if (j < 2) idx.push(0, l, k); else idx.push(k - n, l, k, k - n, l - n, l);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
};
GEO.siltWide = siltHeap(1, 0.92, 1, 0.25); GEO.siltWet = siltHeap(0.5, 0.66, 0.46, 0.29);
GEO.cobweb = strips((() => { const L = [], P = (a?: Loose, r?: Loose) => [0.08 + Math.cos(a) * r, 0.08 + Math.sin(a) * r]; for (let i = 0; i <= 4; i++) L.push([P(i * Math.PI / 8, 0), P(i * Math.PI / 8, 0.84)]); for (const r of [0.28, 0.52, 0.76]) { const a = []; for (let i = 0; i <= 4; i++) a.push(P(i * Math.PI / 8, r)); L.push(a); } return L; })(), 0.03); // a web in the corner: five threads and three arcs, 34 triangles
/* Small things for the ground (#40), at the places in their map icons: stones in two tones, and leaves in two colours, each folded along its middle. */
const stonesOf = (l: Loose) => compose(l.map(([x, z, r]: Loose, i: Loose) => [GEO.rock, x, r * 0.5, z, r, r * 0.8, r * 0.85, i * 1.3 + 0.4]));
GEO.rubble = stonesOf([[0.27, 0.54, 0.17], [0.62, 0.48, 0.09], [0.32, 0.87, 0.08], [0.21, 0.27, 0.04], [0.87, 0.61, 0.035]]); GEO.rubbleLight = stonesOf([[0.66, 0.74, 0.14], [0.48, 0.25, 0.11], [0.47, 0.67, 0.035], [0.76, 0.33, 0.03]]);
const FOLD = new THREE.BufferGeometry(); FOLD.setAttribute("position", new THREE.Float32BufferAttribute([1, -1].flatMap((s) => [[-1.3, 0, 0], [-0.55, 1, 0.42 * s], [1, 0, 0], [-0.55, 1, 0.42 * s], [0.2, 1, 0.45 * s], [1, 0, 0]].flat()), 3)); // four triangles: a stalk, two sides that curl up and a tip
const leavesOf = (l: Loose) => compose(l.map(([x, z, a, s]: Loose) => [FOLD, x, 0, z, s, 0.03, s, -a]));
GEO.leavesRed = leavesOf([[0.27, 0.3, 0.5, 0.15], [0.52, 0.5, -0.4, 0.16], [0.79, 0.57, 1.1, 0.13], [0.47, 0.83, -0.2, 0.13]]); GEO.leavesGold = leavesOf([[0.64, 0.2, 2.5, 0.12], [0.2, 0.67, 1.9, 0.13]]);
GEO.pad = flatShape([[0, 0], ...Array.from({ length: 10 }, (_, i) => { const a = 0.25 + i / 9 * (TAU - 0.5); return [Math.cos(a), Math.sin(a)]; })]); // a lily pad of radius 1 with a notch
GEO.pads = compose([[GEO.pad, 0.34, 0, 0.36, 0.2, 1, 0.2, 0.4], [GEO.pad, 0.66, 0, 0.58, 0.17, 1, 0.17, 2.2], [GEO.pad, 0.36, 0, 0.72, 0.12, 1, 0.12, 4.1]]); // the icon's three pads
const printCache = new Map();
export function printsFor(n?: Loose) { let g = printCache.get(n); if (!g) { const d = new THREE.CircleGeometry(1, 8).rotateX(-Math.PI / 2); g = compose(Array.from({ length: n }, (_, i) => [d, i % 2 ? 0.62 : 0.38, 0, 0.25 + i * 0.5, 0.085, 1, 0.14, 0])); printCache.set(n, g); } return g; }
GEO.prints = printsFor(4); // four prints, alternating left and right, 0.5 apart: two placed end to end carry on at the same pace
{ // flowers: five stems with leaves, and the blooms by colour so each colour is one part
  const F = [[0.26, 0.3, 0.19, 0xe86a8a], [0.66, 0.24, 0.16, 0xf2c94c], [0.46, 0.52, 0.22, 0xb98cf0], [0.24, 0.72, 0.17, 0xf6f2e8], [0.72, 0.68, 0.15, 0xe86a8a]], stem: Loose = [], bloom = new Map();
  F.forEach(([x, z, hh, col], i) => { stem.push([GEO.pyr, x, hh / 2, z, 0.014, hh, 0.014, 0], [GEO.leaf, x, 0.04, z, 0.1, 1, 0.1, i * 1.7]); if (!bloom.has(col)) bloom.set(col, []); bloom.get(col).push([GEO.gem, x, hh, z, 0.075, 0.045, 0.075, i]); });
  GEO.stems = compose(stem); GEO.blooms = [...bloom].map(([col, l]) => [compose(l), col]);
}
const bones = new Map();
/** One bone: a six-sided shaft along x with a knob at each end, len long. */
export function boneGeo(len?: Loose) { let g = bones.get(len); if (!g) { g = compose([[new THREE.CylinderGeometry(0.034, 0.034, len, 6, 1, true).rotateZ(Math.PI / 2), 0, 0, 0, 1, 1, 1, 0], [GEO.gem, -len / 2, 0, 0, 0.06, 0.055, 0.06, 0], [GEO.gem, len / 2, 0, 0, 0.06, 0.055, 0.06, 0]]); bones.set(len, g); } return g; }
GEO.eyes = compose([[GEO.gem, -0.04, 0, 0, 0.026, 0.016, 0.03, 0], [GEO.gem, 0.04, 0, 0, 0.026, 0.016, 0.03, 0]]); // a skull's two dark sockets
GEO.coil = new THREE.TorusGeometry(1, 0.22, 3, 8).rotateX(Math.PI / 2); // a flat ring of rope with a three-sided cross-section, 48 triangles
GEO.ropeCoil = compose([[GEO.coil, 0.5, 0.057, 0.5, 0.26, 0.26, 0.26, 0], [GEO.coil, 0.5, 0.031, 0.5, 0.14, 0.14, 0.14, 0]]); // the icon's two turns, one inside the other
GEO.wedge = prism([[0.06, 0], [0.46, -0.19], [0.46, 0.19]]); // one tread of the spiral stairs: a wedge from the post out to the cell edge, one unit tall
GEO.spiralA = compose([0, 2, 4, 6].map((i) => [GEO.wedge, 0.5, 0, 0.5, 1, (i + 1) * 0.16, 1, -i * TAU / 8])); GEO.spiralB = compose([1, 3, 5, 7].map((i) => [GEO.wedge, 0.5, 0, 0.5, 1, (i + 1) * 0.16, 1, -i * TAU / 8])); // eight treads in two tones, each stacked from the floor
GEO.pennant = (() => { const sh = new THREE.Shape(); [[-0.25, 0], [0.25, 0], [0.25, -0.72], [0, -0.56], [-0.25, -0.72]].forEach((p, i) => (i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]))); return new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5); })(); // the banner's cloth, hung from its top edge, with the icon's notch: one wide, 0.72 long, one thick
GEO.markNpc = flatShape(circPts(0.5, 0.5, 0.42, 20), circPts(0.5, 0.5, 0.32, 20)); GEO.markBoss = flatShape(circPts(0.5, 0.5, 0.45, 20), circPts(0.5, 0.5, 0.35, 20)); GEO.markGoal = flatShape(circPts(0.5, 0.5, 0.2, 14), circPts(0.5, 0.5, 0.16, 14)); // the three markers' rings: 0.1, 0.1 and 0.04 wide
{ // the player start's flat sign (#179), as on the map: a cream arrow in a green disc inside a dark rim, pointing to the top of the square. The outlines never overlap, so all three lie at one height
  const arrow = [[0.5, 0.2], [0.72, 0.7], [0.5, 0.58], [0.28, 0.7]];
  GEO.startRim = flatShape(circPts(0.5, 0.5, 0.46, 24), circPts(0.5, 0.5, 0.4, 24)); GEO.startDisc = flatShape(circPts(0.5, 0.5, 0.4, 24), arrow); GEO.startArrow = flatShape(arrow);
}
GEO.star = prism(Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.12 : 0.27; return [Math.cos(a) * r, Math.sin(a) * r]; })); // the objective's gold star, one tall
GEO.hanger = (() => { // what a chandelier hangs by (#179): four chains from the hoop (radius 0.5, at y = 0) up to a round plate at y = 0.35, the ceiling. From above they make a tent over the hoop, which no table or lava under it can cover
  const rods: Loose = [], up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 4; i++) {
    const a = i * TAU / 4, foot = new THREE.Vector3(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5), run = new THREE.Vector3(0, 0.33, 0).sub(foot), len = run.length();
    rods.push([new THREE.CylinderGeometry(0.022, 0.022, len, 4, 1, true).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, run.clone().normalize())), foot.x + run.x / 2, foot.y + run.y / 2, foot.z + run.z / 2, 1, 1, 1]);
  }
  return compose([...rods, [GEO.lowcyl, 0, 0.335, 0, 0.13, 0.03, 0.13]]);
})();
/* Door leaves you can tell apart (#179): 0.76 wide from the hinge at x = 0, as the solid leaf is, and each is one part, so a prison full of gates draws no more calls than one full of doors. */
GEO.gate = compose([...[0.03, 0.17, 0.31, 0.45, 0.59, 0.73].map((x, i) => [GEO.lowcyl, x, 0.75, 0, i % 5 ? 0.022 : 0.032, 1.5, i % 5 ? 0.022 : 0.032]), ...[0.12, 0.8, 1.4].map((y) => [GEO.box, 0.38, y, 0, 0.76, 0.06, 0.035])]); // a barred door: six upright bars, the outer two heavier, and three flat straps, 1.5 tall
// the leaf of a low gate in a fence (#55), from its hinge: the pieces that Walk draws too, in one mesh
const lowGate = (iron: boolean) => compose(gateLeaf(iron).map(([a, b, half, z0, z1]) => [GEO.box, (a + b) / 2 - GATE_AT, (z0 + z1) / 2 * WALL_H, 0, b - a, (z1 - z0) * WALL_H, half * 2]));
GEO.gateWood = lowGate(false); GEO.gateIron = lowGate(true);
GEO.drape = (() => { // a curtain: one cloth in five deep folds, 1.4 tall, hanging from a rod
  const g = new THREE.PlaneGeometry(0.76, 1.4, 20, 1).translate(0.38, 0.72, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.045 * Math.sin(p.getX(i) / 0.76 * 5 * TAU) * (p.getY(i) > 1 ? 0.6 : 1));
  g.computeVertexNormals(); return g;
})();
GEO.crown = ringOf(GEO.pyr, 5, 0.32, 1, 0.5); // five points round a circle of radius 1, one tall: the boss's crown
/** The closed outline of a line drawn wd wide, with mitred corners: its points moved to one side, then back along the other. */
function ribbon(line?: Loose, wd?: Loose) {
  const nrm = (a: Loose, b: Loose) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return [-dz / l, dx / l]; };
  const side = (s: number) => line.map((p: Loose, i: number) => {
    const a = i ? nrm(line[i - 1], p) : nrm(p, line[1]), b = i < line.length - 1 ? nrm(p, line[i + 1]) : a, l = Math.hypot(a[0] + b[0], a[1] + b[1]), mx = (a[0] + b[0]) / l, mz = (a[1] + b[1]) / l, k = s * wd / 2 / Math.max(0.5, a[0] * mx + a[1] * mz);
    return [p[0] + mx * k, p[1] + mz * k];
  });
  return side(1).concat(side(-1).reverse());
}
{ // #46 desert pack. The sand drift: the tongue of its icon and its three wavy ripples. Its two shapes never overlap, so they lie at one height:
  // the dark one is the rim left round the tongue drawn in toward the north-west, with the ripples, and the pale sand has holes where the ripples are
  const top: Loose = [], low: Loose = [], sandTop: Loose = [], sandLow: Loose = [], N = 28;
  for (let i = 0; i <= N; i++) {
    const t = i / N, x = 0.04 + 1.92 * t, mid = 0.51 + 0.05 * Math.sin(t * Math.PI * 1.5), half = Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.min(1, 0.04 + t * 0.96)))) * (0.43 - 0.27 * t);
    const north = half * (1 + 0.09 * Math.sin(t * 17)), south = half * (1 + 0.09 * Math.sin(t * 13 + 2)), sx = 1 + (x - 1) * 0.95 - 0.02; // the sand stays inside: a thin rim on the north, a wide dark side on the south
    top.push([x, mid - north]); low.unshift([x, mid + south]); sandTop.push([sx, mid - north * 0.84]); sandLow.unshift([sx, mid + south * 0.68]);
  }
  const tongue = top.concat(low), sand = sandTop.concat(sandLow);
  const ripples = [[0.34, 1.02, 0.37], [0.17, 1.62, 0.5], [0.3, 1.14, 0.66]].map(([x0, x1, z]) => ribbon(Array.from({ length: 25 }, (_, i) => { const x = x0 + (x1 - x0) * i / 24; return [x, z + 0.04 * Math.sin((x - x0) * 11)]; }), 0.045));
  GEO.driftSand = flatShape(sand, ...ripples);
  GEO.driftDark = compose([flatShape(tongue, sand), ...ripples.map((r) => flatShape(r))].map((g) => [g, 0, 0, 0, 1, 1, 1]));
  // The pot shards: the five pieces and the chip of the icon, and the black zigzags on three of them. The pieces have holes where the zigzags lie. One shape each, so two calls for the whole piece
  const pieces = [[[0.1, 0.46], [0.14, 0.24], [0.28, 0.1], [0.47, 0.07], [0.62, 0.14], [0.55, 0.25], [0.63, 0.33], [0.48, 0.4], [0.5, 0.53], [0.32, 0.47], [0.22, 0.56]], [[0.52, 0.62], [0.66, 0.42], [0.92, 0.46], [0.94, 0.68], [0.8, 0.84], [0.6, 0.8]], [[0.08, 0.7], [0.34, 0.62], [0.42, 0.82], [0.22, 0.94]], [[0.68, 0.1], [0.9, 0.18], [0.76, 0.34]], [[0.46, 0.86], [0.58, 0.88], [0.5, 0.96]]];
  const zigzags = [[[0.16, 0.36], [0.21, 0.23], [0.31, 0.15], [0.44, 0.12]], [[0.58, 0.65], [0.63, 0.57], [0.69, 0.68], [0.75, 0.57], [0.82, 0.69], [0.89, 0.6]], [[0.15, 0.75], [0.2, 0.71], [0.25, 0.82], [0.31, 0.72], [0.36, 0.8]]].map((z) => ribbon(z, 0.035));
  GEO.shardPaint = compose(zigzags.map((z) => [flatShape(z), 0, 0, 0, 1, 1, 1]));
  GEO.shards = compose(pieces.map((p, i) => [flatShape(p, ...zigzags.filter((_, j) => j === i)), 0, 0, 0, 1, 1, 1]));
  // The broken column: a fluted shaft that snapped off on a slant, high in the west, and its fallen drum beside it. The stone is one shape, the two dark broken faces another
  const stem = fluted(0.34, 0.36, 0.2, (a: number, i: number) => 0.8 - 0.24 * Math.cos(a) + (i % 2 ? 0.035 : -0.035));
  const drum = fluted(0, 0, 0.16, () => 0.42), lay = (g: Loose) => g.translate(0, -0.21, 0).rotateZ(-Math.PI / 2); // turned on its side, its length east to west
  GEO.column = compose([[stem.side, 0, 0.1, 0, 1, 1, 1], ...[drum.side, drum.top, drum.foot].map((g) => [lay(g), 0.68, 0.16, 0.77, 1, 1, 1, 0.3])]);
  const hole = lay(fluted(0, 0, 0.065, () => 0.424).top);
  GEO.columnBreak = compose([[stem.top, 0, 0.1, 0, 1, 1, 1], [hole, 0.68, 0.16, 0.77, 1, 1, 1, 0.3]]);
}
/** A column of 16 flutes round (cx, cz), r wide from its middle to a ridge, standing from 0 up to top(angle, corner): its side, its top and its foot. */
function fluted(cx: number, cz: number, r: number, top: (a: number, i: number) => number) {
  const N = 16, at = (i: number) => { const a = (i % N) * TAU / N, k = r * (i % 2 ? 0.82 : 1); return { x: cx + Math.cos(a) * k, z: cz + Math.sin(a) * k, y: top(a, i % N) }; };
  const side: number[] = [], lid: number[] = [], foot: number[] = [], mid = Array.from({ length: N }, (_, i) => at(i).y).reduce((s, y) => s + y, 0) / N;
  for (let i = 0; i < N; i++) {
    const p = at(i), q = at(i + 1);
    side.push(p.x, 0, p.z, p.x, p.y, p.z, q.x, q.y, q.z, p.x, 0, p.z, q.x, q.y, q.z, q.x, 0, q.z);
    lid.push(cx, mid, cz, q.x, q.y, q.z, p.x, p.y, p.z);
    foot.push(cx, 0, cz, p.x, 0, p.z, q.x, 0, q.z);
  }
  const geo = (pos: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; };
  return { side: geo(side), top: geo(lid), foot: geo(foot) };
}
const lathes = new Map(), lumps = new Map();
/** A profile turned around the y axis, with 18 sides unless n says fewer (a model that a map repeats by the dozen, such as the urn, uses 8 or 10). */
export function lathe(pts?: Loose, n?: Loose) { const key = JSON.stringify(pts) + (n ? "|" + n : ""); let g = lathes.get(key); if (!g) { g = new THREE.LatheGeometry(pts.map((p?: Loose) => new THREE.Vector2(p[0], p[1])), n || 18); lathes.set(key, g); } return g; }
/** A rock-like icosahedron whose corners are pushed in and out by a smooth function of position, so every seed gives a different but repeatable lump. */
export function lumpy(seed?: Loose, detail?: Loose) {
  const key = seed + "|" + detail; let g = lumps.get(key); if (g) return g;
  g = new THREE.IcosahedronGeometry(1, detail); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 1 + 0.17 * Math.sin(x * 3.1 + seed) * Math.cos(y * 2.7 + seed * 1.3) + 0.11 * Math.sin(z * 4.3 + seed * 2.1 + x * 1.7); p.setXYZ(i, x * n, y * n, z * n); }
  g.computeVertexNormals(); lumps.set(key, g); return g;
}
{ // #46 cave pack. Each piece's parts of one colour are one shape, so that a piece costs one draw call a colour. The outlines and sizes are those of the map icons and of the Walk sprites
  const flatOf = (list: Loose[]) => compose(list.map((g) => [g, 0, 0, 0, 1, 1, 1]));
  const solid = (pos: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; };
  // The glowing lichen: the rosettes of the icon, their pale hearts cut out of them, so that no part lies on another
  const rosette = (cx: number, cz: number, r: number, n: number, a0: number) => Array.from({ length: n * 6 }, (_, i) => { const a = a0 + i * TAU / (n * 6), k = r * (0.74 + 0.26 * Math.sin((i % 6 + 0.5) * Math.PI / 6)); return [cx + Math.cos(a) * k, cz + Math.sin(a) * k]; });
  const crust: Loose[] = [], hearts: Loose[] = [];
  for (const [x, z, r, n, a0] of [[0.55, 0.52, 0.48, 9, 0.2], [1.5, 0.42, 0.34, 7, 1.1], [1.36, 1.38, 0.49, 10, 0.5], [0.46, 1.5, 0.36, 7, 0.1], [1.0, 0.9, 0.1, 5, 0.6], [0.16, 1.02, 0.1, 5, 0], [1.82, 0.92, 0.11, 5, 0.4]]) {
    const heart = r > 0.2 ? rosette(x, z, r * 0.56, n - 2, a0 + 0.3) : circPts(x, z, r * 0.35, 8);
    crust.push(flatShape(rosette(x, z, r, n, a0), heart)); hearts.push(flatShape(heart));
  }
  GEO.lichenCrust = flatOf(crust); GEO.lichenHeart = flatOf(hearts);
  // The rimstone pools: four basins that do not touch, each a rim with its water inside, and a spill across each gap. Everything lies side by side at one height
  const BASINS = [[0.56, 0.53, 0.5, 0.49, 1], [1.54, 0.48, 0.42, 0.43, 2.5], [1.45, 1.45, 0.51, 0.5, 4], [0.47, 1.5, 0.43, 0.45, 5.5]];
  const basinAt = (a: number, cx: number, cz: number, rx: number, rz: number, s: number) => { const k = 0.93 + 0.045 * Math.sin(a * 7 + s) + 0.025 * Math.sin(a * 3 + s * 2); return [cx + Math.cos(a) * rx * k, cz + Math.sin(a) * rz * k]; };
  const basin = (cx: number, cz: number, rx: number, rz: number, s: number) => Array.from({ length: 40 }, (_, i) => basinAt(i * TAU / 40, cx, cz, rx, rz, s));
  const rims: Loose[] = [], deep: Loose[] = [], pale: Loose[] = [];
  BASINS.forEach(([x, z, rx, rz, s], i) => { const water = basin(x + 0.015, z + 0.025, rx - 0.14, rz - 0.14, s + 2); rims.push(flatShape(basin(x, z, rx, rz, s), water)); (i < 2 ? deep : pale).push(flatShape(water)); });
  for (const [i, j] of [[0, 1], [0, 2], [2, 3]]) { // where one basin spills into the next: a short sheet of water from rim to rim
    const [ax, az] = BASINS[i], [bx, bz] = BASINS[j], to = Math.atan2(bz - az, bx - ax), d = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / d, uz = (bz - az) / d;
    const edge = (n: number, th: number) => { const [x, z, rx, rz, s] = BASINS[n], p = basinAt(Math.atan2(Math.sin(th) / rz, Math.cos(th) / rx), x, z, rx, rz, s); return (p[0] - ax) * ux + (p[1] - az) * uz; }; // how far along the line from the first middle its rim is
    const from = edge(i, to) + 0.012, till = edge(j, to + Math.PI) - 0.012;
    if (till - from > 0.01) pale.push(flatShape([[from, -0.065], [till, -0.065], [till, 0.065], [from, 0.065]].map(([u, v]) => [ax + ux * u - uz * v, az + uz * u + ux * v])));
  }
  GEO.rimRims = flatOf(rims); GEO.rimDeep = flatOf(deep); GEO.rimPale = flatOf(pale);
  // The cave column: an uneven shaft that spreads at the floor and at the roof, pinched between them, with two darker bands. From above it shows the map icon: a dark foot, a pale top and the cracks that run across it
  const WOB = [1, 0.86, 0.96, 0.82, 1.02, 0.93, 0.84, 0.98, 0.83, 1, 0.91, 0.81, 0.97, 0.87, 1.01, 0.85, 0.95, 0.8], N = WOB.length;
  const ring = (r: number, y: number, i: number) => { const a = i * TAU / N, k = r * WOB[i % N]; return [0.5 + Math.cos(a) * k, y, 0.5 + Math.sin(a) * k]; };
  const tube = (pos: number[], profile: number[][]) => { for (let j = 0; j + 1 < profile.length; j++) for (let i = 0; i < N; i++) { const [y0, r0] = profile[j], [y1, r1] = profile[j + 1], a = ring(r0, y0, i), b = ring(r0, y0, i + 1), c = ring(r1, y1, i), d = ring(r1, y1, i + 1); pos.push(...a, ...c, ...d, ...a, ...d, ...b); } };
  const annulus = (pos: number[], y: number, r0: number, r1: number) => { for (let i = 0; i < N; i++) { const a = ring(r0, y, i), b = ring(r0, y, i + 1), c = ring(r1, y, i), d = ring(r1, y, i + 1); pos.push(...a, ...c, ...d, ...a, ...d, ...b); } };
  const shaft: number[] = [], bands: number[] = [];
  tube(shaft, [[0, 0.47], [0.14, 0.4], [0.34, 0.33], [0.48, 0.3]]); tube(bands, [[0.48, 0.31], [0.66, 0.275]]); tube(shaft, [[0.66, 0.265], [1.01, 0.235], [1.27, 0.255]]); tube(bands, [[1.27, 0.275], [1.43, 0.31]]); tube(shaft, [[1.43, 0.3], [1.66, 0.38], [1.8, 0.47]]);
  annulus(bands, 1.8, 0.47, 0.34); annulus(shaft, 1.8, 0.34, 0);
  for (const p of [[0.03, -0.02, 0.09, -0.13, 0.2, -0.17, 0.3, -0.27], [-0.02, 0.01, -0.16, -0.02, -0.21, -0.12, -0.33, -0.14], [-0.01, 0.03, -0.07, 0.16, -0.02, 0.22, -0.11, 0.33], [0.03, 0.02, 0.17, 0.07, 0.31, 0.04]]) {
    for (let i = 0; i + 3 < p.length; i += 2) { // a crack, a hair over the top: two triangles for each stretch
      const ax = 0.5 + p[i], az = 0.5 + p[i + 1], bx = 0.5 + p[i + 2], bz = 0.5 + p[i + 3], d = Math.hypot(bx - ax, bz - az), sx = -(bz - az) / d * 0.014, sz = (bx - ax) / d * 0.014;
      bands.push(ax - sx, 1.803, az - sz, ax + sx, 1.803, az + sz, bx + sx, 1.803, bz + sz, ax - sx, 1.803, az - sz, bx + sx, 1.803, bz + sz, bx - sx, 1.803, bz - sz);
    }
  }
  GEO.caveShaft = solid(shaft); GEO.caveBands = solid(bands);
  // The flowstone: folds of unlike widths and lengths that reach south from a dark back, each rounded at its front and its foot, with an amber stripe over the top and down the front
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 10), folds: Loose[] = [], stripes: Loose[] = [], back: Loose[] = [];
  for (const [x0, x1, front, low] of [[0.12, 0.46, 0.83, 0.18], [0.46, 0.72, 0.7, 0.58], [0.72, 1.16, 0.95, 0], [1.16, 1.4, 0.73, 0.47], [1.4, 1.73, 0.89, 0.11], [1.73, 1.9, 0.67, 0.65]]) {
    const x = (x0 + x1) / 2, rx = (x1 - x0) / 2, rz = Math.min(rx, 0.2), z = front - rz, top = 1.34;
    folds.push([cyl, x, (low + top) / 2, z, rx, top - low, rz, 0], [GEO.box, x, (low + top) / 2, (0.24 + z) / 2, rx * 2, top - low, z - 0.24, 0]);
    if (low > 0.05) folds.push([GEO.lowball, x, low, z, rx * 0.96, rx * 0.55, rz * 0.96, 0]); else folds.push([GEO.lowball, x, 0.02, front - 0.04, rx * 1.1, 0.09, rz * 0.9, 0]);
    const s = Math.min(0.075, rx * 0.4);
    folds.push([lumpy(Math.round(x * 20), 1), x, top, z - 0.02, rx * 1.15, 0.09, rz * 1.15, x * 4]); // the lip that the rock flows over
    stripes.push([GEO.box, x, (low + top) / 2 - 0.02, front + 0.001, s, top - low - 0.22, 0.014, 0]);
  }
  back.push([GEO.box, 1, 0.62, 0.21, 1.6, 1.24, 0.08, 0]); // closes the gaps behind the folds
  for (const [x, w, h, s] of [[0.3, 0.3, 0.1, 3], [0.72, 0.34, 0.08, 5], [1.18, 0.32, 0.1, 9], [1.66, 0.28, 0.08, 13]]) back.push([lumpy(s, 0), x, 1.34, 0.17, w, h, 0.15, 0]);
  // the rock it grows from: rounded crags of unlike sizes to the north, so that from behind it is a heap of rock and not the back of a box
  for (const [x, y, w, h, d, s] of [[0.33, 0.5, 0.28, 0.54, 0.13, 17], [0.74, 0.72, 0.29, 0.54, 0.12, 19], [1.12, 0.45, 0.33, 0.5, 0.14, 23], [1.6, 0.66, 0.29, 0.56, 0.12, 29], [0.55, 0.18, 0.24, 0.2, 0.13, 31], [1.45, 0.2, 0.3, 0.22, 0.13, 37]]) back.push([lumpy(s, 1), x, y, 0.15, w, h, d, 0]);
  GEO.flowFolds = compose(folds); GEO.flowStripes = compose(stripes); GEO.flowRock = compose(back);
  // The shelf fungus: a dark knob of rock, and three thick brackets with wavy edges that stick out past it to the west, the east and the south, reaching as far as on the map. Their roots are deeper in the rock than there, so that none floats beside it
  GEO.fungusRock = compose([[lumpy(41, 1), 0.5, 0.56, 0.28, 0.2, 0.52, 0.2, 0], [lumpy(43, 1), 0.58, 0.36, 0.32, 0.17, 0.34, 0.18, 0], [lumpy(47, 1), 0.43, 0.24, 0.34, 0.15, 0.26, 0.16, 0]]);
  // a half disc grows from (cx, cz): `wide` to each side, `out` from there, turned by `a` from due south; k shrinks it toward that point
  const half = (cx: number, cz: number, wide: number, out: number, a: number, k: number) => Array.from({ length: 25 }, (_, i) => { const t = i * Math.PI / 24, m = k * (1 - 0.09 * (i % 24 ? 1 - Math.abs(Math.sin(t * 3)) : 0)), u = Math.cos(t) * wide * m, v = Math.sin(t) * out * m; return [cx + u * Math.cos(a) - v * Math.sin(a), cz + u * Math.sin(a) + v * Math.cos(a)]; });
  const slab = (pts: number[][], y0: number, y1: number) => { const pos: number[] = [], lid = flatShape(pts).toNonIndexed().attributes.position;
    for (let i = 0; i < lid.count; i++) pos.push(lid.getX(i), y1, lid.getZ(i));
    for (let i = 0; i < lid.count; i += 3) for (const k of [0, 2, 1]) pos.push(lid.getX(i + k), y0, lid.getZ(i + k));
    for (let i = 0; i < pts.length; i++) { const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length]; pos.push(ax, y0, az, ax, y1, az, bx, y1, bz, ax, y0, az, bx, y1, bz, bx, y0, bz); }
    return solid(pos); };
  const shelves: Loose[] = [], crowns: Loose[] = [];
  for (const [x, y, z, wide, out, a] of [[0.47, 0.84, 0.31, 0.27, 0.44, 1.75], [0.55, 0.59, 0.29, 0.25, 0.41, -1.7], [0.51, 0.31, 0.42, 0.37, 0.52, -0.05]]) {
    shelves.push(slab(half(x, z, wide, out, a, 1), y - 0.07, y)); crowns.push(slab(half(x, z, wide, out, a, 0.55), y, y + 0.016));
  }
  GEO.fungusShelves = flatOf(shelves); GEO.fungusCrowns = flatOf(crowns);
  // The puffballs: fat globes, a ragged mouth on top of each, and a puff of dust over the biggest
  const GLOBES = [[0.77, 0.27, 0.12], [0.34, 0.45, 0.22], [0.7, 0.62, 0.2], [0.31, 0.8, 0.13], [0.86, 0.82, 0.08]];
  GEO.puffGlobes = compose(GLOBES.map(([x, z, r]) => [GEO.ball, x, r * 0.86, z, r, r * 0.9, r, 0]));
  const mouths: number[] = [];
  for (const [x, z, r] of GLOBES) {
    const top = r * 1.76 + 0.006, at = (i: number) => { const a = i * Math.PI / 5 + x * 3, k = i % 2 ? 0.2 : 0.52; return [x + Math.cos(a) * r * k, r * 0.86 + r * 0.9 * Math.sqrt(1 - k * k) + 0.006, z + Math.sin(a) * r * k]; };
    for (let i = 0; i < 10; i++) mouths.push(x, top, z, ...at(i + 1), ...at(i));
  }
  GEO.puffMouths = solid(mouths);
  GEO.puffDust = compose([[0.33, 0.43, 0.36, 0.05], [0.44, 0.5, 0.3, 0.038], [0.22, 0.46, 0.32, 0.032], [0.4, 0.52, 0.42, 0.024], [0.52, 0.45, 0.4, 0.02], [0.27, 0.53, 0.24, 0.022]].map(([x, y, z, r]) => [GEO.gem, x, y, z, r, r, r, x * 5]));
  // The egg sacs: three pointed sacs, violet spots on their tops and fronts, and silk down to the floor
  const egg = new THREE.LatheGeometry([[0, -1], [0.55, -0.88], [0.9, -0.55], [1, -0.15], [0.88, 0.3], [0.62, 0.66], [0.32, 0.9], [0, 1]].map(([r, y]) => new THREE.Vector2(r, y)), 12);
  const SACS = [[0.31, 0.31, 0.39, 0.16, 0.3], [0.69, 0.37, 0.43, 0.18, 0.35], [0.5, 0.23, 0.7, 0.17, 0.23]];
  GEO.eggSacs = compose(SACS.map(([x, y, z, r, h]) => [egg, x, y, z, r, h, r, 0]));
  GEO.eggSpots = compose(SACS.flatMap(([x, y, z, r, h]) => [[-0.45, 0.2, 0.06], [0.5, -0.12, 0.05], [0.05, 0.62, 0.045], [-0.1, -0.35, 0.036], [-0.85, -0.05, 0.036], [0.55, 0.5, 0.036]].map(([u, v, s]) => { const k = Math.sqrt(1 - v * v) * 0.97; return [GEO.gem, x + u * r * k, y + v * h, z + Math.sqrt(Math.max(0, 1 - u * u)) * r * k, s * 0.9, s * 0.9, s * 0.9, 0]; })));
  /** Thin silk: a three-sided strand from one point to another, for each pair of points. */
  const silk = (lines: number[][]) => { const tri = new THREE.CylinderGeometry(1, 1, 1, 3, 1, true), pos: number[] = [], up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), q = new THREE.Quaternion(), src = tri.toNonIndexed().attributes.position;
    for (const [ax, ay, az, bx, by, bz] of lines) { const d = new THREE.Vector3(bx - ax, by - ay, bz - az), len = d.length(); q.setFromUnitVectors(up, d.normalize());
      for (let i = 0; i < src.count; i++) { v.set(src.getX(i) * 0.012, src.getY(i) * len, src.getZ(i) * 0.012).applyQuaternion(q); pos.push(v.x + (ax + bx) / 2, v.y + (ay + by) / 2, v.z + (az + bz) / 2); } }
    return solid(pos); };
  GEO.eggSilk = silk([[0.24, 0.32, 0.36, 0.03, 0.01, 0.04], [0.31, 0.4, 0.36, 0.52, 0.01, 0.03], [0.76, 0.38, 0.4, 0.97, 0.01, 0.08], [0.76, 0.3, 0.45, 0.97, 0.01, 0.68], [0.48, 0.2, 0.72, 0.04, 0.01, 0.96], [0.52, 0.2, 0.72, 0.92, 0.01, 0.96], [0.22, 0.26, 0.42, 0.02, 0.01, 0.58]]);
  // The cocoon: a long wound bundle that stands on its point, its crossing bands, and the silk that holds it
  const WIDE = [[0, 0], [0.03, 0.045], [0.14, 0.115], [0.27, 0.19], [0.43, 0.235], [0.53, 0.215], [0.61, 0.165], [0.66, 0.165], [0.73, 0.185], [0.81, 0.165], [0.87, 0.1], [0.9, 0]];
  const wide = (y: number) => { let i = 0; while (i < WIDE.length - 2 && WIDE[i + 1][0] < y) i++; const [y0, r0] = WIDE[i], [y1, r1] = WIDE[i + 1]; return r0 + (r1 - r0) * Math.min(1, Math.max(0, (y - y0) / (y1 - y0))); };
  GEO.cocoonBody = new THREE.LatheGeometry(WIDE.map(([y, r]) => new THREE.Vector2(r, y)), 12);
  const wraps: number[] = [];
  for (const [y, tilt, turn] of [[0.14, 0.06, 2], [0.23, 0.08, 0], [0.33, -0.09, 1.3], [0.42, 0.1, 0.4], [0.51, -0.07, 2.2], [0.58, 0.06, 4], [0.73, 0.06, 0.9], [0.8, -0.05, 2.8]]) {
    const at = (i: number, dy: number) => { const a = i * TAU / 24, h = y + tilt * Math.cos(a + turn) + dy, r = wide(h) + 0.008; return [0.5 + Math.cos(a) * r, h, 0.5 + Math.sin(a) * r]; };
    for (let i = 0; i < 24; i++) wraps.push(...at(i, -0.017), ...at(i, 0.017), ...at(i + 1, 0.017), ...at(i, -0.017), ...at(i + 1, 0.017), ...at(i + 1, -0.017));
  }
  GEO.cocoonWraps = solid(wraps);
  GEO.cocoonSilk = silk([[0.37, 0.78, 0.5, 0.02, 0.01, 0.12], [0.63, 0.78, 0.5, 0.98, 0.01, 0.12], [0.36, 0.28, 0.5, 0.04, 0.01, 0.95], [0.46, 0.07, 0.5, 0.26, 0.01, 0.98], [0.64, 0.28, 0.5, 0.96, 0.01, 0.95], [0.54, 0.07, 0.5, 0.76, 0.01, 0.98]]);
}
/** #46 winter pack: the hide rack is an A of two frames. How far each leans in from upright, and how high the ridge pole that they share is. The pelts and the poles share them. */
export const RACK_LEAN = 0.33, RACK_TOP = 1.19;
{ // #46 winter pack. A piece's parts of one colour are one shape where no box, ball or rod that other pieces already draw would do. The outlines and sizes are those of the map icons and of the Walk sprites
  const flatOf = (list: Loose[]) => compose(list.map((g) => [g, 0, 0, 0, 1, 1, 1]));
  const solid = (pos: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; };
  // The snow house: a dome of blocks over the middle and a low round tunnel to the south, one shape; and the joints of the blocks in blue
  const DOME = [[0.92, 0], [0.9, 0.3], [0.82, 0.58], [0.68, 0.86], [0.48, 1.07], [0.25, 1.21], [0, 1.26]];
  const wide = (y: number) => { let i = 0; while (i < DOME.length - 2 && DOME[i + 1][1] < y) i++; const [r0, y0] = DOME[i], [r1, y1] = DOME[i + 1]; return r0 + (r1 - r0) * Math.min(1, Math.max(0, (y - y0) / (y1 - y0))); };
  const dome = new THREE.LatheGeometry(DOME.map(([r, y]) => new THREE.Vector2(r, y)), 16);
  const tunnel = new THREE.CylinderGeometry(0.36, 0.36, 0.56, 12, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2); // half a round, its flat side on the floor
  GEO.snowHouse = compose([[dome, 1, 0, 0.94, 1, 1, 1], [tunnel, 1, 0.26, 1.68, 1, 1, 1], [GEO.box, 1, 0.13, 1.68, 0.72, 0.26, 0.56]]);
  const joints: number[] = [];
  const at = (a: number, y: number, out: number) => { const r = wide(y) + out; return [1 + Math.sin(a) * r, y, 0.94 + Math.cos(a) * r]; };
  const band = (y: number) => { for (let i = 0; i < 16; i++) { const a = i * TAU / 16, b = (i + 1) * TAU / 16, p = at(a, y - 0.018, 0.012), q = at(b, y - 0.018, 0.012), r = at(b, y + 0.018, 0.012), t = at(a, y + 0.018, 0.012); joints.push(...p, ...q, ...r, ...p, ...r, ...t); } };
  const upright = (a: number, y0: number, y1: number) => { const da = 0.018 / Math.max(0.2, wide((y0 + y1) / 2)), p = at(a - da, y0, 0.012), q = at(a + da, y0, 0.012), r = at(a + da, y1, 0.012), t = at(a - da, y1, 0.012); joints.push(...p, ...q, ...r, ...p, ...r, ...t); };
  const COURSES = [0, 0.36, 0.7, 0.98, 1.2];
  for (const y of COURSES.slice(1, -1)) band(y);
  for (let c = 0; c + 1 < COURSES.length; c++) for (let i = 0; i < 8; i++) upright(i * TAU / 8 + (c % 2 ? TAU / 16 : 0) + 0.2, COURSES[c], COURSES[c + 1]);
  GEO.snowJoints = solid(joints);
  // The windbreak: four cut blocks on the curve of the icon, and on their inner face the blue stones of two courses, apart, so that the white shows in their joints
  const arc = (r: number, deg: number) => [1 + Math.cos(deg * Math.PI / 180) * r, 1.6 + Math.sin(deg * Math.PI / 180) * r];
  const piece = (r0: number, r1: number, a0: number, a1: number, y0: number, y1: number) => { const m = (a0 + a1) / 2, g = prism([arc(r1, a0), arc(r1, m), arc(r1, a1), arc(r0, a1), arc(r0, m), arc(r0, a0)]); return [g, 0, y0, 0, 1, y1 - y0, 1]; };
  GEO.wallBlocks = compose(Array.from({ length: 4 }, (_, i) => piece(1.14, 1.5, 232 + i * 19, 232 + i * 19 + 18, 0, 0.81)));
  const face: Loose[] = [];
  for (const [y0, y1, edges] of [[0.04, 0.38, [232, 241, 260.5, 279.5, 299, 308]], [0.43, 0.74, [232, 251, 270, 289, 308]]] as [number, number, number[]][]) for (let i = 0; i + 1 < edges.length; i++) face.push(piece(1.115, 1.15, edges[i] + 0.7, edges[i + 1] - 0.7, y0, y1));
  // and a blue rim along the back and the ends of the tops, because a white top on a white floor shows no outline
  for (let i = 0; i < 4; i++) face.push(piece(1.47, 1.515, 232 + i * 19, 232 + i * 19 + 18, 0.77, 0.825));
  for (const a of [232, 307]) face.push(piece(1.14, 1.515, a - 0.6, a + 1.4, 0.77, 0.825));
  GEO.wallFace = compose(face);
  // The snow drift: the crescent of its icon. Its blue (the lee side, the rim of the windward side and two wind lines) and its white never overlap, so they lie at one height
  const top = [[0.05, 0.92], [0.09, 0.66], [0.2, 0.55], [0.22, 0.4], [0.4, 0.33], [0.48, 0.19], [0.7, 0.18], [0.82, 0.08], [1.04, 0.11], [1.22, 0.06], [1.38, 0.17], [1.6, 0.2], [1.68, 0.36], [1.84, 0.44], [1.85, 0.62], [1.93, 0.72], [1.95, 0.92]];
  const hollow = [[1.68, 0.82], [1.42, 0.72], [1.14, 0.68], [0.86, 0.68], [0.58, 0.72], [0.32, 0.82]];
  const crest = [[0.05, 0.92], [0.26, 0.66], [0.52, 0.5], [0.82, 0.4], [1.14, 0.39], [1.44, 0.48], [1.72, 0.66], [1.95, 0.92]];
  const white = [[0.21, 0.66], [0.28, 0.47], [0.45, 0.39], [0.53, 0.25], [0.74, 0.24], [0.85, 0.14], [1.04, 0.17], [1.21, 0.12], [1.36, 0.23], [1.56, 0.26], [1.64, 0.41], [1.78, 0.5], [1.79, 0.63], [1.72, 0.6], [1.44, 0.43], [1.14, 0.34], [0.82, 0.35], [0.52, 0.45]];
  const winds = [[[0.34, 0.5], [0.56, 0.36], [0.72, 0.31]], [[1.06, 0.26], [1.34, 0.3], [1.52, 0.4]]].map((l) => ribbon(l, 0.035));
  GEO.snowWhite = flatShape(white, ...winds);
  GEO.snowBlue = flatOf([flatShape(top.concat(crest.slice(1, -1).reverse()), white), flatShape(crest.concat(hollow)), ...winds.map((w) => flatShape(w))]);
  // The ice hole: the dark water with two slits in it where the ripples are, and the fish beside it, in one shape; and the rim of chipped ice round the water, with the ripples
  const water = [[0.19, 0.52], [0.26, 0.34], [0.45, 0.25], [0.66, 0.3], [0.76, 0.48], [0.73, 0.66], [0.58, 0.8], [0.37, 0.83], [0.22, 0.71]];
  const rim = [[0.05, 0.56], [0.14, 0.3], [0.32, 0.2], [0.44, 0.08], [0.62, 0.17], [0.82, 0.22], [0.87, 0.44], [0.93, 0.62], [0.8, 0.7], [0.66, 0.8], [0.6, 0.94], [0.47, 0.9], [0.24, 0.93], [0.13, 0.76]];
  const ripples = [[[0.3, 0.64], [0.4, 0.6], [0.5, 0.65]], [[0.46, 0.73], [0.55, 0.69], [0.63, 0.72]]].map((l) => ribbon(l, 0.028));
  const fish = [[0.66, 0.91], [0.74, 0.84], [0.85, 0.82], [0.91, 0.77], [0.97, 0.75], [0.96, 0.96], [0.9, 0.91], [0.8, 0.97], [0.71, 0.96]];
  const edge = rim.map(([x, y]) => [0.5 + (x - 0.5) * 1.07, 0.56 + (y - 0.56) * 1.07]);
  GEO.holeWater = flatOf([flatShape(water, ...ripples), flatShape(fish), flatShape(edge, rim)]);
  GEO.holeRim = flatOf([flatShape(rim, water), ...ripples.map((r) => flatShape(r))]); // the ripples fill their slits in the water, so no floor shows through them
  // The pelt: the outline of the icon stretched in the plane of one side of the rack, and a darker stripe along its back a hair in front of it. Each is laced to both
  // sides, the north one turned round, so that one of them faces the camera wherever it looks from. y is measured up the slope.
  const foot = 0.5 + RACK_TOP * Math.tan(RACK_LEAN); // the south feet; the north feet mirror them
  const lean = (pts: number[][], out: number) => {
    const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y * 1.08)))).translate(0, 0, out).rotateX(-RACK_LEAN).translate(0, 0, foot);
    return compose([[g, 0, 0, 0, 1, 1, 1], [g, 2, 0, 1, 1, 1, 1, Math.PI]]);
  };
  GEO.pelt = lean([[0.3, 1.04], [0.5, 0.87], [0.68, 0.95], [0.87, 0.89], [0.93, 1.07], [1.07, 1.07], [1.13, 0.89], [1.32, 0.95], [1.5, 0.87], [1.7, 1.04], [1.62, 0.73], [1.5, 0.61], [1.54, 0.45], [1.66, 0.18], [1.46, 0.28], [1.24, 0.3], [1.06, 0.24], [1, 0.14], [0.94, 0.24], [0.76, 0.3], [0.54, 0.28], [0.34, 0.18], [0.46, 0.45], [0.5, 0.61], [0.38, 0.73]], 0);
  GEO.peltStripe = lean([[0.66, 0.61], [0.86, 0.71], [1.14, 0.69], [1.36, 0.59], [1.14, 0.46], [0.86, 0.46]], 0.012);
  // The traveller's cloak and bowed hood, one shape: wide at the shoulders, drawn in below them, spreading over the knees
  const body = new THREE.LatheGeometry([[0, 0], [0.4, 0], [0.34, 0.18], [0.25, 0.36], [0.27, 0.54], [0.33, 0.72], [0.3, 0.84], [0.16, 0.94], [0, 0.96]].map(([r, y]) => new THREE.Vector2(r, y)), 12);
  GEO.cloak = compose([[body, 0.5, 0, 0.45, 1, 1, 0.68], [GEO.ball, 0.5, 1.07, 0.57, 0.22, 0.29, 0.23], [GEO.lowball, 0.34, 0.16, 0.68, 0.16, 0.17, 0.17], [GEO.lowball, 0.66, 0.16, 0.68, 0.16, 0.17, 0.17]]);
}
