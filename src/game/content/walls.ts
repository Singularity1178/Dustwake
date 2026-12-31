// Every wall there is in the game, as something that can be built (data). Pure; no DOM.
//
// A wall is a tile, and what it looks like is its style (content/tiles.ts WS, content/halls.ts HW, content/houseWalls.ts).
// So a row here is a style, a name, and what it takes: `content/build.ts` makes a plan of each, and nothing else has to
// know of it. They all have the one shape every wall has (content/tiles.ts: WALL_RISE). A new wall style wants a row here.
//
// Built, a wall is a prop as everything built is (kind `stonewall` or `woodwall`), which is what is marked, damaged,
// repaired, refunded and saved; the tile under it follows the prop (world/area.ts: raiseWall).
import { HW } from "./halls";
import { WS } from "./tiles";
import { HOUSE_WALL_KINDS, type HouseWallKind } from "./houseWalls";
import type { ItemId } from "./items";

export interface WallRow {
  /** The tile's style. Saved with what is built, so never reuse one. */
  style: number;
  name: string;
  of: "stone" | "wood";
  cost: { item: ItemId; n: number }[];
  /** Up to 3 lines for the build menu (at most 34 characters each). */
  desc: string[];
}
const street = (k: HouseWallKind) => WS.HOUSE + HOUSE_WALL_KINDS.indexOf(k);
const stone = (n: number) => [{ item: "stone" as ItemId, n }], cut = (n: number) => [{ item: "cut_stone" as ItemId, n }], planks = (n: number) => [{ item: "planks" as ItemId, n }], wood = (n: number) => [{ item: "wood" as ItemId, n }];

