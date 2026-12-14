// Writes test/out/creatures.handoff.json (not committed): the creature fixture for the standees (#37 part 4), built the way the editor builds a handoff.
// The editor itself (dist-legacy/gridwalk.html, from npm run build-legacy at the repo root) makes the map and calls UI.handoff3d(), and this script saves what that put in
// localStorage "gridwalk.handoff3d": { at, level, json, creatures }. The map holds 30 creatures of 14 types in a 30 by 22 stone room, every size from Tiny to Gargantuan, all three sides,
// one hovering (the catalog has no flyer yet, so the kobold's sprite3d.lift is set in the page, as the editor's own creature test does), and several in front of a wall: along the north wall
// (the camera at yaw pi/2 looks at them from the south), and along a partition at y = 12. test/effects.cjs section 9 and the picture script read the file; the plain map is its json.
// From the repo root: npm run build-legacy; then from this folder: node test/make-creatures.cjs
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const root = __dirname.replace(/[\\/]test$/, ''), FILE = path.resolve(root, '..', '..', 'dist-legacy', 'gridwalk.html');
if (!fs.existsSync(FILE)) { console.error('dist-legacy/gridwalk.html is missing: run npm run build-legacy at the repo root first'); process.exit(1); }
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
    await ctx.route('http://five.test/**', (route) => route.fulfill({ path: FILE, contentType: 'text/html' })); // the editor hands over only off file:
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('http://five.test/gridwalk.html'); await page.waitForTimeout(400); await page.click('#new-create');
    const out = await page.evaluate((place) => {
      const { Model, Editor, UI } = Gridwalk, m = Model.makeMap({ settingId: 'dungeon', width: 30, height: 22 }), L = m.levels[0];
      for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) L.cells[y][x] = Model.makeCell('stone');
      L.objects.length = 0;
      for (let x = 0; x < 24; x++) L.edges.push({ x, y: 12, side: 'n', type: 'wall', state: null, variant: null }); // a partition with a gap at the east end
      const n = {};
      for (const [t, x, y, side] of place) { const o = Model.makeObject(t, x, y), e = Model.CATALOG_BY_ID[t]; n[t] = (n[t] || 0) + 1; o.props.label = e.name + ' ' + n[t]; if (side !== 'foe') o.props.side = side; L.objects.push(o); }
      Model.CATALOG_BY_ID.kobold.sprite3d.lift = 0.25; // a flyer: the catalog has none yet, so one entry hovers (as the editor's creature test does for the goblin)
      Editor.setMap(m);
      return { ok: UI.handoff3d(), raw: localStorage.getItem('gridwalk.handoff3d') };
    }, PLACE);
    if (!out.ok || errors.length) throw new Error('handoff failed ' + JSON.stringify({ ok: out.ok, errors }));
    fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
    fs.writeFileSync(path.join(__dirname, 'out', 'creatures.handoff.json'), out.raw);
    const j = JSON.parse(out.raw), cr = j.creatures, bytes = JSON.stringify(cr).length;
    console.log('wrote test/out/creatures.handoff.json: ' + PLACE.length + ' creatures, ' + Object.keys(cr).length + ' types, creatures field ' + bytes + ' bytes, whole handoff ' + out.raw.length + ' bytes');
  } finally { await browser.close(); }
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
