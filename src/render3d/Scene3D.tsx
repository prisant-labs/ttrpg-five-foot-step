// 3D view on React Three Fiber, ported from the three.js spike. Overview (orbit) and Walk (first person) modes.
// Walk uses the same grid collision as phase 1 (src/core/nav.ts). E opens and closes the door in front of you
// through the shared op history, so it shows up in 2D and can be undone.
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { PLAYER_RADIUS, buildNav, canStand, getEdge, getSetting, type EdgeSide, type Level } from "../core";
import { useStore } from "../store";
import { WALL_HEIGHT, buildLevel, type Box } from "./buildLevel";

const EYE = 1.1, SPEED = 2.6, MAX_LIGHTS = 8;

function Boxes({ boxes, opacity = 1 }: { boxes: Box[]; opacity?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const mesh = ref.current; if (!mesh) return;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    boxes.forEach((b, i) => { q.setFromAxisAngle(up, b.rotY); m.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.sx, b.sy, b.sz)); mesh.setMatrixAt(i, m); mesh.setColorAt(i, c.set(b.color)); });
    mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [boxes]);
  if (!boxes.length) return null;
  return (
    <instancedMesh key={boxes.length} ref={ref} args={[undefined, undefined, boxes.length]} castShadow receiveShadow>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial roughness={0.85} transparent={opacity < 1} opacity={opacity} />
    </instancedMesh>
  );
}

function Floor({ positions, color }: { positions: Float32Array; color: string }) {
  const geometry = useMemo(() => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(positions, 3)); g.computeVertexNormals(); return g; }, [positions]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} receiveShadow><meshStandardMaterial color={color} roughness={0.95} /></mesh>;
}

function LevelMeshes({ level, settingId }: { level: Level; settingId: string; rev: number }) {
  const mesh = buildLevel(level, getSetting(settingId)); // cheap enough to rebuild on every map change at 40x40
  return (
    <group>
      {mesh.floors.map((f) => <Floor key={f.color + f.positions.length} positions={f.positions} color={f.color} />)}
      <Boxes boxes={mesh.walls} />
      <Boxes boxes={mesh.doors} />
      <Boxes boxes={mesh.props} />
      <Boxes boxes={mesh.windows} opacity={0.35} />
      {mesh.lights.slice(0, MAX_LIGHTS).map((l, i) => <pointLight key={i} position={[l.x, l.y, l.z]} color={l.color} intensity={l.radius * 1.6} distance={l.radius * 1.5} decay={1.6} />)}
    </group>
  );
}

function Orbit({ level }: { level: Level }) {
  const { camera, gl } = useThree();
  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement), cx = level.width / 2, cz = level.height / 2, d = Math.max(level.width, level.height);
    camera.position.set(cx, d * 0.9, cz + d * 0.75); controls.target.set(cx, 0, cz); controls.maxPolarAngle = Math.PI * 0.48; controls.update();
    return () => controls.dispose();
  }, [camera, gl, level.id, level.width, level.height]);
  return null;
}

interface WalkApi { pose(): { x: number; y: number; yaw: number }; place(x: number, y: number, yaw: number): void; interact(): string }

