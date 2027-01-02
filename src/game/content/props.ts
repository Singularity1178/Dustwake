// Prop kind definitions (data). Sprites stay procedural in art/props.ts (keyed by
// kind); behaviour that used to be scattered `kind === "..."` checks in the game
// class lives here.

import { SIGNS } from "./town";
import type { LightHabit } from "./daycycle";
import type { ItemId } from "./items";
import type { StationId } from "./crafting";
import { GATE_STAIR, STAIR_CHEEK, STAIR_CHEEK_TOP } from "./geography";
import { VILLAGES } from "./villages";
import { MANA_COL } from "./mana";
import type { Side } from "./facing";

export interface PropLightDef {
  dx: number; dy: number; rad: number; col: [number, number, number]; int: number; flick: number;
  /** "lit": only emitted while the prop is lit. "always": emitted unconditionally. */
  when: "lit" | "always";
}

export interface PropKindDef {
  /** What it is called, where its kind's own name would not do (`barrel` does, `conduit` does not). */
  title?: string;
  /** Generic inventory, separate from a one-shot story container. */
  storage?: { slots: number };
  /** Reuse existing art without reusing its gameplay kind. */
  art?: string;
  /** Collision footprint [w, h], centred on x, ending at y. */
  box?: [number, number];
  /** Its footprint when it is turned to face west or east. Absent: as it is. */
  turned?: [number, number];
  /** It is a wall tile (content/walls.ts): the tile is what is drawn, stands in the way and stops light, and it follows the prop. */
  tile?: boolean;
  /** A footprint that only blocks while the prop is open: a stairwell is flat ground until it is dug out, then a hole. */
  openBox?: [number, number];
  /** A footprint that only blocks while the prop is shut: a barred door. */
  shutBox?: [number, number];
  /** It takes blows, and gives way once this much damage has been done to it (sim/sturdy.ts). */
  strength?: number;
  /** Using it (E) runs this rule of content/interactions.ts, from `reach` px. */
  use?: string;
  /** It can be picked (E), and is gone then: what it gives. */
  pick?: { item: ItemId; n: number };
  /** Sorted just in front of the wall it hangs on. */
  wallMounted?: boolean;
  /** Which state selects the alternate sprite. Default "open". */
  alt?: "lit" | "taken" | "open";
  light?: PropLightDef;
  /**
   * How this light is kept where people live (content/daycycle.ts: LightHabit): lit and put out with the day. Only
   * areas marked `tended` follow it. The same torch burns on untended in the halls, and whatever the golem builds is
   * the golem's to keep lit.
   */
  habit?: LightHabit;
  /** Window glass: what glows in it is the day outside, so it is as bright as the sun is up (indoors too, where no lamp keeps hours). */
  daylit?: boolean;
  /** Fire visuals while lit. */
  fire?: { big: boolean; embers: number; emberDy: number; /** Flame height offset (px, down) from the torch-height default: a campfire burns on the ground. */ dy?: number };
  /** Horizontal offset of an item icon resting on the prop. */
  itemDx?: number;
  /** A teleportation rune site (see content/runes.ts). Drawn as a floor circle, not a sprite. */
  rune?: boolean;
  /** Interacting shows this text (ruins, landmarks). */
  examine?: string;
  /** What it shows instead of a buildable that is damaged, or broken (content/durability.ts). Absent: `examine`. */
  examineDamaged?: string;
  examineBroken?: string;
  /** Lies flat on the ground: always drawn beneath actors. */
  flat?: boolean;
  /** Foliage that sways in the wind (presentation only): the sprite's upper part shifts by up to 1px. */
  sway?: boolean;
  /**
   * A work station: interacting runs the `station` rule, whose `useStation`
   * effect asks presentation to open this UI (see content/crafting.ts).
   */
  station?: StationId;
  /** Trails smoke (presentation only): a chimney pot. `z` is the height it leaves at, `rate` puffs per second. */
  smoke?: { dx: number; z: number; rate: number };
}

/** Light-rune light: blue-white and perfectly steady (it is not a flame). Fire is orange and never still. */
const RUNE_COL: [number, number, number] = [0.62, 0.8, 1];
const FIRE_COL: [number, number, number] = [1, 0.64, 0.33];

/**
 * The market town (Westwake) and the rooms behind its doors. Art: art/propsTown.ts.
 * Nothing here has gameplay: no shop sells, no bench crafts, nothing stores. The
 * town reuses the dungeon's furniture where it fits (tables, chairs, racks,
 * barrels, the wall torch) and the surface's torch post and foliage.
 */
