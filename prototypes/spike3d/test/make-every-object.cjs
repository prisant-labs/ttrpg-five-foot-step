// Writes test/out/every-object.json (not committed; the site build copies maps/, and this map is large): one of every object in the editor's catalog, each in its own 4 by 4 slot, plus every door stamp.
// Run from this folder: node test/make-every-object.cjs <catalog.json>. The catalog file is the output of the inventory script
// (an array of { id, category, w, h }); with no argument the script reads it from the editor's model module directly: src/core/model.ts once stage R1.6 has
// converted it (its types stripped by Node's module.stripTypeScriptTypes), otherwise src/core/model.js.
// Creatures (#37) are left out until the viewer has a creature fixture of its own: their 4 by 4 slots would let Huge and Gargantuan plates overlap.
// The map follows the editor's schema v2 so the page loads it like any saved map. test/every-object.cjs photographs it.
const fs = require('fs'), path = require('path'), vm = require('vm');
function catalog() {
  if (process.argv[2]) return JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const ctx = { console, window: {}, globalThis: {} }; vm.createContext(ctx);
  const base = path.join(__dirname, '..', '..', '..', 'src', 'core', 'model');
  const text = fs.existsSync(base + '.ts') ? require('node:module').stripTypeScriptTypes(fs.readFileSync(base + '.ts', 'utf8'), { mode: 'strip' }) : fs.readFileSync(base + '.js', 'utf8');
  vm.runInContext(text.replace(/\nexport \{[^}]*\};\s*$/, '\n') + '\n;globalThis.__C = CATALOG;', ctx);
  return ctx.globalThis.__C.map((e) => ({ id: e.typeId, category: e.category, w: e.footprint[0], h: e.footprint[1], edge: e.edge || null }));
}
const cat = catalog(), things = cat.filter((e) => e.category !== 'door' && e.category !== 'creature'), doors = cat.filter((e) => e.category === 'door');
const COLS = 12, SLOT = 4, rows = Math.ceil(things.length / COLS), W = COLS * SLOT, H = (rows + 1) * SLOT;
const cells = Array.from({ length: H }, () => Array.from({ length: W }, () => ({ terrainId: 'stone', passable: true, difficult: false, note: '' })));
const objects = [], edges = [], slots = {};
things.forEach((e, i) => {
  const sx = (i % COLS) * SLOT, sy = Math.floor(i / COLS) * SLOT, x = sx + 1, y = sy + 1;
  objects.push({ id: 'obj_all_' + i, typeId: e.id, x, y, rotation: 0, w: e.w, h: e.h, props: { locked: false, trapDC: null, label: '', linkedLevelId: null, linkedObjectId: null } });
  slots[e.id] = { x: x + e.w / 2, z: y + e.h / 2, w: e.w, h: e.h };
});
doors.forEach((e, i) => { // the door row: a wall line with the door stamp set into it, one per slot
  const x = i * SLOT + 1, y = rows * SLOT + 2, ed = e.edge || { type: 'door', variant: 'wood', state: 'closed' };
  for (const dx of [0, 2]) edges.push({ x: x + dx, y, side: 'n', type: 'wall', state: null, variant: null });
  edges.push({ x: x + 1, y, side: 'n', type: ed.type, state: ed.state, variant: ed.variant });
  slots[e.id] = { x: x + 1.5, z: y, w: 3, h: 1 };
});
const map = { schemaVersion: 2, id: 'map_every_object', name: 'Every object', settingId: 'town', gridFeetPerCell: 5, seed: 'every-object',
  levels: [{ id: 'lvl_every_0', name: 'Every object', elevation: 0, width: W, height: H, cells, edges, objects, lighting: { ambient: null, fogColor: null, fogDensity: null, openSky: null } }] };
fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'out', 'every-object.json'), JSON.stringify(map) + '\n');
fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'out', 'every-object.slots.json'), JSON.stringify(slots) + '\n');
console.log('wrote test/out/every-object.json:', things.length, 'objects,', doors.length, 'door stamps,', W + ' by ' + H + ' cells');
