# Backlog

The next pieces of work, in priority order: the row number is the priority. Sizes are rough: S is an hour or two with Claude Code, M is a day, L is several days. `scripts/create-issues.sh` turns this list into GitHub issues.

Rows 3 to 7 are test and tooling work, added on 2026-12-07. They sit above the feature work because each one catches a kind of mistake that no current check catches, and every later row benefits from that. Rows 3 to 5 are meant to ship together as one test-quality pull request.

| # | Title | Size | Area | Why |
|---|---|---|---|---|
| 1 | Play-test the phase 1 editor and log what is wrong | S | phase 1 | Nothing has been used by a person yet. Everything else should follow from this |
| 2 | Settle the open decisions in docs/TRANSITION.md | S | planning | Default style, who sees first person, map maker or tabletop, port now or later |
| 3 | Compare browser screenshots with reference images | M | quality | No script compares a screenshot with a reference, so a broken icon, a blank first-person view or an overlapping panel still passes. Use `pixelmatch` and `pngjs` inside the existing scripts (Playwright's `toHaveScreenshot` needs the Playwright Test runner, which this repo does not use). Compare in CI on Linux only, because fonts and rendering differ by platform. References need refreshing when Playwright's Chromium changes, like the fingerprints |
| 4 | Sweep generated maps for invariants, and fuzz the share-link decoder | S | quality | The fingerprints catch changes to pinned maps, but nothing checks that any seed gives a valid map: one player start, every object on floor, connected stairs, no crash. The build chat's 738-map sweep was never committed. Add `fast-check` to throw random strings at the link decoder, which reads untrusted input. Fix the seed in CI so a failure always reproduces |
| 5 | Fail the build when the single-file editor grows past a size budget | S | infra | `dist-legacy/gridwalk.html` is about 510 KB and must stay small enough to open offline from one file. A check in `build-legacy` (no package) stops it from growing unnoticed. Suggested limit: 750 KB |
| 6 | Run the phase 1 browser scripts in Firefox and WebKit | M | quality | Only Chromium is tested, and DMs on iPads and Macs use Safari. The `playwright` package already drives both browsers; the scripts need the browser as a parameter and CI needs a matrix. WebKit on Linux approximates Safari but is not Safari. Replaces the earlier "Test in Firefox and Safari" row |
| 7 | Keep a /plab-ship documentation map in `.claude/plab-ship.local.md` | S | infra | The v0.1.0 ship run had to guess which documents serve people, maintainers and agents. Its run record proposes a map; keeping it makes every later run file documents the same way |
| 8 | Region select, and save a selection as your own prebuilt | M | phase 1 | Lets you build a personal library; needs a rectangle select that captures floor, edges and objects |
| 9 | Import and export a personal prebuilt library as JSON | S | phase 1 | Depends on 8 |
| 10 | Add a project skill for adding content | S | infra | Adding a floor, object, prebuilt or setting touches several tables, then needs `npm run sync-core` and a look at the contact sheets (ROADMAP "Adding content"). A skill makes every agent follow that path the same way. Worth it once content additions are frequent |
| 11 | Give the 3D Spike a model for every catalog type | M | prototypes | It has models for the first 43 object types; the other 99 placeable types are plain blocks |
| 12 | Port the 2D renderer to PixiJS | L | phase 2 | The largest piece of the port: textures, icons, lighting, three styles |
| 13 | Port the editor tools into the store | L | phase 2 | Objects, selection, clipboard, prebuilts, levels, connector linking |
| 14 | Convert legacy/01-model.js to TypeScript | M | phase 2 | First step of retiring the generated core; tests hold the behaviour still |
| 15 | Stairs travel, cutaway and textures in the R3F view | M | phase 2 | Bring the phase 2 3D view up to the spike |
| 16 | Low barriers as an edge type (fences, railings) | M | schema | Needs schema v3 and a migration |
| 17 | Make village and city generators work at small sizes | S | generators | At 20 by 20 they can return fewer levels than asked |

## Done

These rows left the list because the work shipped.

- **Player view that hides secrets, traps, notes and markers.** Shipped as the Player copy option in the Export PNG dialog, in v0.1.0.
- **Run the three GitHub workflows once and fix what breaks.** All three have run on GitHub. The browser-test job needed full Chromium instead of the headless shell, which `docs/TESTING.md` records.
