import { Model } from "./model.js";
import {
  Library,
  History,
} from "./library.js";

// Fixture for tests/proof-tool-move.test.ts: a legacy section as it was at the baseline.
const GRID = 5;
function snap(v) {
  return Math.round(v / GRID) * GRID;
}
const Sample = { snap, label: "sample" };

export { Sample };
