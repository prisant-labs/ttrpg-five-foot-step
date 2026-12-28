// How is each kind of piece drawn when it has another size than usual? This measures what the table RESIZED in src/core/map-link.ts says.
// It is run by hand, not on GitHub, after a change to a drawing or a new kind of piece. Build first ("npx vite build").
//
//   node scripts/measure-resized.mjs [--part k/n] [--sample] [--light] [kind]...
//
// What it draws. Each kind, alone on a stone floor and the same floor without it, with the drawing code of the build in dist/, in the four map styles
// at 40 pixels a square, with no light and no labels, in every turn. In each square of the piece it counts the pixels that differ.
//   It sorts every kind with a fixed sample of sizes first. A kind whose sample fits a pattern, or that has an entry in RESIZED, is then measured at
//   all 400 sizes (up to 20 squares a side) in one place of the level, and at the sample sizes in seven more places, because a drawing may depend on
//   where its piece stands. A kind with a colour or material choice is measured in each choice.
//   fills: every square holds at least 60 pixels in every style. long: the same while the piece is one square deep. first and middle (kinds of one
//   square): the first square of the turned piece, or the square in the middle (odd sides only), holds at least 60 pixels in every style, and no other
//   square of the piece changes 25 pixels or more in any style.
// A fills or long kind is also drawn over empty space, over the same sizes and places. There it has to change at least half of the pixels of every square
// it is said to fill, in every style. A thinner kind lets the empty space show beside it, and the players' link would put a floor there. The entries that
// are older than this limit and do not reach it stay: scripts/measure-resized.kinds.json names them in keptThin. A kind under "held" on the list reaches
// the limit and stays out by hand.
// It does not look outside the squares of the piece.
// A new entry has to fit with room to spare (CLEAR below), because a drawing differs a little from place to place. The kinds without an entry are
// listed with a reason in scripts/measure-resized.kinds.json, and the run checks that list too. It ends with exit code 1 when the table or the list
// says something else than the drawing does.
// --part 2/5 takes every fifth kind, starting with the second, for a run in pieces. --sample stops after the sample of sizes. --light draws with the
// lights on, to look at what a glow adds. FFS_E2E_PORT picks the port of the local server. PAGES sets how many pages draw side by side.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { rolldown } from "rolldown";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PX = 40, LEAST = 60, SEEN = 25, STYLES = ["tactical", "parchment", "painted", "print"];
/** What a new entry needs: this many pixels in a square that holds the piece, and no more than this in a square that does not. */
const CLEAR = { least: 80, most: 12 };
/** What a fills or long entry needs over empty space, in every square that it is said to fill. */
const HALF = PX * PX / 2;
const PAGES = Number(process.env.PAGES) || Math.max(1, Math.min(5, availableParallelism() - 1));
/** The place of the piece for the run over all sizes, and the other places. Their x + y take all eight values that change the pen of Parchment. */
const PLACE = [2, 2], OTHER_PLACES = [[3, 2], [3, 3], [4, 3], [4, 4], [5, 4], [5, 5], [6, 5]];
const ALL = [];
for (let w = 1; w <= 20; w++) for (let h = 1; h <= 20; h++) ALL.push([w, h]);
/** Every size up to 6 squares a side, and some thin and some even shapes of 7, 8, 13 and 20, each also turned. */
const LARGER = ["7x7", "8x8", "13x13", "20x20", "1x7", "1x8", "1x13", "1x20", "2x13", "2x20", "3x8", "4x7", "8x20", "13x20"];
const SAMPLE = ALL.filter(([w, h]) => (w <= 6 && h <= 6) || LARGER.includes(w + "x" + h) || LARGER.includes(h + "x" + w));

const args = process.argv.slice(2);
let part = [1, 1], sampleOnly = false, light = false;
const named = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--part") part = args[++i].split("/").map(Number);
  else if (args[i] === "--sample") sampleOnly = true;
  else if (args[i] === "--light") light = true;
  else named.push(args[i]);
}

