// Static server for the phase 1 browser scripts, on 127.0.0.1 only.
//   /                  the built editor (the Vite build, dist/index.html; or the file a script names in `editor`; with FFS_E2E_TARGET=legacy, dist-legacy/gridwalk.html)
//   /<repository path>  any file of the repository at its own path (for example /prototypes/spike3d/index.html)
// Two settings serve a build folder instead (the Vite build, stage R1.3). In a build folder, / is its index.html and its files (assets/...) are
// served at their own paths. Every repository file is still served at its own path when the folder has no such file, because editor-menu.cjs and
// editor-birdseye-photo.cjs load /prototypes/spike3d/.
//   FFS_E2E_ROOT=<folder>     any build folder
//   FFS_E2E_TARGET=vite       the folder dist/, the default (FFS_E2E_TARGET=legacy serves dist-legacy/gridwalk.html until C1 deletes it; FFS_E2E_ROOT wins over both)
//   start({ root })           the same, from code (wins over both)
//   /favicon.ico        an empty 204 answer, so Chromium's own request is not a console error
//   /gridwalk.html      the built editor too, when no repository file has that name
// The port comes from FFS_E2E_PORT (default 4791). The server refuses to start if the port is taken, and says so, so two
// scripts never share a port without noticing. A script starts the server when it opens its first page and closes it at the end.
const http = require('http');
const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '..');
const BUILT = path.join(REPO, 'dist-legacy', 'gridwalk.html');
const DEFAULT_PORT = 4791;
/** The build under test: "vite" (dist/, the default since R1.3 F3) or "legacy" (the one-file editor, kept only until C1). Read by serve.cjs, browser.cjs and run-suite.cjs. */
function target() {
  const t = (process.env.FFS_E2E_TARGET || 'vite').toLowerCase();
  if (t !== 'legacy' && t !== 'vite') throw new Error('FFS_E2E_TARGET must be legacy or vite, got "' + process.env.FFS_E2E_TARGET + '"');
  return t;
}
/** The build folder to serve at /, or null for the one-file build. */
function buildRoot() {
  if (process.env.FFS_E2E_ROOT) return path.resolve(process.env.FFS_E2E_ROOT);
  return target() === 'vite' ? path.join(REPO, 'dist') : null;
}
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.cjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.wasm': 'application/wasm', '.map': 'application/json',
};

function port() {
  const p = process.env.FFS_E2E_PORT;
  if (!p) return DEFAULT_PORT;
  const n = Number(p);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error('FFS_E2E_PORT must be a port number, got "' + p + '"');
  return n;
}

// start({ editor }) resolves to { url, port, close() }. `editor` is the file served at / (it may sit outside the repository).
function start(opts) {
  const root = (opts && opts.root) ? path.resolve(opts.root) : buildRoot();
  if (root && !fs.existsSync(path.join(root, 'index.html'))) return Promise.reject(new Error('e2e server: ' + path.join(root, 'index.html') + ' does not exist. Build it first (npm run build for the vite target).'));
  const explicitEditor = !!(opts && opts.editor);
  const editor = path.resolve((opts && opts.editor) || (root ? path.join(root, 'index.html') : BUILT));
  const listenPort = port();
  const server = http.createServer((req, res) => {
    let rel;
    try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400); res.end('bad address'); return; }
    if (rel === '/favicon.ico') { res.writeHead(204); res.end(); return; } // Chromium asks for it; a 404 would show up as a console error
    let file = null;
    if (root && !explicitEditor && rel !== '/') {
      const c = path.resolve(root, '.' + rel); // a file of the build folder wins over a repository file of the same path
      if ((c === root || c.startsWith(root + path.sep)) && fs.existsSync(c) && fs.statSync(c).isFile()) file = c;
    }
    if (file) { /* found in the build folder */ }
    else if (rel === '/' || rel === '/index.html') file = editor;
    else {
      const cand = path.resolve(REPO, '.' + rel);
      const inside = cand === REPO || cand.startsWith(REPO + path.sep);
      if (inside && !cand.split(path.sep).includes('node_modules') && !cand.split(path.sep).includes('.git')) {
        try { const st = fs.statSync(cand); file = st.isDirectory() ? path.join(cand, 'index.html') : cand; } catch (e) { file = null; }
      }
      if (file && !fs.existsSync(file)) file = null;
      if (!file && rel === '/gridwalk.html') file = editor;
    }
    if (!file) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found: ' + rel); return; }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found: ' + rel); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(buf);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', (e) => reject(new Error(e.code === 'EADDRINUSE'
      ? 'e2e server: port ' + listenPort + ' is already in use. Another script or suite is running, or set FFS_E2E_PORT to a free port.'
      : 'e2e server: ' + e.message)));
    server.listen(listenPort, '127.0.0.1', () => {
      const sockets = new Set();
      server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
      resolve({
        url: 'http://127.0.0.1:' + listenPort + '/', port: listenPort,
        close: () => new Promise((r) => { for (const s of sockets) s.destroy(); server.close(() => r()); }),
      });
    });
  });
}

module.exports = { start, target, buildRoot, DEFAULT_PORT, BUILT, REPO };
