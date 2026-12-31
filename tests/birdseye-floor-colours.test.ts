import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../src/birdseye/renderer", () => ({ scene: { add() {}, remove() {} }, LIGHT_UNITS: 1, TUNE: {} })); // the real one needs a graphics card

// The floors of Bird's-eye are painted on a canvas, and a canvas quietly ignores a colour it cannot read: it keeps the colour before it. That is how every
// floor once lost its pattern (cobbles were painted in the colour of their joints). This canvas writes down each colour it is given, so a bad one fails here.
const COLOUR = /^(#[0-9a-f]{6}|rgb\(\d{1,3},\d{1,3},\d{1,3}\)|rgba\(\d{1,3},\d{1,3},\d{1,3},[\d.]+\))$/;
let used: string[] = [], bad: string[] = []; // the colour that is in force after each choice, and the choices the canvas ignored
const picture = (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
const pen = () => new Proxy({ fillStyle: "#000000" } as Record<string, unknown>, {
  get: (o, k: string) => (k === "getImageData" ? (_x: number, _y: number, w: number, h: number) => picture(w, h) : k === "createImageData" ? picture : k in o ? o[k] : () => undefined),
  set: (o, k: string, v) => {
    if (k !== "fillStyle") o[k] = v;
    else { if (COLOUR.test(String(v))) o[k] = v; else bad.push(String(v)); used.push(String(o[k])); }
    return true;
  },
});

describe("the colours of the Bird's-eye floors", () => {
  let build: typeof import("../src/birdseye/build"), data: typeof import("../src/birdseye/data"), paint: typeof import("../src/birdseye/materials");
  beforeAll(async () => {
    vi.stubGlobal("window", { matchMedia: () => null, addEventListener: () => {}, early: {} });
    vi.stubGlobal("location", { search: "", hash: "" });
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: pen }), getElementById: () => null, querySelector: () => null, documentElement: {}, body: { dataset: {} } });
    build = await import("../src/birdseye/build"); data = await import("../src/birdseye/data"); paint = await import("../src/birdseye/materials");
  });
  afterAll(() => { vi.unstubAllGlobals(); });

  it("are all colours a canvas can read, for every floor in every setting", () => {
    const floors = Object.keys(data.TERRAIN);
    expect(floors.length).toBeGreaterThan(20);
    used = []; bad = [];
    for (const settingId of Object.keys(data.SETTINGS)) {
      const cells = [floors.map((terrainId) => ({ terrainId }))];
      const level = { id: "l", elevation: 0, width: floors.length, height: 1, cells, edges: [], objects: [], lighting: { openEdges: true } };
      build.buildLevel({ settingId, levels: [level] }, level, data.SETTINGS[settingId]);
      expect(bad, settingId).toEqual([]);
    }
    expect(used.length).toBeGreaterThan(1000); // the floors really were painted
  });

  it("give the stones of a cobbled street another colour than their joints", () => {
    const stone = data.TERRAIN.cobblestone, joint = paint.mix(stone, "#000000", 0.38);
    used = []; paint.tex("cobble", stone, joint, 3, 3); // a size of its own, so the picture is painted now and not taken from the cache
    expect(used[0]).toBe(joint);
    expect(used.length).toBe(65);
    expect(used.slice(1)).not.toContain(joint);
    expect(new Set(used.slice(1)).size).toBeGreaterThan(10);
  });

  it("keep a floor without a pattern in one colour", () => {
    used = []; paint.tex("plain", "#74a25a", paint.mix("#74a25a", "#000000", 0.38), 3, 3);
    expect(new Set(used.slice(1))).toEqual(new Set(["#74a25a"]));
    expect(Object.keys(paint.FLOOR_KIND).sort()).toEqual(["cobblestone", "stone", "wood_planks"]);
  });

  it("mix a mixed colour again", () => {
    expect(paint.mix("rgb(100,50,0)", "#ffffff", 0)).toBe("rgb(100,50,0)");
    expect(paint.mix("#643200", paint.mix("#643200", "#000000", 0.5), 1)).toBe("rgb(50,25,0)");
  });
});
