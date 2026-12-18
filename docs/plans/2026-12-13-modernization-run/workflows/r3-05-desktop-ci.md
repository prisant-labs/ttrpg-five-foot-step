# R3.5 (desktop CI): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

Plan: [stage R3.5](../../2026-12-13-modernization-run.md#r35-desktop-ci), and section 5. Shared rules: [README.md](README.md).

Lane C.

## Shape

Shape A, two pull requests in order.

## Agents

| Role | Model | Effort | Count |
|---|---|---|---|
| Implementer | sonnet | medium | 2 |
| Verifier | haiku | low | 2 |

## Items

| Id | Branch | Builds |
|---|---|---|
| 3.5a | `ci/desktop-build` | `.github/workflows/desktop.yml`: a matrix of `windows-latest` and `macos-latest`; build unsigned; upload the installer and the Mac app as artifacts; a smoke test that starts the packaged app and reads the self-check. `cargo` added to Dependabot, and `cargo audit` to `security.yml`. |
| 3.5b | `ci/desktop-release` | `.github/workflows/release-desktop.yml`, started by hand only: build, sign if the secrets exist, attach to a draft release. The signing steps in `desktop.yml`, each guarded by a check that its secret exists. |

## Brief text

- GOAL: CI builds both apps from `main`, unsigned today and signed on the day the owner adds the secrets, with no workflow change in between.
- RULES:
  1. Fetch the current documentation for the shell's official build action and for each signing step through Context7.
  2. `desktop.yml` runs on a push to `main` that touches `src-tauri/**` or `src/platform/**`, and by hand. It does not run on every pull request; a macOS minute costs about ten times a Linux minute.
  3. Cache the Rust build.
  4. A missing signing secret skips the signing step and leaves the job green. It never fails the job and never prints the secret's name with a value.
  5. The Mac app is signed ad hoc when no certificate exists, so it can open on Apple Silicon.
  6. The smoke test attaches to the app's own web view. On Windows it must not start the Edge browser.
  7. `release-desktop.yml` creates a draft only. Publishing a release is the owner's step.
  8. Write the names of the secrets the owner will add, and where each comes from, in `docs/RELEASING.md`. Write no value.
- ALREADY RULED OUT: Automatic updates in this stage; that is OD-3. A Linux build; the brief names Mac and Windows.
- PROOFS: A run of `desktop.yml` by hand uploads both artifacts with no secret set. The smoke test reports the self-check passing on both systems, with the entry count recorded at stage R1.0. The verifier downloads nothing; it reads the run's log and artifact list with `gh`.

## Gates

- The first run of `desktop.yml` spends paid minutes. The orchestrator starts it once, by hand, and reports the minutes used.
- The orchestrator never runs `release-desktop.yml`.

## Budget

Four agents. Four to six hours, most of it waiting on Mac builds.
