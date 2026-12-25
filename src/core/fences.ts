import type { Edge } from "./types";

/* ---- Fences, railings and hedges (#55) ----------------------------------
   A low barrier on the line between two squares. It is saved as a window edge whose variant is one of the ids below, because a fence follows the
   rules of a window everywhere: nobody walks through it, and sight and light pass. Editors from before it keep the variant and draw a plain window.
   This file imports nothing but a type, so the Bird's-eye page can share it. */
/** The kinds of fence, by the edge's variant, with the name people read. */
const FENCES: Record<string, string> = { fence: "Wooden fence", railing: "Iron railing", hedge: "Hedge" };
const isFence = (e: Pick<Edge, "type" | "variant"> | null | undefined): boolean => !!e && e.type === "window" && !!e.variant && Object.hasOwn(FENCES, e.variant);

/** One solid piece of a fence: x and y on the map in squares, z up from the floor as a share of a wall's height. up: an upright piece, whose grain runs up. */
interface FenceBox { kind: string; x0: number; y0: number; x1: number; y1: number; z0: number; z1: number; up: boolean }

/** Half the thickness of a hedge, in squares. */
const HEDGE = 0.15;
/** The solid pieces of every fence among these edges, for the two 3D views. Fences that meet share one post at the corner of the squares, and where hedges meet at
    a corner the north one fills it, so no piece stands twice in one place. Where a wall touches the corner there is no post, or it would show on the wall's other side. The tallest piece stays well under the eye of a walker (0.61 of a wall). */
function fenceBoxes(edges: Iterable<Pick<Edge, "x" | "y" | "side" | "type" | "variant">>): FenceBox[] {
  const out: FenceBox[] = [], list = [], posts = new Set<string>(), hedges = new Set<string>(), walled = new Set<string>();
  for (const e of edges) if (isFence(e)) list.push(e); else walled.add(e.x + "," + e.y).add(e.side === "n" ? e.x + 1 + "," + e.y : e.x + "," + (e.y + 1));
  for (const e of list) if (e.variant === "hedge") hedges.add(e.x + "," + e.y + e.side);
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
    const wood = kind === "fence";
    for (const end of [0, 1]) {
      const at = (e.x + (n ? end : 0)) + "," + (e.y + (n ? 0 : end));
      if (posts.has(kind + at) || walled.has(at)) continue;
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

export { FENCES, fenceBoxes, isFence };
export type { FenceBox };
