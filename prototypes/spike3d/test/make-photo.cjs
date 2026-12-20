// Run after npm run build (at the repo root) and make-every-object.cjs. Every fixture uses the real editor hand-over.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const out = path.join(__dirname, 'out');
/** Serves the Vite build (dist/, from npm run build at the repo root) at http://five.test/, because the editor hands over only off file: and its module script cannot load from file:. */
const DIST = path.resolve(__dirname, '../../../dist'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const serveDist = (route) => {
  const p = new URL(route.request().url()).pathname, file = path.join(DIST, p === '/' || p === '/gridwalk.html' ? 'index.html' : p.slice(1));
  if (!file.startsWith(DIST) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({ status: 404, body: '' });
  return route.fulfill({ path: file, contentType: MIME[path.extname(file)] || 'application/octet-stream' });
};
async function main() {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ reducedMotion: 'no-preference' });
    await page.route('http://five.test/**', serveDist);
    await page.goto('http://five.test/'); await page.click('#new-create');
    async function save(name) {
      const hand = await page.evaluate(() => {
        if (!Gridwalk.UI.handoff3d()) throw Error('Editor refused hand-over');
        return localStorage.getItem('gridwalk.handoff3d');
      });
      assert.ok(JSON.parse(hand).player, name + ' has no Player copy');
      fs.writeFileSync(path.join(out, name + '.handoff.json'), hand);
      console.log('Wrote ' + name + ' with a Player copy');
    }
    for (const name of ['spoiler', 'clean', 'clean-one']) {
      await page.evaluate(name => {
        const { Model: M, Editor } = Gridwalk, secret = name === 'spoiler';
        const m = M.makeMap({ settingId: 'dungeon', name: secret ? 'SPOILER CITADEL' : 'Hall', width: 14, height: 12 });
        const upper = m.levels[0], lower = M.makeLevel({ width: 19, height: 15, elevation: -15 });
        upper.name = secret ? 'SPOILER VAULT' : 'Hall'; lower.name = secret ? 'SPOILER CELLAR' : 'Cellar';
        if (name !== 'clean-one') m.levels.push(lower);
        for (const lv of m.levels) for (const row of lv.cells) for (let x = 0; x < row.length; x++) row[x] = M.makeCell('stone');
        // Three by three in the northwest corner. Both lists have exactly the same edge order.
        const edge = (x, y, side, type, state = null, variant = null) => ({ x, y, side, type, state, variant });
        for (let i = 0; i < 3; i++) {
          upper.edges.push(edge(i, 3, 'n', i === 1 && secret ? 'secret' : 'wall'));
          upper.edges.push(edge(3, i, 'w', 'wall'));
        }
        upper.edges.push(edge(8, 6, 'w', 'door', 'closed', 'double'), edge(8, 8, 'w', 'door', 'locked', 'wood'));
        const chest = M.makeObject('chest', 6, 4);
        upper.objects.push(M.makeObject('player_start', 8, 5), chest, M.makeObject('torch', 5, 5));
        if (secret) {
          upper.cells[4][6].note = 'SPOILER SECRET NOTE'; chest.props.label = 'SPOILER SECRET CHEST';
          for (const [id,x,y] of [['glyph',7,6],['pit',7,3],['spike_trap',7,4],['pressure_plate',7,8],['boss',5,6],['note_pin',9,3],['monster_spawn',9,4],['goblin',6,5],['orc',2,6]]) upper.objects.push(M.makeObject(id,x,y));
          lower.objects.push(M.makeObject('pit',4,4), M.makeObject('goblin',6,6));
        }
        Editor.setMap(m);
      }, name);
      await save(name);
    }
    for (const file of [path.join(out, 'every-object.json'), ...process.argv.slice(2)]) {
      const raw = fs.readFileSync(file, 'utf8');
      assert.ok(await page.evaluate(raw => Gridwalk.IO.loadText(raw, 'fixture'), raw), file);
      await save(path.basename(file, '.json'));
    }
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
