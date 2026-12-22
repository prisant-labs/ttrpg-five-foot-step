# Reference: packages, tools and techniques for 3D objects

Written 2026-12-10 for Five Foot Step. This is a learning reference: for each package, tool or technique, it says what it is, how it works, what it would let the project do, and whether it fits the project today. The detailed evidence, with every fact marked verified or unverified, is in [package-research.md](../../research/2026-12-10-3d-objects/package-research.md). The interactive page [index.html](index.html) shows most of these ideas live.

## Where each item can be used

The project has three places where 3D matters, and they accept different things.

| Place | What it is | What it accepts |
|---|---|---|
| **Bird's-eye, first built as the 3D Spike** (`src/birdseye/`) | The bird's-eye and walk viewer behind the editor's Bird's-eye button | three.js 0.187 (r187) from npm, bundled by Vite into the page, with no request to another origin. Add-ons come as ES modules. This guide was written when the viewer ran r128, so the lines below that say 'the r128 Spike' describe that older state |
| **The phase 1 walkthrough** (`src/editor/raycaster.ts`, `src/editor/fp-render.ts`) | The first-person view inside the editor | No runtime packages: it draws on a canvas. The bundle limits in `size-budget.json` apply. Only techniques fit here |
| **The phase 2 app** | Vite, React, TypeScript and React Three Fiber | Retired in R1.3 F4 (retire the React app). The lines below that say 'phase 2 only' describe a plan that no longer exists |

Confidence: high. The three constraints come from `AGENTS.md` and from reading the Spike's code.

## Terms

| Term | Meaning |
|---|---|
| **npm package** | A reusable piece of JavaScript published on npmjs.com and installed with `npm install`. "npm" is the installer; what it installs are packages |
| **Library** | Code your program calls, such as three.js. Most libraries are distributed as npm packages |
| **Tool** | A program you run while making things, such as Blender or the glTF Transform command line. It does not ship inside the product |
| **Technique** | A way of doing something, with no code to install, such as directional sprites |
| **ES module** | The modern way JavaScript files import each other (`import x from "y"`). Newer three.js add-ons come only in this form, so the r128 Spike cannot use them without changes |
| **Draw call** | One request from the program to the graphics card to draw a mesh. Fewer draw calls means smoother frames |
| **CC0** | A public-domain dedication: anyone may use, change and redistribute the work, with no credit required. Compatible with the project's AGPL license |

## Libraries

### three.js

- **What it is.** The JavaScript library that draws 3D scenes in the browser with WebGL. The 3D Spike is built on it.
- **How it works.** You make a *scene*, put *meshes* in it (a shape plus a material), add lights and a camera, and ask a *renderer* to draw. Every frame it redraws what changed.
- **Versions.** The Spike pins r128, from April 2021. The latest is r187, from 2026-10-30. The r128 build is 603,445 bytes minified, about 149 KB compressed for download. A current build is about 800 KB in two files.
- **What r128 already gives the project, with no upgrade:**
  - **Shape tools:** `LatheGeometry` (spin a profile), `ExtrudeGeometry` (give an outline depth), `TubeGeometry` (a pipe along a curve), plus box, cylinder, cone, sphere and torus.
  - **`RoundedBoxGeometry`**, as an add-on script.
  - **`InstancedMesh`**, which draws many copies of one mesh in a single draw call. It suits forests and crowds of identical props.
  - **`BufferGeometryUtils.mergeBufferGeometries`**, which joins many parts into one mesh so that a model costs one draw call. The function was renamed `mergeGeometries` in r151.
  - **`MeshToonMaterial`** for a banded cartoon look, and the `flatShading` option for a faceted low-poly look.
  - **`GLTFLoader`**, which loads glTF model files, as an add-on script.
  - **`SSAOPass` and `SAOPass`**, screen-space ambient occlusion: a post-process that darkens corners and creases. They need the `EffectComposer` scripts and cost frame time.
- **What r128 lacks:** `CapsuleGeometry` (added in r139; a lathe can make one), `GTAOPass`, a better ambient-occlusion pass (added in r160), and every add-on newer than r147 (the old non-module scripts were removed in r148).
- **Fits:** the Spike, yes. The phase 1 walkthrough, no: the library alone is most of the size budget. Phase 2, yes, already installed.
- **License:** MIT.

### three-bvh-csg (and three-mesh-bvh)

