import type { Terrain } from "../types";

/* ---- Terrain table (cell.terrainId points here) ----------------------
   APPEND-ONLY: textureSet() in 05-raycaster.js seeds floor textures by position, so an insert would change old maps' first-person floors. */
const TERRAINS: Terrain[] = [
  { terrainId: "stone",       name: "Stone",       passable: true, difficult: false, color: "#8f949d", pattern: "flag", blend: 0 },
  { terrainId: "cobblestone", name: "Cobblestone", passable: true, difficult: false, color: "#a69f92", pattern: "cobble", blend: 0 },
  { terrainId: "dirt",        name: "Dirt",        passable: true, difficult: false, color: "#977650", pattern: "speck", blend: 2 },
  { terrainId: "grass",       name: "Grass",       passable: true, difficult: false, color: "#74a25a", pattern: "tuft", blend: 4 },
  { terrainId: "wood_planks", name: "Wood planks", passable: true, difficult: false, color: "#bd9159", pattern: "plank", blend: 0 },
  { terrainId: "water",       name: "Water",       passable: true, difficult: true,  color: "#5d9ad0", pattern: "wave", blend: 5 },
  { terrainId: "mud",         name: "Mud",         passable: true, difficult: true,  color: "#725a45", pattern: "blob", blend: 3 },
  { terrainId: "rubble",      name: "Rubble",      passable: true, difficult: true,  color: "#807b73", pattern: "rubble", blend: 1 },
  { terrainId: "sand",        name: "Sand",        passable: true, difficult: false, color: "#d9c58f", pattern: "speck", blend: 3 },
  { terrainId: "snow",        name: "Snow",        passable: true, difficult: false, color: "#e4ebf2", pattern: "speck", blend: 6 },
  { terrainId: "ice",         name: "Ice",         passable: true, difficult: true,  color: "#b5d9ea", pattern: "crack", blend: 1 },
  { terrainId: "marble",      name: "Marble",      passable: true, difficult: false, color: "#d6d2ca", pattern: "vein", blend: 0 },
  { terrainId: "tile",        name: "Tile",        passable: true, difficult: false, color: "#b7a288", pattern: "check", blend: 0 },
  { terrainId: "carpet",      name: "Carpet",      passable: true, difficult: false, color: "#96383d", pattern: "weave", blend: 0 },
  { terrainId: "brick",       name: "Brick",       passable: true, difficult: false, color: "#a06450", pattern: "brick", blend: 0 },
  { terrainId: "gravel",      name: "Gravel",      passable: true, difficult: false, color: "#a39d92", pattern: "gravel", blend: 2 },
  { terrainId: "moss",        name: "Moss",        passable: true, difficult: false, color: "#6c8c4e", pattern: "tuft", blend: 4 },
  { terrainId: "swamp",       name: "Swamp",       passable: true, difficult: true,  color: "#5b7150", pattern: "reed", blend: 5 },
  { terrainId: "shallows",    name: "Shallows",    passable: true, difficult: false, color: "#8cc2da", pattern: "wave", blend: 5 },
  { terrainId: "basalt",      name: "Basalt",      passable: true, difficult: false, color: "#4d4a50", pattern: "crack", blend: 1 },
  { terrainId: "ash",         name: "Ash",         passable: true, difficult: false, color: "#8b8682", pattern: "speck", blend: 2 },
  { terrainId: "farmland",    name: "Farmland",    passable: true, difficult: false, color: "#86603c", pattern: "furrow", blend: 3 },
  { terrainId: "cave",        name: "Cave floor",  passable: true, difficult: false, color: "#7b746c", pattern: "gravel", blend: 1 },
  { terrainId: "leaves",      name: "Leaf litter", passable: true, difficult: false, color: "#a5743a", pattern: "leaf", blend: 4 },
  { terrainId: "straw",       name: "Straw",       passable: true, difficult: false, color: "#d1b558", pattern: "straw", blend: 2 },
];
/* blend: soft terrains with a higher rank bleed over their neighbours in the 2D view; 0 = hard edge. */

export { TERRAINS };
