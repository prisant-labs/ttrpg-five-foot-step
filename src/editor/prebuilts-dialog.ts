import { Library } from "../core/library";
import { addPersonal, joinLibraries, listPersonal, makePersonal, PERSONAL_GROUP, readLibraryFile, removePersonal, removeUnread, renamePersonal, writeLibrary, type Joined, type PersonalPrebuilt } from "../core/personal";
import { platform } from "../platform/index";
import { nameList, squares } from "./area-tool";
import { MyPrebuilts, type Kept } from "./my-prebuilts";
import type { AnyPrebuilt, AreaTool } from "./types";

/* ======================================================================
   SECTION: MY PREBUILTS (the dialogs and the list)
   Save as prebuilt, Rename, Remove, the first row of the Prebuilts list,
   and prebuilts to and from a file. Each one says what went wrong in place, and leaves the map and the
   library as they were when it does.
   ====================================================================== */

/** What these windows borrow from UI, which owns dialogs and notices. */
interface PrebuiltsKit {
  h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Record<string, unknown> | null, ...kids: unknown[]): HTMLElementTagNameMap[K];
  openModal(content: unknown[], onClose?: (() => void) | null, extraClass?: string): void;
  closeModal(): boolean;
  confirmBox(title: string, message: string, yes: string, onYes: () => void, loses?: boolean, onNo?: () => void): void;
  toast(message: string, kind?: "error" | "warn"): void;
  /** The library changed: draw what shows it again. */
  changed(): void;
  /** Open the My prebuilts row, for when the list is drawn again. */
  showMine(): void;
  /** Why no file could be saved, and a window with the text to copy instead: what a map falls back to. */
  whyNoFile(reason: "no-route" | "host-failed" | "blocked"): string;
  openTextDump(title: string, message: string, text: string): void;
  /** A picture that fits in w by h pixels. */
  picture(pf: AnyPrebuilt, w: number, h: number): HTMLCanvasElement;
}
type Change = Parameters<typeof MyPrebuilts.change>[0];
const count = (n: number, one: string) => n + " " + one + (n === 1 ? "" : "s");

/** Do a change, and ask first when the write would lose a damaged prebuilt. back: the question took the place of a window, which comes back after a no, and after a yes that the browser then refuses, with why. */
function apply(kit: PrebuiltsKit, fn: Change, done: () => void, failed: (reason: string) => void, back?: (reason?: string) => void) {
  const end = (r: Kept) => { if (r.ok) { done(); kit.changed(); } else failed(r.reason); };
  const r = MyPrebuilts.change(fn);
  const anyway = () => { const second = MyPrebuilts.change(fn, true); if (!second.ok && back) back(second.reason); else end(second); };
  if (!r.ok && r.loses) kit.confirmBox("Go on and lose a damaged\u00a0prebuilt?", r.reason, "Go on", anyway, true, back); else end(r);
}

/** The window that asks for a name and a group. send gives back why it did not work, or closes the window itself. again() opens it once more with what was typed, and with why it did not work, after a question took its place. */
function openNaming(kit: PrebuiltsKit, o: { title: string; intro: unknown[]; name: string; group: string; yes: string; why?: string; send(name: string, group: string, failed: (reason: string) => void, again: (why?: string) => void): void }) {
  const { h } = kit, name = h("input", { id: "pb-name", type: "text", value: o.name, maxLength: 80, autocomplete: "off", placeholder: "Tavern", "data-autofocus": true, oninput: () => { why.textContent = ""; } });
  const group = h("select", { id: "pb-group" }, h("option", { value: PERSONAL_GROUP, text: "No group" }), Library.GROUPS.map((g) => h("option", { value: g, text: g })));
  group.value = o.group;
  const why = h("p", { class: "pb-why", id: "pb-why", role: "alert", text: o.why || "" });
  const send = () => {
    if (!name.value.trim()) { why.textContent = "Give it a name\u00a0first."; name.focus(); return; }
    o.send(name.value, group.value, (reason) => { if (why.isConnected) why.textContent = reason; else kit.toast(reason, "warn"); }, (reason) => openNaming(kit, Object.assign({}, o, { name: name.value, group: group.value, why: reason })));
  };
  kit.openModal([
    h("h1", { text: o.title }), ...o.intro,
    h("form", { class: "name-row", onsubmit: (ev: SubmitEvent) => { ev.preventDefault(); send(); } }, h("label", { class: "wide", for: "pb-name" }, "Name", name), h("label", { for: "pb-group" }, "Group", group), h("button", { type: "submit", hidden: true })), // the hidden button lets Enter send the form
    why,
    h("div", { class: "foot" }, h("button", { class: "btn", type: "button", text: "Cancel", onclick: () => kit.closeModal() }), h("button", { class: "btn primary", type: "button", id: "pb-ok", text: o.yes, onclick: send })),
  ], null, "naming");
  name.select();
}

