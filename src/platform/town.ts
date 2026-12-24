// The town editor's door to the browser, beside index.ts, which is the battle map editor's. It is a file of its own because the town page is built apart
// (vite.config.ts): nothing here is in the battle map editor's build. Files and links are the ones the battle map editor uses.
import { createWebFiles } from "./web-files";
import { webLinks } from "./web-links";
import { createWebBattleMaps } from "./web-battle-maps";
import { createWebKeptTowns, onLeaving, webLeftovers, webOpenTown, webTownPictures } from "./web-towns";
import type { TownPlatform } from "./types";

const { open, save } = createWebFiles();

export const townPlatform: TownPlatform = {
  towns: createWebKeptTowns(),
  leftovers: webLeftovers,
  openTown: webOpenTown,
  files: { open, save, ...webTownPictures },
  // The town page is at town/index.html, one folder below the battle map editor.
  openBattleMapEditor: () => webLinks.openExternal(new URL("../index.html", window.location.href).href),
  battleMaps: createWebBattleMaps(),
  onLeaving,
};