const TOWN_PROPS: Record<string, PropKindDef> = {
  // ---- light runes: the streets and shops that can pay for them
  rune_lamp: { box: [6, 4], habit: "rune", light: { dx: 0, dy: -14, rad: 118, col: RUNE_COL, int: 0.95, flick: 0, when: "always" } },
  rune_sconce: { wallMounted: true, habit: "rune", light: { dx: 0, dy: 8, rad: 124, col: RUNE_COL, int: 0.9, flick: 0, when: "always" } },
  runestand: { box: [8, 4], light: { dx: 0, dy: -6, rad: 116, col: RUNE_COL, int: 0.85, flick: 0, when: "always" } },
  // ---- fire: everyone else (plus the dungeon's wall torch and the surface's torch post, as they are)
  lantern: { wallMounted: true, habit: "fire", light: { dx: 0, dy: 8, rad: 96, col: FIRE_COL, int: 0.85, flick: 0.16, when: "always" } },
  /** An iron stand of tallow candles: what a room burns when it cannot hang a light rune. */
  candlestand: { box: [6, 4], light: { dx: 0, dy: -6, rad: 104, col: FIRE_COL, int: 0.85, flick: 0.14, when: "always" } },
  // ---- a window with a light behind it, laid over the painted window (variants: fire / rune, ground floor / upper)
  winglow: { wallMounted: true, habit: "window", light: { dx: 0, dy: 12, rad: 46, col: [1, 0.68, 0.36], int: 0.5, flick: 0.07, when: "always" } },
  winglow_rune: { wallMounted: true, art: "winglow", habit: "window", light: { dx: 0, dy: 12, rad: 52, col: RUNE_COL, int: 0.5, flick: 0, when: "always" } },
  winglow_up: { wallMounted: true, art: "winglow", habit: "window" },
  // ---- hanging signs: one art, a kind per house so each reads its own line (content/town.ts: SIGNS)
  shopsign: { wallMounted: true },
  ...Object.fromEntries(SIGNS.map(([kind, text]) => [kind, { wallMounted: true, art: "shopsign", examine: text } satisfies PropKindDef])),
  // ---- landmarks: the town's history, in the order it happened
  well: { box: [20, 10], examine: "THE OLD VILLAGE WELL. THE RIM IS WORN SMOOTH BY MORE HANDS THAN YOU CAN COUNT. THE TOWN GREW OUTWARD FROM HERE." },
  keepstatue: { box: [18, 10], art: "statue", examine: "A STATUE FROM THE GATE OF THE SANCTUM, HAULED HERE LONG AGO AND SET UPRIGHT. NOBODY REMEMBERS WHO IT WAS. SOMEONE STILL LEAVES FLOWERS." },
  keepstone: { wallMounted: true, examine: "DRESSED STONE, OLDER THAN THE WALL AROUND IT. THE SAME CUT AS THE HALLS YOU WOKE IN. THE TOWN WAS BUILT FROM WHAT THE SANCTUM LEFT ABOVE GROUND." },
  marketcross: {
    box: [26, 12], light: { dx: 0, dy: -22, rad: 132, col: RUNE_COL, int: 1, flick: 0, when: "always" },
    examine: "THE CHARTER STONE. BY GRANT OF THE ALIGARCH THRONE, WESTWAKE HOLDS MARKET EVERY SEVENTH DAY. THE LIGHT RUNE AT ITS HEAD HAS NEVER GONE OUT.",
  },
  noticeboard: { box: [20, 4], examine: "NOTICES. MARKET ON THE SEVENTH DAY. HAULERS FOR HIRE AT THE STONE YARD. LOST: ONE GOAT. THE GUILD PAYS FOR NEWS OF THE OLD RUIN EAST OF TOWN." },
  waymark: { box: [8, 4], examine: "NORTH TO THE HONEY TRACK FOR BRACKEN. SOUTH TO MARSH END, OVER THE BROOK. FOR DALE GO WEST THROUGH WESTWAKE." },
  milestone: { box: [8, 5], examine: "A MILESTONE. WEST: WESTWAKE. EAST: NOTHING IS CARVED. SOMEONE HAS SCRATCHED BELOW IT: RUINS. KEEP OUT." },
  // the Throne's own stones: the same cut as the old one, newer, lettered by a guild hand, and they say more
  kingsmilestone: { box: [8, 5], art: "milestone", examine: "A MILESTONE, SQUARE AND CLEAN. THE THRONE ROAD RUNS NORTH AND SOUTH FROM HERE, AS FAR AS A STONE CAN SAY. WEST: WESTWAKE. EAST, WHERE A TRACK LEAVES THE ROAD, THE STONE IS BLANK." },
  kingsmilestone_w: { box: [8, 5], art: "milestone", examine: "EAST: WESTWAKE. WEST: TAKE THE FIRST TURN NORTH FOR DALE. THE ROAD WAS LAID BY LABOUR GOLEMS. IT IS THE BEST ROAD FOR FOUR DAYS." },
  // ---- labour: what the golems that haul and lift leave behind (there are none here to see)
  golempad: { flat: true, examine: "A GOLEM STAND: A SLAB WORN INTO TWO FLAT HOLLOWS, AN IRON RING FOR THE TETHER. LABOUR GOLEMS ARE STOOD HERE WHEN THERE IS NOTHING TO HAUL." },
  yokerack: { box: [24, 5], examine: "CARRYING YOKES AND A STONE HOD, CUT FAR TOO WIDE FOR HUMAN SHOULDERS. THE GRIPS ARE WORN TO THE SHAPE OF BROAD, FINGERLESS HANDS." },
  tallyboard: { box: [12, 4], examine: "A TALLY SLATE. STAND 1: STONE, 40 LOADS. STAND 2: TIMBER. STAND 3: GOODS FOR THE MARKET. NO NAMES, ONLY NUMBERS." },
  stonestack: { box: [24, 9], examine: "CUT STONE, STACKED TWO HIGH. EACH BLOCK HAS AN IRON LIFTING RING, POLISHED BRIGHT. NO MAN LIFTS THESE." },
  scaffold: { box: [36, 5], examine: "A HOUSE GOING UP. THE BEAMS WAITING BELOW ARE TOO HEAVY FOR A WORK GANG. THE TOWN IS STILL GROWING." },
  crane: { box: [22, 9], examine: "A HOIST. ITS CAPSTAN BARS ARE SET CHEST-HIGH TO SOMETHING TALLER THAN A MAN, AND WORN SMOOTH WHERE IT PUSHES." },
  timberstack: { box: [32, 8] },
  // ---- streets, market, yards
  stall: { box: [34, 9] }, wagon: { box: [34, 10] }, haybale: { box: [14, 7] }, trough: { box: [20, 6] }, hitchpost: { box: [18, 3] },
  woodpile: { box: [20, 7] }, fence: { box: [16, 4] }, fence_v: { box: [4, 16] }, planter: { box: [14, 5] }, coop: { box: [18, 7] },
  laundry: { sway: true }, chimney: { smoke: { dx: 0, z: 5, rate: 2.2 } },
  /** The Throne's colours on a pole: outside the Guild, the Reeve's Hall and the gate, so nobody forgets whose town this is. */
  bannerpole: { box: [4, 3], sway: true },
  /** A town tree: the surface's tree, felled the same way (content/harvest.ts), leaving the same stump. */
  towntree: { box: [10, 6], art: "tree", alt: "taken", sway: true },
  // ---- what the town shares with the halls only by sight. The halls' anvil is a working station and their racks
  // and stands are what an age left of them; the town's are whole, and nobody's to use yet (the town is appearance only).
  townanvil: { box: [14, 6], turned: [8, 11], art: "anvil" }, shoprack: { box: [24, 6] }, shopstand: { box: [10, 5] },
  // ---- shop fittings (interiors)
  counter: { box: [46, 9] }, bar: { box: [78, 10] }, goodshelf: { wallMounted: true }, displaycase: { box: [14, 7] },
  mannequin: { box: [10, 5] }, clothrack: { box: [28, 6] }, loom: { box: [28, 9] }, mirror: { wallMounted: true }, screen: { box: [24, 5] },
  kegrack: { box: [32, 9] }, roundtable: { box: [18, 9] }, stool: { box: [6, 4] }, stairs_up: { box: [20, 12] }, dummy: { box: [8, 4] },
  roundtable_lit: { box: [18, 9], art: "roundtable", light: { dx: 0, dy: -8, rad: 70, col: FIRE_COL, int: 0.6, flick: 0.12, when: "always" } },
  fireplace: { box: [38, 8], light: { dx: 0, dy: 4, rad: 168, col: [1, 0.56, 0.26], int: 0.95, flick: 0.24, when: "always" } },
  smithforge: { box: [34, 12], turned: [14, 30], light: { dx: 0, dy: 2, rad: 160, col: [1, 0.48, 0.2], int: 0.95, flick: 0.28, when: "always" } },
  quench: { box: [16, 7] }, toolrack: { wallMounted: true }, coalbin: { box: [14, 7] }, ingots: { box: [12, 5] }, grindstone: { box: [12, 6] },
  shieldwall: { wallMounted: true }, armordisplay: { box: [10, 5] }, gembench: { box: [28, 9] }, trophy: { wallMounted: true },
  bellows: { box: [18, 8], examine: "THE GREAT BELLOWS. ITS CRANK IS SET HIGH AND STIFF, AND THE FLAGSTONE UNDER IT IS WORN INTO TWO FLAT HOLLOWS. NO APPRENTICE TURNS THIS." },
  cellarhatch: { flat: true, examine: "THE CELLAR HATCH, CUT WIDE. THE RAMP BELOW IS SCORED BY SOMETHING HEAVY AND FLAT-FOOTED THAT CARRIES THE KEGS UP." },
  crownplaque: { wallMounted: true, examine: "A CROWN OF BEATEN TIN, NAILED OVER THE HEARTH. THE REAL ONE, THEY SAY, WAS LOST WITH THE SANCTUM." },
  /** The guild's board: E reads what is pinned to it (content/guild.ts, screens/board.ts). */
  questboard: { wallMounted: true, use: "questboard" },
};

