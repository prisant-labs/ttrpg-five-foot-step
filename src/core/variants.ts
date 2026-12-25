import type { ObjectProps } from "./types";

/* ---- A colour or material for an object (#47) ----------------------------
   The DM picks the wood of a table, the colour of a banner or the material of a statue. The choice is saved as props.variant, only when it is not the
   default, so the format stays at version 2 and an older editor keeps it. A value that is not in the lists below is kept too, and drawn as the default.
   A choice never brings a drawing of its own: it puts other colours in place of some of the usual ones while the one drawing runs, on the map, in Walk
   and in Bird's-eye. To give another object a choice, add its row to VARIANTS.
   This file imports nothing but a type, so the Bird's-eye page can share it. */
/** One choice. paint: the new colours, each "#rrggbb", under the names of K in src/editor/sprites.ts; C in src/birdseye/data.ts has the same names, and the map calls woodD woodDk. The first choice of a list is the default: its id is "" and it has no paint. */
interface Variant { id: string; name: string; paint?: Record<string, string> }
/** The choices of one or more objects. id: the key under which the editor remembers what the next ones get. label: what the DM chooses, over the cards. */
interface VariantSet { id: string; label: string; list: Variant[] }

/* The choices of a list differ in how light they are, not only in hue, so that Parchment, which mutes colours, and a black and white printer still tell most of them apart. A name is one word, because the cards are small. */
const WOODS: VariantSet = { id: "wood", label: "Wood", list: [
  { id: "", name: "Oak" },
  { id: "pine", name: "Pine", paint: { wood: "#e2c283", woodD: "#b08a50" } },
  { id: "cherry", name: "Cherry", paint: { wood: "#8f3f2c", woodD: "#5e271c" } },
  { id: "ebony", name: "Ebony", paint: { wood: "#3d3738", woodD: "#262224" } },
] };
const VARIANTS: Record<string, VariantSet> = {
  table: WOODS,
  round_table: WOODS,
  banner: { id: "banner", label: "Colour", list: [
    { id: "", name: "Red" },
    { id: "blue", name: "Blue", paint: { red: "#2f5fb8" } },
    { id: "green", name: "Green", paint: { red: "#3f9a4e" } },
    { id: "yellow", name: "Yellow", paint: { red: "#ecc53f", gold: "#7a2f22" } },
    { id: "black", name: "Black", paint: { red: "#33323a" } },
    { id: "white", name: "White", paint: { red: "#efece4" } },
  ] },
  statue: { id: "statue", label: "Material", list: [
    { id: "", name: "Stone" },
    { id: "marble", name: "Marble", paint: { stone: "#e3e1db", stoneD: "#bcb8b0", sand: "#f6f4ee" } },
    { id: "bronze", name: "Bronze", paint: { stone: "#84592f", stoneD: "#5a3b1e", sand: "#b98342" } },
    { id: "obsidian", name: "Obsidian", paint: { stone: "#3a3947", stoneD: "#25242f", sand: "#4d4c5e" } },
  ] },
};

/** The choices of an object type, or null when it has none. */
const variantsOf = (typeId: string): VariantSet | null => (Object.hasOwn(VARIANTS, typeId) ? VARIANTS[typeId] : null);
/** The choice of an object as it is drawn, or null for the default. The saved value is untrusted: anything that is not in the object's own list counts as the default. */
function variantOf(o: { typeId: string; props?: Partial<ObjectProps> }): Variant | null {
  const id: unknown = o.props?.variant;
  return (typeof id === "string" && variantsOf(o.typeId)?.list.find((v) => v.paint && v.id === id)) || null;
}
/** Runs fn with a choice's colours in place of the usual ones of a drawing kit's colour table, and puts them back whatever happens. as: a colour in the table's own form. names: where the table calls a colour something else. */
function repaint<V>(table: Record<string, V>, v: Variant | null, as: (hex: string) => V, fn: () => void, names: Record<string, string> = {}): void {
  if (!v) { fn(); return; }
  const was = Object.assign({}, table);
  for (const [k, hex] of Object.entries(v.paint!)) { const name = names[k] || k; if (name in table) table[name] = as(hex); }
  try { fn(); } finally { Object.assign(table, was); }
}

export { VARIANTS, repaint, variantOf, variantsOf };
export type { Variant };
