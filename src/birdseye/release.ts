// Letting go of a map's own graphics memory when another map takes its place (#184). No page and no WebGL, so tests/birdseye-release.test.ts can load it.
// Part of the Bird's-eye page (src/birdseye/).

/* Three frees what the graphics card holds for a geometry, a material or an instanced mesh only when its dispose() is called. Most of what a level is drawn with is shared by every map: the shapes in GEO and the caches beside it,
   the materials of mat(), the pictures of tex(), the soft shadows' and the pins' materials. Letting go of one of those would make the next map upload it again, so nothing is let go because it "looks unused":
   buildLevel and its helpers mark what they make for one level only, with levelOwn, at the place where they make it. */
/** Marks a geometry or a material as made for one level only, and returns it. */
export function levelOwn(x?: Loose) { x.userData.levelOwn = true; return x; }

/** Lets go of what the levels alone use. The shared shapes, materials and pictures stay. Take the levels out of the scene first. */
export function releaseLevels(levels?: Loose) {
  const own = new Set<Loose>();
  for (const lv of levels) {
    lv.group.traverse((o?: Loose) => {
      if (o.isInstancedMesh) o.dispose(); // the places and colours of the instances are kept on the mesh, not on its geometry
      const g = o.geometry;
      if (g && g.userData.tileSource) { // a batched tile (batchProps) owns its bounding sphere only: its index and attributes belong to the shared shape, so they are taken off first
        g.setIndex(null); for (const name of Object.keys(g.attributes)) g.deleteAttribute(name);
        own.add(g);
      } else if (g && g.userData.levelOwn) own.add(g);
      if (o.material && o.material.userData.levelOwn) own.add(o.material);
    });
    if (lv.bake) own.add(lv.bake.tex);
  }
  for (const x of own) x.dispose();
}
