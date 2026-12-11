# Plan: the Erase tool

Written 2026-12-10. Backlog row 2, [issue #59](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/59). Size M. The owner asked for this tool after trying it in the menu prototype.

## What it does

The DM picks Erase (key **X**). A click removes the topmost thing under the pointer: an object first, then a wall or door on the nearest edge, then the floor. A drag marks a rectangle and removes what is inside it. A choice in the tool's options says what a drag removes: **Everything**, **Floor only**, **Walls and doors**, or **Objects only**. Before the mouse button goes up, a red preview shows what will go. One click or one drag is one undo step.

Erasing is hidden today, so this tool mostly makes existing abilities visible:
- Alt+drag erases with the Brush, Wall and Room tools.
- Alt+click removes a door or an object.
- The Wall tool has an "erase" wall type.
- The Brush has an "Erase" swatch, and X toggles it.

The Alt shortcuts stay as they are.

## What X stops doing

Today X switches to the Brush and toggles its Erase swatch (`legacy/07-ui.js`, the `case "x"` line in the keyboard handler). After this change, X selects the Erase tool. Brushing empty space becomes Erase with **Floor only**. The Brush keeps its Erase swatch, which can still be clicked. Update the shortcut list in Help and the swatch's tooltip, which says "Erase floor (X)", to match. Name this change in the changelog, because a DM who uses X today will notice it.

## The rules for what a drag removes

Read "Rules that are easy to get wrong" in `docs/SCHEMA.md` first. Walls and doors live on edges, on the `n` and `w` sides only, and floor next to empty space already counts as a wall.

| Choice | Cells inside the rectangle | Edges | Objects |
|---|---|---|---|
| Everything | Removed | Every edge inside the rectangle and on its border is removed if, after the erase, neither neighbouring cell has floor. An edge with floor on one side stays | Removed if the object's anchor cell is inside the rectangle |
| Floor only | Removed | Edges left between two empty cells are removed, so that no wall floats in empty space. Other edges stay | Kept |
| Walls and doors | Kept | Every edge inside the rectangle and on its border is removed | Kept |
| Objects only | Kept | Kept | Removed if the anchor cell is inside the rectangle |

These rules are the plan's proposal. The tests pin them down. If a rule looks wrong on screen, change the table and the tests together.

## Where the code goes

Decision D4 puts data logic in the shared core, so the phase 2 port gets it for free.

1. **`legacy/01-model.js`:** add a pure function `eraseTargets(level, rect, mode)`. It returns the cells, edges and object ids to remove, following the table above. It must not change the level. Add `eraseTargetAt(level, hit)` for a single click, which picks the topmost thing.
2. Run `npm run sync-core`, then add both functions to `src/core/gridwalk-core.d.ts`.
3. **`tests/`:** add a vitest file covering each mode, a rectangle on a room's edge (the wall must stay where floor remains), a rectangle that removes a whole room (no edges left floating), a stair whose partner is on another level, and an empty rectangle (no ops).
4. **`legacy/03-editor.js`:**
   - Add `{ id: "erase", name: "Erase", key: "X", hint: "Click to remove one thing. Drag to erase an area." }` to `TOOLS`. Add `state.eraseMode`, defaulting to `"all"`.
   - In `onDown`, `onMove` and `onUp`, a click calls `eraseTargetAt`, and a drag tracks a rectangle like the Room tool's `rect` drag.
   - Apply the result inside `inTx("Erase", ...)`, so it becomes one undo step (AGENTS.md rule 5). Use the existing mutations rather than raw ops: `paintCell(x, y, true)` for cells, `putEdge(x, y, side, null)` for edges, and `removeObject(id)` for objects. `removeObject` already unlinks a stair's partner.
   - For the preview, put the targets in the live overlay, such as `ov.eraseTargets`.
5. **`legacy/04-render2d.js`:** in `drawOverlay`, tint the target cells, edges and objects red. `ov.eraseObject` and `ov.rect.erase` already draw red for the Alt shortcuts; reuse their colours.
6. **`legacy/07-ui.js`:** show the four choices in the tool options, as the Wall tool shows wall types. Change X in the keyboard handler, and update Help.

## Checking it

1. `npm run check` passes.
2. A new e2e check uses real mouse input. It clicks an object and checks it is gone. It undoes once and checks everything came back in one step. It drags across a room's corner in each mode and checks the result against the table.
3. Take screenshots of the red preview mid-drag and of the result, and look at them.
4. Run `npm run fp-ab` before and after; first person must not change.
5. Add lines under `## [Unreleased]` in `CHANGELOG.md`: the new tool, its four choices, and what X does now.

## Done looks like

Every box in issue #59 is ticked. The issue closes with the pull request, and its row moves to Done in `docs/BACKLOG.md`.
