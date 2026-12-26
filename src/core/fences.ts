import type { Edge } from "./types";

/* ---- Fences, railings and hedges (#55) ----------------------------------
   A low barrier on the line between two squares. It is saved as a window edge whose variant is one of the ids below, because a fence follows the
   rules of a window everywhere: nobody walks through it, and sight and light pass. Editors from before it keep the variant and draw a plain window.
   This file imports nothing but a type, so the Bird's-eye page can share it. */
/** The kinds of fence, by the edge's variant, with the name people read. */
const FENCES: Record<string, string> = { fence: "Wooden fence", railing: "Iron railing", hedge: "Hedge" };
const isFence = (e: Pick<Edge, "type" | "variant"> | null | undefined): boolean => !!e && e.type === "window" && !!e.variant && Object.hasOwn(FENCES, e.variant);

/** The gates of a fence: a door edge with one of these variants. It opens, closes and locks as any door does, and stands as low and as free as a fence. */
const GATES: Record<string, string> = { gate: "Wooden gate", iron_gate: "Iron gate" };
const isGate = (e: Pick<Edge, "type" | "variant"> | null | undefined): boolean => !!e && e.type === "door" && !!e.variant && Object.hasOwn(GATES, e.variant);
/** The gate for a kind of fence: iron in a railing, wooden in a wooden fence, in a hedge and where no fence is. */
const gateFor = (fence: string | null | undefined): string => (fence === "railing" ? "iron_gate" : "gate");
/** A fence or a gate: it stands low and free, so no wall is on this edge and everyone sees over it. */
const isLow = (e: Pick<Edge, "type" | "variant"> | null | undefined): boolean => isFence(e) || isGate(e);
/** The name of a fence or a gate, and "" for any other edge, also for one whose variant is a word that every object knows, such as "constructor". */
const lowName = (e: Pick<Edge, "type" | "variant"> | null | undefined): string => (isLow(e) ? FENCES[e!.variant!] || GATES[e!.variant!] : "");

/** One solid piece of a fence: x and y on the map in squares, z up from the floor as a share of a wall's height. up: an upright piece, whose grain runs up. */
interface FenceBox { kind: string; x0: number; y0: number; x1: number; y1: number; z0: number; z1: number; up: boolean; /** The edge of the gate that this is a piece of the leaf of. */ gate?: LowEdge }
type LowEdge = Pick<Edge, "x" | "y" | "side" | "type" | "variant" | "state">;

/** Half the thickness of a hedge, in squares. */
const HEDGE = 0.15;
/** A gate's leaf runs from GATE_AT to 1 - GATE_AT along its edge, and turns on its first end, as the leaf of every other door on the map does. */
const GATE_AT = 0.12;
/** The pieces of a closed gate's leaf, as [from, to, half its thickness, bottom, top, upright]: along the edge in squares, up as a share of a wall's height. Bird's-eye makes its one model of a leaf from them. */
function gateLeaf(iron: boolean): [number, number, number, number, number, boolean][] {
  const a = GATE_AT, b = 1 - a, out: [number, number, number, number, number, boolean][] = [];
  if (iron) { for (const z of [0.05, 0.4]) out.push([a, b, 0.02, z, z + 0.035, false]); for (let i = 0; i < 7; i++) { const x = a + 0.02 + i * 0.12, h = i % 6 ? 0.012 : 0.022; out.push([x - h, x + h, h, 0.03, i % 6 ? 0.47 : 0.45, true]); } }
  else { for (const z of [0.09, 0.32]) out.push([a, b, 0.018, z, z + 0.06, false]); for (let i = 0; i < 5; i++) out.push([a + i * 0.165, a + i * 0.165 + 0.1, 0.03, 0.03, 0.43, true]); }
  return out;
}
/** The solid pieces of every fence and gate among these edges, for the two 3D views. Fences that meet share one post at the corner of the squares, and where hedges meet at
    a corner the north one fills it, so no piece stands twice in one place. Where a wall touches the corner there is no post, or it would show on the wall's other side. The tallest piece stays well under the eye of a walker (0.61 of a wall). */
