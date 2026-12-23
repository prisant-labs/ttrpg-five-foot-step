# The town file: what to settle before anyone can save a town

**Status: proposed, not approved.** Nothing in this document is built. The owner has the questions at the end to answer.

The town core is in `src/town/core/`, and no page uses it yet. The format can change freely until a published version lets a game master save a town. After that, every saved town must keep opening. This document says what should be right before that day.

## The recommendation in short

| Point | Recommendation |
|---|---|
| Things from a newer version | Keep them. A written table says which changes an older copy cannot take. |
| Secret things | Put `secret` into version 1. A Player copy holds only what a written list names. |
| Locked things | Keep `locked` as it is, and read only `true` as locked. |
| Buildings and battle maps | The town file carries each building's map under a key of its own. A missing map never stops a town from opening. |
| Trace pictures | Keep them inside the file and out of every Player copy. A missing picture never stops a town from opening. |
| Units | Keep feet, with the origin at the top left corner. |
| Ids | Never give an id twice, also after saving and opening again. The code does not do this yet. |
| Version and migrations | Use one version number, a list of migrations, and a written rule for raising the number. |
| Looks after an update | Store which rules draw the water, the road curves and the trees. |
| Nine lists or one | Keep the nine lists, and export to another tool when one needs it. |
| Keeping automatically | Use the rules of Earlier maps, in a store of its own. |

## What the format is today

The format is the prototype's, ported without change to `src/town/core/document.ts`.

- A town has `format` (`five-foot-step-town`), `version` (1), `name`, `style` and `size` in feet.
- It has nine lists: roads, waters, buildings, woods, fields, walls, objects, names and trace pictures.
- Every entry has an `id` that no other entry in the file has. Each entry is on its own line of the file.
- The order inside a list is part of the format, and it must be kept. Later water strokes, woods and clearings act on earlier ones.
- The file holds what the game master drew. The app works out the trees of a wood, chimneys, shrubs and footpaths again each time.
- A file from a higher version is refused with a message that says to update the app.
- A damaged entry refuses the whole file and names the entry. Nothing is half read.

The points below compare this with an unpublished draft of a shared place file. They use its ideas and copy none of its text.

## 1. Unknown fields and unknown kinds from a newer version

**Today.** An unknown field inside an entry survives opening and saving. An unknown field of the town itself is dropped without a word. An unknown style opens as Painted, and saving writes Painted over it. Any other unknown word, or a number over a limit, refuses the whole town. The draft says that a reader keeps every field it does not understand.

**Recommendation.**

- Keep unknown fields and unknown lists, on the town as well as on its entries.
- A word of the right type that this copy does not know is new, not damaged. So is a number over a limit.
- A wrong type or a missing value is damage, and still refuses the town. An example is a line with text where a number belongs.
- A name or a note whose thing is not found is kept and hidden. It never refuses the town.
- Settle every word list and every limit now, as the two tables below do. An older copy cannot be repaired after version 1 is frozen.

"Kept" means that the file holds the value unchanged, and this copy draws something it knows. "New version" means that a later app raises the version number, so this copy asks for an update.

| Word list | A new word | Why |
|---|---|---|
| Road kind | Kept, drawn as a lane | Only its look differs. |
| Crossing | Kept, and the app chooses one | The road is still there. |
| Building kind | Kept, drawn as a house of the same size | The place and the size are known. |
| Roof | Kept, drawn as shingle | Only its look differs. |
| Door side | Kept, drawn on the south side | Only its look differs. |
| Crop | Kept, drawn as fallow ground | The outline is known. |
| Field edge | Kept, drawn with no edge | The field is still there. |
| Wall kind | Kept, drawn as a stone wall | The line is known. |
| Object kind | Kept, drawn as a plain mark | The place is known. |
| Style | Kept, drawn as Painted | Only the look differs. |
| Picture format of a trace | Kept, shown as an empty frame | See point 5. |
| A whole new list | Kept, not drawn | This copy cannot know what it holds. |
| Shape of a wood or field | New version | This copy cannot know where it lies. |
| Water stroke that adds or erases | New version | A third word would change where the water is. |
| Wood that plants or clears | New version | A third word would change where the trees are. |

