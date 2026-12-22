import { platform } from "../platform/index";
import { uid } from "../core/model";
import type { KeptMap, KeptMapInfo, KeptMaps, SyncSlot } from "../platform/types";

/* ======================================================================
   SECTION: EARLIER MAPS
   Keeps every map the DM has worked on, not only the last one. The autosave
   slot holds one map, so starting a second map used to wipe the first. Now
   each map also has its own record in platform.keptMaps, and the slot is
   given to another map only once the map in it is safely recorded.

   This file holds the rules and touches no page element. io.ts writes the
   slot and shows the notices, and earlier-dialog.ts draws the list.

   Words used here:
     track   one map as this tab knows it: its record, the text that is
             confirmed there, and the text still on its way.
     mark    a small note beside the slot that says which record the slot's
             text belongs to. It carries a checksum of that text, so a mark
             left over from another text (a failed write, an older version of
             the editor in another tab) counts for nothing.
   ====================================================================== */

/** How a map reached the screen. A starter, linked or pasted map exists nowhere else, so it is kept at once; the others are kept from their first edit. */
type Arrival = "starter" | "link" | "pasted" | "blank" | "sample" | "file" | "continued" | "restored";
/** Why the store refused: it is full, or it cannot be used at all. */
type Refusal = "full" | "blocked";
/** The open map's latest text: kept, on its way, taking too long, or refused. */
type Standing = "kept" | "pending" | "slow" | "refused";
interface MapText { doc: string; name: string; settingId: string }
/** A row of the list. unsaved: it is only in this tab's memory (and maybe the autosave slot), because the store has not taken it. */
interface EarlierMap extends KeptMapInfo { unsaved?: boolean }
interface Want extends MapText { changedAt: number; untouched: boolean; asked: number }
interface Track {
  id: string;
  /** The revision this tab last saw stored, or null before the first save. */
  rev: number | null;
  /** The text confirmed in the store. */
  kept: string | null;
  /** The same map as this version writes it: opening a kept map must not count as changing it. */
  alias: string | null;
  keptUntouched: boolean;
  /** The newest text the store has not confirmed. */
  want: Want | null;
  busy: boolean;
  refused: Refusal | null;
  worked: boolean;
  /** The DM agreed to go on without this map. */
  letGo: boolean;
  /** The DM removed it while a save was on its way. */
  dropped: boolean;
  /** It was on screen in this tab, and is not any more. */
  replaced: boolean;
}
interface Mark { id: string; rev: number | null; check: string; kept: boolean; untouched: boolean; at: number }
interface KeeperHost { store: KeptMaps; slot: SyncSlot; mark: SyncSlot; now(): number }

/** Untouched starter, linked and pasted maps kept at most. Maps the DM worked on have no limit. */
const UNTOUCHED_LIMIT = 10;
/** A save on its way for longer than this is not trusted: the editor stops waiting and says so. */
const PATIENCE_MS = 1500;

