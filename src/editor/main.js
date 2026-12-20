// The entry point of the phase 1 editor built by Vite (R1.5 S3). index.html loads this file. It holds the last lines of the old legacy/08-io.js, unchanged: the window.Gridwalk
// assignment and the block that calls start(). It runs after every other module, because a module's body runs after the bodies of the modules it imports.
// The order of the import lines below is not cosmetic: the five modules import one another in cycles, and in a cycle the module entered first from here runs its body last.
// This file enters ./io first. ./io then enters ./entry (the joined Editor and UI) before ./raycaster, and ./entry enters ./render2d and ./raycaster, so the bodies run in the
// order Render2D, Raycaster, Editor and UI (./entry), IO, then the lines below, as they did when the nine sections shared one scope. tests/index-html.test.ts keeps this order.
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
