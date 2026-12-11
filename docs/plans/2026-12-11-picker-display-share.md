# Picker, map bar, wall cards, library and Share

The owner chose these in two design rounds on 2026-12-11 (prototype pages in the owner's local `_local/designs/2026-12-11-picker-display-share/`). This plan builds the choices that go into the next release. All of it is phase 1 UI (`legacy/07-ui.js`, `legacy/head.html`); no core file changes, so `npm run sync-core` is not needed and saved maps are not affected.

## What is in this pull request

| Item | Owner's choice | What the DM sees |
|---|---|---|
| E | Remove the byline | The header shows "Five Foot Step" only. The "battle-map editor" line is gone at every width. |
| B1 | Same page title, plus a line in the map menu | The picker is always titled "Pick a setting". When a map is open it adds "This replaces the map you have open. Save it first if you want to keep it." File's first item reads "Pick a setting…", and the map chip's menu gains "New map from a setting…" under "Change setting…". |
| A1 | Picture dropdown, label outside | The "Map style" switch leaves the picker's header. A "Style" label and a dropdown button with a small picture and the style's name sit at the right end of the category row. Its list shows each style with its picture and a one-line reason to pick it. |
| G1, amended | Blank canvas as its own section, with its own pill | The category row starts with a "Blank canvas" pill, and the list starts with a "Blank canvas" section holding one card, above "Underground". Choosing that card turns the right column into "Blank canvas" with a Setting list, the name, the size and a "Create blank map" button. Choosing any setting card gives a starter layout. The "Generate a starter layout" checkbox goes away. |
| D1 | Toggle buttons on the bar | The Display button and its panel go away. Grid, Light and Below become three buttons on the map bar with icons on the left, and the style becomes the same picture dropdown as the picker. On a narrow map the words drop and only the icons stay, with the words in tooltips. As built, the words need a bar of 1000 px or more (a window of about 1560 px with both side panels open), because the bar keeps every key hint at 1200, 1280 and 1440 px, as the menu plan requires, and the words do not fit beside them. Walk and Bird's-eye hide them, as they hide Display today. |
| C4 | Two by two, large cards | The Wall tool's Wall, Window, Secret and Erase become four cards in two rows, with pictures drawn by the code that draws the door cards. A line under them says what the chosen type does. The Door tool's six doors become cards in the same style, two full rows of three. |
| H2, amended | Folding rows with a preview strip, no colour bars | Group headings are bold and filled, without the coloured bar from the prototype. In "Everything else" and "Usually in other settings", each kind (Doors, Hazards, Furniture and so on) is a row with its name, its count and its first four pictures; click it to open it. "Open all" and "Close all" sit under the search box. Picks and Recent stay open grids. Prebuilts get the same rows. |
| F, this part | The F2 dialog, with the links that work today | Share becomes a list of ways to share: the link (when there is one), **File (.json)** and **Image (.png)**. The File row says what the file is and where it opens. The Image row offers a picture of this level or a player copy. |

### Decisions taken while planning

- **G1 and the stored starter choice.** `gridwalk.newMapStarter` keeps its meaning (true: starter layout, false: blank). When it is false, the picker opens with the Blank canvas card chosen. No key is renamed.
- **H2 and folded state.** `gridwalk.collapsed` keeps its meaning: it lists folded groups. Subgroups start folded, so the opened ones go in a new key, `gridwalk.libOpen`. While searching, everything is open, as today. A folded row that holds the active object is outlined, so the DM can see where the chosen object lives.
- **H2 preview strips** use their own small canvases, because one canvas cannot sit in two places in the page.
- **F, Image.** The Image row reuses the existing PNG export dialog, with its Player copy box, so the dialog never decides on its own whether secret doors reach players.

## What is not in this pull request

- **The whole-map link** (the compact format, and "seed plus edits" for an edited generated map). It needs a decoder, a size limit when opening, the plain-data rule for links from strangers, a base-settings search, and fuzz tests. It is its own pull request: [#81 (share any map as a link)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/81) after this one. Round 2 estimated about 270 characters for a one-room hand-drawn map and about 200 to 450 for an edited generated map; those are estimates until the decoder exists.
- **H3 in context** (category buttons that filter the library), and **visual differentiation of the library groups**. The owner will explore both later: [#82 (library category filter and groups)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/82).
- **Left-dock layouts.** The owner wants them as a separate prototype for a later release, including a hybrid where Select, Measure and Erase sit on the map or in a row above the rail. That prototype lives in `_local/designs/`, not in the repo: [#83 (left-dock layout)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/83).

## Checks

- `npm run check` (typecheck, tests, both builds, size budget).
- `npm run e2e`. The Display tests in `e2e/editor-menu.cjs`, `editor-erase.cjs` and `editor-measure.cjs` change to the new bar buttons and style menu. The picker tests that untick `#new-gen` choose the Blank canvas card instead. The library tests change from `.cat-sub` headings to folding rows. The Share tests keep `#share-body[data-case]`, `data-has-link` and `#share-copy`.
- The map bar is in most of the 16 Linux reference screenshots, so they are refreshed from this pull request's own CI run with `npm run screenshots:accept`, and each new picture is looked at.
- Screenshots looked at: the picker (setting chosen, blank chosen, style list open), the bar at 1280 and 1700 pixels, Walk and Bird's-eye bars, the Wall and Door cards, the library folded and opened, and each Share case.
