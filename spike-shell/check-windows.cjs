// Spike only. Drives the built Windows app through its own WebView2 over CDP (never a browser we start).
// Usage: node spike-shell/check-windows.cjs <exe> <phase> [scratch]
// Phases: s1 (load, self-check, errors), s2 (pointer lock), s3 (preference survives a restart), s5 (Bird's-eye offline), s7 (start-up times)
const { spawn, execSync } = require("child_process");
const fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const exe = process.argv[2], phase = process.argv[3], scratch = process.argv[4] || "E:/tmp/spike-modernization-shell";
const PORT = 9333, log = path.join(scratch, "app.log");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function getJson(url) { return new Promise((res, rej) => http.get(url, (r) => { let d = ""; r.on("data", (c) => (d += c)); r.on("end", () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on("error", rej)); }
async function waitCdp() { for (let i = 0; i < 100; i++) { try { return await getJson(`http://127.0.0.1:${PORT}/json/version`); } catch (e) { await sleep(200); } } throw new Error("no CDP"); }
function start(extraEnv) {
  const env = { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}`, SPIKE_LOG: log, ...extraEnv };
  const t0 = Date.now(), child = spawn(exe, [], { env, stdio: "ignore" });
  return { child, t0 };
}
async function stop(child, graceful) {
  if (graceful) { try { execSync(`taskkill /PID ${child.pid}`, { stdio: 'ignore' }); } catch (e) { /* gone */ } for (let i = 0; i < 40 && child.exitCode === null; i++) await sleep(250); }
  try { execSync(`taskkill /PID ${child.pid} /T /F`, { stdio: 'ignore' }); } catch (e) { /* gone */ }
}
async function attach() {
  await waitCdp();
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
  const ctx = browser.contexts()[0];
  let page;
  for (let i = 0; i < 100 && !page; i++) { page = ctx.pages().find((p) => p.url().startsWith("http://tauri.localhost") && !p.url().includes("prototypes")); if (!page) await sleep(200); }
  await page.waitForFunction(() => window.Gridwalk && window.Gridwalk.Editor && document.readyState === "complete");
  return { browser, ctx, page };
}
const out = (k, v) => console.log(k + ": " + (typeof v === "string" ? v : JSON.stringify(v)));
(async () => {
  fs.rmSync(log, { force: true });
  const { child } = start(phase === "s6" ? { SPIKE_REGISTER_SCHEME: "1" } : {});
  try {
    const { browser, ctx, page } = await attach();
    if (phase === "s1") {
      await sleep(1500);
      const r = await page.evaluate(() => { const sc = Gridwalk.IO.selfCheck(); return { count: sc.length, allOk: sc.every((e) => e.ok), failed: sc.filter((e) => !e.ok), errors: window.__spike.errors, origin: location.origin }; });
      out("selfCheck.count", r.count); out("selfCheck.allOk", r.allOk); out("failed", r.failed); out("consoleErrors", r.errors); out("origin", r.origin);
    }
    if (phase === "s2") {
      await page.keyboard.press("Escape"); await sleep(400); out("modalAfterEscape", await page.evaluate(() => !!document.querySelector("#modalRoot .modal"))); await page.evaluate(() => { localStorage.removeItem("gridwalk.fpMouse"); Gridwalk.Raycaster.setMouseMode("drag"); }); await page.evaluate(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample(Gridwalk.Generators.SAMPLES[0].id))); await sleep(500); await page.click("#btnViewFp"); await sleep(1200);
      out("mode after clicking Walk", await page.evaluate(() => Gridwalk.Editor.state.mode));
      await page.screenshot({ path: path.join(scratch, "walk.png") }); out("viewport", await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])); out("lockBeforeChoosingLock", await page.evaluate(() => !!document.pointerLockElement)); await page.click('#mbMouse [data-mouse="lock"]'); await sleep(300); out("mouseBarPressed", await page.evaluate(() => document.querySelector('#mbMouse [data-mouse="lock"]').getAttribute("aria-pressed")));
      await page.evaluate(() => { window.__lockErr = []; const o = Element.prototype.requestPointerLock; Element.prototype.requestPointerLock = function () { window.__lockErr.push("requested"); const p = o.apply(this, arguments); if (p && p.then) p.then(() => window.__lockErr.push("resolved"), (e) => window.__lockErr.push("rejected: " + e)); return p; }; document.addEventListener("pointerlockerror", () => window.__lockErr.push("pointerlockerror")); }); out("documentHasFocus", await page.evaluate(() => document.hasFocus()));
      const box = await page.evaluate(() => { const r = document.querySelector("#fp").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height }; }); out("fpCanvas", box);
      out("elementAtClick", await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + "#" + e.id + "." + e.className : null; }, [box.x - box.w / 4, box.y - box.h / 4])); out("dbgLocked", await page.evaluate(() => [Gridwalk.Raycaster.debug().locked, Gridwalk.Raycaster.debug().mouse]));
      await page.mouse.click(box.x - box.w / 4, box.y - box.h / 4); await sleep(800);
      out("pointerLockElement", await page.evaluate(() => { const e = document.pointerLockElement; return e ? e.tagName + "#" + e.id : null; }));
      out("lockErrors", await page.evaluate(() => window.__lockErr)); out("mouseMode", await page.evaluate(() => Gridwalk.Raycaster.debug().mouse));
      await page.keyboard.press("Escape"); await sleep(600);
      out("afterEscape", await page.evaluate(() => ({ lock: !!document.pointerLockElement, mode: Gridwalk.Editor.state.mode })));
    }
    if (phase === "s3") {
      const o1 = await page.evaluate(() => { localStorage.setItem("gridwalk.fpDetail", '"normal"'); localStorage.setItem("spike.persist", "run1"); return { origin: location.origin, fpDetail: localStorage.getItem("gridwalk.fpDetail") }; });
      out("run1", o1);
      await sleep(3000); out("exitAfterWmClose", "closing the window the way a user does"); await browser.close(); await stop(child, true); out("exitCode", child.exitCode); await sleep(1500);
      const second = start({}); try {
        const a = await attach();
        const o2 = await a.page.evaluate(() => ({ origin: location.origin, fpDetail: localStorage.getItem("gridwalk.fpDetail"), persist: localStorage.getItem("spike.persist"), pref: Gridwalk.UI && null }));
        out("run2", o2);
        await a.page.evaluate(() => { localStorage.removeItem("gridwalk.fpDetail"); localStorage.removeItem("spike.persist"); });
        await a.browser.close();
      } finally { await stop(second.child, true); }
      return;
    }
    if (phase === "s4") {
      const crypto = require("crypto"), outDir = path.join(scratch, "s4-out"); fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true });
      const target = path.join(outDir, "saved.battlemap.json").replace(/\//g, "\\");
      const uia = (p) => execSync('powershell.exe -NoProfile -ExecutionPolicy Bypass -File spike-shell/uia-dialog.ps1 -ProcessId ' + child.pid + ' -Path "' + p + '"', { encoding: "utf8", timeout: 60000 }).trim().split(/\r?\n/);
      await page.keyboard.press("Escape"); await sleep(300);
      const expected = await page.evaluate(() => { Gridwalk.Editor.setMap(Gridwalk.Generators.sample(Gridwalk.Generators.SAMPLES[0].id)); return Gridwalk.IO.toJSON(Gridwalk.Editor.state.map); });
      out("expectedBytes", Buffer.byteLength(expected));
      // SAVE: a real click on the Save button opens the native Save window; UI Automation fills the path and presses Save.
      await page.click("#btnSave", { noWaitAfter: true }); 
      out("saveDialog", uia(target)); await sleep(1500);
      const disk = fs.readFileSync(target);
      out("savedFileBytes", disk.length); out("savedMatchesEditorJson", disk.equals(Buffer.from(expected, "utf8")));
      out("saveToast", await page.evaluate(() => [...document.querySelectorAll(".toast")].map((t) => t.innerText).join(" | ")));
      out("saveInfo", await page.evaluate(() => window.__spike.saveInfo));
      // OPEN: replace the map with another one, press Ctrl+O (the editor's own shortcut) and open the saved file through the native Open window.
      await page.evaluate(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample(Gridwalk.Generators.SAMPLES[1].id)));
      const other = await page.evaluate(() => Gridwalk.IO.toJSON(Gridwalk.Editor.state.map)); out("mapReplacedDiffers", other !== expected);
      await page.keyboard.press("Control+O", { noWaitAfter: true });
      out("openDialog", uia(target)); await sleep(2000);
      const info = await page.evaluate(() => { const o = window.__spike.openInfo; return o && { path: o.path, bytes: o.bytes, sha256: o.sha256, textEqualsEditorJson: o.text === Gridwalk.IO.toJSON(Gridwalk.Editor.state.map), errors: window.__spike.errors }; });
      out("openInfo", info);
      out("diskSha256", crypto.createHash("sha256").update(disk).digest("hex"));
      out("openedBytesMatchDisk", !!info && info.sha256 === crypto.createHash("sha256").update(disk).digest("hex") && info.bytes === disk.length);
    }
    if (phase === "s6") {
      const KEY = "HKCU\\Software\\Classes\\spikeshell";
      const reg = (args) => { try { return execSync("reg " + args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim(); } catch (e) { return "(exit " + e.status + ") " + String(e.stderr || e.stdout).trim(); } };
      out("registryAfterAppStarted", reg("query " + KEY + " /s"));
      const logText = () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "");
      // Route A: Windows' own launcher, the way a link in a browser or a chat window reaches the app.
      execSync('cmd /c start "" "spikeshell://ping?via=windows-launcher"', { stdio: "ignore" }); await sleep(5000);
      out("logAfterRouteA", logText().split(/\r?\n/).filter((l) => /DEEPLINK|SINGLE|registered|NEW_WINDOW/.test(l)));
      out("pageSawA", await page.evaluate(() => window.__spike.deeplinks));
      // Route B: the command line Windows would run for the link (exe plus the address), which is the single-instance path.
      const before = logText().length;
      const second = spawn(exe, ["spikeshell://ping?via=second-instance"], { stdio: "ignore", env: process.env });
      await sleep(5000);
      out("secondInstanceExited", second.exitCode !== null ? "exit " + second.exitCode : "still running");
      out("logAfterRouteB", logText().slice(before).split(/\r?\n/).filter((l) => /DEEPLINK|SINGLE/.test(l)));
      out("pageSawAll", await page.evaluate(() => window.__spike.deeplinks));
      out("spikeShellProcessCount", execSync('tasklist /FI "IMAGENAME eq spike-shell.exe" /NH', { encoding: "utf8" }).split(/\r?\n/).filter((l) => /spike-shell/.test(l)).length);
      try { second.kill(); } catch (e) { /* gone */ }
      await browser.close(); await stop(child, true);
      out("registryDeleteCommand", reg("delete " + KEY + " /f"));
      out("registryAfterCleanup", reg("query " + KEY + " /s"));
      return;
    }
    if (phase === "s5") {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
      out("pageOfflineFetch", await page.evaluate(async () => { try { await fetch("https://example.com/", { mode: "no-cors" }); return "reached"; } catch (e) { return "blocked: " + e.message; } }));
      await page.keyboard.press("Escape"); await sleep(300); await page.evaluate(() => Gridwalk.Editor.setMap(Gridwalk.Generators.sample(Gridwalk.Generators.SAMPLES[0].id))); await sleep(400);
      await page.click("#btnView3d"); await sleep(3500); // inline Bird's-eye: an iframe in the editor, from the app's own files
      out("inlineViewerFrame", await page.evaluate(() => { const f = document.querySelector(".view3d-frame"); return f && { src: f.src }; }));
      const n0 = ctx.pages().length;
      out("pagesBeforeNewTab", n0);
      // The editor's own "New tab" in the Bird's-eye bar calls window.open(viewer, "fivefootstep3d").
      await page.click("text=New tab"); out("newTabButton", "clicked"); await sleep(5000);
      out("cdpTargets", (await getJson("http://127.0.0.1:" + PORT + "/json")).map((t) => t.type + " " + t.url));
      
      // Playwright does not list the second window from the first connection, so connect again and take it from there.
      const b2 = await chromium.connectOverCDP("http://127.0.0.1:" + PORT);
      const pages = b2.contexts().flatMap((c) => c.pages()); out("pages", pages.map((p) => p.url()));
      const v = pages.find((p) => p.url().includes("prototypes/spike3d"));
      if (v) {
        const c2 = await v.context().newCDPSession(v); await c2.send("Network.enable"); await c2.send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
        out("viewerOfflineFetch", await v.evaluate(async () => { try { await fetch("https://example.com/", { mode: "no-cors" }); return "reached"; } catch (e) { return "blocked: " + e.message; } }));
        await v.reload(); await sleep(3000);
        await v.waitForFunction(() => window.THREE, null, { timeout: 15000 }).catch(() => {});
        out("viewer", await v.evaluate(() => ({ origin: location.origin, three: typeof window.THREE, scripts: [...document.scripts].map((s) => s.src), title: document.title, canvases: document.querySelectorAll("canvas").length, errors: window.__spike && window.__spike.errors })));
        const res = await v.evaluate(() => performance.getEntriesByType("resource").map((e) => e.name));
        out("viewerResources", res);
        out("viewerMapInfo", await v.evaluate(() => { const h = JSON.parse(localStorage.getItem("gridwalk.handoff3d") || "null"); return { handoffPresent: !!h, handoffLevels: h && JSON.parse(h.json).levels.length, mapName: h && JSON.parse(h.json).name }; }));
        await v.screenshot({ path: path.join(scratch, "birdseye.png") });
      }
    }
    await browser.close();
  } finally { await stop(child, false); }
})().catch((e) => { console.error("FAILED", e); process.exit(1); });
