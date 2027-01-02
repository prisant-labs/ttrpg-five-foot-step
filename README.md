# Five Foot Step Labs

This branch holds the pages at https://projects.prisantlabs.com/ttrpg-five-foot-step/labs/: earlier versions of the editor, prototypes and work in progress. It also holds the history page at https://projects.prisantlabs.com/ttrpg-five-foot-step/history/. The to-do page at https://projects.prisantlabs.com/ttrpg-five-foot-step/todo/ is here too. The branch shares no history with `main`, and it is never merged into `main`.

| Path | What it is |
|---|---|
| `history/` | What the website serves at `/history/`: how the project was built, release by release. It is build output too |
| `todo/` | What the website serves at `/todo/`: what the owner still has to try, review and decide. It is one page, made by a script on the owner's computer, so do not edit it by hand |
| `quick/` | What the website serves at `/quick/`: a short tour for visitors, and a page on how the editor works for engineers. Both pages are written by hand, so edit them here. The numbers on the second page carry their date |
| `tools/sitemap.mjs` | Writes `/sitemap.html`, the list of every page. The publish workflow runs it on the finished site, so nobody edits that page and it needs no update |
| `tools/history/` | The text and the script behind the history page. [Its README](tools/history/README.md) says how to add a release |
| `site/` | What the website serves at `/labs/`. It is build output, so do not edit it by hand |
| `tools/catalog.mjs` | The list of entries, with their text, dates and pages |
| `tools/assemble.mjs` | Copies each entry into `site/`, adds the storage guard and writes the index page |
| `tools/guard.js` | The storage guard |
| `tools/campaigns/` | The list of campaigns, and the script that writes `site/campaigns/`. Those pages store nothing, so they need no guard |
| `tools/check.mjs` | The browser check, which also takes the pictures |
| `tools/index.template.html` | The index page without its entries |

## Why every page has a storage guard

All pages under `projects.prisantlabs.com` share one browser storage. An old or unreleased editor uses the same names as the live editor, so without the guard it overwrites the visitor's maps there. The guard gives each entry names of its own (`ffs-labs/<id>/...`). It also limits all entries together to 1.5 million characters of `localStorage`, so the live editor keeps the rest.

`tools/check.mjs` proves this in a browser. Run it with `--no-guard` to see it fail, and with `--browser=firefox` and `--browser=webkit` after a change to the guard. A browser in which the guard cannot work shows a message instead of the page.

## Adding an entry, such as a new release

1. Export the version into a folder of its own, `builds/<name>/`, and run its `npm ci` and `npm run build:site` there. For example: `git archive v0.8.0 | tar -x -C builds/v0.8.0`.
2. Add the entry to `tools/catalog.mjs`. Never change the `id` of a published entry, because it names the maps that visitors kept.
3. Run `node tools/assemble.mjs <builds> <designs> <origin>`. An entry whose source is missing keeps the files it already has here, so pass a folder that does not exist for the sources you do not need.
4. Run `node tools/check.mjs builds/<latest release>/_site <folder with playwright in node_modules> --shots`. Every line must say PASS.
5. For a release, add it to the history page too: [tools/history/README.md](tools/history/README.md).
6. Commit, push, and start the workflow with `gh workflow run pages.yml --ref main`. A publish needs the owner's yes.

The `town-editor` and `town-builder` entries also need `dist/town/` and `dist/assets/town-*.js` copied into their `_site/`, because their branches leave the town out of the website build. The picture of `town-builder` is taken by hand too, with a town on the map, so restore `site/shots/town-builder.jpg` after a run with `--shots`. The `heron-hook` entry needs the same, and `dist/suite/`. Its `start.html` is a page of its own, kept only here. Its picture is taken by hand, so restore `site/shots/heron-hook.jpg` after a run with `--shots`.

## Adding a campaign or a map

1. Put the map file in `site/campaigns/<campaign>/maps/` and its picture, 960 by 600, in `pictures/` beside it.
2. Add it to `tools/campaigns/campaigns.mjs`. Only original maps may go there.
3. Run `node tools/campaigns/build.mjs <folder of the latest release, with node_modules>`, and open every link once.

## What stays out

- Anything drawn from a published adventure or traced from a supplied map.
- The source code of the region, world and one-editor prototypes. The owner approved their built pages for Labs on 2026-12-24.
- Sources, test evidence, logs, and pages that name folders on the owner's computer.

## Licence

The editor builds are AGPL-3.0-or-later, like the repository. The source of each release is its tag. The `town-builder`, `town-editor`, `grid-layout` and `heron-hook` entries are builds of code that is not on GitHub yet, and the prototypes are pages that never were part of the editor. three.js is MIT licensed.

No licence has been chosen for the region, world and one-editor prototypes, so publishing them here grants none. The index page says so too.
