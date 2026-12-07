// 2D editor view on PixiJS. Deliberately small: it proves the renderer-independent model on a GPU canvas
// and carries the three core tools (floor, walls, doors). The phase 1 Canvas renderer in legacy/04-render2d.js
// is the visual reference to port next (icons, lighting, parchment, painted).
import { useEffect, useRef } from "react";
import { Application, Container, Graphics, Text } from "pixi.js";
import { CATALOG_BY_ID, TERRAIN_BY_ID, effSize, getSetting, nearestEdge, type Edge, type Level, type Setting } from "../core";
import { useStore } from "../store";

const CATEGORY_COLOR: Record<string, number> = { door: 0x9a6a3a, hazard: 0xc0392b, furniture: 0x8a6642, terrain: 0x5f8f4a, light: 0xf2b84b, ship: 0x4f7fa3, connector: 0x8e6fd1, marker: 0x2fae7a, decor: 0xa8556a, structure: 0x8d8f96 };
const hex = (css: string) => Number.parseInt(css.replace("#", "").slice(0, 6), 16) || 0x808080;

function drawLevel(layers: Layers, level: Level, setting: Setting) {
  const { floor, grid, walls, things } = layers;
  floor.clear(); grid.clear(); walls.clear();
  for (const child of things.removeChildren()) child.destroy();
  floor.rect(0, 0, level.width, level.height).fill(hex(setting.canvas.empty));
  for (let y = 0; y < level.height; y++) for (let x = 0; x < level.width; x++) {
    const cell = level.cells[y][x];
    if (cell) floor.rect(x, y, 1, 1).fill(hex(TERRAIN_BY_ID[cell.terrainId]?.color ?? "#777777"));
  }
  for (let x = 0; x <= level.width; x++) grid.moveTo(x, 0).lineTo(x, level.height);
  for (let y = 0; y <= level.height; y++) grid.moveTo(0, y).lineTo(level.width, y);
  grid.stroke({ width: 0.02, color: 0x000000, alpha: 0.28 });

  for (const o of level.objects) {
    const entry = CATALOG_BY_ID[o.typeId]; if (!entry) continue;
    const [w, h] = effSize(o), g = new Graphics();
    if (entry.light) g.circle(o.x + w / 2, o.y + h / 2, entry.light.radius).fill({ color: hex(entry.light.color), alpha: 0.06 });
    g.roundRect(o.x + 0.12, o.y + 0.12, w - 0.24, h - 0.24, 0.12).fill(CATEGORY_COLOR[entry.category] ?? 0x888888).stroke({ width: 0.04, color: 0x14100c });
    things.addChild(g);
    const label = new Text({ text: entry.name.slice(0, 1), style: { fontFamily: "system-ui, sans-serif", fontSize: 32, fontWeight: "700", fill: 0xffffff } });
    label.anchor.set(0.5); label.scale.set(0.014); label.position.set(o.x + w / 2, o.y + h / 2);
    things.addChild(label);
  }

  const wallColor = hex(setting.wallPalette.wall), doorColor = hex(setting.wallPalette.door);
  const seg = (e: Edge, from: number, to: number, width: number, color: number) => {
    if (e.side === "n") walls.moveTo(e.x + from, e.y).lineTo(e.x + to, e.y); else walls.moveTo(e.x, e.y + from).lineTo(e.x, e.y + to);
    walls.stroke({ width, color, cap: "square" });
  };
  for (const e of level.edges) {
    if (e.type === "wall") seg(e, 0, 1, 0.16, wallColor);
    else if (e.type === "secret") { seg(e, 0, 1, 0.16, wallColor); seg(e, 0.35, 0.65, 0.1, 0x8e6fd1); }
    else if (e.type === "window") { seg(e, 0, 0.2, 0.16, wallColor); seg(e, 0.8, 1, 0.16, wallColor); seg(e, 0.2, 0.8, 0.06, 0x9fd3e6); }
    else { seg(e, 0, 0.15, 0.16, wallColor); seg(e, 0.85, 1, 0.16, wallColor); if (e.state !== "open") seg(e, 0.15, 0.85, 0.1, e.state === "locked" ? 0xc0392b : doorColor); }
  }
}

interface Layers { floor: Graphics; grid: Graphics; walls: Graphics; things: Container }

