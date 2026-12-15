# Backlog rows for the modernization run

These are drafts for [docs/BACKLOG.md](../../BACKLOG.md). Stage R1.0 (start line) of [the plan](../2026-12-13-modernization-run.md) adds them after the owner approves. The last row on 2026-12-13 is 37. The art and content run may add rows first, so the numbers below are the next free ones and may shift. After the backlog refresh at the end of that run, the last row is 35, so these numbers move down when the plan is approved.

The backlog's columns are `#`, Title, Size, Area, Issue and Why. Issue numbers do not exist yet.

## New rows, in priority order

| # | Title | Size | Area | Issue | Why | Where it goes in the order |
|---|---|---|---|---|---|---|
| 38 | Modernization, Run 1: the editor as typed modules, Bird's-eye on current three.js | L | infra | To be created (tracking) | New on 2026-12-13. The owner dropped the one-file goal and chose to modernize in place. Everything later builds on it. | First, as soon as the art and content run closes |
| 39 | Modernization, Run 2: accounts on the web, dark behind a switch | L | accounts | To be created | New on 2026-12-13. "My maps", sign-in, cloud save, share links and favorites. Needs Run 1's platform layer. | Directly after row 38, if OD-1 (run shape) keeps the order web, accounts, desktop |
| 40 | Modernization, Run 3: desktop app for Windows and Mac | L | desktop | To be created | New on 2026-12-13. Works offline with no account. Needs Run 1's platform layer. | After row 39, or before it if the owner swaps the order |
| 41 | Bird's-eye visual add-ons on current three.js | M | Bird's-eye | To be created | New on 2026-12-13. Follow-on named by the owner. Run 1 leaves the page ready. The options are in [the add-ons research report](../../research/2026-12-13-threejs-addons.md). | After row 38. It can run between runs. |
| 42 | Fix what the TypeScript conversion found | S | infra | One issue per finding, created at the end of stage R1.6 | The conversion records bugs and does not fix them. Each fix gets its own pull request and test. | After row 38, by severity |
| 43 | Shrink the types ledger and turn the unused-code checks back on | S | infra | To be created | Stage R1.6 turns `noUnusedLocals` and `noUnusedParameters` off so that no code is deleted during the conversion. | Low; after row 38 |
| 44 | Remaining module splits, such as the dialogs in `ui.ts` | M | infra | To be created | Stage R1.9 cuts only pure seams and skips the rest. | Low; when a file next gets in the way |
| 45 | Close the remaining test gaps: touch input, High detail frames | S | infra | To be created | The proofs research found them. Stage R1.1 closes the gaps on the platform seams only. | Low |
| 46 | Merge edits from two devices op by op | L | accounts | To be created | Run 2 keeps both versions on a conflict. Merging would use the history's ops, as HISTORY.md foresaw. | Later; only if conflict copies annoy real use |
| 47 | Desktop: keep the sign-in session in the system keychain | S | desktop | To be created | Run 3 keeps it in the web view's storage. | After row 40 |
| 48 | Desktop: automatic updates | M | desktop | To be created | Waits for OD-3 (auto-update). Needs a signing key and a public address for update files. | After row 40 |

## Changes to existing rows

| Row | Today | Change | Reason |
|---|---|---|---|
| 32, [#51 (port the 2D renderer to PixiJS)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/51) | Paused by D4 (phase 1 first) | Close as not planned | The decision of 2026-12-13 retires the phase 2 code. The Canvas 2D renderer is the product. |
| 33, [#52 (port the editor tools into the store)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/52) | Paused by D4 | Close as not planned | The editor's own history stays the one op path. |
| 34, [#53 (convert 01-model.js to TypeScript)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/53) | Paused by D4 | Fold into row 38. It closes with pull request T3 of stage R1.6 (TypeScript). | The run converts every file, the model included. |
| 35, [#54 (stairs travel, cutaway and textures in the R3F view)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/54) | Paused by D4 | Close as not planned | The React Three Fiber view is retired. Bird's-eye is the 3D product. |
| 26, [#81 (share any map as a link)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/81) | Open | Fold into row 39. It closes with stage R2.5 (share links). | The owner's decision of 2026-12-13 covers it with cloud share links. |
| 23, [#49 (player window on a second screen)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/49) | Open | Add a note: build it on the platform layer's window capability. | Run 1 creates that capability. |

## Not rows

The owner put these out of scope on 2026-12-13. They belong in the idea bank, if anywhere: a public gallery, and sharing with named people.

Pricing, a store listing and payments are undecided. They are OD-8 (paid or free) in the plan, not backlog rows.
