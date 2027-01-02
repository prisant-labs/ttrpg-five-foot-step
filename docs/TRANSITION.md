# Moving Gridwalk to Claude Code and GitHub

> **Historical.** Gridwalk was the working name; the product is now Five Foot Step, in the repo `prisant-labs/ttrpg-five-foot-step`. The setup steps below (unzip, `git init`, `gh repo create gridwalk`) are already done. The rest of this file describes the handoff of November 30, 2026.
>
> **Status note, 2026-12-21.** Run 1 of the modernization run ([plan](plans/2026-12-13-modernization-run.md)) changed the repository after that handoff. The nine-section folder and the phase 2 React app are gone, the editor is TypeScript modules in `src/editor/` and `src/core/` built by Vite into `dist/`, and Bird's-eye lives in `src/birdseye/`. The file table, the commands and the decisions below keep their original wording as a record. Where one is out of date, a dated status note under it says so.

Written November 30, 2026. This is the handoff from the Claude chat where Gridwalk was built to a normal repository you work on with Claude Code.

## The short version

1. Unzip. You get one folder, `gridwalk/`, that is ready to be a git repository.
2. `npm install`, then `npm run check`. It should end with every test passing and two builds.
3. `git init`, commit, `gh repo create`.
4. Run `claude` in the folder. It reads `CLAUDE.md` and knows the project.

Everything below is detail for those four steps.

## What is in the folder

| Path | What it is |
|---|---|
| `CLAUDE.md` | What Claude Code reads at the start of every session: the two apps, commands, rules, where things live |
| `README.md` | The same ground for a human reader |
| The nine section files (then in a folder named `legacy/`, emptied by stages R1.4 and R1.5 of the modernization run) | The phase 1 editor. This is the finished tool. Today it is `src/editor/` and `src/core/` |
| `src/`, `tests/`, `public/` | The phase 2 app (Vite, React, TypeScript, PixiJS, React Three Fiber), its tests and the 15 sample maps. Status note, 2026-12-21: the React app was deleted in R1.3 F4, and the 15 sample maps are in `tests/fixtures/maps/` |
| `e2e/` | Browser test scripts for both apps |
| `prototypes/` | The Style Lab and the three.js 3D Spike, kept as reference. Status note, 2026-12-21: the 3D Spike became Bird's-eye (`src/birdseye/`), and `prototypes/spike3d/` keeps only a redirect page and fixture scripts |
| `scripts/` | Build helpers and `create-issues.sh` |
| `docs/SCHEMA.md` | The save format and the full vocabulary |
| `docs/ROADMAP.md` | Status, what is ported, suggested order of work, how to add content |
| `docs/HISTORY.md` | What was decided in the chat and why |
| `docs/BACKLOG.md` | The next pieces of work, sized |
| `.github/` | CI, a browser-test workflow, a GitHub Pages deploy, Dependabot |

## What you need installed

