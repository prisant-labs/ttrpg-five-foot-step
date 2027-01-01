# Five Foot Step: current features and functions

**Snapshot:** written at commit `cdd2d68` on 2026-12-15, the merge of [#192 (small fixes from the review)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/192). Later pull requests added the Print look, the mat reference sheet and the Below button change before the release. The content totals below were counted one merge before `cdd2d68`, at `f29fe5c`, and #192 added no content. Release v0.6.0 on 2026-12-15, at commit `b9f9e4c`, shipped what this file describes, apart from later changes. CHANGELOG.md lists them, such as the removal of the one-file copy and the autosave warnings. [Home](#home) and the autosave text were added on 2026-12-22.

This document says what Five Foot Step does today, for a reader who has not used it. The companion document, [ARCHITECTURE.md](ARCHITECTURE.md), says how it is built.

## How to read this document

- **Part 1** is a summary that stands on its own.
- **Part 2** is the detailed breakdown, one section per area.
- A feature marked **(new in v0.6.0)** arrived in release v0.6.0, on 2026-12-15. One marked **(new in v0.8.0)** arrived in release v0.8.0, on 2026-12-25. One marked **(new in v0.9.0)** arrived in release v0.9.0, on 2026-12-26. One marked **(new in v0.10.0)** arrived in release v0.10.0, on 2026-12-28. One marked **(new in v0.11.0)** arrived in release v0.11.0, on 2026-12-31. A feature marked **(unreleased)** is merged to `main` but is not in a tagged release yet. The website is published by hand, so the live site may not show it.
- Facts here were read from the code at the snapshot commit. Where a fact comes from another document, the text says so. The last section lists what was checked and what was not.
- Content totals appear only in the dated table in Part 1, because content is still being added.

---

# Part 1. Summary

Five Foot Step is a battle map editor for a tabletop game master. You draw a map on a grid of 5 ft squares, or generate one from a seed. Then you walk through it at eye level.

The product is the **phase 1 editor**. It is a static web page with no install and no network requests once loaded. It needs the website or a local server: saving the page to your computer and opening it from there no longer works. All art is drawn in code. A second app, the React phase 2 app, once sat beside it. It was retired and deleted, so Five Foot Step is one app.

## What you can do

| Area | What the editor does |
|---|---|
| Start a map | Pick one of the settings for a generated starter layout, or start from a blank canvas. You can also open a sample map, a saved file, the map you worked on last or an earlier one. |
| Draw | Nine tools: Select, Measure, Erase, Brush, Room, Wall, Door, Object and Prebuilt. Every change can be undone, up to 400 steps. |
| Furnish | Place objects from a searchable library, and stamp prebuilt rooms and scenes that stay fully editable. Save any part of a map as a prebuilt of your own **(new in v0.8.0)**. |
| Populate | Place creature tokens with a foe, ally or neutral ring and an automatic number **(new in v0.6.0)**. |
| Build upward | Add levels, and link stairs, ladders, trapdoors, hatches, ropes and portals between them. |
| Generate | Nine seeded generators build dungeons, caves, towns, cities, wilderness, ships, towers and arenas. The same seed always gives the same map. |
| Look | Five map styles include Tactical, Parchment, Painted, Print **(beta)** and Inkwash. Print saves ink with white paper and thinner outside walls. Grid, light and the level below can each be switched off. |
| Walk | A first-person view with doors, stairs, hazards, lighting, fog and a minimap. |
| See in 3D | Bird's-eye, a 3D overview of the same map. It works on the website or in a copy served from your own computer, not from a saved page. |
| Hand out | Export a PNG, with a Player copy that hides secrets. Print creatures as paper standees or a guide for copying a map onto your mat **(new in v0.6.0)**. |
| Keep and share | Save and open JSON files, autosave in the browser, go back to earlier maps from Home, and share any map as a link **(new in v0.10.0)**. |

## Content on 2026-12-15

These totals were counted from the shared core at commit `f29fe5c`. They will be out of date as content is added. [SCHEMA.md](SCHEMA.md) lists the ids.

| Kind | Count | Notes |
|---|---|---|
| Floor types | 25 | Five count as difficult terrain: water, mud, rubble, ice and swamp. |
| Settings | 42 | Underground 9, Buildings 8, Settlements 3, Wilderness 16, Sea and shore 6. Nine are new in v0.6.0. |
| Catalog entries | 331 | Counted again on 2026-12-27, with the winter pieces: doors 10, hazards 19, furniture 66, decor 31, structures 53, nature 35, light 12, ships and shore 13, connectors 7, creatures 78, markers 7. |
| Light sources | 26 | Counted again on 2026-12-27, with the cave pieces. Catalog entries that give light, across several kinds. |
| Prebuilt rooms and scenes | 97 | Counted again on 2026-12-27, with the winter rooms: Rooms 18, Dungeon 28, Buildings 17, Outdoors 20, Nature 14. |
| Generator algorithms | 9 | Each setting uses one. |
| Sample maps | 15 | Ordinary generator output with a fixed seed. |
| Door types and window types | 9 and 3 | Windows are plain, arrow slit and stained glass. |
| Kinds of fence **(new in v0.9.0)** | 3 | Wooden fence, iron railing and hedge. |
| Objects with a choice of colour or material **(new in v0.9.0)** | 4 | Table and round table (four woods), banner (six colours), statue (four materials). |
| Map styles | 3 | Tactical is the default. A fourth style, Print (a beta), merged after this count, in [#154 (Print look)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/154). |

## New in v0.6.0 at a glance

These shipped in release v0.6.0 on 2026-12-15. Each is described in Part 2.

- Creature tokens, and printable creature standees.
- Mat reference sheets with coordinates, an object key and an optional Player copy, as a beta.
- The Print look, a beta: white paper, pale floors and bold black walls.
- The Below button appears only on a map with two or more levels.
- Nine new settings, each with its own objects and prebuilt rooms: Dragon's lair, Haunted manor, Pirate cove, Sky island, Giant's hall, Fey glade, Prison, Lighthouse and sea cliffs, and Sunken ruins.
- The Sluice pump house prebuilt for Sewers maps, with its wheel, pump, pipe and silt fan.
- Barred doors, curtains and archways, and arrow-slit and stained-glass windows.
- The turn arrow beside an object you just placed.
- Sound in Walk, hinged doors, rippling water and sharper High detail textures.
- Bird's-eye models, soft shadows, embers, smoke, moving water and lava, and light pools.
- Detailed stone, wood and plaster in Bird's-eye, and a soft glow round flames and lamps **(new in v0.11.0)**. The Parchment style keeps its plain surfaces, also when you walk.
- The rise from the map into Bird's-eye.
- The Parchment ink view in Bird's-eye, from [#189 (inked Bird's-eye map)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/189).
- Fly through and Photo in Bird's-eye, from [#171 (room tours and miniature photos)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/171).
- Names on the top bar's Grid, Light, Below and Style buttons, and small drawn shapes on the library's group headings.
- Hover cards on the rail's tools, Tab between buttons, and the keyboard focus ring.
- Small fixes: a Player copy's file name no longer shows the map or level name, an archway in Bird's-eye cannot be shut, browser Print shows the map again, standee PNGs record their size, the standee dialog says which number each tab shows, the Giant's hall hearth flickers in Walk, and Bird's-eye key hints are readable on Parchment.
- Soft shadows on the Tactical map, and rounded shading on most objects.
- Repairs to small generated maps, which changed some seeds.

## What it does not do

- It is a map maker, not a virtual tabletop. There is no fog of war and no turn tracking. The owner settled this as decision 3 (scope: a map maker) in [TRANSITION.md](TRANSITION.md).
- Your own prebuilts stay in one browser. To use them in another one, or to send them to another DM, save them to a file **(new in v0.9.0)** (section 6, "My prebuilts").
- The owner has tried and used the editor quite a bit (2026-12-19). The checks agents run are scripted, headless and drawn in software, and a change an agent makes has not been tried by a person until the owner tries it.

---

# Part 2. Detailed breakdown

## 1. The three views

The top bar holds three view buttons: **Map**, **Bird's-eye** and **Walk**.

| View | What it is | How to enter | How to leave |
|---|---|---|---|
| Map | The 2D editor. Every drawing tool works here. | The Map button, or Esc from another view. | Not applicable. |
| Walk | First person, drawn by a software raycaster. | The Walk button, or Tab while the map has the keyboard. | Esc or Tab. |
| Bird's-eye | A 3D overview in a three.js viewer. | The Bird's-eye button, on the website or in a copy served from your own computer. | The Map button or Esc. The 3D picture has the keyboard when the view opens, and after you click it. While you walk inside it with the keyboard there, press Tab before Esc. A tool key, such as B for Brush, leaves only after you click outside the picture. O and P never leave: in Bird's-eye they switch the shadows and the particles. |

Two panel buttons also start Walk. "Walk from here" appears when a floor square is selected. "Walk this level" sits in the Levels panel.

In Walk and Bird's-eye the drawing tools dim. A click on one goes back to the Map view with that tool chosen. The Grid, Light, Below and Style controls turn invisible but keep their place.

## 2. Starting a map

The **Pick a setting** dialog opens when the editor starts. It also opens from File, "Pick a setting…", and from the map's menu.

- **Cards.** One small Blank canvas row, then one card per setting, grouped as Underground, Buildings, Settlements, Wilderness and Sea and shore. A click chooses the row or a card. A double-click chooses it and creates the map.
- **Fields.** Map name, width and height in squares, and a Style dropdown. A new map is 5 to 100 squares on each side, and 30 by default.
- **Starter layout options.** Seed, Objects (Sparse, Normal, Busy) and Hazards (None, Some, Many). They show only for a generated layout.
- **Create map** makes a generated starter layout. **Create blank map** makes an empty grid.
- **Choose a shape…** **(new in v0.10.0)** is offered for the Dungeon setting. It takes the place of the list of settings with two shapes, **A main room with many ways in** and **A long walk to the farthest room**, and neither is chosen beforehand. After you choose one, up to twelve pictures appear as they are found. Each comes from a fresh random seed, with the size, Objects and Hazards that the window holds. A click on a picture makes exactly that map, and **Twelve others** searches again. Each picture has a mark that shows why the map fits.
  - A way into the main room counts when it leads on to another room with every secret door shut and the furniture in place. Doors side by side are one way. A secret door is shown as a hollow dot and is not counted.
  - The main room is at least 4 squares larger than the next room, and at least a tenth of its own size larger. The party can reach it without finding a secret door.
  - For a long walk, every room can be reached without a secret door, no secret door shortens the walk, and furniture does not make it much longer.
  - No offered map has a room that furniture closes off. A room counts as closed off when nobody can get in, or when furniture cuts off more than half of the squares that a person could stand on.
  - No two pictures share more than 60 percent of their floor, under any turn or mirroring.
  - When fewer than twelve maps fit, the window shows those and says so.
