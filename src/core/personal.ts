import { pieceIsEmpty, turnPiece, type Piece } from "./area";
import { Library } from "./library";
import { canonical, clone, EDGE_TYPES, edgeKey, effSize, isConnector, LIBRARY_KIND, makeEdge, uid } from "./model";
import type { Cell, Edge, MapObject, Prebuilt } from "./types";

/* ======================================================================
   SECTION: PERSONAL (the DM's own prebuilts)
   A personal prebuilt is a piece (area.ts) with a name and a group. A library
   of them is a plain value: every function gives back a new one and changes
   nothing. Where it is kept is the caller's business.

   The stored form is described in docs/SCHEMA.md ("Personal prebuilts"). It is
   not a map, so SCHEMA_VERSION does not cover it: the library and each
   prebuilt carry a format number of their own.

   Text from a browser or a file is not trusted. readLibrary never throws. It
   gives back every prebuilt it can read, and says in plain words what is wrong
   with the others. Those stay in `unread` and are written back as they came,
   so an older editor does not destroy what a newer one saved. One kind cannot
   be written back: lists inside lists, deeper than DEEPEST. Its problem has
   kept = false, so that the caller can warn the DM before the next write.

   Text that is pasted for an area comes in through readPiece, and no other way:
   area.ts trusts the piece it is given.
   ====================================================================== */

/** A prebuilt the DM saved. Its size is the piece's w and h. */
interface PersonalPrebuilt extends Piece { id: string; name: string; group: string }
/** unread: stored prebuilts that this version cannot read, as they were found. */
interface PersonalLibrary { prebuilts: PersonalPrebuilt[]; unread: unknown[] }
/** What a change gives back. When it is refused, the library is as it was, and reason is a sentence for the DM. */
type Refused = { ok: false; reason: string };
type Changed = { ok: true; library: PersonalLibrary } | Refused;
/** A value from outside: every field may be missing or of the wrong type, and the code checks each one before it uses it. */
type LooseStored = any;

const PERSONAL_FORMAT = 1;
const LIBRARY_FORMAT = 1;
/** The group for the DM's own prebuilts, beside the built-in groups. */
const PERSONAL_GROUP = "My prebuilts";
/** The most squares along one side of a saved prebuilt. */
const PERSONAL_MAX_SIDE = 100;
/** The most characters a stored library may have. A browser gives a site about 5 million, and the open map needs its share. Never lower it: a library that is over the limit is not read. */
const LIBRARY_MAX_CHARS = 1_000_000;
/** What is still read. A library can grow without a change by the DM, when a version adds to every object. One that was nearly full must still open then, and so must what is left of it after a prebuilt is removed. */
const READ_MAX_CHARS = 2 * LIBRARY_MAX_CHARS;
/** The most characters that the floor squares of one prebuilt may take in a map. A stored floor is written once for all its squares, but a map writes it for each one: without this limit, a small file with a
    long note makes a map too large to save. 100 by 100 squares with 100 characters of note on each stay under it. It may be raised, never lowered: a prebuilt over the limit is not read. */
const PERSONAL_MAX_FLOOR_TEXT = 2_000_000;
/** The most prebuilts that a file may hold, and that the library may grow to, so that a file of the whole library can be added again. The picker draws a picture of each one, and thousands of tiny
    ones fit under the limit on the text. A stored library with more, which v0.8.0 could make, is still read, but a file of all of it cannot be added: Save all to a file says so. It may be raised, never lowered. */
const LIBRARY_MAX_COUNT = 1000;
const NAME_MAX = 80;
const OVERHANG = 20; // canonical() keeps an object's sides to 20 squares, so none sticks out further than this
const DEEPEST = 100; // lists inside lists: anything deeper could overflow the stack when it is written again

