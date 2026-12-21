// The one door to the platform layer (stage R1.7). Callers import from here, never from an adapter (rule platform-adapters-private).
// L1 exported the web adapter's storage part, L2 its files part, and L3 completes it: this object implements the whole Platform interface
// (src/platform/types.ts) except the optional library and signIn of the accounts plan (proposed). L4 turns this file into the build-time
// choice between the web adapter and the desktop adapter.
import type { Platform } from "./types";
import { webStorage } from "./web-storage";
import { webFiles } from "./web-files";
import { webApp, webBirdseyeWindow, webClipboard, webPointerLock } from "./web-misc";
import { webLinks, webShare, webStartupLink } from "./web-links";

export const platform: Platform = {
  app: webApp,
  prefs: webStorage.prefs,
  autosave: webStorage.autosave,
  files: webFiles,
  birdseye: { ...webStorage.birdseye, ...webBirdseyeWindow },
  clipboard: webClipboard,
  share: webShare,
  startupLink: webStartupLink,
  links: webLinks,
  pointerLock: webPointerLock, // not spread: its flag is read when Walk asks, not at import
};
