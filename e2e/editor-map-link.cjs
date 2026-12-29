// Browser check of the Share window and of opening a map link (issue #81), in Chromium, Firefox and WebKit, with real clicks and keys.
// Run `npm run build` first (npm run e2e does). Prints PASS/FAIL lines, writes pictures to e2e/out/link-*.png, exits non-zero on any failure.
// Every check of a players' link reads the decoded link, never the screen. The link is decoded here with Node's own zlib, as
// docs/SCHEMA.md ("Map links") describes it, so the check does not lean on the editor's reader.
require('fs').mkdirSync('e2e/out', { recursive: true });
const zlib = require('zlib');
const E2E = require('./browser.cjs');
let failed = 0;
const report = (name, ok, detail) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + name + (ok || detail === undefined ? '' : ' ' + JSON.stringify(detail).slice(0, 600))); if (!ok) failed++; };

const decode = (link) => JSON.parse(zlib.inflateSync(Buffer.from(link.slice(link.indexOf('#map=1.') + 7), 'base64url')).toString('utf8'));
const hashOf = (link) => link.slice(link.indexOf('#'));
const plain = (s) => s.replace(/\s+/g, ' ').trim();

/** Holds the browser's compression streams while window.__holding is true, so that "being made" and "being read" can be looked at. */
function gate(holding) {
  window.__holding = holding;
  window.__waiting = [];
  window.__release = (at) => window.__waiting[at]();
  window.__releaseAll = () => { window.__holding = false; window.__waiting.splice(0).forEach((go) => go()); };
  for (const name of ['CompressionStream', 'DecompressionStream']) {
    const Real = window[name];
    window[name] = class {
      constructor(format) {
        const inner = new Real(format);
        const held = new TransformStream({ transform: async (chunk, out) => { if (window.__holding) await new Promise((go) => window.__waiting.push(go)); out.enqueue(chunk); } });
        held.readable.pipeTo(inner.writable).catch(() => {});
        this.writable = held.writable;
        this.readable = inner.readable;
      }
    };
  }
}

/** A hand-drawn map of two levels: a secret door in a wall and one that stands alone, a label, a note, a creature, a hidden trap, a DM marker,
    a chest under a rug, and stairs that join the levels. */
function drawn() {
  const { Model: M, Editor } = Gridwalk, map = M.makeMap({ name: 'Smugglers under the mill', width: 16, height: 11 });
  map.levels[0].name = 'The wet cellar';
  map.levels.push(M.makeLevel({ name: 'Where the chest is', width: 16, height: 11, elevation: -10 }));
  for (const L of map.levels) {
    for (let y = 1; y < 10; y++) for (let x = 1; x < 15; x++) L.cells[y][x] = M.makeCell('stone');
    for (let x = 1; x < 15; x++) { M.setEdge(L, x, 1, 'n', { type: 'wall' }); M.setEdge(L, x, 10, 'n', { type: 'wall' }); }
    for (let y = 1; y < 10; y++) { M.setEdge(L, 1, y, 'w', { type: 'wall' }); M.setEdge(L, 15, y, 'w', { type: 'wall' }); }
  }
  const [a, b] = map.levels;
  for (let y = 1; y < 10; y++) M.setEdge(a, 8, y, 'w', { type: y === 3 ? 'secret' : y === 6 ? 'door' : 'wall' });
  M.setEdge(a, 12, 5, 'w', { type: 'secret' });
  a.cells[2][2].note = 'The floor sounds hollow here.';
  const put = (L, type, x, y, label) => { const o = M.makeObject(type, x, y); if (label) o.props.label = label; L.objects.push(o); return o; };
  put(a, 'chest', 4, 3); put(a, 'rug', 4, 2); put(a, 'crate', 10, 2, 'Skiv keeps it here'); put(a, 'goblin', 11, 7); put(a, 'pit', 3, 8); put(a, 'note_pin', 13, 8);
  const down = put(a, 'stairs_down', 2, 5), up = put(b, 'stairs_up', 2, 5);
  Object.assign(down.props, { linkedLevelId: b.id, linkedObjectId: up.id });
  Object.assign(up.props, { linkedLevelId: a.id, linkedObjectId: down.id });
  put(b, 'table', 7, 4);
  Editor.setMap(M.migrate(M.serialize(map)));
}
/** A hand-drawn map whose floors and walls are drawn at random, so that its link is long. levels: the size of each level, in squares a side.
    Seeded, so that every run builds the same map. */
function noisy(sizes) {
  const { Model: M, Editor } = Gridwalk, floors = M.TERRAINS.map((t) => t.terrainId);
  let s = 7;
  const rnd = (n) => (s = (s * 48271) % 2147483647) % n;
  const map = M.makeMap({ name: 'Noise', width: sizes[0], height: sizes[0] });
  map.levels = sizes.map((size, i) => {
    const L = M.makeLevel({ name: 'Level ' + (i + 1), width: size, height: size });
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) L.cells[y][x] = M.makeCell(floors[rnd(floors.length)]);
    for (let n = 0; n < Math.min(4000, size * size / 4); n++) M.setEdge(L, rnd(size), rnd(size), rnd(2) ? 'n' : 'w', { type: rnd(3) ? 'wall' : 'window' });
    return L;
  });
  Editor.setMap(map);
}
/** Holds the reading of a file until window.__releaseFile(), so that the Share window can be opened while a file is still on its way. */
function slowFiles() {
  let go;
  const wait = new Promise((done) => { go = done; });
  window.__releaseFile = go;
  const text = Blob.prototype.text, read = FileReader.prototype.readAsText;
  Blob.prototype.text = function () { return wait.then(() => text.call(this)); };
  FileReader.prototype.readAsText = function (...args) { wait.then(() => read.apply(this, args)); };
}
/** A browser whose clipboard says no, when window.__refuse() is called. */
function refusing() {
  const waiting = [];
  window.__refuse = () => waiting.splice(0).forEach((no) => no(new Error('refused')));
  navigator.clipboard.writeText = () => new Promise((ok, no) => waiting.push(no));
}
/** The map on screen with every id replaced by its place, so that two maps can be compared apart from their ids. */
function shape() {
  const m = Gridwalk.Model.canonical(Gridwalk.Editor.state.map), names = new Map();
  m.levels.forEach((L, i) => { names.set(L.id, 'level ' + i); L.objects.forEach((o, j) => names.set(o.id, 'object ' + i + ' ' + j)); });
  m.id = '';
  for (const L of m.levels) {
    L.id = names.get(L.id);
    for (const o of L.objects) {
      o.id = names.get(o.id);
      o.props.linkedLevelId = names.get(o.props.linkedLevelId) || null;
      o.props.linkedObjectId = names.get(o.props.linkedObjectId) || null;
    }
  }
  return JSON.stringify(m);
}

