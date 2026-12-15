/* ======================================================================
   SECTION: IO
   Save and load as JSON files. State lives in memory; localStorage is an
   optional autosave only, always inside try/catch.
   Saving picks the first route that works where the page is running:
     1. hosted viewer with a downloads capability (window.claude)
     2. a normal browser download (page opened as a local file or on a site)
     3. a dialog with the JSON to copy
   ====================================================================== */
const IO = (() => {
  const AUTOSAVE_KEY = "gridwalk.autosave.v1";
  let dirty = false, timer = null, hostDownloads = null, hosted = false, hostPromise = null;

  /** Hosted viewer: resolve its download route once, ahead of the first Save click when possible. */
  function probeHost() {
    if (!hostPromise && window.claude && typeof window.claude.use === "function") {
      hosted = true;
      hostPromise = Promise.resolve(window.claude.use("downloads")).then((ns) => { hostDownloads = ns || null; return hostDownloads; }).catch(() => null);
    }
    return hostPromise;
  }

  const toJSON = (map) => JSON.stringify(serialize(map));
  const fileName = (map) => ((map.name || "map").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "map") + ".battlemap.json";

  function markClean(label) { dirty = false; UI.setSaveStatus(label || "Saved"); }
  /** Save a blob through whichever route this page has. Resolves true when the file went out. */
  async function saveBlob(blob, name) {
    probeHost();
    if (hosted) {
      if (!hostDownloads) await Promise.race([hostPromise, new Promise((r) => setTimeout(r, 1500))]);
      if (!hostDownloads) return false;
      try { await hostDownloads.save({ filename: name, data: blob }); return true; } catch (err) { return err && err.code === "declined" ? null : false; }
    }
    try {
      const url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      return true;
    } catch (e) { return false; }
  }
  /** PNG of the current level at a chosen number of pixels per cell. With o.player the image is a player copy:
      playerView drops secret doors, hidden traps, DM markers, labels, notes and creatures before anything is drawn. With o.creatures the creatures stay, numbered (a creature's automatic label stays whole, so its label box shows too). */
  function exportPng(o) {
    const st = Editor.state, L = Editor.level(), player = !!o.player, creatures = player && !!o.creatures;
    let cv;
    try { cv = Render2D.renderToCanvas(st.map, player ? playerView(L, { creatures }) : L, o.pxPerCell, { styleId: o.styleId, showGrid: o.showGrid, showLight: st.showLight, labels: player ? creatures : o.labels, dpr: Math.max(1, o.pxPerCell / 40) }); } catch (e) { UI.toast("Could not render the image: " + e.message, "error"); return; }
    // A Player copy goes to the players, so its file name carries neither the map name nor the level name (either can give the plot away).
    const lvIdx = Math.max(0, st.map.levels.indexOf(L)), name = player ? "handout-level-" + (lvIdx + 1) + "-player-" + o.pxPerCell + "px.png" : fileName(st.map).replace(".battlemap.json", "") + "-" + (L.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "level") + "-" + o.pxPerCell + "px.png";
    cv.toBlob(async (blob) => {
      if (!blob) { UI.toast("This browser could not encode an image that large. Try a smaller scale.", "error"); return; }
      const ok = await saveBlob(blob, name);
      if (ok) UI.toast("Exported " + name + " (" + cv.width + " x " + cv.height + " px).");
      else if (ok === null) UI.toast("Export cancelled.");
      else UI.openImage("Save your map image", "Downloads are not available in this view. Right-click or long-press the image to save it as " + name + ".", cv.toDataURL("image/png"));
    }, "image/png");
  }
  /** Write any edit still waiting on the autosave timer now, so the next map to arrive cannot take its place. Writes nothing when there are no unsaved edits, unless force is true: a clean map (just created, loaded or opened) was never written, so a caller about to replace it forces the write to keep it. */
  function flushAutosave(force) { clearTimeout(timer); timer = null; if (dirty || force) autosave(); }
  function markDirty() {
    dirty = true; UI.setSaveStatus("Unsaved changes", true);
    clearTimeout(timer); timer = setTimeout(autosave, 900);
  }
  function autosave() {
    try { localStorage.setItem(AUTOSAVE_KEY, toJSON(Editor.state.map)); } catch (e) { /* storage is optional */ }
  }
  function peekAutosave() {
    try {
      const raw = localStorage.getItem(AUTOSAVE_KEY);
      if (!raw) return null;
      const m = JSON.parse(raw);
      return m && Array.isArray(m.levels) ? { name: String(m.name || "Untitled map"), raw } : null;
    } catch (e) { return null; }
  }
  function restoreAutosave() {
    const a = peekAutosave();
    if (a) loadText(a.raw, "autosave");
  }

  async function save() {
    const map = Editor.state.map, json = toJSON(map), name = fileName(map);
    let verified = false;
    try { verified = JSON.stringify(serialize(migrate(JSON.parse(json)))) === json; } catch (e) { verified = false; }
    const done = () => { markClean(verified ? "Saved, round trip verified" : "Saved"); UI.toast("Saved " + name + (verified ? ". Round-trip check passed." : ".")); autosave(); };
    const dump = (why) => UI.openTextDump("Copy your map", why + " Copy the JSON below and keep it in a file named " + name + ". To bring it back, use File, then Open with that file, or copy the JSON and press Ctrl+V on the map.", json);
    if (!verified) UI.toast("Round-trip check failed. The file is still written; please report this.", "error");
    probeHost();
    if (hosted) {
      if (!hostDownloads) await Promise.race([hostPromise, new Promise((r) => setTimeout(r, 1500))]);
      if (!hostDownloads) { dump("File downloads are not available in this view."); return; }
      try { await hostDownloads.save({ filename: name, data: json }); done(); } catch (err) {
        if (err && err.code === "declined") UI.toast("Save cancelled.");
        else dump("The download did not go through.");
      }
      return;
    }
    try {
      const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      done();
    } catch (e) { dump("This browser blocked the download."); }
  }

  function loadText(text, source) {
    let map; const warnings = [];
    try { map = migrate(JSON.parse(text), warnings); } catch (e) {
      UI.toast("Could not load " + (source || "the file") + ". " + (e instanceof SyntaxError ? "It is not valid JSON." : e.message), "error");
      return false;
    }
    Editor.setMap(map);
    markClean(source === "autosave" ? "Restored autosave" : "Loaded");
    UI.toast("Loaded “" + map.name + "”: " + map.levels.length + " level" + (map.levels.length === 1 ? "" : "s") + ".");
    [...new Set(warnings)].slice(0, 3).forEach((w) => UI.toast(w));
    return true;
  }
  function loadFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => loadText(String(reader.result), file.name);
    reader.onerror = () => UI.toast("Could not read " + file.name + ".", "error");
    reader.readAsText(file);
  }
  function pickFile() { const input = document.getElementById("fileInput"); input.value = ""; input.click(); }

  /** Acceptance checks that can run in the page: shown under "?" and callable from the console. */
  function selfCheck() {
    const out = [], map = Editor.state.map;
    const check = (name, fn) => { try { const r = fn(); out.push({ name, ok: r === true, detail: r === true ? "" : String(r) }); } catch (e) { out.push({ name, ok: false, detail: e.message }); } };
    check("Save then reload gives an identical map", () => roundTripOk(map) || "serialized output changed after reload");
    check("Sample maps round trip, link both ways, and the first three use every connector type", () => {
      for (const sm of Generators.SAMPLES) {
        const m = Generators.sample(sm.id), linked = new Set();
        if (!roundTripOk(m)) return sm.id + " changed after reload";
        for (const L of m.levels) for (const o of L.objects) if (o.props.linkedObjectId) { const p = locateObject(m, o.props.linkedObjectId); if (!p || p.object.props.linkedObjectId !== o.id) return sm.id + ": one-way link on " + o.typeId; linked.add(o.typeId); }
        for (const L of m.levels) for (const o of L.objects) if (COUNTERPART[o.typeId] && !o.props.linkedObjectId) return sm.id + ": unlinked " + o.typeId;
        if (sm.opts.allConnectors) { if (m.levels.length !== 3) return sm.id + " has " + m.levels.length + " levels"; for (const t of Object.keys(COUNTERPART)) if (!linked.has(t)) return sm.id + " has no linked " + t; }
      }
      return true;
    });
    check("Same seed and setting give the same map, for all " + SETTINGS.length + " settings", () => {
      for (const s of SETTINGS) {
        const a = JSON.stringify(Generators.run(s.settingId, "check-42", { levels: 1 })), b = JSON.stringify(Generators.run(s.settingId, "check-42", { levels: 1 })), c = JSON.stringify(Generators.run(s.settingId, "check-43", { levels: 1 }));
        if (a !== b) return s.settingId + " differs between two runs";
        if (a === c) return s.settingId + " ignores the seed";
        if (!JSON.parse(a).levels.some((L) => L.objects.some((o) => o.typeId === "player_start"))) return s.settingId + " has no player start";
      }
      return true;
    });
    check("Schema v1 save migrates to v" + SCHEMA_VERSION, () => {
      const v1 = JSON.parse(JSON.stringify(serialize(map))); v1.schemaVersion = 1; delete v1.seed;
      const m = migrate(v1);
      return (m.schemaVersion === SCHEMA_VERSION && m.seed === null && m.levels.length === map.levels.length) || "unexpected result";
    });
    check("Every catalog type has a 2D icon and a first-person form", () => {
      const missing = CATALOG.filter((e) => e.placement !== "edge" && !Render2D.ICONS[e.icon2d]).map((e) => e.typeId);
      for (const e of CATALOG) if (e.placement !== "edge" && !(e.sprite3d.kind === "floor" || e.sprite3d.kind === "none" || (e.sprite3d.kind === "billboard" && Raycaster.hasSprite(e.typeId)))) missing.push(e.typeId + " (no first-person form)");
      return missing.length ? "missing: " + missing.join(", ") : true;
    });
    check("Every creature names a real shape and feature, and draws", () => {
      // A bad row must fail here, not draw as a blank token: figure is the unguarded drawing, and the guard's own count is read too.
      const K = Render2D.kit, bad = [], before = K.figFails();
      for (const e of CATALOG) {
        if (!e.creature) continue;
        const { shape, feat } = e.creature, n = e.footprint[0];
        if (!K.FIGS[shape]) { bad.push(e.typeId + ": no shape " + shape); continue; }
        if (feat && !(K.FEATS[shape] && K.FEATS[shape][feat])) { bad.push(e.typeId + ": no feature " + feat + " on " + shape); continue; }
        try {
          const cv = document.createElement("canvas"); cv.width = cv.height = 96; const c = cv.getContext("2d"); c.scale(96 / n, 96 / n);
          K.figure(c, e.creature, n, n); Render2D.ICONS[e.icon2d](c, n, n);
          Raycaster.spriteCanvas(e.typeId, 64); Raycaster.spriteCanvas(e.typeId, 128);
        } catch (x) { bad.push(e.typeId + ": " + x.message); }
      }
      if (K.figFails() > before) bad.push((K.figFails() - before) + " figure(s) threw inside the map's guard");
      return bad.length ? bad.slice(0, 4).join("; ") : true;
    });
    check("A player copy hides creatures unless asked, and keeps an automatic label whole", () => {
      const L = makeLevel({ width: 6, height: 4 }); for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) L.cells[y][x] = makeCell("stone");
      const a = makeObject("goblin", 1, 1), b = makeObject("goblin", 2, 1); a.props.label = "Goblin 3"; b.props.label = "Grik the chief 7"; L.objects.push(a, b, makeObject("chest", 3, 1));
      const off = playerView(L).objects.map((o) => o.typeId).join(","), on = playerView(L, { creatures: true }).objects.map((o) => o.props.label + "/" + o.typeId).join(",");
      return (off === "chest" && on === "Goblin 3/goblin,7/goblin,/chest") || "got " + off + " and " + on;
    });
    check("All " + Library.PREFABS.length + " prebuilts build cleanly", () => { const bad = Library.validate(); return bad.length ? bad.slice(0, 4).join("; ") : true; });
    check("Every setting names known terrain and objects", () => {
      const bad = [];
      for (const s of SETTINGS) {
        for (const t of [s.defaultTerrain, ...s.floorPalette]) if (!TERRAIN_BY_ID[t]) bad.push(s.settingId + ":" + t);
        for (const o of s.objectPalette) if (!CATALOG_BY_ID[o]) bad.push(s.settingId + ":" + o);
      }
      return bad.length ? bad.join(", ") : true;
    });
    check("Unversioned (v0) save migrates to v" + SCHEMA_VERSION, () => {
      const old = { name: "Old", settingId: "dungeon", level: { name: "L", width: 3, height: 2, cells: [[{ terrainId: "stone" }, null, null], [null, null, null]], edges: [{ x: 0, y: 0, side: "n", type: "door", open: true }], objects: [] } };
      const m = migrate(old);
      return (m.schemaVersion === SCHEMA_VERSION && m.levels.length === 1 && m.levels[0].edges[0].state === "open" && m.levels[0].cells[0][0].passable === true) || "unexpected migration result";
    });
    check("A player copy hides every secret door, hazard, marker and note", () => {
      const L = makeLevel({ width: 6, height: 4 });
      for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) L.cells[y][x] = makeCell("stone", x === 0 && y === 0 ? "DM note" : "");
      setEdge(L, 2, 0, "n", { type: "secret" });
      const lbl = makeObject("chest", 1, 1); lbl.props.label = "Hoard";
      L.objects.push(lbl, makeObject("pit", 2, 1), makeObject("monster_spawn", 3, 1), makeObject("note_pin", 4, 1), makeObject("lava", 5, 1), makeObject("boss", 4, 2));
      const before = JSON.stringify(L), P = playerView(L), types = P.objects.map((o) => o.typeId).sort().join(",");
      if (JSON.stringify(L) !== before) return "playerView changed the level it was given";
      if (P.edges.some((e) => e.type === "secret") || !getEdge(P, 2, 0, "n") || getEdge(P, 2, 0, "n").type !== "wall") return "the secret door was not turned into a wall";
      if (types !== "chest,lava") return "expected chest and lava to remain, got " + types;
      if (P.objects.some((o) => o.props.label)) return "a label survived";
      if (P.cells.some((row) => row.some((c) => c && c.note))) return "a cell note survived";
        return true;
      });
    check("A share link reproduces its map", () => {
      for (const [id, o] of [["dungeon", { levels: 1, width: 30, height: 30, density: "normal", hazards: "normal" }], ["ship", { levels: 3, width: 30, height: 15, density: "normal", hazards: "normal" }], ["tower", { levels: 3, width: 24, height: 24, density: "busy", hazards: "none" }], ["village", { levels: 2, width: 40, height: 28, density: "sparse", hazards: "many" }]]) {
        const p = Object.assign({ settingId: id, seed: "check link" }, o), text = Generators.encodeLink(p), dec = text && Generators.decodeLink("#" + text);
        if (!dec || !dec.ok || !dec.versionMatches) return id + ": the link did not decode";
        const again = Generators.mapFromLink(dec.params), direct = Generators.newMap(id, "check link", o);
        if (JSON.stringify(serialize(again)) !== JSON.stringify(serialize(direct))) return id + ": the link opened a different map";
        const found = Generators.recoverLink(direct);
        if (!found || !Generators.linkReproduces(found, direct)) return id + ": no link could be recovered from the map";
      }
      return true;
    });
    check("Undo then redo restores the same map", () => {
      const scratch = migrate(serialize(map)), L = scratch.levels[0], before = JSON.stringify(serialize(scratch)), H = createHistory(); // private history, the real one is untouched
      const ops = [
        { t: "cell", L: L.id, x: 0, y: 0, a: L.cells[0][0] ? Object.assign({}, L.cells[0][0]) : null, b: makeCell("water") },
        { t: "edge", L: L.id, x: 0, y: 0, side: "n", a: getEdge(L, 0, 0, "n") ? Object.assign({}, getEdge(L, 0, 0, "n")) : null, b: makeEdge(0, 0, "n", "door", "locked", "iron") },
        { t: "obj", L: L.id, id: "obj_selfcheck", idx: L.objects.length, a: null, b: Object.assign(makeObject("barrel", 1, 1, 90), { id: "obj_selfcheck" }) },
        { t: "prop", L: null, key: "name", a: scratch.name, b: "Renamed" },
      ];
      H.begin("check"); ops.forEach((op) => H.exec(scratch, op)); H.commit();
      const mid = JSON.stringify(serialize(scratch));
      H.undo(scratch); const undone = JSON.stringify(serialize(scratch));
      H.redo(scratch); const redone = JSON.stringify(serialize(scratch));
      return (undone === before && redone === mid && mid !== before) || "state differs after undo/redo";
    });
    return out;
  }

  function init() {
    const input = document.getElementById("fileInput");
    input.addEventListener("change", () => loadFile(input.files && input.files[0]));
    const stage = document.getElementById("stage");
    let depth = 0;
    stage.addEventListener("dragenter", (ev) => { ev.preventDefault(); depth++; stage.classList.add("dropping"); });
    stage.addEventListener("dragover", (ev) => ev.preventDefault());
    stage.addEventListener("dragleave", () => { depth = Math.max(0, depth - 1); if (!depth) stage.classList.remove("dropping"); });
    stage.addEventListener("drop", (ev) => {
      ev.preventDefault(); depth = 0; stage.classList.remove("dropping");
      loadFile(ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0]);
    });
    Bus.on("change", markDirty);
    probeHost();
  }

  /* ---- Printing (#37): a print helper any page of true-size paper can go through, and the creature standee sheet built on it. ----
     Pages are canvases drawn at 300 dots per inch. printPages puts them in #printRoot as images sized in CSS inches, and the @media print rules in head.html show only that. */
  const PRINT_DPI = 300, PAPERS = { letter: { w: 2550, h: 3300 }, a4: { w: 2480, h: 3508 } };
  /** Record the sheet's physical resolution immediately after the PNG header. */
  async function pngAtDpi(blob, dpi) {
    const chunk = new Uint8Array(21), fields = new DataView(chunk.buffer);
    const ppm = Math.round(dpi / 0.0254);
    fields.setUint32(0, 9); // data length
    chunk.set([0x70, 0x48, 0x59, 0x73], 4); // pHYs
    fields.setUint32(8, ppm); fields.setUint32(12, ppm); chunk[16] = 1; // both axes, metres
    let crc = ~0;
    for (const byte of chunk.subarray(4, 17)) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    fields.setUint32(17, ~crc);
    const headerEnd = 33; // signature and IHDR
    const parts = [blob.slice(0, headerEnd), chunk];
    const src = new DataView(await blob.arrayBuffer());
    let rest = headerEnd;
    for (let pos = headerEnd; pos < src.byteLength; pos += 12 + src.getUint32(pos)) {
      const type = src.getUint32(pos + 4);
      if (type === 0x49444154) break; // IDAT: all resolution metadata precedes the pixels
      if (type === fields.getUint32(4)) { // some canvas encoders supply their own pHYs
        parts.push(blob.slice(rest, pos));
        rest = pos + 12 + src.getUint32(pos);
      }
    }
    return new Blob([...parts, blob.slice(rest)], { type: "image/png" });
  }
  const SIDE_COLORS = { foe: "#c8372d", ally: "#2f7fd0", neutral: "#d9a521" }; // as the map token's ring (04-render2d.js SIDES)
  const SB_MARGIN = 0.4, SB_GUTTER = 0.12, SB_TAB = 0.5; // inches: the page margin, the gap between standees, and the depth of a base tab
  function clearPrintPages() {
    window.removeEventListener("afterprint", clearPrintPages);
    document.body.classList.remove("printing-sheets");
    const root = document.getElementById("printRoot");
    for (const img of root.children) URL.revokeObjectURL(img.src);
    root.replaceChildren();
    document.getElementById("printPage")?.remove();
  }
  /** Show canvases as full-sheet images in #printRoot and open the browser's print dialog. paper is "letter" or "a4". Resolves once the dialog has been asked for. */
  async function printPages(pages, paper) {
    const root = document.getElementById("printRoot");
    const imgs = [];
    for (const cv of pages) {
      const blob = await new Promise((res) => cv.toBlob(res, "image/png"));
      if (!blob) {
        for (const img of imgs) URL.revokeObjectURL(img.src);
        throw new Error("This browser could not encode a page.");
      }
      const img = new Image(); img.src = URL.createObjectURL(blob);
      img.style.width = cv.width / PRINT_DPI + "in"; img.style.height = cv.height / PRINT_DPI + "in"; img.alt = "";
      await img.decode().catch(() => {}); imgs.push(img);
    }
    clearPrintPages();
    const st = document.createElement("style"); st.id = "printPage";
    st.textContent = "@page { size: " + (paper === "a4" ? "A4" : "letter") + "; margin: 0; }";
    document.head.append(st);
    root.replaceChildren(...imgs);
    document.body.classList.add("printing-sheets");
    window.addEventListener("afterprint", clearPrintPages, { once: true });
    try { window.print(); } catch (err) { clearPrintPages(); throw err; }
  }
  /** Save canvases as PNG files through the same route as the map image: name-1.png, name-2.png. Resolves true, false (no download route) or null (declined). */
  async function savePages(pages, base) {
    for (let i = 0; i < pages.length; i++) {
      const blob = await new Promise((res) => pages[i].toBlob(res, "image/png"));
      if (!blob) return false;
      const ok = await saveBlob(await pngAtDpi(blob, PRINT_DPI), base + "-" + (i + 1) + ".png");
      if (!ok) return ok;
    }
    return true;
  }
  /** What one standee prints, from the catalog: a base as wide as the creature's footprint (one inch a square) and two panels as big as its first-person billboard (sprite3d.w by height * 1.5 inches). */
  function standeeSize(typeId) {
    const e = CATALOG_BY_ID[typeId], n = e.footprint[0], pw = e.sprite3d.w, ph = e.sprite3d.height * 1.5;
    return { n, pw, ph, w: Math.max(n, pw), h: 2 * SB_TAB + 2 * ph };
  }
  /** The standees to print for a level. counts maps a creature type to how many; each takes the next creature of that type in level order, with its side and its closing number. Any beyond the creatures there carry the next free numbers, as foes. */
  function standeeItems(level, counts) {
    const items = [];
    for (const typeId of Object.keys(counts)) {
      const objs = level.objects.filter((o) => o.typeId === typeId), nums = objs.map((o) => { const m = /(\d+)\s*$/.exec((o.props && o.props.label) || ""); return m ? +m[1] : 0; });
      let top = Math.max(0, ...nums);
      for (let i = 0; i < Math.max(0, Math.floor(counts[typeId])); i++) {
        const o = objs[i], s = o && o.props && o.props.side;
        items.push({ typeId, side: s === "ally" || s === "neutral" ? s : "foe", number: o && nums[i] ? nums[i] : ++top });
      }
    }
    return items;
  }
  /** Where each standee goes: pages of rows, tallest first, as { item, x, y, w, h } in inches from the sheet's top left. */
  function standeeLayout(items, paper) {
    const sheet = PAPERS[paper] || PAPERS.letter, PW = sheet.w / PRINT_DPI, PH = sheet.h / PRINT_DPI;
    const list = items.map((item) => Object.assign({ item }, standeeSize(item.typeId))).sort((a, b) => b.h - a.h);
    const pages = [[]]; let x = SB_MARGIN, y = SB_MARGIN, rowH = 0;
    for (const s of list) {
      if (x > SB_MARGIN && x + s.w > PW - SB_MARGIN) { x = SB_MARGIN; y += rowH + SB_GUTTER; rowH = 0; }
      if (y > SB_MARGIN && y + s.h > PH - SB_MARGIN - 0.2) { pages.push([]); x = SB_MARGIN; y = SB_MARGIN; rowH = 0; }
      pages[pages.length - 1].push(Object.assign({}, s, { x, y })); x += s.w + SB_GUTTER; rowH = Math.max(rowH, s.h);
    }
    return pages[0].length ? pages : [];
  }
  /** Draw the pages. Each standee is a strip: base tab, a panel with the creature upside down, a dashed fold at the head, the same panel upright, base tab. Folded at the head the two panels stand in a tent, both upright, and the tabs fold under to make the base. Solid lines are cuts, dashed lines are folds. The pictures come from Raycaster.drawSprite, so they are the first-person drawing and nothing is added to the sprite cache. */
  function standeePages(items, paper) {
    const sheet = PAPERS[paper] || PAPERS.letter, D = PRINT_DPI, layout = standeeLayout(items, paper);
    return layout.map((placed, pi) => {
      const cv = document.createElement("canvas"); cv.width = sheet.w; cv.height = sheet.h;
      const c = cv.getContext("2d"); c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height);
      for (const s of placed) {
        const { item, x, y, n, pw, ph, w } = s, cx = (x + w / 2) * D, tw = n * D, pwp = pw * D, php = ph * D, tab = SB_TAB * D;
        const rows = [[0, tab, tw], [tab, tab + php, pwp], [tab + php, tab + 2 * php, pwp], [tab + 2 * php, 2 * tab + 2 * php, tw]], top = y * D;
        c.save(); c.translate(0, top);
        // the two panels: the upper one upside down (its feet are at the upper tab), the lower one upright
        c.save(); c.translate(cx, rows[1][0] + php / 2); c.rotate(Math.PI); c.translate(-pwp / 2, -php / 2); Raycaster.drawSprite(c, item.typeId, pwp, php); c.restore();
        c.save(); c.translate(cx - pwp / 2, rows[2][0]); Raycaster.drawSprite(c, item.typeId, pwp, php); c.restore();
        // the base tabs: the side colour as a band along the outer edge, then the creature's number. The upper tab is turned so it reads upright once folded.
        const band = tab * 0.34, col = SIDE_COLORS[item.side];
        for (const [i, flip] of [[0, true], [3, false]]) {
          c.save(); c.translate(cx, rows[i][0] + tab / 2); if (flip) c.rotate(Math.PI);
          c.fillStyle = col; c.fillRect(-tw / 2, tab / 2 - band, tw, band);
          if (item.side !== "foe") { c.strokeStyle = "#fff"; c.lineWidth = band * 0.14; c.setLineDash(item.side === "neutral" ? [band * 0.5, band * 0.35] : []); c.beginPath(); c.moveTo(-tw / 2, tab / 2 - band / 2); c.lineTo(tw / 2, tab / 2 - band / 2); c.stroke(); c.setLineDash([]); }
          c.fillStyle = "#111"; c.font = "700 " + Math.round(tab * 0.5) + "px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
          c.fillText(String(item.number), 0, -band / 2, tw * 0.9); c.restore();
        }
        // cut line around the whole strip, then the three folds
        c.strokeStyle = "#000"; c.lineWidth = 3; c.lineJoin = "miter"; c.beginPath();
        rows.forEach(([y0, y1, rw], i) => { if (i === 0) c.moveTo(cx - rw / 2, y0); c.lineTo(cx + rw / 2, y0); c.lineTo(cx + rw / 2, y1); });
        [...rows].reverse().forEach(([y0, y1, rw]) => { c.lineTo(cx - rw / 2, y1); c.lineTo(cx - rw / 2, y0); });
        c.closePath(); c.stroke();
        c.strokeStyle = "#333"; c.lineWidth = 3; c.setLineDash([16, 11]);
        for (let i = 1; i < 4; i++) { const half = Math.min(rows[i - 1][2], rows[i][2]) / 2, fy = rows[i][0]; c.beginPath(); c.moveTo(cx - half, fy); c.lineTo(cx + half, fy); c.stroke(); }
        c.setLineDash([]); c.restore();
      }
      c.fillStyle = "#777"; c.font = "30px sans-serif"; c.textAlign = "left"; c.textBaseline = "alphabetic";
      c.fillText("Five Foot Step creature standees. Page " + (pi + 1) + " of " + layout.length + ". Print at 100% (actual size).", SB_MARGIN * D, sheet.h - 0.18 * D);
      return cv;
    });
  }

  return { init, save, exportPng, noteChange: () => markDirty(), pickFile, loadText, loadFile, markClean, flushAutosave, peekAutosave, restoreAutosave, selfCheck, toJSON, fileName, isDirty: () => dirty,
    clearPrintPages, printPages, savePages, standeeItems, standeeLayout, standeePages, standeeSize };
})();

