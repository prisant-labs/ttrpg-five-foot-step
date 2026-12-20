// node e2e/birdseye-photo.cjs <main-viewer.html> [picture folder]. Prepare fixtures with prototypes/spike3d/test/make-photo.cjs first.
// DORMANT (R1.8 BE4): not run by `npm run e2e:birdseye`. It compares today's page with a saved copy of an older one-file page (<main-viewer.html>), serves prototypes/spike3d/ itself (whose index.html
// has been a redirect since BE1) and loads vendor/three.min.js, which BE4 deleted, so it cannot run on the Vite page as it is. The Photo checks that run in CI are in e2e/editor-birdseye-photo.cjs.
// The 633 below is the old every-object limit; docs/TESTING.md has the current one. Rewriting this script for the built page is a separate piece of work.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const { chromium } = require('playwright'), { PNG } = require('pngjs');
const { guard, assertNone } = require('./birdseye-lib/no-external.cjs');
const root = path.resolve(__dirname,'..','prototypes','spike3d'), out = path.join(root,'test','out');
const mainFile = path.resolve(process.argv[2]), shots = path.resolve(process.argv[3] || path.join(out,'photos'));
const base = 'http://localhost:8127', bench = ['st-orrins-rest','greywatch-keep','thornwood-hollow','gen-crypt','sample-crypt','gen-swamp','sample-arena','gen-arena','leaning-spire'];
const hand = name => fs.readFileSync(path.join(out,name+'.handoff.json'),'utf8');
const bytes = url => Buffer.from(url.split(',')[1],'base64');
const pic = (name, buffer) => fs.writeFileSync(path.join(shots,name+'.png'),buffer);
function pixels(a,b) {
  const x=PNG.sync.read(a),y=PNG.sync.read(b);
  assert.equal(x.width,y.width);assert.equal(x.height,y.height);
  let count=0;
  for(let i=0;i<x.data.length;i+=4) if(x.data.readUInt32LE(i)!==y.data.readUInt32LE(i)) count++;
  return count;
}
function equal(label,a,b) {
  const n=pixels(a,b);
  if(n){pic('difference-a',a);pic('difference-b',b);}
  assert.equal(n,0,label+' differing pixels: '+n);console.log('PASS '+label+' (0 differing pixels)');
}
const pose = p => p.evaluate(()=>{const s=Spike.state;return {x:s.target.x,z:s.target.z,yaw:s.yaw,pitch:s.pitch,dist:s.dist};});
const putPose = (p,pose) => p.evaluate(v=>{const s=Spike.state;s.target.x=v.x;s.target.z=v.z;s.yaw=v.yaw;s.pitch=v.pitch;s.dist=v.dist;},pose);
const frame = async (page,n=1) => bytes(await page.evaluate(n=>{
  __step(n);const gl=document.querySelector('#gl'),cv=document.createElement('canvas');
  cv.width=gl.width;cv.height=gl.height;cv.getContext('2d').drawImage(gl,0,0);return cv.toDataURL();
},n));
async function open(browser,name,options={}) {
  const page=await browser.newPage({viewport:{width:1280,height:760},deviceScaleFactor:options.scale||1,reducedMotion:options.reduced?'reduce':'no-preference',acceptDownloads:true});
  await guard(page);
  const vendor=fs.readFileSync(path.join(root,'vendor/three.min.js'),'utf8');
  await page.route('**/vendor/three.min.js',r=>r.fulfill({contentType:'text/javascript',body:vendor+
    ';{const R=THREE.WebGLRenderer;THREE.WebGLRenderer=class extends R{constructor(opts){super(opts);window.__photoRenderer=this;}};}'}));
  await page.addInitScript(raw=>{
    if(raw)localStorage.setItem('gridwalk.handoff3d',raw);
    let q=[];window.requestAnimationFrame=cb=>q.push(cb);
    window.__step=(n,now=20000)=>{for(let i=0;i<n;i++){const work=q;q=[];for(const cb of work)cb(now);}};
  },options.raw ?? (name ? hand(name) : null));
  const query = name ? '?from=editor' + (options.embedded ? '&embed=1' : '') : '';
  await page.goto(base+'/'+(options.main?'__main.html':'index.html')+query,{waitUntil:'commit'});
  await page.waitForFunction(()=>window.Spike?.world,null,{polling:50,timeout:90000});
  await page.evaluate(()=>{Spike.photo?.observeRaw(true);__step(3);});
  return page;
}
async function photo(page, before, level) {
  const file=page.waitForEvent('download',{timeout:15000});
  await page.evaluate(()=>Spike.photo.take());
  if(before)await before(page);
  await page.evaluate(()=>__step(1));
  const download=await file;
  const n=level ?? await page.evaluate(()=>Spike.state.level+1);
  assert.equal(download.suggestedFilename(),'handout-birdseye-level-'+n+'.png');
  const png=fs.readFileSync(await download.path()),raw=bytes(await page.evaluate(()=>Spike.photo.raw));
  // Metadata only. The separate spoiler/clean pixel comparison checks the compressed image.
  for (let i=8; i<png.length; i+=12+png.readUInt32BE(i)) {
    const type=png.toString('ascii',i+4,i+8);
    assert.ok(!['tEXt','iTXt','zTXt','eXIf'].includes(type),'Handout PNG has no descriptive metadata: '+type);
    if (type!=='IDAT') assert.ok(!png.subarray(i+8,i+8+png.readUInt32BE(i)).includes('SPOILER'),'PNG metadata contains no literal spoiler text');
  }
  return {raw,png};
}
async function photoStyles(browser) {
  const changed = await open(browser,'st-orrins-rest'), tactical = await open(browser,'st-orrins-rest');
  async function style(page,id) {
    await page.evaluate(id => {
      const key = 'gridwalk.style', newValue = JSON.stringify(id);
      localStorage.setItem(key,newValue);
      dispatchEvent(new StorageEvent('storage',{key,newValue}));
      __step(2);
    },id);
    assert.equal(await page.evaluate(() => Spike.ink.on),id === 'parchment');
  }
  try {
    await style(tactical,'tactical');
    const control = await photo(tactical);
    await style(changed,'parchment');
    const before = await frame(changed), parchment = await photo(changed);
    equal('Parchment DM frame before and after a player photo',before,await frame(changed));
    assert.ok(pixels(parchment.raw,control.raw)>0,'The Parchment photo differs from Tactical');
    pic('parchment-player-photo',parchment.png);
    pic('tactical-player-photo',control.png);
    await style(changed,'tactical');
    const switched = await photo(changed);
    equal('Tactical after Parchment matches Tactical alone in the raw capture',control.raw,switched.raw);
    equal('Tactical after Parchment matches Tactical alone in the downloaded PNG',control.png,switched.png);
  } finally { await changed.close(); await tactical.close(); }
}
async function spoiler(browser) {
  const pages=[];
  try {
    for(const name of ['spoiler','clean','clean-one'])pages.push(await open(browser,name));
    const [dm,clean,one]=pages;
    let closedRaw;
    for(const level of [0,1])for(const light of [true,false]){
      for(const p of [dm,clean])await p.evaluate(({level,light})=>{document.querySelector('#levels').children[level].click();Spike.fx.setLight(light);},{level,light});
      const [dmView,cleanView]=await Promise.all([frame(dm),frame(clean)]);
      assert.ok(pixels(dmView,cleanView)>0,'The DM control must show the hidden pieces');
      const a=await photo(dm),b=await photo(clean);
      equal('Player raw, level '+(level+1)+' light '+light,a.raw,b.raw);equal('Player miniature, level '+(level+1)+' light '+light,a.png,b.png);
      if(!level){
        await one.evaluate(on=>Spike.fx.setLight(on),light);
        const c=await photo(one);equal('Only the current level, light '+light,a.raw,c.raw);
        if(light){closedRaw=a.raw;pic('spoiler-dm',dmView);pic('spoiler-photo',a.png);
          const again=await photo(dm);assert.ok(a.png.equals(again.png),'Repeated PNG bytes');
        }
      }
    }
    for(const p of [dm,clean])await p.evaluate(()=>{
      document.querySelector('#levels').children[0].click();Spike.fx.setLight(true);Spike.setMode('walk');
      Object.assign(Spike.state.P,{x:8.55,z:6.5,a:Math.PI});Spike.interact();__step(20,21000);
      const door=Spike.world.levels[0].doors.get('8,6,w');if(door.e.state!=='open')throw Error('Door interaction did not open door');
      for(let n=0;n<20;n++)__step(1,21100+100*n);
      Spike.setMode('over');
    });
    const a=await photo(dm),b=await photo(clean);
    equal('Open double door and twin in both raw photos',a.raw,b.raw);
    assert.ok(pixels(closedRaw,a.raw)>0,'Opening the door must change the captured scene');
    const sameBake = await clean.evaluate(() => {
      const player = Spike.photo.bake(0,true), dm = Spike.photo.bake(0,false);
      return typeof player === 'string' && player.startsWith('data:image/png') && player === dm;
    });
    assert.ok(sameBake,'Open-door Player light map exists and equals the DM light map');
    await dm.evaluate(raw=>{localStorage.setItem('gridwalk.handoff3d',raw);window.__reads=0;const read=Storage.prototype.getItem;Storage.prototype.getItem=function(...args){__reads++;return read.apply(this,args);};},hand('st-orrins-rest'));
    const again=await photo(dm);equal('Player snapshot survives another tab replacing storage',a.raw,again.raw);assert.equal(await dm.evaluate(()=>__reads),0);
  }finally{for(const p of pages)await p.close();}
}
async function unchanged(browser,name,reduced) {
  const pages=[];
  try {
    for(const main of [true,false,true])pages.push(await open(browser,name,{main,reduced}));
    const [a,b,c]=pages,home=await pose(a);
    async function compare(label,n=1) {
      const [x,y,z]=await Promise.all(pages.map(p=>frame(p,n)));
      equal(name+' '+label+' main control',x,z);equal(name+' '+label+' candidate',x,y);
    }
    await compare('overview, reduce '+reduced);
    for(const p of pages)await putPose(p,{...home,yaw:2.1,pitch:0.35});
    await compare('low overview');
    for(const p of pages)await p.evaluate(()=>document.querySelector('#bExplode').click());
    await compare('side by side');
    for(const p of pages)await p.evaluate(()=>{document.querySelector('#bExplode').click();Spike.setMode('walk');});
    await compare('walk');
    for(const p of pages){await p.evaluate(()=>Spike.setMode('over'));await putPose(p,home);}
    await photo(b);await compare('five frames after photo',5);
    if(reduced){
      await b.evaluate(()=>Spike.fly.start());assert.equal(await b.evaluate(()=>Spike.fly.on),false);
      await compare('Fly refused under Reduce motion');
    }else{
      await b.evaluate(()=>{Spike.fly.start();Spike.fly.at(4);__step(1);});
      await b.keyboard.press('Shift');
      const stopped=await pose(b);for(const p of [a,c])await putPose(p,stopped);
      await compare('key stops fly');
      await b.evaluate(()=>{Spike.fly.start();Spike.fly.at(Spike.fly.tour.duration-0.05);__step(1);Spike.fly.tour.hold=false;__step(1,20100);});
      assert.equal(await b.evaluate(()=>Spike.fly.on),false);await compare('natural glide home');
    }
    await b.evaluate(()=>{Spike.photo.failNext();Spike.photo.take();__step(1);});
    assert.match(await b.locator('#dioramaStatus').textContent(),/Could not take the photo/);
    await compare('recovery after injected capture error');
  }finally{for(const p of pages)await p.close();}
}
async function refused(page,reason) {
  let downloads=0;
  const listener=()=>downloads++;page.on('download',listener);
  try{
    await page.evaluate(()=>{Spike.photo.take();__step(2);});
    await page.waitForTimeout(120);
    assert.match(await page.evaluate(()=>Spike.photo.reason),reason);assert.equal(downloads,0);
    assert.equal(await page.locator('#dioramaStatus').textContent(),await page.evaluate(()=>Spike.photo.reason));
  }finally{page.off('download',listener);}
}
async function refusals(browser) {
  const missing=JSON.parse(hand('clean'));delete missing.player;
  const mismatched={...missing,player:JSON.parse(hand('spoiler')).player};
  for(const [name,raw,expected,embedded] of [
    [null,null,/from the editor/],
    ['old',JSON.stringify(missing),/Press New tab in the editor again\./],
    ['old',JSON.stringify(missing),/Refresh Bird’s-eye in the editor\./,true],
    ['full',JSON.stringify({...missing,player:null}),/too large.*Export with the Player copy/],
    ['different',JSON.stringify(mismatched),/does not match/]
  ]){
    const p=await open(browser,name,{raw,embedded});try{await refused(p,expected);}finally{await p.close();}
  }
  const p=await open(browser,'clean');
  try{
    async function refusedFlight(reason) {
      const start = await pose(p);
      await p.evaluate(() => { Spike.fly.start(); __step(1); });
      assert.equal(await p.evaluate(() => Spike.fly.on), false);
      assert.match(await p.locator('#dioramaStatus').textContent(), reason);
      assert.deepEqual(await pose(p), start);
    }
    await p.evaluate(()=>Spike.setMode('walk'));await refused(p,/Overview/);await refusedFlight(/Overview/);
    await p.evaluate(()=>{Spike.setMode('over');document.querySelector('#bExplode').click();});await refused(p,/Switch Levels to Stacked/);await refusedFlight(/Switch Levels to Stacked/);
    await p.evaluate(()=>{document.querySelector('#bExplode').click();window.__old=Spike.world;});
    await p.setInputFiles('#file',path.join(out,'every-object.json'));
    await p.waitForFunction(()=>__old!==Spike.world,null,{polling:50});await refused(p,/from the editor/);
    await p.evaluate(raw=>{window.__old=Spike.world;const files=new DataTransfer();files.items.add(new File([raw],'map.json'));dispatchEvent(new DragEvent('drop',{dataTransfer:files}));},missing.json);
    await p.waitForFunction(()=>__old!==Spike.world,null,{polling:50});await refused(p,/from the editor/);
  }finally{await p.close();}
  console.log('PASS sample, file, drop, old or mismatched hand-over, later map, Walk and Side by side each refuse without downloading');
}
function edgeStrength(img, start, end) {
  const {width:w,height:h,data:d}=img;
  let sum=0, edges=0;
  for(let y=Math.ceil(h*start);y<Math.floor(h*end)-1;y++)for(let x=0;x<w-1;x++){
    const i=(y*w+x)*4;
    for(let c=0;c<3;c++)sum+=Math.abs(d[i+c]-d[i+4+c])+Math.abs(d[i+c]-d[i+4*w+c]);
    edges+=6;
  }
  return sum/edges;
}
function mapSaturation(img,raw) {
  let total=0,count=0;
  for(let i=0;i<img.data.length;i+=4){
    // Use the raw canvas background for both pictures so they measure exactly the same map pixels.
    if(Math.abs(raw.data[i]-13)+Math.abs(raw.data[i+1]-17)+Math.abs(raw.data[i+2]-20)<=12)continue;
    const r=img.data[i],g=img.data[i+1],b=img.data[i+2],hi=Math.max(r,g,b);
    if(hi)total+=(hi-Math.min(r,g,b))/hi;
    count++;
  }
  assert.ok(count>0 && count<img.width*img.height,'Map mask includes scenery and excludes background');
  return total/count;
}
async function miniatureAndPictures(browser) {
  const template=await open(browser,'spoiler');
  try {
    const [source,result]=await template.evaluate(()=>{
      const cv=document.createElement('canvas');cv.width=1280;cv.height=760;
      const ctx=cv.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,cv.width,cv.height);
      ctx.fillStyle='black';
      for(let y=0;y<cv.height;y+=8)for(let x=(y/8%2)*8;x<cv.width;x+=16)ctx.fillRect(x,y,8,8);
      const before=cv.toDataURL();ctx.putImageData(Spike.photo.miniature(ctx.getImageData(0,0,cv.width,cv.height)),0,0);
      return [before,cv.toDataURL()];
    });
    const raw=PNG.sync.read(bytes(source)),graded=PNG.sync.read(bytes(result));
    for(const [lo,hi,sharp] of [[0,0.1,false],[0.35,0.65,true],[0.9,1,false]]){
      const ratio=edgeStrength(graded,lo,hi)/edgeStrength(raw,lo,hi);
      console.log('Checkerboard edge strength',lo,hi,ratio);
      assert.ok(sharp?ratio>=0.95:ratio<=0.6,'Checkerboard sharpness at '+lo);
    }
  }finally{await template.close();}
  for(const name of bench)for(const scale of [1,2]){
    const p=await open(browser,name,{scale});
    try{
      const snap=await photo(p);
      const {buildMs,lookMs}=await p.evaluate(()=>Spike.photo.stats);
      console.log('PHOTO TIME',name,'DPR',scale,'build',buildMs,'look',lookMs,Math.max(buildMs,lookMs)>2000?'OVER 2 s':'');
      if(scale===1 && bench.indexOf(name)<4){
        const base=await open(browser,name,{main:true});
        try{pic(name+'-before',await frame(base));}finally{await base.close();}
        pic(name+'-photo',snap.png);
      }
      if(name==='st-orrins-rest'){
        pic('miniature-'+scale+'x',snap.png);
        const raw=PNG.sync.read(snap.raw),graded=PNG.sync.read(snap.png);
        const before=mapSaturation(raw,raw),after=mapSaturation(graded,raw);
        console.log('Real photo colour and detail',scale,'map-only saturation',before,after,'band edges',edgeStrength(raw,0.35,0.65),edgeStrength(graded,0.35,0.65));
        assert.ok(after>before,'Mean saturation rises on map pixels');
        if(scale===2){
          const crop=new PNG({width:520,height:600});
          PNG.bitblt(graded,crop,Math.floor((graded.width-crop.width)/2),Math.floor(graded.height*0.35)-200,crop.width,crop.height,0,0);
          pic('band-detail',PNG.sync.write(crop));
        }
      }
      if(scale===1 && ['greywatch-keep','thornwood-hollow'].includes(name)){
        for(let i=0;i<4;i++){
          await p.evaluate(i=>{if(!Spike.fly.on)Spike.fly.start();Spike.fly.at(1.5+(Spike.fly.tour.duration-3)*i/3);},i);
          pic(name+'-flight-'+(i+1),await frame(p));
        }
      }
    }finally{await p.close();}
  }
}
async function loadFile(page,file) {
  await page.evaluate(()=>{window.__priorMap=Spike.world.map.id;window.__priorWorld=Spike.world;});
  await page.setInputFiles('#file',file);
  await page.waitForFunction(()=>Spike.world!==window.__priorWorld,null,{polling:50});
  await page.evaluate(()=>{delete window.__priorWorld;__step(1);});
}
async function overlaps(browser) {
  const p=await open(browser,'spoiler'),control=await open(browser,'spoiler');
  try {
    const normal=await photo(control);
    let files=0;
    p.on('download',()=>files++);
    const first=await photo(p,async page=>{
      await page.evaluate(()=>Spike.photo.take());
      assert.match(await page.locator('#dioramaStatus').textContent(),/Already saving/);
    });
    equal('Double press keeps the first request',normal.raw,first.raw);
    assert.equal(files,1,'One download after two presses');
    // Hold the encoder callback to exercise a second press after the capture frame as well.
    await p.evaluate(()=>{
      const encode=HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob=function(callback,type){
        HTMLCanvasElement.prototype.toBlob=encode;
        encode.call(this,blob=>{window.finishEncoding=()=>callback(blob);},type);
      };
      Spike.photo.take();__step(1);
    });
    await p.waitForFunction(()=>typeof window.finishEncoding==='function',null,{polling:50});
    await p.evaluate(()=>Spike.photo.take());
    assert.match(await p.locator('#dioramaStatus').textContent(),/Already saving/);
    const download=p.waitForEvent('download');
    await p.evaluate(()=>finishEncoding());await download;
    assert.equal(files,2,'A press while encoding starts no extra file');
    await p.evaluate(()=>{Spike.lift.play({ox:10,oy:10,zoom:40});Spike.lift.at(0.3);});
    assert.ok(await p.evaluate(()=>Spike.lift.on));
    equal('Photo during lift uses final overview',normal.raw,(await photo(p)).raw);
    await p.evaluate(()=>{Spike.fly.start();Spike.fly.at(3);__step(1);});
    const stopped=await pose(p);
    await putPose(control,stopped);
    equal('Photo during flight uses the current orbit',(await photo(control)).raw,(await photo(p)).raw);
    assert.equal(await p.evaluate(()=>Spike.fly.on),false);
    for(const key of ['o','p','l','level','reduce']){
      const fresh=await open(browser,'spoiler');
      const change=async page=>{
        if(key==='level')await page.evaluate(()=>document.querySelector('#levels').children[1].click());
        else if(key==='reduce')await page.evaluate(()=>Spike.fx.setReduced(true));
        else await page.keyboard.press(key);
      };
      try{
        const prefs=await p.evaluate(()=>({shadows:Spike.fx.shadows,particles:Spike.fx.particles,light:Spike.fx.light,level:Spike.state.level}));
        await fresh.evaluate(s=>{Spike.fx.setShadows(s.shadows);Spike.fx.setParticles(s.particles);Spike.fx.setLight(s.light);document.querySelector('#levels').children[s.level].click();},prefs);
        await putPose(fresh,stopped);await change(fresh);
        const actual=await photo(p,change), expected=await photo(fresh);
        equal(key+' before capture uses the latest state',actual.raw,expected.raw);
        equal(key+' persists on the next photo',(await photo(p)).raw,expected.raw);
      }finally{await fresh.close();}
    }
    const n=files;
    await p.evaluate(()=>{Spike.photo.take();document.querySelector('#bExplode').click();__step(1);});
    assert.match(await p.evaluate(()=>Spike.photo.reason),/Stacked/);
    assert.equal(files,n);
  }finally{await p.close();await control.close();}
}
async function stops(browser) {
  const p=await open(browser,'spoiler'),basePage=await open(browser,'spoiler',{main:true});
  try {
    const press=k=>page=>page.keyboard.press(k);
    const cases=[
      ['keydown',press('Shift')],['pointerdown',page=>page.mouse.click(850,420)],
      ['wheel',async page=>{await page.mouse.move(850,420);await page.mouse.wheel(0,16);}],
      ['viewer Fly mouse',async page=>{const r=await page.locator('#bFly').boundingBox();await page.mouse.click(r.x+r.width/2,r.y+r.height/2);}],
      ...['Enter','Space'].map(key=>['viewer Fly '+key,async page=>{await page.locator('#bFly').focus();await page.keyboard.press(key);}]),
      ['document hidden',page=>page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;})],
      ['motion storage',page=>page.evaluate(()=>{localStorage.setItem('gridwalk.reduceMotion','"on"');dispatchEvent(new StorageEvent('storage',{key:'gridwalk.reduceMotion'}));__step(1);})],
      ['motion media',async page=>{await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>Spike.fx.reduced,null,{polling:50});await page.evaluate(()=>__step(1));}],
      ['motion hook',page=>page.evaluate(()=>{Spike.fx.setReduced(true);__step(1);})],
      ...['l','o','p'].map(k=>[k,press(k)]),
      ['file drop',page=>page.evaluate(()=>dispatchEvent(new DragEvent('drop')))]
    ];
    for(const [name,act] of cases){
      await p.evaluate(()=>{Spike.fly.start();if(!Spike.fly.on)throw Error('Fly did not start');Spike.fly.at(2);__step(1);});
      await act(p);
      await p.waitForFunction(()=>!Spike.fly.on,null,{polling:50,timeout:3000}).catch(e=>{throw Error(name+' did not stop Fly: '+e.message);});
      const s=await p.evaluate(()=>({o:Spike.fx.shadows,p:Spike.fx.particles,l:Spike.fx.light,r:Spike.fx.reduced}));
      await basePage.evaluate(s=>{Spike.fx.setShadows(s.o);Spike.fx.setParticles(s.p);Spike.fx.setLight(s.l);Spike.fx.setReduced(s.r);},s);
      await putPose(basePage,await pose(p));
      equal('DM frame after '+name,await frame(p),await frame(basePage));
      await p.emulateMedia({reducedMotion:'no-preference'});
      await p.evaluate(()=>{localStorage.removeItem('gridwalk.reduceMotion');Spike.fx.setReduced(false);});
    }
    await p.evaluate(()=>{Spike.lift.play({ox:5,oy:10,zoom:30});Spike.fly.start();});
    assert.deepEqual(await p.evaluate(()=>[Spike.lift.on,Spike.fly.on]),[false,true]);
    await loadFile(p,path.join(out,'every-object.json'));
    assert.equal(await p.evaluate(()=>Spike.fly.on),false);
    console.log('PASS Fly ends the lift and loading another map ends Fly');
  }finally{await p.close();await basePage.close();}
}
async function resources(browser) {
  const a=await open(browser,'spoiler'),b=await open(browser,'spoiler');
  try{
    const snapshot=()=>a.evaluate(()=>({geo:Spike.photo.stats.geometries,tex:Spike.photo.stats.textures,heap:performance.memory?.usedJSHeapSize,cached:Spike.photo.cached}));
    for(const p of [a,b])await p.evaluate(()=>{Spike.fx.setLight(true);__step(2);});
    const samples=[await snapshot()];
    await a.evaluate(()=>{
      window.__cover=document.querySelector('#photoCover');__cover.remove();
      Spike.photo.take();__step(3);
    });
    assert.match(await a.locator('#dioramaStatus').textContent(),/Could not take the photo/);
    await a.evaluate(()=>document.body.append(__cover));
    for(let n=1;n<=10;n++){
      await photo(a); const s=await snapshot();
      if(n===1 || n===10)samples.push(s);
      assert.equal(s.geo,samples[1].geo,'Geometry count after photo '+n);
      assert.equal(s.tex,samples[1].tex,'Texture count after photo '+n);
    }
    console.log('PASS a failed preparation before the swap allows ten subsequent downloads');
    const addedFlames=await a.evaluate(()=>{
      const flames=Spike.world.levels.at(-1).flames, before=flames.length;
      Spike.lowest('torch',1,1); // builds a torch through the existing stand-alone model probe
      return flames.splice(before).length;
    });
    assert.ok(addedFlames>0,'After a photo, new flames join the DM world');
    for(const p of [a,b])await loadFile(p,path.join(out,'every-object.json'));
    samples.push(await snapshot());
    const control=await b.evaluate(()=>__photoRenderer.info.memory);
    console.log('GPU and heap before, first, tenth, reload',JSON.stringify(samples),'no-photo control',JSON.stringify(control));
    assert.equal(samples[3].cached,false);
    assert.equal(samples[3].tex,control.textures,'Reload texture count vs no photo');
    assert.equal(samples[3].geo,control.geometries,'Reload geometry count vs no photo');
  }finally{await a.close();await b.close();}
}
async function pathsAndCalls(browser) {
  function map(name,w,h,occupied,doors=[]) {
    const data=JSON.parse(JSON.parse(hand('clean-one')).json),L=data.levels[0];
    data.name=name;L.width=w;L.height=h;L.objects=[];L.edges=doors;
    L.cells=Array.from({length:h},(_,y)=>Array.from({length:w},(_,x)=>occupied(x,y)?{terrainId:'stone',passable:true,difficult:false,note:''}:null));
    return {name:name+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))};
  }
  const partition=Array.from({length:3},(_,y)=>({x:3,y,side:'w',type:y===1?'door':'wall',state:y===1?'open':null,variant:y===1?'wood':null}));
  // Two rooms connect only at the far end of their narrow corridors. Even a two-room route can exceed 60 seconds.
  const farDoor = Array.from({length:200}, (_,y) => ({
    x:100, y, side:'w', type:y===198?'door':'wall', state:y===198?'closed':null, variant:y===198?'wood':null
  }));
  const detour = (x,y) => (y < 12 && x >= 20 && x < 180) || x === 99 || x === 100;
  const maps=[
    ['single cell',map('one-cell',1,1,()=>true),true,0],
    ['no floor',map('empty',3,3,()=>false),null,0],
    ['one room',map('hall',7,5,()=>true),true,0],
    ['corner room',map('corner',30,30,(x,y)=>x>=1 && x<7 && y>=2 && y<7),true,0],
    ['open outdoor',map('field',40,30,(x,y)=>x<20||y<15),true,0],
    ['large level',map('large',200,200,(x,y)=>x<8 && y<8),true,0],
    ['many rooms',map('many',60,4,x=>x%3<2),false,4],
    ['long route',map('long',200,200,(x,y)=>x%49<2 && y%49<2),false,null],
    ['distant shared door',map('detour',200,200,detour,farDoor),true,1],
    ['open door divides rooms',map('door',6,3,()=>true,partition),false,0],
    ['archway joins rooms',map('arch',6,3,()=>true,partition.map(e=>e.type==='door'?{...e,variant:'archway'}:e)),true,0]
  ];
  const a=await open(browser,'clean'),b=await open(browser,'clean');
  async function tour(p) {
    return p.evaluate(()=>{
      Spike.fly.start();const f=Spike.fly.tour;
      if(!f)return null;
      const L=Spike.world.levels[Spike.state.level].L;
      let turn=0,inside=true,floorSamples=0;
      for(let j=0;j<f.path.length;j+=3){
        if(L.cells[Math.floor(f.path[j+1])]?.[Math.floor(f.path[j])])floorSamples++;
        if(j)turn=Math.max(turn,Math.abs(f.path[j+2]-f.path[j-1])*f.speed*f.steps/f.length);
        if(f.lap)inside &&= f.path[j]>=0 && f.path[j]<=L.width && f.path[j+1]>=0 && f.path[j+1]<=L.height;
      }
      const overFloor=f.rooms.every(r=>!!L.cells[Math.floor(r.z)]?.[Math.floor(r.x)]);
      return {path:Array.from(f.path),pathOverFloor:floorSamples/(f.steps+1),turn,inside,overFloor,duration:f.duration,lap:f.lap,speed:f.speed,dropped:f.dropped,count:f.rooms.length};
    });
  }
  try{
    for(const [name,file,lap,dropped] of maps) {
      for(const p of [a,b])await loadFile(p,file);
      const x=await tour(a),y=await tour(b);
      if(lap===null){assert.equal(x,null);assert.match(await a.locator('#dioramaStatus').textContent(),/no floor/);continue;}
      if(name==='corner room') { assert.ok(x.pathOverFloor>=0.8,'Corner lap stays over the room'); console.log('Corner lap fraction over floor',x.pathOverFloor); }
      assert.deepEqual(x.path,y.path,name+' has the same path on both pages');
      assert.equal(x.lap,lap);assert.ok(x.inside && x.overFloor);assert.ok(x.turn<=0.600000001,name+' maximum turn '+x.turn);
      assert.ok(x.duration>=(lap?11:8) && x.duration<=60);assert.ok(x.speed<=6.000001);assert.ok(x.count<=16);
      if(dropped!==null)assert.equal(x.dropped,dropped);else assert.ok(x.dropped>9,'Long route drops tail rooms after the largest 16');
      console.log('PATH',name,'rooms',x.count,'dropped',x.dropped,'seconds',x.duration,'max turn',x.turn);
    }
    await loadFile(a,path.join(out,'every-object.json'));
    const counts=await a.evaluate(()=>{
      Spike.fly.start();const f=Spike.fly.tour;let max=0,n=0;
      const gl=__photoRenderer.getContext(),pixel=new Uint8Array(4);
      for(let t=0;t<f.duration;t+=0.1){
        Spike.fly.at(t);__step(1,20000+t*1000);
        max=Math.max(max,Spike.info().calls);n++;
        // Finish each frame before queuing another; hundreds of queued software draws can stall the next page.
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      }
      return {max,n};
    });
    console.log('Draw calls across '+counts.n+' every-object flight frames',counts.max);
    assert.ok(counts.max<=633,'Every-object flight maximum '+counts.max+' exceeds 633');
  }finally{await a.close();await b.close();}
  const p=await open(browser,'every-object');
  try{
    await photo(p);const calls=await p.evaluate(()=>Spike.photo.stats.captureCalls);
    console.log('Every-object hand-over photo frame calls',calls);assert.ok(calls<=633,'Photo draw calls '+calls);
  }finally{await p.close();}
}
async function main() {
  fs.mkdirSync(shots,{recursive:true});
  const server=http.createServer((req,res)=>{
    const url=new URL(req.url,base),file=url.pathname==='/__main.html'?mainFile:path.join(root,url.pathname);
    fs.readFile(file,(err,data)=>{if(err){res.writeHead(404);res.end();return;}
      res.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.js')?'text/javascript':'application/json');res.end(data);});
  });
  await new Promise((ok,fail)=>server.once('error',fail).listen(8127,ok));
  let browser;
  try {
    browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl','--enable-precise-memory-info']});
    await photoStyles(browser);
    await spoiler(browser);
    await refusals(browser);
    for(const name of ['spoiler',...bench.slice(0,2)])for(const reduced of [true,false])await unchanged(browser,name,reduced);
    await overlaps(browser);
    await stops(browser);
    await resources(browser);
    await pathsAndCalls(browser);
    await miniatureAndPictures(browser);
    assertNone();
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