function fenceBoxes(edges: Iterable<LowEdge>): FenceBox[] {
  const out: FenceBox[] = [], list = [], posts = new Set<string>(), hedges = new Set<string>(), walled = new Set<string>();
  for (const e of edges) if (isLow(e)) list.push(e); else walled.add(e.x + "," + e.y).add(e.side === "n" ? e.x + 1 + "," + e.y : e.x + "," + (e.y + 1));
  for (const e of list) if (e.variant === "hedge") hedges.add(e.x + "," + e.y + e.side);
  list.sort((a, b) => Number(isGate(b)) - Number(isGate(a))); // a gate's posts are the stouter ones, so they take their corners first
  const taken = new Set<string>();
  for (const e of list) {
    const n = e.side === "n", kind = e.variant!;
    /** A piece from a to b along the edge, half as thick as half says on either side of its line. */
    const piece = (a: number, b: number, half: number, z0: number, z1: number, up = false) => out.push(n ? { kind, x0: e.x + a, y0: e.y - half, x1: e.x + b, y1: e.y + half, z0, z1, up } : { kind, x0: e.x - half, y0: e.y + a, x1: e.x + half, y1: e.y + b, z0, z1, up });
    if (kind === "hedge") {
      const reach = [0, 1].map((end) => { // how far the hedge goes past the corner of the squares at this end
        const x = e.x + (n ? end : 0), y = e.y + (n ? 0 : end);
        const across = n ? hedges.has(x + "," + y + "w") || hedges.has(x + "," + (y - 1) + "w") : hedges.has(x + "," + y + "n") || hedges.has(x - 1 + "," + y + "n");
        return !across || walled.has(x + "," + y) ? 0 : !n ? -HEDGE : hedges.has(e.x + (end ? 1 : -1) + "," + e.y + "n") ? 0 : HEDGE;
      });
      piece(-reach[0], 1 + reach[1], HEDGE, 0, 0.45);
      continue;
    }
    if (isGate(e)) {
      const iron = e.variant === "iron_gate", look = iron ? "railing" : "fence", open = e.state === "open";
      for (const end of [0, 1]) {
        const at = (e.x + (n ? end : 0)) + "," + (e.y + (n ? 0 : end)), h = iron ? 0.045 : 0.07;
        if (walled.has(at) || taken.has(at)) continue;
        taken.add(at); piece(end - h, end + h, h, 0, 0.505, true); out[out.length - 1].kind = look;
      }
      const put = (kind: string, u0: number, u1: number, v0: number, v1: number, z0: number, z1: number, up: boolean) => out.push(n ? { kind, x0: e.x + u0, x1: e.x + u1, y0: e.y + v0, y1: e.y + v1, z0, z1, up, gate: e } : { kind, x0: e.x - v1, x1: e.x - v0, y0: e.y + u0, y1: e.y + u1, z0, z1, up, gate: e });
      for (const [a, b, h, z0, z1, up] of gateLeaf(iron)) { // open, the leaf stands a quarter turn round its first end: south of a north edge, west of a west one, as on the map
        const [u0, u1, v0, v1] = open ? [GATE_AT - h, GATE_AT + h, a - GATE_AT, b - GATE_AT] : [a, b, -h, h];
        put(look, u0, u1, v0, v1, z0, z1, up);
      }
      if (e.state === "locked") put("lock", 0.42, 0.58, -0.05, 0.05, 0.22, 0.32, false);
      continue;
    }
    const wood = kind === "fence";
    for (const end of [0, 1]) {
      const at = (e.x + (n ? end : 0)) + "," + (e.y + (n ? 0 : end));
      if (posts.has(kind + at) || walled.has(at) || taken.has(at)) continue;
      posts.add(kind + at); if (wood) piece(end - 0.05, end + 0.05, 0.05, 0, 0.47, true); else piece(end - 0.03, end + 0.03, 0.03, 0, 0.48, true);
    }
    if (wood) for (const z of [0.1, 0.23, 0.36]) piece(0, 1, 0.02, z, z + 0.06);
    else {
      piece(0, 1, 0.022, 0.42, 0.45); piece(0, 1, 0.015, 0.05, 0.075);
      for (let i = 1; i < 8; i++) piece(i / 8 - 0.012, i / 8 + 0.012, 0.012, 0.075, 0.42, true);
    }
  }
  return out;
}

export { FENCES, fenceBoxes, GATE_AT, gateFor, GATES, gateLeaf, isFence, isGate, isLow, lowName };
