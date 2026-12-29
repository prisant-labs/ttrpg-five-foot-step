import { clamp, flicker } from "../core/model";
import { Render2D } from "./render2d";
import { DOOR_MS, DROP, EYE, E_ARCH, E_DOUBLE, E_FENCE, E_GATE, E_OPEN, E_PORT, E_WALL, FADE, FOV, OPAQUE, PULL, RIPPLE_MS, RIPPLE_N, SWING, T, WALL_H, crackAt, farMix } from "./fp-shared";
import type { Anim, Ctx, LeafSeg, Prepared, Tex } from "./fp-shared";

let reduceMotion = false, tNow = 0; // tNow: the time of the current frame in ms (the rAF timestamp); flicker and door animation both read it
const anims: Anim[] = [], animN = new Map<number, Anim>(), animW = new Map<number, Anim>(); // door animations; animN and animW index the ones on the level being drawn by edge number
let aU = 0, aV = 0; // out-values of animHit()
let ripplePin = -1, clockPin = -1; // test hooks: a ripple frame to hold (0 is the plain texture) or -1; a time in ms to hold the flicker and ripple clock at, or -1
let leafPx = 0, leafNear = Infinity; // what the door leaves drew in the last frame: pixels, and the nearest depth among them (read through debug())
const P = { x: 0, y: 0, a: 0, pitch: 0, vx: 0, vy: 0 };
let lv: Prepared | null = null; // the level being drawn: set by loadLevel(), together with levelId, through setLv
let ctx: Ctx = null!; // set by build(), through setCtx
let W = 0, H = 0, img: ImageData = null!, pix: Uint32Array = null!, depth: Float32Array = null!, focal = 1; // set by setResolution() through setViewSize, allocFrame and setFocal
let fade = 0; // set through setFade
function setLv(v: Prepared | null): void { lv = v; }
function setCtx(c: Ctx): void { ctx = c; }
function setFade(v: number): void { fade = v; }
function setTNow(v: number): void { tNow = v; }
function setReduceMotionOn(v: boolean): void { reduceMotion = v; }
function setRipplePin(v: number): void { ripplePin = v; }
function setClockPin(v: number): void { clockPin = v; }
function setViewSize(h: number, aspect: number): void { H = h; W = Math.round(H * aspect / 2) * 2; }
function allocFrame(): void { img = ctx.createImageData(W, H); pix = new Uint32Array(img.data.buffer); depth = new Float32Array(W * H); }
function setFocal(): void { focal = (W / 2) / Math.tan(FOV / 2); }

/** Rebuild the light the renderer reads: the steady base plus each flickering light times its flicker at the current frame time. Cheap enough to run every frame. */
function applyLight(v: Prepared) {
  if (reduceMotion) { if (v.isStatic) return; v.isStatic = true; } else v.isStatic = false;
  const L = v.light, t = (clockPin >= 0 ? clockPin : tNow) / 1000;
  L.set(v.base);
  for (const f of v.flick) {
    const m = reduceMotion ? 1 : flicker(t, f.phase, f.amount), idx = f.idx, val = f.val;
    for (let i = 0; i < idx.length; i++) L[idx[i]] += val[i] * m;
  }
}
const easeDoor = (p: number) => p * p * (3 - 2 * p);
const animP = (a: Anim, now: number) => clamp((now - a.t0) / DOOR_MS, 0, 1);
const animOpen = (a: Anim, now: number) => a.from + (a.to - a.from) * easeDoor(animP(a, now)); // how open the door looks: 0 closed, 1 open
/** Before drawing: drop finished animations and index the live ones on this level by edge number. */
function prepareAnims() {
  animN.clear(); animW.clear();
  for (let i = anims.length - 1; i >= 0; i--) if (animP(anims[i], tNow) >= 1) anims.splice(i, 1);
  for (const a of anims) {
    if (a.level !== lv!.L.id) continue;
    a.o = animOpen(a, tNow);
    if (a.side === "n") animN.set(a.y * lv!.w + a.x, a); else animW.set(a.y * (lv!.w + 1) + a.x, a);
  }
  return animN.size + animW.size;
}
/** What a ray meets on an animating door at fraction s along the edge: the door's edge code if the panel is there, 0 if the ray passes. Sets aU (texture column) and aV (texture rows to shift down). */
function animHit(a: Anim, s: number) {
  const o = a.o; aU = s; aV = 0;
  if (SWING[a.code] || a.code === E_GATE) return 0; // a swinging door is not on the edge while it turns: drawLeaves draws its leaves
  if (a.code === E_PORT) { aV = o * lv!.ts; return o >= 1 ? 0 : a.code; } // the panel rises: its texture and its lower edge move up together
  if (s < o) return 0; // a curtain slides toward the far end; the texture moves with it
  aU = s - o; return a.code;
}
const col: Tex = new Uint32Array(2 * T); // out-value of mixCol()
/** Column u of texture a (S texels wide), mixed with f sixteenths of its next smaller copy b. It is mixed before the pixels are drawn, so the drawing loop stays as fast as it is at Normal.
    Each texel of b covers two rows of a, and d2 and d8 are its share, worked out once for both. */
