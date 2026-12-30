// The houses people live in (data). Pure; no DOM, no World.
//
// Nothing here lists houses. A home is any building with a door that a census row calls home (content/folk.ts: CENSUS)
// and that has no public room behind it (`Building.interior`: the shops, the villages' workshops). So a new cottage, or
// a new tenant for an old one, is a row where it always was, and the rest follows:
//
//   - its room (homeInteriors.ts) is laid out from the building's own row: what its walls are made of, which end its
//     chimney is, where its door is, how it is lit, and from who lives there: a bed each, a place at the table each, and
//     the tools of their trade;
//   - its people sleep, cook, eat and sit about in it by the hour (HOME_DEEDS here, sim/homes.ts);
//   - walking into it uninvited is trespass (content/reactions.ts: `trespass`, `breakin`).
//
// Adding to it: something people do at home is a HOME_DEEDS row (where in the room, the poses, who is inclined to it);
// a house whose trade is not simply its tenant's is a HOUSE_TRADES row; a trade's corner is a case in homeInteriors.ts.
import { ARCHETYPES, CENSUS } from "./folk";
import { FS, WS } from "./tiles";
import { BUILDINGS, type Building, type WallKind } from "./town";
import { ZONE } from "./places";
import { VILLAGES } from "./villages";

/**
 * cottage: one room, a bed in the corner. house: a bedchamber walled off from the kitchen. townhouse: the same, with
 * money. barracks: a guardroom and a dormitory. barn: a working barn with somebody living in the end of it.
 */
export type HouseKind = "cottage" | "house" | "townhouse" | "barracks" | "barn";
/** What the working corner of a home is for. */
export type HomeTrade =
  | "coaler" | "apiarist" | "shepherd" | "wool" | "spinner" | "dyer" | "mutton" | "eeler" | "nets" | "reed"
  | "baker" | "cooper" | "labourer" | "apprentice" | "watch" | "resident" | "elder";

export interface Home {
  /** The house's id: `home_<zone>_<building>`. */
  id: string;
  zone: string;
  building: Building;
  /** Who lives here (census ids, in the census's order): bed `bed.<i>` is `people[i]`'s. */
  people: readonly string[];
  /** Their archetypes, likewise. */
  archetypes: readonly string[];
  kind: HouseKind;
  trade: HomeTrade;
  /** Money: light runes, panelling, cushions. */
  rich: boolean;
  /** Floor and wall styles (content/tiles.ts). */
  floor: number; wall: number;
  /** What somebody pointing at its door calls it, and what the room is called on a list. */
  label: string; title: string;
}

/** Houses that say on the outside what is done inside, whoever the tenant is. */
const HOUSE_TRADES: Record<string, HomeTrade> = { bakery: "baker", cooper: "cooper", spinner: "spinner", dyer: "dyer", net: "nets", ferryman: "nets" };
const TRADE_OF: Record<string, HomeTrade> = {
  coaler: "coaler", apiarist: "apiarist", shepherd: "shepherd", wool: "wool", mutton: "mutton", eeler: "eeler", reed: "reed",
  labourer: "labourer", apprentice: "apprentice", watch: "watch", resident: "resident", elder: "elder",
};

const WALL_OF: Record<WallKind, number> = {
  timber: WS.PLASTER, daub: WS.PLASTER, plank: WS.PLASTER, frame: WS.PLASTER, bays: WS.PLASTER,
  stone: WS.STONE, tower: WS.STONE, brick: WS.BRICK, log: WS.LOGS, lapped: WS.TARRED, rubble: WS.RUBBLE,
};

/** How wide a barn is, at least, and how wide a cottage is at most (tiles, walls and all). */
export const BARN_W = 16, COTTAGE_W = 9;
function kindOf(b: Building, people: number): HouseKind {
  if (people > 3) return "barracks";
  if (b.light === "rune") return "townhouse";
  // (a building is as big inside as it is outside: anything too narrow to divide is lived in as one room)
  return b.w >= BARN_W ? "barn" : b.w <= COTTAGE_W ? "cottage" : "house";
}

function floorOf(b: Building, zone: string, kind: HouseKind, trade: HomeTrade): number {
  if (kind === "barracks") return FS.SLAB;
  if (trade === "baker") return FS.PAVER;
  if (zone === ZONE.marshend) return FS.FENBOARD;
  if (b.wall === "rubble" || (kind === "townhouse" && b.wall === "stone")) return FS.SLAB;
  // the oldest cottages were floored with the gate court's own flags; everyone since has made do with boards
  if (zone === ZONE.westwake && kind === "cottage" && b.y < 16) return FS.SLAB;
  return FS.BOARD;
}

const NOUN: Record<HouseKind, string> = { cottage: "COTTAGE", house: "HOUSE", townhouse: "HOUSE", barracks: "WATCH HOUSE", barn: "BARN" };

