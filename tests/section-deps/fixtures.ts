// A small synthetic editor in the repository's layout (every section a module, the bootstrap in src/editor/main.js), built from one set of section bodies.
// Planted cases are added to a body, so a pass and a fail differ by one line. Until stage R1.5 S6 this file also built layouts in which sections were joined in legacy/.
import { posix } from "node:path";
import { ROLES, type Role } from "./audit";

const BODY: Record<Role, string> = {
  Model: "const CATALOG = { rock: 1 };\nfunction migrate(m) { return m; }\n",
  Library: "const PREFABS = { room: 1 };\nfunction prefab(id) { return PREFABS[id] || CATALOG; }\n",
  History: "const History = { hooks: [], onApply(f) { History.hooks.push(f); } };\n",
  Generators: "function makeMap() { return migrate({ n: Object.keys(PREFABS) }); }\n",
  Editor: "const Editor = { state: {}, init() { Render2D.draw(); } };\nHistory.onApply(() => {});\n",
  Ink: "const Ink = {};\n",
  Render2D: "const ICONS = {};\nconst Render2D = { kit: {}, draw() { return Raycaster.go; } };\n",
  Raycaster: "const Raycaster = { kit: Render2D.kit, go: 1 };\n",
  UI: "const UI = { init() { Editor.init(); } };\n",
  IO: "const IO = { init() { UI.init(); } };\n",
  // The later modules name nothing of each other, so they add no line to the clean gate. A planted case adds one.
  CoreIndex: "const coreIndex = 1;\n",
  CoreTypes: "const coreTypes = 1;\n",
  Nav: "const buildNav = () => 1;\n",
  Catalog: "const catalogRows = [1];\n",
  Settings: "const settingRows = [1];\n",
  Terrains: "const terrainRows = [1];\n",
  FpRender: "const drawFrame = () => 1;\n",
  FpShared: "const TILE = 64;\n",
  Sprites: "const SPRITES = {};\n",
  PrintMap: "const planPages = () => 1;\n",
  PrintDialog: "const openPrintDialog = () => 1;\n",
  TvMode: "const openTvMode = () => 1;\n",
  EarlierMaps: "const Keeper = {};\n",
  HomeDialog: "const openHome = () => 1;\n",
  AreaCore: "const areaOf = () => 1;\n",
  PersonalCore: "const personal = () => 1;\n",
  AreaTool: "const createAreaTool = () => 1;\n",
  MyPrebuilts: "const MyPrebuilts = {};\n",
  PrebuiltsDialog: "const openPrebuilts = () => 1;\n",
  FencesCore: "const isFence = () => false;\n",
  VariantsCore: "const variantOf = () => null;\n",
  DressCore: "const dressRoom = () => 1;\n",
  DressTool: "const createDressTool = () => 1;\n",
  DressPanel: "const dressPanel = () => 1;\n",
  EditorTypes: "const editorTypes = 1;\n",
  MapLinkCore: "const mapLink = () => 1;\n",
  SearchWordsCore: "const searchWords = () => 1;\n",
  ShapesCore: "const measureShape = () => 1;\n",
  ShapeFinder: "const shapeFinder = () => 1;\n",
  OpenRoomsCore: "const openShutRooms = () => 1;\n",
  Seeds: "const randomSeed = () => 1;\n",
};
// The bootstrap has two halves. start() lives with IO, in src/editor/io.js. The last lines build window.Gridwalk and call it, and live in src/editor/main.js.
const START_FN = "function start() { Editor.init(); IO.init(); }\n";
const BOOTSTRAP_TAIL = "window.Gridwalk = { Editor, IO };\nstart();\n";
const EXPORTS: Record<Role, string[]> = {
  Model: ["CATALOG", "migrate"], Library: ["PREFABS", "prefab"], History: ["History"], Generators: ["makeMap"],
  Editor: ["Editor"], Ink: ["Ink"], Render2D: ["Render2D", "ICONS"], Raycaster: ["Raycaster"], UI: ["UI"], IO: ["IO", "start"],
  CoreIndex: ["coreIndex"], CoreTypes: ["coreTypes"], Nav: ["buildNav"], Catalog: ["catalogRows"], Settings: ["settingRows"], Terrains: ["terrainRows"],
  FpRender: ["drawFrame"], FpShared: ["TILE"], Sprites: ["SPRITES"], PrintMap: ["planPages"], PrintDialog: ["openPrintDialog"], TvMode: ["openTvMode"],
  EarlierMaps: ["Keeper"], HomeDialog: ["openHome"], 
  AreaCore: ["areaOf"], PersonalCore: ["personal"], AreaTool: ["createAreaTool"], MyPrebuilts: ["MyPrebuilts"], PrebuiltsDialog: ["openPrebuilts"],
  FencesCore: ["isFence"], VariantsCore: ["variantOf"], DressCore: ["dressRoom"], DressTool: ["createDressTool"], DressPanel: ["dressPanel"], EditorTypes: ["editorTypes"],
  MapLinkCore: ["mapLink"],
  SearchWordsCore: ["searchWords"], ShapesCore: ["measureShape"], ShapeFinder: ["shapeFinder"], OpenRoomsCore: ["openShutRooms"], Seeds: ["randomSeed"],
};
/** The four core modules that the stand-in re-export file of viaCore covers. */
const VIA_CORE: Role[] = ["Model", "Library", "History", "Generators"];

export interface Options {
  /** Code appended to a section's body (or to the bootstrap), for a planted case. */
  plant?: Partial<Record<Role | "Bootstrap", string>>;
  /** Editor modules reach the core through src/core/gridwalk-core, which re-exports the four core modules. */
  viaCore?: boolean;
}

/** The files of an editor in which every section is a module, with the bootstrap in src/editor/main.js. */
export function buildLayout(opts: Options = {}): Record<string, string> {
  const files: Record<string, string> = {};
  const pathOf = (role: Role): string => ROLES.find((r) => r.role === role)!.module + ".js";
  for (const info of ROLES) {
    const role = info.role;
    let body = BODY[role] + (opts.plant?.[role] ?? "");
    if (role === "IO") body += START_FN;
    files[pathOf(role)] = assemble(role, body);
  }
  files["src/editor/main.js"] = assemble(null, BOOTSTRAP_TAIL + (opts.plant?.Bootstrap ?? ""));
  if (opts.viaCore) files["src/core/gridwalk-core.js"] = ["model", "library", "history", "generators"].map((m) => `export * from "./${m}";\n`).join("");
  return files;

  // Add the import lines a section needs, each from the module that defines the name, and an export line (main.js has none).
  function assemble(role: Role | null, body: string): string {
    const here = role ? pathOf(role) : "src/editor/main.js";
    const lines: string[] = [];
    for (const other of ROLES) {
      if (other.role === role) continue;
      const used = EXPORTS[other.role].filter((n) => new RegExp("\\b" + n + "\\b").test(body));
      if (!used.length) continue;
      let target = pathOf(other.role);
      if (opts.viaCore && VIA_CORE.includes(other.role) && here.startsWith("src/editor/")) target = "src/core/gridwalk-core.js";
      let rel = posix.relative(posix.dirname(here), target.replace(/\.js$/, ""));
      if (!rel.startsWith(".")) rel = "./" + rel;
      lines.push(`import { ${used.join(", ")} } from "${rel}";`);
    }
    const exp = role ? `export { ${EXPORTS[role].join(", ")} };\n` : "";
    return lines.join("\n") + (lines.length ? "\n" : "") + body + exp;
  }
}
