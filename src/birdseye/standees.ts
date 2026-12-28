// Creature standees.
// Part of the Bird's-eye page (src/birdseye/). Lifted from the one-script page prototypes/spike3d/index.html in R1.8 BE1; its code is the same apart from the import and export lines, the shared context S and the lines that S replaces.
import * as THREE from "three";
import { S } from "./context.js";
import { LAYER, LOW_HALF, LOW_TOP, T, WALL_H } from "./data.js";
import { REACH, camera } from "./renderer.js";
import { GEO } from "./geometry.js";
import { FX, mat } from "./materials.js";
import { effSize } from "./worldstate.js";
import { setReduced } from "./effects.js";
import { platform } from "../platform/index.js";

platform.prefs.onChangedElsewhere((key) => { if (key === "gridwalk.reduceMotion" || key === null) setReduced(); }); // the editor changed the setting while this page was open

/* ---------------- creature standees (#37 part 4) ---------------- */
/* The editor hands over, with a map that holds creatures, one entry per creature type on it: { picture, w, height, lift }. The picture is the 128 pixel
   first-person sprite as a data URL; w is the billboard's width in cells, and height and lift are in walls, a wall being WALL_CELLS cells high (the
   raycaster's own WALL_H, not this page's: a pillar here is 1 * 1.5 cells as in TALL). A creature of such a type is drawn as a standee: one upright plane
   with its picture, turned about the vertical axis to face the camera, on a base disc in its side colour with a soft contact shadow under it. A flyer
   hovers, because the plane is lifted by its lift. In the overview the plane also leans back about its bottom edge by min(pitch, TILT_CAP), so its face
   points up toward the camera and stays readable from above; walking, it stands upright. The standees of one type are one InstancedMesh with one shared
   material (one draw call a type, per level); the base discs are one InstancedMesh for each side colour; the contact shadows of a level are one more
   InstancedMesh. Beside a wall a wide picture is moved or narrowed so it stays inside the room, and in the overview moved a little further (up to a quarter of its footprint) so the lean does not
   carry its top into that wall. The lean is shortened so it never reaches a wall or a tall prop behind it: a prop of TALL at least 0.5 cells high, or the stairs up, spiral stairs, ladder, portal
   or geyser (LEAN_TALL). Without the handoff (Load map JSON, a sample) a creature has no entry here and draws as the flat plate of an unknown object, as before.
   With the handoff but no usable picture for its type, it draws a disc in its side colour with a grey pawn whose height follows its footprint. */
const SIDE_COL: Dict = { foe: 0xc8372d, ally: 0x2f7fd0, neutral: 0xd9a521 }; // the map's ring colours (SIDES in src/editor/render2d.js): foe red, ally blue, neutral amber
export const WALL_CELLS = 1.5, TILT_CAP = 1.0, BASE_H = 0.03, BASE_TOP = LAYER.creatureBase + BASE_H, LEAN_MAX = 4;
/* Props that the lean's TALL rule leaves out (connectors are walked through, hazards mostly lie flat, the hovering markers float) but whose models rise into the space a leaning
   standee sweeps: how high each really stands, in cells, as measured off its model in PROPS (the stairs up and the ladder reach WALL_H, the spiral stairs' post 1.55, the portal's
   ring 1.53, a geyser's steam 0.96). In nav.tall they hold the lean back like any tall prop, over the whole footprint. The rope (thin, at the cell's centre) and the hovering gems
   were measured too and hide about 1 percent at most of an orc leaning toward them, so they stay out. Only marchRoom reads nav.tall; walking and collision use nav.solid. */
export const LEAN_TALL: Dict = { stairs_up: WALL_H, ladder: WALL_H, spiral_stairs: 1.55, portal: 1.53, geyser: 0.96,
  fallen_column: 0.87, // #96 lane: the two stone rims reach 0.84 cells above the floor.
  floating_rock: 0.95 /* #96 lane: the Sky island's rock hovers (FLOATING zeroes its TALL) but its model rises to 0.90 cells, so a standee beside it must lean back; 0.95 leaves a little margin */,
  wisp_light: 0.95 /* #96 lane: the tip of the floating flame is at 0.90 */ };