/** In the order the build menu shows them: the plain ones first, then by where they are from. */
export const WALLS: Readonly<Record<string, WallRow>> = {
  // ---- plain, from what lies about
  rough: { style: HW.ROUGH, name: "ROUGH STONE WALL", of: "stone", cost: stone(2), desc: ["COURSED RUBBLE, AS IN THE", "PASSAGES OF THE HALLS."] },
  rock: { style: HW.ROCK, name: "PILED ROCK WALL", of: "stone", cost: stone(2), desc: ["BARE ROCK, HEAPED AND WEDGED.", "PASSES FOR THE REAL THING."] },
  log: { style: street("log"), name: "LOG WALL", of: "wood", cost: wood(2), desc: ["WHOLE LOGS WITH MOSS PACKED", "BETWEEN THEM."] },
  plank: { style: street("plank"), name: "PLANK WALL", of: "wood", cost: planks(1), desc: ["UPRIGHT BOARDS ON A FRAME."] },
  // ---- the towns and villages, from the street
  timber: { style: street("timber"), name: "TIMBER FRAME WALL", of: "wood", cost: planks(2), desc: ["AN OAK FRAME FILLED WITH", "LIMEWASHED PLASTER."] },
  daub: { style: street("daub"), name: "WATTLE AND DAUB WALL", of: "wood", cost: wood(1), desc: ["CLAY AND STRAW OVER WOVEN", "STICKS. CHEAP, AND LOOKS IT."] },
  lapped: { style: street("lapped"), name: "WEATHERBOARD WALL", of: "wood", cost: planks(1), desc: ["TARRED BOARDS, LAPPED TO SHED", "THE RAIN."] },
  brick: { style: street("brick"), name: "RED BRICK WALL", of: "stone", cost: cut(1), desc: ["BRICK ON A STONE FOOTING."] },
  townstone: { style: street("stone"), name: "TOWN STONE WALL", of: "stone", cost: cut(2), desc: ["DRESSED BLOCKS OVER A PLINTH.", "WHAT THE GUILD BUILDS WITH."] },
  fieldstone: { style: street("rubble"), name: "FIELDSTONE WALL", of: "stone", cost: stone(3), desc: ["STONES FROM THE FIELD UNDER", "MANY COATS OF LIMEWASH."] },
  rampart: { style: WS.RAMPART, name: "RAMPART WALL", of: "stone", cost: cut(3), desc: ["THE TOWN WALL'S OWN STONE,", "WITH A PARAPET ALONG THE TOP."] },
  // ---- the rooms behind their doors
  plaster: { style: WS.PLASTER, name: "PLASTER AND OAK WALL", of: "wood", cost: planks(2), desc: ["PLASTER OVER A TIMBER WAINSCOT.", "A PARLOUR'S WALL."] },
  panel: { style: WS.PANEL, name: "OAK PANEL WALL", of: "wood", cost: planks(3), desc: ["RAISED WALNUT FIELDS FROM", "FLOOR TO CEILING."] },
  ashlar: { style: WS.STONE, name: "WARM ASHLAR WALL", of: "stone", cost: cut(2), desc: ["SMOOTH WARM STONE BETWEEN A", "CORNICE AND A PLINTH."] },
  sootbrick: { style: WS.BRICK, name: "SMITHY BRICK WALL", of: "stone", cost: cut(1), desc: ["BRICK, BLACKENED BY YEARS OF", "FORGE SMOKE."] },
  cabin: { style: WS.LOGS, name: "CABIN WALL", of: "wood", cost: wood(2), desc: ["ROUND LOGS UNDER A PLATE, AS", "THEY BUILD IN BRACKEN."] },
  tarred: { style: WS.TARRED, name: "TARRED BOARD WALL", of: "wood", cost: planks(1), desc: ["AS THEY BUILD IN MARSH END.", "THE TIDE MARK COMES WITH IT."] },
  limewash: { style: WS.RUBBLE, name: "LIMEWASHED WALL", of: "stone", cost: stone(3), desc: ["FIELDSTONE, WASHED WHITE, AS", "THEY BUILD IN DALE."] },
  // ---- the halls
  royal: { style: HW.ROYAL, name: "THRONE HALL WALL", of: "stone", cost: cut(3), desc: ["PALE ASHLAR BETWEEN PILASTERS,", "UNDER A GILT COURSE."] },
  colonnade: { style: HW.COLONNADE, name: "BLIND ARCH WALL", of: "stone", cost: cut(3), desc: ["TALL DRESSED STONE WITH AN", "ARCH LET INTO EVERY BAY."] },
  arcane: { style: HW.ARCANE, name: "SIGN SLATE WALL", of: "stone", cost: cut(3), desc: ["BLUE SLATE PANELS CUT WITH", "SIGNS NOBODY READS NOW."] },
  frieze: { style: HW.FRIEZE, name: "CARVED FRIEZE WALL", of: "stone", cost: cut(3), desc: ["PALE STONE WITH A RUNNING KEY", "PATTERN ALONG IT."] },
  niche: { style: HW.NICHE, name: "CHAPEL NICHE WALL", of: "stone", cost: cut(2), desc: ["WARM SANDSTONE WITH POINTED", "NICHES FOR CANDLES."] },
  wainscot: { style: HW.WAINSCOT, name: "LIBRARY WALL", of: "wood", cost: planks(3), desc: ["OAK WAINSCOT UNDER OLD", "BROWNED PLASTER."] },
  firebrick: { style: HW.FORGE, name: "FIREBRICK WALL", of: "stone", cost: cut(2), desc: ["THE ARTIFICERY'S BRICK. DOES", "NOT MIND THE HEAT."] },
  strong: { style: HW.STRONG, name: "IRON BOUND WALL", of: "stone", cost: [...cut(2), { item: "iron_ingot", n: 1 }], desc: ["GREAT BLOCKS BANDED WITH IRON,", "AS ROUND THE TREASURY."] },
  pegrail: { style: HW.PEGRAIL, name: "ARMORY WALL", of: "stone", cost: [...cut(1), ...planks(1)], desc: ["GREY STONE WITH A RAIL OF", "PEGS FOR BLADES."] },
  billet: { style: HW.BILLET, name: "BARRACKS WALL", of: "stone", cost: [...stone(1), ...planks(1)], desc: ["ROUGH STONE OVER UPRIGHT", "BOARDING."] },
  gaol: { style: HW.DUNGEON, name: "GAOL WALL", of: "stone", cost: stone(3), desc: ["UNDRESSED STONE THAT NEVER", "QUITE DRIES. IRON RINGS."] },
  scullery: { style: HW.SCULLERY, name: "TILED KITCHEN WALL", of: "stone", cost: cut(2), desc: ["LIMEWASH OVER GLAZED TILES.", "WIPES CLEAN."] },
  ribbed: { style: HW.RIBBED, name: "RIBBED BLACK WALL", of: "stone", cost: cut(3), desc: ["BLACK STONE BETWEEN RIBS, WITH", "A CHANNEL MANA ONCE RAN IN."] },
  larder: { style: HW.LARDER, name: "STOREROOM WALL", of: "stone", cost: cut(2), desc: ["PLAIN BIG BLOCKS UNDER A RAIL", "OF HOOKS. TALLIES SCRATCHED ON."] },
  grotto: { style: HW.GROTTO, name: "GARDEN ROCK WALL", of: "stone", cost: stone(3), desc: ["WET ROCK AND ROOTS OVER A", "BRICK FOOTING."] },
  quarried: { style: HW.QUARRIED, name: "QUARRIED WALL", of: "stone", cost: stone(3), desc: ["CUT IN LONG LIFTS, WITH THE", "MARKS OF THE PICKS LEFT ON."] },
  cutrock: { style: HW.CUT, name: "CUT ROCK WALL", of: "stone", cost: stone(2), desc: ["A QUARRY FACE UNDER A BROKEN", "TOP."] },
};
/** Rock that was only ever cut into, not laid by anybody. */
const BARE: ReadonlySet<number> = new Set([HW.ROCK, HW.CUT]);
const BY_STYLE = new Map(Object.entries(WALLS).filter(([, r]) => !BARE.has(r.style)).map(([id, r]) => [r.style, `wall_${id}`]));
/** The plan (content/build.ts: RECIPES) a wall of this style is of, if somebody laid it: what one that was always there is worth, taken apart. */
export const planOfWall = (style: number): string | undefined => BY_STYLE.get(style);
/** The prop a built wall is, by what it is made of. */
export const WALL_KIND = { stone: "stonewall", wood: "woodwall" } as const;
