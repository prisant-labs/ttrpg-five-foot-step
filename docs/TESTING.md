# Testing Five Foot Step

The tests protect three promises. Saved maps stay loadable. Generators stay deterministic, so an old seed keeps giving the same map. The editor does not crash or lose behavior when someone changes the code.

Run one command before every commit:

```
npm run check
```

It runs the type-check, all unit tests (including the generator fingerprints), the phase 2 build and the phase 1 build. A green `npm run check` means the code is internally consistent. It does not mean the editor looks right or feels right. Read [What a green run proves, and what it does not](#what-a-green-run-proves-and-what-it-does-not) before you trust any green run.

## Contents

1. [What to run when](#what-to-run-when)
2. [The layers](#the-layers)
3. [What a green run proves, and what it does not](#what-a-green-run-proves-and-what-it-does-not)
4. [Fingerprints in depth](#fingerprints-in-depth)
5. [Screenshots](#screenshots)
6. [Writing new tests](#writing-new-tests)
7. [Local setup and troubleshooting](#local-setup-and-troubleshooting)
8. [Known gaps](#known-gaps)

## What to run when

| Situation | Command | Why |
|---|---|---|
| Any change, before every commit | `npm run check` | Type-check, unit tests, fingerprints and both builds. This is the same gate CI uses. |
| You edited `legacy/01-model.js`, `01b-library.js`, `02-history.js` or `06-generators.js` | `npm run sync-core`, then `npm run check` | The phase 2 app reads a generated copy of these files. CI fails if the copy is stale. |
| The change is visible (an icon, a sprite, a look, a panel, a tool) | `npm run e2e`, then open the screenshots in `e2e/out/` | The scripts only prove nothing crashed. A person has to look at the pictures. |
| You touched the phase 2 app in `src/` | `npm run e2e:app` | A browser smoke test of the 2D view, the 3D view and the walk mode. |
| You added a floor, object, prebuilt or setting | `npm run sync-core && npm run check`, then `npm run e2e` | No count needs a new number: `tests/core.test.ts` checks the frozen base list and unique ids, and each lane pins its own additions in its own test file. The new art appears on the growing contact sheets (`x-icons-new-*`, `x-sprites-new`, `x-prefabs-new`). See [Adding content](ROADMAP.md). |
| You changed a generator, or anything a generator calls | `npm run gen-ab` | Every base setting must generate the same maps as `main` over the whole map-sweep matrix, ids included. It should print `0 different`. See [Generator A/B check](#generator-ab-check). |
| You changed a generator on purpose, and the owner asked for it | Follow [The exact steps](#the-exact-steps): update `generators.json`, paste the new hash over `FROZEN_SHA256`, add a `CHANGELOG.md` line | Old seeds now give different maps. `npm run fingerprints:update` alone is refused by the frozen hash. See [Fingerprints in depth](#fingerprints-in-depth). |
| You added a setting or a sample map | Nothing for the frozen matrix. `git diff --exit-code origin/main -- tests/fingerprints/generators.json tests/sweep/known-failures.txt` must print nothing | The frozen matrix covers the base settings only. New settings get their own fingerprint test with #96. |
| A fingerprint test fails and you did not mean to change a generator | Do not update. Find the cause. | Something shifted the random stream or the saved shape by accident. See [Troubleshooting](#local-setup-and-troubleshooting). |
| You changed the save format | Bump `SCHEMA_VERSION`, add a migration test, run `npm run check` | See rule 2 in [AGENTS.md](../AGENTS.md) and [SCHEMA.md](SCHEMA.md). Expect every fingerprint to change, because they hash the saved form. |
| The map sweep fails with a new line in `tests/sweep/known-failures.txt` | Do not update. Find the cause. | A change broke a map that used to be fine. See [Map sweep](#map-sweep). |
| The map sweep fails with a line missing from `tests/sweep/known-failures.txt` | `npm run sweep:update`, review the diff, commit it | A generator bug was fixed. Updating the file locks the fix in. |
| The screenshot comparison fails in CI | `npm run screenshots:fetch`, look at the diff images it lists, then add `--accept` if every change was meant | Either a change altered the look by accident, or it was meant and the references need refreshing. See [Comparing screenshots with reference images](#comparing-screenshots-with-reference-images). |
| `npm run build-legacy` fails with "over its size budget" | Shrink what you added, or raise the limit on purpose | See [Size budget](#size-budget). |
| You changed `legacy/05-raycaster.js`, or anything first person draws | `npm run fp-ab` | Normal detail must draw exactly what `main` draws. The check builds `main` and this checkout and compares first-person frames byte for byte; it should print `60 identical, 0 different`. See [First-person A/B check](#first-person-ab-check). |
| You changed a workflow file | Push a branch and open a pull request | A workflow cannot be tested locally. |

## The layers

Each layer catches a different kind of mistake. They are listed from fastest and narrowest to slowest and broadest.

### Unit tests (Vitest)

`npm test` runs Vitest over the files in `tests/`. On 2026-12-14, with the creature kit (#37), it ran 13 files and 225 tests, after the per-lane content rules of #96 made `tests/core.test.ts` 23 tests; `tests/creatures.test.ts` holds 20 of them (see below). It takes about ten seconds, most of which the map sweep takes. On 2026-12-08 there were 7 files and 102 tests, and each of these counts was taken then: `core` 16, `fingerprints` 1, `flicker` 6, `map-sweep` 34, `player-copy` 12, `share-link` 29 and `share-link-fuzz` 4. Some paragraphs below were written when the suite was smaller and give older counts. The tests import the shared data core through `src/core`, so they exercise the same code the phase 1 editor runs.

`tests/core.test.ts` has five `describe` blocks:

| Block | Tests | What it checks |
|---|---|---|
| `schema` | 5 | The schema version is 2. A new map round trips. Save, load, save gives identical text for every sample. Unversioned and v1 saves migrate up to the current version. Every file in `public/maps/` loads, and the file count equals the number of samples. |
| `generators` | 4 | The same seed and setting give the same map for every setting, and a different seed gives a different map. Every setting generates at sizes 20, 30 and 44 with exactly one player start and every object on a floor cell (a gangplank is exempt). Density and hazard options are deterministic, and the default option values change nothing. Samples link every connector both ways, and the first three samples cover every connector type. |
| `content` | 2 + 2 per table | Each of the four tables (floors, objects, prebuilts, settings) starts with exactly the ids in `tests/content/base.json`, in order, and has no duplicate id. No total is pinned. Every setting names only known floors and objects. Every prebuilt builds cleanly, four quarter turns bring it back, and a turned prebuilt keeps all its objects on floor cells. |
| `history` | 1 | Undo and redo restore the exact map, byte for byte, after a brush stroke and a door edit. |
| `navigation and 3D build` | 3 | The player can stand at the start and never inside empty space. A closed door blocks and an open door lets the player through. The 3D mesh builder produces floors, walls, doors and finite numbers for every level of every sample. |

`tests/fingerprints.test.ts` holds the 17th test. The next section explains it.

`tests/creatures.test.ts` (20 tests, added with #37) covers the creature vocabulary: the creatures sit at the end of the catalog, with the right number of each shape in a Creatures category on layer 2, sizes set the footprint, no creature blocks movement or sight, no creature is in any setting's palette, ids are new and lower case, a map of creatures round trips, a foe saves no `side` key, the sample and generated maps hold no creature, the numbering rule (highest plus one, never a gap, past 99, one undo) and `playerView` with and without `{ creatures: true }`.

`tests/flicker.test.ts` tests `flicker`, the smooth deterministic flicker function that makes fire-like lights flicker in first person. It has 6 tests: the result stays inside `[1 - amount, 1 + amount]` across many times, phases and amounts; an amount of 0 gives exactly 1; the value changes by under 30 percent of the amount between frames 1/60 s apart, so there is no popping; it moves enough over ten seconds to be seen; the same inputs give the same value; and different phases differ at the same time.

`tests/player-copy.test.ts` covers the Player copy export. It checks the `dmOnly` catalog flags (exactly the concealed traps and DM markers, and no visible hazard), then runs `playerView` over every sample map and a generated `hazards: "many"` map for every setting. In each one the player view has no `dmOnly` object, no secret edge, no label and no cell note, and it keeps every other object (player objects equal original objects minus `dmOnly` objects, including lava and chasm). It also checks that secret doors become plain walls on the same edge, that locked doors stay, that the input level is byte-identical afterwards, and that a player view round trips through `serialize`. The counts in the first paragraph of this section (2 files, 17 tests) were written before this file existed. With it, `npm test` runs 3 files and 29 tests, and the counts are corrected after merge.

`tests/door-window-types.test.ts` covers the barred door, curtain, archway, arrow slit and stained glass window. It checks that every new variant survives `canonical` and the loader byte for byte, that an unknown window variant loads as a plain window, that `makeEdge` keeps an archway open whatever state it is given, and that sight and movement across each new edge match the rules in `docs/SCHEMA.md`.

`tests/share-link.test.ts` covers the seed share link, a separate file added after the counts above were written. It checks the core functions in `legacy/06-generators.js`:

- `encodeLink` and `decodeLink` round trip for every setting and every level count the setting offers. Every rejection case fails with a reason: an unknown setting (including names such as `constructor`), an empty seed, a seed over 64 characters, a size outside 5 to 100 or not a whole number, a level count the setting does not offer, an unknown density or hazard value, missing or repeated keys, and a damaged percent code.
- `encodeLink` returns null for any parameters `decodeLink` would reject, so no code path can write a link that fails to open.
- `versionMatches` is false when the link was made under another `GENERATOR_VERSION`.
- `mapFromLink` gives the same map as `newMap` with the same inputs.
- `recoverLink` finds the options that regenerate a generated map exactly (ship, a multi-level setting, a small village whose cellar the small-map repairs add), ignoring only the map `id` and `name`. It returns null after a one-cell edit, for a hand-drawn map, for a level wider than 100 cells, and for a sample made with connector linking. It never calls `Math.random` or `Date.now`.
- A seed that contains markup such as `<img src=x onerror=alert(1)>` survives as plain text.

The browser half of the same feature lives in `e2e/editor-prebuilts-firstperson.cjs` (see the script table below). It opens links on a `file:` page, so the Share dialog points at the public site there; the script takes only the part after `#` and opens it on the local build.

`tests/share-link-fuzz.test.ts` throws generated input at the share-link decoder with [fast-check](https://fast-check.dev/), because a link is text written by whoever sent it. Four properties are checked:

- Arbitrary text, including every Unicode code point, lone surrogate halves and the link's own `&`, `=`, `#` and `%` characters, never makes `decodeLink` throw.
- Link-shaped text (random `key=value` parts, with keys repeated, missing or unknown) never makes it throw.
- A valid link with one part replaced, dropped, repeated or moved never makes it throw. About 45 percent of these inputs are accepted, so this property is what tests the accepting path.
- Whatever the decoder accepts passes `linkProblem`, can be written again with `encodeLink`, and decodes to the same parameters. Every valid parameter set round trips, and `encodeLink` returns null exactly when the seed is longer than 64 characters or holds half of a surrogate pair.

Each property runs 500 to 3,000 inputs in well under a second. In CI the seed is fixed (`20261208`), so a CI failure always reproduces. Locally each run uses a new seed, so local runs keep exploring new inputs. A failure prints its seed and the smallest input that fails. To replay it, run `FC_SEED=<seed> npx vitest run tests/share-link-fuzz.test.ts`.

The fuzzer was checked against two deliberate bugs in the decoder, and caught both within a few dozen inputs. On its first local runs it also found a real one. The decoder accepted a seed holding half of a surrogate pair, which `encodeLink` cannot write back out. `linkProblem` now rejects such a seed, and `share-link.test.ts` has an example test for it. A browser address cannot carry that character, so no DM could have hit it from a link.

### Map sweep

`tests/map-sweep.test.ts` generates many maps and checks the rules every generated map should follow. The fingerprint test pins what a few seeds produce. It cannot tell whether an unpinned seed or size gives a broken map.

The sweep generates every setting at every level count it offers. It uses ten sizes from 5 by 5 (the smallest the New map dialog allows) to 60 by 60, including two that are not square, and three seeds. It also generates two density and hazard combinations at the default size. That is 2,526 maps for the 33 base settings, in one test per setting. The matrix (seeds, sizes and options) is defined once, in `tests/sweep/matrix.mjs`, and `npm run gen-ab` walks the same one.

It checks two kinds of rule:

| Kind | Rules | On failure |
|---|---|---|
| Rules that hold today | Save and load give the same map. Every level has the same size, and its cell grid matches it. Walls and doors sit on `n` or `w` edges inside the level. Every object is a known type. A connector that has a link points at an object that exists and links back. | A plain test failure, naming the map. |
| Rules tracked in the known-failure file | The generator does not crash. It returns the level count asked for. The map has exactly one player start, and the player can stand there. Every object except a gangplank is on a floor cell. | One line in `tests/sweep/known-failures.txt`. |

An unlinked connector is allowed. A single-level dungeon still draws its stairs down, and the elven setting scatters a portal as decoration.

The known-failure file is compared like the fingerprints, with `toMatchFileSnapshot`, one line per problem. The comparison fails in both directions. A new line means a change broke a map that used to be fine, so find the cause and do not update. A missing line means a bug was fixed, so run `npm run sweep:update`, read the diff, and commit the smaller file. The update rewrites only that file. The hard rules cannot be waved through by an update.

On 2026-12-08, after the cave crash fix below, the file held 176 lines in ten settings:

- Cavern, ice cave, grotto, mine, dwarven and elven maps have no player start at some sizes from 5 by 5 to 8 by 8.
- Village, town and city maps return fewer levels than asked for at small sizes.
- The road setting places monster spawns off the floor, at 12 by 12 and smaller and in the 40 by 12 map. A wider exploratory run with other seeds also found one at 20 by 20.

These were generator bugs. Fixing them changed what those seeds generate, so rule 3 in AGENTS.md applied. The owner approved the fix in the [art and content run plan](plans/2026-12-12-art-content-run.md).

The first fix landed on 2026-12-08. The dwarven and mine generators crashed on maps less than 8 squares tall, because a hall could run off the top or bottom of the map. The fix changes only maps that crashed: it removed 39 lines from the file and added none, the fingerprints did not change, and a hash of every sweep map was identical before and after except for those 39.

The remaining 176 lines were fixed on 2026-12-12 ([#38](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/38), `GENERATOR_VERSION` 2), and the file now holds only its header. The generators repair a finished map that breaks a rule. The repairs run after every random draw, and each one acts only when the map breaks its rule, so a map that kept the rules is unchanged. A cave level with no room for a player start gets a chamber carved in its middle, with the start in it. A settlement with no building to stack a missing cellar or upper floor on gets one house, with the missing level stacked on it. An object off the floor moves to the nearest free cell. The proof: the fingerprints did not change, the update removed 176 lines and added none, and a hash of 20,834 maps (every sweep and fingerprint map, every setting at every width and height from 5 to 16, and the density and hazard options) was identical before and after for all 18,499 maps that kept the rules. An independent review compared 329,544 maps, most at sizes from 5 to 30 squares and 2,952 at sizes up to 100 by 100, with the same result. Most maps that changed were 20 squares or less on the short side, but nine broken maps of 21 and 22 squares changed too. `tests/small-maps.test.ts` asserts each rule on the sizes and seeds that broke it, including those nine, and pins ten small maps that were fine before.

The `content` block pins the frozen base list, not a count. `tests/content/base.json` lists, in order, the floor, object, prebuilt and setting ids on `main` on 2026-12-14. It was written from `origin/main`'s generated core by a small script, not by hand. Each table must start with exactly that list, so inserting, removing or reordering an original row fails the test, and a duplicate id fails it too. Adding a row at the end passes, which is the point: lanes that add content never edit the same line of this file. Each lane pins its own additions in its own test file (creatures in `tests/creatures.test.ts`). Do not edit `base.json` to make a failure go away.

### Generator fingerprints

The fingerprint test builds 104 maps, hashes each one, and compares the result with a committed file. Any change to what an existing seed produces fails the test.

- **Test:** [tests/fingerprints.test.ts](../tests/fingerprints.test.ts)
- **Data file:** [tests/fingerprints/generators.json](../tests/fingerprints/generators.json), one entry per line (104 entries today), LF line endings.
- **How it compares:** the test builds one block of text, one entry per line, and calls Vitest's `toMatchFileSnapshot("./fingerprints/generators.json")`.

The matrix of 104 maps:

| Group | Count | Details |
|---|---|---|
| Default options, seed `gridwalk` | 33 | Every base setting (the list in `tests/content/base.json`). `gridwalk` is the app's default seed. |
| Default options, seed `fingerprint-b` | 33 | Every base setting, a second seed. |
| Non-default size | 6 | 40 by 30 on dungeon, village, forest, cavern, arena and town. |
| Non-default level count | up to 6 | The largest count `levelChoices` offers, on dungeon, village, forest, cavern, tower and arena. Skipped when it equals the default. |
| Density and hazard options | 11 | Density sparse and busy, and hazards many, on dungeon, village and forest. Hazards none on dungeon and forest only: a village has no hazards by default, so that entry would repeat the village default. |
| Shipped samples | 15 | Every entry in `Generators.SAMPLES`. |

Each entry is a key such as `dungeon | gridwalk | default`. Its value is the first 16 hex characters of the SHA-256 hash of `JSON.stringify(serialize(map))`, plus the width, height, level count, floor cell count, edge count and object count. The counts do not add proof. They make a diff readable, because they show whether a change was small or structural.

Why a plain "same run twice" determinism test is not enough: `core.test.ts` builds a map twice in one process and compares the two. Both builds use the same changed code, so they agree with each other even when the code now produces a different map than last month. Only a comparison against a stored result from an earlier commit can notice that. Seeds are a permanent promise to anyone who regenerates a map from a remembered seed, so this gap matters.

How a failure reads: Vitest prints a text diff of the data file. Lines that start with `-` are the committed entries, and lines that start with `+` are what the code produces now. Because every entry is one line, the diff names each moved key, for example `- "dungeon | gridwalk | default": {"hash":"9d15dee6caea2bee",...`. [Fingerprints in depth](#fingerprints-in-depth) explains how to read it.

### Size budget

`npm run build-legacy` fails when `dist-legacy/gridwalk.html` is larger than 1,500,000 bytes. The limit was 750,000 bytes until 2026-12-12, when the owner raised it after measuring load time. The editor is one file that a DM saves and opens offline, so it must not grow by accident. The limit is a tripwire for mistakes such as an embedded picture or a pasted library. It was 510,172 bytes at v0.1.0. Every build prints the size and the budget, so growth shows up in each run's log. Every art or content pull request states the size before and after, and a pull request that adds more than 25 KB (25,600 bytes) to the editor says why in its description. `npm run check`, `npm run e2e` and the site build all run it.

Raising the limit is a deliberate decision. Change `LIMIT` in [scripts/build-legacy.sh](../scripts/build-legacy.sh), say why in the pull request, and add a line under "For developers" in `CHANGELOG.md`.

### In-app self-check

The self-check is a list of thirteen acceptance checks that run inside the phase 1 editor page. The function is `selfCheck()` in [legacy/08-io.js](../legacy/08-io.js). A person can run it from the Help panel (the `?` button) with **Run self-check**. Scripts call it as `Gridwalk.IO.selfCheck()`. Each check returns `{ name, ok, detail }`.

| # | Check |
|---|---|
| 1 | Save then reload gives an identical map. |
| 2 | Sample maps round trip, link both ways, and the first three use every connector type. |
| 3 | The same seed and setting give the same map, for all settings (and the seed is not ignored, and a player start exists). |
| 4 | A schema v1 save migrates to the current version. |
| 5 | Every catalog type has a 2D icon and a first-person form. |
| 6 | Every creature names a real shape and feature, and draws as a token and as a first-person sprite at 64 and 128 px without throwing. |
| 7 | A player copy hides creatures unless asked, and keeps an automatic label such as "Goblin 3" whole. |
| 8 | Every prebuilt builds cleanly. |
| 9 | Every setting names known terrain and objects. |
| 10 | An unversioned (v0) save migrates to the current version. |
| 11 | A player copy hides every secret door, hazard, marker and note. It builds a small level with a secret door, a trap, two DM markers, a label, a cell note and a lava tile, runs `playerView`, and checks that only the visible objects remain and the original is unchanged. |
| 12 | A share link reproduces its map: for a few settings, encode, decode, regenerate and compare, and check that `recoverLink` finds the link again. |
| 13 | Undo then redo restores the same map, using a private history that leaves the real one untouched. |

The self-check exists for the cases the Vitest suite cannot reach. Checks 1, 4 and 13 start from the map that is open in the page, so they run inside the real editor. Checks 5 and 6 need the editor's `ICONS` and `SPRITES` tables, which live in browser-only files (`04-render2d.js` and `05-raycaster.js`). That is why AGENTS.md rule 6 says the self-check fails when an object lacks a 2D icon or a first-person form.

The phase 2 app has no self-check. The self-check is a phase 1 feature.

### Browser tests (Playwright)

The browser scripts drive a real browser through Playwright: Chromium by default, or Firefox or WebKit for the phase 1 scripts (see [Running another browser](#running-another-browser)). Phase 1 is opened from `dist-legacy/gridwalk.html` as a `file://` page. Phase 2 is served from `dist/` by Vite's preview server on port 4173. Run them from the repo root, because the scripts use relative paths. `npm run e2e` is `node e2e/run-suite.cjs chromium`: it builds the editor, runs every phase 1 script in the one list at the top of [e2e/run-suite.cjs](../e2e/run-suite.cjs) (one script per line; add a new script on its own line), keeps going after a failure so one run lists every failing script, then compares the screenshots with `e2e/reference/`. The Firefox and WebKit jobs use the same list.

| Script | Run by | What it exercises | Fails the run on |
|---|---|---|---|
| [e2e/editor-regression.cjs](../e2e/editor-regression.cjs) | `npm run e2e` | The largest script. It drives the editor with the real mouse and keyboard: room, brush, wall, door and object tools, marquee select, move, copy and paste, resize and rotate handles, levels, stair linking, undo and redo all the way down and back, file save and reload, the self-check, sample maps in the Tactical and Parchment styles, export to PNG, first-person walking and collision, using a stair, and timings of the 2D cache. | A console error or page error (console warnings are printed but do not fail), a failed self-check, or an exception. A click or fill on a control that no longer exists times out, which counts as an exception. |
| [e2e/editor-painted-doors.cjs](../e2e/editor-painted-doors.cjs) | `npm run e2e` | The Painted style, zoom, the light toggle, then first person: opening a door with the interact key and checking the map changed, a locked door, a hazard alert, and undo of the door. Then a second page with a fake clock checks torch flicker and door animation (see [Time-based animation in browser tests](#time-based-animation-in-browser-tests)): the light beside a torch changes over one second, a door shows progress strictly between 0 and 1 at about 100 ms and no animation after 300 ms, closing animates too, and the Reduce motion box in Preferences (the gear button) stops both. It writes `e2e/out/q5-door-mid.png` (a half-open door) and `e2e/out/q5-help-reduce-motion.png`. | A console error or page error on either page, a failed Q5 check, or an exception. It prints failed self-checks from the first page but does not fail the run on them. |
| [e2e/editor-door-types.cjs](../e2e/editor-door-types.cjs) | `npm run e2e` | The barred door, curtain, archway, arrow slit and stained glass window (issue #48). Draws all of them in the three 2D styles (`x-doors-tactical.png`, `x-doors-parchment.png`, `x-doors-painted.png`) and in first person at Normal and High (`x-doors-fp-normal.png`, `x-doors-fp-high.png`). Checks that a barred door lets a ray through but stops walking, a curtain stops both, an archway shows no E prompt and E changes nothing, and that the Wall tool and the Edge panel offer the new types. Section 5 opens Bird's-eye over a local http server and checks that an archway has no door leaf and no prompt, E changes nothing, and Walk passes through it (`x-birdseye-archway-overview.png`, `x-birdseye-archway-walk.png`). Firefox and WebKit skip section 5 if Bird's-eye does not start; see Known differences between browsers. |
| [e2e/editor-prebuilts-firstperson.cjs](../e2e/editor-prebuilts-firstperson.cjs) | `npm run e2e` | The setting picker, creating a Deep forest map from a seed, stamping a prebuilt (Tavern common room), undo and redo of the stamp, a round trip, the generator panel controls, and first person in eight settings (forest, tundra, tower, graveyard, volcanic, coast, castle, icecave). Then the share-link checks (`PASS` and `FAIL` lines): a link opened at load, the Share dialog in its exact, edited and hand-drawn cases, links from the generator panel and the new-map dialog opened in fresh pages and compared, a link pasted into an open tab (asks first, Cancel and accept), a markup seed that must inject nothing, invalid and older-version links, the autosave left alone, and the self-check. | A console error or page error, an exception, or any share-link `FAIL`. The run exits with an error status when a share-link check fails. |
| [e2e/editor-print-look.cjs](../e2e/editor-print-look.cjs) | `npm run e2e` | Opens each Print chooser, checks the saved preference and original map, compares a downloaded Player PNG to a hand-cleaned map, counts white margin pixels and black wall pixels, compares every floor pair in grey, checks the Beta label on Print in the style lists and the export dialog, measures an outside wall against an inner wall (at 32, 26 and 70 px a cell, two with a fractional origin) and a door in each, checks that a thin wall and a thick wall close with no notch or bump along all four outside faces, checks that the wall beside an outside door or window has no half-covered pixel, and writes the Print object and creature sheets at 34 px and at 13.5 px enlarged three times (`print-objects-*.png` and `print-creatures-*.png`). | A wrong pixel, size, preference, map byte, chooser or name width, a missing or extra Beta label, an outside wall that is not thinner than an inner wall, a notch or bump at a corner, a half-covered pixel beside a door or window, indistinguishable floor marks for two similar greys, or an exception. |
| [e2e/editor-contact-sheets.cjs](../e2e/editor-contact-sheets.cjs) | `npm run e2e` | Draws contact sheets in the page and saves them as PNG files: icons in three styles, first-person sprites, prebuilts, and settings in two styles. The three compared sheets (`x-icons-tactical.png`, `x-sprites.png`, `x-prefabs.png`) stop at the last row of the frozen base list (`player_start`, and the prebuilt `dock`), read by id from `tests/content/base.json`. Rows added after the base go on growing sheets that are not compared, drawn only when there is something to show: `x-icons-new-<style>.png` (each icon slotted by its footprint, with a second row at 13.5 px a cell magnified without smoothing), `x-sprites-new.png` (each sprite at its true billboard size, at 64 and 128 px high) and `x-prefabs-new.png`. Creatures have sheets of their own. Then renders the dungeon sample as the DM sees it and as a player copy, and exports through the real dialog with and without Player copy. Then runs the self-check. | A console error or page error, a failed self-check, or an exception. It also has a few real assertions for the player copy: hidden items left in the player view, a wrong download name, or a Labels checkbox that does not disable. |
| [e2e/editor-kit-cache.cjs](../e2e/editor-kit-cache.cjs) | `npm run e2e` (Chromium only) | The 2D kit icon cache. On a software canvas (`--disable-gpu --disable-accelerated-2d-canvas`, because a GPU canvas can draw the same shape differently from frame to frame), draws every kit object (and, in a second pass, every creature at 13.5 and 34 px and a little under and over the size where a copy passes `KIT_BIG`, at its own size and resized to 4 by 4) in Tactical, Parchment, Painted and Print, at 34 and 13.5 pixels a cell, at 0, 90, 180 and 270 degrees, once with the cache bypassed (`Render2D.kit.cache.off(true)`) and then three times from a cleared cache (the first request of a look, the second, the third). All must be the same pixels, with 0 differing. Then draws every level of every sample map, in all four styles at 32 and 12 pixels a cell, three times in a row and requires the same pixels, and checks that the cache stays within 600 entries and 12,000,000 pixels. Then pans forest sample level 1 in Parchment at 256 device pixels a cell on a 2880 by 1800 canvas, 12 frames. That zoom is past the level cache, so every frame redraws the view, and the screen holds more looks than the cache keeps. After the first frame, no frame may build more than 6 copies (`Render2D.kit.cache.stats().built`; the fix builds 2 or 3, and main built 9 to 23 a frame after its first because it emptied the cache whenever it filled). With the 88 kit objects that shading batch 2 first had, that screen holds about 8.3 million pixels of looks, so the cap went from 4,000,000 to 12,000,000 pixels; at 4,000,000 it built 37 to 43 copies a frame. The same 12 frames drawn a second time must match. Skipped on Firefox and WebKit. Run against a build from before the fix it stops at once, because `Render2D.kit.cache` does not exist there. With those hooks added to the old build, the three pixel checks and the pan's copy count fail. The bypass reference shares the copy's margin, so the check also counts copies with ink on their outer pixel ring (`Render2D.kit.cache.probe(true)`), which must be none; a margin that crops an object fails that count. `renderToCanvas` keeps creature figures sharp (an export), so the creature pass never meets a figure copied at a smaller scale. A third pass does: a Hill giant at 3 by 3 and resized to 4 by 4, and the Gargantuan Purple worm at 4 by 4 (its own check, 1d), in three styles at 100, 140, 192, 256 and 400 device pixels a cell, drawn on a live frame (`createCache().present`) and compared with `renderToCanvas` inside 0.8 of the token's radius. Where the copy fits, or the figure is drawn straight under `KIT_KMIN`, the two must match within 1 grey level on average. Where the copy is made smaller and blitted up, the live figure must keep at least 0.6 of the reference's sharpness (mean step between neighbouring pixels) and differ by at most 3 levels on average. Two live frames and one with the cache bypassed must match exactly. | Any differing pixel, a pan frame that builds more than 6 copies, a cache over its caps, a console error or page error, or an exception. |
| [e2e/editor-repaint-seam.cjs](../e2e/editor-repaint-seam.cjs) | `npm run e2e` (Chromium only) | The 2D partial repaint (issue 127). On a software canvas (`--disable-gpu --disable-accelerated-2d-canvas`), for every sample map and level, in Tactical, Parchment, Painted and Print, at 32 and 13.5 pixels a cell, it draws the level, makes five edits one at a time the way the editor does (moves the object nearest the top left, one in the middle and one nearest the bottom right by a cell, and paints the first floor cell and a middle one another floor), each with the dirty rectangle the editor marks, repaints with `Render2D.createCache().present`, and compares the kept map with a fresh draw of the edited level (1,160 edits, including 40 on the creature level). No clipped repaint can match a fresh draw pixel for pixel: the browser draws a stroke that crosses the clip a shade differently from the same stroke unclipped (one straight stroke: 1,630 pixels up to 43 levels apart; under a clip that contains it, none). A repaint that issues every draw call of the whole level under the clip differs as much as the real one, and redrawing 1, 2, 4 or 13 extra cells leaves the same 975 pixels at 16 levels or more, so 764 of the 870 edits keep scattered pixels, up to 57 levels in Parchment, on the inked walls and the level frame. The check therefore measures what a DM sees, a line: the longest unbroken run of pixels that differ by 16 grey levels or more along any row or column, with a limit per style and zoom of twice the fix's run and at least 8 pixels (8, 8, 30, 12, 8, 8 for Tactical, Parchment and Painted at 32 and 13.5, and 8, 8 for Print; the fix 0, 2, 15, 6, 0, 0; main 736, 243, 161, 40, 573, 239). It also repeats the issue's repro (village level 2, Tactical, 32 pixels a cell, move the counter one cell), where the column at the repaint's left edge may differ from a fresh draw in at most 16 pixels (main 608, the fix 1), and checks that in Painted a paint of the first floor cell that changes the order of the floor types already there (a whole-level redraw) matches a fresh draw exactly (48 edits). `REPAINT_SEAM_HTML` points it at another build; main fails all three checks. A green run does not prove a repaint is exact, and the limits were measured on Windows only. Skipped on Firefox and WebKit. | A run over its limit, the repro column over 16 pixels, a Painted order change that differs from a fresh draw, a console error or page error, or an exception. |
| [e2e/editor-creatures.cjs](../e2e/editor-creatures.cjs) | `npm run e2e` | Creature tokens (#37), on a software canvas in Chromium. Every creature row names a real shape and feature and draws as a token and as a sprite without throwing; every feature of every shape is some row's, so it is drawn, and every shape a row names has a crop; a figure that throws leaves the map drawing and fails the self-check. A token draws the same pixels at 0, 90, 180 and 270 degrees in three styles. A foe ring is solid red, an ally ring is blue with a light line down its middle, a neutral ring is dashed amber. The badge shows for one and two digits, not for three, and not below 6 px of number. Numbering through the real Object tool is the highest number plus one (a gap is never filled), goes past 99, is one undo with the placing, and paste renumbers an automatic label and copies a written one. The Side select writes a key only when it is not Foe. The Player copy drops creatures by default and, with `{ creatures: true }`, keeps an automatic label whole and cuts a written one to its number, and the Export dialog's Creatures box starts unticked. A test figure calls all six painter methods (`box`, `cyl`, `orb`, `pg`, `bar`, `dot`) in both views. No sprite has ink on its outermost column at 64 or 128 px. `Raycaster.drawSprite` draws into canvases of three sizes. `UI.handoff3d` (served on a made-up http address, because it hands over only off `file:`) adds a `creatures` field with one entry per type on the map, each with a 128 px picture, `w`, `height` and `lift`, and adds none for a map without creatures. In first person, pinned at Normal and High: the figure keeps the proportions of its drawing, a lift raises it by the right share of its height, a hill giant indoors is 1 / 1.3 of its open-sky size, and a Gargantuan and a Tiny humanoid draw (test entries made in the page, so the humanoid shape is checked at both sizes). Writes the first-person pictures listed under the screenshots. | A failed check, a console error or page error, or an exception. |
| [e2e/editor-fp-motion.cjs](../e2e/editor-fp-motion.cjs) | `npm run e2e` | Doors that swing on a hinge and water that ripples. Writes `x-hinge-normal.png`, `x-hinge-high.png` (a wood, a double and a barred door opened from the west and from the east, seen from where the opener stands, at 0, 25, 50, 75, 90 and 100 percent open) and `x-ripple-normal.png`, `x-ripple-high.png` (deep water and shallows at three moments, then with Reduce motion on). Checks that an open door changes no movement, sight or light and draws nothing compared with an empty doorway; that a door opened with E ends on exactly the frames of a door loaded open; that a swing starts on the closed frame and closing ends on it; that on a west and a north edge, from both sides at 0.4 and 0.7 cells, the leaf turns away from the player, no leaf pixel is nearer than the door line, the opening thins out before it ends, and no 10 ms step changes more than 20 percent of the view; that a billboard in front of a turning leaf is drawn whole and one behind it is hidden by a wood leaf and seen through a barred one; that Reduce motion snaps a door open and shut with no animation and holds the ripple on its first frame; that ice does not ripple; that two billboards on one square draw the same with and without an open door elsewhere; and that no error is logged. It pauses the page clock and uses a lantern, not a torch, so frames do not depend on the moment. `FP_MOTION_HTML`, `FP_MOTION_PREFIX` and `FP_MOTION_PICS_ONLY=1` let it take the same pictures from an older build, for before and after sheets. |
| [e2e/editor-fp-detail.cjs](../e2e/editor-fp-detail.cjs) | `npm run e2e` | The first-person detail setting. The step controllers are fed made-up frame costs. High's: frames over 13 ms drop one step and frames at 13 ms or under never do, fast frames rise only when the next step is predicted to fit, nothing rises within five seconds of a drop, the steps never leave the ladder, and the entry measurement picks the expected step. Normal's original rule: it drops on the 26th slow frame in a row, rises on the 241st fast one, resets on a frame in between, and holds 380 rows at 8.5 ms a frame. Then Normal pinned at 380 rows stays there while walking, High pinned at 720 rows takes `fp-high-dungeon.png` and `fp-high-village.png`, High without a pin lands on a step of its ladder, and the detail control and smooth scaling box in Preferences are stored, survive a reload and change the view. It writes `e2e/out/fp-detail-help.png`. It also checks texture size and light samples per square: `debug()` reports `texSize` 64 and `lightRes` 2 at Normal, and 128 and 4 at High. Switching detail inside first person must not throw, must keep the player's position and must change both values. At High, `lightAt()` must be non-zero beside a torch and within 10% of Normal at the centre of the torch's own square, and rebuilding High must give the same light again. Last, with 128 px canvases made to fail, High must walk with 64 px textures and log exactly one warning. | A console error or page error, a failed check, or an exception. |
| [e2e/editor-menu.cjs](../e2e/editor-menu.cjs) | `npm run e2e` | The menus of the [menu reorganisation plan](plans/2026-12-10-menu-reorganisation.md), one section per slice, with real clicks. Since the [rail layout](plans/2026-12-11-rail-layout.md) the bar of slices 3, 6 and 7 is the left part of the line along the bottom. Slice 3, the bar: the canvas keeps the whole stage, Select, Measure and Erase sit on the map's top left and the level button on its top right, and a fitted map starts clear of both; it shows every tool's name, icon and key-caps, and the tool's floor, wall type, door, object or prebuilt; Erase's choices in the bar and at the top of the panel (two by two, no label wrapped) set the same `eraseMode`; Grid, Light and Below are three buttons with icons that light when on, and G, L and H still toggle them; Style is a dropdown with the style's picture, which opens a list of the four styles under its right edge, each drawn at runtime with a reason; Painted changes the style without an undo step, is kept in `gridwalk.style` and redraws the button's picture; Below is greyed out on the lowest level; Esc or a click outside closes the list, and the list keeps keyboard focus (arrows do not nudge the selection, Tab does not start Walk, Enter picks); the bar shows Walk's keys in Walk and Bird's-eye's in Bird's-eye; the Measure label works on the top row under the level button; and the bar fits every tool, with the longest names, at 1200, 1280 and 1440 pixels wide with room to spare (8 px on Linux, 70 px on Windows, whose fonts run about 60 px narrower), and at 1000 px it drops whole key pairs without cutting one. Slice 2, the setting picker under the chip: it opens from "Dungeon ▾", the chip menu and the rail's Setting item, lists every setting (the count is read from `SETTINGS`), changes the setting in one undo step, closes on Esc and on a click outside, reuses its drawn thumbnails, and fits a 1280 x 800 window. Slice 1, the top bar: the map chip's name, picture and menu, Rename map and its undo, Change setting, the view switcher in and out of Map, Bird's-eye and Walk, Undo and Redo, the File menu's six items (the first, Pick a setting, opens the picker with its warning that it replaces the open map), the Save dot, Share, Preferences and its stored detail choice, Help and its self-check, and Esc and typing while walking. It checks that the top bar is pixel-identical in Map, Walk and Bird's-eye outside the view switcher, whose lit button is meant to move, and Show and Style, which turn invisible in place in Walk and Bird's-eye; and that every control keeps its place. It also checks that the top bar keeps its 43 px height (see [First-person A/B check](#first-person-ab-check)), that nothing overflows at 1280 and 1440 pixels wide, and that six levels do not widen the Levels panel. Section 1l, the top bar's names: at 1920, 1480 and 1460 px wide Grid, Light, Below and the Style button show their names on one line, whole and inside their buttons, and under 1460 px (1440 and 1280) they hide again and the toggles are 30 px squares; on a one-level map only Grid and Light show, with no gap where Below was, and with a level below Below keeps its label, lit, and dimmed on the lowest level; no top bar child overlaps another or leaves the bar, and the bar does not scroll; the buttons keep their 30 px height; after switching to Parchment, Painted and Tactical the Style button reads that name; with the longest setting name and a long map name the bar still fits at 1460 and 1480 px and the map's name keeps at least its 2em floor (28 px, the `.mapchip b` min-width) everywhere and 40 px on Windows, and at 1460 px the name The Sunken Keep shows whole on Windows (on Linux's wider fonts it may end in an ellipsis, which the owner accepted on 2026-12-14); and G still flips Grid. It writes `e2e/out/menu-topbar-labels-*.png`. Section 1m, Below only with two or more levels: a one-level map has no Below button and H does nothing there; + Add level in the Levels panel brings Below back, Undo takes it away and Redo returns it; three levels and two keep it, and deleting down to one removes it; and every sample map shows Below only when it has two or more levels. It writes `e2e/out/menu-bar-below-one-level-1440.png` and `menu-bar-below-two-levels-1440.png`. Slice 5, the rail and the panel: the rail's six tools, then Levels, Setting and Map, in order; Select, Measure and Erase on the map; each key picking its tool; a click on the lit rail item closing the panel and the next reopening it (kept in `gridwalk.panel`); a tool key leaving a closed panel closed; Select keeping the Brush panel under its own section; a floor chosen while Select is in use picking the Brush; each tool's own list or choices, no Objects / Prebuilts switch and no All box, the object list's three groups ("Picks for" the setting, Everything else, Usually in other settings) holding every object once, folding a group, the kinds and the prebuilt groups as folded rows with a count (the groups with a drawn shape, see `editor-library-rows.cjs`) and no pictures, Open all and Close all, search across the groups, a pick from the list updating the bar, a setting change through the picker keeping the chosen object, a door from the list picking the Door tool, the last floor reachable at 1200 x 760, and the dimmed tools in Walk and Bird's-eye, where a click goes back to the map with that tool, and where a tool's panel shows the Levels panel instead (Esc brings the tool's panel back, and the Levels item closes and reopens the panel while walking). Slice 4, the levels list in the Levels panel and the level button on the map: the button names the current level, its list switches level and closes, and the rail's Levels item counts the levels; one line per level with its elevation, a click switches level, + Add level and its undo, the right-click menu (real right-clicks) with Rename, Move up, Move down, Duplicate and Delete and one undo step for each, Delete disabled for a single level, Esc and a click outside close the menu, the list and the level button stay usable in Walk and Bird's-eye, the panel's buttons work like the menu's, twelve levels can be reached without changing the canvas, and the quick tools and the level button stay apart at 1200, 1280 and 1440 pixels. Slice 6, the Walk bar: in Walk the bar shows "Walk", the keys WASD, E, Esc and ?, and the mouse mode with Hold and drag lit by default (nothing saved) and no pointer capture on entry, with Show and Style invisible in place; the first-person canvas still fills the map area, and the minimap and top line sit below the level button; a click on Mouse lock and then on Hold and drag lights each, reaches the walker, is kept in `gridwalk.fpMouse`, is no undo step, is not in the saved map, and leaves no focused button, so WASD still moves the walker; a drag turns the view without capturing the pointer; M in Hold and drag says where Mouse lock is; ? opens the keyboard shortcuts and Esc closes them in Walk; a click on Level 2 walks on Level 2 and the list marks it; + Add level keeps the list on the walker's level, and a level with no floor says so; the stairs move the list's mark; Esc goes back to Map on the level walked last, with the tool, Show and Style back in the bar; after a reload a saved Mouse lock still wins, and with nothing saved Walk starts in Hold and drag without capturing the pointer; clicking Mouse lock stores it and does not capture the pointer until a click on the view (whether headless Chrome then grants the lock is printed, not checked); at 1200 x 760 every key and both mouse choices fit inside the bar; and, while walking, Move up on the walked level keeps it walked and marked on its new line, a click on the line it left walks the level now there, Undo and Redo of the move keep walker and list together, E then opens a door in exactly one undo step and one Undo closes it in the map and in the walker's collision, Delete level on the walked level ends Walk with a message and one Ctrl+Z brings the map back byte for byte, Undo of a Duplicate whose copy is walked ends Walk with a message naming Redo, Undo of the room the walker stands in moves it to the nearest floor in another room and keeps Walk open, and Undo of the last room on the walked level ends Walk with a "no floor left" message. With nothing saved, a drag on the view turns the walker. Slice 7, the Bird's-eye bar: in Bird's-eye the bar shows along the bottom, with "Bird's-eye", the keys Drag turn, Right+drag pan and Wheel zoom, and Levels (Stacked lit by default, or Side by side), Refresh and New tab, with Show and Style invisible in place; the old bar at the bottom of the view is gone, and the embedded page hides its own bar; a click on Side by side or Stacked reaches the page (`<body data-levels>`), is kept in `gridwalk.levels3d`, is no undo step, is not in the saved map, and leaves no focused button; the page ignores the same message from anything but its parent frame, and a layout it does not know; Level 2 picked with the level button sends the page `gridwalk:level` with that level's id; after a level is moved or added, Refresh shows a dot and says it is needed, the list still picks the right level in the page (by id), and Refresh clears the marker; Refresh hands over the edited map on the current level and reloads the page, still side by side; New tab opens the page in its own tab (the popup is caught), side by side and with its own bar; the Map button and Esc go back, with the tool, Show and Style back in the bar; after a reload the bar and the page start side by side; and at 1200 x 760 the keys, both layouts, Refresh and New tab fit inside the bar (the slack is printed). Slice 8, Tab between controls (issue 75): with real key presses, the map has the keyboard when a map opens and shows no ring; Tab on the map starts Walk, and Esc or Tab in Walk gives the keyboard back to the map with no ring; a click on the map gives it the keyboard with no ring; from the first top-bar button, Tab walks the top bar, the rail, the panel, the tools on the map and the level button, ends on the map with its ring, and never starts Walk; Shift+Tab walks the same stops back and never starts Walk; tool keys work from a focused button; Enter on a rail item keeps the keyboard on it; Tab inside an open menu stays in the menu; and screenshots `e2e/out/tab-focus-*.png` show the ring on a tool button and on the map in each of the four looks (look at them). This script serves the editor over a local http server instead of `file://`, because Bird's-eye needs one. Sections 1 to 6 replace the 3D viewer with a stub page; slice 7 serves the real `prototypes/spike3d/index.html` and answers its three.js request with an empty script, so the page's own message listener is tested but nothing is drawn in 3D (it shows its "three.js did not load" card). It writes `e2e/out/menu-*.png`. | A console error or page error, a failed check, or an exception. |
| [e2e/editor-standees.cjs](../e2e/editor-standees.cjs) | `npm run e2e` | The printable creature standees (#37), on a software canvas in Chromium, with `window.print` stubbed so no print dialog can open. File, Print creature standees opens a dialog; with no creature on the level it says so and both buttons are disabled; otherwise it lists each creature type with the number on the level as its count and totals the standees and pages, and a count of zero everywhere disables both buttons. The dialog has no one-word last line at 1280 and 390 px. The sheet gives each standee its creature's side and closing number, sizes its panels from the first-person billboard, places every standee inside the 0.4 inch margins without overlap on Letter and A4, draws nothing in the outer 0.3 inch, and adds nothing to the kit cache. The pages are 2550 by 3300 pixels on Letter and 2480 by 3508 on A4. The print check: with `page.emulateMedia({ media: "print" })` the app is hidden, each page is an image 816 by 1056 CSS pixels, a 1 by 1 standee's base works out to 96 CSS pixels wide within one, and, in Chromium only (`page.pdf()` exists only in headless Chromium), `page.pdf()` on Letter and on A4 has one PDF page for each sheet (the repo has no PDF parser, so it counts `/Type /Page` objects). Save pages as PNG downloads one PNG for each sheet. It prints the time to draw 30 standees. This proves the layout and the print rules, not how a real printer scales a page or how a standee folds on paper. | A failed check, a console error or page error, or an exception. |
| [e2e/editor-mat-sheet.cjs](../e2e/editor-mat-sheet.cjs) | `npm run e2e` | Opens the mat dialog, checks the Beta label on the File menu row and the dialog heading, coordinates, legends, section bounds, hidden information, page margins, unchanged saves and repeatable drawing. Checks ink in each square of rotated and split objects, compares every PNG with and without a mid-save floor edit, and checks that output preserves undo, redo and the dirty flag. Checks that opening the dialog clears a held print, so Ctrl+P prints the editor again, and that every saved PNG, DM and Player copy, records 300 dots per inch directly after `IHDR`. Exercises the print cap, PNG names and batches, and physical page sizes on Letter and A4. Checks that no printed or saved sheet goes through `canvas.toBlob`, which Chromium encodes in idle time, and that nine sheets save in under three seconds each while the page is busy every frame (Chromium's idle-time wait took up to 6.7 seconds a sheet). Headless Chromium also counts PDF pages and times drawing 60 and 200 squares across. | A failed check, a browser error or a missed time limit. |
| [e2e/editor-library-rows.cjs](../e2e/editor-library-rows.cjs) | `npm run e2e` | The library's folding rows (#82), at 1280 and 1700 px wide. Each of the three Objects group headings ("Picks for" the setting, Everything else, Usually in other settings) and each of the five Prebuilts group rows has a small drawn shape (an `<i class="grp-mark">` holding an inline SVG in the rail's icon style), 14 to 16 px, hidden from screen readers and drawn in the heading's text colour; the five Prebuilts shapes differ; the kind rows (Doors, Hazards, Furniture, Creatures and the rest) and the Recent heading have none; no heading or folding row holds a canvas or a strip; every row still shows its name and count; Enter folds a row and a focused row keeps a ring that is not a left stripe; Open all, Close all and search work in both panels; and a setting change keeps the creature tiles (the same canvas objects, marked before the change). It writes `e2e/out/library-rows-{objects-folded,objects-open,prebuilts-folded,prebuilts-open}-{1280,1700}.png` (look at them). | A failed check, a console error or page error, or an exception. |
| [e2e/editor-rotate-badge.cjs](../e2e/editor-rotate-badge.cjs) | `npm run e2e` | The rotate badge on the object the Object tool just placed ([plan](plans/2026-12-12-rotate-badge.md)), with real mouse and keyboard input. A 2 by 1 object placed with a click shows the badge outside its top-right corner, with a pointer cursor and no placement ghost while the pointer is on it; a click on it turns the object +90 and swaps its footprint, places nothing and is one undo step, the badge stays and follows the object, and each Undo takes back one turn; Shift+click turns it the other way (270 from 0); a badge click and then a click elsewhere adds exactly one object; the badge goes away on the next click on the map (an Alt+click on empty floor), a tool change, an undo, a redo, a level change and after about eight seconds (the script waits for it), and leaves the undo history alone; R still turns the next placement; a creature gets no badge, a numbered label and one undo step; a prebuilt stamp gets none; a PNG render of the map is identical with and without the badge, the map on screen differs, and Walk shows none; at zoom 5 and zoom 128 the badge appears, stays outside the object and turns it, and a click 9 px from its centre still hits; a second click at the same spot turns the object again and places nothing; Alt+click on the badge spot turns nothing; no badge shows while its object is off screen; Esc dismisses it; and screenshots `e2e/out/rotate-badge-{tactical,parchment,painted}{,-hover}.png`, `rotate-badge-zoom-{5,128}.png` and `rotate-badge-hover.png` (look at them). The editor has no print page: `renderToCanvas` is the one path to an image, so the PNG check covers it. Set `BADGE_PICS` to a folder to copy the pictures there too. | A failed check, a console error or page error, or an exception. |
| [e2e/editor-hover-card.cjs](../e2e/editor-hover-card.cjs) | `npm run e2e` | The hover cards on the rail's drawing tools (#76), with real mouse and keyboard input. The card's name, key, hint and modifier keys are compared with the `TOOLS` table read from `legacy/03-editor.js`. It checks that the card waits before it shows, switches at once from tool to tool, and closes on a press, Esc, a scroll, a dialog or a menu. It also checks that a touch pointer never opens it, that Tab focus opens it with no delay, and that no rail tool keeps a browser tooltip while the panel is open. It writes `e2e/out/x-hover-card-*.png`. | Any `FAIL` line, a console error or page error, or an exception. |
| [e2e/editor-pack-sewers.cjs](../e2e/editor-pack-sewers.cjs) | `npm run e2e` | The Sewers pump house, the first #46 pack. The wheel, pump, pipe and silt fan appear under Everything else in Sewers and under Usually in other settings in Dungeon, and never under Picks for. It stamps the Sluice pump house, checks that all four pieces are on the map, walks the catwalk in first person at Normal and High, and writes five review images, `e2e/out/pump-house-{tactical,parchment,painted}.png` and `pump-house-walk-{normal,high}.png`. | A failed assertion, a page error, or an exception. |
| [e2e/editor-settings-new.cjs](../e2e/editor-settings-new.cjs) | `npm run e2e` | Review pictures for every setting added after the base library, found by comparing the settings with `tests/content/base.json`. For each one it generates a map from the seed `gridwalk`, draws level 1 in the three styles, and walks it at Normal and High. It writes `e2e/out/<setting id>-{tactical,parchment,painted}.png` and `<setting id>-walk-{normal,high}.png` for a person to look at. It compares nothing. | A page error, or an exception. |
| [e2e/app-smoke.cjs](../e2e/app-smoke.cjs) | `npm run e2e:app` | The phase 2 app: paint, wall, undo, open samples, switch to 3D, walk forward with the keyboard, open a door, and return to 2D. It prints whether the canvases exist, whether the player moved, and whether undo is enabled after a door opens, but it does not compare those values with anything. | A console error or page error, or an exception (including a button that cannot be found). It does not run a self-check. |

`npm run e2e` is the Chromium run. `npm run e2e:firefox` and `npm run e2e:webkit` run the same phase 1 scripts in the other two browsers.

`npm run e2e` first runs `npm run build-legacy`, then runs the phase 1 scripts one after another, then compares 18 of their screenshots with reference images (see [Comparing screenshots with reference images](#comparing-screenshots-with-reference-images)). If a script fails, the later scripts still run, and the last line lists every script that failed. A failed build stops the run before any script. In CI the phase 2 step runs even when the phase 1 step fails, so one run reports both.

The scripts reach into the page through test hooks: `window.Gridwalk` for phase 1 and `window.__gridwalk3d` for phase 2. They also call helper methods on `Gridwalk.Raycaster` such as `poke` (set the player position) and `debug` (read it). Those names are kept on purpose, as AGENTS.md explains. Three more hooks serve the motion checks. `setReduceMotion(bool)` is what the Preferences dialog calls. `lightAt(x, y)` returns the light sample at a map position, as last computed (each drawn frame recomputes it, and turning reduced motion on or off recomputes it at once). `doorAnims()` returns the door animations still running, each with a `progress` from 0 to 1. `pinRipple(n)` holds the water ripple on frame `n` (0 is the plain texture), or follows the frame time again when `n` is null. `pinClock(ms)` holds the clock that torch flicker and the ripple read, or follows the frame time again when `ms` is null. Water ripples and torches flicker with the clock, so a script that takes a first-person reference screenshot pins it (`pinClock(0)`) next to the detail pin: `editor-regression.cjs`, `editor-painted-doors.cjs` and `editor-prebuilts-firstperson.cjs` do. Reduce motion holds the ripple on frame 0 without a pin, which is why the High references (taken under Reduce motion) and `npm run fp-ab` need none.

First person draws at a number of rows that depends on how fast the machine is, so every script that takes a first-person screenshot pins it first with `Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 })`. Every reference first-person screenshot was taken at 380 rows. A pin lasts until the page reloads or `setDetail` is called again. `setDetail(level, opts)` is what the Preferences dialog calls (`level` is `'normal'` or `'high'`; `opts.rows` pins a row count and turns adaptation off unless `opts.adapt` is given), and `setSmooth(bool)` switches smooth scaling. `debug()` also reports `detail`, `adapt`, `smooth`, `ladder` (the row counts it can step between), `rows` (the pin, or 0), `texSize` (64 or 128) and `lightRes` (2 or 4). The step logic is exposed as pure functions for tests: `stepper(options)`, `entryRung(ladder, index, cost)` and `ladderFor(level, viewHeight)`.

#### Running another browser

Every phase 1 script (`e2e/editor-*.cjs`) launches its browser through one helper, [e2e/browser.cjs](../e2e/browser.cjs). The environment variable `E2E_BROWSER` picks it: `chromium` (the default), `firefox` or `webkit`. Chromium keeps exactly the launch it always had (full Chromium through `channel: 'chromium'`, or `CHROME_PATH` when set), so Chromium runs and the 18 reference screenshots are unchanged. Firefox and WebKit launch Playwright's own builds with no Chromium-only flags. `e2e/app-smoke.cjs` (phase 2) and `scripts/fp-ab.cjs` stay on Chromium.

```
npx playwright install firefox webkit    # once; add --with-deps on Linux
npm run e2e:firefox
npm run e2e:webkit
```

Both npm scripts call [e2e/run-suite.cjs](../e2e/run-suite.cjs), a small Node runner that builds the editor, runs every phase 1 script in turn with `E2E_BROWSER` set, keeps going after a failure so one run lists every failing script, and exits non-zero if any failed. It exists because `E2E_BROWSER=firefox npm run e2e` does not work in Windows PowerShell. You can also run one script by hand in Bash: `E2E_BROWSER=webkit node e2e/editor-menu.cjs`. In PowerShell set `$env:E2E_BROWSER = 'webkit'` first.

The screenshot comparison with `e2e/reference/` runs for Chromium only (and only on Linux, as before). Firefox and WebKit run the behaviour checks and still write their screenshots to `e2e/out/`, which the scripts share, so look at them after each run before you start the next browser. A full run takes about four to five minutes per browser on the author's Windows machine.

A check that cannot work in a browser is skipped on that browser only, and the script prints `skipped on <browser>: <reason>`. A skip is never added for Chromium and never replaces a check that works. The skips are listed in [Known differences between browsers](#known-differences-between-browsers).

#### Known differences between browsers

Recorded from two full passes in each browser on 2026-12-12 (Windows 11, Playwright 1.65.2's Chromium, Firefox and WebKit).

Skipped checks:

| Browser | Check | Why |
|---|---|---|
| Firefox, WebKit | `editor-door-types.cjs` section 5, the Bird's-eye archway walk, only when Bird's-eye does not start within 30 seconds | On the Linux CI runner, Firefox's Bird's-eye page did not start within 30 s (pull request #155, 2026-12-14); the cause was not investigated. The section passes in Firefox and WebKit on Windows and in WebKit on Linux. The script prints `skipped on <browser>: Bird's-eye archway walk (section 5) (Bird's-eye did not start within 30 s)`. In Chromium a Bird's-eye page that does not start is a failure. |
| WebKit | `editor-menu.cjs`: "Esc gives focus back to the setting button" (the check is named "Esc closes the picker and gives focus back to its button" in Chromium and Firefox) | Safari and WebKit do not focus a button when it is clicked, so the menu has no opener button to return to and focus ends on the page body. The picker still closes; only the focus assertion is skipped. A keyboard user who opens the picker with Enter or Space is not affected, because that does focus the button. |
| WebKit | `editor-menu.cjs`: "a mouse click on a button keeps the keyboard on that button", "Tab after a mouse click moves to the next button" and "Shift+Tab after that moves back through the buttons" (Tab order, issue 75) | Safari and WebKit do not focus a button when it is clicked, so after a click the keyboard is on the map, and the next Tab starts Walk. A Safari user who clicks a button and then presses Tab enters Walk instead of moving to the next button; Shift+Tab, or Tab from a button reached by keyboard, behaves as in the other browsers. Firefox on Windows and Linux focuses a clicked button and passes these checks; Firefox on a Mac does not focus a clicked button either, and has not been run here. |
| WebKit on Windows | `editor-fp-modes.cjs`: the four AudioContext checks for sound in Walk (made, suspended, reused, turned off) | Playwright's WebKit build for Windows has no Web Audio (`AudioContext` is undefined), although Safari has it. The script checks instead that turning sound on makes nothing and Walk still works, and prints `skipped on webkit: the four AudioContext checks ... (this browser build has no Web Audio)`. The skip follows the missing feature, not the browser name, so it does not apply where WebKit has Web Audio. |
| WebKit (any browser that refuses the pointer lock) | `editor-menu.cjs`: "? with the pointer captured opens the shortcuts, frees the pointer, and stays in Walk", "Esc then closes the shortcuts and stays in Walk" and "M frees the mouse and Walk stays open". `editor-fp-modes.cjs`: "no mouse prompt while mouse look is on", "M frees the mouse and first person stays open" and "clicking the view hides the mouse prompt" | Headless WebKit refuses the pointer lock that entering Walk or a click on the first-person view asks for, so these checks cannot start. Each script prints a `skipped on webkit: ... (this browser refused the pointer lock ...)` line. The guard follows the refusal, not the browser name: Chromium and Firefox grant the lock and run the checks. |
| Firefox, WebKit | The screenshot comparison with `e2e/reference/` | The references are Chromium on Linux. `e2e/run-suite.cjs` prints `skipped on <browser>: screenshot comparison with e2e/reference (the references are Chromium on Linux)`. |
| Chromium on Windows and macOS | The screenshot comparison with `e2e/reference/` (`npm run e2e`) | Chromium only compares on Linux. Elsewhere `compare-screenshots.mjs` prints `Screenshot comparison skipped on win32 (the references are from Linux). Set SCREENSHOTS=compare to run it anyway.` (the platform name is `win32` or `darwin`) and the run still passes. |

Not skipped, but treated differently:

- Firefox prints a browser warning, "Layout was forced before the page was fully loaded", for the Bird's-eye 3D page. `E2E.ignoreConsole` in `e2e/browser.cjs` drops that one message on Firefox so the "no console errors" checks stay meaningful. Every other console warning or error still fails them.
- `editor-measure.cjs` takes each screenshot only once it differs from the one before the action (`shotUntilDiffers`, up to 5 s), because the canvas repaints in a later animation frame and WebKit returned the previous frame otherwise. The check still compares the same images. The wait is on for every browser.
- The browser scripts wait for the state a check reads, not for a fixed time, wherever the state arrives asynchronously: the Bird's-eye view closing after Esc, the walker moving (the key is held until the position changes), the pointer lock arriving, a resize reaching the bar's layout observer (two animation frames), the share toast, the autosave debounce and the paste dialog. Each such wait ends in `.catch(() => {})`, or has its own cap that returns (the `editor-measure.cjs` loop after 5 s, the resize wait after 1 s), so a timeout falls through to the check, which then fails with its own detail. Checks that assert nothing changed, and the door and window checks that assert the walker was stopped, keep a fixed hold.
- In WebKit only, `e2e/browser.cjs` makes `page.click`, `dblclick`, `hover`, `check` and `uncheck` skip Playwright's "stable" wait (`force: true`). In headless WebKit on Windows the animation frames that wait needs sometimes never arrived, and a click on a visible button timed out after 30 s, in a different script on each full run. The click still scrolls the element into view and hits its centre. Chromium and Firefox keep the full wait.
- `editor-menu.cjs` marks the Bird's-eye page's document before it clicks Refresh, and waits until the frame holds a finished document without the mark. A wait that only read the frame could pass on the old page while WebKit was still loading the new one, and a later check then read the new page before it had its level. The page hears the editor's messages a moment later, so each check that expects the page to change waits up to 5 s for the change; a check that expects nothing to change keeps its short fixed wait. The script also gives the file chooser 15 s instead of 3 s to open. The checks assert the same thing in every browser.
- `editor-menu.cjs` keeps one `filechooser` listener for the whole script, registered right after the page opens, and that listener answers every chooser with no file. A `waitForEvent` per check made Playwright switch its chooser interception off and on between Open and Ctrl+O, and Playwright does not wait for that switch to reach the browser. `askForFile` presses or clicks the trigger, waits 5 s for a new chooser, repeats the trigger once, and then waits the full 15 s. Firefox on CI once sent no chooser for Ctrl+O right after the Open chooser was answered (run 49070125479). Only on Firefox, if no chooser arrives, the check passes on proof that the editor called `click()` on `#fileInput` (an init-script spy). A `NOTE:` line in the log marks a repeated trigger and each Firefox fallback. Chromium and WebKit still need the native chooser.

Visible differences in screenshots (looked at, none a defect): Firefox and WebKit draw number boxes without spinner arrows, draw the "Overhead" drop-down with their own arrow, and wrap some panel text one word differently. Frame rates in first person differ (Firefox showed 60 fps where WebKit showed 33 on the same machine), which is why every first-person screenshot pins detail first.

WebKit on Linux or Windows approximates Safari but is not Safari. It shares Safari's engine and many of its quirks, but not its pointer lock, print, clipboard, file-picker or iPad touch behaviour. A real check on a Mac and an iPad stays manual.

### Continuous integration

Three workflows live in [.github/workflows/](../.github/workflows/).

| Workflow | File | Runs when | What it does |
|---|---|---|---|
| CI | [ci.yml](../.github/workflows/ci.yml) | Every push to `main` and every pull request | Installs with `npm ci`, regenerates the core with `npm run sync-core` and fails if `src/core/gridwalk-core.js` changed, then runs `npm run check`. The fingerprint test runs inside `npm run check`. |
| Browser tests | [e2e.yml](../.github/workflows/e2e.yml) | Every pull request that changes more than docs (it ignores `docs/**` and `**/*.md`), and by hand from the Actions tab | Runs a matrix of three jobs, Chromium, Firefox and WebKit, with `fail-fast: false` so one browser failing does not hide the others (a check named `e2e (chromium)`, `e2e (firefox)`, `e2e (webkit)`). Each installs its browser with `npx playwright install --with-deps` (Chromium keeps `--no-shell`). Chromium runs `npm run e2e` (with the screenshot comparison) and `npm run e2e:app`; Firefox and WebKit run `npm run e2e:firefox` or `npm run e2e:webkit`, the behaviour checks only. Each job uploads `e2e/out/` for 14 days: Chromium as `e2e-screenshots` (the name `npm run screenshots:fetch` downloads), the others as `e2e-screenshots-firefox` and `e2e-screenshots-webkit`, and writes a job summary with a download link, the list of PNG files and the list of screenshots that differ from their reference images. A newer push to the same pull request cancels an older run. |
| Publish site | [pages.yml](../.github/workflows/pages.yml) | By hand only | Runs `npm test`, then `npm run build:site`, then deploys to GitHub Pages. It does not run the browser tests or the core-sync check. |

The browser workflow does not run on a push to `main`. The pull request run is the gate.

## What a green run proves, and what it does not

A green `npm run check` proves:

- The TypeScript compiles.
- All the unit tests pass: the schema, migration, generator, content, history, navigation, fingerprint, map sweep, player copy, share link, share-link fuzzing and flicker assertions listed above.
- None of the pinned maps changed (the fingerprint file matches). Settings and options outside the matrix are not pinned.
- No swept map broke a rule it used to keep, and no known failure was fixed without the list being updated.
- Both apps build, and the single-file editor is inside its size budget.

In CI, a green CI workflow also proves the generated core matches `legacy/`.

A green browser run (`npm run e2e` and `npm run e2e:app`) proves only this:

- Nothing threw an exception, and no console error or page error appeared during the scripted steps.
- The in-app self-check passed, in the three scripts that enforce it (regression, contact sheets, and the share-link block of the prebuilts script).
- The screenshots were produced.
- Every control the scripts click still exists, because a click on a missing control times out and fails the run.
- On Linux, including CI, 18 chosen screenshots match their reference images. Elsewhere this comparison is skipped.

A green browser run does not prove:

- **That the logged values are right.** The scripts print many values (object counts, positions, frame rates, timings, whether the canvases exist, whether the player moved) with `log(...)`. Nothing compares them with an expected number. Some scripts do assert other things, as the "Fails the run on" column in the table above says, but a value that is only logged can be wrong while the run stays green.
- **That the screenshots look right.** Only 18 of about 180 screenshots are compared with a reference, and only on Linux. A matching screenshot proves the look did not change since the reference was accepted, not that the reference was right. The other screenshots, including most first-person views, are still checked only by a person opening them.
- **That the editor feels right with a real mouse.** Nothing in this project has been tried by a person with a real mouse and a real GPU. All browser runs so far used scripted headless browsers with software rendering: Chromium, Firefox and WebKit in CI, and Chromium locally.
- **That it works in Safari.** Chromium, Firefox and WebKit run the phase 1 scripts, but WebKit is not Safari (see [Known differences between browsers](#known-differences-between-browsers)). Phase 2 is Chromium only. Screenshots are compared in Chromium only.
- **That maps are fun.** The generators produce valid maps. Nobody has judged whether they play well.
- **That the first-person timing is stable.** The walking scripts press keys for a fixed number of real milliseconds, so the final position depends on machine speed.

A green fingerprint run proves that output did not change. It does not prove the output is good.

## Fingerprints in depth

### When an update is legitimate

An update is legitimate when the generator change was intended. [AGENTS.md](../AGENTS.md) rule 3 says not to change how an existing generator consumes random numbers unless the owner asked. So the question to ask before you update is whether the owner asked for this change to old seeds. If yes, update. If no, treat the failure as a bug.

Three kinds of changes are legitimate without a bug:

- **A new sample map.** The matrix gains an entry, so the file and the frozen hash change together (see the steps below). A new setting is not one of these: the matrix loops over the base settings only, so a new setting adds no line, and a content pull request must leave `generators.json` byte-identical.
- **An owner-requested generator change.** Lines for the affected setting change. Lines for other settings must not.
- **A save-format change** that has a schema version bump. Every hash changes, because the hash covers the saved form. This is expected and should come with a migration test.

### When an update is not legitimate

An update is not legitimate when an unrelated change shifted the random stream. Typical causes are a new `g.r()` or `g.int()` call placed in the middle of a generator, a helper that now draws one more number, a changed loop order, or a new default property on every cell or object. In that case, fix the code so old seeds keep their maps. Do not regenerate the file to make the failure go away.

### The exact steps

1. Make the intended change in `legacy/06-generators.js` (or the file you meant to change).
2. Run `npm run sync-core` if you edited a core file.
3. Run the update command:

   ```
   npm run fingerprints:update
   ```

   This runs `vitest run tests/fingerprints.test.ts -u`. It will not rewrite the file by itself, on purpose: the test first checks the SHA-256 of the whole matrix text against the literal `FROZEN_SHA256` in `tests/fingerprints.test.ts`, and a literal cannot be rewritten by `-u`. So for an owner-requested change, comment out that one `expect(...).toBe(FROZEN_SHA256)` line, run the command, then restore the line. The command now rewrites `tests/fingerprints/generators.json` from the current code.
   After reviewing the diff, print the new hash and paste it over `FROZEN_SHA256`:

   ```
   node -e "const c=require('crypto'),f=require('fs');console.log(c.createHash('sha256').update(f.readFileSync('tests/fingerprints/generators.json')).digest('hex'))"
   ```

   The hash of the file's bytes equals the hash of the matrix text, because the test writes the text to the file unchanged (LF line endings). Run `npm run fingerprints:update` once more with the line restored: it must pass.
4. Review the diff (next section).
5. Bump `GENERATOR_VERSION` in `legacy/06-generators.js` (and run `npm run sync-core` again). Share links record it, and a link made under an older number opens with a warning that the map may differ. Skip this step only when no existing seed gives a different map.
6. Add a line under `## [Unreleased]` in [CHANGELOG.md](../CHANGELOG.md) that says old seeds changed, and for which settings. For example: "The dungeon generator now places doors differently, so existing dungeon seeds give different maps."
7. Commit the data file and the new `FROZEN_SHA256` in the same commit as the generator change.
8. Run `npm run check`.

The data file is committed on purpose. If it is missing, a local run writes a new one and passes, because Vitest writes new snapshots when it is not in CI. In CI, Vitest does not write snapshots, and a missing file fails the run. So never delete the file to clear a failure.

### How to review the diff

Run:

```
git diff tests/fingerprints/generators.json
```

Then ask these questions, in order.

1. **Are there only added lines?** Then the matrix grew (a new setting or sample). That is normal.
2. **Are the changed lines only the settings you meant to change?** Each key starts with the setting id, so scan the first word of every changed line. A change to a setting you did not touch means the change leaked.
3. **Did only the hash change, or did the counts change too?** A changed hash with identical width, height, levels, cells, edges and objects means a subtle change, such as a different position for one object. Changed counts mean a structural change.
4. **Do many keys across many settings move at once?** That points to something shared: a seeded-stream helper, `serialize`, a default value in `makeCell`, `makeEdge` or `makeObject`, or a catalog default. Find that shared cause before you accept the diff.
5. **Is every key still unique, and does the file still end with `}`?** The test checks key uniqueness itself.

Regenerating the file twice on one commit gives a byte-identical file. This was checked when the test was written, and again by an independent review. If two regenerations on one commit ever differ, something in the matrix uses a non-seeded source such as `Math.random` or `Date`, and that is a real bug.

## Screenshots

### Where they go

Every browser script writes into `e2e/out/`, which is gitignored. The folder is created on demand. Old files stay until you delete them, so a stale picture from an earlier run can sit next to a fresh one. Check the file time when a picture looks wrong.

### The screenshots worth looking at

| File | What it shows | Script |
|---|---|---|
| `x-icons-tactical.png`, `x-icons-parchment.png`, `x-icons-painted.png` | The 2D icons of the later part of the object catalog, in three styles. | contact sheets |
| `x-sprites.png` | The first-person sprites of the later part of the catalog. | contact sheets |
| `x-prefabs.png` | The prebuilt rooms and scenes of the frozen base list, up to the last base prebuilt, `dock`. Later prebuilts are on `x-prefabs-new.png`, which is not compared. | contact sheets |
| `x-creatures-tactical.png`, `x-creature-sprites.png` | A fixed list of the humanoid creatures of part 1 (the list is written in the script, so adding creatures never changes these two): the tokens in the Tactical style as foe, ally and neutral at true size, and their first-person sprites at 64 and 128 px. Compared with a reference on Linux. | contact sheets |
| `x-creatures-all-tactical.png`, `x-creatures-all-parchment.png`, `x-creatures-all-painted.png`, `x-creature-sprites-all.png` | Every creature in the catalog, in the same layout. They grow with each creature pull request and are not compared: they are for a person to open. | contact sheets |
| `x-standees-letter-<n>.png`, `x-standees-a4-<n>.png`, `x-standees-dialog.png`, `x-standees-dialog-390.png`, `x-standees-letter.pdf` | The standee sheet for a Medium humanoid (three, with an ally), a Large beast, a flyer and the ancient red dragon, at 300 dpi on Letter and A4, and the dialog at 1280 and 390 px. Not compared | `e2e/editor-standees.cjs` | contact sheets |
| `x-creature-fp-normal-2cells.png` to `x-creature-fp-high-8cells.png`, `x-creature-fp-gargantuan-*.png`, `x-creature-fp-tiny-normal-2cells.png`, `x-creature-fp-ceiling-*.png`, `x-creature-export-*.png` | An ogre 2, 4 and 8 cells ahead at Normal and High, a Gargantuan humanoid indoors (a test entry: no Gargantuan row ships in part 1), a Tiny one, a hill giant indoors and under open sky, and the two Player copy exports. Not compared. | creatures |
| `x-hinge-normal.png`, `x-hinge-high.png` | A wood, a double and a barred door opened from each side, at six points from closed to open, seen from where the opener stands, at Normal and High. | fp motion |
| `x-ripple-normal.png`, `x-ripple-high.png` | Deep water and shallows at three moments, and the same with Reduce motion on. | fp motion |
| `x-settings-tactical.png`, `x-settings-painted.png` | A generated map for each setting, from the eighth setting onward. | contact sheets |
| `y-fp-forest.png`, `y-fp-tundra.png`, `y-fp-tower.png`, `y-fp-graveyard.png`, `y-fp-volcanic.png`, `y-fp-coast.png`, `y-fp-castle.png`, `y-fp-icecave.png` | First person in eight settings. | prebuilts |
| `d1-fp-start.png`, `d2-fp-walk.png`, `d3-fp-level2.png`, `d4-fp-ship.png`, `d4-fp-village.png` | First person at the start, after walking, on a second level, and on two other samples. | regression |
| `b-dungeon-tactical.png`, `b-dungeon-parchment.png`, `b-village-tactical.png`, `b-village-parchment.png`, `b-ship-tactical.png` | Sample maps in the Tactical and Parchment styles. | regression |
| `p1-dungeon.png` to `p5-fp-door.png` | The Painted style, zoomed, with lights off, and a first-person door. | painted doors |
| `fp-high-dungeon.png`, `fp-high-village.png`, `fp-detail-help.png` | First person at High detail pinned at 720 rows, at the dungeon start and at the village start, and the Preferences dialog with the First-person detail and Smooth scaling controls. | fp detail |
| `menu-bar-brush-1200.png` to `-1440.png`, `menu-bar-erase-1200.png` to `-1440.png`, `menu-bar-display-1200.png` to `-1440.png`, `menu-bar-display-painted-1440.png`, `menu-bar-select-1440.png`, `menu-bar-measure-top.png`, `menu-bar-handles-top.png`, `menu-bar-erase-top.png`, `menu-erase-panel.png` | The line along the bottom with the Brush and with Erase, and the top bar with the Style list open, at three window widths; the Painted style chosen from Style; a Measure label on the top row, which drops below the level button; a selected object on the top row with its rotate handle clear of the level button; an Erase drag starting on the top row; and Erase's four choices two by two at the top of the panel. | menu |
| `menu-left-object.png`, `menu-left-prebuilt.png`, `menu-left-prebuilt-folded.png`, `menu-left-brush.png`, `menu-left-erase.png`, `menu-left-search.png`, `menu-left-walk.png`, `menu-left-bird.png` | The panel with the Objects, Prebuilts (opened and folded), Brush and Erase tools, the object list filtered by a search, and the dimmed rail with its note in Walk and Bird's-eye. | menu |
| `menu-levels-button-1440.png`, `menu-levels-panel.png`, `menu-levels-list-1440.png`, `menu-levels-menu-1440.png`, `menu-levels-walk-1440.png`, `menu-levels-bird-1440.png`, `menu-levels-six-1200.png` to `-1440.png` | The level button's list, the Levels panel, the list's right-click menu, the panel and the level button in Walk and Bird's-eye, and six levels at three window widths. | menu |
| `menu-topbar-map.png`, `menu-topbar-walk.png`, `menu-topbar-birdseye.png`, `menu-topbar-1280.png`, `menu-topbar-1440.png`, `menu-file.png`, `menu-chip-1280.png`, `menu-preferences.png` | The top bar in each view and at two window widths, the File menu and the map chip's menu open, and the Preferences dialog. Only the view switcher's lit button differs between the three views. | menu |
| `q5-door-mid.png`, `q5-help-reduce-motion.png` | A wood door about half slid open, with the corridor visible through the open half, and the Preferences dialog with the Reduce motion box ticked. | painted doors |
| `y2-prebuilts.png`, `y3-ghost.png`, `y4-stamped.png` | The Prebuilt tool's list, the placement ghost, and the stamped result. | prebuilts |
| `q4-dm-copy.png`, `q4-player-copy.png` | The dungeon sample's busiest level as the DM sees it, and as a player copy. Compare them: the player copy has no secret-door discs, traps, spawn markers or labels. | contact sheets |
| `q4-dialog-dm.png`, `q4-dialog-player.png` | The two PNG files the real Export dialog downloaded without and with Player copy. | contact sheets |
| `app-a-2d.png` to `app-g-3d-door-open.png` | The phase 2 app: 2D, edit, samples, 3D overview, walk, and an opened door. | app smoke |

The contact sheets for icons, sprites and settings skip the oldest entries on purpose, starting at fixed offsets in the code: the icon sheet skips the first 37 non-edge objects, the sprite sheet skips the first 34 billboard sprites, and the settings sheets skip the first 7 settings. They are built to show recent additions. They do not show the whole catalog. If you change an older icon, look at it another way, for example by opening the editor.

The scripts also write `export.png` (a PNG export), `sample-*.json` files, and a saved `<map-name>.battlemap.json` file into the same folder. Those are test outputs, not pictures to review.

### Comparing screenshots with reference images

[e2e/compare-screenshots.mjs](../e2e/compare-screenshots.mjs) runs last in `npm run e2e`. It compares 18 screenshots in `e2e/out/` with the committed images in `e2e/reference/`, using [pixelmatch](https://github.com/mapbox/pixelmatch). A pixel counts as different when its colour moves past pixelmatch's threshold of 0.1. A screenshot fails when more than 0.05 percent of its pixels differ, or more than 0.5 percent for the six first-person views. That threshold makes the comparison blind to small changes in colour: when stage 2 doubled the texture size at High, the High dungeon view differed by only 0.005 percent and the village by 0.349 percent. A passing comparison therefore does not prove that textures or lighting are unchanged. `npm run fp-ab` and the checks in `e2e/editor-fp-detail.cjs` cover those, and the references should be refreshed after any intended first-person change, even one that still passes. For each failure the script writes an image to `e2e/out/diff/` with the changed pixels in red. The CI job summary lists those files, and they are in the `e2e-screenshots` artifact.

| Compared | Screenshots |
|---|---|
| Contact sheets | `x-icons-tactical`, `x-sprites`, `x-prefabs`, `x-creatures-tactical`, `x-creature-sprites` |
| Editor views with panels and dialogs | `a1-picker`, `y2-prebuilts`, `y4-stamped`, `q1-share-dialog`, `b-dungeon-tactical` |
| Maps | `p1-dungeon` (Painted style with lighting), `c-dwarven` (a generated dwarven hall) |
| First person | `d1-fp-start`, `d3-fp-level2`, `p5-fp-door`, `y-fp-tower` (Normal, pinned at 380 rows), `fp-high-dungeon`, `fp-high-village` (High, pinned at 720 rows) |

The icon and sprite sheets start at fixed offsets (see [The screenshots worth looking at](#the-screenshots-worth-looking-at)), so the first 37 icons and the first 34 sprites are not compared.

**Why only these.** The first 14 were chosen this way. Two full local runs on 2026-12-08 were compared screenshot by screenshot. About a dozen screenshots changed between the runs with nothing else changed: zoomed views (scroll timing), walking views (how long a key was held) and first-person views with flickering torches. Comparing those would fail at random, so they are left out. The 14 chosen ones matched exactly, except `d1-fp-start` at 0.005 percent. The references were then accepted from a CI run on pull request 19 (test quality gates), and two further Linux runs compared against them. In both, the ten flat views matched exactly and the four first-person views differed by at most 0.006 percent, mostly the frames-per-second counter in the corner. Each reference adds to the repository, and so does every refresh, so the list is kept short: the 14 Linux references are 5.2 MB. All 43 locally stable screenshots would be about 27 MB.

The two High views, `fp-high-dungeon` and `fp-high-village`, were added on 2026-12-09 with the First-person detail setting. They are taken with reduced motion on, so torch flicker does not move them, and at a pinned 720 rows, so machine speed does not change them. Until their references are accepted from a Linux CI run, the comparison reports them as `no reference image yet` and fails on Linux.

**Why Linux only.** Fonts and anti-aliasing differ between operating systems, so a reference made on one machine fails on another. The references come from the CI runner (`ubuntu-latest`), and the comparison runs only on Linux. On Windows and macOS the script prints that it skipped. `SCREENSHOTS=compare` forces a comparison anywhere, and `SCREENSHOTS=skip` turns it off.

**Refreshing the references.** Do this after an intended visual change, or when a Playwright update brings a new Chromium that draws slightly differently (Dependabot updates Playwright, so expect this now and then):

1. Run `npm run screenshots:fetch` on the pull request's branch, or `npm run screenshots:fetch -- <pull request number>`. It finds the newest **Browser tests** run on the pull request's head commit, downloads its artifact to `_local/ci-shots/pr<NN>/` (or `run-<run id>/` for `--run`), replacing an earlier download of the same pull request, and lists the screenshots that differ, each with its diff image. It refuses a run that is still going or was cancelled. `-- --run <run id>` fetches one run by its id.
2. Look at every diff image it lists and confirm each change is one you meant.
3. Run the same command again with `--accept`. It copies only the screenshots that differ into `e2e/reference/`.
4. Commit `e2e/reference/` with the change that caused it.

Copy only the screenshots that differ. On a passing run on 2026-12-11, accepting all 16 rewrote six references that already matched within the limits, which adds to the repository for nothing. After an intended first-person change that still passes, there is no diff image to go by, so use `--accept-all`. It copies all 18, the same as `npm run screenshots:accept -- <folder>`.

The script needs the GitHub CLI (`gh`), signed in. Without it, download the artifact by hand (`gh run download <run id> -n e2e-screenshots -D _local/ci-shots/pr<NN>`, one folder per run, or from the run page as [Download the screenshots from a pull request](#download-the-screenshots-from-a-pull-request) explains), look at its `diff/` folder, and run `npm run screenshots:accept -- _local/ci-shots/pr<NN>`. That command copies the 18 listed files, and removes a reference that is no longer listed. Run without a folder on Windows or macOS, it refuses, because those screenshots would never match on Linux.

To compare a different screenshot, add it to `SHOTS` in the script. First run the browser suite twice and check that the screenshot comes out the same both times.

### Bird’s-eye photos and fly-through

`e2e/editor-birdseye-photo.cjs` runs in the phase 1 browser suite. It opens the real editor and viewer together, compares the hand-over with the editor’s Player copy, independently checks a planted marker, trap, creature and note are absent, a secret door becomes a wall and a chest loses its typed label, checks autosave beyond the reserve and the storage fallback, measures the controls at four widths, and exercises mouse and keyboard input. The Space checks distinguish panning after a mouse click from activating Fly after reaching it by Tab.

Chromium also saves pairs of DM previews and downloaded handouts for St. Orrin’s Rest, Greywatch Keep, Thornwood Hollow and a generated crypt in `e2e/out/`. They travel with the usual CI screenshot artifact. A browser without WebGL can still check the hand-over and both buttons.

For the local Chromium pixel and resource checks, build the editor, then run these commands from `prototypes/spike3d`. Supply the nine benchmark map JSON files to the fixture maker. Supply an unchanged copy of the baseline viewer HTML to the comparison.

```text
node test/make-every-object.cjs
node test/make-photo.cjs <map files...>
node test/photo.cjs <baseline-viewer.html> [picture-directory]
```

The fixture maker uses the real editor to write hand-overs into `test/out/`. The photo test serves the baseline at `/__main.html` on port 8127 and steps both viewers at the same clock. It checks a lap over a corner room, ten downloads after a failed preparation, geometry and texture counts after loading the next map against a no-photo control, and saturation on map pixels. It compares a Tactical photo taken after switching from Parchment with a Tactical-only control, including the downloaded PNG. The PNG metadata check is separate from the decoded spoiler-image comparison. The effects check samples actual animation frames for flame flicker. Software-rendered frame comparisons and PNG downloads are distinct from a test on a physical display.

### First-person A/B check

`npm run fp-ab` runs [scripts/fp-ab.cjs](../scripts/fp-ab.cjs). It proves that Normal detail still draws first person exactly as `main` does. It builds the editor from `main`'s `legacy/` folder into a temporary folder, without touching your checkout, then builds this checkout into `dist-legacy/gridwalk.html`. For every sample map, at each of Normal's four row counts (220, 300, 380 and 460), it draws the start position at three view angles, looking level, and compares the canvas pixels by hash. Both copies pin the first-person view to 1100 x 780 px, so a change to the editor's layout around the view does not change the frames. A fourth frame looks up 30 rows at another Normal row count, steps to the row count under test and draws without resetting the pitch. That frame catches any change to what a step change does to the pitch, which the level frames cannot see. A pass prints `fp-ab: 60 identical, 0 different` (15 samples times 4 row counts). Any difference prints a `DIFF` block and exits 1.

- `node scripts/fp-ab.cjs --ref <branch, tag or commit>` uses another baseline.
- `node scripts/fp-ab.cjs <baseline.html> <candidate.html>` compares two built files as they are.

It does not cover other pitches, walking, door animation, torch flicker, High detail (including 128 px textures and four light samples, which only the e2e script checks), the HUD, or other window sizes. The header comment of the script lists these limits and explains the steps that make it repeatable: reduced motion on, the entry fade frozen, and the status bar's message padding removed. It injects a hook before `return { enter, exit,` in `legacy/05-raycaster.js` and uses the names `fade`, `RES`, `resIdx` and `setResolution`. Keep those names, or update the hook.

Settings added after the base library have six complete-map hashes each in `tests/fingerprints/settings-new.json`. Run `npm run fingerprints-new:update` when adding one. Existing lines must survive unchanged. `tests/settings-new.test.ts` covers every new setting. It checks that each setting's objects and rooms stay out of other settings' palettes, and that the settings keep their light and decal budgets. It also checks each setting's signature furnishings and the routes between its landings.

### Generator A/B check

`npm run gen-ab` runs [scripts/gen-ab.mjs](../scripts/gen-ab.mjs). It proves that this checkout generates exactly the same maps as `main` for every base setting. It loads two copies of the generated core: `src/core/gridwalk-core.js` at the baseline ref, read with `git show`, and this checkout's. For each setting in `tests/content/base.json` it builds every case of the map-sweep matrix, which lives in [tests/sweep/matrix.mjs](../tests/sweep/matrix.mjs) and is shared with `tests/map-sweep.test.ts` (every level count, ten sizes from 5 by 5 to 60 by 60, three seeds, and the density and hazard options), and compares the full `JSON.stringify(serialize(map))` text, so ids, labels and props count as well as cells and edges. A pass prints `gen-ab: 2526 identical, 0 different` and takes about 13 seconds. Any difference lists the first few differing maps and exits 1.

- `node scripts/gen-ab.mjs <branch, tag or commit>` uses another baseline. The default is `origin/main`.

It exists because the fingerprint file pins only a few maps per algorithm. A change that shifts only the object ids of a rarely used path, or that adds one random draw to a generator that no fingerprint exercises at that size, still fails here. It does not cover settings added after the base list (they have no baseline), seeds or sizes outside the matrix, or first-person pictures (use `npm run fp-ab`). Proved on 2026-12-14: one extra `g.r()` at the top of the arena generator gave `62 different`.

### Frozen fingerprints, and what a content pull request must leave alone

For any pull request that only adds content, `git diff --exit-code origin/main -- tests/fingerprints/generators.json tests/sweep/known-failures.txt` must print nothing. The first file is also protected by the literal hash described under [The exact steps](#the-exact-steps).

### Download the screenshots from a pull request

The browser workflow uploads the folder as an artifact, even when a test fails.

1. Open the pull request and click the **Checks** tab.
2. Click **Browser tests** in the left list, then open the run.
3. Scroll to the **Artifacts** section at the bottom of the run summary.
4. Download `e2e-screenshots`. It is a zip of `e2e/out/`. GitHub keeps it for 14 days.

The job summary on the same page has a direct download link and lists the PNG file names, but does not show the images. With the GitHub CLI, `gh run download <run-id> --name e2e-screenshots` downloads the same zip, and `npm run screenshots:fetch` finds the run and downloads it for you.

The upload was confirmed on GitHub on 2026-12-08: the first passing run on pull request 12 (test harness upgrade) uploaded a 28 MB `e2e-screenshots` artifact.

## Writing new tests

### Put logic where Vitest can reach it

The phase 1 editor is built from nine files, but only four of them are the shared core:

| Where the logic lives | How to test it |
|---|---|
| `legacy/01-model.js`, `01b-library.js`, `02-history.js`, `06-generators.js` | Write a Vitest test. It imports the generated copy through `src/core`, and the phase 2 app gets the logic for free. |
| `legacy/03-editor.js`, `04-render2d.js`, `05-raycaster.js`, `07-ui.js`, `08-io.js` | Only a browser test can reach it, because these files need the DOM, a canvas or the page. |

So when you write new logic, prefer to put the pure part, such as a calculation, a rule or a data transform, in a core file. Keep the DOM part thin. A test that runs in Vitest in a second is cheaper and less flaky than a browser script.

After you edit a core file, run `npm run sync-core` so the test sees your change. CI fails if you forget.

Phase 2 code in TypeScript, such as `src/core/nav.ts` and `src/render3d/buildLevel.ts`, is tested directly in Vitest. `tests/core.test.ts` already does this for navigation and the 3D mesh builder.

### Time-based animation in browser tests

The current scripts wait with real time (`waitForTimeout`) and hold keys for fixed milliseconds, so frames and positions vary a little between machines. For new animation tests, use Playwright's clock. Call `page.clock.install()` before the page loads its code, then advance time with `page.clock.runFor(ms)`. Frames then advance by exactly the amount you ask for, and the result repeats.

`e2e/editor-painted-doors.cjs` is the first script to use `page.clock`, for the torch flicker and door animation checks. What it showed about this codebase:

- Time keeps running normally after `install()`. To freeze it, call `page.clock.pauseAt(date)` with a date in the future of the page's clock, then move it only with `runFor(ms)`. The script freezes just before each timed check and calls `resume()` before it opens Preferences, so the UI steps behave as usual.
- The clock belongs to the browser context, not to one page. The script therefore opens a second page for the timed checks, after the first page's steps have finished with real time. Anything that must keep real time has to run before `install()`.
- The raycaster's `requestAnimationFrame` loop and `performance.now()` both follow the fake clock, so `runFor(100)` advances flicker and door animation by exactly 100 ms.

### Add a self-check entry for invariants a save could break

If a rule could be broken by a person's own saved file, and the rule needs the live editor to check, add an entry to `selfCheck()` in `legacy/08-io.js`:

```js
check("A short sentence naming the rule", () => {
  // return true when the rule holds, or a string that says what is wrong
});
```

The function catches thrown errors and reports them as failures. The regression and contact-sheet scripts already fail the run on any failed check, so you need no extra script change. Keep the check fast, because a person can run it from the Help panel.

If the rule needs no browser, write a Vitest test instead.

## Local setup and troubleshooting

### Setup

```
npm ci
npx playwright install chromium
```

The first command installs dependencies. The second downloads Playwright's own Chromium. You can skip the download and reuse a Chrome you already have by setting `CHROME_PATH` to its executable, because every script passes `process.env.CHROME_PATH` to Playwright.

Without `CHROME_PATH`, the scripts launch Playwright's full Chromium (`channel: 'chromium'`, Chromium's new headless mode), not the smaller headless shell that Playwright uses by default. On Linux the headless shell hangs at the first screenshot taken in first person and grows to about 8 GB of memory. On a GitHub runner that froze the whole machine before any log was saved. This was reproduced on 2026-12-08 in Playwright's own Linux image with 2 CPUs: the headless shell hung, and full Chromium passed all four phase 1 scripts in under a minute. Do not switch back to the headless shell, and do not install with `--only-shell`.

On Windows, in Git Bash:

```
export CHROME_PATH="/c/Program Files/Google/Chrome/Application/chrome.exe"
npm run e2e
```

In PowerShell:

```
$env:CHROME_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
npm run e2e
```

The path above is a typical install location. Use the path where Chrome is on your machine.

`npm run build-legacy` runs `sh scripts/build-legacy.sh`, so a Unix `sh` must be on your PATH. Git for Windows provides one when you run from Git Bash. Building from plain PowerShell has not been tested.

Node 22 is what `.nvmrc` pins, and CI uses it. The package accepts Node 20.19 or later.

### Problems and fixes

| Symptom | Cause | Fix |
|---|---|---|
| CI says `src/core/gridwalk-core.js` differs after `npm run sync-core` | You edited a core `legacy/` file and did not regenerate the copy, or you edited the generated file by hand. | Run `npm run sync-core`, commit the regenerated file, and never edit the generated file by hand. |
| `core.test.ts` fails in the `content` block: "the frozen base list comes first" or "every id is unique" | A row of an original table was inserted among the base rows, removed, reordered or renamed, or an id was added twice. The test compares each table's start with `tests/content/base.json`. | Move your new rows to the end of the table, in your lane's marked block (see [Adding content](ROADMAP.md)), or give the duplicate a new id. Do not edit `base.json` to make it pass. |
| `fingerprints.test.ts` fails with "the frozen fingerprint text no longer matches FROZEN_SHA256" | An existing generator, or something it calls, now produces a different map. | Find the cause (a new random draw, a changed object id). `npm run fingerprints:update` will not hide it. If the owner asked for the change, follow [The exact steps](#the-exact-steps). |
| `npm run gen-ab` lists differences | The same as the row above, over a wider set of maps (the whole map-sweep matrix, ids included). | Read the first differing map it prints, then find the shifted draw or id. |
| The fingerprint test fails and you did not change a generator | Something shifted the random stream or the saved shape. | Do not run the update command. Run `git diff` after a trial update only to read it, as described in [Fingerprints in depth](#fingerprints-in-depth). Find the shared cause, fix the code, and restore the data file with `git restore tests/fingerprints/generators.json`. |
| The fingerprint test fails only on your machine, not in CI (or the reverse) | A different Node version, or generator code whose result depends on the platform, such as `localeCompare` or `Intl`. Line endings are not the cause: Vitest ignores CRLF versus LF when it compares the file. | Use the Node version in `.nvmrc`. Then compare the keys that differ and look for platform-dependent code in those generators. |
| A browser run hangs in first person, or a CI runner stops responding with no log | The scripts were launched with Playwright's headless shell instead of full Chromium. | Keep `channel: 'chromium'` in every `chromium.launch` call, and install with `npx playwright install chromium` (CI uses `--no-shell`). See [Setup](#setup). |
| A browser script says it cannot find a browser | Playwright's Chromium is not installed, and `CHROME_PATH` is not set. | Run `npx playwright install chromium`, or set `CHROME_PATH`. |
| `npm run e2e:app` fails to start the server | Port 4173 is in use. The script asks for exactly that port and does not pick another. | Close whatever holds the port, then run again. |
| A script cannot open `dist-legacy/gridwalk.html` | The phase 1 build did not run, or you ran from a different folder. | Run from the repo root. `npm run e2e` builds first. If you run a script directly, run `npm run build-legacy` before it. |
| An old screenshot looks fine but the code is broken | `e2e/out/` keeps old files. | Delete `e2e/out/` and run again. |
| `git diff` shows every line of a file as changed | Line endings were rewritten. | Restore LF. The repo forces LF through `.gitattributes`. |
| Every browser script fails at once with "Executable doesn't exist" | A Playwright update (often a Dependabot pull request) needs a newer Chromium than the one installed. | Run `npx playwright install chromium` again. |
| Many screenshots differ in CI after a Playwright update | The new Chromium draws text or edges slightly differently. | Look at the `diff/` images. If only anti-aliasing moved, refresh the references as [Comparing screenshots with reference images](#comparing-screenshots-with-reference-images) explains. |
| The share-link fuzzer fails locally but not in CI | Local runs use a new seed each time, so they can find inputs CI's fixed seed never tries. | Treat it as a real bug. Replay it with the printed seed: `FC_SEED=<seed> npx vitest run tests/share-link-fuzz.test.ts`. |

## Known gaps

- Nothing has been tried by a person with a real mouse and a real GPU.
- Browser tests assert crashes, console errors and (in three scripts) the self-check, and on Linux they compare 18 screenshots with reference images. They do not compare the other screenshots or check the printed values, except the share-link block of the prebuilts script, which prints `PASS` or `FAIL` for each of its own checks and fails the run on any `FAIL`. The Q5 motion block in `editor-painted-doors.cjs` also fails the run when a flicker or door-animation check is false.
- Firefox and WebKit run the phase 1 behaviour checks but not the screenshot comparison, and phase 2 runs in Chromium only. Real Safari, on a Mac and an iPad, is untested.
- The contact sheets show only the later part of the catalog and the later settings, because of fixed offsets in the script. The screenshot comparison inherits this: older icons and sprites are not compared.
- One phase 1 script does not fail on a failed self-check (painted doors), and the phase 2 smoke test has no self-check. The prebuilts script runs the self-check only inside its share-link block.
- The share-link browser checks run in Chrome on a `file:` page. They have not been run on the live site, where the Share dialog points at the page itself rather than at the public site.
- First-person walking tests depend on real elapsed time and are not repeatable to the pixel. The exception is the torch flicker and door animation checks in `editor-painted-doors.cjs`, which use a fake clock. They check a wood door on a north edge only, and have not run on Linux CI yet.
- The 2D and 3D phase 2 views have a smoke test, but no tests of tool behavior beyond that.
- Save, export and mouse capture inside the Claude artifact frame are untested.
- Whether generated maps are fun to play has not been judged. The map sweep checks that the generated maps of every setting keep the basic rules, and records no known problems since 2026-12-12. The fingerprint matrix pins 105 maps.
- The map sweep does not check that every room is reachable, that stairs on one level land on a floor cell of the other, or that a generated link reproduces its map from a share link at every size.

`prototypes/spike3d/test/effects.cjs` section 9 (creature standees) reads `test/out/creatures.handoff.json`, which `test/make-creatures.cjs` writes by driving the built editor. Run `npm run build-legacy` first. It also reads `creatures-wall.handoff.json` (a room with six tall props, each with an orc in front, the stairs up, spiral stairs and portal with an orc on each side, and orcs and wolves against both side walls). A green run proves the planes, tilts, wall and prop clearance, that an orc in front of the stairs up, spiral stairs or portal has at most 2 percent of its ink hidden (measured from the pixels), that a wolf beside a side wall never changes its lean by more than 0.25 rad between views 0.05 apart, side-wall behaviour, the contact shadow's footprint, lift and fallbacks in software rendering, and with `--frames` that the overview frame is at most 10 percent slower than the same map with its creatures as plates. It does not prove how the pictures look on a real GPU.