/**
 * The hunters' camp in the north-west wood (surface.ts: the camp; art/propsFolk.ts). The surface is not `tended`, so
 * the fire burns day and night like everything the wild keeps.
 */
const FOLK_PROPS: Record<string, PropKindDef> = {
  campfire: {
    box: [14, 6], alt: "lit",
    light: { dx: 0, dy: -5, rad: 104, col: [1, 0.6, 0.3], int: 0.95, flick: 0.24, when: "lit" },
    fire: { big: true, embers: 4, emberDy: 8, dy: 9 },
  },
  leanto: { box: [26, 6] },
  bedroll: { flat: true },
  peltrack: { box: [18, 4] },
  seatlog: { box: [20, 4] },
};

/**
 * Beside the roads (wayside.ts; art/propsWay.ts): the halts people stop at for the night, and where their journeys end.
 * A halt's fire is cold until somebody camping there has lit it (sim/travel.ts).
 */
const WAY_PROPS: Record<string, PropKindDef> = {
  haltfire: {
    art: "campfire", box: [14, 6], alt: "lit",
    light: { dx: 0, dy: -5, rad: 108, col: [1, 0.6, 0.3], int: 0.95, flick: 0.24, when: "lit" },
    fire: { big: true, embers: 4, emberDy: 8, dy: 9 },
    examine: "A RING OF STONES, BLACK WITH YEARS OF OTHER PEOPLE'S SUPPERS. WHOEVER LEAVES LAST LEAVES A LITTLE DRY WOOD FOR WHOEVER COMES NEXT.",
  },
  haltstone: { art: "milestone", box: [8, 5], examine: "A HALT STONE. A DAY'S ROAD TO THE NEXT OF THEM FOR A LADEN WAGON. WATER FOR THE BEASTS, AND NO FIRES UNDER THE TREES. BY ORDER OF THE THRONE'S ROADS." },
  wayhouse: {
    box: [92, 24], light: { dx: 20, dy: -18, rad: 104, col: FIRE_COL, int: 0.85, flick: 0.16, when: "always" },
    examine: "A WAYHOUSE. STABLING BELOW AND STRAW ABOVE. UNTIL THE PLACE ITSELF IS BUILT, THIS IS WHERE EVERY JOURNEY TO IT ENDS, HORSES AND ALL.",
  },
  roadgate: {
    box: [94, 24], light: { dx: -21, dy: -18, rad: 110, col: FIRE_COL, int: 0.9, flick: 0.16, when: "always" },
    examine: "A GATEHOUSE OF THE THRONE'S CUSTOMS. THE ROAD GOES ON BEYOND IT, INTO SOMEBODY ELSE'S COUNTRY. THERE IS A TOLL FOR WAGONS, A FORM FOR GOLEMS, AND NO ENTRY FOR EITHER TODAY.",
  },
  waymouth: { flat: true },
};

/**
 * A goblin camp (goblinCamp.ts; art/propsGoblin.ts). What they live in comes down under a few blows and pays its poles
 * back as wood (content/harvest.ts); the rest is only what it is. `goblin_rattle` makes a noise when the golem walks
 * through it (sim/goblins.ts).
 */
const GOBLIN_PROPS: Record<string, PropKindDef> = {
  goblin_fire: {
    box: [24, 8], alt: "lit",
    light: { dx: 0, dy: -5, rad: 132, col: [1, 0.58, 0.28], int: 1, flick: 0.26, when: "lit" },
    fire: { big: true, embers: 6, emberDy: 8, dy: 9 },
    examine: "A FIRE IN A SCRAPED PIT. WHAT IS ON THE SPIT HAD MORE RIBS THAN A SHEEP DOES.",
  },
  goblin_tent: { box: [28, 9], alt: "taken" },
  goblin_hall: { box: [44, 12], alt: "taken" },
  goblin_burrow: { box: [30, 9], examine: "A HOLE DUG INTO A BANK AND ROOFED WITH BRANCHES. IT SMELLS OF WET DOG AND OLD ONIONS. SOMETHING HAS SLEPT HERE FOR YEARS." },
  goblin_nest: { flat: true },
  goblin_hoard: { box: [38, 10], examine: "A CARTWHEEL, A KETTLE, HALF A CHAIR, SOMEBODY'S LEFT BOOT. NONE OF IT WAS BOUGHT. THE GOOD THINGS ARE KEPT NEAREST THE TOP." },
  goblin_pen: { box: [48, 24], examine: "A SHEEP PEN MADE OF OTHER PEOPLE'S FENCES. THERE IS PLENTY OF WOOL ON THE GROUND. THERE ARE NO SHEEP." },
  goblin_racks: { box: [24, 4] },
  goblin_perch: { box: [22, 6], examine: "A LOOKOUT'S PERCH. THE PLANKS HAVE SOMEBODY'S CUTTING MARK ON THEM. THE NAILS DO NOT MATCH." },
  goblin_stakes: { box: [28, 5], examine: "STAKES, SHARPENED WITH TEETH BY THE LOOK OF IT. THEY POINT AT WHOEVER COMES UP THE PATH." },
  goblin_rattle: {},
  goblin_totem: { box: [8, 4], sway: true, examine: "A POST WITH SKULLS UP IT AND A PAINTED RAG AT THE TOP. EVERY TRIBE HAS ITS OWN. IT MEANS: THIS IS OURS." },
  goblin_marker: { box: [4, 3], examine: "A SKULL ON A STICK. THE STICK LEANS THE WAY YOU ARE GOING. IT IS NOT AN INVITATION." },
  goblin_bones: { flat: true },
  goblin_snare: { flat: true },
};

