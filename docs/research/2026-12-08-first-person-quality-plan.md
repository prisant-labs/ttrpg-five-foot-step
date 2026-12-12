# First-person image quality: a plan for five options

Written 2026-12-08 for the owner, who asked for a plan covering five ways to improve first-person image quality, with a Normal / High detail setting, and whether quality can lower itself gracefully on a weaker computer.

## The short answer

Yes, first person can lower its own quality gracefully, and it already does so in part. Today the view draws at one of four internal heights (220, 300, 380 or 460 rows) and steps down when frames are slow. This plan extends that idea to all five options.

- **Normal** draws exactly what first person draws today, pixel for pixel. Nothing about it changes.
- **High** lets a fast computer go further: full on-screen resolution, sharper textures, finer lighting and optional smooth scaling.
- **On a weak computer, High settles where Normal is today.** The worst case for anyone who picks High is the picture they already have.

Options 1 to 4 fit in the phase 1 editor without breaking its rules: no new dependency and no build step, and they add a few kilobytes. Option 5, drawing on the graphics card, is a separate and much larger decision. It was tied to decision D4 (phase 1 first, or port first), which the owner settled on 2026-12-09: phase 1 first. Option 5 would therefore take route 5a.

The recommended order is option 1 with the Detail setting first, then options 3 and 4, then option 5 once D4 is settled.

## Progress

This section is updated as each stage lands. The design reference for what has been built is [docs/FIRST-PERSON.md](../FIRST-PERSON.md); this plan keeps the reasoning and the measurements behind it.

