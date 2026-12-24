// Opens every Labs page the way the website serves it, and proves that none of them touches what the live editor keeps in the browser.
// Usage: node tools/check.mjs <root site folder> <folder whose node_modules holds playwright> [--shots] [--no-guard] [--browser=firefox|webkit] [--live=<address of the site>]
//   --shots     also writes the picture of each entry to site/shots/
//   --no-guard  serves the pages without the storage guard. The storage check must then FAIL, which shows that it can.
import http from "node:http";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { sections } from "./catalog.mjs";

const [rootSite, modules, ...flags] = process.argv.slice(2);
const flag = (n) => flags.find((f) => f.startsWith(`--${n}=`))?.slice(n.length + 3);
const engine = createRequire(join(resolve(modules), "x.js"))("playwright")[flag("browser") ?? "chromium"];
const site = join(dirname(fileURLToPath(import.meta.url)), "..", "site"), BASE = "/ttrpg-five-foot-step/";
const bare = flags.includes("--no-guard"), shots = flags.includes("--shots");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".wasm": "application/wasm" };
const server = http.createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (path === "/favicon.ico") return res.writeHead(204).end();
  const labs = path.startsWith(BASE + "labs/"), top = resolve(labs ? site : rootSite);
  let file = resolve(top, "." + sep + path.slice((labs ? BASE + "labs/" : BASE).length));
  if (!path.startsWith(BASE) || !file.startsWith(top)) return res.writeHead(404).end();
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file)) return res.writeHead(404).end();
  let body = readFileSync(file);
  if (bare && labs && file.endsWith(".html")) body = body.toString("utf8").replace(/(<meta name="robots" content="noindex">)<script>[\s\S]*?<\/script>/, "$1");
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" }).end(body);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = flag("live") ? new URL(flag("live")).origin : `http://127.0.0.1:${server.address().port}`, live = origin + BASE;
let failed = 0;
const say = (ok, name, detail) => { if (!ok) failed++; console.log((ok ? "PASS" : "FAIL") + ": " + name + (ok || detail === undefined ? "" : "  " + JSON.stringify(detail).slice(0, 700))); };