/**
 * What people have at home (homeInteriors.ts; art/homeFittings.ts). Nothing here can be built, used or taken: it is
 * somebody's. Beds are drawn flat, so that whoever is in one lies on top of it. Lamps and fires carry the `house` and
 * `hearth` habits: they burn while somebody is in and up (sim/homes.ts).
 */
const CANDLE: PropLightDef = { dx: 0, dy: -8, rad: 74, col: FIRE_COL, int: 0.66, flick: 0.13, when: "always" };
const HEARTH_COL: [number, number, number] = [1, 0.56, 0.26];
const HOME_PROPS: Record<string, PropKindDef> = {
  homebed: { flat: true, box: [16, 27] }, doublebed: { flat: true, box: [28, 28] },
  nightstand: { box: [10, 5], habit: "house", light: { ...CANDLE, rad: 58, int: 0.56 } },
  washstand: { box: [12, 5] }, trunk: { box: [18, 7] }, homechair: { box: [8, 5] },
  wardrobe: { box: [22, 7], examine: "SUNDAY CLOTHES, AND SOMETHING FOLDED VERY SMALL AT THE BACK. IT SMELLS OF LAVENDER. YOU CLOSE IT AGAIN." },
  worktop: { box: [32, 8], examine: "TOMORROW'S SUPPER, HALF CHOPPED. THE KNIFE IS SHARPER THAN ANYTHING THE GATE WATCH CARRIES." },
  dresser: { box: [30, 7], examine: "THE GOOD PLATES. NOBODY EATS OFF THEM. THEY ARE FOR LOOKING AT." },
  hometable: { box: [32, 10], habit: "house", light: CANDLE },
  rocker: { box: [12, 5], examine: "A ROCKING CHAIR. THE FLOOR UNDER IT IS WORN IN TWO SHORT GROOVES. IT IS STILL WARM." },
  homehearth: { box: [38, 8], alt: "lit", habit: "hearth", light: { dx: 0, dy: 4, rad: 156, col: HEARTH_COL, int: 0.92, flick: 0.24, when: "lit" } },
  firepan: { box: [20, 8], alt: "lit", habit: "hearth", light: { dx: 0, dy: 2, rad: 116, col: HEARTH_COL, int: 0.84, flick: 0.22, when: "lit" }, examine: "NO CHIMNEY, SO NO WOOD: A PAN OF BRACKEN CHARCOAL AND A POT ON THREE LEGS. IT BUBBLES AT YOU." },
  bakeoven: { box: [40, 12], alt: "lit", habit: "hearth", light: { dx: 0, dy: 2, rad: 148, col: [1, 0.5, 0.22], int: 0.95, flick: 0.2, when: "lit" }, examine: "THE BREAD OVEN. IT WAS BUILT FIRST AND THE HOUSE WAS BUILT ROUND IT. HANDS WOULD BE NO USE IN THERE. YOURS MIGHT." },
  logbasket: { box: [12, 5] },
  homelamp: { art: "lantern", wallMounted: true, habit: "house", light: { dx: 0, dy: 8, rad: 92, col: FIRE_COL, int: 0.8, flick: 0.14, when: "always" } },
  homerune: { art: "rune_sconce", wallMounted: true, habit: "house", light: { dx: 0, dy: 8, rad: 118, col: RUNE_COL, int: 0.86, flick: 0, when: "always" } },
  tradepegs: { wallMounted: true }, keepshelf: { wallMounted: true, examine: "KEEPSAKES. A WREN CARVED FROM A SPOON. A TOOTH. TWO FINGERS OF A STONE HAND, DUG UP WITH THE TURNIPS." },
  dutyboard: { wallMounted: true, examine: "THE ROTA. DAY COMPANY, NIGHT COMPANY. SOMEONE HAS WRITTEN YOUR DESCRIPTION AT THE BOTTOM: LARGE. STONE. UNFAILINGLY POLITE. WATCH IT." },
  homebooks: { box: [22, 7], examine: "A HISTORY OF THE THRONE IN NINE VOLUMES. THE SANCTUM UNDER THE HILL HAS ONE LINE, IN THE FOURTH. IT IS WRONG." },
  homedesk: { box: [28, 8], habit: "house", light: { ...CANDLE, dx: 9 }, examine: "LETTERS, TIED IN RIBBON. THE TOP ONE BEGINS: MY DEAREST. YOU LEARN NOTHING BY READING ON, AND DO NOT." },
  // ---- the corner of the room that is work
  doughtrough: { box: [32, 8] }, breadrack: { box: [24, 6], examine: "LOAVES, COOLING. ONE FOR EVERY DOOR ON OLD LANE, AND ONE WITH A BITE OUT OF IT." },
  spinwheel: { box: [18, 6], examine: "A SPINNING WHEEL. THE TREADLE IS WORN TO THE SHAPE OF ONE PARTICULAR FOOT." },
  lambpen: { box: [30, 12], examine: "A LAMB, BROUGHT IN OUT OF THE COLD. IT REGARDS YOU AS IT WOULD ANY OTHER BOULDER." },
  shavehorse: { box: [28, 7], examine: "A SHAVING HORSE, A HALF-MADE CASK, AND A DRIFT OF CURLS UNDERNEATH THAT NOBODY HAS EVER SWEPT." },
  cat: { flat: true, examine: "A CAT. IT HAS SEEN YOU. IT IS NOT GOING TO TELL ANYONE." },
  boots: { flat: true }, broom: {},
};