const emptyLibrary = (): PersonalLibrary => ({ prebuilts: [], unread: [] });
const refuse = (reason: string): Refused => ({ ok: false, reason });
const short = (s: string, max: number): string => [...s].slice(0, max).join("").trim(); // by whole characters, so that no emoji is cut in half
const UNSEEN = /(?![\s\u200c\u200d])[\p{Cc}\p{Cf}]/gu; // control and format characters. The two joiners stay, because some scripts and emoji need them.
const SEEN = /[^\s\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/u;
/** A name on one line, or "" when nobody could see it. */
function cleanName(name: unknown): string {
  const s = typeof name === "string" ? short(name.replace(UNSEEN, "").replace(/\s+/g, " ").trim(), NAME_MAX) : "";
  return SEEN.test(s) ? s : "";
}
const isInt = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const isRecord = (v: unknown): boolean => !!v && typeof v === "object" && !Array.isArray(v);
const isMap = (v: LooseStored): boolean => "levels" in v || "level" in v || "schemaVersion" in v;
const tooDeep = (v: unknown, left = DEEPEST): boolean => !!v && typeof v === "object" && (!left || Object.values(v).some((x) => tooDeep(x, left - 1)));
const freshId = (): string => uid("my");
/** A name without the numbers that joinLibraries puts after it, and short enough to get one. The root of "root (2)" is always the root again. */
const unnumbered = (name: string): string => name.replace(/(?: \(\d+\))+$/, "").trim();
const rootOf = (name: string): string => unnumbered(short(unnumbered(name), NAME_MAX - 8));

/** The stored form. Most squares of a room are alike, so each kind of floor is written once and the squares name it by number. A plain floor takes about a thirtieth of the text that way. */
function pack(p: PersonalPrebuilt): unknown {
  const floors: Cell[] = [], numbers = new Map<string, number>(), texts = new Map<string, number>();
  const textNo = (s: string): number => { let n = texts.get(s); if (n === undefined) texts.set(s, n = texts.size); return n; }; // a long note is not copied into the key of every square
  const cells = p.cells.map((row) => row.map((c) => {
    if (!c) return null;
    const k = [textNo(c.terrainId), textNo(c.note), c.passable, c.difficult].join();
    if (!numbers.has(k)) numbers.set(k, floors.push(c) - 1);
    return numbers.get(k)!;
  }));
  return { format: PERSONAL_FORMAT, id: p.id, name: p.name, group: p.group, w: p.w, h: p.h, floors, cells, edges: p.edges, objects: p.objects };
}

/** Reads one stored prebuilt. Never throws. An unknown floor, object or window type is kept, as in a map (docs/SCHEMA.md, rule 6). */
function readPersonal(raw: unknown): { ok: true; prebuilt: PersonalPrebuilt } | Refused {
  try { return check(raw); } catch (e) { return refuse("It is damaged and cannot be read."); }
}
function check(s: LooseStored): { ok: true; prebuilt: PersonalPrebuilt } | Refused {
  if (!isRecord(s)) return refuse("It is not a prebuilt.");
  if (isMap(s)) return refuse("It is a map, not a prebuilt.");
  if (!isInt(s.format, 1, Infinity)) return refuse("It is not a prebuilt, or its version number is damaged.");
  if (s.format > PERSONAL_FORMAT) return refuse("It was saved by a newer version of the editor.");
  if (tooDeep(s)) return refuse("It is damaged and cannot be read.");
  const name = cleanName(s.name), { w, h } = s;
  if (!name) return refuse("It has no name.");
  if (!isInt(w, 1, Infinity) || !isInt(h, 1, Infinity)) return refuse("Its size is missing or damaged.");
  if (w > PERSONAL_MAX_SIDE || h > PERSONAL_MAX_SIDE) return refuse("It is " + w + " by " + h + " squares. A prebuilt can have " + PERSONAL_MAX_SIDE + " by " + PERSONAL_MAX_SIDE + " at most.");

  if (!Array.isArray(s.floors) || !Array.isArray(s.cells) || s.cells.length !== h || !s.cells.every((row: unknown) => Array.isArray(row) && row.length === w)) return refuse("Its floor does not match its size.");
  const floors: Cell[] = [], sizes: number[] = [];
  for (const f of s.floors) {
    if (!isRecord(f) || typeof f.terrainId !== "string" || !f.terrainId || f.terrainId in Object.prototype || typeof f.passable !== "boolean" || typeof f.difficult !== "boolean" || typeof f.note !== "string") return refuse("Its floor is damaged."); // a drawing table would answer to a name that every object has, such as "constructor"
    floors.push({ terrainId: f.terrainId, passable: f.passable, difficult: f.difficult, note: f.note });
    sizes.push(JSON.stringify(floors[floors.length - 1]).length);
  }
  const cells: (Cell | null)[][] = [];
  let size = 0;
  for (const row of s.cells) {
    if (!row.every((n: unknown) => n === null || isInt(n, 0, floors.length - 1))) return refuse("Its floor is damaged.");
    for (const n of row) if (n !== null) size += sizes[n];
    if (size > PERSONAL_MAX_FLOOR_TEXT) return refuse("The names and notes of its floor squares are too much text for a map.");
    cells.push(row.map((n: number | null) => (n === null ? null : Object.assign({}, floors[n]))));
  }

  const edges = new Map<string, Edge>();
  for (const e of Array.isArray(s.edges) ? s.edges : [null]) {
    if (!isRecord(e) || !EDGE_TYPES.includes(e.type) || !(e.side === "n" ? isInt(e.x, 0, w - 1) && isInt(e.y, 0, h) : e.side === "w" && isInt(e.x, 0, w) && isInt(e.y, 0, h - 1))) return refuse("A wall, door or window in it is damaged or lies outside it.");
    const k = edgeKey(e.x, e.y, e.side);
    if (edges.has(k)) return refuse("It has two walls, doors or windows in one place.");
    edges.set(k, makeEdge(e.x, e.y, e.side, e.type, e.state, typeof e.variant === "string" ? e.variant : null));
  }

  for (const o of Array.isArray(s.objects) ? s.objects : [null]) {
    if (!isRecord(o) || typeof o.typeId !== "string" || !o.typeId || o.typeId in Object.prototype || ![0, 90, 180, 270].includes(o.rotation) || !isInt(o.w, 1, OVERHANG) || !isInt(o.h, 1, OVERHANG) || !isRecord(o.props)) return refuse("An object in it is damaged.");
    const [ow, oh] = effSize(o);
    if (!isInt(o.x, 1 - ow, w - 1) || !isInt(o.y, 1 - oh, h - 1)) return refuse("An object lies outside it.");
    if (isConnector(o) || o.props.linkedObjectId || o.props.linkedLevelId) return refuse("It holds stairs or another way between levels, which would lead nowhere.");
  }
  // The loader of maps puts the props in order. The margin keeps it from moving an object that sticks out.
  // The library keeps only its own format's fields, even when the map loader understands more.
  const at = ({ id, typeId, x, y, rotation, w, h, props }: MapObject, d: number) => ({ id, typeId, x: x + d, y: y + d, rotation, w, h, props });
  const { objects } = canonical({ levels: [{ width: w + 2 * OVERHANG, height: h + 2 * OVERHANG, objects: s.objects.map((o: MapObject) => at(o, OVERHANG)) }] }).levels[0];

  const prebuilt: PersonalPrebuilt = {
    id: typeof s.id === "string" && /^my_[a-z0-9]{1,20}$/.test(s.id) ? s.id : freshId(), // never the id of a built-in prebuilt
    name, group: cleanName(s.group) || PERSONAL_GROUP, w, h, cells, edges: [...edges.values()], objects: objects.map((o) => { const { id: _, ...q } = at(o, -OVERHANG); return q; }),
  };
  return pieceIsEmpty(prebuilt) ? refuse("It is empty.") : { ok: true, prebuilt };
}

/** A prebuilt from a piece. It goes through the same check as a stored one, so whatever is saved can be read again. Never throws. */
function makePersonal(piece: Piece, name: string, group?: string): { ok: true; prebuilt: PersonalPrebuilt } | Refused {
  let raw: unknown;
  try {
    const { w, h, cells, edges, objects } = piece;
    raw = clone(pack({ id: freshId(), name, group: personalGroups().includes(group!) ? group! : PERSONAL_GROUP, w, h, cells, edges, objects }));
  } catch (e) { return refuse("It is damaged and cannot be read."); }
  return readPersonal(raw);
}

/* ---- the library ---- */
/** The groups a personal prebuilt can go in, in the picker's order. */
const personalGroups = (): string[] => [...Library.GROUPS, PERSONAL_GROUP];
/** The library as text: what the browser keeps, and what a library file holds. */
const writeLibrary = (lib: PersonalLibrary): string => JSON.stringify({ kind: LIBRARY_KIND, format: LIBRARY_FORMAT, prebuilts: [...lib.prebuilts.map(pack), ...lib.unread] });
/** A prebuilt that readLibrary could not read: its name when it has one, its place in the list from 1, why, and whether the next write keeps it. */
interface Problem { name: string; place: number; reason: string; kept: boolean }
type LibraryRead = { ok: true; library: PersonalLibrary; problems: Problem[] } | Refused;
const IS_MAP = "This is a map, not a library of prebuilts. To open it, choose File, then Open.";
/** Reads a library. Never throws. When the whole text is refused, the caller must not write an empty library over it. most: how many prebuilts it may hold, for one that comes from outside. */
function readLibrary(text: string, most = Infinity): LibraryRead {
  if (typeof text !== "string") return refuse("This is not a library of prebuilts.");
  if (text.length > READ_MAX_CHARS) return refuse(/^\s*\{\s*"schemaVersion"/.test(text) ? IS_MAP : tooLarge("This", READ_MAX_CHARS)); // a map of a few large levels is longer than a library may be
  let s: LooseStored;
  try { s = JSON.parse(text); } catch (e) { return refuse("This is not a library of prebuilts, or its text is damaged."); }
  if (!isRecord(s)) return refuse("This is not a library of prebuilts.");
  if (s.kind !== LIBRARY_KIND) return refuse(isMap(s) ? IS_MAP : "This is not a library of prebuilts.");
  if (!isInt(s.format, 1, Infinity) || !Array.isArray(s.prebuilts)) return refuse("This library of prebuilts is damaged.");
  if (s.format > LIBRARY_FORMAT) return refuse("This library was saved by a newer version of the editor.");
  if (s.prebuilts.length > most) return refuse("It holds " + s.prebuilts.length.toLocaleString("en-US") + " prebuilts, and a file can have " + most.toLocaleString("en-US") + " at most.");
  const library = emptyLibrary(), problems: Problem[] = [], ids = new Set<string>();
  s.prebuilts.forEach((raw: LooseStored, i: number) => {
    const r = readPersonal(raw);
    if (r.ok) { library.prebuilts.push(ids.has(r.prebuilt.id) ? Object.assign(r.prebuilt, { id: freshId() }) : r.prebuilt); ids.add(r.prebuilt.id); return; }
    const kept = !tooDeep(raw);
    if (kept) library.unread.push(raw);
    problems.push({ name: isRecord(raw) ? cleanName(raw.name) : "", place: i + 1, reason: r.reason, kept });
  });
  if (writeLibrary(library).length > READ_MAX_CHARS) return refuse(tooLarge("This", READ_MAX_CHARS)); // objects without props grow when they are read
  return { ok: true, library, problems };
}

/** Whether a text is a library, damaged or not, so that it never goes the way of a map. writeLibrary puts the mark first. A text with the mark further on is parsed to see whose mark it is,
    but not one that is longer than a library may be: parsing that would freeze the page, and readLibrary refuses it by its length. */
function isLibraryText(text: string): boolean {
  const mark = '"kind"\\s*:\\s*"' + LIBRARY_KIND + '"';
  if (new RegExp("^\\s*\\{\\s*" + mark).test(text)) return true;
  if (!new RegExp(mark).test(text)) return false;
  if (text.length > READ_MAX_CHARS) return true;
  try { return JSON.parse(text)?.kind === LIBRARY_KIND; } catch (e) { return false; }
}
/** Reads a prebuilts file, which anyone may have written. As readLibrary, but it also refuses more prebuilts than a file may bring, and a file that has none to give. */
function readLibraryFile(text: string): LibraryRead {
  const r = readLibrary(text, LIBRARY_MAX_COUNT);
  if (!r.ok || r.library.prebuilts.length) return r;
  const n = r.problems.length;
  return refuse(!n ? "There are no prebuilts in this file." : n === 1 ? "The prebuilt in this file cannot be read. " + r.problems[0].reason : "None of the " + n.toLocaleString("en-US") + " prebuilts in this file can be read.");
}

/** An area from text that anyone may have put on the clipboard: a library with one prebuilt, as writeLibrary writes it. The only safe way from pasted text to stampArea. Never throws. */
function readPiece(text: string): { ok: true; piece: Piece } | Refused {
  const r = readLibrary(text);
  if (!r.ok) return r;
  const { library: { prebuilts }, problems } = r;
  if (prebuilts.length + problems.length > 1) return refuse("This text holds more than one prebuilt. Add them to your library instead.");
  if (!prebuilts.length) return refuse(problems.length ? problems[0].reason : "There is no prebuilt in this text.");
  const { w, h, cells, edges, objects } = prebuilts[0];
  return { ok: true, piece: { w, h, cells, edges, objects } };
}

const tooLarge = (which: string, max: number): string => which + " library is too large. It can have " + max.toLocaleString("en-US") + " characters at most.";
const FULL = "Your library of prebuilts is full. Remove some prebuilts, then try again.";
const fits = (library: PersonalLibrary): Changed => (writeLibrary(library).length <= LIBRARY_MAX_CHARS ? { ok: true, library } : refuse(FULL));
/** Adds a prebuilt at the end. It gets a new id when the library already has its id. */
function addPersonal(lib: PersonalLibrary, p: PersonalPrebuilt): Changed {
  if (lib.prebuilts.length + lib.unread.length >= LIBRARY_MAX_COUNT) return refuse(FULL);
  const own = lib.prebuilts.some((q) => q.id === p.id) ? Object.assign({}, p, { id: freshId() }) : p;
  return fits({ prebuilts: [...lib.prebuilts, own], unread: lib.unread });
}
/** Gives a prebuilt another name, and another group when one is given. */
function renamePersonal(lib: PersonalLibrary, id: string, name: string, group?: string): Changed {
  const next = cleanName(name);
  if (!next) return refuse("A prebuilt needs a name.");
  if (!lib.prebuilts.some((p) => p.id === id)) return refuse("This prebuilt is no longer in your library.");
  return fits({ prebuilts: lib.prebuilts.map((p) => (p.id === id ? Object.assign({}, p, { name: next, group: personalGroups().includes(group!) ? group! : p.group }) : p)), unread: lib.unread });
}
const removePersonal = (lib: PersonalLibrary, id: string): PersonalLibrary => ({ prebuilts: lib.prebuilts.filter((p) => p.id !== id), unread: lib.unread });
/** Lets go of a stored prebuilt that this version cannot read. at = its place in lib.unread, from 0. The problems of readLibrary with kept = true are in the same order. */
const removeUnread = (lib: PersonalLibrary, at: number): PersonalLibrary => ({ prebuilts: lib.prebuilts, unread: lib.unread.filter((_, i) => i !== at) });
/** The library as the picker shows it: the groups that hold something, each by name. A group this version does not know keeps its name in the store and is shown in My prebuilts. */
function listPersonal(lib: PersonalLibrary): { group: string; prebuilts: PersonalPrebuilt[] }[] {
  const groups = personalGroups(), shown = (p: PersonalPrebuilt) => (groups.includes(p.group) ? p.group : PERSONAL_GROUP);
  return groups.map((group) => ({ group, prebuilts: lib.prebuilts.filter((p) => shown(p) === group).sort((a, b) => a.name.localeCompare(b.name)) })).filter((g) => g.prebuilts.length);
}
type Joined = { ok: true; library: PersonalLibrary; added: number; same: number; left: number; renamed: { from: string; to: string }[] };
/** Adds the prebuilts of another library, such as one from a file, to the DM's own, at the end. Nothing of the DM's changes. A prebuilt the
    library has already, the same in everything but its id, is counted in `same` and not added twice. A number after either name does not count, because a join puts it there: "Tavern" may have come as
    "Tavern (2)" the last time, here or in the other library. Another prebuilt under a name in use comes as "Tavern (2)".
    One that no longer fits is counted in `left`, and a smaller one behind it can still come. It is refused only when some should come and none fits.
    What the other library could not read does not come. */
function joinLibraries(mine: PersonalLibrary, other: PersonalLibrary): Joined | Refused {
  const prebuilts = mine.prebuilts.slice(), renamed: { from: string; to: string }[] = [], fold = (s: string) => s.toLowerCase();
  const text = (p: PersonalPrebuilt) => JSON.stringify(pack(Object.assign({}, p, { id: "", name: "" })));
  const ids = new Set(prebuilts.map((p) => p.id)), names = new Set(prebuilts.map((p) => fold(p.name)));
  const key = (name: string, t: string) => name + "\n" + t, had = new Set(prebuilts.map((p) => key(rootOf(p.name), text(p)))), came = new Set<string>(); // what the DM's library holds, and what has come from the other one
  const sizeOf = (p: PersonalPrebuilt) => JSON.stringify(pack(p)).length + 1; // and the comma before it
  let same = 0, left = 0, size = writeLibrary(mine).length;
  for (const p of other.prebuilts) {
    const t = text(p), root = rootOf(p.name);
    if (came.has(key(p.name, t)) || had.has(key(root, t))) { same++; continue; }
    let name = p.name;
    for (let n = 2; names.has(fold(name)); n++) name = root + " (" + n + ")";
    const own = Object.assign({}, p, { name, id: ids.has(p.id) ? freshId() : p.id }), more = sizeOf(own);
    if (size + more > LIBRARY_MAX_CHARS || prebuilts.length + mine.unread.length >= LIBRARY_MAX_COUNT) { left++; continue; }
    if (name !== p.name) renamed.push({ from: p.name, to: name });
    size += more; came.add(key(p.name, t)); prebuilts.push(own); ids.add(own.id); names.add(fold(name));
  }
  const added = prebuilts.length - mine.prebuilts.length;
  if (added || !left) return { ok: true, library: { prebuilts, unread: mine.unread }, added, same, left, renamed };
  return refuse(other.prebuilts.some((p) => sizeOf(p) + writeLibrary(emptyLibrary()).length <= LIBRARY_MAX_CHARS) ? FULL : tooLarge("The other", LIBRARY_MAX_CHARS)); // no room that the DM makes would help
}

/* ---- the picker and the stamp ---- */
/** A prebuilt as Library.get gives it. piece is there for a personal one: stamp that with stampArea, because cells hold only floor ids, without notes. */
type AnyPrebuilt = Prebuilt & { piece?: Piece };
const built = new WeakMap<PersonalPrebuilt, AnyPrebuilt[]>(); // by the prebuilt itself, not its id, so a renamed or replaced one is built afresh
/** Library.get for both kinds: a built-in prebuilt first, then a personal one. rot = quarter turns. */
function findPrebuilt(lib: PersonalLibrary, id: string, rot = 0, ground?: string): AnyPrebuilt | null {
  if (Object.prototype.hasOwnProperty.call(Library.BY_ID, id)) return Library.get(id, rot, ground);
  const p = lib.prebuilts.find((q) => q.id === id);
  if (!p) return null;
  let turns = built.get(p);
  if (!turns) built.set(p, turns = []);
  rot = ((rot % 4) + 4) % 4;
  if (!turns[rot]) {
    let piece: Piece = p; for (let i = 0; i < rot; i++) piece = turnPiece(piece);
    turns[rot] = { id, name: p.name, w: piece.w, h: piece.h, cells: piece.cells.map((row) => row.map((c) => c && c.terrainId)), edges: piece.edges, objects: piece.objects.map((o) => Object.assign({ id: "" }, o)), piece };
  }
  return turns[rot];
}

export { addPersonal, emptyLibrary, findPrebuilt, isLibraryText, joinLibraries, LIBRARY_MAX_CHARS, LIBRARY_MAX_COUNT, listPersonal, makePersonal, PERSONAL_GROUP, PERSONAL_MAX_FLOOR_TEXT, PERSONAL_MAX_SIDE, personalGroups, readLibrary, readLibraryFile, readPersonal, readPiece, removePersonal, removeUnread, renamePersonal, writeLibrary };
export type { Joined, PersonalLibrary, PersonalPrebuilt };
