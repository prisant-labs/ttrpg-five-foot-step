> **Filed 7 December 2026 as a reference.** This is a research report from early December 2026, kept unchanged below this note. It uses the working name Gridwalk; the product is now Five Foot Step.
>
> - **The plan lives elsewhere.** [ROADMAP.md](../ROADMAP.md) and [BACKLOG.md](../BACKLOG.md) are the current plan. This report feeds them; it does not replace them.
> - **Facts here are leads.** Versions, release status, competitor features and prices describe early December 2026. Check each one against its source before building on it.
> - **Already out of date:** the editor's 3D button now shows the 3D view inside the editor (7 December 2026), which is the starting point for N5 (plan-to-3D lift transition).
> - **Not answered yet:** the five questions under "Open questions for the owner".

# Gridwalk Roadmap: From "Good" to "Show Your Friends" (December 2026)

To get people showing Gridwalk to their friends, build the moments at the table that only Gridwalk can produce, and don't build it out into a virtual tabletop. That means a player-safe second screen with fog revealed one room at a time, a TV mode calibrated to real inches, Universal VTT export so maps travel to Owlbear Rodeo and Foundry, and a cinematic lift from the 2D plan into 3D. Its edge is that one engine-neutral file already holds walls on cell edges, multiple levels and a first-person walk. Rivals either lack these (Dungeon Alchemist's "Fog of (Not) War" roadmap item is still marked Planned) or bury them inside heavyweight VTTs (Foundry plus 3D Canvas). (confidence: medium)

## TL;DR
- **Do first (5 evenings):** seed share links, Universal VTT (.dd2vtt) export, a calibrated TV/projector mode, a player-safe export that hides secrets, and torch flicker plus door swing. All five fit the dependency-free Phase 1 file and need no schema version change. (confidence: medium)
- **Signature bets (next 2 to 6 weeks):** room-by-room fog reveal (easy because walls already sit on cell edges), a second-window player view, and a 2D-to-3D "lift" transition with a fly-through/photo mode. These are the "wait, how did you do that" moments no compared tool combines. (confidence: medium)
- **Engine:** stay on three.js. Keep Phase 2 on React Three Fiber v9 with WebGLRenderer for now. R3F v10 is still alpha: the pmndrs v10.0.0-alpha.6 "Going WebGPU First" release notes say "This is still an alpha". Also, drei Text and @react-three/postprocessing do not run on WebGPURenderer. Plan the switch when v10 reaches beta. Do not grow tokens, initiative or dice into a VTT. Wizards of the Coast's Sigil Sunset FAQ confirms its 3D VTT Sigil shut down after October 31, 2026, and all content made in it is no longer accessible. (confidence: high)

## Summary (half page)

Gridwalk sits in a gap. Map makers (Dungeondraft, Dungeon Alchemist, Inkarnate, Dungeon Scrawl) produce images plus wall data for VTTs. VTTs (Owlbear Rodeo, Foundry, Roll20, D&D Beyond Maps) run sessions. 3D tools (TaleSpire, 3D Canvas for Foundry, BattleMapp, Virtual Battle Mat, Realm VTT) need an account, a server, an install or a dedicated GPU. Gridwalk is a single offline file that draws, generates and walks the map in first person. (confidence: medium)

The roadmap leans on three architectural advantages that competitors cannot copy cheaply:
- **Walls on cell edges** make room detection, fog by room and Universal VTT wall export nearly free.
- **Seeded generators** make a map shareable as a few bytes.
- **A renderer-free schema** lets the same file drive 2D, the raycaster, three.js, glTF and print. (confidence: high)

The biggest risk is not technical. Nobody has tested Gridwalk with real players, a real GPU, Firefox or Safari. Item zero is the table test already on the plan; every score below should be re-weighted after it. (confidence: high)

The scope decision (c) has a clear research answer. Zac Cohn, D&D Beyond's Principal Technical Product Manager for DM Tools, calls the Maps philosophy "Honda Accord, not F-16". In the D&D Beyond forum, WOTC_Zac explains that dynamic lighting has not been built because people say it is "time consuming to set up and it's very fragile". Sigil, the Unreal Engine 5 3D VTT, shut down after October 31, 2026, per Wizards' Sigil Sunset FAQ. Competing as a VTT is a losing fight for one person. Being the best source of maps for VTTs, with a second-screen mode for in-person tables, is winnable. (confidence: medium)

## Track A: Landscape

| Tool | Best at | Common complaints / limits | Exports / imports | Browser? |
|---|---|---|---|---|
| Dungeondraft | 2D maps; created the Universal VTT format (.dd2vtt)\[1\] | Users call its art style "simple" next to 3D tools | UVTT, images | No (desktop) |
| Dungeon Alchemist | Fast procedural 3D rooms, animated maps | No fog of war tool (its "Fog of (Not) War" roadmap item is still Planned); early complaints about not being able to add own assets; multi-level Foundry export needs a community patch on v14 | JPG/MP4/WebM; Foundry V14 JSON (walls and lights), Roll20 (Pro needed for lighting), Fantasy Grounds Unity, Above VTT, UVTT | No (Steam) |
| Inkarnate | World and region maps | I don't know (not researched) | I don't know | Yes |
| Dungeon Scrawl | Quick old-school dungeon sketches | I don't know (not researched) | I don't know | Yes |
| Owlbear Rodeo | Simple browser VTT, extension SDK | Dynamic fog is an extension (walls, doors, lights), not core | UVTT import via extensions; "Crawl!" extension generates dungeons | Yes\[2\]\[3\] |
| Foundry VTT v14 | Power-user VTT; core scene levels in v14 | Self-hosted, steep setup; Levels module retired into a migration tool | UVTT via Universal Battlemap Importer; native scene JSON | Players yes, host self-hosted\[1\]\[4\]\[5\] |
| 3D Canvas (Foundry) | True 3D of Foundry scenes, 3D fog of war; now free | Recommends a dedicated GPU, 16 GB RAM, Chromium; v14 only\[4\]\[6\] | Foundry scenes, glTF models | Yes, inside Foundry |
| Roll20 | Largest browser VTT | Dynamic lighting from UVTT needs an API script (Pro) | UVTT via script | Yes\[7\]\[8\] |
| D&D Beyond Maps | Official content, spectator view for projectors, polygonal fog (January 14, 2026) | No dynamic lighting; users request it | Image upload | Yes\[9\]\[10\]\[11\] |
| TaleSpire | Tactile 3D table with minis | Desktop Unity; public roadmap is high level only | Own format; TitanCraft minis integration | No\[12\]\[13\] |
| Sigil (WotC) | Unreal 5 3D VTT | Shut down October 31, 2026; campaigns deleted | n/a | No (Windows)\[14\]\[15\] |
| BattleMapp | Browser 3D encounters, generators, 2D/3D toggle | Single developer, small community, fixed size\[16\]\[17\] | I don't know | Yes\[16\] |
| Battlemap Factory | Procedural 3D isometric maps (Bakam Tools) | Demo released November 10, 2026; otherwise I don't know | I don't know | No (Windows)\[18\] |
| Virtual Battle Mat | Browser VTT with paintable 3D minis | New (2026), catalog-led\[19\]\[20\] | I don't know | Yes |
| Realm VTT 3D | Browser 3D battlemaps with rules automation | Paid beyond first 3D scene ($5.99/month)\[21\] | I don't know | Yes |
| Terrablox | I could not find this product | I don't know | I don't know | I don't know |
| 3D Miniature Tabletop Sandbox | Not researched | I don't know | I don't know | I don't know |

(confidence: medium for rows with data, as stated for "I don't know" rows)

### Gap table

