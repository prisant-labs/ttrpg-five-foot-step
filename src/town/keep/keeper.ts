// Keeps every town in the browser without asking (docs/plans/2026-12-22-town-file-format.md, "Keeping a town automatically"). The rules are those of
// the battle maps (src/editor/earlier-maps.ts):
// 1. Every town is kept, and not only the last one.
// 2. A blank town, the sample or an opened file is kept from its first edit. A town that the page made itself (New town) is kept at once.
// 3. An edited town is removed only when the game master asks. Of the made towns that nobody edited, the ten that were made or opened last are kept. Another
//    one goes when the next one is made, but never while it is open, here or in another tab. Any change counts as an edit, also another name, and also one that was taken back.
// 4. When two tabs change one town, both versions are kept: the store turns the later one into a copy (src/platform/kept-rule.ts).
// 5. The only copy of a town is never given up without a word. When the browser refuses to keep it, the page says so.
//
// Each edit is sent to the store at once. One save runs at a time, and the newest town wins. The store answers a moment later, and a closing page cannot
// wait for it. So a page that closes before the answer leaves the text behind in the browser's small storage, and the next page takes it from there.
// This file knows no page and no clock: the host gives it the browser, the time and the waiting, so the tests can run it (tests/town/keeper.test.ts).
import { asFile, checksum, pack, unpack } from './pack'
import type { TownDocument } from '../core'
import type { KeptTownInfo, TownPlatform } from '../../platform/types'

export interface KeeperHost extends Pick<TownPlatform, 'towns' | 'leftovers' | 'openTown'> {
  now(): number
  newId(): string
  wait(ms: number): Promise<void>
  /** A picture that says it is lost, as a data address. */
  emptyFrame: string
}
/** new: nothing has changed yet, so there is nothing to keep. full: no room. refused: storage is blocked or broken. silent: the browser does not answer. */
export type KeepState = 'new' | 'keeping' | 'kept' | 'full' | 'refused' | 'silent'
export interface Opened { doc: TownDocument; lost: number }
interface Found extends Opened { take(): void }
interface Hearers { state(s: KeepState): void; /** The open town went on as a copy, because another tab changed or removed the same one. */ copied(why: 'changed' | 'removed'): void }

/** How long the page waits for the browser's store when it starts, and when it saves, before it says that nothing answers. */
export const PATIENCE = 5000
/** How long after a refusal the same town is offered again by itself. */
export const AGAIN = 15000
/** How long saving may take before the page says again that it is keeping the town. A shorter one goes by without a word. */
export const SOON = 300
/** How many made towns that nobody edited stay in the browser. */
export const UNEDITED = 10

/** The open town: which record it belongs to, how far the store is with it, and the keys of the trace pictures that the store is known to have.
 *  untouched: the page made it and nobody has edited it. marked: the store has it down as such. */
interface Open { untouched: boolean; marked: boolean; stored: Set<string>; id: string; rev: number | null; now: TownDocument | null; kept: TownDocument | null; sent: string | null; running: Promise<void> | null; state: KeepState; retry: boolean }
interface Leftover { id: string; rev: number | null; at: number; name: string; text: string; pictures: Record<string, string>; sent: string | null; untouched?: boolean }

const isLeftover = (v: unknown): v is Leftover => { const o = v as Leftover | null; return !!o && typeof o === 'object' && typeof o.id === 'string' && typeof o.name === 'string' && typeof o.text === 'string' && typeof o.at === 'number' && (o.rev === null || typeof o.rev === 'number') && !!o.pictures && typeof o.pictures === 'object' }
const attempt = <T>(f: () => T, otherwise: T): T => { try { return f() } catch { return otherwise } }

