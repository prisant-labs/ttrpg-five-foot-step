# Five Foot Step

A battle map editor with a first-person walkthrough, for tabletop game masters. You draw a map on a grid in any of more than 40 settings, drop in prebuilt rooms, or generate a layout from a seed. Then you walk through it at eye level.

> **Status: pre-release.** The project was built under the working name Gridwalk, which survives in internal file names and storage keys. Nothing has been play-tested at a real table yet. The site is live at https://projects.prisantlabs.com/ttrpg-five-foot-step/ (see [Website](#website)).

All art is generated in code. The editor makes no network requests and needs no install: open it on the website, or serve the built `dist/` folder from your own computer. The page no longer opens from disk as a single file (see [Quick start](#quick-start)).

## Your first map

You need a current desktop browser and nothing else.

1. Open https://projects.prisantlabs.com/ttrpg-five-foot-step/. The **Pick a setting** window opens.
2. Click a card, such as **Dungeon**, then click **Create map**. For an empty grid, click the **Blank canvas** card, then **Create blank map**.
3. Click **Walk** in the top bar to walk the map at eye level. Press **Esc** to come back. An empty grid needs some floor before you can walk it.
4. Click **Save** to keep the map as a file.

The **?** button lists the editor's shortcuts, and [docs/FEATURES.md](docs/FEATURES.md#12-birds-eye-the-3d-view) lists Bird's-eye's keys. [Controls](#controls) says where everything is, and [docs/FEATURES.md](docs/FEATURES.md) describes every feature.

## Keeping, opening and sharing a map

- **Save keeps a map for good.** Click **Save** or press Ctrl+S. The browser downloads a `.battlemap.json` file, and that file is your map.
- **Autosave is a safety net.** The editor copies your map into the browser a moment after each edit. It also keeps the maps you worked on before, so a new map does not cost you the last one. Clearing the browser's data deletes them all.
- **To open a map**, choose **File**, then **Open**, or drop the file on the map. To go back to a map you worked on before, choose **File**, then **Home**, and click its picture. Home also has pictures of the sample maps. When you come back to the editor, **Continue** opens the map you edited last.
- **To share a map**, click **Share**. Choose a link for players, which leaves out your secrets, or a link for another game master, which carries the whole map with your edits. A map or a level that is too large for a link goes as a file or a picture.
- **If the browser's storage is full or blocked, the editor cannot keep your maps.** A banner says so and what to do. Save the map to a file. Until storage works again, the editor asks before anything replaces your unsaved changes.

A copy of the editor that you serve from your own computer keeps its own autosave and its own earlier maps. It cannot see a map that the website kept, and a link you share from it usually opens only on your computer.

## What is in this repo

| Piece | Where | State |
|---|---|---|
| **Phase 1 editor** | `src/editor/` | The finished tool. TypeScript modules are built by Vite into a static folder (`index.html` plus `assets/`) with a 2D editor, a first-person view, map generators and a prebuilt-room library. |
| **Shared core** | `src/core/` | The data core (four TypeScript modules) and its types, which the editor and the unit tests import. The React phase 2 app that once sat beside it was retired. |
| **Bird's-eye** | `src/birdseye/` | The three.js 3D viewer, built by Vite into `dist/birdseye/`. It is part of the editor build and the website, runs on three.js from npm and makes no request to another origin. |
| **Prototypes** | `prototypes/` | The Style Lab, which compares six visual looks, is kept for reference only. `prototypes/spike3d/` keeps a redirect page for old Bird's-eye links and the scripts that build its browser-test fixtures. |

The editor and Bird's-eye share one save format, schema v2 ([docs/SCHEMA.md](docs/SCHEMA.md)). Bird's-eye imports nothing from the data core, and the editor hands it the map. The content library holds 25 floors, more than 270 objects including creature tokens, more than 40 settings, more than 70 prebuilt rooms and scenes, and 15 sample maps.

## Quick start

This section is for running your own copy or changing the code. To use the editor, you need only [the website](#your-first-map).

You need Node 22 (`.nvmrc`) and npm.

```
npm ci
npm run check          # type-check, the unit tests, the Vite build, the size and import-rule checks
npm run build          # the phase 1 editor into dist/ (index.html + assets/)
npm run preview        # after a build: serve dist/ on a local address, which is how to use your own copy; the page does not open from disk
npm run dev            # the editor on Vite's dev server; open the URL it prints
npm run build:site     # the whole website into _site/
```

`npm run check` includes every test passing and the line `check:size passed: every file is within its budget`, and ends with knip, the check for unused files, exports and dependencies. In the editor, the setting picker opens first: click a setting card and **Create map** for a generated starter layout, or the **Blank canvas** card (a section of its own, not one of the settings) for an empty grid. Then press **Tab** to walk it in first person (an empty grid needs floor first) and **Esc** to come back. The **?** button opens the shortcuts. The gear button opens **Preferences**, with the **First-person detail** setting described under Controls below.

Browser tests use Playwright. CI runs them on every pull request that changes more than docs, and you can run them yourself:

```
npx playwright install chromium     # or set CHROME_PATH to an installed Chrome
npm run e2e                         # phase 1 editor
npm run e2e:birdseye                # Bird's-eye checks and reference pictures (own CI job)
```

They print results and write screenshots to `e2e/out/`, including contact sheets of every prebuilt and of the newer icons, sprites and settings. A green browser run proves that nothing crashed. On Linux, including CI, it also compares 18 stable screenshots with reference images in `e2e/reference/`. A person still has to look at the rest. [docs/TESTING.md](docs/TESTING.md) explains what to run when, what each test proves, and how to download the screenshots from a pull request.

## Website

`npm run build:site` builds the phase 1 editor with Vite and assembles one static site in `_site/` (the editor at `/` is `dist/`: an `index.html` and its `assets/` folder). Every page uses relative paths, so the site works at a domain root or under a subpath.

| Path | What is there |
|---|---|
| `/` | The phase 1 editor (the Vite build), the tool to use at the table |
| `/next/` | A short page that sends visitors to the editor |
| `/prototypes/style-lab/` | The Style Lab |
| `/birdseye/` | The Bird's-eye viewer, built by Vite from `src/birdseye/` with its own sample maps (it carries three.js 0.188 inside its script and makes no outside request) |
| `/prototypes/spike3d/` | A redirect to `/birdseye/` that keeps the query string, for old links |
| `/labs/` | Earlier versions, prototypes and work in progress. The files come from the [`labs` branch](https://github.com/prisant-labs/ttrpg-five-foot-step/tree/labs), not from `npm run build:site` |
| `/history/` | How the project was built: every release, the need behind it, the work sessions and the technology. The files come from the `labs` branch too, so the page can change without a release |
| `/todo/` | What the owner still has to try, review and decide. It comes from the `labs` branch too |
| `/quick/` | A short tour for a visitor: the best things to try, and a page for engineers on how the editor works. It comes from the `labs` branch too |
| `/sitemap.html` | A tree of every page on the website. It is written anew at each publish, from the pages that are there |

To preview the site locally, serve `_site/` with any static server. For example, `npx serve _site` serves it at a root, which is enough to try every page.

### Publishing

The site is live at **https://projects.prisantlabs.com/ttrpg-five-foot-step/**. It was first published on 2026-12-07. The repository has been public too since 2026-12-18.

The workflow [.github/workflows/pages.yml](.github/workflows/pages.yml) checks out the latest GitHub release, runs the unit tests and `npm run build:site`, adds `/labs/`, `/history/`, `/todo/` and `/quick/` from the `labs` branch, writes the site map, and deploys the result to GitHub Pages. It runs only when started by hand: in the **Actions** tab, open **Publish site** and choose **Run workflow**, or run `gh workflow run pages.yml`. A merge to `main` does not change the editor on the site. Only a new release does.

To publish on every merge instead, add a `push` trigger. The comment at the top of `pages.yml` shows the lines to add.

## How the pieces fit

A map is one plain JSON object. Views never change it directly. A view calls an action, the action builds a small before-and-after op, the history applies the op, and every view redraws. Undo and redo replay the same ops. Because of that, a door opened in the 3D view also opens in 2D, and the change can be undone.

Content is data. A floor, an object, a setting or a prebuilt is a table entry, and adding one does not change the save format. The "Adding content" table in [docs/ROADMAP.md](docs/ROADMAP.md) says which tables to touch.

The data core is four TypeScript modules in `src/core/`: `model.ts`, `library.ts`, `history.ts` and `generators.ts`. The editor and the unit tests import the same files, so there is no copy to regenerate.

## Layout

```
src/editor/        Phase 1 editor sources: TypeScript modules (editor, render2d, raycaster, sprites, first-person drawing, ui, io) and the page's entry (main.ts)
src/birdseye/      The Bird's-eye 3D viewer (TypeScript, three.js from npm)
src/platform/      The only place editor code reaches storage, files, the clipboard, new windows and the address bar
src/core/          The shared data core (four modules), its tables and its types
tests/             Vitest unit tests, pinned generator fingerprints, the map sweep and the share-link fuzzer
e2e/               Playwright scripts for the phase 1 editor, the local server they use, and reference/ screenshots
tests/fixtures/maps/  The 15 sample maps as JSON, read by the unit tests
prototypes/        style-lab/, and spike3d/ (a redirect page and fixture scripts)
scripts/           build-site, check-size, create-issues, fp-ab
docs/              TRANSITION, ROADMAP, TESTING, FIRST-PERSON, SCHEMA, HISTORY, BACKLOG, research/
AGENTS.md          Instructions for coding agents (CLAUDE.md imports it)
```

## Controls

**Phase 1 editor:** V select, T measure, X erase, B brush, M room, W wall, D door, O object, P prebuilt, R rotate, Tab to walk (first person, once the map has the keyboard: click the map first, or press the **Walk** button), and ? for the full list. The line along the bottom of the window shows the current tool's keys and choices. In first person, use WASD to move and E for doors and stairs. To look around, hold the mouse button on the view and drag, or pick **Mouse lock** in the bar along the bottom to look by moving the mouse.

**Where things are:** the top bar holds the map's name and setting, the **Map**, **Bird's-eye** and **Walk** views, **File** (Pick a setting for a new map, Open, Home with your maps and the samples as pictures, the PNG pictures, printing creature standees, a mat sheet or the map at one inch a square, and TV mode for a screen that lies on the table), **Save**, Undo, Redo, **Share** (a link for players or for another game master, the map as a File (.json), or an Image (.png), with a Player copy that hides secrets), **Preferences** (the gear) and Help (**?**). In the Map view it also holds the **Grid** and **Light** buttons, **Below** once the map has two or more levels, and the **Style** dropdown. A rail down the left edge holds the drawing tools, **Brush**, **Room**, **Wall**, **Door**, **Objects** and **Prebuilts**: click one to pick it and open its floors, walls, doors or list in the panel beside the rail, and click it again to close the panel. Under them, **Levels** opens the list of levels with buttons to rename, move, duplicate or delete one (a right-click on a level does the same), **Setting** opens the setting picker, and **Map** holds the map's name and the starter layout. What you select shows its properties at the top of the panel, and in Walk and Bird's-eye a tool's panel shows the levels instead. **Select**, **Measure** and **Erase** sit on the map's top left, and the level button on its top right names the level on screen and switches it. The line along the bottom of the window shows the current tool's keys and choices. **Measure** (T) reads a distance in feet as you drag, and a radius with Shift+drag. **Erase** (X) removes the top thing under a click, and a drag erases an area of Everything, Floor only, Walls and doors, or Objects only. The **Object** and **Prebuilt** lists fold by kind: click a row to open it, or **Open all** beside the search box. The **Wall** tool's types (Wall, Window, Secret, Erase) and the **Door** tool's doors are picture cards. **Preferences** (the gear button in the top bar) has a **First-person detail** setting. **High**, the default, draws first person sharper on a fast computer and lowers itself on a slow one. **Normal** is the original look. A **Smooth scaling** box softens the blocky pixels. Both are remembered in your browser, not in the map. [docs/FIRST-PERSON.md](docs/FIRST-PERSON.md) explains how it works.

**3D view:** on the website, the editor's **Bird's-eye** view button shows the current map and level in the Bird's-eye viewer, inside the editor where the 2D map was. The viewer has an orbit overview, a cutaway, all levels stacked or side by side, and a walk mode (click the 3D picture, then Tab). The line along the bottom of the window shows its keys: drag to turn, right-drag to pan, and wheel to zoom. It also holds **Levels: Stacked or Side by side** (kept in this browser), **Fly through** (a slow flight over the level), and **Photo** (a miniature picture of the level for your players). It holds **Refresh** (pick up edits made since) and **New tab ↗** (the same view in its own browser tab) as well. The level button on the map's top right picks the level the cutaway shows. The Map button or Esc goes back. The 3D picture has the keyboard when the view opens, and after you click it. While you walk with the keyboard there, Esc does not go back: press Tab first. The viewer has its own model for most object types. Creatures stand as their own pictures on upright cards. The button needs the editor to be served over http, on the website or on your own computer, because the editor hands the map over through the browser's storage for that address. The editor page does not open from disk at all, so use the website, or a local server such as `npm run preview` after `npm run build`.

## If something goes wrong

| What you see | What to do |
|---|---|
| First person stutters or feels slow | Open **Preferences** (the gear button) and set **First-person detail** to **Normal**, the original look. High lowers itself on its own, but Normal is the lightest setting |
| A note says "High detail lowered to N rows to keep it smooth" | Nothing is wrong: your computer could not keep up at that size, so High drew a little smaller. It shows once per visit |
| First person looks too soft, or too blocky | Turn **Smooth scaling** off for crisp square pixels, or on to blend them |
| The panel beside the rail is missing | Click any item in the rail, or the panel button at the far left of the top bar. A click on the lit rail item closes the panel on purpose, and a window narrower than 860 px starts with the panel closed, because it would cover the map. |
| The mouse does not turn the view | Drag on the view, with a finger or with the mouse button held down; that is the default, **Hold and drag**. If you picked **Mouse lock** in the bar along the bottom, click the view, and **M** turns mouse look off and on. The arrow keys always turn |
| `npm run check` fails | Read the first failing line. If it is over the size budget, see [docs/TESTING.md](docs/TESTING.md) |
| A browser test fails | [docs/TESTING.md](docs/TESTING.md) says what each test proves and how to read its screenshots |

## Docs

| Doc | Read it for |
|---|---|
| [docs/TRANSITION.md](docs/TRANSITION.md) | The handoff of 30 November 2026 and its decision table, kept as history. Start with FEATURES.md and ARCHITECTURE.md instead. |
| [docs/FEATURES.md](docs/FEATURES.md) | What the editor does today: every tool, view, dialog, shortcut and limit, with a dated count of the content |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the code is put together: the editor and Bird's-eye, the shared core, the renderers, the generators, the build, the tests and the known weak spots |
| [docs/ROADMAP.md](docs/ROADMAP.md) | What is built, and how to add content |
| [docs/TESTING.md](docs/TESTING.md) | What to run when, what each test layer proves, how to update the generator fingerprints and the map sweep's known failures, and how to compare and refresh screenshots |
| [docs/FIRST-PERSON.md](docs/FIRST-PERSON.md) | How first person chooses how sharp to draw: the Normal and High detail levels, the step controller, the test hooks, and how to prove Normal is unchanged |
| [docs/SCHEMA.md](docs/SCHEMA.md) | The save format and the geometry rules that are easy to get wrong |
| [docs/BACKLOG.md](docs/BACKLOG.md) | The open work items |
| [docs/HISTORY.md](docs/HISTORY.md) | How the project was built, milestone by milestone |
| [CHANGELOG.md](CHANGELOG.md) | Notable changes, by release |
| [docs/RELEASING.md](docs/RELEASING.md) | How versions are numbered, how the changelog is written, and how a release is cut and published |

## License

Copyright (C) 2026 Prisant Labs.

Five Foot Step is free software: you can redistribute it and modify it under the terms of the GNU Affero General Public License, either version 3 or (at your option) any later version. The full text is in [LICENSE](LICENSE).

The AGPL adds one condition to the GPL. If you run a modified version as a service that other people use over a network, you must offer those people its source code.

Five Foot Step is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY, without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the license for details.

### Creature names

Some creature names that the editor uses as map labels, such as the goblin or the ancient red dragon, come from the System Reference Document 5.1 (SRD 5.1) by Wizards of the Coast LLC. Wizards of the Coast publishes SRD 5.1 at https://dnd.wizards.com/resources/systems-reference-document under the Creative Commons Attribution 4.0 International License (https://creativecommons.org/licenses/by/4.0/legalcode). Five Foot Step takes only those names from it. It contains no other SRD text, no stat blocks and no official art. The other names are plain animal or folklore names.

Five Foot Step is an independent project. Wizards of the Coast has not published, endorsed or approved it.