/**
 * What stands in the works (works.ts): the mana reserve and its lines, the garden, the stores and the head of the quarry. Art: art/propsSanctum.ts.
 * A mana part is one kind however battered it is: how sound it is, is its hit points (content/durability.ts).
 */
const SANCTUM_PROPS: Record<string, PropKindDef> = {
  // ---- collectors, and the crystals of the reserve
  collector: {
    box: [10, 6], light: { dx: 0, dy: -16, rad: 58, col: MANA_COL, int: 0.55, flick: 0.03, when: "always" },
    examine: "A COLLECTOR. ITS CRYSTAL DRAWS MANA OUT OF THE AIR, A LITTLE AT A TIME, AND SENDS IT DOWN THE LINE.",
    examineDamaged: "A COLLECTOR, MADE TO DRAW MANA OUT OF THE AIR. ITS CRYSTAL IS SPLIT, BUT IT STILL GATHERS A LITTLE.",
    examineBroken: "A COLLECTOR, MADE TO DRAW MANA OUT OF THE AIR. ITS CRYSTAL IS SHATTERED, AND NOTHING STIRS IN IT.",
  },
  manacrystal: {
    title: "RESERVE CRYSTAL", box: [12, 7], light: { dx: 0, dy: -12, rad: 66, col: MANA_COL, int: 0.5, flick: 0.03, when: "always" },
    examine: "ONE CRYSTAL OF THE RESERVE. WHAT THE COLLECTORS GATHER IS KEPT IN IT. THE LIGHT INSIDE MOVES LIKE SOMETHING POURED.",
    examineDamaged: "ONE CRYSTAL OF THE RESERVE, SPLIT DOWN ITS LENGTH. SOME OF WHAT IT HELD HAS BLED AWAY.",
    examineBroken: "ONE CRYSTAL OF THE RESERVE, BROKEN OFF AT THE ROOT. IT IS AS DEAD AS GLASS.",
  },
  // (no `examine`: E would pick up every tile of a line. What a line is, the things at its ends say.)
  conduit: { title: "MANA LINE", flat: true },
  // the artificery's: the bench cores are cut at, and the charger that filled them
  manacharger: {
    title: "MANA CHARGER", box: [14, 8], use: "charger", light: { dx: 0, dy: -18, rad: 62, col: MANA_COL, int: 0.55, flick: 0.1, when: "always" },
  },
  corebench: { title: "CORE BENCH", box: [28, 10], station: "cores", light: { dx: -4, dy: -14, rad: 34, col: MANA_COL, int: 0.35, flick: 0.04, when: "always" } },
  managauge: { title: "RESERVE GAUGE", box: [14, 7], examine: "A GAUGE FOR THE WHOLE RESERVE, AND A DESK TO SET NEW LINES FROM. THE GLASS IS CRACKED AND THE NEEDLE LIES AT REST." },
  // ---- the stores
  storerack: { title: "STORE RACK", box: [30, 7] }, storerack_fallen: { title: "FALLEN STORE RACK", box: [32, 10] },
  sack_burst: { title: "BURST SACK" },
  // ---- the garden
  gardenspring: { title: "SPRING", box: [44, 14], examine: "WATER RISES HERE OUT OF THE ROCK, COLD AND CLEAN. IT IS DRAWN AT THE BASIN, BEFORE IT RUNS DOWN PAST THE BEDS." },
  bigcap: { title: "GREAT MUSHROOM", box: [6, 4], pick: { item: "mushroom", n: 4 }, light: { dx: 0, dy: -10, rad: 60, col: [0.35, 0.95, 0.8], int: 0.6, flick: 0.04, when: "always" } },
  fungushusk: { title: "DEAD MUSHROOM" },
  // ---- the head of the quarry: the pit, and the way down it once it is mended (content/quarry.ts)
  quarrypit: { title: "QUARRY PIT", box: [50, 30], use: "climb", examineBroken: "THE QUARRY THAT GAVE THIS PLACE ITS STONE. THE HOIST ROPE HAS ROTTED THROUGH, AND HALF THE LADDER'S RUNGS ARE GONE." },
};

/**
 * What stands in the old quarry (deep.ts), and the ladders that join the world's levels, its own and those the golem digs
 * (sim/shafts.ts). Art: art/propsQuarry.ts.
 */
const QUARRY_PROPS: Record<string, PropKindDef> = {
  quarryladder: { title: "QUARRY LADDER", box: [30, 9], use: "climb" },
  shaftdown: { title: "LADDER DOWN", box: [20, 13], use: "climb" },
  shaftup: { title: "LADDER UP", box: [14, 6], use: "climb" },
  blocksledge: { title: "STONE SLEDGE", box: [34, 12], examine: "A SLEDGE FOR DRAGGING BLOCKS TO THE SHAFT. THE ROPES ARE STILL TIED, IN KNOTS NOBODY IS COMING BACK TO UNDO." },
  cutblock: { title: "HALF-CUT BLOCK", box: [28, 14], examine: "A BLOCK, HALF CUT OUT OF THE FLOOR. THE WEDGES ARE STILL IN THE LINE. ONE MORE DAY AND IT WOULD HAVE COME AWAY." },
  pitprop: { title: "PIT PROP", box: [8, 4] },
  quarrytally: { title: "TALLY", wallMounted: true, examine: "BLOCKS, COUNTED BY THE DAY, CUT INTO THE ROCK. THE LAST ROW STOPS HALF WAY THROUGH A BUNDLE." },
  crystalspur: { title: "MANA CRYSTAL", box: [16, 7], light: { dx: 0, dy: -10, rad: 62, col: MANA_COL, int: 0.5, flick: 0.04, when: "always" } },
};

