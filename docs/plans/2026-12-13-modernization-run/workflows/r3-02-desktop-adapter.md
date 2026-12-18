# R3.2 (desktop adapter): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

Plan: [stage R3.2](../../2026-12-13-modernization-run.md#r32-desktop-adapter), and section 2.2 for the capability table. Shared rules: [README.md](README.md).

## Shape

Shape A, three pull requests in order. They all edit `src/platform/desktop.ts`.

## Agents

| Role | Model | Effort | Count |
|---|---|---|---|
| Implementer | sonnet | medium | 3 |
| Verifier | haiku | low | 3 |

## Items

| Id | Branch | Implements in the desktop adapter |
|---|---|---|
| 3.2a | `feat/desktop-storage` | Preferences and the autosave slot, in the web view's `localStorage` with the same keys. The library store, as files in the app-data folder. |
| 3.2b | `feat/desktop-files` | Open and Save through native windows. Save remembers the path; Save As asks again. PNG export writes bytes to a chosen path. |
| 3.2c | `feat/desktop-rest` | The clipboard, outside links through the system's default browser, the public site address for share links, and the app facts. |

## Brief text

- GOAL: The desktop adapter implements the interface in `src/platform/types.ts`, and passes the contract tests that the web adapter passes.
- WHY: The editor already talks only to the interface. This stage gives it a second implementation. No editor file should need to change.
- RULES:
  1. Fetch current documentation for each plugin through Context7 before using it.
  2. Change no file under `src/editor/`. If the interface cannot express something the desktop needs, stop and report; the interface changes in its own pull request, with the web adapter and the contract tests updated together.
  3. A path the person chose in a native window is the only path the app may read or write, apart from its own app-data folder.
  4. Write a map file as the exact text `canonical()` produces.
  5. The library store on disk uses the same save rule as the web: a save names the revision it started from, and a stale save becomes a copy.
- ALREADY RULED OUT: Reading the browser's storage from the desktop app; they are different origins. Storing preferences in a new place with new key names.
- PROOFS: The contract tests run inside the shell and pass. A test saves a map through the adapter and reads it back byte for byte. A test exports a PNG and compares its pixels with the web export of the same map. The web proofs, P1 to P7, still pass.

## Gates

- The same contract test file passes on both adapters. A test skipped on the desktop is a failure, unless the capability flag for it is off and the plan says so.

## Budget

Six agents. Six to ten hours.
