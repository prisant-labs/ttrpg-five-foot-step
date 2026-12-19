# Draft: the tracking issue

> **Amended on 2026-12-18.** Read [the amendments](../workflows/amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

Not created. Stage R1.0 (start line) of [the plan](../../2026-12-13-modernization-run.md) creates it after the owner approves.

---

**Title:** Modernization: one typed codebase for the website and the desktop app

**Labels:** `area: infra`, `run: modernization-2026-12`. Stage R1.0 creates the second label.

**Body:**

This issue tracks the modernization of Five Foot Step. The plan is [docs/plans/2026-12-13-modernization-run.md](https://github.com/prisant-labs/ttrpg-five-foot-step/blob/main/docs/plans/2026-12-13-modernization-run.md).

The goal is one maintainable, typed, modular codebase that serves the website and a desktop app for Mac and Windows. The DM has a working editor at every step.

The work is two runs: Run 1 (web modernization) and Run 3 (the desktop app). Accounts are a separate plan that waits for the owner's decisions. Each run ends with a release that needs the owner's yes. Each stage below is a sub-issue.

### Run 1: web modernization

The DM sees no change in the editor. Bird's-eye works offline and is re-tuned.

- [ ] R1.0 (start line)
- [ ] R1.1 (groundwork): every check becomes independent of how the editor is built
- [ ] R1.2 (spike): a throwaway trial of the Vite build and a desktop shell
- [ ] **The go or no-go stop.** The owner decides whether Run 1 continues, with measured costs in hand. Nothing below starts before the answer.
- [ ] R1.3 (the flip): Vite builds the editor
- [ ] R1.4 (core first): the four core files become real modules
- [ ] R1.5 (peel sections): each application section becomes a module
- [ ] R1.6 (TypeScript): file by file, types only
- [ ] R1.7 (platform layer)
- [ ] R1.8 (Bird's-eye): into Vite, then onto current three.js. **Taste stop.**
- [ ] R1.9 (splits): optional, bounded
- [ ] R1.10 (CI guards)
- [ ] R1.11 (documents and release)

### Run 3: desktop app

- [ ] R3.0 (start line), with the re-plan gate
- [ ] R3.1 (shell)
- [ ] R3.2 (desktop adapter)
- [ ] R3.3 (files and links)
- [ ] R3.4 (Bird's-eye window and Walk)
- [ ] R3.5 (desktop CI)
- [ ] R3.6 (library import and desktop sign-in)
- [ ] R3.7 (documents and release)

### Waiting for the owner

The orchestrator keeps this list current. Each line links the pull request or the decision.

- (none yet)

### What Run 1 will ask of the owner

- OD-19 (go or no-go), after R1.2 (spike).
- At a go: OD-12 (one-file copy), and OD-18 (content pause). Under the pause, no art or content pull request merges from the go until R1.6's conversions are merged.
- A yes on five merges that delete files: F4 (retire the React files), C1 (core first), S6 (legacy gone), T11 (types complete) and BE4 (Bird's-eye references). Only C1 stops a lane while it waits.
- One look at Bird's-eye after the three.js upgrade.
- OD-16 (the editor's address), before the release if possible.
- The release itself: the tag, the GitHub release and the site publish.

### Not part of this work

Pricing, a store listing and payments. Legal text. The three.js visual add-ons. A public gallery. Sharing with named people.
