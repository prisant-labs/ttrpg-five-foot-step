// Smoke test of the assembled GitHub Pages site (npm run build:site -> _site/), opened under the path the real site uses.
// It builds the site, serves _site/ at /ttrpg-five-foot-step/ from a small server of its own (Pages serves a project site under its repository
// name, so a page that used a root-relative address would work on a plain local server and break there), and checks:
//   1. the editor at /ttrpg-five-foot-step/ loads with no console error or page error, its assets come from under that path, and its self-check passes;
//   2. the 3D page at /ttrpg-five-foot-step/birdseye/ loads with no page error, and /ttrpg-five-foot-step/prototypes/spike3d/ (the old address, which only redirects, for bookmarks, since R1.9 X8) redirects to it with its query string;
//   3. /ttrpg-five-foot-step/next/ redirects to the editor.
// It does not publish anything. The port comes from FFS_E2E_PORT (default 4791), like the other scripts; the server refuses a taken port.
// Prints PASS/FAIL lines, exits non-zero on any failure.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs');
const http = require('http'), fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (detail !== undefined && !ok ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); if (!ok) failed++; };

const BASE = '/ttrpg-five-foot-step/';
const SITE = path.resolve('_site');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm' };

// Serves _site/ only under BASE, as Pages does. A folder address gets its index.html. Anything outside BASE is a 404.
function serveSite(port) {
  const server = http.createServer((req, res) => {
    let rel;
    try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); res.end('bad address'); return; }
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (!rel.startsWith(BASE)) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found: ' + rel); return; }
    let file = path.resolve(SITE, '.' + rel.slice(BASE.length - 1));
    if (file !== SITE && !file.startsWith(SITE + path.sep)) { res.writeHead(404); res.end('not found'); return; }
    try { if (fs.statSync(file).isDirectory()) file = path.join(file, 'index.html'); } catch (e) { /* handled below */ }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found: ' + rel); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(buf);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', (e) => reject(new Error(e.code === 'EADDRINUSE' ? 'site-smoke: port ' + port + ' is already in use. Set FFS_E2E_PORT to a free port.' : 'site-smoke: ' + e.message)));
    server.listen(port, '127.0.0.1', () => {
      const sockets = new Set();
      server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
      resolve({ origin: 'http://127.0.0.1:' + port, close: () => new Promise((r) => { for (const s of sockets) s.destroy(); server.close(() => r()); }) });
    });
  });
}