export const PROPS: Record<string, PropKindDef> = {
  bookshelf: { box: [16, 8] }, shelfrow: { box: [16, 10] }, shelf_fallen: { box: [28, 10] }, table: { box: [28, 10], turned: [12, 28] },
  lectern: { box: [10, 6] }, chair: { box: [8, 5] }, bed: { box: [14, 26] }, footlocker: { box: [12, 6] },
  // the cell in the watch house (sim/justice.ts): a run of bars, a door in it, and something to lie down on
  cellbars: { box: [16, 4] }, cellrail: { box: [4, 67] }, celldoor: { shutBox: [18, 4], strength: 260 }, cellcot: { box: [26, 9], use: "cot" }, slopbucket: { box: [8, 4] },
  weaponrack: { box: [24, 6] }, limbrack: { box: [22, 6], alt: "taken" }, armorstand: { box: [10, 5] },
  barrel: { box: [12, 7] }, crate: { box: [14, 8] }, statue: { box: [18, 10] }, statue_fallen: { box: [30, 10] },
  throne: { box: [30, 14] }, maptable: { box: [28, 10], alt: "taken" }, altar: { box: [30, 10] }, pew: { box: [36, 6] },
  // The workbench is the crafting station: the dungeon's authored one and the buildable CRAFTING BENCH are the same prop.
  // While something rests on it (the dungeon's chisel) taking that comes first; see deriveInteractables.
  workbench: { box: [32, 10], turned: [12, 30], itemDx: -6, station: "crafting" }, cradle: { box: [28, 5] },
  // The smelter (kind `forge`, the id it has always had) and the anvil: stations with their own screens. Both can be
  // read with golem vision and built (content/build.ts); reading the smelter also teaches smelting.
  forge: { box: [32, 12], station: "smelting" }, anvil: { box: [14, 6], station: "smithing" },
  // ---- the artificery: where tools, runes and golems were made
  toolboard: { wallMounted: true, examine: "A TOOL BOARD. PAINTED OUTLINES SHOW WHAT HUNG HERE: TONGS, HAMMERS, A SHOVEL, A PICK. ONLY THE OUTLINES AND A FEW RUSTED SCRAPS ARE LEFT." },
  runetable: {
    box: [28, 10], light: { dx: 2, dy: -12, rad: 34, col: [0.6, 0.45, 1], int: 0.4, flick: 0.05, when: "always" },
    examine: "A RUNE-CUTTER'S TABLE. A HALF-CUT RUNE STONE STILL GLOWS FAINTLY IN ITS CLAMP. WHOEVER WORKED HERE MEANT TO COME BACK.",
  },
  clayvat: { box: [14, 7], examine: "A VAT OF SLIP CLAY, DRIED TO A CRACKED CAKE. WORKER BODIES WERE CAST FROM THIS: LOW GOLEMS FOR GRUNT WORK, DULL AND SLOW, THAT NEVER TIRE." },
  husk: { box: [10, 5], examine: "AN UNFINISHED WORKER BODY ON ITS STAND. NO CORE WAS EVER SET IN IT, AND THE CLAY HAS SPLIT." },
  // ---- the armory: what time left of it
  staffrack: { box: [20, 6], examine: "A RACK FOR STAVES. MOST OF ITS SOCKETS ARE EMPTY. ONE STAFF IS LEFT, ITS STONE DEAD AND GREY." },
  wallhooks: { wallMounted: true, examine: "IRON PEGS, AND PALE SHAPES ON THE STONE WHERE BLADES AND SHIELDS HUNG FOR AN AGE." },
  armorpile: { box: [14, 6], examine: "PLATE AND MAIL, RUSTED INTO ONE LUMP. IT CRUMBLES WHERE YOU TOUCH IT." },
  // ---- the way up to the surface (content/geography.ts: GATE_HALL, GATE_STAIR). The fall that chokes it goes when
  // the stair is dug out from above, and daylight comes down it from then on. The flight stands between two cheek
  // walls: `staircheek` is one's footprint (its picture is baked with the steps, art/stairs.ts), `stairpost` the
  // newel post it ends in at the foot of the flight.
  stairfall: { flat: true, examine: "A HALL RUNS SOUTH FROM HERE TO THE SURFACE STAIR. EARTH AND FALLEN VAULT CHOKE IT TO THE ROOF. IT CAN ONLY BE CLEARED FROM ABOVE." },
  stairpost: { box: [STAIR_CHEEK.post.w, STAIR_CHEEK.post.d - 1] },
  staircheek: { flat: true, box: [STAIR_CHEEK.wall.w, GATE_STAIR.h * 16 - STAIR_CHEEK_TOP] },
  stairlight: { flat: true, alt: "lit", light: { dx: 0, dy: 0, rad: 120, col: [0.55, 0.68, 1], int: 0.9, flick: 0.02, when: "lit" } },
  slab: { box: [36, 10] }, hearth: { box: [36, 10] }, longtable: { box: [50, 10] }, bench: { box: [44, 4] },
  chest: { box: [16, 8] }, pot: { box: [10, 6] }, fountain: { box: [32, 14] },
  storage_chest: { box: [14, 8], turned: [11, 10], storage: { slots: 32 }, art: "chest" },
  sack: { box: [10, 5] }, parts: { box: [16, 5] },
  brazier: {
    box: [12, 6], alt: "lit", habit: "fire",
    light: { dx: 0, dy: -4, rad: 96, col: [1, 0.58, 0.3], int: 0.9, flick: 0.2, when: "lit" },
    fire: { big: true, embers: 4, emberDy: 0 },
  },
  torch: {
    wallMounted: true, alt: "lit", habit: "fire",
    light: { dx: 0, dy: 6, rad: 84, col: [1, 0.62, 0.32], int: 0.85, flick: 0.22, when: "lit" },
    fire: { big: false, embers: 1.5, emberDy: 1 },
  },
  mushrooms: { pick: { item: "mushroom", n: 2 }, light: { dx: 0, dy: -3, rad: 44, col: [0.35, 0.95, 0.8], int: 0.55, flick: 0.04, when: "always" } },
  ...SANCTUM_PROPS,
  ...QUARRY_PROPS,
  banner: { wallMounted: true },
  // ---- surface
  tree: { box: [10, 6], alt: "taken", sway: true },
  rock: { box: [16, 8], alt: "taken" },
  /** A rock veined with iron (content/harvest.ts). */
  ironore: { box: [16, 8], alt: "taken" },
  torch_post: {
    box: [6, 4], alt: "lit", habit: "fire",
    light: { dx: 0, dy: -14, rad: 96, col: [1, 0.62, 0.32], int: 0.9, flick: 0.22, when: "lit" },
    fire: { big: false, embers: 1.5, emberDy: -2 },
  },
  cart: { box: [30, 10] },
  // ---- buildables (content/build.ts)
  /** Sharpened stakes: blocks the whole tile width. */
  barricade: { box: [16, 7], turned: [8, 16] },
  // walls that have been built (content/walls.ts); `v` is the style of the tile
  stonewall: { box: [16, 14], tile: true }, woodwall: { box: [16, 14], tile: true, art: "stonewall" },
  // A plan waiting to be built, or part built (content/build.ts: BLUEPRINT_KIND). Its footprint is that of the thing it
  // is a plan of (world/area.ts), and its look is made from that thing's own sprite (art/blueprints.ts).
  blueprint: {}, blueprint_wall: { wallMounted: true },
  // The head of the old stair down into the halls, buried: flat, walkable ground with the stair's kerb showing
  // through the grass and a ward glyph of the old gate court cut in its lintel, dark. Nothing here glows, so the
  // halls stay hidden. It is a dig site (content/digging.ts); dug out, it is an open stairwell that blocks
  // (openBox) except at its south lip, and the glyph wakes (`lit`: the surface builder's light follows it).
  buriedgate: { flat: true, openBox: [60, 44], light: { dx: 0, dy: -47, rad: 40, col: [0.62, 0.5, 1], int: 0.45, flick: 0.05, when: "lit" } },
  // ---- surface overgrowth (decorative; small boxes so the woods have texture)
  bush: { box: [12, 5], sway: true },
  fern: { sway: true },
  tallgrass: { sway: true },
  sapling: { box: [4, 3], sway: true },
  /** A felled tree on its way back (content/regrowth.ts): no footprint yet, so nobody trips on it. */
  sprout: { art: "sapling", sway: true, examine: "A SAPLING, COME UP WHERE A TREE STOOD. GIVE IT TIME." },
  youngtree: { box: [6, 4], sway: true, examine: "A YOUNG TREE. TOO THIN TO BE WORTH THE AXE YET." },
  stump: { box: [10, 5] },
  log: { box: [30, 7], alt: "taken" },
  boulder: { box: [22, 9] },
  outcrop: { box: [40, 12] },
  // ---- the few remains that still break the surface (moss- and vine-covered)
  wallstub: { box: [30, 9], examine: "OLD MASONRY, HALF SWALLOWED BY THE EARTH." },
  masonry: { box: [18, 8] },
  stoneslab: { flat: true },
  cairn: { box: [14, 6] },
  standingstone: { box: [12, 6] },
  statue_toppled: { box: [30, 10] },
  /** A squared block peeking through the soil along a buried wall line. */
  capstone: { flat: true, examine: "A SQUARED STONE, SUNK DEEP. THE EARTH AROUND IT RINGS HOLLOW." },
  // ---- dungeon: the collapsed surface gate
  rockpile: { box: [16, 8] },
  runesite: { rune: true },
  runecircle: { rune: true },
  chains: { wallMounted: true },
  ...Object.fromEntries(VILLAGES.map((village) => [`roll_${village.id}`, { art: "noticeboard", box: [20, 4], examine: `${village.name}. ${village.population} SOULS ON THE REEVE'S ROLL. TO WESTWAKE EACH SEVENTH DAY: ${village.produce}.` } satisfies PropKindDef])),
  way_bracken: { art: "fingerpost", box: [6, 4], examine: "THE HONEY TRACK. NORTH-EAST TO BRACKEN. FOLLOW THE AMBER BEE. BACK TO THE THRONE ROAD FOR WESTWAKE." },
  plaque_bracken: { art: "tradeplate", wallMounted: true, examine: "THE HONEY HOUSE. WAX, COMB AND CLEAR HONEY. TRAVELLERS MAY USE THE BENCH." },
  plaque_dale: { art: "tradeplate", wallMounted: true, examine: "DALE WOOL HALL. ALL CLIPS WEIGHED HERE BEFORE MARKET. TRAVELLERS MAY USE THE BENCH." },
  plaque_marshend: { art: "tradeplate", wallMounted: true, examine: "THE EEL HOUSE. NO WET NETS BY THE HEARTH. TRAVELLERS MAY USE THE BENCH." },
  way_dale: { art: "fingerpost", box: [6, 4], examine: "DALE. FOLLOW THE WHITE FLEECE NORTH. KEEP SOUTH FOR THE WEST ROAD AND WESTWAKE." },
  wool_rest: { art: "leanto", box: [26, 6], examine: "THE DROVERS' SHELTER. A LINE OF NOTCHES MARKS THE HEIGHT OF EACH YEAR'S SNOW. THE TOP ONE IS AT YOUR CHIN." },
  honey_cart: { art: "wagon", box: [34, 10], examine: "CHARCOAL DUST IN THE BED AND HONEY ON THE REINS. THE CARTER HAS LEFT A TWIG IN THE LATCH TO KEEP THE ANTS OFF." },
  fen_stack: { art: "reedshock", box: [14, 7], examine: "BUNDLES FOR THE THATCHERS. THE CUT ENDS POINT TO THE BRIDGE. A GOOD THING TO KNOW IN THE FOG." },
  way_marshend: { art: "fingerpost", box: [6, 4], examine: "MARSH END. FOLLOW THE BLUE EEL SOUTH OVER WESTWAKE BROOK. NORTH FOR THE THRONE ROAD." },
  scuttle: { art: "coalbin", box: [14, 7], examine: "CHARCOAL FOR THE BLACK ANVIL. THE SMITH PAYS BY THE SACK, NOT BY WEIGHT. KEEP DRY." },
  burn: { box: [32, 15], smoke: { dx: 1, z: 21, rate: 3 }, examine: "A CHARCOAL CLAMP. OAK BILLETS UNDER EARTH AND TURF. SOMEONE HAS PATCHED EVERY CRACK BUT ONE." },
  skep: { box: [14, 7], examine: "A COILED STRAW HIVE. A HUNDRED PAIRS OF GOLDEN LEGS VANISH INSIDE. THE WHOLE BASKET HUMS." },
  honeybench: { box: [25, 8], examine: "THE LIGHT HONEY IS CLOVER. THE DARK IS FROM THE WOOD. A STICKY THUMBPRINT ON EACH LID." },
  clip: { box: [21, 10], examine: "FLEECES, ROLLED CUT SIDE OUT. A BLUE THREAD MARKS THE BALES BOUND FOR THE LOOMS AT SELHAVEN." },
  meatstall: { box: [30, 8], examine: "LEGS OF MUTTON UNDER A STRIPED AWNING. A SLATE OFFERS THE BONES FOR THE PRICE OF A SONG." },
  bulrush: { sway: true }, mooring: { box: [5, 4] },
  eelpot: { box: [17, 7], examine: "A WILLOW EEL POT. THE FUNNEL POINTS IN. THERE IS SOMETHING MOVING AT THE OTHER END." },
  smokehouse: { box: [30, 8], smoke: { dx: -4, z: 14, rate: 1.1 }, examine: "EELS SMOKING OVER ALDER. THEY WILL KEEP ALL THE WAY TO MARKET. MOST OF THEM NEVER GET THAT FAR." },
  reedshock: { box: [14, 7], examine: "CUT REEDS, STOOD TO DRY. THE LONG ONES MAKE THATCH. THE SHORT ONES GO UNDERFOOT IN WESTWAKE'S TAVERN." },
  // ---- what each village keeps out of doors (art/villages/*)
  well_bracken: { art: "well", box: [20, 10], examine: "A WELL UNDER A MOSSY ROOF. THE WATER TASTES OF OAK. IN A DRY SUMMER THE BEES ARE SERVED FIRST." },
  well_dale: { art: "well", box: [20, 10], examine: "THE DALE WELL. A HUNDRED AND TWENTY PEOPLE DRINK FROM IT. THE FLOCK DRINKS FROM IT BEFORE THEY DO." },
  collierhut: { box: [34, 13], examine: "A COLLIERS' HUT. POLES, BARK AND TURF, BUILT IN A DAY AND LIVED IN FOR A SUMMER. HE SLEEPS WHERE HE CAN SMELL THE SMOKE CHANGE." },
  cordwood: { box: [34, 8], examine: "CORD WOOD, SPLIT AND STACKED TO SEASON. A YEAR UNDER THE SKY, A WEEK UNDER THE TURF, AN HOUR ON THE SMITH'S FIRE." },
  sawbuck: { box: [26, 7], examine: "A TWO-HANDED SAW LEFT HALFWAY THROUGH AN OAK. THE OTHER HAND HAS GONE TO LUNCH." },
  charsacks: { box: [28, 8], examine: "CHARCOAL IN SACKS, FOR WESTWAKE. IT RINGS LIKE GLASS WHEN IT IS GOOD. THIS IS GOOD." },
  waxpress: { box: [28, 9], examine: "A SCREW PRESS. COMB GOES IN, HONEY COMES OUT, AND WHAT IS LEFT IS CANDLES." },
  undergrowth: { sway: true },
  drystone: { box: [16, 6] }, drystone_v: { box: [10, 16] },
  tenter: { box: [44, 5], examine: "NEW CLOTH ON TENTERHOOKS, DRAWN TIGHT SO THAT IT DRIES SQUARE. DO NOT TOUCH, SAYS A SLATE. THERE ARE FINGERPRINTS ON THE SLATE." },
  dyevat: { box: [22, 9], examine: "A DYE VAT. MADDER, WOAD OR WELD, AND SOMETHING THE DYER WILL NOT NAME. THE GRASS ROUND IT HAS GIVEN UP BEING GREEN." },
  shepherdhut: { box: [48, 13], smoke: { dx: 13, z: 52, rate: 0.9 }, examine: "A HUT ON IRON WHEELS. IT GOES WHERE THE FLOCK GOES. THE TOP HALF OF THE DOOR IS OPEN, FOR LISTENING." },
  woolscale: { box: [28, 9], examine: "THE HALL SCALE. EVERY CLIP IN THE DALE GOES OVER IT. THE WEIGHTS BEAR THE THRONE'S STAMP, AND TWO SETS OF TOOTH MARKS." },
  netrack: { box: [46, 5], examine: "NETS, HUNG TO DRY. EVERY KNOT WAS TIED BY SOMEONE WHO WAS TALKING AT THE TIME." },
  willow: { box: [12, 7], examine: "A POLLARD WILLOW, CUT BACK TO THE KNUCKLES EVERY WINTER. THE EEL POTS ARE MADE OF WHAT IT GROWS IN BETWEEN." },
  heron: { examine: "A HERON. IT HAS NOT MOVED SINCE YOU BEGAN LOOKING. YOU RECOGNIZE THE TECHNIQUE." },
  fogbell: { box: [14, 7], examine: "THE FOG BELL. ONE STROKE FOR THE LANDING, TWO FOR THE DEEP WATER. NOBODY IN MARSH END HAS EVER RUNG THREE." },
  eeltank: { box: [30, 10], examine: "A HALF CASK OF LIVE EELS. THE LID IS FOR THE EELS' BENEFIT. THE STONE ON THE LID IS FOR EVERYONE ELSE'S." },
  // ---- on the walls indoors, for a room's two-tile wall (art/villages/rooms.ts)
  roomwindow: { wallMounted: true, daylit: true }, chimneybreast: { wallMounted: true },
  herbrail: { wallMounted: true }, yarnrail: { wallMounted: true }, eelrail: { wallMounted: true }, taperrail: { wallMounted: true }, netwall: { wallMounted: true }, tapestry: { wallMounted: true },
  punt: { box: [34, 8], examine: "A FLAT BOTTOM AND A LONG POLE. TWO BOOT PRINTS IN THE MUD INSIDE. NOT RATED FOR STONE." },
  ...TOWN_PROPS,
  ...FOLK_PROPS,
  ...WAY_PROPS,
  ...GOBLIN_PROPS,
  ...HOME_PROPS,
};

const NONE: PropKindDef = {};
export const propDef = (kind: string): PropKindDef => PROPS[kind] ?? NONE;

/** Interaction radius used for props (matches the original tuning). */
/** Its footprint as it is turned. */
export const boxOf = (kind: string, dir?: Side): [number, number] | undefined => { const d = propDef(kind); return (dir === "w" || dir === "e" ? d.turned : undefined) ?? d.box; };
/** The middle of what one reaches for: its foot, or for something long turned end on, half way along it. */
export const heartOf = (p: { x: number; y: number; kind: string; dir?: Side }) => ({ x: p.x, y: (p.dir === "w" || p.dir === "e") && (propDef(p.kind).turned?.[1] ?? 0) > 20 ? p.y - 11 : p.y });
export const propReach = (kind: string) => Math.min(30, 12 + (propDef(kind).box?.[0] ?? 12) / 2);
