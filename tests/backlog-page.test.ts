import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// The script is plain JavaScript with no type file, so the four functions the tests use are typed here.
// @ts-expect-error TS7016: no declaration file for the .mjs script, by design.
import * as page from "../scripts/backlog-page.mjs";

type Row = { rank: number; title: string; size: string; area: string; issue: number; why: string };
type Item = { done: boolean; issue: number | null; refs: number[]; mentions: number[]; name: string; stage: string; stageNo: number };
const parseBacklog = page.parseBacklog as (md: string) => Row[];
const parseTracking = page.parseTracking as (body: string) => Item[];
const parseDone = page.parseDone as (md: string) => { title: string; text: string; issue: number | null }[];
const buildPage = page.buildPage as (data: unknown) => string;

/**
 * The backlog page (issue #97) is built by scripts/backlog-page.mjs from docs/BACKLOG.md, the issues and the
 * art and content run's tracking issue. These tests check the two readers and that the page treats text as text.
 */
const backlog = readFileSync(new URL("../docs/BACKLOG.md", import.meta.url), "utf8");

describe("parseBacklog", () => {
  const rows = parseBacklog(backlog);
  it("returns every table row, ranked 1 to N in order", () => {
    const tableRows = backlog.split("\n").filter((l) => /^\|\s*\d+\s*\|/.test(l));
    expect(rows.length).toBe(tableRows.length);
    expect(rows.length).toBeGreaterThan(30);
    expect(rows.map((r) => r.rank)).toEqual(rows.map((_, i) => i + 1));
  });
  it("reads each row's issue number from the link", () => {
    expect(rows[0].issue).toBe(32);
    for (const r of rows) {
      expect(Number.isInteger(r.issue) && r.issue > 0).toBe(true);
      expect(r.title.length).toBeGreaterThan(0);
      expect(["S", "M", "L"]).toContain(r.size);
      expect(r.area.length).toBeGreaterThan(0);
    }
    expect(new Set(rows.map((r) => r.issue)).size).toBe(rows.length);
  });
});

describe("parseDone", () => {
  it("returns every bullet under Done, with its issue number when it has one", () => {
    const done = parseDone(backlog);
    const bullets = backlog.slice(backlog.indexOf("## Done")).split("\n").filter((l) => l.startsWith("- **"));
    expect(done.length).toBe(bullets.length);
    expect(done.length).toBeGreaterThan(5);
    expect(done[0].title).toContain("Editor layout with a left dock");
    expect(done[0].issue).toBe(83);
  });
});

describe("parseTracking", () => {
  const body = [
    "Intro text.", "",
    "**Stage 1. Tooling and tidy**",
    "- [x] #42 /plab-ship documentation map (#105)",
    "- [ ] #36 Project skill for adding content",
    "- [x] Merge pull request #80 (3D guide)", "",
    "**Stage 3. Taste round**",
    "- [ ] Shading kit on about ten objects, the hover card mock (#76) and the library filter round (#82)", "",
    "**Stage 8. Close**",
    "- [ ] #76 and #82 decided from the taste round",
    "- [ ] Session report of the agentic run",
    "- [ ] Release document `docs/releases/v0.6.0.md` and the owner's release ask",
  ].join("\n");
  const items = parseTracking(body);
  it("returns done and open items with their issue numbers", () => {
    expect(items.map((i) => i.done)).toEqual([true, false, true, false, false, false, false]);
    expect(items.map((i) => i.issue)).toEqual([42, 36, null, null, 76, null, null]);
    expect(items[0].name).toBe("/plab-ship documentation map");
    expect(items[4].refs).toEqual([76, 82]);
    expect(items[4].stageNo).toBe(8);
  });
  it("keeps every issue an item without its own number mentions, including a trailing one", () => {
    expect(items[2].mentions).toEqual([80]);
    expect(items[3].mentions).toEqual([76, 82]);
    expect(items[3].name).toContain("(#82)");
    expect(items[5].mentions).toEqual([]);
  });
  it("labels the run's tiles: mentioned issues link, no number reads No issue, a closed own issue shows unticked", () => {
    const html = buildPage({
      rows: [],
      tracking: { number: 103, items },
      // #36 and #76 are closed. #36 is item 2's own issue, so its tile says so; #76 is only mentioned by item 4.
      issues: [36, 76].map((number) => ({ number, state: "CLOSED", closedAt: "2026-12-12T12:00:00Z", url: "" })),
      builtAt: "2026-12-12T12:00:00Z", commit: "abc1234", branch: "main",
    });
    const tiles = html.match(/<li class="tile[^]*?<\/li>/g) ?? [];
    expect(tiles.length).toBe(items.length);
    expect(tiles[1]).toContain("todo stale");
    expect(tiles[1]).toContain("Issue closed, not ticked");
    expect(tiles[3]).toContain("/issues/76\">#76</a>");
    expect(tiles[3]).toContain("/issues/82\">#82</a>");
    expect(tiles[3]).not.toContain("stale");
    expect(tiles[5]).toContain("No issue");
    // A long name is cut on a word that carries meaning, and a file path keeps only its file name.
    const names = tiles.map((t) => /class="nm">([^<]*)/.exec(t)?.[1].replace(/[\u00a0\u2060]/g, (c) => (c === "\u00a0" ? " " : "")));
    expect(names[6]).toBe("Release document v0.6.0.md\u2026");
  });
});

describe("buildPage", () => {
  const data = {
    rows: [{ rank: 1, title: "Hostile <script>alert(1)</script> & co", size: "S", area: "a<b", issue: 7, why: "Why \"quoted\" & 'single' <b>bold</b>" }],
    tracking: { number: 103, title: "Run <i>", items: parseTracking("**Stage 1. X**\n- [x] #7 Done <script>alert(2)</script>") },
    issues: [{ number: 7, title: "t", state: "CLOSED", closedAt: "2026-12-12T10:00:00Z", url: "https://github.com/x/y/issues/7" }],
    done: [{ title: "Shipped <i>", text: "It's issue #83; see <b> & more", issue: 83 }],
    builtAt: "2026-12-12T12:00:00Z",
    commit: "abc1234",
    branch: "main",
  };
  // The last two words of running text are joined with a no-break space, and their hyphens and slashes carry an
  // invisible word joiner, so compare with plain spaces and without the joiners.
  const html = buildPage(data).replaceAll("\u00a0", " ").replaceAll("\u2060", "");
  it("escapes markup and ampersands in titles", () => {
    expect(html).toContain("Hostile &lt;script&gt;alert(1)&lt;/script&gt; &amp; co");
    expect(html).toContain("&quot;quoted&quot; &amp; &#39;single&#39; &lt;b&gt;bold&lt;/b&gt;");
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<b>bold");
  });
  it("is self-contained, with the title and search meta in place", () => {
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toMatch(/<title>Five Foot Step backlog<\/title>\s*<meta name="claude:search" content="[^"]{20,600}">/);
    expect(html).not.toMatch(/<script[^>]*\ssrc=/);
  });
  it("shows the closed date in local time, like the build stamp", () => {
    const at = new Date("2026-12-12T10:00:00Z");
    const day = [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
    expect(html).toContain(`Closed ${day}`);
  });
  it("escapes shipped items and links their issue numbers once, in place", () => {
    expect(html).toContain("<strong>Shipped &lt;i&gt;.</strong>");
    expect(html).toContain('It&#39;s issue <a href="https://github.com/prisant-labs/ttrpg-five-foot-step/issues/83">#83</a>; see &lt;b&gt; &amp; more');
    expect(html.match(/issues\/83"/g)?.length).toBe(1);
  });
});
