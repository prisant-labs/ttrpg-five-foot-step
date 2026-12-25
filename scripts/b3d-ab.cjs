// A/B check for Bird's-eye (the 3D page): does a change leave every fixed picture pixel for pixel the same? (Proof B1, stage R1.8, BE0.)
//
// Usage, from the repository root:
//   npm run b3d-ab                          the page as it is in the git ref named in scripts/b3d-ab.baseline ("main" or a commit id) against this checkout's page
//                                           "main" means origin/main, or the local main in a repository that has no origin/main (scripts/lib/baseline-ref.cjs)
//   node scripts/b3d-ab.cjs --ref <ref>     the same, with another branch, tag or commit as the baseline (wins over the file)
//   node scripts/b3d-ab.cjs --self          this checkout's built page against itself, drawn in two separate browsers: the repeatability proof ("the page with itself")
//   node scripts/b3d-ab.cjs --baseline-dir <folder> --candidate-dir <folder> [--baseline-entry <file>] [--candidate-entry <file>]
//                                           two builds as they are. A build is a folder that holds the page (entry default index.html) with everything the page loads.
//   node scripts/b3d-ab.cjs --draw <folder> draw this checkout's built page only (no baseline) and write the sixteen pictures to <folder>/<shot>.png, plus <folder>/draw-calls.json (the draw calls of each shot).
//                                           The folder is emptied first. `npm run e2e:birdseye` uses it to make the pictures that e2e/compare-screenshots.mjs --set birdseye compares with e2e/reference/birdseye/ (R1.8 BE4).
//   add --drift          do not pass or fail on pixels: write, for every shot, the mean absolute colour difference per channel (0 to 255), the percent of pixels differing by more than 8, and the draw calls on each side, to e2e/out/b3d-ab/drift.json and drift.md
//   add --save-shots <folder>  copy each side's pictures to <folder>/before/<shot>.png (the baseline) and <folder>/after/<shot>.png (the candidate)
//   add --keep to leave the pictures in e2e/out/b3d-ab/ (they are always written there; this only stops the run from clearing the folder first)
//
// Which refs can still be the baseline (R1.8 BE4). The `three-r128` package alias is gone from package.json and node_modules, so a ref whose sources import it
// (the refs from the Vite lift, BE1, up to just before the three.js upgrade merged as #245) cannot be built here: the script stops with a message that says so.
// A ref from #245 on builds as before, and so does a ref older than BE1 (the one-file page, which brought its own vendor/three.min.js with it through git archive).
// What "two builds" means here. The baseline is, for a ref that has src/birdseye/, that ref built with Vite in a temporary detached worktree (like scripts/fp-ab.cjs); for an older ref, the old page, prototypes/spike3d/index.html with its vendor/ and maps/, at a git ref (default: main, or the
// commit in scripts/b3d-ab.baseline; the BE0 commit bf944b01 for BE1), taken out with git archive into a temporary folder. The candidate is this checkout's
// Vite build: the whole of dist/ (birdseye/index.html, assets/ and birdseye/maps/) copied to another temporary folder, with the page at birdseye/index.html (stage R1.8
// BE1 moved the page from one static file to ES modules under src/birdseye/). Run `npm run build` first; the script stops if dist/ is older than the sources.
// Each folder is served by e2e/serve.cjs on FFS_E2E_PORT (default 4791) and drawn in its own browser, one after the other. The shots read their maps from this
// checkout (public/birdseye/maps or, at an old ref, prototypes/spike3d/maps), not from the build.
// A folder served by e2e/serve.cjs falls back to the repository's own files for a path the folder does not hold, which would let a build with a missing file
// quietly load the checkout's copy. So every request a page makes is checked against the served folder: a request whose file is not in the folder is an error
// and fails the run (see "request not in the served folder" below), which proves both folders are complete for everything the page loaded.
//
// What it draws. Sixteen fixed shots across five maps (SHOTS below): the showcase map (shadows and particles each on and off, and Walk), thornwood-hollow
// (an orbit view, moving water close up, Walk), and a small fixture made in this file with water, shallows, swamp, lava, a torch and a brazier
// (the water and lava shots, and the ink outline of the Parchment style on the fixture and on thornwood-hollow).
// Three more shots draw the lift (the plan-to-3D rise) on the creatures fixture, at 0.40, 0.80 and 1.15 s, the lift's clock pinned with Spike.lift.at(t). They
// need Reduce motion off, so they are drawn with the page's own animated clock stepped at the one fixed timestamp. They catch a lift that reads a frozen copy
// of its state (the creature standees tilt from the camera during the lift). No map has lava, and Photo mode is not drawn here (birdseye-photo.cjs tests it);
// the lava shots therefore use the fixture. The sixteenth shot (R1.8 BE3) walks up to a torch one cell from a wall in a small room made here: the close point-light case no other shot covered.
//
// How it stays repeatable. Reduce motion is on (the page holds particles, smoke, flames, torch light and the water and lava clock at one fixed time, 6.5).
// requestAnimationFrame is replaced before the page's script runs by a queue this script steps by hand, always at one timestamp (20000), so no frame depends on
// the machine's speed. Math.random is replaced by a seeded generator (mulberry32). Each shot is a new browser context with a fresh storage, the same
// 1280 x 760 window and device pixel ratio 1, and every control is hidden before the picture is taken, so only the 3D canvas is compared.
// Pictures are compared as PNG bytes first (a hash), and a mismatch is then counted pixel by pixel in the browser.
//
// What it does not prove. How the page looks on a real graphics card (it draws with SwiftShader, software rendering), other window sizes, other browsers,
// motion (every shot is a still frame), Photo mode, the editor handoff, or a view nobody pinned.
// It exits 1 on any difference, any page error, any request to another host, or a picture that is blank.
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..');
const { chromium } = require(require.resolve('playwright', { paths: [ROOT] }));
require('../e2e/birdseye-lib/progress.cjs').heartbeat('b3d-ab'); // a line every 30 s of silence, so a stall shows in the CI log
const { resolveBaseline } = require('./lib/baseline-ref.cjs');
const OUT = path.join(ROOT, 'e2e', 'out', 'b3d-ab');
const BASELINE_FILE = path.join(__dirname, 'b3d-ab.baseline');
const temps = [], worktrees = [];