function mixCol(a: Tex, b: Tex, S: number, u: number, f: number): Tex {
  for (let v = 0, i = u, j = u >> 1; v < S; v += 2, i += 2 * S, j += S >> 1) {
    const d = b[j] | 0, d2 = Math.imul(d & 0xff00ff, f), d8 = Math.imul(d & 0xff00, f);
    col[v] = blend(a[i] | 0, d, d2, d8, f); col[v + 1] = blend(a[i + S] | 0, d, d2, d8, f);
  }
  return col;
}
/** Texel c with f sixteenths of texel d mixed in. A glowing or see-through texel does not mix with a plain one: the nearer copy's texel is drawn. */
const blend = (c: number, d: number, d2: number, d8: number, f: number) => ((c ^ d) >>> 24 ? (f < 8 ? c : d)
  : (c & 0xff000000) | ((Math.imul(c & 0xff00ff, 16 - f) + d2 >> 4) & 0xff00ff) | ((Math.imul(c & 0xff00, 16 - f) + d8 >> 4) & 0xff00));
const ROWS = [1, 9, 5, 13, 3, 11, 7, 15]; // where two copies meet on a floor, each row draws from one of them, and the share of rows shifts with the distance
/** Which copies a wall or door at distance t draws from (farMix). A texture is stretched over WALL_H squares of height, so a wall changes copy later than a floor does. A see-through edge
    other than an archway stops at half size, where its bars still fall on whole texels. An archway is mostly wall and must look like the wall beside it. */
