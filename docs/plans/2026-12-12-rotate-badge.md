# Plan: a rotate badge on a just-placed object

**Status: approved on 2026-12-14, option A.** It is scheduled in lane C of the art and content run, after the first pull request of #37 (creature tokens). Built on 2026-12-14 in the branch feat/rotate-badge, with the four recommended answers to its open questions. It added 4,977 bytes, more than the estimate below, and the pull request gives the details.

Written 2026-12-12, at the owner's request during the art and content run ([#103](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/103)). Its code references were checked against main at 9138c71 the same day. Size S. No issue yet.

## What you get

After you click to place an object, a small curved-arrow icon appears at its corner. Click the icon and the object turns a quarter turn clockwise, and Shift+click turns it the other way. You no longer have to switch to the Select tool, click the object, and find the grip above it.

## How it works today

There are five ways to rotate, and none of them fit the moment right after placing.

- **R key before placing.** With the Object tool active, R turns the dashed ghost under the pointer. It does not turn anything already placed.
- **R key after selecting.** With the Select tool and an object selected, R turns every selected object a quarter turn, each in place: its stored corner stays put and the picture turns about the middle of its footprint.
- **Buttons.** "Rotate (R)" sits in the selection panel and in the object option row, and "Turn (R)" sits in the prebuilt option row.
- **Properties field.** A Rotation list of 0, 90, 180 and 270 works for one selected object.
- **Drag grip.** A single selected object shows a grip 24 pixels above it: a small dark disc on a stem, outlined in the cyan selection colour, with no arrow on it. Dragging it snaps to quarter turns and commits on release.

A placed object is not selected, and the Object tool stays active so the next click places another one. That is why the grip never shows after placing. Each rotation is already one undo step.

## Options

### A. A badge on the object you just placed (recommended)

**What the DM sees.** The newly placed object gets a small curved-arrow badge just outside its top-right corner, in the cyan selection colour. It stays until the next click on the map, a tool change, an undo, or about eight seconds. Clicking the badge turns the object 90 degrees clockwise. Shift+click turns it 90 degrees the other way. The tool stays on Object, so placing the next item still works.

**Before and after.** Before, fixing a wrong turn took four steps: Select, click the object, press R, return to the Object tool. After, it takes one click on the badge.

- **Several objects.** Only the last single object gets a badge. A prebuilt stamp gets none, because it already turns as a whole with R before stamping.
- **Objects that cannot rotate.** I found no per-type exclusion in the code, so every object gets the badge. Doors and walls are edges and never show it.
- **Small zoom.** The badge keeps a fixed size in screen pixels, with a 14-pixel hit radius. It moves outside the footprint, so it never hides the object.
- **Touch screen.** A tap on the badge works the same as a click. Shift is unavailable, so the other direction needs the Select tool.
- **Keyboard.** R keeps its current meaning, which is the next placement. A canvas badge cannot take Tab focus, so keyboard users rotate through Select and R as today.

### B. A badge on any object you hover or select with the Select tool

**What the DM sees.** With the Select tool, every hovered or selected object shows the same badge, next to the existing grip. This covers old objects as well as new ones.

- **Several objects.** The badge would turn the whole selection, which differs from the single-object grip.
- **Zoom and touch.** Hover does not exist on a touch screen, so only selected objects would show it there.
- **Downside.** It duplicates the grip and adds clutter on busy maps. It also does nothing for the moment right after placing.
- **A smaller variant.** Redraw today's plain grip as a curved arrow, and let a click on it turn the object a quarter turn as well as a drag. That makes the grip read as rotate, but it still needs the Select tool.

### C. A Rotate button in the floating quick tools

**What the DM sees.** A fourth button in the top-left quick tools turns the selection or the ghost, like R does.

- **Keyboard.** It could join the Tab order from #75 (Tab between buttons).
- **Downside.** It is far from the object, repeats the "Rotate (R)" buttons already in the panels, and widens the quick tools.

**Why A.** It is the only option that fits the exact moment the owner described. It adds no clutter to existing maps, and it needs no change to how placement works.

## Rules it must keep