// ---- the fixed shots -------------------------------------------------------------------------------------------------------------------------------
const WIDE = { target: [7.6, 0, 3.5], yaw: 1.3, pitch: 1.0, dist: 10.2 }; // the showcase map's wide view, as the art round used
const FOREST = { target: [15, 0, 15], yaw: -0.7, pitch: 0.9, dist: 30 };
const POND = { target: [14, 0, 15], yaw: 0.6, pitch: 0.75, dist: 11 };
const LIQ_WIDE = { target: [12, 0, 7], yaw: 1.2, pitch: 0.95, dist: 22 };
const LAVA_CLOSE = { target: [17, 0, 6], yaw: 0.5, pitch: 0.7, dist: 9 };
const WALK_FOREST = { x: 4.5, z: 6.5, a: 0.6, pitch: 0.05 };
const SHOTS = [
  { id: '01-showcase-all-on', map: 'taste-showcase', view: WIDE, shadows: 1, particles: 1 },
  { id: '02-showcase-shadows-off', map: 'taste-showcase', view: WIDE, shadows: 0, particles: 1 },
  { id: '03-showcase-particles-off', map: 'taste-showcase', view: WIDE, shadows: 1, particles: 0 },
  { id: '04-showcase-both-off', map: 'taste-showcase', view: WIDE, shadows: 0, particles: 0 },
  { id: '05-showcase-walk', map: 'taste-showcase', walk: { x: 7.5, z: 5.5, a: -1.0, pitch: 0.05 }, shadows: 1, particles: 1 },
  { id: '06-forest-orbit', map: 'thornwood-hollow', view: FOREST, shadows: 1, particles: 1 },
  { id: '07-forest-water-close', map: 'thornwood-hollow', view: POND, shadows: 1, particles: 1 },
  { id: '08-forest-walk', map: 'thornwood-hollow', walk: WALK_FOREST, shadows: 1, particles: 1 },
  { id: '09-liquids-water-and-lava', map: 'liquids', view: LIQ_WIDE, shadows: 1, particles: 1 },
  { id: '10-liquids-lava-close', map: 'liquids', view: LAVA_CLOSE, shadows: 1, particles: 1 },
  { id: '11-liquids-ink', map: 'liquids', view: LIQ_WIDE, shadows: 1, particles: 1, ink: true },
  { id: '12-forest-ink', map: 'thornwood-hollow', view: FOREST, shadows: 1, particles: 1, ink: true },
  // The lift (the plan-to-3D rise, #100): the creatures fixture (30 standees) opened as the editor hands it over, with the lift clock pinned by Spike.lift.at(t).
  // Reduce motion must be off or the lift never starts, so these shots use the page's own animated clock, stepped at the one fixed timestamp like the others.
  { id: '13-lift-creatures-0.40', map: 'creatures', lift: 0.4, shadows: 1, particles: 1 },
  { id: '14-lift-creatures-0.80', map: 'creatures', lift: 0.8, shadows: 1, particles: 1 },
  { id: '15-lift-creatures-1.15', map: 'creatures', lift: 1.15, shadows: 1, particles: 1 },
  // A point light close up (R1.8 BE3): a torch one cell from the north wall, the walker two cells from it. Walls within about a cell of a torch were the case no other shot covered.
  { id: '16-torch-walk-close', map: 'torchroom', walk: { x: 6.5, z: 3.2, a: -1.5708, pitch: 0.0 }, shadows: 1, particles: 1 },
];
const LIFT_VIEW = '322,78,23.9'; // the editor's view for a lift: where its map's top left corner is (CSS px) and px per cell
/** The creatures fixture (a handoff the editor builds: the map, and a picture for each creature type), made once by prototypes/spike3d/test/make-creatures.cjs from the Vite build in dist/. */
let creaturesHandoff = null;
function creaturesFixture() {
  if (creaturesHandoff) return creaturesHandoff;
  if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) throw new Error('b3d-ab: the lift shots need the editor in dist/index.html. Run npm run build first.');
  execFileSync(process.execPath, [path.join(ROOT, 'prototypes', 'spike3d', 'test', 'make-creatures.cjs')], { cwd: ROOT, stdio: 'ignore' });
  creaturesHandoff = fs.readFileSync(path.join(ROOT, 'prototypes', 'spike3d', 'test', 'out', 'creatures.handoff.json'), 'utf8');
  return creaturesHandoff;
}

