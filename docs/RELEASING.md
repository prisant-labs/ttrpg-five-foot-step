# Releasing Five Foot Step

Five Foot Step is a battle map editor with a first-person walkthrough, for a tabletop game master. This document says how it gets a version number, how the changelog is written, and how a release is cut and published. It is for the owner and for agents working in this repository. It applies to the whole repository. The release notes are written mainly for the editor, because that is the tool used at the table.

A release creates a git tag and a GitHub release and republishes the public site. Each of those steps needs the owner's yes. Running `/plab-ship --release` counts as that yes for one run. Preparing a release (steps 1 to 3 below) needs no yes, so agents may prepare one and then stop.

## When not to cut a release

- **`[Unreleased]` is empty.** There is nothing to release.
- **`npm run check` or CI fails on `main`.** Fix that first, in its own pull request.
- **Another pull request is about to merge.** Merge it first, or wait. Steps 4 to 7 must run in one sitting with no other merge in between, so that the tag, the GitHub release and the live site all show the same commit.
- **You only want the site to pick up a documentation change.** Wait for the next release, because the site shows released versions only.

## What you need

- `git`, Node and npm (the version in `.nvmrc`), and `awk`. Git Bash on Windows has `awk`.
- The GitHub CLI, `gh`, signed in with write access to the repository.
- The installed packages. Run `npm ci` once in a fresh clone, and again whenever `package-lock.json` changes, so that `npm run check` in step 3 can run.

## Three version numbers, three jobs

The repository has three version numbers. Each one answers a different question.

| Number | Where it lives | What it answers | When it changes |
|---|---|---|---|
| App version | `package.json` `version`, git tags `vX.Y.Z` | Which release of Five Foot Step is this? | Every release, by the rules below |
| `SCHEMA_VERSION` | `src/core/model.ts` | Which shape of saved map is this? | Only when the shape of saved data changes. [SCHEMA.md](SCHEMA.md) and rule 2 in [AGENTS.md](../AGENTS.md) say how |
| `GENERATOR_VERSION` | `src/core/generators.ts` | Will a share link still give the same map? | When an intended change alters what an existing seed generates. [TESTING.md](TESTING.md) says how |

A change to `SCHEMA_VERSION` or `GENERATOR_VERSION` never bumps the app version by itself. It does decide how far the app version rises at the next release, as the next section describes.

## Choosing the version number