Object.setPrototypeOf(LEAN_TALL, null); // a file can name any word as a kind, so no table looked up by kind has a prototype
GEO.standee = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0); // one wide and one tall, its bottom edge on y = 0, facing +z
GEO.baseDisc = new THREE.CylinderGeometry(1, 1, 1, 24);
GEO.shadowDisc = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2); // flat, facing up
export let creatureInfo: Loose = null; // typeId -> { id, w, h, lift, tiny, img, tex, mat } for the types handed over with this map (w, h and lift in cells); null for a map loaded any other way
let shadowMat: Loose = null;
const sideOf = (o?: Loose) => { const s = o.props && o.props.side; return s === "ally" || s === "neutral" ? s : "foe"; };
/** The handoff's creatures field, checked and converted to cells; null when it holds nothing usable. An entry without a usable picture stays (the pawn draws it). */
export function readCreatures(raw?: Loose) {
  if (!raw || typeof raw !== "object") return null;
  const out = new Map();
  for (const id of Object.keys(raw)) {
    const e = raw[id], w = e && +e.w, hh = e && +e.height, lf = e && +e.lift;
    if (!e || !(w > 0 && w < 20) || !(hh > 0 && hh < 20)) continue;
    out.set(id, { id, w, h: hh * WALL_CELLS, lift: Number.isFinite(lf) && lf > 0 && lf < 20 ? lf * WALL_CELLS : 0, tiny: hh < 0.21, src: typeof e.picture === "string" && /^data:image\/(png|jpeg|webp);/.test(e.picture) ? e.picture : null, img: null, tex: null, mat: null });
  }
  return out.size ? out : null;
}
/** Decodes the pictures; resolves once every one has loaded or failed (a failed or slow one is dropped, and its type draws the pawn). */
export function loadPictures(cr?: Loose) {
  return Promise.all([...cr.values()].map((e) => new Promise<void>((res) => {
    if (!e.src) return res();
    const img = new Image(), done = () => { clearTimeout(timer); img.onload = img.onerror = null; res(); }, timer = setTimeout(done, 8000);
    img.onload = () => { if (img.naturalWidth > 0) e.img = img; done(); }; img.onerror = done; img.src = e.src;
  })));
}
/** The half width of a picture's opaque part (alpha of at least 128, what alphaTest 0.5 keeps), as a fraction of the picture's width, measured from its centre. */
function inkHalf(img?: Loose) {
  const n = img.naturalWidth, h = img.naturalHeight, cv = document.createElement("canvas"); cv.width = n; cv.height = h;
  const c = cv.getContext("2d")!; c.drawImage(img, 0, 0); let d; try { d = c.getImageData(0, 0, n, h).data; } catch (err) { return 0.5; }
  let lo = n, hi = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < n; x++) if (d[(y * n + x) * 4 + 3] >= 128) { if (x < lo) lo = x; if (x > hi) hi = x; }
  return hi < 0 ? 0.5 : Math.max(n / 2 - lo, hi + 1 - n / 2) / n;
}
/** Makes the texture and the one shared material of each type that has a picture, and keeps the set for the maps built next. */
export function setCreatures(cr?: Loose) {
  if (creatureInfo) for (const e of creatureInfo.values()) { if (e.tex) e.tex.dispose(); if (e.mat) e.mat.dispose(); }
  creatureInfo = cr || null;
  if (!cr) return;
  for (const e of cr.values()) {
    if (!e.img) continue;
    e.ink = inkHalf(e.img) * e.w; // how far the drawn figure reaches to either side of the plane's centre, in cells (the plane's transparent margins do not count)
    e.tex = new THREE.Texture(e.img); e.tex.colorSpace = THREE.SRGBColorSpace; e.tex.anisotropy = 4; e.tex.needsUpdate = true;
    e.mat = new THREE.MeshLambertMaterial({ map: e.tex, alphaTest: 0.5, side: THREE.DoubleSide }); // a picture has no shine, and Lambert's shader is much cheaper than Standard's where a plane covers many pixels
  }
}
function contactShadowMat() {
  if (shadowMat) return shadowMat;
  const cv = document.createElement("canvas"); cv.width = cv.height = 64; const c = cv.getContext("2d")!, g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,0.7)"); g.addColorStop(0.55, "rgba(255,255,255,0.45)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return (shadowMat = new THREE.MeshBasicMaterial({ map: t, color: 0x000000, transparent: true, depthWrite: false })); // opacity stays 1: the level's rise lists read it, and the softness is in the picture
}
const baseRadius = (o?: Loose, info?: Loose) => (o.w === 1 && info.tiny ? 0.27 : o.w * 0.5 - 0.07);
/** A creature that has its entry here but no picture: the grey pawn, a small part (no sun shadow) that batches like any prop. Its base disc comes from buildStand. */
export function creatureProp(k?: Loose, o?: Loose, info?: Loose) {
  if (info.mat) return;
  const R = baseRadius(o, info), cx = o.w / 2, cz = o.h / 2, ph = 0.5 + 0.25 * (o.w - 1), pawn = { small: true, lambert: true }; // a pawn as tall as its footprint is wide: 0.5 on one cell, 1.25 on four
  k.mesh(GEO.cone, 0x9a9fa8, cx, BASE_TOP + ph * 0.35, cz, R * 0.55, ph * 0.7, R * 0.55, pawn); k.ball(cx, BASE_TOP + ph * 0.8, cz, R * 0.3, 0x9a9fa8, pawn);
}
/** The standees, base discs and contact shadows of one level, added to its group. list holds its creature objects whose type has an entry. Returns null when there are none.
    The base discs are one InstancedMesh for each side colour (at most three draw calls a level). They went through the tile batching of batchProps first, which splits them by 12-cell tile
    as well (14 calls for the 30-creature fixture, 2.4 ms of a 26 ms overview frame in SwiftShader); the discs are Lambert, lit per vertex, so a big flat colour costs next to nothing per pixel. */
