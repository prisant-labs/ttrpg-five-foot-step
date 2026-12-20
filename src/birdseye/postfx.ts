// The post-processing seam: an add-on effect composer that is off by default. (R1.8 BE3, seam)
// Off (the default), the page draws with the same renderer.render(scene, camera) call it always made, and no composer exists. On, the scene goes through three's EffectComposer: a RenderPass,
// then an OutputPass that applies the renderer's tone mapping and colour space, so the picture stays close to the plain one. The add-on code (three/addons/postprocessing/) is loaded by a dynamic
// import() the first time the seam is turned on, so a page that never turns it on downloads nothing extra. Vite builds that import as its own chunk under dist/assets/.
// RenderPass draws with renderer.render, so the page's shadowMap.render override (renderer.ts: the point-light split) runs inside it exactly as in the plain path.
// Turning it on: window.Spike.postfx.set(true) (a test hook) or ?postfx=1 on the page's address. Never map data and never localStorage.
// Two draws bypass the seam: the Parchment ink style (its own offscreen pass, ink.ts) and Photo mode (its own render target, photo.ts).
// With the seam on, renderer.info.render describes only the composer's last draw (the full-screen output), so the HUD's draw and triangle counts are not meaningful then.
import * as THREE from "three";
import type { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { camera, renderer, scene } from "./renderer.js";

/** What the test hook shows. */
export const POSTFX = { on: false, ready: false, composerFrames: 0, plainFrames: 0 };
let composer: EffectComposer | null = null, loading: Promise<void> | null = null;
let sizeW = 0, sizeH = 0, sizePr = 0; const size = new THREE.Vector2();

async function build(): Promise<void> {
  const [{ EffectComposer }, { RenderPass }, { OutputPass }] = await Promise.all([
    import("three/addons/postprocessing/EffectComposer.js"),
    import("three/addons/postprocessing/RenderPass.js"),
    import("three/addons/postprocessing/OutputPass.js"),
  ]);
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
  if (!on || composer) return Promise.resolve();
  return loading ??= build().catch((e) => { loading = null; POSTFX.on = false; throw e; });
}

/** The frame's one scene draw: the composer when the seam is on and ready, otherwise the plain call. */
export function drawScene(): void {
  if (!POSTFX.on || !composer) { POSTFX.plainFrames++; renderer.render(scene, camera); return; }
  renderer.getSize(size); const pr = renderer.getPixelRatio();
  if (size.x !== sizeW || size.y !== sizeH || pr !== sizePr) { sizeW = size.x; sizeH = size.y; sizePr = pr; composer.setPixelRatio(pr); composer.setSize(size.x, size.y); }
  POSTFX.composerFrames++; composer.render();
}

if (new URLSearchParams(location.search).get("postfx") === "1") setPostfx(true).catch((e) => console.warn("postfx: " + e));