// Everything in the browser that does not belong to Labs, as text.
const snapshot = (page) => page.evaluate(async () => {
  const out = { local: {}, dbs: {} };
  for (const k of Object.keys(localStorage).sort()) if (!k.startsWith("ffs-labs/")) out.local[k] = localStorage.getItem(k);
  for (const { name, version } of (await indexedDB.databases()).sort((a, b) => a.name < b.name ? -1 : 1)) {
    if (name.startsWith("ffs-labs/")) continue;
    const db = await new Promise((ok, no) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    out.dbs[name] = { version };
    for (const s of db.objectStoreNames) out.dbs[name][s] = await new Promise((ok) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(JSON.stringify(r.result)); });
    db.close();
  }
  return out;
});
const labKeys = (page, id) => page.evaluate((p) => Object.keys(localStorage).filter((k) => k.startsWith(p)), `ffs-labs/${id}/`);
// Makes a map and draws on it, because the editor does not autosave a generated map until it is edited.
async function create(page) {
  const b = page.getByRole("button", { name: /^Create map$/ }).first();
  if (!await b.isVisible().catch(() => false)) return false;
  await b.click({ timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(700);
  return true;
}
async function draw(page) {
  if (!await page.evaluate(() => !!window.Gridwalk?.IO?.flushAutosave)) return;
  await page.mouse.move(700, 420); await page.mouse.down(); await page.mouse.move(790, 470, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(500);
  await page.evaluate(() => Gridwalk.IO.flushAutosave(true)).catch(() => {});
  await page.waitForTimeout(500);
}

const browser = await engine.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 0.5 });
  const seed = await context.newPage();
  await seed.goto(live); await seed.waitForTimeout(1500); await create(seed); await draw(seed);
  await seed.evaluate(() => { localStorage.setItem("gridwalk.labs-canary", "do not touch"); });
  await seed.waitForTimeout(1500);
  await seed.close();
  // A plain page of the same origin reads the storage, so the reader itself writes nothing.
  const reader = await context.newPage();
  await reader.goto(origin + BASE + "labs/");
  const before = await snapshot(reader);
  say(Object.keys(before.local).some((k) => k.startsWith("gridwalk.autosave")), "the live editor kept a map to protect", Object.keys(before.local));

  if (shots) mkdirSync(join(site, "shots"), { recursive: true });
  const jobs = sections.flatMap((s) => s.entries.flatMap((e) => e.pages.map(([path], i) => ({ e, path, first: i === 0 }))));
  const outside = new Map(), problems = [], editors = [];
  const work = async () => {
    for (let job; (job = jobs.shift());) {
      const { e, path, first } = job, url = `${live}labs/${e.id}/${path}`, page = await context.newPage(), bad = [];
      page.on("pageerror", (x) => bad.push("error: " + x.message));
      page.on("response", (r) => { if (r.status() >= 400) bad.push(r.status() + " " + r.url()); });
      page.on("request", (r) => {
        const u = r.url(); if (/^(data|blob|about):/.test(u)) return;
        if (!u.startsWith(origin)) outside.set(e.id, [...new Set([...(outside.get(e.id) ?? []), new URL(u).host])]);
        else if (!u.startsWith(`${live}labs/${e.id}/`)) bad.push("left its folder: " + u);
      });
      const res = await page.goto(url, { waitUntil: "load" }).catch((x) => { bad.push(x.message); });
      if (res && res.status() !== 200) bad.push("status " + res.status());
      await page.waitForTimeout(2500);
      const made = await create(page);
      const text = await page.evaluate(() => document.body.innerText.trim().length + document.querySelectorAll("canvas,img,iframe").length);
      if (!text) bad.push("the page is empty");
      if (shots && first) await page.screenshot({ path: join(site, "shots", e.id + ".jpg"), type: "jpeg", quality: 78 });
      if (made) { await draw(page); if (!bare && (await labKeys(reader, e.id)).some((k) => k.endsWith('gridwalk.autosave.v1'))) editors.push(e.id); }
      if (bad.length) problems.push({ page: `${e.id}/${path}`, bad: [...new Set(bad)] });
      await page.close();
    }
  };
  await Promise.all([work(), work(), work(), work(), work()]);
  say(problems.length === 0, "every page opens without an error, a missing file or a request outside its own folder");
  for (const p of problems) console.log("   ", JSON.stringify(p));
  console.log("  editors that autosaved a map into their own Labs space:", editors.join(", "));
  console.log("  requests to other sites:", JSON.stringify(Object.fromEntries(outside)));

  const after = await snapshot(reader);
  const changed = [...new Set([...Object.keys(before.local), ...Object.keys(after.local)])].filter((k) => before.local[k] !== after.local[k]);
  const dbs = [...new Set([...Object.keys(before.dbs), ...Object.keys(after.dbs)])].filter((k) => JSON.stringify(before.dbs[k]) !== JSON.stringify(after.dbs[k]));
  say(changed.length === 0 && dbs.length === 0, "what the live editor keeps is unchanged, byte for byte", { changed, dbs });

  if (!bare) {
    for (const id of ["v0.1.0", "v0.7.1", "unreleased"]) {
      const page = await context.newPage();
      await page.goto(`${live}labs/${id}/`); await page.waitForTimeout(1500); await create(page); await draw(page);
      const name = await page.evaluate((id) => { const s = localStorage.getItem("gridwalk.autosave.v1"); return s && s.length + ":" + s.slice(0, 40); });
      const kept = (await labKeys(reader, id)).length;
      await page.reload(); await page.waitForTimeout(1500);
      const again = await page.evaluate((id) => { const s = localStorage.getItem("gridwalk.autosave.v1"); return s && s.length + ":" + s.slice(0, 40); });
      say(kept > 0 && !!name && name === again, `${id} keeps its own map over a reload`, { kept, name, again });
      await page.close();
    }
  }
} finally { await browser.close(); server.close(); }
console.log(failed ? `${failed} FAILED` : "all passed");
process.exit(failed ? 1 : 0);