/** A checksum of a text (cyrb53) with its length. It tells texts apart; it is not a security hash. */
function checksum(text: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return text.length.toString(36) + "-" + (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
/** A slot's text as a map, or null when it is not one (then there is nothing in it to protect). */
function readMapText(doc: string): MapText | null {
  try {
    const m = JSON.parse(doc);
    return m && Array.isArray(m.levels) ? { doc, name: String(m.name || "Untitled map"), settingId: String(m.settingId || "") } : null;
  } catch (e) { return null; }
}

/** When a map was last changed, in plain words. */
function changedWords(at: number, now: number): string {
  const min = Math.floor((now - at) / 60000), day = (t: number) => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000; };
  if (min < 1) return "just now";
  if (min < 60) return min === 1 ? "a minute ago" : min + " minutes ago";
  const days = day(now) - day(at), hours = Math.floor(min / 60);
  if (days < 1 || hours < 6) return hours === 1 ? "an hour ago" : hours + " hours ago";
  if (days === 1) return "yesterday";
  if (days < 7) return days + " days ago";
  const d = new Date(at), months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return "on " + d.getDate() + " " + months[d.getMonth()] + (d.getFullYear() === new Date(now).getFullYear() ? "" : " " + d.getFullYear());
}

function createKeeper(host: KeeperHost) {
  const newTrack = (id: string): Track => ({ id, rev: null, kept: null, alias: null, keptUntouched: false, want: null, busy: false, refused: null, worked: false, letGo: false, dropped: false, replaced: false });
  /** The open map. recorded: it has a record, or is getting one. */
  let open: { track: Track; recorded: boolean } = { track: newTrack(uid("kept")), recorded: false };
  /** What the slot held when this tab last looked, and whose text that is (null: nothing to protect). */
  let slot: { text: string | null; track: Track | null } = { text: null, track: null };
  /** The slot text the DM agreed to lose. */
  let released: string | null = null;
  /** Every track with a text the store has not confirmed: the open map, the slot's, and maps already replaced on screen. */
  const loose = new Set<Track>();
  /** Set while the store refuses, cleared by the next save that works. */
  let failing: Refusal | null = null;
  let stored = 0;
  const listeners: (() => void)[] = [];
  const changed = () => { for (const fn of listeners) fn(); };

  const refusal = (e: unknown): Refusal => ((e as { name?: unknown } | null)?.name === "QuotaExceededError" ? "full" : "blocked");
  const holds = (t: Track, doc: string | null) => t.kept !== null && (doc === t.kept || doc === t.alias);
  /** The store has this map's newest text. */
  const safe = (t: Track) => t.kept !== null && !t.want && !t.busy;

  /* ---------------- the store ---------------- */
  function push(t: Track, m: MapText, untouched: boolean, changedAt = host.now()) {
    if (!t.want && holds(t, m.doc) && (untouched || !t.keptUntouched)) return; // nothing new
    if (!t.want || t.want.doc !== m.doc || t.want.untouched !== untouched) t.want = { doc: m.doc, name: m.name, settingId: m.settingId, untouched, changedAt, asked: t.want ? t.want.asked : host.now() };
    loose.add(t);
    void pump(t);
  }
  /** Save a track's newest text, one save at a time, until the store has it or refuses it. */
  async function pump(t: Track): Promise<void> {
    if (t.busy) return;
    t.busy = true;
    let arrived = false;
    while (t.want) {
      const w: Want = t.want;
      try {
        const r = await host.store.put({ id: t.id, name: w.name, settingId: w.settingId, doc: w.doc, changedAt: w.changedAt, untouched: w.untouched }, t.rev);
        t.id = r.id; t.rev = r.rev; t.kept = w.doc; t.alias = null; t.keptUntouched = w.untouched; t.refused = null;
        failing = null; stored = Math.max(1, stored); arrived = arrived || w.untouched;
        if (t.want === w) { t.want = null; loose.delete(t); } else if (t.want) t.want.asked = host.now();
        if (t.dropped) { t.want = null; loose.delete(t); await host.store.remove(t.id); }
        else markSlot(t);
      } catch (e) {
        if (!t.refused) failing = refusal(e); // a map refused again says nothing new about the others
        t.refused = refusal(e);
        break;
      }
    }
    t.busy = false;
    if (arrived) void prune();
    changed();
  }
  /** Of the maps nobody edited, keep the newest few. The revision guards a map another tab has just started to edit. */
  async function prune() {
    try {
      const extra = (await host.store.list()).filter((m) => m.untouched).slice(UNTOUCHED_LIMIT);
      for (const m of extra) await host.store.remove(m.id, m.rev);
    } catch (e) { /* tidying up can wait for the next map */ }
  }
  /** Try again to save what the store refused. */
  function retry() { for (const t of [...loose]) void pump(t); }
  /** Count what is stored, so the screen knows whether there is anything to list. */
  async function refresh() {
    try { stored = (await host.store.list()).length; } catch (e) { stored = 0; failing = failing || refusal(e); }
    changed();
  }

  /* ---------------- the slot ---------------- */
  const readSlot = () => { try { return host.slot.read(); } catch (e) { return null; } };
  function readMark(text: string): Mark | null {
    try {
      const m = JSON.parse(host.mark.read() || "null");
      return m && typeof m.id === "string" && m.check === checksum(text) ? m : null;
    } catch (e) { return null; }
  }
  function writeMark(m: Mark | null) { try { host.mark.write(m ? JSON.stringify(m) : ""); } catch (e) { /* without its mark, the slot's text is kept as a map of its own at the next start */ } }
  /** The slot's track has just been saved: say so beside the slot, unless another tab has written the slot since. */
  function markSlot(t: Track) {
    if (slot.track !== t || slot.text === null || !holds(t, slot.text) || readSlot() !== slot.text) return;
    writeMark({ id: t.id, rev: t.rev, check: checksum(slot.text), kept: true, untouched: t.keptUntouched, at: host.now() });
  }
  /** A text this tab did not write (left from last time, or written by another tab): find its record, or make one. check: ask the store even when the mark says it is there. */
  function adopt(m: MapText, check: boolean): Track {
    const mark = readMark(m.doc), t = newTrack(mark ? mark.id : "slot_" + checksum(m.doc));
    t.rev = mark ? mark.rev : null; t.worked = !(mark && mark.untouched);
    const at = mark ? mark.at : host.now();
    if (!mark || !mark.kept) { push(t, m, !t.worked, at); return t; }
    t.kept = m.doc; t.keptUntouched = mark.untouched;
    if (check) {
      t.busy = true;
      host.store.get(t.id).then((was) => {
        if (was && was.doc === m.doc) t.rev = was.rev;
        else if (!was) { t.kept = null; t.rev = null; } // the store lost it, so the slot has the only copy
      }, (e) => { t.kept = null; t.refused = failing = refusal(e); }).then(() => {
        t.busy = false;
        if (t.want) void pump(t); // edited meanwhile: the newer text is the one to save
        else if (t.kept === null) push(t, m, !t.worked, at);
        changed();
      });
    }
    return t;
  }
  function look(check = false) {
    const text = readSlot();
    if (text !== slot.text) { const m = text ? readMapText(text) : null; slot = { text, track: m && adopt(m, check) }; }
    return slot;
  }
  /** May the open map's text go into the slot now? Not while the slot holds the only copy of another map. It only looks: keep() is what tries a refused
      save again. (Trying here would loop, because every answer of the store asks this question.) */
  function slotFree(): boolean {
    const s = look();
    if (!s.track || s.track === open.track || s.text === released) return true;
    return safe(s.track);
  }
  /** The open map's text went into the slot. */
  function slotTaken(doc: string) {
    slot = { text: doc, track: open.track }; released = null;
    const t = open.track, kept = holds(t, doc) && !t.want;
    writeMark({ id: t.id, rev: t.rev, check: checksum(doc), kept, untouched: !t.worked, at: host.now() });
  }

  /* ---------------- the open map ---------------- */
  /** Another map is on screen. Until arrived() or opened() says more, it is one that needs no record before its first edit. */
  function replaced() { open.track.replaced = true; open = { track: newTrack(uid("kept")), recorded: false }; }
  /** Say how the map on screen arrived. raw: for "continued", the slot text it was read from. */
  function arrived(how: Arrival, text: () => MapText, raw?: string) {
    if (how === "blank" || how === "sample" || how === "file") return;
    const m = text();
    if (how === "continued" || how === "restored") {
      const s = look();
      if (s.track && s.text === (raw === undefined ? m.doc : raw)) { open = { track: s.track, recorded: true }; s.track.alias = m.doc; s.track.letGo = s.track.replaced = false; return; }
      if (how === "continued") return; // the slot changed in between: this is a map of its own from its first edit
      open.track.worked = true;
    }
    open.recorded = true;
    push(open.track, m, !open.track.worked);
  }
  /** The map on screen was opened from the list. */
  function opened(from: KeptMap, m: MapText) {
    const known = [...loose, ...(slot.track ? [slot.track] : [])].find((t) => t.id === from.id), t = known || newTrack(from.id);
    if (!t.want) { t.rev = from.rev; t.kept = from.doc; t.keptUntouched = from.untouched; }
    t.alias = m.doc; t.worked = !from.untouched; t.letGo = t.replaced = false;
    open = { track: t, recorded: true };
  }
  /** The DM changed the open map. */
  function touched() { open.track.worked = true; open.track.letGo = false; open.recorded = true; if (slot.track === open.track) released = null; }
  /** Save the open map's newest text, and try again whatever was refused before. */
  function keep(m: MapText) {
    for (const t of [...loose]) if (t !== open.track) void pump(t);
    if (open.recorded) push(open.track, m, !open.track.worked);
  }
  function standing(doc: string): Standing {
    const t = open.track;
    if (!t.want && holds(t, doc)) return "kept";
    if (t.refused || failing || !t.want) return "refused";
    return host.now() - t.want.asked < PATIENCE_MS ? "pending" : "slow";
  }
  /** The DM agreed to go on without a copy of the open map, so the slot may be given to the next one. */
  function letGo() { open.track.letGo = true; if (look().track === open.track) released = slot.text; }

  /* ---------------- the list ---------------- */
  const openId = () => (open.recorded ? open.track.id : null);
  /** Every earlier map, newest first. A map the store refused is listed too, for as long as this tab has it. */
  async function list(): Promise<EarlierMap[]> {
    let all: EarlierMap[] = [];
    try { all = await host.store.list(); stored = all.length; } catch (e) { stored = 0; failing = failing || refusal(e); }
    for (const t of loose) if (t.want && !t.dropped) {
      const { name, settingId, changedAt, untouched } = t.want;
      all = all.filter((m) => m.id !== t.id).concat({ id: t.id, name, settingId, changedAt, untouched, rev: t.rev || 0, unsaved: true });
    }
    return all.sort((a, b) => b.changedAt - a.changedAt);
  }
  async function read(id: string): Promise<KeptMap | null> {
    for (const t of loose) if (t.id === id && t.want) { const { doc, name, settingId, changedAt, untouched } = t.want; return { id, doc, name, settingId, changedAt, untouched, rev: t.rev || 0 }; }
    return host.store.get(id);
  }
  /** Delete a map because the DM asked. Rejects when the store will not. The open map stays: false. */
  async function remove(id: string): Promise<boolean> {
    if (id === openId()) return false;
    const t = [...loose].find((x) => x.id === id);
    if (t) t.dropped = true; // a save on its way is undone when it lands
    try { if (!t || t.rev !== null) await host.store.remove(id); } catch (e) { if (t) t.dropped = false; throw e; }
    if (t) { if (!t.busy) t.want = null; loose.delete(t); }
    const s = look();
    if (s.track && s.track.id === id) { // its copy in the slot goes too, or Continue would bring it back
      try { host.slot.write(""); writeMark(null); slot = { text: "", track: null }; } catch (e) { /* storage is blocked, so there is no slot to clear */ }
    }
    retry(); // there may be room now
    await refresh();
    return true;
  }

  return {
    /** At start: make sure the map left in the slot has a record of its own (an autosave from 0.7.1 has none yet), and see what is stored. */
    begin() { look(true); void refresh(); },
    onChange(fn: () => void) { listeners.push(fn); },
    replaced, arrived, opened, touched, keep, standing, letGo, slotFree, slotTaken, list, read, remove, refresh, openId,
    /** False for a blank canvas, a sample or a file nobody has edited: there is nothing of the DM's in it. */
    worthKeeping: () => open.recorded,
    failing: (): Refusal | null => failing || open.track.refused,
    /** Whether the list has anything to show. */
    any: () => stored > 0 || [...loose].some((t) => t !== open.track),
    /** The name of the other map the slot is holding, for the notice. */
    slotName: () => { const m = slot.text && slot.track !== open.track ? readMapText(slot.text) : null; return m ? m.name : ""; },
    /** Maps the DM worked on that were replaced on screen and then refused by the store, without the DM having agreed to that. */
    leftBehind: () => [...loose].filter((t) => t.replaced && t.refused && t.worked && !t.letGo && t.want).map((t) => ({ id: t.id, name: t.want!.name })),
  };
}

const Keeper = createKeeper({ store: platform.keptMaps, slot: platform.autosave, mark: platform.autosaveMark, now: () => Date.now() });

export { Keeper, PATIENCE_MS, changedWords, checksum, createKeeper };
