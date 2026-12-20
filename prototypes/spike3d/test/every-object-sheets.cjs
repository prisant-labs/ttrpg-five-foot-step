// Builds before and after contact sheets from two folders written by test/every-object.cjs.
// node test/every-object-sheets.cjs <beforeDir> <afterDir> <outDir> [catalog.json]
// One PNG per catalog category; each cell shows the object's id with "before" on the left and "after" on the right.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), vm = require('vm');
const [bd, ad, out] = process.argv.slice(2, 5).map((p) => path.resolve(p));
const cat = process.argv[5] ? JSON.parse(fs.readFileSync(process.argv[5], 'utf8')) : (() => {
  const ctx = { console, window: {}, globalThis: {} }; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'src', 'core', 'model.js'), 'utf8').replace(/\nexport \{[^}]*\};\s*$/, '\n') + '\n;globalThis.__C = CATALOG;', ctx);
  return ctx.globalThis.__C.map((e) => ({ id: e.typeId, category: e.category }));
})();
fs.mkdirSync(out, { recursive: true });
const b64 = (f) => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1500, height: 800 } });
  const cats = [...new Set(cat.map((e) => e.category))];
  for (const c of cats) {
    const items = cat.filter((e) => e.category === c);
    const html = '<body style="margin:0;background:#0d1114;color:#ebe5d5;font:13px system-ui"><div style="padding:6px 10px;font:600 16px system-ui">' + c + ' (before on the left, after on the right)</div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;padding:6px">'
      + items.map((e) => '<div style="background:#161c20;padding:4px"><div style="padding:0 2px 3px">' + e.id + '</div><div style="display:flex;gap:3px"><img style="width:50%" src="' + b64(path.join(bd, e.id + '.png')) + '"><img style="width:50%" src="' + b64(path.join(ad, e.id + '.png')) + '"></div></div>').join('') + '</div></body>';
    await page.setContent(html); await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(out, 'sheet-' + c + '.png'), fullPage: true });
    console.log('sheet-' + c + '.png', items.length);
  }
  await browser.close();
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