/* ======================================================================
   BOOT
   ====================================================================== */
/** Take the hash off the address bar so a reload does not regenerate the shared map over later edits. replaceState does not fire hashchange. */
function clearLinkHash() {
  try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { try { if (location.hash) location.hash = ""; } catch (e2) { /* a locked-down host: leave it */ } }
}
/** Open the map a decoded share link stands for. The link text came from a stranger, so nothing from it is ever read as HTML: names and seeds only reach textContent. */
function openSharedLink(res, keepOpenMap) {
  IO.flushAutosave(keepOpenMap); // flush first, so hadAutosave is true when this very call just wrote one
  const hadAutosave = !!IO.peekAutosave();
  Editor.setMap(Generators.mapFromLink(res.params));
  UI.rememberGen(res.params);
  IO.markClean("Opened from a shared link");
  UI.toast("Opened the shared map “" + Editor.state.map.name + "”. Press Tab on the map to walk it." + (hadAutosave ? " Your previous map is still available: choose File, then New map, then Continue." : ""));
  if (!res.versionMatches) UI.toast("This link was made with an older version of the generator, so the map may differ from what the sender saw.", "warn");
}
/** A link pasted into a tab that is already open arrives as a hash change, not a page load. */
function onLinkHashChange() {
  const raw = location.hash;
  if (!raw || raw === "#") return;
  const res = Generators.decodeLink(raw);
  clearLinkHash();
  if (!res.ok) { UI.toast("Could not open that link: " + res.reason + ".", "error"); return; }
  // A map that was just created, loaded or restored is clean, so it was never autosaved. Write it now (the untouched start-up map is the one exception: it is blank, and writing it would replace a real earlier autosave).
  UI.confirmBox("Open the shared map?", "It replaces the map you have open. Your current map stays in the autosave until you edit the new one.", "Open it", () => openSharedLink(res, !(Editor.state.map === startupMap && !IO.isDirty())));
}
let startupMap = null; // the blank map start() makes when nothing else was opened or restored
function start(saved) {
  UI.init();
  Editor.init(document.getElementById("cv"));
  IO.init();
  let opened = false, badLink = null;
  if (location.hash && location.hash !== "#") {
    const res = Generators.decodeLink(location.hash);
    clearLinkHash();
    if (res.ok) { openSharedLink(res); opened = true; } else badLink = res.reason;
  }
  let restored = false;
  if (!opened && saved && saved.map) { // a republish while the page was open: carry the working map across
    try { Editor.setMap(migrate(saved.map)); IO.markClean("Restored"); restored = true; } catch (e) { restored = false; }
  }
  if (!opened && !restored) {
    Editor.setMap(makeMap({ settingId: "dungeon" }));
    startupMap = Editor.state.map;
    IO.markClean("New map");
    UI.openNewMap(true);
  }
  if (badLink) UI.toast("Could not open that link: " + badLink + ". Starting a new map instead.", "error");
  UI.focusMap(); // does nothing while the new-map dialog is open; closing it hands the keyboard to the map
  window.addEventListener("hashchange", onLinkHashChange);
  const hot = window.claude && window.claude.hot;
  if (hot && typeof hot.snapshot === "function") { try { hot.snapshot(() => ({ map: serialize(Editor.state.map) })); } catch (e) { /* optional */ } }
}
window.Gridwalk = { Model, History, Editor, Render2D, Raycaster, Generators, UI, IO, Library };
{
  const hot = window.claude && window.claude.hot;
  if (hot && typeof hot.ready === "function") hot.ready(start); else start((hot && hot.data) || {});
}
})();
</script>
</body>
</html>
