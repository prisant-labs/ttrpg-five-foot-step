# Backlog

The next pieces of work, in priority order: the row number is the priority. Sizes are rough: S is an hour or two with Claude Code, M is a day, L is several days. `scripts/create-issues.sh` turns this list into GitHub issues.

Row 3 came from the map sweep added on 2026-12-08. It sat high because one of its bugs was a crash a DM could reach from the New map dialog. That crash is fixed; the rest of the row remains. Rows 4 and 5 are test and tooling work, added on 2026-12-07. They sit above the feature work because each one catches a kind of mistake that no current check catches.

| # | Title | Size | Area | Why |
|---|---|---|---|---|
| 1 | Play-test the phase 1 editor and log what is wrong | S | phase 1 | Nothing has been used by a person yet. Everything else should follow from this |
| 2 | Settle how players see the map (D6) in docs/TRANSITION.md | S | planning | A TV, a printed map, a mat, or a mix. It decides which roadmap items come next. D4 was settled on 2026-12-09: phase 1 first |
| 3 | Fix the small-map generator bugs the map sweep found | M | generators | `tests/sweep/known-failures.txt` lists 176 problems in ten settings. The dwarven and mine crash on maps less than 8 squares tall was fixed on 2026-12-08. Six settings place no player start at some sizes from 5 to 8 cells. Village, town and city return fewer levels than asked at small sizes (this replaces the old row "Make village and city generators work at small sizes"). Road places monster spawns off the floor. A fix changes what those seeds generate, so it needs the owner's yes under AGENTS.md rule 3, a `GENERATOR_VERSION` decision and `npm run sweep:update`. |
| 4 | Run the phase 1 browser scripts in Firefox and WebKit | M | quality | Only Chromium is tested, and DMs on iPads and Macs use Safari. The `playwright` package already drives both browsers; the scripts need the browser as a parameter and CI needs a matrix. WebKit on Linux approximates Safari but is not Safari. Replaces the earlier "Test in Firefox and Safari" row |
| 5 | Keep a /plab-ship documentation map in `.claude/plab-ship.local.md` | S | infra | The v0.1.0 ship run had to guess which documents serve people, maintainers and agents. Its run record proposes a map; keeping it makes every later run file documents the same way |
| 6 | Region select, and save a selection as your own prebuilt | M | phase 1 | Lets you build a personal library; needs a rectangle select that captures floor, edges and objects |
| 7 | Import and export a personal prebuilt library as JSON | S | phase 1 | Depends on 6 |
| 8 | Add a project skill for adding content | S | infra | Adding a floor, object, prebuilt or setting touches several tables, then needs `npm run sync-core` and a look at the contact sheets (ROADMAP "Adding content"). A skill makes every agent follow that path the same way. Worth it once content additions are frequent |
| 9 | Give the 3D Spike a model for every catalog type | M | prototypes | It has models for the first 43 object types; the other 99 placeable types are plain blocks |
| 10 | Port the 2D renderer to PixiJS | L | phase 2 | The largest piece of the port: textures, icons, lighting, three styles |
| 11 | Port the editor tools into the store | L | phase 2 | Objects, selection, clipboard, prebuilts, levels, connector linking |
| 12 | Convert legacy/01-model.js to TypeScript | M | phase 2 | First step of retiring the generated core; tests hold the behaviour still |
| 13 | Stairs travel, cutaway and textures in the R3F view | M | phase 2 | Bring the phase 2 3D view up to the spike |
| 14 | Low barriers as an edge type (fences, railings) | M | schema | Needs schema v3 and a migration |

## Done

These rows left the list because the work shipped.

- **Compare browser screenshots with reference images.** `npm run e2e` compares 16 stable screenshots with `e2e/reference/` on Linux, using `pixelmatch`. See "Comparing screenshots with reference images" in `docs/TESTING.md`.
- **Sweep generated maps for invariants, and fuzz the share-link decoder.** `tests/map-sweep.test.ts` checks 2,526 generated maps and tracks today's failures in `tests/sweep/known-failures.txt`. `tests/share-link-fuzz.test.ts` uses `fast-check`, with a fixed seed in CI. The fuzzer found and fixed one decoder bug on its first runs.
- **Fail the build when the single-file editor grows past a size budget.** `npm run build-legacy` fails above 750,000 bytes.
- **Player view that hides secrets, traps, notes and markers.** Shipped as the Player copy option in the Export PNG dialog, in v0.1.0.
- **Run the three GitHub workflows once and fix what breaks.** All three have run on GitHub. The browser-test job needed full Chromium instead of the headless shell, which `docs/TESTING.md` records.
