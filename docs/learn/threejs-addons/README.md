# How the three.js add-ons work, and what each would change in Bird's-eye

Written 2026-12-14. This guide teaches the ideas behind the three.js add-ons that could improve Bird's-eye, the 3D view built from `src/birdseye/`, whose page is `birdseye/index.html`. Each idea comes with a still taken from an interactive comparison page.

- **The interactive page** is [docs/research/2026-12-13-threejs-addons/index.html](../../research/2026-12-13-threejs-addons/index.html). Open it from a clone in a desktop browser, with an internet connection. Drag the round handle to compare the two halves.
- **The research report** is [docs/research/2026-12-13-threejs-addons.md](../../research/2026-12-13-threejs-addons.md). It records the full survey, the packages, the upgrade costs and the sources, as checked on 2026-12-13. This guide does not repeat it; it explains the ideas.

Nothing here is approved or built. The add-ons are a follow-on to the modernization run ([docs/plans/2026-12-13-modernization-run.md](../../plans/2026-12-13-modernization-run.md)), which upgraded three.js first and shipped in 0.7.0.

Confidence marks: **high** means checked in this repo or by running the page. **Medium** means well-established practice that was not measured here. **Low** means judgement.

## The short version

- **Most add-ons are picture filters.** They take the finished frame and change it, so they work the same on any map. (high)
- **Their cost depends on screen size, not map size.** A 4K TV costs more than a laptop; a big map costs the same as a small one. (medium)
- **Some add-ons change the scene instead.** The sky, environment light, moving water, ink lines and labels are objects or materials added to the 3D world. (high)
- **A few add-ons change behaviour, not looks.** Clicking, smooth camera moves and instancing make the view more useful or faster. A still picture cannot show them well. (high)
- **Bird's-eye ran three.js r128 when this guide was written, ran r187 (0.187) from 0.7.0 to 0.10.0, and runs r188 (0.188) now.** Thirteen of the fifteen comparisons worked on r128. Ambient occlusion had only a weaker r128 version, and the pixel look needed the upgrade to r187. (high)
- **A correct effect can still be invisible.** Several comparisons first looked identical on both sides, even though the effect was working. Part 4 explains why and what fixed it. (high)

---

## Part 1. The ideas you need

### 1.1 How a 3D frame becomes a picture

three.js draws a frame in three steps:

1. The **scene** holds everything: meshes (shapes with a material), lights, fog and the background.
2. The **camera** decides what is in view, from where, and with what lens.
3. The **renderer** turns the scene into pixels on a canvas, many times a second.

Each mesh with its material is usually one **draw call**: one job sent to the graphics chip. A frame with thousands of draw calls is slow even if each job is small, because each one has a fixed overhead. (high)

### 1.2 Post-processing: changing the finished picture

**Post-processing** renders the scene into an off-screen picture first, then runs one or more **passes** over it. Each pass reads the previous picture and writes a new one. `EffectComposer` is the add-on that chains the passes together.

A typical chain on the comparison page looks like this:

```mermaid
flowchart TB
    render["<b>RenderPass</b><br/>draws the scene into<br/>a picture, with depth: how<br/>far away each pixel is"]
    effect["<b>Effect pass</b><br/>adds one effect, such as<br/>glow (UnrealBloomPass)<br/>or ambient occlusion<br/>(the GTAOPass add-on)"]
    output["<b>OutputPass</b><br/>converts colours to the<br/>screen's colour space and<br/>applies tone mapping"]
    look["<b>Look pass</b><br/>for example tilt-shift<br/>or colour grading, which<br/>want screen colours"]

    render --> effect --> output --> look
```

Two facts follow from this design:

- **A pass knows only pixels and depth.** It does not know that a pixel belongs to a chest or a wall. So a pass cannot say "outline only the chest" unless it is told which objects to draw again. `OutlinePass` does that. (high)
- **A pass runs once per screen pixel.** Its cost grows with the screen's size and the number of passes, not with the number of objects. (medium)

### 1.3 Three kinds of add-on

