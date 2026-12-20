// The entry point of the phase 1 editor built by Vite (R1.5 S3). index.html loads this file. It holds the last lines of the old legacy/08-io.js, unchanged: the window.Gridwalk
// assignment and the block that calls start(). It runs after every other module, because a module's body runs after the bodies of the modules it imports.
// The order of the import lines below is not cosmetic: the five modules import one another in cycles, and in a cycle the module entered first from here runs its body last.
// This file enters ./io first. ./io enters ./render2d, then ./ui, and ./ui enters ./entry (the re-export hub, which ui.js also takes IO from) before ./raycaster (the import order of ui.js, io.js and the generated lines of entry.js).
// ./entry enters ./editor, and ./editor enters ./raycaster before its own body runs, so the bodies run in the order Render2D, Raycaster, Editor (./editor), UI (./ui), IO, then the lines below, as they did when the nine sections shared one scope.
// ./ui must be entered before ./entry: entered the other way round, ui.js would run before the Editor it reads. tests/index-html.test.ts keeps this order.
import { Model } from "../core/model";
import { History } from "../core/history";
import { Generators } from "../core/generators";
import { Library } from "../core/library";
import { IO, start } from "./io";
import { Render2D } from "./render2d";
import { Raycaster } from "./raycaster";
import { Editor, UI } from "./entry";

window.Gridwalk = { Model, History, Editor, Render2D, Raycaster, Generators, UI, IO, Library };
{
  const hot = window.claude && window.claude.hot;
  if (hot && typeof hot.ready === "function") hot.ready(start); else start((hot && hot.data) || {});
}
