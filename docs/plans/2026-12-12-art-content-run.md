# Art and content run (December 2026)

This is the run order for one long autonomous session. It makes the 3D views look much better, both Bird's-eye and the first-person walkthrough, grows the library with creatures, objects and settings, and fixes the small-map generator bugs. The owner settled its scope on 2026-12-12. Tracking issue: [#103 (art and content run)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/103), with every effort attached as a sub-issue.

A session that starts from this file needs nothing else from the conversation that planned it. Read `AGENTS.md` first, then this file, then each stage's issues as you reach them.

## Outcome

At the end of the run, every effort below is either merged through the solo-repo merge check or has a written reason why it stopped. A release document, `docs/releases/v0.6.0.md`, explains the value of everything that merged, and the owner is asked once whether to cut the release. A detailed session report explains how the agentic work went. Nothing is tagged, released or published without the owner's yes.

## Progress

Status on 2026-12-15, at the release of v0.6.0: the editor is 957,564 bytes. That leaves 542,436 bytes of room under the 1,500,000-byte limit. 72 pull requests merged in this run. The count covers every pull request merged after this plan itself merged in [#104 (plan the art and content run)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/104), in merge order. The first is [#80 (3D learning guide)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/80), and the last is [#197 (release v0.6.0)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/197). It includes the pull requests that GPT Astra built outside the plan. Since 2026-12-13 the run follows the owner's three rules in "Problems found along the way" below. Each pull request updates this section (see "Every pull request" below). Sources are the tracking issue [#103 (art and content run)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/103), each pull request on GitHub, and `CHANGELOG.md`.

### Stage 1. Tooling and tidy: done

- [#42 (/plab-ship documentation map)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/42), delivered by [#105 (doc map and skill)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/105). The repo now has a map of the documentation for `/plab-ship` to read.
- [#36 (project skill for adding content)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/36), delivered by [#105 (doc map and skill)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/105) and [#132 (skill teaches the shading kit)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/132). The `add-content` skill lists the tables to touch, and it now covers the shading kit and this run's checks.
- [#41 (browser checks in Firefox and WebKit)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/41), delivered by [#111 (Firefox and WebKit checks)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/111). The phase 1 browser checks now run in Firefox and WebKit as well as Chromium.
- Unplanned: [#114 (checks wait for state)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/114), test reliability after #111 (Firefox and WebKit checks). An audit found 20 more checks that read state after a fixed pause, and each now waits for the state it reads.
- Unplanned: [#124 (Firefox file chooser)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/124), test reliability after #111 (Firefox and WebKit checks). The Open and Ctrl+O checks should no longer fail now and then on Firefox. The original flake never reproduced locally, so only CI history can confirm it.
- Extra, asked for by the owner: [#80 (3D learning guide)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/80) adds `docs/learn` with the 3D objects learning guide. Its follow-ups are [#112 (guide works on phones)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/112) and [#113 (guide camera stops level)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/113).
- Extra, asked for by the owner: [#68 (idea bank)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/68) keeps the creative ideas as an unranked bank.

### Stage 2. Generator fixes: done

- [#38 (small-map generator bugs)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/38), delivered by [#106 (generator fixes)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/106). Small generated maps now get a player start, their levels, and spawns on the floor, under `GENERATOR_VERSION` 2.

### Stage 3. Taste round (D16): done

- Extra, asked for by the owner: [#118 (taste answer and re-forecast)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/118) records the owner's answers of 2026-12-12 (look A, picture A, models with shadows and particles, card A, no chips, drawn shapes without row thumbnails) and re-forecasts the size budget.
- [#76 (hover card)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/76) was built in [#142 (hover cards)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/142). [#82 (library filter round)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/82) is done in [#146 (library rows)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/146), in stage 7.

### Stage 4. Work that does not wait on the taste round: done

- [#75 (Tab between buttons)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/75), delivered by [#107 (Tab and Walk)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/107). Tab moves between buttons, and Tab starts Walk only from the map.
- [#102 (ambience in the walkthrough)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/102), delivered by [#108 (quiet sound in Walk)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/108). Walk plays quiet sound made in the browser, off by default.
- [#48 (polish)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/48), delivered by [#109 (soft shadows)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/109), [#110 (door and window types)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/110) and [#116 (hinge doors and ripple)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/116). The Tactical map has soft shadows. There are barred, curtain and archway doors, and arrow slit and stained glass windows. Doors swing on a hinge and water ripples in first person.
- [#97 (interactive backlog page)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/97), delivered by [#117 (backlog page)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/117). A page built from `docs/BACKLOG.md` and the issues.
- Extra, asked for by the owner: [#115 (rotate badge plan)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/115) is a proposed plan, with no code, for a rotate badge on a just-placed object.

### Stage 5. Walkthrough and map art: done

- [#95 (shading kit across all icons and sprites)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/95), done, delivered by [#120 (shading kit)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/120), [#123 (shading batch 1)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/123) and [#138 (shading batch 2)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/138). The kit lights objects from the top left. #120 (shading kit) shaded ten objects, and #123 (shading batch 1) shaded 42 furniture, container and stone objects. The catalog now holds 151 entries, 9 of them door stamps, so 52 are done and 99 remain: 36 redraws, 35 flat decals and 28 left alone. Shading batch 2 then redrew the last 36 (plants, yard, camp, metal, ship, climbing and light objects) in first person and 33 of them on the map, leaving 63 that stay as they are. Its first draw at a new zoom level is about 7 ms slower in Parchment on the forest sample, +13 to +22 percent, which is over the 15 percent speed gate. Under the owner's rules of 2026-12-13 a one-time cost shorter than one frame goes to the backlog, so it is recorded for the stage 8 backlog refresh instead of holding the merge. (The plan's 148 was the count when the run began. [#110 (door and window types)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/110) added three door stamps since.)
- Unplanned: [#131 (kit icon cache)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/131). Shaded objects on the 2D map now draw the same pixels every time.
- Unplanned: [#133 (repaint seam)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/133). A repaint after an edit no longer loses a line at its edge. It refers to [#127 (one-pixel seam after a repaint)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/127) without closing it, because #127 (one-pixel seam after a repaint) asks for an exact-pixel result that is unreachable at an acceptable cost. On 2026-12-14 the owner closed #127 as done by #133. What remains, a short streak in Painted (up to about 15 pixels) that a fresh draw does not show, went to the backlog.
- Extra, asked for by the owner: [#121 (size limit)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/121) raised the editor's size limit from 750,000 to 1,500,000 bytes. That put #96 (nine new settings) back in stage 7.
- [#45 (sharper first-person textures for High)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/45): done in two parts. Part 1, in [#139 (High textures, part 1)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/139), gave High-only detail for the block, plank, timber and hall walls, the floors that use blocks or planks, and every door and window texture, with Normal byte for byte unchanged. Part 2, in [#140 (High textures, part 2)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/140), gave the same High-only detail to the cave, forest, cliff, sandstone, fungal and flowstone walls, the cobblestone, dirt, grass, sand, ice, water and other ground floors, the water ripple frames and every ceiling, and replaced the 64 px check that could not fail with one that compares every setting's 64 px set against a hash list from main. That list holds Chromium on Windows only so far, so CI skips the check until a Linux entry is recorded.

### Stage 6. Bird's-eye: done, apart from the optional soft image lighting of #98

- [#50 (a model for every object)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/50), done, delivered by [#119 (first ten models)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/119), [#125 (M1, furniture)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/125), [#126 (M2, structures)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/126), [#128 (M3, nature and yard)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/128) and [#130 (M4, lights, shore pieces and hazards)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/130). #119 (first ten models) added ten models, each of M1 to M4 added twenty, and [#135 (M5, rugs, decals and markers)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/135) added the last sixteen, so every object has a model. M5 also put every flat part's height into one `LAYER` table.
- Unplanned: [#129 (slim four models)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/129). A speed survey found both crypt maps over the run's speed limit, so four M1 models were slimmed.
- [#98 (lighting and atmosphere)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/98), partly done, delivered so far by [#119 (soft shadows and particles)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/119) and [#122 (batching with a fast shadow pass)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/122). Bird's-eye has soft shadows and drifting embers, and repeated model parts are drawn together. Since [#136 (self-host three.js)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/136), Bird's-eye loads three.js r128 from the site instead of a CDN. Part 2, in [#141 (Bird's-eye motion)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/141), adds moving water, shallows, swamp and lava, drawn by shaders with no new geometry, and a thin torch smoke that follows the Particles toggle and fades out below a ceiling. All of it holds still under Reduce motion, and so does the torch light in Walk; the optional soft image lighting remains of #98. Part 3, in [#144 (Bird's-eye baked light)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/144), adds the baked light, in the overview only and behind the L key, leaving soft image lighting as the one open box of #98.
- [#100 (plan-to-3D lift)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/100) is done, delivered by [#151 (plan-to-3D lift)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/151): Bird's-eye rises from the editor's plan when it opens (the 3D page fades in over the map at the same centre and scale, then walls grow and objects pop up over 1.2 seconds), plays back over the live map in 0.45 seconds on the way out, and never plays under Reduce motion or after any input. It added 976 bytes to the editor; the rest is in the Bird's-eye page, which has no size budget.
- [#99 (ink-outline mode)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/99) is done, merged as [#189 (inked Bird's-eye map)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/189). With the Parchment style chosen in the editor, the overview draws as an inked map on the 2D style's paper, through one extra draw call and no change to the editor, and Walk and every other style draw exactly as before.
- [#101 (photo and diorama mode)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/101) is done, merged as [#171 (room tours and miniature photos)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/171). Fly through takes the DM's camera over the level, and Photo saves a miniature of the level's Player copy for players. It added 2,834 bytes to the editor.
- Unplanned, carried to the backlog: wall segments overlap where they meet, so their faces flicker in the overview on main at every zoom step. M5 measured it and left it alone.

### Stage 7. Library: done, except #47 (object variants) and the rest of #46 (more packs)

- [#37 (creature tokens)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/37) part 1, the shared code and 27 humanoids, is in [#143 (creature tokens, part 1)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/143). On 2026-12-14 the owner accepted its one trade (option A): at the closest zooms on a high-density screen, a giant is drawn from a cached copy, so its outlines are a little softer than an export, which stays sharp. Parts 2 and 3 measure it again when the Gargantuan creatures arrive. Part 2, 28 beasts, snakes and blobs, is in [#147 (creature tokens, part 2)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/147). Its purple worm, the first Gargantuan creature, keeps 0.82 to 0.93 of an export's sharpness at the closest zooms, against a gate of 0.6. Three speed gates sat near their line while other work shared the machine: the cold draw, the repaint after moving one creature, and a big creature's first drag frame. Each is a one-time cost under one frame, so they went to the backlog. Part 3, 23 flyers and dragons and a printable standee sheet, is in [#153 (creature tokens, part 3)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/153). Part 4, creatures standing as standees in Bird's-eye, is in [#162 (Bird's-eye standees)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/162), which closed #37. On 2026-12-14 the owner moved #96 (nine new settings), #46 (objects and rooms for existing settings) and #47 (object variants) back to the backlog, unbuilt, to shorten the run. [#145 (per-lane content rules)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/145) had already merged the rules that keep the content lanes apart; they still serve the creatures. #47 is still unbuilt. Built afterwards, outside the plan, by GPT Astra: #96 and #46 in the pull requests below.
  - [#149 (Dragon's lair)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/149), 5,637 bytes.
  - [#157 (Sluice pump house, the first #46 pack)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/157), 7,675 bytes.
  - [#158 (manor, cove and island)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/158), 30,701 bytes.
  - [#172 (Giant's hall, Fey glade and Prison)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/172), 27,934 bytes.
  - [#190 (Lighthouse and Sunken ruins)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/190), 16,290 bytes. With it, all nine #96 settings have merged.
- On 2026-12-14 the owner split stage 7 across the lanes, so it finishes sooner. Lane A builds [#37 (creature tokens)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/37). Lane C builds [#76 (hover cards)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/76) first. After #37's first pull request merges, lane C builds [#82 (library filter round)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/82) and the rotate badge, then [#96 (nine new settings)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/96). Lane B takes [#46 (objects and rooms)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/46) and [#47 (object variants)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/47) after its Bird's-eye list. After the scope cut of the same day, lane C ends with the rotate badge, and lane B ends with #37 part 4, #99 (ink-outline mode) and #101 (photo and diorama mode). All of those merged. The rotate badge is in [#148 (rotate badge)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/148). #37 part 4 is in #162 (Bird's-eye standees). #99 is in [#189 (inked Bird's-eye map)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/189) and #101 is in [#171 (room tours and miniature photos)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/171).
- [#76 (hover cards)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/76) is done in [#142 (hover cards)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/142). Resting the pointer on a tool in the left rail for 0.4 seconds shows an arrowed card with the tool's name, key, hint and modifier keys. Tab shows it at once. While the panel is closed, the tools keep the plain browser tooltip, because the card would cover the map.
- [#82 (library rows)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/82) is done in [#146 (library rows)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/146). Each library group has a small drawn shape before its name, and the folded rows no longer carry four small pictures. There are no category chips, as the owner chose in the taste round.

### Stage 8. Close: done, released as v0.6.0 on 2026-12-15

- #76 (hover card) and #82 (library filter round) moved into stage 7 on 2026-12-14.
- The whole-run review is done. The backlog refresh merged as [#187 (backlog refresh)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/187).
- The release notes, `docs/releases/v0.6.0.md`, merged in [#173 (v0.6.0 release notes)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/173) and gained an overview and a detailed section in [#194 (release notes detail)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/194).
- On 2026-12-15 the owner asked to ship the Print look and the mat reference sheet as betas. They merged as [#154 (Print look)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/154) and [#161 (mat reference sheet)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/161), with [#195 (hide Below on one-level maps)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/195) and [#196 (sheet encoding)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/196).
- The owner said yes to the release. [#197 (release v0.6.0)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/197) merged as `b9f9e4c`, which carries the tag `v0.6.0` and the [GitHub release](https://github.com/prisant-labs/ttrpg-five-foot-step/releases/tag/v0.6.0). The website was published from the same commit.
- The backlog's print rows 3 and 4 say that both betas shipped and still need work.
- The review's own small fixes (the standee dialog, three setting descriptions, the hearth flicker and the Parchment key hints) merged in [#192 (small fixes from the review)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/192), and its stale documents are corrected in [#193 (docs corrections from the review)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/193).
- The session report of the agentic run was written on 2026-12-15 and is kept outside the repository.

## Ground rules

These hold for every pull request in the run. The decisions are recorded in [TRANSITION.md](../TRANSITION.md) under "Settled on 2026-12-12".

| Rule | What it means in practice |
|---|---|
| D11, art drawn in code | No image files, no bundled art packs. Creatures come from a kit of six body shapes (standing humanoid, four-legged beast, snake, winged flyer, blob, dragon), each varied by size, colour and one feature |
| D12, art may change Normal first person | An art-only pull request (sprites, textures, door and window looks) may end `npm run fp-ab` with frames different. It lists what it redrew and attaches before and after screenshots at Normal and High. Every other first-person change still needs `60 identical, 0 different` |
| D13, no existing map changes | New objects stay out of existing settings' `objectPalette`, themes and prebuilt recipes, because the generators read them. `tests/fingerprints/generators.json` must not change in any pull request of this run, including the generator fixes in stage 2 |
| D14, High textures unblocked | Build #45 now; the earlier wait to see High at the table is lifted |
| D15, size budget is 1,500,000 bytes (raised by the owner on 2026-12-12, from 750,000) | Every pull request that touches `legacy/` states the editor's size before and after, from `npm run build-legacy`. A pull request that adds more than 25 KB says why in its description |
| D16, one taste check | Stage 3 shows the art direction once. The owner looks once. After the owner's answer, art work runs to the end without stopping |
| AGENTS.md rules 1 to 6 | No official D&D material; saves stay loadable; generators deterministic; walls on edges; every edit an op; every object has an icon and, unless flat, a sprite |
| Creature names | System Reference Document or common folklore only. Nothing the document leaves out, such as beholder or mind flayer |
| Owner's design rules | No copy runts (check with `_local/designs/2026-12-11-left-dock-layouts/source/runts.js` and `runt-sweep.cjs`); no left accent stripes for selection |
| Merges | Every pull request goes through the solo-repo merge check (`rules/solo-repo-merges.md` in the owner's global config) and merges only on `VERDICT: merge` |

Decisions from the 2026-12-12 walk that this run carries out:

- Object `variant` (#47) and creature `side` (#37) are optional properties in `props`, written only when not the default. No `SCHEMA_VERSION` bump: `canonical()` already keeps unknown keys, so existing saves stay byte-identical. Each gets a round-trip test and a line in `docs/SCHEMA.md`.
- The generator fixes (#38) bump `GENERATOR_VERSION` to 2, with a "Seeds changed" CHANGELOG note.
- Tab walks only when the map has focus; on a button, Tab moves between buttons (#75).
- No schema v3 in this run (#55, #63). Personal prebuilts (#43, #44) are not in this run.
- The hover card (#76) is mocked in the taste round and decided there. The library filter round (#82) is made in this run and shown at the same time.
- Pull request #80 (3D objects learning guide) merges before stage 6, after a read of its `AGENTS.md` change. Pull request #68 merges as an idea bank at `docs/ideas/creative-ideas.md`, without its edits to `docs/BACKLOG.md`, plus one pointer line in the backlog saying the file holds unranked ideas, not committed work.

## Starting state

Checked on 2026-12-12 at main `63ccfef` (after pull request #94), release v0.5.1. Recheck each number before relying on it.

| Fact | Value |
|---|---|
| Editor size | 652,975 of 750,000 bytes, so 97,025 bytes of room |
| Art code today | `ICONS` about 39 KB for 143 entries; `SPRITES` about 20 KB for 106 entries; about 470 bytes per object for both forms together |
| Library | 25 floors, 148 objects, 33 settings, 48 prebuilt rooms and scenes |
| Bird's-eye | `prototypes/spike3d/index.html`, three.js r128 from a public CDN; about 43 of 142 placeable objects have a model, the rest are boxes |
| Sweep | `tests/sweep/known-failures.txt` lists 176 problems |
| Tests | `npm run check` passes with 141 tests |

## How the session works

### Models and agents

The main loop is Opus with ultracode: it plans each stage, writes the agent briefs, reviews what comes back, runs the merge check and keeps this plan and #103 current. It does not do bulk drawing itself. Route agents by job, following the owner's model-routing rules:

| Job | Model |
|---|---|
| Finding files, counting, checking a reference exists, reading CI logs | Haiku |
| Implementing from a clear brief, drawing objects and creatures, writing tests and docs, Bird's-eye effects | Sonnet |
| Generator fixes (determinism), the shading kit design, the creature body-shape kit, the plan-to-3D lift, adversarial review of a finished stage, and review of a pull request whose diff touches shared code (see "Problems found along the way") | Opus |

Pass an explicit model on every agent and every workflow `agent()` call. For three or more parallel agents doing similar work, drop one tier (but never below Sonnet for anything that draws). If an agent's output is inadequate, retry once one tier up with the failure described; never rerun the same tier. Keep each workflow under about ten agents, and split a long stage into several workflows with a stated stop condition.

### Lanes, so agents never edit the same files

Three lanes can run at the same time, each in its own git worktree and branch. Inside a lane, pull requests run one after another, because they share files and the reference screenshots.

| Lane | Files | Stages |
|---|---|---|
| A, the editor | `legacy/`, `src/core/` (generated), `tests/`, `e2e/` | 2, 4 (except the backlog page), 5, 7 |
| B, Bird's-eye | `prototypes/spike3d/` | 6, then #46 and #47 of stage 7 (both moved to the backlog on 2026-12-14) |
| C, tooling and docs | `.claude/`, `docs/` (except plans), `scripts/` for new tools, `e2e/` browser matrix | 1, the backlog page, then #76, #82, the rotate badge and #96 of stage 7 (#96 moved to the backlog on 2026-12-14) |

Every lane edits `CHANGELOG.md`. Rebase on main before each merge and keep both sides' entries.

On 2026-12-14 the owner moved part of stage 7 into lanes B and C, which then edit `legacy/`, `tests/` and `e2e/` as lane A does. Each lane merges main before it opens a pull request. When two open pull requests both change the reference screenshots, the second waits one more CI round after the first merges. Only the orchestrator sets the Status line, the merged count, the editor size and the catalog counts in this file, after merging main.

### Every pull request

1. Brief the agent with the issue's checklist, the ground rules above and the files it may touch.
2. `npm run sync-core` after any core edit, then `npm run check`.
3. `npm run e2e`, and look at the screenshots the change affects. Contact sheets: `e2e/out/x-icons-*.png`, `x-sprites.png`, `x-prefabs.png`, `x-settings-*.png`.
4. For a first-person change: `npm run fp-ab`. Art-only changes follow D12; everything else must print `60 identical, 0 different`.
5. State the editor size before and after (D15). If the change adds more than 25 KB (25,600 bytes), say why in the description. Confirm `tests/fingerprints/generators.json` is unchanged (D13).
6. Record the user-visible change under `## [Unreleased]` in `CHANGELOG.md`, in plain words for the DM.
7. Open the pull request; its body ends with the Claude Code attribution line.
8. When CI's screenshot comparison fails because the art changed, download the Linux screenshots with `npm run screenshots:fetch -- <PR number>`, look at every differing image, and only then accept them with `--accept`. Never accept an image you have not looked at.
9. Run the merge check; merge only on `VERDICT: merge`, with the printed `--match-head-commit` command and `--merge`. Record the merge commit and the undo point in the session report's ledger, and tick the item in #103.
10. Update the "Progress" section above. If the pull request touches `legacy/`, also fill in its row in the size-budget table and the "Measured so far" paragraph.

### Problems found along the way

The owner adopted these three rules on 2026-12-13. Until then, unplanned fixes had taken about 16 hours of agent time, because nothing limited how much work a newly found problem could take.

1. **Ask whether a DM would notice.** Triage every problem that a pull request did not set out to fix.
   - A DM notices something wrong on the map, in first person or in Bird's-eye, a broken feature, a slowdown past the run's speed limits, and anything that touches saves or generated maps. These problems are fixed in the run.
   - A DM does not notice wording in developer notes, pixel differences of two or three levels, a one-time cost shorter than one frame (16 ms), or a test that passes when it is rerun. These problems become rows for the stage 8 backlog refresh, and the pull request goes ahead.
   - The main loop corrects wording slips in the CHANGELOG or in this plan itself, without a fix round.
2. **An unplanned fix gets one hour.** That means one build and one check, with no fix round and no escalation. If the fix is not ready after an hour, the main loop stops it and tells the owner what is wrong, whether a DM would notice, and the options: keep going with an estimate, take a simpler fix, or move it to the backlog. The lane does not stop: it moves to its next planned pull request while the owner decides. Planned work keeps its own rule, which is one fix round and then one escalation.
3. **Opus reviews a pull request only when its diff touches shared code.** Shared code means the drawing kit and its caches, per-frame drawing and repaint code, the Bird's-eye camera, depth layers, batching and shadows, undo, saving and loading, generators and editor tools. A diff that only adds or redraws entries in the object, creature, prebuilt or setting tables gets the Sonnet or Haiku check instead, and the main loop looks at the contact sheets itself. Docs-only and test-only changes get no Opus review. The Opus work named in the table under "Models and agents" stays as it is.

### When to stop and ask the owner

Stop the affected lane, notify the owner, and carry on with other lanes when:

- the merge check says `ask JP` for anything other than a release;
- a change would alter an existing generated map outside stage 2, or bump `SCHEMA_VERSION`;
- a check still fails after one escalation one tier up;
- the editor's room would fall below the 6,000-byte reserve (see the budget below);
- a rule in this file and a rule in `AGENTS.md` disagree.

Never force-push, never edit the merge rule or its repository list, never add a push trigger to `pages.yml`, never change repository visibility, never tag or release.

## Stages

### Stage 1. Tooling and tidy (lane C)

- [#42 (documentation map)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/42): write `.claude/plab-ship.local.md`, mapping which documents serve people, maintainers and agents.
- [#36 (content skill)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/36): a project skill that walks an agent through adding a floor, object, prebuilt or setting, from the "Adding content" table in `docs/ROADMAP.md`, including D13. Later stages use it.
- [#41 (Firefox and WebKit)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/41): run the phase 1 browser scripts in Firefox and WebKit, locally and in CI. The screenshot comparison stays Chromium-only unless the issue says otherwise.
- Merge pull request #80 and tidy pull request #68 as the walk decided.

### Stage 2. Generator fixes (lane A, Opus)

[#38 (small-map generator bugs)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/38). Fix the failures in `tests/sweep/known-failures.txt`: missing player starts at 5 to 8 cells, too few levels in village, town and city at small sizes, road monster spawns off the floor. The proof is strict: every map that works today stays byte-identical. Put new checks after every random draw so the random stream is untouched, gate new behaviour on the broken condition only, commit the sweep baseline before the fix so the diff shows only removed lines, and hash every sweep map before and after. Then bump `GENERATOR_VERSION` to 2 and add the "Seeds changed" note. Ask an Opus reviewer to attack the byte-identical claim before merging.

### Stage 3. Taste round (D16, the owner's one look)

Make one prototype round, `_local/designs/2026-12-12-art-taste/round-1.html`, in the style of the earlier rounds in `_local/designs/`: renderer-drawn pictures, plain-English options, and a way for the owner to mark choices. Put `<meta name="doc-kind" content="decision-walkthrough">` in its head. It shows:

1. The shading kit on about ten objects, before and after, as map icons and as first-person sprites at Normal and High.
2. One creature from the body-shape kit, for example a goblin or an ogre, with a foe ring and a number badge, in the map and in first person.
3. Bird's-eye models for the same ten objects, with ambient occlusion and particles on and off.
4. The hover card for the rail (#76) next to today's tooltip.
5. The library filter round (#82): the category chips in the Objects and Prebuilts panels, and other ways than coloured bars to tell the groups apart.

Publish the round as a private artifact page so the owner can read it on a phone, send a push notification, and keep working on stage 4 and lane C while waiting. Do not start stages 5, 6 or 7 until the owner answers. If stage 4 runs out before the answer, stop and wait; do not proceed on the recommendation alone.

**The owner's answer, 2026-12-12.** The owner answered all five questions the same day:

| Question | Answer | What gets built |
|---|---|---|
| 1. Shading kit | Look A | All 148 objects get today's outlines plus a soft lamp from the top left. At High, sprites draw at twice the size. Look B and the look switch are not ported. |
| 2. Creatures | Yes, picture A | The body-shape kit, with each creature drawn from the head to the waist inside its foe, ally or neutral ring, and a number badge. |
| 3. Bird's-eye | New models, soft shadows on, particles on | The recommended option, with embers and dust held still under Reduce motion. |
| 4. Hover card (#76) | Card A | An arrowed card beside the rail tool, with the key, the hint and each modifier key. |
| 5a. Category chips (#82) | No chips | The owner found the chips and the folding rows redundant: the rows work without the chips. The folding rows stay as they are. |
| 5b. Group headings (#82) | Small drawn shapes | A small shape before each group name. The small preview thumbnails at the right end of every folding row, in Objects and in Prebuilts, are removed. |

The prototypes are on the branches `taste/art-kit`, `taste/creature` and `taste/birdseye`, which start from an older main. Each stage ports only the chosen option onto a fresh branch from main and does not rebase those branches.

### Stage 4. Work that does not wait on the taste round (lane A, then lane C)

- [#75 (Tab between buttons)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/75): Tab walks only when the map has focus. `fp-ab` must print 60 identical.
- [#102 (generated ambience)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/102): Web Audio, off by default, a Preferences switch, no files.
- [#48 (polish)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/48): soft drop shadows on the 2D map (off or faint in a printer look), new door and window types as new ids in `DOOR_VARIANTS`, hinge doors and water ripple in first person under D12, respecting Reduce motion.
- [#97 (interactive backlog page)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/97), lane C: a script that builds the page from `docs/BACKLOG.md` and the issues, published as a private artifact page.

### Stage 5. Walkthrough and map art (lane A)

- [#95 (shading kit)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/95): the helpers first (Opus designs, Sonnet applies), then every object in batches by category. One pull request for the kit and the first batch, then one per batch or two.
- [#45 (High textures)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/45): wall, floor, ceiling and door textures gain High-only detail, drawn on the design grid `T`. Normal stays identical, so `fp-ab` prints 60 identical for this one.

### Stage 6. Bird's-eye (lane B)

All of this is in `prototypes/spike3d/index.html`, which does not count against the editor's budget. Keep three.js r128 unless an upgrade is unavoidable, and explain it in the pull request if so.

- [#50 (a model for every object)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/50): about 100 objects, built from primitives, in the shading kit's palette. Use the spike inventory from pull request #80.
- [#98 (lighting and atmosphere)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/98): ambient occlusion with a toggle, particles, moving water and lava, baked light.
- [#100 (plan-to-3D lift)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/100), Opus: the plan rises into 3D, skipped under Reduce motion.
- [#99 (ink-outline mode)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/99) and [#101 (photo and diorama mode)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/101).

### Stage 7. Library (lanes A, B and C)

Lanes as the owner set them on 2026-12-14: #37 in lane A; #76, #82, the rotate badge and #96 in lane C; #46 and #47 in lane B. On 2026-12-14 the owner moved #96 (nine new settings), #46 (objects and rooms for existing settings) and #47 (object variants) back to the backlog, unbuilt, to shorten the run. Built afterwards, outside the plan, by GPT Astra: all nine #96 settings and the first #46 pack, as the Progress section above lists.

- [#76 (hover cards for the rail's tools)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/76): card A from the taste round, an arrowed card beside the tool with its name, key, hint and modifier keys. Its text comes from `TOOLS`.
- [#82 (library filter round)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/82): small drawn shapes for the library's groups, no filter chips, and the row thumbnails removed. It waits for #37's first pull request, which adds the Creatures group to the same picker.
- The rotate badge ([plan](2026-12-12-rotate-badge.md)), approved on 2026-12-14: option A, a badge on the object just placed. It waits for #37's first pull request, which changes the same placement click. A creature gets no badge, because a creature token is always drawn upright. Built in [#148 (rotate badge)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/148): it added 4,977 bytes. The Opus review found four click problems, all fixed before merge.

- [#37 (creature tokens)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/37): the body-shape kit (Opus), then many creatures (the owner asked for "lots"; aim for 35 or more), sized Tiny to Gargantuan, with the `side` ring, number badges, the Player copy switch and a printable token sheet. Creatures are new ids in a new category, so no existing map changes. The approved design is [2026-12-14-creature-tokens.md](2026-12-14-creature-tokens.md): it splits #37 into four pull requests by body shape, and the first carries every piece of shared code, the humanoid shape and 27 humanoids. Part 1 is [#143 (creature tokens, part 1)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/143), and part 2 is [#147 (creature tokens, part 2)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/147).
- [#46 (objects and prebuilt rooms for existing settings)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/46): new objects reachable through the library and prebuilts, never added to existing palettes or recipes.
- [#96 (nine new settings)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/96), in this order while the budget allows: Dragon's lair, Haunted manor, Pirate cove, Sky island, Giant's hall, Fey glade, Prison, Lighthouse and sea cliffs, Sunken ruins.
- [#47 (object variants)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/47): colour sets that recolour existing drawings; last, because it is the lowest value per byte.

### Stage 8. Close

1. #76 and #82 moved into stage 7 on 2026-12-14 (above).
2. Run the adversarial review: an Opus agent reads every merged pull request of the run against this file and the issue checklists and lists gaps. Fix what it finds or record why not.
3. Write the release document (below) and the session report (below).
4. Ask the owner once whether to release, with the proposed version and why. Under `docs/RELEASING.md`, a `GENERATOR_VERSION` bump makes this a minor release, so the proposal is v0.6.0.
5. Refresh `docs/BACKLOG.md` (move finished rows to Done) and run `/plab-wrap-session`.

## Size budget

**Update on 2026-12-12.** The owner raised the limit from 750,000 to 1,500,000 bytes. The editor is 700,950 bytes, so about 799,050 bytes of room are left. The 6,000-byte reserve rule still stands but is far away. Therefore #96 (nine new settings) returns to stage 7 under this plan's own rule that settings are built while the budget allows. The earlier re-forecast, which cut #47 (object variants) first, no longer applies. The measured rows and the re-forecast below stay as history. A pull request that adds more than 25 KB says why in its description.

The editor had 97,025 bytes of room at the start of the run, under the old 750,000-byte limit. The estimates have low confidence until stage 5 measures the real cost per object. Each pull request that touches `legacy/` fills in its measured cost here, and the line under the table gives the room left.

| Effort | Estimate | Measured |
|---|---|---|
| #38 generator fixes | 1 to 2 KB | 4,652 bytes: the repairs carve chambers, build a house for missing levels and move spawns |
| #75 Tab, #102 ambience, #48 polish | 1 KB, 3 to 5 KB, about 5 KB | #75: 3,634 bytes (the map as a Tab stop, its ring, the rail keeping focus, the labels, and a 73-byte wrap fix merged later); #102: 8,005 bytes (four synthesized beds, the mix logic, the Preferences rows, a brass volume slider and the start-up call; over the estimate); #48 shadows: 895 bytes; #48 doors and windows: 9,915 bytes; #48 hinge doors and ripple: 9,807 bytes (the swing away from the player with its dither fade, the leaf pass that runs only while a door swings, and the ripple frames) |
| #95 shading kit across 151 catalog entries (148 at the start of the run; #110 (door and window types) added three door stamps) | about 25 KB | Kit plus the first ten objects: about 11,067 bytes after the review fixes and the icon cache (the taste round measured 6,893). Batch 1 (42 furniture, container and stone objects) added 1,609 bytes, about 38 per object, so the editor is 702,559 bytes. #131 (the kit icon cache, which makes shaded objects draw the same pixels every time) then took it from 702,559 to 706,465 bytes (+3,906). Batch 2 (36 objects) took it from 708,337 to 711,189 bytes (+2,852, about 79 per object). The remaining 63 objects, 35 flat decals (the bedroll among them) and 28 left alone (the cage among them), stay as they are |
| #133 repaint seam (#127, one-pixel seam after a repaint) | not estimated | 1,872 bytes: 706,465 to 708,337 (a repaint draws one extra cell beyond its clip, and Painted fills floor types in whole-level order) |
| #45 High textures | about 6 KB | Part 1 of 2: 17,375 bytes, 711,189 to 728,564 (four drawing helpers, detail for five wall generators, and for the door and window textures). Part 2: 11,778 bytes, 728,564 to 740,342 (four more helpers and detail for nine more generators, with their floor options). Together 29,153 bytes, well over the 6 KB estimate for the whole issue |
| #37 creatures (kit plus 35 or more) | about 22 KB | Part 1 of 4 (the shared code and 27 humanoids): 27,547 bytes, 747,930 to 775,477, over the 25,600-byte line by 1,947 bytes: the escalation fix that keeps exports sharp and big figures fast at every zoom added 2,107. The design forecast 11 to 20 KB for it and about 30 KB for the whole issue, so the humanoids alone used most of that: the shading-kit helpers cost less than the token, ring and badge code, the cache split, the sprite loop and the Player copy switch together. Part 2 of 4 (28 beasts, snakes and blobs): 18,421 bytes in [#147 (creature tokens, part 2)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/147), 776,766 to 795,187, against the design's 6 to 13 KB. It starts below #145's end because [#146 (library rows)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/146) took 367 bytes off in between. The beasts took 10,954 of it, with their own build table and the spider and swarm drawn whole. Part 3 of 4 (23 flyers and dragons, and the printable standee sheet): 28,037 bytes in [#153 (creature tokens, part 3)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/153), 801,140 to 829,177, over the 25,600-byte line: creatures 15,585, standee print code 12,288 and a Bird's-eye focus fix 164. Part 4 of 4 ([#162 (Bird's-eye standees)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/162)) left the editor unchanged. |
| #46 objects and rooms for existing settings | about 10 KB | Moved to the backlog on 2026-12-14. Built afterwards, outside the plan, by GPT Astra: the Sluice pump house, 7,675 bytes in [#157 (Sluice pump house)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/157), 835,773 to 843,448 |
| #96 new settings | 5 to 8 KB each | Moved to the backlog on 2026-12-14. Built afterwards, outside the plan, by GPT Astra: Dragon's lair, 5,637 bytes in [#149 (Dragon's lair)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/149), 829,829 to 835,466; Haunted manor, Pirate cove and Sky island, 30,701 bytes in [#158 (manor, cove and island)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/158), 843,448 to 874,149; Giant's hall, Fey glade and Prison, 27,934 bytes in [#172 (Giant's hall, Fey glade and Prison)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/172), 875,928 to 903,862; Lighthouse and Sunken ruins, 16,290 bytes in [#190 (Lighthouse and Sunken ruins)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/190), 906,696 to 922,986. Together 80,562 bytes for nine settings, about 9 KB each. The design of 2026-12-14 forecasts about 115 KB for all nine (57.5 KB counted part by part, up to 226 KB), in three content pull requests. Its shared rules went first, in [#145 (per-lane content rules)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/145): 1,656 bytes, 775,477 to 777,133, all comments and empty marker lines. |
| #47 variants | about 4 KB | Moved to the backlog on 2026-12-14, not built |
| #76 hover card A, #82 drawn shapes without thumbnails | about 3 KB together | #76: 7,336 bytes in #142, 740,342 to 747,678. It cost more than the estimate because of the behaviour code: the delay, every way the card closes, keyboard focus, touch, and the tooltip kept while the panel is closed. #82: 367 bytes fewer in [#146 (library rows)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/146), 777,133 to 776,766, because the small pictures' code went away. |
| Owner request: names on the top bar's buttons | not estimated | 652 bytes in [#152 (top bar labels)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/152), 829,177 to 829,829, all in `legacy/head.html` |
| Astra review fix: Player copy file name and Export hint | not estimated | 307 bytes in [#155 (handout and archway fixes)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/155), 835,466 to 835,773. The archway fix is in the Bird's-eye viewer, outside the editor |
| Astra review fix: browser Print and standee PNG size | not estimated | 1,779 bytes in [#188 (Print and standee PNG fixes)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/188), 874,149 to 875,928 |
| Whole-run review fixes: standee dialog, three descriptions, hearth flicker, Parchment key hints | not estimated | 387 bytes in [#192 (small fixes from the review)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/192), 922,986 to 923,373 |

Measured so far: the editor is 923,373 bytes, so 576,627 bytes of room are left under the 1,500,000-byte limit. After 801,140 bytes (below), it grew with #37 (creature tokens) part 3, #152 (top bar labels), #149 (Dragon's lair), #155 (handout and archway fixes), #157 (Sluice pump house), #158 (manor, cove and island), #188 (Print and standee PNG fixes), #172 (Giant's hall, Fey glade and Prison), #171 (room tours and miniature photos), #190 (Lighthouse and Sunken ruins) and #192 (small fixes from the review). The editor was 801,140 bytes after #38 (generator fixes), #75 (Tab), #102 (ambience), #48 (polish: shadows, doors and windows, hinge doors and ripple), #95 (shading kit) with its first ten objects and its batches 1 and 2, #131 (kit icon cache), #133 (repaint seam), #45 (High textures) parts 1 and 2, #142 (hover cards), #144 (Bird's-eye baked light), #37 (creature tokens) part 1, #145 (per-lane content rules), #82 (library rows), #37 (creature tokens) part 2, the rotate badge and #100 (plan-to-3D lift), which left 698,860 bytes of room at that point.

Earlier re-forecast on 2026-12-12 (superseded the same day by the raised limit), after the shading kit's first batch measured. 43,050 bytes are left above the reserve. The kit and the ten redrawn objects cost about 11 KB against the 6.2 KB the taste round measured, mainly from the review fixes and the icon cache. The remaining 141 objects are 78 kit redraws, 35 flat decals and 28 left alone, at about 40 to 60 bytes per redraw, so the rest of #95 is about 6 KB. With #45 about 6 KB, #37 about 12 KB, #46 about 10 KB, #47 about 4 KB, and #76 with #82 about 3 KB, the remaining work is about 41 KB against about 43 KB above the reserve. That leaves only about 2 KB of margin, and each new setting costs 5 to 8 KB, so no new setting is expected to fit. If a later measurement breaks the reserve, #47 (variants) is cut or shrunk first. (Superseded on 2026-12-12 by the raised limit: see the update above.) Every stage 4 item cost two to four times its estimate, so confidence is low. The owner is told before the next batch if the reserve breaks. Keep a reserve of 6,000 bytes at the end. When the next setting would break into the reserve, stop adding settings, leave the rest on #96, and say so in the release document. Do not raise the budget, do not shrink other people's code to make room, and do not minify the build; the owner decided to keep 750,000 bytes (D15). (Superseded on 2026-12-12: the owner raised the limit to 1,500,000 bytes. The other rules in this sentence still hold.)

Re-forecast on 2026-12-12, after batch 1 (42 objects) measured, against the 1,500,000-byte limit. The editor is 702,559 bytes, so 797,441 bytes of room are left, and 791,441 of them sit above the 6,000-byte reserve. Batch 1 cost 1,609 bytes, about 38 per object. The remaining 99 objects are 36 kit redraws, 35 flat decals and 28 left alone, at about 40 to 60 bytes per redraw, so the rest of #95 is about 2 to 3 KB. With #45 about 6 KB, #37 about 12 KB, #46 about 10 KB, #47 about 4 KB, and #76 with #82 about 3 KB, the remaining work is about 37 KB. That leaves a very large margin, so every planned setting is expected to fit and #47 (variants) is no longer cut first. The older "about 41 KB against about 43 KB" margin and "no new setting is expected to fit" statements above are superseded as of 2026-12-12. Every stage 4 item cost two to four times its estimate, so confidence in the per-item figures stays low, but even four times the forecast fits. The owner is told before the next batch if the reserve breaks.

## The release document

Write `docs/releases/v0.6.0.md`, with its pictures in `docs/releases/img/v0.6.0/`, and publish it as a private artifact page as well. It becomes the GitHub release body if the owner says yes. Write it for a DM who was not in the session:

- **What you can do now that you could not before.** One section per area (Bird's-eye, the walkthrough, creatures, settings and objects, maps, the keyboard), each with a before-and-after picture and a sentence on why it matters at the table.
- **What changed under the hood.** The shading kit, the creature kit, the `side` and `variant` properties, `GENERATOR_VERSION` 2 and which seeds changed, the browser matrix, the content skill.
- **What did not make it, and why.** For example settings left on #96 for the budget.
- **What is not verified.** No real mouse, no Safari on a Mac, no iPad, how the art strikes the owner.
- **What to try first next week.** An ordered play-test checklist for #32.

## The session report

The owner wants a fairly detailed account of the agentic work. Write `_local/runs/2026-12-12-art-content/run-report.md`, generate the usage report with the `session-report` skill, and publish a private artifact page that combines them. Include:

- a one-paragraph summary of what merged, what stopped, and the release ask;
- a ledger of every pull request: number, title, lane, merge commit, undo point, editor size before and after, and the reference screenshots refreshed;
- every workflow run: its id, purpose, number of agents by model, token totals, wall time, and the stop condition it hit;
- every agent that failed or was escalated, with what went wrong and what the retry changed;
- the share of agent tokens by model, compared with the routing target (frontier share under 25 percent of subagent spend);
- the owner touchpoints: the taste round, its answer, and any stop;
- what the verification proved and what it did not;
- lessons for routing and briefing next time.

## Not known yet

- The real byte cost per redrawn object and per setting.
- Whether three.js r128's add-ons cover ambient occlusion well enough, or an upgrade is needed.
- How long the owner takes to answer the taste round, which decides whether stage 4 is enough to fill the wait.
- How any of the art looks with a real mouse and GPU. The owner play-tests the week after the run.
