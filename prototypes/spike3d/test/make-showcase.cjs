// Writes maps/taste-showcase.json: one hall with the ten taste objects spread out, for the art taste round.
// Run from this folder: node test/make-showcase.cjs. The map follows the editor's schema v2 so the page loads it like any saved map.
const fs = require('fs'), path = require('path');
const W = 16, H = 8, GRASS_FROM = 11;
const cell = (x) => ({ terrainId: x >= GRASS_FROM ? 'grass' : 'stone', passable: true, difficult: false, note: '' });
const cells = Array.from({ length: H }, () => Array.from({ length: W }, (_, x) => cell(x)));
const objects = [];
const put = (typeId, x, y, w, h, rotation) => objects.push({ id: 'obj_taste_' + objects.length, typeId, x, y, rotation: rotation || 0, w, h, props: { locked: false, trapDC: null, label: '', linkedLevelId: null, linkedObjectId: null } });
put('bookshelf', 1, 1, 2, 1);
put('table', 1, 4, 2, 1);
put('statue', 4, 1, 1, 1);
put('altar', 4, 4, 2, 1);
put('brazier', 8, 2, 1, 1);
put('chest', 7, 5, 1, 1);
put('barrel', 9, 5, 1, 1);
put('well', 11, 5, 1, 1);
put('tree', 12, 1, 1, 1);
put('boulder', 13, 3, 2, 2);
put('player_start', 7, 6, 1, 1, 90);
const map = { schemaVersion: 2, id: 'map_taste_showcase', name: 'Taste showcase', settingId: 'town', gridFeetPerCell: 5, seed: 'taste-showcase',
  levels: [{ id: 'lvl_taste_0', name: 'Hall and garden', elevation: 0, width: W, height: H, cells, edges: [], objects, lighting: { ambient: null, fogColor: null, fogDensity: null, openSky: null } }] };
fs.writeFileSync(path.join(__dirname, '..', 'maps', 'taste-showcase.json'), JSON.stringify(map, null, 1) + '\n');
console.log('wrote maps/taste-showcase.json with', objects.length, 'objects');
