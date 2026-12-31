// Everything the history page says. tools/history/build.mjs turns this file into history/index.html.
// tools/history/README.md says how to add a release.
//
// Text: plain words for a game master. `code` marks a name from the code, and [text](address) makes a link.
// Dates are Pacific days, as in CHANGELOG.md. `published` is the time GitHub gives for the release, in UTC.
// This file is public. Keep out anything that is not already public in the repository, on the website or on Labs.

export const updated = "2026-12-31";
export const start = "2026-11-29";

// Pull requests merged into main on each Pacific day. The README has the command that counts them.
export const merges = {
  "2026-12-06": 1, "2026-12-07": 14, "2026-12-08": 8, "2026-12-09": 8, "2026-12-10": 10, "2026-12-11": 16, "2026-12-12": 22,
  "2026-12-13": 19, "2026-12-14": 20, "2026-12-15": 16, "2026-12-18": 8, "2026-12-19": 10, "2026-12-20": 18, "2026-12-21": 43,
  "2026-12-22": 12, "2026-12-23": 11, "2026-12-24": 29, "2026-12-25": 14, "2026-12-26": 10, "2026-12-27": 9, "2026-12-28": 12,
  "2026-12-29": 6, "2026-12-30": 2, "2026-12-31": 3,
};

// Days on the calendar that mark something other than a release.
export const marks = {
  "2026-11-29": { text: "First chat", href: "#beginning" },
  "2026-12-05": { text: "Repository", href: "#beginning" },
  "2026-12-18": { text: "Open code", href: "#v0.7.0" },
  "2026-12-24": { text: "Labs opens", href: "#v0.8.0" },
};

export const beginning = {
  title: "It began as one chat",
  when: "November 29 to December 5",
  text: [
    "A game master asked an AI chat for a battle map editor: something to draw a dungeon on a grid, and then walk through it. The answer was one web page that held the whole tool. The working name was Gridwalk.",
    "Most of it took two days. By November 30 the page could draw maps with several levels, make new ones from a seed, and show them in first person. The chat also made a 3D viewer, a page that compared six art styles, and the start of a second app.",
    "On December 5 the project got a home on GitHub. The next day the chat’s files moved in, and the real work began.",
  ],
  picture: { file: "gridwalk.webp", w: 1280, h: 800, alt: "The first Gridwalk editor with a forest map, tools on the left and map details on the right", caption: "The first build, still under the name Gridwalk, with a sample forest." },
  links: [["Open the first build on Labs", "../labs/gridwalk/"], ["Read the notes from that time", "https://github.com/prisant-labs/ttrpg-five-foot-step/blob/main/docs/HISTORY.md"]],
};

