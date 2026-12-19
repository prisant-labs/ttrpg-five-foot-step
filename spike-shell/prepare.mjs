// Spike only: assemble the files the shell serves from its own resources.
// www/index.html is the one-file editor (npm run build-legacy); www/prototypes/spike3d/ is Bird's-eye with its vendor files.
import { cpSync, mkdirSync, rmSync, copyFileSync, existsSync } from "node:fs";
const out = "spike-shell/www";
if (!existsSync("dist-legacy/gridwalk.html")) { console.error("run npm run build-legacy first"); process.exit(1); }
rmSync(out, { recursive: true, force: true });
mkdirSync(out + "/prototypes/spike3d", { recursive: true });
copyFileSync("dist-legacy/gridwalk.html", out + "/index.html");
for (const f of ["index.html", "vendor", "maps"]) if (existsSync("prototypes/spike3d/" + f)) cpSync("prototypes/spike3d/" + f, out + "/prototypes/spike3d/" + f, { recursive: true });
console.log("prepared", out);
