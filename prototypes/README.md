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
| Object coverage | All 148 types | Models for the first 43; the rest are plain blocks |
| Dependencies | None | three.js r128 from a CDN |

On the website, the editor's **Bird's-eye** view button opens the current map here: the editor stores the map under the `gridwalk.handoff3d` localStorage key and opens `?from=editor`, and this page reads that key instead of loading a sample. The editor shows the page in a frame with `&embed=1` added. In that mode the page hides its own bar, because the editor's bar on the map holds its controls, and Esc (when not walking) sends a `ffs-close-3d` message that tells the editor to go back to the map. The editor drives the framed page with two messages, accepted only from the parent frame on the same origin: `{ type: "gridwalk:levels", layout: "stacked" | "side" }` (the bar's Levels choice) and `{ type: "gridwalk:level", id }` (the editor's levels list; `id` is the level's string id in the map this page was handed, and `<body data-level>` shows the one chosen. An id the page does not have is ignored. The old `{ level }` index is still accepted). `&levels=side` in the address starts the page side by side, and `<body data-levels>` shows the current layout. The editor's **New tab ↗** opens the page without `embed=1`, with its own bar.

To run it, serve this folder over HTTP (it fetches the maps), for example `npx serve prototypes/spike3d` from the repo root, and open the printed address. It needs internet access once to load three.js.

To run its browser test: `npm install` in the repo root, then in this folder `npm install` (fetches an offline copy of three r128) and `node test/run.cjs`. Screenshots go to `test/out/`.
