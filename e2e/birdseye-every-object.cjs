// Photographs every catalog object on test/out/every-object.json, one close-up each, so a colour or model change can be compared object by object.
// From the repository root: node prototypes/spike3d/test/make-every-object.cjs and npm run build, then
//   node e2e/birdseye-every-object.cjs <outDir> [page.html] [--style parchment] [--shard k/M]        page.html defaults to the built page; pass a saved copy of an older one-file page to photograph "before".
// --style puts the editor's Style (gridwalk.style) in localStorage, as the editor does: with parchment the page draws the overview in ink (#99), so every object is photographed in ink.
// --shard k/M (k from 1 to M) photographs only the slots whose position i in the slot list has i % M === k - 1, so M runs together photograph every slot once (CI runs three, e2e.yml). The blocks check runs in every shard;
// the floor check runs in shard 1 only. With no --shard the script does everything, as before. A malformed value exits 2.
// Every shot uses Reduce motion, so flames and particles hold one pose and the pictures repeat. Playwright's own Chromium with SwiftShader, never Edge.
const PORT = Number(process.env.FFS_E2E_PORT) || 8125; // set FFS_E2E_PORT to run beside another script
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');
const { guard, assertNone, birdseyeServer } = require('./birdseye-lib/no-external.cjs');
const { heartbeat, counter } = require('./birdseye-lib/progress.cjs');
const SHARD_USAGE = 'Usage: node e2e/birdseye-every-object.cjs <outDir> [page.html] [--style <name>] [--shard k/M]   (k and M positive whole numbers, k at most M)';
const argv = process.argv.slice(2);
let shard = null; // { k, M } or null for a whole run
const shi = argv.indexOf('--shard');
if (shi >= 0) {
  const m = /^([1-9][0-9]*)\/([1-9][0-9]*)$/.exec(argv[shi + 1] || '');
  if (!m || Number(m[1]) > Number(m[2])) { console.error('--shard needs a value k/M, such as 1/3. ' + SHARD_USAGE); process.exit(2); }
  shard = { k: Number(m[1]), M: Number(m[2]) };
  argv.splice(shi, 2); // the value is not the outDir or page.html argument
}
heartbeat('every-object'); // a line every 30 s of silence, so a stall shows in the CI log (the first CI run went 17 minutes without one)
const root = path.resolve(__dirname, '..', 'prototypes', 'spike3d');
const si = argv.indexOf('--style'), style = si >= 0 ? argv[si + 1] : null, pos = argv.filter((a, i) => !(si >= 0 && (i === si || i === si + 1)));
const outDir = path.resolve(pos[0] || path.join(root, 'test', 'out', 'every'));
const pageFile = pos[1] ? path.resolve(pos[1]) : null; // null: the Vite build (dist/birdseye/, npm run build first), whose source is src/birdseye/*.ts (types stripped before the lines are read)
fs.mkdirSync(outDir, { recursive: true });

