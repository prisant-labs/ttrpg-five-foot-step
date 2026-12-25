// A Player copy that an older editor wrote. It stays in the browser until the next edit or the next hand-over, so a Bird's-eye page that is
// loaded again after an update reads it as it was written. The page does not know the catalog, so the ids are listed here.
/** The markers that version 0.7.1 and earlier left in a Player copy, and that playerView (src/core/model.ts) drops now. */
const OLD_MARKERS = new Set(["npc", "objective", "treasure"]);
/** Takes those markers out of a copy that was just read from the hand-over. A copy that today's editor wrote holds none, so it stays as it was. */
export function dropOldMarkers(copy: { levels: { objects: { typeId: string }[] }[] }): void {
  for (const level of copy.levels) level.objects = level.objects.filter((o) => !OLD_MARKERS.has(o.typeId));
}