- **Node 22** (the repo was built and tested on 22; `.nvmrc` says so). Node 20.19 or later should also work but was not tested.
- **git** and the **GitHub CLI** (`gh`), signed in with `gh auth login`.
- **Claude Code.** Install steps are in the [Claude Code quickstart](https://code.claude.com/docs/en/quickstart). If you use the Claude desktop app, Claude Code is in its Code tab.

## Step 1: check that it runs

```
cd gridwalk
npm install
npm run check
```

`npm run check` runs the type-check, the unit tests, the build and the size and import-rule checks. Then try both apps:

```
npm run dev              # the editor on Vite's dev server (this was the phase 2 app until R1.3 F4); open the URL it prints
npm run build            # writes the phase 1 editor into dist/ (serve it, for example with npm run preview)
```

Open the page that `npm run preview` prints in a desktop browser. That is the editor you already know.

Optional, for the browser tests:

```
npx playwright install chromium
npm run e2e              # phase 1 editor: regression, styles, prebuilts, first person, contact sheets
```

They write screenshots to `e2e/out/`. If you would rather use the Chrome you already have, set `CHROME_PATH` to its location instead of installing Chromium.

## Step 2: make it a GitHub repo

```
git init -b main
git add .
git commit -m "Gridwalk: phase 1 editor, phase 2 foundation, docs"
gh repo create gridwalk --private --source=. --remote=origin --push
```

That creates a private repo under your own account. To put it under an organization, use `gh repo create YOUR-ORG/gridwalk ...` instead.

Things to decide at this point:

- **License.** None was included in the handoff, on purpose. (Settled on 2026-12-07: the owner chose AGPL-3.0. See `LICENSE` and the README.)
- **Public or private.** Nothing in the repo is secret. There are no keys, tokens or personal data in it.

## Step 3: optional GitHub setup

- **Issues.** Every row of `docs/BACKLOG.md` has a GitHub issue, created on 2026-12-10 with labels for area, size and priority. The backlog file holds the order and the issues hold the detail. `scripts/create-issues.sh` now refuses to run when the repo has issues, so it cannot create duplicates.
- **CI.** `.github/workflows/ci.yml` runs on every push to `main` and every pull request, with no setup: it runs `npm run check`.
- **Browser tests in CI.** `.github/workflows/e2e.yml` runs on every pull request that changes more than docs, and by hand from the Actions tab. It uploads the screenshots as an `e2e-screenshots` artifact. A green run means nothing crashed; a person still has to look at the pictures (see [TESTING.md](TESTING.md)). It first passed on GitHub on 2026-12-08, in about two and a half minutes.
- **A public URL for the editor.** `.github/workflows/pages.yml` publishes the site that `npm run build:site` assembles: the phase 1 editor at the site root, a page at `/next/` that sends visitors to the editor, and the prototypes under `/prototypes/`. (Changed on 2026-12-06 from the handoff layout, which put phase 2 at the root and the editor at `/editor/`. Changed again on 2026-12-18: the phase 2 app, which `/next/` used to serve, is no longer published.) Turn it on in the repo's Settings, Pages, Source: GitHub Actions, then run the workflow by hand. As far as I know, Pages on a private repo needs a paid GitHub plan.
- **Dependabot** is configured to propose updates for npm packages and GitHub Actions weekly. Its npm updates were paused while the modernization run changed the build, and resumed on 2026-12-21. Delete `.github/dependabot.yml` if you do not want the pull requests.

## Step 4: your first Claude Code session

```
cd gridwalk
claude
```

Claude Code loads `CLAUDE.md` on its own. Good first prompts, in order of how much they change:

1. *"Read CLAUDE.md and docs/ROADMAP.md, run npm run check, and tell me the state of the project in ten lines."* This confirms it has the picture before it touches anything.
2. *"Add a new object: a rowboat oar rack, 2x1, blocks movement. Follow the Adding content table, then show me the contact sheets."* A small, complete loop through model, icon, sprite, tests and screenshots.
3. *"Add a prebuilt: a 6x6 apothecary shop. Validate it and show me the prefab sheet."*
4. *"Start backlog item 1."* Once you trust the loop.

Habits that will save you trouble:

- Ask it to run `npm run check` before every commit, and `npm run e2e` when a change is visual.
- Ask to see screenshots. The contact sheets in `e2e/out/` show every prebuilt and the newer icons, sprites and settings at once. [docs/TESTING.md](TESTING.md) lists which screenshots to look at.
- Work on a branch and open a pull request for anything larger than a content tweak, so CI runs before it lands on `main`.

Background on how Claude Code uses the file: [How Claude remembers your project](https://code.claude.com/docs/en/memory).

## What does not come with you

- **The chat itself.** The reasoning behind each decision is summarized in `docs/HISTORY.md`. The conversation is not in the repo.
- **The published artifacts** (Map Editor, Style Lab, and the 3D Spike, now Bird's-eye). They stay where they are as snapshots from November 30, 2026 and will not update when the repo changes. The repo can rebuild the editor and Bird's-eye with `npm run build`, and the Style Lab is plain HTML in `prototypes/`.
- **The "DnD / Map builder" project docs.** They hold a copy of the phase 1 source, the schema reference and the roadmap as of today. From now on the repo is the source of truth. To avoid two copies drifting apart, either delete the source files from the project or treat them as an archive.

## What is and is not verified

Verified by script on November 30, 2026, from a clean copy of this folder:

- `npm ci`, the type-check, 16 unit tests, both builds
- The phase 1 build is byte-identical to the editor published as an artifact
- All browser test scripts pass under headless Chrome with software rendering
- 738 generated maps across all 33 settings, three sizes and every level count: no crashes, repeatable from their seeds, one player start, every object on floor

Not verified:

- **A change an agent makes has not been tried by a person** with a real mouse, keyboard and GPU until the owner tries it. The owner has tried and used the editor quite a bit (2026-12-19), and agents' own runs are scripted, headless and drawn in software. Trying each new change by hand is still the most useful thing you can do next.
- `ci.yml` and `pages.yml` have run on GitHub since 2026-12-07. The browser-test workflow `e2e.yml` first passed on GitHub on 2026-12-08, after the scripts were switched from Playwright's headless shell to full Chromium (see [TESTING.md](TESTING.md)).
- Firefox and Safari.
- Whether the generated maps are fun to play on. They are valid; nobody has judged them.

## Decisions

These came up in the original chat and shape what gets built next. The owner settled four of them on 2026-12-08 and the last two, D4 and D6, on 2026-12-09. None of those is open. A new question, whether object art must stay drawn in code, was raised on 2026-12-10; [the object art research report](research/2026-12-10-object-art-options.md) has the options. The owner settled it on 2026-12-12 as D11, together with five rules for the art and content work, D12 to D16.

### Settled on 2026-12-08

1. **Default look: Tactical.** Tactical is already the default in the code. Painted and Parchment stay available as styles.
2. **Who sees first person: the DM only.** Players do not see the first-person view, so no player version of it is needed.
3. **Scope: a map maker, not a virtual tabletop.** The tool will not grow tokens or turn tracking for players. The owner's group uses no virtual tabletop, so export to one is not a priority.
4. **Ambition: best in class.** The aim is the best tool of its kind, not a quick utility. That favours quality work, such as the test system, over speed.

### Settled on 2026-12-09

5. **Phase 1 first (D4).** New features go into the phase 1 editor, the single file used at the table, before the port to phase 2 continues. The port to phase 2 buys maintainability and real 3D, but it costs weeks in which the table gets nothing new. The owner accepted Claude's recommendation on 2026-12-09. Status note, 2026-12-21: D18 (modernize in place, below) retired the phase 2 app, so the pause and the second rule below no longer apply, and the first rule still does. Two rules came with it:
   - Put a feature's data logic in the shared core modules (`src/core/model.ts`, `library.ts`, `history.ts`, `generators.ts`), which both apps import. Phase 2 then gets that logic for free when the port resumes.
   - Phase 2 is paused, not abandoned. Its build and tests keep running in CI, so it does not rot. The phase 2 rows in [BACKLOG.md](BACKLOG.md) wait until the owner restarts the port.

   Consequence for first person: the graphics-card stage of the quality plan, if it is built, takes route 5a (WebGL2 inside phase 1), not route 5b (the phase 2 3D view). See [research/2026-12-08-first-person-quality-plan.md](research/2026-12-08-first-person-quality-plan.md).

6. **How players see the map (D6): a mix, mostly paper.** Players mainly see a printed map or a wet-erase mat that the DM draws by hand. A TV or monitor on the table should also work, but it comes second. The owner chose this on 2026-12-09. It sets the order of the next features in [BACKLOG.md](BACKLOG.md):
   - First, true-scale printing: one square prints at one inch, tiled across ordinary pages.
   - Next, a mat reference sheet: the level with lettered columns and numbered rows, for copying onto a mat square by square.
   - Then the TV work: a calibrated full-screen TV mode, and later a player window with room-by-room fog reveal.

   Both paper features use the Player copy option, which already hides secrets, traps, notes and markers in the PNG export. The item list behind this is in [research/2026-12-roadmap-research.md](research/2026-12-roadmap-research.md).

### Settled on 2026-12-12

The owner accepted these six together, to let the art and content work (Bird's-eye models, first-person pictures and textures, creatures, more objects) run without stopping for each pull request. "3D" here means both Bird's-eye and the first-person walkthrough.

11. **Object art stays drawn in code for now (D11).** This is option A of the [object art research report](research/2026-12-10-object-art-options.md). Creatures are built from a small kit of body shapes (standing humanoid, four-legged beast, snake, winged flyer, blob and dragon), each varied by size, colour and one feature. Original hand-drawn path data (option B) and bring-your-own images (option D) stay possible later; neither is started.
12. **Art pull requests may change Normal first person (D12).** `npm run fp-ab` exists to prove that renderer changes leave Normal untouched, and a new picture for an object or a texture changes Normal by design. A pull request whose only first-person change is art (sprites, textures, or a new door or window look) may therefore end with some frames different, as long as it lists the objects or textures it redrew and attaches before and after screenshots at Normal and High. Every other first-person change still needs `60 identical, 0 different`.
13. **New content does not change existing maps (D13).** The generators read each setting's `objectPalette` (`src/core/generators.ts`), so adding an object to an existing setting's list would change maps that people already generate. New objects stay out of existing palettes, themes and prebuilt recipes, and `tests/fingerprints/generators.json` must not change in a content pull request. Changing a generated map still needs the owner's yes under AGENTS.md rule 3.
14. **The wait on High textures is lifted (D14).** The [first-person quality plan](research/2026-12-08-first-person-quality-plan.md) held the new High texture art until the owner had seen High at the table. The owner lifted that wait, and the [High-detail textures (#45)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/45) have since shipped.
15. **The size budget is 1,500,000 bytes (D15).** It was 750,000 bytes until 2026-12-12, when the owner raised it. Measured that day, the 700,950-byte editor downloads as about 199 KB compressed, parses and compiles in about 11 ms (88 ms with the CPU slowed four times), and opens in about 289 ms, mostly start-up work and not reading code. The budget stays as a tripwire against accidents such as an embedded picture or a pasted library. Every art and content pull request still reports the editor's size before and after in its description, so the room left is always visible. A pull request that adds more than 25 KB (25,600 bytes) says why in its description.
16. **One early taste check, then no stops (D16).** Before art is redrawn across the library, one prototype round shows the shading approach on about ten objects and one creature, at Normal and High, in Bird's-eye and on the 2D map. The owner looks once. After that the art work runs to the end without stopping for each pull request, and the owner reviews it before the release.

### Settled on 2026-12-13

The owner decided these six while reviewing [the modernization plan](plans/2026-12-13-modernization-run.md). They set the direction of that plan. Status note, 2026-12-21: D17 (the one-file copy is dropped), D18 (modernize in place, no React) and D22 (Bird's-eye moves to Vite and current three.js) are built (Run 1 of the plan). D19 (Supabase backend), D20 (read-only share links and favorites) and D21 (desktop works offline) are not started, because the accounts plan (proposed) and the desktop app are not approved. Status note, 2027-01-02: D19 was reopened on 2026-12-31, and no backend is chosen.

17. **The single-file download is no longer a goal (D17).** This reverses "no build step" in [AGENTS.md](../AGENTS.md) and the "Phase 1 stays one file" reasoning in [HISTORY.md](HISTORY.md). Both documents still say the old thing until the run changes them. The 1,500,000-byte budget of D15 (size budget) becomes a bundle-size budget. Status note, 2026-12-21: done. The owner answered open decision OD-12 (keep or stop the one-file copy) on 2026-12-19, [HISTORY.md](HISTORY.md) records the reversal, `AGENTS.md` and `size-budget.json` now describe the Vite build, and the one-file build was deleted in R1.4 C1 (the cut-over).
18. **Modernize the phase 1 editor in place, with no React (D18).** The phase 2 code is retired, and only what earns its place is kept. This changes the assumption behind D4 (phase 1 first): there is no later port to wait for. The plan proposes closing or reshaping the four phase 2 backlog rows. Those issues stay open until the owner confirms. Status note, 2026-12-21: the phase 2 code was deleted in R1.3 F4.
19. **Reopened on 2026-12-31.** **The backend is Supabase (D19).** Sign-in is by email link, Google or Discord, with no passwords. This is decided but not started. The accounts plan, [docs/plans/2026-12-18-accounts.md](plans/2026-12-18-accounts.md), is not approved, and nothing in it is scheduled. Status note, 2026-12-31: the owner reopened the choice of backend. No backend is chosen. The owner leans towards Cloudflare.
20. **Sharing means a read-only share link to any saved map, plus favorites (D20).** Viewers can copy a shared map. A public gallery and sharing with named people are out of scope. This covers [#81 (share any map as a link)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/81). It is decided but not started, for the same reason as D19, and #81 stays open.
21. **The desktop app works fully offline with no account (D21).** Accounts stay optional everywhere.
22. **Bird's-eye moves into the Vite project and upgrades to the current three.js (D22).** It leaves three.js r128 on a CDN for the npm package. The visual add-ons are follow-on work. This is stage R1.8 (the Bird's-eye move) of the modernization plan. Status note, 2026-12-21: done in R1.8. Bird's-eye runs on three.js 0.187 from npm and makes no request to another origin.

Pricing is undecided. The run builds nothing that depends on it.

### Settled on 2026-12-14

23. **The modernization run stops after the spike, for a go or no-go (D23).** Run 1 stops after stage R1.2 (spike). The owner then chooses to continue, to continue a smaller cut, or to stop, with measured costs in hand. The first slice, stages R1.0 to R1.2, is built to stand on its own. The first-person freeze and the content pause move from R1.1 to the go. On 2026-12-18 the owner approved the first slice, stages R1.0 to R1.2. The run stops after R1.2 for a go or no-go, and nothing past R1.2 starts before the owner's answer.
