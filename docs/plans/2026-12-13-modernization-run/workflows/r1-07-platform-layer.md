# R1.7 (platform layer): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

> **Corrected at the go on 2026-12-19.** Rows GO-13 and GO-19 of [the amendments](amendments-2026-12-18.md) changed this file. Where they differ from the text below, they win.

Plan: [stage R1.7](../../2026-12-13-modernization-run.md#r17-platform-layer), and section 2.2 for the capability table. Shared rules: [README.md](README.md).

## Shape

- L0: Shape B (design, challenge, check). One invocation.
- L1 to L4: Shape A, one pull request per invocation, in order. They all edit `io.ts` and `ui.ts`.

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Scout | haiku | low | 1 | L0: list every call site of the browser features in section 2.2, with file and line, as the code now is |
| Designer | opus | high | 1 | L0: the interface and the contract tests |
| Challenger | opus | high | 1 | L0: attack the interface against the desktop column of section 2.2 |
| Checker | sonnet | medium | up to 6 | L0: test each attack against the code |
| Implementer | sonnet | medium | 4 | L1 to L4 |
| Verifier | haiku | low | 4 | Proofs |

The L0 invocation has nine agents at most. If the challenger returns more than six attacks, the orchestrator checks the six most severe and logs how many it dropped.

## Items

| Id | Branch | Moves behind the interface |
|---|---|---|
| L0 | `feat/platform-interface` | Nothing yet. Adds `src/platform/types.ts`, `tests/platform-contract.test.ts` (vitest, the default runner for `tests/**/*.test.ts`) and `e2e/editor-platform-contract.cjs`. The second file is added to `e2e/run-suite.cjs` and runs the contract in Chromium, Firefox and WebKit. (GO-13, the contract tests) |
| L1 | `feat/platform-storage` | Preferences and the autosave slot. Amended 2026-12-21: also the Bird's-eye page's `gridwalk.b3d.*`, `gridwalk.style` and `gridwalk.reduceMotion` reads and writes, and its two `storage` listeners (`src/birdseye/ink.ts:20`, `src/birdseye/standees.ts:12`), which move onto `prefs.onChangedElsewhere` |
| L2 | `feat/platform-files` | Open, Save, PNG export, drag and drop. Amended 2026-12-21: also the Bird's-eye page's own Open and drop (`interface.ts`) and its handout PNG (`photo.ts`) |
| L3 | `feat/platform-rest` | Clipboard, the Bird's-eye window, the share address, the start-up link, outside links, the pointer-lock flag. Amended 2026-12-21: also the Bird's-eye page's hand-over read (`page.ts`) and pointer-lock flag (`input.ts`, `walk.ts`) |
| L4 | `feat/platform-guard` | The restricted-globals and restricted-properties rules of oxlint, wired into `npm run check:deps`; the desktop stub; the build-time choice of adapter |

## Brief text

**Designer.**
- GOAL: One TypeScript interface that covers every row of the capability table, and a contract test suite that any adapter must pass.
- RULES: No browser type appears in the interface: no `File`, no `Blob`, no `Window`. Use bytes, text and plain objects. Preferences and the autosave slot are synchronous in the interface, because the editor relies on `localStorage` throwing inside the click when the disk is full. Opening the Bird's-eye window and writing to the clipboard start inside the click that asked, with no `await` first, because Safari refuses them otherwise. Files, the map library and sign-in return promises. The start-up link parser accepts a key it does not know and reports it, so a later optional chunk can claim it. The interface also serves the accounts plan (proposed, not approved) and Run 3 (not approved). Include the library store and the sign-in start and callback as optional types now, with no implementation.
- DECISION TO WRITE DOWN: The Bird's-eye page keeps `gridwalk.*` keys in `localStorage`. Decide whether `src/birdseye/` is exempt from the `localStorage` rule or routes its storage through the platform layer, and write the decision down. L4's rule follows it.
- WHY: The web adapter must behave exactly as the editor does today. The desktop adapter comes in Run 3 (the desktop app, not approved yet) and must fit without changing the editor again.

**Challenger.**
- GOAL: Concrete cases where this interface fails on the desktop or changes behaviour on the web.
- WHAT TO ATTACK: Save versus Save As when a path is remembered. A file opened by "Open with" before the page has loaded. Two windows and one autosave slot. A storage call that becomes asynchronous and reorders start-up. The Bird's-eye handoff when the second window has a different origin. A deep link that arrives during a save. A method the Mac's web view cannot implement. A full disk during the Bird's-eye handoff: does the notice still appear inside the click? Bird's-eye opened in Safari after an `await`. A start-up link whose key this build does not know, arriving before an optional chunk has loaded.
- WHAT TO RETURN: Each attack as steps, with what happens and what should happen.

**Implementer, L1 to L3.**
- GOAL: Move the named call sites behind the interface. On the web, nothing changes.
- RULES: The web adapter contains today's code, moved. The storage keys do not change. `shareBase()` keeps its exact logic on the web. The seam tests in `e2e/editor-seams.cjs` are not to be edited; if one fails, the move changed behaviour.
- PROOFS: The seam tests in `e2e/editor-seams.cjs`, including G2's cold start from the storage the released 0.6.0 editor wrote (V-3, old autosaves). The contract tests in Chromium, Firefox and WebKit. They include a storage stub that throws `QuotaExceededError`, and a spy that shows `window.open` and each clipboard write start before the method returns. P1 to P7.

**Implementer, L2.** (Added 2026-12-21, from the L0 challenge. These rules are part of the L2 brief.)
- Handles: the editor keeps the `handle` of the open map beside it, passes it to `files.save()` for a map save, and stores the handle of the last "saved" outcome. It drops the handle when New map, a link or a sample replaces the map. A PNG save never carries a map handle. Save As passes `saveAs: true`.
- Held files: `start()` calls `files.takeHeld()` right after it decodes the start-up link and opens a held file like a link. The link wins when both arrive. `watchArrivals` is registered after that, and it never receives a held file.
- Overlapping saves: `save()` keeps the map it started with. After the `await`, it skips `markClean`, the toast and the autosave if `Editor.state.map` is no longer that map. Check 10 of `e2e/editor-platform-contract.cjs` already accepts the autosave write in the click or in the next task.
- The Bird's-eye page's own Open and drop, and its handout PNG, go through `files` the same way. The handout PNG is never given a map handle.
- The web rig: the web adapter sets `remembersPlaces` to false and records a `save-prompt` call on every download, because a browser download always asks or always saves to the Downloads folder. L2 adds the web rig to `NODE_RIGS` and `PAGE_RIGS`, so the contract enforces this from then on.

**Implementer, L3.** (Added 2026-12-21, from the L0 challenge. These rules are part of the L3 brief.)
- The start-up link: `start()` takes the link with `startupLink.take()` once it has handled it, and leaves an unclaimed link pending when an optional part might claim it. With no optional part, it takes the link, shows "Could not open that link" and clears the address, as today (Part A check 13a).
- The hand-over read: L3 adds a contract check for the read end of the hand-over. The contract pins only the editor's write end today, and `src/birdseye/page.ts:17` turns any read failure into `null` with no notice. The check shows that the window `openWindow` opens can read the slot the editor wrote.
- Order at start: `start()` calls `startupLink.take()` before it registers `onArrive`. A link held for the first handler is delivered in a microtask, so a handler registered first could see a link after `start()` has already chosen a map.
- Two contract checks the fold left open: a check that `openExternal()` and `openWindow()` return false when refused (the rig's `setRefused('external-link')` exists but no check uses it), and a rig control that flips the online state, so that a `onOnlineChange` subscription that never fires fails `app.facts`. Each new check gets a broken rig that fails it.

**Implementer, L4.**
- GOAL: `npm run check:deps` fails when a file outside `src/platform/` uses `localStorage`, `navigator.clipboard`, `window.open`, a download link or `location.hash`. The spike found that oxlint's `no-restricted-globals` and `no-restricted-properties` rules enforce this, not dependency-cruiser (S-B11). L4 adds both rules to the oxlint configuration and wires that run into `npm run check:deps`, so proof P7 keeps its command. The rules follow L0's decision about `src/birdseye/`. (GO-13) `src/platform/index.ts` selects the adapter from a build-time value, so the web bundle holds no desktop code.
- PROOFS: A planted `localStorage` call in `src/editor/ui.ts` fails the check. A search of the built web bundle finds no desktop adapter name. The G2 cold-start test and the seam tests in `e2e/editor-seams.cjs` pass, as they do for L1 to L3 (GO-19, V-3).

## Gates

- Every confirmed attack is folded into the interface before L1 starts.
- A seam test that must change to pass stops the stage.
- One hand check goes on the owner's release checklist, because the WebKit test browser only approximates Safari: in Safari, open Bird's-eye in a new tab from the editor. It does not block the stage.

## Budget

Up to 17 agents. Eight to twelve hours.
