// Building a level and loading a map.
// Part of the Bird's-eye page (src/birdseye/). Lifted from the one-script page prototypes/spike3d/index.html in R1.8 BE1; its code is the same apart from the import and export lines, the shared context S and the lines that S replaces.
import * as THREE from "three";
import { fenceBoxes, isFence, isGate, isLow } from "../core/fences.js";
import { variantOf } from "../core/variants.js";
import { S } from "./context.js";
import { $ } from "./page.js";
import { BLOCKS, C, CONNECTORS, FENCE_EDGE, FT, HAZARDS, HAZ_TINT, HEDGE_EDGE, LIGHTS, SETTINGS, T, TALL, TERRAIN, WALL_H } from "./data.js";
import { scene } from "./renderer.js";
import { GEO } from "./geometry.js";
import { FLOOR_KIND, LOOK, RIPPLE_IDS, mat, mix, moving, tex } from "./materials.js";
import { type SurfaceKind, surface } from "./surfaces.js";
import { buildGlow } from "./glow.js";
import { PROPS, kit } from "./models.js";
import { cellOf, effSize } from "./worldstate.js";
import { BAKE_GAIN, BAKE_GAINS, EMBERS, FLOATING, SMOKE, bakeLight, buildAO, buildParticles } from "./effects.js";
import { levelOwn, releaseLevels } from "./release.js";
import { wallCuts, wallEnd } from "./walls.js";
import { HIDES, THIN, buildPins, buildStarts } from "./pins.js";
import { LEAN_TALL, WALL_CELLS, batchProps, buildStand, creatureInfo, creatureProp, setCreatures } from "./standees.js";

/** The rock under a level's open edges, as one mesh of upright faces that look away from the floor. Each stands exactly on the grid line where the floor ends, so faces meet at their corners and none overlaps another: boxes
    would lie in one plane with their neighbours there and flicker (#179). It hangs under the floor from the water's height or the floor's own. The picture is that of boards: in the grey of a wall it reads as layers of rock,
    and below a ship's deck as her hull. It is laid by the map's squares, so it runs on from face to face. Where the setting's walls are plaster, paper or leaves it takes the grey of plain rock, as in Walk (NO_ROCK in raycaster.ts; these are the
    settings among those that have a look of their own here). How deep it hangs is rimDepths' answer. It casts no shadow, because the floor above it casts none either and a hollow ring of shadow would fall on the level below. rise.walls (in buildLevel) holds it, so in the lift it grows with the walls. */
const PLAIN_ROCK = new Set(["town", "village", "manor", "fey_glade"]);
function rimMesh(rim: Loose, set: Loose, settingId: string) {
  const pos: number[] = [], uv: number[] = [], nor: number[] = [], wall = PLAIN_ROCK.has(settingId) ? ["#8a8782", "#55524d"] : set.wall;
  for (const [x, z, nx, nz, top, depth] of rim) {
    const dx = Math.abs(nz), dz = Math.abs(nx), ends = nz > 0 || nx < 0 ? [0, 1] : [1, 0], at = (k: number, y: number) => { pos.push(x + dx * k, y, z + dz * k); uv.push((dx ? x : z) + k, y); nor.push(nx, 0, nz); };
    for (const [k, y] of [[ends[0], top], [ends[0], -depth], [ends[1], -depth], [ends[0], top], [ends[1], -depth], [ends[1], top]]) at(k, y);
  }
  const geo = levelOwn(new THREE.BufferGeometry()); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  const me = new THREE.Mesh(geo, levelOwn(new THREE.MeshStandardMaterial({ map: tex("planks", wall[0], wall[1]), roughness: 0.95, side: THREE.DoubleSide }))); me.receiveShadow = true; me.userData.rim = { depths: rim.map((f: number[]) => f[5]), rock: wall }; return me;
}
/** How deep that rock hangs, for each square of a level's floor. All of one piece of land gets one depth, because a single deep face under a thin floor looks like a post that ends in the air: thin (0.2) when a lower level has floor under any
    square of the piece or directly beside its outline, so that the rock hides little of that floor, and deep (1.5) otherwise. A piece is floor joined side by side. Two pieces that touch only at a corner are two blocks of rock and may differ, and
    the rock inside a hole is as deep as the rest of its piece. Each square is visited once. */
