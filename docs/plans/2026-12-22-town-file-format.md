# The town file: what to settle before anyone can save a town

**Status: proposed, not approved.** Nothing in this document is built. The owner has the questions at the end to answer.

The town core is in `src/town/core/`, and no page uses it yet. The format can change freely until a published version lets a game master save a town. After that, every saved town must keep opening. This document says what should be right before that day.

## The recommendation in short

| Point | Recommendation |
|---|---|
| Things from a newer version | Keep them. Never drop them, and never refuse a whole town for one unknown kind. |
| Secret things | Put `secret` into version 1. A Player copy leaves secret things out completely. |
| Locked things | Keep `locked` as it is, and read only `true` as locked. |
| Buildings and battle maps | The town file carries the battle maps of its buildings. A missing map never stops a town from opening. |
| Trace pictures | Keep them inside the file. Keep them out of every Player copy. |
| Units | Keep feet, with the origin at the top left corner. |
| Ids | Never give an id twice, also after saving and opening again. |
| Version and migrations | Use one version number, a list of migrations, and a written rule for raising the number. |
| Looks after an update | Store which rules draw the water, the road curves and the trees. |
| Nine lists or one | Keep the nine lists, and export to another tool when one needs it. |
| Keeping automatically | Use the rules of Earlier maps, in a store of its own. |

## What the format is today

The format is the prototype's, ported without change to `src/town/core/document.ts`.

- A town has `format` (`five-foot-step-town`), `version` (1), `name`, `style` and `size` in feet.
- It has nine lists: roads, waters, buildings, woods, fields, walls, objects, names and trace pictures.
- Every entry has an `id` that no other entry in the file has. Each entry is on its own line of the file.
- The file holds what the game master drew. The app works out the trees of a wood, chimneys, shrubs and footpaths again each time.
- A file from a higher version is refused with a message that says to update the app.
- A damaged entry refuses the whole file and names the entry. Nothing is half read.

The points below compare this with an unpublished draft of a shared place file. They use its ideas and copy none of its text.

## 1. Unknown fields and unknown kinds from a newer version

**Today.** An unknown field inside an entry survives opening and saving. An unknown field of the town itself is dropped without a word. An unknown style opens as Painted, and saving writes Painted over it. One unknown kind, such as a new building, refuses the whole town. The draft says that a reader keeps every field it does not understand.

**Recommendation.**

- Keep unknown fields everywhere, on the town as well as on its entries.
- Keep an unknown style in the file, and draw the town as Painted.
- Keep an entry of an unknown kind. Draw it as a plain mark that can be selected, moved and deleted. A Player copy leaves it out.
- Still refuse an entry that is damaged, such as a line with text where a number belongs.

**Why.** Battle maps already keep unknown floors, objects and settings, and a town should behave the same way. A game master may have an old copy of the app in a second browser. That copy must not destroy work by saving.

**What a game master notices.** A town from a newer version opens. A short note says how many things are shown as plain marks. It is a note, not a question.

**Cost.** The checks, the drawing and the handles must each cope with a kind they do not know. This is the largest change in this document.

## 2. Secret things, and what a Player copy shows

**Today.** The format has no secret things and no private notes. A town has no Player copy. The draft marks a feature as secret and keeps private text in notes of their own.

**Recommendation.**

- Any entry may carry `"secret": true`.
- Private text lives only in a `notes` list of the town. Each note points at the id of an entry, or at a place.
- A Player copy starts from a copy of the town. Secret entries and their names are removed from it.
- All notes, trace pictures, unknown kinds and battle map links are removed from it too.
- The picture or file for players is then made from that stripped town. Nothing is painted over afterwards.

**Why.** The field must be in version 1, even if the switch comes later. A version that does not know `secret` keeps the field and still shows the thing to players. A later version cannot repair the copies that the older one already made.

Removing before drawing also removes the traces of a secret. A secret house then has no footpath and no gap among the trees. Trace pictures go because they are often the game master's own secret sketch.

**What a game master notices.** A Secret switch on a selected thing. Secret things look faint on the game master's screen. The Player copy looks as if they were never there.

## 3. Locked things

**Today.** `"locked": true` stops a thing from being moved, deleted or dragged by a handle. Copying a locked thing gives an unlocked copy. The file's checks do not look at the field, so the text `"no"` counts as locked.

**Recommendation.** Keep the field. Read `true` as locked and anything else as unlocked. Do not refuse a file for it.

**Why.** A lock protects against a slip of the hand. It is not worth losing a town over. The draft also lets a lock stop another tool from changing a feature, which this field can do later unchanged.

