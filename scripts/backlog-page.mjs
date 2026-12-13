#!/usr/bin/env node
// Builds an interactive page of the backlog (issue #97) from docs/BACKLOG.md, the GitHub issues, and the
// art and content run's tracking issue. Plain Node, no dependency. Run it with `npm run backlog:page`.
//
//   --issues <file.json>    read saved `gh issue list --json number,title,state,closedAt,url` output
//   --tracking <file.json>  read saved `gh issue view 103 --json number,title,state,body` output
//   --out <path>            where to write the page (default _local/backlog/index.html)
//
// The pure functions parseBacklog, parseDone, parseTracking, escapeHtml and buildPage are exported so tests can import them.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = "prisant-labs/ttrpg-five-foot-step";
const REPO_URL = `https://github.com/${REPO}`;
const TRACKING_ISSUE = 103;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Plain text from a markdown cell: links keep their words, backticks and bold marks go. */
function plain(md) {
  return md.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[`*]/g, "").replace(/\s+/g, " ").trim();
}

/** Reads the ranked table in docs/BACKLOG.md. Returns one object per row, in file order. */
export function parseBacklog(markdown) {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((l) => /^\|\s*#\s*\|\s*Title\s*\|\s*Size\s*\|\s*Area\s*\|\s*Issue\s*\|\s*Why\s*\|/.test(l));
  if (start < 0) throw new Error("docs/BACKLOG.md: the table header '| # | Title | Size | Area | Issue | Why |' was not found");
  const rows = [];
  for (let i = start + 2; i < lines.length && lines[i].startsWith("|"); i++) {
    const cells = lines[i].replace(/^\|\s*/, "").replace(/\s*\|\s*$/, "").split(/\s*\|\s*/);
    if (cells.length !== 6) throw new Error(`docs/BACKLOG.md line ${i + 1}: expected 6 cells, found ${cells.length}`);
    const link = /\[#(\d+)\]\(([^)]*)\)/.exec(cells[4]);
    if (!link) throw new Error(`docs/BACKLOG.md line ${i + 1}: the Issue cell has no issue link`);
    rows.push({
      rank: Number(cells[0]),
      title: plain(cells[1]),
      size: cells[2].trim(),
      area: cells[3].trim(),
      issue: Number(link[1]),
      why: plain(cells[5]),
    });
  }
  return rows;
}

/** Reads the bullets under "## Done" in docs/BACKLOG.md: the work that shipped. */
export function parseDone(markdown) {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((l) => /^##\s+Done\s*$/.test(l));
  if (start < 0) return [];
  const out = [];
  for (let i = start + 1; i < lines.length && !/^##\s/.test(lines[i]); i++) {
    const m = /^-\s+\*\*(.+?)\*\*\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    const issue = /\[#(\d+)\]\(/.exec(m[2]);
    out.push({ title: plain(m[1]).replace(/\.$/, ""), text: plain(m[2]), issue: issue ? Number(issue[1]) : null });
  }
  return out;
}

/** Reads the checklist in the tracking issue's body. Returns one object per checklist line. */
export function parseTracking(body) {
  const items = [];
  let stage = "";
  let stageNo = 0;
  for (const raw of String(body || "").split(/\r?\n/)) {
    const line = raw.trim();
    const heading = /^\*\*(.+?)\*\*$/.exec(line);
    if (heading) {
      stage = heading[1].trim();
      const n = /^Stage\s+(\d+)/i.exec(stage);
      stageNo = n ? Number(n[1]) : stageNo;
      continue;
    }
    const m = /^[-*]\s+\[([ xX])\]\s+(.*)$/.exec(line);
    if (!m) continue;
    let text = m[2].trim();
    const refs = [];
    const lead = /^((?:#\d+(?:\s+and\s+|,\s*|\s+))+)/.exec(text);
    if (lead) {
      for (const r of lead[1].matchAll(/#(\d+)/g)) refs.push(Number(r[1]));
      text = text.slice(lead[1].length).trim();
    }
    // After an item's own issue number, a trailing parenthetical such as "(#111)" names the pull request
    // that closed it, so it leaves the name. An item with no number of its own keeps every issue it mentions.
    const name = refs.length ? text.replace(/\s*\([^()]*#\d+[^()]*\)\s*$/, "").trim() || text : text;
    const mentions = [...new Set([...name.matchAll(/#(\d+)/g)].map((x) => Number(x[1])))];
    items.push({ done: m[1].toLowerCase() === "x", issue: refs.length ? refs[0] : null, refs, mentions, name, stage, stageNo });
  }
  return items;
}

/**
 * Keeps the last two words of running text together, so the last line is never one word alone. A word joiner
 * (U+2060, invisible) after each hyphen and slash in those two words stops the browser breaking a file path such
 * as docs/plans/2026-12-10-erase-tool.md inside itself, which would leave the end of the path alone on a line.
 */
function tail(s) {
  return String(s).replace(/(\S+)\s+(\S+)\s*$/, (_, a, b) => `${a}\u00a0${b}`.replace(/[-/]/g, "$&\u2060"));
}

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
}

/** JSON that is safe inside a script element: no raw <, > or &, and no line separators. */
function jsonForScript(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

/** A tile's short name. A code span that is a file path keeps only its file name, so it fits a tile. */
function shortName(raw, max = 42) {
  const name = raw.replace(/`([^`]*)`/g, (_, code) => code.split("/").pop());
  if (name.length <= max) return name;
  const cut = name.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), 20)).replace(/\s*\([^)]*$/, "")
    // A cut name ends on a word that carries meaning, not on "and the" or "with".
    .replace(/(?:[,;:\s]+(?:and|or|the|a|an|of|to|for|with|in|on|from|as)\b)+$/i, "").replace(/[,;:\s]+$/, "") + "\u2026";
}

