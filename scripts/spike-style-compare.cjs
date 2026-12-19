// SPIKE ONLY (criterion S-B4). Compares the inline <style> block of a built page with the one in legacy/head.html, byte for byte.
//   node scripts/spike-style-compare.cjs dist-vite/index.html
const fs = require('fs');
const block = (s) => { const a = s.indexOf('<style>'), b = s.indexOf('</style>'); return a < 0 || b < 0 ? null : s.slice(a + 7, b); };
const built = block(fs.readFileSync(process.argv[2], 'utf8')), source = block(fs.readFileSync('legacy/head.html', 'utf8'));
const count = (s) => s.split('<style>').length - 1;
console.log('style blocks: built ' + count(fs.readFileSync(process.argv[2], 'utf8')) + ', head.html ' + count(fs.readFileSync('legacy/head.html', 'utf8')));
console.log('inline style block: built ' + (built && built.length) + ' chars, head.html ' + (source && source.length) + ' chars');
if (built === source) console.log('STYLE BLOCK IDENTICAL, byte for byte');
else { console.log('STYLE BLOCK DIFFERS'); process.exitCode = 1; }
