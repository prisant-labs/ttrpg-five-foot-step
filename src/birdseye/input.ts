// Pointer, wheel and keyboard input, and the editor's controls.
// Part of the Bird's-eye page (src/birdseye/). Lifted from the one-script page prototypes/spike3d/index.html in R1.8 BE1; its code is the same apart from the import and export lines, the shared context S and the lines that S replaces.
import { S } from "./context.js";
import { platform } from "../platform/index.js";
import { $, handSnapshot, showLevels, takeMessages } from "./page.js";
import { canvas } from "./renderer.js";
import { FX } from "./materials.js";
import { setFX, syncFX } from "./effects.js";
import { interact, layout, setMode, spawn, state, stopClimb } from "./walk.js";
import { endLift, leaveLift, lifting } from "./lift.js";

/* ---------------- input ---------------- */
const ptrs = new Map<Loose, Loose>(); let pinch: { x: number; y: number; d: number } | null = null;
/** The first two fingers: the point between them, and how far apart they are. */
/** How far out the wheel and the pinch go: 120, or the distance of the opening view where that is further (a large map). */
const furthest = () => Math.max(120, S.world?.view.out || 0);
const two = () => { const [a, b] = [...ptrs.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };
/** Moves the target by `sign` times the way from it to the ground under a point of the view: r to the right, f away from the camera. Toward the horizon, where a finger would cover half the map, the way is held short. */
function shift(at: { x: number; y: number }, sign: number) {
  // 1.4: the height of what the camera sees at a distance of 1, at its 70 degrees (src/birdseye/renderer.ts). 1.75: as it stands when the levels lie side by side (src/birdseye/frame.ts).
  const k = 1.4 / canvas.clientHeight, y = 0.7 - at.y * k, sp = Math.sin(state.pitch), cy = Math.cos(state.yaw), sy = Math.sin(state.yaw);
  const s = sign * state.dist * (state.explode > 1 ? 1.75 : 1) / Math.max(0.25, sp - Math.cos(state.pitch) * y), f = s * y, r = s * sp * (at.x - canvas.clientWidth / 2) * k;
  state.target.x += sy * r - cy * f; state.target.z -= cy * r + sy * f;
}
canvas.addEventListener("pointerdown", (ev: Loose) => { if (state.mode === "walk" && platform.pointerLock.supported) { try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* drag look still works */ } } ptrs.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, b: ev.button }); try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* fine */ } if (ptrs.size === 2) pinch = two(); });
canvas.addEventListener("pointermove", (ev: Loose) => {
  const p = ptrs.get(ev.pointerId), lockedNow = document.pointerLockElement === canvas, dx = lockedNow ? ev.movementX : p ? ev.clientX - p.x : 0, dy = lockedNow ? ev.movementY : p ? ev.clientY - p.y : 0;
  if (p) { p.x = ev.clientX; p.y = ev.clientY; }
  if (state.mode === "walk") { if (lockedNow || p) { state.P.a += dx * 0.0026; state.P.pitch = Math.max(-1.2, Math.min(1.2, state.P.pitch - dy * 0.0022)); } return; }
  if (!p) return;
  if (ptrs.size >= 2) { // two fingers move and zoom, and never turn: the ground under the point between them goes along
    const now = two();
    shift(pinch!, 1); state.dist = Math.max(4, Math.min(furthest(), state.dist * pinch!.d / now.d)); shift(now, -1);
    pinch = now; return;
  }
  if (p.b === 2) { const s = state.dist * 0.0016, cy = Math.cos(state.yaw), sy = Math.sin(state.yaw); state.target.x += (sy * dx + cy * dy) * s; state.target.z += (-cy * dx + sy * dy) * s; }
  else { state.yaw += dx * 0.006; state.pitch = Math.max(0.12, Math.min(1.5, state.pitch + dy * 0.005)); }
});
const up = (ev?: Loose) => { ptrs.delete(ev.pointerId); pinch = ptrs.size > 1 ? two() : null; };
canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
canvas.addEventListener("wheel", (ev: Loose) => { ev.preventDefault(); if (state.mode !== "walk") state.dist = Math.max(4, Math.min(furthest(), state.dist * Math.exp(ev.deltaY * 0.0012))); }, { passive: false });
canvas.addEventListener("contextmenu", (ev: Loose) => ev.preventDefault());
const SWITCHES: Dict = { l: "light", n: "look", o: "ao", p: "particles" }, flip = (k: string) => setFX(SWITCHES[k], !FX[SWITCHES[k]]);
function key(ev?: Loose, down?: Loose) {
  if (window.early.keydown) return; // no map yet: the key waits for takeKeys
  if (ev.target && /INPUT|SELECT|TEXTAREA/.test(ev.target.tagName)) return;
  const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
  if (down && k === "Tab") { if (!S.world) return; /* a card asks for a map: Tab moves to its button */ ev.preventDefault(); setMode(state.mode === "walk" ? "over" : "walk"); return; }
  if (down && !ev.repeat && !ev.ctrlKey && !ev.metaKey && !ev.altKey && SWITCHES[k] && !(k === "l" && ev.shiftKey)) { flip(k); return; } // work in the overview and in walk mode, where Shift may be held to run (so only L refuses it)
  if (state.mode !== "walk") return;
  if (down && k === "e" && !ev.repeat) interact();
  state.keys[k] = down;
  if (["w", "a", "s", "d", "e", " ", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(k)) ev.preventDefault();
}
/** The keys pressed while the page was loading act once there is a map. The walking keys are left out: their release may have gone by. */
export function takeKeys() { const keys = window.early.keydown; if (!S.world || !keys) return; window.early.keydown = null; for (const ev of keys) if (/^(Tab|[lnop])$/i.test(ev.key)) key(ev, true); }
window.addEventListener("keydown", (ev) => key(ev, true)); window.addEventListener("keyup", (ev) => key(ev, false));
window.addEventListener("blur", () => { state.keys = {}; });
// Inside the editor, the browser would answer these keys from the picture: its own Save page and Open windows, and in WebKit on Windows, Backspace leaves the page.
if (window.parent !== window) window.addEventListener("keydown", (ev: Loose) => {
  const k = ev.key.toLowerCase();
  if (k === "backspace" && !/^(INPUT|TEXTAREA)$/.test(ev.target.tagName)) ev.preventDefault();
  if (!(ev.ctrlKey || ev.metaKey) || (k !== "s" && k !== "o")) return;
  ev.preventDefault(); ev.stopPropagation(); // the editor's key, not also a step backwards in Walk
  if (ev.repeat) return; // a held key asks once
  if (document.pointerLockElement) document.exitPointerLock(); // the browser may show a window of its own
  window.parent.postMessage({ type: "ffs-file-key", key: k }, location.origin);
}, true);
$("bOver").onclick = () => setMode("over"); $("bWalk").onclick = () => setMode("walk");
S.onLevels = () => { if (lifting && !lifting.back && (state.explode > 1) !== S.sideBySide) endLift(); state.explode = S.sideBySide ? 3 : 1; /* a real change of layout ends the lift (the editor's echo of the same layout on load does not) */ $("bExplode").textContent = S.sideBySide ? "Stack" : "Explode"; if (S.world) layout(); };
S.onLevel = (i?: Loose, picked?: Loose) => {
  if (picked) { stopClimb(); if (i < 0 || (S.world && i === state.level)) return; } // picked in the editor: it wins over a climb, and a walker on that level stays where he stands
  if (!S.world && handSnapshot) handSnapshot.level = i; /* chosen while the creature pictures load: the map opens on it */ if (!S.world || i < 0 || i >= S.world.levels.length) return; if (lifting && !lifting.back && i !== state.level) endLift(); state.level = i; /* another level ends the lift: its plan pose was the old level's (the editor's echo of the same level on load does not) */ if (state.mode === "walk") spawn(); layout(); };
S.onLevels();
$("bAO").onclick = () => setFX("ao", !FX.ao); $("bFX").onclick = () => setFX("particles", !FX.particles); $("bLT").onclick = () => setFX("light", !FX.light); $("bLK").onclick = () => setFX("look", !FX.look); S.onKey = (k: string) => { if (!Object.hasOwn(SWITCHES, k)) return; if (lifting && !lifting.back) endLift(); flip(k); }; S.onLeave = leaveLift; syncFX(); takeMessages(); // a key pressed in the editor is a key too: it skips the lift
$("bExplode").onclick = () => { S.sideBySide = !S.sideBySide; showLevels(); };
document.addEventListener("click", (ev) => { const b = (ev.target as Loose).closest && (ev.target as Loose).closest("button, select"); if (b && b.tagName === "BUTTON") b.blur(); });
