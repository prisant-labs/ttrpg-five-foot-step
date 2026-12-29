import { CATALOG } from "../core/model";
import { repaint } from "../core/variants";
import type { Variant } from "../core/variants";
import { Render2D } from "./render2d";
import type { Painter } from "./types";
import type { Ctx, KName, TexFn } from "./fp-shared";
import { T, WALL_H, mixc } from "./fp-shared";

/* ---------------- billboard sprites (front views, 64 x 64, ground at the bottom) ---------------- */
const K = { wood: "#a9773f", woodD: "#6b4622", woodL: "#cb9d5f", stone: "#9ea3aa", stoneD: "#6d727a", iron: "#474c55", ironL: "#868d97", gold: "#e6b53c", red: "#a8424a", cloth: "#ece5d3", green: "#3f8f4d", greenD: "#2f7a3d", fire: "#ff8a2a", fireL: "#ffe07a" } as Record<KName, string>; // sand, clay, hay and dark follow in the Object.assign below
const box = (c: Ctx, x: number, y: number, w: number, h: number, k: string) => { c.fillStyle = k; c.fillRect(x, y, w, h); c.fillStyle = "rgba(255,255,255,.16)"; c.fillRect(x, y, w, Math.min(2, h)); c.fillStyle = "rgba(0,0,0,.22)"; c.fillRect(x + w - 2, y, 2, h); c.fillRect(x, y + h - 1, w, 1); };
const orb = (c: Ctx, x: number, y: number, r: number, k: string) => { c.fillStyle = k; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
const fire = (c: Ctx, x: number, y: number, s: number) => { c.fillStyle = K.fire; c.beginPath(); c.moveTo(x - s, y); c.quadraticCurveTo(x - s * 1.2, y - s * 1.2, x, y - s * 2.4); c.quadraticCurveTo(x + s * 1.2, y - s * 1.2, x + s, y); c.fill(); c.fillStyle = K.fireL; c.beginPath(); c.moveTo(x - s * 0.5, y); c.quadraticCurveTo(x - s * 0.6, y - s * 0.7, x, y - s * 1.4); c.quadraticCurveTo(x + s * 0.6, y - s * 0.7, x + s * 0.5, y); c.fill(); };
Object.assign(K, { sand: "#c9c2b2", clay: "#b0683c", hay: "#d4b85a", dark: "#34363d" });
const pg = (c: Ctx, k: string, p: number[]) => { c.fillStyle = k; c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); c.fill(); };
const ln = (c: Ctx, k: string, w: number, p: number[]) => { c.strokeStyle = k; c.lineWidth = w; c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); };
/* Shading kit (#95) for sprites: the map icons' ramps (Render2D.kit), with light from above and a little left. Draw on the 64-unit grid T: at High,
   texFrom scales the context, so the same calls draw twice the size. Same arguments as box, orb and pg; f is the form (0 flat, 1 ball, 2 curved face; add 4 for a sunk part, lit from the other side).
   kCyl is an upright cylinder, lit from the left; call kGround last for anything that stands on the floor. */
