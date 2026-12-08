## What changed

## Why

## Checks

- [ ] `npm run check` passes
- [ ] If a file in `legacy/` that feeds the core changed: `npm run sync-core` was run and `src/core/gridwalk-core.js` is committed
- [ ] If something visible changed: I looked at a screenshot (`npm run e2e` writes them to `e2e/out/`)
- [ ] If the save format changed: `SCHEMA_VERSION` bump, a new migration and a migration test
- [ ] `CHANGELOG.md` has an entry under `[Unreleased]` for user-visible changes, in plain words for the DM (developer-only details under `For developers`, see `docs/RELEASING.md`)
