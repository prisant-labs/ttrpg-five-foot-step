// Proof tool P7: scripts/check-deps.mjs (npm run check:deps), with dependency-cruiser behind it.
// The planted defects are made from the clean fixture, so a pass and a fail differ by one added file.
import { describe, it, expect, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const repo = path.resolve(__dirname, "..");
const script = path.join(repo, "scripts", "check-deps.mjs");
const clean = path.join(repo, "tests", "fixtures", "proof-tools", "deps", "clean");
const temps: string[] = [];

function copyFixture(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ffs-deps-"));
  temps.push(dir);
  fs.cpSync(clean, dir, { recursive: true });
  return dir;
}
function put(dir: string, file: string, body: string) {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), body);
}
function check(dir: string) {
  const r = spawnSync(process.execPath, [script, "--cwd", dir, "src"], { encoding: "utf8" });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
// The four editor modules and the imports between them that config/dependency-cruiser.cjs allows (EDITOR_CYCLES): the cycles stage R1.5 left in place.
const ALLOWED: Record<string, string[]> = {
  editor: ["raycaster", "ui"],
  raycaster: ["editor", "io"],
  ui: ["editor", "io", "raycaster"],
  io: ["editor", "raycaster", "ui"],
};
function putEditorCycles(dir: string, extra: Record<string, string[]> = {}) {
  for (const [mod, targets] of Object.entries(ALLOWED)) {
    const imports = [...targets, ...(extra[mod] ?? [])].map((t) => `import { ${t} } from "./${t}.js";`).join("\n");
    put(dir, `src/editor/${mod}.js`, `${imports}\nexport const ${mod} = () => [${[...targets, ...(extra[mod] ?? [])].join(", ")}];\n`);
  }
}
afterEach(() => { while (temps.length) fs.rmSync(temps.pop()!, { recursive: true, force: true }); });

describe("check:deps (P7)", { timeout: 30_000 }, () => {
  it("passes the clean fixture", () => {
    const r = check(clean);
    expect(r.out).toContain("check:deps passed");
    expect(r.code).toBe(0);
  });

  it("fails on an import from src/core/ into src/editor/, with rule core-not-to-editor", () => {
    const dir = copyFixture();
    put(dir, "src/core/plant.js", 'import { Editor } from "../editor/editor.js";\nexport const x = Editor;\n');
    const r = check(dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("core-not-to-editor");
  });

  it("fails on a new import cycle, with rule no-circular", () => {
    const dir = copyFixture();
    put(dir, "src/core/a.js", 'import { b } from "./b.js";\nexport const a = () => b;\n');
    put(dir, "src/core/b.js", 'import { a } from "./a.js";\nexport const b = () => a;\n');
    const r = check(dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("no-circular");
  });

  it("fails on an import of a file that does not exist, with rule not-to-unresolvable", () => {
    const dir = copyFixture();
    put(dir, "src/editor/plant.js", 'import { t } from "../core/nothing.js";\nexport const x = t;\n');
    const r = check(dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("not-to-unresolvable");
  });

  it("reports a .js file that imports a .ts file but does not fail (js-not-to-ts is a warning; see config/dependency-cruiser.cjs)", () => {
    const dir = copyFixture();
    put(dir, "src/core/typed.ts", "export const t: number = 1;\n");
    put(dir, "src/editor/plant.js", 'import { t } from "../core/typed";\nexport const x = t;\n');
    const r = check(dir);
    expect(r.out).toContain("js-not-to-ts");
    expect(r.code).toBe(0);
  });

  describe("the allowed cycles of the four editor modules (stage R1.5 S6)", () => {
    it("passes the four module cycles as they are", () => {
      const dir = copyFixture();
      putEditorCycles(dir);
      const r = check(dir);
      expect(r.out).toContain("check:deps passed");
      expect(r.code).toBe(0);
    });

    it("fails a cycle that passes through another file, here render2d.js, with rule no-circular", () => {
      const dir = copyFixture();
      putEditorCycles(dir);
      put(dir, "src/editor/render2d.js", 'import { editor } from "./editor.js";\nexport const render2d = () => editor;\n');
      put(dir, "src/editor/raycaster.js", 'import { editor } from "./editor.js";\nimport { io } from "./io.js";\nimport { render2d } from "./render2d.js";\nexport const raycaster = () => [editor, io, render2d];\n');
      const r = check(dir);
      expect(r.code).toBe(1);
      expect(r.out).toContain("error no-circular: src/editor/");
      expect(r.out).toContain("src/editor/render2d.js");
    });

    it("fails a cycle between a core file and an editor module, with rules core-not-to-editor and no-circular", () => {
      const dir = copyFixture();
      putEditorCycles(dir);
      put(dir, "src/core/model.js", 'import { editor } from "../editor/editor.js";\nexport const model = () => editor;\n');
      put(dir, "src/editor/editor.js", 'import { raycaster } from "./raycaster.js";\nimport { ui } from "./ui.js";\nimport { model } from "../core/model.js";\nexport const editor = () => [raycaster, ui, model];\n');
      const r = check(dir);
      expect(r.code).toBe(1);
      expect(r.out).toContain("core-not-to-editor");
      expect(r.out).toContain("no-circular:");
    });

    it("fails an import between two of the four that is not one of the four pairs (editor.js importing io.js), with rule no-circular-editor", () => {
      const dir = copyFixture();
      putEditorCycles(dir, { editor: ["io"] });
      const r = check(dir);
      expect(r.code).toBe(1);
      expect(r.out).toContain("no-circular-editor");
      expect(r.out).not.toContain("no-circular-raycaster");
    });

    it("fails raycaster.js importing ui.js, with rule no-circular-raycaster", () => {
      const dir = copyFixture();
      putEditorCycles(dir, { raycaster: ["ui"] });
      const r = check(dir);
      expect(r.code).toBe(1);
      expect(r.out).toContain("no-circular-raycaster");
    });
  });
});

// Stage R1.6 renames the editor modules from .js to .ts one at a time, and puts a .d.ts stand-in beside each module that is still a .js file.
// The allowed cycles (EDITOR_CYCLES) must keep their meaning for a renamed module, and an extensionless import must follow the .js or the .ts file, never the stand-in.
describe("check:deps (P7) while modules are renamed to .ts (stage R1.6)", { timeout: 30_000 }, () => {
  /** The four editor modules with extensionless imports (as the real ones write them), each written with the extension given for it. */
  function putCycles(dir: string, ext: Record<string, string>, extra: Record<string, string[]> = {}) {
    for (const [mod, targets] of Object.entries(ALLOWED)) {
      const all = [...targets, ...(extra[mod] ?? [])];
      put(dir, `src/editor/${mod}.${ext[mod]}`, `${all.map((t) => `import { ${t} } from "./${t}";`).join("\n")}\nexport const ${mod} = () => [${all.join(", ")}];\n`);
    }
  }
  const stub = (mod: string) => `export declare const ${mod}: () => unknown[];\n`;

  it("passes the four allowed cycles when some modules are .ts and a .d.ts stand-in sits beside each .js", () => {
    const dir = copyFixture();
    fs.rmSync(path.join(dir, "src/editor/editor.js"));
    putCycles(dir, { editor: "ts", raycaster: "js", ui: "js", io: "ts" });
    put(dir, "src/editor/raycaster.d.ts", stub("raycaster"));
    put(dir, "src/editor/ui.d.ts", stub("ui"));
    const r = check(dir);
    expect(r.out).toContain("check:deps passed");
    expect(r.code).toBe(0);
  });

  it("still fails editor.ts importing io (a cycle the list does not allow), with rule no-circular-editor", () => {
    const dir = copyFixture();
    fs.rmSync(path.join(dir, "src/editor/editor.js"));
    putCycles(dir, { editor: "ts", raycaster: "ts", ui: "ts", io: "ts" }, { editor: ["io"] });
    const r = check(dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("no-circular-editor");
  });

  it("still fails a cycle through render2d.ts, and names the .ts file", () => {
    const dir = copyFixture();
    fs.rmSync(path.join(dir, "src/editor/editor.js"));
    putCycles(dir, { editor: "ts", raycaster: "ts", ui: "ts", io: "ts" });
    put(dir, "src/editor/render2d.ts", 'import { editor } from "./editor";\nexport const render2d = () => editor;\n');
    put(dir, "src/editor/raycaster.ts", 'import { editor } from "./editor";\nimport { io } from "./io";\nimport { render2d } from "./render2d";\nexport const raycaster = () => [editor, io, render2d];\n');
    const r = check(dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("error no-circular: src/editor/");
    expect(r.out).toContain("src/editor/render2d.ts");
  });

  it("follows ./render2d to render2d.js, not to the render2d.d.ts stand-in beside it", () => {
    const dir = copyFixture();
    fs.rmSync(path.join(dir, "src/editor/editor.js"));
    putCycles(dir, { editor: "js", raycaster: "js", ui: "js", io: "js" });
    put(dir, "src/editor/render2d.js", 'import { editor } from "./editor";\nexport const render2d = () => editor;\n');
    put(dir, "src/editor/render2d.d.ts", stub("render2d"));
    put(dir, "src/editor/raycaster.js", 'import { editor } from "./editor";\nimport { io } from "./io";\nimport { render2d } from "./render2d";\nexport const raycaster = () => [editor, io, render2d];\n');
    const r = check(dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("src/editor/render2d.js");
    expect(r.out).not.toContain("render2d.d.ts");
  });
});

// Stage R1.7 L4, the platform guard: oxlint's no-restricted-globals and no-restricted-properties (config/oxlintrc.platform.json) run inside check:deps
// over src/ except src/platform/. Each browser call L1 to L3 moved behind the Platform interface fails when it is planted outside src/platform/, passes
// when it is planted inside it, and the uses that stay direct (view parameters, frame messages, window.claude.hot, pointer lock, the print preview) pass.
describe("check:deps (P7) platform guard (stage R1.7 L4)", { timeout: 30_000 }, () => {
  const BANNED: [string, string, string][] = [
    ["localStorage (bare)", 'export const x = localStorage.getItem("x");', "no-restricted-globals"],
    ["sessionStorage (bare)", 'export const x = sessionStorage.getItem("x");', "no-restricted-globals"],
    ["FileReader", "export const x = new FileReader();", "no-restricted-globals"],
    ["open (bare window.open)", 'export const x = open("a", "b");', "no-restricted-globals"],
    ["showOpenFilePicker", "export const x = showOpenFilePicker();", "no-restricted-globals"],
    ["window.localStorage", 'export const x = window.localStorage.getItem("x");', "no-restricted-properties"],
    ["window.sessionStorage", 'export const x = window.sessionStorage.length;', "no-restricted-properties"],
    ["globalThis.localStorage", 'export const x = globalThis.localStorage.length;', "no-restricted-properties"],
    ["window.open", 'export const x = window.open("a", "b");', "no-restricted-properties"],
    ["navigator.clipboard", 'export const x = navigator.clipboard.writeText("t");', "no-restricted-properties"],
    ["window.navigator.clipboard", 'export const x = window.navigator.clipboard.writeText("t");', "no-restricted-properties"],
    ["navigator.onLine", "export const x = navigator.onLine;", "no-restricted-properties"],
    ["window.navigator.onLine", "export const x = window.navigator.onLine;", "no-restricted-properties"],
    ["location.hash", "export const x = location.hash;", "no-restricted-properties"],
    ["window.location.hash", "export const x = window.location.hash;", "no-restricted-properties"],
    ["history.replaceState", 'history.replaceState(null, "", "/");', "no-restricted-properties"],
    ["history.pushState", 'history.pushState(null, "", "/");', "no-restricted-properties"],
    ["window.history.replaceState", 'window.history.replaceState(null, "", "/");', "no-restricted-properties"],
    ["a download link", 'const a = document.createElement("a"); a.download = "map.json"; export const x = a;', "no-restricted-properties"],
    ["self.location.hash", "export const x = self.location.hash;", "no-restricted-properties"],
    ["globalThis.location.hash", "export const x = globalThis.location.hash;", "no-restricted-properties"],
    ["document.location.hash", "export const x = document.location.hash;", "no-restricted-properties"],
    ["self.navigator.clipboard", 'export const x = self.navigator.clipboard.writeText("t");', "no-restricted-properties"],
    ["globalThis.navigator.clipboard", 'export const x = globalThis.navigator.clipboard.writeText("t");', "no-restricted-properties"],
    ["new window.FileReader()", "export const x = new window.FileReader();", "no-restricted-properties"],
    ["new globalThis.FileReader()", "export const x = new globalThis.FileReader();", "no-restricted-properties"],
    ["new self.FileReader()", "export const x = new self.FileReader();", "no-restricted-properties"],
    ["window.showOpenFilePicker", "export const x = window.showOpenFilePicker();", "no-restricted-properties"],
    ["globalThis.showOpenFilePicker", "export const x = globalThis.showOpenFilePicker();", "no-restricted-properties"],
    ["addEventListener hashchange", 'addEventListener("hashchange", () => {});', "platform-guard"],
    ["window.addEventListener hashchange", 'window.addEventListener("hashchange", () => {});', "platform-guard"],
    ["addEventListener online", 'addEventListener("online", () => {});', "platform-guard"],
    ["addEventListener offline", "window.addEventListener('offline', () => {});", "platform-guard"],
    ["addEventListener fullscreenchange", 'document.addEventListener("fullscreenchange", () => {});', "platform-guard"],
    ["requestFullscreen", 'document.body.requestFullscreen();', "no-restricted-properties"],
    ["document.exitFullscreen", 'document.exitFullscreen();', "no-restricted-properties"],
    ["document.fullscreenElement", 'export const x = document.fullscreenElement;', "no-restricted-properties"],
    ["document.onfullscreenchange", 'document.onfullscreenchange = () => {};', "no-restricted-properties"],
    ["setAttribute download", 'export const x = document.createElement("a"); x.setAttribute("download", "map.json");', "platform-guard"],
    ["a disable-next-line comment naming no-restricted-globals", '// oxlint-disable-next-line no-restricted-globals\nexport const x = localStorage.getItem("x");', "no exemption"],
    ["a bare oxlint-disable block comment", '/* oxlint-disable */\nexport const x = localStorage.getItem("x");', "no exemption"],
    ["an eslint-disable-next-line comment naming no rule", '// eslint-disable-next-line\nexport const x = localStorage.getItem("x");', "no exemption"],
    ["an eslint-disable comment naming no-restricted-properties", '/* eslint-disable no-restricted-properties */\nexport const x = 1;', "no exemption"],
  ];
  for (const [name, code, rule] of BANNED) {
    it("fails " + name + " outside src/platform/, with rule " + rule + ", and names src/platform/", () => {
      const dir = copyFixture();
      put(dir, "src/editor/plant.js", code + "\n");
      const r = check(dir);
      expect(r.code).toBe(1);
      expect(r.out).toContain(rule);
      expect(r.out).toContain("src/editor/plant.js");
      expect(r.out).toContain("src/platform/");
    });
  }
  it("passes every banned use inside src/platform/", () => {
    const dir = copyFixture();
    BANNED.forEach(([, code], i) => put(dir, `src/platform/adapter${i}.js`, code + "\n"));
    const r = check(dir);
    expect(r.out).toContain("check:deps passed");
    expect(r.code).toBe(0);
  });
  it("passes the uses that stay direct: view parameters, frame messages, window.claude.hot, pointer lock on the canvas, the print preview, a local open()", () => {
    const dir = copyFixture();
    put(dir, "src/editor/direct.js", [
      'export const view = new URLSearchParams(location.search).get("ink");',
      'export const same = location.origin + location.pathname;',
      'export function tell(win) { win.postMessage({ type: "x" }, location.origin); }',
      'window.addEventListener("message", (ev) => { if (ev.source === window.parent) tell(ev.source); });',
      'export const hot = (window.claude && window.claude.hot) || null;',
      'export const lock = (canvas) => canvas.requestPointerLock();',
      'export const preview = (blob) => URL.createObjectURL(blob);',
      'export const ua = navigator.userAgent;',
      'export function local(open) { return open(1); }',
      'export const state = { clipboard: 1, hash: "abc" }; export const c = state.clipboard + state.hash;',
    ].join("\n") + "\n");
    const r = check(dir);
    expect(r.out).toContain("check:deps passed");
    expect(r.code).toBe(0);
  });
  it("passes a disable comment that names another rule, and an object key named download", () => {
    const dir = copyFixture();
    put(dir, "src/editor/other.js", '// oxlint-disable-next-line no-unused-vars\nexport const x = { download: 1, online: 2 };\n');
    const r = check(dir);
    expect(r.out).toContain("check:deps passed");
    expect(r.code).toBe(0);
  });
  it("labels a parse error as an oxlint error, not as a platform-guard hit", () => {
    const dir = copyFixture();
    put(dir, "src/editor/broken.js", "export const x = {;\n");
    const r = check(dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("error oxlint");
    expect(r.out).not.toContain("error platform-guard");
  });
  it("still fails an import rule and the guard together in one run, so both are reported", () => {
    const dir = copyFixture();
    put(dir, "src/core/plant.js", 'import { Editor } from "../editor/editor.js";\nexport const x = Editor;\n');
    put(dir, "src/editor/plant.js", 'export const x = localStorage.length;\n');
    const r = check(dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("core-not-to-editor");
    expect(r.out).toContain("no-restricted-globals");
  });
});

// Stage R1.9 X7 (review): the worker guard of src/editor/fp-render.ts and fp-shared.ts (config/oxlintrc.worker.json, run by check:deps) refuses the
// page-only globals bare, through globalThis, self, window and frames, and through a cast. Each plant is one line added to a clean fp-render.ts.
describe("check:deps (P7) worker guard (stage R1.9 X7)", { timeout: 30_000 }, () => {
  const PLANTS: [string, string][] = [
    ["globalThis.document", "export const x = globalThis.document;"],
    ["(self as any).document", "export const x = (self as any).document;"],
    ["devicePixelRatio", "export const x = devicePixelRatio;"],
    ["getComputedStyle", "export const x = getComputedStyle;"],
    ["HTMLCanvasElement", "export const x = HTMLCanvasElement;"],
    ["window.matchMedia", "export const x = window.matchMedia;"],
    ["frames.alert", "export const x = frames.alert;"],
    ["document (bare)", "export const x = document;"],
  ];
  function withRender(body: string, extra?: (dir: string) => void) {
    const dir = copyFixture();
    put(dir, "src/editor/fp-render.ts", body + "\n");
    extra?.(dir);
    return dir;
  }
  it("passes a clean fp-render.ts", () => {
    const r = check(withRender("export const x = 1;"));
    expect(r.out).toContain("check:deps passed");
    expect(r.code).toBe(0);
  });
  for (const [name, code] of PLANTS) {
    it("fails on " + name + " in fp-render.ts, with rule fp-render-worker-safe", () => {
      const r = check(withRender(code));
      expect(r.code).toBe(1);
      expect(r.out).toContain("fp-render-worker-safe");
      expect(r.out).toContain("src/editor/fp-render.ts");
    });
  }
  it("fails on the same plant in fp-shared.ts", () => {
    const dir = copyFixture();
    put(dir, "src/editor/fp-shared.ts", "export const x = globalThis.document;\n");
    const r = check(dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("fp-render-worker-safe");
  });
  it("fails on a disable comment in fp-render.ts", () => {
    const r = check(withRender("// oxlint-disable-next-line no-restricted-globals\nexport const x = document;"));
    expect(r.code).toBe(1);
    expect(r.out).toContain("no exemption");
  });
  it("does NOT fail a call into Render2D: the guard cannot see it, so the worker step must move rgbOf and mix into a colour module", () => {
    // A property rule on Render2D would also refuse Render2D.rgbOf and Render2D.mix, which render() needs. So this passes, on purpose.
    // docs/ARCHITECTURE.md ("First person in a worker") says so. If this starts failing, the colour module has landed: change the test to expect a failure.
    const dir = withRender('import { Render2D } from "./render2d";\nexport const x = Render2D.renderToCanvas();', (d) =>
      put(d, "src/editor/render2d.ts", "export const Render2D = { rgbOf: () => 0, mix: () => 0, renderToCanvas: () => 0 };\n"));
    const r = check(dir);
    expect(r.out).toContain("check:deps passed");
    expect(r.code).toBe(0);
  });
});

// dependency-cruiser can end with status 0 after reading nothing: on a busy computer it once could not load TypeScript, reported 0 modules and the check passed.
// Each case preloads a few lines that act only inside the dependency-cruiser process, so node_modules is not touched.
describe("check:deps (P7) when dependency-cruiser reads nothing", { timeout: 30_000 }, () => {
  const HIDE_TYPESCRIPT = [
    'const Module = require("node:module");',
    "const real = Module._resolveFilename;",
    "Module._resolveFilename = function (request, ...rest) {",
    '  if (/^typescript(\\/|$)/.test(request)) throw new Error("hidden by the test: " + request);',
    "  return real.call(this, request, ...rest);",
    "};",
  ].join("\n");
  const answer = (text: string) => `process.stdout.write(${JSON.stringify(text)});\nprocess.exit(0);`;

  function checkWith(files: Record<string, string>, inCruiser?: string) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ffs-deps-"));
    temps.push(dir);
    for (const [file, body] of Object.entries(files)) put(dir, file, body);
    const env = { ...process.env };
    if (inCruiser) {
      put(dir, "preload.cjs", `if (/dependency-cruiser\\.mjs$/.test(process.argv[1] || "")) {\n${inCruiser}\n}\n`);
      const preload = path.join(dir, "preload.cjs").split(path.sep).join("/");
      env.NODE_OPTIONS = `${env.NODE_OPTIONS ?? ""} --require "${preload}"`;
    }
    const r = spawnSync(process.execPath, [script, "--cwd", dir, "src"], { encoding: "utf8", env });
    return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
  }
  const TYPED = { "src/core/a.ts": "export const a: number = 1;\n", "src/core/b.ts": 'import { a } from "./a";\nexport const b: number = a;\n' };

  function expectDidNotRun(r: { code: number | null; out: string }) {
    expect(r.out).not.toContain("check:deps passed");
    expect(r.out).toContain("Nothing was checked");
    expect(r.code).toBe(2);
  }

  it("exits 2 when TypeScript cannot be loaded and so no .ts file is read", () => {
    const r = checkWith(TYPED, HIDE_TYPESCRIPT);
    expect(r.out).toContain("0 modules");
    expect(r.out).toContain("missing-tsc-transpiler");
    expect(r.out).toContain("run it again"); // the one case where that can help
    expectDidNotRun(r);
  });

  it("counts the files of src/platform/ as files that should have been read", () => {
    expectDidNotRun(checkWith({ "src/platform/types.ts": "export const t: number = 1;\n" }, HIDE_TYPESCRIPT));
  });

  it("exits 2 when the summary line is worded in another way, so the count cannot be read", () => {
    expectDidNotRun(checkWith(TYPED, answer("no dependency violations found (2 files, 1 import checked)\n")));
  });

  it("exits 2 when dependency-cruiser ends well and says nothing", () => {
    expectDidNotRun(checkWith(TYPED, answer("")));
  });

  it("passes a folder that holds no module file, where 0 modules is right", () => {
    const r = checkWith({ "src/notes.md": "nothing to read here\n" });
    expect(r.out).toContain("0 modules");
    expect(r.out).toContain("check:deps passed");
    expect(r.code).toBe(0);
  });
});

// The town core (src/town/core/) is the data of the town editor. It may import only its own folder (rule town-core-is-headless in
// config/dependency-cruiser.cjs), and may not use the page, the network, the clock or Math.random (config/oxlintrc.town.json). Each plant is one
// file added to the clean fixture, so the only difference between a pass and a fail is that file.
describe("check:deps (P7) town core guard", { timeout: 30_000 }, () => {
  function withTown(body: string) {
    const dir = copyFixture();
    put(dir, "src/editor/thing.ts", "export const thing = 1;\n");
    put(dir, "src/birdseye/thing.ts", "export const thing = 1;\n");
    put(dir, "src/platform/thing.ts", "export const thing = 1;\n");
    put(dir, "src/core/thing.ts", "export const thing = 1;\n");
    put(dir, "src/town/draw/thing.ts", "export const thing = 1;\n");
    put(dir, "src/town/core/other.ts", "export const other = 1;\n");
    put(dir, "src/town/core/plant.ts", body + "\n");
    return check(dir);
  }
  it("passes a town core file that imports only its own folder, and a comment or a value that says document", () => {
    const r = withTown('import { other } from "./other";\n// The town document.\nexport const x = { document: other, window: 2 };\nexport const y = x.document + x.window;');
    expect(r.out).toContain("check:deps passed");
    expect(r.code).toBe(0);
  });
  const IMPORTS: [string, string][] = [
    ["src/editor/", "../../editor/thing"],
    ["src/birdseye/", "../../birdseye/thing"],
    ["src/platform/", "../../platform/thing"],
    ["src/core/", "../../core/thing"],
    ["another town folder", "../draw/thing"],
    ["an npm package", "three"],
    ["a Node module", "node:fs"],
  ];
  for (const [what, from] of IMPORTS) {
    it("fails on an import from src/town/core/ of " + what + ", with rule town-core-is-headless", () => {
      const r = withTown('import * as thing from "' + from + '";\nexport const x = thing;');
      expect(r.code).toBe(1);
      expect(r.out).toContain("error town-core-is-headless: src/town/core/plant.ts");
    });
  }
  it("passes arithmetic, and a variable of its own that shares a name with a global", () => {
    const r = withTown("export const x = (top: number) => Math.sin(top) + Math.floor(Math.hypot(top, 1));");
    expect(r.out).toContain("check:deps passed");
    expect(r.code).toBe(0);
  });
  const PLANTS: [string, string][] = [
    ["document", "export const x = document;"],
    ["window", "export const x = window;"],
    ["globalThis.document", "export const x = globalThis.document;"],
    ["self.window", "export const x = self.window;"],
    ["window.document", "export const x = window.document;"],
    ["top.document", "export const x = (top as any).document;"],
    ["globalThis", "export const x = (globalThis as any).navigator;"],
    ["navigator", "export const x = navigator.userAgent;"],
    ["Image", "export const x = new Image();"],
    ["a canvas element", "export const x = (c: unknown) => c instanceof HTMLCanvasElement;"],
    ["requestAnimationFrame", "export const x = requestAnimationFrame;"],
    ["fetch", 'export const x = () => fetch("https://example.org");'],
    ["Math.random", "export const x = Math.random();"],
    ["random taken out of Math", "export const { random: x } = Math;"],
    ["Date.now", "export const x = Date.now();"],
    ["new Date", "export const x = new Date();"],
    ["performance", "export const x = performance.now();"],
    ["crypto", "export const x = crypto.randomUUID();"],
    ["a timer", "export const x = () => setTimeout(() => 1, 1);"],
  ];
  for (const [name, code] of PLANTS) {
    it("fails on " + name + " in src/town/core/, with rule town-core-is-headless", () => {
      const r = withTown(code);
      expect(r.code).toBe(1);
      expect(r.out).toContain("error town-core-is-headless");
      expect(r.out).toContain("src/town/core/plant.ts");
    });
  }
  // the generator (src/town/generate/) may also import the core, and keeps to the same globals
  function withGenerator(body: string) {
    const dir = copyFixture();
    for (const f of ["src/editor/thing.ts", "src/town/draw/thing.ts", "src/town/core/thing.ts", "src/town/generate/thing.ts"]) put(dir, f, "export const thing = 1;\n");
    put(dir, "src/town/generate/plant.ts", body + "\n");
    return check(dir);
  }
  it("passes a generator file that imports the town core and its own folder", () => {
    const r = withGenerator('import { thing } from "../core/thing";\nimport { thing as own } from "./thing";\nexport const x = thing + own;');
    expect(r.out).toContain("check:deps passed");
    expect(r.code).toBe(0);
  });
  for (const [what, from] of [["the drawing code", "../draw/thing"], ["src/editor/", "../../editor/thing"], ["an npm package", "three"], ["a Node module", "node:crypto"]]) {
    it("fails on an import from src/town/generate/ of " + what + ", with rule town-generate-is-headless", () => {
      const r = withGenerator('import * as thing from "' + from + '";\nexport const x = thing;');
      expect(r.code).toBe(1);
      expect(r.out).toContain("error town-generate-is-headless: src/town/generate/plant.ts");
    });
  }
  for (const [name, code] of PLANTS.filter(([n]) => ["document", "fetch", "Math.random", "Date.now"].includes(n))) {
    it("fails on " + name + " in src/town/generate/", () => {
      const r = withGenerator(code);
      expect(r.code).toBe(1);
      expect(r.out).toContain("src/town/generate/plant.ts");
    });
  }
  // the battle maps of buildings (src/town/interiors/) may read the battle map core's model and types as well, and nothing else of it
  function withInteriors(body: string) {
    const dir = copyFixture();
    for (const f of ["src/editor/thing.ts", "src/town/core/thing.ts", "src/core/types.ts", "src/core/generators.ts"]) put(dir, f, "export const thing = 1;\n");
    put(dir, "src/town/interiors/plant.ts", body + "\n");
    return check(dir);
  }
  it("lets src/town/interiors/ import the town core and the types of src/core/", () => {
    const r = withInteriors('import { thing } from "../core/thing";\nimport { thing as other } from "../../core/types";\nexport const x = thing + other;');
    expect(r.out).toContain("check:deps passed");
    expect(r.code).toBe(0);
  });
  it.each([["the generators", 'import * as thing from "../../core/generators";\nexport const x = thing;', "error town-interiors-is-headless: src/town/interiors/plant.ts"], ["src/editor/", 'import * as thing from "../../editor/thing";\nexport const x = thing;', "error town-interiors-is-headless: src/town/interiors/plant.ts"],
    ["Math.random", "export const x = Math.random();", "src/town/interiors/plant.ts"], ["document", "export const x = document.title;", "src/town/interiors/plant.ts"]])("refuses %s in src/town/interiors/", (_what, body, says) => {
    const r = withInteriors(body);
    expect(r.code).toBe(1);
    expect(r.out).toContain(says);
  });
  it("fails when the town core imports the generator", () => {
    const dir = copyFixture();
    put(dir, "src/town/generate/thing.ts", "export const thing = 1;\n");
    put(dir, "src/town/core/plant.ts", 'export { thing } from "../generate/thing";\n');
    const r = check(dir);
    expect(r.code).toBe(1);
    expect(r.out).toContain("error town-core-is-headless: src/town/core/plant.ts");
  });
  it("leaves document and window alone outside src/town/core/ and src/town/generate/", () => {
    const dir = copyFixture();
    put(dir, "src/town/interface.ts", "export const x = document.title + window.name;\n");
    const r = check(dir);
    expect(r.out).toContain("check:deps passed");
    expect(r.code).toBe(0);
  });
});

// The town's drawing code (src/town/draw/) may import the town core and its own folder, and nothing else (rule town-draw-imports-town-core-only in
// config/dependency-cruiser.cjs). It draws on the browser's canvas, so the page globals that the town core may not touch are allowed here.
describe("check:deps (P7) town drawing guard", { timeout: 30_000 }, () => {
  function withDraw(body: string) {
    const dir = copyFixture();
    for (const f of ["src/editor/thing.ts", "src/birdseye/thing.ts", "src/platform/thing.ts", "src/core/thing.ts", "src/town/thing.ts", "src/town/ui/thing.ts", "src/town/core/thing.ts", "src/town/draw/thing.ts"]) put(dir, f, "export const thing = 1;\n");
    put(dir, "src/town/draw/plant.ts", body + "\n");
    return check(dir);
  }
  it("passes a drawing file that imports the town core and its own folder, and uses the canvas", () => {
    const r = withDraw('import { thing } from "../core/thing";\nimport { thing as own } from "./thing";\nexport const x = () => [thing, own, new OffscreenCanvas(1, 1), document.createElement("canvas"), requestAnimationFrame];');
    expect(r.out).toContain("check:deps passed");
    expect(r.code).toBe(0);
  });
  const IMPORTS: [string, string][] = [
    ["src/editor/", "../../editor/thing"],
    ["src/birdseye/", "../../birdseye/thing"],
    ["src/platform/", "../../platform/thing"],
    ["src/core/", "../../core/thing"],
    ["a file of src/town/ itself", "../thing"],
    ["another town folder", "../ui/thing"],
    ["an npm package", "three"],
    ["a Node module", "node:fs"],
  ];
  for (const [what, from] of IMPORTS) {
    it("fails on an import from src/town/draw/ of " + what + ", with rule town-draw-imports-town-core-only", () => {
      const r = withDraw('import * as thing from "' + from + '";\nexport const x = thing;');
      expect(r.code).toBe(1);
      expect(r.out).toContain("error town-draw-imports-town-core-only: src/town/draw/plant.ts");
    });
  }
  it("fails on a type that is imported from another folder", () => {
    const r = withDraw('import type { thing } from "../../editor/thing";\nexport type X = typeof thing;');
    expect(r.code).toBe(1);
    expect(r.out).toContain("error town-draw-imports-town-core-only: src/town/draw/plant.ts");
  });
});
