// Where the pieces of wall end at a joint (issue #179). No page and no WebGL, so tests/birdseye-walls.test.ts can load it.
// Part of the Bird's-eye page (src/birdseye/).
import { T } from "./data.js";
import { patchChunk, beginPatch } from "./shaderpatch.js";

/* A wall is a box along a cell edge, T thick. Every box used to reach T / 2 past both of its corners, so at a joint two or more boxes had faces in exactly the same plane with different parts of the wall's picture on them.
   Which one a pixel showed was down to rounding, and it changed with every small step of the zoom. No near plane can tell such faces apart. Now each point of a joint belongs to one box: of two walls in a line
   the one that ends there holds the joint and the next one starts at its face, a wall that runs into the two of them stops at their face, and at a corner the wall along x (side "n") holds it. */
/** One end of an edge's wall, at the start (its lower x or y) or the other end. past: how far it reaches past the grid corner there, T / 2 or, where it stops at another wall's face, -T / 2. face: 0, or, at a corner it holds, which end of
    the wall picture (1 the left, 2 the right) its end face shows, so that the face carries on the picture of the other wall. Every edge in the map stands as a wall, also a door's or a window's. */
export function wallEnd(edges: Map<string, unknown>, e: { x: number; y: number; side: string }, start: boolean) {
  const n = e.side === "n", x = e.x + +(n && !start), y = e.y + +(!n && !start), up = edges.has(x + "," + (y - 1) + ",w"), down = edges.has(x + "," + y + ",w");
  const row = +edges.has(x - 1 + "," + y + ",n") + +edges.has(x + "," + y + ",n"), col = +up + +down, own = n ? row : col, other = n ? col : row;
  const holds = own === 2 && (n || other < 2) ? !start : n ? other < 2 : other === 0;
  return { past: holds ? T / 2 : -T / 2, face: n && row === 1 && col === 1 ? (up === start ? 2 : 1) : 0 };
}

/** Draws the wall's picture on the cut boxes where it was before they were cut. wallCut holds the part of the full piece that is left (from, to), then 1 for a piece that runs along z, then the faces of its two ends (start + 3 * end). */
export function wallCuts(m?: Loose) {
  m.customProgramCacheKey = () => "wall-cuts";
  m.onBeforeCompile = (sh?: Loose) => {
    beginPatch("wall-cuts", 2);
    sh.vertexShader = patchChunk(sh.vertexShader, "#include <common>", "#include <common>\nattribute vec4 wallCut;", "wall-cuts");
    sh.vertexShader = patchChunk(sh.vertexShader, "#include <uv_vertex>", UV_VERT, "wall-cuts");
  };
  return m;
}
const UV_VERT = `#include <uv_vertex>
#ifdef USE_MAP
  bool wcZ = wallCut.z > 0.5; vec2 wcUv = uv;
  float wcS = (wcZ ? position.z : position.x) + 0.5, wcK = mix(wallCut.x, wallCut.y, wcS), wcEnd = floor((wallCut.w + 0.5) / 3.0);
  if (abs(wcZ ? normal.z : normal.x) < 0.5) {
    if (wcZ && abs(normal.y) > 0.5) wcUv.y = abs(uv.y - wcS) < 0.5 ? wcK : 1.0 - wcK; else wcUv.x = abs(uv.x - wcS) < 0.5 ? wcK : 1.0 - wcK;
  } else {
    float wcF = wcS > 0.5 ? wcEnd : wallCut.w - 3.0 * wcEnd, wcW = ${(T / (1 + T)).toFixed(6)};
    if (wcF > 0.5) wcUv.x = wcF > 1.5 ? 1.0 - (1.0 - uv.x) * wcW : uv.x * wcW;
  }
  vMapUv = (mapTransform * vec3(wcUv, 1.0)).xy;
#endif`;