| Gridwalk has, others lack | Others have, Gridwalk lacks | Nobody does well |
|---|---|---|
| One offline HTML file, no account, no install | Universal VTT and Foundry export (Dungeon Alchemist, Dungeondraft, DungeonFog)\[1\]\[22\]\[23\] | Multi-level maps that export cleanly to VTTs (Dungeon Alchemist needs a user converter)\[24\] |
| First-person walk of the map you just drew, in a plain browser | Fog of war and a player/spectator view (D&D Beyond Maps, Owlbear)\[11\]\[25\] | One file that is both an editable 2D plan and a walkable 3D space |
| Seeded, deterministic generators | Animated map video for TVs (Dungeon Alchemist)\[26\] | Room-aware fog reveal without drawing polygons or placing walls by hand |
| Walls on cell edges with doors, hazards, linked stairs | Grid calibration for TVs (seen in DM Cast presets)\[27\] | True-scale printing from a 3D-capable tool |
| Engine-neutral JSON schema | 3D minis and tokens (TaleSpire, Virtual Battle Mat)\[20\] | Text description to a map with real walls (image generators give pictures, not walls) |

(confidence: medium)

## Track B: What game masters want, judged for Gridwalk

- **Player view that hides secrets:** high value if decision (b) leans toward players seeing a screen. D&D Beyond ships a spectator view for exactly the projector case.\[11\] (confidence: high)
- **Fog of war:** D&D Beyond's January 14, 2026 changelog called polygonal fog "the big one". Owlbear's dynamic fog needs walls, doors and lights.\[25\]\[28\] Gridwalk already has walls and doors on edges, so per-room reveal is cheaper here than anywhere else. (confidence: high)
- **Tokens and initiative:** they turn the map maker into a VTT. Recommend against (see Do not build). (confidence: medium)
- **Export:** UVTT is the common denominator. Its JSON holds a base64 image, line_of_sight polylines and portals (doors) in grid units, plus pixels_per_grid and lights. Foundry needs the Universal Battlemap Importer module, and Owlbear uses an importer extension.\[1\]\[29\] (confidence: high)
- **Print:** a 1-inch grid with poster tiling has no confirmed competitor in the 3D tools reviewed. I did not verify demand data. (confidence: low)
- **Table TV mode:** DM Cast's v1.1 added calibration presets for 24, 27 and 32 inch screens and projectors, which shows the need.\[27\] (confidence: medium)
- **Describe a room in words:** feasible because the schema is plain JSON and a built-in self-check exists. No in-app AI call is needed. (confidence: medium)
- **Offline install:** Phase 1 already is one. A PWA matters only for Phase 2. (confidence: high)

## Track C: Visual polish and wow

| Technique | Best public example | How it works | Fit for Gridwalk |
|---|---|---|---|
| Ambient occlusion | three.js webgpu_postprocessing_ao (GTAO or SSAO); webgl_postprocessing_gtao for WebGLRenderer\[30\]\[31\] | Screen-space darkening of corners | Phase 2 polish, half resolution on laptops |
| Screen-space GI | three.js webgpu_postprocessing_ssgi (WebGPURenderer only)\[32\]\[33\] | Bounced light from screen buffers | Experiment only; costly |
| Voxel GI | three.js TSL `vxgi()` node, 256 resolution cap\[34\] | Voxelized scene lighting | Experiment; no official example found |
| Volumetric light | Babylon.js 9.0 volumetric lighting (compute on WebGPU, WebGL 2 fallback) | Ray-marched light scattering | Shows what is possible; three.js equivalent not verified\[35\] |
| Many lights | Babylon.js 9.0 and three.js r187 clustered lighting\[36\] | Lights grouped into screen tiles | Many torches cheaply in Phase 2\[37\]\[38\] |
| Tilt-shift diorama | I did not find a vetted public example | Blur bands above and below a focus line | Cheap 2D post on a captured frame |
| Ink outline, parchment | I did not find a vetted public example | Inverted hull or depth/normal edge pass | Matches the existing Parchment style |

The cheapest big wins are motion, not shading: torch flicker, door swings and the plan-to-3D lift. They cost almost no frame time and work on any GPU. (confidence: medium)

## Track D: Web 3D engines and techniques

### Engine comparison matrix (as of December 3, 2026)

| | three.js + WebGLRenderer | three.js + WebGPURenderer + TSL | React Three Fiber v9 / v10 | Babylon.js 9 | PlayCanvas engine 2.x |
|---|---|---|---|---|---|
| Maturity | Very high; r187 released October 30, 2026\[39\] | Production-usable since r171 (November 2024); most r187 core changes target it\[40\]\[41\] | v9 stable (9.8.1); v10 alpha.6 "Going WebGPU first"\[42\]\[43\] | 9.0 on March 26, 2026; 9.27.1 by September 2026\[44\] | 2.24.0 (November 9, 2026) |
| Safari / iOS | WebGL 2 everywhere | WebGPU on Safari 26 with macOS 26 / iOS 26; older OS falls back to WebGL 2\[45\] | Inherits three.js | WebGPU and WebGL 2 | WebGPU and WebGL 2 |
| WebGL fallback | n/a | Automatic, but ShaderMaterial and onBeforeCompile do not run on either backend\[41\] | v10 default is WebGPU; WebGL via `/legacy`\[43\] | Yes | Yes\[46\] |
| Integrated-GPU laptop | Good with instancing | Good; BatchedMesh on the WebGPU backend issued one draw per entry in an r186.1 benchmark\[47\] | Same as three.js plus React overhead | Good; clustered lights on both backends | Good |
| Bundle size | I don't know exact numbers | I don't know | I don't know | I don't know | I don't know |
| License | MIT | MIT | MIT | Apache 2.0\[44\] | Engine MIT, editor proprietary\[48\] |
| With an AI coding assistant | Best: most training examples | Weaker: API renamed often (PostProcessing became RenderPipeline in r183)\[49\] | Good for v9; v10 changes churn monthly | Good docs, less JS mindshare | Editor-centric workflows\[50\] |
| Geometry generated from a grid | Excellent | Excellent | Excellent, declarative | Excellent | Good |

**Verdict:** stay on three.js. The 3D spike and the Phase 2 code are already on it, and the ecosystem (three-mesh-bvh, Rapier, recast-navigation-js, Spark) targets it. Babylon.js 9 is the strongest alternative for built-in volumetrics and clustered lighting, but switching would throw away working code for effects Gridwalk does not need yet. (confidence: high)

### What works today (verified status)

- **WebGPU in three.js:** works, with an automatic WebGL 2 fallback.\[38\] Shader code must be TSL. WebGPU is on by default in Chrome, Edge, Safari 26 (macOS 26 / iOS 26) and Firefox on Windows and Apple Silicon Macs. Linux is partial and Firefox Android needs a flag.\[38\]\[41\] Global coverage estimates disagree: about 84% of page views (Enterno, August 2026) versus 89.46% (Can I Use, October 17, 2026, the newer figure).\[36\]\[51\] (confidence: high)
- **TSL and node materials:** work on WebGPURenderer. A secondary guide says node materials run on WebGLRenderer through a compatibility layer from r184.\[38\] I did not verify this in the primary changelog. (confidence: medium)
- **WebXR:** works on WebGLRenderer. For WebGPURenderer, one guide says "since r185" and another says r187 added it, so it is present by r187 at the latest.\[36\]\[38\] Device support: Meta Quest browser has full VR and AR; Android Chrome has AR; Vision Pro Safari is VR only; iPhone Safari has no WebXR as of November 2026.\[52\]\[53\] One blog claims Safari 18 shipped iOS AR, but that contradicts multiple newer sources and Apple forum replies, so treat it as wrong.\[54\] (confidence: high)
- **BatchedMesh and instancing:** both renderers, with official examples (webgl_mesh_batch, webgpu_mesh_batch). The WebGPU backend lacks multi-draw efficiency, and there is an open report of slower WebGPU on Android.\[33\]\[47\]\[55\] (confidence: medium)
- **Compute shaders:** WebGPU backend only. PlayCanvas uses them for Gaussian splat sorting (engine 2.19, June 2026).\[56\] (confidence: high)
- **R3F ecosystem:** v10 needs three 0.185 or newer and React 19.0 to 19.3.\[43\]\[57\] @react-three/postprocessing stays WebGL-only.\[58\] drei Text (troika) breaks on WebGPU until troika PR #393 (opened September 28, 2026) ships.\[41\]\[59\] @react-three/rapier 2.2.0 targets R3F v9.\[60\] (confidence: high)

