// Makes history/index.html from tools/history/data.mjs. Run it with: node tools/history/build.mjs [other folder to copy the page to]
// It stops when a release has no entry in tools/catalog.mjs, or when a picture or a Labs page that the text names is missing.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sections } from "../catalog.mjs";
import * as d from "./data.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", ".."), out = join(root, "history");
const REPO = "https://github.com/prisant-labs/ttrpg-five-foot-step/";
const labs = new Map(sections.flatMap((s) => s.entries).map((e) => [e.id, e]));
const need = (ok, what) => { if (!ok) throw new Error(what); };
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Joins the last two words, so that no line ends with one word alone.
const glue = (s) => s.replace(/ (\S+)\s*$/, "\u00a0$1");

function address(to, label = "") {
  if (to === "pr") return `${REPO}pull/${label.replace("#", "")}`;
  if (to.startsWith("pr/")) return `${REPO}pull/${to.slice(3)}`;
  if (to.startsWith("file/")) return `${REPO}blob/main/${to.slice(5)}`;
  if (to.startsWith("labs/")) {
    const [id, ...rest] = to.slice(5).split("/"), entry = labs.get(id);
    need(entry, `${to}: no such entry in tools/catalog.mjs`);
    const page = rest.length ? `${id}/${rest.join("/")}/` : `${id}/${entry.pages[0][0].replace(/index\.html$/, "")}`;
    need(existsSync(join(root, "site", page)), `site/${page} is missing`);
    return `../labs/${page}`;
  }
  return to;
}
const inline = (s) => esc(glue(s)).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, t, to) => `<a href="${address(to, t)}">${t}</a>`);
const see = (list) => list?.length ? `<p class="see">${list.map(([t, to]) => `<a href="${address(to)}">${esc(t.replace(/ /g, "\u00a0"))}</a>`).join(" ")}</p>` : "";
const p = (s) => `<p>${inline(s)}</p>`;
const ul = (list) => `<ul>${list.map((x) => `<li>${inline(x)}</li>`).join("")}</ul>`;

const noon = (day) => new Date(day + "T12:00:00Z");
const long = (day) => noon(day).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
const pacific = (iso, options) => new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles", ...options });
const dayOf = (iso) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

const picture = (file, w, h, pic) => {
  need(existsSync(join(out, "pictures", file)), `history/pictures/${file} is missing`);
  return `<figure><img src="pictures/${file}" width="${w}" height="${h}" loading="lazy" alt="${esc(pic.alt)}"><figcaption>${inline(pic.caption)}</figcaption></figure>`;
};

// The board: one square for each day, in weeks that start on Sunday.
const byDay = {};
for (const r of d.releases) (byDay[dayOf(r.published)] ??= []).push(r);
function board() {
  const cells = [], first = noon(d.start), last = noon(d.updated);
  for (let i = first.getUTCDay(); i > 0; i--) cells.push(`<li class="out" aria-hidden="true"></li>`);
  for (let t = first; t <= last; t = new Date(+t + 864e5)) {
    const day = t.toISOString().slice(0, 10), n = d.merges[day] ?? 0, mark = d.marks[day];
    const level = n === 0 ? 0 : n < 10 ? 1 : n < 17 ? 2 : n < 30 ? 3 : 4;
    const label = dayLabel(day, cells.length === first.getUTCDay());
    cells.push(`<li class="f${level}"><span class="day" aria-hidden="true">${label}</span><span class="hide">${long(day)}: ${n === 1 ? "1 change" : n ? n + " changes" : "no changes"} merged.</span>`
      + (byDay[day] ?? []).map((r) => `<a class="token" href="#v${r.v}"><span class="hide">Version </span>${r.v}</a>`).join("")
      + (mark ? `<a class="mark" href="${mark.href}">${esc(mark.text)}</a>` : "") + `</li>`);
  }
  while (cells.length % 7) cells.push(`<li class="out" aria-hidden="true"></li>`);
  return `<ol class="board">${cells.join("")}</ol>`;
}
function dayLabel(day, first) {
  const t = noon(day), n = t.getUTCDate();
  return first || n === 1 ? t.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : String(n);
}

const session = (s) => `<li><details><summary><span class="name">${esc(s.name)}</span> <span class="when">${esc(s.when)}</span></summary>
<p><b>Goal:</b> ${inline(s.aim)}</p><p><b>Result:</b> ${inline(s.out)}</p>${see(s.see)}</details></li>`;