// Newest last. The page shows them in this order.
// prs: how many pull requests are in the release (the README has the command). labs: the id of its entry in tools/catalog.mjs.
export const releases = [
  {
    v: "0.1.0", published: "2026-12-08T05:51:14Z", prs: 14, labs: "v0.1.0",
    title: "A battle map editor anyone can open",
    need: "The tool lived in a chat. It needed a name, a web address and a way to give players a map without giving away its secrets.",
    could: [
      "Open the editor on the web and make a map in any of 33 settings, from crypts to ships.",
      "Send a link that makes the same generated map on another computer.",
      "Export a Player copy that hides secret doors, hidden traps and notes.",
      "Walk the map in first person, with torches that flicker and doors that move.",
    ],
    tech: "Everything was one web page with no install. A map is a small file of plain data, and each view draws from that same data. A generator turns a seed, which is just a word or a number, into a map, and the same seed always gives the same map.",
    detail: [
      "The flat map is drawn with Canvas 2D. First person is a raycaster written for this project: it works out each column of the picture by following a line across the grid, and it needs no graphics card.",
      "Walls lie on the lines between squares, so a room keeps the size you drew.",
      "Fixed test maps catch any change to what a seed makes ([#12](pr)). Browser tests run on every change to the code.",
    ],
    picture: { alt: "The 0.1.0 editor with a ship map, tools on the left and map details on the right", caption: "Version 0.1.0 with a sample ship. Tools are on the left, and details fill the right side." },
    sessions: [
      { when: "December 6 to 8", name: "From chat to project", aim: "Check what the chat had made, and turn it into a project that can grow.",
        out: "The product became Five Foot Step, the website opened on December 7, and version 0.1.0 followed that night.", see: [["The import", "pr/1"], ["Share links", "pr/13"], ["Player copy", "pr/14"]] },
      { when: "Early December", name: "What would impress a table?", aim: "Find out what game masters want from a tool like this, and rank the ideas.",
        out: "A researched list of ideas. Share links, the Player copy and moving torchlight came from it and were in this release.", see: [["The research", "file/docs/research/2026-12-roadmap-research.md"]] },
    ],
  },
  {
    v: "0.2.0", published: "2026-12-10T05:19:27Z", prs: 15, labs: "v0.2.0",
    title: "A sharper walk through the dungeon",
    need: "First person was the part that made the tool special, but its picture was coarse, and walls kept you from looking around freely.",
    could: [
      "Walk with a sharper picture, finer textures and smoother torchlight.",
      "Pass through walls with one key, to reach any part of a level.",
      "See larger previews of settings and objects before choosing.",
    ],
    tech: "The view got two levels of detail. High draws a finer picture and measures how fast the computer keeps up. If walking gets slow, it lowers itself, but never below the old picture.",
    detail: [
      "High uses textures of 128 pixels instead of 64, and measures the light twice as finely across each square.",
      "A test draws 60 views before and after a change and compares every pixel, so the Normal picture cannot change by accident ([#26](pr)).",
      "The code got its open-source licence, the AGPL. Anyone who offers a changed copy on the web must share the changes ([#18](pr)).",
    ],
    picture: { alt: "First person on the deck of a ship, with crates, rigging and a small overview map", caption: "The same ship in first person. A small map in the corner shows where you stand." },
    sessions: [
      { when: "December 7 to 8", name: "Ready to be open source", aim: "Choose a licence, and check that nothing private was in the files.",
        out: "The AGPL licence. The code itself stayed private for ten more days.", see: [["The licence", "pr/18"]] },
      { when: "December 8", name: "A second opinion on the design", aim: "Have another AI model, GPT Astra, review how easy the editor is to use.",
        out: "Ten findings and three working prototypes. They were studies, and none became the editor.", see: [["The review on Labs", "labs/ux-studio"]] },
      { when: "December 8 to 10", name: "Sharper first person", aim: "Make the walk look better without slowing down older computers.",
        out: "High detail and this release. The owner also settled two questions: new features go into the working editor first, and players mostly see maps on paper.", see: [["The plan", "file/docs/research/2026-12-08-first-person-quality-plan.md"], ["High detail", "pr/26"]] },
    ],
  },
  {
    v: "0.3.0", published: "2026-12-11T15:14:58Z", prs: 19, labs: "v0.3.0",
    title: "Tools you can find",
    need: "Controls were spread over a crowded top bar. There was no quick way to read a distance, or to remove one thing without damaging the rest.",
    could: [
      "Measure a distance in feet by dragging, or a radius for a spell.",
      "Erase exactly one thing, or clear an area of only its objects, walls or floor.",
      "Find the options for the current view in one bar above the map.",
      "Look around in first person by holding the mouse button and dragging.",
    ],
    tech: "This was a change of layout, not of maps. The menus were tried as clickable prototypes first, and then built in seven small steps that could each be checked.",
    detail: [
      "Three rounds of prototypes led to the design, and the owner picked from them.",
      "Every seed still made the same map as before, and the save format did not change.",
    ],
    picture: { alt: "The 0.3.0 editor measuring 85 feet across a castle map", caption: "The Measure tool reads 85 feet, or 17 squares, across a castle." },
    sessions: [
      { when: "December 10", name: "Prototypes for the menus", aim: "Make the first screen clearer, and find a home for every option.",
        out: "A new setting picker, and three rounds of menu prototypes. The third round won.", see: [["The menu prototypes", "labs/menu-reorg"], ["The picker prototype", "labs/setting-picker"]] },
      { when: "December 10 to 11", name: "Building the menus", aim: "Build Measure, Erase and the new menus.",
        out: "All of it, and version 0.3.0 on the second day.", see: [["Measure", "pr/65"], ["Erase", "pr/66"], ["The menu plan", "file/docs/plans/2026-12-10-menu-reorganisation.md"]] },
    ],
  },
  {
    v: "0.4.0", published: "2026-12-12T00:12:43Z", prs: 2, labs: "v0.4.0",
    title: "Fewer steps to the things you use most",
    need: "Starting with an empty map, choosing a kind of wall and understanding what Share does each took too much looking around.",
    could: [
      "Start a blank map from its own place at the top of the setting picker.",
      "Pick walls and doors from picture cards.",
      "Fold the long lists of objects and rooms, and open only the kind you want.",
      "Read in plain words what each way of sharing gives away.",
    ],
    tech: "Only the screens changed. Maps, seeds and saved files stayed as they were, so an older map opens exactly as before.",
    detail: [
      "The Display menu from that same morning was replaced by plain buttons, because the choices were used too often to hide.",
      "One pull request holds the whole change ([#84](pr)), and the other is the release itself.",
    ],
    picture: { alt: "The Share this map window with two choices, a file and an image", caption: "Share explains what each choice contains. The ship is one of the sample maps." },
    sessions: [
      { when: "December 11", name: "Picker, walls and Share", aim: "Make the most used controls easier to find.",
        out: "Two prototype rounds and version 0.4.0, all in one day.", see: [["The prototypes", "labs/picker-display-share"], ["The change", "pr/84"]] },
    ],
  },
  {
    v: "0.5.0", published: "2026-12-12T06:06:19Z", prs: 5, labs: "v0.5.0",
    title: "More room for the map",
    need: "Panels on both sides squeezed the map, which is the one thing a game master needs to see.",
    could: [
      "Work on a much wider map, with one panel that opens and closes beside a slim rail of tools.",
      "Select, measure and erase without losing your place in the object list.",
      "Switch between the levels of a map with a button on the map itself.",
    ],
    tech: "The tools moved into a rail on the left, and the panel on the right went away. The editor still has this layout.",
    detail: [
      "Five rounds of prototypes came first. Their pictures were drawn by the editor’s own code, so the owner judged real maps.",
      "The rail replaced the grid of nine tools that 0.3.0 had brought earlier that day ([#89](pr)).",
    ],
    picture: { alt: "The 0.5.0 editor with a narrow rail of tools, a Levels panel and a large castle map", caption: "The rail of tools, with the Levels panel open beside it." },
    sessions: [
      { when: "December 11 to 12", name: "The rail layout", aim: "Give the map more space, and make it clear what the chosen tool does.",
        out: "The layout in 0.5.0, the small follow-up in 0.5.1, and a plan for new art and content.", see: [["All five rounds", "labs/left-dock-layouts"], ["The plan", "file/docs/plans/2026-12-11-rail-layout.md"]] },
      { when: "December 11 to 12", name: "Faster picture checks", aim: "Make it easier to compare the pictures that the tests take.",
        out: "One script that fetches the test pictures of a change and lists those that differ.", see: [["The script", "pr/88"]] },
    ],
  },
  {
    v: "0.5.1", published: "2026-12-12T07:08:05Z", prs: 2, labs: "v0.5.1",
    title: "Levels stay beside you while you walk",
    need: "In the new layout, the panel stood empty while you walked or looked from above.",
    could: ["See the list of levels while you walk, and step to another level from it."],
    tech: "A small repair, one hour after 0.5.0. The panel now shows the levels whenever the drawing tools have nothing to do.",
    detail: ["The panel remembers your tool, and brings it back when you return to the map ([#91](pr))."],
    picture: { alt: "First person in front of a wooden door, with the Levels panel on the left", caption: "In front of a castle door, with the list of levels at hand." },
    sessions: [],
  },
  {
    v: "0.6.0", published: "2026-12-15T21:18:00Z", prs: 75, labs: "v0.6.0",
    title: "Monsters, new places and paper",
    need: "The maps had no creatures on them, the 3D view showed many objects as plain blocks, and there was no good way to bring a map to a paper table.",
    could: [
      "Place 78 creatures, from goblins to an ancient red dragon, each with a number and a ring for its side.",
      "Print matching paper standees for the table.",
      "Make maps in nine new settings, such as a dragon’s lair, a haunted manor and a pirate cove.",
      "Fly through a map in the 3D view, or save a photo of a level for the players.",
      "Try two early ways to print: a paper-friendly look, and a guide for copying a map onto a wet-erase mat.",
    ],
    tech: "Every picture in Five Foot Step is drawn by code. This run built a small drawing kit that shades objects from one light, and body shapes from which all the creatures are made. No picture files were needed.",
    detail: [
      "New pieces stay out of the lists that older settings draw from, so they do not change the maps of old seeds. Some seeds in ten settings did change, because their old maps were broken.",
      "The 3D view draws repeated parts together, which keeps maps full of furniture quick ([#122](pr)).",
      "The browser tests began to run in Firefox and WebKit, the engine behind Safari ([#111](pr)).",
    ],
    picture: { alt: "The ship map as a 3D model on blue water, seen from above", caption: "Bird’s-eye, the 3D view, with the sample ship." },
    sessions: [
      { when: "December 12 to 15", name: "The art and content run", aim: "Give every object better art and a 3D model, add creatures, and add new places.",
        out: "Most of the 75 pull requests in this release. AI agents worked through a written plan for three days, after the owner approved one early look at the art.", see: [["The plan", "file/docs/plans/2026-12-12-art-content-run.md"], ["The art choices", "labs/art-taste"], ["The print drafts", "labs/print-drafts"]] },
      { when: "December 12", name: "A page that teaches 3D", aim: "Explain how 3D objects work, for a reader who is not a programmer.",
        out: "A learning page. It failed on phones at first, and was repaired the same day.", see: [["The guide", "pr/80"], ["The phone repair", "pr/112"]] },
      { when: "December 13 to 14", name: "What could the 3D view gain?", aim: "Compare effects that could make the 3D view look better.",
        out: "Fifteen comparisons and a report. Most effects would have worked already, but the owner chose to move to a newer 3D library first.", see: [["The report", "file/docs/research/2026-12-13-threejs-addons.md"]] },
      { when: "December 14", name: "Writing down what exists", aim: "Describe what the editor does and how it is built.",
        out: "Two reference documents, and corrections in eight others.", see: [["Features", "file/docs/FEATURES.md"], ["Architecture", "file/docs/ARCHITECTURE.md"]] },
    ],
  },
  {
    v: "0.7.0", published: "2026-12-22T05:27:23Z", prs: 73, labs: "v0.7.0",
    title: "New foundations under the same editor",
    need: "The editor had grown into one very large file, and every new feature made that file harder to change safely.",
    could: [
      "Keep working exactly as before: maps, seeds, links and saved files did not change.",
      "Click the buttons of the 3D view without a message covering them.",
      "Read the code, which is now public.",
    ],
    lost: "The editor no longer comes as one file that opens from your own disk.",
    tech: "The one big file became many small ones that each do one job. They are written in TypeScript, which finds many mistakes before the program runs. The 3D view moved from a library version of 2021 to a current one.",
    detail: [
      "Vite now builds the page. TypeScript modules replaced nine files that had been joined into one.",
      "Tests compared generated maps and first-person pictures from the old code and the new code, and both had to be identical.",
      "The page went from one file of 957,564 bytes to 582,243 bytes in all, mostly because the build shortens the code.",
      "The 3D library three.js went from r128 to 0.187. Its lights were tuned again, so scenes kept their look ([#245](pr)).",
    ],
    picture: { alt: "A forest map as a 3D model, with trees, a stream and a small camp", caption: "Thornwood Hollow, a sample map, on the newer 3D library." },
    sessions: [
      { when: "December 13 to 14", name: "Planning the rebuild", aim: "Decide how to renew the code without stopping the work on features.",
        out: "A long plan with a built-in stop after the first slice, so the owner could still say no.", see: [["The plan", "file/docs/plans/2026-12-13-modernization-run.md"]] },
      { when: "December 15", name: "Diagrams for the documents", aim: "Replace drawings made of text with proper diagrams.",
        out: "Five diagrams, two of them new.", see: [["The diagrams", "pr/199"]] },
      { when: "December 15 to 19", name: "A gallery of settings", aim: "Find a better way to change the look of a level.",
        out: "Six prototype rounds, from a dropdown to a gallery of real pictures. The gallery is not in the editor.", see: [["All six rounds", "labs/setting-dropdown"]] },
      { when: "December 16 to 18", name: "One plan becomes two", aim: "Separate user accounts from the rebuild, and check the plan again.",
        out: "A smaller rebuild. Accounts became a plan of their own, which is still not approved.", see: [["The split", "pr/200"], ["The accounts plan", "file/docs/plans/2026-12-18-accounts.md"]] },
      { when: "December 18", name: "The code goes public", aim: "Check everything once more, then open the repository.",
        out: "The repository became public, with a credit for the rules document that the creature names come from.", see: [["The change", "pr/201"]] },
      { when: "December 18", name: "One stubborn test", aim: "Find out why a test failed in a single browser.",
        out: "A real fault in every browser: messages covered the 3D buttons. It was repaired the same evening.", see: [["The repair", "pr/202"]] },
      { when: "December 18 to 19", name: "The trial slice", aim: "Try the rebuild on a small part and measure it.",
        out: "The trial went well, and the owner said go. The owner also ended the one-file copy.", see: [["The trial report", "file/docs/research/2026-12-19-modernization-spike.md"]] },
      { when: "December 19 to 22", name: "The rebuild", aim: "Move every part of the editor and the 3D view onto the new foundations.",
        out: "Versions 0.7.0 and 0.7.1. December 21 was the busiest day so far, with 43 merged pull requests.", see: [["What the release holds", "file/docs/releases/v0.7.0.md"], ["The old app leaves", "pr/235"]] },
    ],
  },
  {
    v: "0.7.1", published: "2026-12-22T08:42:01Z", prs: 10, labs: "v0.7.1",
    title: "Your work is safer",
    need: "If the browser could not keep a copy of a map, the editor said nothing, and the next new map could replace the only one.",
    could: [
      "Get a warning when the browser cannot save, until it works again.",
      "Be asked before anything replaces changes that were not kept.",
    ],
    tech: "The browser gives each website a little storage, and it can be full or blocked. The editor now checks the result of every save instead of trusting it.",
    detail: ["A map from a newer version also keeps its setting when an older version does not know it ([#313](pr))."],
    sessions: [],
    note: "This release came from the last hours of the rebuild, listed under 0.7.0.",
  },
  {
    v: "0.8.0", published: "2026-12-25T14:47:51Z", prs: 53, labs: "v0.8.0",
    title: "From the screen to the table",
    need: "Miniatures need a map at the right size. A game master also needs to keep more than one map, and to furnish a room without placing every chair.",
    could: [
      "Print a map at one inch a square, over as many pages as it needs.",
      "Lay a TV flat on the table and show the map at the same true size.",
      "Find every map you work on as a picture, on a Home screen.",
      "Move, turn or copy a whole part of a map, and keep it as a room of your own.",
      "Furnish a room with one click, in twelve themes.",
    ],
    lost: "Some seeds with two or more levels now give a different map, because parts of the old one could not be reached. Saved maps did not change.",
    tech: "A TV cannot tell a web page how large it is. So you hold a bank card against the screen and match its outline once, and the editor works out one inch from that. Your maps are kept in a larger store inside the browser, and none are sent anywhere.",
    detail: [
      "Kept maps use IndexedDB, a small database that every modern browser has.",
      "TV mode always shows the Player copy, so secrets stay hidden ([#333](pr)).",
      "The website now builds its main page from the latest release, and Labs opens every earlier version ([#350](pr)).",
    ],
    picture: { alt: "The Home screen with one kept map and a list of sample maps with pictures", caption: "Home shows the maps this browser keeps, beside the sample maps." },
    sessions: [
      { when: "December 20 to 22", name: "From one room to a whole world", aim: "Explore maps that zoom out from a building to a town, a region and a world.",
        out: "The idea, and the first prototypes of a town. Regions and a world followed in the next session. None of them is in the editor.", see: [["Town styles", "labs/town-styles"], ["Town prototype", "labs/town-editor-2"]] },
      { when: "December 22 to 24", name: "Back to the table", aim: "Make fast progress on the editor, and on towns, regions and accounts.",
        out: "True-size print, TV mode and Home. A town editor was also built. It is on Labs to try, and it is not in the editor.", see: [["Print", "pr/319"], ["Home", "pr/323"], ["TV mode", "pr/333"], ["Town editor", "labs/town-editor"], ["Region map", "labs/region-map"], ["World atlas", "labs/world-atlas"]] },
      { when: "December 24", name: "Labs opens", aim: "Let anyone open the earlier versions and prototypes.",
        out: "The [Labs page](../labs/). Each entry keeps its maps apart, so an old version cannot disturb your current ones.", see: [["The change", "pr/350"]] },
      { when: "December 24 to 26", name: "Review, repair, release", aim: "Test everything since 0.7.1 together, repair what was wrong, and release it.",
        out: "Version 0.8.0 on December 25, and then 0.9.0 a day later.", see: [["Select an area", "pr/369"], ["Dress a room", "pr/371"]] },
    ],
  },
  {
    v: "0.9.0", published: "2026-12-26T15:44:53Z", prs: 16, labs: "v0.9.0",
    title: "Fences, gates and rooms to share",
    need: "A low fence is not a wall: people see over it. Rooms you had saved were stuck in one browser, and touch screens had many small faults.",
    could: [
      "Draw fences, railings, hedges and gates along the lines between squares.",
      "Save your own rooms to a file, and send them to another game master.",
      "Choose colours and materials for tables, banners and statues.",
      "Build a wizard’s tower from eight new pieces and three rooms.",
      "Use two fingers on a tablet to move the map without changing it.",
    ],
    tech: "A fence is stored as a kind of window: you can see past it, but you cannot walk through it. That small trick meant the save format did not have to change.",
    detail: [
      "Fences use the window edge with a new variant, and gates are doors ([#375](pr), [#383](pr)).",
      "A colour choice reuses the same drawing with other named colours, so it needs no new art ([#379](pr)).",
    ],
    picture: { alt: "A village map with a hedge, a wooden fence and an iron railing around three plots", caption: "A generated village. The hedge, the wooden fence and the railing were added for this picture." },
    sessions: [
      { when: "December 26", name: "Heron & Hook", aim: "Try a story that crosses two maps: enter an inn in a town, change the inn, and leave by another door.",
        out: "A working experiment on Labs. It is not part of the editor.", see: [["Try it", "labs/heron-hook"]] },
    ],
    note: "The session “Review, repair, release”, listed under 0.8.0, also made this release.",
  },
  {
    v: "0.10.0", published: "2026-12-29T02:49:55Z", prs: 24, labs: "v0.10.0",
    title: "Send any map as a link",
    need: "A link could carry only the layout that a seed made. Your own edits, and maps drawn by hand, had to travel as a file.",
    could: [
      "Send any map as a link, even one you drew yourself. Very large maps still go as a file.",
      "Send players one level without its secret doors, traps, notes and creatures.",
      "Choose a dungeon from twelve pictures by its shape, such as a main room with many ways in.",
      "Use four new packs: sewer, desert ruins, deep cave and winter.",
      "End a floor at an open drop, and look across the gap.",
    ],
    tech: "The link does not point to a copy on a server, because there is no server. The whole map is packed small and written into the link itself.",
    detail: [
      "The map is compressed and placed after the # in the address. Browsers do not send that part to the website ([#397](pr)).",
      "The packed form carries a checksum. A damaged link is refused, or opens as the same map, but never as a different one.",
      "To find twelve dungeons, the editor makes many from fresh seeds and measures their rooms and routes ([#417](pr)).",
    ],
    picture: { alt: "The Pick a map window with dungeon pictures, each with its main room outlined", caption: "Dungeons to choose from by shape. The outline marks the main room, and the dots are its ways in." },
    sessions: [
      { when: "December 26 to 27", name: "Four features", aim: "Build more pieces and rooms, clearer lettering, open drops and links for any map.",
        out: "All four, and pages with ideas for what could come next.", see: [["Any map as a link", "pr/398"], ["Open drops", "pr/393"], ["Three ideas", "labs/world-building-ideas"], ["Map styles", "labs/map-styles"]] },
      { when: "December 28", name: "Small repairs and twelve maps", aim: "Clear a list of small faults, then add dungeons to choose from by shape.",
        out: "Nine pull requests in one day, and version 0.10.0 that evening.", see: [["Twelve maps", "pr/417"], ["Faster labels", "pr/413"]] },
    ],
  },
  {
    v: "0.10.1", published: "2026-12-30T17:05:40Z", prs: 9, labs: "v0.10.1",
    title: "Small repairs, on the phone and in 3D",
    need: "On a phone, some messages ran off the screen. In the 3D view, some floors had lost their pattern. And opening one link twice left two copies of the map.",
    could: [
      "Walk a map on a phone with every message on the screen.",
      "See the whole floor when Bird’s-eye opens on a phone held upright.",
      "Tell cobbles, stone slabs and wood planks apart in Bird’s-eye.",
      "Open the same link again without a second copy on Home.",
    ],
    tech: "The floors lost their pattern because two parts of the program wrote colours in two different ways. One part could not read the other, so the stones got the colour of the gaps between them.",
    detail: [
      "A test now fails when a floor gets a colour that the browser cannot read ([#426](pr)).",
      "The 3D library three.js went to 0.188. Smooth surfaces catch some light from the sky, so water looks a little paler ([#415](pr)).",
    ],
    picture: { alt: "A market square in 3D, with cobbled streets, striped stalls and a wooden floor in the inn", caption: "Millbrook Market, a sample map. Its cobbles and planks show their pattern again." },
    sessions: [
      { when: "December 28", name: "This history page", aim: "Tell how the project was built, release by release.",
        out: "The page you are reading.", see: [["The change", "pr/421"]] },
      { when: "December 28 to 29", name: "Small repairs, round two", aim: "Clear the next list of small faults, most of them on a phone.",
        out: "Three pull requests with repairs, and then the floors of the 3D view.", see: [["On a phone", "pr/420"], ["Links", "pr/422"], ["Undo and copies", "pr/423"], ["Floors", "pr/426"]] },
      { when: "December 28 to 30", name: "A newer town builder", aim: "Join the town editor with today’s editor, so people can try it.",
        out: "It is on Labs to try. It is not in the editor.", see: [["Try it", "labs/town-builder"]] },
    ],
  },
  {
    v: "0.11.0", published: "2026-12-31T23:32:53Z", prs: 4, labs: "v0.11.0",
    title: "A new look in 3D, and rooms you can get into",
    need: "Stone and wood looked flat in the 3D view, and lamps had dark patches under them. On a large new dungeon, a barrel or a chest often stood in the only way into a room.",
    could: [
      "See each stone, slab and plank in Bird’s-eye, with a soft glow round flames and lamps.",
      "Walk through a market full of stalls, carts, sacks and banners.",
      "Make a new dungeon and get into its rooms.",
    ],
    tech: "The browser works out every stone and board while it draws, from the place of each point on the map. So the detail needs no picture files, and the download grew by about 7 KB.",
    detail: [
      "On four processor threads and without a graphics card, the first version took up to 73 percent more time for a picture. The released one takes at most 7 percent more ([#430](pr)).",
      "A new map moves furniture that closes off a room, or leaves it out. Old maps and links stay the same, and only a word typed as a seed can give a slightly different map ([#428](pr)).",
    ],
    picture: { alt: "A market in 3D, with worked cobblestones, striped stalls, rugs, clay jars and sacks", caption: "Millbrook Market again, with the new stones and 125 more objects." },
    sessions: [
      { when: "December 28 to 30", name: "One room, three ways", aim: "Find out which kind of 3D picture the owner likes best.",
        out: "Detailed surfaces won in all six places.", see: [["The change that followed", "pr/430"]] },
      { when: "December 30", name: "Rooms that stay open", aim: "Stop furniture from closing off rooms on new maps, without changing old ones.",
        out: "In a test of 432 new dungeons, 41 percent had a closed room before. None has one now.", see: [["The change", "pr/428"]] },
      { when: "December 30 to 31", name: "The new look", aim: "Build it as a trial with a switch, so the owner could compare both looks while walking.",
        out: "The owner said yes to the look and to the fuller market.", see: [["The change", "pr/430"]] },
    ],
  },
];