(async () => {
  const browser = await E2E.launch();
  const errors = [], contexts = [];
  try {
    const BASE = await E2E.url('/');
    /** A fresh browser context and a page of the editor. opts: width, height, init (run before the page loads), initArg, path, start (leave the New map window). */
    async function fresh(opts = {}) {
      const context = await browser.newContext({ viewport: { width: opts.width || 1440, height: opts.height || 900 } });
      contexts.push(context);
      if (E2E.isChromium) await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
      if (opts.init) await context.addInitScript(opts.init, opts.initArg);
      const page = await openIn(context, opts.path);
      if (!opts.path && !opts.start) { await page.keyboard.press('Escape'); await closed(page); }
      return page;
    }
    async function openIn(context, path) {
      const page = await context.newPage();
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      page.on('console', (m) => { if (!E2E.ignoreConsole(m) && m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300)); });
      await E2E.openEditor(page, { path: path || '/' });
      return page;
    }
    const closed = (page) => page.waitForFunction(() => document.getElementById('modalRoot').hidden);
    const hasMap = (page) => page.waitForFunction(() => !!Gridwalk.Editor.state.map);
    const modalText = (page) => page.evaluate(() => (document.getElementById('modalRoot').hidden ? '' : document.getElementById('modalRoot').innerText));
    const banner = (page) => page.evaluate(() => [...document.querySelectorAll('.toast')].map((e) => e.innerText).join(' | '));
    const status = (page) => page.evaluate(() => document.getElementById('stTool').innerText);
    const share = async (page) => { await page.click('#btnShare'); await page.waitForSelector('#share-body'); };
    const field = (page) => page.evaluate(() => document.getElementById('share-link').value);
    const linkReady = async (page) => { await page.waitForFunction(() => { const f = document.getElementById('share-link'); return !!f && /^http/.test(f.value); }, null, { timeout: 30000 }); return field(page); };
    /** Both link rows are past "being made". */
    const bothDone = (page) => page.waitForFunction(() => ![...document.querySelectorAll('.share-size')].some((e) => /making/.test(e.textContent)) && !!document.querySelector('.share-way'), null, { timeout: 60000 });
    const choose = (page, way) => page.click('.share-way[data-way="' + way + '"] b');
    /** What a screen reader has been told in the open Share window. */
    const news = (page) => page.evaluate(() => (document.querySelector('.share-news') || {}).textContent || '');
    /** Where the sentence about a long link stands: in which row, and whether it is in view above the window's buttons. */
    const longLine = (page) => page.evaluate(() => {
      const e = document.querySelector('#modalRoot .share-long'), m = e.closest('.modal'), r = e.getBoundingClientRect(), row = e.closest('.share-way');
      return { row: row ? row.dataset.way : null, seen: r.height > 0 && r.top >= m.getBoundingClientRect().top && r.bottom <= m.querySelector('.foot').getBoundingClientRect().top + 1, top: Math.round(r.top), bottom: Math.round(r.bottom), buttons: Math.round(m.querySelector('.foot').getBoundingClientRect().top) };
    });
    const look = (page) => page.evaluate(() => {
      const rows = {};
      for (const r of document.querySelectorAll('.share-way')) rows[r.dataset.way] = { text: r.innerText.replace(/\s+/g, ' '), checked: r.querySelector('input').checked, disabled: r.querySelector('input').disabled, on: r.classList.contains('on') };
      const go = document.querySelector('#modalRoot .foot .btn:last-child'), f = document.getElementById('share-link'), box = document.querySelector('.share-linkbox');
      return { rows, go: go.textContent, goId: go.id, goOff: go.disabled, field: f.value, placeholder: f.placeholder, box: !box.hidden, boxText: box.innerText.replace(/\s+/g, ' '), kase: document.getElementById('share-body').dataset.case, has: document.getElementById('share-body').dataset.hasLink };
    });
    const close = async (page) => { await page.keyboard.press('Escape'); await closed(page); };
    /** The first explanation of the players' row, and the line about the setting with its colour. textContent with plain spaces, so that a level name is read as it stands. */
    const playersWords = (page) => page.evaluate(() => {
      const row = document.querySelector('.share-way[data-way="players"]'), about = row.querySelector('.share-size + small'), line = row.querySelector('.share-setting');
      const tidy = (e) => (e ? e.textContent.replace(/\s+/g, ' ') : null);
      return { about: tidy(about), line: line && line.getClientRects().length ? tidy(line) : null, quiet: !!line && getComputedStyle(line).color === getComputedStyle(about).color, elements: about.childElementCount };
    });
    const button = (page) => page.evaluate(() => { const b = document.querySelector('#modalRoot .foot .btn:last-child'); return { text: b.textContent, width: b.getBoundingClientRect().width, held: document.activeElement === b, off: b.disabled }; });
    /** Note each text that the page hands to the clipboard, and still hand it on. */
    const listen = (page) => page.evaluate(() => {
      const first = !window.__given;
      window.__given = [];
      if (!first) return;
      const real = navigator.clipboard.writeText.bind(navigator.clipboard);
      navigator.clipboard.writeText = (text) => { window.__given.push(text); return real(text); };
    });
    /** What can be read back from the clipboard, or null where this browser cannot show it. Chromium is asked. Firefox gets a paste with the keyboard
        into a box that is put on the page for this. Playwright's WebKit on Windows pastes the computer's own clipboard instead of what the page wrote,
        so nothing is read there. What is read is only ever compared, never printed. */
    async function readBack(page) {
      if (E2E.isChromium) return page.evaluate(() => navigator.clipboard.readText());
      if (E2E.name !== 'firefox') return null;
      await page.evaluate(() => { const t = document.createElement('textarea'); t.id = 'paste-here'; t.style.cssText = 'position:fixed;left:0;top:0;z-index:99'; document.body.append(t); t.focus(); });
      await page.keyboard.press('Control+v');
      return page.evaluate(() => { const t = document.getElementById('paste-here'), v = t.value; t.remove(); return v || null; });
    }
    async function copyAndCheck(page, what) {
      const link = await field(page), whom = await page.evaluate(() => document.getElementById('share-players-way').checked) ? 'players' : 'another game master';
      await listen(page);
      await page.click('#share-copy');
      await page.waitForFunction((words) => { const t = document.getElementById('stTool').textContent; return t.includes(words) || /Selected for you/.test(t); }, 'Link copied for ' + whom + '.', { timeout: 10000 }).catch(() => {}); // the message of an earlier copy can still stand there
      const said = await status(page), given = await page.evaluate(() => window.__given);
      report(what + ': the message says whom the copied link is for', said.includes('Link copied for ' + whom + '.'), said);
      report(what + ': Copy link hands the clipboard exactly the text in the field', /Link copied/.test(said) && given.length === 1 && given[0] === link, { said, times: given.length });
      await close(page);
      const held = await readBack(page);
      if (held === null) E2E.skip(what + ': reading the clipboard back', 'this browser does not show what the page wrote');
      else report(what + ': the clipboard holds exactly the text in the field', held === link, { fieldLength: link.length, heldLength: held.length });
    }

    // ---- 1 and 2. The two links of a drawn map -----------------------------------------------------------------------------
    {
      const page = await fresh();
      await page.evaluate(drawn);
      await page.click('#rail-levels');
      await page.selectOption('#prop-level-edges', 'open');
      report('1. The Levels panel set the open drop', await page.evaluate(() => Gridwalk.Editor.level().lighting.openEdges === true));
      const mine = await page.evaluate(shape);
      await share(page);
      const link = await linkReady(page);
      await bothDone(page);
      let v = await look(page);
      report('1. The players\' link is chosen at the start, and it is a map link to this page', v.rows.players.checked && v.rows.players.on && !v.rows.link.checked && link.startsWith(BASE + '#map=1.') && v.goId === 'share-copy' && !v.goOff && v.kase === 'hand' && v.has === 'yes', v);
      report('1. Under each link row stands its length', v.rows.players.text.includes('(about ' + link.length.toLocaleString('en-US') + ' characters)') && /\(about [\d,]+ characters\)/.test(v.rows.link.text), [v.rows.players.text, v.rows.link.text, link.length]);
      report('1. The players\' row says what is left out', ['secret doors', 'hidden traps', 'DM markers', 'labels', 'notes', 'creatures', 'the names of the map and the level', 'hidden under other pieces'].every((w) => v.rows.players.text.includes(w)), v.rows.players.text);
      let words = await playersWords(page);
      report('1. The players\' row names the level that goes out', words.about.startsWith('Only this level: “The wet cellar” (level 1 of 2), as your players may see it. Left out: '), words.about);
      report('1. A line of its own says that players see the setting, in the quiet colour', words.line === 'Players also see the setting: Dungeon.' && words.quiet, words);
      report('1. The picture row no longer speaks of the level you are looking at', v.rows.image.text.includes('A picture of one level, for a virtual tabletop') && !v.rows.image.text.includes('you are looking at'), v.rows.image.text);
      report('1. It says that one piece lies hidden and that one secret door shows as a lone wall', v.rows.players.text.includes('Also left out: 1 piece, because it lies under another or has an unusual size.') && v.rows.players.text.includes('This is the Player copy, but a secret door shows as a lone wall. Draw walls beside it to hide it.'), v.rows.players.text);
      await page.screenshot({ path: 'e2e/out/link-drawn.png' });
      const packed = decode(link), [version, , name, , , seed, levels] = packed, text = JSON.stringify(packed);
      const [levelName, , , , lighting, floors, , edges, objects] = levels[0];
      const types = objects.map((o) => o[0]).sort();
      report('1. Decoded: one level, no map name, level name or seed', version === 1 && levels.length === 1 && name === 'Shared map' && levelName === 'Level 1' && seed === null, [version, name, levelName, seed, levels.length]);
      report('1. Decoded: no secret door, note or label', !edges.some((e) => e[0] === 'secret') && floors.every((f) => f[3] === '') && objects.every((o) => !o[6] || !o[6].label), { edges: edges.map((e) => e[0]), floors });
      report('1. Decoded: no creature, hidden trap, DM marker or chest under the rug, and no stairs that lead to another level', types.join() === 'crate,rug,stairs_down' && objects.every((o) => !o[6] || (o[6].linkedLevelId === undefined && o[6].linkedObjectId === undefined)), types);
      report('1. Decoded: no word of the game master\'s', ['Smugglers', 'wet cellar', 'chest', 'hollow', 'Skiv', 'goblin', 'note_pin', 'pit', 'secret'].every((w) => !text.includes(w)), text.slice(0, 200));
      report('1. Decoded: the open drop is in the link', !!lighting[4] && lighting[4].openEdges === true, lighting);
      await copyAndCheck(page, '1. Players\' link');

      const other = await fresh({ path: '/' + hashOf(link) });
      await hasMap(other);
      const got = await other.evaluate(() => { const m = Gridwalk.Editor.state.map, L = m.levels[0]; return { name: m.name, levels: m.levels.length, open: L.lighting.openEdges, types: L.objects.map((o) => o.typeId).sort().join(), hash: location.hash, dialog: !document.getElementById('modalRoot').hidden }; });
      report('1. A fresh browser opens it: the one level with the open drop, no window, and the address cleared', got.name === 'Shared map' && got.levels === 1 && got.open === true && got.types === 'crate,rug,stairs_down' && got.hash === '' && !got.dialog, got);
      report('1. It says that a shared map was opened', /^Opened the shared map\. Press Tab on the map to walk it\./.test(await status(other)), await status(other));
      await other.screenshot({ path: 'e2e/out/link-player-sees.png' });

      await share(page); await bothDone(page); await choose(page, 'link');
      const dmLink = await linkReady(page);
      v = await look(page);
      report('2. The game master\'s row says what the link shows', v.rows.link.checked && v.rows.link.text.endsWith('It shows secret doors, traps, labels and notes, so it is only for someone who may see them.') && v.rows.link.text.includes('Anyone who opens this link gets this exact map.') && v.has === 'yes', v.rows.link.text);
      const whole = decode(dmLink);
      report('2. Decoded: every level, the names, the secret doors, the note, the label and the hidden pieces', whole[6].length === 2 && whole[2] === 'Smugglers under the mill' && ['secret', 'hollow', 'Skiv', 'goblin', 'chest', 'pit', 'note_pin', 'openEdges'].every((w) => JSON.stringify(whole).includes(w)));
      await copyAndCheck(page, '2. Game master\'s link');
      const third = await fresh({ path: '/' + hashOf(dmLink) });
      await hasMap(third);
      report('2. A fresh browser gets the same map apart from its ids, with every level and the open drop', (await third.evaluate(shape)) === mine && (await third.evaluate(() => Gridwalk.Editor.state.map.levels[0].lighting.openEdges)) === true);
      report('2. It names the map', /^Opened the shared map “Smugglers under the mill”\./.test(await status(third)), await status(third));
    }

    // ---- 2b. A piece that is left out although it lies under nothing ---------------------------------------------------------
    {
      const page = await fresh();
      await page.evaluate(() => { // a stool made two squares wide and high: its picture is so small on that corner that a players' link never carries one
        const { Model: M, Editor } = Gridwalk, map = M.makeMap({ name: 'One stool', width: 12, height: 10 }), L = map.levels[0], stool = M.makeObject('stool', 5, 4);
        for (let y = 1; y < 9; y++) for (let x = 1; x < 11; x++) L.cells[y][x] = M.makeCell('stone');
        stool.w = stool.h = 2; L.objects.push(stool); Editor.setMap(M.migrate(M.serialize(map)));
      });
      await share(page);
      const inLink = JSON.stringify(decode(await linkReady(page))).includes('stool'), row = (await look(page)).rows.players.text;
      report('2b. A stool of 2 by 2 squares is left out, and the window does not claim that it lies under another', !inLink && row.includes('Also left out: 1 piece, because it lies under another or has an unusual size.') && !row.includes('1 piece lies hidden'), { inLink, row });
      await close(page);
    }

    // ---- 3. Long links -----------------------------------------------------------------------------------------------------
    {
      const page = await fresh();
      await page.evaluate(noisy, [50]);
      await share(page);
      const link = await linkReady(page);
      await bothDone(page);
      let v = await look(page);
      const n = link.length;
      report('3a. A link over 2,000 characters is offered, with its sentence', n > 2000 && n <= 32000 && !v.goOff && v.rows.players.text.includes('This link is ' + n.toLocaleString('en-US') + ' characters long. Some chat apps cannot send that in one message. If it arrives broken, send a Player copy picture instead.') && !v.rows.link.text.includes('characters long'), { n, row: v.rows.players.text.slice(-260) });
      report('3a. A screen reader hears that the link is ready, and that it is long', (await news(page)).includes('The link for players is ready. This link is ' + n.toLocaleString('en-US') + ' characters long.'), await news(page));
      await page.screenshot({ path: 'e2e/out/link-over-2000.png' });
      await choose(page, 'link');
      v = await look(page);
      report('3a. The game master\'s long link says to send the file, in its own row only', v.field.length > 2000 && v.rows.link.text.includes('If it arrives broken, send the file instead.') && !v.rows.players.text.includes('characters long'), v.rows.link.text.slice(-160));
      await close(page);

      await page.evaluate(noisy, [20, 180, 180]);
      await share(page); await bothDone(page);
      v = await look(page);
      report('3b. A map over 32,000 has no link for a game master, and the small level still has one for players', v.rows.link.disabled && v.rows.link.text.includes('This map is too large for a link. Save the file and send it.') && !v.rows.players.disabled && v.rows.players.checked && v.field.length < 2001 && decode(v.field)[6].length === 1 && v.has === 'yes', { link: v.rows.link.text, players: v.rows.players.checked, field: v.field.length });
      await page.click('.share-way[data-way="link"] b', { force: true });
      report('3b. Clicking the row that cannot be chosen changes nothing', (await look(page)).rows.players.checked && (await field(page)) === v.field);
      await close(page);

      await page.evaluate(noisy, [180]);
      await share(page); await bothDone(page);
      v = await look(page);
      report('3c. A level over 32,000: the players\' row says so and offers the picture, and nothing else is chosen', v.rows.players.disabled && !v.rows.players.checked && v.rows.players.text.includes('This level is too large for a link. Send a picture of the level instead: choose Image below, then tick Player copy.') && !Object.values(v.rows).some((r) => r.checked || r.on), v.rows.players);
      report('3c. No field, and the button cannot be pressed', !v.box && v.field === '' && v.goOff && v.has === 'no', v);
      report('3c. With no link for players nothing says what they see', (await playersWords(page)).line === null, await playersWords(page));
      const at = await page.evaluate(() => document.activeElement && document.activeElement.id);
      report('3c. The keyboard is on a row that can be chosen', at === 'share-file-way', at);
      await page.screenshot({ path: 'e2e/out/link-over-32000.png' });
      await page.keyboard.press('ArrowDown');
      v = await look(page);
      report('3c. An arrow key then chooses', v.rows.image.checked && v.go === 'Export picture…' && !v.goOff, [v.go, v.goOff]);
      await close(page);
    }
    { // an edited generated map over the limit keeps the short link to the original layout
      const page = await fresh({ start: true });
      await page.dblclick('.picker .setting-card:has(strong:text-is("Dungeon"))'); await closed(page);
      await share(page); const exact = await linkReady(page);
      await choose(page, 'link');
      let v = await look(page);
      report('3d. A generated map: the game master\'s link is today\'s short link, ready at once', v.kase === 'exact' && v.field.startsWith(BASE + '#v=') && v.field.length < 200 && v.rows.link.checked && exact.startsWith(BASE + '#map=1.'), [v.kase, v.field, exact.slice(0, 50)]);
      const short = v.field;
      await bothDone(page);
      await page.screenshot({ path: 'e2e/out/link-generated.png' });
      report('3d. New map\'s own "Untitled map" is not counted as a name that the link leaves behind', v.rows.link.text.includes('gets this exact map.') && !v.rows.link.text.includes('name of your map'), v.rows.link.text);
      await close(page);
      // a name of one's own is not in the short link, and the row says which name the map opens with
      await page.click('#btnMapMenu'); await page.click('#btnRename');
      await page.fill('#rename-map', 'Goblin Keep'); await page.press('#rename-map', 'Enter'); await closed(page);
      await share(page); await bothDone(page); await choose(page, 'link');
      v = await look(page);
      const promised = (v.rows.link.text.match(/opens as “(.+?)”/) || [])[1];
      report('3d. A renamed generated map keeps the short link, and its row says that the name is not carried', v.kase === 'exact' && v.field === short && v.rows.link.text.includes('The link does not carry the name of your map: it opens as “Dungeon ') && !v.rows.link.text.includes('exact map') && v.rows.link.text.includes('only for someone who may see them.'), v.rows.link.text);
      await page.screenshot({ path: 'e2e/out/link-renamed.png' });
      await close(page);
      const theirs = await fresh({ path: '/' + hashOf(short) });
      await hasMap(theirs);
      const opened = await theirs.evaluate(() => Gridwalk.Editor.state.map.name);
      report('3d. It opens under the name that the row gave', !!promised && opened === promised, { promised, opened });
      // one edit: the game master's link is now a map link that carries it
      await page.evaluate(() => { const L = Gridwalk.Editor.level(); for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) if (L.cells[y][x]) { Gridwalk.Editor.updateCell(x, y, (c) => { c.note = 'edited by the check'; }); return; } });
      await share(page); await bothDone(page); await choose(page, 'link');
      v = await look(page);
      report('3d. An edited generated map: the game master\'s link is a map link with the edit in it', v.kase === 'edited' && v.field.startsWith(BASE + '#map=1.') && JSON.stringify(decode(v.field)).includes('edited by the check') && !v.rows.link.text.includes('original layout'), v);
      await page.screenshot({ path: 'e2e/out/link-edited.png' });
      await close(page);
      // many long notes: too large for a link
      await page.evaluate(() => { const L = Gridwalk.Editor.level(); let s = 7; const letter = () => String.fromCharCode(33 + ((s = (s * 48271) % 2147483647) % 90)); for (const row of L.cells) for (const c of row) if (c) c.note = Array.from({ length: 200 }, letter).join(''); });
      await share(page); await bothDone(page); await choose(page, 'link');
      v = await look(page);
      report('3d. Over the limit it keeps the link to the original layout, and says why first', v.field === short && v.rows.link.text.startsWith('Link to the original layout (about ') && v.rows.link.text.endsWith('This map is too large for a link with your edits. To share those, save the file and send it. Opens the layout as it was generated. Your edits are not included. It shows secret doors, traps and labels, so send it only to someone who may see them.') && !v.goOff, v.rows.link.text);
      await page.screenshot({ path: 'e2e/out/link-original-layout.png' });
      await choose(page, 'players');
      report('3d. The players\' link leaves the notes out, so it is still offered', (await linkReady(page)).startsWith(BASE + '#map=1.') && !(await look(page)).goOff);
    }

    // ---- 4. While a link is being made ---------------------------------------------------------------------------------------
    {
      const page = await fresh({ init: gate, initArg: false });
      await page.evaluate(drawn);
      await page.evaluate(() => { window.__holding = true; window.claude = {}; }); // as in a hosting viewer, where the link points at the public site
      await share(page);
      await page.waitForFunction(() => window.__waiting.length === 1);
      let v = await look(page);
      report('4. While there is no link, nothing says where it opens, and nothing is announced', !v.boxText.includes('public Five Foot Step site') && (await news(page)) === '', [v.boxText, await news(page)]);
      report('4. The field says that the link is being made, and Copy cannot be pressed', v.field === '' && v.placeholder === 'Making the link…' && v.box && v.goOff && v.go === 'Copy link' && v.rows.players.checked && v.rows.players.text.includes('(making the link…)'), v);
      report('4. The keyboard starts on the players\' row', (await page.evaluate(() => document.activeElement.id)) === 'share-players-way');
      await page.screenshot({ path: 'e2e/out/link-making.png' });
      await choose(page, 'file');
      await page.evaluate(() => window.__releaseAll());
      await bothDone(page);
      v = await look(page);
      const heard = await news(page), size = await page.evaluate(() => { const e = document.querySelector('.share-news'); if (!e) return null; const r = e.getBoundingClientRect(); return [r.width, r.height, e.getAttribute('aria-live')]; });
      report('4. A screen reader is told that both links are ready, in a line that takes no room', heard.includes('The link for players is ready.') && heard.includes('The link for another game master is ready.') && !!size && size[0] <= 1 && size[1] <= 1 && size[2] === 'polite', { heard, size });
      report('4. A link that is ready after another choice changes nothing but its own row', v.rows.file.checked && !v.rows.players.checked && !v.box && v.go === 'Save file' && !v.goOff && /about [\d,]+ characters/.test(v.rows.players.text), v);
      await close(page);
      await page.evaluate(() => { window.__holding = true; });
      await share(page);
      await page.waitForFunction(() => window.__waiting.length === 1);
      await close(page);
      const before = await status(page);
      await page.evaluate(() => window.__releaseAll());
      await page.waitForTimeout(400);
      report('4. A link that is ready after the window was closed changes nothing', (await page.evaluate(() => document.getElementById('modalRoot').hidden)) && (await status(page)) === before && (await banner(page)) === '', [before, await status(page), await banner(page)]);
      await page.evaluate(() => { window.__holding = true; });
      await share(page);
      await page.waitForFunction(() => window.__waiting.length === 1);
      await choose(page, 'link');
      await page.evaluate(() => window.__release(0));
      await page.waitForFunction(() => window.__waiting.length === 2); // the game master's link is being made, and the players' link is ready
      v = await look(page);
      report('4. With the game master chosen, the players\' link arriving does not fill the field', v.field === '' && v.goOff && v.rows.link.checked && /about/.test(v.rows.players.text), v);
      await page.evaluate(() => window.__releaseAll());
      report('4. Then the game master\'s own link arrives', decode(await linkReady(page))[6].length === 2 && !(await look(page)).goOff);
      report('4. With a link, the window says that it opens the public site', (await look(page)).boxText.includes('This link opens the public Five Foot Step site'), (await look(page)).boxText);
    }

    // ---- 5 and 6. A browser without compression, and a level that cannot be a players' link ------------------------------------
    {
      const good = await (async () => { const page = await fresh(); await page.evaluate(drawn); await share(page); return linkReady(page); })();
      const none = () => { delete window.CompressionStream; delete window.DecompressionStream; window.CompressionStream = undefined; window.DecompressionStream = undefined; };
      const page = await fresh({ init: none });
      await page.evaluate(drawn);
      await share(page); await bothDone(page);
      let v = await look(page);
      report('5. No compression, a drawn map: both link rows say so, and nothing is chosen', v.rows.players.disabled && v.rows.link.disabled && v.rows.players.text.includes('This browser cannot make map links.') && v.rows.link.text.includes('This browser cannot make map links. Save the file and send it.') && !Object.values(v.rows).some((r) => r.checked) && v.goOff && v.has === 'no' && !v.rows.file.disabled && !v.rows.image.disabled, v);
      await close(page);
      await page.click('#btnFile'); await page.click('#btnNew');
      await page.dblclick('.picker .setting-card:has(strong:text-is("Dungeon"))'); await closed(page); // made through New map, so the editor remembers how
      await share(page); await bothDone(page);
      v = await look(page);
      report('5. A generated map: the short link stays, and it is not chosen by itself', v.rows.players.disabled && !v.rows.link.disabled && !v.rows.link.checked && !v.box && v.goOff && v.has === 'yes', v);
      await choose(page, 'link');
      v = await look(page);
      report('5. Chosen by hand it is the short link', v.field.startsWith(BASE + '#v=') && !v.goOff, v.field);
      await close(page);
      await page.evaluate(() => { const L = Gridwalk.Editor.level(); for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) if (L.cells[y][x]) { Gridwalk.Editor.updateCell(x, y, (c) => { c.note = 'edited'; }); return; } });
      await share(page); await bothDone(page); await choose(page, 'link');
      v = await look(page);
      report('5. An edited generated map: the link to the original layout, which says why', v.field.startsWith(BASE + '#v=') && v.rows.link.text.startsWith('Link to the original layout') && v.rows.link.text.includes('This browser cannot make map links. Opens the layout as it was generated.'), v.rows.link.text);
      const old = await fresh({ init: none, path: '/' + hashOf(good) });
      report('5. A map link in such a browser gives its reason and starts as usual', /Could not open that link: this browser is too old to open a map link/.test(await banner(old)) && (await old.locator('.picker .setting-card').count()) > 0, await banner(old));
      await close(page);

      const many = await fresh();
      await many.evaluate(() => { const { Model: M, Editor } = Gridwalk, map = M.makeMap({ width: 60, height: 40 }), L = map.levels[0]; for (const row of L.cells) for (let x = 0; x < row.length; x++) row[x] = M.makeCell('stone'); for (let y = 1, n = 0; y < 39 && n < 501; y += 2) for (let x = 1; x < 59 && n < 501; x += 1, n++) M.setEdge(L, x, y, 'n', { type: 'secret' }); Editor.setMap(map); });
      await share(many); await bothDone(many);
      v = await look(many);
      report('6. A level that cannot be a players\' link shows the reason, and no other link takes its place', v.rows.players.disabled && v.rows.players.text.includes('This level has more than 500 secret doors, which is too many for a link.') && v.rows.link.disabled && !Object.values(v.rows).some((r) => r.checked) && v.field === '' && v.goOff, v);
      const told = await news(many);
      report('6. A screen reader is told why the players\' link cannot be made', told.includes('The link for players cannot be made. This level has more than 500 secret doors, which is too many for a link.') && told.includes('The link for another game master cannot be made.'), told);
      await close(many);

      await many.evaluate(() => { const { Model: M, Editor } = Gridwalk, map = M.makeMap({ width: 40, height: 40 }), L = map.levels[0]; for (const row of L.cells) for (let x = 0; x < row.length; x++) row[x] = M.makeCell('stone'); for (let i = 0; i < 601; i++) L.objects.push(M.makeObject('torch', i % 40, Math.floor(i / 40))); Editor.setMap(map); });
      await share(many); await bothDone(many);
      v = await look(many);
      report('6. A level with 601 lights: each link row gives that reason', v.rows.players.disabled && v.rows.players.text.includes('This level cannot go in a link: a level of the map has more than 600 pieces that give light.') && v.rows.link.disabled && v.rows.link.text.includes('This map cannot go in a link: a level of the map has more than 600 pieces that give light. Save the file and send it.'), [v.rows.players.text, v.rows.link.text]);

      const labelled = await fresh({ start: true });
      await labelled.dblclick('.picker .setting-card:has(strong:text-is("Dungeon"))'); await closed(labelled);
      await labelled.evaluate(() => { const { Model: M, Editor } = Gridwalk, L = Editor.level(); for (let i = 0; i < 501; i++) { const o = M.makeObject('crate', i % 29, Math.floor(i / 29)); o.props.label = 'crate ' + i; L.objects.push(o); } });
      await share(labelled); await bothDone(labelled); await choose(labelled, 'link');
      v = await look(labelled);
      report('6. An edited generated map that cannot go in a link: the link to the original layout says why', v.field.startsWith(BASE + '#v=') && v.rows.link.text.startsWith('Link to the original layout') && v.rows.link.text.includes('Your edits cannot go in a link: a level of the map has more than 500 pieces with a label.') && (await news(labelled)).includes('The link to the original layout is ready.'), [v.rows.link.text, await news(labelled)]);
    }

    // ---- 7. A link that cannot be opened, and names from a link ---------------------------------------------------------------
    {
      const page = await fresh();
      await page.evaluate(drawn);
      await page.evaluate(() => { Gridwalk.Editor.state.map.name = '<img src=x onerror="window.__xss=1">'; });
      await share(page); await bothDone(page); await choose(page, 'link');
      const link = await linkReady(page), cut = hashOf(link).slice(0, -12);
      await close(page);
      const mine = await page.evaluate(shape);
      await page.evaluate((h) => { location.hash = h; }, cut);
      await page.waitForFunction(() => /Could not open that link/.test([...document.querySelectorAll('.toast')].map((e) => e.innerText).join()));
      report('7. A damaged link pasted into an open tab gives its reason and keeps the open map', /^Could not open that link: .+\.$/.test(await banner(page)) && (await page.evaluate(shape)) === mine && (await modalText(page)) === '' && (await page.evaluate(() => location.hash)) === '', await banner(page));
      const start = await fresh({ path: '/' + cut });
      await start.waitForSelector('.picker .setting-card');
      report('7. A damaged link at the start gives its reason and starts a new map', /Could not open that link: .+\. Starting a new map\u00a0instead\./.test(await banner(start)) && (await start.evaluate(() => location.hash)) === '', await banner(start));
      const named = await fresh({ path: '/' + hashOf(link) });
      await hasMap(named);
      const odd = decode(link);
      odd[3] = 'moonbase'; // a setting that this version does not know
      const warned = await fresh({ path: '/#map=1.' + zlib.deflateSync(JSON.stringify(odd)).toString('base64url') });
      await hasMap(warned);
      report('7. A map link that opens with a warning shows it', /Unknown setting "moonbase" kept/.test(await banner(warned)), await banner(warned));
      const inj = await named.evaluate(() => ({ xss: window.__xss || 0, img: document.querySelectorAll('img[src="x"]').length, said: document.getElementById('stTool').innerText }));
      report('7. A name from a link is shown as text and nothing else', inj.xss === 0 && inj.img === 0 && inj.said.includes('<img src=x'), inj);
      // a republish while the page was open carries a map across: a link wins over it, and a link that cannot be read leaves it
      const carried = await page.evaluate(() => { const m = Gridwalk.Model.serialize(Gridwalk.Editor.state.map); m.name = 'Carried across'; return m; });
      const hot = (map) => { window.claude = { hot: { data: { map } } }; };
      for (const [hash, want] of [[hashOf(link), '<img src=x onerror="window.__xss=1">'], [cut, 'Carried across']]) {
        const p = await fresh({ init: hot, initArg: carried, path: '/' + hash });
        await hasMap(p);
        report('7. With a carried map and a link that ' + (want === 'Carried across' ? 'cannot be read, the carried map is restored' : 'can be read, the link wins'), (await p.evaluate(() => Gridwalk.Editor.state.map.name)) === want, await p.evaluate(() => Gridwalk.Editor.state.map.name));
      }
    }

    // ---- 8 and 9. A link pasted into an open tab ------------------------------------------------------------------------------
    /** The hash of a game master's link for a small map of this name. */
    async function linkFor(name) {
      const page = await fresh();
      await page.evaluate((name) => { const { Model: M, Editor } = Gridwalk, map = M.makeMap({ name, width: 8, height: 8 }); for (let x = 1; x < 6; x++) map.levels[0].cells[2][x] = M.makeCell('grass'); Editor.setMap(map); }, name);
      await share(page); await bothDone(page); await choose(page, 'link');
      return hashOf(await linkReady(page));
    }
    const A = await linkFor('Link A'), B = await linkFor('Link B');
    const floors = (page) => page.evaluate(() => Gridwalk.Editor.level().cells.flat().filter(Boolean).length);
    /** A blank map made by hand, with rooms drawn by the mouse: the Room tool, one drag each. */
    async function blank(opts) {
      const page = await fresh(Object.assign({ start: true }, opts));
      await page.click('.picker #new-blank'); await page.click('#new-create'); await closed(page);
      await page.keyboard.press('r');
      return page;
    }
    async function room(page, x, y) {
      const box = await page.locator('#cv').boundingBox();
      await page.mouse.move(box.x + box.width * x, box.y + box.height * y); await page.mouse.down();
      await page.mouse.move(box.x + box.width * (x + 0.08), box.y + box.height * (y + 0.1), { steps: 4 }); await page.mouse.up();
    }
    /** Open the linked map, then go back through Home and count the floor of the map that was left. */
    async function backThroughHome(page) {
      await page.click('#modalRoot .foot button:has-text("Open it")');
      await page.waitForFunction(() => /^Link /.test(Gridwalk.Editor.state.map.name));
      await page.click('#btnFile'); await page.click('#btnHome');
      await page.waitForSelector('.kept-card:not(.on) .kept-open');
      await page.click('.kept-card:not(.on):has-text("Untitled map") .kept-open');
      await page.waitForFunction(() => Gridwalk.Editor.state.map.name === 'Untitled map');
      return floors(page);
    }
    {
      const page = await blank();
      await room(page, 0.3, 0.3); await room(page, 0.55, 0.5);
      const drawnSquares = await floors(page);
      report('8. Two rooms were drawn, and the second is not saved yet', drawnSquares > 4 && (await page.evaluate(() => Gridwalk.IO.isDirty())), drawnSquares);
      await page.evaluate((h) => { location.hash = h; }, A);
      await page.waitForFunction(() => /Open the shared map\?/.test(document.getElementById('modalRoot').innerText));
      report('8. The link asks, and the address is cleared', /It replaces the map you have open\. Yours stays in this browser/.test(await modalText(page)) && (await page.evaluate(() => location.hash)) === '', await modalText(page));
      report('8. The unsaved edit is kept in Home', (await backThroughHome(page)) === drawnSquares);
    }
    {
      const page = await blank({ init: gate, initArg: false });
      await room(page, 0.3, 0.3);
      await page.evaluate((h) => { window.__holding = true; location.hash = h; }, A);
      await page.waitForFunction(() => window.__waiting.length === 1);
      report('8. While the link is read the map can be edited, and nothing is asked yet', (await modalText(page)) === '' && (await page.evaluate(() => location.hash)) === '');
      await room(page, 0.55, 0.5);
      const drawnSquares = await floors(page);
      await page.evaluate(() => window.__releaseAll());
      await page.waitForFunction(() => /Open the shared map\?/.test(document.getElementById('modalRoot').innerText));
      report('8. An edit made while the link was read is kept in Home', drawnSquares > 4 && (await backThroughHome(page)) === drawnSquares, drawnSquares);
    }
    { // two links in quick succession: the second is read first, and the first one, which is read later, changes nothing
      const page = await blank({ init: gate, initArg: false });
      await room(page, 0.3, 0.3);
      await page.evaluate((h) => { window.__holding = true; location.hash = h; }, A);
      await page.waitForFunction(() => window.__waiting.length === 1);
      await page.evaluate((h) => { location.hash = h; }, B);
      await page.waitForFunction(() => window.__waiting.length === 2);
      await page.evaluate(() => window.__release(1));
      await page.waitForFunction(() => /Open the shared map\?/.test(document.getElementById('modalRoot').innerText));
      await page.evaluate(() => { window.__asked = document.querySelector('#modalRoot .modal'); window.__releaseAll(); });
      await page.waitForTimeout(400);
      report('9. A first link that is read after the second one changes nothing', await page.evaluate(() => window.__asked.isConnected));
      await page.click('#modalRoot .foot button:has-text("Open it")');
      await page.waitForFunction(() => Gridwalk.Editor.state.map.name !== 'Untitled map');
      report('9. Of two links in quick succession the last one opens', (await page.evaluate(() => Gridwalk.Editor.state.map.name)) === 'Link B');
    }

    { // a seed link that arrives while a map link is still being read takes its place
      const page = await blank({ init: gate, initArg: false });
      await room(page, 0.3, 0.3);
      await page.evaluate((h) => { window.__holding = true; location.hash = h; }, A);
      await page.waitForFunction(() => window.__waiting.length === 1);
      await page.evaluate(() => { location.hash = '#v=3&s=crypt&seed=later&w=28&h=24&l=2&d=busy&z=many'; });
      await page.waitForFunction(() => /Open the shared map\?/.test(document.getElementById('modalRoot').innerText));
      await page.evaluate(() => { window.__asked = document.querySelector('#modalRoot .modal'); window.__releaseAll(); });
      await page.waitForTimeout(400);
      report('9. A map link that is read after a later seed link changes nothing', await page.evaluate(() => window.__asked.isConnected));
      await page.click('#modalRoot .foot button:has-text("Open it")');
      await page.waitForFunction(() => Gridwalk.Editor.state.map.name !== 'Untitled map');
      report('9. The seed link, which came last, is the one that opens', (await page.evaluate(() => Gridwalk.Editor.state.map.seed)) === 'later');
    }

    // ---- 13 to 15. The level on screen, a clipboard that says no, and a file that arrives late ----------------------------------
    {
      const page = await fresh();
      await page.evaluate(drawn);
      await page.click('#btnLevel'); await page.click('#levelPick button[data-i="1"]');
      await share(page);
      const packed = decode(await linkReady(page)), types = packed[6][0][8].map((o) => o[0]).sort().join();
      report('13. From the second level, the players\' link carries the second level', packed[6].length === 1 && types === 'stairs_up,table', { levels: packed[6].length, types });
      report('13. And the row names it', (await playersWords(page)).about.startsWith('Only this level: “Where the chest is” (level 2 of 2), as your players may see it.'), (await playersWords(page)).about);
      await close(page);

      // a name is only text, and a long one is cut after 40 characters
      const long = '<img src=x onerror=alert(1)> ' + 'W'.repeat(80);
      await page.evaluate((n) => { Gridwalk.Editor.setProp(Gridwalk.Editor.level().id, 'name', n); Gridwalk.Editor.setSetting('lair'); }, long);
      await page.setViewportSize({ width: 375, height: 667 });
      await share(page); await linkReady(page); await bothDone(page);
      const w = await playersWords(page), fit = await page.evaluate(() => { const m = document.querySelector('#modalRoot .modal'), go = m.querySelector('.foot .btn:last-child').getBoundingClientRect(); return { wide: m.scrollWidth - m.clientWidth, go: go.top >= 0 && go.bottom <= innerHeight, pictures: m.querySelectorAll('img').length }; });
      report('13. A long level name is cut after 40 characters, is shown as text, and pushes nothing away', w.about.startsWith('Only this level: “' + long.slice(0, 40) + '…” (level 2 of 2)') && !w.about.includes('W'.repeat(12)) && w.elements === 0 && fit.pictures === 0 && fit.wide <= 0 && fit.go, { w, fit });
      report('13. The setting is named as the top bar names it', w.line === 'Players also see the setting: Dragon\'s lair.', w.line);
      await page.screenshot({ path: 'e2e/out/link-long-level-name.png' });
      await close(page);
      await page.evaluate(() => { const { Model: M, Editor } = Gridwalk, map = M.makeMap({ name: 'One floor', width: 12, height: 10 }); for (let y = 1; y < 9; y++) for (let x = 1; x < 11; x++) map.levels[0].cells[y][x] = M.makeCell('stone'); Editor.setMap(map); });
      await share(page); await linkReady(page); await bothDone(page);
      report('13. A map of one level: the row says your map, and names no level', (await playersWords(page)).about.startsWith('Your map, as your players may see it. Left out: '), (await playersWords(page)).about);
    }
    {
      const page = await fresh({ init: refusing });
      await page.evaluate(drawn);
      await share(page); await bothDone(page);
      await page.click('#share-copy'); await page.evaluate(() => window.__refuse());
      await page.waitForFunction(() => /Selected for you/.test(document.getElementById('modalRoot').textContent));
      const said = await page.evaluate(() => { const line = document.querySelector('#modalRoot .copy-refused'); return line ? line.textContent : ''; });
      const sel = await page.evaluate(() => { const f = document.getElementById('share-link'); return { at: document.activeElement.id, all: f.selectionStart === 0 && f.selectionEnd === f.value.length && f.value.length > 0 }; });
      report('14. A clipboard that says no: the link is selected to copy by hand, and the window says so', /^Selected for you/.test(said) && sel.at === 'share-link' && sel.all, [said, sel]);
      report('14. After a refusal the button does not say that anything was copied', (await button(page)).text === 'Copy link', await button(page));
      for (const [way, what] of [['file', 'with no field on screen'], ['link', 'with another link in the field']]) {
        await close(page); await page.waitForFunction(() => !/Selected for you|not copied/.test(document.getElementById('stTool').textContent), null, { timeout: 10000 });
        await share(page); await bothDone(page);
        await page.click('#share-copy'); await choose(page, way); await page.evaluate(() => window.__refuse());
        await page.waitForFunction(() => /Selected for you|Link copied|not copied/.test(document.getElementById('stTool').textContent));
        const after = await page.evaluate(() => { const f = document.getElementById('share-link'); return { at: document.activeElement.id, picked: f.selectionEnd - f.selectionStart }; });
        report('14. A late refusal ' + what + ' says that the link was not copied, and selects nothing', /^The link was not copied\./.test(await status(page)) && after.at !== 'share-link' && after.picked === 0, [await status(page), after]);
      }
    }
    {
      const page = await fresh({ init: slowFiles });
      const doc = await page.evaluate(() => Gridwalk.IO.toJSON(Gridwalk.Model.makeMap({ name: 'Slow file', width: 6, height: 6 })));
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+o')]);
      await chooser.setFiles({ name: 'slow.battlemap.json', mimeType: 'application/json', buffer: Buffer.from(doc) });
      await share(page); await linkReady(page);
      await page.evaluate(() => window.__releaseFile());
      await page.waitForFunction(() => Gridwalk.Editor.state.map.name === 'Slow file');
      await page.waitForTimeout(200);
      report('15. A file that arrives behind the Share window closes it, with the links of the map before', (await modalText(page)) === '', (await modalText(page)).slice(0, 80));
    }

    // ---- 16. The button after a copy ---------------------------------------------------------------------------------------------
    {
      const page = await fresh({ init: gate, initArg: false });
      await page.evaluate(drawn);
      await page.evaluate(() => { window.__holding = true; });
      await share(page);
      await page.waitForFunction(() => window.__waiting.length === 1);
      await page.evaluate(() => window.__release(0)); // the players' link is ready; the other one is still being made
      await linkReady(page);
      await page.waitForFunction(() => window.__waiting.length === 2);
      await listen(page);
      const before = await button(page);
      await page.focus('#share-copy'); await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.getElementById('share-copy').textContent === 'Copied', null, { timeout: 5000 }).catch(() => {});
      let b = await button(page);
      report('16. After a copy the button reads Copied, keeps its width and the keyboard, and can be pressed', b.text === 'Copied' && Math.abs(b.width - before.width) < 0.6 && b.held && !b.off, { before, b });
      report('16. A screen reader is told that the link was copied', (await news(page)).includes('Link copied for players.'), await news(page));
      await page.screenshot({ path: 'e2e/out/link-copied.png' });
      await page.evaluate(() => window.__releaseAll());
      await bothDone(page);
      report('16. It stays while the other link is made ready', (await button(page)).text === 'Copied', await button(page));
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => window.__given.length === 2, null, { timeout: 5000 }).catch(() => {});
      report('16. Pressed again at once, it copies again', (await page.evaluate(() => window.__given.length)) === 2 && (await button(page)).text === 'Copied', await page.evaluate(() => window.__given.length));
      const t0 = Date.now();
      await page.waitForFunction(() => document.getElementById('share-copy').textContent === 'Copy link', null, { timeout: 8000 }).catch(() => {});
      const waited = Date.now() - t0;
      b = await button(page);
      report('16. After two seconds it reads Copy link again, at the same width', b.text === 'Copy link' && waited > 1200 && Math.abs(b.width - before.width) < 0.6, { waited, b });
      await page.click('#share-copy');
      await page.waitForFunction(() => document.getElementById('share-copy').textContent === 'Copied', null, { timeout: 5000 }).catch(() => {});
      await choose(page, 'link');
      const other = (await button(page)).text;
      await choose(page, 'players');
      report('16. Another row takes it back at once, and coming back does not bring it again', other === 'Copy link' && (await button(page)).text === 'Copy link', [other, (await button(page)).text]);
      await page.click('#share-copy');
      await page.waitForFunction(() => document.getElementById('share-copy').textContent === 'Copied', null, { timeout: 5000 }).catch(() => {});
      await choose(page, 'file');
      const save = await button(page);
      report('16. A row with another button is not held to the width', save.text === 'Save file' && (await page.evaluate(() => document.getElementById('share-go').style.minWidth)) === '', save);
      await close(page);
    }

    // ---- 17. The seed of a new map ---------------------------------------------------------------------------------------------
    {
      const EIGHT = /^[abcdefghjkmnpqrstuvwxyz23456789]{8}$/;
      const page = await fresh({ start: true });
      await page.dblclick('.picker .setting-card:has(strong:text-is("Dungeon"))'); await closed(page);
      const seed = () => page.evaluate(() => Gridwalk.Editor.state.map.seed);
      const first = await seed();
      report('17. New map takes eight letters and digits, and the message names them', EIGHT.test(first) && (await status(page)).includes('from seed “' + first + '”'), [first, await status(page)]);
      await share(page); await bothDone(page); await choose(page, 'link');
      const short = await linkReady(page);
      await close(page);
      const theirs = await fresh({ path: '/' + hashOf(short) });
      await hasMap(theirs);
      report('17. The short link carries that seed, and the map opens under it', (await theirs.evaluate(() => Gridwalk.Editor.state.map.seed + '|' + Gridwalk.Editor.state.map.name)) === first + '|Dungeon ' + first, [short, first]);
      await page.click('#rail-map'); await page.waitForSelector('#gen-seed');
      await page.click('#mapProps button:has-text("New seed")');
      const second = await seed();
      report('17. New seed gives another eight, in the field too', EIGHT.test(second) && second !== first && (await page.inputValue('#gen-seed')) === second, [first, second]);
      await page.fill('#gen-seed', ''); await page.click('#mapProps button:has-text("Generate starter layout")');
      const third = await seed();
      report('17. Generate starter layout with the field empty gives eight too', EIGHT.test(third) && third !== second, [second, third]);
      await page.fill('#gen-seed', '12345'); await page.click('#mapProps button:has-text("Generate starter layout")');
      report('17. A seed that is typed stays as typed', (await seed()) === '12345', await seed());
    }

    // ---- 10. The wait at the start ---------------------------------------------------------------------------------------------
    {
      const first = await fresh({ start: true });
      await first.dblclick('.picker .setting-card:has(strong:text-is("Dungeon"))'); await closed(first);
      await first.evaluate(() => { const L = Gridwalk.Editor.level(); for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) if (L.cells[y][x]) { Gridwalk.Editor.updateCell(x, y, (c) => { c.note = 'keep me'; }); return; } });
      await first.waitForFunction(() => /keep me/.test(localStorage.getItem('gridwalk.autosave.v1') || ''), null, { timeout: 10000 });
      const context = first.context(), slot = (p) => p.evaluate(() => localStorage.getItem('gridwalk.autosave.v1'));
      const saved = await slot(first);
      await first.close();
      await context.addInitScript(gate, true);
      const page = await openIn(context, '/' + A);
      await page.waitForFunction(() => window.__waiting.length === 1);
      await page.keyboard.press('Control+s'); await page.keyboard.press('Tab'); await page.keyboard.press('v'); await page.keyboard.press('Escape');
      await page.setViewportSize({ width: 1200, height: 800 });
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await page.waitForTimeout(300);
      report('10. While the link is read at the start no window comes up, and the earlier map is not touched', (await modalText(page)) === '' && (await page.evaluate(() => Gridwalk.Editor.state.map === null)) && (await slot(page)) === saved);
      await page.evaluate((h) => { location.hash = h; }, B); // a second link while the first is read
      await page.evaluate(() => window.__releaseAll());
      await hasMap(page);
      report('10. A second link during the wait is the one that opens, without a question', (await page.evaluate(() => Gridwalk.Editor.state.map.name)) === 'Link B' && (await modalText(page)) === '' && (await page.evaluate(() => location.hash)) === '');
      report('10. It says that the earlier map is still there', /Your previous map is still available: choose File, then Home\./.test(await status(page)), await status(page));
      await page.waitForTimeout(1500);
      report('10. Opening it did not overwrite the autosave', (await slot(page)) === saved);
      await page.click('#btnFile'); await page.click('#btnHome');
      await page.waitForSelector('.kept-card:not(.on) .kept-open');
      await page.waitForSelector('.kept-card.on');
      const cards = await page.evaluate(() => [...document.querySelectorAll('.kept-card')].map((c) => (c.classList.contains('on') ? '[open] ' : '') + c.innerText.replace(/\s+/g, ' ')));
      report('10. Home lists both maps', cards.length === 2 && cards.some((c) => /^\[open\] .*Link B/.test(c)) && cards.some((c) => /^Untitled map/.test(c)), cards);
    }

    // ---- 18. The same link opened again ----------------------------------------------------------------------------------------
    {
      /** What the browser keeps, newest first, read from the store itself. */
      const kept = (p) => p.evaluate(() => new Promise((ok, no) => {
        const open = indexedDB.open('gridwalk-kept-maps');
        open.onerror = () => no(open.error);
        open.onsuccess = () => { const all = open.result.transaction('info').objectStore('info').getAll(); all.onsuccess = () => { open.result.close(); ok(all.result.sort((x, y) => y.changedAt - x.changedAt).map((m) => ({ name: m.name, untouched: m.untouched, at: m.changedAt }))); }; };
      }));
      /** The kept maps once a record from after "since" is there and there are as many as expected. The older card goes a moment after the new record is
          made, so the answer is taken after a short wait, and given as it is after 6 seconds. */
      async function settled(p, since, count) {
        const end = Date.now() + 6000;
        for (;;) {
          await p.waitForTimeout(400);
          const all = await kept(p);
          if ((all.length === count && all[0].at >= since) || Date.now() > end) return all;
        }
      }
      const now = (p) => p.evaluate(() => Date.now());
      async function paste(p, hash) {
        const since = await now(p);
        await p.evaluate((h) => { location.hash = h; }, hash);
        await p.waitForFunction(() => /Open the shared map\?/.test(document.getElementById('modalRoot').innerText));
        await p.waitForTimeout(750); // a second press on the same spot soon after a window closed counts as one press (ui.ts, guardTwice)
        await p.click('#modalRoot .foot button:has-text("Open it")');
        await closed(p);
        return since;
      }
      const page = await fresh(), context = page.context();
      await settled(page, await paste(page, A), 1);
      let since = await paste(page, A), all = await settled(page, since, 1);
      report('18. The same link pasted again takes over its card, which counts as used now', all.length === 1 && all[0].at >= since && all[0].untouched, all);
      await E2E.reloadEditor(page);
      await page.click('#new-continue'); await closed(page);
      all = await settled(page, 0, 1);
      report('18. After a reload, Continue opens that map and there is still one card', (await page.evaluate(() => Gridwalk.Editor.state.map.name)) === 'Link A' && all.length === 1, all);
      since = await now(page);
      await openIn(context, '/' + A).then((p) => p.waitForFunction(() => !!Gridwalk.Editor.state.map && Gridwalk.Editor.state.map.name === 'Link A'));
      all = await settled(page, since, 1);
      report('18. The same link opened at the start of a page takes over the card too', all.length === 1 && all[0].at >= since, all);
      await settled(page, await paste(page, B), 2);
      report('18. Another link gets a card of its own', (await kept(page)).map((m) => m.name).sort().join() === 'Link A,Link B', await kept(page));
      // an edited copy is the DM's own
      await settled(page, await paste(page, A), 2);
      await page.evaluate(() => Gridwalk.Editor.updateCell(1, 2, (c) => { c.note = 'the DM was here'; }));
      await page.waitForFunction(() => /the DM was here/.test(localStorage.getItem('gridwalk.autosave.v1') || ''));
      await page.waitForTimeout(400);
      since = await paste(page, A); all = await settled(page, since, 3);
      report('18. A copy with a note stays, and the link gets a card of its own', all.length === 3 && all.filter((m) => m.name === 'Link A' && !m.untouched).length === 1, all);
      since = await paste(page, A); all = await settled(page, since, 3);
      report('18. Opening it once more takes over only the card nobody changed', all.length === 3 && all.filter((m) => m.name === 'Link A' && !m.untouched).length === 1 && all[0].at >= since, all);
    }
    { // two tabs with one link at once, and then an edit in one of them
      const first = await fresh(), context = first.context();
      await first.close();
      const two = await Promise.all([openIn(context, '/' + A), openIn(context, '/' + A)]);
      for (const p of two) await p.waitForFunction(() => !!Gridwalk.Editor.state.map && Gridwalk.Editor.state.map.name === 'Link A');
      const cards = () => two[0].evaluate(() => new Promise((ok) => {
        const open = indexedDB.open('gridwalk-kept-maps');
        open.onsuccess = () => { const all = open.result.transaction('info').objectStore('info').getAll(); all.onsuccess = () => { open.result.close(); ok(all.result.map((m) => m.untouched)); }; };
      }));
      await two[0].waitForTimeout(2500);
      // One card as a rule. Two when the store gets the older card last: only an older card is ever removed (takeOver in src/editor/earlier-maps.ts). The next opening leaves one; tests/earlier-maps.test.ts holds both.
      const left = await cards();
      report('18. Two tabs with the same link at once leave one card, or two when the older one is stored last, and never none', [1, 2].includes(left.length) && left.every(Boolean), left);
      await two[0].evaluate(() => Gridwalk.Editor.updateCell(1, 2, (c) => { c.note = 'tab one'; }));
      await two[1].evaluate(() => Gridwalk.Editor.updateCell(2, 2, (c) => { c.note = 'tab two'; }));
      await two[0].waitForTimeout(2500);
      const texts = await two[0].evaluate(() => new Promise((ok) => {
        const open = indexedDB.open('gridwalk-kept-maps');
        open.onsuccess = () => { const all = open.result.transaction('docs').objectStore('docs').getAll(); all.onsuccess = () => { open.result.close(); ok(all.result); }; };
      }));
      report('18. Each tab then keeps its own edit, and neither is lost', texts.length === 2 && texts.some((t) => t.includes('tab one')) && texts.some((t) => t.includes('tab two')), texts.length);
    }

    // ---- 11. A phone, a tablet and the keyboard ---------------------------------------------------------------------------------
    /** Elements of the window whose text ends in a line with one word. */
    const runts = (page) => page.evaluate(() => [...document.querySelectorAll('#modalRoot .modal b, #modalRoot .modal small, #modalRoot .modal p')].filter((el) => !el.closest('[hidden]') && el.getClientRects().length).flatMap((el) => {
      const lines = [], walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) for (let i = 0; i < node.length; i++) {
        const range = document.createRange(); range.setStart(node, i); range.setEnd(node, i + 1);
        const r = range.getClientRects()[0]; if (!r || !r.width) continue;
        let line = lines.find((l) => Math.abs(l.top - r.top) < 6);
        if (!line) lines.push((line = { top: r.top, text: '' }));
        line.text += node.data[i];
      }
      return lines.length > 1 && !/\S\s+\S/.test(lines[lines.length - 1].text.trim()) ? [lines[lines.length - 1].text] : [];
    }));
    const fits = (page) => page.evaluate(() => {
      const m = document.querySelector('#modalRoot .modal'), go = m.querySelector('.foot .btn:last-child').getBoundingClientRect(), box = m.getBoundingClientRect();
      return { wide: m.scrollWidth - m.clientWidth, page: document.documentElement.scrollWidth - innerWidth, left: box.left, right: innerWidth - box.right, go: go.top >= 0 && go.bottom <= innerHeight && go.right <= innerWidth && go.left >= 0 };
    });
    for (const [w, h] of [[375, 740], [768, 1024], [1440, 900]]) {
      const page = await fresh({ width: w, height: h });
      await page.evaluate(drawn);
      await share(page); await linkReady(page); await bothDone(page);
      const f = await fits(page);
      report('11. At ' + w + ' wide the window fits, with Copy link in view', f.wide <= 0 && f.page <= 0 && f.left >= 0 && f.right >= 0 && f.go, f);
      let r = await runts(page);
      report('11. At ' + w + ' wide no line holds one word', r.length === 0, r);
      await page.addStyleTag({ content: '* { font-family: Verdana, sans-serif !important; }' });
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      r = await runts(page);
      report('11. At ' + w + ' wide with Verdana too', r.length === 0 && (await fits(page)).wide <= 0 && (await fits(page)).go, r);
      if (w !== 1440) {
        await close(page); await page.evaluate(() => document.querySelectorAll('style').forEach((s) => { if (s.textContent.includes('Verdana, sans-serif !important')) s.remove(); }));
        await share(page); await linkReady(page); await bothDone(page);
        await page.screenshot({ path: 'e2e/out/link-drawn-' + w + '.png' });
      }
    }
    for (const [w, h] of [[375, 667], [375, 740], [740, 360]]) {
      const page = await fresh({ width: w, height: h });
      await page.evaluate(noisy, [40]);
      await share(page); await linkReady(page); await bothDone(page);
      let l = await longLine(page);
      report('11. At ' + w + ' by ' + h + ' the sentence about a long link is in view, in the players\' row', l.row === 'players' && l.seen, l);
      await choose(page, 'link');
      l = await longLine(page);
      report('11. At ' + w + ' by ' + h + ' and in the game master\'s row when that is chosen', l.row === 'link' && l.seen, l);
      let r = await runts(page);
      await page.addStyleTag({ content: '* { font-family: Verdana, sans-serif !important; }' });
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      r = r.concat(await runts(page));
      report('11. At ' + w + ' by ' + h + ' no line of the long link\'s row holds one word, in Verdana too', r.length === 0 && (await fits(page)).wide <= 0, r);
    }
    {
      const page = await fresh();
      await page.evaluate(drawn);
      await share(page); await bothDone(page);
      const at = () => page.evaluate(() => { const a = document.activeElement; return a.id || a.textContent; });
      const start = await at();
      await page.keyboard.press('ArrowDown');
      const dm = [await at(), (await look(page)).rows.link.checked, decode(await field(page))[6].length];
      await page.keyboard.press('ArrowDown');
      const file = [await at(), (await look(page)).box];
      await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
      const back = [await at(), (await look(page)).rows.players.checked, decode(await field(page))[6].length];
      report('11. The arrow keys change the choice', start === 'share-players-way' && dm.join() === 'share-link-way,true,2' && file.join() === 'share-file-way,false' && back.join() === 'share-players-way,true,1', { start, dm, file, back });
      const stops = [];
      for (let i = 0; i < 3; i++) { await page.keyboard.press('Tab'); stops.push(await at()); }
      report('11. Tab reaches the field, then Close and Copy link', stops.join() === 'share-link,Close,share-copy', stops);
      await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => /Link copied|Selected for you/.test(document.getElementById('stTool').textContent), null, { timeout: 5000 }).catch(() => {});
      report('11. Enter on the chosen row copies the link', /Link copied/.test(await status(page)) && (await modalText(page)) !== '', await status(page));
      await page.keyboard.press('Escape');
      await closed(page);
      report('11. Escape closes the window', true);

      // the two hints about a secret door at an open drop
      await page.keyboard.press('w');
      await page.click('#toolOptions button:has-text("Secret")');
      const tool = plain(await page.locator('#toolOptions').innerText());
      report('12. The Wall tool says that a secret door at an open drop with nothing beside it is left out', tool.includes('Player copies show it as a plain wall, or in a fence as more fence. At an open drop with nothing drawn beside it, they leave it out.'), tool);
      await page.click('#btnFile'); await page.click('#btnMatSheet'); await page.waitForSelector('#mat-player');
      const mat = plain(await modalText(page));
      report('12. The mat sheet window says it too', mat.includes('a secret door prints as plain wall, or in a fence as more fence. At an open drop with nothing drawn beside it, it is left off.'), mat);
    }

    // ---- 15. A link that gets ready while a mouse button is down does not swallow the click ----
    {
      const page = await fresh({ init: () => { // the first link starts 250 ms after the window opens, so that it is ready between press and release
        const real = window.setTimeout; window.setTimeout = (f, ms, ...rest) => real(f, ms === 30 ? 250 : ms, ...rest);
      } });
      for (const [name, sel, want] of [['the title', '.share-way[data-way="link"] b', 'link'], ['the words', '.share-way[data-way="link"] small:not(.share-size)', 'link'], ['the File row', '.share-way[data-way="file"] b', 'file']]) {
        await page.evaluate(() => Gridwalk.Editor.setMap(Gridwalk.Generators.newMap('forest', 'held', { width: 36, height: 28, levels: 1 })));
        await share(page);
        const size = () => page.evaluate(() => document.querySelector('.share-way[data-way="players"] .share-size').textContent);
        const box = await page.locator(sel).first().boundingBox(), before = await size();
        await page.mouse.move(box.x + 8, box.y + 7); await page.mouse.down(); await page.waitForTimeout(700);
        const during = await size();
        await page.mouse.up(); await bothDone(page);
        const on = await page.evaluate(() => (document.querySelector('.share-way.on') || { dataset: {} }).dataset.way);
        report('15. A slow click on ' + name + ' counts, and the window changes only after the release', on === want && /making/.test(before) && during === before && /about/.test(await size()), { on, before, during });
        await page.keyboard.press('Escape'); await closed(page);
      }
    }
    {
      // The window waits two seconds for the release and then goes on. WebKit dropped the click when a text was written again under the pointer, also the same text.
      const page = await fresh({ init: gate, initArg: false });
      await page.evaluate(() => { Gridwalk.Editor.setMap(Gridwalk.Generators.newMap('forest', 'held', { width: 36, height: 28, levels: 1 })); Gridwalk.Model.setEdge(Gridwalk.Editor.state.map.levels[0], 5, 5, 'n', { type: 'secret' }); window.__holding = true; });
      await share(page);
      await page.waitForFunction(() => window.__waiting.length === 1); await page.evaluate(() => window.__release(0));
      await linkReady(page); await choose(page, 'link');
      await page.waitForFunction(() => window.__waiting.length === 2);
      const size = () => page.evaluate(() => document.querySelector('.share-way[data-way="link"] .share-size').textContent);
      const box = await page.locator('.share-way[data-way="players"] small:not(.share-size)').first().boundingBox(), before = await size();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
      await page.evaluate(() => window.__releaseAll());
      await bothDone(page); // the window went on, with the button still down
      const after = await size();
      await page.mouse.up(); await page.waitForTimeout(100);
      const on = await page.evaluate(() => (document.querySelector('.share-way.on') || { dataset: {} }).dataset.way);
      report('15. A press on the players\' row counts, however long it lasts', on === 'players' && /making/.test(before) && /about/.test(after), { on, before, after });
    }
  } catch (e) {
    report('the script ran to its end', false, String(e && e.stack || e).slice(0, 900));
  } finally {
    for (const c of contexts) await c.close().catch(() => {});
    await browser.close();
  }
  // Errors that a check above provokes on purpose are none: every page error and console error is a failure.
  report('no page errors and no console errors', errors.length === 0, errors.slice(0, 8));
  console.log(failed ? failed + ' checks FAILED' : 'All map link checks passed.');
  if (failed) process.exitCode = 1;
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
