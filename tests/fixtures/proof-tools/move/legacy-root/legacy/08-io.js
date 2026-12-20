// Fixture for tests/proof-tool-move.test.ts: the end of legacy/08-io.js, as it is at the baseline.
const IO = { markClean() {} };
function start(data) {
  IO.markClean("New map");
  window.addEventListener("hashchange", onLinkHashChange);
}
window.Gridwalk = { Model, History, Editor, Render2D, Raycaster, Generators, UI, IO, Library };
{
  const hot = window.claude && window.claude.hot;
  if (hot && typeof hot.ready === "function") hot.ready(start); else start((hot && hot.data) || {});
}
})();
