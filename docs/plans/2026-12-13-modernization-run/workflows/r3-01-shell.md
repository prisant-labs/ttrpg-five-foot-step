# R3.1 (shell): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

Plan: [stage R3.1](../../2026-12-13-modernization-run.md#r31-shell), and section 2.4. Shared rules: [README.md](README.md).

Lane E. The outline is written for Tauri 2. Stage R3.0 says what changes for Electron.

## Shape

One designer with a checker, then Shape A with two pull requests.

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Designer | opus | high | 1 | The shell's layout, permissions and content security policy |
| Checker | sonnet | medium | 1 | Test the design against current Tauri documentation, item by item |
| Implementer | sonnet | medium | 2 | The pull requests |
| Verifier | haiku | low | 2 | Proofs |

## Brief text

**Designer.**
- GOAL: A written design for the desktop shell: the folder layout; the windows; the list of permissions, each with the feature that needs it; the content security policy; how the web build is told it runs on the desktop; where app data lives.
- RULES: Fetch current Tauri documentation through Context7 for everything you name. Grant the fewest permissions that work. The app must run with no network. The content security policy allows the app's own files; it allows the Supabase address only when the `accounts` switch is on. Use the identifier and the link scheme the owner chose in OD-11.
- WHY: Permissions and the identifier are hard to change once people have installed the app.

**Implementers.**

| Id | Branch | Builds |
|---|---|---|
| 3.1a | `feat/desktop-scaffold` | `src-tauri/` from the design. A build mode `VITE_TARGET=desktop`. `npm run desktop:dev` and `npm run desktop:build`. The window loads `dist/`. |
| 3.1b | `feat/desktop-window` | The window's title, size memory and menu. The capability flags the platform layer reports. A first, empty `src/platform/desktop.ts` that the build selects. |

- RULES: Add no editor code path that asks "am I on the desktop". The editor asks the platform layer. Every dependency is MIT, Apache-2.0, ISC or BSD; record each licence from the project's own file. Do not start installed Microsoft Edge. Attach to the app's own web view only.
- PROOFS: `npm run desktop:build` produces an installer on this PC. The app starts with no console error. `Gridwalk.IO.selfCheck()` passes inside the app, with the entry count recorded at stage R1.0. The web build's proofs, P1 to P7, still pass, and the web bundle contains no desktop code.

## Gates

- The checker confirms every permission and option against the documentation.
- The web proofs pass. A desktop change that alters the web build stops the stage.

## Budget

Six agents. Four to six hours.