/** A small map made here, so the water, shallows, swamp and lava shots do not depend on any sample map (none has lava). */
function liquidsMap() {
  const W = 24, H = 14, cells = [];
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      const t = y < 2 || y > 11 ? 'stone' : x < 5 ? 'water' : x < 7 ? 'shallows' : x < 9 ? 'swamp' : 'stone';
      row.push({ terrainId: t, passable: true, difficult: false, note: '' });
    }
    cells.push(row);
  }
  const edges = [];
  for (let x = 0; x < W; x++) edges.push({ x, y: 0, side: 'n', type: 'wall', state: null, variant: null });
  for (let y = 0; y < H; y++) edges.push({ x: 0, y, side: 'w', type: 'wall', state: null, variant: null });
  const objects = []; let n = 0;
  const put = (typeId, x, y) => objects.push({ id: 'obj_b3d_' + (n++), typeId, x, y, rotation: 0, w: 1, h: 1, props: { locked: false, trapDC: null, label: '', linkedLevelId: null, linkedObjectId: null } });
  for (let y = 4; y <= 8; y++) for (let x = 15; x <= 19; x++) put('lava', x, y);
  put('torch', 12, 2); put('brazier', 12, 10); put('barrel', 21, 3); put('chest', 21, 10);
  return { schemaVersion: 2, id: 'map_b3d_liquids', name: 'Liquids', settingId: 'dungeon', gridFeetPerCell: 5, seed: 'b3d', levels: [{ id: 'lvl_b3d_0', name: 'Liquids', elevation: 0, width: W, height: H, cells, edges, objects, lighting: { ambient: null, fogColor: null, fogDensity: null, openSky: null } }] };
}
/** The torch room: the liquids map's floor and walls with every liquid and object taken out, and one torch a cell from the north wall. */
function torchRoomMap() {
  const m = liquidsMap(), lv = m.levels[0];
  for (const row of lv.cells) for (const c of row) c.terrainId = 'stone';
  lv.objects = [{ id: 'obj_b3d_t0', typeId: 'torch', x: 6, y: 1, rotation: 0, w: 1, h: 1, props: { locked: false, trapDC: null, label: '', linkedLevelId: null, linkedObjectId: null } }];
  m.id = 'map_b3d_torchroom'; m.name = 'Torch room'; lv.name = 'Torch room';
  return m;
}
function mapBytes(name) {
  if (name === 'liquids') return Buffer.from(JSON.stringify(liquidsMap()));
  if (name === 'torchroom') return Buffer.from(JSON.stringify(torchRoomMap()));
  for (const dir of ['prototypes/spike3d/maps', 'public/birdseye/maps']) {
    const f = path.join(ROOT, dir, name + '.json');
    if (fs.existsSync(f)) return fs.readFileSync(f);
  }
  throw new Error('b3d-ab: no map file for ' + name + ' in prototypes/spike3d/maps or public/birdseye/maps');
}