// Regression check (#157 review): every object that blocks walking in the editor must be in the viewer's BLOCKS, or Bird's-eye Walk lets the walker pass through it.
// It reads CATALOG from src/core/tables/catalog.ts, evaluated with src/core/model.ts (types stripped, imports and exports removed, through readCoreModelText in scripts/lib/source-files.cjs) and the BLOCKS / CONNECTORS / TALL lines from the page being photographed. Runs before the browser starts; a failure exits 1.
function checkBlocks() {
  const vm = require('vm'), html = (pageFile ? fs.readFileSync(pageFile, 'utf8') : fs.readdirSync(path.join(root, '..', '..', 'src', 'birdseye')).filter((f) => f !== 'types.ts').map((f) => require('module').stripTypeScriptTypes(fs.readFileSync(path.join(root, '..', '..', 'src', 'birdseye', f), 'utf8'), { mode: 'strip' })).join('\n')).replace(/^export /gm, '');
  const cx = { console, window: {}, globalThis: {} }; vm.createContext(cx);
  vm.runInContext(require('../scripts/lib/source-files.cjs').readCoreModelText() + '\n;globalThis.__C = CATALOG;', cx);
  const lines = html.split('\n').filter((l) => /^const (BLOCKS|CONNECTORS)\s*= |^\[[^\]]*\]\.forEach\(\(id\) => BLOCKS\.add\(id\)\)|^Object\.assign\(TALL, /.test(l) || /^const TALL\s*= /.test(l));
  const sx = { BLOCKS: null, CONNECTORS: null, TALL: null }; vm.createContext(sx);
  vm.runInContext(lines.join('\n').replace(/^const /gm, 'var ') + '\n;', sx);
  const BLOCKS = sx.BLOCKS, TALL = sx.TALL, cat = cx.globalThis.__C, byId = Object.fromEntries(cat.map((e) => [e.typeId, e]));
  // Objects the editor blocks that the viewer does not, found on main when this check was added. Listed so the check passes today without changing how they behave; remove an id once it is in BLOCKS.
  const EXCEPTIONS = [];
  const missing = cat.filter((e) => e.blocksMovement && e.category !== 'door' && e.category !== 'creature' && !e.connector && !BLOCKS.has(e.typeId) && !EXCEPTIONS.includes(e.typeId)).map((e) => e.typeId);
  const stale = EXCEPTIONS.filter((id) => BLOCKS.has(id));
  // The Sewers pump house (#157): standing pieces need the editor's sprite height in TALL; the flat silt fan keeps its plate and is in neither list.
  const heights = ['sluice_wheel', 'pump_cylinder', 'outfall_pipe'].filter((id) => !(byId[id] && TALL[id] === byId[id].sprite3d.height));
  if (missing.length || stale.length || heights.length) {
    console.error('FAILED viewer/editor mismatch. Blocking in the editor but not in BLOCKS:', JSON.stringify(missing), '| EXCEPTIONS now in BLOCKS:', JSON.stringify(stale), '| TALL differs from sprite3d.height:', JSON.stringify(heights));
    process.exit(1);
  }
  console.log('blocks check ok:', cat.filter((e) => e.blocksMovement).length, 'blocking objects in the editor, all in BLOCKS or a connector; exceptions', EXCEPTIONS.length);
  return cat;
}
const catalog = checkBlocks();
// Floor check (#158 review): every standing model (a billboard in the editor's catalog with a PROPS model) must reach the floor: its
// lowest point no more than 0.02 of a cell above it, or Bird's-eye shows it hovering apart from its contact shadow. FLOATING ids hover
// on purpose and are skipped. A model whose lowest point is below the floor crosses it, so it stands; those are listed for information.
// Models above the floor on purpose.
const OFF_FLOOR_ON_PURPOSE = {
  portal: 'a glowing ring hanging in the air',
  poison_gas: 'a drifting cloud',
  npc: 'its flat ring lies on the marker layer (LAYER.marker, 0.072), above the decals',
  boss: 'its flat ring lies on the marker layer (LAYER.marker, 0.072), above the decals',
  objective: 'its flat ring lies on the marker layer (LAYER.marker, 0.072), above the decals',
};
// Not on purpose: small gaps found when this check was added, left for an art pass. Remove an id once its model reaches the floor.
const KNOWN_GAPS = {
  anchor: '#130; the shank starts 0.04 up, lowest point 0.024',
  bush: '#128; the leaf clumps stop 0.03 short of the floor',
  great_skull: '#149; lowest point 0.033',
  dust_sheet: '#158; the sheet starts 0.04 up',
};
const LISTED = Object.assign({}, OFF_FLOOR_ON_PURPOSE, KNOWN_GAPS);
const standing = catalog.filter((e) => e.sprite3d && e.sprite3d.kind === 'billboard' && e.category !== 'creature').map((e) => [e.typeId, e.footprint[0], e.footprint[1]]);
const allSlots = JSON.parse(fs.readFileSync(path.join(root, 'test', 'out', 'every-object.slots.json'), 'utf8'));
const slots = shard ? Object.fromEntries(Object.entries(allSlots).filter((e, i) => i % shard.M === shard.k - 1)) : allSlots;
if (shard) console.log('shard ' + shard.k + '/' + shard.M + ': photographing ' + Object.keys(slots).length + ' of ' + Object.keys(allSlots).length + ' slots' + (shard.k === 1 ? ', and running the floor check' : ', without the floor check'));
const types = { json: 'application/json', js: 'text/javascript', html: 'text/html' };
const srv = pageFile ? http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]), f = u === '/__page.html' ? pageFile : path.join(root, u);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': types[f.split('.').pop()] || 'text/plain' }); res.end(d); } });
}).listen(PORT) : birdseyeServer(PORT);
// The three-frame wait below is the one call in the loop with no time limit of its own (page.evaluate has none; page.screenshot stops after 30 s). On the first CI run the script went silent
// there for 17 minutes. Now it gives up after FRAME_WAIT_MS, says which object it was on and what the page reported, and exits 1, so a stuck page fails in under a minute with evidence.
const FRAME_WAIT_MS = 45000;
function limited(promise, ms, what) {
  let timer;
  return Promise.race([promise, new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error(what)), ms); })]).finally(() => clearTimeout(timer));
}
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, reducedMotion: 'reduce' }), page = await ctx.newPage(), errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await guard(page);
  if (style) await page.addInitScript((s) => { localStorage.setItem('gridwalk.style', JSON.stringify(s)); }, style);
  await page.goto('http://localhost:' + PORT + '/' + (pageFile ? '__page.html' : '')); await page.waitForTimeout(1000);
  await page.setInputFiles('#file', path.join(root, 'test', 'out', 'every-object.json')); await page.waitForTimeout(2500);
  await page.evaluate(() => { for (const id of ['bar', 'info', 'help']) document.getElementById(id).style.display = 'none'; });
  const tickShot = counter('every-object: photographed', Object.keys(slots).length);
  for (const [id, s] of Object.entries(slots)) {
    await page.evaluate((a) => { const st = Spike.state; st.target.set(a.x, 0.35, a.z); st.yaw = 1.3; st.pitch = 0.9; st.dist = 2.4 + 1.1 * Math.max(a.w, a.h); }, s);
    try {
      await limited(page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))), FRAME_WAIT_MS, 'the page drew no three animation frames in ' + FRAME_WAIT_MS / 1000 + ' s after the camera moved to "' + id + '"');
    } catch (e) {
      const seen = await limited(page.evaluate(() => ({ visibility: document.visibilityState, info: Spike.info() })), 5000, 'the page does not answer at all').catch((x) => x.message);
      console.error('STUCK at "' + id + '": ' + e.message + '. Page state: ' + JSON.stringify(seen));
      throw e;
    }
    await page.screenshot({ path: path.join(outDir, id + '.png'), clip: { x: 460, y: 245, width: 360, height: 270 } });
    tickShot();
  }
  console.log('photographed', Object.keys(slots).length, 'to', outDir, 'style', style, 'ink', await page.evaluate(() => (Spike.ink ? Spike.ink.on : null)), 'calls', await page.evaluate(() => Spike.info().calls), 'errors', JSON.stringify(errors));
  if (!shard || shard.k === 1) { // the floor check runs in a whole run and in shard 1 only
  // Build each standing model alone, after the photographs, and find its lowest vertex.
  // In batches of ten models, so the log shows progress; each model is still built alone and measured the same way.
  const lows = {}, tickLow = counter('every-object: floor check', Math.ceil(standing.length / 10));
  for (let i = 0; i < standing.length; i += 10) {
    Object.assign(lows, await page.evaluate((ids) => {
      const out = {};
      for (const [id, w, h] of ids) { const lo = Spike.floating(id) ? null : Spike.lowest(id, w, h); if (lo !== null) out[id] = +lo.toFixed(3); }
      return out;
    }, standing.slice(i, i + 10)));
    tickLow();
  }
  const off = Object.entries(lows).filter(([id, lo]) => lo > 0.02 && !(id in LISTED));
  const fixed = Object.keys(LISTED).filter((id) => id in lows && lows[id] <= 0.02);
  console.log('floor check:', Object.keys(lows).length, 'standing models measured;', Object.keys(OFF_FLOOR_ON_PURPOSE).length, 'above the floor on purpose,', Object.keys(KNOWN_GAPS).length, 'known gaps; sunk into it:', JSON.stringify(Object.fromEntries(Object.entries(lows).filter(([, lo]) => lo < -0.02))));
  if (off.length || fixed.length) { console.error('FAILED floor check. Lowest point more than 0.02 cell above the floor:', JSON.stringify(Object.fromEntries(off)), '| on the list but now on the floor:', JSON.stringify(fixed)); process.exitCode = 1; }
  }
  assertNone();
  await browser.close(); srv.close();
})().catch((e) => { console.error('FAILED', e); srv.close(); process.exit(1); });