/** The table, the catalog and the colour choices of this checkout's source. */
async function source() {
  const dir = mkdtempSync(join(tmpdir(), "measure-resized-"));
  try {
    const at = (p) => JSON.stringify(join(ROOT, p).replace(/\\/g, "/"));
    writeFileSync(join(dir, "entry.mjs"), `export { RESIZED } from ${at("src/core/map-link.ts")};\nexport { CATALOG } from ${at("src/core/model.ts")};\nexport { variantsOf } from ${at("src/core/variants.ts")};\n`);
    const bundle = await rolldown({ input: join(dir, "entry.mjs"), logLevel: "silent" });
    await bundle.write({ file: join(dir, "core.mjs"), format: "esm" });
    await bundle.close();
    return await import(pathToFileURL(join(dir, "core.mjs")).href);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** Runs in the page. jobs: kinds with a colour choice. sizes: sizes in squares on the map, closed under a swap of the sides. ground: the floor under the
    piece, or null for empty space. For each job it says, for
    each pattern, the fewest pixels in a square that must hold something, the most in a square that must hold nothing, and the first size and turn that
    did not fit. */
async function draw({ jobs, sizes, place, ground, light, PX, STYLES, LEAST, SEEN }) {
  const { Model, Render2D } = window.Gridwalk;
  const [px0, py0] = place;
  const floor = (w, h) => {
    const m = Model.makeMap({ settingId: "dungeon", width: w, height: h }), L = m.levels[0];
    m.id = "m"; L.id = "l";
    L.cells = L.cells.map((row) => row.map(() => (ground ? Model.makeCell(ground) : null)));
    return m;
  };
  /** The pixels of the squares of a piece of ew by eh squares. */
  const picture = (m, styleId, ew, eh) => {
    const cv = Render2D.renderToCanvas(m, m.levels[0], PX, { wholeTokens: true, styleId, showGrid: true, showLight: light, labels: false, dpr: 1 });
    const margin = (cv.width - m.levels[0].width * PX) / 2;
    const pixels = new Uint32Array(cv.getContext("2d").getImageData(margin + px0 * PX, margin + py0 * PX, ew * PX, eh * PX).data.buffer);
    cv.width = cv.height = 0; // gives the memory back at once: a run draws millions of these
    return pixels;
  };
  const out = jobs.map(() => Object.fromEntries(["fills", "long", "first", "middle"].map((p) => [p, { least: null, most: 0, not: null, tried: 0 }])));
  for (const [ew, eh] of sizes) {
    Render2D.kit.cache.clear(); // each size is a look of its own, so the copies only pile up
    const m = floor(ew + px0 + 1, eh + py0 + 1), bare = STYLES.map((s) => picture(m, s, ew, eh));
    for (let j = 0; j < jobs.length; j++) {
      const { id, variant } = jobs[j], [fw, fh] = Model.CATALOG_BY_ID[id].footprint;
      for (const turn of [0, 90, 180, 270]) {
        const [w, h] = turn % 180 ? [eh, ew] : [ew, eh];
        if (w === fw && h === fh) continue; // the usual size is drawn as usual
        const o = Model.makeObject(id, px0, py0, turn);
        o.id = "piece"; o.w = w; o.h = h;
        if (variant) o.props.variant = variant;
        m.levels[0].objects = [o];
        const lo = new Array(ew * eh).fill(Infinity), hi = new Array(ew * eh).fill(0);
        for (let s = 0; s < STYLES.length; s++) {
          const drawn = picture(m, STYLES[s], ew, eh), count = new Array(ew * eh).fill(0), wide = ew * PX;
          for (let i = 0; i < drawn.length; i++) if (drawn[i] !== bare[s][i]) count[Math.floor(Math.floor(i / wide) / PX) * ew + Math.floor((i % wide) / PX)]++;
          for (let at = 0; at < count.length; at++) { lo[at] = Math.min(lo[at], count[at]); hi[at] = Math.max(hi[at], count[at]); }
        }
        m.levels[0].objects = [];
        /** holds: the one square that must hold the piece while no other may, or -1 where every square must hold it. */
        const see = (pattern, holds) => {
          const r = out[j][pattern];
          let least = Infinity, most = 0;
          for (let at = 0; at < lo.length; at++) { if (holds < 0 || at === holds) least = Math.min(least, lo[at]); else most = Math.max(most, hi[at]); }
          r.tried++;
          r.least = r.least === null ? least : Math.min(r.least, least); r.most = Math.max(r.most, most);
          if (!r.not && (least < LEAST || most >= SEEN)) r.not = w + "x" + h + " turn " + turn;
        };
        see("fills", -1);
        if (h === 1) see("long", -1);
        if (fw === 1 && fh === 1) {
          see("first", (turn >= 180 ? eh - 1 : 0) * ew + (turn === 90 || turn === 180 ? ew - 1 : 0));
          if (w % 2 && h % 2) see("middle", ((eh - 1) / 2) * ew + (ew - 1) / 2);
        }
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return out;
}

/** Two results for one kind, as one. */
function both(a, b) {
  if (!a) return b;
  const low = (x, y) => (x === null ? y : y === null ? x : Math.min(x, y));
  return Object.fromEntries(Object.entries(a).map(([p, r]) => [p, { least: low(r.least, b[p].least), most: Math.max(r.most, b[p].most), not: r.not || b[p].not, tried: r.tried + b[p].tried }]));
}
const fits = (result, pattern) => result[pattern].tried > 0 && !result[pattern].not;
const clearly = (result, pattern) => fits(result, pattern) && result[pattern].least >= CLEAR.least && result[pattern].most <= CLEAR.most;
/** The pattern that a kind fits, the strongest first, or "" for none. */
const patternOf = (result, how = fits) => ["fills", "first", "middle", "long"].find((p) => how(result, p)) || "";

/** Whether a pattern may stand with what was drawn over empty space. over: that result, where LEAST was half a square. */
const solid = (over, pattern) => (pattern !== "fills" && pattern !== "long") || (!!over && fits(over, pattern));
/** The pattern that a new entry may have, or "" for none. */
const entryFor = (result, over) => patternOf(result, (r, p) => clearly(r, p) && solid(over, p));

/** Why a kind without an entry stays out. The list of scripts/measure-resized.kinds.json is grouped by these words, and it says what each one means. */
function whyOut(entry, result, over) {
  if (patternOf(result, clearly) && !entryFor(result, over)) return "thin";
  if (patternOf(result)) return "narrow";
  const one = entry.footprint[0] === 1 && entry.footprint[1] === 1;
  if (one && ["first", "middle"].some((p) => result[p].least >= LEAST)) return "spills";
  if (result.fills.least >= SEEN) return "faint";
  return "gaps";
}

const core = await source();
const list = JSON.parse(readFileSync(new URL("measure-resized.kinds.json", import.meta.url), "utf8"));
const listed = new Map(list.groups.flatMap((g) => g.kinds.split(" ").filter(Boolean).map((id) => [id, g.word])));
const keptThin = new Set(list.keptThin.kinds.split(" ").filter(Boolean));
/** The word of the list for a kind that a players' link never holds, or "" for one that it can hold. These need a place on the list, not a measurement. */
const neverWord = (e) => (e.placement === "edge" ? "door" : e.creature ? "creature" : e.dmOnly ? "gm" : "");
const unknown = named.filter((id) => !core.CATALOG.some((e) => e.typeId === id));
if (unknown.length) throw new Error("not in the catalog: " + unknown.join(", "));
const counted = core.CATALOG.filter((e) => !neverWord(e));
const kinds = counted.filter((e) => !named.length || named.includes(e.typeId)).filter((_, i) => i % part[1] === part[0] - 1);

process.env.FFS_E2E_PORT = process.env.FFS_E2E_PORT || "5234";
const E2E = createRequire(import.meta.url)("../e2e/browser.cjs");
let browser;
const failed = [], wrong = [], found = [];
const started = Date.now();
try {
  browser = await E2E.launch([], { software: true });
  const open = async () => {
    const page = await (await browser.newContext()).newPage();
    page.on("pageerror", (e) => failed.push(String(e)));
    await E2E.openEditor(page);
    return page;
  };
  /** Draws the jobs in several pages, a few kinds and a few sizes at a time, and adds the results to into (kind id to result). A page is renewed after
      a while, so that a long run does not fill the memory. */
  const run = async (jobs, sizes, place, into, ground = "stone", least = LEAST) => {
    const queue = [];
    for (let j = 0; j < jobs.length; j += 4) for (let i = 0; i < sizes.length; i += 40) queue.push({ jobs: jobs.slice(j, j + 4), sizes: sizes.slice(i, i + 40) });
    await Promise.all(Array.from({ length: Math.min(PAGES, queue.length) }, async () => {
      let page = await open(), done = 0;
      while (queue.length) {
        if (++done % 12 === 0) { await page.context().close(); page = await open(); }
        const task = queue.shift();
        const results = await page.evaluate(draw, { ...task, place, ground, light, PX, STYLES, LEAST: least, SEEN });
        task.jobs.forEach((job, i) => into.set(job.id, both(into.get(job.id), results[i])));
      }
      await page.context().close();
    }));
    if (failed.length) throw new Error("the page failed: " + failed.join("; "));
  };
  const jobsOf = (some) => some.flatMap((e) => (core.variantsOf(e.typeId)?.list.map((v) => v.id) || [""]).map((variant) => ({ id: e.typeId, variant })));

  const sample = new Map();
  await run(jobsOf(kinds), SAMPLE, PLACE, sample);
  const full = new Map();
  if (!sampleOnly) {
    const deep = kinds.filter((e) => core.RESIZED.has(e.typeId) || patternOf(sample.get(e.typeId)));
    await run(jobsOf(deep), ALL, PLACE, full);
    for (const place of OTHER_PLACES) await run(jobsOf(deep), SAMPLE, place, full);
  }
  // Over empty space: the kinds that have, or could get, a fills or long entry. A long entry only needs the sizes that are one square deep.
  const over = new Map();
  const overOf = (e) => core.RESIZED.get(e.typeId) || patternOf((full.get(e.typeId) || sample.get(e.typeId)), clearly);
  const filling = kinds.filter((e) => overOf(e) === "fills"), lines = kinds.filter((e) => overOf(e) === "long");
  const line = ([w, h]) => w === 1 || h === 1;
  for (const [some, keep] of [[filling, () => true], [lines, line]]) {
    if (!sampleOnly) await run(jobsOf(some), ALL.filter(keep), PLACE, over, null, HALF);
    for (const place of sampleOnly ? [PLACE] : OTHER_PLACES) await run(jobsOf(some), SAMPLE.filter(keep), place, over, null, HALF);
  }

  const shown = (r, p) => (r[p].tried ? p + " " + (r[p].not ? "no at " + r[p].not : "yes") + " " + r[p].least + (p === "first" || p === "middle" ? "/" + r[p].most : "") : "");
  console.log("kind, usual size, entry or reason, then for each pattern: whether it fits, the fewest pixels in a square that holds the piece (first and middle: / the most in another square). Over empty space, fits means at least " + HALF + " pixels.");
  for (const e of kinds) {
    const id = e.typeId, entry = core.RESIZED.get(id), result = full.get(id) || sample.get(id), empty = over.get(id);
    const held = !entry && listed.get(id) === "held" && !!entryFor(result, empty), why = entry ? "" : held ? "held" : whyOut(e, result, empty);
    let verdict = "ok";
    if (entry && !fits(result, entry)) verdict = "WRONG: the table says " + entry + ", which the drawing does not do";
    else if (entry && listed.has(id)) verdict = "WRONG: has an entry and is on the list";
    else if (entry && !solid(empty, entry)) verdict = keptThin.has(id) ? "ok (thin over empty space, an older entry that stays)" : "WRONG: the table says " + entry + ", and the empty space beside it still shows";
    else if (keptThin.has(id) && !sampleOnly) verdict = "WRONG: is in keptThin and is not a thin fills or long entry";
    else if (entry && patternOf(result) !== entry) verdict = "ok (also fits " + patternOf(result) + ")";
    else if (held) verdict = "ok (held out by hand, see the list)";
    else if (!entry && full.has(id) && entryFor(result, empty)) verdict = "WRONG: fits " + entryFor(result, empty) + " clearly and has no entry";
    else if (!entry && sampleOnly && patternOf(result) && !(why === "thin" && listed.get(id) === "thin")) verdict = "the sample fits " + patternOf(result);
    else if (!entry && listed.get(id) !== why) verdict = "WRONG: the list says " + (listed.get(id) || "nothing") + ", the drawing says " + why;
    if (verdict.startsWith("WRONG")) wrong.push(id);
    if (!entry && !held && entryFor(result, empty)) found.push(id + " " + entryFor(result, empty));
    console.log(id.padEnd(22) + e.footprint.join("x") + "  " + (entry ? "entry " + entry : "out, " + why).padEnd(14) + (full.has(id) ? " all sizes  " : " sample     ")
      + ["fills", "long", "first", "middle"].map((p) => shown(result, p)).filter(Boolean).join(" | ")
      + (empty ? "  [over empty space: " + (overOf(e) === "long" ? ["long"] : ["fills", "long"]).map((p) => shown(empty, p)).filter(Boolean).join(" | ") + "]" : "") + "  -> " + verdict);
  }
  const others = core.CATALOG.filter(neverWord), unsaid = others.filter((e) => listed.get(e.typeId) !== neverWord(e) || core.RESIZED.has(e.typeId)).map((e) => e.typeId);
  const strays = [...listed.keys()].filter((id) => !core.CATALOG.some((e) => e.typeId === id));
  if (unsaid.length) { wrong.push(...unsaid); console.log("WRONG: kinds that a players' link never holds, with the wrong place: " + unsaid.join(", ")); }
  if (strays.length) { wrong.push(...strays); console.log("WRONG: the list names kinds that do not exist: " + strays.join(", ")); }
  console.log(others.length + " more kinds never get into a players' link (creatures, doors, and what only the game master sees). They are on the list and are not measured.");
  console.log("part " + part.join("/") + ": " + kinds.length + " of " + counted.length + " kinds that a players' link can hold, " + kinds.filter((e) => core.RESIZED.has(e.typeId)).length
    + " with an entry. " + (found.length ? "Without an entry and clearly fitting: " + found.join(", ") + ". " : "") + "Wrong: " + (wrong.length ? wrong.join(", ") : "none") + ". "
    + Math.round((Date.now() - started) / 1000) + " s.");
} finally {
  if (browser) await browser.close();
}
process.exitCode = wrong.length ? 1 : 0;
