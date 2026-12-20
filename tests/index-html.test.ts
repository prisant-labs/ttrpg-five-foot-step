// index.html is the page Vite builds the phase 1 editor from (stage R1.3, F2). It must stay equal to legacy/head.html, byte for byte, up to the
// script opener that only the one-file build needs. These tests fail on any other difference, so the two builds cannot drift apart in their markup.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { joinedSections, sectionFiles } from "../scripts/vite-sections.mjs";

const read = (f: string) => fs.readFileSync(f, "utf8");
const OPENER = '<script>\n(() => {\n"use strict";\n'; // the last three lines of legacy/head.html
const MODULE_TAG = '<script type="module" src="/src/editor/entry.js"></script>\n';
// The tail of index.html is legacy/foot.html without its first line, the "</script>" that closes the inline editor script.
const tail = () => {
  const foot = read("legacy/foot.html");
  expect(foot.startsWith("</script>\n")).toBe(true);
  return foot.slice("</script>\n".length);
};

describe("index.html", () => {
  const head = read("legacy/head.html");
  const index = read("index.html");

  it("legacy/head.html ends with the three opener lines, once", () => {
    expect(head.endsWith(OPENER)).toBe(true);
    expect(head.split(OPENER).length).toBe(2);
  });

  it("holds exactly one module script tag, then the tail of legacy/foot.html", () => {
    expect(index.split("<script").length - 1).toBe(1);
    expect(index.endsWith(MODULE_TAG + tail())).toBe(true);
  });

  it("is equal to legacy/head.html above its last three lines, byte for byte", () => {
    const above = head.slice(0, head.length - OPENER.length);
    const aboveInIndex = index.slice(0, index.indexOf(MODULE_TAG));
    expect(aboveInIndex.length).toBe(above.length);
    expect(aboveInIndex === above).toBe(true);
  });
});

describe("the joined sections", () => {
  it("name the nine files of the cat line of scripts/build-legacy.sh, in its order", () => {
    const cat = read("scripts/build-legacy.sh").split("\n").find((l) => l.startsWith("cat "))!;
    expect(sectionFiles()).toEqual(cat.split(/\s+/).filter((t) => /^legacy\/\d[\w-]*\.js$/.test(t)));
    expect(sectionFiles().length).toBe(9);
  });

  it("are the opener lines of head.html followed by the nine files, as the one-file build joins them", () => {
    const head = read("legacy/head.html");
    const opener = head.slice(head.length - '(() => {\n"use strict";\n'.length);
    expect(joinedSections()).toBe(opener + sectionFiles().map(read).join(""));
  });
});
