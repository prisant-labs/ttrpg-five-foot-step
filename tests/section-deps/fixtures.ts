// Small synthetic editors in each layout of LAYOUTS below, built from one set of section bodies.
// The same code in a different layout must give the same gate lines, so each layout is generated, not written by hand.
import { posix } from "node:path";
import { ROLES, type Role } from "./audit";

const BODY: Record<Role, string> = {
  Model: "const CATALOG = { rock: 1 };\nfunction migrate(m) { return m; }\n",
  Library: "const PREFABS = { room: 1 };\nfunction prefab(id) { return PREFABS[id] || CATALOG; }\n",
  History: "const History = { hooks: [], onApply(f) { History.hooks.push(f); } };\n",
  Generators: "function makeMap() { return migrate({ n: Object.keys(PREFABS) }); }\n",
  Editor: "const Editor = { state: {}, init() { Render2D.draw(); } };\nHistory.onApply(() => {});\n",
  Render2D: "const ICONS = {};\nconst Render2D = { kit: {}, draw() { return Raycaster.go; } };\n",
  Raycaster: "const Raycaster = { kit: Render2D.kit, go: 1 };\n",
  UI: "const UI = { init() { Editor.init(); } };\n",
  IO: "const IO = { init() { UI.init(); } };\n",
};
// The bootstrap has two halves. start() lives with IO (it stays in src/editor/io.js when IO is peeled). The last lines build window.Gridwalk and call it: they stay at the end of
// the joined IO file while IO is joined, and move into src/editor/main.js with it (R1.5 S3).
const START_FN = "function start() { Editor.init(); IO.init(); }\n";
const BOOTSTRAP_TAIL = "window.Gridwalk = { Editor, IO };\nstart();\n";
const EXPORTS: Record<Role, string[]> = {
  Model: ["CATALOG", "migrate"], Library: ["PREFABS", "prefab"], History: ["History"], Generators: ["makeMap"],
  Editor: ["Editor"], Render2D: ["Render2D", "ICONS"], Raycaster: ["Raycaster"], UI: ["UI"], IO: ["IO", "start"],
};

export const LAYOUTS: Record<string, Role[]> = {
  "joined": [],
  "partly peeled": ["Model", "Library", "History", "Generators", "Render2D", "Raycaster"],
  // The state after R1.5 S3: IO and its bootstrap are modules, and the Editor and the UI are the only sections still joined.
  "IO peeled": ROLES.map((r) => r.role).filter((r) => r !== "Editor" && r !== "UI"),
  // The state after R1.5 S4: the UI is a module too, and the Editor is the only section still joined.
  "UI peeled": ROLES.map((r) => r.role).filter((r) => r !== "Editor"),
  // The state after R1.5 S5 (and the state of the repository): the Editor is a module too, nothing is joined, and legacy/ holds no section.
  "fully modular": ROLES.map((r) => r.role),
};

export interface Options {
  /** Code appended to a section's body (or to the bootstrap), for a planted case. */
  plant?: Partial<Record<Role | "Bootstrap", string>>;
  /** Editor modules reach the core through src/core/gridwalk-core, which re-exports the four core modules. */
  viaCore?: boolean;
}

/** The files of an editor in which the `peeled` roles are modules and the rest are joined in legacy/. */
export function buildLayout(peeled: Role[], opts: Options = {}): Record<string, string> {
  const files: Record<string, string> = {};
  const pathOf = (role: Role): string => (peeled.includes(role) ? ROLES.find((r) => r.role === role)!.module + ".js" : "legacy/" + ROLES.find((r) => r.role === role)!.legacy);
  const ioPeeled = peeled.includes("IO");
  for (const info of ROLES) {
    const role = info.role;
    let body = BODY[role] + (opts.plant?.[role] ?? "");
    if (role === "IO") body += START_FN + (ioPeeled ? "" : BOOTSTRAP_TAIL + (opts.plant?.Bootstrap ?? ""));
    files[pathOf(role)] = assemble(role, body);
  }
  if (ioPeeled) files["src/editor/main.js"] = assemble(null, BOOTSTRAP_TAIL + (opts.plant?.Bootstrap ?? ""));
  if (opts.viaCore) files["src/core/gridwalk-core.js"] = ["model", "library", "history", "generators"].map((m) => `export * from "./${m}";\n`).join("");
  return files;

  // Add the import lines a section needs, and an export line if it is a module.
  function assemble(role: Role | null, body: string): string {
    const here = role ? pathOf(role) : "src/editor/main.js";
    const isModule = role === null || peeled.includes(role);
    const lines: string[] = [];
    for (const other of ROLES) {
      if (other.role === role) continue;
      if (!isModule && !peeled.includes(other.role)) continue; // joined sections share one scope
      const used = EXPORTS[other.role].filter((n) => new RegExp("\\b" + n + "\\b").test(body));
      if (!used.length) continue;
      let target = pathOf(other.role);
      if (opts.viaCore && other.core && here.startsWith("src/editor/")) target = "src/core/gridwalk-core.js";
      let rel = posix.relative(posix.dirname(here), target.replace(/\.js$/, ""));
      if (!rel.startsWith(".")) rel = "./" + rel;
      lines.push(`import { ${used.join(", ")} } from "${rel}";`);
    }
    const exp = role && peeled.includes(role) ? `export { ${EXPORTS[role].join(", ")} };\n` : "";
    return lines.join("\n") + (lines.length ? "\n" : "") + body + exp;
  }
}
