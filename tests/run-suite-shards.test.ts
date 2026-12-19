// The browser suite is split into shards in CI. These checks need no browser: `--list` prints the scripts a run would start.
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const list = (...args: string[]) =>
  execFileSync(process.execPath, ["e2e/run-suite.cjs", "chromium", ...args, "--list"], { encoding: "utf8" })
    .split(/\r?\n/)
    .filter(Boolean);

// The SCRIPTS array as written in the file, so the test does not depend on the runner's own filtering.
const source = fs.readFileSync("e2e/run-suite.cjs", "utf8");
const block = /const SCRIPTS = \[([\s\S]*?)\n\];/.exec(source)![1];
const declared = [...block.matchAll(/^\s*'([^']+)',/gm)].map((m) => m[1]);

describe("run-suite shards", () => {
  it("lists the whole SCRIPTS list in order with no shard", () => {
    expect(declared.length).toBeGreaterThan(20);
    expect(list()).toEqual(declared);
  });

  for (let count = 1; count <= 4; count++) {
    it(`${count} shard(s) together run every script exactly once, none empty`, () => {
      const parts = Array.from({ length: count }, (_, i) => list("--shard", `${i + 1}/${count}`));
      for (const part of parts) expect(part.length).toBeGreaterThan(0);
      const all = parts.flat();
      expect(all.length).toBe(declared.length);
      expect([...all].sort()).toEqual([...declared].sort());
    });
  }

  it("rejects a bad shard", () => {
    expect(() => execFileSync(process.execPath, ["e2e/run-suite.cjs", "chromium", "--shard", "3/2", "--list"], { stdio: "pipe" })).toThrow();
  });
});