/** Save as prebuilt, for a marked area (AreaTool.toSave). saved: after it is in the library. */
function openSavePrebuilt(kit: PrebuiltsKit, got: NonNullable<ReturnType<AreaTool["toSave"]>>, saved: () => void) {
  const { h } = kit, p = got.prebuilt;
  openNaming(kit, {
    title: "Save as prebuilt", name: "", group: PERSONAL_GROUP, yes: "Save", intro: [
      h("div", { class: "pb-pic" }, kit.picture(toShow(p), 640, 400)),
      h("p", { text: squares(p.w, p.h) + ", " + count(p.objects.length, "object") + ". This browser keeps it under My prebuilts, ready for any\u00a0map." }),
      got.leftOut.length ? h("p", { class: "pb-left", text: "Left out, because " + (got.leftOut.length === 1 ? "it leads" : "they lead") + " to another level: " + nameList(got.leftOut) + "." }) : null],
    send(name, group, failed, again) {
      const made = makePersonal(p, name, group);
      if (!made.ok) { failed(made.reason); return; }
      apply(kit, (lib) => addPersonal(lib, made.prebuilt), () => { kit.closeModal(); saved(); kit.toast("Saved " + made.prebuilt.name + " under My prebuilts."); }, (reason) => failed("It was not saved. " + reason), (reason) => again(reason && "It was not saved. " + reason));
    },
  });
}
/** A piece as the picture function takes a prebuilt. */
const toShow = (p: PersonalPrebuilt): AnyPrebuilt => ({ id: p.id, name: p.name, w: p.w, h: p.h, cells: [], edges: [], objects: [], piece: p });

function openRenamePrebuilt(kit: PrebuiltsKit, id: string) {
  const p = MyPrebuilts.shelf().library.prebuilts.find((q) => q.id === id);
  if (!p) return;
  openNaming(kit, {
    title: "Rename prebuilt", intro: [], name: p.name, group: Library.GROUPS.includes(p.group) ? p.group : PERSONAL_GROUP, yes: "Rename",
    send: (name, group, failed, again) => apply(kit, (lib) => renamePersonal(lib, id, name, group), () => { kit.closeModal(); }, (reason) => failed("Nothing was changed. " + reason), (reason) => again(reason && "Nothing was changed. " + reason)),
  });
}
function askRemovePrebuilt(kit: PrebuiltsKit, id: string) {
  const p = MyPrebuilts.shelf().library.prebuilts.find((q) => q.id === id);
  if (!p) return;
  kit.confirmBox("Remove " + p.name + "?", "It goes from My prebuilts for good, and Undo does not bring it back. Rooms you stamped with it stay on your\u00a0maps.", "Remove it",
    () => apply(kit, (lib) => ({ ok: true, library: removePersonal(lib, id) }), () => kit.toast("Removed " + p.name + "."), (reason) => kit.toast("Nothing was removed. " + reason, "warn")), true);
}

