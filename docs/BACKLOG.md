# Backlog

The next pieces of work, in suggested order. Sizes are rough: S is an hour or two with Claude Code, M is a day, L is several days. `scripts/create-issues.sh` turns this list into GitHub issues.

| # | Title | Size | Area | Why |
|---|---|---|---|---|
| 1 | Play-test the phase 1 editor and log what is wrong | S | phase 1 | Nothing has been used by a person yet. Everything else should follow from this |
| 2 | Settle the open decisions in docs/TRANSITION.md | S | planning | Default style, who sees first person, map maker or tabletop, port now or later |
| 3 | Region select, and save a selection as your own prebuilt | M | phase 1 | Lets you build a personal library; needs a rectangle select that captures floor, edges and objects |
| 4 | Import and export a personal prebuilt library as JSON | S | phase 1 | Depends on 3 |
| 5 | Player view that hides secrets, traps, notes and markers | M | phase 1 | Only if first person is shown to players |
| 6 | Give the 3D Spike a model for every catalog type | M | prototypes | It has models for the first 43 object types; the other 99 placeable types are plain blocks |
| 7 | Port the 2D renderer to PixiJS | L | phase 2 | The largest piece of the port: textures, icons, lighting, three styles |
| 8 | Port the editor tools into the store | L | phase 2 | Objects, selection, clipboard, prebuilts, levels, connector linking |
| 9 | Convert legacy/01-model.js to TypeScript | M | phase 2 | First step of retiring the generated core; tests hold the behaviour still |
| 10 | Stairs travel, cutaway and textures in the R3F view | M | phase 2 | Bring the phase 2 3D view up to the spike |
| 11 | Low barriers as an edge type (fences, railings) | M | schema | Needs schema v3 and a migration |
| 12 | Test in Firefox and Safari | S | quality | Untested so far |
| 13 | Make village and city generators work at small sizes | S | generators | At 20 by 20 they can return fewer levels than asked |
| 14 | Run the three GitHub workflows once and fix what breaks | S | infra | They have never run on GitHub |