function release(r) {
  need(labs.has(r.labs), `${r.v}: no entry "${r.labs}" in tools/catalog.mjs`);
  return `<section class="release" id="v${r.v}" aria-labelledby="t${r.v}">
<div class="side"><p class="v">${r.v}</p>
<p class="date"><time datetime="${dayOf(r.published)}">${pacific(r.published, { month: "long", day: "numeric" })}</time></p>
<p class="count">${r.prs} changes merged</p>
<p class="go"><a href="${address("labs/" + r.labs)}">Open this version</a> <a href="${REPO}releases/tag/v${r.v}">Release notes</a></p></div>
<div class="story"><h3 id="t${r.v}">${esc(glue(r.title))}</h3>
<p class="need">${inline(r.need)}</p>
${r.picture ? picture(`v${r.v}.webp`, 1280, 800, r.picture) : ""}
<h4>What a game master could do next</h4>${ul(r.could)}${r.lost ? `<p><b>What changed for the worse:</b> ${inline(r.lost)}</p>` : ""}
<h4>How it works</h4>${p(r.tech)}
<details class="deep"><summary>More about the technology</summary>${ul(r.detail)}</details>
${r.sessions.length || r.note ? `<h4>The work sessions behind it</h4>` : ""}${r.sessions.length ? `<ul class="sessions">${r.sessions.map(session).join("\n")}</ul>` : ""}${r.note ? `<p class="quiet">${inline(r.note)}</p>` : ""}
</div></section>`;
}

const b = d.beginning, count = Object.values(d.merges).reduce((a, n) => a + n, 0), sessions = d.releases.reduce((a, r) => a + r.sessions.length, 0);
const inReleases = d.releases.reduce((a, r) => a + r.prs, 0);
if (inReleases !== count) console.log(`Note: the releases hold ${inReleases} pull requests, and the calendar counts ${count}. They differ when something merged after the latest release.`);
const days = Math.round((noon(d.updated) - noon(d.start)) / 864e5) + 1, latest = d.releases.at(-1);
const html = readFileSync(join(here, "template.html"), "utf8").replace(/<!-- (\w+) -->/g, (_, key) => {
  const parts = {
    LEAD: p(`Five Foot Step is a tool for drawing battle maps and walking through them. It went from one chat on ${long(d.start)} to version ${latest.v} on ${pacific(latest.published, { month: "long", day: "numeric" })}. One game master decides what to build, and AI agents write nearly all of the code.`),
    FIGURES: `<dl class="figures">${[[days, "days"], [d.releases.length, "releases"], [sessions, "work sessions"], [count, "changes merged"]].map(([n, t]) => `<div><dt>${t}</dt><dd>${n}</dd></div>`).join("")}</dl>`,
    BOARD: board(),
    BEGINNING: `<section class="release" id="beginning" aria-labelledby="tb"><div class="side"><p class="v">Start</p><p class="date">${esc(b.when.replace("to ", "to\u00a0"))}</p><p class="go">${b.links.map(([t, to]) => `<a href="${to}">${esc(t)}</a>`).join(" ")}</p></div>
<div class="story"><h3 id="tb">${esc(glue(b.title))}</h3>${p(b.text[0])}${picture(b.picture.file, b.picture.w, b.picture.h, b.picture)}${b.text.slice(1).map(p).join("")}</div></section>`,
    RELEASES: d.releases.map(release).join("\n"),
    DROPPED: d.dropped.map((x) => `<li><h3>${esc(glue(x.what))}</h3><p class="when">${esc(x.when)}</p>${p(x.why)}<p><b>Instead:</b> ${inline(x.now)}</p>${see(x.see)}</li>`).join("\n"),
    TECHNOLOGY: d.technology.map((t) => `<tr><th scope="row">${esc(t.part)}</th><td data-h="At the start">${inline(t.then)}</td><td data-h="Now">${inline(t.now)}</td><td data-h="Changed in"><a href="#v${t.v}">${t.v}</a></td></tr>`).join("\n"),
    TODAY: d.today.map(p).join("\n"),
    UPDATED: long(d.updated) + ", " + d.updated.slice(0, 4),
  };
  need(key in parts, `the template asks for ${key}`);
  return parts[key];
});
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "index.html"), html);
if (process.argv[2]) cpSync(out, process.argv[2], { recursive: true });
console.log(`history/index.html: ${d.releases.length} releases, ${sessions} sessions, ${(html.length / 1000).toFixed(0)} KB`);
