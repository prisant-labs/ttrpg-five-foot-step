// Fixture for tests/proof-tool-imports.test.ts. Uses History from the module above, plus names the check must accept:
// a JavaScript built-in (Math), a name on the browser-globals list (window, document, setTimeout) and its own declarations.
import { History } from "./history.js";

export const Editor = {
  state: { history: History.create() },
  edit(op) {
    const n = History.push(this.state.history, op);
    setTimeout(() => { document.title = "edits: " + Math.max(n, 0); }, 0);
    return window.innerWidth > 0 ? n : 0;
  },
};
