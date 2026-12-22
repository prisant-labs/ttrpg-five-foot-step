// Prints the layout of the sections and the gate for a repository root (default: the current folder).
//   node tests/section-deps/cli.mjs <root>
// Node 22.18 or later runs the TypeScript module directly. Run it from the repository, so that rolldown is found.
import { audit, fsSource } from "./audit.ts";

const a = audit(fsSource(process.argv[2] || "."));
console.log("layout: " + Object.entries(a.layout).map(([role, v]) => role + "=" + v.file).join(", "));
console.log(a.gate.join("\n"));
