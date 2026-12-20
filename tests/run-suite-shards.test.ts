// The browser suite is split into shards in CI, and runs against two builds (FFS_E2E_TARGET=legacy|vite). These checks need no browser:
// `--list` prints the scripts a run would start. Every script must run exactly once per target and shard set.
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const TARGETS = ["legacy", "vite"] as const;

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
  it("lists the whole SCRIPTS list in order with no shard, and no target means legacy", () => {
    expect(declared.length).toBeGreaterThan(20);
    expect(list(undefined)).toEqual(declared);
  });

  it("names every script file of e2e/ that a run starts, and each file exists", () => {
    expect(new Set(declared).size).toBe(declared.length);
    for (const s of declared) expect(fs.existsSync("e2e/" + s), s).toBe(true);
    expect(declared).toContain("editor-fingerprints.cjs");
  });

  for (const target of TARGETS) {
    it(`target ${target}: the whole list in order with no shard`, () => {
      expect(list(target)).toEqual(declared);
    });
    for (let count = 1; count <= 4; count++) {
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

  it("rejects a target that is neither legacy nor vite", () => {
    expect(() => list("webpack")).toThrow();
  });
});
