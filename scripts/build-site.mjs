// Assembles the GitHub Pages site into _site/ from the Vite build and the prototypes.
// Run it through `npm run build:site`, which builds dist/ first.
//
//   /                          phase 1 editor (the Vite build: dist/index.html and dist/assets/)
//   /next/                     a small redirect page to the editor (the phase 2 app is no longer published)
//   /prototypes/style-lab/     the Style Lab
//   /birdseye/                 the Bird's-eye view (the Vite build: dist/birdseye/, with its sample maps; its script is in assets/)
//   /prototypes/spike3d/       a redirect to /birdseye/ that keeps the query string (for old links; the editor opens /birdseye/ itself)
//
// Every page uses relative paths, so the site works under any subpath,
// such as https://projects.prisantlabs.com/ttrpg-five-foot-step/.
import { cpSync, existsSync, mkdirSync, rmSync, readdirSync, writeFileSync } from "node:fs";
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
need("dist/assets");
need("dist/birdseye/index.html");

rmSync(site, { recursive: true, force: true });
mkdirSync(site, { recursive: true });

const copy = (from, to) => cpSync(join(root, from), join(site, to), { recursive: true });

copy("dist/index.html", "index.html");
// The town editor (dist/town/) is not published, so its script, the worker that makes towns (town-maker) and the maker of battle maps (town-interiors) stay out as well. When it is to be published, copy dist/town and drop this filter.
cpSync(join(root, "dist/assets"), join(site, "assets"), { recursive: true, filter: (from) => !/[\\/]town-[^\\/]*\.js$/.test(from) });
mkdirSync(join(site, "next"), { recursive: true });
writeFileSync(join(site, "next", "index.html"), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Five Foot Step</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="0; url=../">
<link rel="canonical" href="../">
</head>
<body>
<p>The Five Foot Step editor lives on the main page. <a href="../">Open the editor</a>.</p>
</body>
</html>
`);
copy("prototypes/style-lab/index.html", "prototypes/style-lab/index.html");
copy("dist/birdseye", "birdseye");
copy("prototypes/spike3d/index.html", "prototypes/spike3d/index.html");

function list(dir, prefix = "") {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix + entry.name;
    if (entry.isDirectory()) list(join(dir, entry.name), rel + "/");
    else if (!rel.startsWith("assets/") && !rel.startsWith("next/assets/") && !rel.includes("/maps/")) console.log("  " + rel);
  }
}
console.log("Assembled _site/ (asset and map files not listed):");
list(site);
