// The browser suite is split into shards in CI, and runs against one build (FFS_E2E_TARGET=vite). These checks need no browser:
// `--list` prints the scripts a run would start. Every script must run exactly once per shard set.
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const TARGETS = ["vite"] as const;

const list = (target: string | undefined, ...args: string[]) =>
  execFileSync(process.execPath, ["e2e/run-suite.cjs", "chromium", ...args, "--list"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, ...(target ? { FFS_E2E_TARGET: target } : { FFS_E2E_TARGET: "" }) },
  })
    .split(/\r?\n/)
    .filter(Boolean);

// The SCRIPTS array as written in the file, so the test does not depend on the runner's own filtering.
const source = fs.readFileSync("e2e/run-suite.cjs", "utf8");
const block = /const SCRIPTS = \[([\s\S]*?)\n\];/.exec(source)![1];
const declared = [...block.matchAll(/^\s*'([^']+)',/gm)].map((m) => m[1]);

describe("run-suite shards", () => {
  it("lists the whole SCRIPTS list in order with no shard, and no target means the Vite build", () => {
    expect(declared.length).toBeGreaterThan(20);
    expect(list(undefined)).toEqual(declared);
  });

  it("names every script file of e2e/ that a run starts, and each file exists", () => {
    expect(new Set(declared).size).toBe(declared.length);
    for (const s of declared) expect(fs.existsSync("e2e/" + s), s).toBe(true);
    expect(declared).toContain("editor-fingerprints.cjs");
  });

  it("ends no browser script inside finally, where an error would be lost and the run would count as passed", () => {
    for (const s of fs.readdirSync("e2e").filter((f) => f.endsWith(".cjs"))) expect(/\}\s*finally\s*\{[^}]*process\.exit/.test(fs.readFileSync("e2e/" + s, "utf8")), s).toBe(false);
  });

  for (const target of TARGETS) {
    it(`target ${target}: the whole list in order with no shard`, () => {
      expect(list(target)).toEqual(declared);
    });
    for (let count = 1; count <= 5; count++) {
      it(`target ${target}: ${count} shard(s) together run every script exactly once, none empty`, () => {
        const parts = Array.from({ length: count }, (_, i) => list(target, "--shard", `${i + 1}/${count}`));
        for (const part of parts) expect(part.length).toBeGreaterThan(0);
        const all = parts.flat();
        expect(all.length).toBe(declared.length);
        expect([...all].sort()).toEqual([...declared].sort());
      });
    }
  }

  it("rejects a bad shard", () => {
    expect(() => execFileSync(process.execPath, ["e2e/run-suite.cjs", "chromium", "--shard", "3/2", "--list"], { stdio: "pipe" })).toThrow();
  });

  it("builds with Vite in its first step, and has no one-file build", () => {
    expect(source).toContain("const steps = ['build'];");
    expect(source).not.toContain('build-legacy');
    expect(fs.readFileSync("e2e/serve.cjs", "utf8")).toContain("process.env.FFS_E2E_TARGET || 'vite'");
    expect(fs.readFileSync("e2e/browser.cjs", "utf8")).toContain("require('./serve.cjs').target()");
  });

  it("no browser script opens a file: page, and the file-address exceptions are gone", () => {
    const browser = fs.readFileSync("e2e/browser.cjs", "utf8");
    expect(browser).toContain("const FILE_EXCEPTIONS = {};");
    expect(browser).not.toContain("gotoFile");
    for (const s of fs.readdirSync("e2e").filter((n) => /\.(cjs|mjs)$/.test(n))) {
      const text = fs.readFileSync("e2e/" + s, "utf8");
      // The shared helper and its guard test name gotoFile and pathToFileURL, to refuse and to test the refusal. No other script may use either.
      if (s !== "editor-file-guard.cjs" && s !== "browser.cjs") expect(text, s).not.toMatch(/gotoFile|pathToFileURL/);
      expect(text, s).not.toMatch(/Run \`npm run build-legacy\` first/);
    }
  });

  it("rejects a target that is not vite, the one-file build included", () => {
    expect(() => list("webpack")).toThrow();
    expect(() => list("legacy")).toThrow();
  });
});

// The workflow writes Chromium's shard count in four places. A matrix shorter than the count would pass while running only part of the list.
describe("e2e.yml Chromium shards", () => {
  it("runs five shards, and the job name, E2E_SHARD and the step name say the same count", () => {
    const workflow = fs.readFileSync(".github/workflows/e2e.yml", "utf8");
    const job = /\n  chromium:\n([\s\S]*?)\n  [\w-]+:\n/.exec(workflow)![1];
    const matrix = /\n {8}shard: \[([\d, ]+)\]/.exec(job)![1].split(",").map(Number);
    expect(matrix).toEqual([1, 2, 3, 4, 5]);
    const counts = [...job.matchAll(/\$\{\{ matrix\.shard \}\}\/(\d+)/g)].map((m) => Number(m[1]));
    expect(counts).toEqual([5, 5, 5]);
    expect(job).toContain("name: e2e-out-chromium-${{ matrix.shard }}\n"); // one name for all shards would keep only the last one's pictures
  });
});

// Firefox and WebKit write their shards out row by row. A missing row, or one row with another count, would leave scripts unrun and still pass.
describe("e2e.yml Firefox and WebKit shards", () => {
  const workflow = fs.readFileSync(".github/workflows/e2e.yml", "utf8");
  const rows = [...workflow.matchAll(/- \{ browser: (\w+), shard: (\d+), shards: (\d+), artifact: ([\w-]+) \}/g)].map((m) => ({ browser: m[1], shard: Number(m[2]), shards: Number(m[3]), artifact: m[4] }));

  for (const [browser, count] of [["firefox", 3], ["webkit", 4]] as const) {
    it(`${browser} has each of its ${count} shards once, under its own artifact name`, () => {
      const mine = rows.filter((r) => r.browser === browser);
      expect(mine.map((r) => r.shard)).toEqual(Array.from({ length: count }, (_, i) => i + 1));
      for (const r of mine) expect(r.shards).toBe(count);
      for (const r of mine) expect(r.artifact).toBe(`e2e-out-${browser}-${r.shard}`);
    });
  }
});
