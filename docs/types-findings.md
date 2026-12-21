# Bugs found by the TypeScript conversion

Stage R1.6 (TypeScript) adds types and changes no behaviour, so a real bug that a conversion finds is recorded here and is not fixed in that pull request. Each bug gets its own GitHub issue, and later its own pull request with its own test. The orchestrator writes the rows from each conversion's return. The format is in [TESTING.md](TESTING.md#the-ledger-and-the-findings).

| File | Line | What | Filed as |
|---|---|---|---|
| `src/core/generators.ts` | 1462 | `newMap` crashes with a TypeError (`made.g` of null) for a setting whose generator names no algorithm, because `build()` returns `null` for it and `newMap` does not check. Latent: every setting in `SETTINGS` names an algorithm today, so only a new setting without one would hit it. Found by T4. | not yet filed |
