import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { SETTINGS } from "../src/core";
import { sectionSource } from "./helpers/section-source";

// The Bird's-eye page (prototypes/spike3d/index.html) draws the overview in ink when the editor's style is Parchment (#99). It has no access to the
// editor's settings, so it carries each setting's paper and ink in a table of its own, PARCHMENT. This file keeps that table in step with
// legacy/01-model.js: a new setting fails here until its row is added, instead of showing the fallback paper in the 3D view.
const page = readFileSync(new URL("../prototypes/spike3d/index.html", import.meta.url), "utf8");
const render2d = sectionSource("Render2D");

/** The page's table: setting id to "paper" then "ink", each six hex digits with no #. */
function pageTable(): { rows: Record<string, string>; fallback: string } {
  const m = /const PARCHMENT = \{([^}]*)\}, PARCHMENT_DEFAULT = "([0-9a-f]{6})" \+ "([0-9a-f]{6})";/.exec(page);
  if (!m) throw new Error("the PARCHMENT table in prototypes/spike3d/index.html was not found");
  const rows: Record<string, string> = {};
  for (const r of m[1].split(",")) {
    const k = /^\s*([a-z_]+): "([0-9a-f]{12})"\s*$/.exec(r);
    if (!k) throw new Error("a PARCHMENT row does not read id: \"paperink\": " + r);
    rows[k[1]] = k[2];
  }
  return { rows, fallback: m[2] + m[3] };
}

describe("the Bird's-eye page's Parchment table", () => {
  const { rows, fallback } = pageTable();

  it("has one row for every setting in the editor", () => {
    const ids = SETTINGS.map((s) => s.settingId).sort();
    expect(Object.keys(rows).sort()).toEqual(ids);
  });

  for (const s of SETTINGS) {
    it("matches the editor's paper and ink for " + s.settingId, () => {
      expect(rows[s.settingId]).toBe((s.parchment.paper + s.parchment.ink).replace(/#/g, "").toLowerCase());
    });
  }

  it("falls back to the 2D Parchment style's own pair for any other setting", () => {
    // legacy/04-render2d.js: const p = s.parchment || { paper: "#e9dfc6", ink: "#33291f" }
    expect(render2d).toContain('s.parchment || { paper: "#e9dfc6", ink: "#33291f" }');
    expect(fallback).toBe("e9dfc633291f");
  });

  it("still has the Parchment style in the editor, and reads the style from the key the editor writes", () => {
    expect(render2d).toMatch(/\bparchment\b/);
    expect(page).toContain('localStorage.getItem("gridwalk.style")');
    expect(page).toContain('INK.style === "parchment"');
  });
});
