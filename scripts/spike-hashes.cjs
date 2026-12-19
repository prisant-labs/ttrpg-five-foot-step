// SPIKE ONLY. Prints the sha256 and size of every file in the build folders given as arguments, one line per file:
//   node scripts/spike-hashes.cjs dist-vite dist-vite-module
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
for (const dir of process.argv.slice(2)) {
  for (const f of walk(dir).sort()) {
    const b = fs.readFileSync(f);
    console.log(crypto.createHash('sha256').update(b).digest('hex') + '  ' + b.length + '  ' + path.relative('.', f).split(path.sep).join('/'));
  }
}