function homeOf(b: Building, zone: string): Home | null {
  if (!b.door || b.interior) return null;
  const rows = CENSUS.filter((r) => r.zone === zone && r.home === `door.${b.id}` && !ARCHETYPES[r.archetype]?.construct);
  if (!rows.length) return null;
  const kind = kindOf(b, rows.length), trade = HOUSE_TRADES[b.id] ?? TRADE_OF[rows[0].archetype] ?? "resident", rich = b.light === "rune" && kind === "townhouse";
  const wall = rich && b.wall === "timber" ? WS.PANEL : b.wall === "plank" && zone === ZONE.bracken ? WS.LOGS : WALL_OF[b.wall];
  return {
    id: `home_${zone}_${b.id}`, zone, building: b, people: rows.map((r) => r.id), archetypes: rows.map((r) => r.archetype), kind, trade, rich,
    floor: floorOf(b, zone, kind, trade), wall,
    label: kind === "barracks" ? "THE WATCH HOUSE" : trade === "baker" ? "THE BAKERY" : `SOMEONE'S ${NOUN[kind]}`,
    title: `HOME ${b.id.replace(/_/g, " ").toUpperCase()}`,
  };
}

/** Every home, by its house's id. */
export const HOMES: Readonly<Record<string, Home>> = Object.fromEntries(
  [...BUILDINGS.map((b) => homeOf(b, ZONE.westwake)), ...VILLAGES.flatMap((v) => v.houses.map((b) => homeOf(b, v.id)))]
    .filter((h): h is Home => !!h).map((h) => [h.id, h]),
);
const byDoor = new Map(Object.values(HOMES).map((h) => [`${h.zone}/door.${h.building.id}`, h]));

/** Is this room the inside of somebody's house? */
export const isHome = (room: string) => room in HOMES;
/** The home behind a door spot of a zone, if it is one. */
export const homeAt = (zone: string | undefined, door: string): Home | undefined => byDoor.get(`${zone}/${door}`);
/** The room behind a building's door, for the builder that raises it (houseRooms.ts): a shop's, or a home's. */
export const roomBehind = (b: Building, zone: string): string | undefined => b.interior ?? homeAt(zone, `door.${b.id}`)?.id;
const roomOfDoor = new Map<string, string>([...BUILDINGS.map((b) => [b, ZONE.westwake] as const), ...VILLAGES.flatMap((v) => v.houses.map((b) => [b, v.id as string] as const))]
  .flatMap(([b, z]): [string, string][] => { const room = roomBehind(b, z); return room ? [[`${z}/door.${b.id}`, room]] : []; }));
/** The house behind a door spot of a zone, whatever it is used for: a home, a shop, a village's hall. */
export const roomAtDoor = (zone: string | undefined, door: string): string | undefined => roomOfDoor.get(`${zone}/${door}`);

/** What hangs on the pegs by the door says who lives there: the variants of the `tradepegs` sprite (art/homeFittings.ts), in order. */
export const PEGS = ["resident", "watch", "labourer", "shepherd", "apiarist", "coaler", "eeler", "reed", "mutton", "baker", "rich", "elder", "apprentice"] as const;
const PEGS_AS: Partial<Record<HomeTrade, (typeof PEGS)[number]>> = { wool: "shepherd", spinner: "resident", dyer: "resident", nets: "eeler", cooper: "apprentice" };
export const pegsOf = (h: Pick<Home, "trade" | "rich">): number =>
  Math.max(0, PEGS.indexOf(h.rich ? "rich" : PEGS_AS[h.trade] ?? (h.trade as (typeof PEGS)[number])));

// ---------------------------------------------------------------- what people do at home
/** Poses struck at home (all of them FolkPose, sim/folk.ts). */
export type HomePose =
  | "stand" | "lie" | "sit" | "eat" | "sup" | "mend" | "book" | "stir" | "knead" | "browse" | "warm" | "sweep" | "crouch"
  | "lean" | "hang" | "feed" | "draw" | "chop" | "hammer" | "stretch" | "note";

export type HomeDeedId = "sleep" | "wash" | "cook" | "eat" | "boots" | "sit" | "warm" | "drink" | "mend" | "read" | "sweep" | "tidy" | "window" | "trade";

export interface HomeDeed {
  /** Where: spot id prefixes in the room, best first (the first the house has wins). */
  at: string[];
  /** Poses, in turn, a beat each. The trade's own come from TRADE_POSES. */
  poses: HomePose[];
  /** Seconds a beat lasts (least, most). */
  beat: [number, number];
  /** Move on to another of its places after each beat. */
  roam?: boolean;
  /** A word to themselves now and then (content/talk.ts: MUTTERS). */
  mutter?: string;
  /** How inclined people are to spend a free hour at it (0 or absent: never by choice), by archetype and trait. */
  leisure?: number;
  likes?: Record<string, number>;
}