| Limit today | A later app goes over it | Why |
|---|---|---|
| A map is 200 to 6000 feet on a side | New version | This copy cannot show the whole map. |
| A building has 1 to 6 floors | Kept, drawn with 6 floors | Only its height differs. |
| An object is 0.2 to 5 times its size | Kept, drawn at the limit | Only its own look differs. |
| A colour is 0 to 99 | Kept, drawn in the first colour | Only its own look differs. |
| A road is 1 to 200 feet wide | Kept, drawn at the limit | Its line is unchanged. |
| A water or brush stroke is 1 to 1000 feet wide | New version | The shore or the trees would move. |
| A building is 1 to 1000 feet long and deep | Kept, drawn at the limit | Only its own look differs. |
| A rectangle or circle is 1 to 10,000 feet | New version | The woods and fields would change. |
| A trace picture is 1 to 100,000 feet | Kept, drawn at the limit | Only its own look differs. |
| A line has at most 5000 points | New version | A shortened line goes somewhere else. |
| A name has at most 200 characters | Kept, shown cut short | The text is not lost. |
| Every number is under one million | New version | Nothing this large can be drawn safely. |
| Nothing but a trace picture stands more than 60,000 feet from the corner of the map | New version | The map cannot be worked out in good time. |

A tree mix and the strength of a trace picture run from 0 to 1 by their meaning. A value outside that is damage.

**Why.** Battle maps already keep unknown floors, objects and settings. They drop unknown wall types and unknown fields of a level. A town should lose neither. A game master may have an old copy of the app in a second browser. That copy must not destroy work by saving.

**What a game master notices.** A town from a newer version opens. A short note says how many things are shown in a simpler way. It is a note, not a question. A few changes ask for an update instead.

**Cost.** The checks, the drawing and the handles must each cope with a word they do not know. This is the largest change in this document.

## 2. Secret things, and what a Player copy shows

**Today.** The format has no secret things and no private notes. A town has no Player copy. The draft marks a feature as secret and keeps private text in notes of their own.

**Recommendation.**

- Any entry may carry `"secret": true`.
- Private text lives only in a `notes` list of the town. Each note points at the id of an entry, or at a place.
- A Player copy is built from nothing, out of a written list of fields and kinds. Only what the list names goes in.
- So everything else is left out: unknown fields, unknown kinds and unknown lists.
- Secret entries are left out. So is every name that belongs to an entry that is left out.
- Notes, trace pictures, battle map links and the whole `maps` block are left out. The maps hold secret doors, traps and private notes.
- The picture or file for players is then made from that new town. Nothing is painted over afterwards.
- When a Player copy is built, add a test. It puts a marker word in every private place and searches the player file for it.

**Why.** A list of things to remove misses whatever a later version adds. An older app must not hand players a newer private field. A list of things to include cannot make that mistake.

The `secret` field must be in version 1, even if the switch comes later. A version that does not know it keeps the field and still shows the thing to players.

Building from the list also removes the traces of a secret. A secret house then has no footpath and no gap among the trees.

**What a game master notices.** A Secret switch on a selected thing. Secret things look faint on the game master's screen. The Player copy looks as if they were never there.

**Not built.** There is no Player copy of a town yet, so no test can check this today.

## 3. Locked things

**Today.** `"locked": true` stops a thing from being moved, deleted or dragged by a handle. Copying a locked thing gives an unlocked copy. The file's checks do not look at the field, so the text `"no"` counts as locked.

**Recommendation.** Keep the field. Read `true` as locked and anything else as unlocked. Do not refuse a file for it.

**Why.** A lock protects against a slip of the hand. It is not worth losing a town over. The draft also lets a lock stop another tool from changing a feature, which this field can do later unchanged.

**What a game master notices.** Nothing new. A locked inn stays where it is until the game master unlocks it.

## 4. A building and its battle map, also when the map is missing

**Today.** The file holds no link. In the prototype only an inn opens, and every inn opens the same example map. The draft links a feature to a map and stores a fingerprint of the map.

A battle map has an id of its own, but that id does not mean one version of a map. A map that is opened again and renamed keeps its id. Two tabs that change one map keep two versions with the same id.

**Recommendation.**