const KIT = Render2D.kit, kb = (c: Ctx, f: number, x: number, y: number, w: number, h: number, k: string, b: (pass: number) => void, lx?: number, ly?: number) => KIT.body(c, b, f, x, y, w, h, k, lx || 0.4, ly || 0.92, T, 1.1, true);
const kRect = (c: Ctx, x: number, y: number, w: number, h: number) => () => { c.beginPath(); c.rect(x, y, w, h); };
const kBox = (c: Ctx, x: number, y: number, w: number, h: number, k: string, f?: number) => kb(c, f || 0, x, y, w, h, k, kRect(c, x, y, w, h));
const kCyl = (c: Ctx, x: number, y: number, w: number, h: number, k: string) => kb(c, 3, x, y, w, h, k, kRect(c, x, y, w, h), 0.97, 0.24);
const kOrb = (c: Ctx, x: number, y: number, r: number, k: string, f?: number) => kb(c, f == null ? 1 : f, x - r, y - r, r * 2, r * 2, k, () => { c.beginPath(); c.arc(x, y, r, 0, 7); });
const kPg = (c: Ctx, k: string, p: number[], f?: number) => { const [x, y, w, h] = KIT.bbox(p); kb(c, f || 0, x, y, w, h, k, () => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); }); };
const kGround = (c: Ctx) => KIT.ground(c, T);
/** #46 winter pack: a shape of snow. White, with a clear blue side away from the light (moved by dx) and a blue edge, so that it shows against a floor of snow. */
function snowShape(c: Ctx, build: () => void, dx: number) {
  build(); c.fillStyle = "#86a6d4"; c.fill();
  c.save(); build(); c.clip(); c.translate(dx, -2); build(); c.fillStyle = "#f8fbff"; c.fill(); c.restore();
  build(); c.strokeStyle = "#3f5f92"; c.lineWidth = 2; c.stroke();
}
const SPRITES: Record<string, TexFn> = {
  table(c) { kBox(c, 4, 6, 56, 12, K.wood); kBox(c, 8, 18, 6, 46, K.woodD); kBox(c, 50, 18, 6, 46, K.woodD); kGround(c); },
  chair(c) { kBox(c, 18, 2, 28, 34, K.woodD); kBox(c, 16, 34, 32, 8, K.wood); kBox(c, 17, 42, 5, 22, K.woodD); kBox(c, 42, 42, 5, 22, K.woodD); kGround(c); },
  bench(c) { kBox(c, 2, 20, 60, 12, K.wood); kBox(c, 6, 32, 6, 32, K.woodD); kBox(c, 52, 32, 6, 32, K.woodD); kGround(c); },
  bed(c) { kBox(c, 2, 4, 10, 60, K.woodD); kBox(c, 10, 30, 52, 22, K.red); kBox(c, 12, 22, 18, 10, K.cloth); kBox(c, 56, 40, 6, 24, K.woodD); kBox(c, 10, 52, 50, 6, K.woodD); kGround(c); },
  chest(c) { kBox(c, 6, 20, 52, 44, K.wood); kBox(c, 6, 20, 52, 14, K.woodL, 2); kBox(c, 14, 20, 5, 44, K.iron); kBox(c, 45, 20, 5, 44, K.iron); kBox(c, 28, 30, 8, 10, K.gold); kGround(c); },
  barrel(c) { kCyl(c, 12, 4, 40, 60, K.wood); c.fillStyle = "rgba(40,24,10,.4)"; for (let x = 20; x < 50; x += 8) c.fillRect(x, 4, 1, 60); kCyl(c, 11, 14, 42, 4, K.iron); kCyl(c, 11, 48, 42, 4, K.iron); kGround(c); },
  crate(c) { kBox(c, 6, 8, 52, 56, K.woodL); c.strokeStyle = K.woodD; c.lineWidth = 4; c.strokeRect(8, 10, 48, 52); c.beginPath(); c.moveTo(8, 10); c.lineTo(56, 62); c.moveTo(56, 10); c.lineTo(8, 62); c.stroke(); kGround(c); },
  bookshelf(c) { kBox(c, 2, 0, 60, 64, K.woodD); const ks = [K.red, "#3f6fa8", K.green, K.gold, "#7b4fa0"]; let i = 0; for (let y = 4; y < 60; y += 15) { c.fillStyle = "#2a1a0c"; c.fillRect(5, y, 54, 12); for (let x = 6; x < 56; x += 5) { c.fillStyle = ks[i++ % 5]; c.fillRect(x, y + 2 + (i % 3), 4, 10 - (i % 3)); } } kGround(c); },
  altar(c) { kBox(c, 4, 22, 56, 42, K.stone); kBox(c, 0, 16, 64, 8, K.stoneD); kBox(c, 22, 16, 20, 34, K.red); kCyl(c, 30, 4, 4, 12, K.cloth); fire(c, 32, 5, 2.4); kGround(c); },
  throne(c) { kBox(c, 14, 0, 36, 44, K.gold); kBox(c, 19, 5, 26, 30, K.red); kBox(c, 10, 36, 44, 10, K.red); kBox(c, 8, 28, 8, 36, K.gold); kBox(c, 48, 28, 8, 36, K.gold); kGround(c); },
  counter(c) { kBox(c, 0, 10, 64, 54, K.wood); kBox(c, 0, 4, 64, 8, K.woodL); c.fillStyle = K.woodD; for (let x = 15; x < 64; x += 16) c.fillRect(x, 12, 1, 52); kGround(c); },
  market_stall(c) { box(c, 4, 18, 4, 46, K.woodD); box(c, 56, 18, 4, 46, K.woodD); for (let x = 0; x < 64; x += 8) { c.fillStyle = (x / 8) % 2 ? K.cloth : K.red; c.fillRect(x, 0, 8, 18); } c.fillStyle = "rgba(0,0,0,.2)"; c.fillRect(0, 15, 64, 3); kBox(c, 4, 40, 56, 24, K.wood); kGround(c); },
  anvil(c) { kPg(c, K.iron, [6, 14, 58, 14, 58, 28, 44, 28, 44, 44, 52, 44, 52, 64, 12, 64, 12, 44, 20, 44, 20, 28, 6, 28]); c.fillStyle = K.ironL; c.fillRect(6, 14, 52, 3); kGround(c); },
  forge(c) { kBox(c, 2, 8, 60, 56, K.stoneD); kBox(c, 10, 0, 44, 10, K.stone); kGround(c); c.fillStyle = "#1c100a"; c.fillRect(16, 26, 32, 30); fire(c, 32, 56, 9); },
  tree(c) { kCyl(c, 27, 34, 10, 30, K.woodD); kOrb(c, 20, 26, 16, K.greenD); kOrb(c, 44, 26, 15, K.green); kOrb(c, 32, 14, 16, "#57ab63"); kGround(c); },
  rocks(c) { kPg(c, K.stoneD, [4, 64, 14, 26, 34, 18, 46, 64], 2); kPg(c, K.stone, [30, 64, 42, 34, 56, 40, 62, 64], 2); kGround(c); },
  torch(c) { box(c, 29, 26, 6, 38, K.woodD); fire(c, 32, 28, 8); },
  brazier(c) { kCyl(c, 29, 30, 6, 34, K.iron); kBox(c, 22, 60, 20, 4, K.iron); kPg(c, K.iron, [12, 18, 52, 18, 42, 32, 22, 32], 2); fire(c, 32, 19, 9); kGround(c); },
  campfire(c) { c.strokeStyle = K.woodD; c.lineWidth = 7; c.beginPath(); c.moveTo(8, 62); c.lineTo(56, 44); c.moveTo(56, 62); c.lineTo(8, 44); c.stroke(); fire(c, 32, 52, 12); },
  lantern(c) { kCyl(c, 30, 26, 4, 38, K.iron); kBox(c, 22, 60, 20, 4, K.iron); box(c, 22, 4, 20, 22, K.fireL); c.strokeStyle = K.iron; c.lineWidth = 2; c.strokeRect(22, 4, 20, 22); c.beginPath(); c.moveTo(32, 4); c.lineTo(32, 26); c.stroke(); kGround(c); },
  mast(c) { kCyl(c, 25, 0, 14, 64, K.wood); c.fillStyle = K.iron; c.fillRect(24, 14, 16, 3); c.fillRect(24, 46, 16, 3); kGround(c); },
  wheel(c) { kCyl(c, 29, 34, 6, 30, K.woodD); c.strokeStyle = K.wood; c.lineWidth = 5; c.beginPath(); c.arc(32, 24, 18, 0, 7); c.stroke(); c.lineWidth = 2.5; c.strokeStyle = K.woodD; for (let i = 0; i < 8; i++) { c.beginPath(); c.moveTo(32, 24); c.lineTo(32 + Math.cos(i * 0.785) * 23, 24 + Math.sin(i * 0.785) * 23); c.stroke(); } kOrb(c, 32, 24, 4, K.gold); kGround(c); },
  cannon(c) { kBox(c, 6, 22, 52, 16, K.iron, 2); kBox(c, 2, 20, 8, 20, "#25282e"); kBox(c, 16, 36, 34, 14, K.wood); kOrb(c, 20, 54, 10, K.woodD, 0); kOrb(c, 46, 54, 10, K.woodD, 0); kGround(c); },
  rigging(c) { c.strokeStyle = "#d2c193"; c.lineWidth = 1.5; for (let i = 0; i <= 64; i += 8) { c.beginPath(); c.moveTo(i, 0); c.lineTo(32 + (i - 32) * 1.6, 64); c.moveTo(0, i); c.lineTo(64, i); c.stroke(); } },
  stairs_up(c) { for (let i = 0; i < 6; i++) kBox(c, i * 10, 54 - i * 10, 64 - i * 10, 10, mixc("#d2cbbb", "#fffdf4", i / 5)); kGround(c); },
  ladder(c) { kBox(c, 16, 0, 6, 64, K.woodD); kBox(c, 42, 0, 6, 64, K.woodD); for (let y = 6; y < 64; y += 11) kBox(c, 20, y, 24, 4, K.wood); },
  portal(c) { for (let i = 0; i < 5; i++) { c.strokeStyle = ["#5a2fa8", "#8b55d6", "#b58cff", "#e0d0ff", "#f4eaff"][i]; c.lineWidth = 5 - i * 0.6; c.beginPath(); c.ellipse(32, 34, 22 - i * 4.5, 30 - i * 6, 0, 0, 7); c.stroke(); } },
  poison_gas(c) { c.globalAlpha = 0.5; orb(c, 20, 44, 16, "#7cc45a"); orb(c, 42, 38, 18, "#a0d977"); orb(c, 30, 22, 14, "#63ad47"); c.globalAlpha = 1; },
  note_pin(c) { c.fillStyle = "#f2c94c"; c.beginPath(); c.moveTo(22, 26); c.lineTo(42, 26); c.lineTo(32, 56); c.fill(); orb(c, 32, 22, 14, "#f2c94c"); orb(c, 32, 22, 5, "#17181c"); },
  monster_spawn(c) { c.fillStyle = "#c0392b"; c.beginPath(); c.moveTo(12, 6); c.lineTo(26, 18); c.lineTo(14, 28); c.moveTo(52, 6); c.lineTo(38, 18); c.lineTo(50, 28); c.fill(); orb(c, 32, 32, 19, "#c0392b"); orb(c, 25, 29, 4, "#f6f2e8"); orb(c, 39, 29, 4, "#f6f2e8"); },
  treasure(c) { c.fillStyle = "#f2c94c"; c.beginPath(); c.moveTo(20, 14); c.lineTo(44, 14); c.lineTo(56, 28); c.lineTo(32, 58); c.lineTo(8, 28); c.fill(); c.fillStyle = "rgba(255,255,255,.4)"; c.beginPath(); c.moveTo(20, 14); c.lineTo(32, 28); c.lineTo(8, 28); c.fill(); },
  round_table(c) { kBox(c, 2, 6, 60, 10, K.wood); kCyl(c, 26, 16, 12, 40, K.woodD); kBox(c, 14, 56, 36, 8, K.woodD); kGround(c); },
  stool(c) { kBox(c, 12, 6, 40, 14, K.wood); kBox(c, 16, 20, 6, 44, K.woodD); kBox(c, 42, 20, 6, 44, K.woodD); kGround(c); },
  desk(c) { kBox(c, 2, 8, 60, 10, K.wood); kBox(c, 4, 18, 18, 46, K.woodD); kBox(c, 54, 18, 6, 46, K.woodD); kBox(c, 30, 1, 14, 7, K.cloth); kGround(c); },
  wardrobe(c) { kBox(c, 4, 0, 56, 64, K.woodD); c.fillStyle = "#2a1a0c"; c.fillRect(31, 4, 2, 56); box(c, 24, 30, 4, 8, K.gold); box(c, 36, 30, 4, 8, K.gold); kGround(c); },
  cupboard(c) { kBox(c, 6, 0, 52, 64, K.wood); const ks = ["#6fa8e0", "#d06f6f", "#8fd08a", K.gold]; let i = 0; for (let y = 6; y < 60; y += 20) { c.fillStyle = "#2a1a0c"; c.fillRect(10, y, 44, 14); for (let x = 16; x < 50; x += 11) orb(c, x, y + 9, 4, ks[i++ % 4]); } kGround(c); },
  fireplace(c) { kBox(c, 0, 0, 64, 64, K.stone); kBox(c, 0, 0, 64, 10, K.stoneD); kGround(c); c.fillStyle = "#1c100a"; c.fillRect(14, 24, 36, 40); fire(c, 32, 62, 11); },
  cauldron(c) { kOrb(c, 32, 40, 22, "#3d424b", 3); kBox(c, 10, 20, 44, 6, "#25282e"); c.fillStyle = "#5fae5a"; c.fillRect(14, 22, 36, 3); box(c, 14, 58, 6, 6, K.iron); box(c, 44, 58, 6, 6, K.iron); kGround(c); },
  keg_rack(c) { kBox(c, 0, 48, 64, 16, K.woodD); for (const x of [17, 47]) { kOrb(c, x, 28, 16, K.wood); c.strokeStyle = K.woodD; c.lineWidth = 2; c.beginPath(); c.arc(x, 28, 10, 0, 7); c.stroke(); orb(c, x, 36, 3, K.ironL); } kGround(c); },
  weapon_rack(c) { kBox(c, 4, 10, 4, 54, K.woodD); kBox(c, 56, 10, 4, 54, K.woodD); for (const x of [16, 27, 38, 49]) { box(c, x, 0, 3, 46, K.ironL); box(c, x - 3, 44, 9, 3, K.gold); } kBox(c, 2, 12, 60, 5, K.woodD); kBox(c, 2, 50, 60, 6, K.woodD); kGround(c); },
  armor_stand(c) { box(c, 30, 36, 4, 28, K.woodD); kBox(c, 20, 60, 24, 4, K.woodD); kBox(c, 16, 16, 32, 26, K.ironL); kBox(c, 8, 16, 10, 12, K.ironL); kBox(c, 46, 16, 10, 12, K.ironL); kOrb(c, 32, 9, 8, K.iron); kGround(c); },
  workbench(c) { kBox(c, 0, 10, 64, 10, K.wood); kBox(c, 4, 20, 6, 44, K.woodD); kBox(c, 54, 20, 6, 44, K.woodD); kBox(c, 10, 40, 44, 4, K.woodD); kBox(c, 14, 4, 14, 6, K.ironL); box(c, 40, 2, 4, 8, K.woodD); kGround(c); },
  bunk_bed(c) { kBox(c, 2, 0, 6, 64, K.woodD); kBox(c, 56, 0, 6, 64, K.woodD); kBox(c, 8, 12, 48, 10, "#5a7fa8"); kBox(c, 8, 42, 48, 10, "#5a7fa8"); kBox(c, 8, 22, 48, 4, K.woodD); kBox(c, 8, 52, 48, 4, K.woodD); kBox(c, 10, 6, 14, 7, K.cloth); kBox(c, 10, 36, 14, 7, K.cloth); kGround(c); },
  sacks(c) { kOrb(c, 20, 46, 17, K.sand); kOrb(c, 44, 48, 16, K.sand); kOrb(c, 32, 26, 15, K.sand); box(c, 29, 8, 6, 6, K.woodD); },
  urn(c) { kBox(c, 24, 58, 16, 6, K.clay); kOrb(c, 32, 40, 18, K.clay, 3); kCyl(c, 24, 12, 16, 12, K.clay); kBox(c, 20, 8, 24, 5, "#7a4020"); kGround(c); },
  coffin(c) { kBox(c, 2, 30, 60, 34, K.woodD); kBox(c, 2, 26, 60, 6, K.wood, 2); c.fillStyle = K.woodL; c.fillRect(30, 36, 4, 20); c.fillRect(24, 42, 16, 4); kGround(c); },
  sarcophagus(c) { kBox(c, 2, 24, 60, 40, K.stone); kBox(c, 0, 16, 64, 10, K.stoneD, 2); kBox(c, 12, 8, 40, 8, K.sand); },
  lectern(c) { kCyl(c, 28, 26, 8, 38, K.woodD); kBox(c, 18, 60, 28, 4, K.woodD); kPg(c, K.wood, [12, 26, 52, 14, 52, 22, 12, 34], 2); pg(c, K.cloth, [18, 20, 46, 11, 46, 16, 18, 25]); kGround(c); },
  alchemy_table(c) { kBox(c, 0, 26, 64, 8, K.wood); kBox(c, 4, 34, 6, 30, K.woodD); kBox(c, 54, 34, 6, 30, K.woodD); for (const [x, r, k] of [[14, 8, "#6fd08a"], [34, 6, "#d06fb8"], [52, 9, "#6fa8e0"]] as [number, number, string][]) { box(c, x - 2, 26 - r * 2 - 8, 4, 10, "#cfe8f2"); kOrb(c, x, 26 - r, r, k); } kGround(c); },
  cage(c) { box(c, 4, 2, 56, 6, K.iron); box(c, 4, 58, 56, 6, K.iron); for (let x = 6; x < 58; x += 9) box(c, x, 8, 3, 50, K.ironL); },
  pedestal(c) { kBox(c, 14, 54, 36, 10, K.stoneD); kBox(c, 20, 14, 24, 40, K.stone, 2); kBox(c, 14, 6, 36, 10, K.stone); },
  lever(c) { kBox(c, 18, 48, 28, 16, K.iron); ln(c, K.woodD, 5, [32, 50, 46, 14]); kOrb(c, 46, 12, 7, K.red); kGround(c); },
  treasure_pile(c) { kPg(c, "#eebf45", [2, 64, 32, 14, 62, 64], 1); for (const [x, y] of [[26, 34], [38, 44], [20, 54], [46, 56], [32, 24]]) orb(c, x, y, 3, "#ffe391"); orb(c, 24, 46, 4, "#d9435a"); orb(c, 42, 36, 3, "#6fa8e0"); },
  banner(c) { kCyl(c, 30, 0, 4, 64, K.woodD); kPg(c, K.red, [34, 4, 60, 4, 60, 44, 47, 36, 34, 44], 2); kOrb(c, 47, 18, 5, K.gold, 0); kGround(c); },
  well(c) { kCyl(c, 8, 36, 48, 28, K.stone); kBox(c, 6, 32, 52, 6, K.stoneD); kCyl(c, 10, 4, 4, 30, K.woodD); kCyl(c, 50, 4, 4, 30, K.woodD); kBox(c, 6, 0, 52, 6, K.wood, 2); c.fillStyle = "#d2c193"; c.fillRect(31, 6, 2, 20); kBox(c, 27, 24, 10, 8, K.woodD); kGround(c); },
  fountain(c) { kCyl(c, 0, 44, 64, 20, K.stone); kBox(c, 0, 40, 64, 6, K.stoneD); c.fillStyle = "#8fc8ea"; c.fillRect(4, 41, 56, 3); kCyl(c, 27, 14, 10, 28, K.stone); kBox(c, 18, 10, 28, 6, K.stoneD); c.strokeStyle = "#bfe4f7"; c.lineWidth = 2; c.beginPath(); c.moveTo(30, 10); c.quadraticCurveTo(16, 6, 12, 40); c.moveTo(34, 10); c.quadraticCurveTo(48, 6, 52, 40); c.stroke(); },
  statue(c) { kBox(c, 14, 50, 36, 14, K.stoneD); kCyl(c, 24, 22, 16, 28, K.stone); kCyl(c, 16, 24, 8, 18, K.stone); kCyl(c, 40, 24, 8, 18, K.stone); kOrb(c, 32, 14, 8, K.stone); kGround(c); },
  pillar(c) { kCyl(c, 14, 0, 36, 64, K.stone); kBox(c, 8, 0, 48, 7, K.stoneD); kBox(c, 8, 57, 48, 7, K.stoneD); c.fillStyle = "rgba(0,0,0,.14)"; for (let x = 20; x < 46; x += 8) c.fillRect(x, 7, 2, 50); kGround(c); },
  obelisk(c) { kPg(c, K.stone, [18, 64, 24, 10, 32, 0, 42, 12, 48, 64], 2); kPg(c, K.stoneD, [32, 0, 42, 12, 48, 64, 34, 64]); c.fillStyle = "rgba(0,0,0,.3)"; c.fillRect(24, 24, 7, 2); c.fillRect(24, 34, 7, 2); c.fillRect(26, 44, 2, 8); kGround(c); },
  gravestone(c) { kb(c, 2, 14, 6, 36, 58, K.stone, () => { c.beginPath(); c.moveTo(14, 64); c.lineTo(14, 24); c.arc(32, 24, 18, Math.PI, 0); c.lineTo(50, 64); c.closePath(); }); c.fillStyle = K.stoneD; c.fillRect(30, 18, 4, 24); c.fillRect(22, 26, 20, 4); c.fillRect(46, 24, 4, 40); },
  fence(c) { for (const x of [4, 29, 54]) kBox(c, x, 6, 6, 58, K.woodD); kBox(c, 0, 18, 64, 6, K.wood); kBox(c, 0, 40, 64, 6, K.wood); kGround(c); },
  hedge(c) { kBox(c, 0, 14, 64, 50, K.greenD); for (let i = 0; i < 5; i++) kOrb(c, 6 + i * 13, 14, 9, i % 2 ? K.green : "#57ab63"); c.fillStyle = "rgba(255,255,255,.1)"; for (let i = 0; i < 20; i++) c.fillRect((i * 37) % 60, 20 + (i * 23) % 40, 3, 3); kGround(c); },
  palisade(c) { for (let x = 0; x < 64; x += 13) { kCyl(c, x, 8, 12, 56, "#5a3a1a"); kPg(c, "#5a3a1a", [x, 8, x + 6, 0, x + 12, 8], 3); } c.fillStyle = K.iron; c.fillRect(0, 28, 64, 3); kGround(c); },
  signpost(c) { kCyl(c, 29, 10, 6, 54, K.woodD); kPg(c, K.wood, [12, 6, 50, 6, 60, 14, 50, 22, 12, 22]); kGround(c); },
  tent(c) { kPg(c, "#d6cfbd", [0, 64, 32, 2, 64, 64]); kPg(c, "#b4ae9d", [32, 2, 64, 64, 40, 64]); pg(c, "#3a2c1c", [24, 64, 32, 30, 40, 64]); kGround(c); },
  cart(c) { kBox(c, 4, 18, 56, 22, K.wood); c.fillStyle = K.woodD; for (let x = 4; x < 60; x += 11) c.fillRect(x, 18, 2, 22); kOrb(c, 16, 50, 13, K.woodD, 0); kOrb(c, 48, 50, 13, K.woodD, 0); kOrb(c, 16, 50, 4, K.ironL); kOrb(c, 48, 50, 4, K.ironL); kGround(c); },
  hay_bale(c) { kBox(c, 2, 14, 60, 50, K.hay, 2); c.fillStyle = "#8a6c24"; c.fillRect(18, 14, 3, 50); c.fillRect(43, 14, 3, 50); },
  trough(c) { kBox(c, 2, 30, 60, 24, K.woodD); c.fillStyle = "#5d9ad0"; c.fillRect(6, 30, 52, 5); kBox(c, 6, 54, 6, 10, K.woodD); kBox(c, 52, 54, 6, 10, K.woodD); kGround(c); },
  scarecrow(c) { kCyl(c, 30, 14, 4, 50, K.woodD); kBox(c, 6, 24, 52, 4, K.woodD, 2); kCyl(c, 20, 22, 24, 22, K.red); kOrb(c, 32, 13, 8, K.hay); kPg(c, "#8a6c24", [20, 8, 44, 8, 32, 0]); kGround(c); },
  hitching_post(c) { kCyl(c, 8, 20, 6, 44, K.woodD); kCyl(c, 50, 20, 6, 44, K.woodD); kBox(c, 4, 22, 56, 6, K.wood, 2); kGround(c); },
  archery_target(c) { ln(c, K.woodD, 4, [14, 64, 26, 30]); ln(c, K.woodD, 4, [50, 64, 38, 30]); kOrb(c, 32, 26, 24, "#faf4e2", 0); orb(c, 32, 26, 17, K.red); orb(c, 32, 26, 10, K.cloth); orb(c, 32, 26, 4, K.gold); kGround(c); },
  training_dummy(c) { kCyl(c, 29, 30, 6, 34, K.woodD); kBox(c, 22, 60, 20, 4, K.woodD); kBox(c, 6, 24, 52, 6, K.wood, 2); kCyl(c, 20, 18, 24, 26, K.hay); kOrb(c, 32, 10, 9, K.hay); orb(c, 32, 30, 4, K.red); kGround(c); },
  ballista(c) { kBox(c, 8, 40, 48, 8, K.wood, 2); kOrb(c, 16, 54, 10, K.woodD, 0); kOrb(c, 48, 54, 10, K.woodD, 0); c.strokeStyle = K.woodD; c.lineWidth = 5; c.beginPath(); c.moveTo(6, 10); c.quadraticCurveTo(32, 34, 58, 10); c.stroke(); kCyl(c, 30, 8, 4, 34, K.ironL); kGround(c); },
  mine_cart(c) { for (const [x, r, k] of [[22, 7, K.stoneD], [36, 9, K.stone], [46, 6, K.stoneD]] as [number, number, string][]) orb(c, x, 16, r, k); orb(c, 34, 10, 2, K.gold); kPg(c, K.iron, [4, 18, 60, 18, 52, 50, 12, 50]); c.fillStyle = K.ironL; c.fillRect(4, 18, 56, 4); orb(c, 18, 56, 8, "#25282e"); orb(c, 46, 56, 8, "#25282e"); kGround(c); },
  ore_pile(c) { kPg(c, K.dark, [2, 64, 18, 30, 34, 22, 50, 36, 62, 64]); kPg(c, "#5a5d66", [18, 30, 34, 22, 30, 44]); orb(c, 24, 50, 3, K.gold); orb(c, 40, 42, 3, K.gold); orb(c, 48, 56, 2.5, K.gold); kGround(c); },
  totem(c) { kCyl(c, 22, 0, 20, 64, K.woodD); kBox(c, 6, 14, 52, 8, K.wood); for (const y of [8, 44]) { orb(c, 27, y, 3, K.cloth); orb(c, 37, y, 3, K.cloth); } c.fillStyle = K.red; c.fillRect(26, 30, 12, 4); kGround(c); },
  shrine(c) { kBox(c, 20, 36, 24, 28, K.stone); kBox(c, 14, 12, 36, 24, K.stoneD); kPg(c, K.stone, [10, 14, 32, 0, 54, 14]); c.fillStyle = "#1c100a"; c.fillRect(24, 18, 16, 16); fire(c, 32, 33, 4); },
  basin(c) { kCyl(c, 26, 34, 12, 24, K.stone); kBox(c, 18, 58, 28, 6, K.stoneD); kPg(c, KIT.ramp(K.stone)[1], [6, 16, 58, 16, 48, 34, 16, 34], 2); c.fillStyle = "#8fc8ea"; c.fillRect(8, 16, 48, 4); },
  pine_tree(c) { kCyl(c, 28, 48, 8, 16, K.woodD); kPg(c, "#1f5c2c", [6, 52, 32, 20, 58, 52], 0); kPg(c, "#2a7038", [12, 36, 32, 8, 52, 36], 0); kPg(c, "#36864a", [18, 20, 32, 0, 46, 20], 0); kGround(c); },
  dead_tree(c) { kCyl(c, 28, 30, 8, 34, K.woodD); ln(c, K.woodD, 5, [32, 36, 12, 12]); ln(c, K.woodD, 5, [32, 30, 52, 8]); ln(c, K.woodD, 3, [20, 22, 8, 24]); ln(c, K.woodD, 3, [44, 18, 58, 22]); ln(c, K.woodD, 3, [32, 30, 30, 4]); kGround(c); },
  palm_tree(c) { c.strokeStyle = K.woodD; c.lineWidth = 7; c.beginPath(); c.moveTo(28, 64); c.quadraticCurveTo(26, 40, 34, 22); c.stroke(); const A = [], B = []; for (let i = 0; i <= 24; i++) { const u = i / 24, v = 1 - u, x = v * v * 28 + 2 * u * v * 26 + u * u * 34, y = v * v * 64 + 2 * u * v * 40 + u * u * 22, dx = 2 * v * -2 + 2 * u * 8, dy = 2 * v * -24 + 2 * u * -18, n = 3.5 / Math.hypot(dx, dy); A.push([x - dy * n, y + dx * n]); B.push([x + dy * n, y - dx * n]); } c.save(); c.globalCompositeOperation = "source-atop"; kPg(c, K.woodD, A.concat(B.reverse()).flat(), 3); c.restore(); c.strokeStyle = K.green; c.lineWidth = 6; c.lineCap = "round"; for (const [ax, ay, bx, by] of [[16, 6, 4, 26], [52, 8, 62, 30], [18, 20, 10, 44], [50, 22, 58, 46], [34, 8, 34, 2]]) { c.beginPath(); c.moveTo(34, 22); c.quadraticCurveTo(ax, ay, bx, by); c.stroke(); } c.lineCap = "butt"; kGround(c); },
  bush(c) { kOrb(c, 18, 48, 16, "#2b7038"); kOrb(c, 44, 46, 18, "#3a8647"); kOrb(c, 32, 34, 16, "#4fa05b"); kGround(c); },
  stump(c) { kCyl(c, 14, 24, 36, 40, K.woodD); kBox(c, 12, 20, 40, 8, K.woodL); kGround(c); },
  log(c) { kBox(c, 2, 30, 60, 34, K.woodD, 2); kOrb(c, 12, 47, 15, K.woodL, 0); orb(c, 12, 47, 7, K.wood); kGround(c); },
  boulder(c) { kPg(c, K.stoneD, [0, 64, 6, 24, 26, 4, 50, 10, 64, 40, 64, 64]); kPg(c, K.stone, [6, 24, 26, 4, 50, 10, 36, 34, 14, 38]); kGround(c); },
  stalagmite(c) { kPg(c, K.stoneD, [10, 64, 30, 4, 50, 64], 2); kPg(c, K.stone, [10, 64, 30, 4, 28, 64], 2); kPg(c, K.stoneD, [40, 64, 52, 34, 62, 64], 2); },
  crystal(c) { pg(c, "#7fd6ff", [22, 64, 16, 26, 28, 4, 40, 26, 36, 64]); pg(c, "#c5f0ff", [16, 26, 28, 4, 28, 64, 22, 64]); pg(c, "#5fb4e0", [38, 64, 42, 36, 52, 24, 58, 40, 54, 64]); pg(c, "#9fe0ff", [4, 64, 6, 44, 14, 36, 18, 64]); },
  mushrooms(c) { box(c, 20, 30, 8, 34, K.cloth); c.fillStyle = K.red; c.beginPath(); c.arc(24, 30, 20, Math.PI, 0); c.fill(); orb(c, 16, 22, 3, K.cloth); orb(c, 28, 16, 3, K.cloth); orb(c, 35, 25, 2, K.cloth); box(c, 46, 44, 6, 20, K.cloth); c.fillStyle = "#8b55d6"; c.beginPath(); c.arc(49, 44, 12, Math.PI, 0); c.fill(); },
  reeds(c) { let i = 0; for (const x of [10, 20, 30, 40, 52]) { const tx = x + (i % 2 ? 4 : -4), ty = 14 + (i++ % 3) * 6; ln(c, K.green, 2.5, [x, 64, tx, ty]); kCyl(c, tx - 2, ty - 8, 5, 12, "#7a4f1c"); } kGround(c); },
  cactus(c) { kCyl(c, 24, 6, 16, 58, K.green); kCyl(c, 6, 24, 10, 22, K.green); kBox(c, 6, 40, 22, 8, K.green, 2); kCyl(c, 48, 14, 10, 22, K.green); kBox(c, 38, 30, 20, 8, K.green, 2); kOrb(c, 32, 6, 4, "#f5a6c8"); kGround(c); },
  ice_block(c) { kPg(c, "#c0e6f6", [6, 64, 4, 20, 22, 6, 52, 10, 60, 30, 58, 64], 2); pg(c, "#eaf7ff", [4, 20, 22, 6, 52, 10, 30, 26]); ln(c, "#ffffff", 1.5, [30, 26, 32, 64]); },
  nest(c) { c.fillStyle = "#7a4f1c"; c.beginPath(); c.ellipse(32, 54, 28, 10, 0, 0, 7); c.fill(); c.fillStyle = "#b07a34"; c.beginPath(); c.ellipse(32, 50, 22, 6, 0, 0, 7); c.fill(); kOrb(c, 24, 46, 6, K.cloth); kOrb(c, 34, 44, 6, K.cloth); kOrb(c, 42, 47, 5, K.cloth); },
  fire(c) { fire(c, 16, 64, 8); fire(c, 48, 64, 9); fire(c, 32, 64, 16); },
  geyser(c) { kb(c, 0, 6, 55, 52, 10, K.stone, () => { c.beginPath(); c.ellipse(32, 60, 26, 5, 0, 0, 7); }); kGround(c); c.globalAlpha = 0.75; c.fillStyle = "#eaf6ff"; c.fillRect(26, 12, 12, 48); orb(c, 22, 12, 10, "#ffffff"); orb(c, 42, 10, 11, "#ffffff"); orb(c, 32, 6, 8, "#ffffff"); c.globalAlpha = 1; },
  candles(c) { kBox(c, 14, 54, 36, 10, K.iron); for (const [x, hh] of [[18, 24], [30, 34], [42, 20]]) { kCyl(c, x, 54 - hh, 6, hh, K.cloth); fire(c, x + 3, 54 - hh, 3); } },
  street_lamp(c) { kCyl(c, 29, 14, 6, 50, K.iron); kBox(c, 22, 60, 20, 4, K.iron); box(c, 20, 0, 24, 16, K.fireL); c.strokeStyle = K.iron; c.lineWidth = 2; c.strokeRect(21, 1, 22, 14); kGround(c); },
  bonfire(c) { ln(c, K.woodD, 8, [4, 64, 44, 40]); ln(c, K.woodD, 8, [60, 64, 20, 40]); ln(c, K.woodD, 8, [32, 64, 32, 38]); fire(c, 18, 60, 9); fire(c, 46, 60, 9); fire(c, 32, 58, 18); },
  rowboat(c) { kPg(c, K.wood, [0, 26, 64, 26, 54, 60, 10, 60], 2); c.fillStyle = K.woodL; c.fillRect(0, 26, 64, 5); c.fillStyle = K.woodD; c.fillRect(8, 42, 48, 2); kGround(c); },
  anchor(c) { c.strokeStyle = K.iron; c.lineWidth = 4; c.beginPath(); c.arc(32, 8, 6, 0, 7); c.stroke(); c.lineWidth = 6; c.beginPath(); c.moveTo(32, 14); c.lineTo(32, 58); c.moveTo(20, 24); c.lineTo(44, 24); c.stroke(); c.beginPath(); c.arc(32, 38, 22, 0.35, Math.PI - 0.35); c.stroke(); },
  capstan(c) { kCyl(c, 22, 20, 20, 44, K.wood); kBox(c, 16, 56, 32, 8, K.woodD); kBox(c, 0, 24, 64, 6, K.woodD, 2); kBox(c, 18, 14, 28, 8, K.woodD); kGround(c); },
  spiral_stairs(c) { for (let i = 0; i < 7; i++) box(c, i % 2 ? 4 : 34, 56 - i * 9, 26, 6, mixc("#9ea3aa", "#e6e2d6", i / 6)); kCyl(c, 28, 0, 8, 64, K.stoneD); kGround(c); },
  rope(c) { c.strokeStyle = "#d4b85a"; c.lineWidth = 5; c.beginPath(); c.moveTo(32, 0); c.quadraticCurveTo(36, 28, 32, 54); c.stroke(); kOrb(c, 33, 20, 5, "#a08530"); kOrb(c, 33, 40, 5, "#a08530"); c.lineWidth = 4; c.beginPath(); c.ellipse(32, 58, 14, 4, 0, 0, 7); c.stroke(); },
  npc(c) { orb(c, 32, 32, 24, "#3f86c6"); orb(c, 32, 24, 8, K.cloth); pg(c, K.cloth, [18, 48, 22, 34, 42, 34, 46, 48]); },
  boss(c) { orb(c, 32, 32, 26, "#5a1620"); pg(c, "#f2c94c", [16, 44, 14, 20, 24, 32, 32, 14, 40, 32, 50, 20, 48, 44]); },
  objective(c) { orb(c, 32, 32, 26, "#2b2d38"); const p = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 8 : 20; p.push(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } pg(c, "#f2c94c", p); },
  unknown(c) { box(c, 14, 14, 36, 36, "#c44fb5"); },
  // Rows go directly above a lane's own end marker.
  // ---- #96 new settings: append above the end marker
  dragon_eggs(c) {
    kPg(c, K.woodD, [3,46, 22,39, 40,40, 61,47, 52,62, 12,62]);
    for (const [x, y, r] of [[24, 34, 20], [40, 39, 16]]) {
      c.save(); c.translate(x, y); c.scale(0.34, 1); kOrb(c, 0, 0, r, "#83bab0");
      pg(c, "#466960", [-6,-8, 1,-6, -3,-1]); pg(c, "#466960", [3,3, 8,4, 6,9]); c.restore();
    }
    kGround(c);
  },
  great_skull(c) {
    kPg(c, "#c3ad8c", [22,36, 9,25, 4,3, 4,33, 17,48]);
    kPg(c, "#c3ad8c", [42,36, 55,25, 60,3, 60,33, 47,48]);
    kPg(c, K.cloth, [17,29, 27,19, 39,19, 48,30, 46,45, 39,48, 37,62, 26,62, 24,48, 17,43]);
    pg(c, K.woodD, [19,32, 29,37, 23,45]); pg(c, K.woodD, [45,32, 35,37, 41,45]);
    pg(c, K.woodD, [32,49, 35,57, 29,57]); kGround(c);
  },
  portrait(c) {
    kBox(c, 8, 5, 48, 56, K.gold); kBox(c, 13, 10, 38, 45, "#323042");
    kPg(c, "#68536b", [16,51, 20,40, 30,34, 41,38, 49,51]);
    kOrb(c, 32, 25, 9, "#c6a48b"); pg(c, "#443642", [22,26, 22,18, 29,13, 39,17, 42,27, 36,20, 28,20]);
    c.fillStyle = "#57404b"; c.fillRect(26,24,3,2); c.fillRect(34,24,3,2); c.fillRect(30,30,4,1);
  },
  dust_sheet(c) {
    kPg(c, K.cloth, [2,59, 7,29, 15,22, 21,8, 36,7, 42,27, 54,28, 62,57, 48,54, 34,62, 17,54]);
    c.save(); c.translate(T/2,0); c.scale(0.43,1);
    pg(c, "#c1baa9", [-6,17, 5,27, 0,51, -4,40]); c.restore();
    pg(c, "#b7af9f", [7,56, 14,29, 19,23, 15,50]); pg(c, "#b7af9f", [38,18, 43,32, 47,52, 41,44]);
    kGround(c);
  },
  grand_stair(c) {
    for (let i = 0; i < 5; i++) kBox(c, 16-i*3, 16+i*8, 32+i*6, 10, i%2 ? K.wood : K.woodL);
    kPg(c, K.woodD, [2,43, 15,3, 18,4, 7,48, 7,61, 3,61]);
    kPg(c, K.woodD, [62,43, 49,3, 46,4, 57,48, 57,61, 61,61]);
    for (const x of [5,59]) {
      c.save(); c.translate(x,43); c.scale(0.52,1); kOrb(c, 0, 0, 4, K.gold); c.restore();
    }
    kGround(c);
  },
  tall_clock(c) {
    kBox(c, 19, 13, 26, 47, K.woodD); kBox(c, 16, 5, 32, 25, K.wood); kOrb(c, 32, 17, 10, K.cloth);
    pg(c, K.iron, [31,9, 33,10, 33,16, 39,18, 38,20, 30,18]); kBox(c, 31, 31, 2, 15, K.gold);
    kOrb(c, 32, 48, 5, K.gold); kBox(c, 16, 58, 32, 5, K.wood); kGround(c);
  },
  harpsichord(c) {
    for (const x of [6,46,55]) {
      c.save(); c.translate(x,0); c.scale(0.43,1); kCyl(c, -3, 37, 6, 24, K.woodD); c.restore();
    }
    kPg(c, K.woodD, [2,24, 18,8, 31,17, 39,23, 60,26, 58,42, 3,42]);
    kBox(c, 5, 31, 50, 7, K.cloth);
    for (let i = 0; i < 9; i++) kBox(c, 7+i*5, 31, 1.5, 4, K.iron); kGround(c);
  },
  candelabra(c) {
    kBox(c, 20, 57, 24, 5, K.gold); kCyl(c, 29, 22, 6, 36, K.gold);
    kPg(c, K.gold, [7,26, 13,26, 15,33, 31,39, 48,33, 51,26, 57,26, 53,38, 32,46, 11,38]);
    for (const [x,y] of [[10,26],[32,19],[54,26]]) {
      kBox(c, x-3, y-8, 6, 10, K.cloth); pg(c, K.fireL, [x-3,y-8, x-4,y-13, x+1,y-20, x+4,y-13, x+2,y-8]);
    } kGround(c);
  },
  beached_hull(c) {
    kPg(c, K.woodD, [1,27, 16,38, 47,37, 63,23, 58,48, 44,58, 17,56, 6,46]);
    pg(c, K.woodL, [4,31, 18,41, 45,41, 60,29, 57,35, 45,45, 16,44]);
    c.save(); c.translate(T/2,0); c.scale(0.5,1);
    kPg(c, K.wood, [-11,38, -7,17, -3,4, 1,9, 6,3, 2,22, -3,38]); c.restore(); kGround(c);
  },
  contraband(c) {
    kBox(c, 5, 28, 32, 31, K.wood); kBox(c, 31, 12, 27, 46, K.woodD);
    kPg(c, "#497d79", [4,28, 29,24, 34,14, 57,12, 48,32, 43,48, 23,40, 10,45]); kGround(c);
  },
  figurehead(c) {
    kBox(c, 16, 54, 32, 8, K.woodD);
    kPg(c, K.wood, [16,54, 23,36, 13,29, 10,18, 24,26, 34,27, 49,34, 43,41, 34,39, 38,54]);
    kOrb(c, 31, 16, 10, K.woodL); kPg(c, K.gold, [20,14, 22,6, 30,4, 37,7, 45,14, 32,11]); kGround(c);
  },
  wind_bent_tree(c) {
    kPg(c, K.woodD, [8,62, 16,47, 23,29, 36,16, 42,18, 32,35, 24,52, 23,60]);
    kPg(c, K.greenD, [8,32, 18,16, 32,7, 46,5, 63,9, 50,15, 62,19, 46,23, 54,27, 31,30, 20,38]);
    pg(c, "#688d61", [18,23, 34,10, 53,9, 41,16]); kGround(c);
  },
  floating_rock(c) {
    kPg(c, K.stoneD, [3,24, 17,10, 41,6, 60,20, 54,38, 34,57, 16,45]);
    pg(c, "#bdc7d0", [5,24, 19,12, 40,8, 53,17, 28,29]); pg(c, "#8999a5", [28,30, 54,19, 46,36, 34,52]);
  },
  mooring_post(c) {
    kCyl(c, 21, 10, 22, 51, K.woodD);
    for (const y of [24,30,36]) kBox(c, 16, y, 32, 5, "#c5ad81"); kGround(c);
  },
  giant_table(c) {
    c.save(); c.translate(T / 2, 0); c.scale(0.375, 1);
    for (const x of [-64, 43]) kCyl(c, x, 26, 19, 38, K.woodD);
    kBox(c, -71, 21, 142, 13, K.wood); kBox(c, -75, 13, 150, 11, K.woodL);
    kBox(c, -56, 44, 112, 5, K.woodD); c.restore();
    kGround(c);
  },
  giant_chair(c) {
    for (const x of [12,45]) kBox(c, x, 41, 7, 23, K.woodD);
    kPg(c, K.woodD, [12,40, 9,7, 31,2, 54,7, 51,40]);
    for (const x of [17,29,41]) kBox(c, x, 11, 6, 25, K.woodL);
    kBox(c, 9, 36, 46, 10, K.wood);
    kGround(c);
  },
  giant_bed(c) {
    c.save(); c.translate(T / 2, 0); c.scale(0.268, 1);
    for (const x of [-96, 84]) kBox(c, x, 29, 13, 35, K.woodD);
    kBox(c, -103, 25, 206, 23, K.wood); kBox(c, -95, 13, 39, 15, K.cloth, 2);
    kPg(c, "#a88a69", [-52,16, 91,14, 100,38, 78,48, 54,39, 22,52, 3,42, -26,48, -48,38], 2); c.restore();
    kGround(c);
  },
  giant_tankard(c) {
    kPg(c, K.iron, [43,18, 58,19, 62,27, 60,42, 52,48, 42,47, 43,40, 52,39, 55,27, 43,26]);
    kCyl(c, 6, 11, 40, 51, K.wood); for (const y of [14,49]) kBox(c, 7, y, 38, 6, K.iron);
    kBox(c, 6, 9, 40, 7, K.cloth, 2);
    kGround(c);
  },
  giant_hearth(c) {
    c.save(); c.translate(T / 2, 0); c.scale(1.5 / 2.8, 1);
    kBox(c, -55, 8, 110, 56, K.stoneD);
    kBox(c, -43, 20, 86, 44, "#332c29"); kBox(c, -58, 1, 116, 13, K.stone);
    for (const x of [-53,40]) kBox(c, x, 14, 13, 50, K.stone);
    kBox(c, -40, 56, 80, 8, K.iron);
    for (const [x,r] of [[-23,10],[-7,15],[12,12],[29,8]]) fire(c, x, 56, r);
    c.restore(); kGround(c);
  },
  moonbloom(c) {
    c.save(); c.translate(T / 2, 0); c.scale(0.34, 1);
    for (const [x,y] of [[-27,31],[0,17],[26,30]]) {
      kCyl(c, x-2, y, 5, 64-y, K.green);
      for (const [dx,dy] of [[-7,0],[5,-5],[4,6]]) kOrb(c, x+dx, y+dy, 8, "#e3d7ff");
      orb(c, x, y+1, 4, "#ffde95");
    } c.restore();
    kGround(c);
  },
  wisp_light(c) {
    // A floating billboard is only 0.4 cell high. Keep its bright core round at the drawn width.
    c.save(); c.translate(T / 2, 0); c.scale(0.4 / 0.92, 1); c.translate(-T / 2, 0);
    pg(c, "#74bef0", [19,44, 29,29, 41,19, 49,5, 46,30, 52,45, 44,53, 25,55]);
    orb(c, 33, 43, 12, "#c1edff"); orb(c, 32, 43, 6, "#f8ffff");
    c.restore();
  },
  living_arch(c) {
    kCyl(c, 3, 24, 11, 40, K.woodD); kCyl(c, 50, 24, 11, 40, K.woodD);
    kPg(c, K.wood, [3,35, 8,17, 23,6, 42,5, 56,16, 61,36, 51,29, 45,18, 31,14, 19,20, 12,33]);
    for (const [x,y] of [[12,20],[24,10],[40,9],[51,18]]) kOrb(c, x, y, 7, K.green);
    kGround(c);
  },
  briar_throne(c) {
    kPg(c, K.woodD, [10,64, 17,43, 5,13, 21,23, 31,3, 41,22, 59,11, 48,45, 54,64, 44,64, 37,49, 24,49, 18,64]);
    kBox(c, 14, 38, 37, 10, K.wood);
    for (const [x,y] of [[14,24],[31,16],[48,26]]) kOrb(c, x, y, 5, K.red);
    kGround(c);
  },
  plank_cot(c) {
    c.save(); c.translate(T / 2, 0); c.scale(0.375, 1);
    for (const x of [-62,52]) kBox(c, x, 33, 9, 31, K.woodD);
    kBox(c, -68, 26, 136, 15, K.wood); kBox(c, -60, 14, 33, 14, "#bba98b", 2);
    kBox(c, -25, 23, 89, 5, K.woodL); c.restore();
    kGround(c);
  },
  bucket(c) {
    c.save(); c.translate(T / 2, 0); c.scale(0.34, 1);
    ln(c, K.iron, 4, [-21,32, -16,12, 0,4, 15,11, 21,33]);
    kCyl(c, -24, 25, 48, 37, K.wood); kBox(c, -23, 30, 46, 5, K.iron);
    kBox(c, -22, 54, 44, 4, K.iron); c.restore();
    kGround(c);
  },
  key_rack(c) {
    kBox(c, 28, 21, 8, 43, K.woodD); kBox(c, 7, 8, 50, 20, K.wood);
    ln(c, K.gold, 4, [24,18, 18,23, 18,33, 25,39, 36,37, 41,28, 37,20, 24,18]);
    ln(c, K.gold, 5, [30,37, 42,52, 47,47]);
    kGround(c);
  },
  stocks(c) {
    c.save(); c.translate(T / 2, 0); c.scale(0.55, 1);
    for (const x of [-44,35]) kBox(c, x, 7, 9, 57, K.woodD);
    kBox(c, -48, 13, 96, 30, K.wood);
    for (const [x,r] of [[-29,5],[0,10],[29,5]]) orb(c, x, 28, r, "#312722");
    c.restore();
    kGround(c);
  },
  great_lamp(c) {
    c.save(); c.translate(T / 2, 0); c.scale(0.6, 1);
    kCyl(c,-50,53,100,11,K.iron); kCyl(c,-38,39,76,15,K.gold); kCyl(c,-31,6,62,35,"#ffe6a0");
    for (const y of [8,15,23,31,38]) kBox(c,-34,y,68,2,K.gold);
    for (const x of [-39,34]) kBox(c,x,5,5,40,K.iron);
    kCyl(c,-42,0,84,6,K.gold); c.restore(); kGround(c);
  },
  signal_bell(c) {
    for (const x of [7,52]) kBox(c,x,6,5,58,K.woodD);
    kBox(c,4,3,56,7,K.wood); kOrb(c,32,48,4,K.iron);
    kPg(c,K.gold,[26,11,38,11,43,19,45,34,52,44,12,44,19,35,21,20],2); kGround(c);
  },
  lobster_pots(c) {
    c.save(); c.translate(T / 2,0); c.scale(0.49,1);
    for (const [x,y] of [[-59,26],[-8,10]]) {
      kBox(c,x,y,63,36,K.wood,2); kOrb(c,x+31,y+17,11,K.woodD,4);
      for (const dx of [8,51]) kBox(c,x+dx,y,4,36,K.woodL);
    }
    c.restore(); kGround(c);
  },
  telescope(c) {
    for (const x of [12,32,52]) kPg(c,K.wood,[29,26,35,26,x+3,64,x-2,64]);
    kPg(c,K.gold,[6,32,47,7,54,18,12,41],2); kPg(c,K.iron,[39,9,52,1,61,16,48,24]); kGround(c);
  },
  coral(c) {
    const stem = "#ea806a", tip = "#ffaf88";
    kPg(c,stem,[26,64,31,43,23,32,21,20,28,28,35,32,39,16,45,6,43,23,38,39,41,50,36,64],2);
    for (const [x,y,u,v] of [[27,35,16,27],[16,28,12,14],[17,25,21,16],[34,45,45,35],[45,36,52,19],[48,29,58,25],[39,23,34,12],[43,13,49,4]]) {
      kPg(c,stem,[x-3,y+2,x+3,y+2,u+2,v,u-2,v],2); kOrb(c,u,v,3,tip);
    }
    kGround(c);
  },
  kelp(c) {
    for (const [x,y,dx,col] of [[9,12,10,"#447d4d"],[29,0,13,"#609958"],[51,7,-11,"#367357"]] as [number, number, number, string][])
      kPg(c,col,[30,64,x,44,x+dx,25,x,y,x+dx+8,22,x+8,44,38,63],2);
    kGround(c);
  },
  giant_clam(c) {
    c.save(); c.translate(T/2,0); c.scale(0.57,1);
    kPg(c,"#b48d9e",[-50,28,-42,9,-21,4,0,8,19,2,40,8,50,26,25,46,-24,46],2);
    for (const x of [-35,-15,14,36]) kPg(c,"#e3beb2",[0,44,x-3,11,x+2,12]);
    kOrb(c,0,37,12,"#fff3dc"); kPg(c,"#996c87",[-50,38,-19,49,16,48,49,36,34,58,6,64,-27,59],2);
    c.restore(); kGround(c);
  },
  fallen_column(c) {
    c.save(); c.translate(T / 2, 0); c.scale(0.3375, 1);
    // The flutes follow the shaft to a splintered break. Their scallops continue around the cut face.
    kPg(c,K.stone,[-76,12, 67,0, 62,10, 82,8, 73,20, 90,24, 77,34, 86,44, 68,48, 74,54, -73,63],2);
    for (const [y,end] of [[20,65],[33,77],[47,76],[57,65]]) {
      kPg(c,K.stoneD,[-70,y, end,y-10, end-5,y-7, -70,y+4]);
      kPg(c,"#c4c7c9",[-70,y-1, end-2,y-11, end,y-10, -70,y+1]);
    }
    const face = [];
    for (let i = 0; i < 48; i++) {
      const angle = i * Math.PI / 24, rad = i % 4 === 2 ? 0.86 : 1;
      face.push(-68 + 23 * rad * Math.cos(angle), 37 + 26 * rad * Math.sin(angle));
    }
    kPg(c,"#c3c5c6",face,2);
    kPg(c,K.stoneD,[-80,27,-70,32,-68,38,-58,45,-70,40,-73,34]);
    c.restore(); kGround(c);
  },
  // ---- end #96
  // ---- #46 objects for existing settings: append above the end marker
  sluice_wheel(c) {
    const R = KIT.ramp("#dc503d"), arc = (a: number, b: number, w: number, k: string, r?: number) => { c.beginPath(); c.arc(32, 24, r || 20, a, b); c.strokeStyle = k; c.lineWidth = w; c.stroke(); };
    kBox(c, 17, 54, 30, 10, K.iron); kBox(c, 24, 47, 16, 8, K.ironL); orb(c, 21, 59, 1.6, K.ironL); orb(c, 43, 59, 1.6, K.ironL);
    kCyl(c, 29, 30, 6, 22, K.ironL);
    for (let i = 0; i < 3; i++) { const a = 0.35 + i * Math.PI / 3, dx = Math.cos(a) * 20, dy = Math.sin(a) * 20, nx = -Math.sin(a) * 1.9, ny = Math.cos(a) * 1.9; kPg(c, "#dc503d", [32 - dx + nx, 24 - dy + ny, 32 + dx + nx, 24 + dy + ny, 32 + dx - nx, 24 + dy - ny, 32 - dx - nx, 24 - dy - ny]); }
    arc(0, 7, 9.6, R[3]); arc(0.75 * Math.PI, 1.75 * Math.PI, 6.6, R[1]); arc(-0.25 * Math.PI, 0.75 * Math.PI, 6.6, R[2]); arc(1.05 * Math.PI, 1.5 * Math.PI, 1.8, R[0], 21.6);
    kOrb(c, 32, 24, 6.5, K.gold); kOrb(c, 32, 24, 2.6, KIT.ramp(K.gold)[3], 0); kGround(c);
  },
  pump_cylinder(c) {
    const vd = "#5a9c86";
    kBox(c, 7, 58, 40, 6, K.ironL); orb(c, 11, 61, 1.5, K.iron); orb(c, 43, 61, 1.5, K.iron);
    kBox(c, 2, 35, 12, 7, vd); kBox(c, 1, 32, 4, 12, K.iron);
    kCyl(c, 13, 20, 26, 38, vd); ln(c, "#cf8a55", 2.2, [16.5, 28, 16.5, 50]); orb(c, 30, 42, 2, "#8fc9b0"); orb(c, 24, 33, 1.5, "#8fc9b0");
    kCyl(c, 11, 23, 30, 5, K.ironL); kCyl(c, 11, 50, 30, 5, K.ironL);
    for (const x of [15, 22, 29, 36]) { orb(c, x, 25.5, 1.1, K.iron); orb(c, x, 52.5, 1.1, K.iron); }
    kCyl(c, 15, 15, 22, 7, "#6aa893"); kCyl(c, 27, 6, 6, 12, K.iron);
    kPg(c, K.ironL, [5, 6, 9, 1, 60, 13, 58, 18]);
    kOrb(c, 30, 9, 3.4, K.gold); kOrb(c, 8, 4, 4.6, K.woodD); kGround(c);
  },
  outfall_pipe(c) {
    const t = (x: number) => 22 - 0.257 * (x - 2), b = (x: number) => 53 + 0.178 * (x - 2);
    kPg(c, K.clay, [2, 22, 37, 13, 47, 17, 47, 61, 2, 53], 2);
    for (const x of [13, 25]) kPg(c, K.clay, [x, t(x) - 2, x + 4, t(x + 4) - 2, x + 4, b(x + 4) + 2, x, b(x) + 2]);
    ln(c, "#663c29", 2.5, [9, 21, 17, 32, 12, 36, 21, 46]); pg(c, "#2a1a12", [10, 19.6, 17, 18, 14, 24]);
    pg(c, "#5e8c34", [29, 53, 45, 56, 50, 64, 36, 64, 27, 60]); pg(c, "#27414d", [49, 56, 57, 58, 62, 64, 50, 64]);
    kOrb(c, 39, 39, 23, K.clay, 0); kOrb(c, 39, 39, 19.5, K.clay);
    orb(c, 40, 40, 13.5, "#251c19"); orb(c, 43, 43, 8, "#0d0908");
    c.beginPath(); c.arc(40, 40, 14, 0.9 * Math.PI, 1.55 * Math.PI); c.strokeStyle = KIT.ramp(K.clay)[0]; c.lineWidth = 2; c.stroke(); kGround(c);
  },
  burial_niches(c) {
    kBox(c, 0, 0, 64, 64, K.stone);
    [[4, 8], [34, 8], [4, 27], [34, 27], [4, 46], [34, 46]].forEach(([x, y], i) => {
      c.fillStyle = "#17151a"; c.fillRect(x, y, 26, 14);
      if (i === 3) return;
      kPg(c, K.cloth, [x + 7, y + 7, x + 13, y + 5, x + 24, y + 9, x + 24, y + 14, x + 7, y + 14], 2); kOrb(c, x + 5, y + 10, 3.6, "#ddd5bf"); ln(c, "#a8936a", 1, [x + 12, y + 6, x + 12, y + 14]); ln(c, "#a8936a", 1, [x + 17, y + 7, x + 17, y + 14]);
    });
    kBox(c, 0, 0, 64, 5, K.stoneD); kGround(c);
  },
  ossuary_wall(c) {
    kBox(c, 0, 0, 64, 64, K.stone); c.fillStyle = "#2a221c"; c.fillRect(3, 6, 58, 51);
    c.save(); c.scale(0.75, 1);
    for (const y of [11, 34]) for (let i = 0; i < 11; i++) kOrb(c, 9.5 + i * 6.7, y, 3.4, "#cbbf9f");
    for (const y of [22, 46]) for (let i = 0; i < 5; i++) {
      const x = 12.5 + i * 15.1; kBox(c, x - 3.5, y + 4, 7, 5, "#cbbf9f"); kOrb(c, x, y, 7, "#ddd5bf");
      for (const s of [-1, 1]) orb(c, x + s * 2.8, y + 1, 1.9, "#241c18");
    }
    c.restore(); kBox(c, 0, 0, 64, 5, K.stoneD); kBox(c, 0, 57, 64, 7, K.stoneD); kGround(c);
  },
  open_sarcophagus(c) {
    c.save(); c.translate(T / 2, 0); c.scale(0.54, 1);
    kBox(c, -54, 18, 108, 4, K.stoneD); c.fillStyle = "#17141a"; c.fillRect(-52, 22, 104, 6);
    kOrb(c, -28, 19, 8, "#ddd5bf"); for (const s of [-1, 1]) orb(c, -28 + s * 3.2, 20, 2, "#241c18");
    kBox(c, -52, 32, 104, 32, K.stone); kBox(c, -42, 40, 84, 16, K.stoneD); kBox(c, -56, 27, 112, 6, K.stone);
    ln(c, "#ddd5bf", 3, [-13, 21, -8, 27]); for (const [x, y] of [[-12, 34], [-8, 37], [-4, 36], [0, 32]]) ln(c, "#ddd5bf", 2, [x / 2 - 4, 26, x, 30, x, y]);
    kPg(c, K.sand, [4, 14, 14, 7, 59, 52, 59, 64, 47, 64], 0); ln(c, "#8f8878", 2, [16, 16, 50, 56]);
    c.restore(); kGround(c);
  },
  bier(c) {
    c.save(); c.translate(T / 2, 0); c.scale(0.49, 1);
    for (const x of [-42, 42]) { ln(c, K.woodD, 5, [x - 12, 64, x + 10, 34]); ln(c, K.wood, 5, [x + 12, 64, x - 10, 34]); }
    kBox(c, -64, 33, 128, 5, K.wood);
    kPg(c, "#7a3d62", [-50, 28, 50, 28, 52, 50, -52, 50]); kBox(c, -52, 47, 104, 3, K.gold);
    kPg(c, K.cloth, [-34, 29, -30, 17, -14, 12, 12, 15, 34, 19, 44, 16, 49, 20, 49, 29], 2); kOrb(c, -38, 20, 10, K.cloth);
    for (const [x, y] of [[-14, 12], [8, 15], [28, 18]]) kBox(c, x, y, 4, 29 - y, K.gold);
    c.restore(); kGround(c);
  },
  censer(c) {
    c.lineCap = "round";
    for (const [w, a] of [[8, 0.2], [4, 0.45]]) { c.strokeStyle = "rgba(228,230,236," + a + ")"; c.lineWidth = w; c.beginPath(); c.moveTo(45, 34); c.bezierCurveTo(64, 26, 44, 16, 57, 5); c.stroke(); }
    c.lineCap = "butt"; kCyl(c, 8, 8, 5, 54, K.iron); kBox(c, 2, 60, 18, 4, K.iron);
    c.strokeStyle = K.ironL; c.lineWidth = 4; c.beginPath(); c.moveTo(10.5, 10); c.quadraticCurveTo(12, 1, 26, 3); c.quadraticCurveTo(38, 4, 40, 11); c.stroke();
    for (const x of [30, 40, 50]) ln(c, K.gold, 1.5, [40, 11, x, 38]);
    kPg(c, K.gold, [36, 52, 44, 52, 48, 59, 32, 59]); kOrb(c, 40, 43, 12, K.gold); kBox(c, 27, 42, 26, 4, "#a97a16");
    for (const x of [34, 40, 46]) orb(c, x, 37, 1.8, "#ff8a2a"); kGround(c);
  },
  sealed_slab(c) {
    kBox(c, 0, 0, 64, 64, K.stone); kBox(c, 0, 0, 64, 9, K.stoneD); kBox(c, 9, 10, 46, 54, "#b4b3ad");
    ln(c, "#85857f", 2, [15, 16, 49, 16, 49, 60, 15, 60, 15, 16]);
    for (const s of [-1, 1]) { ln(c, "#25282e", 5, [32 - s * 28, 12, 32 + s * 28, 62]); ln(c, K.ironL, 2, [32 - s * 28, 12, 32 + s * 28, 62]); for (let i = 0; i < 12; i++) { const u = (i + 0.5) / 12; orb(c, 32 - s * 28 + s * 56 * u, 12 + 50 * u, 1.6, "#25282e"); } }
    c.save(); c.translate(32, 37); c.scale(1.2, 0.93); kOrb(c, 0, 0, 10, "#c8323a", 0); ln(c, "#7d1820", 2.5, [0, -6, 0, 7]); ln(c, "#7d1820", 2.5, [-5, -2, 5, -2]); c.restore(); kGround(c);
  },
  grave_goods(c) {
    c.save(); c.translate(T / 2, 0); c.scale(0.49, 1);
    kPg(c, K.ironL, [0, 12, 5, 8, 62, 58, 57, 62], 2); ln(c, K.gold, 5, [-2, 26, 20, 8]); ln(c, K.woodD, 5, [-6, 4, 6, 14]);
    kOrb(c, -30, 42, 22, K.clay, 3); kCyl(c, -40, 10, 20, 14, K.clay); kBox(c, -45, 5, 30, 6, "#7a4020"); ln(c, "#7a4020", 3, [-51, 40, -40, 45, -30, 40, -20, 45, -9, 40]);
    kPg(c, K.gold, [2, 40, 50, 40, 42, 58, 34, 64, 18, 64, 10, 58], 2); for (const x of [14, 26, 38]) kOrb(c, x, 39, 6, "#ffe07a");
    c.restore(); kGround(c);
  },
  battlement(c) { // the parapet runs edge to edge, so a row of them reads as one wall with gaps to shoot through
    kBox(c, 0, 30, 64, 34, K.stone); ln(c, K.stoneD, 1, [0, 46, 64, 46]); for (const [x, y] of [[16, 30], [44, 30], [6, 46], [30, 46], [54, 46]]) ln(c, K.stoneD, 1, [x, y, x, y + 16]);
    for (const x of [5, 37]) { kBox(c, x, 8, 22, 23, K.stone); kBox(c, x - 2, 4, 26, 6, K.sand); c.fillStyle = "#22242b"; c.fillRect(x + 9, 14, 4, 13); }
    kGround(c);
  },
  battlement_corner(c) { // a stouter pier where two parapets meet
    for (const x of [0, 50]) kBox(c, x, 30, 14, 34, K.stone);
    kBox(c, 12, 8, 40, 56, K.stone); for (const y of [24, 42]) ln(c, K.stoneD, 1, [12, y, 52, y]); for (const [x, y] of [[32, 8], [22, 24], [42, 24], [32, 42]]) ln(c, K.stoneD, 1, [x, y, x, y + 17]);
    kBox(c, 9, 3, 46, 7, K.sand); c.fillStyle = "#22242b"; c.fillRect(29, 17, 6, 20); kGround(c);
  },
  banquet_table(c) { // squeezed by height over width (0.825 / 3.5), so that the wide billboard gives the round dishes back
    c.save(); c.translate(T / 2, 0); c.scale(0.2357, 1);
    for (const x of [-124, -46, 36, 114]) kBox(c, x, 40, 10, 24, K.woodD);
    kBox(c, -132, 34, 264, 9, K.wood);
    kPg(c, K.red, [-100, 34, 100, 34, 96, 53, -96, 53]); kBox(c, -96, 50, 192, 3, K.gold);
    for (const x of [-84, 84]) { kBox(c, x - 11, 31, 22, 3, K.gold); kCyl(c, x - 4, 17, 8, 14, K.gold); kBox(c, x - 4, 9, 8, 8, K.cloth); fire(c, x, 9, 4.2); }
    for (const x of [-52, 52]) { kPg(c, K.clay, [x - 11, 34, x - 13, 25, x - 5, 18, x + 5, 18, x + 13, 25, x + 11, 34], 2); kBox(c, x - 5, 14, 10, 5, K.clay); }
    kBox(c, -28, 31, 56, 3, K.ironL); kOrb(c, 0, 25, 12, "#a9522a"); ln(c, "#ece5d3", 4, [8, 19, 18, 13]);
    for (const x of [-116, -68, -30, 30, 68, 116]) { kPg(c, K.gold, [x - 6, 24, x + 6, 24, x + 2, 30, x - 2, 30]); kBox(c, x - 5, 31, 10, 3, K.gold); }
    c.restore(); kGround(c);
  },
  gate_winch(c) {
    c.save(); c.translate(T / 2, 0); c.scale(0.5625, 1);
    for (let i = 0; i < 4; i++) for (const [k, lw] of [["#17181c", 4.5], [K.ironL, 2]] as [string, number][]) { c.strokeStyle = k; c.lineWidth = lw; c.beginPath(); c.ellipse(0, 45 + i * 5.6, i % 2 ? 1.6 : 7, 3.8, 0, 0, 7); c.stroke(); }
    kBox(c, -40, 20, 80, 21, K.wood, 2);
    for (let x = -18; x <= 14; x += 7) ln(c, K.iron, 4, [x, 20, x + 4, 41]);
    for (const x of [-42, 42]) {
      kBox(c, x - 7, 14, 14, 50, K.woodD); kBox(c, x - 12, 58, 24, 6, K.woodD);
      for (const [dx, dy] of [[12, 22], [-12, 22], [15, -3], [-15, -3]]) { ln(c, K.wood, 4, [x - dx, 30 - dy, x + dx, 30 + dy]); }
      kOrb(c, x, 30, 7, K.iron);
    }
    c.restore(); kGround(c);
  },
  arrow_barrel(c) {
    for (const [x, tx, ty, red] of [[24, 9, 12, 1], [27, 19, 5, 0], [31, 29, 2, 1], [34, 40, 4, 0], [38, 49, 9, 1], [41, 56, 18, 0], [22, 14, 24, 0]]) {
      ln(c, K.woodL, 2.5, [x, 36, tx, ty]);
      const dx = x - tx, dy = 36 - ty, n = Math.hypot(dx, dy), ux = dx / n, uy = dy / n, px = -uy, py = ux;
      pg(c, red ? "#d8404a" : "#f4efe2", [tx, ty, tx + ux * 4 + px * 4.5, ty + uy * 4 + py * 4.5, tx + ux * 12 + px * 4.5, ty + uy * 12 + py * 4.5, tx + ux * 9, ty + uy * 9, tx + ux * 12 - px * 4.5, ty + uy * 12 - py * 4.5, tx + ux * 4 - px * 4.5, ty + uy * 4 - py * 4.5]);
    }
    kCyl(c, 14, 32, 36, 32, K.wood); c.fillStyle = "rgba(40,24,10,.4)"; for (let x = 22; x < 46; x += 8) c.fillRect(x, 32, 1, 32);
    kCyl(c, 13, 36, 38, 4, K.iron); kCyl(c, 13, 54, 38, 4, K.iron); kBox(c, 13, 30, 38, 4, K.woodD); kGround(c);
  },
  catapult(c) { // in profile: two wheels, the frame, the padded stop and the arm laid back with its stone
    c.save(); c.translate(T / 2, 0); c.scale(0.652, 1);
    kBox(c, -46, 39, 92, 11, K.wood);
    kPg(c, K.woodD, [-27, 40, -19, 8, -11, 8, -11, 40], 2); kBox(c, -26, 5, 22, 8, K.red); ln(c, K.wood, 5, [-44, 40, -18, 20]);
    ln(c, K.woodD, 8, [-6, 42, 34, 17]); kPg(c, K.woodL, [24, 14, 46, 14, 40, 25, 31, 25]); kOrb(c, 35, 10, 9, K.stone);
    kOrb(c, -6, 41, 7, "#d4b85a"); ln(c, "#7d621c", 2, [-9, 36, -2, 46]);
    for (const x of [-31, 31]) {
      kOrb(c, x, 50, 14, K.woodD, 0); c.strokeStyle = K.iron; c.lineWidth = 2; c.beginPath(); c.arc(x, 50, 13, 0, 7); c.stroke();
      for (let i = 0; i < 4; i++) ln(c, K.wood, 2.5, [x - Math.cos(i * 0.785) * 11, 50 - Math.sin(i * 0.785) * 11, x + Math.cos(i * 0.785) * 11, 50 + Math.sin(i * 0.785) * 11]);
      kOrb(c, x, 50, 4, K.ironL);
    }
    c.restore(); kGround(c);
  },
  signal_fire(c) {
    c.save(); c.translate(T / 2, 0); c.scale(1.55, 1);
    kBox(c, -15, 50, 30, 14, K.stone); kBox(c, -17, 47, 34, 4, K.stoneD); kCyl(c, -4, 34, 8, 14, K.iron);
    fire(c, -9, 25, 4.8); fire(c, 9, 25, 5.6); fire(c, 0, 25, 8.8);
    kPg(c, K.iron, [-15, 25, 15, 25, 9, 36, -9, 36], 2); for (const x of [-9, 0, 9]) ln(c, K.ironL, 1.5, [x * 1.5, 25, x, 36]); kBox(c, -16, 23, 32, 3, K.ironL);
    c.restore(); kGround(c);
  },
  orrery(c) { // squeezed by height over width (1.125 / 1.9), so that the wide billboard gives the round planets back
    c.save(); c.translate(T / 2, 0); c.scale(0.592, 1);
    kBox(c, -22, 56, 44, 8, K.woodD); kCyl(c, -4, 24, 8, 32, K.gold);
    c.strokeStyle = K.gold; for (const [rx, ry, lw] of [[48, 8, 2.5], [29, 5, 2]]) { c.lineWidth = lw; c.beginPath(); c.ellipse(0, 24, rx, ry, 0, 0, 7); c.stroke(); }
    ln(c, K.gold, 2, [0, 24, -43, 13]); ln(c, K.gold, 2, [0, 24, 43, 11]);
    for (const [x, y, r, k] of [[-43, 12, 8, "#3f6fa8"], [43, 10, 7, K.red], [25, 29, 6, K.cloth], [-26, 21, 5, K.green], [0, 20, 11, "#ffd75e"]] as [number, number, number, string][]) kOrb(c, x, y, r, k);
    c.restore(); kGround(c);
  },
  crystal_ball(c) {
    kPg(c, "#6b3f9a", [14, 32, 50, 32, 56, 64, 8, 64], 2); ln(c, K.gold, 2, [9, 60, 55, 60]); for (const x of [22, 32, 42]) ln(c, "#55307c", 1.5, [x, 34, x + (x - 32) * 0.3, 58]);
    kBox(c, 22, 28, 20, 5, K.gold); kOrb(c, 32, 16, 13, "#cfe6ff"); orb(c, 27, 11, 3, "#ffffff"); orb(c, 36, 19, 4, "#b9a5ff");
  },
  magic_mirror(c) {
    kBox(c, 10, 58, 44, 5, K.woodD); kBox(c, 13, 28, 4, 32, K.woodD); kBox(c, 47, 28, 4, 32, K.woodD);
    const oval = (rx: number, ry: number, k: string) => kb(c, 0, 32 - rx, 30 - ry, rx * 2, ry * 2, k, () => { c.beginPath(); c.ellipse(32, 30, rx, ry, 0, 0, 7); });
    oval(19, 28, K.gold); oval(14.5, 23, "#a9c9dd"); ln(c, "#eef8ff", 2.5, [24, 32, 36, 14]); ln(c, "#eef8ff", 1.5, [28, 38, 41, 19]); kOrb(c, 32, 3, 3, "#6b3f9a"); kGround(c);
  },
  scroll_rack(c) { // rolls on gold rods lie on three shelves, tied in red and blue as on the map
    kBox(c, 1, 0, 62, 64, K.wood);
    for (const y of [4, 24, 44]) {
      c.fillStyle = "#2a1a0c"; c.fillRect(4, y, 56, 16);
      for (const [x, v, k] of [[5, 9, K.red], [23.5, 9, "#3f6fa8"], [42, 9, K.red], [14, 2, "#3f6fa8"], [33, 2, K.red]] as [number, number, string][]) { ln(c, K.gold, 2.5, [x, y + v + 3.2, x + 17, y + v + 3.2]); kBox(c, x + 2, y + v, 13, 6.5, K.cloth, 2); c.fillStyle = k; c.fillRect(x + 7, y + v, 3, 6.5); }
    }
    kGround(c);
  },
  specimen_tank(c) {
    kCyl(c, 12, 52, 40, 12, K.gold); kCyl(c, 12, 0, 40, 7, K.gold); kCyl(c, 15, 7, 34, 45, "#3fc4ab");
    kOrb(c, 32, 23, 9, "#5a2347"); for (const [x, y] of [[20, 42], [27, 47], [36, 46], [44, 40]]) ln(c, "#5a2347", 3, [32, 27, (32 + x) / 2 + 3, 36, x, y]); orb(c, 28, 22, 2, "#ffe07a"); orb(c, 36, 22, 2, "#ffe07a"); c.fillStyle = "rgba(255,255,255,.45)"; c.fillRect(19, 10, 3, 34);
  },
  book_stacks(c) {
    let y = 64; for (const [x, w, k] of [[6, 30, "#3f6fa8"], [9, 26, K.red], [5, 29, K.greenD], [10, 24, "#7b4fa0"]] as [number, number, string][]) { y -= 11; kBox(c, x, y, w, 11, k); c.fillStyle = K.cloth; c.fillRect(x + 3, y + 3, w - 3, 5); }
    y = 64; for (const [x, w, k] of [[38, 24, K.red], [40, 20, K.gold]] as [number, number, string][]) { y -= 11; kBox(c, x, y, w, 11, k); c.fillStyle = K.cloth; c.fillRect(x + 3, y + 3, w - 3, 5); } kGround(c);
  },
  unfinished_golem(c) { // it lies on its back, head to the left; the loose arm lies under the bench, below its empty socket
    const k = "#b08a68", glow = "#7df0d8"; c.save(); c.translate(32, 0); c.scale(0.434, 1);
    kBox(c, -72, 36, 144, 7, K.wood); for (const x of [-66, 56]) kBox(c, x, 43, 10, 21, K.woodD);
    kPg(c, k, [-43, 35, -43, 21, -30, 18, -30, 35], 2); kPg(c, k, [-67, 35, -70, 22, -65, 12, -58, 10, -56, 14, -53, 14, -51, 6, -46, 13, -41, 14, -40, 22, -43, 35], 2); orb(c, -56, 16, 3, glow);
    kPg(c, k, [18, 35, 17, 19, 40, 18, 44, 35], 2); kPg(c, k, [42, 35, 41, 22, 62, 22, 62, 35], 2); kPg(c, k, [58, 35, 58, 10, 66, 9, 72, 16, 72, 35], 2);
    kPg(c, k, [-37, 35, -38, 15, -28, 5, -4, 4, 8, 12, 20, 18, 20, 35], 2);
    orb(c, -24, 21, 8, "#6b4a30"); orb(c, -24, 21, 5, "#2e1c10"); pg(c, glow, [0, 12, 8, 21, 0, 30, -8, 21]);
    kPg(c, k, [-26, 49, -4, 51, 16, 50, 34, 49, 34, 61, 16, 60, -4, 60, -26, 62], 2); kOrb(c, -26, 55, 8, k); kPg(c, k, [30, 47, 46, 46, 55, 50, 55, 60, 46, 63, 32, 63], 2); for (const y of [51, 55, 59]) ln(c, "#6b4a30", 1.5, [44, y, 54, y]);
    c.restore(); kGround(c);
  },
  rubble_scatter(c) { // squeezed by height over width (0.225 / 0.9)
    c.save(); c.translate(T / 2, 0); c.scale(0.25, 1);
    for (const [k, p] of [[K.stoneD, [-30, 56, -20, 26, 6, 14, 26, 30, 30, 58]], [K.stone, [-106, 62, -96, 34, -70, 18, -46, 28, -38, 62]], [K.stone, [44, 60, 52, 26, 78, 20, 92, 60]], [K.sand, [8, 64, 14, 40, 40, 34, 56, 48, 58, 64]], [K.sand, [-50, 64, -44, 44, -22, 40, -10, 64]], [K.stoneD, [94, 64, 98, 48, 112, 46, 118, 64]], [K.stoneD, [-124, 64, -120, 52, -108, 52, -104, 64]]] as [string, number[]][]) kPg(c, k, p, 2);
    c.restore(); kGround(c);
  },
  pipe_manifold(c) { // squeezed by height over width (1.05 / 1.7), so that wheels and collars stay round on the wide billboard
    const rust = "#a9582c"; c.save(); c.translate(T / 2, 0); c.scale(0.618, 1);
    kBox(c, -50, 4, 100, 13, rust, 2); for (const x of [-52, 46]) kBox(c, x, 1, 6, 19, K.iron);
    for (const x of [-31, 0, 31]) { // down from the header, a collar, then the pipe turns toward the viewer and ends in an open flange
      kCyl(c, x - 7, 16, 14, 32, rust); kBox(c, x - 10, 20, 20, 5, K.iron); kBox(c, x - 4, 56, 8, 8, K.iron);
      kOrb(c, x, 47, 13, K.iron, 0); kOrb(c, x, 47, 10, rust); orb(c, x, 47, 6, "#140c09");
    }
    for (const [x, y, r] of [[-33, 33, 2.5], [-29, 38, 1.5], [33, 31, 3], [29, 37, 1.5], [-16, 10, 2.5], [18, 11, 3]] as [number, number, number][]) orb(c, x, y, r, "#e08a3c");
    c.strokeStyle = "#dc503d"; c.lineWidth = 4; c.beginPath(); c.arc(0, 28, 11, 0, 7); c.stroke(); for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3 + 0.3; ln(c, "#dc503d", 2, [-Math.cos(a) * 10, 28 - Math.sin(a) * 10, Math.cos(a) * 10, 28 + Math.sin(a) * 10]); } kOrb(c, 0, 28, 3.5, K.gold);
    c.restore(); kGround(c);
  },
  refuse_heap(c) { // squeezed by height over width (0.45 / 0.92): rags, half a plate, a cracked pot and shards
    c.save(); c.translate(T / 2, 0); c.scale(0.49, 1);
    kPg(c, "#6a5540", [-63, 64, -54, 46, -38, 36, -22, 18, 2, 12, 20, 22, 36, 18, 50, 40, 63, 64], 2);
    kPg(c, K.red, [-50, 50, -30, 32, -8, 38, -16, 50, -24, 46, -34, 62, -42, 56]); kPg(c, "#4f7d55", [8, 40, 34, 34, 50, 56, 36, 54, 30, 64, 14, 56]);
    // half a plate standing on edge, with its blue ring
    const plate = () => { c.beginPath(); c.arc(-4, 30, 24, Math.PI * 1.02, Math.PI * 1.9); c.lineTo(8, 28); c.lineTo(1, 36); c.lineTo(-9, 27); c.closePath(); };
    plate(); c.fillStyle = "#f4efe0"; c.fill(); c.strokeStyle = "#3f6fa8"; c.lineWidth = 2.5; c.beginPath(); c.arc(-4, 30, 17, Math.PI * 1.08, Math.PI * 1.82); c.stroke(); c.strokeStyle = "#6b6456"; c.lineWidth = 1.5; plate(); c.stroke();
    kOrb(c, 33, 40, 15, K.clay, 3); c.fillStyle = "#24150e"; c.beginPath(); c.ellipse(33, 28, 9, 4, 0, 0, 7); c.fill(); pg(c, "#6a5540", [36, 26, 52, 30, 40, 40]);
    for (const p of [[-52, 62, -44, 50, -36, 63], [-14, 63, -6, 48, 4, 60], [48, 64, 54, 52, 60, 62]]) { pg(c, "#f4efe0", p); ln(c, "#8a8272", 1.2, [...p, p[0], p[1]]); }
    c.restore(); kGround(c);
  },
  drain_mouth(c) { // squeezed by height over width (1.05 / 0.92), so that the arch is round
    const brick = "#8c4635"; c.save(); c.translate(T / 2, 0); c.scale(1.14, 1);
    kBox(c, -28, 2, 56, 62, brick);
    for (let y = 2, row = 0; y < 62; y += 8, row++) { ln(c, "#d8b39a", 1, [-27, y + 8, 27, y + 8]); for (let x = -28 + (row % 2 ? 7 : 14); x < 27; x += 14) ln(c, "#d8b39a", 1, [x, y, x, y + 8]); }
    const arch = (r: number) => { c.beginPath(); c.moveTo(-r, 64); c.arc(0, 34, r, Math.PI, 0); c.lineTo(r, 64); c.closePath(); };
    arch(25); c.fillStyle = K.stone; c.fill(); c.strokeStyle = K.stoneD; c.lineWidth = 1.5; c.stroke();
    for (let i = 1; i < 6; i++) { const a = Math.PI + i * Math.PI / 6; ln(c, K.stoneD, 1.5, [Math.cos(a) * 18, 34 + Math.sin(a) * 18, Math.cos(a) * 25, 34 + Math.sin(a) * 25]); }
    arch(18); c.fillStyle = "#0b0807"; c.fill();
    pg(c, "#4f7f5a", [-15, 64, -7, 54, 8, 54, 15, 64]); ln(c, "#bfe4d0", 1.5, [-3, 56, -6, 64]); ln(c, "#bfe4d0", 1.5, [4, 56, 6, 64]);
    for (const x of [-11, -3.7, 3.7, 11]) { const top = 34 - Math.sqrt(18 * 18 - x * x); kCyl(c, x - 1.6, top, 3.2, 64 - top, K.ironL); }
    kBox(c, -18, 40, 36, 3.5, K.ironL);
    c.restore(); kGround(c);
  },
  sludge_vat(c) { // squeezed by height over width (0.675 / 1.9): the brick front, the coping, muck heaped above it and running over
    const brick = "#8c4635", muck = "#6d7a26", lit = "#c3cc62"; c.save(); c.translate(T / 2, 0); c.scale(0.355, 1);
    kBox(c, -86, 24, 172, 40, brick);
    for (let y = 26, row = 0; y < 62; y += 10, row++) { ln(c, "#d8b39a", 1.5, [-85, y + 10, 85, y + 10]); for (let x = -86 + (row % 2 ? 14 : 28); x < 84; x += 28) ln(c, "#d8b39a", 3, [x, y, x, y + 10]); }
    kPg(c, muck, [-78, 18, -62, 10, -40, 14, -14, 6, 14, 13, 40, 9, 62, 13, 78, 18], 2);
    ln(c, K.woodD, 8, [30, 16, 74, 0]); ln(c, K.wood, 3, [31, 14, 73, -1]);
    for (const [x, y, r] of [[-46, 11, 7], [-10, 7, 6], [20, 12, 4.5], [50, 12, 5], [-66, 14, 3.5]] as [number, number, number][]) { kOrb(c, x, y, r, lit); orb(c, x - r * 0.3, y - r * 0.3, r * 0.28, "#f6fbd0"); }
    kBox(c, -90, 17, 180, 10, K.stone); for (let x = -60; x < 90; x += 30) ln(c, K.stoneD, 2.5, [x, 18, x, 26]);
    for (const [x, len, wd] of [[-58, 22, 11], [6, 14, 8], [48, 30, 9]] as [number, number, number][]) { c.fillStyle = muck; c.beginPath(); c.moveTo(x - wd / 2, 16); c.lineTo(x + wd / 2, 16); c.lineTo(x + wd / 2 - 1.5, 17 + len); c.quadraticCurveTo(x, 17 + len + 6, x - wd / 2 + 1.5, 17 + len); c.closePath(); c.fill(); ln(c, lit, 1.5, [x - 1.5, 20, x - 1.5, 14 + len]); }
    c.restore(); kGround(c);
  },
  half_buried_wall(c) { // squeezed by height over width (0.9 / 1.8): stepped courses of sandstone, a painted frieze, a fallen block, and sand banked over the right end
    const stone = "#bd8c51", mortar = "#6b4622"; c.save(); c.translate(T / 2, 0); c.scale(0.5, 1);
    kPg(c, stone, [-62, 64, -62, 22, -48, 22, -48, 14, -34, 14, -34, 2, 8, 2, 8, 12, 40, 12, 40, 20, 62, 20, 62, 64]);
    for (const y of [22, 46]) ln(c, mortar, 1.5, [-61, y, 61, y]);
    for (const [x, y0, y1] of [[-34, 14, 22], [-13, 3, 22], [8, 12, 22], [-44, 46, 64], [-12, 46, 64], [20, 46, 64]] as [number, number, number][]) ln(c, mortar, 3, [x, y0, x, y1]);
    kBox(c, -62, 24, 124, 18, "#2a9d94"); ln(c, "#1a5c58", 2, [-61, 25, 61, 25]); ln(c, "#1a5c58", 2, [-61, 41, 61, 41]);
    c.lineJoin = "miter"; const zig: number[] = []; for (let x = -58, i = 0; x <= 58; x += 11.6, i++) zig.push(x, i % 2 ? 28 : 38); ln(c, "#eafff6", 3, zig);
    kPg(c, "#efd99b", [-4, 64, 6, 56, 18, 50, 26, 38, 36, 34, 44, 20, 52, 14, 60, 12, 64, 16, 64, 64], 2);
    ln(c, "#a97f3c", 2, [12, 60, 26, 50, 36, 46, 46, 32, 56, 26]); ln(c, "#a97f3c", 2, [34, 62, 46, 52, 58, 46]);
    kPg(c, "#c89458", [-58, 64, -56, 54, -38, 52, -36, 64], 2);
    c.restore(); kGround(c);
  },
  broken_column(c) { // squeezed by height over width (0.99 / 0.92): the slim shaft snapped on a slant, the lapis band low on it, and the fallen drum
    const ivory = "#e9e0c6", core = "#8c795a"; c.save(); c.translate(T / 2, 0); c.scale(1.07, 1);
    kBox(c, -28, 55, 31, 9, "#b08d5c");
    kPg(c, ivory, [-24, 58, -24, 1, -18, 9, -13, 6, -8, 16, -3, 14, -1, 24, -1, 58], 3);
    pg(c, core, [-24, 1, -18, 9, -13, 6, -8, 16, -3, 14, -1, 24, -7, 27, -13, 21, -19, 16, -24, 9]);
    for (const [x, y] of [[-18, 21], [-12, 26], [-6, 30]] as [number, number][]) ln(c, core, 1.6, [x, y, x, 45]);
    kBox(c, -24, 46, 23, 7, "#2f5fb0");
    kPg(c, ivory, [1, 44, 24, 44, 24, 64, 1, 64], 2);
    for (const y of [50, 57]) ln(c, core, 1.6, [3, y, 22, y]);
    kOrb(c, 23, 54, 10, ivory, 0); orb(c, 23, 54, 3.4, core);
    c.restore(); kGround(c);
  },
  buried_head(c) { // squeezed by height over width (1.26 / 1.8): the face that the map shows, chin sunk in a bank of sand
    const stone = "#a8a18f", dark = "#6f6a62", sand = "#ecd596"; c.save(); c.translate(T / 2, 0); c.scale(0.7, 1);
    for (const x of [-25, 25]) kOrb(c, x, 31, 6, stone);
    kPg(c, stone, [-23, 22, -19, 8, -8, 1, 8, 1, 19, 8, 23, 22, 21, 41, 14, 55, 6, 62, -6, 62, -14, 55, -21, 41], 3);
    kPg(c, dark, [-23, 21, -19, 8, -8, 0, 8, 0, 19, 8, 23, 21, 12, 16, -12, 16], 2);
    for (const x of [-11, -4, 4, 11]) ln(c, "#3f3b36", 1.2, [x * 0.7, 2, x, 15]);
    pg(c, "#9458c8", [0, 6, 5, 11, 0, 16, -5, 11]); ln(c, "#3a2350", 1, [0, 6, 5, 11, 0, 16, -5, 11, 0, 6]);
    for (const s of [-1, 1]) { ln(c, "#35312c", 2.4, [s * 3, 25, s * 10, 21.5, s * 19, 25]); pg(c, "#6f695f", [s * 5, 30, s * 11, 26.5, s * 18, 30, s * 11, 33.5]); ln(c, "#35312c", 1.2, [s * 5, 30, s * 11, 33, s * 18, 30]); }
    kPg(c, "#c4beac", [-3, 23, 3, 23, 8, 42, 0, 45, -8, 42], 0); ln(c, "#5c564c", 1.2, [-8, 42, 0, 45, 8, 42]);
    pg(c, "#857468", [-11, 50, -5, 47.5, 0, 49, 5, 47.5, 11, 50, 5, 55, -5, 55]); ln(c, "#35312c", 1.4, [-10, 50, 0, 51, 10, 50]);
    kPg(c, sand, [-45, 64, -40, 52, -28, 47, -16, 57, -4, 56, 12, 58, 24, 52, 28, 38, 38, 36, 45, 48, 45, 64], 2);
    ln(c, "#a97f3c", 1.6, [-36, 60, -26, 53, -14, 62]); ln(c, "#a97f3c", 1.6, [22, 61, 32, 48, 42, 54]);
    c.restore(); kGround(c);
  },
  jackal_statue(c) { // squeezed by height over width (1.44 / 0.92): the seated jackal of the map icon, on its plinth
    const coat = "#3a3742", gold = "#f2c044"; c.save(); c.translate(T / 2, 0); c.scale(1.565, 1);
    kBox(c, -19, 52, 38, 12, "#c4ac7a"); kBox(c, -20, 49, 40, 4, "#d8c391");
    kPg(c, coat, [-9, 27, 9, 27, 14, 49, -14, 49], 3);
    c.lineCap = "round"; for (const [k, w] of [["#17151c", 6.6], ["#4a4654", 4.4]] as [string, number][]) { c.strokeStyle = k; c.lineWidth = w; c.beginPath(); c.moveTo(10, 38); c.quadraticCurveTo(19, 41, 16.5, 46.5); c.quadraticCurveTo(14, 49.5, 8, 48.5); c.stroke(); } // the tail, curled round on the plinth
    for (const x of [-8, 3]) { kBox(c, x, 33, 5, 16, "#4a4654"); kBox(c, x - 0.6, 46.5, 6.2, 3, "#4a4654"); }
    kPg(c, coat, [-10, 15, -13, 0, -2.5, 9], 0); kPg(c, coat, [10, 15, 13, 0, 2.5, 9], 0);
    pg(c, gold, [-9.3, 12, -11, 3.5, -4.8, 9]); pg(c, gold, [9.3, 12, 11, 3.5, 4.8, 9]);
    pg(c, gold, [-9, 27, 9, 27, 10.5, 32, 0, 39, -10.5, 32]);
    kPg(c, coat, [-10.5, 13, -5, 8, 5, 8, 10.5, 13, 7, 20, 4, 24, -4, 24, -7, 20], 3);
    kPg(c, "#67616f", [-3.6, 17, 3.6, 17, 2.4, 33, 0, 35.5, -2.4, 33], 3);
    for (const x of [-4.8, 4.8]) orb(c, x, 14.5, 1.7, gold);
    orb(c, 0, 33.6, 2.1, "#0c0a10");
    c.restore(); kGround(c);
  },
  stone_stele(c) { // squeezed by height over width (1.44 / 0.92): the rose slab with its rounded head and the marks of the map icon
    const rose = "#b4634f", cream = "#fbeccb"; c.save(); c.translate(T / 2, 0); c.scale(1.565, 1);
    kBox(c, -19, 55, 38, 9, "#8c6a4a");
    const arch = () => { c.beginPath(); c.moveTo(-15, 56); c.lineTo(-15, 16); c.arc(0, 16, 15, Math.PI, 0); c.lineTo(15, 56); c.closePath(); };
    KIT.body(c, arch, 3, -15, 1, 30, 55, rose, 0.97, 0.24, T, 1.1, true);
    c.strokeStyle = cream; c.lineWidth = 1.7; c.beginPath(); c.arc(0, 11, 4.6, 0, 7); c.stroke(); orb(c, 0, 11, 1.4, cream);
    ln(c, cream, 1.7, [-4.6, 11, -10, 15]); ln(c, cream, 1.7, [4.6, 11, 10, 15]);
    ln(c, cream, 1.7, [-10, 25, -5, 21, 0, 25, 5, 21, 10, 25]);
    ln(c, cream, 1.7, [-9, 30, -2, 30, -2, 38, -6, 38]); ln(c, cream, 1.7, [10, 30, 3, 30, 3, 40, 10, 40]); orb(c, 7, 35, 1.5, cream); orb(c, -8, 38, 1.5, cream);
    ln(c, cream, 1.7, [-9, 46, 9, 46]); ln(c, cream, 1.7, [-6, 50, -6, 52]); ln(c, cream, 1.7, [0, 50, 0, 52]); ln(c, cream, 1.7, [6, 50, 6, 52]);
    c.restore(); kGround(c);
  },
  dig_hoist(c) { // squeezed by height over width (1.53 / 1.8): a tripod over the plank mouth of the pit, pulley, rope and bucket, and the spoil heaped clear of the right leg
    c.save(); c.translate(T / 2, 0); c.scale(0.85, 1);
    pg(c, "#140d08", [-22, 61, -17, 53, 17, 53, 22, 61]);
    ln(c, K.woodD, 4, [0, 7, 0, 55]);
    kBox(c, -26, 59, 47, 5, K.wood); kBox(c, -20, 52, 39, 2.5, K.wood);
    kPg(c, "#b4853f", [17, 64, 21, 53, 27, 43, 31, 40, 35, 45, 37.5, 54, 37.5, 64], 2); // the spoil, behind the right leg and well past it
    ln(c, "#6e4a1e", 1.8, [28, 49, 31, 45, 35, 50]); ln(c, "#6e4a1e", 1.8, [27, 59, 31, 54, 36, 59]); orb(c, 33, 55, 1.6, "#6e4a1e");
    for (const s of [-1, 1]) { kPg(c, K.woodD, [s * -2, 5, s * 3, 3, s * 28, 62, s * 22, 64], 0); ln(c, "#b98a55", 1.2, [s, 8, s * 23.5, 61]); }
    for (let y = 6; y < 12; y += 2.4) ln(c, "#f3e2ac", 1.6, [-4.5, y, 4.5, y + 1]);
    kOrb(c, 1, 16, 5, K.gold, 0); orb(c, 1, 16, 1.5, "#2a1a0c");
    ln(c, "#f3e2ac", 1.8, [5, 17, 5, 33]); ln(c, "#f3e2ac", 1.4, [-4, 39, 5, 31, 14, 39]);
    kPg(c, K.wood, [-5, 38, 15, 38, 13, 51, -3, 51], 3); ln(c, K.iron, 2.4, [-5, 40, 15, 40]); ln(c, K.iron, 2.4, [-3, 48, 13, 48]);
    pg(c, "#e3c57c", [-4, 38, 0, 35, 5, 34, 10, 35, 14, 38]);
    c.restore(); kGround(c);
  },
  shelf_fungus(c) { // squeezed by height over width (1.08 / 0.92): a crag of dark rock with the three pale brackets of the map icon, thick uneven shelves that step down its front
    c.save(); c.translate(T / 2, 0); c.scale(1.174, 1);
    kPg(c, "#6b6259", [-17, 64, -20, 42, -15, 15, -5, 2, 8, 6, 17, 22, 16, 43, 21, 64], 2);
    ln(c, "#443d37", 1.4, [-6, 8, -10, 24, -6, 34]); ln(c, "#443d37", 1.4, [9, 12, 6, 24]);
    for (const [x, y, w] of [[-11, 14, 16], [10, 29, 17], [-2, 46, 25]]) { // each grows out of the rock along its back edge, and its wavy edge comes forward
      const fan = (dy: number) => () => { c.beginPath(); c.moveTo(x - w, y + dy); c.quadraticCurveTo(x - w * 0.6, y + dy - 4, x, y + dy - 3); c.quadraticCurveTo(x + w * 0.6, y + dy - 4, x + w, y + dy); c.bezierCurveTo(x + w * 1.02, y + dy + 7, x + w * 0.62, y + dy + 9, x + w * 0.42, y + dy + 6); c.bezierCurveTo(x + w * 0.3, y + dy + 12, x - w * 0.22, y + dy + 13, x - w * 0.34, y + dy + 7.5); c.bezierCurveTo(x - w * 0.55, y + dy + 11, x - w * 1.02, y + dy + 8, x - w, y + dy); c.closePath(); };
      c.fillStyle = "#64761f"; fan(4)(); c.fill(); // the underside
      KIT.body(c, fan(0), 0, x - w, y - 4, w * 2, 16, "#dcee9c", 0.4, 0.92, T, 1.1, true);
      c.save(); fan(0)(); c.clip(); c.fillStyle = "#a3c43a"; c.beginPath(); c.ellipse(x - w * 0.1, y - 3, w * 0.66, 5.5, 0, 0, 7); c.fill(); c.fillStyle = "#6f8a22"; c.beginPath(); c.ellipse(x - w * 0.16, y - 4, w * 0.3, 2.6, 0, 0, 7); c.fill(); c.restore();
    }
    c.restore(); kGround(c);
  },
  cave_column(c) { // squeezed by height over width (1.8 / 0.92): cream-grey rock that spreads at the roof and at the floor, pinched between them, with darker bands
    c.save(); c.translate(T / 2, 0); c.scale(1.957, 1);
    const half = [[0, 16], [5, 12.5], [14, 9.5], [28, 8], [40, 9], [52, 11.5], [59, 14], [64, 16]]; // [y, half width]
    const outline = half.flatMap(([y, w]) => [w, y]).concat(half.slice().reverse().flatMap(([y, w]) => [-w, y]));
    kPg(c, "#bfb297", outline, 3);
    c.save(); c.beginPath(); c.moveTo(outline[0], outline[1]); for (let i = 2; i < outline.length; i += 2) c.lineTo(outline[i], outline[i + 1]); c.closePath(); c.clip();
    for (const [y, h] of [[13, 5], [41, 6]]) { c.fillStyle = "#857966"; c.beginPath(); c.moveTo(-20, y); for (let x = -16; x <= 16; x += 4) c.lineTo(x, y + (x % 8 ? 1.8 : -0.6)); c.lineTo(20, y + h); for (let x = 16; x >= -16; x -= 4) c.lineTo(x, y + h + (x % 8 ? 2 : 0)); c.closePath(); c.fill(); }
    for (const k of [-0.66, -0.28, 0.14, 0.56]) { c.strokeStyle = "rgba(48,30,16,.55)"; c.lineWidth = 1.3; c.beginPath(); half.forEach(([y, w], i) => (i ? c.lineTo(k * w, y) : c.moveTo(k * w, y))); c.stroke(); c.strokeStyle = "rgba(255,236,200,.4)"; c.lineWidth = 0.9; c.beginPath(); half.forEach(([y, w], i) => (i ? c.lineTo(k * w + 1.5, y) : c.moveTo(k * w + 1.5, y))); c.stroke(); }
    c.restore();
    pg(c, "#6f6555", [-16, 0, 16, 0, 12, 4, 7, 2.5, 3, 6, -3, 3, -9, 5, -13, 2.5]); pg(c, "#6f6555", [-16, 64, -12, 59, -6, 61, -1, 57.5, 5, 61, 11, 59, 16, 64]);
    c.restore(); kGround(c);
  },
  flowstone(c) { // squeezed by height over width (1.44 / 1.8): a rocky ledge, and the cream folds of the map icon hanging from it over darker rock to the floor
    c.save(); c.translate(T / 2, 0); c.scale(0.8, 1);
    kPg(c, "#7a6448", [-35, 64, -37, 10, 37, 10, 35, 64], 0);
    for (const [x0, x1, y] of [[-39, -23, 56], [-25, -13, 38], [-15, 6, 64], [4, 15, 43], [13, 30, 59], [28, 39, 35]]) {
      const w = x1 - x0, m = (x0 + x1) / 2, fold = () => { c.beginPath(); c.moveTo(x0, 7); c.lineTo(x1, 7); c.bezierCurveTo(x1 + 1, y * 0.5, x1 - w * 0.16, y * 0.6, x1 - w * 0.12, y - w * 0.45); c.bezierCurveTo(x1 - w * 0.12, y + w * 0.15, x0 + w * 0.12, y + w * 0.15, x0 + w * 0.12, y - w * 0.45); c.bezierCurveTo(x0 + w * 0.16, y * 0.6, x0 - 1, y * 0.4, x0, 7); c.closePath(); };
      KIT.body(c, fold, 3, x0, 7, w, y - 7, "#ecdab0", 0.97, 0.24, T, 1.4, true);
      c.strokeStyle = "#c8933f"; c.lineWidth = Math.min(2.8, w * 0.22); c.beginPath(); c.moveTo(m - 1.5, 12); c.bezierCurveTo(m + w * 0.3, y * 0.4, m - w * 0.3, y * 0.62, m, y - w * 0.4); c.stroke();
      ln(c, "#fff8e2", 1.3, [x0 + w * 0.24, 13, x0 + w * 0.22, y * 0.55]);
      if (y > 50) pg(c, "#dcc696", [x0 - 3, 64, x0 + 2, 58.5, m, 61, x1 - 2, 58.5, x1 + 3, 64]);
    }
    kPg(c, "#8e7656", [-40, 11, -37, 3, -26, 0, -15, 4, -2, 1, 12, 5, 24, 1, 37, 3, 40, 11, 29, 9, 12, 12, -4, 8, -20, 12, -30, 9], 0);
    c.restore(); kGround(c);
  },
  puffballs(c) { // squeezed by height over width (0.54 / 0.92): the fat globes of the map icon on the floor, each with its ragged mouth, and brown dust over the biggest
    c.save(); c.translate(T / 2, 0); c.scale(0.587, 1);
    for (const [x, y, r] of [[-39, 52, 12], [22, 42, 22], [-12, 40, 24], [9, 52, 13], [42, 55, 9]]) {
      kOrb(c, x, y, r, "#cfccc4");
      const p: number[] = []; for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - 1.4, k = i % 2 ? 0.16 : 0.44; p.push(x + Math.cos(a) * r * k, y - r * 0.64 + Math.sin(a) * r * k * 0.62); } pg(c, "#4a3018", p);
      for (const [dx, dy] of [[-0.5, 0], [0.35, 0.25], [0.55, -0.2], [-0.15, 0.42]]) orb(c, x + dx * r, y + dy * r, 1.3, "#8f8a82");
    }
    for (const [x, y, r] of [[-15, 14, 7], [-3, 9, 6], [-24, 9, 5], [3, 17, 4], [-10, 4, 3.5]]) orb(c, x, y, r, "#a8641f");
    for (const [x, y, r] of [[11, 6, 2.6], [-36, 17, 2.8], [16, 14, 1.8], [-30, 3, 1.6]]) orb(c, x, y, r, "#c08440");
    c.restore(); kGround(c);
  },
  egg_sacs(c) { // squeezed by height over width (0.72 / 0.92): three pointed white sacs speckled violet, tied to the floor by silk
    c.save(); c.translate(T / 2, 0); c.scale(0.78, 1);
    for (const p of [[-18, 26, -40, 63], [-14, 20, -28, 2], [13, 8, 40, 63], [15, 10, 30, 1], [-4, 46, -22, 64], [6, 46, 24, 64], [-22, 38, -41, 32], [23, 32, 41, 22]]) ln(c, "#f4f2f8", 1.5, p);
    for (const [x, y, rx, ry, a] of [[-12, 39, 13, 23, -0.12], [12, 33, 14, 29, 0.05], [-1, 49, 12, 15, 0.16]]) { // upright and crowded, the right one the tallest, as in Bird's-eye
      c.save(); c.translate(x, y); c.rotate(a);
      const sac = () => { c.beginPath(); c.moveTo(0, -ry); c.bezierCurveTo(rx * 0.6, -ry * 0.85, rx, -ry * 0.35, rx, ry * 0.2); c.bezierCurveTo(rx, ry * 0.74, rx * 0.55, ry, 0, ry); c.bezierCurveTo(-rx * 0.55, ry, -rx, ry * 0.74, -rx, ry * 0.2); c.bezierCurveTo(-rx, -ry * 0.35, -rx * 0.6, -ry * 0.85, 0, -ry); c.closePath(); };
      KIT.body(c, sac, 1, -rx, -ry, rx * 2, ry * 2, "#ebe6f4", 0.4, 0.92, T, 1.1, true);
      for (const [dx, dy, r] of [[-0.32, 0.02, 2.6], [0.38, 0.28, 2.1], [0.08, -0.36, 1.7], [-0.08, 0.56, 1.6]]) orb(c, dx * rx, dy * ry, r, "#6d3f94");
      c.restore();
    }
    c.restore(); kGround(c);
  },
  cocoon(c) { // squeezed by height over width (0.9 / 0.92): the long wound bundle of the map icon standing on its point, with the silk that holds it
    c.save(); c.translate(T / 2, 0); c.scale(0.978, 1);
    for (const p of [[-10, 9, -31, 63], [10, 9, 31, 63], [-11, 46, -25, 63], [-4, 58, -13, 64], [11, 46, 25, 63], [4, 58, 13, 64]]) ln(c, "#f4f2f8", 1.3, p);
    const body = [0, 1, 7, 2.5, 11.5, 7, 12.5, 12, 12, 17, 11.5, 20.5, 14, 24, 16.5, 32, 14.5, 42, 9, 53, 3, 61, 0, 63, -3, 61, -9, 53, -14.5, 42, -16.5, 32, -14, 24, -11.5, 20.5, -12, 17, -12.5, 12, -11.5, 7, -7, 2.5];
    kPg(c, "#d9ccaa", body, 3);
    c.save(); c.beginPath(); c.moveTo(body[0], body[1]); for (let i = 2; i < body.length; i += 2) c.lineTo(body[i], body[i + 1]); c.closePath(); c.clip();
    for (const [y0, y1] of [[5, 13], [17, 9], [26, 36], [38, 27], [34, 46], [50, 40], [49, 59]]) { ln(c, "#fbf6e4", 3, [-22, y0 - 2.4, 22, y1 - 2.4]); ln(c, "#7a6c50", 1.6, [-22, y0, 22, y1]); }
    c.restore(); c.restore(); kGround(c);
  },
  snow_house(c) { // squeezed by height over width (1.26 / 1.84, the width of a piece of 2 by 2): the dome of cut blocks, its low tunnel to the front, the dark door and the hide rolled over it
    const seam = "#5b7ba8"; c.save(); c.translate(T / 2, 0); c.scale(0.7, 1);
    const dome = () => { c.beginPath(); c.moveTo(-44, 64); c.bezierCurveTo(-46, 26, -28, 2, 0, 2); c.bezierCurveTo(28, 2, 46, 26, 44, 64); c.closePath(); };
    snowShape(c, dome, -7);
    for (const p of [[-42, 34, -24, 38, 0, 40, 24, 38, 42, 34], [-30, 14, -16, 18, 0, 19, 16, 18, 30, 14], [-44, 52, -24, 55, 0, 56, 24, 55, 44, 52]]) ln(c, seam, 1.6, p);
    for (const [x0, y0, x1, y1] of [[0, 3, 0, 19], [-19, 18, -23, 38], [19, 18, 23, 38], [-34, 37, -36, 54], [34, 37, 36, 54], [0, 19, 0, 30], [-27, 55, -28, 64], [27, 55, 28, 64]]) ln(c, seam, 1.6, [x0, y0, x1, y1]);
    const tunnel = () => { c.beginPath(); c.moveTo(-23, 64); c.lineTo(-23, 46); c.bezierCurveTo(-23, 24, 23, 24, 23, 46); c.lineTo(23, 64); c.closePath(); };
    snowShape(c, tunnel, -5);
    c.fillStyle = "#10182a"; c.beginPath(); c.moveTo(-14, 64); c.lineTo(-14, 49); c.bezierCurveTo(-14, 35, 14, 35, 14, 49); c.lineTo(14, 64); c.closePath(); c.fill();
    kBox(c, -17, 37, 34, 8, "#8a4a26", 2); for (const x of [-8, 8]) ln(c, "#e8cf9a", 1.8, [x, 36.5, x, 45.5]); // the hide, rolled up over the door
    c.restore(); kGround(c);
  },
  snow_wall(c) { // squeezed by height over width (0.81 / 1.8): two courses of cut blocks of snow whose joints do not line up, the ends standing forward, and the wooden shovel
    const seam = "#44689e"; c.save(); c.translate(T / 2, 0); c.scale(0.45, 1);
    const wall = () => { c.beginPath(); c.moveTo(-68, 64); c.lineTo(-68, 4); c.quadraticCurveTo(0, 18, 68, 4); c.lineTo(68, 64); c.closePath(); };
    snowShape(c, wall, -5);
    c.fillStyle = "#b7cdea"; c.beginPath(); c.moveTo(-68, 13); c.quadraticCurveTo(0, 27, 68, 13); c.lineTo(68, 64); c.lineTo(-68, 64); c.closePath(); c.fill(); // the blue face under the pale top
    ln(c, seam, 2.2, [-68, 13, -46, 16.5, -23, 19, 0, 20, 23, 19, 46, 16.5, 68, 13]);
    ln(c, seam, 2.2, [-68, 38, -46, 40, -23, 42, 0, 43, 23, 42, 46, 40, 68, 38]);
    for (const x of [-34, 0, 34]) ln(c, seam, 3.5, [x, 19, x, 42]);
    for (const x of [-51, -17, 17, 51]) ln(c, seam, 3.5, [x, 41, x, 64]);
    for (const x of [-30, 6, 40]) ln(c, seam, 3, [x, 8, x + 3, 19]);
    c.strokeStyle = "#3f5f92"; c.lineWidth = 3; wall(); c.stroke();
    ln(c, "#4c2f16", 9, [40, 21, 20, 56]); ln(c, K.wood, 5, [40, 21, 20, 56]); ln(c, "#4c2f16", 7, [33, 18, 49, 25]); ln(c, K.wood, 4, [34, 18.5, 48, 24.5]); // the shovel, leaning
    kPg(c, K.wood, [5, 52, 29, 49, 33, 62, 9, 64]); ln(c, "#4c2f16", 2.5, [5, 52, 29, 49, 33, 62, 9, 64, 5, 52]);
    c.restore(); kGround(c);
  },
  sled(c) { // squeezed by height over width (0.45 / 1.5, the sled's own width in Walk): seen from the side, a little from above. Two long runners curl up at the front, to the right, and the deck carries the rolled blanket and the load roped down
    const wood = "#7a4a22", rim = "#3a2410"; c.save(); c.translate(T / 2, 0); c.scale(0.3, 1);
    /** A runner from the back to its curl at the front, raised by dy for the far one. */
    const runner = (dx: number, dy: number, k: string) => {
      const run = () => { c.beginPath(); c.moveTo(-100 + dx, 59 + dy); c.lineTo(52 + dx, 59 + dy); c.bezierCurveTo(82 + dx, 59 + dy, 98 + dx, 48 + dy, 98 + dx, 28 + dy); c.bezierCurveTo(98 + dx, 14 + dy, 78 + dx, 12 + dy, 74 + dx, 22 + dy); };
      c.lineCap = "round"; c.lineJoin = "round"; c.strokeStyle = rim; c.lineWidth = 10; run(); c.stroke(); c.strokeStyle = k; c.lineWidth = 6.5; run(); c.stroke();
    };
    runner(8, -14, "#5f3a1c"); // the far runner
    for (const x of [-88, -36, 18]) kBox(c, x, 42, 17, 17, K.woodD, 3); // the posts under the deck
    kBox(c, -100, 37, 172, 9, K.wood, 2); // the deck
    kPg(c, "#c09455", [-20, 38, -18, 22, -2, 13, 30, 11, 56, 18, 66, 30, 68, 38], 1); // the load
    for (const [x, top] of [[4, 13], [36, 12]]) { ln(c, "#6b4f22", 9, [x, 39, x - 4, 25, x + 2, top]); ln(c, "#efdcae", 6, [x, 39, x - 4, 25, x + 2, top]); } // the ropes over the load
    const roll = () => { c.beginPath(); c.moveTo(-86, 17); c.lineTo(-44, 17); c.bezierCurveTo(-30, 17, -30, 37, -44, 37); c.lineTo(-86, 37); c.bezierCurveTo(-100, 37, -100, 17, -86, 17); c.closePath(); };
    c.fillStyle = "#8d3b30"; roll(); c.fill(); c.strokeStyle = "#3f1a15"; c.lineWidth = 2.5; roll(); c.stroke(); // the rolled blanket
    orb(c, -44, 27, 8, "#c0695a"); orb(c, -44, 27, 3.5, "#5f261f"); // the turns of the blanket, seen at its end
    for (const x of [-82, -64]) ln(c, "#efdcae", 6, [x, 17.5, x, 36.5]); // and its straps
    runner(0, 0, wood); // the near runner
    ln(c, "#8a6a34", 6, [88, 16, 102, 34, 100, 52]); ln(c, "#d2b476", 3.5, [88, 16, 102, 34, 100, 52]); // the tow rope
    c.restore(); kGround(c);
  },
  hide_rack(c) { // squeezed by height over width (1.26 / 1.8): two posts and two poles, and the pelt laced between them with its four legs spread
    c.save(); c.translate(T / 2, 0); c.scale(0.7, 1);
    for (const x of [-44, 37]) kBox(c, x, 0, 7, 64, K.woodD, 3);
    kBox(c, -45, 3, 90, 6, K.wood, 2); kBox(c, -44, 50, 88, 6, K.wood, 2);
    for (const p of [[-33, 12, -39, 6], [33, 12, 39, 6], [-29, 46, -39, 53], [29, 46, 39, 53], [0, 13, 0, 7], [-22, 29, -39, 29], [22, 29, 39, 29], [0, 47, 0, 52]]) ln(c, "#5f3d1d", 1.8, p);
    const pelt = [-34, 11, -23, 17, -14, 14, -6, 16, -4, 10, 4, 10, 6, 16, 14, 14, 23, 17, 34, 11, 29, 22, 23, 27, 25, 34, 31, 47, 21, 41, 10, 41, 3, 45, 0, 49, -3, 45, -10, 41, -21, 41, -31, 47, -25, 34, -23, 27, -29, 22];
    kPg(c, "#a65f33", pelt, 1);
    pg(c, "#70401f", [-16, 27, -7, 24, 7, 24, 18, 28, 7, 33, -7, 33]);
    ln(c, "#4a2710", 1.5, pelt.concat(pelt.slice(0, 2)));
    c.restore(); kGround(c);
  },
  frozen_figure(c) { // squeezed by height over width (1.44 / 0.92): sunk on their heels, the hood bowed low, the arms wrapped round, frost on hood and shoulders, the staff beside them
    const rime = "#f7fbff", edge = "#22304a"; c.save(); c.translate(T / 2, 0); c.scale(1.565, 1);
    ln(c, "#4c2f16", 4.2, [17, 2, 17, 64]); ln(c, K.wood, 2.4, [17, 2, 17, 64]);
    // wide at the shoulders, drawn in below them and spreading again over the knees on the floor
    const cloak = () => { c.beginPath(); c.moveTo(-7, 24); c.quadraticCurveTo(-18, 27, -17, 38); c.quadraticCurveTo(-13, 46, -15, 50); c.quadraticCurveTo(-21, 56, -19, 64); c.lineTo(18, 64); c.quadraticCurveTo(20, 56, 14, 50); c.quadraticCurveTo(12, 46, 16, 38); c.quadraticCurveTo(17, 27, 6, 24); c.closePath(); };
    KIT.body(c, cloak, 3, -20, 24, 39, 40, "#4a6189", 0.97, 0.24, T, 1.1, true);
    c.strokeStyle = edge; c.lineWidth = 1.2; cloak(); c.stroke();
    ln(c, "#2c3b58", 2.2, [-1, 48, -2, 63]); ln(c, "#7890b8", 1.6, [-13, 55, -8, 52, -3, 56]); ln(c, "#7890b8", 1.6, [1, 56, 7, 52, 12, 55]); // the fold between the knees, and their tops
    ln(c, edge, 9, [-13, 36, -5, 45, 8, 44]); ln(c, "#6783b0", 6.6, [-13, 36, -5, 45, 8, 44]); ln(c, edge, 1.2, [3, 41, 8, 46]); // the arms, wrapped round, the hands tucked away
    // the hood hangs forward: its brim is low, so only the fold under it is dark, and no face shows
    const hood = () => { c.beginPath(); c.moveTo(-10.5, 25); c.bezierCurveTo(-11.5, 11, -6, 2, 1, 1); c.bezierCurveTo(7, 3, 11, 12, 10.5, 25); c.quadraticCurveTo(6, 33, 0, 37); c.quadraticCurveTo(-6, 33, -10.5, 25); c.closePath(); };
    KIT.body(c, hood, 1, -11, 1, 22, 36, "#5c769f", 0.4, 0.92, T, 1.1, true);
    c.strokeStyle = edge; c.lineWidth = 1.2; hood(); c.stroke();
    ln(c, "#2c3b58", 2.2, [-6, 28, 0, 33, 6, 28]);
    const patch = (p: () => void) => { c.fillStyle = rime; p(); c.fill(); };
    patch(() => { c.beginPath(); c.moveTo(-8, 13); c.bezierCurveTo(-6, 3, -2, 1, 1, 1); c.bezierCurveTo(5, 2, 8, 6, 9, 13); c.quadraticCurveTo(5, 9, 3, 14); c.quadraticCurveTo(0, 8, -3, 15); c.quadraticCurveTo(-5, 10, -8, 13); c.closePath(); });
    for (const s of [-1, 1]) patch(() => { c.beginPath(); c.moveTo(s * 17, 37); c.quadraticCurveTo(s * 17, 27, s * 8, 25); c.quadraticCurveTo(s * 10, 30, s * 13, 30); c.quadraticCurveTo(s * 13, 34, s * 17, 37); c.closePath(); }); // on the shoulders
    for (const [x, y, len] of [[-15, 34, 8], [14, 34, 6], [-8, 45, 6]]) pg(c, rime, [x - 2.2, y, x + 2.2, y, x, y + len]); // icicles
    patch(() => { c.beginPath(); c.moveTo(-20, 64); c.quadraticCurveTo(-14, 56, -7, 62); c.quadraticCurveTo(-4, 60, 0, 64); c.closePath(); });
    patch(() => { c.beginPath(); c.moveTo(6, 64); c.quadraticCurveTo(12, 57, 19, 64); c.closePath(); });
    c.restore(); kGround(c);
  },
  woodpile(c) { // squeezed by height over width (0.72 / 1.8): two rows of split logs, their pale ends to the front, under the lumpy cap of snow
    const bark = "#4c2f16", pale = "#e8bd77", grain = "#7a4c20"; c.save(); c.translate(T / 2, 0); c.scale(0.4, 1);
    kBox(c, -76, 18, 152, 46, bark);
    for (const [y, x, half, turn] of [[26, -48, 1, 0], [26, -16, 0, 0.4], [26, 16, 1, 0], [26, 48, 0, 2.2], [49, -63, 0, 1.2], [49, -31, 1, 0], [49, 1, 0, -0.7], [49, 33, 1, 0], [49, 64, 0, 2.9]]) {
      const end = (r: number) => { c.beginPath(); if (half) { c.arc(x, y + 6, r, Math.PI, 0); c.closePath(); } else c.arc(x, y, r, 0, 7); };
      c.fillStyle = bark; end(16); c.fill(); c.strokeStyle = "#2b1a0b"; c.lineWidth = 2; end(16); c.stroke();
      KIT.body(c, () => end(12), half ? 2 : 1, x - 12, y - (half ? 6 : 12), 24, half ? 12 : 24, pale, 0.4, 0.92, T, 0, true);
      const hy = half ? y + 4 : y; for (const a of half ? [-1.2, -2.2] : [turn, turn + 2.2, turn + 4.1]) ln(c, grain, 2, [x, hy, x + Math.cos(a) * 8, hy + Math.sin(a) * 8]);
    }
    const cap = () => { c.beginPath(); c.moveTo(-79, 17); c.quadraticCurveTo(-76, 7, -62, 5); c.quadraticCurveTo(-48, -1, -28, 5); c.quadraticCurveTo(-8, -3, 12, 4); c.quadraticCurveTo(34, -2, 50, 5); c.quadraticCurveTo(72, 3, 79, 17); c.quadraticCurveTo(66, 22, 54, 15); c.quadraticCurveTo(38, 23, 22, 15); c.quadraticCurveTo(4, 22, -12, 15); c.quadraticCurveTo(-30, 23, -46, 15); c.quadraticCurveTo(-64, 23, -79, 17); c.closePath(); };
    snowShape(c, cap, -3);
    c.restore(); kGround(c);
  },
  // ---- end #46
};
Object.setPrototypeOf(SPRITES, null); // a file can name any word as a kind, so no table looked up by kind has a prototype
/* Creatures (#37): the body shape's drawing from Render2D.kit.FIGS, drawn on the 64-unit grid T like every sprite, so it is correct at 64 and 128 px.
   The drawing is squeezed across by a = height / width of the billboard (see sprite3d.w), so that stretching the square texture to the billboard gives it back its true
   proportions; a figure must stay within +-32 / a units of the centre line. A flyer hovers, so it skips the ground contact. */