/** The local calendar date of an ISO time, as YYYY-MM-DD, so it agrees with the local build stamp. */
function dayOf(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  const two = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Escaped text with each issue number such as #83 turned into a link. The look-behind skips &#39; escapes. */
function linkIssues(text) {
  return escapeHtml(text).replace(/(?<![&\w])#(\d+)\b/g, (_, n) => `<a href="${REPO_URL}/issues/${n}">#${n}</a>`);
}

function stamp(date) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
}

/**
 * data = { rows, done, tracking: { number, title, state, items }, issues: [{ number, title, state, closedAt, url }],
 *          builtAt: ISO string, commit: string, branch: string }
 */
export function buildPage(data) {
  const issues = new Map((data.issues || []).map((i) => [i.number, i]));
  const rows = data.rows.map((r) => {
    const gh = issues.get(r.issue);
    const state = gh ? (String(gh.state).toUpperCase() === "CLOSED" ? "closed" : "open") : "unknown";
    return { ...r, state, closedOn: state === "closed" ? dayOf(gh.closedAt) : "", url: gh?.url || `${REPO_URL}/issues/${r.issue}` };
  });
  const items = data.tracking?.items || [];
  const itemsDone = items.filter((i) => i.done).length;
  const rowsClosed = rows.filter((r) => r.state === "closed").length;
  const rowsOpen = rows.length - rowsClosed;
  const areas = [...new Set(rows.map((r) => r.area))].sort((a, b) => a.localeCompare(b));
  const done = data.done || [];
  const trackNo = data.tracking?.number ?? TRACKING_ISSUE;
  const built = stamp(new Date(data.builtAt));
  const source = data.branch && data.branch !== "main" ? `branch ${data.branch}` : "main";

  const finding = items.length
    ? `The art and content run has finished ${itemsDone} of its ${items.length} items.`
    : "The backlog has no tracked run items.";

  const tiles = items.map((it) => {
    // An item with no number of its own links the issues its text mentions, such as the taste round's #76 and #82.
    const nums = it.refs.length ? it.refs : (it.mentions || []).slice(0, 3);
    // A ticked-off item shows Done. An open item whose own issues are all closed says so, because the
    // checklist on the tracking issue has not caught up. Issues an item only mentions do not count.
    const staleTick = !it.done && it.refs.length > 0 && it.refs.every((x) => issues.get(x) && String(issues.get(x).state).toUpperCase() === "CLOSED");
    const refs = nums.length
      ? nums.map((x) => `<a class="r" href="${REPO_URL}/issues/${x}">#${x}</a>`).join(" ")
      : `<span class="r none">No issue</span>`;
    const status = it.done ? "Done" : staleTick ? "Issue closed, not ticked" : "Open";
    const title = escapeHtml(`${it.stage}: ${it.name}`);
    const cls = it.done ? "done" : staleTick ? "todo stale" : "todo";
    return `<li class="tile ${cls}" title="${title}"><span class="ref">${refs}</span><span class="nm">${escapeHtml(tail(shortName(it.name)))}</span><span class="st">${status}</span></li>`;
  });
  // One group per stage, so the strip reads in the run's order.
  const stages = [];
  items.forEach((it, i) => {
    let g = stages.find((s) => s.name === it.stage);
    if (!g) stages.push((g = { name: it.stage, tiles: [] }));
    g.tiles.push(tiles[i]);
  });

  const body = rows.map((r, i) => {
    const status = r.state === "closed" ? `Closed ${escapeHtml(r.closedOn)}` : r.state === "open" ? "Open" : "Unknown";
    return `<tr data-i="${i}" class="${r.state}">
<td data-l="Rank" class="rank">${r.rank}</td>
<td data-l="Title" class="ttl">${escapeHtml(tail(r.title))}</td>
<td data-l="Size" class="size">${escapeHtml(r.size)}</td>
<td data-l="Area" class="area">${escapeHtml(r.area)}</td>
<td data-l="Issue"><a class="iss" href="${escapeHtml(r.url)}">#${r.issue}</a></td>
<td data-l="Status" class="status">${status}</td>
<td data-l="Why" class="why">${escapeHtml(tail(r.why))}</td>
</tr>`;
  }).join("\n");

  const clientData = {
    rows: rows.map((r) => ({ area: r.area, state: r.state, text: `${r.title} ${r.why}`.toLowerCase() })),
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Five Foot Step backlog</title>
<meta name="claude:search" content="The ranked backlog of the Five Foot Step map editor, built from docs/BACKLOG.md and the GitHub issues. A person filters the rows by area and status, searches the titles, and sees how far the art and content run has got. It uses the editor's dark slate and brass look with a light theme, and works as a roadmap or issue tracker view.">
<style>
:root { color-scheme: light dark;
  --bg: light-dark(#f4f0e4, #101518);
  --panel: light-dark(#fffdf6, #182024);
  --raised: light-dark(#ebe5d3, #212b30);
  --line: light-dark(#cfc7b0, #303c42);
  --text: light-dark(#1f2428, #ebe5d5);
  --muted: light-dark(#5b6468, #94a2a5);
  --brass: #d9a84a;
  --brass-ink: #1b1404;
  --brass-text: light-dark(#7a5200, #d9a84a);
  --focus: light-dark(#0b6b78, #43d9e8);
  --font-display: "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif;
  --font-body: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; }
:root[data-theme=light] { color-scheme: light; }
:root[data-theme=dark] { color-scheme: dark; }
* { box-sizing: border-box; }
html { background: var(--bg); }
body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.5 var(--font-body); -webkit-font-smoothing: antialiased; }
[hidden] { display: none !important; }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
a { color: var(--brass-text); font-weight: 600; text-underline-offset: 3px; }
p, li, td { text-wrap: pretty; overflow-wrap: break-word; }
h1, h2, h3 { text-wrap: balance; font-family: var(--font-display); margin: 0; line-height: 1.2; }
.wrap { max-width: 1180px; margin: 0 auto; padding: 24px 16px 48px; }
h1 { font-size: clamp(1.5rem, 4.5vw, 2.1rem); font-weight: 600; }
h2 { font-size: 1.2rem; font-weight: 600; margin-bottom: 8px; }
.lede { color: var(--muted); margin: 8px 0 0; max-width: 62ch; }
.figures { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin: 20px 0 28px; padding: 0; list-style: none; }
.figures li { background: var(--panel); border: 1px solid var(--line); border-radius: 6px; padding: 12px 14px; }
.figures .n { display: block; font: 600 1.9rem/1.1 var(--font-display); color: var(--brass-text); }
.figures .l { display: block; color: var(--muted); font-size: .875rem; margin-top: 4px; }
.strip h2 { margin-top: 0; }
.stage { margin: 0 0 14px; }
.stage h3 { font-size: .95rem; font-weight: 600; color: var(--muted); margin-bottom: 6px; font-family: var(--font-body); }
.tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; margin: 0; padding: 0; list-style: none; }
.tile { display: grid; gap: 2px; align-content: start; min-height: 44px; padding: 0 10px 8px; border: 1px solid var(--line); border-radius: 6px; font-weight: 400; color: var(--text); }
.tile .ref { font-weight: 700; font-variant-numeric: tabular-nums; display: flex; flex-wrap: wrap; }
.tile .nm { font-size: .8125rem; line-height: 1.3; text-wrap: balance; }
.tile .st { font-size: .75rem; }
.tile.todo { background: var(--panel); }
.tile.todo .ref { color: var(--brass-text); }
.tile.todo .st { text-wrap: balance; }
.tile.todo .st { color: var(--muted); }
.tile.done { background: var(--brass); border-color: var(--brass); color: var(--brass-ink); }
.tile.done .st { font-weight: 700; }
.tile .r { display: inline-flex; align-items: center; min-height: 44px; min-width: 44px; margin-right: 8px; }
.tile.done a.r { color: var(--brass-ink); }
.tile .r.none { font-weight: 400; }
.tile.todo .r.none { color: var(--muted); }
.tile.stale { border-color: var(--brass-text); box-shadow: 0 0 0 1px var(--brass-text); }
.tile.stale .st { color: var(--brass-text); font-weight: 700; }
details { background: var(--panel); border: 1px solid var(--line); border-radius: 6px; padding: 0 14px; }
summary { min-height: 44px; display: flex; align-items: center; cursor: pointer; font-weight: 600; }
.shipped { margin: 0; padding: 0 0 12px 20px; }
.shipped li { margin: 0 0 8px; }
.shipped .tx { color: var(--muted); font-size: .875rem; }
.filters { display: flex; flex-wrap: wrap; gap: 12px 16px; align-items: end; margin: 28px 0 12px; padding: 12px; background: var(--panel); border: 1px solid var(--line); border-radius: 6px; }
.field { display: grid; gap: 4px; }
.field > label, .field > .lab { font-size: .875rem; color: var(--muted); }
select, input[type=search], .seg button { font: inherit; font-size: 16px; color: var(--text); background: var(--bg); border: 1px solid var(--line); border-radius: 6px; min-height: 44px; padding: 0 12px; }
input[type=search] { width: min(100%, 280px); }
.seg { display: flex; gap: 6px; }
.seg button { cursor: pointer; }
.seg button[aria-pressed=true] { background: var(--brass); border-color: var(--brass); color: var(--brass-ink); font-weight: 700; }
.count { margin: 0 0 8px; color: var(--muted); }
.empty { padding: 16px; border: 1px dashed var(--line); border-radius: 6px; color: var(--muted); }
table { width: 100%; border-collapse: collapse; }
th { text-align: left; font-size: .875rem; color: var(--muted); font-weight: 600; padding: 8px 10px; border-bottom: 1px solid var(--line); }
td { padding: 10px; border-bottom: 1px solid var(--line); vertical-align: top; }
td.rank { font-variant-numeric: tabular-nums; font-weight: 700; width: 3rem; }
td.ttl { font-weight: 600; min-width: 13rem; text-wrap: balance; }
td.size { width: 3.5rem; }
td.why { color: var(--muted); font-size: .9375rem; min-width: 16rem; }
td.status { white-space: nowrap; }
td a.iss { display: inline-flex; align-items: center; min-width: 44px; min-height: 44px; margin: -12px 0; justify-self: start; }
tr.closed td { background: var(--raised); }
tr.closed td.status { color: var(--brass-text); font-weight: 700; }
.foot { margin-top: 28px; color: var(--muted); font-size: .875rem; max-width: 70ch; }
/* The seven-column table needs about 1,000 px, so narrower windows get one card per row. */
@media (max-width: 1023px) {
  table.stack thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  table.stack, table.stack tbody { display: block; }
  table.stack tr { display: block; margin: 0 0 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); overflow: hidden; }
  table.stack tr.closed { background: var(--raised); }
  table.stack td { display: grid; grid-template-columns: 5.5rem minmax(0, 1fr); gap: 8px; width: auto; min-width: 0; padding: 8px 12px; border-bottom: 1px solid var(--line); background: none !important; }
  table.stack td:last-child { border-bottom: 0; }
  table.stack td::before { content: attr(data-l); color: var(--muted); font-size: .875rem; font-weight: 400; }
  table.stack td.status { white-space: normal; }
  table.stack td.why { font-size: 1rem; }
}
@media (max-width: 480px) {
  .tiles { grid-template-columns: 1fr; }
  /* Room for the long plan paths that end some shipped items, so each stays on one line with the word before it. */
  details { padding: 0 10px; }
  .shipped { padding-left: 16px; }
}
@media (prefers-reduced-motion: no-preference) {
  .tile, .seg button, select, input { transition: border-color .15s, background-color .15s; }
}
</style>
</head>
<body>
<div class="wrap">
<header>
<h1 id="finding">${escapeHtml(finding)}</h1>
<p class="lede">This is the working backlog of Five Foot Step, in priority order. The row number is the priority, and each row links to its issue.</p>
<ul class="figures" id="figures">
<li><span class="n">${itemsDone} of ${items.length}</span><span class="l">run items ticked off on issue #${trackNo}</span></li>
<li><span class="n">${rowsOpen}</span><span class="l">backlog rows still open</span></li>
<li><span class="n">${rowsClosed}</span><span class="l">backlog rows closed</span></li>
<li><span class="n">${rows.length}</span><span class="l">backlog rows in total</span></li>
</ul>
</header>
<section class="strip" aria-labelledby="run-h">
<h2 id="run-h">The run, item by item</h2>
<p class="lede">Each tile is one item on the tracking issue, #${trackNo}. A filled tile is ticked, and each issue number links to its issue. A tile that says the issue is closed but not ticked means the checklist has not caught up.</p>
<div id="strip" style="margin-top:14px">
${stages.map((s) => `<div class="stage"><h3>${escapeHtml(s.name)}</h3><ul class="tiles">${s.tiles.join("")}</ul></div>`).join("\n")}
</div>
</section>
<section aria-labelledby="list-h">
<h2 id="list-h" style="margin-top:28px">The ranked list</h2>
<div class="filters" role="group" aria-label="Filters">
<div class="field"><label for="f-area">Area</label>
<select id="f-area"><option value="all">All areas</option>${areas.map((a) => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join("")}</select></div>
<div class="field"><span class="lab" id="f-status-l">Status</span>
<div class="seg" role="group" aria-labelledby="f-status-l">
<button type="button" id="f-status-open" data-status="open" aria-pressed="false">Open</button>
<button type="button" id="f-status-closed" data-status="closed" aria-pressed="false">Closed</button>
<button type="button" id="f-status-all" data-status="all" aria-pressed="true">All</button></div></div>
<div class="field"><label for="f-q">Search title and why</label>
<input type="search" id="f-q" autocomplete="off"></div>
</div>
<p class="count" id="count" role="status" aria-live="polite">Showing ${rows.length} of ${rows.length} rows.</p>
<p class="empty" id="empty" hidden>No row matches these filters. Choose All areas, or clear the search.</p>
<table class="stack" id="list">
<thead><tr><th>Rank</th><th>Title</th><th>Size</th><th>Area</th><th>Issue</th><th>Status</th><th>Why</th></tr></thead>
<tbody>
${body}
</tbody>
</table>
</section>
${done.length ? `<section aria-labelledby="done-h">
<h2 id="done-h" style="margin-top:28px">Shipped, off the list</h2>
<details id="done-box"><summary>Show the ${done.length} shipped items</summary>
<ul class="shipped">
${done.map((d) => `<li><strong>${escapeHtml(d.title)}.</strong> <span class="tx">${linkIssues(tail(d.text))}</span></li>`).join("")}
</ul></details>
</section>` : ""}
<p class="foot" id="built">Built ${escapeHtml(built)} from ${escapeHtml(source)} at commit ${escapeHtml(data.commit)}. Run npm run backlog:page again to refresh this page.</p>
</div>
<script type="application/json" id="data">${jsonForScript(clientData)}</script>
<script>
(function () {
  var data = JSON.parse(document.getElementById("data").textContent);
  var KEY = "fivefootstep.backlog.filters";
  var state = { area: "all", status: "all", q: "" };
  try { var saved = JSON.parse(localStorage.getItem(KEY) || "null"); if (saved && typeof saved === "object") { state.area = String(saved.area || "all"); state.status = String(saved.status || "all"); state.q = String(saved.q || ""); } } catch (e) {}
  var area = document.getElementById("f-area"), q = document.getElementById("f-q");
  var buttons = Array.prototype.slice.call(document.querySelectorAll("[data-status]"));
  var trs = Array.prototype.slice.call(document.querySelectorAll("#list tbody tr"));
  var count = document.getElementById("count"), empty = document.getElementById("empty"), table = document.getElementById("list");
  if (![].some.call(area.options, function (o) { return o.value === state.area; })) state.area = "all";
  if (["open", "closed", "all"].indexOf(state.status) < 0) state.status = "all";
  area.value = state.area; q.value = state.q;
  function apply() {
    var needle = state.q.trim().toLowerCase(), shown = 0;
    trs.forEach(function (tr, i) {
      var r = data.rows[i];
      var ok = (state.area === "all" || r.area === state.area) && (state.status === "all" || r.state === state.status) && (!needle || r.text.indexOf(needle) >= 0);
      tr.hidden = !ok; if (ok) shown++;
    });
    buttons.forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-status") === state.status)); });
    count.textContent = "Showing " + shown + " of " + trs.length + " rows.";
    empty.hidden = shown > 0; table.hidden = shown === 0;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }
  area.addEventListener("change", function () { state.area = area.value; apply(); });
  q.addEventListener("input", function () { state.q = q.value; apply(); });
  buttons.forEach(function (b) { b.addEventListener("click", function () { state.status = b.getAttribute("data-status"); apply(); }); });
  apply();
})();
</script>
</body>
</html>
`;
}

function git(args) {
  try { return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; }
}

function gh(args) {
  return execFileSync("gh", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

export function main() {
  const out = resolve(arg("--out") || "_local/backlog/index.html");
  const issuesFile = arg("--issues"), trackingFile = arg("--tracking");
  const rows = parseBacklog(readFileSync(resolve(ROOT, "docs/BACKLOG.md"), "utf8"));
  const issues = JSON.parse(issuesFile ? readFileSync(issuesFile, "utf8")
    : gh(["issue", "list", "-R", REPO, "--state", "all", "--limit", "400", "--json", "number,title,state,closedAt,url"]));
  const shipped = parseDone(readFileSync(resolve(ROOT, "docs/BACKLOG.md"), "utf8"));
  const trackingIssue = JSON.parse(trackingFile ? readFileSync(trackingFile, "utf8")
    : gh(["issue", "view", String(TRACKING_ISSUE), "-R", REPO, "--json", "number,title,state,body"]));
  const tracking = { number: trackingIssue.number, title: trackingIssue.title, state: trackingIssue.state, items: parseTracking(trackingIssue.body) };
  const data = { rows, done: shipped, tracking, issues, builtAt: new Date().toISOString(), commit: git(["rev-parse", "--short", "HEAD"]) || "unknown", branch: git(["rev-parse", "--abbrev-ref", "HEAD"]) };
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, buildPage(data));
  const closed = new Set(issues.filter((i) => String(i.state).toUpperCase() === "CLOSED").map((i) => i.number));
  const rowsClosed = rows.filter((r) => closed.has(r.issue)).length;
  const done = tracking.items.filter((i) => i.done).length;
  console.log(out);
  console.log(`Run items done: ${done} of ${tracking.items.length} (issue #${tracking.number})`);
  console.log(`Backlog rows: ${rows.length}, closed ${rowsClosed}, open ${rows.length - rowsClosed}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
