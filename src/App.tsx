import { useEffect, useRef, useState } from "react";
import { Generators, SETTINGS, SETTING_GROUPS, TERRAINS, getSetting } from "./core";
import { PixiMapView } from "./render2d/PixiMapView";
import { Scene3D } from "./render3d/Scene3D";
import { useStore, type Tool } from "./store";

const TOOLS: { id: Tool; name: string }[] = [{ id: "floor", name: "Floor" }, { id: "erase", name: "Erase" }, { id: "wall", name: "Wall" }, { id: "door", name: "Door" }, { id: "window", name: "Window" }];

export function App() {
  const s = useStore(), setting = getSetting(s.map.settingId), file = useRef<HTMLInputElement>(null);
  const [settingId, setSettingId] = useState(s.map.settingId), [seed, setSeed] = useState("gridwalk"), [error, setError] = useState("");

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (!(ev.ctrlKey || ev.metaKey) || ev.key.toLowerCase() !== "z") return;
      ev.preventDefault(); if (ev.shiftKey) useStore.getState().redo(); else useStore.getState().undo();
    };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, []);

  const save = () => {
    const url = URL.createObjectURL(new Blob([s.exportJson()], { type: "application/json" })), a = document.createElement("a");
    a.href = url; a.download = (s.map.name || "map").toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".battlemap.json"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const open = async (f: File | undefined) => { if (!f) return; try { s.importJson(await f.text()); setError(""); } catch (e) { setError("Could not read that file: " + (e as Error).message); } };

  return (
    <div className="app">
      <header>
        <strong>Five Foot Step</strong>
        <span className="name">{s.map.name} · {setting.name}</span>
        <div className="seg">
          <button className={s.view === "2d" ? "on" : ""} onClick={() => s.setView("2d")}>2D edit</button>
          <button className={s.view === "3d" ? "on" : ""} onClick={() => s.setView("3d")}>3D</button>
        </div>
        <button onClick={s.undo} disabled={!s.canUndo()}>Undo</button>
        <button onClick={s.redo} disabled={!s.canRedo()}>Redo</button>
        <button onClick={save}>Save JSON</button>
        <button onClick={() => file.current?.click()}>Open JSON</button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ""; }} />
      </header>
      <aside>
        <h2>Levels</h2>
        {s.map.levels.map((l, i) => <button key={l.id} className={"row" + (i === s.levelIndex ? " on" : "")} onClick={() => s.setLevel(i)}>{l.name}</button>)}
        {s.view === "2d" && <>
          <h2>Tool</h2>
          <div className="grid2">{TOOLS.map((t) => <button key={t.id} className={s.tool === t.id ? "on" : ""} onClick={() => s.setTool(t.id)}>{t.name}</button>)}</div>
          <h2>Floor</h2>
          <div className="grid2">{TERRAINS.filter((t) => setting.floorPalette.includes(t.terrainId)).map((t) => <button key={t.terrainId} className={s.terrainId === t.terrainId ? "on" : ""} onClick={() => { s.setTerrain(t.terrainId); s.setTool("floor"); }}><i style={{ background: t.color }} />{t.name}</button>)}</div>
          <p className="hint">Drag to paint. Shift+drag or right drag pans. Wheel zooms.</p>
        </>}
        <h2>New map</h2>
        <select value={settingId} onChange={(e) => setSettingId(e.target.value)} aria-label="Setting">{SETTING_GROUPS.map((g) => <optgroup key={g} label={g}>{SETTINGS.filter((x) => x.group === g).map((x) => <option key={x.settingId} value={x.settingId}>{x.name}</option>)}</optgroup>)}</select>
        <input value={seed} onChange={(e) => setSeed(e.target.value)} aria-label="Seed" />
        <button className="row" onClick={() => s.generate(settingId, seed || "gridwalk", Generators.defaultLevels(settingId))}>Generate</button>
        <h2>Samples</h2>
        <select value="" onChange={(e) => { if (e.target.value) s.loadSample(e.target.value); }} aria-label="Open a sample map"><option value="">Open a sample…</option>{Generators.SAMPLES.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        {error && <p className="error">{error}</p>}
        {s.warnings.length > 0 && <p className="hint">{s.warnings.join(" ")}</p>}
      </aside>
      <main>{s.view === "2d" ? <PixiMapView /> : <Scene3D />}</main>
    </div>
  );
}
