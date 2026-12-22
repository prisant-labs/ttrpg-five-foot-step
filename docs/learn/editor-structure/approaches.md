# Three ways to modernize the editor

Written 2026-12-13. The owner asked for the differences between three directions, and chose to go ahead with the recommendation: **modernize the editor in place, as TypeScript modules in the Vite project, without React.**

Confidence marks: **high** means checked in this repo. **Medium** means established practice, not tested here. **Low** means judgement.

## The starting point

| | Phase 1 editor (`legacy/` at the time) | Phase 2 app (`src/`) |
|---|---|---|
| Size | About 7,640 lines of JavaScript in nine sections (high) | About 670 lines of TypeScript and React (high) |
| State | Every feature the DM uses: tools, levels, three map styles, Walk, generators, 151 objects, 33 settings, save, share, export | A foundation: it builds and its tests pass, but it is far from parity (`docs/ROADMAP.md`) |
| Stack | Plain JavaScript, Canvas 2D, a hand-written raycaster, joined into one HTML file | Vite, React 19, TypeScript, PixiJS 8 for 2D, React Three Fiber 9 for 3D, a zustand store |
| Shared | The core files (model, library, history, generators) | The same core, through a generated copy (`src/core/gridwalk-core.js`) |

The working product is the 7,640 lines. Any direction has to carry those forward without breaking them.

## The three directions

### A. Modernize in place (chosen)

The existing editor moves into the Vite project and becomes TypeScript modules, one section at a time. The code that draws the map, runs Walk and handles the tools stays the same code, now in smaller files with explicit imports and types. No UI framework is added.

- **What the DM gets during the work:** the same editor, working the whole time. Each step is proved by the existing checks: generator fingerprints, `fp-ab` frames and the 16 reference screenshots.
- **What is reused:** all of phase 1. From phase 2, only what earns its place, such as the type description of the core and the Vite configuration.
- **What is thrown away:** most of `src/`, the React, PixiJS and React Three Fiber code, which never reached parity.

### B. Modernize in place, then move the interface to React

The same as A, followed by a second project that rewrites the panels, dialogs and menus (`07-ui.js`, 1,643 lines) as React components. The canvas renderers stay as they are, because React does not help with drawing pixels.

- **What the DM gets:** the same as A, then a period where interface changes are slower while the panels are rebuilt.
- **Why someone would choose it:** React makes interface state easier to reason about. A panel is described as "given this state, show this", instead of code that updates the page by hand.
- **Why not now:** the gain is limited to one area, the interface code, and it costs a rewrite of that area. A can be decided first, and B becomes a choice to make later with better information.

### C. Resume the React port (phase 2 as the target)

Port every feature of the editor into the phase 2 app: the 2D map onto PixiJS, Walk onto React Three Fiber, and the tools into the store.

- **What the DM gets during the work:** nothing new for weeks or months, because the port has to catch up with 7,640 lines before it can replace them. This is why decision D4 (phase 1 first) paused it.
- **What changes for the checks:** the map would be drawn by a different engine, so every reference screenshot changes. `fp-ab` stops applying, because the raycaster would be replaced. The proofs that the product did not break are weakest exactly when the change is largest.
- **What it buys:** a real 3D walkthrough and a standard React codebase.

## Side by side

| | A. In place | B. In place, then React | C. React port |
|---|---|---|---|
| Editor keeps working throughout | Yes | Yes | No; the old editor stays in use until the port catches up |
| Effort before the codebase is modern | Medium (low confidence) | Medium, plus a second project | Large |
| Existing checks prove each step | Yes: fingerprints, `fp-ab`, screenshots | Yes for the first part; the interface part needs new screenshots | Weakly; most references change |
| Risk of a long, stalled rewrite | Low | Low, then medium | High |
| Fit for the desktop app | Good: a normal web build that Tauri or Electron can wrap | Good | Good |
| Fit for accounts and sync | Good: a storage layer added to the IO section | Good | Good |
| Easier for AI agents to change | Yes: small typed files | Yes | Yes, once finished |
| Real 3D walkthrough | Not by itself; Bird's-eye already has a three.js walk mode, and it moves into the same project | Same as A | Yes |

## The ideas behind the choice

**Rewrite or refactor.** A rewrite starts again in a new structure and must reach the old version's features before anyone benefits. A refactor changes the structure of working code while it keeps working. Rewrites of working software are known to run long, because the old code holds years of small fixes that are easy to lose. The classic essay on this is Joel Spolsky's "Things You Should Never Do" (2000). (medium)

**The strangler fig.** This is the pattern for a safe refactor. New structure grows around the old code one piece at a time, like the vine it is named after, and each piece is proved before the next. Direction A is a strangler fig. Direction C is a rewrite.

**Use a framework where it helps.** React is a tool for interface state. It does nothing for a canvas renderer or a raycaster, which are most of this editor's code. Adding it everywhere would cost a rewrite for a benefit in one area. That is why B keeps it as a later, targeted option.

**Keep proofs strong when changes are large.** This project's checks compare exact maps, exact frames and exact screenshots. A works with those checks. C would invalidate many of them at the moment they matter most.

## The recommendation

**A, with a checkpoint.** Modernize in place. When the sections are TypeScript modules, look at the interface code with fresh eyes and decide whether B is worth it. Retire the React, PixiJS and React Three Fiber code in `src/`, keeping only parts that the plan finds useful. The Bird's-eye 3D view moves into the same Vite project, using the current three.js from npm instead of r128 from a CDN.

This reverses decision D4's assumption that phase 2 is the long-term target. The run plan should record that as a new decision in `docs/TRANSITION.md`.

## What is not known

- The effort estimates are low confidence. The run plan should measure them on the first sections and adjust.
- Whether any phase 2 code is worth keeping beyond the core's type description. The plan should list each `src/` file with a keep or retire verdict.
