// Exercise the editor bar and the real local viewer together. Build dist-legacy first.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const E2E = require('./browser.cjs');

async function main() {
  const browser = await E2E.launch(['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl']);
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 760 }, reducedMotion: 'no-preference', acceptDownloads: true });
    const output = path.resolve('e2e/out');
    fs.mkdirSync(output, {recursive:true});
    await page.route('http://five.test/**', route => {
      const pathname = new URL(route.request().url()).pathname;
      const file = pathname === '/' ? 'dist-legacy/gridwalk.html'
        : pathname === '/prototypes/spike3d/' ? 'prototypes/spike3d/index.html' : pathname.slice(1);
      if (!fs.existsSync(file)) return route.fulfill({status:404,body:''});
      return route.fulfill({path:file,contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.json')?'application/json':'text/html'});
    });
    await page.addInitScript(() => {
      if (parent === window) { window.__posted = []; return; }
      addEventListener('message', e => { if(e.origin === location.origin && e.source === parent) parent.__posted.push(e.data.type); });
    });
    await page.goto('http://five.test/'); await page.click('#new-create');
    await page.evaluate(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample('dungeon')));
    const map = () => page.evaluate(() => JSON.stringify(Gridwalk.Model.serialize(Gridwalk.Editor.state.map)));
    const canvas = () => page.evaluate(() => document.querySelector('#cv').toDataURL());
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
      await fly(frame,true);
      if(width!==1200)await page.screenshot({path:path.join(output,'birdseye-photo-bar-'+width+'.png')});
      await fly(frame,false);
      console.log('PASS editor bar fits at',width,'px',JSON.stringify(size));
    }
    async function keyStops(key, label, message) {
      await page.evaluate(() => { __posted.length = 0; });
      await page.keyboard.press(key);
      await frame.waitForFunction(() => !Spike.fly.on).catch(e => { throw Error(label + ': ' + e.message); });
      assert.deepEqual(await page.evaluate(() => __posted.slice()), [message], label);
      console.log('PASS ' + label);
    }
    await fly(frame,true);
    await keyStops('Enter', 'Enter on mouse-focused Fly toggles the flight off', 'gridwalk:fly');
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
    if (E2E.isChromium) {
      for (const name of ['st-orrins-rest','greywatch-keep','thornwood-hollow','gen-crypt']) {
        if (name === 'gen-crypt') {
          await page.evaluate(() => Gridwalk.Editor.setMap(Gridwalk.Generators.newMap('crypt','gridwalk',{width:30,height:30,levels:1},'crypt')));
        } else {
          const raw = fs.readFileSync(path.join('prototypes/spike3d/maps',name+'.json'),'utf8');
          assert.ok(await page.evaluate(raw => Gridwalk.IO.loadText(raw,'fixture'),raw));
        }
        frame = await open();
        await savePair('birdseye-' + name);
        await page.click('#btnView2d');
        await waitClosed();
      }
      console.log('Saved four DM views and their downloaded Player photos in e2e/out');
    }
    await page.evaluate(()=>{
      const write=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,value) {
        if(key==='gridwalk.handoff3d' && Object.hasOwn(JSON.parse(value),'player'))throw new DOMException('Test storage quota','QuotaExceededError');
        return write.call(this,key,value);
      };
    });
    frame=await open();
    assert.equal(await page.evaluate(()=>Object.hasOwn(JSON.parse(localStorage.getItem('gridwalk.handoff3d')),'player')),false);
    await page.click('#btnPhoto3d');await frame.waitForFunction(()=>/no Player copy/.test(Spike.photo.reason));
    console.log('PASS storage fallback opens the DM map and refuses a player photo');
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
