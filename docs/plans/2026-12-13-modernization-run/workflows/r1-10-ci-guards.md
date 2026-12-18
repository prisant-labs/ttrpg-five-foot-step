# R1.10 (CI guards): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

Plan: [stage R1.10](../../2026-12-13-modernization-run.md#r110-ci-guards), and section 5 for the target tables. Shared rules: [README.md](README.md).

Lane C. The four pull requests are spread through the run. Each waits for the stage that makes it possible. None starts before the owner's go at the stop after R1.2.

## Shape

Shape A, one pull request per invocation.

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Implementer | sonnet | medium | 4 | One per pull request |
| Verifier | haiku | low | 4 | Plant the defect each guard exists to catch, and see the guard fail |

## Items

| Id | Branch | May start after | Adds |
|---|---|---|---|
| K1 | `ci/security` | R1.1 | `.github/workflows/security.yml`: a secret scan, `npm audit --audit-level=high`, a licence allowlist check |
| K2 | `ci/build-guards` | R1.3 | In `ci.yml`: `check:size`, `check:deps`, `check:imports`, and a second build compared with the first, hash by hash |
| K3 | `ci/e2e-cleanup` | R1.4 for the single target; R1.8 for Bird's-eye | In `e2e.yml`: one build target; the Bird's-eye tests in the Chromium job; a cache for Playwright's browsers keyed by version |
| K4 | `ci/site-layout` | R1.8 | `pages.yml` and `scripts/build-site.mjs` for the new layout: the editor at `/`, Bird's-eye at `/birdseye/`, redirect pages at `/next/` and `/prototypes/spike3d/` |

## Brief text

- WHY: The old guards were the one-file size budget and the generated-core drift check. Both are gone. These replace them and add what a public site with accounts will need.
- RULES for all four: Keep the job id `build-and-test` in `ci.yml`; branch protection names it. Add no secret. Pin every action to a version, as the existing workflows do. Fetch each action's current documentation before using it.
- RULES for K1: Choose the secret scanner by two tests: its licence is on the allowed list, read from the project's own licence file; and it runs on a private repository in an organization without a paid key. State both findings in the pull request. GitHub's own secret scanning on a private repository may need a paid add-on; if so, do not use it. The licence check reads the installed packages and fails on a licence outside MIT, ISC, BSD, Apache-2.0 and the few already present; list any other licence found today and ask before allowing it.
- RULES for K4: `pages.yml` keeps `workflow_dispatch` as its only trigger. Do not add a push trigger. Do not run the workflow.
- ALREADY RULED OUT: Comparing a Windows build with a Linux build in CI. The spike measured that once; nothing depends on it. Running `desktop.yml` or `backend.yml` in Run 1.
- PROOFS: K1: a branch with a planted fake secret fails `security.yml`; the branch is deleted afterwards and never merged. K2: two builds in one job give identical hashes; a planted forbidden import fails the job. K3: the Chromium job runs `fp-ab` and the Bird's-eye tests. K4: `e2e/site-smoke.cjs` passes on the assembled `_site/`.

## Gates

- A guard that needs a paid GitHub feature or a secret stops its pull request. Report the options.
- After K4, the orchestrator reads `pages.yml` itself and confirms its only trigger is `workflow_dispatch`.

## Budget

Eight agents across four invocations. Four to six hours.