// ---- the two builds --------------------------------------------------------------------------------------------------------------------------------
function tmp(label) { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'b3dab-' + label + '-')); temps.push(d); return d; }
function baselineFromFile() {
  if (!fs.existsSync(BASELINE_FILE)) return 'main';
  const w = fs.readFileSync(BASELINE_FILE, 'utf8').trim();
  if (w !== 'main' && !/^[0-9a-f]{7,40}$/.test(w)) throw new Error('scripts/b3d-ab.baseline must hold "main" or a commit id, found "' + w + '"');
  return w;
}
/** A ref that has src/birdseye/ (R1.8 BE1 and later) is built with Vite in a temporary detached git worktree, as scripts/fp-ab.cjs does (buildViteAt): this checkout's node_modules linked in, vite build there. The page is dist/birdseye/index.html. */
function buildViteAtRef(ref, sha) {
  const dir = tmp('vite'), wt = path.join(dir, 'wt');
  execFileSync('git', ['worktree', 'add', '--detach', wt, sha], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
  worktrees.push(wt);
  const nm = path.join(wt, 'node_modules');
  if (!fs.existsSync(nm)) fs.symlinkSync(path.join(ROOT, 'node_modules'), nm, 'junction'); // a junction on Windows, a plain link elsewhere
  // `vite build` alone, not `npm run build`: an older ref may still hold sources whose packages this checkout no longer installs (the React app that
  // F4 deleted), and the typecheck in its build script would fail on them although the page itself builds.
  execFileSync(process.execPath, [path.join(wt, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], { cwd: wt, stdio: ['ignore', 'ignore', 'inherit'] });
  console.log('baseline: the page at ' + ref + ' (' + sha + '), built with Vite in a temporary worktree (dist/birdseye/index.html)');
  return path.join(wt, 'dist');
}
/** The page at a git ref. A ref with src/birdseye/ is built with Vite (see above; its entry is birdseye/index.html). An older ref: prototypes/spike3d/{index.html,vendor,maps} taken out with git archive into a temporary folder. Returns { dir, entry }. */
function buildAtRef(asked) {
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 256 << 20 });
  const { name: ref, sha } = resolveBaseline((a) => git(...a).toString(), asked); // ref: what was really read, for the lines below
  if (execFileSync('git', ['ls-tree', '--name-only', sha, '--', 'src/birdseye'], { cwd: ROOT }).toString().trim()) {
    // A ref between the Vite lift (BE1) and the three.js upgrade (#245) imports the r128 alias, which BE4 removed from this checkout's node_modules. Say so instead of letting vite fail with a stack trace.
    let uses = '';
    try { uses = execFileSync('git', ['grep', '-l', 'three-r128', sha, '--', 'src', 'birdseye', 'vite.config.ts'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch (e) { /* git grep exits 1 when nothing matches */ }
    if (uses) throw new Error('b3d-ab cannot build ' + ref + ' (' + sha.slice(0, 7) + '): its sources import the three-r128 package alias (' + (() => { const f = uses.split('\n').map((l) => l.replace(/^[0-9a-f]+:/, '')); return f.slice(0, 3).join(', ') + (f.length > 3 ? ' and ' + (f.length - 3) + ' more' : ''); })() + '), and R1.8 BE4 removed that alias from this checkout. Use a baseline from the three.js upgrade (#245, commit bcd4e9d) or later.');
    return { dir: buildViteAtRef(ref, sha), entry: 'birdseye/index.html' };
  }
  const dir = tmp('base'), tar = path.join(dir, 'page.tar');
  execFileSync('git', ['archive', '--format=tar', '-o', tar, sha, 'prototypes/spike3d/index.html', 'prototypes/spike3d/vendor', 'prototypes/spike3d/maps'], { cwd: ROOT });
  execFileSync('tar', ['-xf', 'page.tar'], { cwd: dir }); // a relative name: a tar that reads "C:" as a host name would fail on a drive path
  fs.rmSync(tar);
  console.log('baseline: the page at ' + ref + ' (' + sha + ')');
  return { dir: path.join(dir, 'prototypes', 'spike3d'), entry: 'index.html' };
}
/** This checkout's page: the Vite build in dist/ (birdseye/, assets/), copied to a temporary folder. Stops if dist/ is missing or older than the sources. */
function buildHere() {
  const built = path.join(ROOT, 'dist', 'birdseye', 'index.html');
  if (!fs.existsSync(built)) throw new Error('b3d-ab: dist/birdseye/index.html does not exist. Run npm run build first.');
  const newest = (p) => { const st = fs.statSync(p); return st.isDirectory() ? Math.max(0, ...fs.readdirSync(p).map((n) => newest(path.join(p, n)))) : st.mtimeMs; };
  const srcTime = Math.max(...['src/birdseye', 'birdseye/index.html', 'public/birdseye', 'vite.config.ts', 'package-lock.json'].map((f) => newest(path.join(ROOT, f))));
  if (srcTime > fs.statSync(built).mtimeMs + 1000) throw new Error('b3d-ab: dist/ is older than src/birdseye, birdseye/ or public/birdseye. Run npm run build first.');
  const dir = tmp('cand');
  fs.cpSync(path.join(ROOT, 'dist'), dir, { recursive: true });
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT }).toString().trim();
  const dirty = execFileSync('git', ['status', '--porcelain', '--', 'src/birdseye', 'birdseye', 'public/birdseye', 'vite.config.ts', 'package.json'], { cwd: ROOT }).toString().trim() ? ' plus uncommitted changes' : '';
  console.log('candidate: the Vite build of this checkout at ' + head + dirty + ' (dist/birdseye/index.html)');
  return dir;
}
function copyDir(input, label) {
  const dir = tmp(label); fs.cpSync(path.resolve(input), dir, { recursive: true });
  return dir;
}

// ---- drawing one build -----------------------------------------------------------------------------------------------------------------------------
const INIT = ([ink, hand]) => {
  // seeded randomness (mulberry32) and a frame queue stepped by hand at one timestamp, installed before the page's own script runs
  let s = 0x9e3779b9; Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  if (ink) localStorage.setItem('gridwalk.style', '"parchment"');
  if (hand) localStorage.setItem('gridwalk.handoff3d', hand);
  window.__q = [];
  window.requestAnimationFrame = (cb) => { window.__q.push(cb); return window.__q.length; };
  window.__step = (n) => { for (let i = 0; i < n; i++) { const q = window.__q; window.__q = []; for (const cb of q) cb(20000); } };
};
/** True when the request's file is in the served folder itself (so e2e/serve.cjs did not fall back to the repository). */
function inFolder(dir, pathname) {
  let rel; try { rel = decodeURIComponent(pathname); } catch (e) { return false; }
  if (rel === '/favicon.ico') return true; // the server answers it with an empty 204
  const f = path.resolve(dir, '.' + rel);
  if (f !== dir && !f.startsWith(dir + path.sep)) return false;
  try { const st = fs.statSync(f); return st.isDirectory() ? fs.existsSync(path.join(f, 'index.html')) : true; } catch (e) { return false; }
}
async function drawBuild(dir, entry, label, outDir) {
  const server = await require('../e2e/serve.cjs').start({ root: dir });
  let browser;
  const result = { hashes: {}, pngs: {}, calls: {}, errors: [], external: [] };
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
    for (const shot of SHOTS) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, reducedMotion: shot.lift === undefined ? 'reduce' : 'no-preference', deviceScaleFactor: 1 });
      try {
        const pg = await ctx.newPage();
        pg.on('pageerror', (e) => result.errors.push(shot.id + ' pageerror: ' + e.message));
        pg.on('console', (m) => { if (m.type() === 'error') result.errors.push(shot.id + ' console: ' + m.text().slice(0, 200)); });
        await pg.route('**/*', (route) => { const u = new URL(route.request().url()); if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') { if (!inFolder(dir, u.pathname)) result.errors.push(shot.id + ': request not in the served folder: ' + u.pathname); return route.continue(); } result.external.push(route.request().url()); return route.abort(); });
        await pg.addInitScript(INIT, [!!shot.ink, shot.lift === undefined ? null : creaturesFixture()]);
        await pg.goto(server.url + entry + (entry.includes('?') ? '&' : '?') + 'embed=1&shadows=' + shot.shadows + '&particles=' + shot.particles + (shot.lift === undefined ? '' : '&from=editor&lift=' + LIFT_VIEW));
        await pg.waitForFunction(() => window.Spike && window.Spike.fx, null, { timeout: 30000, polling: 50 });
        await pg.waitForTimeout(500);
        if (shot.lift === undefined) await pg.setInputFiles('#file', { name: shot.map + '.json', mimeType: 'application/json', buffer: mapBytes(shot.map) });
        else await pg.waitForFunction(() => window.Spike.world, null, { timeout: 30000, polling: 50 }); // the map comes with the handoff
        await pg.waitForTimeout(1500);
        if (shot.lift !== undefined) {
          // one frame so the lift's clock starts, then pin it at the shot's time and draw one frame there
          await pg.evaluate(() => window.__step(1));
          const on = await pg.evaluate((t) => { Spike.lift.at(t); window.__step(1); return Spike.lift.on; }, shot.lift);
          if (!on) result.errors.push(shot.id + ': the lift is not on');
        } else {
        await pg.evaluate(() => window.__step(4));
        await pg.evaluate(([shot]) => {
          const S = Spike.state;
          Spike.fx.setReduced(true); Spike.fx.setShadows(!!shot.shadows); Spike.fx.setParticles(!!shot.particles);
          if (shot.walk) { Spike.setMode('walk'); Object.assign(S.P, shot.walk, { vx: 0, vz: 0 }); }
          else { Spike.setMode('over'); const v = shot.view; S.target.set(v.target[0], v.target[1], v.target[2]); S.yaw = v.yaw; S.pitch = v.pitch; S.dist = v.dist; }
          window.__step(8);
        }, [shot]);
        }
        const info = await pg.evaluate(() => { const i = Spike.info(); return { calls: i.calls, mode: i.mode, ink: Spike.ink.on, clock: Spike.fx.clock }; });
        if (!info.calls) result.errors.push(shot.id + ': the page drew nothing (0 draw calls)');
        if (shot.id === '16-torch-walk-close') {
          // Sanity: if the torchroom map failed to load, both sides would draw the same empty view and the shot would pass as identical. The map must be there and its torch light must exist and cast a shadow.
          const torch = await pg.evaluate(() => { const w = Spike.world; return { levels: w ? w.levels.length : 0, pointShadows: Spike.info().pointShadows, objects: w && w.levels[0] && w.levels[0].L && w.levels[0].L.objects ? w.levels[0].L.objects.length : -1 }; });
          if (!(torch.levels >= 1) || !(torch.pointShadows >= 1)) { const m = shot.id + ' (' + label + '): sanity failed, the torch map did not load or has no shadow-casting point light (' + JSON.stringify(torch) + ')'; result.errors.push(m); console.error('FAIL ' + m); }
        }
        if (shot.lift === undefined && !!shot.ink !== info.ink) result.errors.push(shot.id + ': ink is ' + info.ink + ' but the shot wants ' + !!shot.ink);
        if (shot.lift === undefined && info.clock !== 6.5) result.errors.push(shot.id + ': the water and lava clock is ' + info.clock + ', not the still value 6.5');
        await pg.evaluate(() => { const gl = document.getElementById('gl'); for (const e of document.body.querySelectorAll('*')) if (e !== gl && !e.contains(gl)) e.style.visibility = 'hidden'; });
        const png = await pg.screenshot();
        result.pngs[shot.id] = png; result.calls[shot.id] = info.calls;
        result.hashes[shot.id] = crypto.createHash('sha256').update(png).digest('hex').slice(0, 16);
        fs.mkdirSync(path.join(outDir, label), { recursive: true });
        fs.writeFileSync(path.join(outDir, label, shot.id + '.png'), png);
        console.log(label + ' ' + shot.id + ' ' + result.hashes[shot.id] + ' (' + info.calls + ' draw calls)');
      } finally { await ctx.close(); }
    }
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
  return result;
}
/** Counts the pixels that differ between two PNGs, decoded in a blank page (any channel more than 0), and the largest channel difference. */
async function diffPixels(a, b) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox'] });
  try {
    const pg = await browser.newPage();
    return await pg.evaluate(async ([a, b]) => {
      const load = async (s) => { const bm = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()); const c = new OffscreenCanvas(bm.width, bm.height), x = c.getContext('2d'); x.drawImage(bm, 0, 0); return x.getImageData(0, 0, bm.width, bm.height); };
      const A = await load(a), B = await load(b);
      if (A.width !== B.width || A.height !== B.height) return { size: [A.width, A.height, B.width, B.height] };
      let n = 0, max = 0;
      for (let i = 0; i < A.data.length; i += 4) { let d = 0; for (let k = 0; k < 4; k++) d = Math.max(d, Math.abs(A.data[i + k] - B.data[i + k])); if (d) { n++; if (d > max) max = d; } }
      return { n, max, of: A.width * A.height };
    }, [a.toString('base64'), b.toString('base64')]);
  } finally { await browser.close(); }
}