### Technique survey, judged for this project

| Technique | Verdict for Gridwalk |
|---|---|
| Wall extrusion from edges | Already proven in the spike. Merge collinear edges first. |
| Roofs | Later; cutaway matters more at the table. |
| Caves from SDF or marching cubes | Later. cellular_caves output already reads well as extruded edges. |
| Instancing hundreds of props | Yes: one InstancedMesh per catalog type, or BatchedMesh. |
| Baked or cheap GI | Bake per-cell light into vertex colors from the existing light model. Skip probes and VXGI. |
| SSAO / GTAO | Yes, at half resolution, with a toggle. |
| Volumetric shafts, GPU particles | Particles yes (embers, dust). Shafts: experiment only. |
| Water and lava | Scrolling-noise TSL or plain shader on floor cells tagged water/lava. |
| Stylized shading | Ink outlines plus paper texture to match the Parchment style. |
| Gaussian splats | Moonshot. Spark 2.4.0 is WebGL-only;\[61\]\[62\] the files would not be "art generated in code". |
| Physics (doors, dice, debris) | Skip. Doors are better as tweens; dice are a VTT feature. |
| Spatial audio | Later; three.js PositionalAudio on torches and water. |
| GPU visibility / fog of war | Use CPU visibility over edge walls. No maintained standalone GPU library found; visibility-polygon-js is CPU and old.\[63\] |
| Navmesh for tokens | Skip. The grid already is the navigation structure. |
| 3D text and labels | Canvas-texture sprites work on both renderers. Avoid troika until WebGPU support ships.\[41\]\[64\] |

(confidence: medium)

## Prioritized roadmap

**Formula:** Score = (3·Value + 2·Wow + Polish) / Effort × (1 − 0.1 × (Risk − 1)). Every score runs 1 to 5. Effort 1 is one evening, 2 is two to three evenings, 3 is about a week of evenings, 4 is two to four weeks, 5 is months. Risk 1 means a known path; 5 means it may not work at all. Schema impact: none, vocab (new vocabulary only), or v3 (new schema version with migration).

| ID | Item | Lens | Track | Horizon | Target | V | W | P | E | R | Score | Depends on | Schema |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Q1 | Seed share link | Functions | B | Quick win | Phase 1 | 4 | 3 | 2 | 1 | 1 | 20.0 | none | none |
| Q2 | Universal VTT export | Features | B | Quick win | Phase 1 | 5 | 2 | 2 | 1 | 2 | 18.9 | none | none |
| Q3 | Calibrated TV/projector mode | Features | B | Quick win | Phase 1 | 4 | 3 | 3 | 1 | 2 | 18.9 | none | none |
| Q4 | Player-safe export | Functions | B | Quick win | Phase 1 | 4 | 1 | 3 | 1 | 1 | 17.0 | none | vocab |
| Q5 | Torch flicker and door swing | Polish | C | Quick win | Phase 1 | 2 | 3 | 4 | 1 | 1 | 16.0 | none | none |
| N2 | Room-by-room fog reveal | Innovation | B | Now | Phase 1 | 5 | 3 | 3 | 2 | 1 | 12.0 | none | vocab |
| N1 | Second-window player view | Features | B | Now | Phase 1 | 5 | 4 | 3 | 2 | 2 | 11.7 | Q3, Q4 | vocab |
| N5 | Plan-to-3D lift transition | Wow | C | Now | Phase 2 | 3 | 5 | 5 | 2 | 2 | 10.8 | none | none |
| N3 | Personal prebuilts library | Functions | B | Now | Phase 1 | 4 | 2 | 3 | 2 | 1 | 9.5 | region select | vocab |
| N6 | Fly-through and diorama photo mode | Wow | C | Now | Phase 2 | 2 | 5 | 4 | 2 | 2 | 9.0 | none | none |
| X2 | Describe a room via JSON Schema | Innovation | B | Next | Phase 1 | 3 | 4 | 2 | 2 | 2 | 8.6 | none | none |
| X3 | Generated ambience (Web Audio) | Polish | C | Next | Phase 1 | 3 | 3 | 4 | 2 | 2 | 8.6 | none | vocab |
| X7 | glTF export | Features | D | Next | Phase 2 | 3 | 3 | 2 | 2 | 1 | 8.5 | X5 | none |
| X9 | Accessibility and room descriptions | Functions | B | Next | Phase 1 | 3 | 2 | 3 | 2 | 1 | 8.0 | none | vocab |
| N4 | True-scale print with poster tiling | Features | B | Now | Phase 1 | 4 | 1 | 3 | 2 | 2 | 7.7 | none | none |
| X6 | Ink and parchment 3D look | Creativity | C | Next | Phase 2 | 3 | 5 | 5 | 3 | 3 | 6.4 | X4 | none |
| X5 | Instanced procedural props | Polish | D | Next | Phase 2 | 3 | 4 | 4 | 3 | 2 | 6.3 | X4 | none |
| X8 | Time of day and weather | Polish | C | Next | Phase 2 | 3 | 4 | 4 | 3 | 2 | 6.3 | X4 | vocab |
| L6 | PWA install for Phase 2 | Functions | B | Later | Phase 2 | 1 | 1 | 2 | 1 | 1 | 7.0 | none | none |
| L5 | Spatial audio in walk mode | Polish | D | Later | Phase 2 | 2 | 3 | 3 | 2 | 2 | 6.8 | X3, X4 | none |
| L1 | Low barriers edge type | Features | B | Later | Phase 1 | 4 | 2 | 3 | 3 | 2 | 5.7 | Phase 2 tool port | v3 |
| X4 | 3D view past the spike | Features | D | Next | Phase 2 | 4 | 4 | 4 | 4 | 2 | 5.4 | none | none |
| X1 | Foundry v14 multi-level export | Innovation | B | Next | Phase 1 | 4 | 3 | 2 | 3 | 3 | 5.3 | Q2 | none |
| L2 | Touch and tablet editing | Functions | B | Later | Phase 2 | 4 | 1 | 3 | 3 | 2 | 5.1 | Phase 2 tool port | none |
| M1 | WebXR headset walk | Wow | D | Moonshot | Experiment | 2 | 5 | 3 | 3 | 4 | 4.4 | X4 | none |
| L4 | STL terrain tiles | Creativity | D | Later | Experiment | 2 | 4 | 2 | 3 | 3 | 4.3 | X7 | none |
| L3 | Universal VTT import | Functions | B | Later | Phase 2 | 3 | 2 | 2 | 3 | 3 | 4.0 | Q2 | vocab |
| M2 | AR map on a real table | Wow | D | Moonshot | Experiment | 2 | 5 | 3 | 4 | 4 | 3.3 | X7 | none |
| L7 | Peer-to-peer shared session | Features | D | Later | Experiment | 3 | 3 | 2 | 4 | 4 | 3.0 | N1 | none |
| M3 | Gaussian splat scanned minis | Innovation | D | Moonshot | Experiment | 1 | 4 | 3 | 4 | 5 | 2.1 | X4 | vocab |

Horizon is set by score plus dependencies. X4 scores low but unlocks five items, so it stays in Next. L6 scores well but is worthless until Phase 2 ships, so it sits in Later. (confidence: medium)

```mermaid
graph LR
  Q3[Q3 TV mode] --> N1[N1 Player window]
  Q4[Q4 Player-safe export] --> N1
  RS[Region select, planned] --> N3[N3 Prebuilts]
  Q2[Q2 UVTT export] --> X1[X1 Foundry levels]
  Q2 --> L3[L3 UVTT import]
  X4[X4 3D past spike] --> X5[X5 Instanced props]
  X4 --> X6[X6 NPR look]
  X4 --> X8[X8 Time and weather]
  X4 --> M1[M1 WebXR]
  X4 --> M3[M3 Splats]
  X4 --> L5[L5 Spatial audio]
  X3[X3 Ambience] --> L5
  X5 --> X7[X7 glTF export]
  X7 --> L4[L4 STL tiles]
  X7 --> M2[M2 AR table]
  N1 --> L7[L7 P2P session]
  P2[Phase 2 tool port, planned] --> L1[L1 Low barriers]
  P2 --> L2[L2 Touch]
```