export const dropped = [
  { what: "The one-file copy", when: "November 29 to December 21", why: "One file was easy to email and to open from disk. But all the code had to stay in one piece, and that made it hard to keep improving. The owner chose easier upkeep.",
    now: "The website, which opens the same editor.", see: [["The decision", "file/docs/HISTORY.md"]] },
  { what: "The second app, built with React", when: "November 30 to December 20", why: "It was meant to replace the editor one day. Moving everything over would have taken weeks in which the table got nothing new, and no part of it was ever released as the main editor.",
    now: "The first editor, renewed in place.", see: [["Its removal", "pr/235"], ["The preview in 0.1.0", "labs/v0.1.0/next"]] },
  { what: "The grid of nine tools", when: "December 11", why: "It arrived in 0.3.0 in the morning. With it, panels still filled both sides of the map.",
    now: "The rail of tools, in 0.5.0 that same night.", see: [["The rail", "pr/89"]] },
  { what: "A virtual tabletop", when: "Decided December 8", why: "Turn tracking and moving tokens for players would be a different product, and the owner’s group does not use one.",
    now: "A map maker that prints and fills a TV.", see: [["The decisions", "file/docs/TRANSITION.md"]] },
];

export const technology = [
  { part: "The program", then: "One large web page, joined from nine files of JavaScript", now: "Many small TypeScript modules, built by Vite", v: "0.7.0" },
  { part: "First person", then: "A coarse picture at one level of detail", now: "Two levels of detail that adjust to the computer, still without a graphics card", v: "0.2.0" },
  { part: "The 3D view", then: "A separate prototype that loaded its 3D library from another website", now: "Part of the editor, on a current three.js that is built into the page", v: "0.7.0" },
  { part: "Your maps", then: "The browser kept only the last one", now: "The browser keeps every map you work on", v: "0.8.0" },
  { part: "Share links", then: "A recipe: the setting, the seed and the options", now: "The recipe, or the whole map packed into the link", v: "0.10.0" },
  { part: "The art", then: "Simple shapes drawn by code", now: "Shaded objects and creatures, still drawn by code", v: "0.6.0" },
  { part: "The checks", then: "In the first chat, a few tests that were run by hand", now: "Tests in three browser engines on every change, and pictures compared with approved ones", v: "0.6.0" },
];

export const today = [
  "Version 0.11.0 is the one on the website. Towns, regions and worlds are prototypes on [Labs](../labs/), and no release includes them. Accounts and a desktop app are plans that nobody has approved.",
  "Most tests are run by scripts, not by people. The two ways to print from 0.6.0 were released as betas, before anyone had tried them on real paper.",
];