/** Drift between two PNGs: the mean absolute difference per colour channel (0 to 255, alpha left out), and the percent of pixels where any colour channel differs by more than 8. */
async function driftPixels(a, b) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox'] });
  try {
    const pg = await browser.newPage();
    return await pg.evaluate(async ([a, b]) => {
      const load = async (s) => { const bm = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()); const c = new OffscreenCanvas(bm.width, bm.height), x = c.getContext('2d'); x.drawImage(bm, 0, 0); return x.getImageData(0, 0, bm.width, bm.height); };
      const A = await load(a), B = await load(b);
      if (A.width !== B.width || A.height !== B.height) throw new Error('shot sizes differ');
      const sum = [0, 0, 0]; let over = 0; const n = A.width * A.height;
      for (let i = 0; i < A.data.length; i += 4) { let big = false; for (let k = 0; k < 3; k++) { const d = Math.abs(A.data[i + k] - B.data[i + k]); sum[k] += d; if (d > 8) big = true; } if (big) over++; }
      const rgb = sum.map((v) => v / n);
      return { rgb, mean: (rgb[0] + rgb[1] + rgb[2]) / 3, pct: 100 * over / n };
    }, [a.toString('base64'), b.toString('base64')]);
  } finally { await browser.close(); }
}

(async () => {
  const args = process.argv.slice(2);
  const val = (k) => { const i = args.indexOf(k); if (i < 0) return null; if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(k + ' needs a value'); return args[i + 1]; };
  if (!args.includes('--keep')) fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const BUILT_ENTRY = 'birdseye/index.html';
  let baseDir, candDir, baseEntry = val('--baseline-entry') || 'index.html', candEntry = val('--candidate-entry') || 'index.html';
  if (val('--baseline-dir') || val('--candidate-dir')) {
    if (!(val('--baseline-dir') && val('--candidate-dir'))) throw new Error('--baseline-dir and --candidate-dir go together');
    baseDir = copyDir(val('--baseline-dir'), 'base'); candDir = copyDir(val('--candidate-dir'), 'cand');
    console.log('baseline: ' + val('--baseline-dir') + '; candidate: ' + val('--candidate-dir'));
  } else if (val('--draw')) {
    candDir = buildHere(); candEntry = BUILT_ENTRY;
    console.log('shots: ' + SHOTS.length + ', window 1280 x 760, software rendering, Reduce motion on, frames stepped by hand (draw only, no baseline)');
    const R = await drawBuild(candDir, candEntry, 'candidate', OUT);
    const dest = path.resolve(val('--draw'));
    const listed = JSON.parse(fs.readFileSync(path.join(ROOT, 'e2e', 'birdseye-shots.json'), 'utf8')).map((s) => s.file).sort().join(','), drawn = SHOTS.map((s) => s.id + '.png').sort().join(',');
    if (listed !== drawn) throw new Error('b3d-ab: the shots in this file and the list in e2e/birdseye-shots.json differ. Change both together.\n  e2e/birdseye-shots.json: ' + listed + '\n  b3d-ab.cjs: ' + drawn);
    fs.rmSync(dest, { recursive: true, force: true }); fs.mkdirSync(dest, { recursive: true });
    for (const s of SHOTS) fs.writeFileSync(path.join(dest, s.id + '.png'), R.pngs[s.id]);
    fs.writeFileSync(path.join(dest, 'draw-calls.json'), JSON.stringify(R.calls, null, 2) + '\n');
    if (R.errors.length) console.log('page errors:\n  ' + R.errors.join('\n  '));
    if (R.external.length) console.log('requests to another host:\n  ' + R.external.slice(0, 5).join('\n  '));
    console.log('b3d-ab --draw: ' + Object.keys(R.pngs).length + ' of ' + SHOTS.length + ' pictures written to ' + dest);
    process.exitCode = R.errors.length || R.external.length || Object.keys(R.pngs).length !== SHOTS.length ? 1 : 0;
    return;
  } else if (args.includes('--self')) {
    candDir = buildHere(); baseDir = copyDir(candDir, 'base'); baseEntry = candEntry = BUILT_ENTRY;
    console.log('baseline: the same folder, drawn again (--self)');
  } else {
    const ref = val('--ref') || baselineFromFile();
    if (!val('--ref')) console.log('baseline named by scripts/b3d-ab.baseline: ' + ref);
    const b = buildAtRef(ref); baseDir = b.dir; baseEntry = b.entry; candDir = buildHere(); candEntry = BUILT_ENTRY;
  }
  console.log('shots: ' + SHOTS.length + ', window 1280 x 760, software rendering, Reduce motion on, frames stepped by hand');
  const A = await drawBuild(baseDir, baseEntry, 'baseline', OUT);
  const B = await drawBuild(candDir, candEntry, 'candidate', OUT);
  if (args.includes('--drift') || val('--save-shots')) {
    if (val('--save-shots')) {
      const dest = path.resolve(val('--save-shots'));
      for (const [side, R] of [['before', A], ['after', B]]) { fs.mkdirSync(path.join(dest, side), { recursive: true }); for (const s of SHOTS) fs.writeFileSync(path.join(dest, side, s.id + '.png'), R.pngs[s.id]); }
      console.log('shots saved to ' + dest + ' (before/ is the baseline, after/ is the candidate)');
    }
    if (args.includes('--drift')) {
      const rows = [];
      for (const s of SHOTS) {
        const d = await driftPixels(A.pngs[s.id], B.pngs[s.id]);
        rows.push({ shot: s.id, mean_diff: d.mean, mean_diff_rgb: d.rgb, pct_pixels: d.pct, calls_before: A.calls[s.id], calls_after: B.calls[s.id], identical: A.hashes[s.id] === B.hashes[s.id] });
      }
      fs.writeFileSync(path.join(OUT, 'drift.json'), JSON.stringify({ threshold: 8, rows }, null, 2));
      const f2 = (n) => n.toFixed(2);
      fs.writeFileSync(path.join(OUT, 'drift.md'), "# Bird's-eye drift (baseline against candidate)\n\nMean absolute colour difference per channel (0 to 255), percent of pixels with any channel differing by more than 8, and draw calls on each side.\n\n| Shot | Mean diff | R | G | B | % pixels > 8 | Calls before | Calls after |\n|---|---|---|---|---|---|---|---|\n" + rows.map((r) => '| ' + [r.shot, f2(r.mean_diff), ...r.mean_diff_rgb.map(f2), f2(r.pct_pixels), r.calls_before, r.calls_after].join(' | ') + ' |').join('\n') + '\n');
      for (const r of rows) console.log('drift ' + r.shot + ' mean ' + f2(r.mean_diff) + ' (' + r.mean_diff_rgb.map(f2).join('/') + ') ' + f2(r.pct_pixels) + '% over 8, calls ' + r.calls_before + ' -> ' + r.calls_after + (r.identical ? ' (identical)' : ''));
      console.log('drift report: e2e/out/b3d-ab/drift.json and drift.md');
      const errs = [...A.errors.map((e) => 'baseline ' + e), ...B.errors.map((e) => 'candidate ' + e)], ext = [...A.external, ...B.external];
      if (errs.length) console.log('page errors:\n  ' + errs.join('\n  '));
      if (ext.length) console.log('requests to another host:\n  ' + ext.slice(0, 5).join('\n  '));
      process.exitCode = errs.length || ext.length ? 1 : 0;
      return;
    }
  }
  let same = 0, diff = 0;
  for (const s of SHOTS) {
    if (A.hashes[s.id] && A.hashes[s.id] === B.hashes[s.id]) { same++; continue; }
    diff++;
    const d = A.pngs[s.id] && B.pngs[s.id] ? await diffPixels(A.pngs[s.id], B.pngs[s.id]) : null;
    console.log('DIFF ' + s.id + '\n  baseline ' + A.hashes[s.id] + '\n  candidate ' + B.hashes[s.id] + '\n  pixels ' + JSON.stringify(d) + ' (pictures in e2e/out/b3d-ab/)');
  }
  const errs = [...A.errors.map((e) => 'baseline ' + e), ...B.errors.map((e) => 'candidate ' + e)];
  const ext = [...A.external, ...B.external];
  if (errs.length) console.log('page errors:\n  ' + errs.join('\n  '));
  if (ext.length) console.log('requests to another host:\n  ' + ext.slice(0, 5).join('\n  '));
  console.log('b3d-ab: ' + same + ' identical, ' + diff + ' different (' + SHOTS.length + ' shots)');
  process.exitCode = diff || errs.length || ext.length || same + diff !== SHOTS.length ? 1 : 0;
})().catch((e) => { console.error('FAILED', e.message || e); process.exitCode = 1; }).finally(() => {
  for (const w of worktrees) {
    try { fs.rmSync(path.join(w, 'node_modules'), { force: true }); } catch (e) { /* the link only: rmSync without recursive never follows it */ }
    try { execFileSync('git', ['worktree', 'remove', '--force', w], { cwd: ROOT, stdio: 'ignore' }); } catch (e) { /* removed with its temporary folder below */ }
  }
  try { execFileSync('git', ['worktree', 'prune'], { cwd: ROOT, stdio: 'ignore' }); } catch (e) { /* nothing to prune */ }
  for (const t of temps) try { fs.rmSync(t, { recursive: true, force: true }); } catch (e) { /* temp files only */ }
});
