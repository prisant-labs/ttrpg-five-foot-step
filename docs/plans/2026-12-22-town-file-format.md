# The town file: what to settle before anyone can save a town

**Status on 2026-12-31: the rules are accepted, two of them are on hold, and the code follows some of them.** The owner accepted the recommendations on 2026-12-22 and held two back until the shape of the one editor is known: battle maps inside the town file (point 4), and a list of their own for towns ("Keeping a town automatically"). Version 1 is not frozen.

The town editor's page uses this format today. It is a beta that nothing links to. It keeps towns in the browser and saves them as files, and an older build of it is on the public Labs page, which warns that a town saved there might not open later. The format can change freely until a release lets a game master save a town. After that, every saved town must keep opening. This document says what must be right before that day, and what the code does already.

## The recommendation in short

| Point | Recommendation | In the code on 2026-12-31 |
|---|---|---|
| 1. Things from a newer version | Keep them. A written table says which changes an older copy cannot take. | Only unknown fields of an entry are kept |
| 2. Secret things | Put `secret` into version 1. A Player copy holds only what a written list names. | Not built |
| 3. Locked things | Keep `locked` as it is, and read only `true` as locked. | Built |
| 4. Buildings and battle maps | The town file carries each building's map under a key of its own. A missing map never stops a town from opening. **On hold.** | Built in another way: the map goes to the battle map editor's own list, and the town file does not mention it |
| 5. Trace pictures | Keep them inside the file and out of every Player copy. A missing picture never stops a town from opening. | Built for towns kept in the browser. A file whose picture is missing is still refused |
| 6. Units | Keep feet, with the origin at the top left corner. | Built, not yet written into `docs/SCHEMA.md` |
| 7. Ids | Never give an id twice, also after saving and opening again. | Built, with one small gap that point 7 names |
| 8. Version and migrations | Use one version number, a list of migrations, and a written rule for raising the number. | The number is there. The list is not, and nothing needs it yet |
| 9. Looks after an update | Store which rules draw the water, the road curves and the trees. Allow straight roads. | Straight roads and straight water are built. The number is not |
| 10. Nine lists or one | Keep the nine lists, and export to another tool when one needs it. | Built |
| Keeping automatically | Use the rules of Earlier maps, in a store of its own. **The separate list is on hold.** | Built, with a list of its own |

## What the format is today

The format began as the prototype's. `src/town/core/document.ts` reads and writes it.

- A town has `format` (`five-foot-step-town`), `version` (1), `name`, `style` and `size` in feet.
- It may have `nextId`, the counter of ids that point 7 describes. A town that the page made, and to which nobody has added anything, has none.
- It may have `setting`, which says what sort of place it is: `town` (a common town), `village` (a merchant village) or `city`. It decides what the panels offer first, and never what is on the map. A town without it counts as a common town. A word that this version does not know is kept and counts as a common town too. The code never writes it for a town whose setting nobody chose. The beta of 2026-12-28 opens a town with a setting, and drops the setting when it saves the town.
- A road or a water stroke may have `straight: true`. Its points are then joined by straight lines with sharp corners. One without it is the smooth curve that it always was.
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

**Today.** `"locked": true` stops a thing from being moved, deleted or dragged by a handle. Copying a locked thing gives an unlocked copy. Anything but `true` and `false` is taken out when the file is opened, so the text `"no"` does not lock. `closed` on water and `hidden` on a trace picture are read in the same way. A trace picture's name that is not text is taken out too.

**Recommendation.** Keep the field. Read `true` as locked and anything else as unlocked. Do not refuse a file for it. The code does this.

**Why.** A lock protects against a slip of the hand. It is not worth losing a town over. The draft also lets a lock stop another tool from changing a feature, which this field can do later unchanged.

**What a game master notices.** Nothing new. A locked inn stays where it is until the game master unlocks it.

## 4. A building and its battle map, also when the map is missing

**Today.** The file holds no link. Every building can make a battle map: its own outline, floors and door, with rooms that suit its kind. `src/town/interiors/` makes it from the building's kind, id, size, floors and door. The same building therefore gives the same map each time, and nothing has to be stored for that.

The map goes to the maps that the battle map editor keeps, or into a file of its own. It never enters the town file. An edit that the game master makes to it stays in the battle map editor. When the building is asked for again, the page adds a fresh map beside the edited one, and says so.

So the town file on another computer brings no edited battle map with it. That is what this point would change. The draft links a feature to a map and stores a fingerprint of the map.

A battle map has an id of its own, but that id does not mean one version of a map. A map that is opened again and renamed keeps its id. Two tabs that change one map keep two versions with the same id.

**Recommendation, on hold until the one editor has a shape.**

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

**Today.** A trace picture is stored in the file as text. The page shrinks a large picture to 1600 pixels on its longer side. It warns when the pictures pass 40 million characters. Opening has no size limit. In the browser's own store the pictures lie apart from the town text, and a picture that is lost becomes an empty frame. In a file, a trace entry without its picture still refuses the whole town. The invented sample town has 95 buildings and no pictures, and its file is 42 thousand characters.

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

**Today.** An id made by the app is a word and a number in base 36, such as `building-1` or `building-a`. Many ids in the sample town are plain words, such as `east-road`. The draft says that an id is never reused.