- The town has a `maps` block. Each map in it has a key that the town makes, such as `map-1`.
- A building that opens has `"map": "<that key>"`.
- Each map is stored as the exact text of a saved battle map, held as one string.
- A map that nobody changed is written back as that same text, character for character.
- Choosing a saved map for a building copies it into the town under a new key. Two inns made from one map stay apart.
- The copy in the town is the building's map. An edit made after opening it from the building is saved in the town.
- A change to the same map in Earlier maps does not reach the town, and the other way round. Neither replaces the other.
- Saving a town to a file writes the maps with it. A battle map can still be saved as a file of its own.
- When the block has no map under that key, the building says so. It offers to choose a saved map or to start a new one.
- A missing or damaged battle map never stops the town from opening. The link stays until the game master changes it.

**Why.** A game master moves one file to the computer at the table, and expects the inn to open there. A key made by the town cannot collide. Keeping the exact text means that an older copy loses nothing from a map it never opened.

**What is still lost.** An older copy that opens and edits a newer map drops unknown wall types and unknown level fields. That is how the battle map editor reads maps today. A fix belongs to the battle map editor, not to the town file.

**What a game master notices.** One file holds the town and its insides. Changing an inn inside a town changes that town only. The file is larger. The source comments of the kept-map store note that one large map takes 742,000 characters.

**The cost of the other choice.** A file with links only stays small. The game master must then carry each battle map along and connect it again by hand.

## 5. Trace pictures inside the file, and the file's size

**Today.** A trace picture is stored in the file as text. The prototype's interface shrinks a large picture to 1600 pixels on its longer side. It warns when the pictures pass 40 million characters. Opening has no size limit. A trace entry without its picture refuses the whole town. The invented sample town has 95 buildings and no pictures, and its file is 42 thousand characters.

**Recommendation.**

- Keep the pictures inside the file, and keep the 1600 pixels and the warning.
- Never refuse to open a town because it is large. A town that was saved must open.
- Allow a trace entry without its picture. A missing picture never stops a town from opening.
- Show such an entry as an empty frame with its name, at its place and size. The game master can choose the picture again.
- Never put a trace picture in a Player copy.
- In the browser's own store, keep each picture apart from the town text.

**Why.** One file that holds everything is simple to move and to back up. Keeping pictures apart in the browser means that each small edit does not rewrite every picture. A browser can then lose a picture and keep the text, and the town must still open.

**What a game master notices.** A town with pictures makes a large file. A message appears when it is very large. After a lost picture, an empty frame shows where it was.

**Not measured.** Nobody has measured the time to save a town with 40 million characters of pictures.

## 6. Units

**Today.** Every distance is in feet. The app's own edits write distances and angles to a tenth. A file may hold finer numbers, and they are kept. The first number grows to the east and the second to the south. Angles are degrees, where 0 points east and 90 points south. A town is from 200 to 6000 feet on each side. The draft uses the same feet and the same corner.

**Recommendation.** Keep this, and write it into `docs/SCHEMA.md`. A battle map square is 5 feet, so no conversion factor belongs in the file.

**Why.** All the geometry, the limits and the sample town are already in feet. A second unit would need a conversion in every reader, for no gain.

**What a game master notices.** Nothing.

## 7. Ids

**Today.** An id made by the app is a word and a number in base 36, such as `building-1` or `building-a`. Many ids in the sample town are plain words, such as `east-road`.

While a town is open, the app never makes the same new id twice. The id of a deleted thing that came from the file can be given again. That happens once no kept undo step holds the thing, or after saving and opening. The draft says that an id is never reused.

**Recommendation.** Store a counter in the town, `nextId`, that only goes up. Undo does not lower it. Never renumber ids in a migration.

**Why.** Notes and battle map links point at ids. A reused id would attach an old note to a new house. An id also decides where a house's chimney and shrubs are, so renumbering would change the picture.

**What a game master notices.** Nothing.

## 8. The version number and migrations

**Today.** The version is 1. A higher number is refused. A lower number than 1 is refused. There is no list of migrations.

**Recommendation.**

- Keep one whole number.
- Raise it only when an older app would damage or misread the town. The tables in point 1 say which changes do that. A new optional field does not.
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

A copy that meets a higher `detail` than it knows keeps the number. It draws with its newest rules and says that the town may look different.

