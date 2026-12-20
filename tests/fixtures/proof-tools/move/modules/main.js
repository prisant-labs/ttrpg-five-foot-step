import { start } from "./io.js";
window.Gridwalk = { Model, History, Editor, Render2D, Raycaster, Generators, UI, IO, Library };
{
  const hot = window.claude && window.claude.hot;
  if (hot && typeof hot.ready === "function") hot.ready(start); else start((hot && hot.data) || {});
}