| Kind | How it works | Comparisons in this guide |
|---|---|---|
| Picture effects | A pass over the finished frame | Bloom, colour grading, ambient occlusion, highlight outline, tilt-shift, depth of field, pixel and halftone looks |
| Scene changes | New objects or materials in the 3D world | Sky, moving water and lava, environment light, ink lines, floating labels |
| Behaviour and speed | Code that reacts to the pointer, moves the camera or draws less often | Clicking on objects, smooth camera moves, one draw for many copies |

### 1.4 Colour, light units and tone mapping

Three settings change how the same scene looks. They are the main reason the r187 upgrade changes Bird's-eye's look before any add-on is added. (high, from the three.js migration notes summarised in the report)

- **Colour management** (default since r152). Colours are mixed in linear light, then converted for the screen. Old colours look lighter or more washed out until they are retuned.
- **Physical light units** (since r155). Light strength follows real units, so old intensity numbers are wrong and every light needs retuning.
- **Tone mapping** squeezes very bright values into what a screen can show. The sky add-on produces values far brighter than white, so its comparison switches on ACES tone mapping. Without it, the sky burns to white.

### 1.5 r128 versus r187

When this guide was written, Bird's-eye loaded three.js r128 from a public server. Since 0.7.0 it runs three.js from npm, bundled into the page: r187 at first, and r188 now. Every add-on on the comparison page exists in r187. The badge next to each title says whether it also exists in r128.

- **Works on r128 today:** bloom, sky, colour grading, moving water, environment light, labels, clicking, outlines, tilt-shift, depth of field, ink lines, smooth camera moves and instancing. (high: the files exist in r128; the wide-line files for the ink comparison were checked on jsDelivr on 2026-12-14)
- **Needs the upgrade:** `GTAOPass` (steadier ambient occlusion) and `RenderPixelatedPass` (the pixel look). The r128 alternatives, `SAOPass` and `SSAOPass`, shimmer more while the camera moves. (high)

The comparison page runs on r187 with physical light units, so its left half is close to today's Bird's-eye but not identical. (high)

### 1.6 Draw calls and instancing

`InstancedMesh` draws many copies of one shape in a single draw call. Each copy gets its own position, size and turn. Trees, crates, barrels and pillars are good candidates because a map repeats them many times. (high)

On the comparison page's forest, the separate version needed **2,613 draw calls** for one frame, and the instanced version needed **4**. Both drew the same 1,800 trees. The separate count is below 3,600 parts because three.js skips trees outside the camera's view. (high, measured 2026-12-14 in headless Chromium)

---

## Part 2. The fifteen comparisons

Each still shows the same camera twice. The left half has no add-on, and the right half has the add-on switched on. Each entry links its report item ("A3" and similar) in the [research report](../../research/2026-12-13-threejs-addons.md) and its backlog row where one exists.

### Atmosphere for the table

#### Glow on light sources (`UnrealBloomPass`, report item A3)

![Bloom: without and with](images/bloom.jpg)

**What to look for:** the braziers, torches, crystal, portal and lava throw a soft haze instead of looking like coloured plastic.

**How it works:** the pass keeps only pixels brighter than a threshold, blurs them several times at lower resolutions, and adds the blur back. Only bright things glow, so the threshold is the important knob. (high)