const spritePainter = (c: Ctx, paper?: boolean): Painter => ({
  paper,
  box: (x, y, w, h, k, f) => kBox(c, x, y, w, h, k, f),
  cyl: (x, y, w, h, k) => kb(c, 2, x, y, w, h, k, () => KIT.roundPath(c, x, y, w, h, Math.min(w, h) / 2), 0.97, 0.24),
  orb: (x, y, r, k) => kOrb(c, x, y, r, k),
  pg: (p, k, f) => kPg(c, k, p, f),
  bar(x1, y1, x2, y2, w, k) { // a slanted limb or shaft: a round-capped stroke, with a lit edge on the lamp side and a shaded one away from it
    const dx = x2 - x1, dy = y2 - y1, n = Math.hypot(dx, dy) || 1; let nx = -dy / n, ny = dx / n;
    if (nx * -0.4 + ny * -0.92 < 0) { nx = -nx; ny = -ny; }
    const R = KIT.ramp(k), line = (o: number, lw: number, s: string) => { c.strokeStyle = s; c.lineWidth = lw; c.beginPath(); c.moveTo(x1 + nx * o, y1 + ny * o); c.lineTo(x2 + nx * o, y2 + ny * o); c.stroke(); };
    c.save(); c.lineCap = "round"; line(0, w + 1.6, R[4]); line(0, w, k); line(-w * 0.24, w * 0.34, R[3]); line(w * 0.2, w * 0.3, R[0]); c.restore();
  },
  dot: (x, y, r, k) => orb(c, x, y, r, k),
});
/** The creature drawings as a paper standee takes them: without the marks that would sit on its fold line. */
const PAPER_SPRITES: Record<string, TexFn> = Object.create(null);
for (const e of CATALOG) if (e.creature) {
  const draw = (paper: boolean): TexFn => (c) => {
    const a = e.sprite3d.height * WALL_H / e.sprite3d.w!; // a creature's sprite3d always has w
    c.save(); c.translate(T / 2, 0); c.scale(a, 1);
    KIT.FIGS[e.creature!.shape](spritePainter(c, paper), e.creature!); // the loop only reaches entries that have a creature
    c.restore(); if (e.creature!.shape !== "flyer") kGround(c);
  };
  SPRITES[e.typeId] = draw(false); PAPER_SPRITES[e.typeId] = draw(true);
}

/** An object's drawing in the colours of its choice (src/core/variants.ts). */
const paintSprite = (draw: TexFn, v: Variant | null): TexFn => (v ? (c, h) => repaint(K, v, (hex) => hex, () => draw(c, h)) : draw);

export { SPRITES, PAPER_SPRITES, paintSprite, pg };
