# Package and asset research for 3D objects in Five Foot Step

Research date: 2026-12-10. Every fact is marked VERIFIED (read at the primary source, or measured directly by fetching the file or the npm and GitHub APIs) or UNVERIFIED (remembered or only seen in a search-result snippet). The project license is AGPL-3.0-or-later, so every bundled asset must be CC0, CC BY, MIT, ISC, BSD, Apache-2.0 or similar. Non-commercial terms are not acceptable.

## Short answers

- The best CDN-loadable low-poly CC0 model found is KayKit Dungeon Remastered, `barrel_large.gltf.glb`, 44,292 bytes, CC0 (VERIFIED, details in item 8).
- Quaternius no longer publishes under CC0. Its assets are under a custom "Quaternius Asset License v1.0" that forbids redistributing the assets themselves, which conflicts with putting raw files in an AGPL repository (VERIFIED).
- three.js r128 can load glTF files as a global script, because r128 still ships `examples/js/loaders/GLTFLoader.js`. Everything newer than r147 is ES-module-only (VERIFIED).
- The Khronos Lantern model is CC0 but is 9,564,264 bytes in its GLB form. It is too large for a casual demo (VERIFIED).

## 1. three.js

What it is: a JavaScript library that draws 3D scenes with WebGL. Your viewer loads r128 as a global script from cdnjs.

- Latest release: r187, published 2026-10-30 (npm `three` 0.187.0, GitHub release r187). VERIFIED. Source: npm registry, GitHub releases API. Earlier releases: r186 on 2026-09-24, r185 on 2026-07-01.
- r128 was published 2021-04-23. VERIFIED (npm registry time field).
- Size of the core build. The r128 `three.min.js` on cdnjs is 603,445 bytes uncompressed and about 149,000 bytes gzipped. VERIFIED (measured by download). For comparison, the current ES-module build is split: `three.module.min.js` is 392,177 bytes and `three.core.min.js` is 422,062 bytes (both VERIFIED by HTTP HEAD on jsDelivr), so a current build is roughly 800 KB before gzip.
- Geometry classes. All of these are present in the r128 global build, checked by searching the downloaded `three.js` file: BoxGeometry, CylinderGeometry, LatheGeometry, ExtrudeGeometry, TubeGeometry, InstancedMesh, MeshToonMaterial. VERIFIED. They are also present in the current `src/geometries` folder.
- CapsuleGeometry: not in r128 (zero matches in the r128 build). The file does not exist in npm `three@0.138.0` and does exist in `three@0.139.0`, so it was added in r139. VERIFIED by fetching both versions from jsDelivr. Because r128 lacks it, a capsule must be built another way (for example a LatheGeometry profile) in the r128 viewer.
- RoundedBoxGeometry add-on: exists as `examples/jsm/geometries/RoundedBoxGeometry.js` in the current repo, and also as the non-module `examples/js/geometries/RoundedBoxGeometry.js` in r128 (HTTP 200 for both). VERIFIED. It is not part of the core `three.min.js`; it is a separate script tag.
- BufferGeometryUtils: `mergeBufferGeometries` was renamed `mergeGeometries` in the r150 to r151 migration (and `mergeBufferAttributes` became `mergeAttributes`). VERIFIED in the migration guide. In r128 the old name applies, and the global-script file `examples/js/utils/BufferGeometryUtils.js` exists (HTTP 200). Merging many static meshes into one geometry reduces draw calls.
- InstancedMesh: draws many copies of one mesh in a single draw call. Present in r128. VERIFIED. Since r151 its bounding sphere must be recomputed after moving instances.
- MeshToonMaterial: gives stepped, cartoon-style shading. Present in r128. VERIFIED.
- flatShading: a material option (`flatShading: true`) that makes each triangle face shade as one flat colour, which gives a faceted look. The property appears in the r128 build. VERIFIED.
- Removal of the non-module `examples/js` folder: removed in the r147 to r148 migration, so r147 is the last release that has it and r148 is the first without it. VERIFIED (migration guide text: "The `examples/js` directory has been removed", and jsDelivr returns 200 for `three@0.147.0/examples/js/loaders/GLTFLoader.js` and 404 for `three@0.148.0`). After that, add-ons such as GLTFLoader are available only as ES modules in `examples/jsm`.
- GLTFLoader: loads `.gltf` and `.glb` files into a three.js scene. For r128 as a global script use `https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js` (the file is 96,550 bytes; the same path also hosts `DRACOLoader.js`, and `examples/js/libs/meshopt_decoder.js` exists). VERIFIED by HTTP status.
- Ambient occlusion passes: `SSAOPass` and `SAOPass` exist as global-script files in r128 (`examples/js/postprocessing/`). `GTAOPass` does not exist in r128, and it first appears in r160 (404 in 0.159.0, 200 in 0.160.0). VERIFIED. All of these need the `EffectComposer` scripts and add noticeable cost per frame.
- Works with r128 as a global script? The core classes and the examples/js add-ons above: yes. Anything from r148 onward: no, it needs ES modules (an import map or a bundler).

