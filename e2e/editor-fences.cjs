// Browser check of the wooden fence, the iron railing and the hedge (#55), with the real mouse and keyboard. Run `npm run build` first (npm run e2e does).
// Places all three with the Wall tool, changes one in the panel, draws them in the five looks (x-fences-{tactical,parchment,painted,print,inkwash}.png), walks against one
// (x-fences-fp-*.png), and opens Bird's-eye on the same map (x-fences-birdseye-*.png). The rules without a browser are in tests/fences.test.ts.
require('fs').mkdirSync('e2e/out', { recursive: true });
const E2E = require('./browser.cjs'), fs = require('fs');
const { WIDE } = require('./text-fit.cjs');
let failed = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (ok ? '' : ' ' + JSON.stringify(detail))); if (!ok) failed++; };

(async () => {
  const browser = await E2E.launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })).newPage(), errors = [];
    page.on('console', (m) => { if (m.type() === 'error' && !E2E.ignoreConsole(m) && !/WebGL/i.test(m.text())) errors.push(m.text().slice(0, 300)); });
    page.on('pageerror', (e) => { if (!/WebGL/.test(e.message)) errors.push('pageerror: ' + e.message); });
    await E2E.openEditor(page); await page.click('#new-create');
    const G = (fn, a) => page.evaluate(fn, a), wait = (ms) => page.waitForTimeout(ms || 80);
    const save = (name, url) => fs.writeFileSync('e2e/out/' + name, Buffer.from(url.split(',')[1], 'base64'));
    // open ground with a hut, so a fence can stand free, meet a corner and run into a wall
    await G(() => {
      const { Model: M, Editor: E } = Gridwalk, map = M.makeMap({ name: 'Farm', settingId: 'village', width: 14, height: 10 }), L = map.levels[0];
      for (let y = 0; y < 10; y++) for (let x = 0; x < 14; x++) L.cells[y][x] = M.makeCell(x < 9 ? 'grass' : 'dirt');
      for (let i = 0; i < 3; i++) { M.setEdge(L, 9 + i, 2, 'n', { type: 'wall' }); M.setEdge(L, 9 + i, 5, 'n', { type: 'wall' }); M.setEdge(L, 9, 2 + i, 'w', { type: 'wall' }); M.setEdge(L, 12, 2 + i, 'w', { type: 'wall' }); }
      L.objects.push(M.makeObject('statue', 4, 3, 0), M.makeObject('player_start', 4, 7, 0));
      E.setMap(map); const v = E.state.view; v.zoom = 60; v.ox = 40; v.oy = 60; E.invalidate();
    });
    const at = (x, y) => G(([x, y]) => { const v = Gridwalk.Editor.state.view, r = document.getElementById('cv').getBoundingClientRect(); return [r.left + v.ox + x * v.zoom, r.top + v.oy + y * v.zoom]; }, [x, y]);
    const drag = async (a, b) => { await page.mouse.move(...(await at(...a))); await page.mouse.down(); await page.mouse.move(...(await at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)), { steps: 3 }); await page.mouse.move(...(await at(...b)), { steps: 3 }); const said = await G(() => document.getElementById('stHover').textContent); await page.mouse.up(); await wait(); return said; };
    const kinds = () => G(() => { const n = {}; for (const e of Gridwalk.Editor.level().edges) { const k = e.type + ':' + e.variant; n[k] = (n[k] || 0) + 1; } return n; });

    // 1. the Wall tool: a Fence card, then a card for each kind, each with a picture
    await page.keyboard.press('w'); await page.locator('#toolOptions [data-wall="fence"]').click(); await wait();
    const cards = await G(() => [...document.querySelectorAll('#toolOptions [data-fence]')].map((b) => ({ name: b.textContent.trim(), full: b.getAttribute('aria-label'), on: b.getAttribute('aria-pressed'), drawn: b.querySelector('canvas').getContext('2d').getImageData(0, 78, 156, 1).data.some((v, i) => i % 4 === 3 && v > 200) })));
    check('the Fence card shows the three kinds, the wooden fence chosen', JSON.stringify(cards) === JSON.stringify([['Wooden', 'Wooden fence', 'true'], ['Railing', 'Iron railing', 'false'], ['Hedge', 'Hedge', 'false']].map(([name, full, on]) => ({ name, full, on, drawn: true }))), cards);
    const barName = () => G(() => document.getElementById('mapBar').innerText.replace(/\s+/g, ' '));
    check('the line under the map names the wooden fence', /Wooden fence/.test(await barName()), await barName());
    const clicks = {}; for (const v of ['wall', 'window', 'secret', 'erase', 'fence']) { await page.locator('#toolOptions [data-wall="' + v + '"]').click(); await wait(); clicks[v] = await G(() => document.querySelector('#mbKeys > :first-child').textContent); }
    check('the key line says what a click adds, card by card', JSON.stringify(clicks) === JSON.stringify({ wall: 'Click edgeadd a wall', window: 'Click edgeadd a window', secret: 'Click edgeadd a secret door', erase: 'Click edgetake it away', fence: 'Click edgeadd a fence' }), clicks);
    await page.screenshot({ path: 'e2e/out/x-fences-panel.png' });

    // 2. drawing with the mouse. A wooden yard round the statue with a gap in the south, a hedge that turns a corner, and a railing that runs into the hut
    const said = await drag([2.02, 2], [6.9, 2]);
    check('a drag says how long the fence is', said === 'Fence run 25 ft', said);
    await drag([2, 2.02], [2, 4.95]); await drag([7, 2.02], [7, 4.95]); await drag([2.02, 5], [3.95, 5]); await drag([5.02, 5], [6.95, 5]);
    check('fifteen sides of wooden fence stand on the map', (await kinds())['window:fence'] === 15, await kinds());
    await page.locator('#toolOptions [data-fence="hedge"]').click(); await drag([1.02, 8], [3.95, 8]); await drag([4, 8.02], [4, 9.95]);
    await page.locator('#toolOptions [data-fence="railing"]').click(); await drag([7.02, 4], [8.95, 4]);
    let k = await kinds(); check('the hedge and the railing stand too', k['window:hedge'] === 5 && k['window:railing'] === 2 && k['window:fence'] === 15, k);
    check('the line under the map names the iron railing', /Iron railing/.test(await barName()), await barName());
    await page.keyboard.press('Control+z'); await wait(); k = await kinds(); check('one Undo takes one drag away', !k['window:railing'] && k['window:hedge'] === 5, k);
    await page.keyboard.press('Control+y'); await wait();
    await page.keyboard.down('Alt'); await drag([2.02, 2], [2.95, 2]); await page.keyboard.up('Alt'); k = await kinds(); check('Alt+drag takes a side away', k['window:fence'] === 14, k);
    await page.keyboard.press('Control+z'); await wait(); await page.mouse.move(...(await at(13, 9.5))); await wait(200);
    await page.screenshot({ path: 'e2e/out/x-fences-map.png' });

    // 3. the panel of one side: it names the fence, changes its kind, and turns it into a window and back
    await page.keyboard.press('v'); await page.mouse.click(...(await at(3.5, 2))); await wait(150);
    const panel = () => G(() => { const q = (id) => { const e = document.getElementById(id); return e && e.value; }; return { title: document.querySelector('#selSection strong').textContent, type: q('prop-edge-type'), fence: q('prop-edge-fence'), window: q('prop-edge-window'), edge: Gridwalk.Model.getEdge(Gridwalk.Editor.level(), 3, 2, 'n') }; });
    let p = await panel(); check('a click on a fence shows Wooden fence, not Window', p.title === 'Wooden fence' && p.type === 'fence' && p.fence === 'fence' && p.window === null, p);
    await page.selectOption('#prop-edge-fence', 'hedge'); await wait(); p = await panel(); check('it changes into a hedge', p.title === 'Hedge' && p.edge.variant === 'hedge', p);
    await page.focus('#prop-edge-fence'); await page.selectOption('#prop-edge-fence', 'railing'); await wait(150); p = await panel(); check('after another change the name follows, and the list keeps the keyboard', p.title === 'Iron railing' && (await G(() => document.activeElement.id)) === 'prop-edge-fence', p);
    await page.selectOption('#prop-edge-type', 'window'); await wait(); p = await panel(); check('it changes into a window', p.title === 'Window' && p.window === '' && p.fence === null && p.edge.type === 'window' && p.edge.variant === null, p);
    await page.selectOption('#prop-edge-type', 'fence'); await wait(); p = await panel(); check('and back into a fence, of the kind chosen last', p.title === 'Iron railing' && p.edge.variant === 'railing', p);
    await page.selectOption('#prop-edge-fence', 'fence'); await wait();

    // 4. the looks: in each one a fence is told from bare floor, from a wall and from a window, and is thinner than a wall
    for (const style of ['tactical', 'parchment', 'painted', 'print', 'inkwash']) {
      save('x-fences-' + style + '.png', await G((style) => Gridwalk.Render2D.renderToCanvas(Gridwalk.Editor.state.map, Gridwalk.Editor.level(), 64, { styleId: style }).toDataURL(), style));
      const seen = await G((style) => { // a strip across one side in the middle of the floor: how many of its pixels each kind changes
        const M = Gridwalk.Model, px = 60, m = Gridwalk.Render2D.STYLES[style].sketch ? px : 0, shot = (edge) => { const map = M.makeMap({ settingId: 'village', width: 3, height: 4 }), L = map.levels[0]; for (let y = 0; y < 4; y++) for (let x = 0; x < 3; x++) L.cells[y][x] = M.makeCell('dirt'); L.lighting.ambient = 1; if (edge) M.setEdge(L, 1, 2, 'n', edge); return Gridwalk.Render2D.renderToCanvas(map, L, px, { styleId: style, showGrid: false }).getContext('2d').getImageData(m + px + 6, m + px * 2 - 24, px - 12, 48).data; };
        const bare = shot(null), dark = (d) => { let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - bare[i]) + Math.abs(d[i + 1] - bare[i + 1]) + Math.abs(d[i + 2] - bare[i + 2]) > 90) n++; return n; }, of = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 90) n++; return n; };
        const wall = shot({ type: 'wall' }), win = shot({ type: 'window' }), out = { wall: dark(wall) }; // the numbers are pixels
        for (const variant of ['fence', 'railing', 'hedge']) { const d = shot({ type: 'window', variant }); out[variant] = { ink: dark(d), wall: of(d, wall), window: of(d, win) }; }
        return out;
      }, style);
      check(style + ': every kind shows on the floor and looks like neither a wall nor a window', ['fence', 'railing', 'hedge'].every((v) => seen[v].ink > 60 && seen[v].wall > 60 && seen[v].window > 60), seen);
    }

    const sheet = await G(() => { const l = Gridwalk.IO.matPages(Gridwalk.Editor.state.map, 0, false, 'letter').layout, of = {}; for (const s of l.sections) for (const e of s.marks) of[e.symbol.name] = [e.symbol.mark, !!e.symbol.low]; return of; });
    check('the mat sheet names each kind and draws it as a broken line', JSON.stringify([sheet['Wooden fence'], sheet['Iron railing'], sheet.Hedge]) === JSON.stringify([['F', true], ['R', true], ['H', true]]) && !sheet.Window, sheet);
    const keyed = await G(() => { const M = Gridwalk.Model, names = (hedgeToo) => { const map = M.makeMap({ settingId: 'village', width: 6, height: 4 }), L = map.levels[0]; for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) L.cells[y][x] = M.makeCell('grass'); M.setEdge(L, 2, 2, 'n', { type: 'window', variant: 'hedge' }); if (hedgeToo) L.objects.push(M.makeObject('hedge', 3, 0, 0)); return Gridwalk.IO.matPages(map, 0, false, 'letter').layout.sections[0].legend.map((k) => k.name).filter((n) => /Hedge/.test(n)); }; return [names(false), names(true)]; });
    check('with the Hedge object on the map too, the key tells the two apart', JSON.stringify(keyed) === JSON.stringify([['Hedge'], ['Hedge between squares', 'Hedge']]), keyed);

    // 5. Walk, with the keyboard: the fence stops you, the statue behind it still shows, and looking down shows more of the fence
    await page.mouse.click(...(await at(4.5, 7.5))); await wait(); // from a list of the panel, Tab would go to the next field
    await page.keyboard.press('Tab'); await page.waitForFunction(() => Gridwalk.Raycaster.isActive(), null, { timeout: 15000 });
    await G(() => Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 }));
    await page.waitForFunction(() => Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 });
    const pose = (o) => G((o) => Gridwalk.Raycaster.poke(Object.assign({ pitch: 0, vx: 0, vy: 0 }, o)), o);
    const frame = () => G(() => { Gridwalk.Raycaster.renderOnce(); return document.getElementById('fp').toDataURL(); });
    const walk = async (from, past, done) => { await pose(from); await page.keyboard.down('w'); await page.waitForFunction(done, past, { timeout: 8000 }).catch(() => {}); await wait(1200); await page.keyboard.up('w'); return G(() => { const d = Gridwalk.Raycaster.debug(); return [d.x, d.y]; }); };
    const stop = await walk({ x: 3.5, y: 6.4, a: -Math.PI / 2 }, 5.4, (y) => Gridwalk.Raycaster.debug().y < y);
    check('W walks up to the fence and no further', stop[1] > 5.1 && stop[1] < 5.4, stop);
    const gap = await walk({ x: 4.5, y: 6.4, a: -Math.PI / 2 }, 4.9, (y) => Gridwalk.Raycaster.debug().y < y);
    check('the gap in the fence lets you through', gap[1] < 4.9, gap);
    const rail = await walk({ x: 8.5, y: 6.4, a: -Math.PI / 2 }, 4.4, (y) => Gridwalk.Raycaster.debug().y < y);
    check('the railing stops you', rail[1] > 4.1 && rail[1] < 4.4, rail);
    await pose({ x: 4.5, y: 6.6, a: -Math.PI / 2 }); save('x-fences-fp-yard.png', await frame());
    await pose({ x: 2.6, y: 7.3, a: 0.9 }); save('x-fences-fp-hedge.png', await frame());
    await pose({ x: 7.7, y: 5.2, a: -1.4 }); save('x-fences-fp-railing.png', await frame());
    // One frame without a statue and one with it, past each kind of edge: how much of the statue shows.
    const differ = async (edge) => { // the pixels that the statue changes
      const shots = [];
      for (const thing of [false, true]) {
        await page.keyboard.press('Escape'); await wait(120);
        await G(([edge, thing]) => { const M = Gridwalk.Model, map = M.makeMap({ settingId: 'village', width: 9, height: 3 }), L = map.levels[0]; for (let x = 0; x < 9; x++) for (let y = 0; y < 3; y++) L.cells[y][x] = M.makeCell('grass'); if (edge) for (let y = 0; y < 3; y++) M.setEdge(L, 4, y, 'w', edge); if (thing) L.objects.push(M.makeObject('statue', 5, 1, 0)); Gridwalk.Editor.setMap(map); }, [edge, thing]);
        await page.keyboard.press('Tab'); await page.waitForFunction(() => Gridwalk.Raycaster.isActive() && Gridwalk.Raycaster.debug().fade === 0, null, { timeout: 15000 });
        await pose({ x: 2.5, y: 1.5, a: 0 });
        shots.push(await G(() => { Gridwalk.Raycaster.renderOnce(); const c = document.getElementById('fp'); return [...new Uint32Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer)]; }));
      }
      let n = 0; for (let i = 0; i < shots[0].length; i++) if (shots[0][i] !== shots[1][i]) n++; return n;
    };
    const free = await differ(null), wood = await differ({ type: 'window', variant: 'fence' }), iron = await differ({ type: 'window', variant: 'railing' }), hedge = await differ({ type: 'window', variant: 'hedge' }), wall = await differ({ type: 'wall' });
    check('a statue shows over and between: all of it bare, most past a railing, less past a fence, least past a hedge, none past a wall', wall === 0 && hedge > 500 && wood > hedge && iron > wood && free > iron, { free, iron, wood, hedge, wall });
    await page.keyboard.press('Escape'); await wait(150);

    // 6. words in the panel, also in the wider letters of GitHub's machines
    for (const wide of [false, true]) {
      if (wide) await page.addStyleTag({ content: WIDE + ' * { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
      await page.keyboard.press('w'); await page.locator('#toolOptions [data-wall="fence"]').click(); await wait(150);
      const bad = await G(() => {
        const out = [], panel = document.getElementById('left').getBoundingClientRect();
        for (const el of document.querySelectorAll('#wallHint, #optHow, #toolOptions .cat-item')) {
          const r = el.getBoundingClientRect(); if (r.right > panel.right + 0.5 || el.scrollWidth > el.clientWidth + 1) out.push('sticks out: ' + el.textContent);
          const lines = new Map(), n = (el.classList.contains('cat-item') ? el.lastChild : el).firstChild; /* on a card the name follows the picture */ for (const m of n.data.matchAll(/[^ \n]+/g)) { const q = document.createRange(); q.setStart(n, m.index); q.setEnd(n, m.index + m[0].length); for (const b of q.getClientRects()) lines.set(Math.round(b.top), (lines.get(Math.round(b.top)) || 0) + 1); }
          const last = [...lines].sort((a, b) => a[0] - b[0]).pop(); if (lines.size > 1 && last[1] === 1 && !/\u00a0\S+$/.test(n.data)) out.push('one word: ' + el.textContent);
        }
        return out;
      });
      check('the Wall panel fits, with no last line of one word' + (wide ? ', in wide letters' : ''), !bad.length, bad);
      await page.locator('#left').screenshot({ path: 'e2e/out/x-fences-panel' + (wide ? '-wide' : '-only') + '.png' });
    }
    check('no errors in the editor', !errors.length, errors);

    // 7. Bird's-eye: the same map over the shared server. A fence stands low, and in its Walk the walker stops at it
    const b = await (await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' })).newPage(), berrors = []; b.on('pageerror', (e) => berrors.push(e.message));
    await b.goto(await E2E.url('/birdseye/index.html'));
    const started = await b.waitForFunction(() => window.Spike && window.Spike.world, null, { timeout: 30000 }).then(() => true, (e) => { if (E2E.isChromium) throw e; return false; });
    if (!started) E2E.skip("Bird's-eye fences (section 7)", "Bird's-eye did not start within 30 s");
    else {
      const map = await G(() => { const M = Gridwalk.Model, map = M.makeMap({ name: 'Yard', settingId: 'village', width: 8, height: 6 }), L = map.levels[0]; for (let y = 0; y < 6; y++) for (let x = 0; x < 8; x++) L.cells[y][x] = M.makeCell('grass'); for (let y = 0; y < 2; y++) for (const [v, i] of [['fence', 0], ['railing', 1], ['hedge', 2]]) M.setEdge(L, 4, y + i * 2, 'w', { type: 'window', variant: v }); return M.serialize(map); });
      await b.setInputFiles('#file', { name: 'yard.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(map)) });
      await b.waitForFunction(() => Spike.world.map.levels[0].width === 8, null, { timeout: 15000 });
      const tall = await b.evaluate(() => { const lv = Spike.world.levels[0], box = new Spike.THREE.Box3(), one = new Spike.THREE.Box3(), m = new Spike.THREE.Matrix4(); let n = 0; lv.group.updateMatrixWorld(true); for (const o of lv.rise.props) o.traverse((q) => { if (!q.isMesh) return; q.geometry.computeBoundingBox(); const add = (mm) => { one.copy(q.geometry.boundingBox).applyMatrix4(mm); box.union(one); n++; }; if (q.isInstancedMesh) for (let i = 0; i < q.count; i++) { q.getMatrixAt(i, m); add(m.premultiply(q.matrixWorld)); } else add(q.matrixWorld); }); return { n, top: box.max.y, x: [box.min.x, box.max.x] }; });
      check("Bird's-eye draws the fences low and on their line", tall.n > 20 && tall.top > 0.7 && tall.top < 1 && tall.x[0] > 3.7 && tall.x[1] < 4.3, tall);
      await b.evaluate(() => { Object.assign(Spike.state, { dist: 11, pitch: 0.7, yaw: 2.6 }); }); await b.waitForTimeout(700); await b.screenshot({ path: 'e2e/out/x-fences-birdseye-over.png' });
      await b.keyboard.press('Tab'); await b.waitForFunction(() => Spike.state.mode === 'walk');
      for (const [v, z] of [['fence', 1], ['railing', 3], ['hedge', 5]]) {
        await b.evaluate((z) => Object.assign(Spike.state.P, { x: 2.5, z, a: 0, pitch: 0, vx: 0, vz: 0 }), z); await b.keyboard.down('w');
        await b.waitForFunction(() => Spike.state.P.x > 3.6, null, { timeout: 15000 }).catch(() => {}); await b.waitForTimeout(700); await b.keyboard.up('w');
        const x = await b.evaluate(() => Spike.state.P.x); check("Bird's-eye Walk stops at the " + v, x > 3.6 && x < 3.85, x);
      }
      await b.evaluate(() => Object.assign(Spike.state.P, { x: 2.3, z: 3, a: 0.2, pitch: -0.1, vx: 0, vz: 0 })); await b.waitForTimeout(500); await b.screenshot({ path: 'e2e/out/x-fences-birdseye-walk.png' });
      check("no errors in Bird's-eye", !berrors.length, berrors);

      // 8. Bird's-eye from the editor, which hands over the creatures' pictures: what a fence does to the pins over markers and to the creatures beside it
      page.on('pageerror', (e) => berrors.push(e.message));
      const seen = {};
      for (const kind of ['none', 'fence', 'railing', 'hedge', 'wall', 'drop', 'gate']) { // drop: a fence at the edge of the floor. gate: gates in place of the fence, closed and locked by turns
        await G((kind) => { const M = Gridwalk.Model, map = M.makeMap({ name: 'Pins ' + kind, settingId: 'village', width: 12, height: 9 }), L = map.levels[0]; for (let y = kind === 'drop' ? 4 : 0; y < 9; y++) for (let x = 0; x < 12; x++) L.cells[y][x] = M.makeCell('grass');
          if (kind !== 'none') for (let x = 0; x < 12; x++) M.setEdge(L, x, 4, 'n', kind === 'wall' ? { type: 'wall' } : kind === 'gate' ? { type: 'door', variant: 'gate', state: x % 2 ? 'locked' : 'closed' } : { type: 'window', variant: kind === 'drop' ? 'fence' : kind });
          L.objects.push(M.makeObject('knight', 2, 4, 0), M.makeObject('ogre', 5, 4, 0)); if (kind !== 'drop') L.objects.push(M.makeObject('npc', 8, 3, 0), M.makeObject('boss', 10, 2, 0)); Gridwalk.Editor.setMap(map); }, kind);
        await page.click('#btnView3d'); await page.waitForFunction((n) => { const w = document.querySelector('.view3d iframe')?.contentWindow; return w && w.Spike && w.Spike.world && w.Spike.world.map.name === n; }, 'Pins ' + kind, { timeout: 30000 }); await wait(1200);
        const from = (pitch) => G(async (pitch) => { const s = document.querySelector('.view3d iframe').contentWindow.Spike, lv = s.world.levels[0], up = new s.THREE.Vector3(), m = new s.THREE.Matrix4(); Object.assign(s.state, { yaw: Math.PI / 2, pitch, dist: 11 }); await new Promise((r) => { let i = 0; const f = () => (++i > 4 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
          const lean = Object.fromEntries(lv.stand.types.map((t) => { t.im.getMatrixAt(0, m); up.setFromMatrixColumn(m, 1).normalize(); return [t.xz[0] < 4 ? 'knight' : 'ogre', Math.round(Math.acos(Math.min(1, up.y)) * 100) / 100]; })); return { pins: (lv.pins ? lv.pins.shown : []).map((id) => lv.L.objects.find((o) => o.id === id).typeId).join(), lean }; }, pitch);
        const low = await from(0.8); await page.screenshot({ path: 'e2e/out/x-fences-birdseye-pins-' + kind + '.png' });
        const high = await from(1.35); await page.screenshot({ path: 'e2e/out/x-fences-birdseye-lean-' + kind + '.png' });
        seen[kind] = { low: low.pins, high: high.pins, knight: high.lean.knight, ogre: high.lean.ogre };
        await page.click('#btnView2d'); await page.waitForSelector('.view3d', { state: 'detached' });
      }
      check('a wall puts a pin over both markers behind it, a fence, a railing or a shut gate over none, and a hedge only over the one right behind it', seen.wall.low === 'npc,boss' && !seen.none.low && !seen.fence.low && !seen.railing.low && !seen.gate.low && seen.hedge.low === 'npc' && !seen.hedge.high, seen);
      check('beside a fence or a gate a creature leans back further than beside a wall, and as far at the edge of the floor', ['fence', 'railing', 'drop', 'gate'].every((k) => seen[k].knight > seen.wall.knight + 0.05 && seen[k].ogre > seen.wall.ogre + 0.1) && seen.hedge.ogre > seen.wall.ogre + 0.05 && seen.hedge.knight >= seen.wall.knight && seen.none.ogre > seen.fence.ogre, seen);
      check("no errors in Bird's-eye from the editor", !berrors.length, berrors);
    }
  } finally { await browser.close(); }
  console.log(failed ? failed + ' check(s) failed' : 'all fence checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