- **What it is.** Constructive solid geometry for three.js: it makes new shapes by subtracting, adding or intersecting solids.
- **How it works.** It sorts each mesh's triangles into a search tree (three-mesh-bvh, a "bounding volume hierarchy"), finds where the two shapes' triangles cross, and builds the new surface. Inputs must be watertight.
- **What it would let us do.** Doorways and arches cut into walls, wells and pipes with real holes, windows in towers, and crenellations on battlements.
- **Fits:** not the r128 Spike. It needs three.js r179 or later and ES modules, and its own README calls it experimental. It fits phase 2, or an offline step that bakes shapes ahead of time.
- **Version and license:** 0.0.19, MIT.

### @react-three/fiber and @react-three/drei

- **What they are.** React Three Fiber (R3F) lets you write a three.js scene as React components. Drei is a large toolbox of ready-made R3F components.
- **What drei would give the project for objects:**
  - `useGLTF` loads a model file in one line.
  - `Instances` draws many copies cheaply.
  - `ContactShadows` puts a soft shadow under objects, cheaply.
  - `AccumulativeShadows` builds soft shadows over several frames, then costs nothing.
  - `Outlines` draws an ink outline round a mesh.
- **Fits:** phase 2 only. They need React 19 and three.js r159 or later. Phase 2 already uses R3F.
- **Versions and licenses:** R3F 9.8.2 and drei 10.7.9, both MIT.

### postprocessing and N8AO

- **What they are.** postprocessing (by the pmndrs group) runs screen effects such as bloom and antialiasing efficiently. N8AO is a high-quality ambient-occlusion effect, the soft darkening where objects meet.
- **What they would give the project.** The "grounded" look that makes objects feel heavy and real, more convincingly than a fake shadow patch.
- **Fits:** phase 2 only. Both need a modern three.js and ES modules.
- **Versions and licenses:** postprocessing 6.39.6 (Zlib). N8AO 2.1.1 (ISC on npm, CC0 in its repository; both are compatible).

## File formats and file tools

### glTF (.gltf and .glb)

- **What it is.** The standard file format for 3D models on the web, from the Khronos Group. It is often called "the JPEG of 3D".
- **How it works.** A `.gltf` file is text (JSON) that lists meshes, materials, textures, animations and how they fit together, with the raw data in side files. A `.glb` file packs all of it into one binary file, which is easier to host.
- **What it would let us do.** Show models made by artists, from free packs or from the DM's own collection.

### glTF Transform

- **What it is.** A command-line tool and library for editing and shrinking glTF files.
- **What it does:**
  - `optimize` applies everything at once.
  - `resize` shrinks textures.
  - `simplify` removes triangles.
  - `draco` and `meshopt` compress geometry.
  - `inspect` and `validate` check a file.
- **What it would let us do.** Shrink a 9.6 MB model to a few hundred KB before anyone loads it, and check imported files.
- **Fits:** it is a build-time tool, so it never ships. Draco and Meshopt output need decoder scripts, which exist for r128.
- **Version and license:** 4.5.1, MIT.

### gltfjsx

- **What it is.** A tool that turns a glTF file into a React Three Fiber component, optionally compressing it.
- **Fits:** phase 2 only. It has had no release since November 2024.
- **License:** MIT.

## Programs for making models

| Program | What it is | License and terms | Notes |
|---|---|---|---|
| **Blender** | The free, full 3D modelling, texturing and animation suite | GPL for the program; what you make is yours | Exports glTF out of the box (File > Export > glTF 2.0). The usual tool for preparing any model file |
| **Blockbench** | A simple editor for low-poly models with pixel-art textures | GPL-3.0 for the program; models are yours | Its chunky style would suit the walkthrough. glTF export not verified |
| **MagicaVoxel** | A free editor for voxel (3D pixel) models | Free for any project; the program may not be redistributed | Voxel models suit a retro look and directional sprites. No direct glTF export: convert through Blender. OBJ export not verified |

## Free model sources

| Source | License | Can the project bundle it? | Individual files on a CDN? |
|---|---|---|---|
| **KayKit** (Kay Lousberg): Dungeon Remastered, 200+ props; Furniture Bits and others | CC0, read in each repository's `LICENSE.txt` | Yes, if rule 1 changes | **Yes.** Official GitHub repositories. Example: the chest is 81,412 bytes and the large barrel 44,292 bytes. The learning page loads both from jsDelivr, pinned to commit `b0ca9bd` |
| **Kenney** (kenney.nl): Fantasy Town (160), Graveyard (90), Furniture (140), Castle (75), Mini Dungeon (30) | CC0, read on the support page | Yes, if rule 1 changes | No. Zip downloads only |
| **Quaternius** | **No longer CC0.** The Quaternius Asset License v1.0 (2026-08-28) forbids redistributing the assets themselves | **No.** An AGPL repository redistributes its files, which conflicts. This is a reading of the license, not legal advice | No official repository |
| **Khronos glTF Sample Assets** | CC0 for models such as the Lantern | Yes, but they are test models, not a game set | Yes. The Lantern is 9.6 MB because of four large textures |

