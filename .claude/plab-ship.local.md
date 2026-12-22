---
human: README.md, CHANGELOG.md, docs/FEATURES.md, docs/releases/*, docs/learn/*
technical: docs/ARCHITECTURE.md, docs/ROADMAP.md, docs/SCHEMA.md, docs/TESTING.md, docs/FIRST-PERSON.md, docs/RELEASING.md, docs/HISTORY.md, docs/BACKLOG.md, docs/TRANSITION.md, docs/types-findings.md, docs/types-ledger.json, docs/plans/*, docs/research/*, docs/backlog/*, docs/ideas/*
agentic: AGENTS.md, CLAUDE.md, .claude/skills/*, .claude/plab-ship.local.md
not-docs: tests/*, e2e/*, src/*, scripts/*, config/*, prototypes/*, public/*, birdseye/*, index.html, .github/*
---

# Documentation map for /plab-ship

This file tells the /plab-ship skill which tracked files belong to which documentation layer in Five Foot Step. The skill reads the four lists above. It tries the technical list first, then the agentic list, then the human list, so a file counts once. Files in the not-docs list are never treated as documentation.

- **Human** is for the people who use the editor: the DM. `README.md` explains the product, `CHANGELOG.md` lists what changed in plain words, `docs/FEATURES.md` describes what the editor does today, and `docs/releases/` holds the release notes for each version, and `docs/learn/` holds the living learning guides.
- **Technical** is for maintainers. Everything else under `docs/` lives here: the architecture guide in `ARCHITECTURE.md`, the schema, the testing guide, the roadmap, the release procedure, the decision log in `TRANSITION.md`, the approved build plans, the dated research reports, the backlog with its images, and the unranked idea bank in `docs/ideas/`. The human list names `docs/FEATURES.md`, `docs/releases/*` and `docs/learn/*` on their own so that those notes are not swallowed by the technical list.
- **Agentic** is for coding agents. `AGENTS.md` is the canonical instruction file, `CLAUDE.md` imports it, and `.claude/skills/` holds the project skills, and this map is agent configuration too.
- **Not-docs** covers code, tests, scripts, prototypes, public assets and CI configuration, so that changes to them do not count as documentation changes.