**What a game master notices.** Nothing new. A locked inn stays where it is until the game master unlocks it.

## 4. A building and its battle map, also when the map is missing

**Today.** The file holds no link. In the prototype only an inn opens, and every inn opens the same example map. The draft links a feature to a map and stores a fingerprint of the map.

**Recommendation.**

- The town has a `maps` block. It holds battle maps in their normal saved form, each under the map's own `id`.
- A building that opens has `"map": "<that id>"`.
- Saving a town to a file writes the maps with it. A battle map can still be saved as a file of its own.
- When the block has no map under that id, the building says that its map is not in this town. It offers to choose a saved map or to start a new one. The link stays until the game master changes it.
- A missing or damaged battle map never stops the town from opening.

**Why.** A game master moves one file to the computer at the table, and expects the inn to open there. A link to a map that one browser keeps cannot travel. A fingerprint is needed only when the map lives somewhere else, so this design does not need one.

**What a game master notices.** One file holds the town and its insides. The file is larger. The source comments of the kept-map store note that one large map takes 742,000 characters.

**The cost of the other choice.** A file with links only stays small. The game master must then carry each battle map along and connect it again by hand.

## 5. Trace pictures inside the file, and the file's size

**Today.** A trace picture is stored in the file as text. The prototype's interface shrinks a large picture to 1600 pixels on its longer side. It warns when the pictures pass 40 million characters. Opening has no size limit. The invented sample town has 95 buildings and no pictures, and its file is 42 thousand characters.

**Recommendation.**

- Keep the pictures inside the file, and keep the 1600 pixels and the warning.
- Never refuse to open a town because it is large. A town that was saved must open.
- Never put a trace picture in a Player copy.
- In the browser's own store, keep each picture apart from the town text.

**Why.** One file that holds everything is simple to move and to back up. Keeping pictures apart in the browser means that each small edit does not rewrite every picture.

**What a game master notices.** A town with pictures makes a large file. A message appears when it is very large.

**Not measured.** Nobody has measured the time to save a town with 40 million characters of pictures.

## 6. Units

**Today.** Every distance is in feet, to a tenth of a foot. The first number grows to the east and the second to the south. Angles are degrees, where 0 points east and 90 points south. A town is from 200 to 6000 feet on each side. The draft uses the same feet and the same corner.

**Recommendation.** Keep this, and write it into `docs/SCHEMA.md`. A battle map square is 5 feet, so no conversion factor belongs in the file.

**Why.** All the geometry, the limits and the sample town are already in feet. A second unit would need a conversion in every reader, for no gain.

**What a game master notices.** Nothing.

## 7. Ids

**Today.** An id is a word and a number, such as `building-1`. It is never given twice in one sitting. After saving and opening again, the id of a deleted thing can be given out again. The draft says that an id is never reused.

**Recommendation.** Store a counter in the town, `nextId`, that only goes up. Undo does not lower it. Never renumber ids in a migration.

**Why.** Notes and battle map links point at ids. A reused id would attach an old note to a new house. An id also decides where a house's chimney and shrubs are, so renumbering would change the picture.

**What a game master notices.** Nothing.

## 8. The version number and migrations

**Today.** The version is 1. A higher number is refused. A lower number than 1 is refused. There is no list of migrations.

**Recommendation.**

- Keep one whole number.
- Raise it only when an older app would damage or misread the town. A new optional field, or a new kind, does not raise it, because point 1 keeps both.
- Add a list of migrations, one for each step, with a test for each. Never change a migration after it is published. This is the rule that battle maps follow.
- Freeze version 1 on the day the first published version can save a town.

**Why.** One number is easy to check. Raising it locks older copies out, so it should happen only when that protects a town. Tested migrations are how battle maps have kept opening.

**What a game master notices.** Old towns always open. A town that an old copy cannot read says to update the app.

## 9. A saved town that looks the same after an update

**Today.** The file holds what was drawn, and code works out how it looks.

- Water strokes are joined into one shore. The code closes gaps of up to 10 feet and fills thin islands.
- A road's points become a smooth curve, and widths blend where two roads meet end to end.
- Trees, chimneys, shrubs and footpaths are worked out from ids and positions.

A later change to any of this code would change every saved town. The prototype's notes also leave straight roads and sharp corners undecided. Today a clicked road is one curve through its points, and it can bow far from a straight line.

**Recommendation.**

