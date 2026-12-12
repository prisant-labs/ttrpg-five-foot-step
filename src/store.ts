// One store for the whole app. The map is a plain mutable object owned by the core (same as phase 1);
// every change goes through the op history, then `rev` is bumped so React views know to redraw.
import { create } from "zustand";
import { Generators, clone, createHistory, getCell, getEdge, makeCell, makeEdge, migrate, serialize, type EdgeSide, type EdgeType, type GridMap, type Level, type Op } from "./core";

export type Tool = "floor" | "erase" | "wall" | "door" | "window";
export type View = "2d" | "3d";

const history = createHistory();

interface State {
  map: GridMap;
  levelIndex: number;
  rev: number;
  view: View;
  tool: Tool;
  terrainId: string;
  warnings: string[];
  setView(v: View): void;
  setTool(t: Tool): void;
  setTerrain(id: string): void;
  setLevel(i: number): void;
  loadSample(id: string): void;
  generate(settingId: string, seed: string, levels: number): void;
  importJson(text: string): void;
  exportJson(): string;
  beginStroke(label: string): void;
  endStroke(): void;
  paintCell(x: number, y: number, terrainId: string | null): void;
  toggleEdge(x: number, y: number, side: EdgeSide, type: EdgeType): void;
  toggleDoor(levelId: string, x: number, y: number, side: EdgeSide): "open" | "closed" | "locked" | null;
  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;
}

/** The level that holds the player start, so a fresh map opens where the party begins. */
function startLevel(map: GridMap): number {
  const i = map.levels.findIndex((l) => l.objects.some((o) => o.typeId === "player_start"));
  return i < 0 ? 0 : i;
}

export const useStore = create<State>((set, get) => {
  const bump = () => set((s) => ({ rev: s.rev + 1 }));
  const adopt = (map: GridMap, warnings: string[] = []) => { history.clear(); set((s) => ({ map, levelIndex: startLevel(map), rev: s.rev + 1, warnings })); };
  const level = (): Level => { const s = get(); return s.map.levels[Math.min(s.levelIndex, s.map.levels.length - 1)]; };
  const exec = (op: Op) => { history.exec(get().map, op); bump(); };
  return {
    map: Generators.sample("dungeon"),
    levelIndex: 0, rev: 0, view: "2d", tool: "floor", terrainId: "stone", warnings: [],
    setView: (view) => set({ view }),
    setTool: (tool) => set({ tool }),
    setTerrain: (terrainId) => set({ terrainId }),
    setLevel: (levelIndex) => set({ levelIndex }),
    loadSample: (id) => adopt(Generators.sample(id)),
    generate: (settingId, seed, levels) => adopt(Generators.newMap(settingId, seed, { levels })),
    importJson: (text) => { const warnings: string[] = []; adopt(migrate(JSON.parse(text), warnings), warnings); },
    exportJson: () => JSON.stringify(serialize(get().map), null, 2),
    beginStroke: (label) => history.begin(label),
    endStroke: () => history.commit(),
    paintCell(x, y, terrainId) {
      const L = level();
      if (x < 0 || y < 0 || x >= L.width || y >= L.height) return;
      const before = getCell(L, x, y);
      if ((before ? before.terrainId : null) === terrainId) return;
      exec({ t: "cell", L: L.id, x, y, a: before ? clone(before) : null, b: terrainId ? makeCell(terrainId) : null });
    },
    toggleEdge(x, y, side, type) {
      const L = level(), before = getEdge(L, x, y, side);
      const after = before && before.type === type ? null : makeEdge(x, y, side, type);
      exec({ t: "edge", L: L.id, x, y, side, a: before ? clone(before) : null, b: after });
    },
    toggleDoor(levelId, x, y, side) {
      const L = get().map.levels.find((l) => l.id === levelId), before = L ? getEdge(L, x, y, side) : null;
      if (!L || !before || before.type !== "door") return null;
      if (before.variant === "archway") return "open"; // an archway has no door to shut
      if (before.state === "locked") return "locked";
      const after = { ...before, state: before.state === "open" ? ("closed" as const) : ("open" as const) };
      exec({ t: "edge", L: L.id, x, y, side, a: clone(before), b: after });
      return after.state;
    },
    undo: () => { if (history.undo(get().map)) bump(); },
    redo: () => { if (history.redo(get().map)) bump(); },
    canUndo: () => history.canUndo(),
    canRedo: () => history.canRedo(),
  };
});

/** Fix the level index once at load, after the first map exists. */
useStore.setState((s) => ({ levelIndex: startLevel(s.map) }));
