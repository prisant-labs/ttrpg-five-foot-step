import { platform } from "../platform/index";
import { uid } from "../core/model";
import type { KeptMap, KeptMapInfo, KeptMaps, SyncSlot } from "../platform/types";

/* ======================================================================
   SECTION: EARLIER MAPS
   Keeps every map the DM has worked on, not only the last one. The autosave
   slot holds one map, so starting a second map used to wipe the first. Now
   each map also has its own record in platform.keptMaps, and the slot is
   given to another map only once the map in it is safely recorded.

   This file holds the rules and touches no page element. io.ts says when to
   save and shows the notices, and home-dialog.ts draws the list.

   Words used here:
     track   one map as this tab knows it: its record, the text that is
             confirmed there, and the text still on its way.
     write   one writing of the slot, with an id of its own. An Undo puts a text
             back that the slot held before, so the text alone does not say
             whether the slot is older than the record. The write does. When the
             slot holds that very text already, only the note is written again.
     texts   what each record says about its texts: the checksum of its own, and,
             only when the slot did not take that text, the checksum of the
             older text still in the slot with its write. They find the record
             when the mark could not be written, and show that the slot holds an
             older text of that map.
     mark    a small note beside the slot that says which record the slot's
             text belongs to, and which write it was. It carries a checksum of
             that text, so a mark left over from another text (an older version
             of the editor in another tab) counts for nothing.
     next    the part of the note that is written before the slot: whose text the
             slot gets next, which write that is, and a quick look at the text.
     sent    a text of the map that was still on its way to the store when the slot
             got another. The page may close before it hears that the store has it.
             The note names it, so the next visit knows that the record with that
             text is older than the slot.
   A browser may stop a closing page between any two calls (Firefox does). So the
   slot is given a text in three writes (writeSlot): the note as it is with
   "next", then the slot, then the note for the new text. Wherever that stops, the
   slot's text fits the note's own checksum (it is still the old text) or its
   "next" (it is the new one), and the next visit finds one map, not two.
   When the order of two texts is not clear, both are kept.
   The same link opened again brings the same map under new ids. Its record is made as for any link, and then the older card with that map goes
   (takeOver), when nobody has edited it. So a stop in between leaves two cards, never none.
   ====================================================================== */

/** How a map reached the screen. A starter, linked or pasted map exists nowhere else, so it is kept at once; the others are kept from their first edit. */
type Arrival = "starter" | "link" | "pasted" | "blank" | "sample" | "file" | "continued" | "restored";
/** Why the store refused: it is full, or it cannot be used at all. */
type Refusal = "full" | "blocked";
/** The open map's latest text: kept, on its way, taking too long, or refused. */
type Standing = "kept" | "pending" | "slow" | "refused";
interface MapText { doc: string; name: string; settingId: string }
/** A row of the list. unsaved: the store has not taken it, so it is in this tab's memory, or in the autosave slot (inSlot), where a reload still finds it. */
interface EarlierMap extends KeptMapInfo { unsaved?: boolean; inSlot?: boolean }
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
  /** When that text was last changed. */
  keptAt: number;
  /** The newest text the store has not confirmed. */
  want: Want | null;
  busy: boolean;
  /** A text found in the slot whose record is not known yet, and its write (null: no note says which). It is looked up in the store before anything is
      saved, so it is never stored twice. sent: the text that the store may just be getting from the page that wrote it (see Mark). */
  unplaced: { doc: string; write: string | null; sent: string } | null;
  /** The checksum of the text that the store was given and has not answered about yet. */
  sent: string | null;
  /** The store has not said yet whether it has a newer text of this map than the slot. */
  asking: boolean;
  refused: Refusal | null;
  worked: boolean;
  /** The text the DM saved to a file. The browser no longer has the only copy of it. */
  filed: string | null;
  /** The DM agreed to go on without this map. */
  letGo: boolean;
  /** The DM removed it while a save was on its way. */
  dropped: boolean;
  /** It was on screen in this tab, and is not any more. */
  replaced: boolean;
  /** A link brought it, and the store does not have it yet. */
  linked: boolean;
}
/** sent: another text of the map (its checksum) that was on its way to the store at that write. The page may close before it hears that the store has it. */
interface Mark { id: string; rev: number | null; check: string; kept: boolean; untouched: boolean; at: number; write?: string; sent?: string }
/** What the slot gets next. check: a quick look at that text (glance). from: where it begins to differ from the text it replaces. */
interface Next { id: string; rev: number | null; check: string; from: number; untouched: boolean; at: number; write: string; sent?: string }
/** The note as it is stored. With no note before it, there is only the next. */
type Note = Partial<Mark> & { next?: Next };
/** What the slot held when this tab last looked, whose text that is (null: nothing to protect), and the write that put it there. */
interface Slot { text: string | null; track: Track | null; write: string }
interface KeeperHost { store: KeptMaps; slot: SyncSlot; mark: SyncSlot; now(): number; later(fn: () => void, ms: number): void }