export function buildStand(g?: Loose, list?: Loose) {
  if (!list.length) return null;
  const byType = new Map(), bySide: Dict = { foe: [], ally: [], neutral: [] }, sh = new THREE.InstancedMesh(GEO.shadowDisc, contactShadowMat(), list.length), m = new THREE.Matrix4();
  list.forEach((o?: Loose, i?: Loose) => {
    const [ew, eh] = effSize(o), x = o.x + ew / 2, z = o.y + eh / 2, info = creatureInfo.get(o.typeId), R = baseRadius(o, info);
    const sr = Math.min(R * 1.3, Math.min(ew, eh) / 2 + 0.04); // the soft shadow stays inside the footprint (and the wall's face beside it), so it never darkens the floor of the next room
    m.makeScale(sr, 1, sr).setPosition(x, LAYER.creatureShadow, z); sh.setMatrixAt(i, m);
    bySide[sideOf(o)].push(x, z, R);
    if (!info.mat) return;
    let s = byType.get(o.typeId); if (!s) byType.set(o.typeId, s = { info, xz: [] });
    s.xz.push(x, z, Math.min(ew, eh) / 2); // the centre, and half the footprint (standFrame checks the picture's ink against walls only when it could reach one, and moves it off a wall by at most half of this)
  });
  sh.receiveShadow = false; sh.castShadow = false; sh.renderOrder = 1; g.add(sh);
  const bases = [];
  for (const side of Object.keys(bySide)) {
    const a = bySide[side]; if (!a.length) continue;
    const im = new THREE.InstancedMesh(GEO.baseDisc, mat(SIDE_COL[side], { emissive: 0.2, lambert: true }), a.length / 3);
    for (let i = 0; i < a.length; i += 3) im.setMatrixAt(i / 3, m.makeScale(a[i + 2], BASE_H, a[i + 2]).setPosition(a[i], LAYER.creatureBase + BASE_H / 2, a[i + 1]));
    im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false; g.add(im); bases.push({ im, side });
  }
  const types = [];
  for (const s of byType.values()) {
    const n = s.xz.length / 3, im = new THREE.InstancedMesh(GEO.standee, s.info.mat, n);
    im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); g.add(im); // small: casts no sun shadow (a cut-out that turns with the camera would cast a swinging one)
    types.push({ im, info: s.info, xz: Float32Array.from(s.xz), n, under: new Float32Array(n).fill(1) });
  }
  return { types, shadow: sh, bases, above: 0 };
}
/** Walks from (x, z) along the unit vector (dx, dz) over the cells, through the wall edges, the edge of the floor and the tall props of nav.
    With hh = 0 it returns how far a plane's side may reach that way (to 0.05 short of a wall's face, in cells, at most LEAN_MAX). With hh > 0, the plane's height, it returns the largest lean in
    radians (at most pi / 2) of a plane standing at (x, z) with its bottom edge base cells up and leaning away along (dx, dz): its top moves hh * sin(tilt) that way, so past a wall
    it would sit inside the wall and the depth test would cut it (the top stops 0.04 short of the face); a prop of height H stops it at atan(distance / H), or at asin(distance / hh) when the prop is as tall as the plane, and so does a fence.
    It leaves in marchHit the kind of edge it stopped at: 1 for one running along z (met while moving in x), 2 for one running along x, 0 for none. */