The town stores a counter, `nextId`, which is the number of the next new id. It is written with the first thing that is added or removed. A town without a counter begins after the highest number that its ids end in. A counter that is damaged or too low is put right in the same way, and the town still opens.

The counter is part of the undo step, so that Undo gives back exactly the town before, to the letter. While the town is open, the app keeps counting from the highest number, also after Undo, and the next change of any kind writes that number down again.

**The gap.** Someone adds a house, takes it back with Undo, and closes the town without another change. After the town is opened again, a new house can get the id of the one that was taken back. Nothing in the town can still point at that id, because whatever was added after the house was taken back before it. An earlier file of the same town may hold it.

**Recommendation.** Keep this. Never renumber ids in a migration.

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

A later change to any of this code would change every saved town.

Straight roads and sharp corners were undecided in the prototype. Since 2026-12-31 a road or a water stroke with `"straight": true` runs straight from point to point and has sharp corners. A road without it is drawn by the same code as before, to the last number. The version stayed 1, because this is an optional field. The beta of 2026-12-28 opens such a town, keeps the field, and draws the road as a curve.

**Recommendation.**

- Store a number, `detail`, that says which rules drew the water, the roads and the small things. Keep the old rules for old towns.
- Allow `"straight": true` on a road, and keep the curve as the normal road. (Built.)

A copy that meets a higher `detail` than it knows keeps the number. It draws with its newest rules and says that the town may look different.

The draft stores the generator's version for the same reason as `detail`.

**Why.** Battle maps promise that an old seed keeps its map. A town that a game master has described to players should not change either. A shore that moves can put a house in the water.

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

**Repaired on 2026-12-28.** A field could carry a brush stroke as its shape, and drawing such a town failed. The file is now refused, with the words that only a wood can have that shape. The page could never make such a field.

## Keeping a town automatically

**The rules that battle maps follow** are in `src/editor/earlier-maps.ts`. A town should follow the same rules.

1. Every town is kept in the browser, not only the last one.
2. A blank town, a sample or an opened file is kept from its first edit. A town that arrives any other way is kept at once.
3. The newest ten towns that nobody edited are kept. An edited town is removed only when the game master asks.
4. When two tabs change one town, both versions are kept.
5. The app does not give up the only copy of a town. When the browser refuses to store it, the app says so and tells you to save a file.
6. No question appears when nothing is wrong.

**What the code does.** Towns have a store of their own, `fivefootstep-kept-towns`, in `src/platform/web-towns.ts`. The rules are in `src/town/keep/keeper.ts`, and the rule for two tabs is the one that battle maps use (`src/platform/kept-rule.ts`). The list is under File, Your towns.

It follows the six rules above, with one difference: there is no second slot for the open town in the small storage. A page that closes before the store has answered leaves the text there, and the next page takes it over.

**Recommendation: keep the store of its own.** Whether the game master sees two lists or one is on hold until the one editor has a shape. The store does not decide it, because one window can show both.

Sharing the battle maps' store would have caused these problems.

- The Earlier maps list shows every record in the store, so a town would appear among the battle maps.
- The battle map code reads a text as a map only when it has levels.
- The limit of ten unedited records would count towns and maps together.
- A record carries a battle map setting, which a town does not have.
- A copy of the editor from before the change would list towns that it cannot open.

The battle maps' autosave slot is in the browser's small storage, which holds about 5 million characters. A town with pictures often does not fit there. That is why the open town has no slot.

**What a game master notices.** Towns are there again after closing the page. They do not mix with the battle maps.

## What the owner has answered

The owner accepted these recommendations on 2026-12-22, after the advisor had looked at them.

- A town with things from a newer version opens. Those things are kept, shown in a simpler way, and counted in a note.
- Secret things are in the first version that saves a town.
- A trace picture never appears in a Player copy.
- Old towns keep their look when the drawing of water, roads or trees improves.
- A road can have straight parts and sharp corners, as a choice for each road. A curve stays the normal road. The page for round 2b asks the owner about this once more, after a try.
- Another app reads an export, and not the town file. On 2026-12-27 the owner chose a one-way import into the other app, which fits this.

## Questions only the owner can answer

1. **Should a saved town carry the battle maps of its buildings?** You save a town to a file, take it to another computer, and open the inn there. Today you get the inn as the town makes it, without the changes you made to its battle map.
   Recommended: yes, but only the maps that you changed. Every other map can be made again. The file then grows only for the buildings you worked on.
2. **Should your towns and your battle maps be in one list or in two?** Today Your towns is a list on the town page, and Earlier maps is a list in the battle map editor.
   Recommended: one window with two headings, when both are parts of one editor. Until then, two lists. The file is the same either way, so this holds nothing up.

## What is left to build before version 1

The largest comes first. None of these waits for an answer, except the last.

1. Point 1: words, limits, fields and lists from a newer version. The checks, the drawing and the handles must each cope with a word they do not know.
2. Point 9: the `detail` number.
3. Point 2: `secret` and the `notes` list in the file. The switch and the Player copy can come later.
4. Point 5: a file whose trace picture is missing opens with an empty frame.
5. Point 6 and point 8: the units and the rule for the version number, written into `docs/SCHEMA.md`.
6. Point 4: battle maps in the town file, after the owner's answer.