/** Untouched starter, linked and pasted maps kept at most. Maps the DM worked on have no limit. */
const UNTOUCHED_LIMIT = 10;
/** A save on its way for longer than this is not trusted: the editor stops waiting and says so. */
const PATIENCE_MS = 1500;
/** The slot and its mark are two writes. A tab that finds a text with no mark looks again after this long, before it takes the text for one from an older version. */
const SETTLE_MS = 150;
/** Every note is written this long, padded with spaces. A note that is replaced then needs no more room than the one before it, with a "next" or without, also
    in a full browser. The longest note there can be has 383 characters (tests/earlier-maps.test.ts counts them). The rest is for later: once a version with
    this length is released, a longer note finds no room in a browser that is full. */
const MARK_LENGTH = 512;

/** A checksum of a text (cyrb53) with its length, or with the length of the text it is a part of. It tells texts apart; it is not a security hash. */
function checksum(text: string, length = text.length): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return length.toString(36) + "-" + (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
/** How many characters two texts have in common from their start. It compares slices, so there is no loop over a large map. */
function shared(a: string, b: string): number {
  let same = 0, end = Math.min(a.length, b.length);
  while (same < end) { const mid = (same + end + 1) >> 1; if (a.slice(same, mid) === b.slice(same, mid)) same = mid; else end = mid - 1; }
  return same;
}
/** A quick look at a text while a page closes: its length, 64 characters at 17 places spread evenly from its start to its end, and 64 more where it begins
    to differ from the text before it. Most edits are small and somewhere in the middle, and many keep the length (turning an object). So the last place is
    the one that tells this text from any other that does not have the same edit. */
function glance(text: string, from: number): string {
  let some = text.slice(from, from + 64);
  for (let i = 0; i <= 16; i++) { const at = Math.max(0, Math.floor((text.length - 64) * i / 16)); some += text.slice(at, at + 64); }
  return checksum(some, text.length);
}
/** A map's text with every id replaced by its place, so that two readings of one link compare as equal. Anything else that differs stays different. */
function withoutIds(doc: string): string {
  try {
    const m = JSON.parse(doc) as { id: string; levels: { id: string; objects: { id: string }[] }[] }, place = new Map<unknown, string>([[m.id, "map"]]);
    m.levels.forEach((L, i) => { place.set(L.id, "level " + i); L.objects.forEach((o, j) => place.set(o.id, "object " + i + " " + j)); });
    return JSON.stringify(m, (key, v) => ((key === "id" || key === "linkedLevelId" || key === "linkedObjectId") && place.has(v) ? place.get(v) : v));
  } catch (e) { return doc; }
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
  const newTrack = (id: string): Track => ({ id, rev: null, kept: null, alias: null, keptUntouched: false, keptAt: 0, want: null, busy: false, unplaced: null, sent: null, asking: false, refused: null, worked: false, filed: null, letGo: false, dropped: false, replaced: false, linked: false });
  /** The open map. recorded: it has a record, or is getting one. */
  let open: { track: Track; recorded: boolean } = { track: newTrack(uid("kept")), recorded: false };
  /** The DM changed the open map, and keep() has not been given that text yet. */
  let unseen = false;
  let slot: Slot = { text: null, track: null, write: "" };
  /** What the slot held before the save that is under way in writeSlot(). It is still here afterwards only when the browser stopped the page in the middle. */
  let before: Slot | null = null;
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
  /** The checksums of the last two texts: one save asks for each of them more than once, and a large map takes a moment. */
  const sums: [string, string][] = [];
  function sum(text: string): string {
    const known = sums.find((s) => s[0] === text); if (known) return known[1];
    sums.unshift([text, checksum(text)]); sums.length = Math.min(sums.length, 2);
    return sums[0][1];
  }
  const olderText = (text: string, write: string) => sum(text) + "#" + write;
  /** A text to look up in the store. Unless its note names another, it may itself be on its way there. */
  const unplaced = (doc: string, write: string | null, sent = sum(doc)) => ({ doc, write, sent });
  /** What a record says about its texts. Asked only after the slot had its turn (pump), so a slot of this map with another text did not take this one, and
      its text is older. Not when a newer text than this one was asked for meanwhile: then the slot may hold that. */
  const textsOf = (t: Track, w: Want) => (t.want === w && slot.text !== w.doc && hasSlot(t) ? [sum(w.doc), olderText(slot.text!, slot.write)] : [sum(w.doc)]);
  /** The store has this map's newest text. */
  const safe = (t: Track) => t.kept !== null && !t.want && !t.busy;
  /** The DM worked on it and had it on screen, until another map replaced it. Its text is then kept, also when another tab has gone on from it. */
  const seen = (t: Track) => t.replaced && t.worked;

  /* ---------------- the store ---------------- */
  function push(t: Track, m: MapText, untouched: boolean, changedAt = host.now()) {
    if (!t.want && holds(t, m.doc) && (untouched || !t.keptUntouched)) return; // nothing new
    save(t, m, untouched, changedAt);
  }
  function save(t: Track, m: MapText, untouched: boolean, changedAt: number) {
    if (!t.want || t.want.doc !== m.doc || t.want.untouched !== untouched) t.want = { doc: m.doc, name: m.name, settingId: m.settingId, untouched, changedAt, asked: t.want ? t.want.asked : host.now() };
    loose.add(t);
    void pump(t);
  }
  function hold(t: Track, r: KeptMap) { t.id = r.id; t.rev = r.rev; t.kept = r.doc; t.alias = null; t.keptUntouched = r.untouched; t.keptAt = r.changedAt; }
  /** This record is where the track's text (from) went. It holds that text, or a newer one that grew from it: another tab saved the map, or the slot was
      too full for the later edits. A track that is only in the slot takes the newer text, and Continue opens it. With the older text on screen, or
      changed there, the record and the screen part: the next edit makes a map of its own, and the newer text stays as it is. */
  function settle(t: Track, r: KeptMap, from: string) {
    if (t.want && (t.want.doc === from || t.want.doc === t.alias)) t.want = null; // that text is kept
    const edited = !!t.want || (unseen && t === open.track);
    if (r.doc === from || (!edited && t !== open.track)) {
      const { alias } = t; hold(t, r); if (r.doc === from) t.alias = alias;
      if (t !== open.track) t.worked = !r.untouched;
      markSlot(t);
    } else {
      const own = newTrack(r.id); hold(own, r); own.worked = !r.untouched;
      if (slot.track === t) slot.track = own;
      t.id = uid("kept"); t.rev = null; t.kept = t.alias = null;
      if (!edited) { open.recorded = false; t.worked = false; } // nobody changed the older text, and the newer one is kept
    }
    if (!t.want) loose.delete(t);
  }
  /** The record that holds this slot text, or a newer one that grew from it. Null when the slot's text is to be saved: as the next revision of the track's
      record, or as a map of its own when that record has moved on (kept-rule.ts). */
  async function findText(t: Track, { doc, write, sent }: ReturnType<typeof unplaced>): Promise<KeptMap | null> {
    const own = await host.store.get(t.id);
    if (own && own.untouched && t.rev === null) t.rev = own.rev; // the first text of a new map: the page closed before it heard of that save, and the slot's text grew from it
    if (own && own.rev === (t.rev || 0) + 1 && own.texts && own.texts[0] === sent) t.rev = own.rev; // the text that was on its way when the slot was written has arrived, and the slot's is newer
    if (own && (own.doc === doc || own.rev === t.rev)) return own.doc === doc ? own : null; // the slot was written after this revision (an Undo, or an edit)
    const all = await host.store.list(), older = (m: KeptMapInfo) => (m.texts && m.texts[1]) || "";
    const same = all.find((m) => m.texts && m.texts[0] === sum(doc));
    const newer = all.find((m) => (write === null ? older(m).startsWith(olderText(doc, "")) : older(m) === olderText(doc, write)));
    if (newer && (write !== null || t !== open.track)) {
      // With no note, the slot may have been written again after that record. The newer text is the one to open, and this one is kept beside it, once (two tabs give it the same id). So is a text that was on screen.
      if ((write === null || seen(t)) && !same) await host.store.put({ ...readMapText(doc)!, id: "kept_" + sum(doc), changedAt: newer.changedAt, untouched: false, texts: [sum(doc)] }, null);
      const r = await host.store.get(newer.id);
      if (r && older(r) === older(newer)) return r;
    }
    const r = same ? await host.store.get(same.id) : null;
    if (r && r.doc === doc) return r;
    if (newer && t === open.track) { t.id = uid("kept"); t.rev = null; } // it is on screen: a map of its own, and the next edits go there
    return null;
  }
  /** Ask the store whether it still has this track's map, and save the map again when it does not: another tab removed it, or the browser's data was
      cleared. A store that cannot answer is not trusted either. The slot is not given away while the answer is on its way. */
  function check(t: Track) {
    if (t.busy || t.want || t.kept === null) return;
    t.busy = t.asking = true; loose.add(t);
    host.store.get(t.id).then((was) => {
      const doc = t.kept!, rev = t.rev || 0, inSlot = holds(t, slot.text) && hasSlot(t), moved = !!was && was.doc !== doc && was.rev > rev;
      // A revision only grows from the one before it. But the slot may have been written with this text again after that.
      if (moved && !seen(t) && (!inSlot || (was!.texts || []).includes(olderText(slot.text!, slot.write)))) { settle(t, was!, doc); return true; }
      if (was && !moved && (was.doc === doc || was.rev === rev)) { t.rev = was.rev; return true; }
      if (was && !moved) t.id = uid("kept"); // a map that was removed and kept again: this text is not one of its older ones
      if (!moved) t.rev = null;
      t.unplaced = unplaced(doc, inSlot ? slot.write : null);
      return false;
    }, () => false).then((there) => {
      t.busy = t.asking = false;
      const m = there || t.want || t.dropped ? null : readMapText(t.kept!);
      if (m) save(t, m, t.keptUntouched, t.keptAt);
      else if (t.want) void pump(t); // edited meanwhile: the newer text is the one to save
      else loose.delete(t);
      changed();
    });
  }
  /** Save a track's newest text, one save at a time, until the store has it or refuses it. */
  async function pump(t: Track): Promise<void> {
    if (t.busy) return;
    t.busy = true;
    let arrived = false, brought: string | null = null;
    while (t.want) {
      const w: Want = t.want;
      try {
        if (t.unplaced !== null) {
          const from = t.unplaced, r = await findText(t, from);
          if (t.unplaced !== from) continue; // the slot was written again meanwhile
          t.unplaced = null; t.asking = false;
          if (r) { failing = null; settle(t, r, from.doc); }
          continue;
        }
        await null; // io.ts writes the slot right after keep(), and textsOf() has to know whether it took the text
        recover();
        if (onlyFound(t)) { look(); if (t.want !== w || t.unplaced !== null) continue; }
        t.sent = sum(w.doc);
        const r = await host.store.put({ id: t.id, name: w.name, settingId: w.settingId, doc: w.doc, changedAt: w.changedAt, untouched: w.untouched, texts: textsOf(t, w) }, t.rev);
        t.sent = null; t.id = r.id; t.rev = r.rev; t.unplaced = null; t.asking = false; if (t.kept !== w.doc) t.alias = null;
        t.kept = w.doc; t.keptUntouched = w.untouched; t.keptAt = w.changedAt; t.refused = null;
        failing = null; stored = Math.max(1, stored); arrived = arrived || w.untouched;
        if (t.linked && w.untouched) brought = w.doc;
        t.linked = false;
        if (t.want === w) { t.want = null; loose.delete(t); } else if (t.want) t.want.asked = host.now();
        if (t.dropped) { t.want = null; loose.delete(t); await host.store.remove(t.id); }
        else markSlot(t);
      } catch (e) {
        if (!t.refused) failing = refusal(e); // a map refused again says nothing new about the others
        t.refused = refusal(e); t.sent = null; t.asking = false;
        break;
      }
    }
    t.busy = false;
    if (arrived) void tidy(t, t.dropped ? null : brought);
    changed();
  }
  /** After a map nobody edited was stored. brought: its text, when a link brought it. The older card goes first, so that it does not count to the limit. */
  async function tidy(t: Track, brought: string | null) {
    if (brought !== null) try { await takeOver(t, brought); changed(); } catch (e) { /* the older card stays */ }
    await prune();
  }
  /** A link brought this map, and its record is stored. An older card that holds the very same map, and that nobody has edited, goes: this record takes
      its place. A card that was edited, renamed or noted on is not "untouched" and stays. Only an older card goes, so that two tabs which open one link
      at once cannot each remove the other's. */
  async function takeOver(t: Track, doc: string) {
    const all = await host.store.list(), mine = all.find((m) => m.id === t.id);
    if (!mine || !mine.untouched || (open.track === t && unseen)) return; // the DM has changed this one already, so the older card stays
    const map = withoutIds(doc);
    for (const m of all) {
      const older = m.changedAt < mine.changedAt || (m.changedAt === mine.changedAt && m.id < mine.id);
      if (!m.untouched || !older || m.name !== mine.name || m.settingId !== mine.settingId) continue;
      const r = await host.store.get(m.id);
      if (!r || r.rev !== m.rev || withoutIds(r.doc) !== map) continue;
      if (open.track.id === r.id || [...loose].some((x) => x.id === r.id && x.want)) continue; // on screen again, or this tab has more of it to save
      const s = look();
      if (s.track && s.track !== open.track && s.track.id !== t.id) {
        if (withoutIds(s.text!) === map) {
          // The slot holds this very map under the old record. It takes the open map's text, or the next visit would keep the old one again.
          if (open.track !== t || t.worked || t.want || !slotFree()) continue;
          try { writeSlot(doc); } catch (e) { continue; }
        } else if (s.track.id === r.id) continue; // the slot has a later text of that card, which the store may not get
      }
      if (!(await host.store.remove(r.id, r.rev))) continue;
      for (const x of [...loose, s.track]) if (x && x.id === r.id && x !== open.track && !x.want) { x.dropped = true; loose.delete(x); }
    }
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
  const rawMark = () => { try { return host.mark.read(); } catch (e) { return null; } };
  /** The slot still holds this track's text (another tab may have written it since, also with the same text again). */
  const hasSlot = (t: Track) => slot.track === t && slot.text !== null && readSlot() === slot.text && !takenOver();
  function readNote(): Note { try { return JSON.parse(rawMark() || "null") || {}; } catch (e) { return {}; } }
  /** What the note says about this text: null when it is not about this one. A text that fits only "next" was written by a page that was stopped before it
      could say more, or by a tab that is just about to. Nobody has heard then that the store has it. not: a write that is known already. */
  function readMark(text: string, not?: string): Mark | null {
    const { next, ...own } = readNote();
    let m: Mark | null = null;
    if (typeof own.id === "string" && own.check === sum(text)) m = own as Mark;
    else if (next && typeof next.id === "string" && next.check === glance(text, next.from)) m = { id: next.id, rev: next.rev, check: sum(text), kept: false, untouched: next.untouched, at: next.at, write: next.write, sent: next.sent };
    return m && (!not || (m.write && m.write !== not)) ? m : null;
  }
  /** Another tab wrote the text again that this tab saw in the slot before. It may have been an Undo there, and then what this tab knows about that text is
      out of date: true, and the text is looked at anew. Not when the open map grew from that text, or when this tab still has the text (or a later one)
      to save and the store has not moved on. Then the slot stays with its track. Otherwise the open map could not be autosaved until the store has a
      text that its own later work replaces. */
  function takenOver(): boolean {
    const t = slot.track, m = t && readMark(slot.text!, slot.write);
    if (!t || !m) return false;
    // This tab may have found meanwhile that the store has the text the note says is on its way (findText). Then the store is just that one revision further.
    if (t !== open.track && !(t.want && m.id === t.id && (m.rev === t.rev || (!!m.sent && (m.rev || 0) + 1 === t.rev)))) return true;
    slot.write = m.write!;
    if (t.unplaced && t.unplaced.doc === slot.text) t.unplaced = unplaced(slot.text, slot.write, m.sent);
    if (!m.kept && (m.id !== t.id || (m.rev || 0) > (t.rev || 0))) adopt(readMapText(slot.text!)!, m); // the other tab stored more and took it back: this text is kept as well
    return false;
  }
  const noteText = (n: Note) => JSON.stringify(n).padEnd(MARK_LENGTH);
  /** False when it has no room. The note before it then stays. */
  function writeNote(text: string): boolean { try { host.mark.write(text); return true; } catch (e) { return false; } }
  /** Without its mark, the slot's text is looked up in the store at the next start (findText). A mark left from an earlier write of the same text would say
      that the slot is older than it is, so it goes when the new one has no room. One that names this write may stay. */
  function writeMark(m: Mark & Note) {
    if (writeNote(noteText(m)) || !rawMark()) return;
    const is = readMark(slot.text!);
    if (!is || is.write !== m.write) writeNote("");
  }
  /** The browser stopped this page in the middle of a save, and the page is asked something after all (a closing page hears of it twice). Either the slot took
      the text, or it holds what it held before. */
  function recover() { if (before) { if (readSlot() !== slot.text) slot = before; before = null; } }
  /** The slot's track has just been saved: say so beside the slot, unless another tab has written the slot since. When that save was an earlier text than
      the slot's, the new revision counts: it says that the slot was written after it. Another page may just be between its first write and its text, so
      what it said about that text stays. */
  function markSlot(t: Track) {
    const kept = holds(t, slot.text), { next } = readNote();
    if (!hasSlot(t) || (!kept && (!t.want || t.want.doc !== slot.text))) return;
    writeMark({ id: t.id, rev: t.rev, check: sum(slot.text!), kept, untouched: kept ? t.keptUntouched : !t.worked, at: host.now(), write: slot.write, next });
  }
  /** A text this tab did not write (left from last time, or written by another tab): find its record, or make one. */
  function adopt(m: MapText, mark: Mark | null): Track {
    const t = newTrack("slot_" + sum(m.doc));
    t.worked = true;
    if (mark) { tie(t, m, mark); return t; }
    t.busy = t.asking = true; // so it is not free, and saves nothing yet
    host.later(() => {
      const late = readMark(m.doc);
      t.busy = t.asking = false;
      if (late) { if (slot.track === t && late.write) slot.write = late.write; tie(t, m, late); }
      else if (t === open.track || readSlot() === m.doc) place(t, m, false, host.now(), null);
      else if (slot.track === t) slot = { text: null, track: null, write: "" }; // the other tab has moved on, and it keeps its own map
      changed();
    }, SETTLE_MS);
    return t;
  }
  /** Nobody has confirmed that the store has this text: find it there, or save it. */
  function place(t: Track, m: MapText, untouched: boolean, at: number, write: string | null, sent?: string) {
    t.unplaced = unplaced(m.doc, write, sent); t.asking = true;
    if (t.want) void pump(t); else save(t, m, untouched, at);
  }
  /** The mark says which record the slot's text belongs to. */
  function tie(t: Track, m: MapText, mark: Mark) {
    t.id = mark.id; t.rev = mark.rev;
    if (t !== open.track) t.worked = !mark.untouched;
    if (mark.kept) { t.kept = m.doc; t.keptUntouched = mark.untouched; t.keptAt = mark.at; if (t.want) void pump(t); } else place(t, m, !t.worked, mark.at, mark.write || null, mark.sent);
  }
  function look() {
    recover();
    const text = readSlot();
    if (text !== slot.text || takenOver()) {
      const m = text ? readMapText(text) : null, mark = m && readMark(m.doc), was = slot;
      slot = { text, track: m && adopt(m, mark), write: (mark && mark.write) || uid("w") };
      if (was.track && onlyFound(was.track)) part(was.track, was, mark);
    }
    return slot;
  }
  /** This tab knows the track's text from the slot alone, as the text after a revision it has not seen. */
  const onlyFound = (t: Track) => t.kept === null && t.rev !== null;
  /** Another tab wrote the slot over a text that was only found there. That tab may have taken the text back, so it is not saved over the record any more.
      When the note says that the same map went on, the text is left out, because it is on no screen. Otherwise it is looked up in the store, and is a map
      of its own when it is not there (two tabs give it the same id). */
  function part(t: Track, was: Slot, now: Mark | null) {
    if (now && now.id === t.id && t !== open.track && !t.replaced) { t.want = null; loose.delete(t); return; }
    t.id = "kept_" + sum(was.text!); t.rev = null; t.unplaced = unplaced(was.text!, was.write); t.asking = true;
  }
  /** May the open map's text go into the slot now? Not while the slot holds the only copy of another map. It only looks: keep() is what tries a refused
      save again. (Trying here would loop, because every answer of the store asks this question.) */
  function slotFree(): boolean {
    const s = look();
    if (!s.track || s.track === open.track || s.text === released || s.text === s.track.filed) return true;
    return safe(s.track);
  }
  /** The newest text of the map in the slot, when that is not the slot's own text (raw): the slot was too full for it. Null when the slot's is the newest.
      Undefined while the store has not answered yet. */
  function newest(raw: string): KeptMap | null | undefined {
    const { text, track: t } = look();
    if (!t || text !== raw) return null;
    if (t.asking) return undefined;
    if (t.want ? t.want.doc === raw : t.kept === null || raw === t.kept || raw === t.alias) return null;
    const m = t.want || readMapText(t.kept!);
    return m && { id: t.id, doc: m.doc, name: m.name, settingId: m.settingId, rev: t.rev || 0, changedAt: t.want ? t.want.changedAt : t.keptAt, untouched: t.want ? t.want.untouched : t.keptUntouched };
  }
  /** The map in the slot when the Continue button got its name. */
  let named: Track | null = null;
  function continueNamed() { named = look().track; }
  /** The map that Continue names was removed in another tab, and the slot holds another map since. False when nobody can tell: then Continue goes on. */
  function namedGone(): Promise<boolean> {
    const t = named;
    if (!t || look().track === t) return Promise.resolve(false);
    return new Promise((tell) => { host.later(() => tell(false), PATIENCE_MS); read(t.id).then((r) => tell(!r), () => tell(false)); });
  }
  /** Put the open map's text into the slot, which has to be free (slotFree). Nothing else gives the slot a text. The browser may stop a closing page at any
      call in here, so the order counts: see "next" at the top of this file. Throws what the browser throws when the slot has no room or is blocked. The slot,
      its note and what this tab knows of them are then as they were. */
  function writeSlot(doc: string): void {
    const t = open.track, was = slot, write = uid("w"), at = host.now(), untouched = !t.worked, sent = t.sent || (t.unplaced && t.unplaced.sent) || undefined;
    if (was.text !== doc || readSlot() !== doc) {
      const note = rawMark(), { next: left, ...own } = readNote();
      // A page that was stopped may have left a "next" that is the only thing said about the slot's present text. That comes first now.
      const now: Note = (left && was.text !== null && readMark(was.text)) || own, from = shared(was.text || "", doc);
      const said = noteText({ ...now, next: { id: t.id, rev: t.rev, check: glance(doc, from), from, untouched, at, write, sent } });
      const told = writeNote(said); // false: it has no room. The slot then goes first, and a stop right after it is not covered.
      before = was; slot = { text: doc, track: t, write };
      try { host.slot.write(doc); } catch (e) {
        if (told && rawMark() === said) writeNote(note || "");
        // The note may have taken the last room, and the text matters more.
        let taken = false;
        if (told && (note || "").length < said.length) try { host.slot.write(doc); taken = true; } catch (e2) { /* it has no room either way */ }
        if (!taken) { slot = was; before = null; throw e; }
      }
      before = null;
    } else slot = { text: doc, track: t, write };
    released = null;
    writeMark({ id: t.id, rev: t.rev, check: sum(doc), kept: holds(t, doc) && !t.want, untouched, at, write, sent });
  }

  /* ---------------- the open map ---------------- */
  /** Another map is on screen. Until arrived() or opened() says more, it is one that needs no record before its first edit. */
  function replaced() {
    const t = open.track;
    unseen = false; t.replaced = true; open = { track: newTrack(uid("kept")), recorded: false };
    if (t.worked) check(t); // from here on the store is what keeps it
  }
  /** Say how the map on screen arrived. raw: the text it was read from, of a file or (for "continued") of the slot. */
  function arrived(how: Arrival, text: () => MapText, raw?: string) {
    if (how === "blank" || how === "sample") return;
    const m = text();
    if (how === "file") { void knownFile(open.track, m, raw === undefined ? m.doc : raw); return; }
    if (how === "continued" || how === "restored") {
      const s = look();
      if (s.track && s.text === (raw === undefined ? m.doc : raw) && !newest(s.text)) { open = { track: s.track, recorded: true }; s.track.alias = m.doc; s.track.letGo = s.track.replaced = false; released = null; return; }
      if (how === "continued") return; // the slot changed in between: this is a map of its own from its first edit
      open.track.worked = true;
    }
    open.recorded = true;
    open.track.linked = how === "link";
    push(open.track, m, !open.track.worked);
  }
  /** A file is on screen. When a kept map has the same text, this is that map, and it goes on as if it was opened from the list. Nothing is written for that. It is a map of its
      own, with its own id, when the DM's first edit is saved before the store answers, or when this tab has something of that map still to save: a record that two texts of
      one tab wait for would show the one and open the other. */
  async function knownFile(t: Track, m: MapText, doc: string) {
    try {
      const same = (await host.store.list()).find((r) => r.texts && r.texts[0] === sum(doc)), r = same && await host.store.get(same.id);
      if (!r || r.doc !== doc || open.track !== t || t.want || t.busy || t.kept !== null) return;
      const s = look().track;
      if ([...loose, ...(s ? [s] : [])].some((x) => x.id === r.id && (x.want || x.busy || !holds(x, doc)))) return;
      const edited = t.worked;
      opened(r, m); open.track.filed = doc; // the file has this text, so the browser's is not the only copy
      if (edited) touched(); // before the answer came
      changed();
    } catch (e) { /* it is a map of its own, and its first save says so when the store refuses */ }
  }
  /** The map on screen was opened from the list, or from a file with the text of a kept map. */
  function opened(from: KeptMap, m: MapText) {
    const known = [...loose, ...(slot.track ? [slot.track] : [])].find((t) => t.id === from.id), t = known || newTrack(from.id);
    if (!t.want) { t.rev = from.rev; t.kept = from.doc; t.keptUntouched = from.untouched; t.keptAt = from.changedAt; }
    t.alias = m.doc; t.worked = !from.untouched; t.letGo = t.replaced = false;
    open = { track: t, recorded: true };
    if (slot.track === t) released = null; // the DM came back to it, so the slot is not given away any more
  }
  /** The DM changed the open map. */
  function touched() { unseen = true; open.track.worked = true; open.track.letGo = false; open.recorded = true; if (slot.track === open.track) released = null; }
  /** Save the open map's newest text, and try again whatever was refused before. */
  function keep(m: MapText) {
    for (const t of [...loose]) if (t !== open.track) void pump(t);
    const t = open.track, at = !unseen && t.kept === null && t.keptAt ? t.keptAt : undefined; // a text that is only here is as old as it was
    unseen = false;
    if (open.recorded) push(t, m, !t.worked, at);
  }
  function standing(doc: string): Standing {
    const t = open.track;
    if (!t.want && holds(t, doc)) return "kept";
    if (t.refused || failing || !t.want) return "refused";
    return host.now() - t.want.asked < PATIENCE_MS ? "pending" : "slow";
  }
  /** Whether the slot holds this text of the open map: then a closed page still finds it. */
  const inSlot = (doc: string) => slot.text === doc && hasSlot(open.track);
  /** The DM agreed to go on without a copy of the open map, so the slot may be given to the next one. */
  function letGo() { open.track.letGo = true; if (look().track === open.track) released = slot.text; }

  /** The open map went to a file with this text, so the slot may be given to the next map while it still holds that text. */
  function savedToFile(doc: string) { open.track.filed = doc; }

  /* ---------------- the list ---------------- */
  const openId = () => (open.recorded ? open.track.id : null);
  /** Every earlier map, newest first. A map the store refused is listed too, for as long as this tab has it. It only looks: a map that another tab has gone
      on from stays the open one here, so Home offers no Remove for it. (Once it did, and Remove then took the text on screen out of the slot as well.) */
  async function list(): Promise<EarlierMap[]> {
    let all: EarlierMap[] = [];
    try { all = await host.store.list(); stored = all.length; } catch (e) { stored = 0; failing = failing || refusal(e); }
    for (const t of loose) if (t.want && !t.dropped) {
      const { name, settingId, changedAt, untouched } = t.want;
      all = all.filter((m) => m.id !== t.id).concat({ id: t.id, name, settingId, changedAt, untouched, rev: t.rev || 0, unsaved: true, inSlot: hasSlot(t) });
    }
    return all.sort((a, b) => b.changedAt - a.changedAt);
  }
  async function read(id: string): Promise<KeptMap | null> {
    for (const t of loose) if (t.id === id && t.want) { const { doc, name, settingId, changedAt, untouched } = t.want; return { id, doc, name, settingId, changedAt, untouched, rev: t.rev || 0 }; }
    return host.store.get(id);
  }
  /** Delete a map because the DM asked. Rejects when the store will not. The open map stays: false. "slot": the store cannot be reached, so only the
      autosave's copy is gone, and the slot is free for the open map. */
  async function remove(id: string): Promise<boolean | "slot"> {
    if (id === openId()) return false;
    const t = [...loose].find((x) => x.id === id);
    if (t) t.dropped = true; // a save on its way is undone when it lands
    let unreachable = false;
    try { if (!t || t.rev !== null) await host.store.remove(id); } catch (e) { const s = look().track; if (!s || s.id !== id) { if (t) t.dropped = false; throw e; } unreachable = true; }
    if (t) { if (!t.busy) t.want = null; loose.delete(t); }
    const s = look();
    if (s.track && s.track.id === id) { // its copy in the slot goes too, or Continue would bring it back
      try { host.slot.write(""); writeNote(""); slot = { text: "", track: null, write: "" }; } catch (e) { /* storage is blocked, so there is no slot to clear */ }
    }
    retry(); // there may be room now
    await refresh();
    return unreachable ? "slot" : true;
  }

  return {
    /** At start: make sure the map left in the slot has a record of its own (an autosave from 0.7.1 has none yet), and see what is stored. */
    begin() { const t = look().track; if (t) check(t); void refresh(); },
    onChange(fn: () => void) { listeners.push(fn); },
    replaced, arrived, opened, touched, keep, standing, inSlot, letGo, savedToFile, slotFree, writeSlot, newest, continueNamed, namedGone, list, read, remove, refresh, openId,
    /** False for a blank canvas, a sample or a file nobody has edited: there is nothing of the DM's in it. */
    worthKeeping: () => open.recorded,
    failing: (): Refusal | null => failing || open.track.refused,
    /** The open map holds the DM's work, and the store has not confirmed it. */
    unstored: () => open.track.worked && !!open.track.want,
    /** The open map is still on its way to the store, or was refused, and the slot is empty or its own. A map nobody edited does not push another one out of
        the slot when the page closes: another tab may have changed that one since, and then the slot has the only copy of it. */
    onItsWay: () => { const { track } = look(); return open.recorded && !!open.track.want && (!track || track === open.track); },
    /** Whether the list has anything to show. */
    any: () => stored > 0 || [...loose].some((t) => t !== open.track && !!t.want),
    /** The name of the other map the slot is holding, for the notice. */
    slotName: () => { const m = slot.text && slot.track !== open.track ? readMapText(slot.text) : null; return m ? m.name : ""; },
    /** Maps the DM worked on that were replaced on screen and then refused by the store, or are on their way for too long with no copy in the slot,
        without the DM having agreed to that. */
    leftBehind: () => [...loose].filter((t) => t.replaced && t.worked && !t.letGo && t.want && t.want.doc !== t.filed && (t.refused || (host.now() - t.want.asked >= PATIENCE_MS && !hasSlot(t))))
      .map((t) => ({ id: t.id, name: t.want!.name, slow: !t.refused })),
  };
}

const Keeper = createKeeper({ store: platform.keptMaps, slot: platform.autosave, mark: platform.autosaveMark, now: () => Date.now(), later: (fn, ms) => { setTimeout(fn, ms); } });

export { Keeper, MARK_LENGTH, PATIENCE_MS, SETTLE_MS, changedWords, checksum, createKeeper };