let marchHit = 0;
function marchRoom(nav?: Loose, x?: Loose, z?: Loose, dx?: Loose, dz?: Loose, hh?: Loose, base?: Loose) {
  const w = nav.w; let cx = Math.floor(x), cy = Math.floor(z), lim = Math.PI / 2;
  marchHit = 0;
  if (cx < 0 || cy < 0 || cx >= w || cy >= nav.h) return hh ? lim : LEAN_MAX;
  const sx = dx > 0 ? 1 : -1, sy = dz > 0 ? 1 : -1, tdx = dx ? Math.abs(1 / dx) : 1e9, tdz = dz ? Math.abs(1 / dz) : 1e9;
  let tx = dx ? (dx > 0 ? cx + 1 - x : x - cx) * tdx : 1e9, ty = dz ? (dz > 0 ? cy + 1 - z : z - cy) * tdz : 1e9;
  let over = false; // the ray has passed over a fence
  for (let i = 0; i < 8; i++) {
    const vert = tx < ty, t = vert ? tx : ty;
    if (t >= LEAN_MAX) break;
    const edge = vert ? nav.bw[cy * (w + 1) + (sx > 0 ? cx + 1 : cx)] : nav.bn[(sy > 0 ? cy + 1 : cy) * w + cx], low = edge > 1; // low: a fence (data.ts)
    let hit = edge; // a wall edge
    if (vert) { cx += sx; tx += tdx; } else { cy += sy; ty += tdz; }
    if (hh && low) { // a fence behind the plane stops the lean at its own top, as a prop does, but never sooner than a wall would. Past a fence at the edge of the floor there is no wall
      const a = Math.abs(vert ? dx : dz), wall = Math.asin(Math.min(1, Math.max(0, t - (T / 2 + 0.04) / a) / hh)), H = LOW_TOP[edge] - base;
      if (H > 0.05) lim = Math.min(lim, Math.max(wall, Math.atan(Math.max(0, t - (LOW_HALF[edge] + 0.04) / a) / H)));
      hit = 0; over = true;
    }
    const out = cx < 0 || cy < 0 || cx >= w || cy >= nav.h;
    if (!hit && over && out) return lim;
    if (!hit && !over && (out || !nav.floor[cy * w + cx])) hit = 1; // the edge of the floor counts as a wall
    if (hit) { // the wall's face, and a little to spare: along a slanting ray the face is nearer than the wall's middle line, by the spare over the ray's slant to the wall
      marchHit = vert ? 1 : 2; const a = Math.abs(vert ? dx : dz);
      // The side room keeps 0.05 and floors the slant at 0.2 (a ray that starts on a wall's own line would otherwise come out absurdly short); the lean keeps 0.04 at the exact slant, so a top
      // corner never passes the face along a ray nearly parallel to the wall, and a plane moved off a wall to make room for its lean (standFrame) is never held back by the lean's own spare.
      if (!hh) return t - (T / 2 + 0.05) / Math.max(0.2, a);
      return Math.min(lim, Math.asin(Math.min(1, Math.max(0, t - (T / 2 + 0.04) / a) / hh)));
    }
    if (hh) { // a tall prop in the next cell: the plane, rising from its bottom edge at height base, has to stay in front of the prop's face at the prop's height
      const H = nav.tall[cy * w + cx] - base;
      if (H > 0.05) { const d = Math.max(0, t - 0.04); if (H >= hh) return Math.min(lim, Math.asin(Math.min(1, d / hh))); lim = Math.min(lim, Math.atan(d / H)); } // a lower prop only stops it where it crosses the prop's height
    }
  }
  return hh ? lim : LEAN_MAX;
}
/** How much further a wide picture's end must keep from the wall beside it so that the lean does not bring its top into that wall. The lean carries the top L cells away from the camera,
    along -u, where u = (-rz, rx) points at the camera and r = (rx, rz) runs along the plane; hit is the kind of edge marchRoom met (marchHit) and s is 1 for the end at -r, -1 for the end at +r.
    Moving the plane by e along r takes that end e * |r.n| from the wall (n: the wall's normal into the room), and the lean brings its top L * (u.n) toward it, so e = L * (u.n) / |r.n|.
    The move is capped at cap * |r.n| (cap: a quarter of the footprint) and eases into the cap from half of it, so the picture never slides far off its base and the move never jumps;
    where the cap holds, the lean ray from that end shortens the lean instead, and does so smoothly as the view turns. Arithmetic only: no march. */