/** The DM's own prebuilts for the list, by group: those without one first. match: what the search box lets through. Empty when there is nothing to show. */
function myPrebuiltGroups(match: (name: string, group: string) => boolean): { group: string | null; prebuilts: PersonalPrebuilt[] }[] {
  const groups = listPersonal(MyPrebuilts.shelf().library).map(({ group, prebuilts }) => ({ group: group === PERSONAL_GROUP ? null : group, prebuilts: prebuilts.filter((p) => match(p.name, group)) }));
  return groups.filter((g) => g.prebuilts.length).sort((a, b) => Number(!!a.group) - Number(!!b.group));
}
/** What is wrong with the stored library, above the list. A prebuilt that this version cannot read stays stored until the DM removes it. */
function shelfTrouble(kit: PrebuiltsKit): HTMLElement[] {
  const { h } = kit, { refused, problems } = MyPrebuilts.shelf();
  if (refused) return [h("p", { class: "hint pb-trouble", text: "Your own prebuilts cannot be shown, and nothing was changed. " + refused })];
  let place = 0;
  return problems.map((p) => {
    const at = place, who = p.name || "One of your prebuilts";
    if (p.kept) place++;
    const remove = () => kit.confirmBox("Remove it for good?", who + " cannot be shown here. A newer version of the editor may still read\u00a0it.", "Remove it",
      () => apply(kit, (lib) => ({ ok: true, library: removeUnread(lib, at) }), () => kit.toast("Removed."), (reason) => kit.toast("Nothing was removed. " + reason, "warn")), true);
    return h("p", { class: "hint pb-trouble" }, who + " cannot be shown. " + p.reason + " ", p.kept ? h("button", { class: "btn small", type: "button", text: "Remove…", onclick: remove }) : null);
  });
}

/* ---- to and from a file ---- */
/** The last two words stay together, so that no message ends in a line of one word. */
const glue = (s: string) => s.replace(/ (?=\S+$)/, "\u00a0");
/** A name for the file, made as for a map. The ending keeps it apart from a map's. */
const nameOfFile = (name: string) => (name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "prebuilt") + ".prebuilts.json";
/** Save one of the DM's own prebuilts to a file, or all of them. Those that this version cannot read go along with all, so that a newer one can still read them. */
async function savePrebuiltsFile(kit: PrebuiltsKit, id?: string) {
  const { library } = MyPrebuilts.shelf(), some = id === undefined ? library.prebuilts : library.prebuilts.filter((p) => p.id === id);
  if (!some.length) return;
  const text = writeLibrary({ prebuilts: some, unread: id === undefined ? library.unread : [] }), name = nameOfFile(id === undefined ? "my-own" : some[0].name);
  const out = await platform.files.save({ suggestedName: name, mime: "application/json", data: text }); // no await before this call: see save() in io.ts
  if (out.status === "saved") kit.toast("Saved " + (id === undefined ? count(some.length, "prebuilt") : "“" + some[0].name + "”") + " to " + name + ".");
  else if (out.status === "cancelled") kit.toast("Save cancelled.");
  else kit.openTextDump("Copy your prebuilts", kit.whyNoFile(out.reason) + " Copy the text below and keep it in a file named " + name + ". To add the prebuilts again, here or in another browser, choose File, then Open, and pick that\u00a0file.", text);
}

