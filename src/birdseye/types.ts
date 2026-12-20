// Types only: no runtime code. Shared shapes for the Bird's-eye modules (R1.8 BE3).
// Loose is a named any. It marks every place where a precise type was not written. Reasons: the map JSON (schema v2) is read unchanged and has no
// TypeScript contract yet, the page keeps its state in plain objects built at run time, and a precise type would need code changes that the
// conversion rules forbid. Each use is one entry in the conversion ledger.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Loose = any;
  /** A table whose keys are looked up by a string that comes from map data. */
  type Dict = Record<string, Loose>;
  /** The test hook that e2e scripts and the editor read (interface.ts). */
  interface Window { Spike: Loose }
}

/** The shared context S (src/birdseye/context.ts). Every field is Loose: the field holds a world, a state object or a function that a later module assigns. */
export interface Ctx {
  flameSink: Loose;
  world: Loose;
  onDiorama: Loose;
  onLevels: Loose;
  onLevel: Loose;
  onLightKey: Loose;
  onLeave: Loose;
  sideBySide: Loose;
  observeRaw: Loose;
  rawCapture: Loose;
  failCapture: Loose;
  liftView: Loose;
  state: Loose;
  lifting: Loose;
  resetDiorama: Loose;
  endLift: Loose;
  setMode: Loose;
}