export const HOME_DEEDS: Record<HomeDeedId, HomeDeed> = {
  sleep: { at: ["bed."], poses: ["lie"], beat: [9999, 9999] },
  wash: { at: ["wash"], poses: ["browse"], beat: [3, 5], mutter: "home_wash" },
  cook: { at: ["cook"], poses: ["stir", "stir", "browse"], beat: [3, 5], mutter: "home_cook" },
  eat: { at: ["seat.table", "seat."], poses: ["eat", "eat", "sup"], beat: [4, 7], mutter: "home_eat" },
  boots: { at: ["pegs"], poses: ["browse", "crouch"], beat: [2, 3], mutter: "home_boots" },
  // ---- a free hour
  sit: { at: ["seat.fire", "seat."], poses: ["sit"], beat: [8, 14], mutter: "warm", leisure: 1.6, likes: { elder: 2.2, idler: 2.5, labourer: 1.6, brisk: 0.3 } },
  warm: { at: ["warm"], poses: ["warm", "stand"], beat: [6, 9], mutter: "warm", leisure: 0.9, likes: { elder: 1.6, eeler: 1.6 } },
  drink: { at: ["seat.table", "seat."], poses: ["sup", "sit", "sup"], beat: [5, 8], leisure: 0.5, likes: { thirsty: 6, labourer: 2, watch: 2, elder: 0.5 } },
  mend: { at: ["seat.fire", "seat."], poses: ["mend"], beat: [8, 13], mutter: "home_mend", leisure: 0.9, likes: { resident: 1.6, elder: 1.4, shepherd: 1.6, wool: 1.6, eeler: 1.8, watch: 1.2 } },
  read: { at: ["seat.desk", "seat.book"], poses: ["book", "book", "note"], beat: [7, 12], mutter: "home_read", leisure: 3, likes: { curious: 2, reserved: 1.6, restless: 0.5 } },
  sweep: { at: ["sweep."], poses: ["sweep"], beat: [4, 7], roam: true, mutter: "home_sweep", leisure: 0.7, likes: { resident: 2.4, brisk: 1.8, idler: 0.2, labourer: 0.5, watch: 0.6 } },
  tidy: { at: ["larder", "press", "wash"], poses: ["browse", "browse", "stand"], beat: [3, 6], leisure: 0.7, likes: { resident: 1.8, homebody: 1.8, idler: 0.3 } },
  window: { at: ["window"], poses: ["lean", "stand"], beat: [6, 9], mutter: "home_window", leisure: 0.6, likes: { curious: 2.2, wary: 2.2, restless: 1.8, watch: 1.4 } },
  trade: { at: ["trade."], poses: ["browse"], beat: [6, 10], leisure: 1.8, likes: { homebody: 1.4, brisk: 1.6, idler: 0.4 } },
};

/** What working in the corner of the house looks like, by its trade. */
export const TRADE_POSES: Record<HomeTrade, HomePose[]> = {
  coaler: ["crouch", "browse"], apiarist: ["browse", "stir"], shepherd: ["feed", "crouch"], wool: ["browse", "hang"], spinner: ["draw"],
  dyer: ["stir", "hang"], mutton: ["chop", "browse"], eeler: ["browse", "hang"], nets: ["hang", "browse"], reed: ["crouch", "hang"],
  baker: ["knead", "knead", "browse"], cooper: ["hammer", "browse"], labourer: ["browse", "crouch"], apprentice: ["hammer", "browse"],
  watch: ["browse", "stand"], resident: ["browse", "stand"], elder: ["browse", "stand"],
};

/** The hours of a home (its people's own clock, hours). A game hour is half a minute, so nothing worth seeing is shorter than a fifth of one. */
export const HOME_HOURS = {
  /** Getting up: how long before they are due out they rise, if their day gives them no time indoors of its own. */
  morning: 0.95,
  /** Home for the night before this hour, they have an evening; after it, they go straight to bed. */
  late: 21.9,
  /** An evening carved out of the night by those who come home early and are given no time of their own: at most this long. */
  evening: 1.9,
  /** With the evening their own, they turn in from this hour on, over this long. The old go sooner, night owls later. */
  bed: 22.2, bedOver: 1.3, oldBed: -1.1, owlBed: 0.9,
  /** Washing, cooking, a meal, pulling on boots; and a free stretch at one thing (least, most). */
  wash: 0.22, cook: 0.5, meal: 0.6, boots: 0.18, free: [0.6, 1.2] as [number, number],
  /** Meals that are the house's rather than the person's, so that those at home sit down together (the town clock). */
  lunch: [11.4, 14] as [number, number], supper: [17.4, 21.6] as [number, number], sitDown: 0.5,
} as const;
