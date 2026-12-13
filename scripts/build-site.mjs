// Assembles the GitHub Pages site into _site/ from the two builds and the prototypes.
// Run it through `npm run build:site`, which builds dist/ and dist-legacy/ first.
//
//   /                          phase 1 editor (dist-legacy/gridwalk.html)
//   /next/                     phase 2 app (dist/)
//   /prototypes/style-lab/     the Style Lab
//   /prototypes/spike3d/       the three.js 3D Spike and its sample maps
//
// Every page uses relative paths, so the site works under any subpath,
// such as https://projects.prisantlabs.com/ttrpg-five-foot-step/.
import { cpSync, existsSync, mkdirSync, rmSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const site = join(root, "_site");

function need(path) {
  if (!existsSync(join(root, path))) {
    console.error(`Missing ${path}. Run \`npm run build:site\`, which builds it first.`);
    process.exit(1);
  }
}
need("dist/index.html");
need("dist-legacy/gridwalk.html");

rmSync(site, { recursive: true, force: true });
mkdirSync(site, { recursive: true });

const copy = (from, to) => cpSync(join(root, from), join(site, to), { recursive: true });

copy("dist-legacy/gridwalk.html", "index.html");
copy("dist", "next");
copy("prototypes/style-lab/index.html", "prototypes/style-lab/index.html");
copy("prototypes/spike3d/index.html", "prototypes/spike3d/index.html");
copy("prototypes/spike3d/maps", "prototypes/spike3d/maps");
copy("prototypes/spike3d/vendor", "prototypes/spike3d/vendor");

function list(dir, prefix = "") {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix + entry.name;
    if (entry.isDirectory()) list(join(dir, entry.name), rel + "/");
    else if (!rel.startsWith("next/assets/") && !rel.includes("/maps/")) console.log("  " + rel);
  }
}
console.log("Assembled _site/ (asset and map files not listed):");
list(site);