export function createKeeper(host: KeeperHost, hear: Hearers) {
  const { towns, leftovers } = host
  const fresh = (): Open => ({ untouched: false, marked: false, stored: new Set(), id: host.newId(), rev: null, now: null, kept: null, sent: null, running: null, state: 'new', retry: false })
  let open = fresh(), slot = host.newId(), left = false, unread: string | null = null
  /** The town that is being fetched and is not open yet. */
  let wanted: string | null = null
  /** The store does not have the town as it is now, or does not know yet that somebody edited it. */
  const behind = (town: Open) => !!town.now && (town.now !== town.kept || town.marked && !town.untouched)

  function say(town: Open, state: KeepState) { town.state = state; if (town === open) hear.state(state) }
  const remember = (town: Open) => attempt(() => host.openTown.write(town.id), undefined)
  function forgetLeftover() { if (left && attempt(() => { leftovers.remove(slot); return true }, false)) left = false }

  async function save(town: Open): Promise<void> {
    // the clock runs for the whole of it: a hundred short saves in a row are one long one to whoever waits for the word
    const keeping = () => { if (town.state === 'new' || town.state === 'kept') say(town, 'keeping') }; let over = false
    void host.wait(SOON).then(() => { if (!over) keeping() })
    try { await saves(town, keeping) } finally { over = true }
  }
  async function saves(town: Open, keeping: () => void): Promise<void> {
    while (town.now && behind(town)) {
      const doc = town.now, { text, pictures } = pack(doc), { untouched } = town, made = untouched && town.rev === null
      let answered = false
      town.sent = checksum(text)
      if (town.state === 'new' || Object.keys(pictures).some((key) => !town.stored.has(key))) keeping()
      void host.wait(PATIENCE).then(() => { if (!answered) say(town, 'silent') })
      try {
        const r = await towns.put({ id: town.id, name: doc.name, changedAt: host.now(), untouched, doc: text, pictures: Object.keys(pictures) }, town.rev, pictures)
        const was = town.id
        answered = true; town.id = r.id; town.rev = r.rev; town.kept = doc; town.marked = untouched; town.sent = null; town.stored = new Set(Object.keys(pictures))
        if (town === open) remember(town)
        // (a made town that somebody edited before is there already: this is the same one once more, and not another tab's)
        if (made) void opened(town).then(prune); else if (r.copied) { const there = await towns.get(was).then((t) => !!t, () => true); if (town === open) hear.copied(there ? 'changed' : 'removed') }
      } catch (e) {
        answered = true; town.sent = null
        say(town, (e as { name?: unknown } | null)?.name === 'QuotaExceededError' ? 'full' : 'refused')
        if (!town.retry) { town.retry = true; void host.wait(AGAIN).then(() => { town.retry = false; if (town === open) start(town) }) }
        return
      }
    }
    say(town, 'kept'); if (town === open) forgetLeftover()
  }
  function start(town: Open) { if (!town.running && behind(town)) town.running = save(town).finally(() => { town.running = null }) }

  /** A made town that nobody edited is on the page again, also when the store had it already: it is the last one to go now. (A store that refuses only forgets that.) */
  const opened = (town: Open) => towns.opened(town.id, host.now()).catch(() => {})
  /** Removes the made towns that are one too many. Without an answer to which towns are open, none is removed. */
  async function prune(): Promise<void> {
    const everywhere = await host.openTown.everywhere(); if (!everywhere) return
    // (a store that refuses only keeps more than it has to)
    await towns.prune(UNEDITED, [...everywhere, open.id, ...wanted ? [wanted] : []]).catch(() => {})
  }

  /** Another town is on the page now. (A text that the last one left behind stays where it is.) */
  function take(town: Open) { open = town; wanted = null; left = false; slot = host.newId(); remember(open); say(open, town.state); if (town.untouched && town.rev !== null) void opened(town) }
  /** A town of the store, ready to be taken. Null when it is gone. */
  async function fetchKept(id: string): Promise<Found | null> {
    wanted = id; const found = await towns.get(id); if (!found) return null
    const got = unpack(found.town.doc, found.pictures, host.emptyFrame)
    return { ...got, take: () => take({ ...fresh(), untouched: found.town.untouched, marked: found.town.untouched, stored: new Set(Object.keys(found.pictures)), id, rev: found.town.rev, now: got.doc, kept: got.doc, state: 'kept' }) }
  }

  /** What earlier pages left behind goes into the store. Gives where each one went, newest first, and those that the store refused. */
  async function adopt() {
    const found = attempt(() => leftovers.list(), []).flatMap(({ key, text }) => { const l = attempt<unknown>(() => JSON.parse(text), null); return isLeftover(l) ? [{ key, l }] : [] }).sort((a, b) => b.l.at - a.l.at)
    const went: { from: string; to: string }[] = [], refused: { key: string; l: Leftover }[] = []
    // the oldest goes first, so that of two texts of one town the newer one lies on top
    for (const { key, l } of found.slice().reverse()) {
      try {
        const was = await towns.get(l.id)
        // the last save of that page may have arrived after it closed: then this text follows it, and is no second version
        const rev = was && l.sent && checksum(was.town.doc) === l.sent ? was.town.rev : l.rev
        const pictures = { ...was?.pictures, ...l.pictures }, names = [...l.text.matchAll(/"src":"picture:([0-9a-z]+-[0-9a-z]+)"/g)].map((m) => m[1])
        const r = await towns.put({ id: l.id, name: l.name, changedAt: l.at, untouched: l.untouched === true, doc: l.text, pictures: [...new Set(names)] }, rev, pictures)
        attempt(() => leftovers.remove(key), undefined); went.unshift({ from: l.id, to: r.id })
      } catch { refused.unshift({ key, l }) }
    }
    return { went, refused }
  }
  /** The town that this page should show. Nothing is taken yet, because the answer may come too late. `unread` is the first one that could not be opened. */
  async function find(): Promise<Found | null> {
    const mine = attempt(() => host.openTown.read(), null), { went, refused } = await adopt()
    const last = refused.find((q) => q.l.id === mine) ?? refused[0]
    if (last) {
      // the store refuses, so the town opens from what was left behind, and that text stays until the store has it
      const got = attempt(() => unpack(last.l.text, last.l.pictures, host.emptyFrame), null)
      if (got) return { ...got, take() { take({ ...fresh(), untouched: last.l.untouched === true, id: last.l.id, rev: last.l.rev, now: got.doc }); slot = last.key; left = true; start(open) } }
    }
    const all = await towns.list(), order = [went.find((q) => q.from === mine)?.to ?? mine, went[0]?.to, ...all.map((t) => t.id)]
    for (const id of new Set(order)) { if (!id) continue; const got = await fetchKept(id).catch((e: unknown) => { if ((e as Error | null)?.name !== 'TownFileError') throw e; unread ??= all.find((t) => t.id === id)?.name ?? ''; return null }); if (got) return got }
    return null
  }

  return {
    /** The town to show when the page opens, or null when there is none. The page then begins one of its own, and this never keeps the page waiting for long. */
    async start(): Promise<Opened | null> {
      let trouble: KeepState | null = null
      const got = await Promise.race([find().catch(() => { trouble = 'refused'; return null }), host.wait(PATIENCE).then(() => { trouble = 'silent'; return null })])
      if (got) got.take(); else if (trouble) say(open, trouble)
      return got
    },
    /** The name of the town that start() should have shown and could not open, or null. It is still in the store. */
    get unread() { return unread },
    /** A blank town, the sample or a file is on the page now. It is kept from its first edit. */
    begin() { take({ ...fresh(), state: ['refused', 'silent'].includes(open.state) ? open.state : 'new' }) },
    /** A town that the page made is on the page now, and it is kept at once. Its record is named after what is in it, so the same town made twice is kept once. */
    made(doc: TownDocument) { take({ ...fresh(), untouched: true, id: 'made_' + checksum(pack(doc).text), now: doc }); start(open) },
    /** The open town has changed: somebody edited it. */
    changed(doc: TownDocument) { open.now = doc; open.untouched = false; start(open) },
    async openKept(id: string): Promise<Opened | null> { const got = await fetchKept(id); got?.take(); return got },
    list: (): Promise<KeptTownInfo[]> => towns.list(),
    look: (id: string) => towns.get(id).then((t) => t && unpack(t.town.doc, t.pictures, host.emptyFrame).doc),
    /** A kept town as the text of a town file, also when this version cannot open it. Null when it is gone. */
    text: (id: string) => towns.get(id).then((t) => t && asFile(t.town.doc, t.pictures, host.emptyFrame)),
    remove: (id: string) => towns.remove(id),
    get openId() { return open.id },
    get state() { return open.state },
    /** Is what is on the page also in the store? */
    get safe() { return !behind(open) },
    /** Waits until the open town is in the store, but not for longer than the page's patience. Resolves true when it is. */
    async settled(): Promise<boolean> {
      const town = open; start(town)
      if (town.running) await Promise.race([town.running, host.wait(PATIENCE)])
      return !behind(town)
    },
    /** The page may close now. Leaves behind what the store has not answered for. Gives false when something would then be kept nowhere:
     *  the town, or a trace picture that does not fit beside it and that the store has not confirmed. */
    leaving(): boolean {
      // a town that the store may remove must still be there when this page is only loaded again
      if (open.untouched || open.marked) attempt(() => host.openTown.leaving(open.id), undefined)
      if (!open.now || !behind(open)) return true
      const { text, pictures } = pack(open.now), record: Leftover = { id: open.id, rev: open.rev, at: host.now(), name: open.now.name, text, pictures, sent: open.sent, untouched: open.untouched }
      // with its pictures if they fit in the small storage, or else with those that only this page has, and else without any
      const write = (some: Record<string, string>) => attempt(() => { leftovers.write(slot, JSON.stringify({ ...record, pictures: some })); left = true; return true }, false)
      const mine = Object.entries(pictures).filter(([key]) => !open.stored.has(key))
      return write(pictures) || write(Object.fromEntries(mine)) || (write({}) && !mine.length)
    },
  }
}
