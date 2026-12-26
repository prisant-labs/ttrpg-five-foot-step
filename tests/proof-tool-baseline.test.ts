// The baseline word "main" of the A/B checks (scripts/fp-ab.cjs, b3d-ab.cjs, gen-ab.mjs) means origin/main, so that a local main that is behind
// cannot make a comparison use old code. A small repository in a temporary folder has exactly that: a local main one commit behind origin/main.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";

const { resolveBaseline } = createRequire(import.meta.url)("../scripts/lib/baseline-ref.cjs") as {
  resolveBaseline: (git: (args: string[]) => string, ref: string) => { name: string; sha: string };
};

let dir = "", behind = "", ahead = "";
const env = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.invalid" };
const git = (args: string[]) => execFileSync("git", args, { cwd: dir, env, encoding: "utf8", input: "", stdio: ["pipe", "pipe", "pipe"] });

beforeAll(() => {
  dir = fs.mkdtempSync(join(tmpdir(), "ffs-baseline-"));
  git(["init", "-q"]);
  const tree = git(["mktree"]).trim();
  behind = git(["commit-tree", tree, "-m", "one"]).trim();
  ahead = git(["commit-tree", tree, "-p", behind, "-m", "two"]).trim();
  git(["update-ref", "refs/heads/main", behind]);
  git(["update-ref", "refs/remotes/origin/main", ahead]);
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

it("reads origin/main for the word main, also when the local main is behind, and says so", () => {
  expect(resolveBaseline(git, "main")).toEqual({ name: "origin/main", sha: ahead });
});

it("takes any other name as it is, the local branch by its full name and a commit id included", () => {
  expect(resolveBaseline(git, "refs/heads/main")).toEqual({ name: "refs/heads/main", sha: behind });
  expect(resolveBaseline(git, behind)).toEqual({ name: behind, sha: behind });
  expect(() => resolveBaseline(git, "no-such-branch")).toThrow();
});

it("reads the local main where there is no origin/main", () => {
  git(["update-ref", "-d", "refs/remotes/origin/main"]);
  expect(resolveBaseline(git, "main")).toEqual({ name: "main", sha: behind });
});

it("is what each of the three checks asks", () => {
  for (const file of ["scripts/fp-ab.cjs", "scripts/b3d-ab.cjs", "scripts/gen-ab.mjs"]) {
    const text = fs.readFileSync(file, "utf8");
    expect(text, file).toContain("resolveBaseline((a) => git(...a).toString(), ");
    expect(text, file).toContain("lib/baseline-ref.cjs");
  }
});
