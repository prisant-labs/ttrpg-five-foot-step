// The one door to the platform layer (stage R1.7). Callers import from here, never from an adapter (rule platform-adapters-private).
// This object implements the whole Platform interface (src/platform/types.ts) except the optional library and signIn of the accounts plan
// (proposed). L4 made it the build-time choice between the web adapter and the desktop stub (src/platform/desktop.ts): __FFS_TARGET__ is a
// value Vite replaces while it builds (vite.config.ts, from the environment variable FFS_TARGET, "web" when unset). The test on a constant lets
// the bundler drop the other branch and the file only that branch imports, so the web bundle carries no desktop code (criterion 5 of the stage).
import type { Platform } from "./types";
import { webStorage } from "./web-storage";
import { webKeptMaps } from "./web-kept-maps";
import { webFiles } from "./web-files";
import { webApp, webBirdseyeWindow, webClipboard, webFullScreen, webPointerLock } from "./web-misc";
import { webLinks, webShare, webStartupLink } from "./web-links";
import { createDesktopStub } from "./desktop";

/** The adapter this build carries: "web" or "desktop". A bundle made without the define (a test run outside Vite) is "web". */
declare const __FFS_TARGET__: "web" | "desktop";

export const platform: Platform = typeof __FFS_TARGET__ !== "undefined" && __FFS_TARGET__ === "desktop"
  ? createDesktopStub()
  : {
    app: webApp,
    prefs: webStorage.prefs,
    autosave: webStorage.autosave,
    autosaveMark: webStorage.autosaveMark,
    keptMaps: webKeptMaps,
    files: webFiles,
    birdseye: { ...webStorage.birdseye, ...webBirdseyeWindow },
    clipboard: webClipboard,
    share: webShare,
    startupLink: webStartupLink,
    links: webLinks,
    pointerLock: webPointerLock, // not spread: its flag is read when Walk asks, not at import
    fullScreen: webFullScreen,
  };
