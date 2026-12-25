// Which commit a baseline name stands for in the A/B checks (scripts/fp-ab.cjs, b3d-ab.cjs and gen-ab.mjs). The word "main" means
// origin/main when this checkout has one: a local branch main that is behind would otherwise make a comparison use old code without a word.

/**
 * git(args) runs git in the repository, returns what it printed as text, and throws when git fails.
 * Returns { name, sha }: name is what was read, for the "baseline:" line. "refs/heads/main" still names the local branch.
 */
function resolveBaseline(git, ref) {
  if (ref === 'main') {
    try { return { name: 'origin/main', sha: git(['rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main^{commit}']).trim() }; }
    catch (e) { /* a repository with no remote-tracking branch: read the local main below */ }
  }
  return { name: ref, sha: git(['rev-parse', '--verify', ref + '^{commit}']).trim() };
}

module.exports = { resolveBaseline };