The draft stores the generator's version for the same reason as `detail`.

**Why.** Battle maps promise that an old seed keeps its map. A town that a game master has described to players should not change either. A shore that moves can put a house in the water. A road with sharp corners cannot be saved until the file can say so.

**What a game master notices.** A town looks the same next year. A road can have sharp corners where the game master wants them.

**Guarded today.** `tests/town/fingerprints.test.ts` fails when the code draws the sample town or two odd towns differently.

**Cost.** The old rules must stay in the app for as long as old towns can be opened.

## 10. Nine lists, or one list of features

This is the most costly choice to change after a town has been saved.

**Today.** The town has nine lists, one for each kind of thing, and each list has its own fields. The draft has one list of features, each with a kind and a shape: a point, a line or an area. The draft also has a revision number that rises with each accepted change.

**Recommendation.** Keep the nine lists. Do not make the town file the shared file. Write an export when another tool needs one. Add no revision number yet.

**Why.** The store, the history, the file's checks and the tests all work list by list. Each list has its own required fields, which one list would have to check by kind. An export can be written at any time, because every entry has an id and every distance is in feet. A height or a revision number can be added later without a new version.

**What a game master notices.** Nothing now. Later there would be an export for the other tool.

**The cost of the other choice.** One list means rewriting much of the ported core now. Changing after people have saved towns also needs a migration.

## One rule for the store, and one fault left

**The rule.** The store refuses an edit that would give a town the file check refuses. It checks the town's name and size, every entry and its id, and the thing that a new name belongs to. `tests/town/openable.test.ts` holds it to this. When point 1 changes the file check, the store must change with it.

The prototype's core does not do this. It saves such a town, and the town then does not open. The port differs from it here on purpose. It also differs in two related cases. An entry added past the end of a list can now be undone. A very long wall no longer stops the drawing.

The store also refuses a new name of a name. A file that already holds one still opens, and the store removes it with the first name.

**Left to fix before version 1.** A field can carry a brush stroke as its shape. The file opens, and then drawing it fails. The prototype's interface cannot make such a field. The fix is to refuse that shape for a field. `tests/town/file-safety.test.ts` records it as a test that is expected to fail.

The checks also do not look at `closed` on water, `hidden` or `name` on a trace picture, or `locked`. Each should be read as point 3 reads `locked`.

## Keeping a town automatically

**The rules that battle maps follow** are in `src/editor/earlier-maps.ts`. A town should follow the same rules.

1. Every town is kept in the browser, not only the last one.
2. A blank town, a sample or an opened file is kept from its first edit. A town that arrives any other way is kept at once.
3. The newest ten towns that nobody edited are kept. An edited town is removed only when the game master asks.
4. When two tabs change one town, both versions are kept.
5. The app does not give up the only copy of a town. When the browser refuses to store it, the app says so and tells you to save a file.
6. No question appears when nothing is wrong.

**Recommendation: a store of its own, with the same code for its rules.** `createWebKeptMaps` in `src/platform/web-kept-maps.ts` already takes a database name. The rules in `src/platform/kept-rule.ts` do not care what a text holds.

Sharing the battle maps' store would cause these problems.

- The Earlier maps list shows every record in the store, so a town would appear among the battle maps.
- The battle map code reads a text as a map only when it has levels.
- The limit of ten unedited records would count towns and maps together.
- A record carries a battle map setting, which a town does not have.
- A copy of the editor from before the change would list towns that it cannot open.

The battle maps' autosave slot is in the browser's small storage, which holds about 5 million characters. A town with pictures does not fit there. A town should have its own slot for the town text without its pictures. A town read from that slot alone opens with empty frames, as point 5 says. The app must treat a full slot as normal and rely on the store.

**What a game master notices.** Towns are there again after closing the page. They do not mix with the battle maps.

## Questions only the owner can answer

1. **A town from a newer version has things that this copy does not know. Should it open?**
   Recommended: yes. Keep those things, show them in a simpler way, and say how many there are.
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
8. **Will another app, such as one that builds a 3D scene, need to read your town file directly?**
   Recommended: no, an export is enough. An export costs nothing now and can be written when that app exists.
   A yes means reshaping the file now, which rewrites much of the town code. A later yes also means converting every saved town.
