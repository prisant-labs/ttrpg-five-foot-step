# three.js add-ons and packages for Five Foot Step

Research date: 2026-12-13. This report asks which three.js add-ons and other packages could improve immersion, image quality, speed or features. For each candidate it says what a DM would see, which objects, floors and views it touches, what it costs, and how sure the claim is.

Confidence marks: **high** means checked at the source in this session (npm registry, jsDelivr file requests, Context7 docs, or this repo's code). **Medium** means taken from a package's own description or from earlier research in this repo, without running it. **Low** means my inference.

Nothing in this report was run in a browser. Every frame-time cost below is an estimate.

## Short answer

- The biggest decision is not an add-on. Bird's-eye loads three.js r128 (April 2021) as a plain script from a CDN. Most newer add-ons need r187 loaded as ES modules. (high)
- Map and Walk cannot use any of this. The phase 1 editor allows no dependencies, and Walk is a raycaster written by hand, not a three.js scene. (high)
- Fourteen useful additions already work on r128 with no upgrade. They include tilt-shift, bloom, a code-built sky, environment light, floating labels, ambient occlusion, colour grading, clicking on objects, smooth camera moves and even VR. (high that the files exist; medium on how good they look here)
- The upgrade adds steadier ambient occlusion, a faster effect chain, a path-traced photo mode, pixel-exact clicking and smarter instancing. It costs a colour and lighting re-tune and a rewrite of the page's shadow workaround. (high on the costs; medium on the benefits)
- Recommendation: decide the version when [#98 (Bird's-eye lighting and atmosphere)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/98) self-hosts three.js. That pull request is already planned and is the cheapest moment to change version. (medium)

## Where add-ons can go

| Part of the tool | Can it use packages? | Why |
|---|---|---|
| Map view (phase 1 editor, Canvas 2D) | No | `AGENTS.md` forbids a build step, a framework or an outside request in the single-file editor. |
| Walk (phase 1 first person) | No | Same rule. Walk is the software raycaster in `legacy/05-raycaster.js`, so three.js add-ons do not apply to it. |
| Bird's-eye (`prototypes/spike3d/index.html`) | Yes | It runs on the website only, inside the editor or in its own tab, and it does not count against the editor's 1,500,000-byte budget. |
| Phase 2 app (`src/`, React Three Fiber) | Yes, but paused | Decision D4 in `docs/TRANSITION.md` (phase 1 first) pauses phase 2 work. |

Bird's-eye has three views today: the orbit overview, a cutaway that shows the chosen level and the levels under it, and levels laid side by side. It also has its own walk mode with pointer lock, and a "New tab" button for a second screen. (high, read from the page)

### Who sees Bird's-eye

The audience changes what an effect is worth.

- **The DM during prep** looks at Bird's-eye to check that a map reads well in 3D. Readability effects matter most here: ambient occlusion, outlines and labels.
- **Players at the table** can see Bird's-eye on a TV through the New tab button. Atmosphere effects matter most here: glow, moving water, sky and tilt-shift. They turn a map reveal into a moment.
- **Players after the session** could receive a picture of the map. Photo-quality effects matter here: depth of field, path tracing and tilt-shift.

### What Bird's-eye already has

These are shipped, so this report does not propose them again. (high, read from the page and `CHANGELOG.md`)

- Soft contact shadows under objects, toggled with the O key. The page calls these `ao`, but they are decals, not screen-space ambient occlusion.
- Embers above fires and dust motes in the light, toggled with the P key. They freeze under Reduce motion.
- Flame flicker on light sources.
- Glowing lava (an emissive material, not a moving surface).
- Real models for most catalog objects, built in batches under #50 (a model for every catalog type). Repeated parts are batched, so crowded maps stay under the draw-call limit.
- A sun with 2048-pixel soft shadows, and six pooled point lights. Two of them cast shadows.

## Group A: works on r128 today, with no upgrade

Each file below was confirmed with an HTTP request to `cdn.jsdelivr.net/npm/three@0.128.0/examples/js/...`, which returned 200. (high) Each loads as a `<script>` tag after `three.min.js`. Most also need one or more shader files, such as `CopyShader.js`, `SAOShader.js` or `BokehShader.js`. This report does not list every dependency. A12 (camera moves) and A13 (VR) are ES modules, which still work on r128 through `<script type="module">`. Issue #98 plans to serve three.js from the site, so these files would be served from the site with it.

Most entries here are post-processing passes. They need `EffectComposer.js`, `RenderPass.js` and `ShaderPass.js` from the same folder. When the composer draws, the renderer's built-in antialiasing no longer reaches the screen, so `SMAAPass` or `FXAAShader` usually goes back on at the end. (low: inferred from how r128's composer works, not tested here)

### A1. Tilt-shift: the miniature diorama look

**Files:** `shaders/HorizontalTiltShiftShader.js`, `shaders/VerticalTiltShiftShader.js`.

**What it does:** It blurs bands above and below a focus line and leaves the middle sharp. Our eyes read that blur as a real miniature photographed close up.

**What the DM sees:** The whole map looks like a painted tabletop model. A town such as the Millbrook Market sample map looks like a model village. A keep looks like a dollhouse, and the blur hides the far edges of the map.

**Where it applies:**
- The orbit overview and the side-by-side levels, where the camera looks down at an angle.
- It is a poor fit in walk mode, where the blur would hide the corridor ahead.

**Quality and impact:** This is the cheapest effect with the biggest "wow" at the table. It is two short full-screen shader passes with no per-object work. (medium) The 2026-12 roadmap research said it found "no vetted example" of tilt-shift, but three.js has shipped these shaders since before r128. (high)

**Fits:** [#101 (photo and diorama mode)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/101). A slider can move the focus line to the room being revealed.

### A2. Depth of field for photo mode

**File:** `postprocessing/BokehPass.js`.

**What it does:** It blurs by distance from a chosen focus point, like a camera lens.

**What the DM sees:** In photo mode, the DM can focus on the throne, the altar or the boss marker and let the rest of the room soften. The picture looks taken, not rendered.

**Where it applies:** Photo mode only. It costs more than tilt-shift and would tire the eye during live orbiting. (medium)

**Quality and impact:** Strong for handouts such as "this is the room you just entered", posted to the group chat after a session. It is weak for live use.

**Fits:** #101 (photo and diorama mode).

### A3. Bloom: light sources that glow

**File:** `postprocessing/UnrealBloomPass.js` (needs `shaders/LuminosityHighPassShader.js`).

**What it does:** Bright pixels bleed a soft halo into their surroundings.

**What the DM sees:** Fire and magic stop looking like coloured plastic. A brazier throws a warm haze, a portal pulses violet, crystals look lit from inside, and a lava river looks hot.

**Objects that benefit:** All 17 light sources in the page's `LIGHTS` table: torch, brazier, campfire, lantern, forge, lava, portal, fireplace, shrine, crystal, mushrooms, fire, glyph, candles, street lamp, bonfire and chandelier. (high, read from the page) Embers and the hand light in walk mode also gain a glow.

**Settings that benefit most:** dark ones. Dungeon, caves, crypts and night maps contrast strongly with their light sources.

**Quality and impact:** This is a large atmosphere gain for the TV at the table. The risk is a washed-out look. "Selective bloom", where only emissive things glow, keeps the floors crisp but needs a second render pass. (medium)

**Cost:** Several blur passes at reduced resolution. It is moderate on an integrated-graphics laptop, and it should have a toggle like O and P. (low)

**Fits:** no backlog row yet. It belongs beside #98 (lighting and atmosphere).

### A4. Screen-space ambient occlusion

**Files:** `postprocessing/SAOPass.js` or `postprocessing/SSAOPass.js`. (GTAO, the better version, needs the upgrade; see B1, GTAOPass or N8AO.)

**What it does:** It darkens places where surfaces meet or crowd together: wall bases, room corners, under tables, between crates and around pillars.

**What the DM sees:** Rooms stop looking like boxes floating in light. Wall height reads at a glance, so the DM can tell a low wall from a deep pit when looking straight down. Cluttered rooms read as cluttered, not flat.

**Objects and features that benefit:**
- Every wall and door edge, and pillars, statues and obelisks.
- Furniture against walls, such as the bookshelf, wardrobe, bunk bed and counter.
- Stacks and clusters: crates, barrels, sacks and ore piles.
- Recesses: pits, chasms, stairs down and the collapsing floor.
- Generated caves, whose irregular walls gain depth.

**Quality and impact:** This is a large readability gain for the DM during prep. It complements the existing contact-shadow decals, which only sit under objects. (medium)

**Cost:** SAO is noticeably expensive and can shimmer while the camera moves. Running it at half resolution with a toggle is the usual answer. (medium, from earlier research) If it shimmers too much, that is the strongest single argument for the upgrade.

**Fits:** #98 (lighting and atmosphere), whose first checkbox is ambient occlusion.

### A5. Code-built environment light

**File:** `environments/RoomEnvironment.js`.

**What it does:** It builds a small lit room in code and turns it into an environment map. Every `MeshStandardMaterial` then picks up soft, directional fill light and faint reflections. It needs no image files.

**What the DM sees:** Metal, stone and wood start to look different from each other. The anvil, armour stand, cannon, anchor and iron doors pick up a sheen, and marble floors look polished. Shadowed sides of objects stop going flat grey.

**Where it applies:** Every model, because they all use `MeshStandardMaterial`. (high: the page creates four of them) The variety only shows if materials get distinct `metalness` and `roughness` values. That is a small art pass. (low)

**Quality and impact:** This is a medium, broad quality gain at almost no frame cost. The map is computed once when the view opens. (medium) It suits the art rule (decision D11, art drawn in code), because the environment is code too.

**Fits:** #98's optional last item ("soft image lighting, an environment built in code").

### A6. Sky dome with time of day

**File:** `objects/Sky.js`.

**What it does:** It draws a physically based sky, with sun height, haze and colour, and needs no image.

**What the DM sees:** Outdoor maps get a real sky instead of a flat background. Moving the sun turns the same market into noon, golden dusk or a red sunrise. With the existing sun light following it, shadows lengthen to match.

**Where it applies:** Settings that have a sky. Bird's-eye's per-setting look table already gives each setting a flat `sky` colour, or `null` for indoor settings such as the dungeon and the ship's hold. (high, read from the page) The sky dome would replace that flat colour where it is set. Walk's ambience code has a matching open-sky flag, `lv.sky`, for outdoor levels.

**Quality and impact:** Strong mood control for the table: "you arrive at dusk". It is most visible in walk mode and low orbit angles, and invisible in a straight-down view. (medium)

**Cost:** One large sphere with a shader. It is cheap. (medium)

**Fits:** no backlog row yet. It pairs naturally with #98 (lighting and atmosphere).

### A7. Floating labels

**File:** `renderers/CSS2DRenderer.js`.

**What it does:** It pins ordinary HTML elements to 3D positions. The text stays sharp at any zoom, follows the camera and can be styled with the editor's CSS.

**What the DM sees:**
- Object labels from the map, such as "Captain's chest" or "Sealed crypt".
- Where each connector leads: "Stairs down to the Cellars", from the connector's linked level.
- Lock state and trap DC on doors and traps, for the DM's eyes only.
- Cell notes, the text a DM can attach to any square.
- Level names floating beside each level in the side-by-side view.

**Data it uses:** `MapObject.props.label`, `locked`, `trapDC` and `linkedLevelId`, and `Cell.note`, all already in schema v2. (high, read from `docs/SCHEMA.md`) It needs no schema change.

**Quality and impact:** This is a feature, not polish. Bird's-eye becomes a prep tool that answers "what is this?" without going back to the Map view. A DM toggle and a players toggle would keep secrets off the TV, as the Player copy option already does for PNG export. (low on the design; high on the data)

**Cost:** Labels are DOM elements, so hundreds of them would slow the page. Show only the current level's labels, or only on hover. (medium)

**Fits:** a new idea. It complements [#100 (plan-to-3D lift)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/100), because the 2D map's labels could carry over into 3D.

### A8. Outline highlight for hover and selection

**File:** `postprocessing/OutlinePass.js`.

**What it does:** It draws a glowing outline around the objects in a list (`selectedObjects`). Parts hidden behind walls get their own outline colour (`hiddenEdgeColor`). (high, read from the r128 source)

**What the DM sees:** Pointing at a chest outlines it. A DM could highlight "everything the players can interact with", or show a trap's outline through the wall it hides behind.

**What it is not:** It is not the ink-on-every-edge look that [#99 (ink-outline mode to match Parchment)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/99) wants. For that, core `EdgesGeometry` (lines along sharp edges) or an inverted hull (a black, slightly larger back-facing copy of each model) is the right tool. Both are in r128 core. (medium)

**Cost:** Each outlined object is drawn a few extra times. That is fine for a handful of objects, and poor for everything at once. (medium)

**Fits:** hover and selection, together with A7 (floating labels) and A11 (clicking).

### A9. Water and reflective floors

**Files:** `objects/Water.js` (ocean style), `objects/Water2.js` (flowing, with refraction), `objects/Reflector.js` (a mirror plane).

**What it does:** It draws rippling, reflective water that mirrors the walls, lights and sky.

**What the DM sees:** Water stops looking like blue tiles. Torches reflect in a flooded crypt, a harbour shimmers, and an ice floor mirrors the room above it.

**Floors and objects that would use it:**
- Floors: water, shallows, swamp and ice. (high, from `TERRAINS` in `legacy/01-model.js`)
- Hazards: deep water, acid pool, quicksand and thin ice.
- Objects: fountain, well, trough and basin.

**Constraints:**
- Both water files need normal-map textures. `Water2.js` loads two JPG files from a fixed path when none are given. (high, read from the r128 source) Under D11 (art drawn in code), those maps would have to be generated in code from noise. That is feasible.
- Each reflective surface renders the scene again from a mirrored camera. On a map with many separate water cells this is expensive. (medium)

**Recommendation:** a small scrolling-noise shader of our own probably serves better. It would give ripples, a highlight and moving lava from one material, with no reflection pass. The reflective versions are worth keeping only for photo mode. (low)

**Fits:** #98 (moving water and lava).

### A10. Stylised looks

**Files:** `postprocessing/HalftonePass.js` (a comic-print dot pattern). Also `RenderPixelatedPass.js`, which needs the upgrade.

**What the DM sees:** Alternative render styles. Halftone suits a printed-handout feel. A pixelated look would match the chunky retro style of Walk, so moving from Bird's-eye to Walk would feel like one game. (low)

**Quality and impact:** Taste-dependent. These are worth one prototype round, not a commitment. (low)

**Fits:** a sibling of #99 (ink-outline mode), as a "Bird's-eye style" choice mirroring the 2D map's Tactical, Parchment and Painted styles.

### A11. Clicking and hovering on objects, with no package

**What it uses:** core `THREE.Raycaster`, which r128 has, aimed at the floor plane of the level on screen. The hit point gives a cell, and a cell lookup like the editor's `objectAt` (in `legacy/01-model.js`) gives the topmost object there. (high that both exist) The Bird's-eye page does not load the editor's core, so the lookup would be copied or rewritten in the page. (medium)

**What the DM sees:**
- Pointing at an object shows its label, lock state, trap DC or destination, with A7 (floating labels) and A8 (outline highlight).
- Clicking a door in the overview opens or closes it, as walk mode's E key does.
- Clicking a room flies the camera into it, with A12 (camera moves).
- Clicking a connector, such as stairs or a trapdoor, jumps to the level it leads to.

**Quality and impact:** This is the step that turns Bird's-eye from something to look at into something to use. It is cheap, because it never touches the model meshes. Its one weakness is tall objects seen at an angle, which B3 (pixel-exact clicking) fixes after the upgrade. (medium)

**Fits:** a new idea that several others depend on.

### A12. Smooth camera moves: camera-controls

**Package:** `camera-controls` 3.1.2 (MIT). It accepts three.js 0.126.1 or later. (high) Its ES-module file has no `import` statements. It receives three.js through `CameraControls.install({ THREE })` instead. (high, read from `dist/camera-controls.module.js`) So it loads on the r128 page from a `<script type="module">` with no import map.

**What it does:** It gives eased camera moves between saved views, and orbit, dolly and truck controls with inertia. (medium)

**What the DM sees:**
- [#100 (plan-to-3D lift)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/100): the camera glides from straight down to an angled view while the plan rises into walls.
- Clicking a room flies into it, with A11 (clicking).
- A scripted fly-through of the whole dungeon for the table TV, as the opening shot of a session.
- Saved viewpoints, such as "the throne room from the doorway", that the DM can jump between while narrating.

**Note:** the page's own orbit code already works, and a hand-written ease is a few lines. This package earns its place only if several of the moves above are wanted. (low)

### A13. VR walk-through

**Add-on:** `examples/jsm/webxr/VRButton.js` exists at r128 and has no `import` statements. (high: requested from jsDelivr and read) It needs a `<script type="module">` but no upgrade. The renderer's WebXR support, `renderer.xr`, is in r128 core. (medium: from memory, not checked in the r128 source)

**What the DM sees:** A DM with a Meta Quest opens the Bird's-eye tab in the headset browser and stands inside the dungeon at true scale. Players could take turns looking around the room they are about to enter. The earlier roadmap research found full VR support in the Quest browser and none on iPhone Safari. (medium, from `docs/research/2026-12-roadmap-research.md`)

**Impact:** a moonshot. It is spectacular for the few who own a headset and irrelevant to everyone else. Walk mode's controls and the point-light shadow workaround would both need testing in a headset, which renders every frame twice. (low)

### A14. Colour grading and vignette per setting

**Files:** `shaders/VignetteShader.js`, `shaders/ColorCorrectionShader.js` and `postprocessing/LUTPass.js`. All three exist at r128. (high: requested from jsDelivr)

**What it does:** It tints and shapes the whole image after drawing. Colour correction shifts the balance of red, green and blue, and a vignette darkens the edges of the frame. A lookup table (LUT) can remap every colour to a film-like grade.

**What the DM sees:** each setting gets its own mood without new art.
- A crypt grades cold and blue-grey.
- A tavern grades warm and amber.
- A swamp grades sickly green.
- A dragon's lair, one of the nine settings planned in [#96 (nine new settings)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/96), grades smoky red.

The vignette pulls the players' eyes to the centre of the TV.

**Constraints:** lookup tables are usually loaded from `.cube` files. Under D11 (art drawn in code), the table would be generated in code, which is feasible. Simple colour correction needs no table at all. (low)

**Cost:** one full-screen pass, which is cheap. (medium)

**Fits:** a new idea. The page's per-setting look table already holds `fog` and `amb` (ambient light) values per setting, so a grade would sit naturally beside them. (high, read from the page)

## The upgrade decision: r128 to r187

### How it would work

r187 ships as ES modules (`three.module.min.js` plus `three.core.min.js`), and its add-ons live in `examples/jsm`. (high: requested from jsDelivr) A page can load them with a `<script type="importmap">` that maps `three` and `three/addons/` to files served beside the page. That needs no bundler and no build step. (high)

The last release with plain-script add-ons was r147. (high, from `docs/research/2026-12-10-3d-objects/package-research.md`) Staying on r128 therefore freezes every add-on at its 2021 version.

### What it costs

Each item is visible in the current page or the three.js migration guide.

1. **Colours shift.** r152 replaced `outputEncoding = sRGBEncoding` with `outputColorSpace` and turned colour management on by default. (high, Context7: three.js migration guide) Every hand-picked colour in `HAZ_TINT`, `LIGHTS` and the models may need checking against the 2D icons.
2. **Lights need retuning.** r155 set `useLegacyLights` to `false` by default and deprecated it. That switched light intensity to physical units. A later release removed the old mode entirely. (high: three.js migration guide, the 154 → 155 entry) The sun, hemisphere light, fill light, six pooled point lights and the hand light all need new values.
3. **The shadow workaround needs a rewrite.** The page overrides `renderer.shadowMap.render` to switch shadow casters between the sun pass and the point-light passes. It does this because r128 culls point-light shadows per whole batched mesh. (high, read from the page) That override uses renderer internals and will probably break. Newer releases may cull differently and not need it, but that is a hypothesis to test. (low)
4. **The speed checks need re-measuring.** The draw-call limits set during the model batches (the M1 and M2 limits in recent commits) and the reference screenshots would all shift.
5. **The download is bigger.** About 800 KB of uncompressed three.js, against 603 KB for r128. (medium, measured in the earlier package research)

A realistic estimate is one to two days with Claude Code, plus a visual check by the owner. (low)

### When to do it

Issue #98 already lists "three.js r128 is served beside the page instead of from the CDN" as a separate first pull request that "draws every frame exactly as before". Choosing r187 at that point turns that pull request from a copy into a migration. It would no longer draw every frame exactly as before, so it would need before and after screenshots and an owner look. (medium)

Do the upgrade only if Group B is wanted. If the goal is anything in Group A, r128 is enough, including clicking, camera moves and VR.

## Group B: unlocked by the upgrade to r187

Versions, licenses and required three.js versions were read from the npm registry on 2026-12-13. (high) All licenses below are compatible with AGPL-3.0-or-later.

### B1. Better ambient occlusion: GTAOPass or N8AO

**Packages:** `GTAOPass` (in three.js since r160), or `n8ao` 2.1.1 (ISC). N8AO works with the `postprocessing` library.

**What it gives over SAO (A4):** steadier shading while the camera orbits, with less shimmer and crawling. N8AO's own description puts "temporal stability and artist control" first. (medium) The DM-visible benefits are those of A4, without the distraction while moving.

**Impact:** medium to high for the table TV, where the camera moves a lot. It is the most likely reason to upgrade. (low)

### B2. One effect chain: the `postprocessing` library

**Package:** `postprocessing` 6.39.6 (Zlib license). It requires three.js 0.168 up to, but not including, 0.188. (high)

**What it does:** It merges several effects (bloom, depth of field, vignette, colour grading, antialiasing) into as few full-screen passes as possible. (medium) Stacking three.js's own passes costs one pass per effect.

**What the DM sees:** bloom (A3, glow), tilt-shift (A1, miniature look), depth of field (A2) and colour grading (A14) together at a better frame rate. three.js already has its own vignette, colour-correction and lookup-table passes (A14), so the gain here is speed and a larger, actively maintained set of effects, not new kinds of effect. (medium)

**Caveat:** the required version range stops below r188. A future three.js upgrade would wait for a `postprocessing` release. (high)

### B3. Pixel-exact clicking: three-mesh-bvh

**Package:** `three-mesh-bvh` 0.10.1 (MIT). It requires three.js 0.159 or later. (high)

**What it does:** It builds a spatial index over each mesh, so finding the exact triangle under the pointer takes microseconds instead of testing every triangle. (medium)

**What it adds over A11 (clicking without a package):** A11 finds the floor cell under the pointer. Seen at an angle, pointing at the top of a tall statue hits the floor behind it, so A11 picks the wrong cell. Exact picking against the models fixes that. Bird's-eye batches models into large merged meshes (high, from `CHANGELOG.md`), so exact picking without an index would test every triangle of a whole batch. (medium)

**Impact:** an optimisation whose need is unmeasured. Build A11 first, and add this only if mis-picks on tall objects annoy the owner in play. (low)

### B4. Photo-real stills: three-gpu-pathtracer

**Package:** `three-gpu-pathtracer` 0.0.31 (MIT). It requires three.js 0.187 or later and `three-mesh-bvh` 0.10.1 or later. Its React peer dependencies are optional. (high)

**What it does:** It traces light the way a film renderer does, over many frames, so the image sharpens while the DM waits. It produces real soft shadows, light bouncing off coloured walls, and glowing materials that light their surroundings. (medium) Its API is `setScene(scene, camera)` once, then `renderSample()` every frame. It supports only `MeshStandardMaterial` and `MeshPhysicalMaterial`. (high, Context7: package docs) Bird's-eye's models already use `MeshStandardMaterial`. (high)

**What the DM sees:** A "Take photo" button in photo mode. After a few seconds of refining, the room looks like a rendered miniature, with torchlight warming the stone and a portal casting violet onto the floor. It suits handouts, session recaps and the project's own screenshots.

**Instanced and batched models:** the tracer's source reads each copy's own position and colour from `InstancedMesh` and `BatchedMesh`, so batched props would appear in the photo. (high for the WebGPU code path, Context7: package source; not checked for the WebGL path) Emissive materials are supported as lights. (high, Context7: README)

**Which renderer it needs:** the package's README now lists "The project requires WebGPU" under its gotchas, and its instructions point to a `WebGPUPathTracer` used with three's `WebGPURenderer`. The type declarations still include a `WebGLPathTracer` for `WebGLRenderer`. (high, Context7) Whether the current release still supports the WebGL path must be checked before planning on it. If it does not, photo mode would create a second, WebGPU renderer just for the photo. (medium)

**Limits:** It is far too slow for live orbiting. It is a still-image tool. Version 0.0.x means the API may change. (high on the version; medium on the rest) Particles and the custom shaders would not appear in the photo.

**Fits:** #101 (photo and diorama mode), as an experimental tier above A1 (tilt-shift) and A2 (depth of field).

### B5. Smarter instancing: @three.ez/instanced-mesh

**Package:** `@three.ez/instanced-mesh` 0.3.16 (MIT). It requires three.js 0.159 or later. (high)

**What it does:** It extends instanced meshes with per-copy frustum culling, levels of detail and sorting. (medium, from the package description) Today the page turns culling back on for whole batches, because r128's `InstancedMesh` switches it off. (high, from `CHANGELOG.md`)

**What the DM sees:** smoother orbiting on large outdoor maps, such as a forest with hundreds of trees, or a town. With levels of detail, distant trees could use simpler shapes and keep the speed limit on bigger maps. This is invisible when it works, which is the point. (medium)

**Fits:** the speed limit on the model batches of [#50 (a model for every catalog type)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/50).

### B6. Newer three.js features (no extra package)

- **BatchedMesh:** many different models in one draw call. It could replace part of the hand-written batching. (medium)
- **WebGPU renderer:** a later option with an automatic WebGL 2 fallback. Its shaders must be written in TSL, and `ShaderMaterial` does not run on it. (medium, from the roadmap research) It is not worth it yet.
- **`RenderPixelatedPass`:** the retro style from A10 (stylised looks). (high that the file exists at r187 and not at r128)

## Developer tools (either version)

- **`stats-gl`** 4.2.3 (MIT): an on-screen panel of frame time and GPU time. It would make the speed limit work visible while tuning effects. (high on the version; medium on the features)
- **`lil-gui`** 0.21.0 (MIT): a slider panel for tuning bloom strength, AO radius, fog density or sun angle during a prototype round. The owner could adjust them live. r187 also ships a copy under `three/addons/libs/`. (high)

Both would be hidden behind a URL flag such as `?debug`, so DMs never see them. (low)

## Phase 2 only (paused by D4)

- `@react-three/drei` offers ready-made `ContactShadows`, `AccumulativeShadows`, `Outlines`, `Instances` and `Environment`. (medium, from the earlier package research)
- `@react-three/postprocessing` wraps B2 for React.
- `three-custom-shader-material` (it lists React Three Fiber as a peer) extends standard materials with custom shader code.
- `@takram/three-clouds` makes volumetric clouds. It lists React Three Fiber and `@react-three/postprocessing` as peers. (high on the peers)

None of these should start until the owner reopens phase 2.

## Not recommended

| Candidate | Why not |
|---|---|
| `GLTFLoader` with free model packs (KayKit, Kenney) | The packs are CC0, but decision D11 keeps object art drawn in code. Loading model files would also add outside requests or committed binary assets. |
| `realism-effects` | Last published 2023-05-12, so it is effectively unmaintained. (high) |
| Gaussian splats (Spark) | The scenes would come from captured files, not from code. The roadmap research already ruled it a moonshot. |
| Physics (Rapier) | Doors already swing as tweens, and dice belong to a virtual tabletop, not this tool. |
| `Lensflare` | It looks dated and fights the miniature look. (low) |
| `troika-three-text` (3D text) | CSS2D labels (A7) are simpler and sharper for this use. Troika also had a WebGPU problem per the roadmap research. (medium) |

## Bundles by goal

Each bundle is a coherent pull request or two. They are ordered by value for the effort. (low: a judgement)

1. **"The reveal" (for the table TV), on r128.** Bloom (A3), tilt-shift (A1), sky with time of day (A6), colour grading per setting (A14) and a scrolling water and lava shader (A9). Every item toggles, and moving effects respect Reduce motion.
2. **"Readable prep" (for the DM), on r128.** Environment light (A5), screen-space AO (A4), clicking on objects (A11), floating labels (A7) and hover outlines (A8).
3. **"Guided tour", on r128.** Smooth camera moves (A12) with saved viewpoints and a fly-through, which also serves #100 (plan-to-3D lift).
4. **"Photo mode", where r128 suffices and r187 adds the top tier.** Tilt-shift and depth of field (A1, A2), with the path tracer (B4) as an experimental "best quality" button after the upgrade.
5. **"Upgrade and steady".** The r187 migration, then GTAO or N8AO (B1), the `postprocessing` chain (B2) and smarter instancing (B5). Pixel-exact clicking (B3) only if A11's floor-level clicking mis-picks in play.
6. **"Moonshot", on r128.** VR (A13).

## What was verified and what was not

**Verified this session:**
- Every r128 and r187 add-on file named above exists, including the composer files, `Reflector.js`, `SSAOPass.js`, `LuminosityHighPassShader.js`, `VignetteShader.js`, `ColorCorrectionShader.js` and `LUTPass.js`. Each was requested from jsDelivr. At r128, GTAOPass, OutputPass, lil-gui and RenderPixelatedPass returned 404, and so did the plain-script paths for MapControls and VRButton. The module path `examples/jsm/webxr/VRButton.js` exists at r128 and has no imports.
- `camera-controls`' module build has no imports and takes three.js through `CameraControls.install`.
- npm versions, licenses and required three.js versions for every package named.
- The three.js migration facts on colour space (r152) and light units (r155), from the migration guide.
- The `three-gpu-pathtracer` API, material support, instancing support and README note on WebGPU, through Context7.
- Bird's-eye's current renderer settings, lights, effects and modes, from `prototypes/spike3d/index.html`.
- The water add-ons' normal-map needs and `OutlinePass`'s selection list, from the r128 source.

**Not verified:**
- No add-on was run in the Bird's-eye page, in any browser or on any graphics card.
- Every frame-time cost is an estimate. CI draws WebGL in software, so it can check that a picture is right but not that it is fast.
- Whether the shadow workaround is still needed on r187.
- Whether `three-gpu-pathtracer`'s current release still supports the WebGL renderer.
- That `renderer.xr` is present in r128 core (from memory).
- How each effect looks with this project's colours. That needs a prototype round with screenshots, as the project's design reviews already do.
- File sizes from jsDelivr were compressed transfer sizes, so this report does not quote them.

## Sources

- This repo: `prototypes/spike3d/index.html`, `docs/SCHEMA.md`, `docs/FIRST-PERSON.md`, `legacy/01-model.js`, `CHANGELOG.md`, `docs/BACKLOG.md`.
- Earlier research: `docs/research/2026-12-10-3d-objects/package-research.md` and `docs/research/2026-12-roadmap-research.md` (Tracks C and D).
- npm registry entries for every package named, read 2026-12-13.
- jsDelivr file requests for `three@0.128.0` and `three@0.187.0`, made 2026-12-13.
- three.js migration guide: https://github.com/mrdoob/three.js/wiki/Migration-Guide
- three-gpu-pathtracer: https://github.com/gkjohnson/three-gpu-pathtracer
- Issues: #50, #98, #99, #100 and #101 in `prisant-labs/ttrpg-five-foot-step`.
