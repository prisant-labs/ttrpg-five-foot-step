// Browser check of the pinned generator maps, run inside the built page (stage R1.3, F2).
// tests/fingerprints.test.ts and tests/fingerprints-new.test.ts compute the 158 pinned maps from the source, with Node. A DM runs the built bundle
// (minified, in a browser), and only this script covers that: it computes the same maps through window.Gridwalk.Generators and compares them with
// tests/fingerprints/generators.json (104 maps: a SHA-256 prefix and five counts each) and tests/fingerprints/settings-new.json (54 maps: a SHA-256 each).
// It runs against whichever build FFS_E2E_TARGET names (vite, the default: dist/; legacy: dist-legacy/gridwalk.html, until C1). Build first (npm run e2e does).
// The matrix below is a copy of the two tests' matrices. If a test's matrix changes, change it here too: the key count check (104 and 54) fails when they drift.
const fs = require('fs');
const E2E = require('./browser.cjs');

const GEN = JSON.parse(fs.readFileSync('tests/fingerprints/generators.json', 'utf8'));
const NEW = JSON.parse(fs.readFileSync('tests/fingerprints/settings-new.json', 'utf8'));
const BASE = JSON.parse(fs.readFileSync('tests/content/base.json', 'utf8')).settings;

(async () => {
  const browser = await E2E.launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await E2E.openEditor(page);
  const check = (name, ok, detail) => { console.log('fingerprints ' + name + ': ' + JSON.stringify({ ok, detail })); if (!ok) errors.push('check failed: ' + name + ' ' + JSON.stringify(detail)); };

  // Everything below runs in the page. The text hashed is JSON.stringify(Gridwalk.Model.serialize(map)), as in the tests.
  const got = await page.evaluate(async (base) => {
    const { Generators, Model } = window.Gridwalk;
    const hex = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');

    // ---- generators.json: the matrix of tests/fingerprints.test.ts
    const entries = [];
    const add = (setting, seed, label, opts) => entries.push([setting + ' | ' + seed + ' | ' + label, () => Generators.newMap(setting, seed, opts)]);
    for (const id of base) add(id, 'gridwalk', 'default');
    for (const id of base) add(id, 'fingerprint-b', 'default');
    for (const id of ['dungeon', 'village', 'forest', 'cavern', 'arena', 'town']) add(id, 'gridwalk', 'size 40x30', { width: 40, height: 30 });
    for (const id of ['dungeon', 'village', 'forest', 'cavern', 'tower', 'arena']) {
      const choices = Generators.levelChoices(id), n = choices[choices.length - 1];
      if (n !== Generators.defaultLevels(id)) add(id, 'gridwalk', 'levels ' + n, { levels: n });
    }
    for (const id of ['dungeon', 'village', 'forest']) {
      add(id, 'gridwalk', 'density sparse', { density: 'sparse' });
      add(id, 'gridwalk', 'density busy', { density: 'busy' });
      if (id !== 'village') add(id, 'gridwalk', 'hazards none', { hazards: 'none' });
      add(id, 'gridwalk', 'hazards many', { hazards: 'many' });
    }
    for (const s of Generators.SAMPLES) entries.push(['sample | ' + s.id, () => Generators.sample(s.id)]);
    const gen = {};
    for (const [key, make] of entries) {
      const m = make(), text = JSON.stringify(Model.serialize(m));
      let cells = 0, edges = 0, objects = 0;
      for (const L of m.levels) { for (const row of L.cells) for (const c of row) if (c) cells++; edges += L.edges.length; objects += L.objects.length; }
      gen[key] = { hash: (await hex(text)).slice(0, 16), width: m.levels[0].width, height: m.levels[0].height, levels: m.levels.length, cells, edges, objects };
    }

    // ---- settings-new.json: the matrix of tests/fingerprints-new.test.ts (every setting not in the base library)
    const fresh = {};
    for (const { settingId } of Model.SETTINGS.filter((s) => !base.includes(s.settingId))) {
      const levels = Math.max(...Generators.levelChoices(settingId));
      const cases = [['default', 'gridwalk', {}], ['default', 'fingerprint-b', {}], ['40x30 max levels', 'gridwalk', { width: 40, height: 30, levels }],
        ['busy', 'gridwalk', { density: 'busy' }], ['many hazards', 'gridwalk', { hazards: 'many' }], ['9x30', 'gridwalk', { width: 9, height: 30 }]];
      for (const [name, seed, options] of cases) fresh[[settingId, seed, name].join(' | ')] = await hex(JSON.stringify(Model.serialize(Generators.newMap(settingId, seed, options))));
    }
    return { gen, fresh };
  }, BASE);

  const compare = (name, want, have) => {
    const wk = Object.keys(want), hk = Object.keys(have);
    const missing = wk.filter((k) => !(k in have)), extra = hk.filter((k) => !(k in want));
    const moved = wk.filter((k) => k in have && JSON.stringify(want[k]) !== JSON.stringify(have[k]));
    check(name + ': the page computes the same ' + wk.length + ' keys as the pinned file', missing.length === 0 && extra.length === 0, { missing, extra });
    check(name + ': every pinned map is identical inside the built page', moved.length === 0, { moved: moved.slice(0, 10), count: moved.length });
    return wk.length;
  };
  const n = compare('generators.json', GEN, got.gen) + compare('settings-new.json', NEW, got.fresh);
  check('all 158 pinned maps were compared (104 + 54)', n === 158 && Object.keys(GEN).length === 104 && Object.keys(NEW).length === 54, { total: n, generators: Object.keys(GEN).length, settingsNew: Object.keys(NEW).length });
  console.log('target: ' + E2E.target + '; errors: ' + JSON.stringify(errors));
  await browser.close();
  if (errors.length) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
