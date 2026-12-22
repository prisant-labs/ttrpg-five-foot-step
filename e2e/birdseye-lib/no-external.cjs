// Shared by the spike's browser tests. The viewer must load everything, including three.js, from its own local server.
// guard(page) aborts and records any request to another host, and gives the page a global THREE again (the page imports three.js as a module since R1.8 BE1;
// window.Spike.THREE is the same namespace). assertNone() throws if any was recorded.
// hookRenderer(page, kind) wraps the page's renderer.render, after the page has loaded: kind 'scene' keeps the scene and camera of each call in window.__scene and
// window.__cam (and the renderer in window.__r); 'overview' does the same but skips the ink pass's own scene; 'pixel' reads one pixel after each render into window.__px.
// Before BE1 the same wrappers were appended to vendor/three.min.js and wrapped the WebGLRenderer constructor.
// birdseyeServer(port) serves the built page: dist/birdseye/ at /, and dist/ for the rest (the page's script is ../assets/birdseye-*.js, which a browser resolves to /assets/).
const external = [];
async function guard(page) {
  await page.addInitScript(() => { Object.defineProperty(window, 'THREE', { configurable: true, get() { return window.Spike && window.Spike.THREE; } }); });
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') return route.continue();
    external.push(route.request().method() + ' ' + route.request().url());
    return route.abort();
  });
}
function assertNone() {
  console.log('external requests: ' + external.length);
  if (external.length) throw new Error('page requested another host: ' + external.slice(0, 5).join(', '));
}
async function hookRenderer(page, kind) {
  await page.waitForFunction(() => window.Spike && window.Spike.renderer, null, { timeout: 30000, polling: 50 });
  await page.evaluate((kind) => {
    const r = window.Spike.renderer, render = r.render.bind(r);
    if (kind === 'pixel') { window.__px = new Uint8Array(4); r.render = function (s, c) { const o = render(s, c), gl = r.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, window.__px); return o; }; return; }
    window.__r = r;
    r.render = function (s, c) { if (kind !== 'overview' || !s.__quad) { window.__scene = s; window.__cam = c; } return render(s, c); };
  }, kind);
}
/** The page's folder for a test's own http server: dist/birdseye first, then dist (for ../assets/). Needs npm run build. */
function birdseyeServer(port) {
  const http = require('http'), fs = require('fs'), path = require('path');
  const dist = path.resolve(__dirname, '..', '..', 'dist'), types = { json: 'application/json', js: 'text/javascript', html: 'text/html', css: 'text/css' };
  if (!fs.existsSync(path.join(dist, 'birdseye', 'index.html'))) throw new Error('dist/birdseye/index.html does not exist: run npm run build first');
  return http.createServer((req, res) => {
    const rel = req.url.split('?')[0] === '/' ? '/index.html' : decodeURIComponent(req.url.split('?')[0]);
    const f = [path.join(dist, 'birdseye', rel), path.join(dist, rel)].find((c) => c.startsWith(dist) && fs.existsSync(c) && fs.statSync(c).isFile());
    if (!f) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': types[f.split('.').pop()] || 'text/plain' }); res.end(fs.readFileSync(f));
  }).listen(port);
}
module.exports = { guard, assertNone, external, hookRenderer, birdseyeServer };
