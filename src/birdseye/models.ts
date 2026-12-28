// The props: every catalog type as a few primitives.
// Part of the Bird's-eye page (src/birdseye/). Lifted from the one-script page prototypes/spike3d/index.html in R1.8 BE1; its code is the same apart from the import and export lines, the shared context S and the lines that S replaces.
import * as THREE from "three";
import { S } from "./context.js";
import { C, HAZ_TINT, LAYER, RAMP, TAU, WALL_H, lift } from "./data.js";
import { GEO, HANG_CUE, RACK_LEAN, RACK_TOP, boneGeo, lathe, lumpy, printsFor, rugPanels } from "./geometry.js";
import { mat as matOf, prng } from "./materials.js";
import type { Variant } from "../core/variants.js";

/* ---------------- props: every catalog type as a few primitives ---------------- */
/** Mixes two colours, t of the way from a to b. */
const blend = (a: number, b: number, t: number) => [16, 8, 0].reduce((n, s) => n | Math.round((a >> s & 255) * (1 - t) + (b >> s & 255) * t) << s, 0);
/** For each colour a model may use, the one that the DM's choice (src/core/variants.ts) puts in its place: those of C, and the tones of RAMP by the rule they were made with. */
function paints(v: Variant) {
  const to = new Map<Loose, number>();
  for (const [name, hex] of Object.entries(v.paint!)) {
    const k = parseInt(hex.slice(1), 16), ramp = (RAMP as Dict)[name];
    if (ramp) [blend(k, 0xfff8e8, 0.6), blend(k, 0xfff3d6, 0.3), k, blend(k, 0x1d2238, 0.34), blend(k, 0x121320, 0.58)].forEach((c, i) => to.set(ramp[i], c));
    to.set((C as Dict)[name], k);
  }
  return to;
}
/** v: the choice of colour or material of the object that is built. The materials are kept by colour, so objects that made the same choice share them and are batched together. */
export function kit(g?: Loose, v?: Variant | null) {
  const to = v && paints(v), mat = (col?: Loose, o?: Loose) => matOf(to?.get(col) ?? col, o);
  const add = (geo?: Loose, m?: Loose, x?: Loose, y?: Loose, z?: Loose, sx?: Loose, sy?: Loose, sz?: Loose, sh?: Loose) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.scale.set(sx, sy, sz); me.castShadow = sh !== false; me.receiveShadow = true; g.add(me); return me; };
  const k = {
    // #46: a piece drawn for its usual size of fw by fh squares is pressed together when a DM makes it smaller, as its map icon is, so that it stays inside its squares
    press: (w: Loose, h: Loose, fw: number, fh: number) => { g.scale.set(Math.min(1, w / fw), 1, Math.min(1, h / fh)); },
    box: (x?: Loose, y?: Loose, z?: Loose, sx?: Loose, sy?: Loose, sz?: Loose, col?: Loose, o?: Loose) => add(GEO.box, mat(col, o), x + sx / 2, y + sy / 2, z + sz / 2, sx, sy, sz, !(o && (o.flat || o.opacity || o.small))),
    cyl: (x?: Loose, y?: Loose, z?: Loose, r?: Loose, h?: Loose, col?: Loose, o?: Loose) => add(o && o.low ? GEO.lowcyl : GEO.cyl, mat(col, o), x, y + h / 2, z, r, h, r, !(o && o.small)),
    cone: (x?: Loose, y?: Loose, z?: Loose, r?: Loose, h?: Loose, col?: Loose, o?: Loose) => add(GEO.cone, mat(col, o), x, y + h / 2, z, r, h, r),
    ball: (x?: Loose, y?: Loose, z?: Loose, r?: Loose, col?: Loose, o?: Loose) => add(o && o.low ? GEO.lowball : GEO.ball, mat(col, o), x, y, z, r, r, r, !(o && (o.opacity || o.small))),
    rock: (x?: Loose, y?: Loose, z?: Loose, r?: Loose, col?: Loose) => { const m = add(GEO.rock, mat(col), x, y, z, r, r * 0.7, r); m.rotation.y = x * 7; return m; },
    ring: (x?: Loose, y?: Loose, z?: Loose, r?: Loose, col?: Loose, o?: Loose, flat?: Loose) => { const m = add(GEO.ring, mat(col, o), x, y, z, r, r, r); if (flat) m.rotation.x = Math.PI / 2; return m; },
    gem: (x?: Loose, y?: Loose, z?: Loose, r?: Loose, col?: Loose) => { const m = add(GEO.gem, mat(col, { emissive: 0.5 }), x, y, z, r, r * 1.3, r, false); m.userData.spin = true; return m; },
    mesh: (geo?: Loose, col?: Loose, x?: Loose, y?: Loose, z?: Loose, sx?: Loose, sy?: Loose, sz?: Loose, o?: Loose) => add(geo, mat(col, o), x, y, z, sx, sy, sz, !(o && (o.flat || o.opacity || o.small))),
    rod: (x1?: Loose, y1?: Loose, z1?: Loose, x2?: Loose, y2?: Loose, z2?: Loose, r?: Loose, col?: Loose, o?: Loose) => { const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1, len = Math.hypot(dx, dy, dz), m = add(o && o.low ? GEO.lowcyl : GEO.cyl, mat(col, o), (x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2, r, len, r, !(o && o.small)); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len)); return m; },
    spike: (x1?: Loose, y1?: Loose, z1?: Loose, x2?: Loose, y2?: Loose, z2?: Loose, r?: Loose, col?: Loose, o?: Loose) => { const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1, len = Math.hypot(dx, dy, dz), m = add(o && o.thin ? GEO.pyr : GEO.lowcone, mat(col, o), (x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2, r, len, r, !(o && o.small)); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len)); return m; }, // a low-poly cone from a base point of radius r to its tip ({ thin: true } picks the four-sided one)
    lathe: (x?: Loose, y?: Loose, z?: Loose, pts?: Loose, col?: Loose, o?: Loose) => add(lathe(pts, o && o.seg), mat(col, o), x, y, z, 1, 1, 1), // { seg: n } turns it with n sides instead of 18
    // Two flame idioms: k.flame is the animated one (flickers with its light, listed in flameSink for later #98 effects); the candle and chandelier tips are static emissive spikes (GEO.wicks), a deliberate draw-call trade because they batch. Hook any new flame effect to both.
    flame: (x?: Loose, y?: Loose, z?: Loose, s?: Loose) => { const a = add(GEO.cone, mat(0xff8a2a, { emissive: 1.4 }), x, y + s * 0.9, z, s * 0.55, s * 1.8, s * 0.55, false), b = add(GEO.ball, mat(0xffe07a, { emissive: 1.6 }), x, y + s * 0.45, z, s * 0.42, s * 0.42, s * 0.42, false); for (const m of [a, b]) S.flameSink.push({ m, s0: m.scale.clone(), seed: S.flameSink.length * 1.9 + x * 7 }); },
  };
  return k;
}
/** #46 desert pack: the colour of the sand heaped against its pieces, a little deeper than the sand floor. */
const SAND = 0xe3c67e;
/** #46 winter pack: snow, the paler blue of cut blocks and caps (so that their tops show on a white floor), its blue sides, the water in an ice hole, the hides, the sled's load and the traveller's cloak, as on the map. */
const SNOW = 0xf8fbff, SNOW_CUT = 0xd9e6f9, SNOW_SIDE = 0x7195c8, ICE_WATER = 0x17385c, HIDE = 0xa65f33, HIDE_DARK = 0x70401f, HIDE_ROLL = 0x8a4a26, SLED_LOAD = 0xc09455, CLOAK = 0x4a6189;
export const PROPS: Dict = {
  barrel(k: Loose) {
    k.lathe(0.5, 0, 0.5, [[0.2, 0], [0.26, 0.05], [0.3, 0.16], [0.32, 0.31], [0.3, 0.46], [0.26, 0.57], [0.225, 0.62], [0, 0.62]], C.wood);
    k.cyl(0.5, 0.6, 0.5, 0.215, 0.03, RAMP.wood[1]);
    for (const [y, r] of [[0.09, 0.275], [0.22, 0.31], [0.41, 0.31], [0.54, 0.27], [0.615, 0.228]]) k.mesh(GEO.hoop, C.iron, 0.5, y, 0.5, r + 0.006, (r + 0.006) * 1.5, r + 0.006);
    k.rod(0.8, 0.31, 0.5, 0.84, 0.31, 0.5, 0.03, C.woodD);
  },
  chest(k: Loose) {
    k.box(0.1, 0, 0.2, 0.8, 0.05, 0.6, C.woodD);
    k.box(0.12, 0.05, 0.22, 0.76, 0.25, 0.56, C.wood);
    k.mesh(GEO.halfX, C.woodL, 0.5, 0.3, 0.5, 0.76, 0.17, 0.28);
    for (const x of [0.2, 0.8]) { k.mesh(GEO.halfX, C.iron, x, 0.3, 0.5, 0.06, 0.178, 0.29); k.box(x - 0.03, 0.05, 0.215, 0.06, 0.25, 0.57, C.iron); }
    k.box(0.44, 0.17, 0.775, 0.12, 0.14, 0.03, C.gold); k.box(0.495, 0.21, 0.803, 0.01, 0.05, 0.005, RAMP.gold[4]);
    for (const [x, z] of [[0.14, 0.24], [0.84, 0.24], [0.14, 0.74], [0.84, 0.74]]) k.box(x - 0.02, 0.26, z - 0.02, 0.04, 0.04, 0.04, C.gold);
  },
  statue(k: Loose) {
    const S = RAMP.stone;
    k.box(0.16, 0, 0.16, 0.68, 0.1, 0.68, S[3]); k.box(0.21, 0.1, 0.21, 0.58, 0.2, 0.58, S[2]); k.box(0.19, 0.3, 0.19, 0.62, 0.05, 0.62, S[1]);
    k.lathe(0.5, 0.35, 0.5, [[0, 0], [0.2, 0], [0.19, 0.1], [0.15, 0.34], [0.14, 0.52], [0.15, 0.64], [0.1, 0.7], [0, 0.72]], S[2]);
    k.cyl(0.5, 1.04, 0.5, 0.05, 0.06, S[2]);
    k.ball(0.5, 1.17, 0.5, 0.085, S[1]);
    k.mesh(GEO.ball, S[2], 0.5, 1.17, 0.525, 0.115, 0.115, 0.1);
    k.rod(0.36, 1.0, 0.5, 0.3, 0.7, 0.56, 0.045, S[2]);
    k.rod(0.64, 1.0, 0.5, 0.72, 0.86, 0.58, 0.045, S[2]);
    k.rod(0.72, 0.6, 0.58, 0.72, 1.5, 0.58, 0.02, S[0]);
    k.box(0.67, 0.84, 0.565, 0.1, 0.025, 0.03, S[1]);
    k.mesh(GEO.ball, C.greenD, 0.3, 0.1, 0.3, 0.1, 0.045, 0.08); k.mesh(GEO.ball, C.greenD, 0.7, 0.05, 0.28, 0.07, 0.03, 0.06);
  },
  table(k: Loose, w: Loose, h: Loose) {
    k.box(0.06, 0.4, 0.1, w - 0.12, 0.07, h - 0.2, C.wood);
    for (let i = 1; i < 4; i++) k.box(0.06, 0.469, 0.1 + (h - 0.2) * i / 4 - 0.005, w - 0.12, 0.004, 0.01, RAMP.wood[4]);
    k.box(0.14, 0.33, 0.17, w - 0.28, 0.07, h - 0.34, C.woodD);
    for (const [x, z] of [[0.12, 0.15], [w - 0.19, 0.15], [0.12, h - 0.22], [w - 0.19, h - 0.22]]) k.box(x, 0, z, 0.07, 0.4, 0.07, C.woodD);
    k.box(0.15, 0.1, h / 2 - 0.015, w - 0.3, 0.03, 0.03, C.woodD);
    k.cyl(w * 0.4, 0.47, h * 0.55, 0.1, 0.012, C.cloth); k.ball(w * 0.4, 0.49, h * 0.55, 0.045, RAMP.wood[1]);
    k.cyl(w * 0.7, 0.47, h * 0.38, 0.04, 0.1, C.metal);
    k.cyl(w - 0.4, 0.47, h * 0.62, 0.022, 0.1, C.cloth); k.flame(w - 0.4, 0.57, h * 0.62, 0.028);
  },
  bookshelf(k: Loose, w: Loose, h: Loose) {
    const z0 = 0.3, z1 = 0.8, r = prng(41), cols = [C.red, C.bookBlue, C.bookGold, C.bookPurple, C.greenD, C.cloth, C.woodL];
    k.box(0.04, 0.06, z0, w - 0.08, 1.4, 0.03, C.shelfBack);
    k.box(0.02, 0, z0, 0.07, 1.5, z1 - z0, C.woodD); k.box(w - 0.09, 0, z0, 0.07, 1.5, z1 - z0, C.woodD);
    k.box(0.0, 1.5, z0 - 0.02, w, 0.07, z1 - z0 + 0.05, C.woodL);
    const boards = [0, 0.38, 0.76, 1.14, 1.45];
    for (const y of boards) k.box(0.04, y, z0, w - 0.08, y === 0 || y === 1.45 ? 0.06 : 0.05, z1 - z0, C.wood);
    for (let i = 0; i < 4; i++) {
      const base = boards[i] + (i === 0 ? 0.06 : 0.05), room = boards[i + 1] - base - 0.03; let x = 0.14;
      while (x < w - 0.2) {
        if (r() < 0.12) { x += 0.12; continue; }
        const bw = 0.1 + r() * 0.13, bh = room * (0.62 + r() * 0.36), d = 0.3 + r() * 0.12, col = cols[Math.floor(r() * cols.length)];
        if (x + bw > w - 0.16) break;
        k.box(x, base, z1 - d - 0.015, bw - 0.01, bh, d, col);
        k.box(x + 0.01, base + bh * 0.55, z1 - 0.018, bw - 0.03, 0.02, 0.006, C.gold);
        x += bw;
      }
      if (i === 1 || i === 3) { const m = k.box(w - 0.38, base, z1 - 0.34, 0.07, room * 0.8, 0.3, cols[(i + 2) % cols.length]); m.rotation.z = -0.22; m.position.x += 0.04; }
    }
  },
  brazier(k: Loose) {
    for (const a of [0.3, 2.4, 4.5]) { const sx = Math.sin(a), sz = Math.cos(a); k.rod(0.5 + sx * 0.23, 0, 0.5 + sz * 0.23, 0.5 + sx * 0.1, 0.42, 0.5 + sz * 0.1, 0.024, C.iron); k.ball(0.5 + sx * 0.23, 0.02, 0.5 + sz * 0.23, 0.035, C.iron); }
    k.mesh(GEO.hoop, C.iron, 0.5, 0.17, 0.5, 0.16, 0.2, 0.16);
    k.lathe(0.5, 0.4, 0.5, [[0.08, 0], [0.18, 0.04], [0.27, 0.13], [0.31, 0.2], [0.285, 0.2], [0.24, 0.12], [0.14, 0.07], [0, 0.06]], C.iron, { ds: true });
    k.mesh(GEO.hoop, C.metal, 0.5, 0.6, 0.5, 0.3, 0.4, 0.3);
    k.mesh(GEO.ball, 0xff5a1e, 0.5, 0.6, 0.5, 0.24, 0.09, 0.24, { emissive: 0.9 });
    k.mesh(GEO.rock, 0xd9481a, 0.4, 0.66, 0.46, 0.07, 0.05, 0.06, { emissive: 1.1 }); k.mesh(GEO.rock, 0xffa033, 0.6, 0.66, 0.56, 0.06, 0.045, 0.06, { emissive: 1.2 });
    k.flame(0.5, 0.64, 0.5, 0.2); k.flame(0.4, 0.64, 0.57, 0.12); k.flame(0.6, 0.64, 0.43, 0.13);
  },
  altar(k: Loose, w: Loose, h: Loose) {
    const S = RAMP.stone;
    k.box(0.1, 0, 0.14, w - 0.2, 0.1, h - 0.28, S[3]); k.box(0.17, 0.1, 0.2, w - 0.34, 0.34, h - 0.4, S[2]);
    for (const x of [0.3, w - 0.82]) k.box(x, 0.17, h - 0.2, 0.52, 0.22, 0.014, S[3]);
    k.box(0.12, 0.44, 0.16, w - 0.24, 0.07, h - 0.32, S[1]);
    k.box(w / 2 - 0.3, 0.512, 0.2, 0.6, 0.012, h - 0.4, C.red);
    k.box(w / 2 - 0.3, 0.34, h - 0.17, 0.6, 0.18, 0.014, C.red); k.box(w / 2 - 0.3, 0.34, h - 0.172, 0.6, 0.025, 0.016, C.gold);
    k.box(w / 2 - 0.3, 0.34, 0.156, 0.6, 0.18, 0.014, C.red);
    for (const x of [0.42, w - 0.42]) { k.cyl(x, 0.512, 0.5, 0.055, 0.02, C.gold); k.cyl(x, 0.532, 0.5, 0.02, 0.14, C.gold); k.cyl(x, 0.672, 0.5, 0.03, 0.13, C.cloth); k.flame(x, 0.8, 0.5, 0.035); }
    k.lathe(w / 2, 0.512, 0.5, [[0, 0], [0.05, 0], [0.02, 0.03], [0.02, 0.07], [0.065, 0.13], [0.055, 0.14], [0, 0.12]], C.gold, { ds: true });
  },
  tree(k: Loose) {
    k.lathe(0.5, 0, 0.5, [[0, 0], [0.18, 0], [0.12, 0.1], [0.09, 0.3], [0.075, 0.7], [0.065, 1.1], [0, 1.1]], C.woodD);
    k.rod(0.5, 0.8, 0.5, 0.3, 1.25, 0.42, 0.04, C.woodD); k.rod(0.5, 0.9, 0.5, 0.72, 1.3, 0.6, 0.04, C.woodD);
    const G = [C.greenD, C.green, C.greenL];
    for (const [x, y, z, s, c, sd] of [[0.5, 1.5, 0.5, 0.5, 1, 3], [0.24, 1.28, 0.44, 0.34, 0, 5], [0.77, 1.3, 0.57, 0.36, 0, 8], [0.46, 1.28, 0.8, 0.3, 0, 12], [0.54, 1.34, 0.2, 0.3, 0, 14], [0.4, 1.86, 0.45, 0.3, 2, 16], [0.67, 1.76, 0.6, 0.26, 2, 21], [0.55, 1.98, 0.5, 0.2, 2, 9]]) k.mesh(lumpy(sd, 1), G[c], x, y, z, s, s * 0.82, s, { facet: true });
  },
  boulder(k: Loose, w: Loose, h: Loose) {
    const S = RAMP.stone;
    k.mesh(lumpy(3, 1), S[2], 1.0, 0.52, 1.0, 0.86, 0.62, 0.78, { facet: true });
    k.mesh(lumpy(7, 1), S[1], 0.5, 0.28, 1.5, 0.44, 0.33, 0.4, { facet: true });
    k.mesh(lumpy(11, 1), S[3], 1.55, 0.24, 0.5, 0.38, 0.27, 0.34, { facet: true });
    k.mesh(lumpy(19, 1), S[3], 1.6, 0.14, 1.6, 0.2, 0.14, 0.18, { facet: true });
    k.mesh(lumpy(23, 1), S[1], 0.28, 0.1, 0.5, 0.14, 0.1, 0.13, { facet: true });
    k.mesh(lumpy(29, 0), C.greenD, 0.85, 1.0, 0.92, 0.34, 0.09, 0.28, { facet: true });
    k.mesh(lumpy(31, 0), C.green, 0.4, 0.55, 1.78, 0.2, 0.06, 0.16, { facet: true });
  },
  well(k: Loose) {
    const S = RAMP.stone;
    k.lathe(0.5, 0, 0.5, [[0.23, 0], [0.35, 0], [0.35, 0.14], [0.362, 0.14], [0.362, 0.3], [0.35, 0.3], [0.35, 0.44], [0.385, 0.46], [0.385, 0.52], [0.23, 0.52], [0.23, 0.2]], S[2], { ds: true });
    k.cyl(0.5, 0.3, 0.5, 0.23, 0.012, 0x2c5a80, { r: 0.1, m: 0.2 });
    for (const x of [0.04, 0.9]) k.box(x, 0, 0.46, 0.06, 1.02, 0.08, C.woodD);
    k.box(0.0, 0.97, 0.45, 1.0, 0.07, 0.1, C.wood);
    k.rod(0.06, 0.8, 0.5, 0.94, 0.8, 0.5, 0.035, C.woodD); k.rod(0.9, 0.8, 0.5, 0.94, 0.62, 0.58, 0.015, C.iron);
    for (const sgn of [-1, 1]) { const m = k.mesh(GEO.box, C.woodL, 0.5 + sgn * 0.165, 1.23, 0.5, 0.5, 0.035, 0.62); m.rotation.z = -sgn * 0.85; }
    k.box(0.44, 1.41, 0.17, 0.12, 0.04, 0.66, C.woodD);
    k.rod(0.5, 0.8, 0.5, 0.5, 0.46, 0.5, 0.008, C.rope); k.cyl(0.5, 0.34, 0.5, 0.07, 0.1, C.wood); k.mesh(GEO.hoop, C.iron, 0.5, 0.43, 0.5, 0.072, 0.1, 0.072);
  },
  /* Furniture, batch M1. Front is +z, like the bookshelf's spines and the chest's latch. Colours come from each object's 2D icon and first-person sprite.
     Small details ({ small: true }) cast no sun shadow: it halves their draw calls and the soft contact shadow under the piece already grounds it. { low: true } picks the cheaper geometry. */
  round_table(k: Loose, w: Loose, h: Loose) {
    const cx = w / 2, cz = h / 2, r = Math.min(w, h) / 2 - 0.1;
    k.cyl(cx, 0.4, cz, r, 0.07, C.wood); k.cyl(cx, 0.33, cz, r - 0.18, 0.07, C.woodD);
    k.cyl(cx, 0.04, cz, 0.13, 0.3, C.woodD); k.cyl(cx, 0, cz, 0.38, 0.05, C.woodD);
    k.mesh(GEO.lowhoop, RAMP.wood[1], cx, 0.472, cz, r - 0.22, r - 0.22, r - 0.22, { small: true }); k.cyl(cx, 0.47, cz, 0.26, 0.012, C.cloth, { small: true });
  },
  stool(k: Loose) {
    k.cyl(0.5, 0.27, 0.5, 0.22, 0.05, C.wood);
    for (const a of [0.4, 2.5, 4.6]) { const sx = Math.sin(a), sz = Math.cos(a); k.rod(0.5 + sx * 0.12, 0.28, 0.5 + sz * 0.12, 0.5 + sx * 0.19, 0, 0.5 + sz * 0.19, 0.03, C.woodD, { low: true, small: true }); }
  },
  desk(k: Loose, w: Loose, h: Loose) {
    k.box(0.04, 0.42, 0.1, w - 0.08, 0.06, h - 0.2, C.woodD);
    k.box(0.1, 0, 0.14, 0.62, 0.42, h - 0.28, C.wood); k.box(w - 0.18, 0, 0.14, 0.08, 0.42, h - 0.28, C.woodD);
    k.box(0.32, 0.12, h - 0.14, 0.18, 0.03, 0.03, C.gold, { small: true }); k.box(0.32, 0.28, h - 0.14, 0.18, 0.03, 0.03, C.gold, { small: true });
    k.box(w * 0.4, 0.48, 0.28, 0.36, 0.006, h - 0.56, C.cloth, { flat: true }); k.cyl(w - 0.34, 0.48, h / 2 - 0.06, 0.04, 0.09, C.dark, { low: true, small: true });
  },
  wardrobe(k: Loose, w: Loose, h: Loose) {
    k.box(0.06, 0, 0.18, w - 0.12, 0.08, 0.64, C.woodD); k.box(0.1, 0.08, 0.22, w - 0.2, 1.3, 0.56, C.woodD); k.box(0.04, 1.38, 0.16, w - 0.08, 0.08, 0.68, C.wood);
    k.box(w / 2 - 0.012, 0.1, 0.78, 0.024, 1.26, 0.012, C.shelfBack, { small: true });
    for (const x of [w / 2 - 0.8, w / 2 + 0.1]) k.box(x, 0.28, 0.78, 0.7, 1.0, 0.012, RAMP.wood[3], { small: true });
    for (const x of [w / 2 - 0.13, w / 2 + 0.08]) k.box(x, 0.7, 0.79, 0.05, 0.1, 0.04, C.gold, { small: true });
  },
  cupboard(k: Loose) {
    k.box(0.1, 0, 0.14, 0.8, 1.2, 0.72, C.wood); k.box(0.06, 1.2, 0.1, 0.88, 0.06, 0.8, C.woodL); k.box(0.16, 0.1, 0.86, 0.68, 1.0, 0.012, C.shelfBack, { small: true });
    for (const y of [0.4, 0.72]) k.box(0.15, y, 0.86, 0.7, 0.04, 0.06, C.woodL);
    for (const [x, y, col] of [[0.3, 0.44, 0x6fa8e0], [0.58, 0.44, 0xd06f6f], [0.42, 0.76, 0x8fd08a], [0.66, 0.76, C.gold]]) k.cyl(x, y, 0.89, 0.07, 0.14, col, { low: true, small: true });
  },
  fireplace(k: Loose, w: Loose, h: Loose) { // the fire sits at the footprint centre, where the pooled light and the embers are
    const S = RAMP.stone, cx = w / 2;
    k.box(0.04, 0, 0.05, 0.38, 0.82, 0.7, S[3]); k.box(w - 0.42, 0, 0.05, 0.38, 0.82, 0.7, S[3]); k.box(0.42, 0, 0.05, w - 0.84, 0.8, 0.1, 0x1c100a, { small: true });
    k.box(0.04, 0.82, 0.05, w - 0.08, 0.38, 0.7, S[3]); k.box(0, 1.2, 0.02, w, 0.08, 0.78, S[2]); k.box(0.1, 0, 0.75, w - 0.2, 0.05, 0.2, S[2], { small: true });
    k.rod(cx - 0.42, 0.09, h / 2 - 0.1, cx + 0.42, 0.09, h / 2 - 0.06, 0.05, C.woodD, { low: true, small: true });
    k.mesh(GEO.lowball, 0xd9481a, cx, 0.05, h / 2, 0.34, 0.07, 0.22, { emissive: 0.9, flat: true }); k.flame(cx, 0.08, h / 2, 0.17);
  },
  cauldron(k: Loose) { // slimmed 2026-12-13 for crowded crypts: a closed ten-sided pot (the brew sits on its lid), spike legs and half-ball bubbles, about 210 triangles instead of 650
    k.lathe(0.5, 0.1, 0.5, [[0, 0], [0.15, 0], [0.27, 0.08], [0.335, 0.2], [0.35, 0.36], [0.3, 0.36], [0.3, 0.28], [0, 0.28]], C.iron, { seg: 10 });
    { const d = k.mesh(GEO.disc, 0x5fae5a, 0.5, 0.385, 0.5, 0.29, 0.29, 0.29, { emissive: 0.35, small: true }); d.rotation.x = -Math.PI / 2; }
    for (const a of [0.5, 2.6, 4.7]) k.spike(0.5 + Math.sin(a) * 0.2, 0.14, 0.5 + Math.cos(a) * 0.2, 0.5 + Math.sin(a) * 0.27, 0, 0.5 + Math.cos(a) * 0.27, 0.04, C.iron, { thin: true, small: true });
    k.mesh(GEO.dome, 0xa8e08f, 0.42, 0.385, 0.46, 0.04, 0.04, 0.04, { emissive: 0.5, small: true }); k.mesh(GEO.dome, 0xa8e08f, 0.6, 0.385, 0.56, 0.03, 0.03, 0.03, { emissive: 0.5, small: true });
  },
  keg_rack(k: Loose, w: Loose) {
    const n = Math.max(1, Math.round(w));
    k.box(0.04, 0, 0.18, w - 0.08, 0.12, 0.64, C.woodD);
    for (let i = 0; i < n; i++) {
      const x = w / n * (i + 0.5), keg = k.lathe(x, 0.44, 0.5, [[0, -0.3], [0.2, -0.3], [0.27, -0.24], [0.31, -0.12], [0.32, 0], [0.31, 0.12], [0.27, 0.24], [0.2, 0.3], [0, 0.3]], C.wood); keg.rotation.x = Math.PI / 2;
      for (const dz of [-0.2, 0.2]) { const b = k.mesh(GEO.lowhoop, C.iron, x, 0.44, 0.5 + dz, 0.29, 0.4, 0.29, { small: true }); b.rotation.x = Math.PI / 2; }
    }
  },
  weapon_rack(k: Loose, w: Loose) {
    for (const x of [0.08, w - 0.14]) k.box(x, 0, 0.44, 0.06, 1.0, 0.12, C.woodD);
    k.box(0.04, 0.84, 0.46, w - 0.08, 0.07, 0.08, C.woodD); k.box(0.04, 0.2, 0.46, w - 0.08, 0.07, 0.08, C.woodD); k.box(0.2, 0.5, 0.465, w - 0.4, 0.035, 0.07, C.gold, { small: true });
    [1.05, 0.9, 1.0, 0.85].forEach((top, i) => { const x = 0.3 + i * (w - 0.6) / 3; k.rod(x, 0.08, 0.5, x + 0.03, top, 0.5, 0.022, C.metal, { low: true, small: true }); });
  },
  armor_stand(k: Loose) {
    k.cyl(0.5, 0, 0.5, 0.24, 0.05, C.woodD, { low: true }); k.cyl(0.5, 0.05, 0.5, 0.03, 0.75, C.woodD, { low: true, small: true });
    k.cyl(0.5, 0.42, 0.5, 0.17, 0.14, C.metal, { low: true }); k.mesh(GEO.lowball, C.metal, 0.5, 0.78, 0.5, 0.2, 0.26, 0.14);
    for (const x of [0.25, 0.75]) k.ball(x, 0.97, 0.5, 0.09, C.metal, { low: true });
    k.ball(0.5, 1.14, 0.5, 0.1, C.iron, { low: true, small: true }); k.box(0.485, 1.18, 0.4, 0.03, 0.08, 0.2, C.red, { small: true });
  },
  workbench(k: Loose, w: Loose, h: Loose) {
    k.box(0.02, 0.42, 0.14, w - 0.04, 0.07, h - 0.28, C.wood);
    for (const x of [0.1, w - 0.18]) k.box(x, 0, 0.18, 0.08, 0.42, h - 0.36, C.woodD);
    k.box(0.1, 0.12, 0.42, w - 0.2, 0.04, 0.16, C.woodD); k.box(0.22, 0.49, 0.18, 0.2, 0.1, 0.16, C.metal, { small: true });
    k.rod(w - 0.95, 0.52, 0.6, w - 0.5, 0.52, 0.66, 0.025, C.woodD, { low: true, small: true }); k.box(w - 0.56, 0.5, 0.58, 0.14, 0.09, 0.12, C.iron, { small: true });
  },
  bunk_bed(k: Loose, w: Loose, h: Loose) {
    for (const x of [0.06, w - 0.14]) for (const z of [0.06, h - 0.14]) k.box(x, 0, z, 0.08, 1.2, 0.08, C.woodD);
    for (const y of [0.22, 0.7]) { k.box(0.1, y, 0.1, w - 0.2, 0.06, h - 0.2, C.woodD); k.box(0.14, y + 0.06, 0.14, w - 0.28, 0.1, h - 0.28, 0x5a7fa8); k.box(0.2, y + 0.16, 0.16, w - 0.4, 0.05, 0.3, C.cloth, { small: true }); }
  },
  bedroll(k: Loose, w: Loose, h: Loose) {
    k.box(0.2, 0, 0.12, w - 0.4, 0.07, h - 0.24, 0x8a6f4a, { small: true }); k.box(0.22, 0.07, 0.14, w - 0.44, 0.04, 0.34, C.cloth, { small: true });
    const roll = k.cyl(0.5, 0.12 - 0.28, h - 0.34, 0.1, 0.56, 0x8a6f4a, { low: true, small: true }); roll.rotation.z = Math.PI / 2; k.box(0.44, 0, h - 0.4, 0.12, 0.23, 0.04, C.woodD, { small: true });
  },
  sacks(k: Loose) {
    for (const [x, y, z, rx, ry, rz] of [[0.33, 0.21, 0.4, 0.24, 0.21, 0.2], [0.68, 0.2, 0.5, 0.2, 0.19, 0.19], [0.48, 0.46, 0.36, 0.19, 0.17, 0.17]]) { k.mesh(GEO.lowball, C.sand, x, y, z, rx, ry, rz); k.cyl(x, y + ry - 0.03, z, 0.035, 0.06, C.woodD, { low: true, small: true }); }
  },
  urn(k: Loose) { // slimmed 2026-12-13: crypts hold urns by the dozen, so this is an eight-sided closed pot with one band and a dark mouth, about 140 triangles instead of 680
    k.lathe(0.5, 0, 0.5, [[0.13, 0], [0.24, 0.14], [0.29, 0.3], [0.21, 0.49], [0.13, 0.6], [0.2, 0.68], [0, 0.68]], 0xb0683c, { seg: 8 });
    k.cyl(0.5, 0.275, 0.5, 0.3, 0.05, 0x7a4020, { low: true, small: true });
    { const d = k.mesh(GEO.disc, 0x2a1a12, 0.5, 0.683, 0.5, 0.13, 0.13, 0.13, { small: true }); d.rotation.x = -Math.PI / 2; }
  },
  coffin(k: Loose, w: Loose, h: Loose) {
    k.mesh(GEO.coffin, C.woodD, w / 2, 0, h / 2, w, 0.26, h - 0.12); k.mesh(GEO.coffin, C.wood, w / 2, 0.26, h / 2, w * 0.92, 0.06, h - 0.2);
    k.box(w / 2 - 0.025, 0.32, 0.3, 0.05, 0.015, h * 0.4, C.woodL, { small: true }); k.box(w / 2 - 0.16, 0.32, 0.5, 0.32, 0.015, 0.05, C.woodL, { small: true });
  },
  sarcophagus(k: Loose, w: Loose, h: Loose) {
    const S = RAMP.stone;
    k.box(0.1, 0, 0.06, w - 0.2, 0.34, h - 0.12, S[2]); k.box(0.06, 0.34, 0.03, w - 0.12, 0.1, h - 0.06, S[3]);
    k.box(0.22, 0.44, 0.2, w - 0.44, 0.07, h - 0.4, C.sand, { small: true }); k.mesh(GEO.dome, 0xe6dfce, w / 2, 0.51, 0.34, 0.11, 0.12, 0.11, { small: true }); // the effigy: a slab and a head (slimmed 2026-12-13: the head is a half ball and the hands strip is gone, one draw fewer)
  },
  lectern(k: Loose) {
    k.box(0.28, 0, 0.28, 0.44, 0.06, 0.44, C.woodD); k.box(0.44, 0.06, 0.44, 0.12, 0.62, 0.12, C.woodD);
    const tilt = (y?: Loose, z?: Loose, sx?: Loose, sy?: Loose, sz?: Loose, col?: Loose, o?: Loose) => { const m = k.mesh(GEO.box, col, 0.5, y, z, sx, sy, sz, o); m.rotation.x = 0.4; return m; };
    tilt(0.8, 0.5, 0.6, 0.05, 0.5, C.wood); tilt(0.834, 0.514, 0.46, 0.02, 0.34, C.cloth, { small: true }); tilt(0.731, 0.742, 0.6, 0.05, 0.025, C.woodD, { small: true });
  },
  alchemy_table(k: Loose, w: Loose, h: Loose) {
    const flask = lathe([[0.06, 0], [0.105, 0.05], [0.1, 0.12], [0.045, 0.2], [0.04, 0.3], [0, 0.31]], 8); // slimmed 2026-12-13: eight sides and a closed top, 80 triangles a flask instead of 288
    k.box(0.04, 0.46, 0.14, w - 0.08, 0.06, h - 0.28, C.wood);
    for (const x of [0.12, w - 0.2]) k.box(x, 0, 0.2, 0.08, 0.46, h - 0.4, C.woodD);
    for (const [x, z, s, col] of [[0.38, 0.5, 1, 0x6fd08a], [0.74, 0.42, 0.75, 0xd06fb8], [w - 0.72, 0.56, 0.95, 0x6fa8e0]]) k.mesh(flask, col, x, 0.52, z, s, s, s, { emissive: 0.35, small: true });
    k.box(w - 0.52, 0.52, 0.3, 0.28, 0.006, 0.36, C.cloth, { flat: true });
  },
  cage(k: Loose) {
    k.box(0.1, 0, 0.1, 0.8, 0.06, 0.8, C.iron); k.box(0.1, 1.2, 0.1, 0.8, 0.06, 0.8, C.iron);
    for (const [x, z] of [[0.13, 0.13], [0.87, 0.13], [0.13, 0.87], [0.87, 0.87], [0.5, 0.13], [0.5, 0.87]]) k.cyl(x, 0.06, z, 0.03, 1.14, C.metal, { low: true, small: true });
  },
  /* Structures and furnishings, batch M2. Front is +z. Long pieces (fence, hedge, palisade, bridge) fill their whole footprint and keep their rhythm of posts, bumps, logs and planks at a fixed spacing,
     so two of them placed end to end read as one longer run. Colours come from each object's 2D icon and first-person sprite. */
  pedestal(k: Loose) {
    const S = RAMP.stone;
    k.box(0.14, 0, 0.14, 0.72, 0.1, 0.72, S[3]); k.box(0.2, 0.1, 0.2, 0.6, 0.06, 0.6, S[2]); k.box(0.3, 0.16, 0.3, 0.4, 0.42, 0.4, S[2]);
    k.box(0.16, 0.58, 0.16, 0.68, 0.1, 0.68, S[1]); k.box(0.3, 0.68, 0.3, 0.4, 0.012, 0.4, C.sand, { small: true });
  },
  lever(k: Loose) {
    k.box(0.26, 0, 0.32, 0.48, 0.24, 0.34, C.iron); k.box(0.34, 0.24, 0.38, 0.32, 0.04, 0.22, C.metal, { small: true });
    k.ball(0.5, 0.3, 0.5, 0.055, C.metal, { low: true, small: true });
    k.rod(0.5, 0.3, 0.5, 0.74, 0.74, 0.34, 0.035, C.woodD, { low: true, small: true }); k.ball(0.74, 0.76, 0.34, 0.075, C.red, { low: true, small: true });
  },
  shackles(k: Loose) {
    k.cyl(0.5, 0, 0.14, 0.09, 0.04, C.iron, { low: true, small: true });
    k.rod(0.5, 0.05, 0.14, 0.33, 0.05, 0.56, 0.03, C.metal, { low: true, small: true }); k.rod(0.5, 0.05, 0.14, 0.67, 0.05, 0.56, 0.03, C.metal, { low: true, small: true });
    for (const x of [0.31, 0.69]) k.mesh(GEO.band, C.iron, x, 0.05, 0.66, 0.15, 0.15, 0.15, { small: true });
  },
  treasure_pile(k: Loose) {
    const G = { r: 0.4, m: 0.35, facet: true }, coin = { low: true, small: true, r: 0.4, m: 0.35 };
    k.mesh(lumpy(5, 1), C.gold, 0.5, 0.09, 0.5, 0.36, 0.17, 0.32, G); k.mesh(lumpy(13, 1), 0xeebf45, 0.36, 0.12, 0.38, 0.18, 0.13, 0.16, G);
    k.cyl(0.74, 0, 0.7, 0.09, 0.09, 0xffe391, coin); k.cyl(0.26, 0, 0.74, 0.08, 0.06, 0xffe391, coin); k.cyl(0.66, 0, 0.82, 0.08, 0.03, 0xffe391, coin);
    k.mesh(GEO.gem, 0xd9435a, 0.52, 0.28, 0.5, 0.09, 0.12, 0.09, { small: true, r: 0.3 }); k.mesh(GEO.gem, 0x6fa8e0, 0.66, 0.2, 0.62, 0.07, 0.09, 0.07, { small: true, r: 0.3 });
  },
  fountain(k: Loose, w: Loose, h: Loose) {
    const S = RAMP.stone, cx = w / 2, cz = h / 2, R = Math.min(w, h) / 2 - 0.1, WAT = 0x6fb4e0;
    k.lathe(cx, 0, cz, [[0, 0], [R - 0.12, 0], [R, 0.08], [R + 0.01, 0.4], [R + 0.04, 0.46], [R - 0.06, 0.48], [R - 0.12, 0.44], [R - 0.12, 0.3]], S[2], { ds: true });
    k.cyl(cx, 0.32, cz, R - 0.12, 0.012, WAT, { r: 0.1, m: 0.2 });
    k.cyl(cx, 0.3, cz, 0.13, 0.55, S[3], { low: true });
    k.lathe(cx, 0.8, cz, [[0, 0], [0.12, 0], [0.3, 0.1], [0.36, 0.22], [0.32, 0.22], [0.27, 0.12], [0, 0.08]], S[2], { ds: true });
    k.cyl(cx, 0.9, cz, 0.28, 0.01, WAT, { r: 0.1, m: 0.2, low: true, small: true });
    k.cyl(cx, 0.9, cz, 0.04, 0.3, 0xd8f0ff, { low: true, small: true }); k.ball(cx, 1.2, cz, 0.06, 0xd8f0ff, { low: true, small: true });
  },
  pillar(k: Loose) {
    const S = RAMP.stone;
    k.box(0.12, 0, 0.12, 0.76, 0.1, 0.76, S[3]); k.cyl(0.5, 0.1, 0.5, 0.34, 0.1, S[2]); k.cyl(0.5, 0.2, 0.5, 0.26, 1.3, S[2]);
    k.cyl(0.5, 1.5, 0.5, 0.33, 0.08, S[2]); k.box(0.1, 1.58, 0.1, 0.8, 0.12, 0.8, S[3]);
  },
  obelisk(k: Loose) {
    const S = RAMP.stone, F = { facet: true, small: true }; // the two rocks at the foot share one lump and one colour, and cast no sun shadow, so a map of many standing stones draws few calls
    const m = k.mesh(lumpy(7, 1), S[2], 0.5, 0.8, 0.5, 0.3, 0.8, 0.22, { facet: true }); m.rotation.y = 0.5;
    k.mesh(lumpy(11, 0), S[3], 0.5, 0.06, 0.74, 0.17, 0.1, 0.13, F); k.mesh(lumpy(11, 0), S[3], 0.7, 0.07, 0.36, 0.14, 0.09, 0.14, F);
    for (const y of [0.6, 0.86]) k.box(0.44, y, 0.67, 0.12, 0.025, 0.02, S[4], { small: true });
    k.box(0.495, 0.7, 0.67, 0.025, 0.1, 0.02, S[4], { small: true });
  },
  gravestone(k: Loose) {
    const S = RAMP.stone;
    k.box(0.14, 0, 0.12, 0.72, 0.07, 0.4, S[2]); k.box(0.24, 0.07, 0.19, 0.52, 0.4, 0.14, S[2]);
    const d = k.mesh(GEO.lowhalfX, S[2], 0.5, 0.47, 0.26, 0.14, 0.26, 0.26); d.rotation.y = Math.PI / 2;
    k.mesh(lumpy(17, 0), 0x6a5a44, 0.5, 0.03, 0.72, 0.3, 0.09, 0.2, { facet: true, small: true });
    k.box(0.475, 0.28, 0.335, 0.05, 0.3, 0.02, S[4], { small: true }); k.box(0.4, 0.45, 0.335, 0.2, 0.05, 0.02, S[4], { small: true });
  },
  fence(k: Loose, w: Loose, h: Loose) {
    const n = Math.max(1, Math.round(w)), zc = h / 2;
    k.box(0, 0.44, zc - 0.03, w, 0.07, 0.06, C.wood); k.box(0, 0.2, zc - 0.03, w, 0.07, 0.06, C.wood);
    for (let i = 0; i < n; i++) { const x = (i + 0.5) * w / n; k.box(x - 0.06, 0, zc - 0.07, 0.12, 0.6, 0.14, C.woodD); k.box(x - 0.075, 0.6, zc - 0.085, 0.15, 0.04, 0.17, C.woodD); }
  },
  hedge(k: Loose, w: Loose, h: Loose) {
    const zc = h / 2, n = Math.max(1, Math.round(w * 2));
    k.box(0, 0, zc - 0.28, w, 0.55, 0.56, C.greenD);
    k.mesh(GEO.halfX, C.greenD, w / 2, 0.55, zc, w, 0.3, 0.28);
    for (let i = 0; i < n; i++) { const dz = (i % 2 ? 0.1 : -0.1); k.ball((i + 0.5) * w / n, 0.76 + (i % 2) * 0.03, zc + dz, 0.17, i % 2 ? C.green : C.greenL, { low: true, small: true }); }
  },
  palisade(k: Loose, w: Loose, h: Loose) {
    const n = Math.max(1, Math.round(w * 3)), zc = h / 2, tall = [[0, 0], [0.16, 0], [0.17, 0.03], [0.17, 1.34], [0.1, 1.5], [0, 1.64]], short = [[0, 0], [0.16, 0], [0.17, 0.03], [0.17, 1.26], [0.1, 1.42], [0, 1.56]];
    for (let i = 0; i < n; i++) k.lathe((i + 0.5) * w / n, 0, zc, i % 3 === 1 ? short : tall, i % 2 ? RAMP.wood[3] : C.woodD);
    for (const y of [0.4, 1.0]) k.box(0, y, zc - 0.19, w, 0.07, 0.38, C.iron, { small: true });
  },
  bridge(k: Loose, w: Loose, h: Loose) {
    const n = Math.max(1, Math.round(h * 2)), pl = h / n;
    for (let i = 0; i < n; i++) k.box(0.1, 0.03, i * pl + 0.012, w - 0.2, 0.05, pl - 0.024, i % 2 ? C.woodL : C.wood, { small: true });
    for (const x of [0.08, w - 0.16]) k.box(x, 0, 0, 0.08, 0.15, h, C.woodD, { small: true });
  },
  signpost(k: Loose) {
    k.cyl(0.4, 0, 0.5, 0.05, 1.12, C.woodD, { low: true }); k.ball(0.4, 1.14, 0.5, 0.065, C.woodD, { low: true, small: true });
    k.mesh(GEO.arrow, C.woodL, 0.66, 0.92, 0.5, 0.5, 0.2, 0.05, { small: true });
    k.mesh(lumpy(3, 1), RAMP.stone[2], 0.4, 0.03, 0.5, 0.17, 0.07, 0.16, { facet: true, small: true });
  },
  tent(k: Loose, w: Loose, h: Loose) {
    const cx = w / 2, cz = h / 2, hw = w / 2 - 0.12, rise = 1.2, len = h - 0.24, ang = Math.atan2(rise, hw), slant = Math.hypot(hw, rise);
    for (const s of [-1, 1]) { const p = k.mesh(GEO.box, s < 0 ? C.sand : 0x9c9585, cx + s * hw / 2, rise / 2 + 0.02, cz, slant, 0.04, len); p.rotation.z = -s * ang; }
    k.mesh(GEO.prism, C.sand, cx, 0, cz - len / 2 + 0.01, hw * 2, rise, 0.02, { small: true });
    k.mesh(GEO.prism, C.sand, cx, 0, cz + len / 2 - 0.01, hw * 2, rise, 0.02, { small: true });
    k.mesh(GEO.prism, 0x3a2c1c, cx, 0, cz + len / 2 + 0.005, 0.5, 0.78, 0.02, { small: true });
  },
  cart(k: Loose, w: Loose, h: Loose) {
    const bw = w - 0.54, bl = h - 0.76, wr = 0.28;
    for (const z of [1.18, h - 0.52]) for (const x of [0.22, w - 0.22]) { const m = k.cyl(x, wr - 0.05, z, wr, 0.1, C.woodD); m.rotation.z = Math.PI / 2; }
    k.box(0.27, 0.3, 0.6, bw, 0.06, bl, C.wood);
    k.box(0.27, 0.36, 0.6, 0.06, 0.26, bl, C.woodL); k.box(w - 0.33, 0.36, 0.6, 0.06, 0.26, bl, C.woodL); k.box(0.27, 0.36, 0.6 + bl - 0.06, bw, 0.26, 0.06, C.woodL);
    for (const x of [w / 2 - 0.3, w / 2 + 0.3]) k.rod(x, 0.34, 0.62, x, 0.1, 0.08, 0.035, C.woodD, { low: true, small: true });
  },
  hay_bale(k: Loose) {
    k.box(0.12, 0, 0.2, 0.76, 0.5, 0.6, 0xd4b85a);
    for (const x of [0.34, 0.62]) k.box(x, -0.005, 0.185, 0.045, 0.51, 0.63, 0xa08530, { small: true });
    const t = k.box(0.28, 0.5, 0.38, 0.3, 0.025, 0.04, 0xf0dc8a, { small: true }); t.rotation.y = 0.4; const u = k.box(0.5, 0.5, 0.55, 0.26, 0.025, 0.04, 0xf0dc8a, { small: true }); u.rotation.y = -0.5;
  },
  trough(k: Loose, w: Loose, h: Loose) {
    const zc = h / 2, tw = w - 0.12;
    for (const x of [0.12, w - 0.2]) k.box(x, 0, zc - 0.18, 0.08, 0.1, 0.36, C.woodD, { small: true });
    k.box(0.06, 0.1, zc - 0.24, tw, 0.05, 0.48, C.woodD);
    for (const z of [zc - 0.24, zc + 0.18]) k.box(0.06, 0.15, z, tw, 0.2, 0.06, C.woodD);
    for (const x of [0.06, w - 0.12]) k.box(x, 0.15, zc - 0.18, 0.06, 0.2, 0.36, C.woodD);
    k.box(0.12, 0.27, zc - 0.18, w - 0.24, 0.03, 0.36, 0x5d9ad0, { r: 0.1, m: 0.2, small: true });
  },
  scarecrow(k: Loose) {
    k.cyl(0.5, 0, 0.5, 0.04, 1.38, C.woodD, { low: true });
    k.rod(0.1, 1.02, 0.5, 0.9, 1.02, 0.5, 0.032, C.woodD, { low: true, small: true });
    k.box(0.33, 0.7, 0.42, 0.34, 0.42, 0.16, C.red);
    k.ball(0.5, 1.28, 0.5, 0.11, 0xd4b85a, { low: true });
    k.cone(0.5, 1.3, 0.5, 0.15, 0.17, 0x8a6c24, { small: true });
    for (const x of [0.1, 0.9]) k.cone(x, 0.9, 0.5, 0.045, 0.14, 0xd4b85a, { small: true });
  },
  hitching_post(k: Loose, w: Loose, h: Loose) {
    const zc = h / 2;
    for (const x of [0.22, w - 0.22]) k.cyl(x, 0, zc, 0.085, 0.64, C.woodD, { low: true });
    k.box(0.08, 0.44, zc - 0.045, w - 0.16, 0.09, 0.09, C.wood);
    k.mesh(GEO.ring, C.iron, w / 2, 0.34, zc + 0.06, 0.07, 0.07, 0.07, { small: true });
  },
  archery_target(k: Loose) {
    const th = 0.3, n = [0, Math.sin(th), Math.cos(th)], c = [0.5, 0.82, 0.5], ax = Math.PI / 2 - th;
    for (const [off, r, col] of [[0, 0.37, 0xd4b85a], [0.055, 0.33, C.cloth], [0.065, 0.24, C.red], [0.075, 0.14, C.cloth], [0.085, 0.06, C.gold]]) {
      const m = k.cyl(c[0] + n[0] * off, c[1] + n[1] * off, c[2] + n[2] * off, r, 0.04, col, { small: r < 0.33 }); m.rotation.x = ax; m.position.y -= 0.02;
    }
    { const rim = k.mesh(GEO.hoop, C.woodD, c[0] + n[0] * 0.03, c[1] + n[1] * 0.03, c[2] + n[2] * 0.03, 0.375, 0.5, 0.375, { small: true }); rim.rotation.x = ax; }
    for (const x of [0.3, 0.7]) k.rod(x, 0.82, 0.46, x + (x - 0.5) * 0.7, 0, 0.82, 0.03, C.woodD, { low: true, small: true });
    k.rod(0.5, 0.7, 0.4, 0.5, 0, 0.1, 0.03, C.woodD, { low: true, small: true });
  },
  /* Nature and yard, batch M3. Colours come from each object's 2D icon and first-person sprite. Forest, swamp, jungle and cave maps hold pines, dead trees, palms, bushes,
     mushrooms, stalagmites and reeds by the hundred, so those models use the low-poly geometries (lowcone, dome, leaf, rock) and few parts, and details cast no sun shadow ({ small: true }). */
  training_dummy(k: Loose) {
    const HAY = 0xd4b85a;
    k.box(0.25, 0, 0.36, 0.5, 0.05, 0.28, C.woodD); k.cyl(0.5, 0.05, 0.5, 0.045, 0.95, C.woodD, { low: true });
    k.box(0.1, 0.78, 0.46, 0.8, 0.07, 0.08, C.wood);
    k.cyl(0.5, 0.42, 0.5, 0.19, 0.5, HAY, { low: true }); k.ball(0.5, 1.12, 0.5, 0.115, HAY, { low: true });
    k.box(0.45, 0.6, 0.675, 0.1, 0.1, 0.03, C.red, { small: true });
  },
  ballista(k: Loose, w: Loose, h: Loose) {
    const cx = w / 2, zw = h * 0.6, WH = { low: true, small: true };
    k.box(cx - 0.12, 0.34, 0.36, 0.24, 0.13, h - 0.6, C.wood);
    k.rod(cx - 0.4, 0.3, zw, cx + 0.4, 0.3, zw, 0.035, C.iron, WH);
    for (const s of [-1, 1]) { const m = k.cyl(cx + s * 0.4, 0.3 - 0.04, zw, 0.3, 0.08, C.woodD, WH); m.rotation.z = Math.PI / 2; }
    for (const s of [-1, 1]) { k.rod(cx, 0.62, 0.5, cx + s * (cx - 0.2), 0.7, 0.72, 0.05, C.woodD, { low: true }); k.rod(cx + s * (cx - 0.2), 0.7, 0.72, cx, 0.52, h - 0.4, 0.012, C.rope, WH); }
    k.rod(cx, 0.52, 0.2, cx, 0.52, h - 0.4, 0.03, C.metal, WH); k.spike(cx, 0.52, 0.3, cx, 0.52, 0.04, 0.065, C.metal, { small: true });
  },
  mine_cart(k: Loose) {
    const W = { low: true, small: true };
    k.box(0.16, 0.14, 0.14, 0.68, 0.3, 0.72, C.iron); k.box(0.13, 0.42, 0.11, 0.74, 0.05, 0.78, 0x727983, { small: true });
    k.mesh(GEO.lowball, 0x6b5a48, 0.5, 0.45, 0.5, 0.29, 0.1, 0.31, { small: true }); k.mesh(GEO.lowball, RAMP.stone[2], 0.42, 0.52, 0.44, 0.1, 0.09, 0.1, { small: true });
    k.mesh(GEO.gem, C.gold, 0.58, 0.54, 0.36, 0.045, 0.055, 0.045, { small: true, r: 0.3, m: 0.35 });
    for (const x of [0.12, 0.88]) for (const z of [0.3, 0.7]) { const m = k.cyl(x, 0.1 - 0.03, z, 0.1, 0.06, 0x25282e, W); m.rotation.z = Math.PI / 2; }
  },
  ore_pile(k: Loose) {
    k.mesh(lumpy(31, 1), 0x34363d, 0.44, 0.19, 0.52, 0.4, 0.3, 0.34, { facet: true }); k.mesh(lumpy(37, 1), 0x5a5d66, 0.68, 0.13, 0.64, 0.24, 0.17, 0.22, { facet: true, small: true });
    for (const [x, y, z, r] of [[0.34, 0.38, 0.44, 0.065], [0.52, 0.34, 0.34, 0.05], [0.7, 0.28, 0.74, 0.065]]) k.mesh(GEO.gem, C.gold, x, y, z, r, r * 1.2, r, { small: true, r: 0.3, m: 0.35 });
  },
  totem(k: Loose) {
    k.cyl(0.5, 0, 0.5, 0.2, 1.55, C.woodD); k.box(0.08, 1.02, 0.42, 0.84, 0.1, 0.16, C.wood); k.box(0.3, 1.55, 0.3, 0.4, 0.06, 0.4, C.wood, { small: true });
    for (const y of [1.3, 0.5]) for (const x of [0.41, 0.59]) k.ball(x, y, 0.69, 0.05, C.cloth, { low: true, small: true });
    k.box(0.43, 0.76, 0.68, 0.14, 0.05, 0.03, C.red, { small: true });
  },
  shrine(k: Loose) {
    const S = RAMP.stone;
    k.box(0.25, 0, 0.25, 0.5, 0.42, 0.5, S[2]); k.box(0.17, 0.42, 0.2, 0.66, 0.4, 0.6, S[3]);
    k.mesh(GEO.prism, S[2], 0.5, 0.82, 0.5, 0.82, 0.3, 0.64, { small: true });
    k.box(0.36, 0.5, 0.8, 0.28, 0.26, 0.015, 0x1c100a, { small: true }); k.flame(0.5, 0.52, 0.83, 0.07);
  },
  basin(k: Loose) {
    const S = RAMP.stone;
    k.cyl(0.5, 0, 0.5, 0.32, 0.05, S[3], { low: true }); k.cyl(0.5, 0.05, 0.5, 0.11, 0.3, S[2], { low: true });
    k.lathe(0.5, 0.35, 0.5, [[0, 0], [0.1, 0], [0.26, 0.07], [0.33, 0.14], [0.36, 0.2], [0.31, 0.2], [0.25, 0.12], [0, 0.1]], S[2], { ds: true });
    k.cyl(0.5, 0.45, 0.5, 0.27, 0.012, 0x8fc8ea, { r: 0.1, m: 0.2, low: true, small: true });
  },
  pine_tree(k: Loose) {
    k.spike(0.5, 0, 0.5, 0.5, 0.55, 0.5, 0.08, C.woodD, { thin: true });
    k.spike(0.5, 0.25, 0.5, 0.5, 0.9, 0.5, 0.46, 0x1f5c2c); k.spike(0.5, 0.62, 0.5, 0.5, 1.28, 0.5, 0.34, 0x2a7038, { small: true }); k.spike(0.5, 1.0, 0.5, 0.5, 1.7, 0.5, 0.22, 0x36864a, { small: true });
  },
  dead_tree(k: Loose) {
    k.spike(0.5, 0, 0.5, 0.5, 1.65, 0.5, 0.1, C.woodD);
    const T = { thin: true }; k.spike(0.5, 0.7, 0.5, 0.2, 1.3, 0.38, 0.045, C.woodD, T); k.spike(0.5, 0.95, 0.5, 0.82, 1.45, 0.6, 0.04, C.woodD, T);
    k.spike(0.5, 0.5, 0.5, 0.76, 0.95, 0.34, 0.035, C.woodD, T); k.spike(0.5, 1.15, 0.5, 0.36, 1.6, 0.62, 0.03, C.woodD, T);
  },
  palm_tree(k: Loose) {
    k.spike(0.45, 0, 0.5, 0.55, 1.55, 0.5, 0.09, C.woodD);
    for (let i = 0; i < 5; i++) { const f = k.mesh(GEO.leaf, i % 2 ? C.green : C.greenL, 0.55, 1.5, 0.5, 0.62, 1, 0.36, { ds: true, small: true }); f.rotation.order = "YZX"; f.rotation.set(0, i * TAU / 5 + 0.3, -0.4 - 0.25 * (i % 2)); }
  },
  bush(k: Loose) {
    const F = { facet: true, small: true };
    // a faceted rock reaches down only 0.85 of its height scale, so each lower clump sits at 0.85 of its own to touch the floor (#179)
    k.mesh(GEO.rock, C.greenD, 0.36, 0.168, 0.46, 0.27, 0.2, 0.25, F); k.mesh(GEO.rock, C.greenD, 0.63, 0.185, 0.56, 0.25, 0.22, 0.24, F); k.mesh(GEO.rock, C.greenL, 0.48, 0.306, 0.38, 0.2, 0.17, 0.2, F);
  },
  stump(k: Loose) {
    k.cyl(0.5, 0, 0.5, 0.31, 0.12, C.woodD, { low: true }); k.cyl(0.5, 0.12, 0.5, 0.25, 0.22, C.woodD, { low: true });
    for (const [y, r, col] of [[0.342, 0.25, C.woodL], [0.346, 0.12, C.wood]]) { const d = k.mesh(GEO.disc, col, 0.5, y, 0.5, r, r, r, { small: true }); d.rotation.x = -Math.PI / 2; }
  },
  log(k: Loose, w: Loose, h: Loose) {
    const L = w - 0.4, cx = w / 2, cz = h / 2, R = 0.22, cap = (x?: Loose, r?: Loose, col?: Loose, dir?: Loose) => { const m = k.mesh(GEO.disc, col, x, R, cz, r, r, r, { small: true }); m.rotation.y = dir * Math.PI / 2; };
    const b = k.cyl(cx, R - L / 2, cz, R, L, C.woodD, { low: true }); b.rotation.z = Math.PI / 2;
    cap(0.2 - 0.004, R - 0.02, C.woodL, -1); cap(0.2 - 0.008, 0.1, C.wood, -1); cap(w - 0.2 + 0.004, R - 0.02, C.wood, 1);
    k.spike(cx + 0.2, R + 0.1, cz + 0.12, cx + 0.3, R + 0.34, cz + 0.2, 0.05, C.woodD, { small: true, thin: true });
  },
  stalagmite(k: Loose) {
    const S = RAMP.stone, F = { facet: true };
    k.spike(0.45, 0, 0.5, 0.45, 1.25, 0.5, 0.3, S[2], F); k.spike(0.74, 0, 0.6, 0.74, 0.7, 0.6, 0.17, S[3], { facet: true, small: true, thin: true }); k.spike(0.24, 0, 0.34, 0.24, 0.45, 0.34, 0.12, S[3], { facet: true, small: true, thin: true });
  },
  crystal(k: Loose) {
    const G = { emissive: 0.3, r: 0.25, m: 0.2, small: true };
    for (const [x, y, z, sx, sy, lean, col] of [[0.45, 0.55, 0.48, 0.2, 0.62, 0.08, 0x7fd6ff], [0.7, 0.38, 0.58, 0.15, 0.4, -0.28, 0x5fb4e0], [0.24, 0.28, 0.62, 0.12, 0.3, 0.32, 0x9fe0ff], [0.56, 0.16, 0.76, 0.09, 0.17, -0.1, 0x9fe0ff]]) { const m = k.mesh(GEO.gem, col, x, y, z, sx, sy, sx, G); m.rotation.z = lean; }
  },
  mushrooms(k: Loose) {
    const RED = 0xa8424a, cap = (x?: Loose, y?: Loose, z?: Loose, r?: Loose, col?: Loose) => k.mesh(GEO.dome, col, x, y, z, r, r * 0.75, r, { small: true, emissive: 0.15 }), dot = (x?: Loose, y?: Loose, z?: Loose) => k.mesh(GEO.gem, 0xf6f2e8, x, y, z, 0.035, 0.03, 0.035, { small: true });
    for (const [x, z, hh, r, col, stem] of [[0.38, 0.42, 0.32, 0.26, RED, 1], [0.68, 0.6, 0.12, 0.17, RED, 0], [0.4, 0.76, 0.16, 0.11, 0x8b55d6, 1]]) { if (stem) k.spike(x, 0, z, x, hh + 0.02, z, r * 0.25, C.cloth, { small: true, thin: true }); cap(x, hh, z, r, col); }
    dot(0.3, 0.43, 0.38); dot(0.46, 0.4, 0.5);
  },
  reeds(k: Loose) {
    const B = { small: true, thin: true };
    for (const [x, z, tx, tz, top] of [[0.2, 0.55, 0.16, 0.5, 0.78], [0.38, 0.68, 0.42, 0.64, 0.9], [0.58, 0.5, 0.56, 0.46, 0.66], [0.78, 0.66, 0.84, 0.62, 0.8]]) k.spike(x, 0, z, tx, top, tz, 0.035, C.green, B);
    for (const [x, y, z] of [[0.16, 0.62, 0.5], [0.42, 0.74, 0.64], [0.84, 0.64, 0.62]]) k.spike(x, y, z, x, y + 0.22, z, 0.055, 0x7a4f1c, B);
  },
  cactus(k: Loose) {
    const G = C.green, L = { low: true };
    k.cyl(0.5, 0, 0.5, 0.17, 1.0, G, L); k.mesh(GEO.dome, G, 0.5, 1.0, 0.5, 0.17, 0.17, 0.17);
    k.rod(0.5, 0.56, 0.5, 0.26, 0.56, 0.5, 0.075, G, L); k.cyl(0.26, 0.56 - 0.075, 0.5, 0.075, 0.5, G, L);
    k.rod(0.5, 0.4, 0.5, 0.75, 0.4, 0.5, 0.07, G, L); k.cyl(0.75, 0.4 - 0.07, 0.5, 0.07, 0.4, G, L);
    k.mesh(GEO.gem, 0xf5a6c8, 0.5, 1.2, 0.5, 0.06, 0.07, 0.06, { small: true });
  },
  ice_block(k: Loose) {
    const I = { r: 0.15, m: 0.1 }, b = k.mesh(GEO.box, 0xb5def0, 0.5, 0.42, 0.5, 0.64, 0.84, 0.6, I); b.rotation.y = 0.45;
    const t = k.mesh(GEO.box, 0xeaf7ff, 0.5, 0.85, 0.5, 0.5, 0.05, 0.46, { r: 0.15, m: 0.1, small: true }); t.rotation.y = 0.45;
    k.mesh(GEO.rock, 0xc0e6f6, 0.8, 0.2, 0.68, 0.19, 0.24, 0.17, { r: 0.15, m: 0.1, facet: true, small: true });
  },
  nest(k: Loose) {
    k.cyl(0.5, 0, 0.5, 0.3, 0.05, 0x7a4f1c, { low: true, small: true }); k.mesh(GEO.band, 0xb07a34, 0.5, 0.08, 0.5, 0.27, 0.27, 0.27, { small: true });
    for (const [x, z] of [[0.43, 0.46], [0.58, 0.45], [0.5, 0.58]]) k.mesh(GEO.lowball, C.cloth, x, 0.12, z, 0.07, 0.09, 0.07, { small: true });
  },
  /* Lights, shore pieces and hazards, batch M4. Each flame, wick or glow sits where the object's pooled light already is (LIGHTS), at the footprint centre.
     Hazards lie low enough to see over and gain no collision (BLOCKS is untouched). Colours come from each object's 2D icon, sprite and (for hazards) HAZ_TINT. */
  candles(k: Loose) { // the light is 0.75 up; the tallest wick is at about that height. Candles come by the dozen, so the wicks are static glowing tips.
    k.box(0.28, 0, 0.3, 0.44, 0.1, 0.4, C.iron);
    for (const [x, z, hh] of [[0.38, 0.42, 0.4], [0.62, 0.42, 0.33], [0.5, 0.6, 0.56]]) { k.box(x - 0.045, 0.1, z - 0.045, 0.09, hh, 0.09, C.cloth); k.spike(x, 0.1 + hh, z, x, 0.1 + hh + 0.1, z, 0.04, 0xffc24a, { thin: true, small: true, emissive: 1.4 }); }
  },
  street_lamp(k: Loose) { // the glass is centred on the light, 1.2 up
    k.cyl(0.5, 0, 0.5, 0.17, 0.07, C.iron, { low: true }); k.cyl(0.5, 0.07, 0.5, 0.04, 0.95, C.iron, { low: true });
    k.box(0.22, 0.9, 0.485, 0.56, 0.03, 0.03, C.iron); k.box(0.485, 0.9, 0.22, 0.03, 0.03, 0.56, C.iron);
    k.box(0.4, 1.02, 0.4, 0.2, 0.04, 0.2, C.iron); k.box(0.38, 1.06, 0.38, 0.24, 0.28, 0.24, 0xffe07a, { emissive: 1.3, small: true });
    k.box(0.36, 1.34, 0.36, 0.28, 0.04, 0.28, C.iron); k.spike(0.5, 1.38, 0.5, 0.5, 1.56, 0.5, 0.2, C.iron);
  },
  bonfire(k: Loose, w: Loose, h: Loose) { // logs leaning in on a ring of stones; the flames start 0.1 up and the light is 0.9 up
    const cx = w / 2, cz = h / 2;
    k.mesh(GEO.stones, C.stoneD, cx, 0, cz, 0.95, 1, 0.95);
    k.cyl(cx, 0, cz, 0.62, 0.07, 0xd9481a, { emissive: 0.9, small: true });
    for (let i = 0; i < 5; i++) { const a = i * TAU / 5 + 0.3, s = Math.sin(a), c = Math.cos(a); k.rod(cx + s * 0.8, 0.1, cz + c * 0.8, cx + s * 0.12, 0.5, cz + c * 0.12, 0.075, C.woodD, { low: true }); }
    k.flame(cx, 0.1, cz, 0.3); k.flame(cx + 0.24, 0.1, cz - 0.12, 0.16);
  },
  chandelier(k: Loose, w: Loose, h: Loose) { // hangs from the wall height on a chain; the ring is level with the light
    const cx = w / 2, cz = h / 2, Y = 1.45, SM = { low: true, small: true };
    k.mesh(GEO.hanger, C.iron, cx, Y, cz, 1, (WALL_H - Y) / 0.35, 1, { small: true }); // four chains to a plate at the ceiling: the cue that shows from above when furniture covers the shadow ring on the floor (#179)
    k.mesh(GEO.lowhoop, C.gold, cx, Y, cz, 0.5, 0.8, 0.5, { small: true }); // small: no shadow, because a hoop of radius 0.5 around the light sits on the point-light shadow camera's near plane (0.5) and clips dark patches onto the walls
    for (const a of [0.785, -0.785]) k.rod(cx + Math.cos(a) * 0.5, Y, cz + Math.sin(a) * 0.5, cx - Math.cos(a) * 0.5, Y, cz - Math.sin(a) * 0.5, 0.014, C.gold, SM);
    k.mesh(GEO.wicks, 0xffc24a, cx, Y + 0.03, cz, 0.5, 1, 0.5, { emissive: 1.4, small: true });
    k.flame(cx, Y + 0.02, cz, 0.06);
    k.mesh(GEO.hangRing, 0x000000, cx, LAYER.hangRing, cz, 1, 1, 1, { flat: true }).material = HANG_CUE; // the hoop's shadow, straight below; without it the overview shows a ring lying on the floor
  },
  rowboat(k: Loose) { // one by three, the icon's outline: planks round a dark floor, two thwarts and an oar
    k.mesh(GEO.rowhull, C.wood, 0, 0, 0, 1, 0.3, 1); k.mesh(GEO.rowfloor, C.woodD, 0, 0.04, 0, 1, 0.1, 1);
    for (const z of [1.15, 1.85]) k.box(0.26, 0.2, z, 0.48, 0.05, 0.14, C.woodL);
    k.rod(0.38, 0.265, 0.7, 0.6, 0.255, 2.3, 0.02, C.woodL, { low: true, small: true });
    const b = k.box(0.54, 0.235, 2.25, 0.12, 0.025, 0.3, C.woodL, { small: true }); b.rotation.y = -0.1;
  },
  anchor(k: Loose) { // stands upright, as in the sprite: ring, shank, stock, curved arms with a fluke at each tip
    k.mesh(GEO.link, C.metal, 0.5, 0.794, 0.5, 0.09, 0.09, 0.09, { small: true }); k.cyl(0.5, 0.014, 0.5, 0.035, 0.7, C.metal, { low: true });
    k.rod(0.28, 0.594, 0.5, 0.72, 0.594, 0.5, 0.03, C.metal, { low: true }); k.mesh(GEO.arc, C.metal, 0.5, 0.334, 0.5, 0.3, 0.3, 0.3, { small: true });
    for (const s of [-1, 1]) k.spike(0.5 + s * 0.3, 0.314, 0.5, 0.5 + s * 0.36, 0.494, 0.5, 0.06, C.metal, { thin: true, small: true });
  },
  capstan(k: Loose) { // a wooden drum on a plate with three bars through it (six spokes from above)
    k.cyl(0.5, 0, 0.5, 0.3, 0.06, C.woodD, { low: true }); k.cyl(0.5, 0.06, 0.5, 0.17, 0.4, C.wood); k.cyl(0.5, 0.46, 0.5, 0.21, 0.06, C.woodD, { low: true });
    for (const a of [0, 1.047, 2.094]) { const sx = Math.cos(a) * 0.44, sz = Math.sin(a) * 0.44; k.rod(0.5 - sx, 0.38, 0.5 - sz, 0.5 + sx, 0.38, 0.5 + sz, 0.028, C.woodL, { low: true, small: true }); }
  },
  fishing_net(k: Loose) { // cords spread over the floor inside a rope, a clay float at each corner
    k.mesh(GEO.net, 0xcdbb8a, 0, LAYER.netCords, 0, 1, 1, 1, { ds: true, flat: true }); k.mesh(GEO.netEdge, C.rope, 0, LAYER.netEdge, 0, 1, 1, 1, { ds: true, flat: true });
    for (const [x, z] of [[0.14, 0.14], [1.86, 0.14], [0.14, 1.86], [1.86, 1.86]]) k.cyl(x, LAYER.netCords, z, 0.075, 0.07, 0xb0683c, { low: true, small: true });
  },
  chasm(k: Loose) { // a dark pit inside a stone lip, one by two; a pit has no height, so the lip stands round it
    k.mesh(GEO.chasmLip, C.stoneD, 0, 0, 0, 1, 0.09, 1); k.mesh(GEO.chasmPit, 0x16151c, 0, 0, 0, 1, LAYER.chasmPit, 1, { flat: true }); k.mesh(GEO.chasmDeep, 0x040406, 0, 0, 0, 1, LAYER.chasmDeep, 1, { flat: true });
  },
  web(k: Loose) { // strands lie just above the floor, at LAYER.web so they clear every other flat layer; the spider sits off centre as in the icon
    k.mesh(GEO.web, HAZ_TINT.web, 0, LAYER.web, 0, 1, 1, 1, { ds: true, flat: true }); k.ball(0.58, 0.05, 0.44, 0.05, 0x2a2a33, { low: true, small: true });
  },
  bear_trap(k: Loose) { // plate, a ring of jaws with teeth, the pan in the middle
    k.cyl(0.5, 0, 0.5, 0.3, 0.025, C.iron, { low: true }); k.mesh(GEO.lowhoop, C.iron, 0.5, 0.04, 0.5, 0.27, 0.5, 0.27); k.mesh(GEO.teeth, HAZ_TINT.bear_trap, 0.5, 0.04, 0.5, 0.22, 1, 0.22, { small: true }); k.cyl(0.5, 0.025, 0.5, 0.09, 0.03, C.metal, { low: true, small: true });
  },
  fire(k: Loose) { // an ember bed with two flames; the light is 0.8 up
    k.cyl(0.5, 0, 0.5, 0.32, 0.04, 0xd9481a, { emissive: 0.9, small: true }); k.rock(0.3, 0.05, 0.62, 0.07, 0x2a1f1a); k.rock(0.7, 0.05, 0.4, 0.06, 0x2a1f1a);
    k.flame(0.5, 0.04, 0.5, 0.3); k.flame(0.34, 0.04, 0.6, 0.17);
  },
  arrow_trap(k: Loose) { // a stone block with a dark slot, and three arrows that have landed in front of it
    k.box(0.05, 0, 0.26, 0.22, 0.24, 0.48, RAMP.stone[2]); k.box(0.268, 0.07, 0.32, 0.012, 0.1, 0.36, 0x1c100a, { small: true });
    for (const z of [0.38, 0.5, 0.62]) { k.rod(0.32, 0.05, z, 0.8, 0.05, z, 0.014, C.woodD, { low: true, small: true }); k.spike(0.96, 0.05, z, 0.8, 0.05, z, 0.035, C.metal, { thin: true, small: true }); }
  },
  acid_pool(k: Loose) { // a bright pool and a second lobe in a scorched ring, with two bubbles
    k.cyl(0.5, 0, 0.5, 0.4, LAYER.acidRim, 0x4a5a25, { small: true }); k.cyl(0.48, LAYER.acidRim, 0.52, 0.33, lift(LAYER.acidPool, LAYER.acidRim), HAZ_TINT.acid_pool, { emissive: 0.35, small: true }); k.cyl(0.7, LAYER.acidRim, 0.4, 0.16, lift(LAYER.acidPool, LAYER.acidRim), HAZ_TINT.acid_pool, { emissive: 0.35, small: true });
    k.ball(0.4, 0.03, 0.46, 0.05, 0xd9f58a, { low: true, emissive: 0.5, small: true }); k.ball(0.58, 0.03, 0.62, 0.035, 0xd9f58a, { low: true, emissive: 0.5, small: true });
  },
  quicksand(k: Loose) { // pale sand ringed in darker, with the icon's spiral on it
    k.cyl(0.5, 0, 0.5, 0.43, LAYER.quickRim, 0x7a6436, { small: true }); k.cyl(0.5, LAYER.quickRim, 0.5, 0.4, lift(LAYER.quickTop, LAYER.quickRim), HAZ_TINT.quicksand, { small: true }); k.mesh(GEO.swirl, 0x7a6436, 0, LAYER.quickSwirl, 0, 1, 1, 1, { ds: true, flat: true });
  },
  thin_ice(k: Loose) { // a pale slab in a darker frame, cracked from the middle
    k.box(0.06, 0, 0.06, 0.88, LAYER.iceFrame, 0.88, 0x5f9cc0, { flat: true }); k.box(0.1, LAYER.iceFrame, 0.1, 0.8, lift(LAYER.iceSlab, LAYER.iceFrame), 0.8, HAZ_TINT.thin_ice, { flat: true, emissive: 0.2 }); k.mesh(GEO.cracks, 0x3f7ca0, 0, LAYER.iceCracks, 0, 1, 1, 1, { ds: true, flat: true });
  },
  glyph(k: Loose) { // a lit ring, a dark violet disc, the rune, and a small gem hovering where the light sits
    k.cyl(0.5, 0, 0.5, 0.38, LAYER.glyphDisc, 0x3a1238, { small: true }); k.mesh(GEO.lowhoop, 0xff5fd0, 0.5, LAYER.glyphRing, 0.5, 0.38, 0.8, 0.38, { emissive: 1, small: true }); k.mesh(GEO.rune, 0xff5fd0, 0, LAYER.glyphRune, 0, 1, 1, 1, { ds: true, flat: true, emissive: 1 });
    k.gem(0.5, 0.36, 0.5, 0.07, 0xff5fd0);
  },
  geyser(k: Loose) { // a stone vent with a pale pool, a column and three steam puffs, all opaque
    k.cyl(0.5, 0, 0.5, 0.34, 0.08, RAMP.stone[3], { low: true }); k.cyl(0.5, 0.08, 0.5, 0.18, 0.012, 0xdff3ff, { emissive: 0.4, low: true, small: true }); k.cyl(0.5, 0.09, 0.5, 0.07, 0.45, HAZ_TINT.geyser, { emissive: 0.3, low: true, small: true });
    for (const [x, y, z, r] of [[0.5, 0.58, 0.5, 0.19], [0.38, 0.74, 0.56, 0.15], [0.62, 0.82, 0.42, 0.16]]) k.mesh(GEO.rock, 0xf0f8ff, x, y, z, r, r, r, { emissive: 0.15, small: true });
  },
  falling_rocks(k: Loose) { // a dashed red ring marks the danger zone; three rocks lie in it
    k.mesh(GEO.dashes, 0xb3371f, 0, LAYER.dashes, 0, 1, 1, 1, { ds: true, flat: true });
    for (const [x, z, r, c] of [[0.4, 0.55, 0.19, HAZ_TINT.falling_rocks], [0.64, 0.66, 0.14, RAMP.stone[2]], [0.56, 0.34, 0.1, RAMP.stone[3]]]) k.rock(x, r * 0.5, z, r, c);
  },
  brambles(k: Loose) { // a low mound with thorny canes over it and two berries
    k.mesh(lumpy(33, 0), HAZ_TINT.brambles, 0.5, 0.07, 0.5, 0.4, 0.12, 0.38, { facet: true }); k.mesh(GEO.canes, 0x2a4a22, 0, 0, 0, 1, 1, 1, { ds: true });
    k.mesh(GEO.rock, 0xb03a5a, 0.5, 0.17, 0.56, 0.035, 0.035, 0.035, { small: true }); k.mesh(GEO.rock, 0xb03a5a, 0.26, 0.15, 0.4, 0.03, 0.03, 0.03, { small: true });
  },
  /* Rugs, decals and markers, batch M5. Flat decals lie at the heights in LAYER and take their colours from each object's 2D icon; the markers keep the icon's colours and symbols.
     Nothing here gains collision (BLOCKS is untouched), and nothing is taller than 1.6 (the wall height is 1.8). */
  spiral_stairs(k: Loose) { // eight wedge treads climb round a post, stacked from the floor: from above a pinwheel of light and dark stone, the highest tread beside the lowest. Inside its cell, 1.55 tall
    k.mesh(GEO.spiralA, RAMP.stone[2], 0, 0, 0, 1, 1, 1); k.mesh(GEO.spiralB, RAMP.stone[3], 0, 0, 0, 1, 1, 1); k.cyl(0.5, 0, 0.5, 0.07, 1.55, C.stoneD, { low: true });
  },
  rope(k: Loose) { // a rope hangs from an iron hook at 1.55 and ends in two coils on the floor, with two knots, as in the icon
    k.mesh(GEO.ropeCoil, 0xd4b85a, 0, 0, 0, 1, 1, 1, { small: true }); k.cyl(0.5, 0.05, 0.5, 0.04, 1.45, 0xd4b85a, { low: true, small: true });
    for (const y of [0.55, 1.0]) k.mesh(GEO.gem, 0xa08530, 0.5, y, 0.5, 0.075, 0.085, 0.075, { small: true });
    k.cyl(0.5, 1.5, 0.5, 0.1, 0.06, C.iron, { low: true, small: true });
  },
  rug(k: Loose, w: Loose, h: Loose) { for (const [g, col] of rugPanels(w, h)) k.mesh(g, col, 0, LAYER.rug, 0, 1, 1, 1, { flat: true, r: 0.95, noWash: true }); },
  round_rug(k: Loose, w: Loose, h: Loose) { for (const [g, col] of rugPanels(w, h, true)) k.mesh(g, col, 0, LAYER.roundRug, 0, 1, 1, 1, { flat: true, r: 0.95, noWash: true }); },
  banner(k: Loose) { // on its pole: a foot, a pole, a crossbar, and the cloth hung from the bar and swung a little out so the overview sees its face
    k.box(0.37, 0, 0.37, 0.26, 0.05, 0.26, C.woodD, { small: true }); k.box(0.475, 0.05, 0.475, 0.05, 1.4, 0.05, C.woodD); k.box(0.2, 1.42, 0.47, 0.6, 0.05, 0.06, C.woodD, { small: true });
    k.mesh(GEO.pennant, C.red, 0.5, 1.42, 0.5, 1, 1, 0.025, { ds: true, small: true }).rotation.x = -0.2;
    k.mesh(GEO.gem, C.gold, 0.5, 1.126, 0.576, 0.07, 0.07, 0.025, { small: true }).rotation.x = -0.2;
  },
  ritual_circle(k: Loose, w: Loose, h: Loose) { // rings, a five-pointed star and a dot, all lit violet, as in the icon; centred in its footprint and scaled to its shorter side, as the 2D icon is (the model is drawn for 2 by 2)
    const o = { ds: true, flat: true, emissive: 0.5 }, s = Math.min(w, h) / 2, x = w / 2 - s, z = h / 2 - s;
    k.mesh(GEO.ritualOuter, 0xb05cff, x, LAYER.ritual, z, s, 1, s, o); k.mesh(GEO.ritualInner, 0xb05cff, x, LAYER.ritual, z, s, 1, s, o); k.mesh(GEO.ritualDot, 0xe6ccff, x, LAYER.ritual, z, s, 1, s, { flat: true, emissive: 0.6 });
  },
  bloodstain(k: Loose) { k.mesh(GEO.blood, 0x7a1420, 0, LAYER.blood, 0, 1, 1, 1, { flat: true, r: 0.7 }); },
  bones(k: Loose) { // two crossed bones and a skull lying face up, as in the icon; they rest at LAYER.bones, above any stain or web under them
    const B = 0xddd5bf, y = LAYER.bones;
    k.mesh(boneGeo(0.55), B, 0.47, y + 0.036, 0.45, 1, 1, 1, { small: true }).rotation.y = -0.58; k.mesh(boneGeo(0.52), B, 0.47, y + 0.08, 0.49, 1, 1, 1, { small: true }).rotation.y = 0.73;
    k.mesh(GEO.rock, B, 0.52, y + 0.09, 0.74, 0.13, 0.09, 0.135, { small: true }); k.mesh(GEO.eyes, 0x1b1b1f, 0.52, y + 0.165, 0.73, 1, 1, 1, { small: true });
  },
  cobweb(k: Loose) { k.mesh(GEO.cobweb, 0xdfe2ea, 0, LAYER.cobweb, 0, 1, 1, 1, { ds: true, flat: true }); }, // a web in the corner, as in the icon
  flowers(k: Loose) { // five flowers: pink, yellow, purple, white and pink, each on a stem with a leaf
    k.mesh(GEO.stems, C.greenD, 0, 0, 0, 1, 1, 1, { ds: true, small: true }); for (const [g, col] of GEO.blooms) k.mesh(g, col, 0, 0, 0, 1, 1, 1, { small: true });
  },
  lily_pads(k: Loose) { k.mesh(GEO.pads, C.green, 0, LAYER.lilyPad, 0, 1, 1, 1, { flat: true }); k.mesh(GEO.gem, 0xf5b6d0, 0.68, LAYER.lilyPad + 0.03, 0.3, 0.06, 0.045, 0.06, { small: true }); }, // three pads and a pink blossom
  rail_track(k: Loose, w: Loose, h: Loose) { // sleepers about every 0.4, spaced evenly over the length (exactly 0.4 for the 1 by 2 piece), and two rails the whole length, so two pieces end to end carry on at the same pace
    for (let i = 0, n = Math.max(1, Math.round(h / 0.4)); i < n; i++) k.box(0.16, 0, (i + 0.5) * h / n - 0.05, w - 0.32, LAYER.railTie, 0.1, C.woodD, { small: true });
    for (const x of [0.295, w - 0.345]) k.box(x, 0, 0, 0.05, LAYER.railTie + 0.04, h, C.iron, { small: true });
  },
  tracks(k: Loose, w: Loose, h: Loose) { k.mesh(printsFor(Math.max(1, Math.round(h * 2))), 0x4a3a2c, (w - 1) / 2, LAYER.tracks, 0, 1, 1, 1, { flat: true }); }, // prints left and right, 0.5 apart down the whole footprint (four for 1 by 2), so two pieces end to end carry on at the same pace
  npc(k: Loose) { // a blue ring on the floor with a white pawn in it: the ring marks the spot and leaves what is under it showing. Ring and pawn were made bigger in batch M5's escalation round, so more of them shows over a wall at the default overview
    k.mesh(GEO.markNpc, 0x3f86c6, 0, LAYER.marker, 0, 1, 1, 1, { flat: true, emissive: 0.2 }); k.cone(0.5, LAYER.marker, 0.5, 0.15, 0.5, 0xf6f2e8, { small: true }); k.mesh(GEO.rock, 0xf6f2e8, 0.5, 0.62, 0.5, 0.12, 0.12, 0.12, { small: true });
  },
  boss(k: Loose) { // bigger and taller than an npc: a wide gold ring, a dark red pillar and a lit gold crown
    k.mesh(GEO.markBoss, 0xf2c94c, 0, LAYER.marker, 0, 1, 1, 1, { flat: true, emissive: 0.3 }); k.cyl(0.5, LAYER.marker, 0.5, 0.13, 0.5, 0x7b1d2c, { low: true, small: true });
    k.cyl(0.5, 0.58, 0.5, 0.18, 0.05, 0xf2c94c, { low: true, small: true, emissive: 0.35 }); k.mesh(GEO.crown, 0xf2c94c, 0.5, 0.63, 0.5, 0.18, 0.2, 0.18, { small: true, emissive: 0.35 });
  },
  objective(k: Loose) { // the icon's gold star standing above a dark post, with a thin gold ring round its foot
    k.mesh(GEO.markGoal, 0xf2c94c, 0, LAYER.marker, 0, 1, 1, 1, { flat: true, emissive: 0.3 }); k.cyl(0.5, LAYER.marker, 0.5, 0.03, 0.4, 0x2b2d38, { low: true, small: true }); k.mesh(GEO.star, 0xf2c94c, 0.5, 0.46, 0.5, 1, 0.05, 1, { small: true, emissive: 0.3 });
  },
  chair(k: Loose) { k.box(0.26, 0.26, 0.3, 0.48, 0.05, 0.44, C.wood); k.box(0.26, 0.31, 0.26, 0.48, 0.45, 0.06, C.woodD); for (const [x, z] of [[0.27, 0.31], [0.67, 0.31], [0.27, 0.68], [0.67, 0.68]]) k.box(x, 0, z, 0.05, 0.26, 0.05, C.woodD); },
  bench(k: Loose, w: Loose, h: Loose) { k.box(0.06, 0.24, h / 2 - 0.17, w - 0.12, 0.06, 0.34, C.wood); k.box(0.14, 0, h / 2 - 0.13, 0.07, 0.24, 0.26, C.woodD); k.box(w - 0.21, 0, h / 2 - 0.13, 0.07, 0.24, 0.26, C.woodD); },
  bed(k: Loose, w: Loose, h: Loose) { k.box(0.1, 0, 0.06, w - 0.2, 0.25, h - 0.12, C.woodD); k.box(0.14, 0.25, 0.5, w - 0.28, 0.08, h - 0.62, C.red); k.box(0.22, 0.25, 0.14, w - 0.44, 0.12, 0.28, C.cloth); k.box(0.1, 0, 0.06, w - 0.2, 0.55, 0.06, C.woodD); },
  crate(k: Loose) { k.box(0.15, 0, 0.15, 0.7, 0.62, 0.7, C.woodL); k.box(0.13, 0.28, 0.13, 0.74, 0.06, 0.74, C.woodD); },
  throne(k: Loose) { k.box(0.2, 0, 0.3, 0.6, 0.42, 0.5, C.red); k.box(0.14, 0, 0.1, 0.72, 1.35, 0.2, C.gold); k.box(0.1, 0, 0.3, 0.12, 0.62, 0.5, C.gold); k.box(0.78, 0, 0.3, 0.12, 0.62, 0.5, C.gold); },
  counter(k: Loose, w: Loose, h: Loose) { k.box(0.04, 0, h / 2 - 0.24, w - 0.08, 0.6, 0.48, C.wood); k.box(0.02, 0.6, h / 2 - 0.27, w - 0.04, 0.05, 0.54, C.woodL); },
  market_stall(k: Loose, w: Loose, h: Loose) { for (const [x, z] of [[0.12, 0.12], [w - 0.12, 0.12], [0.12, h - 0.12], [w - 0.12, h - 0.12]]) k.cyl(x, 0, z, 0.04, 1.5, C.woodD); k.box(0.1, 0, h - 0.5, w - 0.2, 0.55, 0.4, C.wood); for (let i = 0; i * 0.25 < w - 0.1; i++) k.box(0.05 + i * 0.25, 1.5, 0.05, Math.min(0.25, w - 0.1 - i * 0.25), 0.05, h - 0.1, i % 2 ? C.cloth : C.red); },
  anvil(k: Loose) { k.box(0.32, 0, 0.36, 0.36, 0.26, 0.28, C.iron); k.box(0.2, 0.26, 0.34, 0.6, 0.14, 0.32, C.iron); },
  forge(k: Loose, w: Loose, h: Loose) { k.box(0.08, 0, 0.08, w - 0.16, 0.6, h - 0.16, C.stoneD); k.box(0.3, 0.6, 0.3, w - 0.6, 0.04, h - 0.6, 0xff7a1e, { emissive: 1.5 }); k.flame(w / 2, 0.62, h / 2, 0.12); },
  rocks(k: Loose) { k.rock(0.38, 0.2, 0.5, 0.32, C.stone); k.rock(0.72, 0.13, 0.68, 0.2, C.sand); },
  cliff_edge(k: Loose, w: Loose, h: Loose) { k.box(0, 0, h * 0.3, w, 0.08, 0.12, C.stoneD); },
  torch(k: Loose) { k.cyl(0.5, 0, 0.5, 0.035, 1.0, C.woodD); k.flame(0.5, 1.0, 0.5, 0.08); },
  campfire(k: Loose) { const a = k.box(0.2, 0, 0.44, 0.6, 0.1, 0.12, C.woodD), b = k.box(0.2, 0, 0.44, 0.6, 0.1, 0.12, C.woodD); a.rotation.y = 0.7; b.rotation.y = -0.7; k.flame(0.5, 0.1, 0.5, 0.16); },
  lantern(k: Loose) { k.cyl(0.5, 0, 0.5, 0.03, 1.1, C.iron); k.box(0.4, 1.1, 0.4, 0.2, 0.24, 0.2, 0xffd75e, { emissive: 1.3 }); k.box(0.38, 1.34, 0.38, 0.24, 0.04, 0.24, C.iron); },
  mast(k: Loose) { k.cyl(0.5, 0, 0.5, 0.16, 4.2, C.wood); k.box(-0.6, 3.2, 0.44, 2.2, 0.1, 0.12, C.woodD); },
  wheel(k: Loose) { k.box(0.44, 0, 0.44, 0.12, 0.8, 0.12, C.woodD); k.ring(0.5, 0.95, 0.5, 0.32, C.wood); k.ball(0.5, 0.95, 0.5, 0.06, C.gold); },
  cannon(k: Loose, w: Loose, h: Loose) { k.box(0.2, 0, h - 0.85, 0.6, 0.24, 0.7, C.wood); k.box(0.36, 0.24, 0.12, 0.28, 0.26, h - 0.4, C.iron); k.cyl(0.18, 0.02, h - 0.5, 0.05, 0.3, C.woodD); k.cyl(0.82, 0.02, h - 0.5, 0.05, 0.3, C.woodD); },
  rigging(k: Loose, w: Loose, h: Loose) { for (let i = 0; i <= 3; i++) k.box(0.1 + i * (w - 0.2) / 3 - 0.01, 0, h / 2 - 0.01, 0.02, 2.6, 0.02, C.rope, { flat: true }); for (let j = 1; j < 6; j++) k.box(0.1, j * 0.42, h / 2 - 0.01, w - 0.2, 0.02, 0.02, C.rope, { flat: true }); },
  gangplank(k: Loose, w: Loose, h: Loose) { k.box(0.18, 0.02, 0.03, w - 0.36, 0.05, h - 0.06, C.woodL); },
  hatch(k: Loose, w: Loose, h: Loose) { k.box(0.1, 0.005, 0.1, w - 0.2, lift(LAYER.hatch, 0.005), h - 0.2, C.woodD, { flat: true }); for (let i = 0; i < 4; i++) k.box(0.18 + i * 0.18, LAYER.hatch, 0.14, 0.05, lift(LAYER.hatchPlanks, LAYER.hatch), h - 0.28, C.woodL, { flat: true }); },
  stairs_up(k: Loose, w: Loose, h: Loose) { const n = 6, d = (h - 0.12) / n; for (let i = 0; i < n; i++) k.box(0.1, 0, 0.06 + d * (n - 1 - i), w - 0.2, (i + 1) * WALL_H / n, d, C.sand); },
  stairs_down(k: Loose, w: Loose, h: Loose) { const n = 6, d = (h - 0.12) / n; k.box(0.1, 0.004, 0.06, w - 0.2, lift(LAYER.stairDark, 0.004), h - 0.12, C.dark, { flat: true }); for (let i = 0; i < n; i++) k.box(0.1, 0.012, 0.06 + d * i + d * 0.42, w - 0.2, lift(LAYER.stairSteps, 0.012), d * 0.16, 0x9a958a - i * 0x151515, { flat: true }); k.box(0.06, 0, 0.02, 0.05, 0.18, h - 0.04, C.stoneD); k.box(w - 0.11, 0, 0.02, 0.05, 0.18, h - 0.04, C.stoneD); },
  ladder(k: Loose) { k.cyl(0.32, 0, 0.5, 0.03, WALL_H, C.woodD); k.cyl(0.68, 0, 0.5, 0.03, WALL_H, C.woodD); for (let y = 0.2; y < WALL_H; y += 0.26) k.box(0.32, y, 0.48, 0.36, 0.035, 0.04, C.wood); },
  trapdoor(k: Loose) { k.box(0.12, 0.005, 0.12, 0.76, lift(LAYER.hatch, 0.005), 0.76, C.wood, { flat: true }); k.ring(0.5, 0.06, 0.66, 0.07, C.iron, null, true); },
  portal(k: Loose) { k.ring(0.5, 0.95, 0.5, 0.52, 0x8b55d6, { emissive: 1.2 }); k.ring(0.5, 0.95, 0.5, 0.36, 0xb58cff, { emissive: 1.4 }); k.ball(0.5, 0.95, 0.5, 0.22, 0xe0d0ff, { emissive: 1, opacity: 0.6 }); },
  pit(k: Loose) { k.box(0.08, 0.004, 0.08, 0.84, lift(LAYER.pit, 0.004), 0.84, 0x2c2a33, { flat: true }); k.box(0.04, 0, 0.04, 0.92, 0.03, 0.06, C.stoneD); k.box(0.04, 0, 0.9, 0.92, 0.03, 0.06, C.stoneD); },
  spike_trap(k: Loose) { k.box(0.08, 0.002, 0.08, 0.84, lift(LAYER.spikeTrap, 0.002), 0.84, C.sand, { flat: true }); for (const [x, z] of [[0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]]) k.cone(x, 0.02, z, 0.07, 0.3, C.metal); },
  pressure_plate(k: Loose) { k.box(0.12, 0.002, 0.12, 0.76, lift(LAYER.plate, 0.002), 0.76, C.sand, { flat: true }); k.box(0.24, 0.03, 0.24, 0.52, lift(LAYER.plateInner, 0.03), 0.52, C.stone, { flat: true }); },
  lava(k: Loose, w: Loose, h: Loose) { k.box(0.04, 0.004, 0.04, w - 0.08, lift(LAYER.lava, 0.004), h - 0.08, 0xd9481a, { emissive: 1.3, flat: true, moving: "lava" }); },
  poison_gas(k: Loose) { k.ball(0.36, 0.5, 0.46, 0.34, 0x7cc45a, { opacity: 0.45 }); k.ball(0.64, 0.7, 0.4, 0.3, 0xa0d977, { opacity: 0.4 }); k.ball(0.52, 0.4, 0.66, 0.3, 0x63ad47, { opacity: 0.45 }); },
  collapsing_floor(k: Loose) { k.box(0.08, 0.004, 0.08, 0.84, lift(LAYER.collapse, 0.004), 0.84, 0x7d6548, { flat: true }); k.box(0.2, LAYER.collapse, 0.46, 0.6, lift(LAYER.collapseCracks, LAYER.collapse), 0.03, C.dark, { flat: true }); k.box(0.46, LAYER.collapse, 0.24, 0.03, lift(LAYER.collapseCracks, LAYER.collapse), 0.5, C.dark, { flat: true }); },
  deep_water(k: Loose, w: Loose, h: Loose) { k.box(0.03, 0.004, 0.03, w - 0.06, lift(LAYER.deepWater, 0.004), h - 0.06, 0x3b7ab8, { opacity: 0.85, flat: true, moving: "water" }); },
  note_pin(k: Loose) { k.gem(0.5, 1.0, 0.5, 0.13, 0xf2c94c); },
  monster_spawn(k: Loose) { k.gem(0.5, 1.0, 0.5, 0.16, 0xc0392b); },
  treasure(k: Loose) { k.gem(0.5, 0.7, 0.5, 0.15, 0xffd75e); },
  player_start() {}, // drawn by buildStarts in pins.ts, for the DM's world only
  // ---- #96 new settings: append above the end marker
  dragon_eggs(k: Loose) {
    k.cyl(0.5, 0, 0.5, 0.42, 0.09, 0x76512f, { low: true });
    k.mesh(GEO.lowball, 0x83bab0, 0.37, 0.21, 0.55, 0.17, 0.2, 0.17);
    k.mesh(GEO.lowball, 0x77a99c, 0.66, 0.18, 0.41, 0.15, 0.18, 0.15);
  },
  great_skull(k: Loose) {
    // a faceted rock reaches down only 0.85 of its height scale: the skull and the jaw each sit at 0.85 of their own (#179)
    k.mesh(GEO.rock, 0xece5d3, 0.99, 0.313, 0.88, 0.58, 0.37, 0.49);
    k.mesh(GEO.rock, 0xd8cfbb, 1, 0.185, 1.34, 0.26, 0.22, 0.43);
    for (const side of [-1, 1]) {
      k.spike(1 + side * 0.42, 0.313, 0.78, 1 + side * 0.87, 0.693, 0.36, 0.17, 0xbca784, { thin: true });
      k.mesh(GEO.lowball, 0x46392d, 1 + side * 0.38, 0.413, 1.15, 0.14, 0.12, 0.08, { small: true });
    }
  },
  coin_scatter(k: Loose) { // five low gold coins at the icon's places, each a flat disc, the two nearest the middle stacked on a second coin
    const coin = { low: true, small: true, r: 0.4, m: 0.35 };
    for (const [x, z, r] of [[0.42, 0.5, 0.23], [0.64, 0.55, 0.19], [0.38, 0.64, 0.18], [0.48, 0.42, 0.18], [0.78, 0.29, 0.11]]) k.cyl(x, LAYER.coins, z, r * 0.62, 0.03, 0xf2c14e, coin);
    k.cyl(0.42, LAYER.coins + 0.03, 0.5, 0.11, 0.03, 0xffe391, coin);
  },
  scorch_mark(k: Loose, w: Loose, h: Loose) { k.mesh(GEO.scorch, 0x1c1512, 0, LAYER.scorch, 0, w, 1, h, { flat: true, r: 0.9 }); }, // soot where the breath crossed the stone: a dark flat patch, as the map and Walk draw it
  portrait(k: Loose) { // the frame stands on the floor, as Walk draws it, propped on a strut behind
    k.box(0.12, 0, 0.43, 0.76, 0.75, 0.12, C.gold);
    k.box(0.18, 0.06, 0.56, 0.64, 0.63, 0.02, C.bookPurple);
    k.mesh(GEO.lowball, C.woodD, 0.5, 0.20, 0.59, 0.23, 0.14, 0.035, { small: true });
    k.mesh(GEO.lowball, C.sand, 0.5, 0.44, 0.59, 0.12, 0.16, 0.035, { small: true });
    k.mesh(GEO.lowball, C.woodD, 0.49, 0.53, 0.59, 0.13, 0.09, 0.04, { small: true });
    k.rod(0.5, 0.5, 0.43, 0.5, 0, 0.16, 0.025, C.woodD, { low: true, small: true });
  },
  dust_sheet(k: Loose) {
    k.box(0.22, 0, 0.17, 1.56, 0.38, 0.66, C.cloth); // the sheet hangs to the floor
    k.mesh(GEO.lowball, C.cloth, 0.98, 0.38, 0.33, 0.78, 0.22, 0.2);
    k.mesh(GEO.box, C.sand, 0.63, 0.22, 0.82, 0.065, 0.31, 0.045, { small: true }).rotation.z = -0.23;
  },
  grand_stair(k: Loose) {
    for (let i = 0; i < 5; i++) k.box(0.2, 0, i*0.36, 2.6, (5-i)*0.21, 0.38, C.wood);
    for (const x of [0.16,2.84]) {
      k.rod(x, 1.26, 0.1, x, 0.43, 1.67, 0.055, C.woodD);
      k.cyl(x, 0, 1.67, 0.055, 0.44, C.woodD, { low: true });
    }
  },
  tall_clock(k: Loose) {
    k.box(0.32, 0, 0.3, 0.36, 1.02, 0.36, C.woodD);
    k.box(0.25, 0.91, 0.25, 0.50, 0.4, 0.48, C.wood);
    k.mesh(GEO.lowball, C.cloth, 0.5, 1.11, 0.74, 0.15, 0.15, 0.025);
    k.box(0.48, 1.10, 0.768, 0.022, 0.11, 0.008, C.iron, { small: true });
    k.box(0.49, 1.10, 0.768, 0.08, 0.022, 0.008, C.iron, { small: true });
    k.mesh(GEO.lowball, C.gold, 0.5, 0.46, 0.67, 0.07, 0.08, 0.02);
  },
  harpsichord(k: Loose) {
    for (const [x,z] of [[0.24,0.7],[1.7,0.7],[0.35,0.25]]) k.cyl(x, 0, z, 0.06, 0.38, C.woodD, { low: true });
    k.box(0.13, 0.32, 0.48, 1.7, 0.21, 0.36, C.woodD);
    k.mesh(GEO.rock, C.wood, 0.76, 0.46, 0.38, 0.68, 0.13, 0.34);
    k.box(0.24, 0.50, 0.70, 1.46, 0.06, 0.17, C.cloth);
  },
  candelabra(k: Loose) {
    k.cyl(0.5, 0, 0.5, 0.18, 0.06, C.gold); k.cyl(0.5, 0.05, 0.5, 0.045, 0.58, C.gold);
    k.box(0.17, 0.45, 0.47, 0.66, 0.065, 0.06, C.gold);
    for (const x of [0.2,0.5,0.8]) {
      const y = x === 0.5 ? 0.63 : 0.51;
      k.cyl(x, y, 0.5, 0.05, 0.14, C.cloth, { low: true }); k.flame(x, y+0.14, 0.5, 0.046);
    }
  },
  beached_hull(k: Loose) {
    k.mesh(GEO.rowhull, C.wood, 0.05, 0, 2, 2, 0.68, 1.3).rotation.y = Math.PI/2;
    k.mesh(GEO.rowfloor, C.woodD, 0.05, 0.08, 2, 2, 0.14, 1.3).rotation.y = Math.PI/2;
    k.box(2.5, 0.49, 0.53, 0.13, 0.06, 0.94, C.woodL);
    k.spike(1.7, 0.60, 1, 2.05, 1.24, 0.87, 0.095, C.woodL);
  },
  contraband(k: Loose) {
    k.box(0.08, 0, 0.15, 0.59, 0.4, 0.64, C.wood); k.box(0.52, 0, 0.14, 0.38, 0.58, 0.43, C.woodD);
    k.mesh(GEO.rock, 0x497d79, 0.46, 0.40, 0.46, 0.4, 0.17, 0.3);
  },
  figurehead(k: Loose) {
    k.cyl(0.5, 0, 0.5, 0.26, 0.18, C.woodD, { low: true });
    k.spike(0.47, 0.13, 0.48, 0.59, 0.75, 0.58, 0.25, C.wood);
    k.mesh(GEO.lowball, C.woodL, 0.58, 0.79, 0.59, 0.16, 0.21, 0.16);
    k.spike(0.49, 0.47, 0.52, 0.14, 0.75, 0.42, 0.105, C.gold, { thin: true });
  },
  tide_pool(k: Loose) {
    k.mesh(GEO.lowball, C.stoneD, 0.50, 0.026, 0.5, 0.45, 0.027, 0.35, { flat: true });
    k.mesh(GEO.lowball, 0x478c9b, 0.51, 0.051, 0.49, 0.34, 0.014, 0.26, { flat: true });
  },
  wind_bent_tree(k: Loose) {
    k.rod(0.22, 0, 0.61, 0.58, 0.94, 0.42, 0.1, C.wood);
    k.mesh(GEO.lowball, C.greenD, 0.54, 0.94, 0.49, 0.43, 0.25, 0.37);
    k.mesh(GEO.lowball, C.green, 0.72, 1.08, 0.40, 0.42, 0.19, 0.3);
  },
  floating_rock(k: Loose) {
    k.mesh(GEO.rock, C.stoneD, 0.50, 0.62, 0.50, 0.39, 0.29, 0.32);
    k.mesh(GEO.rock, C.stone, 0.46, 0.74, 0.49, 0.32, 0.19, 0.26);
  },
  mooring_post(k: Loose) {
    k.cyl(0.5, 0, 0.5, 0.15, 0.72, C.woodD);
    for (const y of [0.32,0.40,0.48]) k.cyl(0.5, y, 0.5, 0.19, 0.06, C.rope, { low: true });
  },
  rope_bridge(k: Loose) {
    for (const z of [0.04,0.28,0.52,0.76]) k.box(0.09, 0.02, z, 0.82, 0.045, 0.19, C.wood, { flat: true });
    for (const x of [0.17,0.81]) k.box(x, 0.073, 0, 0.04, 0.04, 1, C.rope, { flat: true });
  },
  giant_table(k: Loose) {
    for (const x of [0.48,3.5]) for (const z of [0.39,1.59]) k.cyl(x, 0, z, 0.17, 1.07, C.woodD, { low: true });
    for (const x of [0.48,3.5]) k.box(x-0.08, 0.30, 0.39, 0.16, 0.16, 1.20, C.woodD);
    k.box(0.45, 0.30, 0.92, 3.10, 0.16, 0.16, C.woodD);
    for (const z of [0.11,0.71,1.31]) k.box(0.08, 1.06, z, 3.84, 0.22, 0.58, C.wood);
  },
  giant_chair(k: Loose) {
    for (const x of [0.23,1.56]) for (const z of [0.24,1.53]) k.box(x, 0, z, 0.20, 0.70, 0.20, C.woodD);
    k.box(0.16, 0.64, 0.16, 1.68, 0.18, 1.65, C.wood);
    k.box(0.17, 0.78, 1.57, 1.66, 0.68, 0.24, C.woodD);
    for (const x of [0.28,1.55]) k.box(x, 0.81, 0.56, 0.16, 0.16, 1.03, C.wood);
  },
  giant_bed(k: Loose) {
    for (const x of [0.18,2.55]) for (const z of [0.18,3.53]) k.box(x, 0, z, 0.24, 0.52, 0.25, C.woodD);
    k.box(0.12, 0.36, 0.12, 2.76, 0.24, 3.76, C.wood);
    k.mesh(GEO.lowball, C.cloth, 1.49, 0.62, 0.72, 1.12, 0.12, 0.47);
    k.mesh(GEO.rock, C.sand, 1.5, 0.58, 2.43, 1.32, 0.17, 1.30);
  },
  giant_tankard(k: Loose) {
    k.cyl(0.42, 0, 0.48, 0.31, 0.72, C.wood);
    for (const y of [0.08,0.59]) k.cyl(0.42, y, 0.48, 0.32, 0.07, C.iron);
    k.cyl(0.42, 0.71, 0.48, 0.29, 0.05, C.cloth, { small: true });
    for (const y of [0.23,0.55]) k.box(0.65, y, 0.42, 0.27, 0.10, 0.12, C.iron);
    k.box(0.83, 0.25, 0.42, 0.10, 0.36, 0.12, C.iron);
  },
  giant_hearth(k: Loose) {
    k.box(0.10, 0, 0.08, 2.80, 1.12, 0.29, C.stoneD);
    for (const x of [0.12,2.47]) k.box(x, 0, 0.35, 0.40, 1.1, 0.54, C.stone);
    k.box(0.07, 1.02, 0.07, 2.86, 0.28, 0.87, C.stone);
    k.box(0.52, 0, 0.35, 1.95, 0.12, 0.57, C.iron);
    for (const x of [1.1,1.55,1.89]) k.flame(x, 0.12, 0.65, 0.16);
  },
  toadstool_ring(k: Loose, w: Loose, h: Loose) {
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4, x = w * (0.5 + 0.34 * Math.cos(angle)), z = h * (0.5 + 0.34 * Math.sin(angle));
      k.cyl(x, 0, z, 0.055, 0.13, C.cloth, { low: true, small: true });
      k.mesh(GEO.lowball, 0xae494e, x, 0.15, z, 0.23, 0.08, 0.23, { small: true });
    }
  },
  moonbloom(k: Loose) {
    for (const [x,z] of [[0.31,0.5],[0.56,0.35],[0.63,0.64]]) {
      k.cyl(x, 0, z, 0.032, 0.15, C.green, { low: true, small: true });
      k.mesh(GEO.lowball, 0xe1d7ff, x, 0.19, z, 0.14, 0.095, 0.13, { small: true, emissive: 0.3 });
    }
  },
  wisp_light(k: Loose) {
    k.mesh(GEO.lowball, 0xafebff, 0.50, 0.65, 0.50, 0.18, 0.17, 0.18, { small: true, emissive: 0.6 });
    k.spike(0.53, 0.72, 0.49, 0.62, 0.90, 0.48, 0.10, 0x80cfea, { small: true, thin: true });
  },
  living_arch(k: Loose) {
    for (const x of [0.25,1.75]) {
      k.cyl(x, 0, 0.50, 0.12, 0.93, C.woodD, { low: true });
      k.rod(x, 0.84, 0.50, 1, 1.32, 0.50, 0.11, C.wood, { low: true });
    }
    for (const [x,y] of [[0.45,1.06],[1,1.29],[1.55,1.06]]) k.mesh(GEO.lowball, C.greenD, x, y, 0.50, 0.33, 0.18, 0.27);
  },
  briar_throne(k: Loose) {
    for (const x of [0.21,0.72]) for (const z of [0.25,0.69]) k.box(x, 0, z, 0.09, 0.46, 0.09, C.woodD);
    k.box(0.17, 0.40, 0.20, 0.67, 0.13, 0.63, C.wood);
    for (const x of [0.22,0.50,0.78]) {
      k.spike(0.5, 0.45, 0.33, x, x===0.5?1.15:0.99, 0.23, 0.12, C.greenD, { thin: true });
      k.mesh(GEO.lowball, C.red, x, 0.86, 0.29, 0.085, 0.075, 0.08, { small: true });
    }
  },
  plank_cot(k: Loose) {
    for (const x of [0.19,0.71]) for (const z of [0.17,1.70]) k.box(x, 0, z, 0.11, 0.24, 0.11, C.woodD);
    for (const x of [0.13,0.51]) k.box(x, 0.22, 0.08, 0.36, 0.09, 1.83, C.wood);
    k.box(0.17, 0.31, 0.15, 0.66, 0.06, 0.32, C.sand);
  },
  bucket(k: Loose) {
    k.cyl(0.5, 0, 0.5, 0.23, 0.21, C.wood, { low: true });
    k.cyl(0.5, 0.15, 0.5, 0.24, 0.045, C.iron, { low: true });
    k.cyl(0.5, 0.208, 0.5, 0.18, 0.008, C.woodD, { small: true });
    for (const x of [0.28,0.72]) k.rod(x, 0.18, 0.5, 0.5, 0.30, 0.5, 0.022, C.metal, { low: true, small: true });
  },
  key_rack(k: Loose) {
    k.box(0.44, 0, 0.42, 0.12, 0.70, 0.15, C.woodD);
    k.box(0.12, 0.60, 0.39, 0.76, 0.25, 0.16, C.wood);
    for (const [x,y,u,v] of [[0.38,0.68,0.32,0.56],[0.32,0.56,0.45,0.48],[0.45,0.48,0.54,0.59],[0.54,0.59,0.38,0.68],[0.45,0.48,0.61,0.31],[0.57,0.35,0.65,0.40]]) k.rod(x,y,0.59,u,v,0.59,0.027,C.gold,{low:true,small:true});
  },
  stocks(k: Loose) {
    for (const x of [0.20,1.68]) k.box(x, 0, 0.40, 0.13, 0.72, 0.19, C.woodD);
    k.box(0.10, 0.27, 0.41, 1.80, 0.35, 0.18, C.wood);
    for (const [x,r] of [[0.49,0.065],[1,0.13],[1.51,0.065]]) k.mesh(GEO.lowball, C.shelfBack, x, 0.45, 0.598, r, r, 0.014, { small: true });
  },
  great_lamp(k: Loose) {
    k.cyl(1,0,1,0.83,0.14,C.iron); k.cyl(1,0.14,1,0.62,0.13,C.gold);
    k.cyl(1,0.27,1,0.47,0.40,0xfff8de,{emissive:0.8});
    for (const y of [0.30,0.53,0.65]) k.mesh(GEO.hoop,C.gold,1,y,1,0.50,0.40,0.50,{small:true});
    for (const x of [0.49,1.46]) k.box(x,0.25,0.95,0.05,0.43,0.1,C.iron,{small:true});
    k.mesh(GEO.ball,0xfff8de,1,0.66,1,0.47,0.14,0.47,{emissive:0.8});
  },
  signal_bell(k: Loose) {
    for (const x of [0.12,0.80]) k.box(x,0,0.39,0.08,0.64,0.20,C.woodD);
    k.box(0.08,0.62,0.4,0.84,0.08,0.16,C.wood);
    k.lathe(0.5,0.18,0.5,[[0,0],[0.24,0],[0.16,0.10],[0.13,0.28],[0.06,0.38],[0.04,0.46]],C.gold);
    k.ball(0.5,0.16,0.5,0.05,C.iron,{small:true});
  },
  lobster_pots(k: Loose) {
    // Rope hoops hold the slats apart. The open mouth at the end narrows into the net.
    for (const [x,z] of [[0.34,0.28],[0.65,0.70]]) {
      k.box(x-0.26,0,z-0.115,0.52,0.035,0.23,C.iron);
      for (const dx of [-0.26,0,0.26]) {
        const hoop = k.mesh(GEO.link,C.rope,x+dx,0.15,z,0.13,0.13,0.13,{small:true});
        hoop.rotation.y = Math.PI / 2;
      }
      for (let i=0; i<8; i++) {
        const angle = Math.PI * i / 4, dy = Math.cos(angle), dz = Math.sin(angle);
        k.rod(x-0.26,0.15+dy*0.13,z+dz*0.13,x+0.26,0.15+dy*0.13,z+dz*0.13,0.013,0x657d72);
        if (i%2 === 0) k.rod(x+0.26,0.15+dy*0.13,z+dz*0.13,x+0.12,0.15+dy*0.055,z+dz*0.055,0.013,C.rope);
      }
      const throat = k.mesh(GEO.link,C.rope,x+0.12,0.15,z,0.055,0.055,0.055,{small:true});
      throat.rotation.y = Math.PI / 2;
    }
  },
  telescope(k: Loose) {
    for (const [x,z] of [[0.16,0.8],[0.82,0.76],[0.5,0.17]])
      k.rod(x,0,z,0.5,0.36,0.5,0.027,C.wood);
    k.rod(0.22,0.24,0.73,0.75,0.52,0.25,0.068,C.gold);
    k.rod(0.62,0.45,0.37,0.76,0.52,0.24,0.088,C.iron);
  },
  coral(k: Loose) {
    const pink = 0xe47c64;
    k.cyl(0.47,0,0.50,0.080,0.09,pink);
    const branch = (x?: Loose,y?: Loose,z?: Loose,u?: Loose,v?: Loose,w?: Loose,r?: Loose) => {
      k.rod(x,y,z,u,v,w,r,pink);
      k.ball(u,v,w,r*1.15,pink,{low:true});
    };
    branch(0.47,0.06,0.50,0.52,0.24,0.48,0.055);
    branch(0.52,0.24,0.48,0.62,0.36,0.42,0.034);
    branch(0.52,0.22,0.48,0.43,0.32,0.57,0.035);
    branch(0.46,0.10,0.49,0.34,0.20,0.46,0.040);
    branch(0.34,0.20,0.46,0.29,0.32,0.40,0.030);
    branch(0.34,0.20,0.46,0.23,0.25,0.52,0.026);
    branch(0.50,0.15,0.49,0.64,0.23,0.58,0.040);
    branch(0.64,0.23,0.58,0.73,0.31,0.54,0.029);
    branch(0.64,0.23,0.58,0.67,0.28,0.69,0.025);
  },
  kelp(k: Loose) {
    k.cyl(0.49,0,0.48,0.09,0.12,C.greenD);
    for (const [x,z,h] of [[0.26,0.54,0.68],[0.57,0.41,0.9],[0.74,0.59,0.76]]) {
      k.rod(0.49,0.06,0.48,x,h*0.50,z,0.047,C.greenD);
      const blade = k.mesh(GEO.ball,C.greenL,x,h*0.64,z,0.086,h*0.35,0.033,{small:true});
      blade.rotation.z = x < 0.5 ? 0.31 : -0.27;
    }
  },
  giant_clam(k: Loose) {
    k.cyl(0.50,0,0.51,0.13,0.07,0xc49ca9,{small:true});
    k.mesh(GEO.ball,0xc49ca9,0.50,0.09,0.54,0.41,0.09,0.31);
    const lid = k.mesh(GEO.ball,0xccadb1,0.50,0.19,0.35,0.41,0.065,0.23);
    lid.rotation.x = 0.60;
    k.ball(0.50,0.185,0.53,0.10,C.cloth,{small:true});
  },
  fallen_column(k: Loose) {
    k.rod(0.15,0.42,0.50,1.85,0.42,0.50,0.37,C.stone);
    for (const x of [0.05,1.70]) k.rod(x,0.42,0.50,x+0.25,0.42,0.50,0.42,C.stoneD);
    for (const z of [0.29,0.71]) k.rod(0.30,0.70,z,1.70,0.70,z,0.032,RAMP.stone[1],{small:true});
  },
  // ---- end #96
  // ---- #46 objects for existing settings: append above the end marker
  burial_niches(k: Loose) { // shelves cut in a thick wall, open to the front; one lies empty, as on the map
    const S = RAMP.stone;
    k.box(0.04, 0, 0.08, 1.92, 1.42, 0.2, C.shelfBack);
    for (const x of [0.04, 0.95, 1.86]) k.box(x, 0, 0.1, 0.1, 1.42, 0.78, S[2]);
    for (const [y, t] of [[0, 0.1], [0.46, 0.08], [0.9, 0.08]]) k.box(0.05, y, 0.11, 1.9, t, 0.75, S[3]);
    k.box(0.01, 1.36, 0.05, 1.98, 0.1, 0.87, S[3]);
    for (const x of [0.12, 1.06]) { // a shrouded figure carved on the top over each column, which is all the overview sees from behind
      k.box(x, 1.46, 0.2, 0.82, 0.012, 0.56, S[4], { flat: true });
      k.box(x + 0.4, 1.47, 0.39, 0.35, 0.05, 0.18, S[1], { small: true }); k.box(x + 0.24, 1.47, 0.33, 0.2, 0.06, 0.3, S[1], { small: true }); k.ball(x + 0.14, 1.48, 0.48, 0.1, S[1], { low: true, small: true });
    }
    for (const [x, y] of [[0.14, 0.1], [1.05, 0.1], [0.14, 0.54], [0.14, 0.98], [1.05, 0.98]]) {
      k.mesh(GEO.lowball, C.cloth, x + 0.47, y + 0.1, 0.58, 0.3, 0.12, 0.17, { small: true }); k.ball(x + 0.13, y + 0.1, 0.58, 0.1, 0xddd5bf, { low: true, small: true });
    }
  },
  ossuary_wall(k: Loose) { // two courses of skulls and one of bone ends on the face, and a last row along the top, which the overview sees
    k.box(0.04, 0, 0.12, 1.92, 0.12, 0.76, RAMP.stone[3]); k.box(0.08, 0.12, 0.18, 1.84, 1, 0.5, 0x6b5b48);
    for (const x of [0.02, 1.84]) k.box(x, 0, 0.12, 0.14, 1.16, 0.72, RAMP.stone[2]);
    const skull = (x?: Loose, y?: Loose, z?: Loose) => { k.ball(x, y, z, 0.15, 0xddd5bf, { low: true, small: true }); for (const s of [-1, 1]) k.ball(x + s * 0.06, y + 0.025, z + 0.125, 0.036, C.dark, { low: true, small: true }); };
    for (let i = 0; i < 5; i++) { const x = 0.32 + i * 0.34; skull(x, 0.29, 0.7); skull(x, 0.83, 0.7); skull(x, 1.23, 0.5); }
    for (let i = 0; i < 9; i++) k.rod(0.24 + i * 0.19, 0.56, 0.6, 0.24 + i * 0.19, 0.56, 0.8, 0.07, 0xcbbf9f, { low: true, small: true });
  },
  open_sarcophagus(k: Loose, w: Loose, h: Loose) {
    const S = RAMP.stone;
    k.box(0.1, 0, 0.06, w - 0.2, 0.08, h - 0.12, S[3]); k.box(0.2, 0.08, 0.16, w - 0.4, 0.02, h - 0.32, C.dark, { flat: true });
    for (const x of [0.1, w - 0.22]) k.box(x, 0.08, 0.06, 0.12, 0.4, h - 0.12, S[2]);
    for (const z of [0.06, h - 0.18]) k.box(0.22, 0.08, z, w - 0.44, 0.4, 0.12, S[2]);
    k.ball(0.42, 0.28, 0.38, 0.12, 0xddd5bf, { low: true, small: true }); k.rod(0.42, 0.2, 0.5, 0.42, 0.2, 1, 0.03, 0xddd5bf, { low: true, small: true });
    for (const z of [0.58, 0.7]) k.rod(0.3, 0.22, z, 0.56, 0.22, z, 0.025, 0xddd5bf, { low: true, small: true });
    const turned = (y?: Loose, sx?: Loose, sy?: Loose, sz?: Loose, col?: Loose, o?: Loose) => { k.mesh(GEO.box, col, 0.54, y, 1.38, sx, sy, sz, o).rotation.y = -0.49; };
    turned(0.53, 0.6, 0.1, 1.04, C.sand); turned(0.595, 0.4, 0.05, 0.82, 0xe6dfce, { small: true });
  },
  bier(k: Loose, w: Loose, h: Loose) {
    for (const x of [0.2, w - 0.2]) k.rod(x, 0.36, 0.04, x, 0.36, h - 0.04, 0.035, C.wood, { low: true });
    for (const z of [0.36, h - 0.36]) for (const s of [-1, 1]) k.rod(0.5 - s * 0.32, 0, z, 0.5 + s * 0.28, 0.36, z, 0.03, C.woodD, { low: true, small: true });
    k.box(0.13, 0.2, 0.26, w - 0.26, 0.22, h - 0.52, 0x7a3d62);
    k.mesh(GEO.lowball, C.cloth, 0.5, 0.44, 1.02, 0.23, 0.17, 0.62); k.ball(0.5, 0.5, 0.46, 0.13, C.cloth, { low: true });
    for (const [z, r] of [[0.8, 0.95], [1.04, 1.02], [1.28, 0.93]]) k.mesh(GEO.lowhoop, C.gold, 0.5, 0.44, z, 0.23 * r, 0.5, 0.17 * r, { small: true }).rotation.x = Math.PI / 2;
  },
  censer(k: Loose) { // the bowl hangs from a crook that stands on the floor
    k.cyl(0.2, 0, 0.5, 0.15, 0.05, C.iron); k.cyl(0.2, 0.05, 0.5, 0.032, 1.05, C.iron, { low: true });
    k.rod(0.2, 1.08, 0.5, 0.36, 1.2, 0.5, 0.028, C.iron, { low: true, small: true }); k.rod(0.36, 1.2, 0.5, 0.58, 1.12, 0.5, 0.028, C.iron, { low: true, small: true });
    for (const [x, z] of [[0.42, 0.42], [0.74, 0.42], [0.58, 0.68]]) k.rod(0.58, 1.12, 0.5, x, 0.56, z, 0.012, C.gold, { low: true, small: true });
    k.lathe(0.58, 0.22, 0.5, [[0.1, 0], [0.05, 0.07], [0.17, 0.16], [0.2, 0.3], [0.16, 0.42], [0.06, 0.5], [0, 0.53]], C.gold, { seg: 10 });
    k.cyl(0.58, 0.5, 0.5, 0.21, 0.035, 0xa97a16, { low: true, small: true });
  },
  sealed_slab(k: Loose) {
    const S = RAMP.stone;
    for (const x of [0, 0.85]) k.box(x, 0, 0.24, 0.15, 1.28, 0.44, S[2]);
    k.box(-0.02, 1.26, 0.2, 1.04, 0.16, 0.52, S[3]); k.box(0.14, 0, 0.3, 0.72, 1.27, 0.28, 0xb4b3ad);
    for (const s of [-1, 1]) k.rod(0.5 - s * 0.36, 0.2, 0.61, 0.5 + s * 0.36, 1.1, 0.61, 0.035, C.iron, { low: true });
    k.rod(0.5, 0.65, 0.6, 0.5, 0.65, 0.66, 0.16, 0xc8323a, { small: true }); k.box(0.48, 0.55, 0.655, 0.04, 0.2, 0.015, 0x7d1820, { small: true }); k.box(0.42, 0.67, 0.655, 0.16, 0.04, 0.015, 0x7d1820, { small: true });
  },
  grave_goods(k: Loose) {
    k.lathe(0.31, 0, 0.62, [[0.09, 0], [0.2, 0.13], [0.21, 0.24], [0.1, 0.38], [0.08, 0.44], [0.14, 0.49], [0, 0.49]], 0xb0683c, { seg: 8 });
    k.lathe(0.71, 0, 0.7, [[0.09, 0], [0.08, 0.04], [0.21, 0.16], [0, 0.16]], C.gold, { seg: 10 }); k.cyl(0.71, 0.155, 0.7, 0.165, 0.01, 0xa97a16, { low: true, small: true });
    for (const [x, z] of [[0.66, 0.66], [0.78, 0.7], [0.7, 0.77]]) k.cyl(x, 0.16, z, 0.055, 0.025, 0xffe391, { low: true, small: true });
    k.rod(0.36, 0.03, 0.15, 0.9, 0.03, 0.43, 0.03, C.metal, { low: true, small: true }); k.rod(0.5, 0.04, 0.1, 0.4, 0.04, 0.3, 0.025, C.gold, { low: true, small: true });
  },
  battlement(k: Loose) { // a parapet on the north side, with the two merlons of the icon
    const S = RAMP.stone;
    k.box(0, 0, 0.08, 1, 0.55, 0.28, S[2]);
    for (const x of [0.08, 0.58]) { k.box(x, 0.55, 0.05, 0.34, 0.36, 0.36, S[2]); k.box(x - 0.015, 0.91, 0.035, 0.37, 0.05, 0.39, S[1], { small: true }); k.box(x + 0.145, 0.62, 0.405, 0.05, 0.22, 0.012, C.dark, { small: true }); }
  },
  battlement_corner(k: Loose) {
    const S = RAMP.stone;
    k.box(0.08, 0, 0.08, 0.92, 0.55, 0.28, S[2]); k.box(0.08, 0, 0.36, 0.28, 0.55, 0.64, S[2]);
    k.box(0.04, 0.55, 0.04, 0.52, 0.45, 0.52, S[2]); k.box(0.02, 1, 0.02, 0.56, 0.06, 0.56, S[1], { small: true }); k.box(0.14, 1.06, 0.14, 0.32, 0.03, 0.32, S[3], { small: true });
    k.box(0.68, 0.55, 0.05, 0.26, 0.36, 0.36, S[2]); k.box(0.05, 0.55, 0.68, 0.36, 0.36, 0.26, S[2]);
    k.box(0.665, 0.91, 0.035, 0.29, 0.05, 0.39, S[1], { small: true }); k.box(0.035, 0.91, 0.665, 0.39, 0.05, 0.29, S[1], { small: true });
  },
  banquet_table(k: Loose, w: Loose) {
    k.box(0.05, 0.4, 0.12, w - 0.1, 0.07, 0.76, C.wood); k.box(0.2, 0.33, 0.2, w - 0.4, 0.07, 0.6, C.woodD);
    for (const x of [0.15, w / 2 - 0.035, w - 0.22]) for (const z of [0.18, 0.74]) k.box(x, 0, z, 0.07, 0.4, 0.07, C.woodD);
    k.box(0.1, 0.47, 0.37, w - 0.2, 0.008, 0.26, C.red, { small: true });
    for (let i = 0; i < 5; i++) { const x = 0.45 + i * (w - 0.9) / 4; for (const z of [0.23, 0.77]) { k.cyl(x, 0.47, z, 0.1, 0.012, C.cloth, { low: true, small: true }); k.ball(x, 0.49, z, 0.045, i % 2 ? RAMP.wood[1] : 0xa9522a, { low: true, small: true }); } }
    k.cyl(w / 2, 0.478, 0.5, 0.22, 0.015, C.metal, { small: true }); k.mesh(GEO.lowball, 0xa9522a, w / 2, 0.55, 0.5, 0.17, 0.09, 0.12, { small: true });
    for (const x of [0.62, w - 0.62]) { k.cyl(x, 0.478, 0.5, 0.07, 0.02, C.gold, { low: true, small: true }); k.cyl(x, 0.49, 0.5, 0.022, 0.14, C.gold, { low: true, small: true }); k.cyl(x, 0.63, 0.5, 0.022, 0.07, C.cloth, { low: true, small: true }); k.flame(x, 0.7, 0.5, 0.032); }
    for (const x of [1.25, w - 1.25]) { k.lathe(x, 0.478, 0.47, [[0.05, 0], [0.09, 0.05], [0.085, 0.11], [0.04, 0.16], [0.055, 0.2], [0, 0.2]], 0xb0683c, { seg: 8 }); k.cyl(x + 0.19, 0.478, 0.56, 0.04, 0.09, C.gold, { low: true, small: true }); }
  },
  gate_winch(k: Loose, w: Loose) {
    for (const x of [0.12, w - 0.32]) { k.box(x, 0, 0.3, 0.2, 0.66, 0.4, C.woodD); k.box(x - 0.04, 0, 0.14, 0.28, 0.08, 0.72, C.woodD, { small: true }); }
    k.rod(0.3, 0.46, 0.5, w - 0.3, 0.46, 0.5, 0.17, C.wood);
    for (let x = 0.62; x < w - 0.6; x += 0.15) k.mesh(GEO.lowhoop, C.iron, x, 0.46, 0.5, 0.185, 0.6, 0.185, { small: true }).rotation.z = Math.PI / 2;
    for (const x of [0.07, w - 0.07]) {
      for (const [dy, dz] of [[0.34, 0.2], [0.34, -0.2], [-0.2, 0.34], [0.2, 0.34]]) k.rod(x, 0.46 - dy, 0.5 - dz, x, 0.46 + dy, 0.5 + dz, 0.03, C.woodL, { low: true, small: true });
      k.ball(x, 0.46, 0.5, 0.085, C.iron, { low: true, small: true });
    }
    for (let i = 0; i < 5; i++) { const m = k.ring(w / 2, 0.07 + i * 0.07, 0.72, 0.055, C.metal); if (i % 2) m.rotation.y = Math.PI / 2; }
  },
  murder_hole(k: Loose) { // a stone collar round the drop, with the lid pushed aside
    for (const z of [0.09, 0.75]) k.box(0.09, 0, z, 0.82, 0.04, 0.16, RAMP.stone[1], { small: true });
    for (const x of [0.09, 0.75]) k.box(x, 0, 0.25, 0.16, 0.04, 0.5, RAMP.stone[1], { small: true });
    k.box(0.25, 0.002, 0.25, 0.5, lift(LAYER.pit, 0.002), 0.5, C.dark, { flat: true });
    k.cyl(0.74, 0.04, 0.74, 0.18, 0.045, C.wood, { low: true, small: true }); k.box(0.6, 0.085, 0.725, 0.28, 0.012, 0.035, C.woodD, { small: true });
  },
  arrow_barrel(k: Loose) {
    k.lathe(0.5, 0, 0.5, [[0.2, 0], [0.26, 0.08], [0.3, 0.26], [0.27, 0.44], [0.24, 0.52], [0.21, 0.52], [0.2, 0.4], [0, 0.4]], C.wood, { ds: true });
    for (const [y, r] of [[0.1, 0.272], [0.42, 0.285]]) k.mesh(GEO.hoop, C.iron, 0.5, y, 0.5, r, r * 1.5, r);
    for (const [dx, dz, red] of [[-0.14, -0.14, 1], [0.12, -0.13, 0], [0, 0.02, 1], [-0.19, 0.06, 0], [0.19, 0.05, 1], [-0.06, 0.18, 0], [0.11, 0.16, 1]]) {
      const x = 0.5 + dx * 1.35, z = 0.5 + dz * 1.35;
      k.rod(0.5 + dx * 0.4, 0.4, 0.5 + dz * 0.4, x, 0.9, z, 0.014, C.woodL, { low: true, small: true });
      for (const a of [0, Math.PI / 2]) k.mesh(GEO.box, red ? C.red : C.cloth, x, 0.86, z, 0.09, 0.13, 0.012, { small: true }).rotation.y = a + 0.6;
    }
  },
  catapult(k: Loose, w: Loose, h: Loose) { // the arm lies back with its stone; the stop with its red pad faces north
    const c = w / 2;
    for (const x of [0.18, w - 0.18]) for (const z of [0.45, h - 0.45]) { k.rod(x - 0.07, 0.27, z, x + 0.07, 0.27, z, 0.27, C.woodD, { low: true }); k.rod(x - 0.09, 0.27, z, x + 0.09, 0.27, z, 0.07, C.iron, { low: true, small: true }); }
    for (const x of [0.34, w - 0.58]) k.box(x, 0.22, 0.1, 0.24, 0.18, h - 0.2, C.wood);
    for (const z of [0.18, h - 0.34]) k.box(0.58, 0.24, z, w - 1.16, 0.12, 0.16, C.woodD);
    k.rod(0.38, 0.46, 0.92, w - 0.38, 0.46, 0.92, 0.1, C.rope);
    for (const x of [0.46, w - 0.46]) { k.rod(x, 0.36, 0.56, x, 1.12, 0.62, 0.065, C.woodD); k.rod(x, 0.38, 0.14, x, 0.86, 0.6, 0.04, C.woodD, { small: true }); }
    k.box(0.4, 1.02, 0.54, w - 0.8, 0.13, 0.14, C.woodD); k.box(c - 0.25, 1.01, 0.53, 0.5, 0.15, 0.17, C.red);
    k.rod(c, 0.46, 0.92, c, 0.66, 1.5, 0.075, C.woodD);
    k.lathe(c, 0.6, 1.56, [[0.12, 0], [0.26, 0.1], [0.28, 0.18], [0.23, 0.18], [0.18, 0.1], [0, 0.08]], C.wood, { seg: 10, ds: true }); k.ball(c, 0.82, 1.56, 0.17, RAMP.stone[2], { low: true });
  },
  signal_fire(k: Loose) { // a square stone stand, an iron basket and a tall fire
    const S = RAMP.stone;
    k.box(0.12, 0, 0.12, 0.76, 0.14, 0.76, S[3]); k.box(0.2, 0.14, 0.2, 0.6, 0.34, 0.6, S[2]); k.box(0.16, 0.48, 0.16, 0.68, 0.07, 0.68, S[1]);
    k.cyl(0.5, 0.55, 0.5, 0.06, 0.2, C.iron, { low: true });
    k.lathe(0.5, 0.74, 0.5, [[0.08, 0], [0.22, 0.08], [0.31, 0.3], [0.28, 0.3], [0.2, 0.11], [0, 0.07]], C.iron, { seg: 10, ds: true });
    k.mesh(GEO.hoop, C.metal, 0.5, 1.04, 0.5, 0.31, 0.45, 0.31);
    k.mesh(GEO.ball, 0xff5a1e, 0.5, 0.98, 0.5, 0.23, 0.1, 0.23, { emissive: 0.9 });
    k.flame(0.5, 1.02, 0.5, 0.26); k.flame(0.39, 1.02, 0.58, 0.15); k.flame(0.62, 1.02, 0.42, 0.16);
  },
  sluice_wheel(k: Loose) { // a red handwheel on an iron post, its face to the south
    k.box(0.2, 0, 0.46, 0.6, 0.1, 0.4, C.iron); k.box(0.42, 0.1, 0.56, 0.16, 0.42, 0.16, C.iron);
    k.ring(0.5, 0.56, 0.42, 0.31, 0xdc503d); for (let i = 0; i < 3; i++) { const a = 0.35 + i * Math.PI / 3, x = Math.cos(a) * 0.3, y = Math.sin(a) * 0.3; k.rod(0.5 - x, 0.56 - y, 0.42, 0.5 + x, 0.56 + y, 0.42, 0.025, 0xdc503d, { low: true }); }
    k.rod(0.5, 0.56, 0.36, 0.5, 0.56, 0.6, 0.07, C.iron, { low: true });
  },
  pump_cylinder(k: Loose) {
    k.box(0.12, 0, 1.07, 0.76, 0.08, 0.76, C.iron); k.cyl(0.5, 0.08, 1.45, 0.34, 0.62, 0x5a9c86); k.rod(0.04, 0.3, 1.45, 0.4, 0.3, 1.45, 0.09, 0x5a9c86);
    k.cyl(0.5, 0.7, 1.45, 0.09, 0.2, C.iron, { low: true }); k.rod(0.5, 0.86, 1.62, 0.72, 1.12, 0.3, 0.045, C.iron, { low: true }); k.rod(0.62, 1.12, 0.3, 0.84, 1.12, 0.3, 0.06, C.wood, { low: true });
  },
  outfall_pipe(k: Loose) { // the mouth faces east, where the silt fan starts
    k.rod(0.06, 0.38, 0.5, 1.6, 0.38, 0.5, 0.31, 0xb0683c); for (const x of [0.5, 1.12, 1.6]) k.rod(x, 0.38, 0.5, x + 0.14, 0.38, 0.5, 0.36, 0xb0683c);
    k.rod(1.735, 0.38, 0.5, 1.75, 0.38, 0.5, 0.26, C.dark, { small: true });
    for (const x of [0.25, 0.95]) k.box(x, 0, 0.2, 0.14, 0.12, 0.6, C.stoneD);
  },
  silt_fan(k: Loose, w: Loose, h: Loose) { k.mesh(GEO.siltWide, 0x937d55, 0, 0, 0, w / 2, 1, h / 2); k.mesh(GEO.siltWet, 0x735a38, 0, 0, 0, w / 2, 1, h / 2); },
  orrery(k: Loose, w: Loose, h: Loose) {
    const X = w / 2, Z = h / 2, Y = 0.72;
    k.cyl(X, 0, Z, 0.4, 0.1, C.woodD); k.cyl(X, 0.1, Z, 0.055, 0.62, C.gold, { low: true }); k.mesh(GEO.lowball, C.gold, X, Y, Z, 0.17, 0.17, 0.17);
    for (const r of [0.86, 0.55]) k.mesh(GEO.hoop, C.gold, X, Y, Z, r, 0.5, r);
    for (const [a, r, s, col] of [[-0.6, 0.86, 0.13, C.bookBlue], [2.5, 0.86, 0.1, C.red], [1.15, 0.55, 0.085, C.cloth], [3.9, 0.55, 0.075, C.greenD]]) { const x = X + Math.cos(a) * r, z = Z + Math.sin(a) * r, y = Y + (r > 0.6 ? 0.22 : 0.12); k.rod(X, Y - 0.1, Z, x, y, z, 0.02, C.gold, { low: true }); k.ball(x, y + s, z, s, col, { low: true }); }
  },
  star_map(k: Loose, w: Loose, h: Loose) { for (const [g, col] of [[GEO.starField, 0x1d2a52], [GEO.starGold, C.gold]]) k.mesh(g, col, 0, LAYER.starMap, 0, w / 4, 1, h / 4, { flat: true, noWash: true }); },
  crystal_ball(k: Loose) { // a small round table under a purple cloth, with the ball on a gold ring
    k.lathe(0.5, 0, 0.5, [[0.43, 0], [0.35, 0.25], [0.35, 0.45], [0, 0.46]], 0x6b3f9a, { seg: 8 });
    k.mesh(GEO.lowhoop, C.gold, 0.5, 0.48, 0.5, 0.14, 0.7, 0.14); k.ball(0.5, 0.66, 0.5, 0.18, 0x8fb0ff, { emissive: 0.4, r: 0.2, small: true });
  },
  magic_mirror(k: Loose) { // an oval glass in a gilt frame, its face to the south
    k.box(0.14, 0, 0.38, 0.72, 0.07, 0.24, C.woodD); for (const x of [0.12, 0.8]) k.box(x, 0.07, 0.45, 0.08, 0.66, 0.1, C.woodD);
    k.mesh(GEO.ring, C.gold, 0.5, 0.76, 0.5, 0.31, 0.6, 0.35);
    const g = k.mesh(GEO.cyl, 0xa9c9dd, 0.5, 0.76, 0.5, 0.29, 0.03, 0.58, { emissive: 0.15, r: 0.15, m: 0.3 }); g.rotation.x = Math.PI / 2;
  },
  scroll_rack(k: Loose, w: Loose) {
    k.box(0.04, 0, 0.2, w - 0.08, 1.4, 0.06, C.woodD); for (const x of [0.02, w / 2 - 0.035, w - 0.09]) k.box(x, 0, 0.2, 0.07, 1.42, 0.56, C.woodD);
    for (const y of [0.04, 0.38, 0.72, 1.06, 1.4]) k.box(0.02, y, 0.18, w - 0.04, 0.05, 0.6, C.wood);
    for (let s = 0; s < 4; s++) for (let i = 0; i < 10; i++) { const x = 0.17 + (i % 5) * 0.165 + (i > 4 ? 0.955 : 0), y = 0.155 + s * 0.34; if ((i * 3 + s) % 7) k.rod(x, y, 0.3, x, y, 0.79, 0.065, C.cloth, { low: true }); }
    for (const [x, z, a] of [[0.3, 0.42, 0.3], [0.62, 0.5, -0.2], [1.2, 0.4, 0.15], [1.6, 0.55, -0.4]]) k.rod(x - 0.2, 1.51, z - a * 0.2, x + 0.2, 1.51, z + a * 0.2, 0.06, C.cloth, { low: true });
  },
  specimen_tank(k: Loose) { // open at the top with a gold rim, so the overview looks in at the creature
    k.cyl(0.5, 0, 0.5, 0.36, 0.18, C.gold); k.mesh(GEO.hoop, C.gold, 0.5, 1.16, 0.5, 0.32, 0.7, 0.32);
    k.cyl(0.5, 0.18, 0.5, 0.31, 0.96, 0x3fc4ab, { opacity: 0.45, emissive: 0.35, small: true });
    k.ball(0.5, 0.84, 0.5, 0.15, 0x5a2347, { low: true });
    for (let i = 0; i < 5; i++) { const a = i * TAU / 5; k.rod(0.5, 0.8, 0.5, 0.5 + Math.cos(a) * 0.23, 0.42, 0.5 + Math.sin(a) * 0.23, 0.035, 0x5a2347, { low: true }); }
  },
  book_stacks(k: Loose) { // each book is two boards and a spine round its pages
    for (const [x, z, turn, list] of [[0.3, 0.33, 0.3, [C.bookBlue, C.red, C.bookBlue]], [0.7, 0.38, -0.25, [C.red, C.bookBlue]], [0.44, 0.74, -0.5, [C.bookBlue, C.red]]] as Loose) list.forEach((col: Loose, i: Loose) => {
      const a = turn + i * 0.2, y = i * 0.12, part = (c: Loose, dx: number, dy: number, sx: number, sy: number, sz: number, o?: Loose) => { k.mesh(GEO.box, c, x + Math.cos(a) * dx, y + dy, z - Math.sin(a) * dx, sx, sy, sz, o).rotation.y = a; };
      for (const dy of [0.012, 0.108]) part(col, 0, dy, 0.42, 0.024, 0.31);
      part(col, -0.198, 0.06, 0.024, 0.08, 0.31); part(C.cloth, 0, 0.06, 0.38, 0.072, 0.28, { small: true });
    });
  },
  unfinished_golem(k: Loose, w: Loose, h: Loose) { // it lies on its back, head to the north; a peg waits for the right arm, which lies beside it
    const M = 0xb08a68, lump = (x: Loose, y: Loose, z: Loose, r: Loose) => k.ball(x, y, z, r, M, { low: true }), limb = (x: Loose, z: Loose, x2: Loose, z2: Loose, r: Loose) => k.rod(x, 0.57, z, x2, 0.57, z2, r, M, { low: true });
    k.box(0.1, 0.36, 0.1, w - 0.2, 0.08, h - 0.2, C.wood); for (const x of [0.16, w - 0.28]) for (const z of [0.16, h - 0.28]) k.box(x, 0, z, 0.12, 0.36, 0.12, C.woodD);
    lump(1, 0.61, 0.31, 0.19); k.box(0.64, 0.44, 0.48, 0.72, 0.32, 0.5, M); k.box(0.74, 0.44, 0.98, 0.52, 0.24, 0.16, M);
    lump(0.55, 0.59, 0.61, 0.16); limb(0.5, 0.65, 0.42, 1.08, 0.1); lump(0.41, 0.57, 1.16, 0.13); k.box(1.36, 0.54, 0.55, 0.09, 0.12, 0.12, C.woodD);
    for (const x of [0.85, 1.15]) { limb(x, 1.1, x, 1.62, 0.125); lump(x, 0.6, 1.68, 0.14); }
    lump(1.6, 0.57, 0.98, 0.13); limb(1.6, 1, 1.72, 1.44, 0.1); lump(1.73, 0.57, 1.52, 0.13);
    for (const [x, z, s, y] of [[0.93, 0.29, 0.045, 0.785], [1.07, 0.29, 0.045, 0.785], [1, 0.71, 0.12, 0.77]]) k.mesh(GEO.gem, 0x7df0d8, x, y, z, s, s * 0.4, s, { emissive: 0.9, small: true });
  },
  rubble_scatter(k: Loose) { for (const [g, col] of [[GEO.rubble, C.stone], [GEO.rubbleLight, C.sand]]) k.mesh(g, col, 0, 0, 0, 1, 1, 1, { small: true }); },
  leaf_scatter(k: Loose) { for (const [g, col] of [[GEO.leavesRed, 0x96401f], [GEO.leavesGold, 0xb57a26]]) k.mesh(g, col, 0, LAYER.leaves, 0, 1, 1, 1, { ds: true, flat: true }); },
  // #46 sewer pack. The eight share their brick, stone, iron and foam, and four shapes (box, lowcyl, lowball, dome), so that pieces standing near each other draw together.
  floor_grate(k: Loose) { // a stone frame round a black drop, with iron bars across it
    const S = RAMP.stone[1], F = { small: true }, T = LAYER.grateTop; // low on purpose: what a DM lays on a grate has to show over it
    for (const z of [0.08, 0.81]) k.box(0.08, 0, z, 0.84, T, 0.11, S, F);
    for (const x of [0.08, 0.81]) k.box(x, 0, 0.19, 0.11, T, 0.62, S, F);
    k.box(0.19, 0, 0.19, 0.62, LAYER.grate, 0.62, C.dark, F);
    for (const x of [0.265, 0.405, 0.545, 0.685]) k.box(x, LAYER.grate, 0.19, 0.05, lift(LAYER.grateBars, LAYER.grate), 0.62, C.metal, F);
    k.box(0.19, LAYER.grate, 0.47, 0.62, lift(T, LAYER.grate), 0.06, C.metal, F);
  },
  pipe_manifold(k: Loose) { // a header at the back, three pipes out of it that step down to open ends in front, and a valve wheel on the middle one
    const R = 0xb0683c, L = { low: true }, D = { low: true, small: true };
    k.rod(0.08, 0.72, 0.2, 1.92, 0.72, 0.2, 0.17, R, L);
    for (const x of [0.04, 1.86]) k.rod(x, 0.72, 0.2, x + 0.1, 0.72, 0.2, 0.21, C.iron, D);
    for (const x of [0.4, 1, 1.6]) {
      k.rod(x, 0.72, 0.2, x, 0.72, 0.6, 0.13, R, L); k.ball(x, 0.72, 0.6, 0.14, R, { low: true }); k.rod(x, 0.72, 0.6, x, 0.36, 0.6, 0.13, R, L);
      k.ball(x, 0.36, 0.6, 0.14, R, { low: true }); k.rod(x, 0.36, 0.6, x, 0.36, 0.86, 0.13, R, L);
      k.rod(x, 0.72, 0.36, x, 0.72, 0.45, 0.18, C.iron, D); k.rod(x, 0.36, 0.8, x, 0.36, 0.89, 0.19, C.iron, D); k.cyl(x, 0, 0.6, 0.06, 0.26, C.iron, D);
      k.mesh(GEO.lowcyl, C.dark, x, 0.36, 0.895, 0.11, 0.02, 0.11, { small: true }).rotation.x = Math.PI / 2; // the open mouth
    }
    k.rod(1, 0.8, 0.6, 1, 0.99, 0.6, 0.035, C.iron, D); k.mesh(GEO.lowhoop, 0xdc503d, 1, 0.99, 0.6, 0.19, 0.55, 0.19, { small: true });
    for (const a of [0.2, 1.77]) k.rod(1 - Math.cos(a) * 0.18, 0.99, 0.6 - Math.sin(a) * 0.18, 1 + Math.cos(a) * 0.18, 0.99, 0.6 + Math.sin(a) * 0.18, 0.022, 0xdc503d, D);
  },
  refuse_heap(k: Loose) { // a mound of rags with half a plate, a cracked pot and shards
    const M = 0x857052, F = { small: true }, turned = (m: Loose, y: Loose, z?: Loose) => { m.rotation.y = y; m.rotation.z = z || 0; return m; };
    k.mesh(GEO.dome, M, 0.5, 0, 0.53, 0.47, 0.27, 0.44); k.mesh(GEO.dome, M, 0.33, 0, 0.37, 0.24, 0.2, 0.23, F);
    turned(k.mesh(GEO.box, C.red, 0.31, 0.2, 0.6, 0.32, 0.035, 0.24, F), 0.5, 0.35); turned(k.mesh(GEO.box, C.greenD, 0.68, 0.19, 0.67, 0.3, 0.035, 0.22, F), -0.6, -0.4);
    const plate = k.mesh(GEO.lowcyl, C.cloth, 0.46, 0.32, 0.32, 0.21, 0.035, 0.21, F); plate.rotation.x = 0.55;
    k.mesh(GEO.lowhoop, C.bookBlue, 0.46, 0.335, 0.338, 0.14, 0.4, 0.14, F).rotation.x = 0.55;
    k.ball(0.72, 0.25, 0.43, 0.15, 0xb0683c, { low: true }); k.cyl(0.72, 0.385, 0.43, 0.075, 0.015, C.dark, { low: true, small: true });
    for (const [x, y, z, a] of [[0.22, 0.14, 0.8, 0.4], [0.55, 0.26, 0.57, 1.3], [0.8, 0.12, 0.72, -0.7]]) turned(k.mesh(GEO.box, C.cloth, x, y, z, 0.11, 0.025, 0.07, F), a, 0.3);
  },
  drain_mouth(k: Loose) { // a brick vault with a ring of stone round its mouth, barred, and water running out
    const B = 0x8c4635, S = RAMP.stone[1], F = { small: true };
    k.box(0.08, 0, 0.06, 0.84, 0.72, 0.54, B);
    const vault = k.mesh(GEO.lowhalfX, B, 0.5, 0.72, 0.33, 0.54, 0.3, 0.42); vault.rotation.y = Math.PI / 2;
    for (const [i, y] of [0.17, 0.35, 0.53, 0.71].entries()) { // mortar courses on the back and both sides, with the upright joints staggered
      k.box(0.076, y, 0.052, 0.848, 0.016, 0.008, S, F); for (const x of [0.076, 0.916]) k.box(x, y, 0.06, 0.008, 0.016, 0.48, S, F);
      for (const x of i % 2 ? [0.3, 0.68] : [0.18, 0.49, 0.8]) k.box(x, y - 0.164, 0.052, 0.016, 0.164, 0.008, S, F);
    }
    for (const z of [0.075, 0.33]) k.mesh(GEO.arc, S, 0.5, 0.72, z, 0.42, 0.31, 0.34, F).rotation.z = Math.PI; // two stone ribs over the vault, which show from above
    k.box(0.24, 0, 0.6, 0.52, 0.5, 0.02, C.dark, F);
    k.mesh(GEO.lowcyl, C.dark, 0.5, 0.5, 0.61, 0.26, 0.02, 0.26, F).rotation.x = Math.PI / 2;
    for (const x of [0.15, 0.75]) k.box(x, 0, 0.6, 0.1, 0.5, 0.07, S, F); for (const x of [0.06, 0.84]) k.box(x, 0, 0.54, 0.1, 0.74, 0.08, S, F);
    const arch = k.mesh(GEO.arc, S, 0.5, 0.5, 0.635, 0.3, 0.3, 0.3, F); arch.rotation.z = Math.PI;
    const rim = k.mesh(GEO.arc, S, 0.5, 0.72, 0.58, 0.42, 0.31, 0.34, F); rim.rotation.z = Math.PI; // the stone rim of the vault, which shows from behind and from above
    for (const x of [0.33, 0.44, 0.56, 0.67]) k.box(x - 0.022, 0, 0.638, 0.044, 0.5 + Math.sqrt(0.0676 - (x - 0.5) * (x - 0.5)), 0.044, C.metal, F);
    k.box(0.25, 0.3, 0.65, 0.5, 0.04, 0.025, C.metal, F);
    k.box(0.3, 0, 0.67, 0.4, 0.018, 0.14, 0x63b0a0, F); k.box(0.18, 0, 0.81, 0.64, 0.018, 0.13, 0x63b0a0, F);
  },
  channel_weir(k: Loose) { // a lip of stone blocks that stands out of the water, and white water rolling below it. No part is flat on a floor, so it needs no layer
    const F = { small: true }, W = 0xf2f9fd;
    for (let i = 0; i < 5; i++) k.box(0.02 + i * 0.393, -0.06, 0.28 + (i % 2) * 0.035, 0.37, i % 2 ? 0.14 : 0.17, 0.29, i % 2 ? C.stoneD : RAMP.stone[1], F);
    k.box(0.04, -0.06, 0.56, 1.92, 0.04, 0.12, W, F);
    for (let i = 0; i < 6; i++) k.mesh(GEO.lowball, W, 0.25 + i * 0.3, -0.035, 0.66 + (i % 2) * 0.05, i % 2 ? 0.22 : 0.25, 0.062, i % 2 ? 0.17 : 0.14, F); // wide enough to run together on a dry floor too
    for (const [x, z, r] of [[0.28, 0.9, 0.05], [0.93, 0.87, 0.038], [1.5, 0.92, 0.055]]) k.mesh(GEO.lowball, W, x, -0.035, z, r, 0.03, r, F);
  },
  scum_patch(k: Loose) { // a ragged skin of muck with bubbles. Low domes from under the water, so it floats there and shows as a slick on a dry floor
    const M = 0x6d7a26, B = 0xc3cc62, F = { small: true };
    for (const [x, z, r, t] of [[0.49, 0.5, 0.44, 0.08], [0.27, 0.68, 0.22, 0.075], [0.73, 0.32, 0.21, 0.072], [0.68, 0.7, 0.17, 0.07]]) k.mesh(GEO.dome, M, x, -0.045, z, r, t, r, F);
    for (const [x, z, r] of [[0.36, 0.38, 0.11], [0.62, 0.6, 0.085], [0.42, 0.72, 0.06], [0.71, 0.34, 0.052]]) k.mesh(GEO.lowball, B, x, 0.025, z, r, r * 0.7, r, F);
  },
  flotsam(k: Loose) { // two planks, a broken one and a wet rag, awash
    const F = { small: true }, turned = (col: Loose, x: Loose, y: Loose, z: Loose, sx: Loose, sy: Loose, sz: Loose, a: Loose) => { k.mesh(GEO.box, col, x, y, z, sx, sy, sz, F).rotation.y = a; };
    turned(C.woodL, 0.47, -0.012, 0.3, 0.8, 0.08, 0.17, -0.34); turned(C.wood, 0.53, -0.015, 0.73, 0.74, 0.08, 0.17, 0.24); turned(C.woodL, 0.73, -0.002, 0.48, 0.44, 0.08, 0.15, -1.2);
    turned(C.red, 0.23, -0.008, 0.54, 0.29, 0.08, 0.24, 0.5); turned(C.red, 0.31, -0.01, 0.62, 0.18, 0.08, 0.16, -0.3);
    for (const [x, z, a] of [[0.17, 0.11, 0.3], [0.8, 0.92, -0.25], [0.91, 0.17, -0.8]]) turned(0xf2f9fd, x, -0.04, z, 0.24, 0.012, 0.03, a);
  },
  sludge_vat(k: Loose, w: Loose, h: Loose) { // a square brick tank with a stone coping, full of muck, with a paddle left in it
    const B = 0x8c4635, S = RAMP.stone[1], M = 0x6d7a26, U = 0xc3cc62, F = { small: true };
    for (const z of [0.08, h - 0.28]) k.box(0.08, 0, z, w - 0.16, 0.58, 0.2, B);
    for (const x of [0.08, w - 0.28]) k.box(x, 0, 0.28, 0.2, 0.58, h - 0.56, B);
    for (const z of [0.05, h - 0.31]) k.box(0.05, 0.58, z, w - 0.1, 0.08, 0.26, S, F);
    for (const x of [0.05, w - 0.31]) k.box(x, 0.58, 0.31, 0.26, 0.08, h - 0.62, S, F);
    for (const y of [0.19, 0.38]) { k.box(0.076, y, h - 0.084, w - 0.152, 0.016, 0.008, S, F); for (const x of [0.076, w - 0.084]) k.box(x, y, 0.08, 0.008, 0.016, h - 0.16, S, F); }
    k.box(0.28, 0.44, 0.28, w - 0.56, 0.1, h - 0.56, M, F);
    for (const [x, z, r] of [[0.64, 0.72, 0.14], [1.36, 1.3, 0.12], [0.62, 1.38, 0.085], [1.02, 1.06, 0.065], [1.42, 0.62, 0.055]]) k.mesh(GEO.lowball, U, x, 0.54, z, r, r * 0.65, r, F);
    k.rod(1.1, 0.5, 1.06, 1.86, 0.82, 0.22, 0.045, C.wood, { low: true }); k.mesh(GEO.box, C.wood, 1.1, 0.55, 1.06, 0.3, 0.07, 0.2, F).rotation.y = 0.83;
  },
  // #46 desert pack. The pieces share a few colours (sandstone, its shade, ivory, sand, dark coat, gold) and shapes (box, lowcyl, lowball, dome, pyr), so that pieces standing near each other draw together.
  half_buried_wall(k: Loose) { // stepped courses that sink toward the east, a painted frieze on the front only, a fallen block, and sand banked over the low end
    const S = 0xbd8c51, J = 0x7d5a32, T = 0x2a9d94, F = { small: true };
    for (const [x, w, h] of [[0.08, 0.18, 0.74], [0.26, 0.2, 0.86], [0.46, 0.56, 1.06], [1.02, 0.44, 0.88], [1.46, 0.44, 0.74]]) k.box(x, 0, 0.3, w, h, 0.36, S);
    k.box(0.1, 0.34, 0.65, 1.66, 0.28, 0.03, T, F);
    for (let i = 0; i < 9; i++) { const m = k.mesh(GEO.box, 0xece4cc, 0.2 + i * 0.165, 0.48, 0.684, 0.2, 0.035, 0.012, F); m.rotation.z = i % 2 ? -0.7 : 0.7; } // the zigzag
    for (const z of [0.296, 0.656]) { k.box(0.1, 0.17, z, 1.78, 0.022, 0.008, J, F); k.box(0.1, 0.68, z, 1.36, 0.022, 0.008, J, F); for (const x of [0.36, 0.72, 1.08]) k.box(x, 0, z, 0.026, 0.17, 0.008, J, F); }
    for (const [x, h] of [[0.46, 1.06], [0.74, 1.06], [1.02, 1.06], [1.46, 0.88]]) k.box(x - 0.013, 0.68, 0.292, 0.026, h - 0.67, 0.376, J, F); // joints that show from above
    k.mesh(GEO.box, S, 0.2, 0.07, 0.86, 0.2, 0.14, 0.17).rotation.y = 0.25; // the fallen block
    k.mesh(GEO.dome, SAND, 1.6, 0, 0.56, 0.4, 0.6, 0.44); k.mesh(GEO.dome, SAND, 1.3, 0, 0.72, 0.36, 0.24, 0.27);
  },
  broken_column(k: Loose) { // a slim fluted shaft snapped off on a slant, a lapis band low on it, and its fallen drum lying beside it
    const I = 0xece4cc;
    k.box(0.08, 0, 0.1, 0.52, 0.1, 0.52, 0xbd8c51);
    k.mesh(GEO.column, I, 0, 0, 0, 1, 1, 1); k.mesh(GEO.columnBreak, 0x8c795a, 0, 0, 0, 1, 1, 1, { small: true });
    k.cyl(0.34, 0.16, 0.36, 0.215, 0.11, 0x2f5fb0, { low: true, small: true });
  },
  buried_head(k: Loose) { // a giant face that lies back in the sand, so it shows from above, from the front and from behind
    const P = 0xa8a18f, D = 0x6f6a62, F = { small: true }, a = 0.9, ca = Math.cos(a), sa = Math.sin(a);
    // a part at (x, y, z) from the middle of the head, which faces +z and is tipped back by a
    const at = (geo: Loose, col: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, o?: Loose) => { const m = k.mesh(geo, col, 1 + x, 0.44 + y * ca + z * sa, 1.02 - y * sa + z * ca, sx, sy, sz, o); m.rotation.x = -a; return m; };
    at(GEO.ball, P, 0, 0, 0, 0.52, 0.68, 0.42);
    at(GEO.dome, D, 0, 0.3, -0.02, 0.53, 0.45, 0.45); // the cap of stone over the brow
    at(GEO.box, D, 0, 0.3, 0.3, 0.86, 0.09, 0.2, F);
    at(GEO.gem, 0x9458c8, 0, 0.36, 0.43, 0.09, 0.12, 0.06, F);
    // The folds of its headdress, over the cap from the brow to the back, so that it reads as a head from above and from behind too
    for (const x of [-0.3, -0.1, 0.1, 0.3]) for (let i = 0; i < 3; i++) {
      const t = -0.1 - i * 0.4, k2 = Math.sqrt(1 - (x / 0.53) ** 2);
      at(GEO.box, P, x, 0.3 + Math.cos(t) * 0.45 * k2, -0.02 + Math.sin(t) * 0.45 * k2, 0.06, 0.04, 0.21 * k2, F).rotation.x = t - a;
    }
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) at(GEO.box, i % 2 ? P : D, s * (0.5 + i * 0.035), 0.16 - i * 0.17, -0.1, 0.09, 0.15, 0.3, F); // the striped lappets beside the ears
    for (const s of [-1, 1]) {
      const brow = at(GEO.box, D, s * 0.19, 0.16, 0.41, 0.28, 0.055, 0.07, F); brow.rotation.z = -s * 0.2;
      at(GEO.box, D, s * 0.2, 0.048, 0.39, 0.22, 0.09, 0.04, F); at(GEO.box, P, s * 0.2, 0.082, 0.405, 0.25, 0.028, 0.04, F); // a closed eye under its lid
      at(GEO.box, P, s * 0.53, -0.02, 0, 0.11, 0.28, 0.13, F);
    }
    at(GEO.box, P, 0, -0.02, 0.45, 0.11, 0.3, 0.16, F); at(GEO.box, P, 0, -0.17, 0.51, 0.17, 0.11, 0.24, F); // the nose stands out far enough to show from the side
    at(GEO.box, D, 0, -0.34, 0.39, 0.34, 0.055, 0.06, F); at(GEO.box, D, 0, -0.41, 0.365, 0.24, 0.05, 0.06, F);
    for (const [x, z, rx, h, rz] of [[1, 1.66, 0.68, 0.22, 0.3], [0.42, 1.28, 0.36, 0.22, 0.46], [1.6, 1.18, 0.36, 0.34, 0.46], [1, 0.42, 0.66, 0.2, 0.36]]) k.mesh(GEO.dome, SAND, x, 0, z, rx, h, rz);
  },
  sand_drift(k: Loose) { // flat, so that what a DM lays on it shows whole: the dark edge and the ripples in one shape, and the pale sand between them
    const F = { flat: true, ds: false };
    k.mesh(GEO.driftDark, 0xa2722f, 0, LAYER.drift, 0, 1, 1, 1, F); k.mesh(GEO.driftSand, 0xf3e1a8, 0, LAYER.drift, 0, 1, 1, 1, F);
  },
  jackal_statue(k: Loose) { // a seated jackal on a plinth: tall ears, a long muzzle, a gold collar and its tail curled round
    const B = 0x3a3742, G = C.gold, F = { small: true }, L = { low: true };
    k.box(0.14, 0, 0.14, 0.72, 0.3, 0.72, 0xbd8c51); k.box(0.1, 0.3, 0.1, 0.8, 0.08, 0.8, 0xece4cc, F);
    for (const x of [0.36, 0.64]) { k.ball(x, 0.53, 0.4, 0.15, B, L); k.rod(x + (x < 0.5 ? 0.04 : -0.04), 0.38, 0.69, x + (x < 0.5 ? 0.04 : -0.04), 0.78, 0.6, 0.06, B, L); k.ball(x + (x < 0.5 ? 0.04 : -0.04), 0.41, 0.73, 0.065, B, L); }
    k.rod(0.5, 0.5, 0.4, 0.5, 0.92, 0.56, 0.17, B, L); k.rod(0.5, 0.86, 0.55, 0.5, 1.14, 0.57, 0.095, B, L);
    k.mesh(GEO.lowcyl, G, 0.5, 0.95, 0.555, 0.135, 0.075, 0.135).rotation.x = 0.35; // the collar
    k.ball(0.5, 1.2, 0.58, 0.14, B, L);
    k.spike(0.5, 1.19, 0.62, 0.5, 1.09, 0.94, 0.12, B, { thin: true });
    for (const s of [-1, 1]) { k.spike(0.5 + s * 0.08, 1.28, 0.55, 0.5 + s * 0.17, 1.6, 0.5, 0.085, B, { thin: true }); k.spike(0.5 + s * 0.09, 1.32, 0.6, 0.5 + s * 0.15, 1.5, 0.56, 0.035, G, { thin: true, small: true }); k.spike(0.5 + s * 0.07, 1.22, 0.68, 0.5 + s * 0.07, 1.25, 0.74, 0.035, G, { thin: true, small: true }); }
    for (const [x1, z1, x2, z2] of [[0.56, 0.24, 0.8, 0.34], [0.8, 0.34, 0.82, 0.6], [0.82, 0.6, 0.72, 0.76]]) k.rod(x1, 0.43, z1, x2, 0.43, z2, 0.05, B, L);
  },
  stone_stele(k: Loose) { // a slab of rose granite with a rounded head on a base; the invented marks are on the front only
    const R = 0xb4634f, M = 0xece4cc, Z = 0.602, F = { small: true };
    k.box(0.14, 0, 0.32, 0.72, 0.14, 0.36, 0x7d5a32, F);
    k.box(0.22, 0.14, 0.42, 0.56, 1, 0.18, R);
    k.mesh(GEO.lowhalfX, R, 0.5, 1.14, 0.51, 0.18, 0.28, 0.28).rotation.y = Math.PI / 2;
    const bar = (x: number, y: number, w: number, h: number, t?: number) => { const m = k.mesh(GEO.box, M, x, y, Z, w, h, 0.012, F); m.rotation.z = t || 0; };
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8; bar(0.5 + Math.cos(a) * 0.085, 1.18 + Math.sin(a) * 0.085, 0.076, 0.028, a + Math.PI / 2); } bar(0.5, 1.18, 0.035, 0.035); bar(0.37, 1.13, 0.1, 0.03, 0.55); bar(0.63, 1.13, 0.1, 0.03, -0.55);
    for (let i = 0; i < 4; i++) bar(0.335 + i * 0.11, 0.92, 0.14, 0.03, i % 2 ? -0.6 : 0.6);
    bar(0.37, 0.77, 0.14, 0.03); bar(0.43, 0.7, 0.03, 0.17); bar(0.39, 0.63, 0.09, 0.03); bar(0.64, 0.77, 0.14, 0.03); bar(0.58, 0.66, 0.03, 0.25); bar(0.64, 0.55, 0.14, 0.03);
    bar(0.5, 0.43, 0.4, 0.03); for (const x of [0.36, 0.5, 0.64]) bar(x, 0.33, 0.04, 0.06);
  },
  dig_hoist(k: Loose) { // a plank-rimmed pit, a tripod over it with a pulley at its head, a rope, a bucket of sand, and the spoil at one side
    const D = 0x6b4622, J = 0x7d5a32, E = 0xece4cc, F = { small: true }, L = { low: true };
    for (const z of [0.53, 1.51]) k.box(0.4, 0, z, 1.2, 0.07, 0.13, J, F);
    for (const x of [0.4, 1.47]) k.box(x, 0, 0.66, 0.13, 0.07, 0.85, J, F);
    k.box(0.53, 0, 0.66, 0.94, LAYER.pit, 0.85, C.dark, F);
    for (const [x, z] of [[1, 0.14], [0.18, 1.8], [1.82, 1.8]]) k.rod(x, 0, z, 1 + (x - 1) * 0.05, 1.64, 0.9 + (z - 0.9) * 0.05, 0.06, D, L);
    k.cyl(1, 1.5, 0.9, 0.11, 0.09, E, L); // the lashing
    k.rod(1.01, 1.4, 1.0, 1.13, 1.4, 1.0, 0.13, C.gold, L); // the pulley
    k.rod(1.07, 1.38, 1.13, 1.07, 0.74, 1.18, 0.018, E, L);
    for (const s of [-1, 1]) k.rod(1.07 + s * 0.17, 0.6, 1.18, 1.07, 0.76, 1.18, 0.012, E, L);
    k.cyl(1.07, 0.34, 1.18, 0.19, 0.27, D, L); for (const y of [0.38, 0.54]) k.cyl(1.07, y, 1.18, 0.2, 0.04, E, L); // the bucket and its two bands
    k.mesh(GEO.dome, SAND, 1.07, 0.6, 1.18, 0.17, 0.11, 0.17);
    k.mesh(GEO.dome, SAND, 1.64, 0, 0.38, 0.33, 0.36, 0.32); k.mesh(GEO.dome, SAND, 1.52, 0, 0.68, 0.11, 0.09, 0.1); k.mesh(GEO.dome, SAND, 1.83, 0, 0.72, 0.09, 0.07, 0.08);
  },
  pot_shards(k: Loose) { // flat pieces of a red pot with its black zigzag, low enough for a stain or a track to show whole on them
    const F = { flat: true };
    k.mesh(GEO.shards, 0xc4502c, 0, LAYER.shards, 0, 1, 1, 1, F); k.mesh(GEO.shardPaint, C.dark, 0, LAYER.shards, 0, 1, 1, 1, F);
  },
  // #46 cave pack. Each colour of a piece is one shape built in geometry.ts, so that a piece costs one draw call a colour. The two that give light also glow.
  shelf_fungus(k: Loose) { // a dark knob of rock with three pale brackets round it, west, east and south, each with a greener crown
    k.mesh(GEO.fungusRock, 0x6b6259, 0, 0, 0, 1, 1, 1);
    k.mesh(GEO.fungusShelves, 0xb9d466, 0, 0, 0, 1, 1, 1, { emissive: 0.18 }); k.mesh(GEO.fungusCrowns, 0x7d9a24, 0, 0, 0, 1, 1, 1, { emissive: 0.22, small: true });
  },
  glow_lichen(k: Loose, w: Loose, h: Loose) { // flat rosettes, pale at their hearts, at one height, so that what a DM lays on them shows whole. They fill the size a DM gives them
    const F = { flat: true, emissive: 0.25 };
    k.mesh(GEO.lichenCrust, 0x12806e, 0, LAYER.lichen, 0, w / 2, 1, h / 2, F); k.mesh(GEO.lichenHeart, 0x3cbfa8, 0, LAYER.lichen, 0, w / 2, 1, h / 2, F);
  },
  puffballs(k: Loose) {
    k.mesh(GEO.puffGlobes, 0xcfccc4, 0, 0, 0, 1, 1, 1); k.mesh(GEO.puffMouths, 0x4a3018, 0, 0, 0, 1, 1, 1, { small: true }); k.mesh(GEO.puffDust, 0xa8641f, 0, 0, 0, 1, 1, 1, { small: true, emissive: 0.15 });
  },
  cave_column(k: Loose) { // from the floor to the roof, cream-grey rock with a dark foot and a cracked top as on the map
    k.mesh(GEO.caveShaft, 0xbfb297, 0, 0, 0, 1, 1, 1); k.mesh(GEO.caveBands, 0x857966, 0, 0, 0, 1, 1, 1);
  },
  flowstone(k: Loose) { // cream folds that reach south from a dark back, striped with amber
    k.mesh(GEO.flowRock, 0x6b6259, 0, 0, 0, 1, 1, 1); k.mesh(GEO.flowFolds, 0xd6bf90, 0, 0, 0, 1, 1, 1); k.mesh(GEO.flowStripes, 0xc8933f, 0, 0, 0, 1, 1, 1, { small: true });
  },
  rimstone_pool(k: Loose, w: Loose, h: Loose) { // four rimmed basins and the spills between them, all side by side at one height, in the size a DM gives them
    const F = { flat: true };
    k.mesh(GEO.rimRims, 0xa8946a, 0, LAYER.rimstone, 0, w / 2, 1, h / 2, F); k.mesh(GEO.rimDeep, 0x1f5a6a, 0, LAYER.rimstone, 0, w / 2, 1, h / 2, F); k.mesh(GEO.rimPale, 0x3f8a99, 0, LAYER.rimstone, 0, w / 2, 1, h / 2, F);
  },
  egg_sacs(k: Loose) {
    k.mesh(GEO.eggSacs, 0xd5cde6, 0, 0, 0, 1, 1, 1); k.mesh(GEO.eggSpots, 0x6d3f94, 0, 0, 0, 1, 1, 1, { small: true }); k.mesh(GEO.eggSilk, 0xf4f2f8, 0, 0, 0, 1, 1, 1, { small: true });
  },
  cocoon(k: Loose) {
    k.mesh(GEO.cocoonBody, 0xd9ccaa, 0.5, 0, 0.5, 1, 1, 1); k.mesh(GEO.cocoonWraps, 0x7a6c50, 0, 0, 0, 1, 1, 1, { small: true }); k.mesh(GEO.cocoonSilk, 0xf4f2f8, 0, 0, 0, 1, 1, 1, { small: true });
  },
  // #46 winter pack. Snow is white with blue on its sides, so that it shows on a white floor. Boxes, balls and rods in colours that other pieces use are batched with theirs
  snow_house(k: Loose, w: Loose, h: Loose) { // the dome and its tunnel, the blue joints of its blocks, the dark door to the south and the hide rolled over it
    k.press(w, h, 2, 2);
    k.mesh(GEO.snowHouse, SNOW_CUT, 0, 0, 0, 1, 1, 1); k.mesh(GEO.snowJoints, SNOW_SIDE, 0, 0, 0, 1, 1, 1, { small: true });
    k.box(0.79, 0, 1.955, 0.42, 0.36, 0.012, C.dark, { small: true }); k.box(0.86, 0.36, 1.955, 0.28, 0.1, 0.012, C.dark, { small: true });
    k.rod(0.72, 0.52, 1.98, 1.28, 0.52, 1.98, 0.07, HIDE_ROLL, { low: true, small: true });
    for (const x of [0.86, 1.12]) k.box(x, 0.44, 1.95, 0.025, 0.16, 0.07, C.rope, { small: true });
  },
  snow_wall(k: Loose, w: Loose, h: Loose) { // a curve of cut blocks with a blue face to the south, and the wooden shovel in its shelter
    k.press(w, h, 2, 1);
    k.mesh(GEO.wallBlocks, SNOW_CUT, 0, 0, 0, 1, 1, 1); k.mesh(GEO.wallFace, SNOW_SIDE, 0, 0, 0, 1, 1, 1, { small: true });
    k.rod(0.82, 0.05, 0.93, 1.42, 0.42, 0.62, 0.025, C.wood, { low: true, small: true }); k.box(0.6, 0, 0.84, 0.26, 0.04, 0.17, C.wood); k.rod(1.36, 0.44, 0.6, 1.5, 0.4, 0.66, 0.025, C.wood, { low: true, small: true });
  },
  snow_drift(k: Loose, w: Loose, h: Loose) { // flat, so that what a DM lays on it shows whole, in the size a DM gives it, and the twigs that stick out of it
    const F = { flat: true }, sx = w / 2, sz = h;
    k.mesh(GEO.snowWhite, SNOW, 0, LAYER.snowDrift, 0, sx, 1, sz, F); k.mesh(GEO.snowBlue, SNOW_SIDE, 0, LAYER.snowDrift, 0, sx, 1, sz, F);
    for (const [x, y, z] of [[0.38, 0.2, 0.16], [0.56, 0.25, 0.1], [0.74, 0.18, 0.18]]) k.rod(0.56 * sx, 0, 0.36 * sz, x * sx, y, z * sz, 0.018, C.woodD, { low: true, small: true });
  },
  ice_hole(k: Loose, w: Loose, h: Loose) { // flat water, ice and fish in the size a DM gives them, and a rod on a peg with its line in the water
    const F = { flat: true };
    k.mesh(GEO.holeWater, ICE_WATER, 0, LAYER.iceHole, 0, w, 1, h, F); k.mesh(GEO.holeRim, SNOW, 0, LAYER.iceHole, 0, w, 1, h, F);
    k.rod(0.93 * w, 0.14, 0.08 * h, 0.45 * w, 0.2, 0.42 * h, 0.024, C.wood, { low: true, small: true });
    k.rod(0.76 * w, 0, 0.22 * h, 0.76 * w, 0.16, 0.22 * h, 0.022, C.woodD, { low: true, small: true });
    k.rod(0.45 * w, 0.2, 0.42 * h, 0.42 * w, 0, 0.56 * h, 0.006, C.rope, { low: true, small: true });
  },
  sled(k: Loose, w: Loose, h: Loose) { // two runners that curl up at the south end, slats, the rolled blanket and the load roped down
    k.press(w, h, 1, 2);
    for (const x of [0.12, 0.8]) {
      k.box(x, 0, 0.08, 0.08, 0.08, 1.55, C.woodD);
      k.rod(x + 0.04, 0.04, 1.6, x + 0.04, 0.22, 1.86, 0.045, C.woodD, { low: true }); k.rod(x + 0.04, 0.22, 1.86, x + 0.04, 0.45, 1.88, 0.045, C.woodD, { low: true }); k.rod(x + 0.04, 0.45, 1.88, x + 0.04, 0.5, 1.72, 0.04, C.woodD, { low: true, small: true });
    }
    for (const z of [0.16, 0.52, 0.9, 1.28]) k.box(0.13, 0.08, z, 0.74, 0.05, 0.11, C.wood);
    k.box(0.14, 0.26, 1.72, 0.72, 0.05, 0.06, C.wood);
    k.mesh(GEO.lowball, SLED_LOAD, 0.5, 0.26, 0.95, 0.24, 0.22, 0.5);
    k.rod(0.24, 0.3, 0.32, 0.76, 0.3, 0.32, 0.13, C.red, { low: true });
    for (const z of [0.74, 1.12]) { k.box(0.25, 0.13, z, 0.04, 0.3, 0.05, C.rope, { small: true }); k.box(0.71, 0.13, z, 0.04, 0.3, 0.05, C.rope, { small: true }); k.box(0.27, 0.45, z, 0.46, 0.03, 0.05, C.rope, { small: true }); }
    k.rod(0.16, 0.34, 1.86, 0.5, 0.12, 1.98, 0.018, C.rope, { low: true, small: true }); k.rod(0.5, 0.12, 1.98, 0.84, 0.34, 1.86, 0.018, C.rope, { low: true, small: true });
  },
  hide_rack(k: Loose, w: Loose, h: Loose) { // an A of two frames under one ridge pole, a pelt laced into each, so that a pelt shows from every side and from above
    k.press(w, h, 2, 1);
    const half = RACK_TOP * Math.tan(RACK_LEAN), z = (y: number, side: number) => 0.5 + side * (RACK_TOP - y) * Math.tan(RACK_LEAN);
    for (const x of [0.13, 1.87]) for (const side of [1, -1]) k.rod(x, 0, 0.5 + side * half, x, 1.24, z(1.24, side), 0.045, C.woodD, { low: true });
    k.rod(0.06, RACK_TOP, 0.5, 1.94, RACK_TOP, 0.5, 0.045, C.wood, { low: true });
    for (const side of [1, -1]) {
      k.rod(0.06, 0.1, z(0.1, side), 1.94, 0.1, z(0.1, side), 0.035, C.wood, { low: true });
      const at = (x: number, up: number) => [x, up * Math.cos(RACK_LEAN), 0.5 + side * (half - up * Math.sin(RACK_LEAN))]; // a point of this side, up the slope
      for (const [x0, y0, x1, y1] of [[0.34, 1.1, 0.14, 1.2], [1.66, 1.1, 1.86, 1.2], [1, 1.13, 1, 1.25], [0.36, 0.21, 0.14, 0.11], [1.64, 0.21, 1.86, 0.11], [1, 0.16, 1, 0.11]]) {
        const [a, b, c] = at(x0, y0), [d, e, f] = at(x1, y1);
        k.rod(a, b, c, d, e, f, 0.012, C.rope, { low: true, small: true });
      }
    }
    k.mesh(GEO.pelt, HIDE, 0, 0, 0, 1, 1, 1, { ds: true }); k.mesh(GEO.peltStripe, HIDE_DARK, 0, 0, 0, 1, 1, 1, { small: true });
  },
  frozen_figure(k: Loose) { // the cloak and the bowed hood in one shape, the arms wrapped round, frost on hood and shoulders, icicles and the staff. No dark spot under the hood: one read as a mouth
    k.mesh(GEO.cloak, CLOAK, 0, 0, 0, 1, 1, 1);
    const arm = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number) => k.rod(x0, y0, z0, x1, y1, z1, 0.065, SNOW_SIDE, { low: true, small: true });
    arm(0.22, 0.72, 0.4, 0.5, 0.56, 0.76); arm(0.4, 0.5, 0.68, 0.54, 0.76, 0.74); arm(0.68, 0.54, 0.78, 0.72, 0.74, 0.56);
    k.mesh(GEO.lowball, SNOW, 0.5, 1.34, 0.56, 0.17, 0.1, 0.18, { small: true });
    for (const x of [0.26, 0.74]) k.mesh(GEO.lowball, SNOW, x, 0.84, 0.45, 0.12, 0.07, 0.15, { small: true });
    for (const [x, y] of [[0.19, 0.7], [0.8, 0.7], [0.4, 0.47]]) k.spike(x, y, 0.66, x, y - 0.14, 0.68, 0.028, SNOW, { thin: true, small: true });
    k.rod(0.9, 0, 0.58, 0.88, 1.42, 0.5, 0.03, C.wood, { low: true });
  },
  woodpile(k: Loose, w: Loose, h: Loose) { // two rows of logs that lie from north to south, pale at both ends, under a lumpy cap of snow with blue below it
    k.press(w, h, 2, 1);
    for (const [y, xs] of [[0.18, [0.22, 0.61, 1, 1.39, 1.78]], [0.47, [0.42, 0.81, 1.19, 1.58]]] as [number, number[]][]) for (const x of xs) {
      k.rod(x, y, 0.16, x, y, 0.86, 0.18, C.woodD, { low: true });
      for (const [z, turn] of [[0.864, 0], [0.156, Math.PI]]) { k.mesh(GEO.disc, C.woodL, x, y, z, 0.135, 0.135, 0.135, { small: true }).rotation.y = turn; }
      k.box(x - 0.008, y - 0.09, 0.864, 0.016, 0.1, 0.006, C.woodD, { small: true });
    }
    k.box(0.12, 0.6, 0.34, 1.76, 0.035, 0.32, SNOW_SIDE, { small: true }); // a narrow cap, so that the logs show from above on both sides of it
    for (const [x, sx, sz] of [[0.36, 0.3, 0.19], [0.82, 0.34, 0.22], [1.3, 0.32, 0.18], [1.68, 0.24, 0.2]]) k.mesh(GEO.lowball, SNOW_CUT, x, 0.63, 0.5, sx, 0.09, sz, { small: true });
  },
  // ---- end #46
};
Object.setPrototypeOf(PROPS, null); // a file can name any word as a kind, so no table looked up by kind has a prototype