- **Or open.** "Continue" reopens the map you worked on last, when this browser has one. If you have removed that map in another tab, it says so. "Earlier maps…" opens [Home](#home), when this browser keeps any maps. "Open a sample map…" lists the sample maps. "Load a file" opens a saved map.

On a window 900 px wide or narrower, or taller than it is wide, the dialog is one column. "Or open" comes first, then the settings, then the options of the chosen setting. Create map stays in view at the bottom.

A new map replaces the open map. The dialog says so, and says whether the open map stays in the browser. It does not ask about unsaved changes, unless the browser cannot keep them (see [Autosave](#autosave)).

## 3. The screen

### Top bar, left to right

1. The panel button, which shows or hides the panel beside the rail.
2. The name "Five Foot Step".
3. The map chip. Its left part shows the map name and opens the map's menu. Its right part shows the setting and opens the setting picker.
4. The view buttons: Map, Bird's-eye, Walk.
5. **Grid**, **Light** and **Below** (Below only on a map with two or more levels), then the **Style** dropdown. They show their names on a window 1460 px wide or wider **(new in v0.6.0)**.
6. Undo and Redo.
7. **File**, **Save**, **Share**, **Preferences** (the gear) and **Help** (`?`). A dot on Save means unsaved changes.

On a narrower window the bar makes room in steps. Long names end in an ellipsis, and their tooltips keep the full text. The setting's name shortens before the map's name does. Under 1360 px the name "Five Foot Step" is hidden. Under 1080 px the map chip's picture is hidden too. Under 1000 px Map, Bird's-eye and Walk show their pictures without the words. Under 900 px the small arrows on File and on the setting are hidden. Every button stays in the window down to 800 px, which is a 1000 px window at 125 percent zoom.

### The rail and its panel

The rail runs down the left edge. It holds Brush, Room, Wall, Door, Objects and Prebuilts, then Levels, Setting and Map.

- A click on a tool picks it and opens its panel beside the rail. A click on the lit tool closes the panel.
- **Levels** opens the levels list and the current level's fields.
- **Setting** opens the setting picker.
- **Map** holds the map's name and the starter layout generator.
- Resting the pointer on a tool, or reaching it with Tab, shows a card with its name, key and modifier keys **(new in v0.6.0)**. Select, Measure and Erase on the map have the same card **(new in v0.8.0)**.

The panel shows, from the top: the selection's properties, the tool's options, and the library for Objects and Prebuilts. On a window 860 px wide or narrower, the panel floats over the map and starts closed.

### On the map

- **Select**, **Measure** and **Erase** sit on the map's top left.
- The **level button** sits on the top right. It names the level on screen and opens the list of levels.
- **Zoom out**, **Fit** and **Zoom in** sit on the lower right. They are hidden in Walk and Bird's-eye. The Measure label moves above them when it would sit under them.
- Dropping a map file onto the map loads it.

### The line along the bottom

The left part shows the current tool, its keys and its current choice. In Walk it shows Walk's keys and the mouse mode. In Bird's-eye it shows that view's keys, the Levels choice, Fly through, Photo, Refresh and New tab.

The right part shows messages, the square under the pointer in squares and feet, the zoom, and the save state.

A choice you can click, as with Select, Erase, Dress a room and Scatter, stands before the keys **(new in v0.8.0)**, so it stays in its place while the keys come and go. With Dress a room and Scatter, a message in a narrow window takes the place of the keys. If that is not enough, the note about a dressed room is shorter, such as "Storeroom: 24 things added." If there is still no room, the message covers the save state too. That happens in a narrow window, with a long message, or when the save state is long because the autosave is not working. After about four seconds everything shows again, in the same place.

### Menus and dialogs

| Name | Opens from | What it holds |
|---|---|---|
| File menu | File in the top bar | Pick a setting (new map), Open, Home (your maps and the sample maps as pictures), Picture of this level (PNG), Player copy (PNG), Print creature standees, Print mat sheet (labeled Beta). |
| Map menu | The map name in the top bar | Rename map, Change setting, New map from a setting. |
| Level menu | A right-click on a level | Rename, Move up, Move down, Duplicate, Delete level. |
| Style menu | Style in the top bar | The five styles, each drawn in the current setting. |
| Setting picker | The setting in the top bar, or Setting in the rail | Every setting as a card. A pick changes the whole map's setting in one undo step. |
| Share | Share in the top bar | Link for players, Link for another game master, File (.json) and Image (.png). |
| Preferences | The gear | First-person detail, Smooth scaling, Sound in Walk, Show speed readings, Reduce motion. |
| Help | `?` | The shortcut list, a Run self-check button and a Preferences button. |

Every window has a name for a screen reader. A window that you open with the keyboard gives the keyboard back to the button you started from. After the mouse or the ? key, the keyboard goes to the map.

Changing the setting keeps everything you drew. It changes the floors and walls offered first, the objects offered first, and the first-person look.

## 4. Drawing tools

| Tool | Key | A click | A drag | Modifier keys |
|---|---|---|---|---|
| Select | V | Selects the top thing under the pointer: an object, a wall or door, or a square. | Moves an object, or the whole selection. On empty map it draws a selection box. | Shift+click adds or removes an object. Shift+drag adds a box to the selection. |
| Select, with Area **(new in v0.8.0)** | V | Clears the area, unless the click is inside it. | Marks an area of squares. A drag that starts inside the area moves it. | Shift+drag marks a new area, also from inside the old one. |
| Measure | T | Clears the measurement. | Reads a distance in feet and squares. | Shift+drag reads a radius. Esc clears. |
| Erase | X | Removes the top thing under the pointer. | Erases an area in the chosen mode, with a preview. | None. |
| Brush | B | Paints one stamp of floor. | Paints a line of floor. | Shift+drag fills a rectangle. Alt+drag erases floor. |
| Room | M | Builds one square of floor with a wall on each side. | Lays a rectangle of floor and walls its outside edges. | None. |
| Wall | W | Adds the chosen wall type to the nearest edge. | Runs along one grid line. | Alt+drag erases. |
| Door | D | Places the chosen door on the nearest edge. A click on a door of that kind opens or closes it **(new in v0.9.0)**. The cards Locked door, Secret door and Archway open and close nothing. A click on a locked door with any other card replaces it, so it is no longer locked. | Nothing. | Alt+click removes the door. |
| Object | O | Places the chosen object, centred on the pointer. | Nothing. | R rotates before placing. Alt+click removes an object. |
| Object, with Dress a room **(new in v0.8.0)** | O | Fills the room under the pointer. | Nothing. | R gives another arrangement. Alt+click removes an object. |
| Object, with Scatter **(new in v0.8.0)** | O | Scatters on the squares under the brush. | Scatters over a line of squares. | Alt+drag takes the chosen kind away. |
| Prebuilt | P | Stamps the chosen room or scene. | Nothing. | R turns it a quarter turn. |

In every tool, the middle or right button pans. So does Space with a left drag. The wheel zooms.

**On a touch screen (new in v0.9.0).** One finger does what the left button does. Two fingers move and zoom the map with every tool, and they change nothing: a stroke that one finger had begun is taken back. Both have to land on the map itself. If the second one lands on a button that lies on the map, the map does not move, and a door, an object or a prebuilt is not placed.

- With Door, Object and Prebuilt you see the preview under your finger, and the piece is placed when you lift it. Slide your finger to move the preview first. Slide it off the map, or onto the panel, a bar or a button, to place nothing.
- The turn arrow and the round turn handle also answer to a finger that lands a little beside them.
- A tap beside an open window or menu closes it and does nothing else.
- A pinch on the texts of the panel or of a window zooms the whole page, so that you can read them better. While the page is zoomed, two fingers on the map, on Walk or on Bird's-eye move and zoom the page, not the map. A pinch inward there brings the page back to its normal size.

### Tool options

- **Select.** A switch in the line along the bottom of the map: Objects, which is the start, or Area **(new in v0.8.0)**.
- **Brush.** Three sizes, 1 to 3 squares wide, also changed with `[` and `]`. The floor swatches show the setting's floors first, then every other floor. The first swatch is Erase.
- **Room.** The same floor swatches, without Erase.
- **Wall.** Five cards: Wall, Window, Fence **(new in v0.9.0)**, Secret and Erase. Window offers Plain window, Arrow slit and Stained glass **(new in v0.6.0)**. Fence offers Wooden, Railing and Hedge. The line under the map names your choice in full, and says what a click adds.
- **Door.** One card per door: wood, iron, double, portcullis, secret, locked, barred, curtain, archway and gate. Barred, curtain and archway are new in v0.6.0, and gate is **(new in v0.9.0)**.
- **Object.** The library, described in section 6. A Rotate button turns the object before you place it. A row at the top chooses what a click does: One by one, which is the start, Dress a room, or Scatter **(new in v0.8.0)**.
- **Prebuilt.** The library of rooms and scenes, with a Turn button.
- **Erase.** Four choices for a drag: Everything, Floor only, Walls and doors, and Objects only.

### How the tools behave

- **Room** adds a wall only on an outside edge that has nothing on it already.
- **Prebuilt** stamping is one undo step. It replaces the floor it covers and removes objects in its way. Walls, doors and fences that you drew there stay where the prebuilt has nothing on that line. A prebuilt of your own removes them. It keeps the notes on squares it covers. A double click stamps once **(new in v0.8.0)**. To stamp again on the same place, wait a moment or turn it first.
- **Erase, Everything** removes floor and objects. It also removes any wall or door left with no floor beside it.
- **Measure** counts every square as 5 ft, diagonals included. The measurement is not saved and is not exported.
- **The turn arrow (new in v0.6.0).** After you place an object, a small arrow sits by its top-right corner for about eight seconds. A click turns the object clockwise. Shift+click turns it the other way. Creatures and prebuilts get no arrow. The arrow keeps off the middle of the squares next to a small object, so a click there places **(new in v0.8.0)**. Up to 24 pixels a square it stays off those squares altogether. Zoomed in further, it can cover a part of the diagonal one.
- **Turning at the edge of the map (new in v0.8.0).** A turn can push an object inwards so that it stays on the map. Turn it back with the turn arrow, R, the round handle or the Rotation list, and it returns to where it was, unless you have moved or resized it since.

## 5. Selecting and editing

The Select tool can select objects, one wall or door, or one square.

### Objects

- **Select several:** Shift+click, a selection box, or Ctrl+A for every object on the level.
- **Move:** drag. A group keeps its shape at the edge of the map.
- **Resize:** drag the handle at the bottom-right corner. An object is 1 to 20 squares on a side. When the map is shown small, a press on a creature that is only a few pixels wide moves that creature, also where the handle of the selected one lies over it. Zoom in to reach the handle there.
- **Rotate:** drag the handle above the object, or press R. Rotation snaps to quarter turns. A drag from either handle starts once the pointer has moved 4 pixels, so a press with a twitch of the hand changes nothing.
- **Nudge:** the arrow keys move the selection one square.
- **Copy, cut, paste and duplicate:** Ctrl+C, Ctrl+X, Ctrl+V and Ctrl+D. Paste lands at the pointer.
- **Delete:** Delete or Backspace.

While the mouse button is down in a Brush stroke or rectangle, in a Room rectangle, or while you move, turn or resize an object, these keys wait: R, Delete, Backspace, the arrow keys, Ctrl+D, Ctrl+X and Ctrl+V. Press them after you let go.

Copy and cut also write to the system clipboard, so objects can be pasted into another browser tab. Only objects are copied. Walls, doors and floor are not.

Ctrl+V with the text of a whole map asks whether to load it, also after you have copied objects. If the browser refused your copy or cut of objects, Ctrl+V pastes those objects instead, until you copy something else on the editor's page: with a Copy button, or with Ctrl+C or Ctrl+X in a field. The editor cannot see a copy made in another tab or program.

Pasting the text of a whole saved map offers to load it instead.

### The properties panel

| Selection | Fields |
|---|---|
| One object | Label, position, size, rotation, Locked, Trap DC (1 to 40). A read-only line says what it blocks. |
| One creature | Label, position, size, rotation, and Side: Foe, Ally or Neutral. A read-only line, "Players see", gives the label a Player copy shows for it, such as "Goblin 6". |
| One connector | The object fields, plus "Link to another level". |
| Several objects | Rotate, Duplicate and Delete buttons. |
| A wall, door or window | Type. A door adds its kind and its state: closed, open or locked. A window adds its kind. |
| A floor square | Floor type, Passable, Difficult and a DM note. Buttons: "Walk from here" and "Erase floor". |

An archway has no state, because it is always open.

### Work on an area

**(new in v0.8.0)** With the Select tool, choose **Area** in the line along the bottom of the map, and drag over some squares. The line shows the size, such as "6 x 4 squares, 30 x 20 ft". The area holds everything on those squares: floor, notes, walls, doors, windows and objects. An object that covers one of the squares belongs to it, even if it sticks out.

| To | Do this |
|---|---|
| Move it | Drag it, or press the arrow keys. A picture shows where it lands. |
| Turn it a quarter | Press R. The top-left corner stays, unless the edge of the map is in the way. |
| Copy or cut it | Ctrl+C or Ctrl+X |
| Paste it | Ctrl+V. It lands at the pointer, on this level, on another level, or in another tab of the editor. |
| Lay a copy beside it | Ctrl+D |
| Empty it | Delete |
| Clear the mark | Esc, or a click outside it |
| Keep it for other maps | **Save as prebuilt…**, described in section 6 |

- **Each of these is one undo step.** Undo and Redo take the outline along.
- **What the area passes over comes back.** While it stays marked, you can move it on, and only the place where it ends is changed. This also holds after Undo and Redo. Four turns give back the same map. An edit of something else settles it where it is, also when you undo that edit. So does a reload of the page, or opening the map again: what the area lies on then does not come back.
- **The outer line of the area stays behind** where there is floor on its other side, and the area takes a copy along. So a fenced yard that you move leaves its fence round the empty place. Erase it if you do not need it.
- **It replaces what it lands on**, as a prebuilt does. An empty square in the area leaves the map under it alone.
- **Stairs and ladders do not go along**, because they lead to another level. The editor asks before a move, a turn or a cut removes the ones inside the area, and names them. A copy or a duplicate leaves them where they are, and says so. Delete removes them, and says so.
- **A message names what you would miss where the area lands**, after a move, a turn, a paste or a duplicate: stairs and ladders, creatures, and any object with a label, such as "Grik the Sly, 3 goblins and 4 more". It also names a floor note that a note of the area replaces, such as "the note “Loose stone”" **(new in v0.9.0)**. It names up to two notes. When there are more, it names one and counts the others. An old note stays when the new floor has none of its own. The editor does not ask, because a question would interrupt a drag. Undo brings them back, and so does moving the area off them. One Undo takes back one move, so after several moves over them it takes several. While some of them are still gone after an Undo or a Redo with Area chosen, the message shows again. It never takes the place of an error, such as the one that says autosave has stopped. It goes away when they are back. Floor and plain furniture go without a word. A prebuilt stamped from the Prebuilts list, yours or built-in, removes all of this without a message.
- **A copy of a creature gets a new number**, such as "Goblin 2" beside "Goblin 1". A creature in an area that you move keeps its own.
- **What you cut comes back as it was.** The first paste brings the creatures back with their labels, also on another level. On the level you cut them from, players see the same numbers as before. A label such as "Goblin 1" changes only when another creature on the level has it by then, and a message says so. If the area first lands on that creature, no message names it, because the area brings one with the same label. When you move the area on, that creature is back, the pasted one gets a new number, and the message comes then. A second paste is a copy. So is a paste in another tab of the editor, because that tab cannot know about the cut. Both tell you which numbers changed.
- A copy can be up to 100 by 100 squares.

By keyboard: press V, go back from the map to the switch with Shift+Tab, and choose Area with Enter. Ctrl+A then marks the whole level, and the keys above work on it. A smaller area needs a pointer, because the Select tool has no cursor of its own.

### Undo and redo

Every edit is an undo step: Ctrl+Z undoes, and Ctrl+Y or Ctrl+Shift+Z redoes. The keys work in the Map view and in Walk, but not in Bird's-eye. They also work while a drop-down list or a tick box in the side panel has the keyboard. In a text field they undo your typing, as usual. A whole brush stroke, a stamped prebuilt or a generated layout is one step. The editor keeps the last 400 steps.

Pressed while the mouse button is still down, Undo and Redo only call off a Room, Wall, Erase or Brush rectangle drag. They do the same to a stroke, a move, a turn or a resize that has already changed the map. No step is undone or redone.

Opening a door while walking is also an edit, so Undo closes it again.

Undo and Redo show the level their step belongs to. When the step changed another level than the one on screen, or the list of levels, Undo goes to the level that was on screen before the step, and Redo to the level after it. A note at the bottom then names the level, such as "Undo took you to Level 1." In a narrow window (in Bird's-eye, about 1,024 pixels or less) there is no room for the note. A step that only changed the level on screen moves nothing. In Walk you stay on the level you are walking, and no note appears.

## 6. The library

### Floors

Each floor type has a colour, a pattern, and flags for passable and difficult. The Brush and Room panels list them. [SCHEMA.md](SCHEMA.md) names every floor.

### Objects

Click a square to put the chosen object down. A double click puts down one, not two. To put a second one on the same square, wait a moment or turn it first.

The Object tool's panel lists every object in three groups.

- **Picks for** the current setting.
- **Everything else** the setting offers.
- **Usually in other settings.**

A **Recent** row above them holds the last six objects used. Inside the larger groups, each kind is a folding row with its name and count. The kinds are Doors, Hazards, Furniture, Decor, Structures, Nature, Light, Ships and shore, Connectors, Creatures and Markers.

Search covers all three groups and matches a name or a kind. It also finds an object by the name of the one setting it is made for, by the short description in its tooltip **(new in v0.9.0)**, and by some words that people type for it, such as "rubbish" for the refuse heap **(new in v0.10.0)**, so "wizard" finds the Wizard's tower pieces and "scry" finds the crystal ball. Apostrophes do not matter, here or in the search for a prebuilt **(new in v0.9.0)**: "wizards tower" finds the same as "wizard's tower". **Open all** and **Close all** sit beside the search box. The editor remembers which rows are open.

Every object has a size in squares, and flags for blocking movement and blocking sight. Some give light. Some lie flat on the floor, such as rugs and bloodstains.

### A colour or a material (new in v0.9.0)

Four objects come in more than one look. Each one starts with the first look in its row.

| Object | Looks |
|---|---|
| Table, Round table | Oak, Pine, Cherry, Ebony |
| Banner | Red, Blue, Green, Yellow, Black, White |
| Statue | Stone, Marble, Bronze, Obsidian |

- **Before you place it.** Pick the object. A picture of each look shows at the bottom of the panel, wherever you are in the list, and the list itself does not move. The next ones you place get the look you choose, until you choose another or reload the page. The table and the round table share the choice, so that they match.
- **After you placed it.** Select the object. The same pictures are in its panel. Each change is one undo step.
- **Several at once.** Select several tables, several banners or several statues, and one click changes them all. Round tables and tables count as one kind.
- **A look from a later version.** This version draws the first look, marks no picture, and keeps the saved look until you choose another.
- **Where it shows.** The map in every style, Walk and Bird's-eye. Copies, your own prebuilts and their file, the Player copy, TV mode, prints and handouts keep it. The mat sheet names the object only, without its look.
- **In Print** the colours are pale, to save ink. A marble statue then looks almost the same as a stone one, and a red banner is close to a white one. On a black and white printer several other colours are close to each other too.
- Dress a room, Scatter, the generated maps and the built-in prebuilts always use the first look.

### Dress a room, and Scatter

**(new in v0.8.0)** Both are in the Objects panel, in the row at the top. Both show a picture for each choice, on the floor of the current setting. Both have an **Amount**: Sparse, Normal or Crowded. Sparse gives fewer things than Normal in every room, also in a big hall.

**Dress a room** fills the room that you click with things that suit a theme. There are twelve themes: Storeroom, Crypt, Barracks, Abandoned, Kitchen, Library, Tavern, Temple, Armory, Bedroom, Smithy and Laboratory.

- The room under the pointer shows its outline before you click. A room ends at walls, windows, fences and doors, open archways included. Most things may stand beside a fence, such as barrels, weapon racks and armor stands. Bookcases, cupboards, wardrobes, fireplaces, bunk beds and statues want a real wall behind them, and so do cobwebs. An open drop counts like a fence here **(new in v0.10.0)**.
- It fills only empty floor. It never moves or removes anything.
- Doors, stairs and the ways between them stay open. Nothing that stops the party goes in a doorway, on the square in front of a door, or next to stairs. Small things that the party walks over may lie in front of a door or next to stairs, such as bones, mushrooms, rubble or leaves. In a doorway only flat things may lie, such as footprints or leaves.
- The main piece of a theme, such as an altar, a forge or a bed, goes on the wall farthest from the doors. If two walls are about as far, either may get it. In a temple, the statues, candles and braziers change places from one arrangement to the next, and so do the benches.
- **One click is one undo step.** Click a dressed room again, and it only gets what is still missing. The second press of a double click does nothing.
- **On a touch screen**, the outline shows when your finger is down, and the room fills when you lift it. A pinch that starts in a room zooms and fills nothing. A finger that you drag fills nothing either.
- **Another arrangement**, in the panel or with R, gives the room you clicked last a new arrangement. If you clicked that room more than once, with no other change in between, all that those clicks added is replaced. Things you added from another theme stay. It uses the theme and the amount that are chosen now. It works as long as the last change to the map is that click. Where the room allows it, a new arrangement moves at least a quarter of the things. If a small room has no other arrangement, the message does not offer R. The note that offers R at the bottom of the window goes away when R would do something else. This also holds after Undo and Redo.
- Another arrangement is an undo step of its own. The first Undo brings back the arrangement you saw before, and the next one empties the room.
- **Open ground** has no walls to stop at. In a large cave, a street or a forest, only the part within 50 feet of the click is filled, and a message says so. Another arrangement replaces what lies in that part, and leaves the rest of the cave alone. A cave of up to 400 squares is filled whole. So is a walled hall of up to 1,600 squares, which is 40 by 40.
- If a click adds nothing, a message says why. For example, there may be no floor, the floor may be water, or every square may be taken.

**Scatter** is a brush that sprinkles one kind of small thing: Bones, Rubble **(new in v0.9.0)**, Leaves **(new in v0.9.0)**, Cobwebs, Flowers, Bloodstains, Mushrooms, Footprints, Coins or Undergrowth. The brush is 5, 10 or 15 ft wide, also changed with `[` and `]`.

- The things appear when you let go of the mouse button. **One stroke is one undo step.**
- Going over the same squares again adds nothing once they have their share.
- Alt+drag takes the chosen kind away again, and nothing else.
- Cobwebs hang only beside walls.
- Rubble and Leaves are small things on top of the floor, and the party walks over them **(new in v0.9.0)**. They are not the Rubble and Leaf litter floors, which you paint with Brush. Scatter puts no rubble in a doorway.

By keyboard, Tab and Enter reach every choice in the panel. The room or the squares need a pointer, as with every drawing tool.

### Doors, walls and windows

Walls, doors, windows and fences sit on the lines between squares, not in squares. A door is part of the wall it is in.

| Kind | Types |
|---|---|
| Wall | Wall, and Secret, which is a hidden door that a Player copy draws as plain wall. |
| Door | Wood, iron, double, portcullis, barred, curtain, archway, gate **(new in v0.9.0)**. A door can be closed, open or locked. |
| Window | Plain, arrow slit, stained glass. A window blocks walking and lets sight through. |
| Fence **(new in v0.9.0)** | Wooden fence, iron railing, hedge. A fence blocks walking, and everyone sees over it. |

A portcullis and a barred door let sight and light through when shut. So does a gate, and one looks over it. A curtain blocks both. An archway is always open.

**Fences **(new in v0.9.0)**.** A fence can stand in the middle of open ground, turn corners and run into a wall. For a way in, choose Door, then Gate, and click a side of the fence. The gate is iron in a railing and wooden in any other fence. It opens, closes and locks as a door does, and everyone sees over it. Alt+click with the Door tool, or Delete, takes the gate away. The fence comes back if another fence or another gate touches the gate. So one of two gates that stand side by side on open ground leaves a fence behind, and a fence of one side that touched nothing does not come back. Click a fence with Select to change its kind, or to turn it into a wall, a window or a door. In Walk and in Bird's-eye it stands about waist high. In Bird's-eye you see a marker through a fence or a railing, so it gets no pin. A marker right behind a hedge does get one while the hedge hides it. The library also has a Fence and a Hedge as objects, which fill squares.

Floor next to empty space counts as a wall, whether or not a wall was drawn there. That is what makes a cave wall, a cliff or the edge of a ship.

**Open drops (new in v0.10.0).** A level can have a drop there instead. In the Levels panel, set **Floor edges** to **Open drop**. A line under the setting then says that walls which are already drawn stay. In Walk you then look across a gap, and the land on the far side stands on a face of rock that fades downward. Under an open sky the gap shows sky. Under a ceiling it shows the fog, which is dark in a cave. In Bird's-eye there is a rim of rock under the floor. All the floor that is joined side by side makes one piece of land, and the rock under one piece has one thickness. It is thin when a lower level has floor under any part of that piece or directly beside it, so that it hides little of that floor. A town street over a few cellars is therefore thin all round. Otherwise the rock is thick. Light crosses a gap. Walls, doors, windows, fences and secret doors that you draw stay what they are, and you still cannot walk over the edge. The border of the map follows the same rule, so a town can end in the sky. The setting is Walls on every map until you change it, a generated Sky island included. Generating a new layout sets it back to Walls. Versions 0.8.0 and 0.9.0 show walls on such a map, and a save there loses the setting. In the map view, in picture files, on printed pages and in TV mode, light falls on the floor and not on the empty squares, and it still lights the floor across a gap. On a printed map and in the Print style, a drop is a thin line with short ticks that point to the empty side, and a wall that you drew beside it stays thick. In a picture file, a drop on the border of the map stands a little inward, so that its ticks are not cut off. Parchment and Inkwash draw short hanging strokes there instead of a wall. They hatch no rock beside them, and none beyond a railing, a fence, a hedge or a gate on the edge of the floor. Tactical and Painted draw no wall line there, as before. The mat sheet draws a thin line with ticks and lists it as Drop. Dress a room and Scatter treat a drop like a fence. No bookcase, cupboard, wardrobe, fireplace, bunk bed, statue, burial niche or wall of skulls stands with its back to it, and no cobweb hangs on it. An armor stand or a cage that Dress a room sets in a corner can still stand there.

**Crypt pieces (new in v0.8.0).** Seven objects for crypts: burial niches, a wall of skulls, an open sarcophagus, a bier, a censer, a sealed slab and grave goods. The niches, the skulls, the sarcophagus, the bier and the slab stop the party, in Walk and in Bird's-eye. The censer and the grave goods do not.

**Castle keep pieces (new in v0.8.0).** Eight objects for a keep: a battlement, a battlement corner, a banquet table, a gate winch, a murder hole, a barrel of arrows, a catapult and a signal fire. All of them stop the party except the murder hole, in Walk and in Bird's-eye. The murder hole is drawn on the floor square, also where it stands for a hole in the ceiling. The signal fire gives light and flickers. In Bird's-eye it throws embers and smoke, and with Sound in Walk on it crackles. At its first turn a battlement guards the north side of its square, and a corner guards north and west.

**Wizard's tower pieces (new in v0.9.0).** Eight objects for a tower: an orrery, a star map for the floor, a crystal ball, a magic mirror, a scroll rack, a specimen tank, book stacks and an unfinished golem. The party can walk over the star map and the book stacks. The other six stop the party, in Walk and in Bird's-eye. The scroll rack also blocks the view, as a bookshelf does. The crystal ball and the specimen tank give light for two squares. The map draws objects in the order you place them, so place the star map first, and then the things that stand on it. The same goes for rugs. A star map that you add last hides the furniture under it. Creatures and markers always show.

**Sewer pieces (new in v0.10.0).** Eight objects for a sewer: a floor grate, a pipe manifold, a refuse heap, a drain mouth, a weir, a scum patch, flotsam and a sludge vat. The pipe manifold, the drain mouth and the sludge vat stop the party, in Walk and in Bird's-eye. The party can walk over the other five. The pipe manifold and the weir fill 2 by 1 squares, and the sludge vat fills 2 by 2. The weir, the scum patch and the flotsam are made to lie on water. The floor grate, the weir, the scum and the flotsam lie flat, so Walk draws them on the floor or on the water.

**Desert ruins pieces (new in v0.10.0).** Eight objects for ruins in the sand: a half-buried wall, a broken column, a buried head, a sand drift, a jackal statue, a carved stele, a digging hoist and pot shards. The buried head and the digging hoist fill 2 by 2 squares, and the half-buried wall and the sand drift fill 2 by 1. The party can walk over the sand drift and the pot shards, which lie flat. The other six stop the party, in Walk and in Bird's-eye. The marks on the stele are invented. On the map, a trap or another hazard that you lay on a sand drift or on pot shards is drawn under them, so lay it beside them. Walk and Bird's-eye show it on top.

**Deep cave pieces (new in v0.10.0).** Eight objects for caves: shelf fungus, glowing lichen, puffballs, a cave column, flowstone, rimstone pools, egg sacs and a cocoon. The glowing lichen and the rimstone pools fill 2 by 2 squares and lie flat, and the flowstone fills 2 by 1. If you give the lichen or the pools another size, they fill it on the map, in Walk and in Bird's-eye. The shelf fungus and the glowing lichen each give a light with a radius of two squares, so at its usual size the lichen lights about one square around itself. Walk shows that light as brightness, without colour, as it does for every light. The shelf fungus, the column, the flowstone and the cocoon stop the party, in Walk and in Bird's-eye. The column is marked as blocking sight, but like a pillar it does not cast a shadow in the light, because only walls and closed doors do that. On the map, a trap or another hazard that you lay on the lichen or on the pools is drawn under them, so lay it beside them.

**Winter pieces (new in v0.10.0).** Eight objects for the frozen tundra: a snow house, a snow windbreak, a snow drift, an ice hole, a sled, a hide rack, a frozen traveller and a woodpile. The snow house fills 2 by 2 squares. The windbreak, the drift, the hide rack and the woodpile fill 2 by 1, and the sled fills 1 by 2. The drift and the ice hole lie flat, and they fill any size you give them, on the map, in Walk and in Bird's-eye. The other six stop the party. The snow house also blocks sight, and its door cannot be entered. The hide rack in Bird's-eye is a frame with two sides and a pelt on each, so that a pelt shows from wherever you look. In Walk the sled is always seen from the side, and its picture is one and a half squares wide. Beside a wall, a part of it can be cut off or show on the other side. If you make one of the larger standing pieces smaller, the map and Bird's-eye press it into its squares. In Walk the windbreak, the hide rack, the sled and the woodpile keep their usual width, and the frozen traveller keeps its width too. On the map, a trap, thin ice or another hazard that you lay on the drift or on the ice hole is drawn under it, so lay it beside them. A link for players leaves out a piece whose squares all lie under a drift or an ice hole, also when its drawing sticks out a little on the map.

### Prebuilt rooms and scenes

The Prebuilt tool's panel lists rooms and scenes in five folding groups: Rooms, Dungeon, Buildings, Outdoors and Nature. It has its own search. It finds a room by its name or group, and by the name of a setting the room is made for **(new in v0.8.0)**, so "sewer" also finds the Sluice pump house and the three sewer rooms **(new in v0.10.0)**, "desert" finds the three desert ruin rooms **(new in v0.10.0)**, "cavern" finds the three cave rooms **(new in v0.10.0)**, and "tundra" finds the three winter rooms **(new in v0.10.0)**. Some more words lead to the new rooms **(new in v0.10.0)**: "ruins", "mushroom", "spider" and "winter". A room is made for a setting when one of its objects belongs to that setting alone.

A stamped prebuilt becomes ordinary floor, walls and objects. Nothing in the save records that it was a prebuilt, so every part stays editable.

**My prebuilts (new in v0.8.0).** Mark an area with the Select tool (section 4, "Work on an area") and choose **Save as prebuilt…**. A window shows a picture of it, asks for a name and a group, and says what is left out, which can only be stairs and ladders. The prebuilt appears under **My prebuilts**, the first group in the list, and works on any map. It keeps everything: window types, notes, resized objects and labels. The colours follow the setting of the map you stamp it on.

- Choose one of them, and **Rename…** and **Remove…** appear above the list. Remove asks first. Rooms you stamped with it stay on your maps. The built-in prebuilts cannot be renamed or removed.
- They are kept in this browser, not in the map. Two tabs that both save keep both prebuilts. The limit is about a million characters of text for all of them together.
- If the browser's storage is full or blocked, a message says so, and nothing changes. The window for Save or Rename stays, with what you typed. If a newer version of the editor saved your prebuilts, this one says that it cannot show them, and leaves them alone.

**Your prebuilts as a file (new in v0.9.0).** A file holds one prebuilt or all of them. Its name ends in `.prebuilts.json`.

- **Save.** Open My prebuilts and press **Save all to a file**. To save one, choose it and press **Save file**, above the list. If the browser refuses the download, a window shows the text to copy instead, as it does for a map.
- **Add.** Press **Add from a file…** in My prebuilts, and pick the file. Before you have any of your own, the button is called **Add prebuilts from a file…** and stands below the last group. File, then Open, and a file dropped anywhere on the editor do the same. While a window is open, such as the one that asks for a setting, a dropped file is refused. Several files dropped at once are added together, and a map among them is not opened. The editor looks at what is in the file, not at its name, so a prebuilts file never replaces your map.
- **Nothing is replaced.** A prebuilt you already have, with the same name and content, is skipped. Another one under a name in use gets a number, such as "Tavern (2)". One message says how many were added, renamed and skipped, how many could not be read, and how many no longer fit. When nothing was added, the message still says how many could not be read. There is no question for each prebuilt.
- **Take them out again.** Until your prebuilts change again, or you reload the page, a line under the buttons names the file and offers **Take them out again**. The map's Undo does not do this, because your prebuilts are not part of the map. Rooms you stamped stay.
- **A file that cannot be used changes nothing**, and the message says why: it is damaged, from a newer version, too large, or a map. A file can hold 1,000 prebuilts at most. Version 0.8.0 let you keep more, so **Save all to a file** warns you when the file would hold too many to be added again.
- **Pasted text.** Ctrl+V with the text of a file that holds two or more prebuilts adds them. The text of one prebuilt is the same as a copied area, so Ctrl+V puts it on the map.

**Crypt rooms (new in v0.8.0).** The Dungeon group has three rooms that use the crypt pieces: Robbed crypt, Crypt chapel and Sealed crypt. The inner room of Sealed crypt has a whole wall behind its slab, so nobody can walk in until you erase that piece of wall.

**Castle keep rooms (new in v0.8.0).** The Buildings group has three rooms that use the castle keep pieces: Keep great hall, Keep gatehouse and Keep tower top. In Walk and in Bird's-eye the tower top still has full walls behind its battlements, because floor next to empty space counts as a wall. Walk draws a ceiling there too. To see sky in Walk, set **Overhead** to **Open sky** in the Levels panel. The walls stay. To take those walls away, set **Floor edges** to **Open drop** **(new in v0.10.0)**.

**Tower rooms (new in v0.9.0).** The Rooms group has three rooms that use the Wizard's tower pieces: Tower observatory, Tower library and Tower workshop. All three have the same round shape of 8 by 8 squares with a double door in the south, so they fit one above the other on three levels. On the upper levels, change that door to a wall or a window. On the east side, the two northern squares are free in all three rooms, for spiral stairs that you add with the Object tool. Each staircase leads to one other level, so a middle level needs both squares: one for the stairs down and one for the stairs up. A prebuilt cannot hold stairs of its own. If you turn the rooms with **R**, turn all three the same way: then their doors and their free squares stay one above the other.

**Sewer rooms (new in v0.10.0).** The Dungeon group has three rooms that use the sewer pieces: Settling hall, Grated outfall and Thieves' hideout. Each is 7 squares wide and 6 high, with a door in the west and a channel of water that runs from north to south. The channel and its openings are where the Sluice pump house has them, so the four rooms can be joined. Turn them all the same way. As they come, or turned half round, place them one below the other. Turned a quarter turn, the channel runs from west to east, so place them side by side. A dry catwalk crosses the channel in each room.

**Desert ruin rooms (new in v0.10.0).** The Outdoors group has three rooms that use the desert pieces: Buried gateway, Buried colonnade and Dig site. Each is 9 squares wide and 7 high and walled, with a paved way through the middle. The ground on both sides is sand, with dirt and gravel at the dig. An opening of three squares sits in the middle of the north side and of the south side, so the rooms can be joined. Turn them all the same way. As they come, or turned half round, place them one below the other. Turned a quarter turn, the way runs from west to east, so place them side by side.

**Cave rooms (new in v0.10.0).** The Dungeon group has three rooms that use the cave pieces: Fungus grove, Dripping gallery and Webbed hollow. Each is 8 squares wide and 8 high and walled, with a gravel way from the west side to the east side. An opening of two squares sits at both ends of the way, so the rooms can be joined. Turn them all the same way. As they come, or turned half round, place them side by side. Turned a quarter turn, the way runs from north to south, so place them one below the other. The Webbed hollow holds three spider webs and one monster starting marker, which players do not see.

**Winter rooms (new in v0.10.0).** The Outdoors group has three rooms that use the winter pieces. The Snowbound camp is 9 squares wide and 8 high, with two snow houses, two windbreaks, a sled, a woodpile, a snow drift and a campfire. The Fishing lake is 9 wide and 7 high, with an ice floor, two ice holes, two squares of thin ice, a sled and two snow drifts. The Frozen cache is 7 wide and 6 high and walled, with a door in its south side. The camp and the lake have no walls. As they come, the camp's open south side meets the lake's open north side along nine squares. The cache goes above the camp, one square in from the camp's west corner, so that its door meets free ground. Turn all three the same way and turn the whole plan with them: after one quarter turn the lake is west of the camp and the cache is east of it.

### Settings

A setting gives a map its floors, wall and door colours, parchment colours, lighting, first-person textures, object picks and generator. Changing the setting never changes what you drew.

Nine settings are new in v0.6.0. Each has its own objects and three prebuilt rooms.

| Setting | Group | Generator |
|---|---|---|
| Dragon's lair | Underground | Caves |
| Haunted manor | Buildings | Rooms and corridors |
| Pirate cove | Sea and shore | Caves |
| Sky island | Wilderness | Wilds |
| Giant's hall | Buildings | Rooms and corridors |
| Fey glade | Wilderness | Wilds |
| Prison | Buildings | Rooms and corridors |
| Lighthouse and sea cliffs | Sea and shore | Tower |
| Sunken ruins | Sea and shore | Rooms and corridors |

A map that uses one of them opens as Dungeon in v0.5.1 or older, because those versions do not know the setting.

## 7. Creatures (new in v0.6.0)

Creature tokens are a kind of object, found in the Creatures row of the Object tool. Every name comes from the D&D System Reference Document or common folklore.

- **Shapes.** Each creature is drawn in code from one of six body shapes: humanoid, beast, snake, blob, flyer or dragon.
- **Size.** A creature fills squares by its size, from one square up to four squares across.
- **Side.** A ring shows the side: solid red for a foe, doubled blue for an ally, dashed amber for a neutral creature. Foe is the default.
- **Numbers.** A new creature gets the number after the highest one of its kind on the level, such as "Goblin 4". A number in a name you wrote, such as "Locker 41", does not count. The number players see for that creature does, so a new creature never takes it. A creature that you cut and paste keeps its number, unless another one there has it by now **(new in v0.9.0)**. Then it gets the next number, and a message says so. A copy gets the next number. A badge shows the number when it has one or two digits.
- **On the map.** A token stands upright whichever way the object is turned.
- **In first person.** You see the whole figure, lit by the room. A flyer hovers above the floor. A giant is scaled down to fit under a ceiling.
- **In a Player copy.** Creatures are left out unless you tick Creatures. [The Player copy](#the-player-copy) says what a creature you named shows.
- **In Bird's-eye (new in v0.6.0).** Each creature stands as its own picture on an upright card, over a round base in its side's colour. It turns to face the camera, leans back as you tilt the view toward the top, and stands straight when you walk. A map loaded from a file, rather than opened from the editor, still shows each creature as a flat plate.

Creatures block neither movement nor sight.

### Paper standees

File, "Print creature standees…" lists the creatures on the current level, with a count for each. You choose Letter or A4 paper.

Each standee is one strip that folds into a tent. The base is as wide as the creature, at one inch a square. Each base tab carries a band in the side's colour and the creature's number. Standees go on the table, so they show the same number as a Player copy. A creature you named gets that new number, or bare tabs when you choose Show nothing. A creature with no label, and any extra standee, gets a free number. The window lists the creatures you named, each with what players see for it. When two of them have the same name, it adds the square of each **(new in v0.9.0)**. The saved pages are named `creature-standees-<n>.png`, with neither the map's name nor the level's name.

**Print** sends the pages to the printer. **Save pages as PNG** saves each page as a picture at 300 dots per inch, and the picture records that size. Print at 100 percent, or the squares will not be an inch.

### A level at one inch a square

File, "Print at one inch a square…" prints the level you are looking at, true to size for miniatures. A large level splits over Letter or A4 pages, labelled A1, A2, B1 and so on. Neighbouring pages overlap, so you can tape them into one battle map. The window names the level.

The window shows how the level splits before you print. You choose the look, the paper, the orientation, the margin and the overlap. Empty pages are left out unless you untick **Leave out empty or repeated pages**. So are pages that only repeat the strip they share with a page beside them. Every square, wall and label is still on a page that prints. On a DM copy, a note on a square prints as a small mark, without its text. The window opens on the Player copy **(new in v0.8.0)**, made by the same rules as the picture export. Untick **Player copy** to print your own copy, with everything on it. A line beside the buttons always says which of the two will print, and whether a secret door still shows on the Player copy. **Print** takes up to 80 pages at once, and **Save pages as PNG** has no limit. Nobody has measured a page from a real printer yet.

### TV mode: a level on a screen that lies on the table

File, "TV mode…" shows the level you are looking at on the whole screen, for a TV or monitor that lies flat on the table with miniatures on it. There is nothing else on the screen, and it is black around the level.

**The card.** A browser does not know how big a screen is. So the first time, TV mode shows an outline and asks for a real bank card, because every bank card is 85.60 mm wide. Hold the card to the screen, and make the outline the same size with the buttons, the + and - keys (Shift takes bigger steps) or a drag. One square is then drawn as 25.4 of those 85.60 millimetres. The browser remembers the size, and the map does not. Browser zoom and the display scaling of the computer change the size of a pixel, so TV mode asks for the card again when one of them has changed, and says why. It cannot notice a second screen with the same scaling and other pixels: press C there. A window that is narrower than the outline says so, and "It matches" then waits until the window is wider. In a browser that stores nothing, the size holds until you close the page. **Nobody has held a card or a ruler to a real screen yet.**

**What the players see.** TV mode always draws the Player copy, by the same rules as the picture export: no secret doors, hidden traps, DM markers, labels or notes. The Creatures switch is off each time TV mode opens. When it is on, a creature you named shows its kind and a number, or nothing, as you chose in the picture export. The buttons say "Level 2" and never a name. As on every Player copy, a secret door with no wall or fence drawn beside it shows as a wall on its own. If the map has such a door on any level, the editor asks before TV mode opens and names the level, so the players do not read it. Cancel goes back to the map, and "Open anyway" shows it. After that the editor does not ask again until the secret doors change, or you open the map again.

| Key or mouse | What happens |
|---|---|
| Drag, or the arrow keys | Moves the map. An arrow key moves it by one square. The middle of the screen always stays on the level. |
| Page Up, Page Down | Goes to the level above or below in the list. The place stays the same, so stairs stay where they were. A level too small for that place is moved until it is on the screen, and the larger level then comes back where it was. If you move the smaller level, the larger one opens at the new place. |
| C | Asks for the card again. |
| Escape | Goes back to the editor, with its view, selection, tool and level as they were. |

The buttons go away after about 3 seconds without movement, and moving the mouse brings them back. A line marks the four edges of the screen for about 6 seconds at the start, because some TVs cut the edge of the picture off. No shortcut of the editor works in TV mode, so no key can change the map. If the browser refuses full screen, TV mode fills the window instead.

## 8. Levels and connectors

A map holds one or more levels. Each level has its own size, floor, walls and objects.

| Action | What happens |
|---|---|
| Add level | A new empty level, the same size as the current one, 10 ft below the lowest level. |
| Duplicate | A copy of the current level, placed after it. Links on the copied connectors are cleared. |
| Delete | Removes the level. A map keeps at least one level. Undo brings it back. |
| Rename | Changes the name. |
| Move up, Move down | Changes the order of the list. |
| Resize | Width and height, 1 to 200 squares. Floor and objects that no longer fit are dropped. If stairs or another connector are among them, the other end loses its link **(new in v0.8.0)**. |
| Elevation | The level's height in feet, in steps of 5. It decides which level is "below". |
| Overhead | Setting default, Open sky or Ceiling. It decides whether first person draws a ceiling. |
| Floor edges **(new in v0.10.0)** | Walls or Open drop. Open drop leaves out the wall where the floor meets empty space. |
| Fill empty squares | Fills every empty square with the setting's default floor. |

Add level and Duplicate open the new level with nothing selected.

### Connectors

A connector is an object that leads to another level. The connectors are stairs up, stairs down, spiral stairs, ladder, rope, trapdoor, hatch and portal.

Selecting a connector shows "Link to another level". You pick the target level, then a connector on it. You can also add a matching connector at the same spot in one step.

Links always run both ways. Stairs up pair with stairs down. A ladder pairs with a ladder, a trapdoor or a hatch. A portal, spiral stairs and a rope each pair with their own kind.

"Go to the other end" jumps to the partner. In Walk, the E key takes you through a linked connector.

## 9. Map looks and display

### Styles

| Style | Look |
|---|---|
| Tactical | Flat colours, a crisp grid, shaded objects, soft shadows and additive light pools. It is the default. |
| Parchment | Paper with stains and grain, wobbly ink lines, a dashed pencil grid and cross-hatching outside the walls. It draws no shadows. Object names and the measuring label are in upright Georgia **(new in v0.10.0)**. In Bird's-eye it draws the 3D overview as an inked map **(new in v0.6.0)**. |
| Painted | Generated textures, blurred shadows, and darkness that light sources cut through. |
| Print **(beta, new in v0.6.0)** | White paper with lightly tinted floors, outlined objects and bold black walls, which save ink and leave room for pencil marks. The outside walls of a room or cave are a little thinner than the walls between rooms. Light pools are off. It carries a Beta label in the style lists and the export dialog, because nobody has printed it on real paper yet. |
| Inkwash | An old survey map with bold ink walls, pale washes, short hatched shadows and a solid grid. Friends have double blue rings, foes solid red and neutral creatures broken gold. |

The style is a view setting. It is remembered in the browser and is never written into a map.

### Display switches

| Switch | Key | Effect |
|---|---|---|
| Grid | G | Shows or hides the grid. |
| Light | L | Shows or hides light pools and darkness. |
| Below | H | Shows the level below as a faint ghost where this level has no floor. The button only appears when the map has two or more levels. |

### Light on the map

An object that gives light casts a pool of light around it. The pool stops at walls and closed doors, and passes through windows, bars, fences and open doors. A level's darkness comes from its setting.

### Zoom and pan

Zoom runs from 5 to 128 pixels per square. `+` and `-` zoom, and `0` fits the map to the window. The buttons on the map's lower right do the same. With nothing selected, the arrow keys pan.

### Marks on squares

When zoomed in, the map marks an impassable square with an X and difficult terrain with a small triangle. A square that holds a DM note gets a dot.

## 10. Generators

Every setting has a generator. The same setting, seed and options always give the same map, byte for byte.

| Generator | What it builds | Levels | Settings that use it |
|---|---|---|---|
| Rooms and corridors (`bsp_rooms`) | Rooms joined by corridors with doors, themed rooms, traps and torches. | 1 to 3 | Dungeon, Sewers, Crypt and catacombs, Castle keep, Temple, Tavern and inn, Haunted manor, Giant's hall, Prison, Sunken ruins. |
| Caves (`cellular_caves`) | Natural caves with carved halls, a chasm with a bridge, and dressing that suits the setting. | 1 to 3 | Dwarven landscape, Natural caverns, Ice caverns, Fungal grotto, Mine, Dragon's lair, Pirate cove. |
| Roads and lots (`roads_and_lots`) | A main road, a cross road, a square and buildings that face the road. | 1 to 3 | Common town, Merchant village. |
| City blocks (`districts_grid`) | A street grid, a plaza, and blocks split into buildings that share walls. | 1 to 3 | City. |
| Forest clearings (`noise_clearings`) | Glades, a river, paths, a ruin, a tree platform and an optional canopy level. | 1 or 2 | Elven landscape. |
| Ship (`hull_template`) | Three fixed decks: main deck, below deck and hold. | 3 | Ship. |
| Wilds (`wilds`) | Ground in bands, water, a road, prebuilt sites joined by trails, plants and encounters. | 1 or 2 | The other wilderness settings, including Sky island and Fey glade, and also Coast and Lonely island. |
| Tower (`tower`) | Round floors linked by spiral stairs, with a portal from top to ground. | 1 to 5 | Wizard's tower, and Lighthouse and sea cliffs, which has no portal. |
| Arena (`arena`) | A sand pit ringed by stands, with an undercroft below. | 1 or 2 | Arena. |

### Options

| Option | Choices | Effect |
|---|---|---|
| Seed | Any text. A seed of more than 64 characters does not fit in a short link. | The same seed gives the same map. A blank seed picks a random one of nine letters and digits. |
| Levels | The choices in the table above | How many levels to make. |
| Size | 5 to 100 squares each way | The size of each level. The ship ignores it. |
| Objects | Sparse, Normal, Busy | Thins out or adds to the dressing after the layout is made. |
| Hazards | None, Some, Many | Removes or adds hazards after the layout is made. |

At Normal, the Objects and Hazards options change nothing. That is why an old seed still gives its old map.

### Where generators run

- **Create map** in the Pick a setting dialog.
- **Generate starter layout** in the rail's Map panel. It replaces every level in one undo step. **New seed** picks another seed.

### Guarantees and repairs

**Open rooms** (new in v0.11.0). On a new map, furniture does not close off a room. A piece in the way moves to a free square of the same room. When there is no good square, ordinary furniture is left out, and a chest or another piece worth keeping goes to the nearest room. A room counts as closed when nobody can get in, or when more than half of it, or a part of six squares or more, cannot be reached. A room behind a locked or secret door is closed on purpose and stays so. Trees and rocks may still close off a glade in the open, and a palisade or a chasm still bars the way. A few crowded rooms stay closed, because only their main piece is in the way and has nowhere to go.

Old maps stay as they were:

| What you do | What you get |
|---|---|
| Open a saved map, or a link from before | The same map as before. |
| Type a seed that an earlier version chose (eight letters and digits, or a number of up to six digits) | The same map as before. |
| Type a word or another seed of your own | The same map as before, unless a room on it was closed. Then a few pieces have moved or are left out. |
| **Generate starter layout** on an older map, with its own seed | The map as it was made. A map from a file counts as old when a room on it is still closed off. |


Every generated map gets exactly one player start. Small maps that used to break a rule are repaired after generation **(new in v0.6.0)**. That repair changed some seeds, which the changelog lists under "Seeds changed".

A generated map with two or more levels is also repaired when a party could not walk from the start to every level. A secret door counts as a way through. The repair removes ordinary furniture from the way, or adds a pair of stairs or ladders. A floor of solid rock gets a small chamber. A floor with no dry square can get one more, also when a ladder took its only one, and so can a player start that is walled in. When the party would arrive with only a square or two to stand on, the repair also clears furniture from the way to more room. It never removes hazards, markers, creatures, loot or set pieces. A map that already worked is not touched. A few very small or crowded maps cannot be repaired this way, and the party still cannot reach every level.

### Sample maps

| Sample | Setting | Levels |
|---|---|---|
| The Sunken Keep | Dungeon | 3 |
| The Gilded Gull | Ship | 3 |
| Millbrook Market | Merchant village | 3 |
| Thornwood Hollow | Deep forest | 2 |
| The Leaning Spire | Wizard's tower | 4 |
| Greywatch Keep | Castle keep | 2 |
| The Hollow Tombs | Crypt and catacombs | 2 |
| Blackmire | Swamp | 1 |
| The Sunken Oasis | Desert | 1 |
| Frostfang Reach | Frozen tundra | 1 |
| Saltwind Cove | Coast | 1 |
| Ambush on the King's Road | King's road | 1 |
| The Red Sands | Arena | 2 |
| Emberfall Caldera | Volcanic waste | 1 |
| St. Orrin's Rest | Graveyard | 1 |

The first three samples are built to use every connector type.

## 11. Walk: the first-person view

Walk shows the DM's own view, with traps and creatures. It draws the current level at eye level. It runs on the processor, so it needs no graphics card. [FIRST-PERSON.md](FIRST-PERSON.md) explains how it chooses its sharpness.

### Where you start

Walk picks its starting square in this order of preference:

1. A square chosen with "Walk from here".
2. The selected square.
3. The level's player start.
4. The last square clicked.
5. The first free floor square.

Some of these squares can hold an object that blocks movement, such as a table. Walk then puts you on the nearest open square of the same room, or of the nearest other room if that one is full.

### Keys and mouse

| Key | Effect |
|---|---|
| W, A, S, D | Move. |
| Up and Down arrows | Move forward and back. |
| Left and Right arrows | Turn. |
| Shift | Run. |
| E | Open or close a door, or use stairs and other connectors. |
| F | Walk through doors, on and off. |
| G | Walk through walls and empty space, on and off. |
| M | In Mouse lock, free the mouse and take it back. |
| Ctrl+Z | Undo. |
| Ctrl+Y, Ctrl+Shift+Z | Redo. |
| Ctrl+S | Save. You stay in Walk. |
| Ctrl+O | Open a file. The map you choose opens in the Map view. |
| `?` | The shortcut list. |
| Esc or Tab | Back to the Map view. |

The bar along the bottom picks the mouse mode. **Hold and drag** is the default: hold the mouse button on the view and drag to look. **Mouse lock** captures the pointer, so moving the mouse looks around. Ctrl+S and Ctrl+O free the mouse, because the browser may show a window of its own. Click the view to capture it again.

**On a touch screen (new in v0.9.0)**, drag one finger over the view to look around. A tap does nothing. There are no buttons for walking or for opening doors yet, so both still need a keyboard.

### What you see

- Walls, doors and windows on the lines between squares, with a floor and a ceiling or an open sky.
- Objects as flat pictures that face you, or as decals on the floor.
- Light from torches and other sources, which walls block. You also carry a small light of your own.
- Fog that thickens with distance, in the setting's colour.
- A minimap with your position and view cone.
- A top line with the level's name and your square. With Show speed readings on, it also names the frame rate.

### What you can do

- **Doors.** E opens and closes a door in front of you. A locked door says to unlock it in the editor. You cannot close a door while standing in the doorway.
- **Door motion.** A wood, iron, double or barred door swings on its hinge, away from you **(new in v0.6.0; before, it slid)**. A portcullis rises. A curtain draws aside. The motion takes a quarter of a second.
- **Connectors.** A prompt names the connector and the level it leads to. E takes you there.
- **Hazards.** Standing on a hazard shows its name, and its DC when it has one.
- **Levels.** Picking a level with the level button moves the walker there.

### Motion and sound

- Fire-like lights flicker.
- Water, shallows and swamp ripple **(new in v0.6.0)**.
- **Sound in Walk (new in v0.6.0)** is off by default. It plays dripping water underground, wind under open sky, the sea near water and a crackle near fire. The browser makes the sound itself, with no sound files.
- **Reduce motion** stops the flicker, the ripple and the door motion in this first-person Walk. In Walk inside Bird's-eye it stops the door swing and the stair glide too.

### Detail

| Setting | Effect |
|---|---|
| First-person detail: High | The default. It draws up to the view's full height with sharper textures and finer light. It lowers itself on a slow computer. |
| First-person detail: Normal | The original look, at a fixed, lighter size. |
| Smooth scaling | Softens the blocky pixels when ticked. |

### Edits while walking

The map stays live while you walk. If an edit, undo or redo removes the level you are on, Walk ends with a message that says why.

## 12. Bird's-eye: the 3D view

Bird's-eye shows the current map in a three.js viewer, inside the editor where the map was. It works on the website and in a copy served from your own computer, because the editor hands the map over through the browser's storage for that address.

The 3D picture has the keyboard when the view opens, and after you click it.

### What it shows

- An orbit overview of the map, with a cutaway of the chosen level.
- Every level at once, **Stacked** or **Side by side**.
- A walk mode with hinged doors, and travel between levels on stairs and ladders. After the stairs, the level button and the map go to the level that you see **(new in v0.10.0)**. While a window, a list, the side panel or a field is in use, they go there afterwards.
- Each kind of door in its own shape. A barred door is a grille that light passes through. A curtain is cloth that stops light and slides aside. A secret door looks like plain wall.
- Its own model for most object types. Most of these models are new in v0.6.0. A creature shows as a standee, its own picture on an upright card **(new in v0.6.0)**. The four objects of the Sluice pump house have models of their own too **(new in v0.9.0)**.
- Soft contact shadows, drifting embers and rising smoke **(new in v0.6.0)**.
- Water, shallows, swamp and lava that move **(new in v0.6.0)**.
- Pools of light on the floor around light sources **(new in v0.6.0)**.
- A green sign with an arrow where the party begins. It is not in Walk or in a Photo.
- A pin above the wall for a marker that a wall, or something tall such as a pillar, hides from the overview. A hedge between two squares **(new in v0.9.0)** raises one only while it hides the marker. Stacked, only the chosen level shows pins. Walk, Fly through and Photo show none.
- A rise out of the 2D map when the view opens, and the reverse when it closes **(new in v0.6.0)**.
- With the Parchment style chosen, the overview draws as an inked map: the same stained paper as the map, pale floors, ink wall tops, paper-toned walls, and a dark outline around every wall, prop, tree and creature **(new in v0.6.0)**. Walk and the other styles keep the lit view. A Style change made in another editor tab reaches the open 3D view at once.

### Controls

| Control | Effect |
|---|---|
| Drag | Turn the view. |
| Right-drag | Pan. |
| Two fingers, on a touch screen | Pan and zoom together. The map goes along with the fingers and does not turn **(new in v0.9.0)**. |
| Wheel | Zoom. |
| Tab, after a click on the 3D picture | Walk inside the 3D view, and back to the overview. |
| W, A, S, D and E, while walking | Move, and open doors or use stairs. |
| L | Light pools on and off. Shift+L and Alt+L do nothing. |
| O | Soft shadows on and off. |
| P | Embers and smoke on and off. |
| Esc, or the Map button | Back to the Map view. While you walk with the keyboard in the 3D picture, Esc does not go back: press Tab first. |
| The level button | Picks the level the cutaway shows. |

No shortcut key changes the map while Bird's-eye covers it. Delete, R, the arrow keys, Undo, Redo, Cut, Paste, Duplicate and Select all do nothing until you go back to the map. The keys for zoom, brush size, Grid and Below do nothing either. Tab does not start Walk there: it moves the keyboard to another control. A tool key, such as B for Brush, goes back to the map first. Ctrl+S and Ctrl+O still work, also while the 3D picture has the keyboard. A held key then asks once. The buttons in the top bar still work, and so do the buttons, lists and boxes in the panel, with the mouse and with the keyboard. For example, an arrow key moves the selected object while the keyboard is in the X box. The panel shows the change at once, and Refresh shows it in the 3D picture. The buttons for a marked area **(new in v0.8.0)** go back to the map first, so that you see what they do to the room. Ctrl+C still copies objects, and Ctrl+V then says that nothing was pasted. In a narrow window, such as 1000 pixels wide, there is no room for that message. If you paste the text of a whole map, the editor asks first, as it does on the map.

You can press L, O, P or Tab once the view has begun to load, and Esc at any time. If the browser cannot draw 3D, a card says so and takes you back to the map.

**Fly through** takes the DM’s camera over the current level. Use Stacked and switch off Reduce motion to fly. A single hall or open landscape gets a slow lap around the area with floor. The tour keeps up to 16 rooms and skips rooms at the end if the route would take more than 60 seconds. The tour shows the DM's own view, with traps, DM markers and creatures. For players, use Photo. Any key or click stops at the current view. Let the flight finish to glide back to the starting view.

**Photo** saves a miniature PNG of the current level, sharp across the middle with softer foreground and background. Open the map from the editor and choose Stacked. The handout uses the editor’s Player copy with creatures off. Secret doors look like walls. A piece that lies hidden under other pieces is not in the photo, by the rule of the mat sheet ([Mat reference sheets](#mat-reference-sheets)) **(new in v0.10.0)**. A Bird's-eye tab that holds a Player copy from an earlier version of the editor takes no photo, and says to reload the editor. An enclosed room behind a secret door still shows from above, with its floor, furniture and lights, as it does in the editor's Player copy. If the browser has too little room for a photo, use Export with the Player copy. The filename contains only the level number, for example `handout-birdseye-level-1.png`.

A photo never shows an older map. Once you change the map in the editor, or open another one, Photo saves nothing and says that the map has changed. An edit in another editor tab stops the photo too. Press **Refresh** in the editor, or **New tab** again for a view in its own tab. This matters when a door has become secret since the view opened. Any change counts, also one that you undo.

The bar along the bottom also holds **Refresh** and **New tab**. Bird's-eye shows the map as it was at the last Refresh, so edits made since do not appear until you refresh. New tab opens the same view in its own browser tab.

**Refresh** is marked when the list of levels no longer matches the picture: a level was added, deleted, moved or renamed. A level that you pick with the level button or in the Levels panel wins over the walker, also while the walker is on the stairs. If the walker climbs to a level that you have deleted, a message says so. While the map waits to follow the walker, Refresh and New tab open on the walker's level.

## 13. Saving, opening, exporting, sharing

### Save

Save, or Ctrl+S on the map or in Walk, downloads the map as `<map name>.battlemap.json`. Each save checks that the file reloads to the same map, and says so.

If the browser cannot download, the editor shows the map as text to copy.

### Autosave

The editor writes the map to the browser's storage right after the first edit you make after a short pause (on a very large map, about a second later). While you keep working, it does so about every two seconds, and a moment after the last edit. It also saves at once when you close the page or go to another tab, with a name or a note that you are still typing. Firefox may give a closing tab no time for that. When you made several edits in a row, the last second or two of them can then be missing. To be sure, wait about two seconds before you close the tab, or press Ctrl+S. A field you have emptied counts when you leave it, so until then the old text is kept. In Firefox and Safari, a click on another object does not count as leaving an emptied field, or a level's width or height: the old value stays. It does not restore that copy by itself. You bring it back with "Continue" in the Pick a setting dialog. Continue opens the newest version this browser has.

A map that was just created or opened is not autosaved until you edit it.

If the browser's storage is full or blocked, autosave cannot work. The editor shows a banner once, and the status bar says "Unsaved changes, autosave is not working" until it works again. Save the map to a file to keep your changes.

When the browser cannot keep your map, the editor asks before anything replaces unsaved changes: New map, Open, an earlier map, a dropped file, a pasted map or a shared link. Cancel keeps your map. When storage works, New map, Open, an earlier map and a dropped file go ahead without asking, because the old map is in Home. A sample map opened from Home follows the same rule. A pasted map and a shared link always ask. A double click never answers a question that it brought up. A double click on a button that closes a window does not draw on the map under it.

### Home

Choose File, "Home…". Home fills the window. "Earlier maps…" in the Pick a setting dialog opens it too, when there is a map to list. The editor still starts with the Pick a setting dialog.

- **New map** opens the Pick a setting dialog. **Open a file** opens a saved map, or adds the prebuilts from a file **(new in v0.9.0)**.
- **Your maps.** The browser keeps the maps you work on, not only the last one. Each has a picture, its name, its setting and when you last changed it, newest first. A click opens the map. The map you had open is kept too. With no maps yet, one sentence says that they will appear here.
- **Sample maps.** Each sample has a picture. A click opens it. On a wide window the samples are beside your maps. On a narrow one they are below, and a "Sample maps" button goes to them. With the keyboard, that button is the stop before your first map at any width.
- **What is kept.** Every map from your first edit. A starter layout, a map from a shared link and a pasted map are kept at once and say "Not edited". Of those, only the newest 10 stay. A blank canvas, a sample map and an opened file are not kept until you edit them.
- **A file of a map that is in Home.** When the file holds the same version as the map in Home, you go on with that map. When they differ, for example because you changed the map after you saved the file, the file becomes a map of its own at your first edit, and Home keeps both. The same happens when the browser is slow and has not found the map yet by the time your first edit is saved.
- **Remove** deletes a map from the browser, after a question. The open map has no Remove. The editor never removes a map you have edited unless you ask.
- **Two tabs.** Each tab's map is kept. If you change the same map in two tabs, you get both versions. If you changed it only in the other tab, this tab still shows its own version, and Home here calls it the open one. That version is kept too, as a map of its own, when you open another map here. Home then lists both.
- **When storage is full or blocked,** a banner says so. A map that could not be stored says "Only until you close this page" or "Only in the autosave". Open it and save it to a file. The browser then has room for one map only, the first one you worked on, so a second map is lost when you close the page. Home may also show one older version of a map beside the newest one, because the editor keeps both when it cannot tell which is newer.
- **One map in two tabs, and storage that is completely full or blocked.** The version in one of the tabs can be lost. After you close both tabs and open the editor again, Continue opens the newer version, and your next edit replaces the older one. If the editor says that this browser's storage is full, save the map to a file from each tab before you close it.
- **When the browser is slow,** Home says "Looking for your maps…" until it has the list. After a moment it says that the browser is slow to answer and what you can do. The maps still appear when the answer comes. A card you clicked says "Keeping your map first…" or "Opening…" while it waits. Esc or Close calls it off.

The maps stay in this browser, on this computer. Clearing the browser's data deletes them. To keep a map for good, save it to a file.

### Open

A map opens in five ways:

- File, Open.
- Ctrl+O, on the map or in Walk.
- "Load a file" in the Pick a setting dialog, or Ctrl+O there.
- A file dropped on the map, or anywhere else on the editor **(new in v0.9.0)**. Of several maps dropped at once, the first one opens.
- Pasted map text.

A file with prebuilts, opened or dropped here, adds them to My prebuilts and leaves the map as it is **(new in v0.9.0)**.

The editor checks every map as it opens:

- Older saves are upgraded as they load, with a note that says so.
- A save from a newer version of the format is refused with a readable message.
- A floor or object type the editor does not know is kept, and drawn as a placeholder.

### Export a picture

File, "Picture of this level (PNG)…" exports the current level.

| Option | Choices |
|---|---|
| Scale | 32, 50, 70, 100 or 140 pixels per square. 70 is the default. |
| Style | Any of the five styles. |
| Grid | On or off. |
| Labels | On or off. |
| Player copy | Hides what players should not see. |
| Creatures | Shows creatures in a Player copy. Off by default. |
| Creatures you named | Show a number (the default) or Show nothing. |

A line beside the Export PNG button says which copy the picture is: the DM copy, or the Player copy. It also says when a secret door still shows on the Player copy.

### The Player copy

A Player copy hides secret doors. It draws one as plain wall, or leaves it out on the outer edge of a floor that has no walls drawn there. A wall drawn there would be the only one, and would show where the door is. The same holds for a secret door in empty space. Doors and windows count as drawn walls when they go all round the floor, so the secret door then stays a wall. One on each side of it, with nothing drawn past them, is enough only on a level with an open drop. On a level with an open drop, a secret door stays a wall when a drawn wall, door or window touches it on both sides along the edge of the floor, because a gap one square wide would show where it is **(new in v0.10.0)**. A secret door that is left out there leaves the edge open, like the edges beside it.

In a fence, a railing or a hedge, a Player copy draws the secret door as one more piece of it **(new in v0.9.0)**. Between gates only, that is a railing beside an iron gate and a wooden fence beside a wooden one. In the wall of a building the door stays wall, also beside a gate and where a yard's fence touches that wall. Where a fence simply ends, or where fences only cross a floor that has no walls drawn round it, the door is left out. In tight places the drawing alone does not settle it, and the door can still show without a warning: between stalls one square deep, right beside a gate in an opening two squares wide, or as the last piece of a railing that has a twin on the other side. Look at the Player copy before you share a map with such a door.

One kind of secret door still shows with a warning: a door between two pieces of floor with no wall, fence or gate at either end. Leaving it out would open the way, so the Player copy draws it as a lone wall. The line beside the button then says so. Draw walls beside the door to hide it.

A Player copy also hides concealed traps, the DM's markers, labels and notes on squares. It hides creatures unless you tick Creatures.

The DM's markers are every marker but the Player start: NPC, Boss, Objective, Note pin, Monster spawn and Treasure **(NPC, Objective and Treasure new in v0.8.0)**. The Player start stays, except in a Bird's-eye Photo, which has never drawn it. Objects that are not markers stay too, such as a chest, a treasure pile or scattered coins. Version 0.7.1 and earlier show NPC, Objective and Treasure on a Player copy.

With Creatures ticked, an automatic label such as "Goblin 4" stays whole. An automatic label is the creature's own name, one space and a number from 1 to 99. Every other label counts as a name you gave the creature, such as "Vault key 4729", "Goblin 0", "Goblin 07" or "Goblin 4729". None of it reaches the players.

**Creatures you named** decides what such a creature shows instead:

- **Show a number** (the default) gives it a label like the others, such as "Goblin 4", so nothing on the picture says that you named it. The number is the lowest one that no automatic label of the same kind on the level uses. Placing more creatures does not change it. Deleting or renaming one can, and the message line then says what players see. It is the same on the picture, the printed pages and the standee. The creatures of that kind without a label get a number too, so the one you named is not the only one with a number.
- **Show nothing** shows the token with no number and no label. The other creatures keep theirs, so the players can tell which ones have a name.

The choice is in the picture export, the print window and the standee window. It is one setting, which the browser remembers. It is not part of the map. Your own copy of the map always shows your labels. The numbers are worked out from the map as it is, so print the standees again if you add, delete or rename creatures. A mat sheet and a Bird's-eye photo leave creatures out, so they have no such choice.

**Make player handouts with the newest editor.** A map saved by a newer editor can hold objects that an older one does not know. A Player copy leaves such objects out, because one could be a hidden creature or trap. Version 0.7.1 and earlier keep them, so do not use those versions to make a handout from a map saved by a newer one.

A Player copy's file name is `handout-level-<n>-player-<size>px.png`. It leaves out the map's name and the level's name, so a title cannot give the plot away.

### Mat reference sheets

File, "Print mat sheet…" (a beta: its menu row and dialog heading carry a Beta label) makes a guide for copying a level onto your battle mat. Choose the levels and Letter or A4 paper. Letters across the top and numbers down the side match the mat. Large levels split into sections and keep their coordinates on every page.

Heavy lines mark walls, and thin broken lines mark fences **(new in v0.9.0)**. On a level with an open drop, a thin line with short ticks marks each edge of the floor where you drew nothing, and the key calls it Drop **(new in v0.10.0)**. A secret door that a Player copy leaves out there shows as a drop too, and not as a wall. A key explains doors, windows, fences, floors and objects. When a hedge and the Hedge object are on one sheet, the key calls the first one "Hedge between squares". A light outline and hatching show the squares a large object covers, even across a page cut. The DM copy lists hidden traps with their DCs, connector destinations and numbered notes. It also gives the DC of any other trapped object, such as a chest or a web **(new in v0.8.0)**. A Player copy prints no DC. On a Player copy a secret door prints as plain wall, or in a fence as more fence. When a ticked level has one that would show as a lone wall, the window says so beside its buttons. Hidden traps, DM markers, labels, notes and map and level names stay off the handout. Both copies leave creatures off. A Player copy of the mat sheet and a Bird's-eye Photo leave out a piece that lies hidden under other pieces, such as a hatch under a rug **(new in v0.10.0)**. They go by squares: a piece is left out when other pieces lie on every square of it, also where a little of it would still show, as with a chest under a chair or a pedestal under a crystal ball. A cobweb or tracks alone hide nothing. A torch, candles, a lever or a lantern in its usual size hides only small or thin pieces, so a chest, a crate or a table under one stays. The pieces that those four do hide are a lantern, a stool, a lever, a street lamp, a bloodstain, candles, a torch, a signpost, an armor stand, a cactus, a training dummy, bones, a scarecrow and an anvil. Those four also hide a piece that you made smaller than usual, when they lie on every square of it. A resized piece of some kinds is left out when another piece lies on only a part of it, for example a large round rug under a chair or a large stool under a torch. The picture from Export still draws all of these pieces. The link for players is stricter: there the four small pieces hide as any other piece does. Version 0.9.0 lists the hidden piece on the mat sheet, and its Photo can show it on top.

Print at 100 percent. The grid is scaled to fit the paper. Above 24 pages, tick fewer levels or use **Save pages as PNG** and print the pictures from another program.

### Share

The Share window offers four ways, and you choose one at a time **(new in v0.10.0)**.

| Way | What it shares | Notes |
|---|---|---|
| Link for players | One level, as the Player copy shows it. On a map with more than one level, the window names that level. | Chosen at the start on every map. |
| Link for another game master | The whole map, with every level and every edit, secrets included. | A generated map that you did not edit gets the short link with its setting, seed and options. A seed of more than 64 characters does not fit in a short link, so such a map gets a map link. Three of the samples (The Sunken Keep, The Gilded Gull and Millbrook Market) get a map link, because they have stairs or ladders that their generator does not place. The short link carries no name, and the window says under which name a renamed map opens. A map that is still called Untitled map opens under its setting and seed, and the window does not say so. |
| File (.json) | The whole map, secrets included. | Always. |
| Image (.png) | A picture of one level, through the Export dialog. | Always. Tick Player copy for players. |

- A link for players leaves out secret doors, hidden traps, DM markers, labels, notes, creatures, pieces that lie hidden under other pieces, and the names of the map and the level. The window says how many pieces are left out because they lie under others or have an unusual size, and how many secret doors still show as a lone piece of wall. On a map with more than one level, the window names the level that goes out. The link carries the setting, which gives the map its look, so players see the name of the setting, and the window says so.
- Each link choice shows its length beside its name. Over 2,000 characters the window warns that some chat apps cannot send it in one message. Over 32,000 there is no link, and the window says what to send instead. A link can also be refused for a level with very many pieces, lights, labels or secret doors, and the window says which.
- When the players' link cannot be made, nothing is chosen for you.
- A generated map that was edited too much for a link still gets the link to its original layout, without the edits. The editor remembers that layout only until you reload the page or open the map again. The window says first why your edits cannot go in a link. For a map that is too large, it also says that you can save the file and send it.
- After a copy that worked, the button reads **Copied** for two seconds, and a screen reader is told that the link was copied.
- Where a piece hides the floor, the link writes the floor beside it. A bridge that you made longer over empty squares therefore gets a strip of floor under it in the players' map, and there the party can walk across it. When you made a piece larger and another piece stands on it, open the link once and look at the floor there: a square of floor can be missing.
- A browser without the needed compression (Safari before 16.4) cannot make or open map links. The short link, the file and the picture still work there.
- A link opens the map in the editor. In a tab that already holds a map, it asks before it replaces it.
- A short link still opens when an app has put a full stop, a bracket or a quote after it. A link that was cut short says that it arrived damaged or incomplete, and asks for it to be sent again. When a second link arrives before you answered the first, only the second one counts.
- When the browser refuses a copy, the window says so under the selected text, and says how to copy it on a computer or on a touch screen.
- Versions 0.9.0 and earlier cannot open a map link. They answer that the link is missing v.
- A link made by an older generator opens with a warning that the map may differ. A link from generator version 2 warns only when its map really changed.

**A generated map and its seed.** A generated map can be made again from its seed. A player who can program could try seeds until the floor plan fits a link or a picture, and would then have the whole map with its secrets. New maps have a longer seed **(new in v0.10.0)**, which makes this much slower, but not impossible. Maps with a short seed, or with a word as a seed, are easier to guess.
- A link made in a copy served from your own computer points at that computer, so people on other computers usually cannot open it. Share from the website, or send the map as a file.

### The self-check

Help has a **Run self-check** button. It runs 14 checks inside the page and lists each as PASS or FAIL. The checks cover save and reload, the sample maps, generator repeatability and migration of old saves. They also cover icons and first-person pictures for every object, creatures and the Player copy. The rest cover prebuilts, settings, share links, and undo and redo.

## 14. Preferences and what the browser remembers

The Preferences dialog holds five settings. They belong to the browser, not to the map.

| Setting | Default | Effect |
|---|---|---|
| First-person detail | High | High or Normal, as described in section 11. |
| Smooth scaling | Off | Softens first-person pixels. |
| Sound in Walk | Off, volume 50 | Background sound, with a volume slider. |
| Show speed readings | Off | Adds frames per second to Walk's top line, and frames, draw calls and triangles to Bird's-eye. |
| Reduce motion | Follows the system | Stops flicker, door motion, ripples and the Bird's-eye rise. In Walk inside Bird's-eye, doors open and stairs arrive at once. Switched on while the view is rising, it settles the view straight away. |

The browser also remembers these without a dialog.

| What | Storage key | Default |
|---|---|---|
| The autosaved map | `gridwalk.autosave.v1` | None |
| Which earlier map the autosave belongs to | `gridwalk.autosave.kept.v1` | None |
| Earlier maps | The IndexedDB database `gridwalk-kept-maps` | None |
| Your own prebuilts **(new in v0.8.0)** | `gridwalk.prebuilts` | None |
| Map style | `gridwalk.style` | Tactical |
| Panel open or closed | `gridwalk.panel` | Open |
| Folded library groups | `gridwalk.collapsed` | None folded |
| Opened library rows | `gridwalk.libOpen` | All closed |
| Starter layout or Blank canvas, last chosen | `gridwalk.newMapStarter` | Starter layout |
| Mouse mode in Walk | `gridwalk.fpMouse` | Hold and drag |
| First-person detail | `gridwalk.fpDetail` | High |
| Smooth scaling | `gridwalk.fpSmooth` | Off |
| Sound in Walk and its volume | `gridwalk.ambience`, `gridwalk.ambienceVolume` | Off, 50 |
| Reduce motion | `gridwalk.reduceMotion` | Follows the system |
| Show speed readings | `gridwalk.readings` | Off |
| TV mode: how wide a bank card is on this screen, and the pixel ratio it was matched at | `gridwalk.tvScale` | None: TV mode asks for a card |
| Bird's-eye levels layout | `gridwalk.levels3d` | Stacked |
| Bird's-eye light, shadows and particles | `gridwalk.b3d.light`, `gridwalk.b3d.shadows`, `gridwalk.b3d.particles` | On |
| The map handed to Bird's-eye | `gridwalk.handoff3d` | None |

The keys keep the working name Gridwalk on purpose. Renaming them would orphan saved maps and preferences.

Zoom, the Grid, Light and Below switches, and the Measure line are not remembered between visits.

## 15. Keyboard shortcuts in the Map view

| Keys | Effect |
|---|---|
| V, T, X, B, M, W, D, O, P | Pick Select, Measure, Erase, Brush, Room, Wall, Door, Object, Prebuilt. |
| R | Rotate the selection, or the object or prebuilt about to be placed. With Dress a room, give the last room another arrangement **(new in v0.8.0)**. |
| Delete, Backspace | Delete the selection. |
| Arrow keys | Nudge the selection one square, or pan when nothing is selected. |
| Ctrl+Z | Undo. |
| Ctrl+Y, Ctrl+Shift+Z | Redo. |
| Ctrl+C, Ctrl+X, Ctrl+V | Copy, cut and paste objects or an area. |
| Ctrl+D | Duplicate the selection. |
| Ctrl+A | Select every object on the level, or mark the whole level when Select is on Area. |
| Ctrl+S | Save. |
| Ctrl+O | Open a file. |
| `[` and `]` | Brush size down and up, also for Scatter. |
| Space, held | Pan with a left drag. |
| `+` and `-` | Zoom in and out. |
| `0` | Fit the map to the window. |
| G, L, H | Grid, Light and Below, on and off. H does nothing on a map with one level. |
| Alt, held | Preview and perform erasing with the current tool. |
| Tab, while the map has the keyboard and Bird's-eye is closed | Start Walk. |
| Tab and Shift+Tab, on a button or field | Move to the next or previous control **(new in v0.6.0)**. |
| Esc | Close a menu or dialog. Otherwise clear the measurement, cancel a drag, or clear the selection. Holding the key down closes one menu, list or dialog, and does not go on to clear the selection. |
| `?` | Open the shortcut list. |

On a Mac, Cmd works in place of Ctrl. While you type in a field, only Ctrl+S, Ctrl+O and Esc act. Ctrl+S saves what you have typed so far, except a level's width or height and a field you have emptied. Those count when you leave the field. While a window such as Pick a setting is open, Ctrl+S does nothing. Ctrl+O works in Pick a setting only.

Walk's keys are in section 11, and Bird's-eye's keys are in section 12.

## 16. Limits

| Limit | Value |
|---|---|
| Square size | 5 ft |
| New map size | 5 to 100 squares each way, 30 by default |
| Level size after a resize | 1 to 200 squares each way |
| Object size | 1 to 20 squares each way |
| Undo steps kept | 400 |
| Zoom | 5 to 128 pixels per square |
| Brush size | 1 to 3 squares |
| Trap DC | 1 to 40 |
| Standees printed per creature type | 0 to 99 |
| Seed length in a share link | 64 characters |
| Recent objects shown | 6 |
| Your own prebuilts, in the browser and in one file **(new in v0.9.0)** | 1,000 |

No limit on the number of levels was found in the code.

## 17. The phase 2 app

The phase 2 app is a rebuild on Vite, React, TypeScript, PixiJS and React Three Fiber. It was paused by decision D4 (phase 1 first) in [TRANSITION.md](TRANSITION.md). Status note, 2026-12-21: the app was retired and deleted in R1.3 F4 (delete the React app), so it no longer builds or runs, and the table below describes what it had. It was never published: `/next/` on the website is a short page that sends visitors to the editor.

It shared the phase 1 editor's data core, so it read and wrote the same save files and ran the same generators.

| It has | It does not have |
|---|---|
| Five tools: floor, erase, wall, door and window. | Object placement, selection, move, resize, rotate, copy and paste. |
| Pan, zoom, undo and redo. | The prebuilt stamp tool. |
| Open and save JSON. | Adding, deleting and resizing levels, and linking connectors. |
| Every sample map and every generator. | The icon set, lighting, and the Parchment and Painted styles. |
| A 3D view with an orbit overview and a walk mode. | Textures, pictures of objects and hazards in 3D. |
| Doors that open in 3D and stay open in 2D. | PNG export, autosave and sharing. |

The right-hand column comes from "Not ported yet" in [ROADMAP.md](ROADMAP.md).

## 18. Prototypes

- **Style Lab.** One sample map drawn in six looks. The Painted style came from it. It is kept for reference.
- **Bird's-eye.** The three.js viewer, first built as the 3D Spike. It is part of the editor build and can also run on its own at `birdseye/index.html` and load a saved map.

## 19. Planned work that is not built

The backlog in [BACKLOG.md](BACKLOG.md) holds the order. These are the rows closest to a feature a DM would notice.

| Feature | Issue |
|---|---|
| Improvements to the Print look, which shipped as a beta | [#34 (printer-friendly map look)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/34) |

## 20. What was checked, and what was not

**Checked against the code on 2026-12-14 (high confidence):**

- The tool table, the Map view's key handler, the storage keys and the limits. Each was read in `src/editor/editor.ts` (was `legacy/03-editor.js`), `src/editor/ui.ts` (was `legacy/07-ui.js`), `src/editor/io.ts` (was `legacy/08-io.js`) and `src/editor/raycaster.ts` (was `legacy/05-raycaster.js`).
- The content totals, the generator names and their level choices, and the sample maps. They were counted by loading the core (then entered through `src/core/gridwalk-core.js`, now `src/core/index.ts`). The totals, the nine new settings and the generator table were counted again on 2026-12-15 at `f29fe5c`.
- The 13 self-check items and the Bird's-eye keys.
- Which objects have a Bird's-eye model. The viewer's model table was compared with the catalog. Every entry had one except doors, which are wall edges, the creatures, and the four Sewers pump house objects. Those four have models since the wizard's tower pack.

**Taken from a read of the code by a helper agent, with spot checks (medium confidence):**

- The screen layout, the properties panel fields, the level actions, and the export, share and standee details.
- What each generator builds, and the Walk view's behaviour.

**Taken from other documents, not from the code (medium confidence):**

- What the phase 2 app lacks, from the roadmap.

**Not checked:**

- Nothing in this document was tried by hand in a browser. No feature was confirmed by using it.
- Which of these features the live website shows today.
- Safari itself, and touch screens. The scripted browser checks run in Chromium, Firefox and WebKit, and WebKit only approximates Safari.
