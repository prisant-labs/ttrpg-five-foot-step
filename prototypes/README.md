# Prototypes

Two experiments kept for reference. Neither is part of the product, and neither is covered by `npm run check`.

## style-lab/

`index.html`, self-contained. One 18 by 12 sample map drawn six ways (Tactical Night, Painted Realism, Module Blue, Arcane Blueprint, 16-bit Tiles, Clay Diorama), each with matching UI colours. Painted Realism was carried into the editor as the Painted style. The others are still there to borrow from.

Open the file in a browser. No server needed.

## spike3d/

A three.js viewer for Five Foot Step save files: orbit overview, cutaway of the chosen level, levels laid side by side, and a walk mode with hinged doors and travel between levels on stairs and ladders. It proved that the save format drives real 3D without changes. The phase 2 React Three Fiber view in `src/render3d/` is a port of its approach.

Differences from the editor's first-person view:

| | Editor (raycaster) | Spike (three.js) |
|---|---|---|
| Rendering | Software, on the CPU | GPU |
| Objects | Flat sprites that face you | Solid shapes with shadows |
| Levels | One at a time | All at once, stacked or side by side |
| Editing | Full editor around it | None |
| Object coverage | Every object type | Models for most object types; creatures show as flat plates, and the newest objects as plain blocks |
| Dependencies | None | three.js r128, served from `vendor/three.min.js` in this folder |

On the website, the editor's **Bird's-eye** view button opens the current map here: the editor stores the map under the `gridwalk.handoff3d` localStorage key and opens `?from=editor`, and this page reads that key instead of loading a sample. The editor shows the page in a frame with `&embed=1` added. In that mode the page hides its own bar, because the editor's bar on the map holds its controls, and Esc (when not walking) sends a `ffs-close-3d` message that tells the editor to go back to the map. The editor drives the framed page with four messages (the fourth is `gridwalk:leave`, described below), accepted only from the parent frame on the same origin: `{ type: "gridwalk:levels", layout: "stacked" | "side" }` (the bar's Levels choice), `{ type: "gridwalk:key", key: "l" }` (the L key pressed in the editor while Bird's-eye is open, which turns the light pools off and on) and `{ type: "gridwalk:level", id }` (the editor's levels list; `id` is the level's string id in the map this page was handed, and `<body data-level>` shows the one chosen. An id the page does not have is ignored. The old `{ level }` index is still accepted). `&levels=side` in the address starts the page side by side, and `<body data-levels>` shows the current layout. The editor's **New tab ↗** opens the page without `embed=1`, with its own bar.

**The lift.** A first open from the Map view also adds `&lift=ox,oy,zoom` to the frame's address: where the map's top left corner sits in the stage (CSS pixels) and CSS pixels per cell, straight from the editor's view. With `embed=1` and three finite numbers (the zoom above 0), the page starts see-through, so the editor's map stays on screen until the first 3D frame, then fades in as an exact copy of the plan (same centre and scale, north up, walls and objects pressed to 5% of their height) and, over 1.2 seconds, turns and tilts to the usual overview while the walls grow and the objects pop up. Any press, wheel or key in the page skips it, a real level or layout change ends it, and Reduce motion turns it off. Refresh, New tab and loading a map never play it. When the DM goes back to the map, the editor sends `{ type: "gridwalk:leave", view: { ox, oy, zoom } }`, and the page plays the motion backwards in 0.45 seconds, fading out at the end, while the editor keeps the frame over its already-live map for 0.55 seconds (the first press or key removes it). In Walk, under Reduce motion, or without a usable view, the page just turns see-through at once. The page's test hooks are `Spike.lift` (`play`, `at`, `skip`, `leave`).

To run it, serve this folder over HTTP (it fetches the maps), for example `npx serve prototypes/spike3d` from the repo root, and open the printed address. It needs no internet access: three.js r128 is a copy in `vendor/` (MIT license in `vendor/three-LICENSE.txt`), the same file as the `three` 0.128.0 package pinned in this folder's `package-lock.json`. To update it, change the pinned version, run `npm ci` here, copy `node_modules/three/build/three.min.js` and `node_modules/three/LICENSE` over the two files in `vendor/`, and record the new sha256 values in the pull request.

To run its browser test: `npm install` in the repo root, then in this folder `npm ci` (the tests need only Playwright from the repo root; the install only keeps the pinned `three` package to compare `vendor/` against) and `node test/run.cjs`. Each test aborts and reports any request to a host other than its own local server, and fails if there is one. Screenshots go to `test/out/`.
