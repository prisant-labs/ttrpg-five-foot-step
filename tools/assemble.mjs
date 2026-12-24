// Builds site/ (what the website serves at /labs/) from the catalogue.
// Usage: node tools/assemble.mjs <builds folder> <designs folder> <origin folder>
// An entry whose source is not on this computer keeps the files that site/ already has, so one entry can be added without the others' sources.
// Every HTML page gets the storage guard (tools/guard.js), "noindex" and its Labs name in the title. Nothing else in a page changes.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sections } from "./catalog.mjs";

const [builds, designs, origin] = process.argv.slice(2);
const here = dirname(fileURLToPath(import.meta.url)), site = join(here, "..", "site");
const guard = readFileSync(join(here, "guard.js"), "utf8");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
if (/<\/script/i.test(guard)) throw new Error("guard.js must not hold a closing script tag");

function* pagesIn(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) yield* pagesIn(join(dir, e.name));
    else if (e.name.endsWith(".html")) yield join(dir, e.name);
  }
}
function protect(file, entry) {
  let html = readFileSync(file, "utf8");
  const extra = `<meta name="robots" content="noindex"><script>${guard.replaceAll("__LABS_SPACE__", entry.id)}</script>`;
  // Only the start of the page is searched: a prototype can hold a whole second page inside a script.
  const top = html.slice(0, 3000);
  const spot = top.match(/<meta[^>]*charset[^>]*>/i) ?? top.match(/<head[^>]*>/i) ?? top.match(/<!doctype[^>]*>/i);
  if (!spot) throw new Error("no place for the guard in " + file);
  const at = spot.index + spot[0].length;
  const firstScript = top.search(/<script/i);
  if (firstScript !== -1 && firstScript < at) throw new Error("a script runs before the guard in " + file);
  html = html.slice(0, at) + extra + html.slice(at);
  const title = html.indexOf("<title>", at + extra.length);
  if (title !== -1 && title < at + extra.length + 5000) html = html.slice(0, title + 7) + `[Labs ${esc(entry.name)}] ` + html.slice(title + 7);
  writeFileSync(file, html);
}
function copyEntry(entry) {
  const [kind, name] = entry.from.split(":"), to = join(site, entry.id);
  const from = kind === "build" ? join(builds ?? "", name, "_site") : kind === "design" ? join(designs ?? "", name) : origin ?? "";
  if (!from || !existsSync(from)) {
    if (!existsSync(to)) throw new Error(`${entry.id}: no source at ${from}, and nothing in site/ to keep`);
    return console.log("kept    " + entry.id);
  }
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  if (kind === "design") for (const f of [...entry.pages.map((p) => p[0]), ...(entry.also ?? [])]) cpSync(join(from, f), join(to, f), { recursive: true });
  else cpSync(from, to, { recursive: true });
  for (const page of pagesIn(to)) protect(page, entry);
  console.log("copied  " + entry.id);
}
const day = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const card = (e) => {
  const [first, ...rest] = e.pages, href = (p) => esc(`${e.id}/${p.replace(/index\.html$/, "")}`);
  const rounds = rest.length && rest.every(([, label]) => /^\d+$/.test(label));
  return `<li class="card">
<a class="main" href="${href(first[0])}"><img src="shots/${e.id}.jpg" alt="" width="640" height="400" loading="lazy"><h3>${esc(e.name)}</h3></a>
<time datetime="${e.date}">${day(e.date)}</time>
<p>${esc(e.text)}</p>
<div class="links"><a href="${href(first[0])}">${esc(first[1])}</a>${rounds ? `<span>Earlier:</span>` : ""}${rest.map(([p, label]) => `<a href="${href(p)}"${rounds ? ` aria-label="Round ${label}"` : ""}>${esc(label)}</a>`).join("")}</div>
</li>`;
};

mkdirSync(site, { recursive: true });
const ids = sections.flatMap((s) => s.entries.map((e) => e.id));
if (new Set(ids).size !== ids.length) throw new Error("two entries share an id");
for (const s of sections) for (const e of s.entries) copyEntry(e);
const body = sections.map((s) => `<section><h2>${esc(s.title)}</h2><p class="note">${esc(s.note)}</p><ul>${s.entries.map(card).join("\n")}</ul></section>`).join("\n");
writeFileSync(join(site, "index.html"), readFileSync(join(here, "index.template.html"), "utf8").replace("<!-- SECTIONS -->", () => body));
for (const s of sections) for (const e of s.entries) for (const [p] of e.pages) if (!existsSync(join(site, e.id, p))) throw new Error(`missing page ${e.id}/${p}`);
let total = 0, files = 0;
(function sum(d) { for (const e of readdirSync(d, { withFileTypes: true })) e.isDirectory() ? sum(join(d, e.name)) : (files++, total += statSync(join(d, e.name)).size); })(site);
console.log(`${ids.length} entries, ${files} files, ${(total / 1e6).toFixed(1)} MB`);
