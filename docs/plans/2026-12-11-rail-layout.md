# The rail layout (2026-12-11)

The owner chose this layout on 2026-12-11, after five prototype rounds of the left-dock layouts design review (issue #83). The rounds live in `_local/designs/2026-12-11-left-dock-layouts/`, which is not tracked. The pick was round 5's option 2a, "one rail item per tool", with Select, Measure and Erase on the map from round 4's option E, and the level button from round 4's option G.

## What the DM sees

- **A rail down the left edge.** It holds one item per drawing tool (Brush, Room, Wall, Door, Objects, Prebuilts), then Levels, Setting and Map. Each tool item shows its key letter. The item for the tool in use is filled in brass.
- **A panel beside the rail.** It shows what the chosen rail item holds: a tool's name, its one-line instruction and its choices, or the Levels or Map panel. Clicking the rail item that is already chosen closes the panel, and clicking it again opens it. The top bar's panel button does the same.
- **Select, Measure and Erase on the map's top left.** They are a small strip that hides in Walk and Bird's-eye. Picking one leaves the panel as it was. The panel then shows that tool's name and instruction at its top, and Erase's choices.
- **A level button on the map's top right.** It names the level on screen. Its list switches level, and its last item opens the Levels panel. It stays in Walk and Bird's-eye, as the levels list did.
- **The Levels panel** holds the list of levels, buttons to rename, move, duplicate and delete the current level, and the current level's name, elevation, size and overhead. The rail's Levels item shows "2/3" for level 2 of 3.
- **The Map panel** holds the map's name, grid and the starter layout generator.
- **The Setting item** opens the setting picker, the same one as the map chip's setting part.
- **Properties of a selected thing** appear at the top of the panel. The right panel is gone.
- **Grid, Light, Below and Style** sit in the top bar, after Map, Bird's-eye and Walk. In Walk and Bird's-eye they turn invisible but keep their place, so nothing else in the top bar moves.
- **The bar on the map is gone.** Its content moved to the line along the bottom of the window: the tool and its keys, the tool's current choice or Erase's four choices, and in Walk or Bird's-eye that view's keys and controls. The coordinates, zoom and save state stay on the right of that line. In Walk and Bird's-eye the coordinates and zoom hide, because they describe the 2D map, and the view's keys get their width.

## Decisions taken while building

- A tool key (B, M, W, D, O, P) switches the panel to that tool but does not reopen a panel the DM closed. A rail click opens it.
- Choosing a floor, wall type or door in the panel while Select, Measure or Erase is in use also picks that panel's tool, so the choice is never made for a tool that is not in use.
- In Walk and Bird's-eye a drawing tool's panel shows the Levels panel instead, because a tool's choices only work on the Map view and the panel would otherwise stand empty. The owner chose this on 2026-12-11 over leaving it empty or closing the panel, which would make the view jump wider on every Tab. The rail marks Levels as open; the tool keeps its brass fill, and the Map view gets its panel back.
- Whether the panel is open is a browser preference (`gridwalk.panel`), not map data and not an undo step. A window narrower than 860 px always starts with it closed, because the panel would cover the map there.
- The panel follows the tool only when the tool really changes, or when the DM picks a drawing tool by key or click. The editor also announces "tool" for options, undo, redo and setting changes, and those must not move the panel.
- While walking, the Levels panel's buttons stay usable, as the right-click level menu always was. The level's fields and the map's fields are dimmed.
- A passing message in the bottom line floats in the gap between the tool's keys and the save state, over the coordinates and zoom, which hide while it shows. Before, it took width from the tool's keys and made Erase's choices switch to their short labels.

## What changed for developers

The layout lives in `legacy/head.html` and `legacy/07-ui.js`. In `legacy/03-editor.js` and `legacy/05-raycaster.js` only comments changed, and one Walk prompt now says Mouse lock is in the bar at the bottom. The existing elements kept their ids and moved: `#mbTool`, `#mbKeys` and `#mbChoice` into the bottom line (`#mapBar` is now that line's left group), `#mbShow` and `#btnStyle` into the top bar, `#levels` and `#lvRows` into the Levels panel, and `#props` into the panel. `#right`, `#btnRight`, `#tools` and `#btnSettingRow` are gone; `#viewSection` stays, holding the note shown in Walk and Bird's-eye. The rail is `#rail`, the quick tools `#quickTools`, the quick tool's section `#nowSection`, and the level button `#btnLevel` with its list `#levelPick`.
