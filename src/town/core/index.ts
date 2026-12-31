// The one door to the town editor's core. The interface imports from here and from nowhere deeper.
export { newTown, saveTown, loadTown, TownFileError, MIN_SIZE, MAX_SIZE } from './document'
export { createStore } from './store'
export { ROADS, ROAD_ORDER, WATERS, WATER_ORDER, BUILDINGS, BUILDING_ORDER, ROOFS, CROPS, CROP_ORDER, FIELD_EDGES, WOODS, WOOD_ORDER, WALLS, WALL_ORDER, STYLES, LISTS, LIST_WORD } from './kinds'
export { OBJECT_GROUPS, OBJECTS, findObjects } from './catalog'
export { SHAPES, rectFromDrag, circleFromDrag, polyFromClicks, freeFromHand, brushFromHand, outlineOf, boxOf, centreOf, inShape, cornersOf, moveShape, turnShape, moveCorner, addCorner, removeCorner, edgeAt, toCorners, longSide } from './shapes'
export { frameOf, handlesFor, handleAt, startHandle, turnedTo, withoutPoint, withPointAt, SNAP } from './handles'
export * from './edits'
export { snapToRoad, roadWidth } from './roads'
export { roundLine } from './geometry'
export { drawnLine } from './straight'
export { buildScene, hitAt, traceAt, inBox, centreOfItem, heightOf } from './scene'

// The types of the document, its entries, shapes and handles, and of what the modules above work out from them.
export type * from './types'
export type { CatalogObject, ObjectGroup } from './catalog'
export type { Store, TownEdit, StoreEvent, Step, Change } from './store'
export type { Scene, Hit } from './scene'