| Stage | Status | Pull request | Notes |
|---|---|---|---|
| 1. Detail setting, High steps, smooth scaling (options 1 and 2) | Merged 2026-12-09 | [#26](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/26) | See "Stage 1 decisions" below |
| 2. 128 px textures and four light samples per square (options 3 and 4) | Merged 2026-12-09 | [#27](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/27) | Scale-only textures. The new detail art waited for the owner to see High at the table; the owner lifted that wait on 2026-12-12 (decision D14 in `docs/TRANSITION.md`). See "Stage 2 results" below |
| Fix: the step each level settles on when the computer is slow | Merged 2026-12-09 | [#28](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/28) | Normal keeps its original rule; High drops only past 13 ms. See the correction under "Stage 1 decisions" |
| 3. Graphics-card drawing (option 5) | Held for the owner's play-test | | D4 was settled on 2026-12-09 (phase 1 first), so the route is 5a, WebGL2 inside phase 1. It starts only if High at full resolution is not sharp enough on the owner's own computer |

### Stage 1 decisions

The owner chose these on 2026-12-09, or they were decided while building and are open to change:

- **High is the default** (owner's choice). A browser with no stored preference gets High.
- **Smooth scaling is its own checkbox, off by default** (decided while building, open question 2 below). Crisp pixels stay the default look at both levels.
- **Corrected after stage 2 ([#28](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/28)):** a check on a CPU slowed four times found that both levels settled at 300 rows, one step below the 380 rows first person kept there before. The first version dropped a step whenever frames passed the 10 ms budget, and its entry measurement aimed for 7.5 ms. Now Normal keeps the original step rule unchanged, High drops only past 13 ms (the original threshold) and its entry measurement aims for the 10 ms budget. Measured afterwards: Normal settles where it did before (460 rows on the owner's desktop, 380 when slowed), and High reaches full height (828 rows) on the desktop and 380 rows when slowed, today's picture.
- **Rises keep a 25% margin.** While walking, a step up must be predicted to cost at most 7.5 ms, three quarters of the budget, so a rise is not undone by the next window.
- **The "lowered" note follows only a real drop while walking.** Entry measurement picks a size during the fade-in, before the DM has seen a sharper picture, so it shows no note.
- **Pitch is rescaled on a step change at High only.** Normal leaves it alone, exactly as before. Both reviewers flagged the first version, which rescaled it at Normal too.
- **Every entry at High measures afresh, with the view held dark.** The first version let the jump land as the fade-in ended. Normal still carries its step over between entries, as before.

### Stage 2 results

High now builds every wall, floor, door and object texture at 128 px and stores four light samples per square in each direction. Normal keeps 64 px and two samples, and `npm run fp-ab` still prints 60 identical, 0 different.

What it costs, measured 2026-12-09 in headless Chromium at 1440 by 900 (median of 30 frames after 5 warm-up frames, rows pinned):

| Measurement | Normal | High |
|---|---|---|
| Frame, dungeon sample, 460 rows, flicker on | 2.8 ms | 2.5 ms |
| Frame, dungeon sample, 460 rows, flicker on, CPU slowed 4x | 10.7 ms | 11.2 ms |
| Frame, generated dungeon, 460 rows, flicker on, CPU slowed 4x | 11.8 ms | 12.3 ms |
| Frame, dungeon sample, 830 rows | 9.5 to 10.2 ms | 9.8 to 10.3 ms |
| Entering first person, first time in a page | 36 to 43 ms | 56 to 84 ms |
| Entering first person, first time in a page, CPU slowed 4x | 134 to 228 ms | 216 to 384 ms |

What the numbers say:

- **Per frame, High costs the same as Normal (high confidence at normal speed, medium when slowed).** Sharper textures cost nothing per frame, and four light samples with torch flicker on add at most about 0.5 ms on the slowed CPU.
- **Entering first person takes longer at High.** The textures are built before the first frame, so on a slow computer there is a pause of up to about 0.4 s before the fade-in starts. Earlier entries in the same page reuse the sprites but rebuild the wall and floor textures. If this pause is noticeable at the table, the textures can be kept between entries, which is a small change.

Decided while building:

- **No new texture art.** The 128 px textures are the 64 px drawings drawn at twice the size, so edges are cleaner and noise is finer, but there is no new detail such as mortar cracks. New art needs a person to judge it, so it waits for the owner.
- **The 2D catalog keeps 64 px sprites.** The object library and its reference screenshot are unchanged.
- **If 128 px textures cannot be made, High falls back to 64 px** for the rest of the page session and writes one console warning. Lighting stays at four samples.
- **Changing detail inside first person rebuilds the level** and keeps the player where they stand.
- **Every reference first-person screenshot now waits for the fade-in to finish.** One local run produced a darker door screenshot, and a slow CI runner could do the same.

Not checked at High: a portcullis opening, stairs between levels, and anything on a real laptop, Retina screen, Safari, Firefox or iPad.

## What was measured

All numbers come from headless Chromium on the owner's desktop at 1440 by 900. Each figure is the median time to draw one frame, taken over 30 frames after 5 warm-up frames. The "4x" column slows the CPU four times through Chrome's throttling. It stands in for a weak laptop, but it is not one.

| Map | Rows x columns | Textures | Light samples per square | Frame, normal CPU | Frame, CPU slowed 4x |
|---|---|---|---|---|---|
| Dungeon sample, 30x30 | 300 x 324 | 64 px | 2 | 1.3 ms | 4.9 ms |
| Dungeon sample | 460 x 496 (today's top step) | 64 px | 2 | 2.8 ms | 12.5 ms |
| Dungeon sample | 540 x 584 | 64 px | 2 | 3.5 ms | 16.5 ms |
| Dungeon sample | 640 x 692 | 64 px | 2 | 5.0 ms | 21.8 ms |
| Dungeon sample | 720 x 778 | 64 px | 2 | 6.4 ms | 28.2 ms |
| Dungeon sample | 830 x 896 (full on-screen size) | 64 px | 2 | 9.0 ms | 38.2 ms |
| Dungeon sample | 460 x 496 | 128 px | 2 | 2.8 ms | 12.7 ms |
| Dungeon sample | 830 x 896 | 128 px | 2 | 9.1 ms | 42.5 ms |
| Village sample (98 standing objects) | 460 x 496 | 64 px / 128 px | 2 | 2.1 / 2.2 ms | 10.6 / 10.1 ms |
| Village sample | 830 x 896 | 64 px / 128 px | 2 | 6.8 / 6.9 ms | 31.6 / 28.0 ms |
| Generated dungeon, 200x200, 21 lights | 460 x 496 | 64 px | 2 / 4 | 2.7 / 2.8 ms | 11.9 / 12.8 ms |

A frame must take under about 16.7 ms for 60 frames a second. The renderer also needs time to copy the picture to the screen, which these numbers leave out, so a budget of about 10 ms for drawing is safer.

What the numbers say, with confidence:

- **Cost follows pixel count (high confidence).** Twice the pixels cost about twice the time. The renderer does a fixed amount of work per pixel, so this is expected.
- **Full resolution fits on a fast desktop (high confidence for this machine).** At 9 ms, the owner's desktop can draw first person at full on-screen size. On the slowed CPU, it can afford about 300 to 460 rows, which is where it sits today.
- **Sharper textures are free per frame (high confidence).** 128 px textures cost the same per frame as 64 px ones. They cost only when entering first person, about 20 ms on the fast CPU and up to 200 ms on the slow one, because each texture is drawn once at the start.
- **Finer lighting is nearly free (medium confidence).** Four light samples per square instead of two added 0.1 ms on the fast CPU and 0.9 ms on the slow one, on a 200x200 level with 21 lights. A level with hundreds of flickering lights was not tested.

Not measured: real laptops, Retina and 4K screens, Safari, Firefox, iPads, and the cost of scaling the picture up on a real graphics card. Each test used one view of each map.

## The five options

### Option 1: higher internal resolution

**What it changes.** The view is drawn smaller than the screen and stretched to fit. At 1440 by 900 the top step, 460 rows, is stretched about 1.8 times, and that stretch is most of the blockiness. High adds steps at 540, 640, 720 rows and the full on-screen height.

**Cost.** Proportional to pixels, as the table shows. Full on-screen height means CSS pixels, not device pixels. A Retina screen has four device pixels per CSS pixel, and drawing all of them would cost about four times as much for little visible gain.

**Effort.** Small to medium. Most of the effort goes into the graceful-degradation logic described below, not into the steps themselves.

**One flaw in today's logic to fix first.** Today the view moves up a step only after 240 frames that each took under 5 ms. On the owner's desktop, the 640-row step costs 5.0 ms, so the view would stop climbing there even though full resolution costs only 9 ms. The plan replaces that fixed threshold with a prediction (see "Graceful degradation" below).

### Option 2: smooth scaling

**What it changes.** The stretched picture is scaled with hard pixel edges today (CSS `image-rendering: pixelated`), which gives a crisp, retro look. Smooth scaling blends neighbouring pixels instead.

**What it looks like (checked by eye, 380 rows at 1440 by 900).** Smooth scaling softens stair-stepped edges a little. At today's stretch of about 2x, the difference is small. It matters more at low steps, where the stretch is larger, and hardly at all once High reaches full resolution.

**Cost.** None to the renderer. The browser does the scaling.

**Effort.** Small: one CSS value, switched by the Detail setting or by its own choice.

**Recommendation.** Keep crisp pixels for Normal. Offer smooth scaling under High, or as a separate "Smooth pixels" choice. This is a matter of taste, so it is listed as an open question below.

### Option 3: sharper textures (128 px instead of 64 px)

**What it changes.** Walls, floors, doors and object sprites are generated in code as 64 by 64 pixel images. At 128 by 128, edges are cleaner and stone, wood and noise are finer.

**Cost.** Nothing per frame. Up to about 0.2 seconds more when entering first person on a slow computer, and about 4 MB more memory for a typical setting's textures (inferred from the texture count, not measured).

**Effort.** Medium. The drawing code mixes two things under one name, `T`: the texture's size in pixels, and the 64-unit grid the shapes are drawn on. For example, a band is drawn at `fillRect(0, 26, T, 2)`. The size `T` appears about 65 times in the renderer. The work separates the two meanings: shapes keep their 64-unit coordinates, and the drawing context is scaled to the texture's real size. The measurement above used exactly that scaling and gave fully covered 128 px textures.

**A limit to be honest about.** Scaling the existing drawings gives cleaner edges and finer grain, but no new detail. Real extra detail, such as mortar cracks or wood grain lines, needs new drawing code for the 128 px case. That code can run only at High, so Normal stays unchanged.

### Option 4: finer lighting

**What it changes.** Light is stored as two samples per square in each direction. Pools of torchlight therefore show visible steps. Four samples per square make those steps half as large.

**Cost.** Under 1 ms per frame on the slow CPU on a 200x200 level, and a slightly slower rebuild of the light when a door opens or closes.

**Effort.** Small. The value `LR` already controls this everywhere it is used.

**A possible later step.** Blending between neighbouring light samples, instead of reading the nearest one, would smooth the pools further. It costs four reads per pixel instead of one and was not measured.

### Option 5: draw first person on the graphics card

**What it changes.** Today every pixel is computed in JavaScript on the CPU. A graphics card can do the same work for every pixel at once. That gives full resolution even on Retina screens, with proper texture filtering at a distance and room for real effects such as shadows. Two routes exist.

**5a: a WebGL2 version of the same renderer, inside phase 1.** The edge-based ray stepping would move into a shader, with the map's edges, floors and light stored as textures. It keeps phase 1's single file and adds no dependency. The software renderer stays as the fallback when WebGL2 is missing or the graphics card resets.
- Effort: large, several weeks of work.
- Size: an estimated 30 to 60 KB, inferred. Phase 1 has about 236 KB left under its 750,000-byte budget.
- Unverified: how WebGL2 behaves in Safari, on iPads, and after a graphics card reset, as described here. These statements are inferred, not checked.

**5b: the phase 2 3D view (React Three Fiber).** This is a real 3D scene with meshes, lights and shadows, and the long-term route on the roadmap. The phase 2 view has walls, doors and walking today, but no textures, sprites or hazards. Bringing it past phase 1 is [issue #54 (stairs travel, cutaway and textures in the R3F view)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/54) and more.
- Effort: largest. It depends on D4 (phase 1 first, or port first). D4 was settled on 2026-12-09 as phase 1 first, so this route waits until the port restarts.

**Testing either route.** CI has no graphics card, so it draws WebGL in software (inferred). That can check that the picture is correct, but not that it is fast. Speed can be checked only on real hardware.

**Recommendation.** Do not start option 5 until options 1 to 4 are in use and D4 is decided. If High at full resolution looks good enough, 5a may never be needed.

**Update, 2026-12-09.** Options 1 to 4 shipped in v0.2.0, and D4 was settled as phase 1 first, so the route is 5a. What remains is the owner's look at High on their own computer. If it is sharp enough, option 5 is not built.

## What Normal and High set

| Option | Normal | High |
|---|---|---|
| 1. Internal resolution | Steps 220, 300, 380, 460 rows; starts at 380. Exactly as today | Adds 540, 640, 720 rows and the full on-screen height in CSS pixels |
| 2. Scaling | Crisp pixels | Crisp or smooth (owner's choice; see open questions) |
| 3. Textures | 64 px, drawn exactly as today | 128 px, the same drawings at twice the size (extra detail passes not yet drawn) |
| 4. Lighting | 2 samples per square | 4 samples per square |
| 5. Graphics card | Not used | Not part of this setting until option 5 is decided |

## Graceful degradation

The design has four layers. Each one makes the picture worse only when the computer cannot keep up.

1. **Measure, do not guess.** On entering first person, the renderer times a few frames at the starting step and jumps to the step that fits the budget. The view already fades in from dark for about a quarter of a second, so most of the measurement happens unseen. The first frames after entering are slow while the browser warms up, so they are thrown away. Hardware hints such as `navigator.deviceMemory` are not used. That property is non-standard, coarse, and available only on secure pages; the editor often runs from a file on disk (checked against MDN). A measurement is more honest than a hint.
2. **Adjust while walking, with a prediction instead of a fixed threshold.**
   - **Steps down:** the view drops a step when the typical frame over the last second exceeds the budget.
   - **Steps up:** the view rises only when the next step's predicted cost, today's cost times the ratio of pixels, fits within three quarters of the budget.
   - **Waits:** after a drop, it does not rise again for five seconds. Each step change rebuilds buffers and visibly changes the picture, so this stops it flipping back and forth.
3. **Say so once.** If High has to settle below what the computer was asked for, a note says so once, for example "High detail lowered to 640 rows to keep it smooth". The top line already shows frames per second.
4. **Fall back when something fails.** If 128 px textures cannot be made, the 64 px ones are used. If the graphics-card route (option 5) loses its context or is missing, the software renderer takes over.

Textures and lighting are not part of the step-down ladder. They cost almost nothing per frame, and changing them mid-walk would rebuild them, which costs more than it saves.

## Where the setting lives

- **In the Help panel,** next to the Reduce motion setting, as "First-person detail: Normal / High".
- **As a preference, not map data.** It is stored in the browser under the key `gridwalk.fpDetail`, following the editor's other `gridwalk.` keys. It is not saved in map files, so the save format needs no new schema version.

## Testing

- **Normal must stay pixel-identical,** so the 14 reference screenshots stay valid. The Normal code path keeps 64 px textures, two light samples and today's steps.
- **Screenshots must not depend on machine speed.** A test hook pins the detail level and turns adaptation off, for example `Raycaster.setDetail("high", { adapt: false, rows: 720 })`. Every script that takes a first-person screenshot uses it. Without this, a fast or slow CI runner would change the picture, which is the same kind of flake fixed in PR #23.
- **New references for High:** two screenshots, the dungeon start and the village, taken from a Linux CI run.
- **The step logic gets its own test.** It is fed made-up frame costs, so drops, rises and the cool-down can be checked without a real slow computer.
- **Option 5 would need a person with real hardware** to check speed, because CI cannot.

## Order of work

| Stage | Contains | Size | Changes reference screenshots? |
|---|---|---|---|
| 1 | Detail setting, test hook, new step logic, High steps (option 1), smooth scaling choice (option 2) | Small to medium | No; adds two High references |
| 2 | 128 px textures with extra detail passes (option 3), four light samples (option 4) | Medium | No; updates the two High references |
| 3 | Graphics-card drawing (option 5), route 5a now that D4 is settled, and only if High is not enough | Large | Yes |

Each stage is one pull request and can be tried at the table before the next one starts.

## Open questions for the owner

1. **Which detail level should be the default?** Answered 2026-12-09: High.
2. **Crisp or smooth pixels at High?** Crisp keeps the retro character. Smooth hides stair-steps on a computer that cannot reach full resolution.
3. **Option 5: route 5a, or neither for now?** D4 settled on 2026-12-09 as phase 1 first, which rules out route 5b for now. Whether 5a is built waits on the owner seeing High at full resolution.

## What is not known

- How any of this looks or performs on a real laptop, a Retina or 4K screen, Safari, Firefox or an iPad. Every number here comes from one desktop in headless Chromium.
- Whether 128 px textures look clearly better before new detail is drawn for them. Scaling the existing drawings only makes edges cleaner and grain finer.
- The exact memory cost of 128 px textures, and the size of option 5a. Both are estimates.
