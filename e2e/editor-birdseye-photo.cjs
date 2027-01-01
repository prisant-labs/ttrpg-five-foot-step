// Exercise the editor bar and the real local viewer together. Build the Vite editor first (npm run build).
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const E2E = require('./browser.cjs');
require('./birdseye-lib/progress.cjs').heartbeat('editor-birdseye-photo'); // a line every 30 s of silence, so a stall shows in the CI log

async function main() {
  const browser = await E2E.launch(['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl']);
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 760 }, reducedMotion: 'no-preference', acceptDownloads: true });
    const output = path.resolve('e2e/out');
    fs.mkdirSync(output, {recursive:true});
    // The editor, /prototypes/spike3d/ (a redirect to the built /birdseye/) and every repository file come from the shared server (e2e/serve.cjs), which replaced the routed stand-in host five.test.
    await page.addInitScript(() => {
      if (parent === window) { window.__posted = []; return; }
      // The browser can keep the window of the empty first page for the real one, and then this script has run in it twice. Each message still counts once.
      addEventListener('message', e => { if(e.__counted) { parent.__twice = true; return; } e.__counted = true; if(e.origin === location.origin && e.source === parent) parent.__posted.push(e.data.type); });
    });
    await E2E.openEditor(page); await page.click('#new-create');
    await page.evaluate(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')));
    const map = () => page.evaluate(() => JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map)));
    const canvas = () => page.evaluate(() => document.querySelector('#cv').toDataURL());
    // Exercise the real hand-over with a known hidden marker, creature, trap and cell note.
    // Plain expected contents keep this independent of the implementation of playerView.
    await page.evaluate(() => {
      const { Model, Editor, UI } = Gridwalk, sample = Editor.state.map;
      const fixture = Model.makeMap({settingId:'dungeon', width:8, height:8});
      const level = fixture.levels[0];
      level.cells[1][1] = Model.makeCell('stone');
      level.cells[1][1].note = 'Hidden ledger';
      for (const [i,id] of ['boss','goblin','spike_trap','chest','npc','objective','treasure','player_start'].entries()) {
        level.cells[2][i] = Model.makeCell('stone');
        level.objects.push(Model.makeObject(id,i,2));
      }
      Model.setEdge(level,1,2,'n',{type:'secret'});
      level.objects.find(o => o.typeId === 'chest').props.label = 'Hidden ledger key';
      const chest = level.objects.find(o => o.typeId === 'chest');
      Model.setEdge(level,3,2,'n',{type:'wall'});
      for (const part of [fixture, level, level.lighting, level.cells[1][1], level.edges[1], chest, chest.props]) part.futureKey = 'private value';
      Editor.setMap(fixture);
      try {
        if (!UI.handoff3d()) throw Error('Secrecy fixture hand-over failed');
        const hand = JSON.parse(localStorage.getItem('gridwalk.handoff3d'));
        const dm = JSON.parse(hand.json).levels[0], player = JSON.parse(hand.player).levels[0];
        if (hand.json.split('private value').length !== 8 || /futureKey|private value/.test(hand.player)) throw Error('Extra details belong only in the DM copy');
        if (!dm.cells[1][1].note || dm.objects.length !== 8) throw Error('Secrecy fixture lost its controls');
        if (player.objects.map(o => o.typeId).join() !== 'chest,player_start' ||
            player.cells.some(row => row.some(cell => cell && cell.note))) throw Error('Player hand-over contains a secret or lost the chest');

        const door = level => level.edges.find(e => e.x === 1 && e.y === 2 && e.side === 'n');
        if (door(dm)?.type !== 'secret' || dm.objects.find(o => o.typeId === 'chest')?.props.label !== 'Hidden ledger key')
          throw Error('Secrecy fixture lost its secret door or chest label');
        if (door(player)?.type !== 'wall') throw Error('Player hand-over did not replace the secret door with a wall');
        if (player.objects[0].props.label !== '') throw Error('Player hand-over kept the typed chest label');

        // A later edit can outgrow even the reserved 512 Ki characters. Model a store where
        // that edit fits beside the DM hand-over alone, and exercise the editor's actual edit and autosave.
        const key = 'gridwalk.handoff3d', saveKey = 'gridwalk.autosave.v1';
        const handLength = localStorage.getItem(key).length, initial = Gridwalk.IO.toJSON(fixture).length;
        const allowance = handLength + initial + 512 * 1024, write = Storage.prototype.setItem;
        let attempts = 0;
        try {
          Storage.prototype.setItem = function(k,v) {
            if (k === saveKey) {
              attempts++;
              if (localStorage.getItem(key).length + v.length > allowance) throw new DOMException('Full','QuotaExceededError');
            }
            return write.call(this,k,v);
          };
          Editor.updateCell(1,1,cell => { cell.note = 'x'.repeat(512 * 1024 + 128); });
          const expected = Gridwalk.IO.toJSON(fixture);
          if (expected.length + handLength <= allowance) throw Error('Large edit control must exhaust the reserve');
          Gridwalk.IO.flushAutosave(true);
          if (attempts !== 1 || localStorage.getItem(saveKey) !== expected) throw Error('Photo storage displaced an autosave');
        } finally { Storage.prototype.setItem = write; localStorage.removeItem(saveKey); }
      } finally { Editor.setMap(sample); }
    });
    console.log('PASS independent Player hand-over walls the secret door, clears the chest label and removes the boss, npc, objective, treasure, goblin, spike trap and cell note, and keeps the player start');
    console.log('PASS an edit beyond the 512 Ki reserve autosaves beside the retired hand-over');
    // A hatch under a rug stays out of the Player copy that the Photo is built from. The DM's map keeps it, and so does a table that only shows in part.
    const hand = await page.evaluate(() => {
      const { Model, Editor, UI } = Gridwalk, sample = Editor.state.map, fixture = Model.makeMap({ width: 12, height: 10 }), level = fixture.levels[0];
      for (let y = 1; y <= 7; y++) for (let x = 1; x <= 9; x++) level.cells[y][x] = Model.makeCell('stone');
      const table = Model.makeObject('table', 6, 2); table.w = 2; table.h = 2;
      level.objects.push(Model.makeObject('hatch', 3, 3), Model.makeObject('rug', 2, 2), table, Model.makeObject('crate', 6, 2), Model.makeObject('crate', 6, 3));
      level.objects.push(Model.makeObject('chest', 8, 5), Model.makeObject('torch', 8, 5));
      Editor.setMap(fixture);
      try {
        if (!UI.handoff3d()) throw Error('Covered fixture hand-over failed');
        const hand = JSON.parse(localStorage.getItem('gridwalk.handoff3d'));
        const types = text => JSON.parse(text).levels[0].objects.map(o => o.typeId).join();
        return { dm: types(hand.json), player: types(hand.player) };
      } finally { Editor.setMap(sample); }
    });
    assert.deepEqual(hand, { dm: 'hatch,rug,table,crate,crate,chest,torch', player: 'rug,table,crate,crate,chest,torch' }, 'the Player hand-over leaves out the hatch under the rug and keeps the chest under the torch');
    console.log('PASS Player hand-over leaves out a hatch under a rug, keeps a table that shows in part and a chest under a torch, and the DM hand-over keeps them all');
    const before = await map();
    const el = id => page.locator('#'+id);
    const waitClosed = () => page.waitForFunction(() => !document.querySelector('.view3d iframe'));
    async function viewer() {
      const iframe = await page.locator('.view3d iframe').elementHandle();
      const frame = await iframe.contentFrame();
      await frame.waitForFunction(() => window.Spike?.world);
      return frame;
    }
    async function open() { await page.click('#btnView3d'); return viewer(); }
    async function fly(frame,on) {
      await page.click('#btnFly3d');
      await frame.waitForFunction(on => Spike.fly.on === on,on);
    }
    assert.equal(await el('btnPhoto3d').count(),0);assert.equal(await el('btnFly3d').count(),0);
    await page.click('#btnView3d');
    let frame;
    const payload = await page.evaluate(() => {
      const { IO, Model, Editor } = Gridwalk, m=Editor.state.map, h=JSON.parse(localStorage.getItem('gridwalk.handoff3d'));
      return h.player === IO.toJSON({...m,levels:m.levels.map(L => Model.playerView(L,{creatures:false}))});
    });
    assert.equal(payload,true);assert.equal(await map(),before);
    for(const id of ['btnPhoto3d','btnFly3d']) { assert.ok(await el(id).isVisible());assert.ok(await el(id).getAttribute('title')); }
    console.log('PASS editor hands over its exact Player copy and preserves the serialized DM map');
    if (!E2E.isChromium && !await page.evaluate(() => {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (gl) gl.getExtension('WEBGL_lose_context')?.loseContext();
      return !!gl;
    })) {
      E2E.skip('Bird’s-eye photo and flight rendering', 'the browser has no WebGL context');
      return;
    }
    frame = await viewer();
    for (const width of [1000,1200,1280,1440]) {
      await page.setViewportSize({width,height:760});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const size=await page.evaluate(()=>{
        const bar=document.querySelector('#mapBar'), rect=bar.getBoundingClientRect();
        const buttons=[...document.querySelectorAll('#mbChoice button')];
        return {overflow:bar.scrollWidth-bar.clientWidth,hiddenKeys:document.querySelectorAll('#mbKeys > span[hidden]').length,
          fit:buttons.every(b=>{const r=b.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(b);
            const text=[...range.getClientRects()].filter(q=>q.width && q.height);
            return r.width>0 && r.left>=rect.left && r.right<=rect.right && text.every(q=>q.left>=r.left-1 && q.right<=r.right+1 && Math.abs(q.top-text[0].top)<3);
          })};
      });
      assert.ok(size.overflow<=0 && size.fit && (width!==1200 || size.hiddenKeys===0),width+' px bar '+JSON.stringify(size));
      // A passing message in the status line must sit beside the bar's buttons, never over them, at every width.
      // It used to keep the width it was given when it appeared, so after the bar changed (Bird's-eye opened, or the window
      // narrowed) it covered Fly at 1000 px. Post it on a wider window, then narrow the window back, as a DM might.
      // Two frames after each resize, as a real window draws while it resizes; the bar's resize watcher reports only then.
      const frames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      await page.setViewportSize({width:width+400,height:760});await frames();
      await page.evaluate(()=>Gridwalk.UI.toast('A passing message long enough to reach the buttons if it were fitted to an older gap'));
      await page.setViewportSize({width,height:760});await frames();
      const flashFit=await page.evaluate(()=>{
        const m=document.querySelector('#stTool'),r=m.getBoundingClientRect(),hidden=getComputedStyle(m).visibility==='hidden';
        const covered=hidden?[]:[...document.querySelectorAll('#mapBar button')].filter(b=>{const q=b.getBoundingClientRect();return q.width && q.right>r.left && q.left<r.right;}).map(b=>b.id||b.textContent);
        return {covered,hidden,message:[Math.round(r.left),Math.round(r.right)]};
      });
      assert.deepEqual(flashFit.covered,[],width+' px passing message covers bar buttons '+JSON.stringify(flashFit));
      await fly(frame,true);
      if(width!==1200)await page.screenshot({path:path.join(output,'birdseye-photo-bar-'+width+'.png')});
      await fly(frame,false);
      console.log('PASS editor bar fits at',width,'px',JSON.stringify(size));
    }
    if (await page.evaluate(() => !!window.__twice)) console.log('NOTE: the message counter ran twice in the frame; each message was counted once');
    async function keyStops(key, label, message) {
      await page.evaluate(() => { __posted.length = 0; });
      await page.keyboard.press(key);
      await frame.waitForFunction(() => !Spike.fly.on).catch(e => { throw Error(label + ': ' + e.message); });
      assert.deepEqual(await page.evaluate(() => __posted.slice()), [message], label);
      console.log('PASS ' + label);
    }
    await fly(frame,true);
    const clickFocus = await page.evaluate(() => document.activeElement.id);
    if (E2E.name === 'webkit' && clickFocus !== 'btnFly3d') {
      // WebKit on Windows, like Safari, does not focus a button on a mouse click (WebKit on Linux does), so Enter reaches the
      // any-key stop instead of the button. The flight still stops; the check below proves it, and the keyboard-focused Fly
      // checks further down still press the button.
      E2E.skip('Enter on mouse-focused Fly presses the button', 'a click left focus on ' + (clickFocus || 'the page') + ', as in Safari');
      await keyStops('Enter', 'Enter after clicking Fly stops the flight', 'gridwalk:stop');
    } else {
      await keyStops('Enter', 'Enter on mouse-focused Fly toggles the flight off', 'gridwalk:fly');
    }
    await fly(frame,true);
    await keyStops('Space', 'Space after clicking Fly stops the flight without pressing the button', 'gridwalk:stop');
    // Tab from the last layout choice to Fly, following the same path as a keyboard user.
    await page.locator('#mbLevels3d button').last().focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'btnFly3d', 'Tab focuses Fly');
    await page.keyboard.press('Enter');
    await frame.waitForFunction(() => Spike.fly.on).catch(e => { throw Error('Enter on keyboard-focused Fly starts flight: ' + e.message); });
    await keyStops('Space', 'Space on keyboard-focused Fly toggles the flight off', 'gridwalk:fly');
    await fly(frame,true);await page.keyboard.press('Shift');await frame.waitForFunction(()=>!Spike.fly.on);
    assert.equal(await page.evaluate(()=>__posted.at(-1)),'gridwalk:stop');
    await fly(frame,true);await page.click('#mbTool');await frame.waitForFunction(()=>!Spike.fly.on);
    assert.equal(await page.evaluate(()=>__posted.at(-1)),'gridwalk:stop');
    const lit=await frame.evaluate(()=>Spike.fx.light);
    await page.locator('#btnRefresh3d').focus();await page.keyboard.press('l');
    await frame.waitForFunction(on=>Spike.fx.light!==on,lit);
    await page.keyboard.press('b');await waitClosed();
    assert.equal(await page.evaluate(()=>Gridwalk.Editor.state.tool),'brush');
    await page.setViewportSize({width:1280,height:760});
    await page.mouse.move(15,10);
    await page.waitForTimeout(650);
    const flat=await canvas();
    const log=await page.evaluate(()=>__posted.length);
    await page.keyboard.press('Shift');await page.mouse.click(1,1);
    assert.equal(await page.evaluate(()=>__posted.length),log);
    frame=await open();
    // Store the DM view and actual download in the existing CI artifact. Both use the final lift pose.
    async function savePair(name) {
      const dmPreview = await frame.evaluate(() => {
        Spike.lift.skip();
        Spike.fx.setReduced(true);
        return new Promise(resolve => requestAnimationFrame(() => {
          const gl = document.querySelector('#gl'), cv = document.createElement('canvas');
          cv.width = gl.width; cv.height = gl.height;
          cv.getContext('2d').drawImage(gl, 0, 0);
          resolve(cv.toDataURL('image/png').split(',')[1]);
        }));
      });
      fs.writeFileSync(path.join(output, name + '-dm-before.png'), Buffer.from(dmPreview, 'base64'));
      const downloaded = page.waitForEvent('download');
      await page.click('#btnPhoto3d');
      const file = await downloaded;
      assert.equal(file.suggestedFilename(), 'handout-birdseye-level-1.png');
      await file.saveAs(path.join(output, name + '-player-after.png'));
    }
    await savePair('birdseye');
    await page.keyboard.press('Escape');await waitClosed();await page.waitForTimeout(650);
    assert.equal(await canvas(),flat,'Map canvas before opening and after saving a photo');
    console.log('PASS real Fly and Photo controls, stop messages, tool key, L, Esc, handout filename and unchanged Map canvas');
    frame=await open();
    async function pickLevel(index) {
      await page.click('#btnLevel');await page.click('#levelPick [data-i="'+index+'"]');
    }
    await fly(frame,true);
    await pickLevel(1);
    await frame.waitForFunction(()=>!Spike.fly.on && Spike.state.level===1);
    await fly(frame,true);
    await page.click('#mbLevels3d [data-levels="side"]');
    await frame.waitForFunction(()=>!Spike.fly.on && Spike.state.explode>1);
    await page.click('#mbLevels3d [data-levels="stacked"]');
    await frame.waitForFunction(()=>Spike.state.explode===1);
    await pickLevel(0);
    await frame.waitForFunction(()=>Spike.state.level===0);

    async function refresh() {
      await frame.evaluate(()=>{window.__oldPhotoPage=true;});
      await page.click('#btnRefresh3d');
      await page.waitForFunction(()=>{
        const child=document.querySelector('.view3d iframe')?.contentWindow;
        return child?.Spike?.world && !child.__oldPhotoPage;
      });
      frame=await viewer();
    }
    await fly(frame,true);await refresh();
    assert.equal(await frame.evaluate(()=>Spike.fly.on),false,'Refresh ends a flight');
    await fly(frame,true);await page.click('#btnView2d');await waitClosed();
    frame=await open();
    assert.equal(await frame.evaluate(()=>Spike.fly.on),false,'Leaving Bird’s-eye ends a flight');
    // Hold the existing frame loop immediately before its next draw; a person can make
    // these choices while the GPU is busy. The editor buttons and messages still run normally.
    async function queuePhoto() {
      await frame.evaluate(()=>new Promise(resolve=>{
        const previous=requestAnimationFrame;
        window.requestAnimationFrame=cb=>{window.__heldDraw=cb;resolve();return 1;};
        window.__resumeDraw=()=>{window.requestAnimationFrame=previous;window.__heldDraw(performance.now());};
      }));
      await page.click('#btnPhoto3d');
      await frame.waitForFunction(()=>document.querySelector('#dioramaStatus').textContent==='Saving photo…',null,{polling:50});
    }
    let laterFiles=0;page.on('download',()=>laterFiles++);
    await queuePhoto();await refresh();
    await queuePhoto();await page.click('#btnView2d');await waitClosed();
    await page.waitForTimeout(650);
    assert.equal(laterFiles,0,'Refresh and leave discard a queued photo');
    console.log('PASS flight stops on level, layout, Refresh and leave, and a queued photo is discarded on Refresh or leave');
    // The whole round trip with the real page (R1.8 BE4): open Bird's-eye from the editor, wait until the page reports the map it was handed (the gridwalk.handoff3d
    // hand-over, read as Spike.world), press Esc inside the page, and see the page's ffs-close-3d message reach the editor and close the view. The map must not change on the way.
    {
      const mapShape = () => page.evaluate(() => { const m = Gridwalk.Editor.state.map; return { id: m.id, levels: m.levels.length, width: m.levels[0].width, height: m.levels[0].height }; });
      const mapBefore = await map(), shapeSent = await mapShape();
      await page.evaluate(() => { window.__closeMessages = []; window.__frameWindow = null; window.addEventListener('message', ev => { if (ev.data && ev.data.type === 'ffs-close-3d') window.__closeMessages.push({ origin: ev.origin, fromFrame: !!window.__frameWindow && ev.source === window.__frameWindow }); }); });
      frame = await open(); // clicks Bird's-eye, then waits until Spike.world exists in the framed page
      assert.match(frame.url(), /\/birdseye\/index\.html\?/, 'the editor opened the redirect page, which led to the built Bird\u2019s-eye page: ' + frame.url());
      assert.match(frame.url(), /from=editor/);
      assert.match(frame.url(), /embed=1/);
      const arrived = await frame.evaluate(() => { const m = Spike.world.map; return { id: m.id, levels: m.levels.length, width: m.levels[0].width, height: m.levels[0].height }; });
      assert.deepEqual(arrived, shapeSent, 'the map that arrived in the page is the editor\u2019s map');
      assert.equal(await page.evaluate(() => window.__closeMessages.length), 0, 'no close message before Esc');
      await page.evaluate(() => { window.__frameWindow = document.querySelector('.view3d iframe').contentWindow; }); // kept now, because the editor removes the iframe as soon as it closes the view
      await frame.evaluate(() => window.focus()); // the key goes to the framed page, as it does when a DM has just used the 3D view
      await page.keyboard.press('Escape');
      await waitClosed();
      const closeMessages = await page.evaluate(() => window.__closeMessages);
      assert.deepEqual(closeMessages, [{ origin: await page.evaluate(() => location.origin), fromFrame: true }], 'one ffs-close-3d message came back, from the editor\u2019s own origin and from the Bird\u2019s-eye frame\u2019s window');
      assert.equal(await page.locator('.view3d').count(), 0, 'the 3D view is gone');
      assert.equal(await map(), mapBefore, 'opening and closing Bird\u2019s-eye left the map as it was');
      console.log('PASS Bird\u2019s-eye opens from the editor, the map arrives in the page (' + arrived.levels + ' level, ' + arrived.width + ' by ' + arrived.height + ' cells), and Esc in the page sends ffs-close-3d, which closes the view');
    }
    if (E2E.isChromium) {
      for (const name of ['st-orrins-rest','greywatch-keep','thornwood-hollow','gen-crypt']) {
        if (name === 'gen-crypt') {
          await page.evaluate(() => Gridwalk.Editor.setMap(Gridwalk.Generators.newMap('crypt','gridwalk',{width:30,height:30,levels:1},'crypt')));
        } else {
          const raw = fs.readFileSync(path.join('public/birdseye/maps',name+'.json'),'utf8');
          assert.ok(await page.evaluate(raw => Gridwalk.IO.loadText(raw,'fixture'),raw));
        }
        frame = await open();
        // A pin over a hidden marker (#179) belongs to the DM's view. The Player copy keeps the party's start, which pins mark too, so the photo of it could show a pin and the sign if they were built with the level.
        // Greywatch Keep also has five NPC markers, which the DM's world holds and the Player copy does not.
        // Every frame drawn is watched: which world it shows, and how many pin heads are visible in it.
        await frame.evaluate(() => { const r = Spike.renderer, draw = r.render, dm = Spike.world; window.__pins = { dm: [], photo: [] };
          r.render = function (s, c) { let heads = 0, starts = 0; s.traverse((o) => { if (o.userData.pin && o.visible && o.parent.visible) heads += o.count; if (o.userData.start && o.visible) starts++; });
            const w = Spike.world; window.__pins[w === dm ? 'dm' : 'photo'].push({ heads, starts, npcs: w.levels[0].L.objects.filter((o) => o.typeId === 'npc').length, start: w.levels.flatMap((l) => l.L.objects).filter((o) => o.typeId === 'player_start').length }); return draw.call(this, s, c); }; });
        await savePair('birdseye-' + name);
        const drawn = await frame.evaluate(() => ({ dm: Math.max(...window.__pins.dm.map((f) => f.heads)), dmStarts: Math.max(...window.__pins.dm.map((f) => f.starts)), dmNpcs: window.__pins.dm[0].npcs, photo: window.__pins.photo }));
        assert.ok(drawn.photo.length > 0 && drawn.photo.every((f) => f.heads === 0 && f.starts === 0), name + ': a player photo shows no pin and no start sign ' + JSON.stringify(drawn));
        if (name === 'greywatch-keep') { assert.ok(drawn.dm >= 10 && drawn.dmStarts === 1 && drawn.dmNpcs === 5 && drawn.photo.every((f) => f.npcs === 0 && f.start === 1), 'control: the DM sees the start sign and the pins (heads and stems), and the Player copy holds the party\u2019s start and none of the five NPCs ' + JSON.stringify(drawn)); console.log('PASS the DM sees pins over hidden markers and the start sign, and the player photo of the same map shows neither', JSON.stringify(drawn)); }
        await page.click('#btnView2d');
        await waitClosed();
      }
      console.log('Saved four DM views and their downloaded Player photos in e2e/out');
    }
    await page.evaluate(()=>{
      const write=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,value) {
        if(key==='gridwalk.handoff3d' && typeof JSON.parse(value).player==='string')throw new DOMException('Test storage quota','QuotaExceededError');
        return write.call(this,key,value);
      };
    });
    frame=await open();
    const marker = await page.evaluate(()=>JSON.parse(localStorage.getItem('gridwalk.handoff3d')));
    assert.equal(marker.player,null);
    assert.equal('at' in marker,false,'Size marker leaves the timestamp space for autosave');
    await page.click('#btnPhoto3d');await frame.waitForFunction(()=>/too large.*Export with the Player copy/.test(Spike.photo.reason));
    console.log('PASS storage fallback opens the DM map and refuses a player photo');
    const tooFull = await page.evaluate(() => {
      const key = 'gridwalk.handoff3d', write = Storage.prototype.setItem;
      localStorage.removeItem(key);
      try {
        Storage.prototype.setItem = function(k,v) {
          if (k === key && JSON.parse(v).player !== null) throw new DOMException('Full','QuotaExceededError');
          return write.call(this,k,v);
        };
        return { opened: Gridwalk.UI.handoff3d(), stored: localStorage.getItem(key) };
      } finally { Storage.prototype.setItem = write; }
    });
    assert.deepEqual(tooFull,{opened:false,stored:null},'When the ordinary hand-over cannot fit, leave space for autosave');
    // A photo is for the players, so it never shows an older map. A view that holds the map as it was refuses once the map in the editor has changed: a door that
    // has since become secret would still be a door on that photo. Checked for a tab of its own (New tab) and for the view in the editor.
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, reducedMotion: 'no-preference', acceptDownloads: true });
      try {
        const ep = await ctx.newPage(); ep.setDefaultTimeout(30000);
        await E2E.openEditor(ep); await ep.click('#new-create');
        await ep.evaluate(() => {
          const { Model, Editor } = Gridwalk, m = Model.makeMap({ settingId: 'dungeon', width: 10, height: 8 }), L = m.levels[0];
          for (let y = 2; y < 6; y++) for (let x = 1; x < 9; x++) L.cells[y][x] = Model.makeCell('stone');
          for (let y = 2; y < 6; y++) Model.setEdge(L, 5, y, 'w', { type: 'wall' });
          Model.setEdge(L, 5, 3, 'w', { type: 'door', state: 'closed', variant: 'wood' });
          m.levels.push(Model.makeLevel({ name: 'Cellar', elevation: -15, width: 10, height: 8 })); m.levels[1].cells[3][3] = Model.makeCell('stone');
          Editor.setMap(m);
        });
        const ready = (f) => f.waitForFunction(() => window.Spike?.world, null, { timeout: 60000, polling: 100 });
        const inner = async () => { const f = await (await ep.waitForSelector('.view3d iframe')).contentFrame(); await ready(f); return f; };
        const newTab = async () => { const [tab] = await Promise.all([ctx.waitForEvent('page'), ep.click('#btnTab3d')]); await ready(tab); return tab; };
        /** Presses Photo and gives 'saved', or what the view said instead. It reads only messages written after the press, so an earlier refusal cannot answer for this one,
            and a refusal counts only while no file has come from any page. */
        let files = 0; ep.on('download', () => files++); ctx.on('page', (p) => p.on('download', () => files++));
        const photo = async (from, view, press) => {
          await view.waitForFunction(() => !Spike.lift.on, null, { polling: 100 });
          await view.evaluate(() => { const s = document.getElementById('dioramaStatus'); window.__said = []; if (!window.__listens) { window.__listens = true; new MutationObserver(() => { if (s.textContent) window.__said.push(s.textContent); }).observe(s, { childList: true, characterData: true, subtree: true }); } });
          const before = files, file = from.waitForEvent('download', { timeout: 60000 }).then(() => 'saved', () => 'no file came');
          await press();
          const said = await (await view.waitForFunction(() => window.__said[0], null, { timeout: 60000, polling: 100 })).jsonValue();
          if (said === 'Saving photo…') return file;
          assert.equal(files, before, 'no file came with the refusal: ' + said);
          return said;
        };
        const fromTab = (tab) => photo(tab, tab, () => tab.click('#bPhoto'));
        const fromEditor = (f) => photo(ep, f, () => ep.click('#btnPhoto3d'));
        const slot = (by = ep) => by.evaluate(() => { const h = JSON.parse(localStorage.getItem('gridwalk.handoff3d')); return { json: h.json, player: typeof h.player }; });
        /** Waits until the view's own window reads the slot that `by` wrote, the editor unless said. Another tab may see it a moment later, so ask the one that wrote it. */
        const sees = async (view, by) => { const now = await slot(by); await view.waitForFunction((n) => { const h = JSON.parse(localStorage.getItem('gridwalk.handoff3d')); return h.json === n.json && typeof h.player === n.player; }, now, { polling: 100 }); };
        const refresh = async () => { const old = await inner(); await old.evaluate(() => { window.__old = true; }); await ep.click('#btnRefresh3d'); await ep.waitForFunction(() => { const w = document.querySelector('.view3d iframe')?.contentWindow; return w?.Spike?.world && !w.__old; }, null, { polling: 100 }); return inner(); };
        const secret = () => ep.evaluate(() => Gridwalk.Editor.updateEdge(5, 3, 'w', (e) => { e.type = 'secret'; }));
        const door = () => ep.evaluate(() => Gridwalk.Model.getEdge(Gridwalk.Editor.state.map.levels[0], 5, 3, 'w').type);

        await ep.click('#btnView3d'); let view = await inner();
        const tab = await newTab();
        view = await refresh(); await sees(tab);
        assert.equal(await fromTab(tab), 'saved', 'with no edit since, a tab of its own saves its photo, also after a Refresh in the editor');
        assert.equal(await fromEditor(view), 'saved', 'with no edit since, the view in the editor saves its photo');
        // Another level, another layout and back: choices about the view, not changes of the map.
        const pick = async (i) => { await ep.click('#btnLevel'); await ep.click('#levelPick [data-i="' + i + '"]'); await view.waitForFunction((n) => Spike.state.level === n, i, { polling: 100 }); };
        await pick(1); await ep.click('#mbLevels3d [data-levels="side"]'); await view.waitForFunction(() => Spike.state.explode > 1, null, { polling: 100 });
        await ep.click('#mbLevels3d [data-levels="stacked"]'); await view.waitForFunction(() => Spike.state.explode === 1, null, { polling: 100 });
        assert.equal(await fromEditor(view), 'saved', 'a choice of level or layout is no change of the map'); await pick(0);
        assert.equal(files, 3, 'three photos, three files');
        await secret(); assert.equal(await door(), 'secret'); await sees(tab); await sees(view);
        const late = { tab: await fromTab(tab), editor: await fromEditor(view) };
        console.log('Photo after the door became secret:', JSON.stringify(late));
        assert.match(late.tab, /has changed.*Press New tab in the editor again/, 'the older tab saves no photo once the door is secret');
        assert.match(late.editor, /has changed.*Refresh Bird’s-eye in the editor/, 'the older view in the editor saves no photo once the door is secret');
        view = await refresh(); await sees(tab);
        assert.match(await fromTab(tab), /has changed/, 'the older tab still saves no photo after the editor has handed the new map over');
        assert.equal(await fromEditor(view), 'saved', 'after Refresh the view in the editor saves its photo');
        // A second editor tab's edit also takes the Player copy out of the hand-over. The photo stays refused, and the sentence must not blame an edit of this map.
        const other = await ctx.newPage(), mine = await ep.evaluate(() => JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map)));
        await E2E.openEditor(other); await other.evaluate(() => Gridwalk.Editor.addLevel()); // any edit, on the second tab's own map
        await sees(view, other);
        assert.equal(await ep.evaluate(() => JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map))), mine, 'the map of the first tab did not change');
        assert.match(await fromEditor(view), /has changed since this view opened, or another editor tab was used\. Refresh Bird’s-eye/, 'a second editor tab is named as a cause');
        await other.close();
        // The door is a door again and handed over again, so the slot reads as it did when the tab opened. The tab was told of a change, and stays careful.
        await ep.evaluate(() => Gridwalk.Editor.undo()); assert.equal(await door(), 'door'); view = await refresh(); await sees(tab);
        assert.match(await fromTab(tab), /has changed/, 'a tab that has seen a change stays careful until it is opened again');
        await ep.evaluate(() => Gridwalk.Editor.redo()); assert.equal(await door(), 'secret'); await sees(view);
        assert.match(await fromEditor(view), /has changed/, 'Redo with Bird’s-eye open counts as a change');
        view = await refresh();
        // New tab again uses the same tab, with the map as it is now.
        await tab.evaluate(() => { window.__old = true; }); await ep.click('#btnTab3d'); await tab.waitForFunction(() => !window.__old && window.Spike?.world, null, { timeout: 60000, polling: 100 });
        assert.equal(await fromTab(tab), 'saved', 'New tab again brings the photo back');
        const copy = await ep.evaluate(() => { const L = JSON.parse(JSON.parse(localStorage.getItem('gridwalk.handoff3d')).player).levels[0]; return L.edges.find((e) => e.x === 5 && e.y === 3 && e.side === 'w').type; });
        assert.equal(copy, 'wall', 'and that photo is made from a copy with a wall where the secret door is');
        await ep.evaluate(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon'))); await sees(tab);
        assert.match(await fromTab(tab), /has changed/, 'another map in the editor counts as a change');
        console.log('PASS a Bird’s-eye view that is older than the map saves no photo, and says how to bring it up to date');
      } finally { await ctx.close().catch(() => {}); }
    }
    // Version 0.7.1 kept the NPC, Objective and Treasure markers in the Player copy it stored. A Bird's-eye tab that is loaded again after the update reads that
    // stored copy before the editor writes a new one, so the page drops those markers itself.
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, reducedMotion: 'no-preference', acceptDownloads: true });
      try {
        const ep = await ctx.newPage(), tab = await ctx.newPage();
        await E2E.openEditor(ep); await ep.click('#new-create');
        const kept = await ep.evaluate(() => {
          const { Model, Editor, UI } = Gridwalk, m = Model.makeMap({ settingId: 'dungeon', width: 8, height: 6 }), L = m.levels[0];
          for (let y = 1; y < 5; y++) for (let x = 1; x < 7; x++) L.cells[y][x] = Model.makeCell('stone');
          for (const [i, id] of ['npc', 'objective', 'treasure', 'chest', 'player_start'].entries()) L.objects.push(Model.makeObject(id, i + 1, 2));
          Editor.setMap(m);
          if (!UI.handoff3d()) throw Error('The hand-over failed');
          // The stored copy with the three markers in it, as 0.7.1 wrote it.
          const hand = JSON.parse(localStorage.getItem('gridwalk.handoff3d')), copy = JSON.parse(hand.player);
          copy.levels[0].objects = JSON.parse(hand.json).levels[0].objects;
          hand.player = JSON.stringify(copy);
          localStorage.setItem('gridwalk.handoff3d', JSON.stringify(hand));
          return copy.levels[0].objects.map((o) => o.typeId).join();
        });
        assert.equal(kept, 'npc,objective,treasure,chest,player_start', 'control: the stored copy holds the three markers');
        const arrive = async () => {
          await tab.goto(await E2E.url('/birdseye/index.html?from=editor'));
          await tab.waitForFunction(() => window.Spike?.world && !Spike.lift.on, null, { timeout: 60000, polling: 100 });
        };
        // An earlier editor put no mark on its Player copy, and that copy may hold pieces that lie hidden under others. So the page takes no photo from it.
        const mark = await ep.evaluate(() => {
          const hand = JSON.parse(localStorage.getItem('gridwalk.handoff3d')), was = hand.playerRule;
          delete hand.playerRule;
          localStorage.setItem('gridwalk.handoff3d', JSON.stringify(hand));
          return was;
        });
        await arrive();
        let files = 0; tab.on('download', () => files++);
        await tab.click('#bPhoto');
        await tab.waitForFunction(() => document.getElementById('dioramaStatus').textContent, null, { timeout: 60000, polling: 100 });
        const said = await tab.locator('#dioramaStatus').textContent();
        assert.match(said, /earlier version of the editor\. Reload the editor/, 'a Player copy without the mark gives no photo');
        await tab.waitForTimeout(500);
        assert.equal(files, 0, 'and no file comes');
        console.log('PASS a Player copy that an earlier editor stored gives no photo, and the page says what to do');
        await ep.evaluate((was) => {
          const hand = JSON.parse(localStorage.getItem('gridwalk.handoff3d'));
          hand.playerRule = was;
          localStorage.setItem('gridwalk.handoff3d', JSON.stringify(hand));
        }, mark);
        await arrive();
        // Every frame drawn of a world other than the DM's is the photo's.
        await tab.evaluate(() => { const r = Spike.renderer, draw = r.render, dm = Spike.world; window.__photo = [];
          r.render = function (s, c) { if (Spike.world !== dm) window.__photo.push(Spike.world.levels[0].L.objects.map((o) => o.typeId).join()); return draw.call(this, s, c); }; });
        if (E2E.isChromium) {
          const [file] = await Promise.all([tab.waitForEvent('download', { timeout: 60000 }), tab.click('#bPhoto')]);
          await file.saveAs(path.join(output, 'birdseye-photo-old-handover.png'));
          assert.deepEqual([...new Set(await tab.evaluate(() => window.__photo))], ['chest,player_start'], 'a photo from a copy that 0.7.1 stored shows none of the three markers');
          console.log('PASS a Player copy loses any NPC, Objective and Treasure markers before the photo');
        }
      } finally { await ctx.close().catch(() => {}); }
    }
    // R1.7 L1: a Style or Reduce motion change made in the editor's own controls reaches an open Bird's-eye tab through the real storage event
    // (two pages of one fresh context: the editor, and the viewer in its own tab). The Bird's-eye page hears it through platform.prefs.onChangedElsewhere.
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, reducedMotion: 'no-preference' });
      try {
        const ep = await ctx.newPage(), viewerTab = await ctx.newPage();
        await E2E.openEditor(ep); await ep.click('#new-create');
        await ep.evaluate(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')));
        assert.ok(await ep.evaluate(() => Gridwalk.UI.handoff3d()), 'the hand-over for the second tab');
        await viewerTab.goto(await E2E.url('/prototypes/spike3d/?from=editor'));
        await viewerTab.waitForFunction(() => window.Spike && Spike.world && Spike.ink, null, { timeout: 60000 });
        const inkOn = () => viewerTab.evaluate(() => Spike.ink.on);
        const settle = async (want) => { try { await viewerTab.waitForFunction((w) => Spike.ink.on === w, want, { timeout: 8000 }); } catch (e) { /* reported by the assert */ } return inkOn(); };
        await ep.click('#btnStyle'); await ep.click('#styleMenu .style-row[data-style="parchment"]'); await ep.keyboard.press('Escape');
        assert.equal(await settle(true), true, 'Parchment chosen in the editor turns ink on in the open Bird\'s-eye tab');
        await ep.click('#btnStyle'); await ep.click('#styleMenu .style-row[data-style="tactical"]'); await ep.keyboard.press('Escape');
        assert.equal(await settle(false), false, 'Tactical chosen in the editor turns ink off again in the open Bird\'s-eye tab');
        console.log('PASS a Style change made in the editor reaches an open Bird\'s-eye tab through the storage event');
        const reduced = () => viewerTab.evaluate(() => Spike.fx.reduced);
        const settleMotion = async (want) => { try { await viewerTab.waitForFunction((w) => Spike.fx.reduced === w, want, { timeout: 8000 }); } catch (e) { /* reported by the assert */ } return reduced(); };
        assert.equal(await reduced(), false, 'the viewer starts with motion on (the browser asks for no reduction)');
        await ep.click('#btnPrefs'); await ep.waitForSelector('#help-reduce-motion');
        await ep.check('#help-reduce-motion');
        assert.equal(await settleMotion(true), true, 'Reduce motion switched on in the editor reaches the open Bird\'s-eye tab');
        await ep.click('#help-reduce-motion-follow');
        assert.equal(await settleMotion(false), false, 'Follow system setting in the editor reaches the open Bird\'s-eye tab');
        await ep.keyboard.press('Escape');
        console.log('PASS a Reduce motion change made in the editor reaches an open Bird\'s-eye tab through the storage event');
      } finally { await ctx.close().catch(() => {}); }
    }
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
