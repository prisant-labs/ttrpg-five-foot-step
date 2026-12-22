# R1.10 (CI guards): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

> **Corrected at the go on 2026-12-19.** Rows GO-16 and GO-19 of [the amendments](amendments-2026-12-18.md) changed this file. Where they differ from the text below, they win.

Plan: [stage R1.10](../../2026-12-13-modernization-run.md#r110-ci-guards), and section 5 for the target tables. Shared rules: [README.md](README.md).

Lane C. The five pull requests (K1, K2a, K2b, K3 and K4) are spread through the run. Each waits for the stage that makes it possible. None starts before the owner's go at the stop after R1.2.

## Shape

Shape A, one pull request per invocation.

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Implementer | sonnet | medium | 5 | One per pull request |
| Verifier | haiku | low | 5 | Plant the defect each guard exists to catch, and see the guard fail |

## Items

| Id | Branch | May start after | Adds |
|---|---|---|---|
| K1 | `ci/security` | R1.1 | `.github/workflows/security.yml`: a secret scan, `npm audit --audit-level=high`, a licence allowlist check |
| K2a | `ci/build-guards` | R1.3 | In `ci.yml`: `check:imports`, knip as a check, and a second build compared with the first, hash by hash. F3 already put `check:size` and `check:deps` into `npm run check`, so K2a does not add them again |
| K2b | `ci/site-build` | C1 in R1.4, when `build:site` no longer runs the one-file build | In `ci.yml`: `build-and-test` runs `npm run build:site` without the deploy |
| K3 | `ci/e2e-cleanup` | C1 in R1.4 | In `e2e.yml`: one build target; a cache for Playwright's browsers keyed by version. The `fp-ab` job stays its own job (CI-2, the `fp-ab` job). The Bird's-eye tests join CI in BE4, not here |
| K4 | `ci/site-layout` | R1.8 | `pages.yml` and `scripts/build-site.mjs` for the new layout: the editor at `/`, Bird's-eye at `/birdseye/`, redirect pages at `/next/` and `/prototypes/spike3d/`. Found on 2026-12-21: F3 and BE1 already built this layout in `scripts/build-site.mjs`, and `e2e/site-smoke.cjs` checks all four paths, so K4 only corrects the header comment of `pages.yml` |
| K5 | `ci/every-object-shards` | BE4 in R1.8 | In `e2e.yml`: the Bird's-eye every-object part runs as three shards (`--shard k/M` in `e2e/birdseye-every-object.cjs` and `e2e/run-birdseye.cjs`), so no browser job passes the run's 20-minute CI rule. Added on 2026-12-21: once BE4 was in main, every code pull request ran the every-object step, which took 18 min 54 s on its last run |

## Brief text

- WHY: The old guards were the one-file size budget and the generated-core drift check. Both are gone. These replace them and add what a public site with accounts will need.
- RULES for all five: Keep the job id `build-and-test` in `ci.yml`; branch protection names it. Add no secret. Pin every action to a version, as the existing workflows do. Fetch each action's current documentation before using it.
- RULES for K1: Choose the secret scanner by two tests: its licence is on the allowed list, read from the project's own licence file; and it runs on a private repository in an organization without a paid key. State both findings in the pull request. GitHub's own secret scanning on a private repository may need a paid add-on; if so, do not use it. The licence check reads the installed packages and fails on a licence outside MIT, ISC, BSD, Apache-2.0 and the few already present; list any other licence found today and ask before allowing it.
- RULES for K4: `pages.yml` keeps `workflow_dispatch` as its only trigger. Do not add a push trigger. Do not run the workflow.
- ALREADY RULED OUT: Comparing a Windows build with a Linux build in CI. The spike measured that once; nothing depends on it. Running `desktop.yml` or `backend.yml` in Run 1.
- PROOFS: K1: a branch with a planted fake secret fails `security.yml`; the branch is deleted afterwards and never merged. K2a: two builds in one job give identical hashes; a planted forbidden import fails the job. K2b: `build-and-test` runs `npm run build:site` and passes. K3: the `fp-ab` job and the Chromium shards pass on one target. K4: `e2e/site-smoke.cjs` passes on the assembled `_site/`.

## Gates

- After each of K2a, K2b and K3: `build-and-test`, the site assembly and the `fp-ab` job are all green (V-7, the K2 and K3 split). (GO-16)
- A guard that needs a paid GitHub feature or a secret stops its pull request. Report the options.
- After K4, the orchestrator reads `pages.yml` itself and confirms its only trigger is `workflow_dispatch`.

## Budget

Ten agents across five invocations, because K2 became two pull requests. Four to six hours, plus the extra invocation.