Sources: npm registry for three, https://github.com/mrdoob/three.js/releases, https://github.com/mrdoob/three.js/wiki/Migration-Guide, https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.js

## 2. three-mesh-bvh and three-bvh-csg

What CSG means: Constructive Solid Geometry builds a new shape by adding, subtracting or intersecting solid shapes (for example a box with a cylinder cut out of it to make a doorway or arch). VERIFIED (three-bvh-csg README).

- three-mesh-bvh: a Bounding Volume Hierarchy library that speeds up raycasting and spatial queries on three.js meshes. Version 0.10.1, published 2026-12-09, MIT, peer dependency `three >= 0.159.0`. VERIFIED (npm, README).
- three-bvh-csg: a CSG implementation built on three-mesh-bvh. The README calls it "experimental, in progress" and says all input geometry must be two-manifold (watertight). Version 0.0.19, published 2026-11-24, MIT, peer dependencies `three >=0.179.0` and `three-mesh-bvh >=0.9.11`. VERIFIED (npm, GitHub API). Older 0.0.10 to 0.0.17 required `three >=0.151.0`.
- Works with r128 global script? No. The minimum three.js is r179 (current releases), and the packages are ES modules, so they need an import map or a bundler. For the r128 viewer, build shapes from primitives instead, or bake CSG results offline.

Sources: https://github.com/gkjohnson/three-bvh-csg, https://github.com/gkjohnson/three-mesh-bvh, https://registry.npmjs.org/three-bvh-csg

## 3. @react-three/fiber and @react-three/drei

