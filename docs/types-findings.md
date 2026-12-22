# Bugs found by the TypeScript conversion

Stage R1.6 (TypeScript) adds types and changes no behaviour, so a real bug that a conversion finds is recorded here and is not fixed in that pull request. Each bug gets its own GitHub issue, and later its own pull request with its own test. The orchestrator writes the rows from each conversion's return. The format is in [TESTING.md](TESTING.md#the-ledger-and-the-findings).

| File | Line | What | Filed as |
|---|---|---|---|
| `src/core/generators.ts` | 1462 | `newMap` crashes with a TypeError (`made.g` of null) for a setting whose generator names no algorithm, because `build()` returns `null` for it and `newMap` does not check. Latent: every setting in `SETTINGS` names an algorithm today, so only a new setting without one would hit it. Found by T4. | [#253](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/253). **Fixed** 2026-12-21 |
| `src/editor/render2d.ts` | 323 | The coral and giant clam icons pass the material `[0, colour]` to `kBar`, whose highlight stroke then sets `strokeStyle` to the number 0. The canvas ignores it, so the highlight is drawn in the base colour instead of a lighter tone. The fix changes pixels, so it needs its own pull request with before and after screenshots (pass `[ramp(colour)[0], colour]`, as `mapPainter.bar` does). Found by T6 and its reviewer. | [#254](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/254). **Fixed** 2026-12-21, see the [before and after picture](backlog/img/coral-clam-highlight.png) |
