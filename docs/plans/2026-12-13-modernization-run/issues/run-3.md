# Draft sub-issues: Run 3 (desktop app)

> **Amended on 2026-12-18.** Read [the amendments](../workflows/amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

Not created. Run 3 opens with a re-plan gate, so these drafts are checked again at stage R3.0 (start line) of [the plan](../../2026-12-13-modernization-run.md). Each is a sub-issue of [the tracking issue](tracking.md).

Labels for all eight: `area: infra` and `run: modernization-2026-12`.

---

## R3.0 (start line)

**Title:** Modernization R3.0: re-plan gate for the desktop app

- Record the owner's answers to OD-2 (shell choice), OD-3 (auto-update), OD-4 (signing budget), OD-10 (map file extension) and OD-11 (identifier and scheme).
- Check section 2.4 of the plan against the trial's report from stage R1.2.
- **Done when** OD-2 and OD-11 have answers. The run does not start without them.

## R3.1 (shell)

**Title:** Modernization R3.1: a desktop window that loads the editor

- **Done when** the app starts on Windows with no console error and the self-check passes with the recorded count.

## R3.2 (desktop adapter)

**Title:** Modernization R3.2: the desktop adapter passes the contract tests

- Storage, native file windows, PNG export, the clipboard and outside links.
- **Done when** the same contract tests the web adapter passes also pass inside the shell.

## R3.3 (files and links)

**Title:** Modernization R3.3: "Open with", one running copy, deep links

- **Done when** opening a map file from the system starts the app with that map, and a second start hands its file to the first copy.

## R3.4 (Bird's-eye window and Walk)

**Title:** Modernization R3.4: Bird's-eye in a second window, and Walk

- **Done when** Bird's-eye opens with the network off, and Walk works on Windows by test.
- **Owner's hand check:** Walk on the Mac.

## R3.5 (desktop CI)

**Title:** Modernization R3.5: CI builds the Windows and Mac apps

- Unsigned first. The signing steps are skipped while the secrets are missing.
- **Done when** `desktop.yml` uploads both apps as artifacts and a smoke test starts each one.

## R3.6 (library import and desktop sign-in)

**Title:** Modernization R3.6: import browser maps; sign in on the desktop

- **Done when** the export bundle from Run 2 imports to identical maps. If Run 2 has shipped, sign-in works by email code and through the system browser.

## R3.7 (documents and release)

**Title:** Modernization R3.7: preview builds with honest install notes

- **Done when** the install notes explain the unsigned-app warnings on both systems.
- **Then stop.** A release needs the owner's yes.
