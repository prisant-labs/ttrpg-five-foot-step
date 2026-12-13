import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// The script is plain JavaScript with no type file, so the three functions are typed here.
// @ts-ignore
import * as page from "../scripts/backlog-page.mjs";

type Row = { rank: number; title: string; size: string; area: string; issue: number; why: string };
type Item = { done: boolean; issue: number | null; refs: number[]; name: string; stage: string; stageNo: number };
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
    "**Stage 8. Close**",
    "- [ ] #76 and #82 decided from the taste round",
  ].join("\n");
  it("returns done and open items with their issue numbers", () => {
    const items = parseTracking(body);
    expect(items.map((i) => i.done)).toEqual([true, false, true, false]);
    expect(items.map((i) => i.issue)).toEqual([42, 36, null, 76]);
    expect(items[0].name).toBe("/plab-ship documentation map");
    expect(items[3].refs).toEqual([76, 82]);
    expect(items[3].stageNo).toBe(8);
  });
});

describe("buildPage", () => {
  const data = {
    rows: [{ rank: 1, title: "Hostile <script>alert(1)</script> & co", size: "S", area: "a<b", issue: 7, why: "Why \"quoted\" & 'single' <b>bold</b>" }],
    tracking: { number: 103, title: "Run <i>", items: parseTracking("**Stage 1. X**\n- [x] #7 Done <script>alert(2)</script>") },
    issues: [{ number: 7, title: "t", state: "CLOSED", closedAt: "2026-12-12T10:00:00Z", url: "https://github.com/x/y/issues/7" }],
    builtAt: "2026-12-12T12:00:00Z",
    commit: "abc1234",
    branch: "main",
  };
  // The last two words of running text are joined with a no-break space, so compare with plain spaces.
  const html = buildPage(data).replaceAll(" ", " ");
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
    expect(html).toContain("Closed 2026-12-12");
  });
});