```mermaid
gantt
  title Gridwalk roadmap in spare evenings
  dateFormat YYYY-MM-DD
  section Quick wins
  Q1 to Q5 :q, 2026-12-07, 14d
  First table test :milestone, m1, 2026-12-21, 0d
  section Now
  N2, N1, N3, N4 :n1, 2027-01-04, 21d
  N5, N6 in the spike :n2, 2027-01-25, 10d
  section Next
  X4 3D past spike :x4, 2027-02-08, 28d
  X1, X2, X3, X9 :x1, 2027-02-08, 28d
  X5, X6, X7, X8 :x5, 2027-03-08, 28d
  section Later and probes
  L items :l, 2027-04-05, 60d
  M1 WebXR probe :2027-03-14, 1d
  M2 AR probe :2027-04-11, 1d
```

## Top 10 cards

### 1. Q1 Seed share link (score 20.0)
- **Problem:** sharing a map today means sending a JSON file.
- **Idea:** put generator, seed, setting and size in the URL hash of the GitHub Pages editor. When the whole map is small, also offer a "full map" link: JSON compressed with the browser's built-in CompressionStream, then base64url-encoded.
- **Why it lands:** a GM texts a link and the player's phone shows the same dungeon. Determinism is already proven over 738 runs.
- **Build:** a hash parser in 08-io.js calls the existing generator entry point, and a share button writes the hash.
- **Effort:** 1. **Dependencies:** none. **Schema:** none.
- **Risks:** a generator change breaks old seeds, so include a generator version in the hash. Chat apps truncate long full-map links.
- **Evidence:** project determinism tests. **Confidence:** high.

### 2. Q2 Universal VTT export (score 18.9)
- **Problem:** maps cannot travel to the VTT the group already uses.
- **Idea:** export .dd2vtt containing the PNG export as base64, edge walls merged into line_of_sight polylines, doors as portals with `closed: true`, and light sources in grid units.\[29\]\[65\]
- **Why it lands:** walls and doors arrive working in Owlbear Rodeo and Foundry.\[29\] It turns "nice toy" into "my prep tool".
- **Build:** a pure function in 08-io.js. Walls already sit on cell edges, so each edge maps to a segment directly.
- **Effort:** 1. **Dependencies:** none. **Schema:** none.
- **Risks:** importer quirks. Field names have been confirmed by reading the importers' source, but windows and secret doors have no settled encoding.\[29\]\[66\]
- **Evidence:** Arkenforge's UVTT field list; the DEV Community importer write-up; Dungeon Alchemist's UVTT export.\[1\]\[29\] **Confidence:** high.

### 3. Q3 Calibrated TV/projector mode (score 18.9)
- **Problem:** a TV lying flat on the table shows a grid that is not 1 inch, so minis do not fit.
- **Idea:** a full-screen mode with no UI. The GM drags a handle until an on-screen card outline matches a real ID-1 card (85.60 mm wide). Store the pixels per inch in localStorage.
- **Why it lands:** real minis on a lit, Painted-style map is the moment people photograph.
- **Build:** a new view mode in 07-ui.js that reuses 04-render2d.js at a computed scale.
- **Effort:** 1. **Dependencies:** none. **Schema:** none (device setting).
- **Risks:** CSS inches are not physical on screens, which is why calibration is mandatory. TV overscan.
- **Evidence:** DM Cast v1.1 calibration presets;\[27\] Dungeon Alchemist users running 50-inch table TVs.\[67\] **Confidence:** medium.

### 4. Q4 Player-safe export (score 17.0)
- **Problem:** PNG export shows traps, hazard DCs and secret doors.
- **Idea:** a "player copy" toggle that renders secret doors as plain wall and hides traps, hazard labels and DM notes.
- **Why it lands:** handouts and VTT backgrounds stop spoiling the session.
- **Build:** a filter predicate in 04-render2d.js, shared later by N1 and Q2.
- **Effort:** 1. **Dependencies:** none. **Schema:** vocab (a `dmOnly` flag where the catalog does not already imply it).
- **Risks:** the hidden set has to be complete. Add it to the built-in self-check.
- **Evidence:** spectator views in D&D Beyond Maps exist for the same reason.\[11\] **Confidence:** high.

### 5. Q5 Torch flicker and door swing (score 16.0)
- **Problem:** the first-person view is static.
- **Idea:** modulate each light's radius and brightness with smooth noise, and animate doors open over about 250 ms instead of snapping.
- **Why it lands:** motion reads as "alive" faster than any texture upgrade.
- **Build:** in 05-raycaster.js, add a per-light time phase and a door angle state on the edge.
- **Effort:** 1. **Dependencies:** none. **Schema:** none.
- **Risks:** flicker can bother photosensitive players, so add a "reduce motion" setting.
- **Evidence:** I found no study; this is a design judgment. **Confidence:** medium.

### 6. N2 Room-by-room fog reveal (score 12.0)
- **Problem:** fog tools make GMs paint or draw polygons mid-session. D&D Beyond's January 14, 2026 changelog called polygonal fog "the big one".
- **Idea:** one click reveals a room. Rooms come from generators or from flood fill across cells that stops at walls and closed doors on edges.
- **Why it lands:** reveal is instant and exact, with no prep.
- **Build:** a flood fill in 01-model.js, a reveal set per level, and a dark overlay in 04-render2d.js.
- **Effort:** 2. **Dependencies:** none. **Schema:** vocab (optional saved reveal state).
- **Risks:** open-plan caves leak into one giant room. Offer a radius reveal as fallback.
- **Evidence:** D&D Beyond changelog; Owlbear Dynamic Fog requires walls and doors.\[10\]\[25\]\[28\] **Confidence:** medium.

### 7. N1 Second-window player view (score 11.7)
- **Problem:** the DM's screen shows everything.
- **Idea:** `window.open()` a player window that the editor draws into directly. It uses fog (N2), the secret filter (Q4) and TV calibration (Q3).
- **Two branches for decision (b):**
  - First person is DM-only: the player window is 2D only.
  - First person is for players too: the raycaster also renders there, with secret doors drawn as wall.
- **Build:** the opener keeps a reference and repaints on change. No server and no BroadcastChannel are needed, which should work from file://.
- **Effort:** 2. **Dependencies:** Q3, Q4. **Schema:** vocab.
- **Risks:** pop-up blockers; Safari behaviour from file:// is untested.
- **Evidence:** D&D Beyond spectator view.\[11\] **Confidence:** medium.

### 8. N5 Plan-to-3D lift transition (score 10.8)
- **Problem:** switching to 3D is a hard cut.
- **Idea:** start with an orthographic top-down camera matching the 2D view. Cross-fade, raise walls from height 0 with a ripple outward from the cursor, then tilt the camera to perspective over about 1.2 s.
- **Why it lands:** this is the clip people share.
- **Build:** in the three.js spike first, then the R3F view. Use wall `scale.y` tweens and camera lerp.
- **Effort:** 2. **Dependencies:** none. **Schema:** none.
- **Risks:** a 2D/3D style mismatch is jarring when Painted textures are absent in 3D.
- **Evidence:** BattleMapp offers a one-click 3D/2D switch,\[17\] but I found no animated equivalent.\[68\] **Confidence:** medium.

### 9. N3 Personal prebuilts library (score 9.5)
- **Problem:** GMs rebuild favourite rooms.
- **Idea:** region select, then "save as prebuilt" into a personal library, with export and import as a small JSON file.
- **Build:** reuse the 48-prebuilt stamp format. Store in localStorage for Phase 1 and as a file for portability.
- **Effort:** 2. **Dependencies:** region select. **Schema:** vocab.
- **Risks:** storage quota limits; keep a file backup.
- **Evidence:** a Steam thread complaint that Dungeon Alchemist users cannot add their own assets.\[69\] **Confidence:** medium.

