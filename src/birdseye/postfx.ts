// The post-processing seam: an add-on effect composer that is off by default. (R1.8 BE3, seam)
// Off (the default), the page draws with the same renderer.render(scene, camera) call it always made, and no composer exists. On, the scene goes through three's EffectComposer: a RenderPass,
// then an OutputPass that applies the renderer's tone mapping and colour space, so the picture stays close to the plain one. The add-on code (three/addons/postprocessing/) is loaded by a dynamic
// import() the first time the seam is turned on, so a page that never turns it on downloads nothing extra. Vite builds that import as its own chunk under dist/assets/.
// RenderPass draws with renderer.render, so the page's shadowMap.render override (renderer.ts: the point-light split) runs inside it exactly as in the plain path.
// Turning it on: window.Spike.postfx.set(true) (a test hook) or ?postfx=1 on the page's address. Never map data and never localStorage.
// Two draws bypass the seam: the Parchment ink style (its own offscreen pass, ink.ts) and Photo mode (its own render target, photo.ts).
// Turning it off disposes the composer and its passes (two multisampled half-float render targets), so an idle seam costs no video memory; turning it on again rebuilds from the chunks already fetched.
// Draw counts with the seam on (review fix b): OutputPass's own renderer.render would reset renderer.info and drop the RenderPass's count while SHADOW.calls still held the shadow passes, so the
// scene-call count (renderer.ts sceneCalls: info calls minus SHADOW.calls) went negative. Chosen: drawScene's composer branch turns renderer.info.autoReset off, resets info and SHADOW.calls by hand
// before composer.render(), and restores autoReset after. The count is then the shadow passes plus the scene plus the one output quad, minus the shadow passes: never negative. The plain (off) path is unchanged.
import * as THREE from "three";
import type { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { SHADOW, camera, renderer, scene } from "./renderer.js";

/** What the test hook shows. */
export const POSTFX = { on: false, ready: false, composerFrames: 0, plainFrames: 0 };
let composer: EffectComposer | null = null, loading: Promise<void> | null = null, gen = 0;
let sizeW = 0, sizeH = 0, sizePr = 0; const size = new THREE.Vector2();

async function build(my: number): Promise<void> {
  const [{ EffectComposer }, { RenderPass }, { OutputPass }] = await Promise.all([
    import("three/addons/postprocessing/EffectComposer.js"),
    import("three/addons/postprocessing/RenderPass.js"),
    import("three/addons/postprocessing/OutputPass.js"),
  ]);
  if (my !== gen || !POSTFX.on) return; // turned off (or off and on again) while the chunks were loading
  renderer.getSize(size); const pr = renderer.getPixelRatio();
  // a multisampled half-float target, so edges stay as smooth as the canvas's own antialiasing
  const target = new THREE.WebGLRenderTarget(Math.max(1, size.x * pr), Math.max(1, size.y * pr), { type: THREE.HalfFloatType, samples: 4 });
  const c = new EffectComposer(renderer, target);
  c.addPass(new RenderPass(scene, camera)); c.addPass(new OutputPass());
  composer = c; sizeW = sizeH = sizePr = 0; POSTFX.ready = true;
}

/** Turns the seam on or off. The first "on" loads the add-on chunk; the promise settles when the composer is ready (or at once when off). */
export function setPostfx(on: boolean): Promise<void> {
  POSTFX.on = on;
  if (!on) {
    gen++; loading = null; POSTFX.ready = false;
    if (composer) { const c = composer; composer = null; for (const p of c.passes) p.dispose?.(); c.dispose(); }
    return Promise.resolve();
  }
  if (composer) return Promise.resolve();
  const my = gen;
  return loading ??= build(my).catch((e) => { loading = null; POSTFX.on = false; throw e; });
}

/** The frame's one scene draw: the composer when the seam is on and ready, otherwise the plain call. */
export function drawScene(): void {
  if (!POSTFX.on || !composer) { POSTFX.plainFrames++; renderer.render(scene, camera); return; }
  renderer.getSize(size); const pr = renderer.getPixelRatio();
  if (size.x !== sizeW || size.y !== sizeH || pr !== sizePr) { sizeW = size.x; sizeH = size.y; sizePr = pr; composer.setPixelRatio(pr); composer.setSize(size.x, size.y); }
  POSTFX.composerFrames++;
  const info = renderer.info, was = info.autoReset; info.autoReset = false; info.reset(); SHADOW.calls = 0;
  try { composer.render(); } finally { info.autoReset = was; }
}

if (new URLSearchParams(location.search).get("postfx") === "1") setPostfx(true).catch((e) => console.warn("postfx: " + e));