- @react-three/fiber (R3F): a React renderer for three.js. You describe the scene as JSX components instead of imperative code. Version 9.8.2, published 2026-10-14, MIT, peer dependencies `react >=19 <19.4` and `three >=0.156`. VERIFIED (npm).
- @react-three/drei: a collection of ready-made helpers for R3F. Version 10.7.9, published 2026-09-25, MIT, peers `react ^19`, `three >=0.159`, `@react-three/fiber ^9`. VERIFIED (npm).
- Helpers relevant to models (VERIFIED at https://drei.docs.pmnd.rs, except where noted):
  - `useGLTF`: loads glTF through GLTFLoader. Draco decoding is on by default and fetches the decoder from a Google CDN unless you set `useGLTF.setDecoderPath`. Meshopt is on by default. `useGLTF.preload(url)` loads ahead of time.
  - `Instances`: a declarative wrapper over InstancedMesh, so many copies draw in one call.
  - `ContactShadows`: a cheap soft shadow on the ground under objects. `frames={1}` renders it once for static scenes.
  - `AccumulativeShadows`: a ground plane that builds up soft shadows across several frames, then costs nothing more once finished. Paired with `RandomizedLight`.
  - `Outlines`: draws an outline around a parent mesh using the inverted-hull method (a slightly larger back-facing copy).
  - Also listed in the README index: `Clone`, `Center`, `Bounds`, `Environment`, `Edges`. VERIFIED as names only.
- Works with r128 global script? No. These need React 19, a bundler and three >= r159. They fit the paused Phase 2 app, not the Phase 1 single-file editor.

Sources: https://registry.npmjs.org/@react-three/fiber, https://registry.npmjs.org/@react-three/drei, https://drei.docs.pmnd.rs

## 4. glTF format (Khronos)

glTF is a royalty-free format for transmitting 3D scenes and models, described by Khronos as "the JPEG of 3D". A `.gltf` file is JSON describing scenes, nodes, cameras, meshes, buffers, materials, textures, skins and animations; the geometry and images live in separate `.bin` and image files. A `.glb` file packs the JSON, the binary buffers and the images into one binary file, which is easier to host. glTF 2.0 is ISO/IEC 12113:2022. A glTF 2.1 draft is on GitHub. VERIFIED (khronos.org/gltf).

Source: https://www.khronos.org/gltf/

## 5. glTF Transform and gltfjsx

- glTF Transform (Don McCurdy): a JavaScript and TypeScript SDK for reading, editing and writing glTF 2.0, with a command-line tool. Packages: `@gltf-transform/core`, `extensions`, `functions` and `cli`. MIT. Latest npm version 4.5.1, published 2026-09-28. VERIFIED (GitHub README, npm).
- CLI install: `npm install --global @gltf-transform/cli` (needs Node LTS; the `sharp` image library sometimes needs extra install steps). VERIFIED.
- CLI commands (VERIFIED, https://gltf-transform.dev/cli): `optimize` applies all optimizations at once; `draco` compresses geometry with Draco; `meshopt` compresses geometry and animation with Meshopt; `resize` shrinks PNG or JPEG textures; `simplify` reduces vertex count; `webp` recompresses textures; `etc1s` and `uastc` produce KTX2 Basis textures; also `dedup`, `prune`, `weld`, `instance`, `merge`, `join`, `palette`, `center`, `inspect`, `validate`.
- Works with r128 as a global script? It is a build-time tool, so the runtime question is about its output. Draco output needs `DRACOLoader` plus decoder files, which exist for r128 under `examples/js`. Meshopt output needs `meshopt_decoder.js`, also present for r128. Both are VERIFIED to exist by HTTP status, but I did not test a compressed model in an r128 page (UNVERIFIED in practice). For tiny models (under 150 KB) compression is not needed.
- gltfjsx (pmndrs): a command-line tool that converts a glTF file into a React Three Fiber JSX component. `--transform` makes a compressed copy (Draco, WebP textures resized to 1024, dedup, instancing, prune) using glTF Transform, and the page claims 70 to 90 percent size reduction. `--types` adds TypeScript, `--instance` and `--instanceall` create instances. MIT. Latest npm version 6.5.3, published 2024-11-04, and the repo has had no pushes since 2024-11-04. VERIFIED. It needs React and R3F, so it fits Phase 2 only.

Sources: https://github.com/donmccurdy/glTF-Transform, https://gltf-transform.dev/cli, https://github.com/pmndrs/gltfjsx, https://registry.npmjs.org/gltfjsx

## 6. postprocessing and N8AO

- postprocessing (pmndrs): an effects library for three.js (bloom, SSAO-style effects, antialiasing, and so on) that merges many effects into few passes. Version 6.39.6, published 2026-11-01, license Zlib (permissive, compatible with AGPL), peer `three >= 0.168.0 < 0.188.0`. VERIFIED (npm, GitHub API).
- N8AO: "an efficient and visually pleasing implementation of SSAO with an emphasis on temporal stability and artist control". Screen-space ambient occlusion darkens crevices and corners to give depth. Version 2.1.1, published 2026-12-05. VERIFIED (npm, README). The npm package and package.json say ISC, while the GitHub repository's LICENSE file is CC0-1.0. VERIFIED both; the conflict is harmless because both are AGPL-compatible, but cite whichever you bundle. The built file `dist/N8AO.js` is 299,085 bytes. VERIFIED (HTTP HEAD on jsDelivr).
- Works with r128 global script? No. N8AO is imported as an ES module (`import {N8AOPass} from "n8ao"`), and its npm peer range is `three >=0.137` with `postprocessing >=6.30.0`. It needs a modern three.js plus an import map or bundler.

Sources: https://github.com/N8python/n8ao, https://github.com/pmndrs/postprocessing, https://registry.npmjs.org/n8ao

## 7. Authoring tools

- Blender: free, open-source 3D suite under the GPL. The GPL covers the program, not what you make with it; Blender's own manual and license text say your artwork, including `.blend` files, is yours to license as you like. The glTF 2.0 importer and exporter (`.glb` and `.gltf`) is an add-on that ships with Blender and is enabled by default, under File > Import/Export > glTF 2.0. Latest tag seen on GitHub: v5.3.1. The license statements were read from search-result excerpts of blender.org and docs.blender.org because those sites returned 403 to direct fetches, so treat them as VERIFIED at snippet level only. Sources: https://docs.blender.org/manual/en/latest/getting_started/about/license.html, https://docs.blender.org/manual/en/latest/addons/import_export/scene_gltf2.html
- MagicaVoxel (ephtracy): a free voxel art editor and path-traced renderer for Windows and macOS. The official page says: "Free to use for any project. Credits to the software are appreciated. Selling or distributing the software (original or modified) in other packages are disallowed." Current version on the page: 0.99.7.2 (beta, dated 7/12/2025). VERIFIED (https://ephtracy.github.io/mv_main.html). Models you make with it are yours to use. Export formats: its own `.vox`, and `.obj`/`.ply` mesh exports; the `.vox` file format is documented in the author's repo (`ephtracy/voxel-model`, which contains the format text files). The OBJ and PLY export claim is UNVERIFIED at the primary source (seen in a Sketchfab tutorial via search). It has no direct glTF export, so a voxel model needs conversion (for example OBJ into Blender into GLB).
- Blockbench: free, open-source model editor for low-poly models with pixel-art textures, targeting Minecraft formats but usable for general low-poly work. Source code is GPL-3.0; assets you create remain yours. Latest release v5.2.4, published 2026-11-30. VERIFIED (GitHub README, releases API). Whether it exports glTF/GLB is UNVERIFIED here (I recall that it does; the README does not list formats).

## 8. Free model sources and licenses

### Kenney (kenney.nl)

- License: CC0. The support page says "all game assets on the asset pages are public domain licensed (CC0)", attribution is not required, and commercial use is allowed. VERIFIED. The page does not address redistribution of the files, but CC0 permits it.
- Kits that fit a fantasy dungeon, from the kit pages (all show "CC0 License", all VERIFIED):
  - Fantasy Town Kit: 160 assets, released 2022-06-03, version 2.0 on 2025-08-03.
  - Graveyard Kit: 90 assets, released 2022-06-05, version 5.0 on 2025-10-17.
  - Furniture Kit: 140 assets, released 2018-10-20.
  - Castle Kit: 75 assets, released 2017-08-01, version 2.0 on 2024-03-27.
  - Mini Dungeon: 30 assets, released 2023-05-26, version 2.0 on 2026-07-29.
- File formats are not stated on the kit pages. Kenney kits normally include GLB, FBX and OBJ (UNVERIFIED).
- Public GitHub repo with the model files and a license file: none found from Kenney. The official github.com/KenneyNL account holds starter kits (MIT) and the `KayKit-Hexagons` demo, not the asset kits. Downloads are zip files from kenney.nl. Fan mirrors exist but are not authoritative, so no CDN URL is given. For a demo, download the zip once and commit one GLB with its `License.txt`.

Sources: https://kenney.nl/support, https://kenney.nl/assets/mini-dungeon, https://kenney.nl/assets/fantasy-town-kit, https://kenney.nl/assets/graveyard-kit, https://kenney.nl/assets/furniture-kit, https://kenney.nl/assets/castle-kit

### Quaternius (quaternius.com)

- License: NOT CC0. The site's license page is the "Quaternius Asset License (QAL) v1.0", last updated 2026-08-28. It allows personal, educational and commercial use with no credit, but section 3(a) forbids you to "extract, repackage, sublicense, sell, or otherwise redistribute the Assets ... as a standalone asset, asset pack, stock file, template, or similar product, whether for free or for payment". Distributing a finished product that merely incorporates the assets is allowed. VERIFIED (read in full). Section 7 says changes are not retroactive, so older packs downloaded under an earlier license (previously CC0) keep that license, but this is UNVERIFIED for each pack.
- Consequence for this project: committing raw Quaternius `.glb` files into a public AGPL repository (where anyone can pull the files out) is risky under 3(a), and AGPL requires you to license distributed material under AGPL terms, which a "no redistribution" clause conflicts with. Treat Quaternius as not safe to bundle unless the owner gets written permission. This is my reading, not legal advice.
- Packs listed on the site (VERIFIED by page text): Modular Dungeon Pack, Modular Dungeons Pack, Bestiary Dungeon Monsters Kit, Medieval Village MegaKit, Medieval Village Pack, Ultimate Fantasy RTS, Ultimate Modular Ruins, RPG Essentials, Ultimate RPG Pack, Modular Medieval Building Pack.
- Public GitHub repo with files: only fan repositories (for example `trebeljahr/quaternius-showcase`, MIT code, and some CC0-labelled Godot ports of older packs). No official Quaternius repo found. Not recommended.

Sources: https://quaternius.com/license.html, https://quaternius.com/

### KayKit by Kay Lousberg

- License: CC0 for the free packs. The `LICENSE.txt` in each repo says "License: (Creative Commons Zero, CC0) ... free to use in personal, educational and commercial projects. Support me by crediting Kay Lousberg ... (this is not mandatory)". VERIFIED for Dungeon Remastered and Furniture Bits. The GitHub API reports the license as NOASSERTION only because the file is a custom text, not a standard LICENSE.
- Official public repos exist under the GitHub user `KayKit-Game-Assets`: Dungeon Remastered, Furniture Bits, Halloween Bits, Medieval Hexagon Pack, Prototype Bits, Restaurant Bits, City Builder Bits, Space Base Bits, Character Packs. VERIFIED (GitHub API).
- Dungeon Remastered: "over 200 stylised 3D Dungeon assets and props", textured with one 1024x1024 gradient-atlas texture, files in FBX, GLTF and OBJ formats. VERIFIED (README). The `.glb` files sit under `addons/kaykit_dungeon_remastered/Assets/gltf/`.
- Barrel, chest and crate files in that repo (sizes in bytes, VERIFIED from the GitHub tree API):
  - `barrel_small.gltf.glb` 32,060
  - `barrel_large.gltf.glb` 44,292
  - `barrel_large_decorated.gltf.glb` 73,628
  - `barrel_small_stack.gltf.glb` 98,092
  - `chest.glb` 81,412
  - `chest_gold.glb` 140,140
  - `crates_stacked.gltf.glb` 103,704
- `barrel_large.gltf.glb` was inspected by streaming it (not saved): generated by Khronos glTF Blender I/O v0.9.36, one mesh with 745 vertices, one material, one embedded PNG texture, no glTF extensions (so no Draco or Meshopt decoder is needed). VERIFIED.
- jsDelivr URLs, each returning HTTP 200 with `Access-Control-Allow-Origin: *` (VERIFIED by HTTP HEAD; sizes match the tree API):
  - https://cdn.jsdelivr.net/gh/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0@main/addons/kaykit_dungeon_remastered/Assets/gltf/barrel_large.gltf.glb (44,292 bytes)
  - https://cdn.jsdelivr.net/gh/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0@main/addons/kaykit_dungeon_remastered/Assets/gltf/chest.glb (81,412 bytes)
  - https://cdn.jsdelivr.net/gh/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0@main/addons/kaykit_dungeon_remastered/Assets/gltf/barrel_small.gltf.glb (32,060 bytes)
- Pin the version: the `main` branch tip at the time of checking was commit `b0ca9bd96a8072ab36a3a5464f00ed1e06a16d07` (2023-09-29). Replace `@main` with `@b0ca9bd96a8072ab36a3a5464f00ed1e06a16d07` for a stable URL.
- Works with r128 global script? Yes, with `examples/js/loaders/GLTFLoader.js` from three@0.128.0. Embedded textures and plain glTF 2.0 are supported there. This exact pairing was not run in a browser (UNVERIFIED in practice).

Sources: https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0 (README and LICENSE.txt), https://github.com/KayKit-Game-Assets/KayKit-Furniture-Bits-1.0, https://api.github.com/repos/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/git/trees/main?recursive=1

## 9. Khronos glTF-Sample-Assets "Lantern"

- License: the model files (text, image and binary) are CC0-1.0, and the metadata files are CC-BY-4.0, per `Models/Lantern/LICENSE.md`. The README credits Microsoft (2017) and Frank Galligan (2018, Draco compression) under CC0. VERIFIED.
- The jsDelivr URL `https://cdn.jsdelivr.net/gh/KhronosGroup/glTF-Sample-Assets@main/Models/Lantern/glTF-Binary/Lantern.glb` returns HTTP 200 and is 9,564,264 bytes (about 9.1 MiB). VERIFIED. It is large because it carries four PNG textures (base colour 4.4 MB, normal 2.6 MB, roughness-metal 2.0 MB, emissive 0.17 MB).
- The `glTF-Draco` variant keeps the PNGs separate (`Lantern.bin` 80,968 bytes plus about 9.4 MB of PNGs), so it does not help with size either. There is no Meshopt variant. A demo that wants the Lantern should resize textures first with `gltf-transform resize` or use the KayKit barrel instead.
- Works with r128? Yes for the plain GLB through GLTFLoader. The Draco variant also needs `DRACOLoader` (present in r128 `examples/js`).

Sources: https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Lantern

## 10. First-person techniques

- Doom-style directional sprites. Doom stores each sprite frame as separate lumps named with a four-character sprite name, a frame letter and a rotation digit 1 to 8, in the pattern `NNNNA#` with an optional second pair `NNNNA#A#` that marks the same image mirrored for another rotation (for example `POSSA2A8` serves angles 2 and 8, with the engine flipping it). A full set is 8 angles; using mirroring a frame needs only 5 images. The engine picks the lump by comparing the viewer's angle to the object's facing. ZDoom extends this to 16 rotations. The facts come from ZDoom wiki pages as summarised in search results; I could not load the pages directly (connection error), so this is UNVERIFIED at the page level but consistent across several sources. Sources: https://zdoom.org/wiki/Creating_new_sprite_graphics, https://zdoom.org/wiki/Sprite, https://doomwiki.org/wiki/Sprite
- Build engine voxel sprites (KVX). Ken Silverman's Build engine (used by Blood and Shadow Warrior) can replace a flat sprite with a voxel model stored in the `.kvx` format. VERIFIED from Silverman's own format notes (excerpt hosted as a gist): there is no magic number; a file holds up to five mip-map levels, each with grid dimensions and a pivot (stored shifted left 8 bits); the model is a grid of x-by-y columns holding only visible surface voxels as vertical ceiling-to-floor runs ("slabs") with a 3-byte header (top Z, height, a face-visibility byte); and a 768-byte 256-colour VGA palette (values 0 to 63) ends the file. The tools are SLAB6 (editor) and POLY2VOX (polygon converter), per search results (UNVERIFIED). That Blood and Shadow Warrior used KVX voxels is stated on the ZDoom wiki and Wikipedia (snippet-level). Sources: https://gist.github.com/falkreon/8b873ec6797ffad247375fc73614fd08, https://en.wikipedia.org/wiki/Build_(game_engine), https://www.zdoom.org/wiki/Voxel
- Billboard versus impostor versus octahedral impostor. A billboard is one flat picture that always faces the camera; it shows the same side from every direction. An impostor is a flat picture standing in for a 3D model, usually baked in advance from the model. An octahedral impostor bakes the model from many directions spread over a sphere or hemisphere, packs the pictures into one atlas (often with normals and depth too), and at runtime picks and blends the nearest three views so the object appears to turn smoothly. It is mainly a level-of-detail trick for distant trees and props. The technique was popularised by Ryan Brucks (Epic Games) in a 2018 Shaderbits post. I could not load that post, so the description is sourced from secondary pages (UNVERIFIED at the original). Three.js implementations exist: `agargaro/octahedral-impostor` (MIT, repository described as "wip", last pushed 2025-11-03) and `Ctrlmonster/three-octahedral-impostor` (MIT, last pushed 2025-03-29); both VERIFIED by GitHub API but neither was tested. Sources: https://discourse.threejs.org/t/octahedral-impostors-for-three-js/80318, https://github.com/agargaro/octahedral-impostor, https://github.com/Ctrlmonster/three-octahedral-impostor, https://arycama.github.io/2024/10/05/Imposters.html
- Drawing small meshes into a software raycaster with a per-column depth buffer. A Wolfenstein-style raycaster already keeps a 1D "ZBuffer" with one perpendicular wall distance per screen column. Sprites are sorted far to near, transformed into camera space, and drawn one vertical stripe at a time; a stripe is skipped when its depth is farther than the stored wall distance for that column. VERIFIED (Lode's tutorial "Raycasting III: Sprites"). The same test works for a small mesh: rasterise its triangles into screen columns, compare each pixel's depth against the column's wall distance, and keep a small per-pixel depth array for the mesh pass so the mesh sorts correctly against itself. The mesh extension is my inference from the tutorial, not a documented technique (UNVERIFIED). Source: https://lodev.org/cgtutor/raycasting3.html

## What I could not verify

- Whether Kenney's kit zips contain GLB (page text does not say).
- Whether older Quaternius packs remain CC0 (the new license says earlier terms govern earlier downloads, but each pack was not checked).
- Blockbench glTF export, MagicaVoxel OBJ and PLY export, and the Doom lump naming at the page level.
- Any run of a KayKit GLB inside an actual r128 page. Do one smoke test before relying on it.

## Sources

- https://github.com/mrdoob/three.js/releases
- https://github.com/mrdoob/three.js/wiki/Migration-Guide
- https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js
- https://registry.npmjs.org/three
- https://github.com/gkjohnson/three-bvh-csg
- https://github.com/gkjohnson/three-mesh-bvh
- https://registry.npmjs.org/@react-three/fiber
- https://registry.npmjs.org/@react-three/drei
- https://drei.docs.pmnd.rs/
- https://www.khronos.org/gltf/
- https://github.com/donmccurdy/glTF-Transform
- https://gltf-transform.dev/cli
- https://github.com/pmndrs/gltfjsx
- https://github.com/pmndrs/postprocessing
- https://github.com/N8python/n8ao
- https://docs.blender.org/manual/en/latest/getting_started/about/license.html
- https://docs.blender.org/manual/en/latest/addons/import_export/scene_gltf2.html
- https://ephtracy.github.io/mv_main.html
- https://github.com/JannisX11/blockbench
- https://kenney.nl/support
- https://kenney.nl/assets/mini-dungeon
- https://kenney.nl/assets/fantasy-town-kit
- https://kenney.nl/assets/graveyard-kit
- https://kenney.nl/assets/furniture-kit
- https://kenney.nl/assets/castle-kit
- https://quaternius.com/license.html
- https://quaternius.com/
- https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0
- https://github.com/KayKit-Game-Assets/KayKit-Furniture-Bits-1.0
- https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Lantern
- https://zdoom.org/wiki/Creating_new_sprite_graphics
- https://doomwiki.org/wiki/Sprite
- https://gist.github.com/falkreon/8b873ec6797ffad247375fc73614fd08
- https://en.wikipedia.org/wiki/Build_(game_engine)
- https://discourse.threejs.org/t/octahedral-impostors-for-three-js/80318
- https://lodev.org/cgtutor/raycasting3.html