**Fits:** beside [#98 (Bird's-eye lighting and atmosphere)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/98).

#### Sky and time of day (`Sky`, report item A6)

![Sky: without and with](images/sky.jpg)

**What to look for:** a flat blue backdrop becomes a sky with a sun. The page's slider moves the sun from noon to a red dawn, and the sunlight colour follows.

**How it works:** `Sky` is a huge sphere whose shader computes how sunlight scatters in air. It is a scene change, not a pass. It needs tone mapping, as section 1.4 explains. (high)

**Fits:** pairs with #98 (lighting and atmosphere). Invisible from straight above, so it matters most at low camera angles.

#### Colour grading per setting (`ColorCorrectionShader` and `VignetteShader`, report item A14)

![Colour grading: without and with](images/grade.jpg)

**What to look for:** the whole picture shifts toward a mood. The still shows "Crypt"; the page also has Tavern, Swamp and Lair. The vignette darkens the edges.

**How it works:** a cheap pass multiplies, raises and offsets the red, green and blue channels. A lookup-table grade (`LUTPass`) is more flexible, but its table would have to be generated in code under the art-in-code rule. (high)

**Fits:** a new idea, with no backlog row yet.

#### Moving water and lava (scrolling materials, report item A9)

![Water: without and with](images/water.jpg)

![Lava: without and with](images/water-lava.jpg)

**What to look for:** flat blue tiles become rippling water that catches the light, and the lava crawls and pulses. The difference is larger live, because the surfaces move.

**How it works:** no add-on is needed. A **normal map**, a texture that tilts the surface's light response pixel by pixel, scrolls slowly across the water. The page draws that map in code from a sum of sine waves. The lava scrolls a glowing texture. `Water.js` adds real reflections but renders the scene again for each reflective surface. (high)

**Fits:** #98 (lighting and atmosphere), its moving water and lava item. Moving surfaces must hold still under the browser's Reduce motion setting.

### Readable prep for the DM

#### Ambient occlusion (`GTAOPass`, report items A4 and B1)

![Ambient occlusion: without and with](images/ao.jpg)

![Ambient occlusion: the darkening on its own](images/ao-only.jpg)

**What to look for:** corners, wall bases, the gaps between crates and the ground around pillars darken. Rooms stop looking like boxes floating in light. The second still shows only the darkening.

**How it works:** for each pixel, the pass looks at the depth of nearby pixels. If nearby surfaces crowd around it, less ambient light would reach it, so the pass darkens it. It only knows what is on screen, so a hidden object casts no occlusion. (high)

**Turned up on purpose:** the still uses strength 1.6, above the natural 1, so the effect is easy to see. A real setting would sit nearer 1. (high)

**Fits:** #98 (lighting and atmosphere), its first checkbox. `GTAOPass` needs the upgrade.

#### Environment light (`RoomEnvironment`, report item A5)

![Environment light: without and with](images/env.jpg)

**What to look for:** metal, polished stone and wood stop looking alike. Brass and iron pick up a sheen, and shadowed sides keep soft light instead of going flat grey.

**How it works:** `RoomEnvironment` builds a small lit room in code, and `PMREMGenerator` turns it into a blurred light map once, when the view opens. Every standard material then reflects that light according to its metalness and roughness. (high)

**Fits:** #98 (lighting and atmosphere), its optional last item. Almost free once built.

#### Floating labels (`CSS2DRenderer`, report item A7)

![Labels: without and with](images/labels.jpg)

**What to look for:** names, lock DCs, trap DCs and where stairs and portals lead float over the 3D view.

**How it works:** each label is an ordinary page element. On every frame, `CSS2DRenderer` projects a 3D point to the screen and moves the element there. Labels stay sharp and searchable, but hundreds of them would slow the page. (high)

**Fits:** complements [#100 (plan-to-3D lift)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/100). A toggle would keep secrets off the players' TV. The data already exists in schema v2.

#### Clicking on objects (`Raycaster`, report item A11)

![Clicking: without and with](images/pick.jpg)

**What to look for:** pointing at an object outlines it and shows what the map knows about it. The still shows the lava channel's note. Live, the right half points at objects in turn until you move the pointer.

**How it works:** a **raycaster** shoots an invisible line from the camera through the pointer and returns the first mesh it hits. The code then walks up to the object that owns that mesh and reads its notes. It is part of core three.js. (high)

**Fits:** a new idea that labels, outlines, door clicks and camera moves build on.

#### Highlight through walls (`OutlinePass`, report item A8)

![Outline: without and with](images/outline.jpg)

**What to look for:** the chest and anvil sit behind the side-room wall. Their hidden parts glow blue, and visible objects glow gold.

**How it works:** the pass draws the chosen objects again into a mask, compares that mask with the scene's depth, and draws one edge colour where they are visible and another where they are hidden. Each outlined object costs extra drawing, so it suits a handful of objects, not all of them. (high)

**Fits:** hover and selection, with clicking and labels. It is the wrong tool for the ink look below.

### Photo and diorama mode

#### Tilt-shift miniature (`HorizontalTiltShiftShader` and `VerticalTiltShiftShader`, report item A1)

![Tilt-shift: without and with](images/tilt.jpg)

**What to look for:** the room looks like a tabletop model photographed close up. The middle stays sharp and the top and bottom blur.

**How it works:** two cheap passes blur across and then down. The blur grows with distance from a focus line, which imitates a real lens's shallow focus. The page runs the pair twice for a smoother blur. (high)

**Fits:** [#101 (photo and diorama mode)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/101). The cheapest big effect.

#### Depth of field (`BokehPass`, report item A2)

![Depth of field: without and with](images/dof.jpg)

**What to look for:** the camera stands behind a brazier and a pillar, focused on the altar. The brazier and pillar soften, and the altar stays sharp.

**How it works:** unlike tilt-shift, the pass reads each pixel's real distance and blurs it by how far it sits from the focus distance. The aperture setting controls how quickly the blur grows. (high)

**Fits:** #101 (photo and diorama mode), for stills. It would tire the eye during live orbiting.

#### Smooth camera moves (eased moves; `camera-controls` package, report item A12)

![Camera moves: the left half has already cut, the right half is still gliding](images/glide.jpg)

**What to look for:** this one only shows in motion. The still is one frame from a flight to the portal. The left half has already cut to the end, and the right half is still on its way. Live, a short tour plays by itself.

**How it works:** the code moves the camera from its start to its end over 1.8 seconds, with an **easing curve** that starts slow, speeds up, and slows again. The `camera-controls` package adds inertia, saved views and limits. Under Reduce motion, the move becomes a cut. (high)

**Fits:** #100 (plan-to-3D lift) and a guided-tour idea.

### Other looks

#### Ink lines on every edge (`EdgesGeometry` and `LineMaterial`, backlog #99)

![Ink lines: without and with](images/ink.jpg)

**What to look for:** dark lines along every sharp edge, and a ruled grid on the floor, like the Parchment style of the 2D map.

**How it works:** `EdgesGeometry` finds the edges where faces meet at a sharp angle, once per model. Plain WebGL lines are always one pixel wide, which looked faint. So the page draws them with the `LineMaterial` add-on, which allows any width; 3 pixels here. (high)

**Fits:** [#99 (ink-outline mode to match Parchment)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/99).

#### Pixel and halftone looks (`RenderPixelatedPass` and `HalftonePass`, report item A10)

![Pixel look: without and with](images/styles-pixel.jpg)

![Halftone look: without and with](images/styles-halftone.jpg)

**What to look for:** the pixel look matches Walk's chunky retro style. The halftone look gives a comic-print feel.

**How it works:** the pixel pass renders at low resolution and enlarges the result without smoothing, then darkens edges it finds from depth and surface direction. The halftone pass replaces each small cell with a dot sized by its brightness. (high)

**A finding:** on a dark dungeon, the halftone dots lose most of the light, as the still shows. Halftone would need a lighter palette or a paper background to work. (high, from the still)

**Fits:** a sibling of #99 (ink-outline mode). Taste-dependent: worth one prototype round. `RenderPixelatedPass` needs the upgrade.

### Speed on big maps

#### One draw for many copies (`InstancedMesh`, report item B5)

![Instancing: each draw call painted its own colour](images/instancing.jpg)

**What to look for:** with normal colours, the two halves look the same, which is the point. The still uses the page's "Colour each draw" view, which paints every draw call its own colour. The left half is confetti: one colour per tree part. The right half has two colours: one for all trunks and one for all crowns.

**How it works:** see section 1.6. The left half needed 2,613 draw calls for this frame, and the right half needed 4. (high, measured)

**Fits:** the speed limit on [#50 (a model for every catalog type)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/50).

---

## Part 3. How the comparison page is built

This part is for whoever edits the page next.

- **Two composers, one camera.** For each comparison, the page builds a "before" `EffectComposer` and an "after" one. Each renders into an off-screen picture. A small shader then shows the before picture left of the split and the after picture right of it. (high)
- **One record per comparison.** The `DEMOS` list in the page's script holds one object per comparison. Its fields: `cam` (start camera), `after` (passes to add), `side` (scene changes for one half), `update` (per-frame work), `leave` (undo the scene changes), `controls` (sliders and buttons), and the four card texts. (high)
- **Scene changes need `side`.** A pass belongs to one composer, but the scene is shared. A comparison that changes the scene, such as the sky or the water, switches the change on for the after half and off for the before half on every frame. (high)
- **A test hook.** `window.__addons` exposes `select(id)`, `setSplit(0..1)`, the list of ids, and `ready`. `setSplit(1)` shows only the before view and `setSplit(0)` only the after view, which is how the stills were captured. (high)

To add a comparison, add one record to `DEMOS`, then capture its stills the same way.

## Part 4. Lessons from building the page

The first version looked complete but was not. The owner noticed that several comparisons showed little difference. Measuring each pair, by capturing the full before and after views and counting changed pixels, confirmed it: seven comparisons changed less than 6% of the picture. (high)

The weak comparisons failed in three different ways:

1. **The effect was correct but subtle.** Ambient occlusion only darkens where surfaces nearly touch, so at natural strength it was barely visible. The fix was a strength slider and a camera near clutter, with a clear note that the strength is raised.
2. **The camera hid the point.** Depth of field needs something close to the camera, and the outline needs something behind a wall. Moving the camera fixed both.
3. **The effect is motion or speed, not a picture.** Clicking, camera moves and instancing cannot show in a frozen split. The fixes were to let each one play by itself or switch to a debug view: pointing at objects in turn, a self-running tour, and one colour per draw call.

Two cautions about measuring:

- **A pixel count misjudges small, important changes.** An outline covers 2% of the picture and is still obvious. Look at the stills as well as the numbers.
- **Capture both halves from the same moment for anything that moves.** The before and after views were captured 0.3 seconds apart. For the self-running camera tour, the two captures came from different stops, so its measured difference was meaningless. Its still above is one frame at the 50/50 split instead.

Gotchas met while building the page on r187 (high, all hit and fixed):

- `PCFSoftShadowMap` is gone; three.js warns and falls back. The page uses `PCFShadowMap`.
- `Object.assign(mesh, { rotation })` throws, because `rotation` cannot be replaced. Set `mesh.rotation.x` instead.
- `GTAOPass` in r186 and later uses a new distance model; its old `distanceExponent` setting is deprecated.
- Plain WebGL lines are one pixel wide on every platform. Use `LineMaterial` for anything thicker.

## Glossary

- **Pass:** one step that reads a picture and writes a changed picture.
- **Draw call:** one job sent to the graphics chip, usually one mesh with one material.
- **Depth:** how far each pixel is from the camera. Several passes read it.
- **Normal map:** a texture that tilts how each pixel of a surface responds to light, without changing its shape.
- **Tone mapping:** squeezing very bright values into the range a screen can show.
- **Raycaster:** code that finds what an invisible line from the camera hits.
- **r128, r187:** three.js release numbers. Bird's-eye used r128 until 0.7.0, then r187, and uses r188 now.

## What is verified and what is not

- **Verified (high):** all fifteen comparisons render without console errors in Playwright's Chromium with software rendering. The stills in `images/` were captured from the page on 2026-12-14. The draw-call counts were measured in that run.
- **Not verified:** nobody has opened the page on a real graphics card with a real mouse. Frame cost on a laptop was not measured for any add-on, so every cost statement is medium confidence at best.
- **Not the real Bird's-eye:** the room is a mock-up built for the page. Real Bird's-eye maps, settings and lights would look different, and the page uses r187's light units.
- **Not approved:** no add-on is approved or scheduled. They follow the modernization run's three.js upgrade.
