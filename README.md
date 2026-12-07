# Gridwalk

A battle map editor with a first-person walkthrough, for tabletop game masters. You draw a map on a grid in any of 33 settings, drop in prebuilt rooms, or generate a layout from a seed. Then you walk through it at eye level.

> **Status: private, pre-release.** "Gridwalk" is the working name; the repo is `ttrpg-five-foot-step`, and the final name is not decided. Nothing has been play-tested at a real table yet. The website is prepared but not published (see [Website](#website)).

All art is generated in code. The editor makes no network requests and needs no install: it is one HTML file.

## What is in this repo

| Piece | Where | State |
|---|---|---|
| **Phase 1 editor** | `legacy/` | The finished tool. Nine plain-JS sections are joined into one self-contained HTML file with a 2D editor, a first-person view, map generators and a prebuilt-room library. |
| **Phase 2 app** | `src/` | A working foundation on Vite, React, TypeScript, PixiJS and React Three Fiber. It is not at feature parity with phase 1; [docs/ROADMAP.md](docs/ROADMAP.md) lists what is ported. |
| **Prototypes** | `prototypes/` | The Style Lab, which compares six visual looks, and the three.js 3D Spike. They are kept for reference only. |

Both apps share one data core and one save format, schema v2 ([docs/SCHEMA.md](docs/SCHEMA.md)). The content library holds 25 floors, 148 objects, 33 settings, 48 prebuilt rooms and scenes, and 15 sample maps.

## Quick start

You need Node 22 (`.nvmrc`) and npm.

```
npm ci
npm run check          # type-check, 16 unit tests, both builds
npm run build-legacy   # phase 1 editor into dist-legacy/gridwalk.html; open it in a desktop browser
npm run dev            # phase 2 app; open the URL it prints
npm run build:site     # the whole website into _site/
```

Browser tests are optional and use Playwright:

```
npx playwright install chromium     # or set CHROME_PATH to an installed Chrome
npm run e2e                         # phase 1 editor
npm run e2e:app                     # phase 2 app
```

They print results and write screenshots to `e2e/out/`, including contact sheets of every icon, sprite, prebuilt and setting.

## Website

`npm run build:site` builds both apps and assembles one static site in `_site/`. Every page uses relative paths, so the site works at a domain root or under a subpath.

| Path | What is there |
|---|---|
| `/` | The phase 1 editor, the tool to use at the table |
| `/next/` | The phase 2 app, a preview of the rebuild |
| `/prototypes/style-lab/` | The Style Lab |
| `/prototypes/spike3d/` | The 3D Spike, with seven sample maps (it loads three.js from a CDN) |

To preview the site locally, serve `_site/` with any static server. For example, `npx serve _site` serves it at a root, which is enough to try every page.

### Publishing

The workflow [.github/workflows/pages.yml](.github/workflows/pages.yml) runs the unit tests, runs `npm run build:site` and deploys `_site/` to GitHub Pages. It runs only when started by hand from the Actions tab, and GitHub Pages is not turned on for this repo yet.

A GitHub Pages site is public even when the repo is private. Before publishing, settle the open launch gates listed in [AGENTS.md](AGENTS.md): the product name, the license, and about 20 creature names in the generators that are distinctive to one published game.

To publish:

1. In the repo settings, open **Pages** and set **Source** to **GitHub Actions**.
2. In the **Actions** tab, open **Publish site** and choose **Run workflow**.
3. To publish on every merge to `main` instead, add a `push` trigger. The comment at the top of `pages.yml` shows the lines to add.

The site would then appear at the prisant-labs organization's Pages address under `/ttrpg-five-foot-step/`.

## How the pieces fit

A map is one plain JSON object. Views never change it directly. A view calls an action, the action builds a small before-and-after op, the history applies the op, and every view redraws. Undo and redo replay the same ops. Because of that, a door opened in the 3D view also opens in 2D, and the change can be undone.

Content is data. A floor, an object, a setting or a prebuilt is a table entry, and adding one does not change the save format. The "Adding content" table in [docs/ROADMAP.md](docs/ROADMAP.md) says which tables to touch.

`src/core/gridwalk-core.js` is generated from four files in `legacy/`. After editing `legacy/01-model.js`, `01b-library.js`, `02-history.js` or `06-generators.js`, run `npm run sync-core` so the phase 2 app sees the change. CI fails if the generated file is out of date.

## Layout

```
legacy/            Phase 1 editor sources: nine sections plus head.html
src/core/          The shared data core (generated) and its TypeScript contract
src/store.ts       One zustand store; every edit goes through the op history
src/render2d/      PixiJS editor view
src/render3d/      React Three Fiber view
tests/             Vitest unit tests
e2e/               Playwright scripts for both apps
public/maps/       The 15 sample maps as JSON
prototypes/        style-lab/ and spike3d/
scripts/           sync-core, build-legacy, build-site, create-issues
docs/              TRANSITION, ROADMAP, SCHEMA, HISTORY, BACKLOG
AGENTS.md          Instructions for coding agents (CLAUDE.md imports it)
```

## Controls

**Phase 1 editor:** V select, B brush, M room, W wall, D door, O object, P prebuilt, R rotate, Tab first person, and ? for the full list. In first person, use WASD to move, the mouse to look, and E for doors and stairs.

**Phase 2 app:** dragging paints with the chosen tool. Shift+drag or right-drag pans, and the wheel zooms. Ctrl+Z undoes and Ctrl+Shift+Z redoes. In the 3D walk, click to capture the mouse, then use WASD to move, Shift to run and E for doors.

## Docs

| Doc | Read it for |
|---|---|
| [docs/TRANSITION.md](docs/TRANSITION.md) | Where the project stands and what to do first. Start here. |
| [docs/ROADMAP.md](docs/ROADMAP.md) | What phase 2 has ported, and how to add content |
| [docs/SCHEMA.md](docs/SCHEMA.md) | The save format and the geometry rules that are easy to get wrong |
| [docs/BACKLOG.md](docs/BACKLOG.md) | The open work items |
| [docs/HISTORY.md](docs/HISTORY.md) | How the project was built, milestone by milestone |
| [CHANGELOG.md](CHANGELOG.md) | Notable changes |

## License

None yet. Until a license is added, all rights are reserved by the owner.
