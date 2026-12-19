// SPIKE ONLY (criterion S-B6). Raw, gzip (level 9) and brotli (quality 11) size of each file, and the total, for each build given.
//   node scripts/spike-sizes.cjs dist-legacy/gridwalk.html dist-vite dist-vite-module
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const walk = (d) => (fs.statSync(d).isFile() ? [d] : fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])));
for (const target of process.argv.slice(2)) {
  let raw = 0, gz = 0, br = 0;
  console.log(target);
  for (const f of walk(target).sort()) {
    const b = fs.readFileSync(f);
    const g = zlib.gzipSync(b, { level: 9 }).length;
    const r = zlib.brotliCompressSync(b, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }).length;
    raw += b.length; gz += g; br += r;
    console.log('  ' + path.basename(f).padEnd(28) + 'raw ' + String(b.length).padStart(8) + '  gzip ' + String(g).padStart(8) + '  brotli ' + String(r).padStart(8));
  }
  console.log('  TOTAL'.padEnd(30) + 'raw ' + String(raw).padStart(8) + '  gzip ' + String(gz).padStart(8) + '  brotli ' + String(br).padStart(8));
}
