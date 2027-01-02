# Draft sub-issues: Run 2 (accounts on the web)

> **Backend reopened, 2026-12-31.** No backend is chosen. Do not create these issues while they name Supabase.

Not created. Run 2 opens with a re-plan gate, so these drafts are checked again at stage R2.0 (start line) of [the plan](../../2026-12-18-accounts.md). Each is a sub-issue of [the tracking issue](../../2026-12-13-modernization-run/issues/tracking.md).

Labels for all nine: `area: infra` and `run: modernization-2026-12`.

---

## R2.0 (start line)

**Title:** Modernization R2.0: re-plan gate for accounts

- Check sections 2.3 and 3 of the plan against the code Run 1 produced.
- Record the owner's answers to OD-1 (run shape), OD-5 (email provider), OD-6 (free-tier ceiling), OD-13 (second taste stop), OD-15 (custom sign-in domain), OD-16 (the editor's address) and OD-17 (email code or link).
- Confirm the live site redirects `http://` to `https://`.
- Run `supabase start` on Podman. Pin the Supabase CLI version. Measure the largest map.
- Build the prototype round for the account screens.
- **Done when** each item has a recorded result.

## R2.1 (local library)

**Title:** Modernization R2.1: "My maps" and favorites on one device

- Behind the `library` switch. No account and no outside request.
- **Done when** the screenshots and the storage keys are unchanged with the switch off, and the two-tab rule has a test.

## R2.2 (backend)

**Title:** Modernization R2.2: tables, policies and functions on Supabase, with tests

- Four tables, row-level security, the save and share functions, database tests, and `backend.yml`.
- **Done when** every table has a test as the owner, as another user and as an anonymous visitor, and every attack the challenger wrote has a test that fails without its defence.

## R2.3 (sign-in)

**Title:** Modernization R2.3: sign in by email code, Google or Discord

- Behind the `accounts` switch. The cloud code loads only when the switch is on.
- **Done when** an automated test signs in by email code on local Supabase, and tests show the open map survives the sign-in round trip, whether or not it had unsaved edits.
- **Owner's hand check:** Google and Discord on the staging project, from the setup checklist.

## R2.4 (sync)

**Title:** Modernization R2.4: cloud save and sync, keeping both versions on a conflict

- **Done when** a two-device test passes for every case in the plan's section 2.3, and a randomized test holds its three invariants: nothing saved is lost, no conflict copy appears without a second writer, and records grow only for a reason.

## R2.5 (share links)

**Title:** Modernization R2.5: read-only share links for any saved map

- First, the start-up code learns to leave a `#share=` link alone. Then create, open, copy and revoke.
- **Done when** a signed-out visitor can open a shared map and copy it, a revoked link says so, and old generated-map links still open the same maps.
- Closes #81 (share any map as a link).

## R2.6 (favorites sync)

**Title:** Modernization R2.6: favorites merge after sign-in

- **Done when** a two-device test shows the latest change wins for each favorite.

## R2.7 (account and privacy)

**Title:** Modernization R2.7: delete the account, export every map

- **Done when** a database test finds no row for a deleted user, the export re-imports to identical maps, and the owner has the privacy needs list.

## R2.8 (documents and release)

**Title:** Modernization R2.8: ship accounts dark

- **Done when** both switches are off in the release build and a browser test proves no outside request.
- **Then stop.** The tag, the release, the site publish and any database deploy each need the owner's yes.