Versions follow [Semantic Versioning](https://semver.org/). The question to ask is what a release does to a DM who already uses Five Foot Step. That DM has saved map files, maps in the browser's autosave, and maybe share links they sent to players.

| What the release does to that DM | Number that rises | From 0.4.2 | From 1.4.2 |
|---|---|---|---|
| Fixes something, changes how something looks, or changes documents only. No seed gives a different map. | Patch | 0.4.3 | 1.4.3 |
| Adds a feature or content: a floor, object, prebuilt, setting or tool. | Minor | 0.5.0 | 1.5.0 |
| Changes what an existing seed generates (a `GENERATOR_VERSION` bump). | Minor, with a "Seeds changed" note | 0.5.0 | 1.5.0 |
| Removes a feature, or a saved map from an earlier version no longer opens, or opens looking different. | Major (minor below 1.0) | 0.5.0 | 2.0.0 |

A change to seeds is a minor change, not a major one, because a saved map stores every cell, so no saved map changes. Only a share link or a regenerated map changes, and the editor warns when a link was made with an older generator. The release notes must still say which settings changed, so that a DM who shared links knows.

A save that no longer opens should never happen. Rule 2 in AGENTS.md requires a migration for every change to saved data. The major row exists so that an accidental break is named rather than hidden in a minor release.

Below 1.0.0, a breaking change raises the minor number, which is the Semantic Versioning convention. The move to 1.0.0 is the owner's decision. The suggested bar is that the editor has been used for a real session at a real table.

## Writing the changelog

[CHANGELOG.md](../CHANGELOG.md) follows [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/). Every pull request with a user-visible change adds a line under `## [Unreleased]`. The pull request template has a checkbox for it.

Write each entry for the DM first. Say what they can now do, or what looks or behaves differently, in plain words. Name the button or panel they will see. Leave function names, file paths, test hooks and CI details out of these entries.

Developer-only changes go under a `### For developers` heading at the end of the section. That covers new core functions, test hooks, scripts, CI, repository files and documentation for maintainers. A change with both kinds of detail gets one plain entry above and one line under For developers.

Use these headings, in this order, and leave out any that would be empty:

1. `### Added` for new features and content.
2. `### Changed` for changes to existing behaviour or looks.
3. `### Seeds changed` for settings whose seeds now give different maps. Name each setting.
4. `### Fixed` for bug fixes.
5. `### Removed` for removed features.
6. `### For developers` for everything that only a maintainer would notice.

## The shape of a release section

At release time the `[Unreleased]` entries move into a numbered section. That section starts with a short summary for the DM:

```markdown
## [0.2.0] - 2026-12-20

One or two sentences on what this release is about.

**Highlights**

- Three to eight bullets, in plain words, on the changes a DM will notice most.

### Added
...
### For developers
...
```

The date is the day the release pull request merges. The section text, from the summary down to the end of For developers, is also the body of the GitHub release. The release notes therefore never drift from the changelog.

The bottom of CHANGELOG.md keeps one comparison link for each version, in the Keep a Changelog style. A new release adds its own link and moves the `[Unreleased]` link to start from the new tag.

## Cutting a release

Steps 1 to 3 prepare the release, and anyone may do them. Steps 4 to 7 need the owner's yes, which `/plab-ship --release` gives for one run. Run steps 4 to 7 in one sitting, with no other merge in between.

```mermaid
flowchart TB
    subgraph prepare ["Anyone may do these"]
        s1["1. Branch"] --> s2["2. Prepare the files"] --> s3["3. Check and open<br/>the pull request"]
    end
    gate{"Does the owner<br/>say yes?"}
    wait["Stop here.<br/>Nothing is published."]
    subgraph publish ["One sitting, with no other merge in between"]
        s4["4. Merge"] --> s5["5. Tag the merge commit"] --> s6["6. Create the<br/>GitHub release"] --> s7["7. Publish the site"]
    end

    s3 --> gate
    gate -- "Yes, or /plab-ship --release" --> s4
    gate -- "Not yet" --> wait
```

1. **Branch.** Start from an up-to-date `main`:

   ```
   git switch main
   git pull --ff-only
   git switch -c release/vX.Y.Z
   ```

2. **Prepare the files.**
   - Move the `[Unreleased]` entries into `## [X.Y.Z] - <date>`, and leave an empty `## [Unreleased]` above it.
   - Write the summary and the highlights.
   - Update the comparison links at the bottom.
   - Bump the version with `npm version X.Y.Z --no-git-tag-version`. This updates `package.json` and `package-lock.json` together and creates no tag. Skip it when `package.json` already holds the new version, as it did for 0.1.0.
3. **Check and open the pull request.**
   - Run `npm run check`. It should end with every test passing, the build written, the size and dependency checks passing and knip finding nothing unused. If the release changes first person, or follows work that touched it, also run `node scripts/fp-ab.cjs --ref <the previous release's tag>` and put both commit ids it prints, and the line `60 identical, 0 different`, in the pull request. The release that ends the modernization run (v0.7.0) also runs it with `--ref bfa0375`, the run's start commit, as finding V-8 (release evidence) requires. A run with no `--ref` compares `main` with the checkout, and on the release branch that can compare the editor with itself.
   - Open a pull request titled `chore(release): release vX.Y.Z`. That title is how the merge check and `/plab-ship` recognise a release.
4. **Merge.** The merge check answers `VERDICT: ask JP` for a release pull request. The owner's yes, or `/plab-ship --release`, answers that ask and no other. If the date on the version heading is no longer today, correct it on the branch before merging.
5. **Tag the merge commit.** Find the merge commit, then tag it and push the tag:

   ```
   git switch main
   git pull --ff-only
   gh pr view <number> --json mergeCommit -q .mergeCommit.oid
   git tag -a vX.Y.Z -m "Five Foot Step vX.Y.Z" <that commit>
   git push origin vX.Y.Z
   ```

   No workflow runs on a tag today.
6. **Create the GitHub release.** Take its notes from the changelog section. The release carries notes only: no file is built or attached, because the one-file copy of the editor is no longer built (the owner's answer to OD-12, the one-file copy, on 2026-12-19). The DM opens the editor from the website. The notes file goes in `_local/release-notes/`, which git ignores and a fresh clone does not have. Run `mkdir -p _local/release-notes` first:

   ```
   awk '/^## \[X.Y.Z\]/{f=1;next} /^## \[|^\[[^]]*\]: /{f=0} f' CHANGELOG.md > _local/release-notes/notes-vX.Y.Z.md
   gh release create vX.Y.Z --title "Five Foot Step vX.Y.Z" --notes-file _local/release-notes/notes-vX.Y.Z.md
   ```

7. **Publish the site.**
   - Check that `git describe --tags --exact-match origin/main` prints `vX.Y.Z`. If it prints anything else, something merged after the tag, and it will not be on the site: see "If a step fails".
   - Run `gh workflow run pages.yml --ref main`.
   - Follow the run with `gh run list --workflow pages.yml -L 1`, then `gh run watch <run id>`, and confirm that it succeeded.

The GitHub Pages environment accepts deploys from `main` only, so the workflow cannot run from the tag itself. The workflow finds the latest GitHub release and builds the editor from its tag, so step 6 has to come first.

## What a finished release looks like

- `git tag --list "v*"` shows the new tag, and `git describe --tags --exact-match origin/main` prints it.
- `gh release view vX.Y.Z` shows the release, with the changelog section as its notes.
- The latest Publish site run succeeded, and https://projects.prisantlabs.com/ttrpg-five-foot-step/ shows the features named in the highlights. The editor does not display its version yet, so check a highlighted feature instead.

## If a step fails

| What failed | What to do |
|---|---|
| `npm run check` on the release branch | Fix the cause on the branch, or in its own pull request first. Nothing has been published yet. |
| The merge check asks about anything besides `release` | Stop. Only the owner can answer that ask, and `/plab-ship --release` does not cover it. |
| The tag was pushed to the wrong commit | If no GitHub release exists yet, delete the tag on GitHub and locally, with the owner's yes, then tag again. If a release already exists, leave the tag and cut a patch release instead. |
| `gh release create` | The tag is unaffected. Fix the cause and run the command again. An empty notes file means the `## [X.Y.Z]` heading does not match the command exactly. |
| The Publish site run | The site stays on its previous version, because the deploy is the last step of the run. Read the failure with `gh run view <run id> --log-failed`, fix it, and run step 7 again while `main` is still at the tag. |
| Something merged after the tag, before step 7 | Publish as usual. The workflow builds the editor from the release tag, so the new merge stays off the site until the next release. |

## When the site is republished

The public site should show a released version, so that "the live site runs vX.Y.Z" is always a true sentence. The publish workflow builds the editor from the latest GitHub release, whatever `main` holds.

The Labs pages at `/labs/` are the exception to "released versions only". They hold earlier versions, prototypes and unreleased work, come from the `labs` branch, and may be republished between releases with the owner's yes. The README of that branch says how to add an entry, such as a new release. The history page at `/history/` comes from the same branch and follows the same rule. Add each new release to it as well. The to-do page at `/todo/` also comes from that branch and follows the same rule.

A fix that cannot wait gets a patch release. A patch release takes the same seven steps and only a few minutes.

## Not covered yet

- **The version is not shown in the editor.** A DM cannot see which release they have open. Showing it in the Help panel would be a small follow-up.
- **No workflow runs on a tag.** Steps 6 and 7 are manual commands. They could become a workflow later, and adding one needs the owner's yes.
