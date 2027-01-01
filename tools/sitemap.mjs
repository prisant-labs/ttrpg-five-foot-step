// Writes sitemap.html for the whole website: every page, in a tree. It lists the HTML files it finds, so nothing published can be missing.
// Usage: node tools/sitemap.mjs <assembled site folder>     The publish workflow runs it last, after Labs, the history and the to-do page are in place.
// Names and descriptions of Labs entries come from tools/catalog.mjs. A page that nobody named is listed with its own title.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { sections } from "./catalog.mjs";

const site = resolve(process.argv[2] ?? "");
if (!process.argv[2] || !existsSync(join(site, "index.html"))) throw new Error("give the folder of the assembled site");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const walk = (dir, at = "") => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(join(dir, e.name), at + e.name + "/") : e.name.endsWith(".html") && at + e.name !== "sitemap.html" ? [at + e.name] : []);
const left = new Set(walk(site)), total = left.size;

// A small page that only sends you on to another one.
const sendsOn = (f) => { const t = readFileSync(join(site, f), "utf8"); return t.length < 9000 && /http-equiv="refresh"|location\.replace/.test(t); };
const title = (f) => (readFileSync(join(site, f), "utf8").match(/<title>([^<]*)/)?.[1] ?? f).replace(/^\[Labs[^\]]*\]\s*/, "").replace(/&amp;/g, "&");
const known = (rest, old) => ({
  "birdseye/index.html": "Bird’s-eye", "prototypes/style-lab/index.html": "Style Lab",
  "next/index.html": old ? "Old address of the editor" : "React app", "prototypes/spike3d/index.html": old ? "Old address of Bird’s-eye" : "3D view",
})[rest];
const href = (f) => f.replace(/(^|\/)index\.html$/, "$1") || "./";
const take = (f) => { if (!left.delete(f)) throw new Error("not on the site, or listed twice: " + f); return f; };
const a = (f, name) => `<a href="${esc(href(take(f)))}">${esc(name)}</a>`;
const day = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const list = (items) => items.length ? `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>` : "";

// One Labs entry: its named pages first, then whatever else lies in its folder.
function entry(e) {
  const at = `labs/${e.id}/`, single = e.pages.length === 1, out = [];
  const head = single ? a(at + e.pages[0][0], e.name) : `<b>${esc(e.name)}</b>`;
  if (!single) for (const [p, name] of e.pages) out.push(a(at + p, /^\d+$/.test(name) ? "Round " + name : name.replace(/^Open (the )?/, "").replace(/^./, (c) => c.toUpperCase())));
  const rest = [...left].filter((f) => f.startsWith(at)).sort().map((f) => ({ f, old: sendsOn(f) })).sort((x, y) => x.old - y.old);
  for (const { f, old } of rest) out.push(a(f, known(f.slice(at.length), old) ?? title(f)));
  return `${head} <span class="when">${day(e.date)}</span><p>${esc(e.text)}</p>${out.length ? `<ul class="row">${out.map((i) => `<li>${i}</li>`).join("")}</ul>` : ""}`;
}

const page = (f, name, text, inside = "") => left.has(f) ? [`${a(f, name)}<p>${text}</p>${inside}`] : [];
const labs = () => `<div class="labs">${sections.map((s) => {
  const n = s.entries.reduce((k, e) => k + [...left].filter((f) => f.startsWith(`labs/${e.id}/`)).length, 0);
  return `<details open><summary>${esc(s.title)} <span class="when">${n} ${n === 1 ? "page" : "pages"}</span></summary><p>${esc(s.note)}</p>${list(s.entries.map(entry))}</details>`;
}).join("")}</div>`;

const tree = [
  ...page("index.html", "The editor", "Draw a battle map, then look at it from above and walk through it."),
  ...page("quick/index.html", "Quick tour", "The best things to try, for somebody who is new here.", left.has("quick/how-it-works.html") ? list([a("quick/how-it-works.html", "How it works, for engineers")]) : ""),
  ...page("birdseye/index.html", "Bird’s-eye", "The 3D view on its own, with eight sample maps."),
  ...page("todo/index.html", "To do and review", "What waits for a try, a review or a decision."),
  ...page("history/index.html", "History", "How the project was built, version by version."),
  ...(left.has("labs/index.html") ? [`${a("labs/index.html", "Labs")}<p>Earlier versions, prototypes and work in progress. Each one keeps its maps to itself.</p>${labs()}`] : []),
];
const other = [...left].sort().map((f) => a(f, known(f, sendsOn(f)) ?? title(f)));
if (left.size) throw new Error("pages without a place: " + [...left].join(", "));

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Five Foot Step: site map</title><style>
:root{--ink:#faf7f0;--panel:#fff;--line:#d3c9b5;--text:#22282b;--muted:#566065;--brass:#7a5200;--signal:#0f6a75;color-scheme:light}
*{box-sizing:border-box}body{margin:0;background:var(--ink);color:var(--text);font:16.5px/1.55 "Segoe UI",system-ui,sans-serif}main{max-width:900px;margin:0 auto;padding:36px 24px 80px}
h1,h2,summary,.top>li>a{font-family:"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif;line-height:1.25}h1{font-size:36px;margin:0}h2{font-size:22px;margin:36px 0 0}
p{margin:4px 0 0;max-width:68ch;color:var(--muted);text-wrap:pretty}header p{margin-top:8px;color:var(--text)}a{color:var(--brass);text-underline-offset:3px}a:focus-visible,summary:focus-visible{outline:2px solid var(--signal);outline-offset:3px;border-radius:3px}
ul{list-style:none;margin:0;padding:0}.top{margin-top:26px;display:grid;gap:22px}.top>li>a{font-size:23px}.when{color:var(--muted);font-size:14.5px;white-space:nowrap}
.labs{margin-top:16px;display:grid;gap:14px}details{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px 20px 18px}summary{font-size:20px;cursor:pointer}details>ul{margin-top:16px;display:grid;gap:18px}
.row{display:flex;flex-wrap:wrap;gap:4px 20px;margin-top:5px;padding-left:22px}@media(max-width:600px){main{padding:26px 14px 60px}h1{font-size:29px}details{padding:12px 14px 16px}.row{padding-left:12px}.row a{display:inline-block;padding:4px 0}}
</style></head><body><main><header><h1>Site map</h1><p>All ${total} pages of the Five Foot Step website. This list is made anew each time the site is published.</p></header>
<ul class="top">${tree.map((t) => `<li>${t}</li>`).join("\n")}</ul>
${other.length ? `<h2>Other addresses</h2><p>A page from the first days, and old addresses that still work.</p><ul class="row">${other.map((o) => `<li>${o}</li>`).join("")}</ul>` : ""}
</main></body></html>
`;
writeFileSync(join(site, "sitemap.html"), html);
console.log(`sitemap.html: ${total} pages, ${Math.round(html.length / 1024)} KB`);