function leanRoom(L?: Loose, hit?: Loose, rx?: Loose, rz?: Loose, s?: Loose, cap?: Loose) {
  if (!hit) return 0;
  const rn = hit === 1 ? Math.abs(rx) : Math.abs(rz), un = hit === 1 ? -s * Math.sign(rx) * rz : s * Math.sign(rz) * rx; // u.n, with the wall's normal into the room (s * sign(rx), 0) or (0, s * sign(rz))
  if (un <= 0 || rn < 1e-6) return 0; // the lean takes the top away from that wall, or along it
  const e = L * un / rn, c = cap * rn / 2;
  return e <= c ? e : c + c * Math.tanh((e - c) / c);
}
/** In the stacked overview a floor can lie right above a creature, two cells up when the levels are 10 ft apart, and the head of a giant or the wings of a roc came up through it. So where a level on show has floor over the picture's
    reach, the picture is scaled down evenly to stay below that floor, as it is under a ceiling in the walk view. Worked out again only when other levels show. A level closer than a wall's height is left alone: there the walls come through too. */
function fitUnder(lv?: Loose) {
  const all = S.world.levels; let above = 0;
  if (S.state.mode !== "walk" && !(S.state.explode > 1)) for (let i = 0; i < all.length; i++) if (all[i].group.visible && all[i].baseY - lv.baseY >= WALL_H) above += 2 ** i;
  if (lv.stand.above === above) return;
  lv.stand.above = above;
  for (const st of lv.stand.types) for (let i = 0; i < st.n; i++) {
    const x = st.xz[3 * i], z = st.xz[3 * i + 1], r = Math.max(st.info.ink, st.info.h); let gap = Infinity;
    for (const o of all) {
      if (!o.group.visible || o.baseY - lv.baseY < WALL_H || !above) continue;
      const n = o.nav; for (let cy = Math.max(0, Math.floor(z - r)); cy < Math.min(n.h, z + r); cy++) for (let cx = Math.max(0, Math.floor(x - r)); cx < Math.min(n.w, x + r); cx++) if (n.floor[cy * n.w + cx]) gap = Math.min(gap, o.baseY - lv.baseY);
    }
    st.under[i] = Math.min(1, (gap - 0.05 - BASE_TOP) / (st.info.h + st.info.lift));
  }
}
const _sm = new THREE.Matrix4(), _sq = new THREE.Quaternion(), _se = new THREE.Euler(), _sp = new THREE.Vector3(), _ss = new THREE.Vector3(), _sf = new THREE.Vector3();
export const standNow = { tilt: 0, yaw: 0 }; // the overview's lean and turn of the last frame (the tests read them)
/** Each frame: turns every standee to face the camera and sets its lean. Allocates nothing. */
export function standFrame() {
  const walk = S.state.mode === "walk", cp = camera.position;
  let tilt = 0, ux = 0, uz = 0; // ux, uz: the horizontal direction from a standee to the camera, the same for all of them in the overview
  if (!walk) {
    if (S.lifting) { _sf.set(0, 0, -1).applyQuaternion(camera.quaternion); const hz = Math.hypot(_sf.x, _sf.z) || 1; tilt = Math.min(Math.asin(Math.max(-1, Math.min(1, -_sf.y))), TILT_CAP); ux = -_sf.x / hz; uz = -_sf.z / hz; } // the lift's camera is not state.pitch and state.yaw yet
    else { tilt = Math.min(S.state.pitch, TILT_CAP); ux = Math.cos(S.state.yaw); uz = Math.sin(S.state.yaw); }
    standNow.tilt = tilt; standNow.yaw = Math.atan2(ux, uz);
  }
  const sinT = Math.sin(tilt);
  for (const lv of S.world.levels) {
    const S = lv.stand; if (!S || !lv.group.visible) continue;
    fitUnder(lv);
    const gp = lv.group.position, fitCeiling = walk && !lv.open;
    for (const st of S.types) {
      const info = st.info, room = fitCeiling ? Math.min(1, (WALL_H - 0.05 - BASE_TOP) / (info.h + info.lift)) : 1; // under a ceiling a giant is scaled down evenly to fit, as in first person
      for (let i = 0; i < st.n; i++) {
        const x = st.xz[3 * i], z = st.xz[3 * i + 1], f = Math.min(room, st.under[i]);
        let yaw, tl = tilt, px = x, pz = z, wsc = info.w * f;
        if (walk) yaw = Math.atan2(cp.x - gp.x - x, cp.z - gp.z - z); else yaw = standNow.yaw;
        const rx = Math.cos(yaw), rz = -Math.sin(yaw), ink = info.ink * f; // the plane's own x axis across the view, and how far its picture reaches either side of the centre
        if (ink > st.xz[3 * i + 2] - T / 2 - 0.08) { // a wide picture on a small footprint (a flyer's wings) could reach through a wall beside it: move the plane away from the wall, or narrow it when both sides are tight
          const rr = marchRoom(lv.nav, x, z, rx, rz, 0, 0), hr = marchHit, rl = marchRoom(lv.nav, x, z, -rx, -rz, 0, 0), hl = marchHit;
          let el = 0, er = 0; // in the overview, the extra room each end needs so that the lean does not carry its top into that wall (leanRoom); without it the end sits at the wall and any lean toward it is cut to nothing
          if (!walk && tl > 0) { const L = info.h * f * sinT, cap = st.xz[3 * i + 2] / 2; el = leanRoom(L, hl, rx, rz, 1, cap); er = leanRoom(L, hr, rx, rz, -1, cap); }
          const lo = ink + el - rl, hi = rr - ink - er; let sh = 0;
          if (lo <= hi) sh = Math.min(Math.max(0, lo), hi); else { sh = (rr - er - rl + el) / 2; wsc *= Math.max(0.2, (rl - el + rr - er) / (2 * ink)); }
          px += rx * sh; pz += rz * sh;
        }
        if (!walk && tl > 0) { // the lean is cut short by whatever stands behind the plane: along the centre and along both ends of the picture's ink
          const half = ink * wsc / (info.w * f), hh = info.h * f, base = info.lift * f;
          tl = Math.min(tl, marchRoom(lv.nav, px, pz, -ux, -uz, hh, base), marchRoom(lv.nav, px + rx * half, pz + rz * half, -ux, -uz, hh, base), marchRoom(lv.nav, px - rx * half, pz - rz * half, -ux, -uz, hh, base));
        }
        _se.set(-tl, yaw, 0, "YXZ"); _sq.setFromEuler(_se); _sp.set(px, BASE_TOP + info.lift * f, pz); _ss.set(wsc, info.h * f, 1);
        st.im.setMatrixAt(i, _sm.compose(_sp, _sq, _ss));
      }
      st.im.instanceMatrix.needsUpdate = true;
    }
  }
}

