import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { levelOwn, releaseLevels } from "../src/birdseye/release";

// Replacing the map in Bird's-eye lets go of the old map's own shapes, materials and light map, and of nothing that other maps share (issue #184).
// e2e/birdseye-effects.cjs counts the live resources of the real page over twenty loads; this file pins which kind of thing is let go.
describe("releaseLevels", () => {
  const gone: unknown[] = [];
  const watch = <X extends { addEventListener(type: "dispose", f: () => void): void }>(x: X) => { x.addEventListener("dispose", () => gone.push(x)); return x; };
  const shape = watch(new THREE.BoxGeometry()), paint = watch(new THREE.MeshBasicMaterial({ map: watch(new THREE.Texture()) }));
  const level = () => {
    const group = new THREE.Group(), floor = watch(levelOwn(new THREE.PlaneGeometry())), look = watch(levelOwn(new THREE.MeshBasicMaterial({ map: paint.map })));
    const tile = watch(new THREE.BufferGeometry()); tile.userData.tileSource = shape; tile.index = shape.index;
    for (const k in shape.attributes) tile.setAttribute(k, shape.attributes[k]);
    const walls = watch(new THREE.InstancedMesh(shape, look, 2)), tiles = watch(new THREE.InstancedMesh(tile, paint, 2)), tex = watch(new THREE.DataTexture(new Uint8Array(4), 1, 1));
    group.add(new THREE.Mesh(floor, look), new THREE.Mesh(shape, paint), walls, tiles);
    return { lv: { group, bake: { tex } }, own: [floor, look, tile, walls, tiles, tex], tile };
  };

  it("lets go of each thing the level owns once, and of nothing shared", () => {
    const a = level(), b = level();
    releaseLevels([a.lv, b.lv]);
    expect(new Set(gone)).toEqual(new Set([...a.own, ...b.own]));
    expect(gone.length).toBe(a.own.length + b.own.length);
  });

  it("takes the shared index and attributes off a tile first, so three does not free their buffers with it", () => {
    const { lv, tile } = level();
    let left: unknown[] = ["not called"];
    tile.addEventListener("dispose", () => { left = [tile.index, ...Object.keys(tile.attributes)]; });
    releaseLevels([lv]);
    expect(left).toEqual([null]);
    expect(shape.index).not.toBe(null);
    expect(Object.keys(shape.attributes)).toContain("position");
  });
});