Two cautions apply to every source. First, packs from different artists clash in style, so pick one source. Second, a model file is not "art made in code", so rule 1 in `AGENTS.md` would need the owner to change it. The object-art report already discusses this for 2D art: [docs/research/2026-12-10-object-art-options.md](../../research/2026-12-10-object-art-options.md).

## Techniques (no package needed)

### Lathe, extrude, rounded box and composite models

- **What they are.** Ways to build a model from a few numbers in code. A lathe spins a profile; an extrude pushes an outline out to a depth; a rounded box softens a block's edges; a composite joins several parts.
- **Fits:** the r128 Spike, today. This is the core of a draft build plan, which moves to `docs/plans/` once the owner approves it.

### Drawn textures

- **What it is.** Code draws wood grain, stone blocks or iron speckle onto a small canvas, and the canvas is wrapped onto a shape as its surface. The Spike already does this for floors and walls.
- **Fits:** everywhere, including the walkthrough, which already draws its textures this way.

### Contact shadows and ink outlines

- **Contact shadow:** a soft dark patch drawn under an object, faking the shadow where it touches the ground. It is nearly free.
- **Ink outline (the "inverted hull"):** draw a slightly larger, inside-out, dark copy of the mesh behind it. Only its rim shows, as an outline. This matches the 2D map's inked look.
- **Fits:** the r128 Spike, today. The learning page's section 4 shows both.

### Billboards (the walkthrough today)

- **What it is.** One flat picture per object, standing upright and turned to face the player.
- **How the walkthrough draws them.** The raycaster keeps one wall distance per screen column (a "depth buffer"). It draws each sprite column by column, far to near, and skips a column where a wall is nearer. This is the standard method in Lode's raycasting tutorial.

### Directional sprites (Doom's approach)

- **What it is.** Each object has pictures from 8 directions. The engine picks the one nearest the angle between the player and the object's facing.
- **How Doom stores them.** Each picture is named with a rotation digit from 1 to 8. A mirrored picture can serve two angles, so 5 images can cover all 8. (The naming details come from secondary sources.)
- **What it would let us do.** Objects in the walkthrough show their sides and backs.
- **Fits:** the phase 1 walkthrough, but only if code draws the views. Stored as pictures, 8 views at 64 pixels measured about 34 KB per object on the learning page, about 3.6 MB for all standing objects, which is five times the editor's budget. Drawn by hand in code, they would cost roughly 8 times today's 20 KB of sprite code (an estimate). Drawn at start-up from the code-built model recipes by a small triangle drawer, they would cost about the recipes' own size; that drawer is unproven. The report compares the three routes.

### Voxel sprites (the Build engine's approach)

- **What it is.** Blood and Shadow Warrior, built on Ken Silverman's Build engine, could replace a flat sprite with a small 3D block model stored as columns of voxels (the KVX format).
- **What it would let us do.** True 3D objects in a raycaster without triangles, in a chunky pixel-art style.
- **Fits:** possible in the walkthrough, but it is a new renderer path and a large job.

### Meshes inside the raycaster

- **What it is.** Draw a small triangle model into the raycaster's picture, checking each pixel against the wall depth for its column. Also keep a small depth array for the model itself, so the model's own parts overlap correctly.
- **Fits:** the phase 1 walkthrough, in principle. The tutorial documents the column test for sprites. Extending it to meshes is reasoning, not a documented recipe. It must keep `npm run fp-ab` pixel-identical at Normal detail.

### Impostors and octahedral impostors

- **What they are.** An impostor is a picture standing in for a 3D model, made from that model. An octahedral impostor stores pictures from many directions in one sheet and blends the nearest three, so the object seems to turn smoothly. Games use it for distant trees.
- **Fits:** an advanced form of directional sprites. Two three.js versions exist (both MIT, neither tested). Probably more than this project needs.

## What to use first

If decision 1 on the learning page goes to "better models in code", the first step needs no new packages at all: three.js r128 plus four of its own add-on scripts (`RoundedBoxGeometry`, `BufferGeometryUtils`, and later `GLTFLoader` if model files are ever allowed). Everything that needs a newer three.js belongs to phase 2. Confidence: high on the versions and the add-on files (checked at the CDN), medium on the recommendation.