- Every rotation is one op through the history (AGENTS.md rule 5), so Undo restores the old turn in one step and 2D and first person stay in step.
- The icon is drawn in code with the overlay's existing drawing calls. No image file is added (D11, object art stays drawn in code).
- It matches the selection overlay: a dark disc like the grip's, with a curved arrow and an outline in the cyan selection colour (a darker teal in Parchment, as the overlay already does). A hovered state fills the disc. No coloured stripe on the left edge.
- It sits outside the object, so it covers no more map than the selection grip does.
- It never appears in Walk, Bird's-eye, PNG exports or prints. The overlay is not part of those renders, but the e2e check proves it.
- Normal first person stays identical: `npm run fp-ab` prints `60 identical, 0 different`.
- No schema change. Rotation is already saved as 0, 90, 180 or 270.
- The text for the badge's tooltip has no one-word last line (the runts check).

## Build steps

This goes into phase 1 only (D4, new features go into phase 1 first). I expect no change to the shared core files, so `npm run sync-core` stays a no-op.

1. **Editor state** in `legacy/03-editor.js`: add `state.justPlaced` with the object id, level id and time. Set it in the Object tool's `onDown` after `addObject`. Clear it on tool change, undo, redo, level change and the next placement.
2. **Rotate one object** in the same file: add `rotateObject(id, dir)` that calls `execObjOn` inside `inTx("Rotate")`, as `Editor.rotate` does. Clamping already keeps the object on the map.
3. **Click routing** in the same file: in `onDown`, test the badge before the placement case, so a click on it never places an object. Shift picks the direction. Add the hover cursor in `updateCursor()`, which today returns a crosshair for every tool except Select.
4. **Drawing**: draw the badge in `drawOverlay` in `legacy/04-render2d.js`, beside the grip code. Compute its position in `legacy/03-editor.js`, next to `handles()`, in CSS pixels, then multiply by the pixel ratio as the scene step already does.
5. **Wording**: the Object tool's tooltip text lives in the TOOLS table in `legacy/03-editor.js`, next to its key-cap line. The sentence in the options panel lives in `TOOL_HOW.object` in `legacy/07-ui.js`. Both need the change. Add a CHANGELOG line under Unreleased in plain words.
6. **Tests.** Add a new `e2e/editor-rotate-badge.cjs`, modelled on `e2e/editor-erase.cjs`, which uses the shared launcher (`E2E.launch` from `e2e/browser.cjs`). Add it to the `e2e` chain in `package.json` and to the `SCRIPTS` list in `e2e/run-suite.cjs`, so Chromium, Firefox and WebKit all run it. It checks:
   - Place a non-square object. Click the badge. Check the rotation is +90 and the footprint swapped.
   - Click Undo. Check the rotation is back, in one step.
   - Shift+click. Check the rotation is -90, which is 270 from 0.
   - Click the badge, then place another object. Check exactly one object was added.
   - Switch to Walk and export a PNG. Check the badge is absent from both.
   - Run it at the smallest and largest zoom.

**Reference screenshots.** I expect none of the 16 in `e2e/reference/` to change, since none shows an object placed with the Object tool. `y4-stamped` shows a stamped prebuilt, which gets no badge. Run `npm run screenshots:fetch -- <PR number>` to confirm.

**Size.** I estimate 900 to 1,400 bytes, from state, one function, a drawing routine and a hint. The editor is 680,076 bytes on main, and 689,883 once the #48 (polish) hinge-door pull request merges, against the 750,000-byte budget in `scripts/build-legacy.sh`. The art and content run keeps a 6,000-byte reserve below that budget. The pull request states the size before and after (D15, every art or content pull request reports the editor size).

**Checks.** Run `npm run check`, `npm run e2e` and `npm run fp-ab`, and look at a screenshot of the badge. Nothing here has been tried with a real mouse and GPU.

## Where it fits

The owner approved option A on 2026-12-14 and placed it in lane C of the art and content run (#103), after #37's (creature tokens) first pull request, because that pull request changes the same placement click. A creature gets no badge: a creature token is always drawn upright, so a turn would change nothing on the map.

Proposed `docs/BACKLOG.md` row:

| # | Title | Size | Area | Issue | Why |
|---|---|---|---|---|---|
| 38 | Rotate badge on a just-placed object | S | editor | new | Proposed on 2026-12-12. A curved-arrow badge turns the object you just placed, Shift+click turns it back. Undo is one step |

## Open questions for the owner

1. **Which option?** Recommended: A, the badge on the just-placed object only. B can follow later if you want it on old objects too.
2. **How long does the badge stay?** Recommended: until the next map click, a tool change, an undo, or eight seconds.
3. **Should the badge also appear on a prebuilt stamp?** Recommended: no, because R already turns it before stamping.
4. **Should R turn the just-placed object while the badge shows?** Recommended: no. R keeps turning the next placement, and keyboard users go through Select.
