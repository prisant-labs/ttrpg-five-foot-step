# Learning guides

This folder holds learning material: pages that explain how the techniques behind Five Foot Step work, so the owner and future contributors can make informed decisions. Unlike the dated reports in [`docs/research/`](../research/), these guides are living documents. They are expected to be polished and expanded over time.

Each topic gets its own folder. A topic can mix an interactive HTML page with Markdown reference notes.

| Topic | What it covers |
|---|---|
| [3D objects](3d-objects/) | How objects could look more solid and realistic in the bird's-eye 3D view and the first-person walkthrough. It compares code-built models with model files, shows the four walkthrough approaches, and explains the packages and tools that would help. |

## How to open the pages

Open an HTML page straight from a clone of the repository, for example `docs/learn/3d-objects/index.html`, in a desktop browser. GitHub shows HTML files as source code, not as pages.

The 3D pages load three.js from a public CDN (cdnjs and jsDelivr), the same way the 3D Spike does, so they need an internet connection. They also show some of the project's reference screenshots from `e2e/reference/`, which appear only when the page is opened from a clone.

These pages are not part of the published website. Adding them would make them public, so it needs the owner's yes.

## Where related material lives

- **[3D objects](3d-objects/)** has a research report, [docs/research/2026-12-10-3d-objects.md](../research/2026-12-10-3d-objects.md). The report records what was measured and recommended on 2026-12-10, and its evidence files sit in the folder of the same name.
- **Build plans** move to [`docs/plans/`](../plans/) only once the owner approves them.