function Walk({ level, rev, onPrompt, api }: { level: Level; rev: number; onPrompt(s: string): void; api: RefObject<WalkApi | null> }) {
  const { camera, gl } = useThree();
  const nav = useMemo(() => buildNav(level), [level, rev]);
  const pose = useRef({ x: 1.5, y: 1.5, yaw: 0, pitch: 0 }), keys = useRef(new Set<string>()), navRef = useRef(nav), lastPrompt = useRef("");
  navRef.current = nav;

  // The door edge within reach along the view direction, if any.
  const doorAhead = () => {
    const p = pose.current, dx = Math.sin(p.yaw), dy = -Math.cos(p.yaw);
    for (let t = 0.05; t <= 1.3; t += 0.05) {
      const ax = p.x + dx * (t - 0.05), ay = p.y + dy * (t - 0.05), bx = p.x + dx * t, by = p.y + dy * t;
      const cross: [number, number, EdgeSide] | null = Math.floor(ay) !== Math.floor(by) ? [Math.floor(bx), Math.max(Math.floor(ay), Math.floor(by)), "n"] : Math.floor(ax) !== Math.floor(bx) ? [Math.max(Math.floor(ax), Math.floor(bx)), Math.floor(by), "w"] : null;
      if (!cross) continue;
      const e = getEdge(level, cross[0], cross[1], cross[2]);
      if (e && e.type === "door") return { e, dist: t };
      if (e) return null;
    }
    return null;
  };
  const interact = () => {
    const hit = doorAhead(); if (!hit) return "";
    if (hit.e.state === "open" && hit.dist < PLAYER_RADIUS + 0.12) return "Step out of the doorway first";
    const r = useStore.getState().toggleDoor(level.id, hit.e.x, hit.e.y, hit.e.side);
    return r === "locked" ? "Locked. Unlock it in the editor." : r ? "Door " + r : "";
  };

  useEffect(() => {
    const start = level.objects.find((o) => o.typeId === "player_start"), p = pose.current;
    if (start) { p.x = start.x + 0.5; p.y = start.y + 0.5; p.yaw = ((start.rotation || 0) * Math.PI) / 180; }
    else outer: for (let y = 0; y < level.height; y++) for (let x = 0; x < level.width; x++) if (canStand(navRef.current, x + 0.5, y + 0.5)) { p.x = x + 0.5; p.y = y + 0.5; break outer; }
    p.pitch = 0;
  }, [level.id]);

  useEffect(() => {
    const el = gl.domElement;
    const kd = (ev: KeyboardEvent) => { keys.current.add(ev.code); if (ev.code === "KeyE") { const msg = interact(); if (msg) onPrompt(msg); } };
    const ku = (ev: KeyboardEvent) => keys.current.delete(ev.code);
    const mm = (ev: MouseEvent) => { if (document.pointerLockElement !== el && !(ev.buttons & 1)) return; const p = pose.current; p.yaw += ev.movementX * 0.0025; p.pitch = Math.max(-1.2, Math.min(1.2, p.pitch - ev.movementY * 0.0025)); };
    const click = () => { const r = el.requestPointerLock?.() as unknown; if (r instanceof Promise) r.catch(() => undefined); }; // drag-look still works where lock is refused
    window.addEventListener("keydown", kd); window.addEventListener("keyup", ku); el.addEventListener("mousemove", mm); el.addEventListener("click", click);
    api.current = { pose: () => ({ x: pose.current.x, y: pose.current.y, yaw: pose.current.yaw }), place: (x, y, yaw) => { pose.current.x = x; pose.current.y = y; pose.current.yaw = yaw; }, interact };
    return () => { window.removeEventListener("keydown", kd); window.removeEventListener("keyup", ku); el.removeEventListener("mousemove", mm); el.removeEventListener("click", click); if (document.pointerLockElement === el) document.exitPointerLock(); api.current = null; };
  });

  useFrame((_, dtRaw) => {
    const p = pose.current, k = keys.current, dt = Math.min(dtRaw, 0.05), n = navRef.current;
    const f = (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0), s = (k.has("KeyD") ? 1 : 0) - (k.has("KeyA") ? 1 : 0);
    if (k.has("ArrowLeft")) p.yaw -= 2 * dt; if (k.has("ArrowRight")) p.yaw += 2 * dt;
    if (f || s) {
      const len = Math.hypot(f, s), run = k.has("ShiftLeft") ? 1.7 : 1, fx = Math.sin(p.yaw), fy = -Math.cos(p.yaw);
      const mx = ((fx * f - fy * s) / len) * SPEED * run * dt, my = ((fy * f + fx * s) / len) * SPEED * run * dt;
      if (canStand(n, p.x + mx, p.y)) p.x += mx; // axis by axis, so you slide along walls
      if (canStand(n, p.x, p.y + my)) p.y += my;
    }
    camera.position.set(p.x, EYE, p.y); camera.rotation.set(p.pitch, -p.yaw, 0, "YXZ");
    const hit = doorAhead(), prompt = hit ? (hit.e.state === "locked" ? "Locked door" : "E  " + (hit.e.state === "open" ? "Close" : "Open") + " door") : "";
    if (prompt !== lastPrompt.current) { lastPrompt.current = prompt; onPrompt(prompt); }
  });
  return null;
}

function HandLight() {
  const ref = useRef<THREE.PointLight>(null), { camera } = useThree();
  useFrame(() => ref.current?.position.copy(camera.position));
  return <pointLight ref={ref} intensity={2.2} distance={7} decay={1.5} color="#ffe2b0" />;
}

export function Scene3D() {
  const map = useStore((s) => s.map), levelIndex = useStore((s) => s.levelIndex), rev = useStore((s) => s.rev);
  const [walking, setWalking] = useState(false), [prompt, setPrompt] = useState("");
  const level = map.levels[levelIndex], setting = getSetting(map.settingId), walkApi = useRef<WalkApi | null>(null);
  const ambient = level.lighting.ambient ?? setting.lighting.ambient, fog = level.lighting.fogColor ?? setting.lighting.fogColor;
  useEffect(() => { (window as unknown as { __gridwalk3d?: unknown }).__gridwalk3d = { walk: walkApi, setWalking }; }, []); // test hook
  return (
    <div className="view" data-testid="view-3d">
      <Canvas shadows camera={{ fov: 62, near: 0.05, far: 300, position: [10, 20, 30] }}>
        <color attach="background" args={[fog]} />
        {walking && <fogExp2 attach="fog" args={[fog, 0.045]} />}
        <hemisphereLight args={["#dfe6ff", "#6a5d50", walking ? 0.35 + ambient * 1.3 : 1.5 + ambient]} />
        <directionalLight position={[level.width * 0.3, WALL_HEIGHT * 14, level.height * 0.2]} intensity={walking ? ambient * 1.4 : 1.2 + ambient} />
        <LevelMeshes level={level} settingId={map.settingId} rev={rev} />
        {walking ? <><Walk level={level} rev={rev} onPrompt={setPrompt} api={walkApi} /><HandLight /></> : <Orbit level={level} />}
      </Canvas>
      <div className="hud">
        <button onClick={() => { setWalking((w) => !w); setPrompt(""); }}>{walking ? "Overview" : "Walk"}</button>
        <span>{walking ? "Click to look, WASD to move, Shift to run, E for doors, Esc to free the mouse" : "Drag to orbit, wheel to zoom, right drag to pan"}</span>
      </div>
      {walking && prompt && <div className="prompt">{prompt}</div>}
    </div>
  );
}