export function PixiMapView() {
  const host = useRef<HTMLDivElement>(null);
  const pixi = useRef<{ app: Application; world: Container; layers: Layers; fitted: string } | null>(null);
  const map = useStore((s) => s.map), levelIndex = useStore((s) => s.levelIndex), rev = useStore((s) => s.rev);

  // Create the Pixi application once. init() is async in Pixi 8, so guard against unmounting before it resolves.
  useEffect(() => {
    const el = host.current!; let dead = false; const app = new Application();
    const cleanup: (() => void)[] = [];
    void app.init({ resizeTo: el, background: 0x0e0f13, antialias: true, autoDensity: true, resolution: Math.min(window.devicePixelRatio || 1, 2) }).then(() => {
      if (dead) { app.destroy(true); return; }
      el.appendChild(app.canvas);
      const world = new Container(), layers: Layers = { floor: new Graphics(), grid: new Graphics(), things: new Container(), walls: new Graphics() };
      world.addChild(layers.floor, layers.grid, layers.things, layers.walls); app.stage.addChild(world);
      pixi.current = { app, world, layers, fitted: "" };
      useStore.setState((s) => ({ rev: s.rev + 1 })); // first draw

      const cv = app.canvas, toWorld = (ev: PointerEvent | WheelEvent) => { const r = cv.getBoundingClientRect(); return { x: (ev.clientX - r.left - world.x) / world.scale.x, y: (ev.clientY - r.top - world.y) / world.scale.y }; };
      let drag: null | { pan: boolean; lastX: number; lastY: number; edgeKey: string } = null;
      const apply = (ev: PointerEvent) => {
        const s = useStore.getState(), p = toWorld(ev), L = s.map.levels[s.levelIndex];
        if (s.tool === "floor" || s.tool === "erase") s.paintCell(Math.floor(p.x), Math.floor(p.y), s.tool === "floor" ? s.terrainId : null);
        else { const e = nearestEdge(L, p.x, p.y); if (!e || e.dist > 0.35) return; const k = e.x + "," + e.y + e.side; if (drag && drag.edgeKey === k) return; if (drag) drag.edgeKey = k; s.toggleEdge(e.x, e.y, e.side, s.tool); }
      };
      const down = (ev: PointerEvent) => { cv.setPointerCapture(ev.pointerId); drag = { pan: ev.button !== 0 || ev.shiftKey, lastX: ev.clientX, lastY: ev.clientY, edgeKey: "" }; if (!drag.pan) { useStore.getState().beginStroke("Edit"); apply(ev); } };
      const move = (ev: PointerEvent) => { if (!drag) return; if (drag.pan) { world.x += ev.clientX - drag.lastX; world.y += ev.clientY - drag.lastY; drag.lastX = ev.clientX; drag.lastY = ev.clientY; } else apply(ev); };
      const up = () => { if (drag && !drag.pan) useStore.getState().endStroke(); drag = null; };
      const wheel = (ev: WheelEvent) => { ev.preventDefault(); const p = toWorld(ev), k = Math.min(160, Math.max(6, world.scale.x * Math.exp(-ev.deltaY * 0.0015))); const r = cv.getBoundingClientRect(); world.scale.set(k); world.position.set(ev.clientX - r.left - p.x * k, ev.clientY - r.top - p.y * k); };
      const menu = (ev: Event) => ev.preventDefault();
      cv.addEventListener("pointerdown", down); cv.addEventListener("pointermove", move); cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up); cv.addEventListener("wheel", wheel, { passive: false }); cv.addEventListener("contextmenu", menu);
      cleanup.push(() => { cv.removeEventListener("pointerdown", down); cv.removeEventListener("pointermove", move); cv.removeEventListener("pointerup", up); cv.removeEventListener("pointercancel", up); cv.removeEventListener("wheel", wheel); cv.removeEventListener("contextmenu", menu); });
    });
    return () => { dead = true; cleanup.forEach((f) => f()); if (pixi.current) { pixi.current.app.destroy(true, { children: true }); pixi.current = null; } };
  }, []);

  // Redraw whenever the map changes; refit the camera only when a different level is shown.
  useEffect(() => {
    const p = pixi.current, level = map.levels[levelIndex]; if (!p || !level) return;
    drawLevel(p.layers, level, getSetting(map.settingId));
    const key = map.id + "/" + level.id;
    if (p.fitted !== key) {
      p.fitted = key;
      const w = p.app.screen.width, h = p.app.screen.height, k = Math.max(6, Math.min((w - 40) / level.width, (h - 40) / level.height));
      p.world.scale.set(k); p.world.position.set((w - level.width * k) / 2, (h - level.height * k) / 2);
    }
  }, [map, levelIndex, rev]);

  return <div ref={host} className="view" data-testid="view-2d" />;
}
