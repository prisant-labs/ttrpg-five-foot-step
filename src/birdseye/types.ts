// Types only: no runtime code. Shared shapes for the Bird's-eye modules (R1.8 BE3).
// Loose is a named any. It marks every place where a precise type was not written. Reasons: the map JSON (schema v2) is read unchanged and has no
// TypeScript contract yet, the page keeps its state in plain objects built at run time, and a precise type would need code changes that the
// conversion rules forbid. The conversion ledger lives in the pull request description (there is no ledger file); the totals below were counted on 2026-12-20 and are the ledger's categories:
//   Loose parameters and other Loose uses: 790 annotated parameters or variables, 800 uses of the word in all (models.ts holds 397, geometry.ts 89, effects.ts 59).
//   Dict lookup tables: 22 uses.
//   Ctx fields: 17 (every field of the shared context S is Loose).
//   Null-first variables (declared null, assigned later): 16.
//   Non-null assertions: 13 (effects.ts 4, ink.ts 3, materials.ts 2, standees.ts 2, build.ts, page.ts and photo.ts 1 each).
//   Lines with a ts-expect-error directive: 0. There were 6, each for a name that is never read: a parameter of effects.ts's mk, and of the bookshelf,
//   boulder, wardrobe and cannon models (kept so every model has the same signature), and photo.ts's import of renderer. Stage R1.6 T0 turned
//   noUnusedLocals and noUnusedParameters off for the whole repository, which made the six directives unused (TS2578), so T0 removed those comment lines.
//   The parameters and the import stay. The backlog line that turns the two checks back on brings the six back.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Loose = any;
  /** A table whose keys are looked up by a string that comes from map data. */
  type Dict = Record<string, Loose>;
  /** The test hook that e2e scripts and the editor read (interface.ts). */
  interface Window { Spike: Loose; /** The keys and messages from before the 3D code could take them (the inline script of birdseye/index.html). A list is null once it has been taken. */ early: { message: MessageEvent[] | null; keydown: KeyboardEvent[] | null; left: boolean } }
}

/** The shared context S (src/birdseye/context.ts). Every field is Loose: the field holds a world, a state object or a function that a later module assigns. */
export interface Ctx {
  flameSink: Loose;
  world: Loose;
  onDiorama: Loose;
  onLevels: Loose;
  onLevel: Loose;
  onKey: Loose;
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
