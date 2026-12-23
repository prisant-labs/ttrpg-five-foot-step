// The one door to the town's drawing code. The page that will hold the town editor imports from here and from `../core`, and from nothing else in this folder.
// The drawing code reads a town and never changes one.
export { createTownView, drawTown, drawTownSteps, drawThumb } from './renderer'
export type { TownView, TownViewStats, Held, Kinds } from './renderer'
export type { Draft, DrawView } from './types'
