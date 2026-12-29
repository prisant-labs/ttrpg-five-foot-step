import type { Setting } from "../../src/core";

/** What each setting's row says about its own picks and rooms: the object picker's first group, in order, and the room themes its generator draws from. */
export function pickerPins(settings: Setting[]) {
  return Object.fromEntries(settings.map((s) => {
    const p = s.generator.params;
    const themes = Object.fromEntries(["themes", "startTheme", "upperStartTheme", "endTheme"].filter((k) => p[k] !== undefined).map((k) => [k, p[k]]));
    return [s.settingId, { objectPalette: s.objectPalette, ...themes }];
  }));
}