const wallMix = (TS: number, t: number, code: number) => Math.min(farMix(TS * t / focal / WALL_H), OPAQUE[code] || code === E_ARCH ? 32 : 16);
function render() {
  const { w, h, floor, tex, light, eN, eW } = lv!, TS = lv!.ts, LR = lv!.lr, lw = w * LR, open = lv!.rim >= 0;
  applyLight(lv!); const nAnim = prepareAnims();
  const dirX = Math.cos(P.a), dirY = Math.sin(P.a), rgtX = -dirY, rgtY = dirX;
  const horizon = Math.round(H / 2 + P.pitch), amb = lv!.amb * 0.85, dens = lv!.dens * 0.75;
  const fr = lv!.fog[0], fg = lv!.fog[1], fb = lv!.fog[2], tr = lv!.tint[0], tg = lv!.tint[1], tb = lv!.tint[2];
  depth.fill(Infinity); leafPx = 0; leafNear = Infinity;
  let ftex = tex; // the floor textures for this frame: water-like floors take their ripple frame (frame 0 is the plain texture, so the array is left alone then)
  if (lv!.rip!.length) { const rf = rippleNow(); if (rf) { ftex = tex.slice(); for (const r of lv!.rip!) ftex[r.idx] = r.frames[rf]; } }
  const small = lv!.small, far = small && [ftex, small[1], small[2]]; // High only: the smaller copies a far floor row, ceiling row or wall column draws from (farMix)
  if (far && ftex !== tex) for (let q = 1; q < 3; q++) { far[q] = far[q].slice(); lv!.rip!.forEach((r, n) => { far[q][r.idx] = lv!.ripSmall![q][n][rippleNow()]; }); }
  const sky = lv!.sky ? [Render2D.rgbOf(lv!.sky[0]), Render2D.rgbOf(lv!.sky[1])] : null;
  const below = sky ? sky[1] : lv!.fog, dropPix = 0xff000000 | (below[2] << 16) | (below[1] << 8) | below[0]; // what a drop is lost in: under an open sky the colour of the sky at the horizon, and under a ceiling the fog
  // floor and ceiling, one screen row at a time
  for (let y = 0; y < H; y++) {
    const isFloor = y > horizon, p = isFloor ? y - horizon : horizon - y, row = y * W;
    if (!isFloor && sky) { const t = clamp(y / Math.max(1, horizon), 0, 1), c = 0xff000000 | ((sky[0][2] + (sky[1][2] - sky[0][2]) * t) << 16) | ((sky[0][1] + (sky[1][1] - sky[0][1]) * t) << 8) | (sky[0][0] + (sky[1][0] - sky[0][0]) * t); pix.fill(c, row, row + W); continue; }
    if (p < 1) { pix.fill(0xff000000 | (fb << 16) | (fg << 8) | fr, row, row + W); continue; }
    const dist = (isFloor ? EYE : WALL_H - EYE) * focal / p, fogK = 1 - Math.exp(-dens * dist), inv = 1 - fogK, torch = 0.75 / (1 + dist * dist * 0.22);
    const ar = fr * fogK, ag = fg * fogK, ab = fb * fogK, q = far ? (farMix(TS * dist / focal) + ROWS[p & 7]) >> 4 : 0, S = TS >> q, rtex = far ? far[q] : ftex, ceil = rtex[lv!.set.ceil];
    const none = open ? dropPix : 0xff000000 | (ab << 16) | (ag << 8) | ar; // a square without floor: a drop looks the same however near it is
    let fx = P.x + dist * (dirX + rgtX * (0.5 - W / 2) / focal), fy = P.y + dist * (dirY + rgtY * (0.5 - W / 2) / focal);
    const sxp = dist * rgtX / focal, syp = dist * rgtY / focal;
    for (let x = 0; x < W; x++, fx += sxp, fy += syp) {
      const cx = fx | 0, cy = fy | 0;
      let ti = -1;
      if (fx >= 0 && fy >= 0 && cx < w && cy < h) ti = floor[cy * w + cx];
      if (ti < 0) { pix[row + x] = none; continue; }
      const t = isFloor ? rtex[ti] : ceil, c = t[(((fy - cy) * S) | 0) * S + (((fx - cx) * S) | 0)];
      let m = amb + torch + light[((fy * LR) | 0) * lw + ((fx * LR) | 0)]; if (m > 1.15) m = 1.15;
      m = m * inv * 256; let mr = (m * tr) | 0, mg = (m * tg) | 0, mb = (m * tb) | 0;
      if (t.glow && c >>> 24 === 200) mr = mg = mb = (inv * 256) | 0;
      let r = (((c & 255) * mr) >> 8) + ar, g = ((((c >> 8) & 255) * mg) >> 8) + ag, b = ((((c >> 16) & 255) * mb) >> 8) + ab;
      if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255;
      pix[row + x] = 0xff000000 | (b << 16) | (g << 8) | r;
    }
  }
  // walls: one ray per column; see-through edges are remembered and drawn back to front. With open edges the ray goes on over empty squares, and where it comes to land again it draws the rock below that edge at once (drawRim)
  const hitT = [0, 0, 0, 0, 0], hitU = [0, 0, 0, 0, 0], hitC = [0, 0, 0, 0, 0], hitS = [0, 0, 0, 0, 0], hitV = [0, 0, 0, 0, 0], hitE = [0, 0, 0, 0, 0], cracks = lv!.set.cracks, most = open ? w + h + 1 : 96; // most: with no walls round the land a ray may cross the whole level
  for (let x = 0; x < W; x++) {
    const camX = (x + 0.5 - W / 2) / focal, rdx = dirX + rgtX * camX, rdy = dirY + rgtY * camX;
    let cx = Math.floor(P.x), cy = Math.floor(P.y), n = 0;
    const stX = rdx > 0 ? 1 : -1, stY = rdy > 0 ? 1 : -1, dX = rdx !== 0 ? Math.abs(1 / rdx) : 1e30, dY = rdy !== 0 ? Math.abs(1 / rdy) : 1e30;
    let tX = rdx !== 0 ? (rdx > 0 ? cx + 1 - P.x : P.x - cx) * dX : 1e30, tY = rdy !== 0 ? (rdy > 0 ? cy + 1 - P.y : P.y - cy) * dY : 1e30;
    let land = open && cx >= 0 && cy >= 0 && cx < w && cy < h && floor[cy * w + cx] >= 0, brink = H; // brink: the row where the land last passed ends. All below it is that land, so rock farther off shows only above it
    for (let i = 0; i < most; i++) {
      let code, t, u, side, ei, av = 0;
      if (tX < tY) { t = tX; side = 0; ei = cy * (w + 1) + (stX > 0 ? cx + 1 : cx); code = eW[ei]; u = P.y + t * rdy; cx += stX; tX += dX; } else { t = tY; side = 1; ei = (stY > 0 ? cy + 1 : cy) * w + cx; code = eN[ei]; u = P.x + t * rdx; cy += stY; tY += dY; }
      let hu = u - Math.floor(u);
      if (open) { // before the edge itself is looked at: a wall that stands on the far edge has rock below it too
        const on = cx >= 0 && cy >= 0 && cx < w && cy < h && floor[cy * w + cx] >= 0;
        if (on !== land) { land = on; if (on) drawRim(x, t, hu, side, P.x + rdx * (t - 0.04), P.y + rdy * (t - 0.04), brink, horizon, amb, dens, below); else brink = horizon + EYE * focal / t; }
      }
      if (nAnim) { const a = (side ? animN : animW).get(ei); if (a) { code = animHit(a, hu); hu = aU; av = aV; } } // an animating door overrides what the edge says
      if (code && code !== E_OPEN && code !== E_FENCE && code !== E_GATE) { if (n < 5) { hitT[n] = t; hitU[n] = hu; hitV[n] = av; hitC[n] = code; hitS[n] = side; hitE[n] = ei; n++; } if (OPAQUE[code] || n >= 5) break; }
      if (cx < 0 || cy < 0 || cx >= w || cy >= h) break;
    }
    for (let k = n - 1; k >= 0; k--) {
      const t = Math.max(0.02, hitT[k]), code = hitC[k], mix = small ? wallMix(TS, t, code) : 0, q = mix >> 4, f = mix & 15, S = TS >> q;
      let ti = lv!.set.edge[code]; if (cracks && code === E_WALL) { const r = hitS[k] ? w : w + 1, a = hitE[k] % r, b = (hitE[k] / r) | 0; ti = cracks[hitS[k] ? crackAt(a, b) : crackAt(b, a)]; } // edges are numbered r to a row
      const whole = (small ? small[q] : tex)[ti], glow = whole.glow, tx = f ? mixCol(whole, small![q + 1][ti], S, (hitU[k] * S) | 0, f) : whole, u = f ? 0 : (hitU[k] * S) | 0, sv = f ? 1 : S; // sv: texels from one row to the next
      const top = horizon - (WALL_H - EYE) * focal / t, bot = horizon + EYE * focal / t, y0 = Math.max(0, Math.ceil(top)), y1 = Math.min(H - 1, Math.floor(bot));
      const lx = P.x + rdx * (t - 0.04), ly = P.y + rdy * (t - 0.04);
      let m = amb + 0.75 / (1 + t * t * 0.22) + (lx >= 0 && ly >= 0 && lx < w && ly < h ? light[((ly * LR) | 0) * lw + ((lx * LR) | 0)] : 0);
      if (m > 1.15) m = 1.15; if (hitS[k]) m *= 0.84;
      const fogK = 1 - Math.exp(-dens * t), ar = fr * fogK, ag = fg * fogK, ab = fb * fogK; m = m * (1 - fogK) * 256; const mr = (m * tr) | 0, mg = (m * tg) | 0, mb = (m * tb) | 0, me = ((1 - fogK) * 256) | 0;
      const stepV = S / (bot - top), vOff = hitV[k] * S / TS; let v = (y0 - top) * stepV;
      for (let y = y0, idx = y0 * W + x; y <= y1; y++, idx += W, v += stepV) {
        let vi = (v + vOff) | 0; if (vi >= S) { if (vOff > 0) break; vi = S - 1; } // a rising portcullis has nothing below its lifted edge
        const c = tx[vi * sv + u];
        if (c >>> 24 < 128) continue;
        const gl = glow && c >>> 24 === 200;
        let r = (((c & 255) * (gl ? me : mr)) >> 8) + ar, g = ((((c >> 8) & 255) * (gl ? me : mg)) >> 8) + ag, b = ((((c >> 16) & 255) * (gl ? me : mb)) >> 8) + ab;
        if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255;
        pix[idx] = 0xff000000 | (b << 16) | (g << 8) | r; depth[idx] = t;
      }
    }
  }
  if (nAnim) drawLeaves(dirX, dirY, rgtX, rgtY, horizon, amb, dens); // swinging door leaves, which write the depth the billboards test
  if (lv!.fences.length) drawFences(dirX, dirY, rgtX, rgtY, horizon, amb, dens); // fences, which write the depth too
  // billboards, far to near, tested against the wall depth per pixel (which a swinging leaf also writes)
  const det = 1 / (rgtX * dirY - dirX * rgtY);
  for (const s of lv!.sprites) { const dx = s.x - P.x, dy = s.y - P.y; s.d = det * (-rgtY * dx + rgtX * dy); s.sx = det * (dirY * dx - dirX * dy); }
  lv!.sprites.sort((a, b) => b.d - a.d);
  for (const s of lv!.sprites) {
    if (s.d < 0.15) continue;
    const scr = W / 2 + s.sx! / s.d * focal, sw = s.w * focal / s.d, sh = s.h * focal / s.d, base = horizon + (EYE - s.lift * WALL_H) * focal / s.d, top = base - sh;
    const x0 = Math.max(0, Math.ceil(scr - sw / 2)), x1 = Math.min(W - 1, Math.floor(scr + sw / 2)), y0 = Math.max(0, Math.ceil(top)), y1 = Math.min(H - 1, Math.floor(base));
    if (x0 > x1 || y0 > y1) continue;
    let m = s.bright ? 1 : amb + 0.75 / (1 + s.d * s.d * 0.22) + (light[((s.y * LR) | 0) * lw + ((s.x * LR) | 0)] || 0); if (m > 1.15) m = 1.15;
    const fogK = 1 - Math.exp(-dens * s.d), ar = fr * fogK, ag = fg * fogK, ab = fb * fogK; m = m * (1 - fogK) * 256; const mr = (m * tr) | 0, mg = (m * tg) | 0, mb = (m * tb) | 0;
    for (let x = x0; x <= x1; x++) {
      const u = Math.min(TS - 1, ((x - (scr - sw / 2)) / sw * TS) | 0);
      for (let y = y0, idx = y0 * W + x; y <= y1; y++, idx += W) {
        if (depth[idx] < s.d) continue;
        const c = s.tex[Math.min(TS - 1, ((y - top) / sh * TS) | 0) * TS + u];
        if (c >>> 24 < 128) continue;
        let r = (((c & 255) * mr) >> 8) + ar, g = ((((c >> 8) & 255) * mg) >> 8) + ag, b = ((((c >> 16) & 255) * mb) >> 8) + ab;
        if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255;
        pix[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
      }
    }
  }
  if (fade > 0) { const k = (256 * (1 - fade)) | 0; for (let i = 0; i < pix.length; i++) { const c = pix[i]; pix[i] = 0xff000000 | ((((c >> 16) & 255) * k >> 8) << 16) | ((((c >> 8) & 255) * k >> 8) << 8) | ((c & 255) * k >> 8); } }
  ctx.putImageData(img, 0, 0);
}
/** One column of the rock under the land that a ray comes to at distance t, on a level with open edges: from the floor's edge DROP squares down, in the light and fog of the wall pass, and more and more
    of the colour of the drop (below) until nothing is left. The part from row brink on lies behind nearer land. It is drawn before the walls of its column and writes no depth. Nothing farther off can overlap it: all that
    stands there stands on the floor or above it, and so ends above the row where this rock begins. Whatever overlaps it is nearer, and is drawn later. */
function drawRim(x: number, t: number, hu: number, side: number, lx: number, ly: number, brink: number, horizon: number, amb: number, dens: number, below: number[]) {
  t = Math.max(0.02, t);
  const top = horizon + EYE * focal / t, len = DROP * focal / t, y0 = Math.max(0, Math.ceil(top)), y1 = Math.min(H - 1, Math.floor(top + len), Math.ceil(brink) - 1);
  if (y0 > y1) return;
  const { w, h, light, small, fog, tint, rim } = lv!, TS = lv!.ts, LR = lv!.lr, mix = small ? farMix(TS * t / focal / DROP) : 0, q = mix >> 4, f = mix & 15, S = TS >> q;
  const whole = (small ? small[q] : lv!.tex)[rim], glow = whole.glow, tx = f ? mixCol(whole, small![q + 1][rim], S, (hu * S) | 0, f) : whole, u = f ? 0 : (hu * S) | 0, sv = f ? 1 : S;
  let m = amb + 0.75 / (1 + t * t * 0.22) + (lx >= 0 && ly >= 0 && lx < w && ly < h ? light[((ly * LR) | 0) * w * LR + ((lx * LR) | 0)] : 0);
  if (m > 1.15) m = 1.15; if (side) m *= 0.84;
  const near = Math.exp(-dens * t) * 256, mr = m * tint[0], mg = m * tint[1], mb = m * tint[2], far = 256 - near, ar = fog[0] * far, ag = fog[1] * far, ab = fog[2] * far; // the rock takes the fog by its distance, as walls and floors do
  for (let y = y0, idx = y0 * W + x; y <= y1; y++, idx += W) {
    const v = (y - top) / len, k = 1 - v * v, lost = v * v, c = tx[Math.min(S - 1, (v * S) | 0) * sv + u], gl = glow && c >>> 24 === 200;
    let r = (((c & 255) * (gl ? near : near * mr) + ar) * k + below[0] * 256 * lost) >> 8, g = ((((c >> 8) & 255) * (gl ? near : near * mg) + ag) * k + below[1] * 256 * lost) >> 8, b = ((((c >> 16) & 255) * (gl ? near : near * mb) + ab) * k + below[2] * 256 * lost) >> 8;
    if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255;
    pix[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
  }
}
/** The frame time picks the ripple frame; Reduce motion holds frame 0, which is the plain texture. */
const rippleNow = () => (reduceMotion ? 0 : ripplePin >= 0 ? ripplePin : Math.floor((clockPin >= 0 ? clockPin : tNow) / RIPPLE_MS) % RIPPLE_N);
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((n) => (n + 0.5) / 16); // 4 by 4 ordered dither thresholds, for a leaf fading out or in
/** Add the leaf or leaves of one swinging door as segments in the world. a.o is how open it looks (0 closed, 1 open) and a.away the side it turns to. A single
    door hinges at the start of its edge (the west end of a north edge, the north end of a west edge, where the 2D map draws the hinge) and a double door at both
    ends. The hinge slides in by up to PULL as the door opens. At o = 0 a leaf is the whole edge, as the wall pass draws it. Each segment carries its opacity:
    solid until the last FADE of the turn, then down to nothing at 90 degrees, so a door that finishes opening dithers away and one that starts closing dithers in. */
function leafSegs(out: LeafSeg[], a: Anim) {
  const x = a.x, y = a.y, n = a.side === "n", o = a.o, code = a.code, th = o * Math.PI / 2, c = Math.cos(th), s = Math.sin(th), h = PULL * s, sn = a.away * s;
  const dbl = code === E_DOUBLE, Lf = dbl ? 0.5 - h : 1 - h, fa = Math.min(1, (1 - o) / FADE);
  if (fa <= 0) return;
  const add = (hs: number, dir: number, u0: number, u1: number) => { // hs: the hinge's place along the edge; along is the edge's own axis, across the other one
    const al = hs + dir * Lf * c, ax = n ? x + hs : x, ay = n ? y : y + hs, bx = n ? x + al : x + Lf * sn, by = n ? y + Lf * sn : y + al;
    out.push({ ax, ay, bx, by, u0, u1, code, fa, k: Math.abs(by - ay) / (Math.hypot(bx - ax, by - ay) || 1) });
  };
  add(h, 1, 0, dbl ? 0.5 : 1);
  if (dbl) add(1 - h, -1, 1, 0.5);
}
/** Draw the leaves of the doors swinging now, after the walls and before the billboards. Only a door that is animating has leaves; an open door is not drawn.
    Each leaf is a thin textured quad: per screen column the ray meets its segment, and the strip is drawn as the wall pass draws an edge, with the same light and fog
    and a side shade that follows the leaf's direction. A pixel is drawn only where no wall is nearer, and it writes its depth, so the billboards that follow sort
    against the leaf exactly as they sort against walls. Transparent texels (a barred door's gaps) and dithered-out pixels are skipped. It never touches collision, sight or light. */
function drawLeaves(dirX: number, dirY: number, rgtX: number, rgtY: number, horizon: number, amb: number, dens: number) {
  const segs: LeafSeg[] = [], w = lv!.w, TS = lv!.ts, LR = lv!.lr, lw = w * LR, light = lv!.light, tex = lv!.tex, small = lv!.small;
  for (const m of [animN, animW]) for (const a of m.values()) if (SWING[a.code]) leafSegs(segs, a);
  if (!segs.length) return;
  const fr = lv!.fog[0], fg = lv!.fog[1], fb = lv!.fog[2], tr = lv!.tint[0], tg = lv!.tint[1], tb = lv!.tint[2], NEAR = 0.02;
  for (const sg of segs) {
    const dxA = sg.ax - P.x, dyA = sg.ay - P.y, dxB = sg.bx - P.x, dyB = sg.by - P.y, fa = sg.fa;
    let dA = dxA * dirX + dyA * dirY, lA = dxA * rgtX + dyA * rgtY, dB = dxB * dirX + dyB * dirY, lB = dxB * rgtX + dyB * rgtY;
    if (dA < NEAR && dB < NEAR) continue; // behind the viewer
    if (dA < NEAR) { const k = (NEAR - dA) / (dB - dA); lA += (lB - lA) * k; dA = NEAR; } else if (dB < NEAR) { const k = (NEAR - dB) / (dA - dB); lB += (lA - lB) * k; dB = NEAR; }
    const xa = W / 2 + lA / dA * focal, xb = W / 2 + lB / dB * focal, x0 = Math.max(0, Math.floor(Math.min(xa, xb)) - 1), x1 = Math.min(W - 1, Math.ceil(Math.max(xa, xb)) + 1);
    if (x0 > x1) continue; // off to the side
    const ex = sg.bx - sg.ax, ey = sg.by - sg.ay, wx = sg.ax - P.x, wy = sg.ay - P.y, ti = lv!.set.edge[sg.code], shade = 0.84 + 0.16 * sg.k;
    for (let x = x0; x <= x1; x++) {
      const camX = (x + 0.5 - W / 2) / focal, rdx = dirX + rgtX * camX, rdy = dirY + rgtY * camX, den = rdx * ey - rdy * ex;
      if (den > -1e-9 && den < 1e-9) continue;
      const t = (wx * ey - wy * ex) / den, u = (wx * rdy - wy * rdx) / den;
      if (t < NEAR || u < 0 || u >= 1) continue;
      const mix = small ? wallMix(TS, t, sg.code) : 0, q = mix >> 4, f = mix & 15, S = TS >> q, whole = (small ? small[q] : tex)[ti], uw = Math.min(S - 1, Math.max(0, ((sg.u0 + (sg.u1 - sg.u0) * u) * S) | 0));
      const tx = f ? mixCol(whole, small![q + 1][ti], S, uw, f) : whole, ui = f ? 0 : uw, sv = f ? 1 : S; // the same copies the wall pass draws this door from
      const top = horizon - (WALL_H - EYE) * focal / t, bot = horizon + EYE * focal / t, y0 = Math.max(0, Math.ceil(top)), y1 = Math.min(H - 1, Math.floor(bot));
      const lx = P.x + rdx * (t - 0.04), ly = P.y + rdy * (t - 0.04);
      let m = amb + 0.75 / (1 + t * t * 0.22) + (lx >= 0 && ly >= 0 && lx < w && ly < lv!.h ? light[((ly * LR) | 0) * lw + ((lx * LR) | 0)] : 0);
      if (m > 1.15) m = 1.15; m *= shade;
      const fogK = 1 - Math.exp(-dens * t), ar = fr * fogK, ag = fg * fogK, ab = fb * fogK; m = m * (1 - fogK) * 256; const mr = (m * tr) | 0, mg = (m * tg) | 0, mb = (m * tb) | 0;
      const stepV = S / (bot - top); let v = (y0 - top) * stepV, drew = 0;
      for (let y = y0, idx = y0 * W + x; y <= y1; y++, idx += W, v += stepV) {
        if (fa < 1 && fa <= BAYER[(x & 3) | ((y & 3) << 2)]) continue;
        if (depth[idx] < t) continue;
        const c = tx[Math.min(S - 1, v | 0) * sv + ui];
        if (c >>> 24 < 128) continue;
        let r = (((c & 255) * mr) >> 8) + ar, g = ((((c >> 8) & 255) * mg) >> 8) + ag, b = ((((c >> 16) & 255) * mb) >> 8) + ab;
        if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255;
        pix[idx] = 0xff000000 | (b << 16) | (g << 8) | r; depth[idx] = t; drew++;
      }
      if (drew) { leafPx += drew; if (t < leafNear) leafNear = t; }
    }
  }
}
/** Draw the fences, railings and hedges (#55) after the walls and before the billboards. They are lower than the eye, so a ray cannot stop at them: each is a few solid boxes, and per screen
    column the ray is cut with the box. Its front shows from the near cut down, and its top between the near cut and the far one. Light and fog are the wall pass's, and as there a face that runs
    east to west is darker. A pixel is drawn only where nothing nearer stands, and writes its depth, so walls, doors and billboards sort against a fence as they do against each other. */
function drawFences(dirX: number, dirY: number, rgtX: number, rgtY: number, horizon: number, amb: number, dens: number) {
  const { w, h, fences, light, tex, small } = lv!, TS = lv!.ts, LR = lv!.lr, lw = w * LR, NEAR = 0.02;
  const fr = lv!.fog[0], fg = lv!.fog[1], fb = lv!.fog[2], tr = lv!.tint[0], tg = lv!.tint[1], tb = lv!.tint[2];
  const vx = P.x, vy = P.y, fwX = dirX, fwY = dirY, sdX = rgtX, sdY = rgtY;
  for (const b of fences) {
    // A gate that swings now: its leaf keeps the place it will end at, and the view turns round its hinge by what is left of the swing. All below reads the turned view, but for the light, which is looked up on the map.
    const a = b.gate && (b.gate.n ? animN : animW).get(b.gate.ei), turn = a ? (a.o - Number(b.gate!.open)) * Math.PI / 2 : 0, c = Math.cos(turn), s = Math.sin(turn), PX = turn ? b.gate!.x + (vx - b.gate!.x) * c + (vy - b.gate!.y) * s : vx, PY = turn ? b.gate!.y + (vy - b.gate!.y) * c - (vx - b.gate!.x) * s : vy;
    dirX = turn ? fwX * c + fwY * s : fwX; dirY = turn ? fwY * c - fwX * s : fwY; rgtX = turn ? sdX * c + sdY * s : sdX; rgtY = turn ? sdY * c - sdX * s : sdY;
    let xa = Infinity, xb = -Infinity, behind = 0;
    for (let i = 0; i < 4; i++) {
      const px = (i & 1 ? b.x1 : b.x0) - PX, py = (i & 2 ? b.y1 : b.y0) - PY, d = px * dirX + py * dirY;
      if (d < NEAR) { behind++; continue; }
      const sx = W / 2 + (px * rgtX + py * rgtY) / d * focal; if (sx < xa) xa = sx; if (sx > xb) xb = sx;
    }
    if (behind === 4) continue; // behind the viewer
    const x0 = behind ? 0 : Math.max(0, Math.floor(xa) - 1), x1 = behind ? W - 1 : Math.min(W - 1, Math.ceil(xb) + 1);
    for (let x = x0; x <= x1; x++) {
      const camX = (x + 0.5 - W / 2) / focal, rdx = dirX + rgtX * camX || 1e-9, rdy = dirY + rgtY * camX || 1e-9;
      const ax = (b.x0 - PX) / rdx, bx = (b.x1 - PX) / rdx, ay = (b.y0 - PY) / rdy, by = (b.y1 - PY) / rdy;
      const nx = Math.min(ax, bx), ny = Math.min(ay, by), t1 = Math.max(NEAR, nx, ny), t2 = Math.min(Math.max(ax, bx), Math.max(ay, by));
      if (t1 >= t2) continue;
      const rise = (EYE - b.z1) * focal, near = horizon + rise / t1, y0 = Math.max(0, Math.ceil(horizon + rise / t2)), y1 = Math.min(H - 1, Math.floor(horizon + (EYE - b.z0) * focal / t1));
      if (y0 > y1) continue;
      const lx = vx + (turn ? fwX + sdX * camX : rdx) * (t1 - 0.04), ly = vy + (turn ? fwY + sdY * camX : rdy) * (t1 - 0.04), m0 = amb + 0.75 / (1 + t1 * t1 * 0.22) + (lx >= 0 && ly >= 0 && lx < w && ly < h ? light[((ly * LR) | 0) * lw + ((lx * LR) | 0)] : 0);
      const inv = Math.exp(-dens * t1), ar = fr * (1 - inv), ag = fg * (1 - inv), ab = fb * (1 - inv), mt = Math.min(1.15, m0) * inv * 256, ms = mt * (ny > nx ? 0.7 + 0.14 * s * s : 0.84 - 0.14 * s * s); // in the swing a face goes over from one shade to the other
      const along = ny > nx ? PX + rdx * t1 : PY + rdy * t1, far = small ? farMix(TS * t1 / focal) : 0;
      for (let y = y0, idx = y0 * W + x; y <= y1; y++, idx += W) {
        const top = y < near, t = top ? rise / (y - horizon) : t1;
        if (depth[idx] < t) continue;
        const q = (far + ROWS[y & 7]) >> 4, S = TS >> q; let u = top ? PX + rdx * t : along, v = top ? PY + rdy * t : (y - horizon) * t1 / focal - EYE; // v: down from the floor, below 0
        if (b.up) { const s = u; u = v; v = s; }
        const c = (small ? small[q] : tex)[top ? b.top : b.side][(((v - Math.floor(v)) * S) | 0) * S + (((u - Math.floor(u)) * S) | 0)], m = top ? mt : ms;
        let r = ((c & 255) * m * tr >> 8) + ar, g = (((c >> 8) & 255) * m * tg >> 8) + ag, bl = (((c >> 16) & 255) * m * tb >> 8) + ab;
        if (r > 255) r = 255; if (g > 255) g = 255; if (bl > 255) bl = 255;
        pix[idx] = 0xff000000 | (bl << 16) | (g << 8) | r; depth[idx] = t;
      }
    }
  }
}

export { P, W, H, anims, animOpen, animP, applyLight, fade, leafNear, leafPx, lv, reduceMotion, render, allocFrame, setClockPin, setCtx, setFade, setFocal, setLv, setReduceMotionOn, setRipplePin, setTNow, setViewSize };
