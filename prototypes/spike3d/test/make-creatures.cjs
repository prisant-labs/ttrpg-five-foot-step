// Writes test/out/creatures.handoff.json (not committed): the creature fixture for the standees (#37 part 4), built the way the editor builds a handoff.
// The editor itself (the Vite build in dist/, from npm run build at the repo root) makes the map and calls UI.handoff3d(), and this script saves what that put in
// localStorage "gridwalk.handoff3d": { at, level, json, creatures }. The map holds 30 creatures of 14 types in a 30 by 22 stone room, every size from Tiny to Gargantuan, all three sides,
// one hovering (the catalog has no flyer yet, so the kobold's sprite3d.lift is set in the page, as the editor's own creature test does), and several in front of a wall: along the north wall
// (the camera at yaw pi/2 looks at them from the south), and along a partition at y = 12. test/effects.cjs section 9 and the picture script read the file; the plain map is its json.
// From the repo root: npm run build; then from this folder: node test/make-creatures.cjs
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const root = __dirname.replace(/[\\/]test$/, '');
/** Serves the Vite build (dist/, from npm run build at the repo root) at http://five.test/, because the editor hands over only off file: and its module script cannot load from file:. */
const DIST = path.resolve(root, '..', '..', 'dist'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const serveDist = (route) => {
  const p = new URL(route.request().url()).pathname, file = path.join(DIST, p === '/' || p === '/gridwalk.html' ? 'index.html' : p.slice(1));
  if (!file.startsWith(DIST) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({ status: 404, body: '' });
  return route.fulfill({ path: file, contentType: MIME[path.extname(file)] || 'application/octet-stream' });
};
if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.error('dist/index.html is missing: run npm run build at the repo root first'); process.exit(1); }
// [type, x, y, side]: foe is the default side and is not written
const PLACE = [
  ['rat', 1, 0, 'foe'], ['goblin', 3, 0, 'ally'], ['kobold', 5, 0, 'neutral'], ['orc', 7, 0, 'foe'], ['skeleton', 9, 0, 'ally'], ['wolf', 11, 0, 'neutral'], ['giant_poisonous_snake', 13, 0, 'foe'],
  ['ogre', 15, 0, 'foe'], ['brown_bear', 18, 0, 'ally'], ['gelatinous_cube', 21, 0, 'neutral'], ['troll', 24, 0, 'foe'], ['hill_giant', 27, 0, 'ally'],
  ['purple_worm', 2, 4, 'foe'], ['stone_giant', 8, 4, 'neutral'],
  ['goblin', 2, 12, 'foe'], ['orc', 4, 12, 'ally'], ['ogre', 7, 12, 'neutral'], ['hill_giant', 11, 12, 'foe'], ['purple_worm', 16, 12, 'ally'],
  ['goblin', 3, 18, 'foe'], ['goblin', 4, 18, 'ally'], ['goblin', 5, 18, 'neutral'], ['orc', 7, 18, 'foe'], ['orc', 8, 18, 'ally'], ['orc', 9, 18, 'neutral'],
  ['skeleton', 11, 18, 'foe'], ['skeleton', 12, 18, 'foe'], ['wolf', 14, 18, 'ally'], ['wolf', 15, 18, 'foe'], ['rat', 17, 18, 'neutral'],
];
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] }); // Playwright's own Chromium, never Edge
  try {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } });
    await ctx.route('http://five.test/**', serveDist); // the editor hands over only off file:
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('http://five.test/gridwalk.html'); await page.waitForTimeout(400); await page.click('#new-create');
    // Two maps. The first is the 30 by 22 room above. The second (creatures-wall.handoff.json) is a 20 by 12 room for what a standee can run into: a row of tall props along y = 1 with an orc in the
    // cell just south of each (the camera at yaw pi/2 looks north, so the orc leans back into the prop), orcs and wolves against the west and east walls, and a row of connectors (the stairs up,
    // the spiral stairs and the portal, on y = 8 to 9) with an orc on each of their four sides, the east and west ones beside the stairs' high end.
    const WALLROOM = [['wardrobe', 2, 1], ['bookshelf', 5, 1], ['statue', 8, 1], ['pillar', 11, 1], ['tree', 14, 1], ['barrel', 17, 1]], WALLPLACE = [['orc', 0, 6, 'foe'], ['wolf', 0, 8, 'ally'], ['orc', 19, 6, 'foe'], ['wolf', 19, 8, 'neutral'], ['orc', 9, 6, 'foe']];
    const CONNROOM = [['stairs_up', 4, 8], ['spiral_stairs', 10, 9], ['portal', 15, 9]];
    fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
    for (const [file, W, H, place, props, partition, conn] of [['creatures', 30, 22, PLACE, [], true, []], ['creatures-wall', 20, 12, WALLPLACE, WALLROOM, false, CONNROOM]]) {
      const out = await page.evaluate(([W, H, place, props, partition, conn]) => {
        const { Model, Editor, UI } = Gridwalk, m = Model.makeMap({ settingId: 'dungeon', width: W, height: H }), L = m.levels[0];
        for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) L.cells[y][x] = Model.makeCell('stone');
        L.objects.length = 0;
        if (partition) for (let x = 0; x < 24; x++) L.edges.push({ x, y: 12, side: 'n', type: 'wall', state: null, variant: null }); // a partition with a gap at the east end
        for (const [t, x, y] of props) { const o = Model.makeObject(t, x, y); L.objects.push(o); place.push(['orc', x, y + o.h, ['foe', 'ally', 'neutral'][L.objects.length % 3]]); } // an orc in the cell just south of each prop
        for (const [t, x, y] of conn) { const o = Model.makeObject(t, x, y); L.objects.push(o); for (const [ox, oy] of [[x, y + o.h], [x, y - 1], [x + o.w, y], [x - 1, y]]) place.push(['orc', ox, oy, 'foe']); } // an orc south, north, east and west of each connector
        const n = {};
        for (const [t, x, y, side] of place) { const o = Model.makeObject(t, x, y), e = Model.CATALOG_BY_ID[t]; n[t] = (n[t] || 0) + 1; o.props.label = e.name + ' ' + n[t]; if (side !== 'foe') o.props.side = side; L.objects.push(o); }
        Model.CATALOG_BY_ID.kobold.sprite3d.lift = 0.25; // a flyer: the catalog has none yet, so one entry hovers (as the editor's creature test does for the goblin)
        Editor.setMap(m);
        return { ok: UI.handoff3d(), raw: localStorage.getItem('gridwalk.handoff3d') };
      }, [W, H, place, props, partition, conn]);
      if (!out.ok || errors.length) throw new Error('handoff failed ' + JSON.stringify({ ok: out.ok, errors }));
      fs.writeFileSync(path.join(__dirname, 'out', file + '.handoff.json'), out.raw);
      const j = JSON.parse(out.raw), cr = j.creatures, bytes = JSON.stringify(cr).length;
      console.log('wrote test/out/' + file + '.handoff.json: ' + JSON.parse(j.json).levels[0].objects.filter((o) => cr[o.typeId]).length + ' creatures, ' + Object.keys(cr).length + ' types, creatures field ' + bytes + ' bytes, whole handoff ' + out.raw.length + ' bytes');
    }
  } finally { await browser.close(); }
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
