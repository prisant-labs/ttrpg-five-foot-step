// Turns one level of the map into plain three.js geometry descriptions. No React here, so it is testable in node.
import { CATALOG_BY_ID, TERRAIN_BY_ID, effSize, type Edge, type Level, type Setting } from "../core";

export const WALL_HEIGHT = 1.6; // cells; one cell is 5 ft, so walls stand 8 ft
export const WALL_THICK = 0.14;

export interface Box { x: number; y: number; z: number; sx: number; sy: number; sz: number; rotY: number; color: string }
export interface LightSpec { x: number; y: number; z: number; color: string; radius: number }
export interface DoorSpec extends Box { edge: Edge }
export interface LevelMesh {
  floors: { color: string; positions: Float32Array }[]; // two triangles per cell, y up
  walls: Box[]; windows: Box[]; doors: DoorSpec[]; props: Box[]; lights: LightSpec[];
}

const CATEGORY_COLOR: Record<string, string> = { hazard: "#b3412f", furniture: "#8a6642", terrain: "#6b7a55", light: "#d9a441", ship: "#6b5a44", connector: "#8e6fd1", marker: "#2fae7a", decor: "#a8556a", structure: "#8d8f96" };

/** Wall colours are tuned for a top-down outline and read as black once lit in 3D, so raise them toward mid grey. */
function lift(css: string): string { const n = Number.parseInt(css.slice(1, 7), 16), f = (v: number) => Math.round(v + (150 - v) * 0.45).toString(16).padStart(2, "0"); return Number.isNaN(n) ? "#8a8a8a" : "#" + f((n >> 16) & 255) + f((n >> 8) & 255) + f(n & 255); }

export function buildLevel(L: Level, setting: Setting): LevelMesh {
  const isFloor = (x: number, y: number) => x >= 0 && y >= 0 && x < L.width && y < L.height && !!L.cells[y][x];
  const byTerrain = new Map<string, number[]>();
  for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) {
    const cell = L.cells[y][x]; if (!cell) continue;
    let arr = byTerrain.get(cell.terrainId); if (!arr) byTerrain.set(cell.terrainId, (arr = []));
    arr.push(x, 0, y, x, 0, y + 1, x + 1, 0, y, x + 1, 0, y, x, 0, y + 1, x + 1, 0, y + 1);
  }
  const floors = [...byTerrain].map(([id, a]) => ({ color: TERRAIN_BY_ID[id]?.color ?? "#777777", positions: new Float32Array(a) }));

  const walls: Box[] = [], windows: Box[] = [], doors: DoorSpec[] = [], T = WALL_THICK, H = WALL_HEIGHT, wallColor = lift(setting.wallPalette.wall);
  // A piece of wall on an edge, between heights y0 and y1.
  const piece = (x: number, y: number, side: "n" | "w", y0: number, y1: number, color: string, thick = T, from = 0, to = 1): Box => {
    const len = to - from + (thick === T ? T : 0), mid = (from + to) / 2;
    return side === "n" ? { x: x + mid, y: (y0 + y1) / 2, z: y, sx: len, sy: y1 - y0, sz: thick, rotY: 0, color } : { x, y: (y0 + y1) / 2, z: y + mid, sx: thick, sy: y1 - y0, sz: len, rotY: 0, color };
  };
  const explicit = new Set<string>();
  for (const e of L.edges) {
    explicit.add(e.x + "," + e.y + e.side);
    if (e.type === "wall" || e.type === "secret") walls.push(piece(e.x, e.y, e.side, 0, H, wallColor));
    else if (e.type === "window") { walls.push(piece(e.x, e.y, e.side, 0, H * 0.4, wallColor), piece(e.x, e.y, e.side, H * 0.8, H, wallColor)); windows.push(piece(e.x, e.y, e.side, H * 0.4, H * 0.8, "#9fd3e6", 0.03)); }
    else {
      walls.push(piece(e.x, e.y, e.side, H * 0.86, H, wallColor)); // lintel
      const open = e.state === "open", leaf = piece(e.x, e.y, e.side, 0, H * 0.86, e.state === "locked" ? "#7d3b2e" : setting.wallPalette.door, 0.07, 0.04, 0.96);
      if (open) { // swing the leaf 90 degrees about its hinge at the start of the edge
        if (e.side === "n") { leaf.x = e.x + 0.04; leaf.z = e.y + 0.46; leaf.rotY = Math.PI / 2; } else { leaf.x = e.x + 0.46; leaf.z = e.y + 0.04; leaf.rotY = Math.PI / 2; }
      }
      doors.push({ ...leaf, edge: e });
    }
  }
  // Floor that meets empty space gets a wall even if none was drawn, same rule as the 2D editor and phase 1 raycaster.
  for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) {
    if (!isFloor(x, y)) continue;
    if (!isFloor(x, y - 1) && !explicit.has(x + "," + y + "n")) walls.push(piece(x, y, "n", 0, H, wallColor));
    if (!isFloor(x, y + 1) && !explicit.has(x + "," + (y + 1) + "n")) walls.push(piece(x, y + 1, "n", 0, H, wallColor));
    if (!isFloor(x - 1, y) && !explicit.has(x + "," + y + "w")) walls.push(piece(x, y, "w", 0, H, wallColor));
    if (!isFloor(x + 1, y) && !explicit.has(x + 1 + "," + y + "w")) walls.push(piece(x + 1, y, "w", 0, H, wallColor));
  }

  const props: Box[] = [], lights: LightSpec[] = [];
  for (const o of L.objects) {
    const entry = CATALOG_BY_ID[o.typeId]; if (!entry || entry.placement === "edge") continue;
    const [w, h] = effSize(o), cx = o.x + w / 2, cz = o.y + h / 2, flat = entry.sprite3d.kind !== "billboard";
    const tall = flat ? 0.04 : Math.max(0.2, Math.min(entry.sprite3d.height || 0.6, 1.4));
    if (entry.sprite3d.kind !== "none") props.push({ x: cx, y: tall / 2 + 0.005, z: cz, sx: w * (flat ? 0.86 : 0.7), sy: tall, sz: h * (flat ? 0.86 : 0.7), rotY: 0, color: entry.light ? entry.light.color : CATEGORY_COLOR[entry.category] ?? "#888888" });
    if (entry.light) lights.push({ x: cx, y: Math.min(1.3, tall + 0.3), z: cz, color: entry.light.color, radius: entry.light.radius });
  }
  return { floors, walls, windows, doors, props, lights };
}
