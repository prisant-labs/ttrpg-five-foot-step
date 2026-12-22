// The shared context of the Bird's-eye page. S holds the few variables that more than one module assigns, and the functions that an earlier module
// calls from a later one (each is put here by the module that defines it, so no two modules import each other).
import type { Ctx } from "./types.js";
export const S: Ctx = {
  flameSink: undefined,
  world: undefined,
  onDiorama: undefined,
  onLevels: undefined,
  onLevel: undefined,
  onLightKey: undefined,
  onLeave: undefined,
  sideBySide: undefined,
  observeRaw: undefined,
  rawCapture: undefined,
  failCapture: undefined,
  liftView: undefined,
  state: undefined,
  lifting: undefined,
  resetDiorama: undefined,
  endLift: undefined,
  setMode: undefined,
};