### 10. N6 Fly-through and diorama photo mode (score 9.0)
- **Problem:** there is no way to show the dungeon off before a session.
- **Idea:** generate a camera path through room centres and door midpoints (the room graph from N2's flood fill). Add a photo mode with a tilt-shift blur band and PNG capture.
- **Why it lands:** a 20-second teaser for the group chat.
- **Build:** a CatmullRomCurve3 through the waypoints. Do tilt-shift as a 2D blur on the captured frame so it works on both renderers.
- **Effort:** 2. **Dependencies:** none (shares the room graph). **Schema:** none.
- **Risks:** camera clipping through walls in tight corridors; raise the path height.
- **Evidence:** I found no direct competitor feature. **Confidence:** low.

## Experiments (one sitting each, pass or fail)

| # | Experiment | Pass test | Frame cost | Weak hardware |
|---|---|---|---|---|
| E0 | Table test with 3 players, one session | Someone asks "how" unprompted; list every friction point | n/a | n/a |
| E1 | UVTT round trip into Owlbear and Foundry | Walls within 1 px at 100 px per grid, doors open, fog blocks | none | none |
| E2 | Player window opened from disk in Chrome, Firefox, Safari | Updates within 100 ms in all three | about 1 extra 2D draw | fine |
| E3 | Flood-fill rooms across 15 samples plus generator runs | No leaks through closed doors; under 5 ms per reveal on 80x80 | none | fine |
| E4 | Lift transition in the spike | 60 fps on the Mac laptop, under 1.2 s | same as normal 3D | lower pixel ratio |
| E5 | GTAO (threejs.org/examples/webgpu_postprocessing_ao.html) | Under 3 ms extra at 1080p on the Mac (an estimate to measure, not a fact) | about 1 to 4 ms (estimate) | half resolution or off |
| E6 | 300 props via BatchedMesh (threejs.org/examples/webgl_mesh_batch.html) | Under 20 draw calls on WebGL | low | WebGPU backend draws per entry\[47\] |
| E7 | One TSL parchment material under both renderers | Compiles and matches visually | low | fallback path |
| E8 | WebXR VRButton on Quest Browser | 72 fps, teleport walk, no discomfort | high | Quest only |
| E9 | USDZ to AR Quick Look on iPhone | Map sits on the table at chosen scale | n/a | iPhone only (no WebXR) |
| E10 | Spark splat of one scanned mini | 30 fps on the Mac | high | WebGL only |
| E11 | JSON Schema plus 10 prompts to two LLMs | 8 of 10 pass the self-check unedited | none | none |
| E12 | Playwright WebKit and Firefox on the raycaster | No console errors, over 30 fps | none | n/a |
| E13 | STL of a 4x4 tile with 1-inch walls | Slicer reports manifold | none | none |

(confidence: medium; frame costs are estimates to verify)

### Moonshots
- **M1 WebXR headset walk.** First experiment: E8 on a Quest. iPhone and Vision Pro AR are out; Vision Pro VR may work.\[70\]\[71\] (confidence: high on device support)
- **M2 AR map on a real table.** First experiments: E9 for iPhone (AR Quick Look with USDZ, because Safari has no WebXR) and Android Chrome immersive-ar.\[53\] (confidence: medium)
- **M3 Scanned minis as Gaussian splats.** First experiment: E10 with Spark 2.4.0. It is WebGL-only,\[61\]\[62\] and these are external assets, which breaks "all art in code". (confidence: medium)

## Do not build
- **Tokens, initiative, character sheets:** this is a different product. Owlbear, Foundry, Roll20 and D&D Beyond Maps already own it, and the Sigil shutdown shows the cost of a 3D VTT.\[15\] Revisit only if decision (c) changes. (confidence: medium)
- **Dice physics:** VTTs and phones already roll dice, and physics adds a WASM dependency for no table value. (confidence: high)
- **Accounts, cloud saves, a hosted server:** these break the offline single-file promise and add upkeep. (confidence: high)
- **AI-generated images:** they violate the "all art generated in code" rule and invite licensing trouble. (confidence: high)
- **A WebGPU-only renderer:** SuperSplat 3.0 dropped WebGL, but Gridwalk's users include older Macs and Linux.\[72\] (confidence: high)
- **Navmesh pathfinding, SSGI, VXGI now:** the grid already solves navigation, and GI is expensive on integrated GPUs. (confidence: medium)
- **An Unreal port:** keep it a curiosity, as the owner already decided. (confidence: high)

## Open questions for the owner
1. Decision (b): do players ever see first person? This changes N1's scope.
2. Decision (a): which look should the TV mode default to? Painted photographs better; Tactical reads better under room light.
3. Decision (d): Q1 to Q5 and N1 to N4 favour extending Phase 1 a little longer. Is that acceptable?
4. Which VTT does your group use? That decides whether X1 (Foundry levels) beats L3.
5. Do secret doors and traps already carry a flag in schema v2? Q4's schema impact depends on it.

## Caveats and what I could not verify
- Terrablox: not found. 3D Miniature Tabletop Sandbox, Inkarnate and Dungeon Scrawl: not researched, so their rows say "I don't know".
- Bundle sizes for all engines are unknown.
- Whether node materials run on WebGLRenderer from r184 (secondary source only).
- The exact release that added WebXR to WebGPURenderer (r185 vs r187, sources disagree).
- Rapier's latest version (0.20.0 vs 0.21.0 in conflicting npm snapshots); three-mesh-bvh is about 0.9.17; recast-navigation-js is 0.43.1 or 0.44.0.\[73\]\[74\]\[75\]\[76\]\[77\]
- Whether troika PR #393 has merged.\[59\]
- Whether a USDZ exporter for iPhone AR is current in three.js r187.
- All frame-time costs are estimates; measure them.
- Owner-side behaviour of window.open from file:// in Safari is untested.
- Demand for true-scale printing is unmeasured.
- Battlemap Factory's export formats are unknown.

## Interactive HTML (save as gridwalk-roadmap.html)

```html
<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Gridwalk Roadmap</title>
<style>
body{font:15px/1.45 system-ui,sans-serif;margin:0;padding:12px;background:#f6f1e7;color:#222}h1{font-size:20px}
.bar{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}select,button{font:inherit;padding:4px}label{font-size:13px}
details{background:#fff;border:1px solid #cbb;border-radius:6px;margin:6px 0;padding:6px}summary{cursor:pointer;font-weight:600}
.s{float:right;color:#844}.board{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px}
.col{background:#fff;border:1px solid #cbb;border-radius:6px;padding:6px}.col div{font-size:13px;border-bottom:1px solid #eee;padding:2px 0}
canvas{width:100%;max-width:420px;background:#111;border-radius:6px}@media print{.bar,canvas,button{display:none}details{break-inside:avoid}}
</style>
<h1>Gridwalk Roadmap (Dec 2026)</h1>
<div class="bar">
<select id="fl"><option value="">All lenses</option></select><select id="ft"><option value="">All tracks</option></select>
<select id="fh"><option value="">All horizons</option></select><select id="fg"><option value="">All targets</option></select>
<select id="so"><option value="S">Sort: score</option><option>V</option><option>W</option><option>P</option><option>E</option><option>R</option></select>
<button onclick="print()">Print</button></div>
<div class="bar"><label>Value x<input id="wV" type="range" min="0" max="5" step="0.5" value="3"></label><label>Wow x<input id="wW" type="range" min="0" max="5" step="0.5" value="2"></label><label>Polish x<input id="wP" type="range" min="0" max="5" step="0.5" value="1"></label><label>Risk penalty<input id="wR" type="range" min="0" max="0.25" step="0.05" value="0.1"></label></div>
<div id="list"></div><h2>Board</h2><div class="board" id="board"></div><h2>Dependencies</h2><div id="deps"></div>
<h2>Sketches</h2><canvas id="fog" width="420" height="260"></canvas><canvas id="lift" width="420" height="260"></canvas>
<script id="data" type="application/json">{"formula":"(3V+2W+P)/E*(1-0.1*(R-1))","items":[
{"id":"Q1","n":"Seed share link","lens":"Functions","track":"B","h":"Quick win","t":"Phase 1","V":4,"W":3,"P":2,"E":1,"R":1,"S":20.0,"deps":[],"schema":"none"},
{"id":"Q2","n":"Universal VTT export","lens":"Features","track":"B","h":"Quick win","t":"Phase 1","V":5,"W":2,"P":2,"E":1,"R":2,"S":18.9,"deps":[],"schema":"none","ev":"https://arkenforge.com/universal-vtt-files/"},
{"id":"Q3","n":"Calibrated TV/projector mode","lens":"Features","track":"B","h":"Quick win","t":"Phase 1","V":4,"W":3,"P":3,"E":1,"R":2,"S":18.9,"deps":[],"schema":"none"},
{"id":"Q4","n":"Player-safe export","lens":"Functions","track":"B","h":"Quick win","t":"Phase 1","V":4,"W":1,"P":3,"E":1,"R":1,"S":17.0,"deps":[],"schema":"vocab"},
{"id":"Q5","n":"Torch flicker and door swing","lens":"Polish","track":"C","h":"Quick win","t":"Phase 1","V":2,"W":3,"P":4,"E":1,"R":1,"S":16.0,"deps":[],"schema":"none"},
{"id":"N2","n":"Room-by-room fog reveal","lens":"Innovation","track":"B","h":"Now","t":"Phase 1","V":5,"W":3,"P":3,"E":2,"R":1,"S":12.0,"deps":[],"schema":"vocab","ev":"https://www.dndbeyond.com/changelog"},
{"id":"N1","n":"Second-window player view","lens":"Features","track":"B","h":"Now","t":"Phase 1","V":5,"W":4,"P":3,"E":2,"R":2,"S":11.7,"deps":["Q3","Q4"],"schema":"vocab"},
{"id":"N5","n":"Plan-to-3D lift transition","lens":"Wow","track":"C","h":"Now","t":"Phase 2","V":3,"W":5,"P":5,"E":2,"R":2,"S":10.8,"deps":[],"schema":"none"},
{"id":"N3","n":"Personal prebuilts library","lens":"Functions","track":"B","h":"Now","t":"Phase 1","V":4,"W":2,"P":3,"E":2,"R":1,"S":9.5,"deps":["region select"],"schema":"vocab"},
{"id":"N6","n":"Fly-through and diorama photo mode","lens":"Wow","track":"C","h":"Now","t":"Phase 2","V":2,"W":5,"P":4,"E":2,"R":2,"S":9.0,"deps":[],"schema":"none"},
{"id":"X2","n":"Describe a room via JSON Schema","lens":"Innovation","track":"B","h":"Next","t":"Phase 1","V":3,"W":4,"P":2,"E":2,"R":2,"S":8.6,"deps":[],"schema":"none"},
{"id":"X3","n":"Generated ambience (Web Audio)","lens":"Polish","track":"C","h":"Next","t":"Phase 1","V":3,"W":3,"P":4,"E":2,"R":2,"S":8.6,"deps":[],"schema":"vocab"},
{"id":"X7","n":"glTF export","lens":"Features","track":"D","h":"Next","t":"Phase 2","V":3,"W":3,"P":2,"E":2,"R":1,"S":8.5,"deps":["X5"],"schema":"none","ev":"https://threejs.org/examples/misc_exporter_gltf.html"},
{"id":"X9","n":"Accessibility and room descriptions","lens":"Functions","track":"B","h":"Next","t":"Phase 1","V":3,"W":2,"P":3,"E":2,"R":1,"S":8.0,"deps":[],"schema":"vocab"},
{"id":"N4","n":"True-scale print with poster tiling","lens":"Features","track":"B","h":"Now","t":"Phase 1","V":4,"W":1,"P":3,"E":2,"R":2,"S":7.7,"deps":[],"schema":"none"},
{"id":"X6","n":"Ink and parchment 3D look","lens":"Creativity","track":"C","h":"Next","t":"Phase 2","V":3,"W":5,"P":5,"E":3,"R":3,"S":6.4,"deps":["X4"],"schema":"none"},
{"id":"X5","n":"Instanced procedural props","lens":"Polish","track":"D","h":"Next","t":"Phase 2","V":3,"W":4,"P":4,"E":3,"R":2,"S":6.3,"deps":["X4"],"schema":"none","ev":"https://threejs.org/examples/webgl_mesh_batch.html"},
{"id":"X8","n":"Time of day and weather","lens":"Polish","track":"C","h":"Next","t":"Phase 2","V":3,"W":4,"P":4,"E":3,"R":2,"S":6.3,"deps":["X4"],"schema":"vocab"},
{"id":"L6","n":"PWA install for Phase 2","lens":"Functions","track":"B","h":"Later","t":"Phase 2","V":1,"W":1,"P":2,"E":1,"R":1,"S":7.0,"deps":[],"schema":"none"},
{"id":"L5","n":"Spatial audio in walk mode","lens":"Polish","track":"D","h":"Later","t":"Phase 2","V":2,"W":3,"P":3,"E":2,"R":2,"S":6.8,"deps":["X3","X4"],"schema":"none"},
{"id":"L1","n":"Low barriers edge type","lens":"Features","track":"B","h":"Later","t":"Phase 1","V":4,"W":2,"P":3,"E":3,"R":2,"S":5.7,"deps":["Phase 2 tool port"],"schema":"v3"},
{"id":"X4","n":"3D view past the spike","lens":"Features","track":"D","h":"Next","t":"Phase 2","V":4,"W":4,"P":4,"E":4,"R":2,"S":5.4,"deps":[],"schema":"none"},
{"id":"X1","n":"Foundry v14 multi-level export","lens":"Innovation","track":"B","h":"Next","t":"Phase 1","V":4,"W":3,"P":2,"E":3,"R":3,"S":5.3,"deps":["Q2"],"schema":"none","ev":"https://www.dungeonalchemist.com/import-to-foundry-v14"},
{"id":"L2","n":"Touch and tablet editing","lens":"Functions","track":"B","h":"Later","t":"Phase 2","V":4,"W":1,"P":3,"E":3,"R":2,"S":5.1,"deps":["Phase 2 tool port"],"schema":"none"},
{"id":"M1","n":"WebXR headset walk","lens":"Wow","track":"D","h":"Moonshot","t":"Experiment","V":2,"W":5,"P":3,"E":3,"R":4,"S":4.4,"deps":["X4"],"schema":"none"},
{"id":"L4","n":"STL terrain tiles","lens":"Creativity","track":"D","h":"Later","t":"Experiment","V":2,"W":4,"P":2,"E":3,"R":3,"S":4.3,"deps":["X7"],"schema":"none"},
{"id":"L3","n":"Universal VTT import","lens":"Functions","track":"B","h":"Later","t":"Phase 2","V":3,"W":2,"P":2,"E":3,"R":3,"S":4.0,"deps":["Q2"],"schema":"vocab"},
{"id":"M2","n":"AR map on a real table","lens":"Wow","track":"D","h":"Moonshot","t":"Experiment","V":2,"W":5,"P":3,"E":4,"R":4,"S":3.3,"deps":["X7"],"schema":"none"},
{"id":"L7","n":"Peer-to-peer shared session","lens":"Features","track":"D","h":"Later","t":"Experiment","V":3,"W":3,"P":2,"E":4,"R":4,"S":3.0,"deps":["N1"],"schema":"none"},
{"id":"M3","n":"Gaussian splat scanned minis","lens":"Innovation","track":"D","h":"Moonshot","t":"Experiment","V":1,"W":4,"P":3,"E":4,"R":5,"S":2.1,"deps":["X4"],"schema":"vocab"}]}</script>
<script>
const D=JSON.parse(document.getElementById('data').textContent).items,$=i=>document.getElementById(i);
const opt=(id,k)=>[...new Set(D.map(d=>d[k]))].forEach(v=>$(id).add(new Option(v,v)));
opt('fl','lens');opt('ft','track');opt('fh','h');opt('fg','t');
function sc(d){const w=+$('wV').value,x=+$('wW').value,p=+$('wP').value,r=+$('wR').value;return (w*d.V+x*d.W+p*d.P)/d.E*Math.max(0,1-r*(d.R-1))}
function draw(){const f={lens:$('fl').value,track:$('ft').value,h:$('fh').value,t:$('fg').value},k=$('so').value;
let L=D.filter(d=>Object.keys(f).every(q=>!f[q]||d[q]==f[q])).map(d=>({...d,L:sc(d)}));
L.sort((a,b)=>k=='S'?b.L-a.L:(k=='E'||k=='R'?a[k]-b[k]:b[k]-a[k]));
$('list').innerHTML=L.map(d=>`<details><summary>${d.id} ${d.n}<span class="s">${d.L.toFixed(1)}</span></summary>Lens ${d.lens}, Track ${d.track}, ${d.h}, ${d.t}. V${d.V} W${d.W} P${d.P} E${d.E} R${d.R}. Depends on: ${d.deps.join(', ')||'none'}. Schema: ${d.schema}.${d.ev?` ‹a href="${d.ev}">Evidence</a>`:''}</details>`).join('');
const cols={Now:['Quick win','Now'],Next:['Next'],Later:['Later','Moonshot']};
$('board').innerHTML=Object.keys(cols).map(c=>`<div class="col"><b>${c}</b>${L.filter(d=>cols[c].includes(d.h)).map(d=>`<div>${d.id} ${d.n}</div>`).join('')}</div>`).join('');
$('deps').innerHTML=D.filter(d=>d.deps.length).map(d=>`<div>${d.deps.join(' + ')} &rarr; ${d.id}</div>`).join('')}
document.querySelectorAll('select,input').forEach(e=>e.oninput=draw);draw();
// Sketch 1: room-by-room fog reveal
(function(){const c=$('fog'),x=c.getContext('2d'),s=20,R=[[1,1,6,4],[9,1,9,5],[4,7,10,5]],P=[[3,3],[8,3],[12,3],[12,6],[9,9],[5,9],[3,3]];let t=0,seen=new Set();
function f(){t+=0.01;if(t>=P.length-1){t=0;seen.clear()}const i=Math.floor(t),u=t-i,a=P[i],b=P[i+1],px=a[0]+(b[0]-a[0])*u,py=a[1]+(b[1]-a[1])*u;
R.forEach((r,j)=>{if(px>=r[0]&&px<r[0]+r[2]&&py>=r[1]&&py<r[1]+r[3])seen.add(j)});x.fillStyle='#111';x.fillRect(0,0,c.width,c.height);
R.forEach((r,j)=>{x.fillStyle=seen.has(j)?'#c9b48a':'#222';x.fillRect(r[0]*s,r[1]*s,r[2]*s,r[3]*s);if(seen.has(j)){x.strokeStyle='rgba(0,0,0,.2)';for(let gx=r[0];gx<=r[0]+r[2];gx++){x.beginPath();x.moveTo(gx*s,r[1]*s);x.lineTo(gx*s,(r[1]+r[3])*s);x.stroke()}}
x.strokeStyle='#000';x.lineWidth=3;x.strokeRect(r[0]*s,r[1]*s,r[2]*s,r[3]*s);x.lineWidth=1});
x.fillStyle='#e33';x.beginPath();x.arc(px*s,py*s,6,0,7);x.fill();x.fillStyle='#fff';x.fillText('Fog reveals one room at a time',8,250);requestAnimationFrame(f)}f()})();
// Sketch 2: plan-to-3D lift
(function(){const c=$('lift'),x=c.getContext('2d'),W=[[0,0,6,0],[6,0,6,5],[6,5,0,5],[0,5,0,0],[3,0,3,3],[3,3,5,3]];let t=0;
function pr(a,b,k){const s=22,ix=(a-b)*s*0.87,iy=(a+b)*s*0.5,tx=a*s*1.4,ty=b*s*1.4;return[210+(-80+tx)*(1-k)+ix*k,40+ty*(1-k)+iy*k]}
function f(){t+=0.008;const k=(Math.sin(t)+1)/2,h=k*30;x.fillStyle='#1b1b22';x.fillRect(0,0,c.width,c.height);
W.slice().sort((p,q)=>(p[0]+p[1]+p[2]+p[3])-(q[0]+q[1]+q[2]+q[3])).forEach(w=>{const a=pr(w[0],w[1],k),b=pr(w[2],w[3],k);
x.fillStyle='#8a7f6a';x.strokeStyle='#000';x.beginPath();x.moveTo(a[0],a[1]);x.lineTo(b[0],b[1]);x.lineTo(b[0],b[1]-h);x.lineTo(a[0],a[1]-h);x.closePath();x.fill();x.stroke()});
x.fillStyle='#fff';x.fillText('Walls lift from the 2D plan into 3D',8,250);requestAnimationFrame(f)}f()})();
</script></html>
```

## Sources

1. [All about Universal VTT files - Arkenforge Tabletop](https://arkenforge.com/universal-vtt-files/)
2. [GitHub - owlbear-rodeo/dynamic-fog · GitHub](https://github.com/owlbear-rodeo/dynamic-fog)
3. [Owlbear Rodeo](https://extensions.owlbear.rodeo/)
4. [FoundryVTT V14 - Update Plans](https://www.patreon.com/posts/foundryvtt-v14-154605004)
5. [Foundry VTT](https://en.wikipedia.org/wiki/Foundry_VTT)
6. [3D Canvas](https://wiki.theripper93.com/levels-3d-preview)
7. [VTT Support - Dungeon Alchemist Wiki - Fandom](https://dungeonalchemist.fandom.com/wiki/VTT_Support)
8. [Community Forums: \[Script\] UniversalVTTImporter -- Import .dd2vtt files to create Dynamic Lighting Lines and Lights!](https://app.roll20.net/forum/post/8824428/script-universalvttimporter-import-dd2vtt-files-to-create-dynamic-lighting-lines-and-lights/?pagenum=3)
9. [D&D Beyond’s 2026 Development Roadmap](https://www.dndbeyond.com/posts/2132-d-d-beyonds-2026-development-roadmap)
10. [Changelog - - D&D Beyond](https://www.dndbeyond.com/changelog)
11. [D&D Beyond Maps: How to Start Playing Today](https://www.dndbeyond.com/posts/1570-d-d-beyond-maps-how-to-start-playing-today)
12. [TaleSpire roadmap update reveals TitanCraft deal and future character creator](https://www.geeknative.com/216128/talespire-roadmap-update-reveals-titancraft-deal-and-future-character-creator/)
13. [TaleSpire - FAQ](https://talespire.com/faq)
14. [Sigil, Wizards of the Coast's VTT, Officially Launches](https://www.enworld.org/threads/sigil-wizards-of-the-coasts-vtt-officially-launches.712058/)
15. [Sigil VTT Shutting Down Oct 31, 2026: What Happens Now](https://dungeonsdeep.ai/blog/sigil-goes-dark-what-wotcs-vtt-retreat-means)
16. [Which map-making software is best for you? \[10 reviewed\]](https://www.legendkeeper.com/map-making-software/)
17. [BattleMapp](https://rpggeek.com/rpgpublisher/48715/battlemapp)
18. [Battlemap Factory Demo · Steam player count, price history and charts · SteamRaw](https://steamraw.com/app/5542630/battlemap-factory-demo)
19. [Virtual Battle Mat — Free Browser VTT Launches Premium Catalog This Week](https://www.enworld.org/threads/virtual-battle-mat-%E2%80%94-free-browser-vtt-launches-premium-catalog-this-week.718860/)
20. [Virtual Battle Mat: the easiest virtual tabletop, with real 3D miniatures](https://www.rascal.news/virtual-battle-mat-the-easiest-virtual-tabletop-with-real-3d-miniatures/)
21. [3D Virtual Tabletop in Your Browser](https://www.realmvtt.com/3d-vtt)
22. [Battlemap Editor Campaigns Update](https://www.dungeonfog.com/news/campaigns-update/)
23. [Menu](https://dungeonalchemist.fandom.com/wiki/Menu_%E2%80%93_Export)
24. [Multi-level buildings export to Foundry :: Dungeon Alchemist General Discussions](https://steamcommunity.com/app/1588530/discussions/0/604162199750068784/)
25. [Dynamic Fog](https://extensions.owlbear.rodeo/dynamic-fog)
26. [Dungeon Alchemist](https://steamcommunity.com/app/1588530/discussions/0/4631482382562711649)
27. [dm cast v110 major update](https://netox.itch.io/dungeon-map-cast/devlog/1104195/dm-cast-v110-major-update)
28. [Dynamic Fog](https://docs.owlbear.rodeo/extensions/reference/dynamic-fog/)
29. [Exporting Universal VTT (.dd2vtt) files that Owlbear Rodeo and Foundry actually import — checked against the importers' own source - DEV Community](https://dev.to/bananafestdestiny/exporting-universal-vtt-dd2vtt-files-that-owlbear-rodeo-and-foundry-actually-import-checked-n32)
30. [three.js webgpu - ambient occlusion](https://threejs.org/examples/webgpu_postprocessing_ao.html)
31. [three.js: examples/webgl\_postprocessing\_gtao.html](https://fossies.org/linux/three.js/examples/webgl_postprocessing_gtao.html)
32. [GitHub - andrewslabmd/n8ao-webgpu: Three.js WebGPU/TSL adaptation of N8AO. · GitHub](https://github.com/marioandf/n8ao-webgpu)
33. [three.js examples](https://threejs.org/examples/)
34. [TSL](https://threejs.org/docs/pages/TSL.html)
35. [Welcome to Babylon.js 9.0. Our mission is to build one of the most…](https://babylonjs.medium.com/welcome-to-babylon-js-9-0-c3edc9ee6428)
36. [3D Product Configurators in 2026: What the Data Really Supports](https://threejsresources.com/blog/3d-product-configurators-2026)
37. [Announcing Babylon.js 9.0 - Windows Developer Blog](https://blogs.windows.com/windowsdeveloper/2026/03/26/announcing-babylon-js-9-0/)
38. [Three.js Latest Version: r187 Changelog & 2026 Releases](https://www.utsubo.com/blog/threejs-2026-what-changed)
39. [GitHub - mrdoob/three.js: JavaScript 3D Library. · GitHub](https://github.com/mrdoob/three.js/)
40. [Measuring three.js r187 — eight in ten changed lines in the core were on the side of the new WebGPU renderer](https://sirocco18.jp/journal/en/threejs-r187.html)
41. [Migrate Three.js to WebGPU (2026) — The Complete Checklist](https://www.utsubo.com/blog/webgpu-threejs-migration-guide)
42. [Evaluate React Three Fiber v10 / drei 11 migration (+ WebGPU/TSL direction) · Issue #154 · Vortiago/textscene-inspector · GitHub](https://github.com/Vortiago/textscene-inspector/issues/154)
43. [Release v10.0.0-alpha.6: Going WebGPU First · pmndrs/react-three-fiber · GitHub](https://github.com/pmndrs/react-three-fiber/releases/tag/v10.0.0-alpha.6)
44. [Babylon.js](https://en.wikipedia.org/wiki/Babylon.js)
45. [WebGPU: Browser Support, Features, Limitations](https://www.testmuai.com/learning-hub/webgpu-browser-support/)
46. [GitHub - directivegames/react-three-fiber: 🇨🇭 A React renderer for Three.js · GitHub](https://github.com/directivegames/react-three-fiber)
47. [Three.js WebGPU vs WebGL: 1,000 Plants](https://digitalgarden.si/blog/threejs-webgpu-vs-webgl-instanced-plants/)
48. [Web game engines in 2026: PlayCanvas vs Three.js vs Babylon.js vs Unity WebGL](https://app.cinevva.com/blog/2026-06-09-web-game-engines-2026-comparison)
49. [The Complete Guide to Three.js Post-Processing in 2026](https://threejsroadmap.com/blog/the-complete-guide-to-threejs-post-processing-in-2026)
50. [v10 Migration Guide - Introduction - React Three Fiber](https://r3f.docs.pmnd.rs/next/migration/v10)
51. [WebGPU Browser Support in 2026: Is It Mostly Available?](https://imgtotable.com/blog/is-webgpu-mostly-available-now)
52. [WebXR Compatible Browsers (2026): Quest, Chrome, Safari & Firefox](https://threejsresources.com/webxr/browsers)
53. [WebAR Explained: How Browser AR Works on iPhone, Android and Quest](https://threejsresources.com/blog/webar-explained-browser-ar)
54. [WebXR + AI in 2026: Where the Platform Actually Is Today](https://tobias-weiss.org/content/webxr-ai-2026-platform-state/)
55. [BatchedMesh Example much slower on WebGPU than WebGL on Android · Issue #29580 · mrdoob/three.js · GitHub](https://github.com/mrdoob/three.js/issues/29580)
56. [New in SuperSplat: WebGPU and Streaming Bring Huge Performance Wins](https://blog.playcanvas.com/new-in-supersplat-webgpu-and-streaming-bring-huge-performance-wins/)
57. [v10 Breaking Changes - Introduction - React Three Fiber](https://r3f.docs.pmnd.rs/next/migration/breaking-changes)
58. [react-three-examples/docs/SPEC.md at main · pmndrs/react-three-examples · GitHub](https://github.com/pmndrs/react-three-examples/blob/main/docs/SPEC.md)
59. [Pull requests · protectwise/troika · GitHub](https://github.com/protectwise/troika/pulls)
60. [@react-three/rapier - npm](https://www.npmjs.com/package/@react-three/rapier)
61. [@sparkjsdev/spark - npm](https://www.npmjs.com/package/@sparkjsdev/spark)
62. [Spark — Open Source Gaussian Splat Renderer for three.js](https://radiancefields.com/platforms/spark)
63. [GitHub - byronknoll/visibility-polygon-js: This library can be used to construct a visibility polygon for a set of line segments. · GitHub](https://github.com/byronknoll/visibility-polygon-js)
64. [Item の仮の箱の名札が WebGPURenderer で四角になる · Issue #242 · WebXR-JP/xrift-world-components · GitHub](https://github.com/WebXR-JP/xrift-world-components/issues/242)
65. [{ "format": 0.3, "resolution": { "map\_origin": { "x": 2, "y": 1 },](https://raw.githubusercontent.com/Imagix/uvtt2fgu/main/exampleMaps/sampleMap.dd2vtt)
66. [M12: Universal VTT importer by imburk · Pull Request #32 · imburk/hextable · GitHub](https://github.com/imburk/hextable/pull/32)
67. [Dungeon Alchemist](https://steamcommunity.com/app/1588530/discussions/0/4631482569784873257)
68. [Build D&D encounters on the fly with this nifty free browser tool - Wargamer](https://www.wargamer.com/dnd/battlemapp-free-map-maker)
69. [Dungeon Alchemist](https://steamcommunity.com/app/1588530/discussions/0/3275813284145301536)
70. [Frontier Web APIs 2026: WebGPU, WebTransport & What's Production-Ready](https://www.utsubo.com/blog/frontier-web-apis-2026-production-ready)
71. [Three.js Augmented Reality (2026): WebXR AR vs. Web AR SDKs](https://threejsresources.com/ar)
72. [SuperSplat 3.0 Drops WebGL2 for a WebGPU-Only Rewrite](https://radiancefields.com/playcanvas-releases-supersplat-3.0)
73. [@dimforge/rapier3d-compat - npm](https://www.npmjs.com/package/@dimforge/rapier3d-compat)
74. [@dimforge/rapier3d-compat - npm package security analysis](https://intel.aikido.dev/packages/npm/@dimforge/rapier3d-compat)
75. [three-mesh-bvh - npm](https://www.npmjs.com/package/three-mesh-bvh)
76. [@recast-navigation/three CDN by jsDelivr - A CDN for npm and GitHub](https://www.jsdelivr.com/package/npm/@recast-navigation/three)
77. [recast-navigation - npm](https://www.npmjs.com/package/recast-navigation/v/0.8.0)
