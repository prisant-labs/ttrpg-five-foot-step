// The entry point of the phase 1 editor built by Vite (R1.5 S3). index.html loads this file. It holds the last lines of the old legacy/08-io.js, unchanged: the window.Gridwalk
// assignment and the block that calls start(). It runs after every other module, because a module's body runs after the bodies of the modules it imports.
// The order of the import lines below is not cosmetic: the five modules import one another in cycles (R1.5 S6 made them direct imports), and in a cycle the module entered first from here runs its body last.
// This file enters ./io first. ./io enters ./render2d, then ./ui, and ./ui enters ./render2d (already entered), then ./editor, then ./io (being entered) and ./raycaster. ./editor enters ./render2d, then ./raycaster,
// before its own body runs, so the bodies run in the order Render2D, Raycaster, Editor (./editor), UI (./ui), IO, then the lines below, as they did when the nine sections shared one scope.
// ./editor must be entered from ./ui before ./raycaster (the order of the import lines of ui.js): entered the other way round, ui.js would run before the Editor it reads. tests/index-html.test.ts keeps this order.
import { Model } from "../core/model";
import { History } from "../core/history";
import { Generators } from "../core/generators";
import { Library } from "../core/library";
import { IO, start } from "./io";
import { Render2D } from "./render2d";
import { Raycaster } from "./raycaster";
import { Editor } from "./editor";
import { UI } from "./ui";
import { openPrintDialog } from "./print-dialog";

window.Gridwalk = { Model, History, Editor, Render2D, Raycaster, Generators, UI, IO, Library };
// The Print dialog (issue #33). The File menu has no row for it yet, so the browser check opens it from here and hands it what a caller hands it.
Object.assign(window.Gridwalk, { openPrintDialog });
{
  const hot = window.claude && window.claude.hot;
  if (hot && typeof hot.ready === "function") hot.ready(start); else start((hot && hot.data) || {});
}
