# Plan: the Measure tool

**Status: shipped on 2026-12-10** (branch `feat/measure-tool`; the owner has not yet confirmed the diagonal rule, so it uses "every square counts 5 feet").

Written 2026-12-10. Now under Done as [Measure tool (#58)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/58). Size S. The owner asked for this tool after trying it in the menu prototype.

## What it does

The DM picks Measure (key **T**) and drags across the map. A line runs from the centre of the first square to the centre of the square under the pointer. A label at the end gives the distance in feet and squares, such as "35 ft · 7 squares". With Shift held, the drag measures a radius instead: the label gives the radius, and the squares inside it are outlined, as for a spell's area. The line stays on screen after the drag, so the DM can turn the screen to the table. Esc or the next drag clears it.

A measurement is not map data. It is never saved, never in the undo history, and never in an export or the player copy.

## Counting diagonals

The build uses this rule unless the owner picks another: **every square counts 5 feet, diagonals included.** A diagonal step therefore counts the same as a straight one, so the distance in squares is the larger of the two side lengths (Chebyshev distance). It is the common default and the simplest to read. Issue #58 lists two other rules: alternating 5 and 10 feet for diagonals, and the true straight-line distance. Write the counting function so that another rule can be added later as a preference. **Waiting on the owner:** confirm this default, or choose another.

## Where the code goes

Decision D4 puts data logic in the shared core, so the phase 2 port gets it for free.

1. **`legacy/01-model.js`:** add `measureSquares(x0, y0, x1, y1)`, which returns the number of squares, and `measureFeet(squares)`, which uses `GRID_FEET`. Add `radiusCells(cx, cy, r, width, height)`, which lists the cells within `r` squares under the same rule. Keep these pure functions with no state.
2. Run `npm run sync-core`, then add the three functions to `src/core/gridwalk-core.d.ts`.
3. **`tests/`:** add a vitest file covering straight lines, diagonals, zero length, and a radius at the map's edge.
4. **`legacy/03-editor.js`:**
   - Add `{ id: "measure", name: "Measure", key: "T", hint: "Drag to measure a distance. Shift+drag measures a radius. Esc clears." }` to `TOOLS`. The current tool grid has room for it. The menu reorganisation plan moves it into the 3 × 3 grid later.
   - Keep the measurement in editor state, such as `state.measure = { x0, y0, x1, y1, radius }`. Do not record it as a history op.
   - In `onDown`, `onMove` and `onUp`, start, update and finish the measurement when the tool is `measure`. Space+drag panning must still work.
   - Pass the measurement in the live overlay. Only the editor's own drawing at `legacy/03-editor.js:74` calls `drawOverlay` with it. Exports build their own scene through `renderToCanvas`, so the measurement never reaches them.
   - Clear it in `Editor.escape()` and when the tool or level changes.
5. **`legacy/04-render2d.js`:** in `drawOverlay`, draw `ov.measure`: a dashed line in the signal colour, dots at both ends, the outlined squares for a radius, and the label. Size the label in screen pixels, so it stays readable at every zoom. Use the sketch colour in Parchment, as the other overlays do.
6. **`legacy/07-ui.js`:** add T to the keyboard handler, and add a line to the shortcut list in Help. T is unused today.

## Checking it

1. `npm run check` passes.
2. A new e2e check uses real mouse input. It drags across three squares diagonally and reads the label ("15 ft · 3 squares" under the default rule). It Shift+drags a radius and checks the outline, then presses Esc and checks the measurement is gone. It also exports a PNG and the player copy, and checks that neither contains the measurement. One way is to compare an export made with a measurement on screen against one made without.
3. Take screenshots of a measurement in Tactical, Parchment and Painted, and look at them.
4. Run `npm run fp-ab` before and after; first person must not change.
5. Add a line under `## [Unreleased]` in `CHANGELOG.md`: what the tool does, its key, and how diagonals count.

## Done looks like

Every box in issue #58 is ticked. The issue closes with the pull request, and its row moves to Done in `docs/BACKLOG.md`.
