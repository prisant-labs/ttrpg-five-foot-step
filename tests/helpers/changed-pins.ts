/** The rows of a pinned hash file that a refresh would change or drop, one line each, old hash then new. A row that is only new is not listed. */
export function changedPins(pinned: Record<string, string>, now: Record<string, string>): string[] {
  return Object.keys(pinned).filter((k) => pinned[k] !== now[k])
    .map((k) => k + ": " + pinned[k].slice(0, 12) + " -> " + (now[k] ? now[k].slice(0, 12) : "no such map now"));
}