(async () => {
  console.log('==> npm run build:site');
  const built = spawnSync('npm', ['run', 'build:site'], { stdio: 'inherit', shell: true });
  check('npm run build:site succeeded', built.status === 0);
  if (built.status !== 0) process.exit(1);
  check('_site/index.html and _site/assets/ exist; no one-file copy was used', fs.existsSync(path.join(SITE, 'index.html')) && fs.existsSync(path.join(SITE, 'assets')) && !fs.existsSync(path.join(SITE, 'gridwalk.html')));

  const port = Number(process.env.FFS_E2E_PORT || 4791);
  const server = await serveSite(port);
  const browser = await E2E.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });

    // 1. The editor at the site root.
    {
      const page = await ctx.newPage();
      const errors = [], requests = [], failedRequests = [];
      page.on('console', (m) => { if (E2E.ignoreConsole(m)) return; if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      page.on('request', (r) => requests.push(r.url()));
      page.on('response', (r) => { if (r.status() >= 400) failedRequests.push(r.status() + ' ' + r.url()); });
      const res = await page.goto(server.origin + BASE);
      await E2E.ready(page);
      check('editor: /ttrpg-five-foot-step/ answers 200', res && res.status() === 200, res && res.status());
      const assets = requests.filter((u) => u.includes('/assets/'));
      check('editor: its JavaScript loads from under /ttrpg-five-foot-step/assets/', assets.length > 0 && assets.every((u) => u.startsWith(server.origin + BASE + 'assets/')), assets);
      check('editor: every request stays on the site under the path', requests.every((u) => u.startsWith(server.origin + BASE) || u.startsWith('data:') || u.startsWith('blob:')), requests.filter((u) => !u.startsWith(server.origin + BASE)));
      const checks = await page.evaluate(() => Gridwalk.IO.selfCheck());
      check('editor: every self-check entry passes and there is at least one', checks.length > 0 && checks.every((r) => r.ok), checks.filter((r) => !r.ok));
      check('editor: no console error or warning, no page error, no failed request', errors.length === 0 && failedRequests.length === 0, { errors, failedRequests });
      await page.screenshot({ path: 'e2e/out/site-smoke-editor.png' });
      await page.close();
    }

    // 2. The 3D prototype page.
    {
      const page = await ctx.newPage();
      const errors = [], failedRequests = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      page.on('response', (r) => { if (r.status() >= 400) failedRequests.push(r.status() + ' ' + r.url()); });
      // The redirect page replaces itself from its head, so page.goto can return null when the new page arrives first (Firefox on CI, 2026-12-20).
      // Its status is read with a plain request, which runs no script; the navigation below checks where the browser ends up.
      const res = await page.request.get(server.origin + BASE + 'prototypes/spike3d/?embed=1', { maxRedirects: 0 });
      await page.goto(server.origin + BASE + 'prototypes/spike3d/?embed=1', { waitUntil: 'commit' });
      await page.waitForURL((u) => u.pathname === BASE + 'birdseye/index.html', { timeout: 10000 }).catch(() => {});
      check('3D page: /ttrpg-five-foot-step/prototypes/spike3d/ redirects to birdseye/index.html and keeps the query string', new URL(page.url()).pathname === BASE + 'birdseye/index.html' && new URL(page.url()).search === '?embed=1', page.url());
      await page.waitForLoadState('load');
      await page.waitForTimeout(500);
      check('3D page: /ttrpg-five-foot-step/prototypes/spike3d/ answers 200', res && res.status() === 200, res && res.status());
      await page.waitForFunction(() => document.querySelectorAll('canvas').length > 0 && window.Spike, null, { timeout: 15000 }).catch(() => {});
      const info = await page.evaluate(() => ({ title: document.title, canvases: document.querySelectorAll('canvas').length }));
      check('3D page: it has a title and draws into a canvas', info.title.length > 0 && info.canvases > 0, info);
      // Firefox in CI has no WebGL, so the 3D page cannot make its context there (as in editor-birdseye-photo.cjs).
      // Only then is that one page error expected; every other page error and every failed request still fails the check.
      const hasWebGL = await page.evaluate(() => { const c = document.createElement('canvas'); const gl = c.getContext('webgl2') || c.getContext('webgl'); if (gl) gl.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl; });
      const pageErrors = hasWebGL ? errors : errors.filter((e) => !/Error creating WebGL context/.test(e));
      if (!hasWebGL) console.log('3D page: this browser has no WebGL context here, so "Error creating WebGL context" is expected and not counted');
      check('3D page: no page error and no failed request (the page script and the sample maps load from under the path)', pageErrors.length === 0 && failedRequests.length === 0, { errors, failedRequests, hasWebGL });
      await page.screenshot({ path: 'e2e/out/site-smoke-spike3d.png' });
      await page.close();
    }

    // 3. /next/ redirects to the editor.
    {
      const page = await ctx.newPage();
      await page.goto(server.origin + BASE + 'next/');
      await page.waitForURL((u) => u.pathname === BASE, { timeout: 10000 }).catch(() => {});
      check('next: /ttrpg-five-foot-step/next/ redirects to the editor', new URL(page.url()).pathname === BASE, page.url());
      await E2E.ready(page).catch(() => {});
      check('next: the editor is there after the redirect', await page.evaluate(() => !!(window.Gridwalk && window.Gridwalk.Editor)).catch(() => false));
      await page.close();
    }
  } finally {
    await browser.close();
    await server.close();
  }
  console.log(failed ? 'FAILED: ' + failed + ' check(s)' : 'All site smoke checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
