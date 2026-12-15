# Object art: drawn in code, or not?

Date: 2026-12-10. Status: research for an open decision, not yet decided by the owner.

The question comes from creature tokens ([creature tokens, #37](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/37), now shipped). Rule 1 in `AGENTS.md` says all art is generated in code. Creatures would be the most art-heavy addition yet, so the owner asked three things:

1. What are the pros and cons of not requiring objects to be drawn in code?
2. What are the options for objects that are not drawn in code?
3. Which libraries, packages or techniques would improve objects that are drawn in code?

## The answer in brief

Keep code-drawn art as the default, and relax the rule in two narrow ways. Confidence: medium. This is a judgement built on the sourced facts below.

- **Allow original vector art that is drawn by hand in a tool and stored as path data in the code.** It is still text inside the single file, it prints sharply at any size, and it carries no license risk if the drawings are original. It costs about the same bytes as today's icons.
- **Add an optional "bring your own token images" feature.** A DM can then use any art they own. The images should live in the browser's own storage, not inside the map file, so the tool never redistributes someone else's art.
- **Do not bundle third-party art packs.** The popular battle-map packs forbid it. The packs that allow it are either too small for print or not drawn from above.
- **Improve the code-drawn art with techniques, not libraries.** A shared shading kit, a body-shape rig for creatures, and a small seeded noise helper give the largest gain per byte. Only one small library, perfect-freehand, is worth porting.

The rest of this report gives the reasons, the options and the evidence.

## What the code-drawn rule costs and buys today

These figures were measured on main on 2026-12-10, so confidence is high.

| Measure | Value |
|---|---|
| Map icons (`ICONS` in `legacy/04-render2d.js`) | About 39 KB of code for 143 entries, about 270 bytes each |
| First-person sprites (`SPRITES` in `legacy/05-raycaster.js`) | About 20 KB of code for 106 entries, about 190 bytes each |
| All object art together | About 60 KB, roughly 11% of the single-file editor |
| Single-file editor size | 526,652 bytes, against a 750,000-byte budget |
| Room left in the budget | About 223 KB |

Drawing in code is extremely compact. A single small raster token would cost more bytes than the code for ten objects. That compactness is the main reason the rule has worked so far.

## Pros and cons of dropping the rule

| | Keep everything drawn in code | Allow art that is not drawn in code |
|---|---|---|
| **Look** | Clean and consistent, but simpler than hand-painted art. Some objects are hard to draw well with code | Can look richer, especially creatures. Mixed sources can clash in style unless one artist or one pack is used |
| **File size** | About 270 bytes per icon. Room for hundreds more objects | A 256-pixel token costs roughly 11 to 27 KB after base64 encoding (estimate, low confidence). The budget holds about 8 to 18 such tokens |
| **Print quality** | Vector drawing prints sharply at any size, including one inch per square at 300 dpi | Raster art needs about 300 pixels per square to print sharply at one inch. A 128-pixel token prints soft, and a 32-pixel tile is unusable (medium confidence) |
| **Ink use** | Easy to add an outline-only, ink-saving look, because every shape is known | Painted art cannot be turned into an ink-saving look |
| **Licensing** | No risk. All art is original to the project and covered by its AGPL license | Every file needs a compatible license and a record. The most popular packs forbid bundling |
| **Determinism and tests** | Fits the seeded generators and the pixel-identical first-person check (`npm run fp-ab`) | Images decode asynchronously and need loading code. Tests must wait for decode |
| **Two forms per object** | Each object needs a map icon and a side-view sprite, so the art is drawn twice | The same problem remains. Top-down token art does not work as a side-view sprite |
| **Effort per object** | An hour or so per object with an agent, and agents can do it unattended | Finding, checking, licensing and resizing art also takes time, and it needs a person's eye |
| **Variety** | Body-shape rigs and colour variants can give many creatures from few drawings | Large libraries exist, but most cannot legally be bundled |

## Options for art that is not drawn in code

### Option A: keep the rule as it is

Everything is drawn with canvas code, as today. This option is the safest, smallest and most print-friendly. Its limit is how much quality a person or agent can get from drawing code.

### Option B: original vector art stored as path data

Draw each object in Inkscape or Figma, export it as SVG, shrink it with SVGO, and paste the path strings into a JavaScript table. The browser draws them with the built-in `Path2D` object, which accepts SVG path strings directly.

- **Size:** a simple icon is roughly 150 to 600 bytes of path data (estimate, medium-low confidence). All 149 objects at 400 bytes each would be about 60 KB, the same as today.
- **Quality:** curves and silhouettes that are awkward to write as code become easy to draw by hand.
- **Rule 1:** the drawings are original, so they are free of copyright problems. They are hand-drawn rather than generated, so rule 1 needs one sentence changed. Paths traced from other people's art, or copied from icon packs, would break rule 1.
- **Reuse:** one path set can feed both the map icon and the first-person sprite for objects that look the same from the side, such as barrels.

### Option C: bundle open-licensed art

These sources were checked for whether they can be bundled inside an AGPL-3.0-or-later program.

| Source | What it has | License | Bundle it? |
|---|---|---|---|
| [Kenney.nl](https://kenney.nl/support) | Many game art packs, mostly flat or pixel style | CC0, public domain. Confirmed on the support page | **Yes.** Confidence high. Which packs have top-down tokens was not checked |
| [Dungeon Crawl Stone Soup tiles](https://opengameart.org/content/dungeon-crawl-32x32-tiles) | 3,000+ tiles of monsters, items and terrain | Listed as CC0. The page itself blocked the check | **Yes, but too small.** At 32 pixels they are unusable for one-inch print. Confidence medium on the license |
| [game-icons.net](https://game-icons.net/about.html) | About 4,000 SVG icons, including monsters | CC BY 3.0, confirmed. Each use must credit the author | **Probably yes, with a credits notice.** The icons are emblems seen from the side or front, not tokens seen from above. Confidence medium |
| [Battle for Wesnoth art](https://wiki.wesnoth.org/Wesnoth:Copyrights) | Fantasy units and terrain | GPL v2 or later, or CC BY-SA 4.0 | **Yes in principle,** file by file. The units are drawn from the side, not from above. Confidence medium |
| [OpenGameArt.org](https://opengameart.org) | A large library with mixed licenses | Set per asset | **Per asset only.** Accept CC0 and CC BY. CC BY-SA works only through its one-way GPLv3 compatibility. Reject anything non-commercial |
| [Forgotten Adventures](https://www.forgotten-adventures.net/info/) | A large library of tokens and map assets | Custom license. It forbids embedding assets or tokens in mapmaking software or virtual tabletops. Confirmed on the info page | **No.** Confidence high |
| [2-Minute Tabletop](https://2minutetabletop.com/faq/license-and-attribution/) | Maps and token sets | Custom terms, many items CC BY-NC 4.0, and no redistribution | **No.** Non-commercial terms fail the FSF test for free licenses. Confidence high |
| Dungeondraft community packs | Thousands of packs | Set by each creator; most forbid redistribution | **No,** unless one pack states CC0 or CC BY. Confidence medium |
| Tom Cartos | Not found | Unknown | Unverified. Do not rely on it |

License compatibility, from the FSF license list and Creative Commons:

- **CC0** is compatible with the GPL family. Confidence high.
- **CC BY 4.0** is compatible with all GPL versions. The credit must ship with the file. Confidence medium: the FSF page was rate-limited during the check, and a search summary of the same page agreed.
- **CC BY-SA 4.0** is one-way compatible with GPLv3. Art used this way becomes part of a GPLv3-family work, and AGPL is in that family. Confidence medium: the AGPL step is inferred.
- **CC BY-NC** is not a free license, so it cannot be bundled. Confidence high.
- **GPL-2.0-only** art is not compatible with GPLv3 or AGPL. "GPL v2 or later" art is fine. Confidence high.

What option C means in practice: no source has CC0 top-down creature tokens that are large enough to print and that cover a full monster list. Bundling art would mean mixing several sources, which would clash in style.

### Option D: bring your own art

Let the DM import their own PNG or SVG images as tokens or objects. Dungeondraft, Wonderdraft, Inkarnate, Owlbear Rodeo and Foundry VTT all offer this, and it removes the "limited to what is provided" complaint that early Dungeon Alchemist reviews raised.

- **Where to store the images.** Putting them inside the saved map as base64 text adds about 33% to each image, and a shared map would republish someone else's art. Storing them in the browser's IndexedDB, with only a name or hash in the map, avoids both problems. Confidence medium; this is design reasoning, not a sourced fact.
- **Privacy.** Photos can carry location data in their metadata, so the importer should strip it.
- **Licensing.** The DM is responsible for the art they import, and the tool does not distribute it. This is how the large editors handle it.
- **Print.** Imported images print only as sharply as their resolution allows. The importer can warn when an image is under about 300 pixels per square.

### Option E: AI-generated art

- **Copyright.** The US Copyright Office's January 2025 report on copyrightability says prompts alone do not give enough human control for copyright. A work with enough human authorship can still be protected. Confidence high on that summary.
- **What it means here.** Purely generated images may have no copyright owner. The project could not then hold AGPL terms over them, and anyone could reuse them. That is an inference, not a ruling. Confidence medium.
- **Other risks.** The questions about training data are not settled. Some art communities reject AI content; 2-Minute Tabletop's terms exclude it, for example. Model terms differ and change, and this research did not read the primary model licenses. Confidence low on model terms.

### Option F: commission an artist

Pay an artist to draw a creature set under CC0 or CC BY. This gives one consistent style and a clean license. Cost and schedule were not researched.

## How comparable tools get their art

| Tool | How its art is made | Users can import art? |
|---|---|---|
| Dungeondraft | Hand-made raster assets, plus third-party packs | Yes, as asset packs |
| Inkarnate | Hand-painted raster stamps: 787 free, 25,000+ on the paid plan | Yes, on the paid plan |
| Dungeon Alchemist | 3D models, placed automatically | Yes, added after launch |
| Dungeon Scrawl | Procedural line drawing with a crosshatched, hand-drawn look | Not confirmed |
| Watabou's generators | Fully procedural, exported as SVG or PNG | No |
| Owlbear Rodeo, Foundry VTT | Little built-in art; users bring their own | Yes, as the main path |
| DungeonFog | Raster props, 3,000+ items | Yes, with upload limits |

Patterns, with medium confidence unless marked:

- The large editors start from hand-made raster art and rely on imports and third-party packs.
- Licensing is where bundled art gets messy. Even Dungeon Scrawl mixes CC BY, CC BY-NC and CC0 contributor art.
- Procedural tools such as Watabou's and Dungeon Scrawl keep a recognisable, coherent look. The research found no source calling that look generic (low confidence).
- **Printing is poorly served.** Dungeon Scrawl's paid plan exports paginated PDFs at real size, with colour or black-and-white textures (high confidence). Inkarnate users are still asking for a black-and-white battle-map style. Other DMs convert colour images to black and white with separate tools. A code-drawn, ink-saving print look would stand out. That supports backlog rows 2 to 4 ([#33](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/33), [#34](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/34), [#35](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/35)).

## Making code-drawn objects better

The single-file editor allows no npm dependencies, no build step and no network requests. A small library could be pasted in, but it would use budget and could break the determinism rules. The research therefore favours techniques over libraries.

### Libraries

| Library | What it adds | Size, minified | License | Verdict for the single file |
|---|---|---|---|---|
| Path2D with SVG path strings | Stored vector shapes, reusable and transformable | Built into the browser | n/a | **Use.** It is the base of option B |
| [perfect-freehand](https://github.com/steveruizok/perfect-freehand) 1.2.3 | Tapered, pressure-style strokes from a list of points | About 1 to 2 KB (estimate) | MIT | **Port its idea.** Good for tails, claws, vines and roots. Released 2026-02-01 |
| [simplex-noise](https://www.npmjs.com/package/simplex-noise) 4.0.3 | 2D, 3D and 4D noise; it takes any random function, so the seeded stream works | About 2 KB | MIT | **Optional.** A hand-written value noise of about 40 lines does the same for fur, stone and bark |
| [Rough.js](https://github.com/rough-stuff/rough) 4.6.6 | A hand-drawn, sketchy look, with a seed option for repeatable output | About 26 KB | MIT, confirmed | **Only for a sketch-style look.** Some fill styles may not honour the seed (medium confidence). At 64 pixels, wobbly lines tend to read as noise |
| Zdog 1.1.3 | Rounded pseudo-3D shapes | About 28 KB | MIT | Skip. Dormant since January 2022, with a toy-like look |
| Paper.js, Two.js | Scene graphs, path operations, SVG import | 46 KB or more | MIT | Skip. Too heavy, and they duplicate the renderer |
| d3-path | A path builder | About 2 KB | ISC | Skip. It adds nothing over Path2D |
| SVGO 4.1.0 | Shrinks SVG path data | Authoring tool only, never shipped | MIT | **Use** at authoring time for option B |
| pixi-filters 6.1.5 | Glow, drop shadow and outline for PixiJS | npm package | MIT (from memory) | Phase 2 only, which decision D4 (phase 1 first) has paused |

### Browser features to use, and one to avoid

- **Use** `shadowBlur` and `shadowColor` for soft drop shadows, radial and linear gradients for light, and `globalCompositeOperation` modes such as `multiply` and `source-atop` for shading clipped to a shape. They work in every current browser.
- **Avoid** `ctx.filter` (blur and drop-shadow filters) as a dependency. Safari support has been unreliable and the sources conflict. If it is used, detect support and fall back. Confidence: high that it cannot be relied on.
- **Avoid** SVG filter textures such as `feTurbulence` in first person. They decode asynchronously and are not guaranteed to be byte-identical across browsers, which would break `npm run fp-ab`. Confidence medium.

### Techniques

- **Body-shape creature rig.** Each creature is a list of ellipses and capsules (head, body, limbs, tail, wings) with a few seeded settings: size, limb count, horns and palette. Six body shapes (standing humanoid, four-legged beast, snake, winged flyer, blob and dragon) could cover most of a 35-creature list. Estimated at 5 to 10 KB and two to three days. This is the best fit for creature tokens.
- **Mirrored-mask sprites.** Dave Bollinger's method fills a small template grid from a seed, mirrors it left to right, then outlines and colours it. It gives many small, varied monsters cheaply. Rewrite it from the description, with the seeded stream in place of `Math.random`, rather than copying a port whose license was not verified.
- **L-system trees.** A few rewrite rules and a turtle give trees, bushes, vines and coral, in about 40 lines. They are deterministic by nature.
- **A shared shading kit.** Helpers for rim light, contact shadow, gradient fill, outline and highlight, used across all 149 objects. Estimated at 2 to 4 KB and one day. This is likely the largest visible gain per hour, because it lifts every object at once.
- **Watabou's look as inspiration.** His generators use flat fills, thick dark outlines and hatching. Borrow the style, not the code or assets: his source is not public.

### Recommended order

1. Build the shading kit. It lifts all existing objects at once.
2. Build the body-shape rig for creature tokens ([#37](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/37)).
3. Write a small seeded noise helper and L-system trees.
4. If the owner accepts option B, redraw the 20 to 30 weakest objects as hand-drawn path data.
5. Add bring-your-own art (option D) as its own backlog row, after the print work.

## The decision for the owner

How should object art be made from now on?

| Choice | What it means | Recommendation |
|---|---|---|
| **A. Keep the rule** | All art drawn in code, as today | Safe, but it caps quality where code drawing is hard |
| **A + B. Also allow original hand-drawn paths** | Rule 1 gains one sentence: original vector paths drawn by hand may be stored as data | **Recommended,** together with D |
| **D. Add bring-your-own images** | The DM imports their own art, stored in the browser and not in the map | **Recommended** as a later backlog row |
| **C. Bundle open-licensed packs** | CC0 or CC BY art shipped in the file, with a credits list | Not recommended now: nothing suitable is top-down, printable and complete |
| **E. Generate art with AI** | Images from an image model | Not recommended: unclear copyright, and some art communities object to it |

If the owner chooses A + B, rule 1 in `AGENTS.md` changes to say so, the decision is recorded in `docs/TRANSITION.md`, and the content skill ([#36](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/36)) teaches the path-data workflow.

## What was verified and what was not

- **Measured in the repo:** the icon and sprite sizes and the file budget.
- **Checked against the primary page:** Forgotten Adventures' ban on embedding, game-icons.net's CC BY 3.0 license, Kenney's CC0 license, Rough.js's MIT license and seed option, and the Copyright Office's statement on prompts.
- **Not checked against the primary page:** the FSF compatibility wording (the page was rate-limited) and the CC0 license of the Dungeon Crawl tiles (the page blocked the check). Search summaries of both pages agreed with the claims.
- **Estimates, not measurements:** token sizes in KB, path-data sizes, and the library sizes for perfect-freehand, Zdog and d3-path.
- **Not researched:** the cost of commissioning an artist, Tom Cartos's terms, Kenney's pack list, and the primary license texts of image models.

## Sources

- FSF license list: https://www.gnu.org/licenses/license-list.html
- Creative Commons, compatible licenses: https://creativecommons.org/share-your-work/licensing-considerations/compatible-licenses/
- US Copyright Office, Part 2 announcement: https://www.copyright.gov/newsnet/2025/1060.html
- Forgotten Adventures license summary: https://www.forgotten-adventures.net/info/
- 2-Minute Tabletop license: https://2minutetabletop.com/faq/license-and-attribution/
- Kenney support page: https://kenney.nl/support
- game-icons.net about page: https://game-icons.net/about.html
- Dungeon Crawl 32x32 tiles: https://opengameart.org/content/dungeon-crawl-32x32-tiles
- Wesnoth copyrights: https://wiki.wesnoth.org/Wesnoth:Copyrights
- Rough.js: https://github.com/rough-stuff/rough and its seed release note, https://roughjs.com/posts/release-4.0/
- simplex-noise README: https://cdn.jsdelivr.net/npm/simplex-noise@4.0.3/README.md
- perfect-freehand: https://github.com/steveruizok/perfect-freehand
- MDN, canvas filter: https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/filter
- Inkarnate FAQ: https://inkarnate.com/faq
- Dungeon Scrawl Pro features: https://help.roll20.net/hc/en-us/articles/16981022708247-Dungeon-Scrawl-Pro-Features
- Dungeondraft asset import guide: https://dungeondraft-encyclopaedia.gitbook.io/guide/custom-assets-and-mods/importing-assets
- Dungeon Alchemist import notes: https://steamdb.info/patchnotes/12079819
- Watabou FAQ: https://watabou.github.io/faq.html
- Foundry VTT asset management: https://foundryvtt.com/article/asset-management/