/** Draw-call batching: every primitive of every prop is its own Mesh, so draw calls grew with the number of parts. This folds the static ones into
 *  InstancedMeshes, one per (geometry, material, castShadow, receiveShadow, TILE-cell square), each instance carrying the mesh's transform relative to the level group.
 *  Each one gets a bounding sphere around its own tile and has frustum culling turned back on: r128's InstancedMesh switches culling off, because it cannot see
 *  where its instances are. An InstancedMesh is culled as a whole, so the tiles keep culling useful for the camera and the sun. Point lights need finer culling,
 *  so a part near a light also keeps its own Mesh, hidden, for their shadow passes (pointCasters). Left alone: flames (animated), spinning gems, anything
 *  see-through (instancing would change its draw order), and parts whose transform flips handedness. Geometries and materials stay shared and are never disposed
 *  here. Doors, lights, particles and the soft-shadow decals are not props. Returns the hidden near parts and the batched meshes that cast shadows. */
const TILE = 12;
export function batchProps(g?: Loose, props?: Loose, flames?: Loose, lights?: Loose) {
  g.updateMatrixWorld(true); // the level group has no parent yet, so matrixWorld is relative to it
  const skip = new Set(flames.map((f?: Loose) => f.m)), groups = new Map(), P = new THREE.Vector3(), near: Loose = [], tiles = [];
  // a light's shadow cube has half-size REACH * r, so its corners lie sqrt(3) times as far out; a part whose sphere stays outside that never reaches its shadow
  const nearLight = (c?: Loose, r?: Loose) => lights.some((l?: Loose) => Math.hypot(c.x - l.x, c.y - l.y, c.z - l.z) < l.r * REACH * Math.sqrt(3) + r);
  for (const root of props) root.traverse((o?: Loose) => {
    if (!o.isMesh || skip.has(o) || o.userData.spin) return;
    const m = o.material; if (!m || Array.isArray(m) || m.transparent || m.opacity < 1 || o.matrixWorld.determinant() <= 0) return;
    P.setFromMatrixPosition(o.matrixWorld);
    const key = o.geometry.uuid + "|" + m.uuid + "|" + (o.castShadow ? 1 : 0) + "|" + (o.receiveShadow ? 1 : 0) + "|" + Math.floor(P.x / TILE) + "|" + Math.floor(P.z / TILE);
    let e = groups.get(key); if (!e) groups.set(key, e = { geo: o.geometry, m, cast: o.castShadow, recv: o.receiveShadow, list: [] });
    e.list.push(o);
  });
  for (const e of groups.values()) {
    if (e.list.length < 2) continue; // a part used once gains nothing from instancing
    const base = e.geo; if (!base.boundingSphere) base.computeBoundingSphere();
    // a geometry that shares the same buffers but carries a bounding sphere around its own tile, which is what culling reads (r128 ignores instance positions)
    const geo = new THREE.BufferGeometry(); geo.userData.tileSource = base; geo.index = base.index; for (const k in base.attributes) geo.setAttribute(k, base.attributes[k]); base.groups.forEach((x?: Loose) => geo.addGroup(x.start, x.count, x.materialIndex));
    const box = new THREE.Box3(), c = new THREE.Vector3(), spheres: Loose = [];
    const im = new THREE.InstancedMesh(geo, e.m, e.list.length);
    e.list.forEach((o?: Loose, i?: Loose) => { im.setMatrixAt(i, o.matrixWorld); c.copy(base.boundingSphere.center).applyMatrix4(o.matrixWorld); const r = base.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis(); spheres.push([c.x, c.y, c.z, r]); box.expandByPoint(P.set(c.x - r, c.y - r, c.z - r)); box.expandByPoint(P.set(c.x + r, c.y + r, c.z + r));
      if (e.cast && nearLight(c, r)) { o.visible = false; near.push(o); } else if (o.parent) o.parent.remove(o); });
    box.getCenter(c); let rad = 0; for (const s of spheres) rad = Math.max(rad, Math.hypot(s[0] - c.x, s[1] - c.y, s[2] - c.z) + s[3]);
    geo.boundingSphere = new THREE.Sphere(c.clone(), rad); im.boundingSphere = geo.boundingSphere.clone(); /* r151+: an InstancedMesh is culled by its own sphere (the instances are already placed in world coordinates here), not the geometry's */
    im.castShadow = e.cast; im.receiveShadow = e.recv; im.frustumCulled = true; if (e.cast) tiles.push(im);
    g.add(im);
  }
  return { near, tiles };
}