function rimDepths(map: Loose, L: Loose) {
  const w = L.width, h = L.height, lower = map.levels.filter((M: Loose) => M.elevation < L.elevation), over = (x: number, y: number) => lower.some((M: Loose) => cellOf(M, x, y)), depths = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (depths[i] || !cellOf(L, i % w, Math.floor(i / w))) continue;
    const piece = [i]; let depth = depths[i] = 1.5;
    for (let k = 0; k < piece.length; k++) {
      const x = piece[k] % w, y = Math.floor(piece[k] / w); if (depth > 0.2 && over(x, y)) depth = 0.2;
      for (const [nx, ny] of [[x, y - 1], [x, y + 1], [x - 1, y], [x + 1, y]]) { if (!cellOf(L, nx, ny)) { if (depth > 0.2 && over(nx, ny)) depth = 0.2; } else if (!depths[ny * w + nx]) { depths[ny * w + nx] = 1.5; piece.push(ny * w + nx); } }
    }
    for (const k of piece) depths[k] = depth;
  }
  return depths;
}
/** The two tones of a detailed ceiling: the plain picture is an even mix of the wall's darker colour and near black. */
const ceilingTones = (set: Loose): [string, string] => [mix(set.wall[1], "#111111", 0.35), mix(set.wall[1], "#111111", 0.7)];
/** The materials of the detailed door leaves, by colour. A leaf has its own, because the material that kit gives it is shared with every other part of that colour. A grey leaf is iron, any other is boards. */
const leaves = new Map<number, THREE.MeshStandardMaterial>();
function leafMat(col: number) {
  let m = leaves.get(col); if (m) return m;
  const c = [col >> 16, (col >> 8) & 255, col & 255], hi = Math.max(...c), iron = hi - Math.min(...c) < hi * 0.13, hex = "#" + col.toString(16).padStart(6, "0");
  m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: iron ? 0.25 : 0.02 }); surface(m, iron ? "iron" : "leaf", hex, mix(hex, "#000000", 0.45)); leaves.set(col, m); return m;
}
export function buildLevel(map?: Loose, L?: Loose, set?: Loose) {
  const flames: Loose = []; S.flameSink = flames;
  const g = new THREE.Group(), w = L.width, h = L.height, nav = { w, h, floor: new Uint8Array(w * h), solid: new Uint8Array(w * h), tall: new Float32Array(w * h), hides: new Float32Array(w * h) /* tall, but only for the props that hide a marker (pins.ts) */, bn: new Uint8Array(w * (h + 1)), bw: new Uint8Array((w + 1) * h), conn: new Map(), hazard: new Map() };
  const detailed = LOOK.detailed, timber = map.settingId === "town" || map.settingId === "village";
  const open = L.lighting && L.lighting.openSky != null ? L.lighting.openSky : !!set.sky;
  // floors: one merged mesh per terrain, uv from world position so textures tile across cells
  const byT: Dict = Object.create(null), ceilP = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = L.cells[y][x]; if (!c) continue; nav.floor[y * w + x] = 1; (byT[c.terrainId] = byT[c.terrainId] || []).push(x, y); ceilP.push(x, y); }
  const quads = (list?: Loose, yy?: Loose, up?: Loose) => { const pos = [], uv = [], nor = []; for (let i = 0; i < list.length; i += 2) { const x = list[i], z = list[i + 1], v = up ? [[x, z], [x, z + 1], [x + 1, z + 1], [x, z], [x + 1, z + 1], [x + 1, z]] : [[x, z], [x + 1, z + 1], [x, z + 1], [x, z], [x + 1, z], [x + 1, z + 1]]; for (const [a, b] of v) { pos.push(a, yy, b); uv.push(a / 2, b / 2); nor.push(0, up ? 1 : -1, 0); } } const geo = levelOwn(new THREE.BufferGeometry()); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); return geo; };
  for (const t of Object.keys(byT)) { const col = TERRAIN[t] || "#b04fb0", water = t === "water"; const m = levelOwn(new THREE.MeshStandardMaterial({ map: tex(FLOOR_KIND[t] || "plain", col, mix(col, "#000000", 0.38)), roughness: water ? 0.25 : 0.95, metalness: water ? 0.2 : 0, side: THREE.DoubleSide })); if (RIPPLE_IDS.has(t)) moving(m, t); else if (detailed && FLOOR_KIND[t]) surface(m, FLOOR_KIND[t] as SurfaceKind, col, mix(col, "#000000", 0.38)); const me = new THREE.Mesh(quads(byT[t], water ? -0.04 : 0, true), m); me.receiveShadow = true; me.userData.terrain = t; g.add(me); } // water, shallows and swamp move (RIPPLE); only water sits lower
  let ceiling = null;
  if (!open) { ceiling = new THREE.Mesh(quads(ceilP, WALL_H, false), levelOwn(new THREE.MeshStandardMaterial({ map: tex("noise", set.wall[1], "#111111"), roughness: 1 }))); if (detailed) surface(ceiling.material, timber || map.settingId === "ship" ? "planks" : "rock", ...ceilingTones(set)); ceiling.receiveShadow = true; g.add(ceiling); }
  // edges: explicit ones from the file, plus an implicit wall wherever floor meets empty space. A level with open edges gets no such wall, but rock below every edge of its floor, also below a drawn wall there
  const drop = !!L.lighting && L.lighting.openEdges === true, rim: Loose = [], depths = drop ? rimDepths(map, L) : null;
  const edges = new Map(), ek = (x?: Loose, y?: Loose, s?: Loose) => x + "," + y + "," + s;
  for (const e of L.edges) edges.set(ek(e.x, e.y, e.side), e);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (!L.cells[y][x]) continue; for (const [nx, ny, ex, ey, s] of [[x, y - 1, x, y, "n"], [x, y + 1, x, y + 1, "n"], [x - 1, y, x, y, "w"], [x + 1, y, x + 1, y, "w"]]) if (!cellOf(L, nx, ny)) { if (drop) rim.push([ex, ey, +nx - x, +ny - y, L.cells[y][x].terrainId === "water" ? -0.04 : 0, depths![y * w + x]]); else if (!edges.has(ek(ex, ey, s))) edges.set(ek(ex, ey, s), { x: ex, y: ey, side: s, type: "wall", implicit: true }); } }
  const standing = new Map([...edges].filter(([, e]) => ["wall", "secret", "window", "door"].includes(e.type) && !isLow(e))); // a raw map file can hold an edge that draws no wall ("none"), and no joint may count it, nor a fence
  const gates = new Set(); // the frames of the gates
  const leaf = (me: Loose, col: number) => { if (detailed) me.material = leafMat(col); };
  const segs: Loose = [], glass: Loose = [], doors = new Map();
  // a piece of wall along an edge: from a to b along it, from y0 to y1 up. An end at a grid corner (past 0 or 1) goes only as far as the joint there lets it (wallEnd), and the last four numbers keep the wall picture in its place on what is left (wallCuts)
  const piece = (e?: Loose, a?: Loose, b?: Loose, y0?: Loose, y1?: Loose, list?: Loose) => {
    const n = e.side === "n", s = a < 0 ? wallEnd(standing, e, true) : null, t = b > 1 ? wallEnd(standing, e, false) : null, p = s ? -s.past : a, q = t ? 1 + t.past : b, face = (s ? s.face : 0) + 3 * (t ? t.face : 0), c0 = (p - a) / (b - a), c1 = 1 - (b - q) / (b - a);
    (list || segs).push(n ? [e.x + (p + q) / 2, (y0 + y1) / 2, e.y, q - p, y1 - y0, T, c0, c1, 0, face] : [e.x, (y0 + y1) / 2, e.y + (p + q) / 2, T, y1 - y0, q - p, c0, c1, 1, face]);
  };
  const wallMat = levelOwn(wallCuts(new THREE.MeshStandardMaterial({ map: tex(timber ? "timber" : "blocks", set.wall[0], set.wall[1], 1, 1.8), roughness: 0.95 })));
  if (detailed) surface(wallMat, timber ? "timber" : map.settingId === "ship" ? "planks" : "blocks" /* a ship has boards, as in Walk */, set.wall[0], set.wall[1], true);
  for (const e of edges.values()) {
    const blockIdx = (kind = 1) => { if (e.side === "n") nav.bn[e.y * w + e.x] = kind; else nav.bw[e.y * (w + 1) + e.x] = kind; };
    if (e.type === "wall" || e.type === "secret") { piece(e, -T / 2, 1 + T / 2, 0, WALL_H); blockIdx(); }
    else if (isFence(e)) blockIdx(e.variant === "hedge" ? HEDGE_EDGE : FENCE_EDGE); // drawn below, with the props
    else if (e.type === "window") { piece(e, -T / 2, 1 + T / 2, 0, 0.75); piece(e, -T / 2, 1 + T / 2, 1.4, WALL_H); piece(e, -T / 2, 0.12, 0.75, 1.4); piece(e, 0.88, 1 + T / 2, 0.75, 1.4); piece(e, 0.12, 0.88, 0.75, 1.4, glass); blockIdx(); }
    else if (e.type === "door") {
      const DH = 1.5, low = isGate(e); if (!low) { piece(e, -T / 2, 0.12, 0, WALL_H); piece(e, 0.88, 1 + T / 2, 0, WALL_H); piece(e, 0.12, 0.88, DH, WALL_H); }
      if (e.variant === "archway") continue; // an archway is always open (the model keeps its state open): an opening framed by the wall, with no leaf, no doors entry and no prompt
      const frame = new THREE.Group(); frame.position.set(e.x, 0, e.y); if (e.side === "w") frame.rotation.y = -Math.PI / 2;
      const pivot = new THREE.Group(), port = e.variant === "portcullis", slide = e.variant === "curtain"; pivot.position.set(port ? 0.5 : 0.12, 0, 0); frame.add(pivot);
      if (low) { const iron = e.variant === "iron_gate", k = kit(pivot); k.mesh(iron ? GEO.gateIron : GEO.gateWood, iron ? C.iron : C.wood, 0, 0, 0, 1, 1, 1); if (e.state === "locked") k.box(0.3, 0.42, -0.05, 0.16, 0.18, 0.1, C.gold); gates.add(frame); } // the leaf; its posts are among the fences below
      else if (port) { const k = kit(pivot); for (let i = -2; i <= 2; i++) k.cyl(i * 0.16, 0, 0, 0.025, DH, C.iron); for (const yy of [0.25, 0.8, 1.3]) k.box(-0.38, yy, -0.02, 0.76, 0.04, 0.04, C.iron); }
      else if (e.variant === "barred") { const k = kit(pivot); k.mesh(GEO.gate, C.iron, 0, 0, 0, 1, 1, 1); k.box(0.63, 0.62, -0.05, 0.1, 0.16, 0.1, C.gold, { small: true }); if (e.state === "locked") k.box(0.27, 0.6, 0.03, 0.16, 0.2, 0.03, C.gold); } // a grille on a hinge: you see through it, and so does the baked light (seesThrough in effects.ts)
      else if (slide) { const k = kit(pivot); k.mesh(GEO.drape, 0x8a2f3d, 0, 0, 0, 1, 1, 1, { ds: true }); kit(frame).rod(0.12, 1.42, 0, 0.88, 1.42, 0, 0.025, C.gold, { low: true, small: true }); if (e.state === "locked") k.box(0.3, 0.6, 0.05, 0.16, 0.2, 0.03, C.gold); } // cloth on a brass rod: it slides to the side instead of swinging (poseDoors in frame.ts)
      else { const col = e.variant === "iron" ? C.metal : new THREE.Color(set.door).getHex(), k = kit(pivot); leaf(k.box(0, 0, -0.035, e.variant === "double" ? 0.37 : 0.76, DH, 0.07, col), col); k.ball(e.variant === "double" ? 0.3 : 0.66, 0.75, 0.06, 0.035, C.gold); if (e.state === "locked") k.box(0.3, 0.6, 0.035, 0.16, 0.2, 0.03, C.gold);
        if (e.variant === "double") { const p2 = new THREE.Group(); p2.position.set(0.88, 0, 0); frame.add(p2); const k2 = kit(p2); leaf(k2.box(-0.37, 0, -0.035, 0.37, DH, 0.07, col), col); pivot.userData.twin = p2; } }
      g.add(frame);
      const d = { e, pivot, low, port, slide, open: e.state === "open" ? 1 : 0, target: e.state === "open" ? 1 : 0, idx: e.side === "n" ? e.y * w + e.x : e.y * (w + 1) + e.x };
      doors.set(ek(e.x, e.y, e.side), d); if (!d.target) blockIdx(low ? FENCE_EDGE : 1);
    }
  }
  const inst = (list?: Loose, m?: Loose, cast?: Loose, geo?: Loose) => { if (!list.length) return; const im = new THREE.InstancedMesh(geo || GEO.box, m, list.length), o3 = new THREE.Object3D(); list.forEach((s?: Loose, i?: Loose) => { o3.position.set(s[0], s[1], s[2]); o3.scale.set(s[3], s[4], s[5]); o3.updateMatrix(); im.setMatrixAt(i, o3.matrix); }); im.castShadow = cast; im.receiveShadow = true; g.add(im); };
  const wallGeo = levelOwn(GEO.box.clone()); wallGeo.setAttribute("wallCut", new THREE.InstancedBufferAttribute(Float32Array.from(segs.flatMap((s?: Loose) => s.slice(6))), 4));
  inst(segs, wallMat, true, wallGeo); inst(glass, mat(0xbfe3f7, { opacity: 0.28 }), false);
  if (rim.length) g.add(rimMesh(rim, set, map.settingId));
  // props
  const lights = [], emit = [], props = [], crList = [], litBy: [Loose, Loose[]][] = [];
  for (const o of L.objects) {
    const [ew, eh] = effSize(o), outer = new THREE.Group(), inner = new THREE.Group();
    outer.position.set(o.x + ew / 2, 0, o.y + eh / 2); outer.rotation.y = -o.rotation * Math.PI / 180; inner.position.set(-o.w / 2, 0, -o.h / 2); outer.add(inner); g.add(outer); props.push(outer);
    const flame0 = flames.length, cInfo = creatureInfo && creatureInfo.get(o.typeId); if (cInfo) crList.push(o);
    (cInfo ? (k?: Loose) => creatureProp(k, o, cInfo) : PROPS[o.typeId] || ((k?: Loose, w?: Loose, h?: Loose) => { const t = TALL[o.typeId]; if (t) k.box(0.14, 0, 0.14, w - 0.28, Math.max(0.15, t * 1.5), h - 0.28, HAZARDS.has(o.typeId) ? (HAZ_TINT[o.typeId] || 0xc4503c) : 0xb09c80); else k.box(0.08, 0, 0.08, w - 0.16, 0.03, h - 0.16, HAZARDS.has(o.typeId) ? (HAZ_TINT[o.typeId] || 0xc4503c) : 0xa89f8c); }))(kit(inner, variantOf(o)), o.w, o.h);
    if (flames.length > flame0) litBy.push([o, flames.slice(flame0)]);
    const tallH = cInfo ? 0 : LEAN_TALL[o.typeId] || (HAZARDS.has(o.typeId) || CONNECTORS.has(o.typeId) || FLOATING.has(o.typeId) ? 0 : (TALL[o.typeId] || 0) * WALL_CELLS); // how high a prop stands, for the creature standees' lean (a standee never leans into a tall prop behind it)
    for (let y = o.y; y < o.y + eh; y++) for (let x = o.x; x < o.x + ew; x++) { if (!cellOf(L, x, y)) continue; const i = y * w + x; if (tallH >= 0.5 && tallH > nav.tall[i]) nav.tall[i] = tallH; if (tallH >= HIDES && tallH > nav.hides[i] && !THIN.has(o.typeId)) nav.hides[i] = tallH; if (BLOCKS.has(o.typeId)) nav.solid[i] = 1; if (CONNECTORS.has(o.typeId)) nav.conn.set(i, o); if (HAZARDS.has(o.typeId)) nav.hazard.set(i, o); }
    const li = LIGHTS[o.typeId]; if (li) lights.push({ x: o.x + ew / 2, y: li[2], z: o.y + eh / 2, r: li[0], color: li[1], seed: lights.length * 1.7 });
    const em = EMBERS[o.typeId]; if (em) emit.push({ x: o.x + ew / 2, y: em[0], z: o.y + eh / 2, n: em[1], smoke: SMOKE[o.typeId] || 0 });
  }
  const fences = fenceBoxes([...edges.values()].filter((e) => standing.has(ek(e.x, e.y, e.side)) || isLow(e))).filter((b) => !b.gate);
  if (fences.length) { // the same pieces as in Walk (#55), in one group, so that the lift raises them and the batching joins them as it does the props
    const own = new THREE.Group(), k = kit(own), wood = [C.wood, C.woodD], iron = [C.iron, C.iron]; g.add(own); props.push(own);
    for (const b of fences) {
      const low = b.z0 * WALL_H, high = b.z1 * WALL_H - low, leafy = b.kind === "hedge";
      k.box(b.x0, low, b.y0, b.x1 - b.x0, high, b.y1 - b.y0, leafy ? C.greenD : (b.kind === "fence" ? wood : iron)[+b.up], { small: b.up && b.z0 > 0 }); // the thin bars of a railing cast no shadow of their own
      if (leafy) { const n = b.x1 - b.x0 > b.y1 - b.y0, len = n ? b.x1 - b.x0 : b.y1 - b.y0, leaf = (a: number, y: number, side: number, r: number, col: Loose) => k.ball(n ? b.x0 + a : (b.x0 + b.x1) / 2 + side, y, n ? (b.y0 + b.y1) / 2 + side : b.y0 + a, r, col, { low: true, small: true });
        for (let i = 0, count = Math.round(len * 5); i < count; i++) { const a = (i + 0.5) * len / count, odd = i % 2; leaf(a, high - 0.02 + odd * 0.03, odd ? 0.05 : -0.05, 0.13, odd ? C.green : C.greenL); leaf(a, odd ? 0.52 : 0.22, 0.07, 0.13, odd ? C.green : C.greenD); leaf(a, odd ? 0.22 : 0.52, -0.07, 0.13, odd ? C.greenD : C.green); } }
    }
  }
  const { near, tiles } = batchProps(g, props, flames, lights);
  const stand = buildStand(g, crList); // creature standees (#37): the tiles above are built first, so the batching sees only the fallback pawns (a type with a picture adds no prop part, and the base discs are not batched)
  const ao = buildAO(L, edges, detailed); g.add(ao);
  const bakeT0 = performance.now(), bake: Loose = bakeLight(L, edges), floorMats = [];
  for (const c of g.children as Loose[]) if (c.userData.terrain) { floorMats.push(c.material); c.material.userData.bakeGain = BAKE_GAINS[c.userData.terrain] || BAKE_GAIN; if (bake) { const p = c.geometry.attributes.position, uv1 = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv1[i * 2] = p.getX(i) / w; uv1[i * 2 + 1] = p.getZ(i) / h; } c.geometry.setAttribute("uv1", new THREE.BufferAttribute(uv1, 2)); } }
  if (bake) bake.buildMs = performance.now() - bakeT0;
  const parts = buildParticles(emit, lights); if (parts) g.add(parts.group);
  const glow = detailed ? buildGlow(L, edges, litBy) : null; if (glow) g.add(glow.mesh);
  // What the lift (#100) raises, all direct children of the level group, standing on its floor at y = 0. With the walls: the wall and window
  // pieces, the door frames and the soft shadow up the walls. With the objects: every prop (batched or not) and the particles. Floors, the
  // ceiling and the soft shadows on the floor stay put: they are the plan.
  const rise: Loose = { walls: [], props: [] }, propSet = new Set([...props, ...gates]); // a gate rises with the fence it stands in
  for (const c of g.children as Loose[]) {
    if (c.userData.terrain || c === ceiling) continue;
    if (c === ao) { for (const m of ao.children as Loose[]) if (m.userData.aoWall) rise.walls.push(m); continue; }
    if (c.isInstancedMesh ? c.material === wallMat || c.material.opacity < 1 : !propSet.has(c) && !(parts && c === parts.group) && c !== glow?.mesh) rise.walls.push(c); else rise.props.push(c);
  }
  return { L, group: g, ceiling, nav, doors, lights, open, baseY: L.elevation * FT, flames, ao, parts, near, tiles, bake, floorMats, rise, stand, wallMat, glow };
}
/** The levels of the map that was just replaced. They are let go once the new map has been drawn (frame.ts), because three drops a shader with the last material that uses it: let go before that, three or four shaders were compiled again at each load. */
let outgoing: Loose = null;
export function releaseOutgoing() { if (!outgoing) return; releaseLevels(outgoing); outgoing = null; }
/** Builds a map's levels for the DM and puts them in the scene. */
function buildWorld(map: Loose, set: Loose) {
  const root = new THREE.Group(), levels = map.levels.map((L?: Loose) => buildLevel(map, L, set));
  levels.forEach((lv?: Loose) => { root.add(lv.group); lv.starts = buildStarts(lv); lv.pins = buildPins(lv); }); // the sign at the party's start and the pins over hidden markers are added here and not in buildLevel, because the player photo builds its levels with buildLevel too and must not show them
  scene.add(root);
  return { map, set, root, levels };
}
export function loadMap(map?: Loose, creatures?: Loose) {
  S.resetDiorama();
  if (S.lifting) S.endLift(); // a map loaded while the lift plays (Load map JSON): the new map shows as it always did
  releaseOutgoing(); // two maps loaded with no frame between them
  const old = S.world; if (old) scene.remove(old.root);
  setCreatures(creatures); // the creature types handed over with this map, or none (a map from Load map JSON or a sample)
  const set = (Object.hasOwn(SETTINGS, map.settingId) && SETTINGS[map.settingId]) || SETTINGS.dungeon;
  S.world = buildWorld(map, set); if (old) outgoing = old.levels;
  S.state.level = Math.max(0, map.levels.findIndex((L?: Loose) => L.objects.some((o?: Loose) => o.typeId === "player_start")));
  const L = map.levels[S.state.level]; S.state.target.set(L.width / 2, 0, L.height / 2); S.state.dist = Math.max(L.width, L.height) * 1.15;
  const home = { x: S.state.target.x, z: S.state.target.z, dist: S.state.dist }; // the view that the map opens with. frame.ts fits it to the floor on a tall window, until the DM moves it
  S.world.view = { home, set: { ...home, yaw: S.state.yaw, pitch: S.state.pitch }, key: "", mine: false, out: home.dist }; // set: the view as the page last set it. out: how far the wheel may go out, at least
  $("levels").replaceChildren(...map.levels.map((lv?: Loose, i?: Loose) => { const b = document.createElement("button"); b.type = "button"; b.textContent = lv.name; b.onclick = () => S.onLevel(i); return b; }));
  $("card").hidden = true; document.title = map.name + " · Five Foot Step 3D";
  S.setMode("over");
}
/** The Style went to Parchment or away from it: the same map is built again from the other surfaces (LOOK). Nothing else changes: the view, the walker, the doors that were opened (their state is in the map), the creatures and the Player copy stay. frame.ts lets go of the photo's world first and lays the levels out after. */
export function relook() {
  releaseOutgoing();
  LOOK.detailed = !LOOK.detailed;
  const { map, set, root, levels, view } = S.world;
  scene.remove(root); S.world = { ...buildWorld(map, set), view }; outgoing = levels;
}
