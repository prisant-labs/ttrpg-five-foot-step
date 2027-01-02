// Writes the pages of site/campaigns/ from campaigns.mjs and the map files beside them.
// Usage: node tools/campaigns/build.mjs <folder of the latest release, with node_modules>
// A battle map opens in the current editor through a map link, so the links are made by that release's own code.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { campaigns } from "./campaigns.mjs";

const release = resolve(process.argv[2] ?? "."), site = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "site"), root = join(site, "campaigns");
const { createServer } = await import(pathToFileURL(join(release, "node_modules/vite/dist/node/index.js")).href);
const vite = await createServer({ root: release, configFile: false, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } });
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const style = readFileSync(join(site, "index.html"), "utf8").match(/<style>[\s\S]*?<\/style>/)[0];   // the look of the Labs page
const page = (title, text, body) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)}</title>
<meta name="description" content="${esc(text)}">
${style}
</head>
<body>
<main>
${body}
</main>
</body>
</html>
`;
try {
  const { migrate } = await vite.ssrLoadModule("/src/core/model.ts"), { encodeMapLink } = await vite.ssrLoadModule("/src/core/map-link.ts");
  for (const c of campaigns) {
    const card = async ([id, name, text, size]) => {
      const town = existsSync(join(root, c.id, "maps", id + ".town.json")), file = `maps/${id}${town ? ".town" : ".battlemap"}.json`;
      if (!existsSync(join(root, c.id, "pictures", id + ".jpg"))) throw new Error("no picture of " + id);
      let href = "../../town-builder/town/";
      if (!town) { const made = await encodeMapLink(migrate(JSON.parse(readFileSync(join(root, c.id, file), "utf8")), [])); if (!made.ok || made.text.length > 32000) throw new Error(`${id}: ${made.reason ?? "the link is too long"}`); href = "../../../#" + made.text; }
      const picture = `<img src="pictures/${id}.jpg" alt="" width="960" height="600" loading="lazy"><h3>${esc(name)}</h3>`;
      return `<li class="card" id="${id}">
<a class="main" href="${town ? file : href}"${town ? " download" : ""}>${picture}</a>
<p class="note">${esc(size)}</p>
<p>${esc(text)}</p>
<div class="links">${town ? `<a href="${file}" download>1. Save the town file</a><a href="${href}">2. Open the town builder</a>` : `<a href="${href}">Open in the editor</a><a href="${file}" download>Save the map file</a>`}</div>
</li>`;
    };
    const parts = []; for (const [title, maps] of c.parts) parts.push(`<section><h2>${esc(title)}</h2><ul>${(await Promise.all(maps.map(card))).join("\n")}</ul></section>`);
    writeFileSync(join(root, c.id, "index.html"), page(`${c.name} - Five Foot Step campaigns`, c.text, `<header>
<p><a href="../">All campaigns</a></p>
<h1>${esc(c.name)}</h1>
<p>${esc(c.text)}</p>
<p>${esc(c.intro)}</p>
<p class="keep">These are the game master’s copies, with every trap, note and secret door. To show a map to your players, open it, choose Share, and use the link for players. For a town, save its file first. Then open the town builder, and open that file there from its File menu.</p>
</header>
${parts.join("\n")}`));
  }
  writeFileSync(join(root, "index.html"), page("Five Foot Step campaigns", "Sets of original maps, ready to open in the Five Foot Step editor.", `<header>
<p><a href="../">Labs</a></p>
<h1>Campaigns</h1>
<p>Sets of original maps that belong together. Each battle map opens in <a href="../../">the current editor</a> with one tap, and you can change it there.</p>
</header>
<section><ul>${campaigns.map((c) => `<li class="card"><a class="main" href="${c.id}/"><img src="${c.id}/pictures/${c.parts.at(-2)[1].at(-1)[0]}.jpg" alt="" width="960" height="600"><h3>${esc(c.name)}</h3></a>
<p>${esc(c.text)}</p>
<div class="links"><a href="${c.id}/">See the maps</a></div></li>`).join("\n")}</ul></section>`));
  console.log(campaigns.map((c) => `${c.id}: ${c.parts.flatMap((p) => p[1]).length} maps`).join("\n"));
} finally { await vite.close(); }