- Store a number, `detail`, that says which rules drew the water, the roads and the small things. Keep the old rules for old towns.
- Decide about straight roads before version 1. Allow `"straight": true` on a road, and keep the curve as the normal road.

The draft stores the generator's version for the same reason as `detail`.

**Why.** Battle maps promise that an old seed keeps its map. A town that a game master has described to players should not change either. A shore that moves can put a house in the water. A road with sharp corners cannot be saved until the file can say so.

**What a game master notices.** A town looks the same next year. A road can have sharp corners where the game master wants them.

**Cost.** The old rules must stay in the app for as long as old towns can be opened.

## 10. Nine lists, or one list of features

This is the most costly choice to change after a town has been saved.

**Today.** The town has nine lists, one for each kind of thing, and each list has its own fields. The draft has one list of features, each with a kind and a shape: a point, a line or an area. The draft also has a revision number that rises with each accepted change.

**Recommendation.** Keep the nine lists. Do not make the town file the shared file. Write an export when another tool needs one. Add no revision number yet.

**Why.** The store, the history, the file's checks and the tests all work list by list. Each list has its own required fields, which one list would have to check by kind. An export can be written at any time, because every entry has an id and every distance is in feet. A height or a revision number can be added later without a new version.

**What a game master notices.** Nothing now. Later there would be an export for the other tool.

**The cost of the other choice.** One list means rewriting much of the ported core now. Changing after people have saved towns also needs a migration.

## Two faults to fix before version 1

The port changed no behaviour, so both are still there. `tests/town/file-safety.test.ts` records each as a test that is expected to fail.

1. **A name can be given to a name.** When the first name is then deleted, the town saves but does not open again. The prototype's interface cannot name a name, but the core allows it. The fix is to refuse such a name in the store and in the file's checks.
2. **A field can carry a brush stroke as its shape.** The file opens, and then drawing it fails. The prototype's interface cannot make such a field. The fix is to refuse that shape for a field.

The checks also do not look at `closed` on water, `hidden` or `name` on a trace picture, or `locked`. Each should be read as point 3 reads `locked`.

## Keeping a town automatically

**The rules that battle maps follow** are in `src/editor/earlier-maps.ts`. A town should follow the same rules.

1. Every town is kept in the browser, not only the last one.
2. A blank town, a sample or an opened file is kept from its first edit. A town that arrives any other way is kept at once.
3. The newest ten towns that nobody edited are kept. An edited town is removed only when the game master asks.
4. When two tabs change one town, both versions are kept.
5. The app does not give up the only copy of a town. When the browser refuses to store it, the app says so and tells you to save a file.
6. No question appears when nothing is wrong.

**Recommendation: a store of its own, with the same code for its rules.** `createWebKeptMaps` in `src/platform/web-kept-maps.ts` already takes a database name, and `src/platform/kept-rule.ts` does not care what a text holds.

Sharing the battle maps' store would cause these problems.

- The Earlier maps list shows every record in the store, so a town would appear among the battle maps.
- The battle map code reads a text as a map only when it has levels.
- The limit of ten unedited records would count towns and maps together.
- A record carries a battle map setting, which a town does not have.
- A copy of the editor from before the change would list towns that it cannot open.

The battle maps' autosave slot is in the browser's small storage, which holds about 5 million characters. A town with pictures does not fit there. A town should have its own slot for the town text without its pictures. The app must treat a full slot as normal and rely on the store.

**What a game master notices.** Towns are there again after closing the page. They do not mix with the battle maps.

## Questions only the owner can answer

1. **A town from a newer version has things that this copy does not know. Should it open?**
   Recommended: yes. Keep those things, show them as plain marks, and say how many there are.
2. **Should a saved town carry the battle maps of its buildings, even though the file grows?**
   Recommended: yes. One file is what you take to the table.
3. **Should secret things be in the very first version that saves a town?**
   Recommended: yes. At least the file and the Player copy must understand them from the first day.
4. **Should a trace picture ever appear in a Player copy?**
   Recommended: never. It is often your own sketch with your own notes.
5. **If the drawing of water, roads or trees improves later, should your old towns keep their old look?**
   Recommended: yes, as your old battle map seeds keep their maps.
6. **Should towns have their own list, apart from Earlier maps?**
   Recommended: yes, their own list. One window with two headings could come later.
7. **Should you be able to draw a road with straight parts and sharp corners?**
   Recommended: yes, as a choice for each road. A curve stays the normal road.
8. **Must another tool read a town file exactly as it is, or is an export enough?**
   Recommended: an export is enough. The town file can then stay simple for this app.
