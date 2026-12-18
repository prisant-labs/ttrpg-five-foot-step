# R3.4 (Bird's-eye window and Walk): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

Plan: [stage R3.4](../../2026-12-13-modernization-run.md#r34-birds-eye-window-and-walk), and sections 2.2 and 2.4. Shared rules: [README.md](README.md).

## Shape

Shape A, two pull requests, one per invocation, in order. Both edit `src/platform/desktop.ts`, so they do not run at the same time.

## Agents

| Role | Model | Effort | Count |
|---|---|---|---|
| Implementer | sonnet | medium | 2 |
| Verifier | haiku | low | 2 |

## Items

| Id | Branch | Builds |
|---|---|---|
| 3.4a | `feat/desktop-birdseye-window` | Bird's-eye in a second app window. The map crosses in the `gridwalk.handoff3d` key, as on the web. The "close" message travels as a shell event. |
| 3.4b | `feat/desktop-walk` | Walk with the pointer locked where the web view allows it. Where it does not, the fallback the trial in stage R1.2 recorded. The platform layer's capability flag reports which. |

## Brief text

- GOAL: The two features that most depend on the web view work inside the app, offline.
- RULES for 3.4a: Fetch the shell's current documentation on opening a second window and the permission it needs. Both windows must share one origin, so the handoff key is visible to both; prove it with a test, do not assume it. Opening Bird's-eye twice focuses the existing window, as the named window does on the web. Closing the main window closes Bird's-eye.
- RULES for 3.4b: Do not change `src/editor/raycaster.ts` to detect the desktop. It reads the capability flag. If the Mac's web view cannot lock the pointer, Walk on the Mac uses the fallback, and the install notes say so plainly.
- ALREADY RULED OUT: Embedding Bird's-eye in the main window. A separate renderer for the desktop.
- PROOFS: With the network off, a test opens Bird's-eye from the editor inside the app, sees the map arrive, and sees the close message return. A test on Windows enters Walk and finds the pointer locked. `npm run fp-ab` and proof B2 still pass on the web build.

## Gates

- Walk on the Mac is the owner's hand check. It is added to "Waiting for the owner" with five lines on what to try.

## Budget

Four agents. Three to five hours.