/** What came with the last file, for as long as the library stays as it was then. */
let came: { version: number; ids: string[]; from: string } | null = null;
/** What an import did. more: it says more than how many came. */
function addedSay(j: Joined, unreadable: number): { text: string; more: boolean } {
  const { added, same, left, renamed } = j, say = [added === 1 ? "Added “" + j.library.prebuilts[j.library.prebuilts.length - 1].name + "” under My prebuilts." : "Added " + added.toLocaleString("en-US") + " prebuilts under My prebuilts."];
  if (renamed.length === 1) say.push("“" + renamed[0].from + "” came in as “" + renamed[0].to + "”, because that name was taken.");
  else if (renamed.length) say.push(renamed.length + " of them got a number behind the name, because the name was taken.");
  if (same) say.push(same === 1 ? "1 was skipped, because you already have it." : same + " were skipped, because you already have them.");
  if (left) say.push(left + " did not fit, because your library is full. Remove some prebuilts, then add the file again.");
  if (unreadable) say.push(unreadable + " could not be read and " + (unreadable === 1 ? "was" : "were") + " left out.");
  return { text: glue(say.join(" ")), more: say.length > 1 };
}
/** Add the prebuilts of a file to the DM's own. fileName: null for pasted text. Nothing is replaced, and there is one message. */
function addPrebuilts(kit: PrebuiltsKit, text: string, fileName: string | null) {
  const from = fileName === null ? "the pasted text" : "“" + fileName + "”";
  const nothing = (why: string, kind: "error" | "warn") => kit.toast(glue("Nothing was added from " + from + ". " + why), kind);
  const r = readLibraryFile(text);
  if (!r.ok) { nothing(r.reason, "error"); return; }
  let joined: Joined | null = null;
  apply(kit, (lib) => {
    const j = joinLibraries(lib, r.library);
    if (!j.ok) return j;
    if (!j.added) return { ok: false, reason: "You already have " + (j.same === 1 ? "the prebuilt in it." : "all " + j.same + " prebuilts in it.") };
    joined = j; return j;
  }, () => {
    const { library, added } = joined!, say = addedSay(joined!, r.problems.length);
    came = { version: MyPrebuilts.version(), ids: library.prebuilts.slice(-added).map((p) => p.id), from };
    kit.showMine(); kit.toast(say.text, say.more ? "warn" : undefined);
  }, (reason) => nothing(reason, "warn"));
}
/** The picker, for the button in the list. A map picked here is not opened: the DM asked for prebuilts, and a map would replace the open one. */
function pickPrebuiltsFile(kit: PrebuiltsKit) {
  platform.files.open().then((file) => { if (file) { if ("failed" in file) kit.toast("Could not read " + file.name + ".", "error"); else addPrebuilts(kit, file.text, file.name); } });
}
/** The buttons for files in the list, and what came with the last one, with a way back. The map's Undo does not reach the library. */
function prebuiltFiles(kit: PrebuiltsKit): HTMLElement[] {
  const { h } = kit, any = MyPrebuilts.shelf().library.prebuilts.length > 0, last = came && came.version === MyPrebuilts.version() ? came : null;
  const button = (text: string, title: string, onclick: () => void) => h("button", { class: "btn small", type: "button", text, title, onclick });
  const out: HTMLElement[] = [h("div", { class: "btn-row pb-files" },
    button(any ? "Add from a file…" : "Add prebuilts from a file…", "Add the prebuilts from a .prebuilts.json file to your own. Nothing you have is replaced.", () => pickPrebuiltsFile(kit)),
    any ? button("Save all to a file", "Save all your own prebuilts in one .prebuilts.json file, to keep or to share", () => { void savePrebuiltsFile(kit); }) : null)];
  if (last) {
    const takeOut = () => apply(kit, (lib) => ({ ok: true, library: last.ids.reduce(removePersonal, lib) }), () => kit.toast("Took " + (last.ids.length === 1 ? "it" : "them") + " out again."), (reason) => kit.toast(glue("Nothing was taken out. " + reason), "warn"));
    out.push(h("div", { class: "pb-came" }, h("p", { class: "hint", text: glue(count(last.ids.length, "prebuilt") + " came from " + last.from + ".") }), button("Take " + (last.ids.length === 1 ? "it" : "them") + " out again", "Remove what this file added. Rooms you stamped stay on your maps.", takeOut)));
  }
  return out;
}

export { addPrebuilts, askRemovePrebuilt, myPrebuiltGroups, openRenamePrebuilt, openSavePrebuilt, prebuiltFiles, savePrebuiltsFile, shelfTrouble };
export type { PrebuiltsKit };
