import { Model } from "./model.js";

// Fixture for tests/proof-tool-move.test.ts: the end of legacy/08-io.js, as it is at the baseline.
const IO = { markClean() {} };
function start(data) {
  IO.markClean("New map");
  window.addEventListener("hashchange", onLinkHashChange);
}
export { IO, start };
