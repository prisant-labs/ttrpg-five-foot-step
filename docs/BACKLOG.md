# Backlog

The next pieces of work, in priority order: the row number is the priority. Sizes are rough: S is an hour or two with Claude Code, M is a day, L is several days. `scripts/create-issues.sh` turns this list into GitHub issues.

Rows 2, 3, 5 and 11 come from decision D6, settled on 2026-12-09: players see the map mostly as a print or a hand-drawn mat, and sometimes on a TV. Row 4 came from the map sweep added on 2026-12-08. One of its bugs was a crash a DM could reach from the New map dialog; that crash is fixed, and the rest of the row remains. Rows 6 and 7 are test and tooling work, added on 2026-12-07; each catches a kind of mistake that no current check catches. Rows 13 to 16 are phase 2 work, paused by decision D4 (phase 1 first) until the owner restarts the port.

| # | Title | Size | Area | Why |
|---|---|---|---|---|
| 1 | Play-test the phase 1 editor and log what is wrong | S | phase 1 | Nothing has been used by a person yet. Everything else should follow from this |
| 2 | True-scale print with page tiling | M | phase 1 | The main way players see the map (D6). One square prints at one inch (25.4 mm) on Letter or A4, split across pages with a small overlap, alignment marks and page labels, so the pages tape into one battle map. Uses the Player copy option so secrets stay off the table. Printers are expected to honour physical units where screens do not (inferred): the first test is a printed page and a ruler |
| 3 | Mat reference sheet | S | phase 1 | The other main way (D6): the DM copies the map onto a wet-erase mat by hand. One page per level, with lettered columns and numbered rows that match the mat's grid, heavy walls and clear doors, and a DM copy that keeps secrets and traps. Shares the page layout with row 2 |
| 4 | Fix the small-map generator bugs the map sweep found | M | generators | `tests/sweep/known-failures.txt` lists 176 problems in ten settings. The dwarven and mine crash on maps less than 8 squares tall was fixed on 2026-12-08. Six settings place no player start at some sizes from 5 to 8 cells. Village, town and city return fewer levels than asked at small sizes (this replaces the old row "Make village and city generators work at small sizes"). Road places monster spawns off the floor. A fix changes what those seeds generate, so it needs the owner's yes under AGENTS.md rule 3, a `GENERATOR_VERSION` decision and `npm run sweep:update`. |
| 5 | Calibrated TV mode | S | phase 1 | The second way players see the map (D6). A full-screen map with no editor around it, calibrated by matching an on-screen card outline to a real bank card (85.60 mm wide), so one square is one inch on a TV lying flat. Stores the scale in the browser. Research item Q3 |
| 6 | Run the phase 1 browser scripts in Firefox and WebKit | M | quality | Only Chromium is tested, and DMs on iPads and Macs use Safari. The `playwright` package already drives both browsers; the scripts need the browser as a parameter and CI needs a matrix. WebKit on Linux approximates Safari but is not Safari. Replaces the earlier "Test in Firefox and Safari" row |
| 7 | Keep a /plab-ship documentation map in `.claude/plab-ship.local.md` | S | infra | The v0.1.0 ship run had to guess which documents serve people, maintainers and agents. Its run record proposes a map; keeping it makes every later run file documents the same way |
| 8 | Region select, and save a selection as your own prebuilt | M | phase 1 | Lets you build a personal library; needs a rectangle select that captures floor, edges and objects |
| 9 | Import and export a personal prebuilt library as JSON | S | phase 1 | Depends on 8 |
| 10 | Add a project skill for adding content | S | infra | Adding a floor, object, prebuilt or setting touches several tables, then needs `npm run sync-core` and a look at the contact sheets (ROADMAP "Adding content"). A skill makes every agent follow that path the same way. Worth it once content additions are frequent |
| 11 | Player window on a second screen, with room-by-room fog reveal | L | phase 1 | For a TV at the table: a second window shows only what players should see, and one click reveals a room. Research items N1 and N2. Lower than the paper work because the TV comes second (D6). Depends on 5 |
| 12 | Give the 3D Spike a model for every catalog type | M | prototypes | It has models for the first 43 object types; the other 99 placeable types are plain blocks |
| 13 | Port the 2D renderer to PixiJS | L | phase 2 | Paused by D4 (phase 1 first). The largest piece of the port: textures, icons, lighting, three styles |
| 14 | Port the editor tools into the store | L | phase 2 | Paused by D4 (phase 1 first). Objects, selection, clipboard, prebuilts, levels, connector linking |
| 15 | Convert legacy/01-model.js to TypeScript | M | phase 2 | Paused by D4 (phase 1 first). First step of retiring the generated core; tests hold the behaviour still |
| 16 | Stairs travel, cutaway and textures in the R3F view | M | phase 2 | Paused by D4 (phase 1 first). Bring the phase 2 3D view up to the spike |
| 17 | Low barriers as an edge type (fences, railings) | M | schema | Needs schema v3 and a migration |

## Done

These rows left the list because the work shipped.

- **Compare browser screenshots with reference images.** `npm run e2e` compares 16 stable screenshots with `e2e/reference/` on Linux, using `pixelmatch`. See "Comparing screenshots with reference images" in `docs/TESTING.md`.
- **Sweep generated maps for invariants, and fuzz the share-link decoder.** `tests/map-sweep.test.ts` checks 2,526 generated maps and tracks today's failures in `tests/sweep/known-failures.txt`. `tests/share-link-fuzz.test.ts` uses `fast-check`, with a fixed seed in CI. The fuzzer found and fixed one decoder bug on its first runs.
- **Fail the build when the single-file editor grows past a size budget.** `npm run build-legacy` fails above 750,000 bytes.
- **Player view that hides secrets, traps, notes and markers.** Shipped as the Player copy option in the Export PNG dialog, in v0.1.0.
- **Run the three GitHub workflows once and fix what breaks.** All three have run on GitHub. The browser-test job needed full Chromium instead of the headless shell, which `docs/TESTING.md` records.
