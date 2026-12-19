// Prints the joined sections and the gate for a repository root (default: the current folder).
//   node tests/section-deps/cli.mjs <root>
// The root needs a legacy/ folder, and src/ for any module a layout has peeled.
// Node 22.18 or later runs the TypeScript module directly. Run it from the repository, so that rolldown is found.
import { audit, fsSource } from "./audit.ts";

const a = audit(fsSource(process.argv[2] || "."));
console.log("joined: " + a.joinedRoles.join(", "));
console.log(a.gate.join("\n"));
for (const w of a.warnings) console.log("WARNING " + w);
